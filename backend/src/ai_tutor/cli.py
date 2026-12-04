"""Operator commands.

ai-tutor create-admin <username>        (prompts for the password)
ai-tutor reset-admin-password <username>
ai-tutor seed-content [--file PATH]     (loads moments.json if the moments table is empty)
ai-tutor serve [--host H] [--port P]
ai-tutor audio-check [--save FILE.wav]  (voice, listening and checking against the real Sarvam + GPT-6 Luna)
ai-tutor make-link <uid> <name> [--centre C] [--base URL]   (a signed /in link, for testing)
ai-tutor link-secret                    (prints the key Buddy's World signs links with)
ai-tutor check-link "<link>"            (says whether a /in link is good, and if not, why)
"""

from __future__ import annotations

import argparse
import asyncio
import getpass
import sys
from pathlib import Path
from urllib.parse import urlencode

from sqlalchemy import func, select

from .config import get_settings
from .db import Database
from .migrate import upgrade_to_head
from .models import AdminUser
from .security.links import signed_entry_url
from .security.passwords import hash_password, password_problem
from .services.content import seed_if_empty
from .services.link_secret import resolve_link_secret


def _ask_password() -> str:
    while True:
        pw = getpass.getpass("Password (12+ chars, upper + lower + digit): ")
        if problem := password_problem(pw):
            print(problem)
            continue
        if getpass.getpass("Repeat password: ") != pw:
            print("Passwords don't match.")
            continue
        return pw


async def _create_admin(username: str, password: str, reset: bool) -> int:
    settings = get_settings()
    await asyncio.to_thread(upgrade_to_head, settings.database_url)
    db = Database(settings.database_url)
    async with db.sessionmaker() as s:
        existing = await s.scalar(select(AdminUser).where(func.lower(AdminUser.username) == username.lower()))
        if existing and not reset:
            print(f"Admin '{username}' already exists. Use reset-admin-password.")
            return 1
        if not existing and reset:
            print(f"No admin called '{username}'.")
            return 1
        if existing:
            existing.password_hash, existing.failed_logins, existing.locked_until = hash_password(password), 0, None
        else:
            s.add(AdminUser(username=username, password_hash=hash_password(password)))
        await s.commit()
    await db.dispose()
    print(f"Admin '{username}' {'updated' if reset else 'created'}. Sign in at /admin.")
    return 0


async def _admin_count() -> int:
    db = Database(get_settings().database_url)
    async with db.sessionmaker() as s:
        print(await s.scalar(select(func.count()).select_from(AdminUser)))
    await db.dispose()
    return 0


async def _seed(path: Path) -> int:
    settings = get_settings()
    await asyncio.to_thread(upgrade_to_head, settings.database_url)
    db = Database(settings.database_url)
    async with db.sessionmaker() as s:
        n = await seed_if_empty(s, path)
        await s.commit()
    await db.dispose()
    print(f"Seeded {n} moments." if n else "Moments already present; nothing to do.")
    return 0


async def _link_secret() -> tuple[str, str]:
    settings = get_settings()
    if settings.link_secret_usable:
        return settings.entry_link_secret, "env"
    await asyncio.to_thread(upgrade_to_head, settings.database_url)
    db = Database(settings.database_url)
    async with db.sessionmaker() as s:
        found = await resolve_link_secret(s, settings)
    await db.dispose()
    return found


_EXPLAIN = {
    "missing": "The link has no ts/sig: it isn't signed. Buddy's World must add ts and sig (docs/HOST-INTEGRATION.md).",
    "malformed": "ts must be digits (Unix time) and sig 64 hex characters.",
    "bad_signature": "The signature doesn't match. Either Buddy's World signs with a different key than this "
    "deployment (compare with `link-secret`), or it signs different text: sign the raw values "
    "uid\\nname\\ncentre\\nts (before URL-encoding, centre empty when absent).",
    "expired": "The signature is right, but the link is older than allowed. Make links when she taps ELSA, "
    "not in advance; or a clock is behind.",
    "from_future": "The signature is right, but ts is ahead of this server's clock. One of the clocks is wrong "
    "(Docker Desktop's clock drifts after a laptop sleeps: restart Docker).",
}


