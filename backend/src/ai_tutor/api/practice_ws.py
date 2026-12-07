"""Realtime capture over WebSockets (client: src/hooks/useLiveReply.ts).

``/ws/practice/{moment}`` — hearing a reply to the current line (it is checked later, over HTTP):

    client → {"type":"start","turnId":"..."}            first message, within 10 s
    server → {"type":"ready","live":true|false}         start streaming
    client → binary PCM16 mono 16 kHz frames            while she speaks (≤ 16 KiB each)
    server → {"type":"live","on":true|false}            Saaras streaming connected / unavailable
    server → {"type":"caption","text":"..."}            running transcript, as Saaras sends it
    client → {"type":"stop"} | {"type":"cancel"}
    server → {"type":"heard","heard":{"transcript","heardToken"}}  her words exactly as heard, then closes
                                                         (1000); she reads them, may fix them, and sends
                                                         them to POST /api/tutor/moments/{id}/replies
    server → {"type":"error","code":"...","message":"..."} then closes

``/ws/story`` — "Tell me what happened": the same, with ``{"type":"start"}`` and a
``{"type":"story","story":{...Story}}`` result.

Security: same checks as the HTTP API — Origin must be this site (or an allowed/embedding origin),
the HttpOnly learner cookie must be valid and she must have accepted how VANI works; results are
rate-limited per learner, the stream is size-capped, and at most two sockets per learner are open.
Audio and transcripts are never logged.
"""

from __future__ import annotations

import asyncio
import contextlib
import json
import re
from collections import Counter
from typing import Any
from urllib.parse import urlsplit

from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect, status
from starlette.websockets import WebSocketState

from ..deps import AppState, learner_for_token
from ..logs import log
from ..models import Learner
from ..services.audio import LISTEN_RATE, duration_ms, peak, peak_db
from ..services.evaluator import EvaluationUnavailable
from ..services.heard import make_token
from ..services.journey import Journey
from ..services.learner import save_story
from ..services.listen import HEARING_OFF, Heard, Listener, SpeechUnavailable

router = APIRouter()

MAX_FRAME = 16 * 1024
START_TIMEOUT = 10.0
LIVE_GRACE = 5.0  # after Stop, wait this long at most for Saaras' final transcript (usually well under 1 s)
MAX_SOCKETS_PER_LEARNER = 2
_open_sockets: Counter[int] = Counter()

REPLY_ID = re.compile(r"[A-Za-z0-9-]{8,64}")
POLICY_VIOLATION = 1008
TRY_AGAIN_LATER = 1013


def origin_allowed(ws: WebSocket, st: AppState) -> bool:
    origin = ws.headers.get("origin")
    if not origin:
        return False  # browsers always send Origin on WebSockets; refuse anything else
    if origin in st.settings.allowed_origins or origin in st.settings.embed_origins:
        return True
    return urlsplit(origin).netloc == ws.headers.get("host")


async def _admit(ws: WebSocket) -> tuple[AppState, int] | None:
    st: AppState = ws.app.state.ai_tutor
    settings = st.settings
    if not origin_allowed(ws, st):
        await ws.close(code=POLICY_VIOLATION)
        return None
    async with st.db.sessionmaker() as db:
        learner = await learner_for_token(ws.cookies.get(settings.session_cookie), settings, db)
        await db.commit()
    if learner is None:
        await ws.close(code=POLICY_VIOLATION)
        return None
    if _open_sockets[learner.id] >= MAX_SOCKETS_PER_LEARNER:
        await ws.close(code=TRY_AGAIN_LATER)
        return None
    return st, learner.id


async def _serve(ws: WebSocket, bridge_cls: type[Bridge], moment_id: str | None) -> None:
    admitted = await _admit(ws)
    if admitted is None:
        return
    st, learner_id = admitted
    _open_sockets[learner_id] += 1
    try:
        await ws.accept()
        await bridge_cls(ws, st, learner_id, moment_id).run()
    except WebSocketDisconnect:
        pass
    finally:
        _open_sockets[learner_id] -= 1
        if _open_sockets[learner_id] <= 0:
            del _open_sockets[learner_id]


@router.websocket("/ws/practice/{moment_id}")
async def practice_socket(ws: WebSocket, moment_id: str) -> None:
    if len(moment_id) > 64:
        await ws.close(code=POLICY_VIOLATION)
        return
    await _serve(ws, ReplyBridge, moment_id)


@router.websocket("/ws/story")
async def story_socket(ws: WebSocket) -> None:
    await _serve(ws, StoryBridge, None)


class ClientError(Exception):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


HTTP_ERRORS = {
    status.HTTP_404_NOT_FOUND: "not_found",
    status.HTTP_409_CONFLICT: "conflict",
    status.HTTP_423_LOCKED: "locked",
    status.HTTP_428_PRECONDITION_REQUIRED: "consent_required",
    status.HTTP_502_BAD_GATEWAY: "unavailable",
}


