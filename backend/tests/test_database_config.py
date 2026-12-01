"""Production prefers PostgreSQL but falls back to SQLite; host-style URLs are accepted."""

from __future__ import annotations

import pytest

from ai_tutor.config import Settings

SECRET = "s" * 32


def make(**kw: object) -> Settings:
    kw.setdefault("entry_link_secret", SECRET)
    return Settings(_env_file=None, **kw)  # type: ignore[arg-type,call-arg]


def test_production_falls_back_to_sqlite_without_postgres() -> None:
    s = make(environment="production")  # no DATABASE_URL: the SQLite default
    assert s.is_sqlite and s.sqlite_fallback
    s = make(environment="production", database_url="  ")  # DATABASE_URL= from an unresolved host reference
    assert s.is_sqlite and s.sqlite_fallback
    assert not make(environment="production", database_url="postgres://u:p@db/tutor").sqlite_fallback
    assert not make(environment="development").sqlite_fallback


def test_host_style_postgres_urls_use_asyncpg() -> None:
    s = make(environment="production", database_url="postgres://u:p@db.internal:5432/tutor")
    assert s.database_url == "postgresql+asyncpg://u:p@db.internal:5432/tutor" and not s.is_sqlite
    s = make(environment="production", database_url="postgresql://u:p@host/tutor?sslmode=require")
    assert s.database_url == "postgresql+asyncpg://u:p@host/tutor?ssl=require"
    s = make(environment="production", database_url="postgresql+asyncpg://u:p@db:5432/tutor")
    assert s.database_url == "postgresql+asyncpg://u:p@db:5432/tutor"


def test_link_secret_is_optional_and_never_stops_startup() -> None:
    url = "postgresql+asyncpg://u:p@db:5432/tutor"
    # Empty is fine everywhere: production makes its own key at startup (tests/test_entry_and_security.py).
    assert not make(environment="production", database_url=url, entry_link_secret="").link_secret_usable
    assert make(environment="production", database_url=url, entry_link_secret="r" * 30).link_secret_usable
    # Too short to trust: still starts, and the deployment's own key is used instead.
    assert not make(environment="production", database_url=url, entry_link_secret="too-short").link_secret_usable


def test_origin_lists_from_the_environment(monkeypatch: pytest.MonkeyPatch) -> None:
    """Compose passes EMBED_ORIGINS= when it isn't set: that must mean "none", not a crash."""
    monkeypatch.setenv("EMBED_ORIGINS", "")
    monkeypatch.setenv("ALLOWED_ORIGINS", "https://a.example, https://b.example")
    s = Settings(_env_file=None)  # type: ignore[call-arg]
    assert s.embed_origins == [] and s.allowed_origins == ["https://a.example", "https://b.example"]
