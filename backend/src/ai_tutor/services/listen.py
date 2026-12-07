"""Hearing the teacher: Sarvam Saaras v4 speech to text (verbatim, Indian English).

Realtime path: while she speaks, the browser streams PCM16 mono 16 kHz to our WebSocket and we relay it to
Saaras' streaming endpoint, so captions appear as she talks. Turn-taking is explicit: she taps Stop, we
send Saaras a flush and use the finished transcript (no voice-activity guessing on our side).

Fallback path: if the stream is unavailable or produced nothing, the audio we still hold in memory (or an
uploaded recording) is sent to Saaras' REST endpoint instead, in pieces under its 30-second limit.

Always "verbatim" mode (fixed here, not a setting): Saaras writes exactly what she said, word for word,
with her filler words, repetitions, spoken numbers and real mistakes, and no normalisation. Nothing in
the app autocorrects it afterwards: the checker and the screen get her words as Saaras wrote them
("transcribe" mode would tidy them, so it is never used). Audio and transcripts are never logged or
stored here; only the final transcript goes on to the checker.
"""

from __future__ import annotations

import asyncio
import base64
import contextlib
import json
from collections.abc import AsyncIterator
from contextlib import AbstractAsyncContextManager, asynccontextmanager
from dataclasses import dataclass
from typing import Any, Protocol
from urllib.parse import urlencode

from ..logs import log
from .audio import LISTEN_RATE, Booster, boost, pcm_to_wav

SARVAM_WS = "wss://api.sarvam.ai/speech-to-text/ws"
LANGUAGE = "en-IN"  # Indian English: Hindi words she uses still come through (Devanagari or Roman letters)
MODE = "verbatim"  # exactly what she said: never normalised or corrected (see the module notes)
SEND_BYTES = LISTEN_RATE * 2 // 4  # relay audio to Saaras in 250 ms pieces
FLUSH_WAIT = 3.0  # after Stop, wait this long at most for Saaras' last words
REST_PIECE_SECONDS = 25  # the REST endpoint takes under 30 s per request


@dataclass(frozen=True)
class Heard:
    """The last event of a listening session: what Saaras heard. ``complete`` is False when the stream
    ended without answering the flush (dropped, or too slow): the text may be cut short, so the whole
    recording is transcribed again instead."""

    text: str
    complete: bool = True


ListenEvent = str | Heard  # running caption, then the final transcript


class ListenSession(Protocol):
    async def send_audio(self, pcm: bytes) -> None: ...

    async def finish(self) -> None:
        """She tapped Stop."""
        ...

    def events(self) -> AsyncIterator[ListenEvent]:
        """Running captions (the whole text so far), then one Heard; ends when the turn is over."""
        ...


class Listener(Protocol):
    name: str

    def open(self) -> AbstractAsyncContextManager[ListenSession]: ...


class Transcriber(Protocol):
    name: str

    async def transcribe(self, audio: bytes, mime_type: str) -> str:
        """The words in a recording (WAV, WebM, MP4, OGG…), or "" if there were none."""
        ...

    async def transcribe_pcm(self, pcm: bytes) -> str:
        """The words in PCM16 mono 16 kHz audio, of any length."""
        ...


class SpeechUnavailable(RuntimeError):
    """Saaras could not be reached; the teacher simply tries again."""


# The real checker is on but there is no Sarvam key: say so plainly, instead of "We didn't catch that"
# for every reply (the teacher can't fix this; whoever runs VANI can).
HEARING_OFF = (
    "VANI can’t listen yet: speech recognition isn’t set up. "
    "(For whoever runs VANI: add SARVAM_API_KEY to backend/.env and restart.)"
)


# ------------------------------------------------------------------------------ streaming


_STOPPED = object()  # queued by finish(): from now on, wait only briefly
_CLOSED = object()  # queued when Saaras closes the stream
SETTLE = 0.8  # after Stop, once words have come back, wait this much longer for any more


