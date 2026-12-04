"""Hearing the teacher: Sarvam Saaras v4 speech to text (verbatim, Indian English).

Realtime path: while she speaks, the browser streams PCM16 mono 16 kHz to our WebSocket and we relay it to
Saaras' streaming endpoint, so captions appear as she talks. Turn-taking is explicit: she taps Stop, we
send Saaras a flush and use the finished transcript (no voice-activity guessing on our side).

Fallback path: if the stream is unavailable or produced nothing, the audio we still hold in memory (or an
uploaded recording) is sent to Saaras' REST endpoint instead, in pieces under its 30-second limit.

"verbatim" mode keeps her filler words, repetitions and real mistakes, so the grammar check sees what she
actually said ("transcribe" mode would tidy them away). Audio and transcripts are never logged or stored
here; only the final transcript goes on to the checker.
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
from .audio import LISTEN_RATE, pcm_to_wav

SARVAM_WS = "wss://api.sarvam.ai/speech-to-text/ws"
LANGUAGE = "en-IN"  # Indian English: Hindi words she uses still come through (Devanagari or Roman letters)
SEND_BYTES = LISTEN_RATE * 2 // 4  # relay audio to Saaras in 250 ms pieces
FLUSH_WAIT = 3.0  # after Stop, wait this long at most for Saaras' last words
REST_PIECE_SECONDS = 25  # the REST endpoint takes under 30 s per request


@dataclass(frozen=True)
class Heard:
    """The finished transcript of one reply (the last event of a listening session)."""

    text: str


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


# ------------------------------------------------------------------------------ streaming


_STOPPED = object()  # queued by finish(): from now on, wait only briefly
_CLOSED = object()  # queued when Saaras closes the stream
SETTLE = 0.4  # after Stop, once words have come back, wait this much longer for any more


class _SaarasSession:
    def __init__(self, ws: Any) -> None:
        self._ws = ws
        self._buf = bytearray()
        self._finished = False
        self._parts: list[str] = []
        self._queue: asyncio.Queue[object] = asyncio.Queue()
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
        audio = {"data": base64.b64encode(pcm).decode(), "sample_rate": str(LISTEN_RATE), "encoding": "audio/wav"}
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
                deadline = min(deadline, loop.time() + SETTLE)
        yield Heard(self._text())


class SaarasListener:
    """Streams her reply to Saaras v4 as she speaks (captions), finished with a flush on Stop."""

    name = "saaras"

    def __init__(
        self, api_key: str, model: str = "saaras:v4", mode: str = "verbatim", connect_timeout: float = 8.0
    ) -> None:
        self._key = api_key
        self.model = model
        self.mode = mode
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

    def __init__(self, api_key: str, model: str = "saaras:v4", mode: str = "verbatim", timeout: float = 30.0) -> None:
        self._key = api_key
        self.model = model
        self.mode = mode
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
        piece = REST_PIECE_SECONDS * LISTEN_RATE * 2
        parts = [pcm[i : i + piece] for i in range(0, len(pcm), piece)]
        texts = await asyncio.gather(*(self.transcribe(pcm_to_wav(p, LISTEN_RATE), "audio/wav") for p in parts if p))
        return " ".join(t for t in texts if t).strip()
