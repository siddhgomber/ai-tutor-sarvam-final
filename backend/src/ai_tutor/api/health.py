"""Liveness / readiness for Docker, Kubernetes or a load balancer."""

from __future__ import annotations

import os

from fastapi import APIRouter, Request, Response
from sqlalchemy import text

from .. import __version__
from ..deps import AppState, state

router = APIRouter(prefix="/api", tags=["health"])


def release() -> str:
    """The deployed commit, when the host tells us (Railway, Render) or RELEASE is set; else "dev"."""
    for name in ("RELEASE", "RAILWAY_GIT_COMMIT_SHA", "RENDER_GIT_COMMIT", "SOURCE_COMMIT"):
        if value := os.environ.get(name, "").strip():
            return value[:12]
    return "dev"


@router.get("/health")
async def health() -> dict[str, object]:
    return {"ok": True, "version": __version__, "release": release()}


@router.get("/ready")
async def ready(request: Request, response: Response) -> dict[str, object]:
    st = state(request)
    try:
        async with st.db.engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
    except Exception:  # noqa: BLE001 - report "unavailable", never leak
        response.status_code = 503
        return {"ok": False, "database": "unavailable"}
    return {
        "ok": True,
        "database": "ok",
        "database_kind": st.db.engine.dialect.name,  # "postgresql" in production
        "database_fallback": st.settings.sqlite_fallback,  # True: no PostgreSQL configured, running on SQLite
        "signed_links": st.link_secret_source,  # env | generated | none
        "evaluator": st.evaluator.name,
        "hearing": hearing(st),
    }


def hearing(st: AppState) -> str:
    """How VANI hears her: "saaras" (live stream + REST), "saaras-rest" (uploads only), "demo" (offline
    rules checker, no speech recognition) or "off" (the real checker with no Sarvam key: nothing is heard)."""
    if st.transcriber is not None:
        return "saaras" if st.listener is not None else "saaras-rest"
    return "demo" if st.evaluator.name == "rules" else "off"