def client_error(exc: HTTPException) -> ClientError:
    return ClientError(HTTP_ERRORS.get(exc.status_code, "server"), str(exc.detail))


class Bridge:
    """Receive her audio while she speaks, relay it to Saaras for live captions, then produce one result."""

    result_type = "reply"
    max_seconds_attr = "max_listen_seconds"

    def __init__(self, ws: WebSocket, st: AppState, learner_id: int, moment_id: str | None) -> None:
        self.ws = ws
        self.st = st
        self.learner_id = learner_id
        self.moment_id = moment_id
        self.listener: Listener | None = st.listener
        self.pcm = bytearray()
        self.max_bytes = int(getattr(st.settings, self.max_seconds_attr)) * LISTEN_RATE * 2
        self.caption = ""
        self.heard: str | None = None  # Saaras' final transcript, when the stream answered the flush in time
        self.queue: asyncio.Queue[bytes | None] = asyncio.Queue()
        self.live_done = asyncio.Event()
        self._send_lock = asyncio.Lock()

    # Subclasses: validate the start message; turn the captured audio into a result.
    async def prepare(self, start: dict[str, Any]) -> None:
        raise NotImplementedError

    async def finish(self) -> dict[str, Any]:
        raise NotImplementedError

    async def send(self, payload: dict[str, Any]) -> None:
        if self.ws.client_state != WebSocketState.CONNECTED:
            return
        async with self._send_lock:
            with contextlib.suppress(RuntimeError, WebSocketDisconnect):
                await self.ws.send_text(json.dumps(payload))

    async def learner(self, db: Any) -> Learner:
        learner: Learner | None = await db.get(Learner, self.learner_id)
        if learner is None:
            raise ClientError("forbidden", "Session not available")
        return learner

    async def run(self) -> None:
        live_task: asyncio.Task[None] | None = None
        try:
            await self.prepare(await self._first_message())
            if not self.st.limits["replies"].allow(f"learner:{self.learner_id}"):
                raise ClientError("rate_limited", "Too many requests. Please wait a moment and try again.")
            if self.listener is not None:
                live_task = asyncio.create_task(self._live())
            await self.send({"type": "ready", "live": self.listener is not None})
            if not await self._stream():
                return  # cancelled or disconnected: nothing is stored
            self.queue.put_nowait(None)
            if live_task is not None:
                with contextlib.suppress(asyncio.TimeoutError):
                    await asyncio.wait_for(self.live_done.wait(), LIVE_GRACE)
            await self.send({"type": self.result_type, self.result_type: await self.finish()})
            await self.ws.close(code=1000)
        except ClientError as err:
            await self.send({"type": "error", "code": err.code, "message": err.message})
            with contextlib.suppress(RuntimeError):
                await self.ws.close(code=1000)
        finally:
            if live_task is not None:
                live_task.cancel()
                with contextlib.suppress(asyncio.CancelledError, Exception):
                    await live_task

    async def _first_message(self) -> dict[str, Any]:
        try:
            data = json.loads(await asyncio.wait_for(self.ws.receive_text(), START_TIMEOUT))
        except (asyncio.TimeoutError, ValueError, KeyError, TypeError) as exc:
            raise ClientError("bad_request", "Please try again.") from exc
        if not isinstance(data, dict) or data.get("type") != "start":
            raise ClientError("bad_request", "Please try again.")
        return data

    async def _stream(self) -> bool:
        """Receive audio until Stop (True) or cancel/disconnect (False)."""
        while True:
            msg = await self.ws.receive()
            if msg["type"] == "websocket.disconnect":
                return False
            chunk = msg.get("bytes")
            if chunk is not None:
                if len(chunk) > MAX_FRAME or len(chunk) % 2:
                    raise ClientError("bad_request", "Please try again.")
                chunk = chunk[: self.max_bytes - len(self.pcm)]
                self.pcm.extend(chunk)
                self.queue.put_nowait(chunk)
                if len(self.pcm) >= self.max_bytes:
                    return True  # the longest reply we accept: finish it like Stop
                continue
            try:
                kind = json.loads(msg.get("text") or "{}").get("type")
            except (ValueError, AttributeError):
                kind = None
            if kind == "stop":
                return True
            if kind == "cancel":
                with contextlib.suppress(RuntimeError):
                    await self.ws.close(code=1000)
                return False

    async def _live(self) -> None:
        assert self.listener is not None
        try:
            async with self.listener.open() as session:
                await self.send({"type": "live", "on": True})

                async def pump() -> None:
                    while (chunk := await self.queue.get()) is not None:
                        await session.send_audio(chunk)
                    await session.finish()

                pumper = asyncio.create_task(pump())
                try:
                    async for event in session.events():
                        if isinstance(event, Heard):
                            if event.complete:
                                self.heard = event.text
                            else:
                                log.info("listen_incomplete")  # the recording is transcribed again
                            break
                        self.caption = event
                        await self.send({"type": "caption", "text": self.caption.strip()})
                finally:
                    pumper.cancel()
                    with contextlib.suppress(asyncio.CancelledError, Exception):
                        await pumper
        except asyncio.CancelledError:
            raise
        except Exception as exc:  # noqa: BLE001 - streaming is the fast path; the audio is still transcribed
            log.warning("listen_unavailable", error=type(exc).__name__)
            await self.send({"type": "live", "on": False})
        finally:
            self.live_done.set()

    async def transcript(self) -> str:
        """Her words: the stream's final transcript, else the recording sent to Saaras' REST endpoint.
        In offline mode (no Saaras at all) there is none, and the rules checker uses its demo reply."""
        pcm = bytes(self.pcm)
        level = {"seconds": round(duration_ms(pcm, LISTEN_RATE) / 1000, 1), "peak_db": peak_db(pcm)}
        if self.heard:
            log.info("hearing", path="stream", words=len(self.heard.split()), **level)
            return self.heard
        transcriber = self.st.transcriber
        if transcriber is None:
            if self.st.evaluator.name != "rules":
                log.warning("hearing", path="off", hint="SARVAM_API_KEY is empty", **level)
                raise ClientError("unavailable", HEARING_OFF)
            # Offline demo only (rules checker): there is no speech recognition to trust or replace.
            return self.caption.strip()
        if not pcm or peak(pcm) == 0:  # nothing from the microphone at all: nothing to send
            log.info("hearing", path="silent", words=0, **level)
            return ""
        # The stream gave nothing (unavailable, cut short, or no words in it): the whole recording goes to
        # Saaras' REST endpoint, raised first if it is quiet.
        try:
            words = await transcriber.transcribe_pcm(pcm)
        except SpeechUnavailable:
            log.warning("hearing", path="rest", failed=True, **level)
            raise ClientError("unavailable", "Couldn’t hear that just now. Please try again.") from None
        log.info("hearing", path="stream+rest" if self.heard is not None else "rest", words=len(words.split()), **level)
        return words