class _SaarasSession:
    def __init__(self, ws: Any) -> None:
        self._ws = ws
        self._buf = bytearray()
        self._finished = False
        self._parts: list[str] = []
        self._queue: asyncio.Queue[object] = asyncio.Queue()
        self._boost = Booster()  # a quiet microphone is raised to a level Saaras can hear
        self._reader = asyncio.create_task(self._read())

    async def _read(self) -> None:
        try:
            async for raw in self._ws:
                self._queue.put_nowait(raw)
        except Exception:  # noqa: BLE001, S110 - a closed stream just ends the turn
            pass
        finally:
            self._queue.put_nowait(_CLOSED)

    async def close(self) -> None:
        self._reader.cancel()
        with contextlib.suppress(asyncio.CancelledError, Exception):
            await self._reader

    async def _send(self, pcm: bytes) -> None:
        data = base64.b64encode(self._boost(pcm)).decode()
        audio = {"data": data, "sample_rate": str(LISTEN_RATE), "encoding": "audio/wav"}
        await self._ws.send(json.dumps({"audio": audio}))

    async def send_audio(self, pcm: bytes) -> None:
        if self._finished:
            return
        self._buf.extend(pcm)
        while len(self._buf) >= SEND_BYTES:
            chunk = bytes(self._buf[:SEND_BYTES])
            del self._buf[:SEND_BYTES]
            await self._send(chunk)

    async def finish(self) -> None:
        if self._finished:
            return
        self._finished = True
        try:
            if self._buf:
                await self._send(bytes(self._buf))
                self._buf.clear()
            await self._ws.send(json.dumps({"type": "flush"}))
        finally:
            self._queue.put_nowait(_STOPPED)

    def _text(self) -> str:
        return " ".join(p for p in self._parts if p).strip()

    async def events(self) -> AsyncIterator[ListenEvent]:
        loop = asyncio.get_running_loop()
        deadline: float | None = None  # set once she has tapped Stop
        answered = False  # a transcript arrived after the flush
        while True:
            wait = None if deadline is None else max(0.0, deadline - loop.time())
            try:
                item = await asyncio.wait_for(self._queue.get(), wait)
            except asyncio.TimeoutError:
                break
            if item is _STOPPED:
                deadline = loop.time() + FLUSH_WAIT
                continue
            if item is _CLOSED:
                break
            try:
                msg = json.loads(item) if isinstance(item, (str, bytes)) else None
            except ValueError:
                continue
            if not isinstance(msg, dict) or not isinstance(msg.get("data"), dict):
                continue
            data: dict[str, Any] = msg["data"]
            if msg.get("type") == "error":
                raise SpeechUnavailable(f"saaras error {data.get('code', '')}".strip())
            if msg.get("type") != "data":
                continue
            text = str(data.get("transcript") or "").strip()
            if text:
                self._parts.append(text)
                yield self._text()
            if deadline is not None:  # the flush has answered: allow a moment for anything still on its way
                answered = True
                deadline = min(deadline, loop.time() + SETTLE)
        yield Heard(self._text(), complete=answered)


class SaarasListener:
    """Streams her reply to Saaras v4 as she speaks (captions), finished with a flush on Stop."""

    name = "saaras"

    def __init__(self, api_key: str, model: str = "saaras:v4", connect_timeout: float = 8.0) -> None:
        self._key = api_key
        self.model = model
        self.mode = MODE
        self.connect_timeout = connect_timeout

    def url(self) -> str:
        params = {
            "language-code": LANGUAGE,
            "model": self.model,
            "mode": self.mode,
            "sample_rate": str(LISTEN_RATE),
            "input_audio_codec": "pcm_s16le",
            "flush_signal": "true",
        }
        return f"{SARVAM_WS}?{urlencode(params)}"

    @asynccontextmanager
    async def open(self) -> AsyncIterator[ListenSession]:
        from websockets.asyncio.client import connect

        try:
            ws = await asyncio.wait_for(
                connect(self.url(), additional_headers={"Api-Subscription-Key": self._key}, max_size=2**20),
                self.connect_timeout,
            )
        except Exception as exc:  # noqa: BLE001 - the recording is transcribed after Stop instead
            raise SpeechUnavailable(f"saaras stream unavailable ({type(exc).__name__})") from None
        session = _SaarasSession(ws)
        try:
            yield session
        finally:
            await session.close()
            with contextlib.suppress(Exception):
                await ws.close()


