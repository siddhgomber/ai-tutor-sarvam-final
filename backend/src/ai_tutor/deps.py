"""Shared app state and FastAPI dependencies (DB session, learner/admin identity)."""

from __future__ import annotations

import time
from collections import deque
from collections.abc import AsyncIterator
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Annotated

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from .config import Settings
from .db import Database, utcnow
from .logs import log
from .models import AdminSession, AdminUser, Learner, LearnerSession
from .security.ratelimit import RateLimiter
from .security.tokens import hash_token
from .services.english import TestMarker
from .services.evaluator import Evaluator
from .services.listen import Listener, Transcriber
from .services.story import StoryCoach
from .services.voice import VoiceService


class EntryEvents:
    """The last few hundred sign-in problems, in memory (reason and timing only; no ids or names), so the
    admin console can say why links fail."""

    def __init__(self, size: int = 500) -> None:
        self._items: deque[tuple[float, str, int | None, bool]] = deque(maxlen=size)

    def add(self, reason: str, age_seconds: int | None = None, milliseconds: bool = False) -> None:
        self._items.append((time.time(), reason, age_seconds, milliseconds))

    def summary(self, hours: float = 24) -> dict[str, object]:
        since = time.time() - hours * 3600
        recent = [x for x in self._items if x[0] >= since]
        counts: dict[str, int] = {}
        for _, reason, _, _ in recent:
            counts[reason] = counts.get(reason, 0) + 1
        last = recent[-1] if recent else None
        return {
            "counts": counts,
            "last_reason": last[1] if last else None,
            "last_age_seconds": last[2] if last else None,
            "last_at": datetime.fromtimestamp(last[0], timezone.utc).isoformat() if last else None,
            "milliseconds": any(x[3] for x in recent),
        }


@dataclass
class AppState:
    settings: Settings
    db: Database
    evaluator: Evaluator
    voice: VoiceService
    story_coach: StoryCoach
    test_marker: TestMarker | None = None  # marks the onboarding English test (GPT-6 Luna, or rules offline)
    listener: Listener | None = None  # Saaras streaming (live captions)
    transcriber: Transcriber | None = None  # Saaras REST (uploads, and when the stream gave nothing)
    limits: dict[str, RateLimiter] = field(default_factory=dict)
    # Signs /in links: ENTRY_LINK_SECRET, or the key this deployment generated (set at startup).
    entry_events: EntryEvents = field(default_factory=lambda: EntryEvents())
    link_secret: str = ""
    link_secret_source: str = "none"  # noqa: S105 - a label, not a secret


def state(request: Request) -> AppState:
    st: AppState = request.app.state.ai_tutor
    return st


async def get_db(request: Request) -> AsyncIterator[AsyncSession]:
    async for session in state(request).db.session():
        yield session


DB = Annotated[AsyncSession, Depends(get_db)]


_LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1"}
_warned_plain_http = False


def cookie_secure(request: Request, settings: Settings) -> bool:
    """Secure cookies when configured, but only where a browser can keep them: over HTTPS, or on localhost.
    On plain http:// (a phone or emulator on the LAN, an app WebView) a Secure cookie is silently dropped and
    sign-in fails, so it is sent without Secure there, with a warning in the log."""
    global _warned_plain_http
    if not settings.secure_cookies:
        return False
    host = (request.url.hostname or "").lower()
    if request.url.scheme == "https" or host in _LOCAL_HOSTS or host.endswith(".localhost"):
        return True
    if not _warned_plain_http:
        _warned_plain_http = True
        log.warning(
            "cookie_plain_http",
            hint="VANI is served over plain http on a non-localhost address, so its cookies can't be Secure. "
            "Use HTTPS (a reverse proxy) for real use.",
        )
    return False


def client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def limit(request: Request, name: str, key: str) -> None:
    limiter = state(request).limits[name]
    if not limiter.allow(key):
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            "Too many requests. Please wait a moment and try again.",
            headers={"Retry-After": str(limiter.retry_after(key))},
        )


# ---- learners (cookie from /in) -----------------------------------------------------------


async def learner_for_token(token: str | None, settings: Settings, db: AsyncSession) -> Learner | None:
    """Resolve a learner session cookie (HTTP requests and the practice WebSocket share this)."""
    if not token or len(token) > 200:
        return None
    now = utcnow()
    row = await db.scalar(
        select(LearnerSession)
        .where(LearnerSession.token_hash == hash_token(token), LearnerSession.expires_at > now)
        .options(selectinload(LearnerSession.learner))
    )
    if row is None:
        return None
    # Sliding expiry (bounded by the absolute cap), and last-seen, at most once a minute.
    if now - row.last_used_at > timedelta(minutes=1):
        cap = row.created_at + timedelta(days=settings.session_absolute_days)
        row.last_used_at = now
        row.expires_at = min(now + timedelta(hours=settings.session_ttl_hours), cap)
        row.learner.last_seen_at = now
    return row.learner


async def learner_from_cookie(request: Request, db: AsyncSession) -> Learner | None:
    settings = state(request).settings
    return await learner_for_token(request.cookies.get(settings.session_cookie), settings, db)


async def current_learner(request: Request, db: DB) -> Learner:
    learner = await learner_from_cookie(request, db)
    if learner is None:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Session not available")
    return learner


CurrentLearner = Annotated[Learner, Depends(current_learner)]


# ---- admins ---------------------------------------------------------------------------------


async def current_admin(request: Request, db: DB) -> AdminUser:
    settings = state(request).settings
    token = request.cookies.get(settings.admin_cookie)
    if token and len(token) <= 200:
        row = await db.scalar(
            select(AdminSession).where(AdminSession.token_hash == hash_token(token), AdminSession.expires_at > utcnow())
        )
        if row is not None:
            admin = await db.get(AdminUser, row.admin_id)
            if admin is not None and admin.is_active:
                return admin
            await db.execute(delete(AdminSession).where(AdminSession.token_hash == row.token_hash))
    raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Sign in to the admin console")


CurrentAdmin = Annotated[AdminUser, Depends(current_admin)]