def _check_link(link: str) -> int:
    import time as _time

    from .security.links import check_entry, link_params

    settings = get_settings()
    secret, source = asyncio.run(_link_secret())
    params = link_params(link)
    print(f"server time (UTC): {_time.strftime('%Y-%m-%d %H:%M:%S', _time.gmtime())}")
    print(f"key: {'ENTRY_LINK_SECRET' if source == 'env' else source}")
    if not secret:
        print("No key: development accepts unsigned links, so any /in link works.")
        return 0
    check = check_entry(
        secret,
        params.get("uid", ""),
        params.get("name", ""),
        params.get("centre") or None,
        params.get("ts"),
        params.get("sig"),
        max_age=settings.entry_link_max_age_seconds,
        skew=settings.entry_link_clock_skew_seconds,
    )
    if check.age_seconds is not None:
        unit = " (ts in milliseconds)" if check.milliseconds else ""
        print(f"link age: {check.age_seconds} s{unit}; allowed: up to {settings.entry_link_max_age_seconds} s")
    if check.ok:
        print("OK: this link opens ELSA.")
        return 0
    print(f"REFUSED ({check.problem}): {_EXPLAIN.get(check.problem or '', '')}")
    return 1


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(
        prog="ai-tutor", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    sub = ap.add_subparsers(dest="cmd", required=True)
    for name in ("create-admin", "reset-admin-password"):
        p = sub.add_parser(name)
        p.add_argument("username")
        p.add_argument("--password-stdin", action="store_true", help="read the password from stdin (automation)")
    sub.add_parser("migrate")
    sub.add_parser("admin-count")
    p = sub.add_parser("seed-content")
    p.add_argument("--file", type=Path, default=None)
    p = sub.add_parser("serve")
    p.add_argument("--host", default="127.0.0.1")
    p.add_argument("--port", type=int, default=8000)
    p = sub.add_parser("audio-check")
    p.add_argument("--save", type=Path, default=None, help="also write the synthesised line to this WAV file")
    p = sub.add_parser("make-link", help="print a signed /in link (valid for a few minutes)")
    p.add_argument("uid")
    p.add_argument("name")
    p.add_argument("--centre", default=None)
    p.add_argument("--base", default="http://localhost:8000")
    sub.add_parser("link-secret", help="print the key Buddy's World signs entry links with")
    p = sub.add_parser("check-link", help="say whether a /in link is good, and if not, why")
    p.add_argument("link")
    args = ap.parse_args(argv)

    if args.cmd in ("create-admin", "reset-admin-password"):
        pw = sys.stdin.readline().rstrip("\n") if args.password_stdin else _ask_password()
        if problem := password_problem(pw):
            print(problem)
            return 1
        return asyncio.run(_create_admin(args.username, pw, reset=args.cmd == "reset-admin-password"))
    if args.cmd == "migrate":
        from .migrate import upgrade_to_head

        upgrade_to_head(get_settings().database_url)
        return 0
    if args.cmd == "make-link":
        secret, _ = asyncio.run(_link_secret())
        if not secret:
            query = urlencode({"uid": args.uid, "name": args.name, **({"centre": args.centre} if args.centre else {})})
            print(f"{args.base.rstrip('/')}/in?{query}")
            print("(unsigned: development accepts links without a signature)", file=sys.stderr)
            return 0
        print(signed_entry_url(args.base, secret, args.uid, args.name, args.centre))
        return 0
    if args.cmd == "check-link":
        return _check_link(args.link)
    if args.cmd == "link-secret":
        secret, source = asyncio.run(_link_secret())
        if not secret:
            print("No key: development accepts unsigned links. Production makes one on first start.", file=sys.stderr)
            return 1
        print(secret)
        print(
            f"(from {'ENTRY_LINK_SECRET' if source == 'env' else 'this deployment, generated on first start'})",
            file=sys.stderr,
        )
        return 0
    if args.cmd == "admin-count":
        return asyncio.run(_admin_count())
    if args.cmd == "seed-content":
        return asyncio.run(_seed(args.file or get_settings().content_file))
    if args.cmd == "audio-check":
        from .services.audio_check import run

        return asyncio.run(run(get_settings(), save=args.save))
    if args.cmd == "serve":
        import uvicorn

        uvicorn.run("ai_tutor.asgi:app", host=args.host, port=args.port, proxy_headers=True, forwarded_allow_ips="*")
        return 0
    return 1


if __name__ == "__main__":
    sys.exit(main())