# ------------------------------------------------------------------------------ REST


class SaarasTranscriber:
    """Saaras v4 over REST: for uploaded recordings, and when the stream gave nothing."""

    name = "saaras"

    def __init__(self, api_key: str, model: str = "saaras:v4", timeout: float = 30.0) -> None:
        self._key = api_key
        self.model = model
        self.mode = MODE
        self.timeout = timeout
        self._client: Any = None

    def _sarvam(self) -> Any:
        if self._client is None:
            from sarvamai import AsyncSarvamAI

            self._client = AsyncSarvamAI(api_subscription_key=self._key, timeout=self.timeout)
        return self._client

    async def transcribe(self, audio: bytes, mime_type: str) -> str:
        if not audio:
            return ""
        wav = mime_type in ("audio/wav", "audio/x-wav")
        if wav and (pcm := _pcm16k(audio)) is not None:
            return await self.transcribe_pcm(pcm)  # raised if quiet, and in pieces under the REST limit
        return await self._send(audio, mime_type)

    async def _send(self, audio: bytes, mime_type: str) -> str:
        ext = {"audio/wav": "wav", "audio/x-wav": "wav", "audio/webm": "webm", "audio/mp4": "mp4", "audio/ogg": "ogg",
               "audio/mpeg": "mp3", "audio/aac": "aac"}.get(mime_type, "wav")  # fmt: skip
        try:
            result = await asyncio.wait_for(
                self._sarvam().speech_to_text.transcribe(
                    file=(f"reply.{ext}", audio, mime_type),
                    model=self.model,
                    mode=self.mode,
                    language_code=LANGUAGE,
                ),
                self.timeout,
            )
        except Exception as exc:  # noqa: BLE001 - never a guess: she tries again
            log.warning("saaras_rest_failed", error=type(exc).__name__)
            raise SpeechUnavailable("saaras unavailable") from None
        return str(getattr(result, "transcript", "") or "").strip()

    async def transcribe_pcm(self, pcm: bytes) -> str:
        """Any length: split into pieces under the REST limit, at the quietest moment near each cut so no
        word is cut in half, and sent one after another (a failure stops the rest: nothing more is billed)."""
        pcm = await asyncio.to_thread(boost, pcm)  # a quiet microphone, raised to a level Saaras can hear
        texts = []
        for part in split_pcm(pcm):
            texts.append(await self._send(pcm_to_wav(part, LISTEN_RATE), "audio/wav"))
        return " ".join(t for t in texts if t).strip()


def _pcm16k(wav: bytes) -> bytes | None:
    """The samples of a 16 kHz mono PCM16 WAV, or None for any other kind of file."""
    import io
    import wave

    try:
        with wave.open(io.BytesIO(wav), "rb") as w:
            if w.getframerate() != LISTEN_RATE or w.getnchannels() != 1 or w.getsampwidth() != 2:
                return None
            return w.readframes(w.getnframes())
    except (wave.Error, EOFError):
        return None


def split_pcm(pcm: bytes, seconds: int = REST_PIECE_SECONDS, search_seconds: float = 3.0) -> list[bytes]:
    """PCM16 16 kHz cut into pieces of at most ``seconds``, each cut at the quietest 50 ms in the last
    ``search_seconds`` before the limit."""
    from array import array

    rate = LISTEN_RATE
    limit = seconds * rate  # samples
    window = rate // 20
    samples = array("h")
    samples.frombytes(pcm[: len(pcm) - len(pcm) % 2])
    out: list[bytes] = []
    start = 0
    while len(samples) - start > limit:
        lo = start + limit - int(search_seconds * rate)
        best, cut = None, start + limit
        for at in range(lo, start + limit - window + 1, window):
            energy = sum(abs(x) for x in samples[at : at + window : 8])
            if best is None or energy < best:
                best, cut = energy, at + window // 2
        out.append(samples[start:cut].tobytes())
        start = cut
    if start < len(samples):
        out.append(samples[start:].tobytes())
    return out
