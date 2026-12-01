"""The key that signs Buddy's World entry links.

ENTRY_LINK_SECRET wins when it is set. Otherwise a production runtime makes its own random key on first
start and keeps it in the database (app_settings), so a fresh container needs no setup and restarts keep
the same key. Share the key with Buddy's World from the admin console (Settings) or
`python -m ai_tutor link-secret`. Never logged.
"""

from __future__ import annotations

import secrets
from typing import Literal

from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from ..config import Settings
from ..logs import log
from ..models import AppSetting

LINK_SECRET_KEY = "entry_link_secret"  # noqa: S105 - the app_settings row name
Source = Literal["env", "generated", "none"]


def new_secret() -> str:
    return secrets.token_urlsafe(48)  # 64 characters


async def stored_secret(session: AsyncSession) -> str:
    row = await session.get(AppSetting, LINK_SECRET_KEY)
    value = row.value if row else None
    return value.get("secret", "") if isinstance(value, dict) else ""


async def ensure_stored_secret(session: AsyncSession) -> str:
    """The stored key, made (and committed) on first use. Safe when two instances start together."""
    if found := await stored_secret(session):
        return found
    session.add(AppSetting(key=LINK_SECRET_KEY, value={"secret": new_secret()}))
    try:
        await session.commit()
    except IntegrityError:  # another instance won the race: use its key
        await session.rollback()
    secret = await stored_secret(session)
    log.info("entry_link_secret_ready", source="generated")  # never the key itself
    return secret


async def resolve_link_secret(session: AsyncSession, settings: Settings) -> tuple[str, Source]:
    """The key /in checks, and where it came from. Development without a key accepts unsigned links."""
    if settings.entry_link_secret:
        return settings.entry_link_secret, "env"
    if settings.environment == "production" and not settings.allow_unsigned_entry:
        return await ensure_stored_secret(session), "generated"
    return "", "none"