class ReplyBridge(Bridge):
    """Hear one reply: her words exactly as Saaras heard them, and a heard token. Nothing is checked or
    stored here; she reads the words first, may fix anything misheard, then sends them to be checked."""

    result_type = "heard"
    turn_id = ""
    demo_reply = ""
    uid = ""

    async def prepare(self, start: dict[str, Any]) -> None:
        turn_id = start.get("turnId")
        if not isinstance(turn_id, str) or not 0 < len(turn_id) <= 64 or self.moment_id is None:
            raise ClientError("bad_request", "Please try again.")
        self.turn_id = turn_id
        async with self.st.db.sessionmaker() as db:
            learner = await self.learner(db)
            self.uid = learner.uid
            journey = Journey(db, learner, tz=self.st.settings.school_timezone, ref_salt=self.st.link_secret)
            try:  # consent, and the line is current, before anything is sent to Saaras
                self.demo_reply = (await journey.line_context(self.moment_id, turn_id)).demo_reply
            except HTTPException as exc:
                raise client_error(exc) from None

    async def finish(self) -> dict[str, Any]:
        assert self.moment_id is not None
        words = (await self.transcript()).strip()
        if not words and self.pcm and self.st.transcriber is None and self.st.evaluator.name == "rules":
            words = self.demo_reply  # the offline demo, with no speech recognition at all
        token = make_token(self.st.link_secret, self.uid, self.moment_id, self.turn_id, words) if words else ""
        # The audio is dropped when this socket closes; only the transcript was ever used.
        return {"transcript": words, "heardToken": token}


class StoryBridge(Bridge):
    result_type = "story"
    max_seconds_attr = "max_story_seconds"

    async def prepare(self, start: dict[str, Any]) -> None:
        async with self.st.db.sessionmaker() as db:
            if (await self.learner(db)).consented_at is None:
                raise ClientError("consent_required", "Please read and accept how VANI works first")

    async def finish(self) -> dict[str, Any]:
        words = await self.transcript()
        coach = self.st.story_coach
        async with self.st.db.sessionmaker() as db:
            learner = await self.learner(db)
            ref = Journey(db, learner, ref_salt=self.st.link_secret).teacher_ref()
            try:
                result = await coach.coach(words, audio=bool(self.pcm), teacher_ref=ref)
            except EvaluationUnavailable:
                raise ClientError("unavailable", "Couldn’t listen to that just now. Please try again.") from None
            out = await save_story(
                db, learner, result, typed=False, evaluator=coach.name, tz=self.st.settings.school_timezone
            )
            await db.commit()
        return out.model_dump(mode="json", by_alias=True)
