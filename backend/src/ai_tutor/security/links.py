"""Signed entry links from the host app (Buddy's World).

The host signs what it sends with a shared secret, so nobody can open VANI as another teacher by
editing the URL:

    message = f"{uid}\\n{name}\\n{centre or ''}\\n{ts}"        (UTF-8; ts = Unix time in seconds)
    sig     = hex(HMAC-SHA256(ENTRY_LINK_SECRET, message))
    /in?uid=…&name=…&centre=…&ts=…&sig=…

A link is good for a few minutes (clocks may drift a little either way). ts may be in seconds or, as
Java's currentTimeMillis gives it, milliseconds; the signature covers it exactly as sent.
"""

from __future__ import annotations

import hashlib
import hmac
import time
from dataclasses import dataclass
from urllib.parse import parse_qs, urlencode, urlsplit

CLOCK_SKEW_SECONDS = 120  # default allowance for a host clock that runs ahead (Docker on a laptop drifts)
MS_THRESHOLD = 10**11  # a ts above this is milliseconds (Java's currentTimeMillis), not seconds


@dataclass(frozen=True)
class LinkCheck:
    """Why a link can't be trusted, with details safe to log (never the key, uid or name)."""

    problem: str | None  # None | "missing" | "malformed" | "expired" | "from_future" | "bad_signature"
    age_seconds: int | None = None  # now - ts (negative: the link is from the future)
    milliseconds: bool = False  # ts was sent in milliseconds (accepted)

    @property
    def ok(self) -> bool:
        return self.problem is None


def entry_message(uid: str, name: str, centre: str | None, ts: int | str) -> bytes:
    return f"{uid}\n{name}\n{centre or ''}\n{ts}".encode()


def sign_entry(secret: str, uid: str, name: str, centre: str | None, ts: int | str) -> str:
    return hmac.new(secret.encode(), entry_message(uid, name, centre, ts), hashlib.sha256).hexdigest()


def check_entry(
    secret: str,
    uid: str,
    name: str,
    centre: str | None,
    ts: str | None,
    sig: str | None,
    *,
    max_age: int,
    skew: int = CLOCK_SKEW_SECONDS,
    now: float | None = None,
) -> LinkCheck:
    """Check a signed link. The signature covers ts exactly as sent (seconds, or milliseconds)."""
    if not ts or not sig:
        return LinkCheck("missing")
    if not ts.isdigit() or len(ts) > 15 or len(sig) != 64:
        return LinkCheck("malformed")
    raw = int(ts)
    ms = raw > MS_THRESHOLD
    stamp = raw // 1000 if ms else raw
    current = time.time() if now is None else now
    age = int(current - stamp)
    expected = sign_entry(secret, uid, name, centre, ts)
    if not hmac.compare_digest(expected, sig.lower()):
        return LinkCheck("bad_signature", age, ms)
    if -age > skew:
        return LinkCheck("from_future", age, ms)
    if age > max_age:
        return LinkCheck("expired", age, ms)
    return LinkCheck(None, age, ms)


def entry_problem(
    secret: str,
    uid: str,
    name: str,
    centre: str | None,
    ts: str | None,
    sig: str | None,
    *,
    max_age: int,
    now: float | None = None,
) -> str | None:
    """Why a link can't be trusted, or None (see check_entry)."""
    return check_entry(secret, uid, name, centre, ts, sig, max_age=max_age, now=now).problem


def signed_entry_url(base: str, secret: str, uid: str, name: str, centre: str | None, ts: int | None = None) -> str:
    stamp = int(time.time()) if ts is None else ts
    params = {"uid": uid, "name": name}
    if centre:
        params["centre"] = centre
    params["ts"] = str(stamp)
    params["sig"] = sign_entry(secret, uid, name, centre, stamp)
    return f"{base.rstrip('/')}/in?{urlencode(params)}"


def link_params(url: str) -> dict[str, str]:
    """The /in parameters of a pasted link (for `ai-tutor check-link`)."""
    query = parse_qs(urlsplit(url.strip()).query, keep_blank_values=True)
    return {k: v[0] for k, v in query.items() if v}
