"""Settings from environment / backend/.env (never hard-code secrets)."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Annotated, Literal

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]
ROOT_DIR = BACKEND_DIR.parent
MIN_LINK_SECRET = 16  # shorter ENTRY_LINK_SECRET values are ignored (the app makes its own key)
GOOD_LINK_SECRET = 32  # recommended length; between 16 and 31 works with a warning
DEFAULT_SQLITE_URL = f"sqlite+aiosqlite:///{(BACKEND_DIR / 'data' / 'tutor.db').as_posix()}"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=BACKEND_DIR / ".env", env_file_encoding="utf-8", extra="ignore")

    environment: Literal["development", "production", "test"] = "development"
    log_level: str = "INFO"
    log_json: bool = True

    # Database: PostgreSQL in production, e.g. postgresql+asyncpg://tutor:secret@db:5432/tutor.
    # With no DATABASE_URL the app falls back to SQLite in backend/data (zero setup). In production that
    # file lives inside the container, so mount a volume at /app/backend/data or add PostgreSQL.
    database_url: str = DEFAULT_SQLITE_URL
    db_echo: bool = False
    # Silences the startup warning about running production on SQLite (a single small server with a volume).
    allow_sqlite_in_production: bool = False
    # How long startup waits for a configured PostgreSQL to accept connections before giving up.
    database_wait_seconds: float = 60
    auto_migrate: bool = True  # run `alembic upgrade head` at startup (single-instance deployments)

    # Gemini (same key format as the Live tutor: JSON list, comma or newline separated)
    gemini_api_keys: str = ""
    gemini_backend: Literal["auto", "gemini", "vertex", "vertex-adc"] = "auto"
    gemini_api_version: str = "v1beta"  # google-genai 3.x defaults to v1
    # Fallback checker: a comma-separated chain, tried in order (free-tier quota is per model)
    gemini_eval_model: str = "gemini-flash-latest,gemini-flash-lite-latest"
    gemini_timeout_seconds: float = 30.0
    # "rules" = offline rule-based evaluator (tests, demos without a key)
    evaluator: Literal["gemini", "rules"] = "gemini"

    # Realtime audio (Gemini Live, native audio — same model and voices as the Live tutor)
    gemini_live_model: str = "gemini-3.8-live"
    voice_enabled: bool = True  # parent/coach lines spoken by Gemini (else the browser's voice)
    parent_voice: str = "Kore"  # mothers and other parents
    parent_voice_male: str = "Charon"  # fathers, "Mr. …" (from the character's name or role)
    coach_voice: str = "Aoede"  # ELSA, and the teacher's model answers
    voice_cache_dir: Path = BACKEND_DIR / "data" / "voice"
    voice_prewarm: bool = True  # synthesise every published line in the background at startup
    voice_rate_per_minute: int = 60
    live_listen: bool = True  # stream the teacher's reply to Gemini Live for realtime captions
    max_listen_seconds: int = 60
    max_story_seconds: int = 120  # "Tell me what happened"

    # Programme (school days, streak, nudges) run on the school's clock
    school_timezone: str = "Asia/Kolkata"
    # The host app (Buddy's World) fetches due nudges from /api/host/nudges with this bearer key.
    # Empty = the feed is off.
    host_api_key: str = ""

    # Signed entry links: Buddy's World opens /in?uid=..&name=..[&centre=..]&ts=<unix s>&sig=<hex> where
    # sig = HMAC-SHA256(key, "uid\nname\ncentre\nts") (docs/HOST-INTEGRATION.md). Production always checks
    # signatures: with ENTRY_LINK_SECRET empty, each deployment makes its own key on first start and keeps
    # it in the database (services/link_secret.py). Empty in development = unsigned links are accepted.
    entry_link_secret: str = ""
    entry_link_max_age_seconds: int = 300
    # How far ahead of this server's clock a link's ts may be (the host's clock, or a drifting laptop's).
    entry_link_clock_skew_seconds: int = 120
    # Production escape hatch for a closed demo with no host app. Never on a real server.
    allow_unsigned_entry: bool = False

    # Learner sessions: the host app opens /in?uid=..&name=.. → HttpOnly cookie
    session_cookie: str = "ai_tutor_session"
    session_ttl_hours: float = 24 * 7  # sliding: renewed while the learner is active
    session_absolute_days: float = 30  # hard cap, then enter the uid again
    cookie_secure: bool | None = None  # None = auto (Secure in production)
    in_per_minute_ip: int = 30

    # Admin console (username + password)
    admin_cookie: str = "ai_tutor_admin"
    admin_session_hours: float = 8
    admin_login_per_minute_ip: int = 5
    lockout_after_failures: int = 8
    lockout_minutes: int = 15
    # First admin for container deployments (Docker, Render): created at startup when no admin
    # exists yet, then ignored. Remove both once you have signed in.
    admin_bootstrap_username: str = ""
    admin_bootstrap_password: str = ""

    # Limits
    reply_rate_per_minute: int = 20
    max_audio_mb: float = 10

    # Comma-separated in the environment (NoDecode: never parsed as JSON, so EMBED_ORIGINS= is just empty).
    allowed_origins: Annotated[list[str], NoDecode] = Field(default_factory=list)
    # Sites allowed to show the app inside an <iframe> (e.g. the host app's web origin). Empty = never
    # framed (X-Frame-Options: DENY). When set, the session cookie becomes SameSite=None; Secure.
    embed_origins: Annotated[list[str], NoDecode] = Field(default_factory=list)
    max_request_mb: float = 12
    frontend_dist: Path = ROOT_DIR / "dist"
    content_file: Path = ROOT_DIR / "content" / "moments.json"

    @field_validator("allowed_origins", "embed_origins", mode="before")
    @classmethod
    def _split(cls, v: object) -> object:
        if isinstance(v, str):
            return [o.strip() for o in v.split(",") if o.strip()]
        return v

    @field_validator("database_url", mode="before")
    @classmethod
    def _database_url(cls, v: object) -> object:
        """Accept the URL hosts hand out (postgres://…, postgresql://…?sslmode=require) and use asyncpg."""
        if not isinstance(v, str):
            return v
        url = v.strip()
        if not url:
            return DEFAULT_SQLITE_URL  # DATABASE_URL= (an unresolved host reference) → SQLite fallback
        for prefix in ("postgres://", "postgresql://"):
            if url.startswith(prefix):
                url = "postgresql+asyncpg://" + url[len(prefix) :]
                break
        if url.startswith("postgresql+asyncpg://"):
            # asyncpg spells libpq's sslmode as ssl
            url = url.replace("sslmode=", "ssl=")
        return url

    @property
    def link_secret_usable(self) -> bool:
        """A set ENTRY_LINK_SECRET is used when it has 16+ characters (32+ recommended; shorter ones are
        ignored with a warning and the deployment's own key is used instead). Never a reason not to start."""
        return len(self.entry_link_secret) >= MIN_LINK_SECRET
        if len(self.entry_link_secret) < 32:
            raise ValueError(
                "Production needs signed entry links: set ENTRY_LINK_SECRET to a random string of 32+ characters "
                "and share it with Buddy's World (docs/HOST-INTEGRATION.md)."
            )
        return self

    @field_validator("school_timezone")
    @classmethod
    def _tz(cls, v: str) -> str:
        from zoneinfo import ZoneInfo

        ZoneInfo(v)  # raises for an unknown zone
        return v

    @property
    def secure_cookies(self) -> bool:
        if self.embed_origins:
            return True  # SameSite=None cookies must be Secure
        return self.environment == "production" if self.cookie_secure is None else self.cookie_secure

    @property
    def session_samesite(self) -> Literal["lax", "none"]:
        return "none" if self.embed_origins else "lax"

    @property
    def is_sqlite(self) -> bool:
        return self.database_url.startswith("sqlite")

    @property
    def sqlite_fallback(self) -> bool:
        """Production running on SQLite (no PostgreSQL configured): works, but warn loudly."""
        return self.environment == "production" and self.is_sqlite


@lru_cache
def get_settings() -> Settings:
    return Settings()
