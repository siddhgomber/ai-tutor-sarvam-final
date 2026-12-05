"""Heard tokens: proof that the server heard her say a reply, so what is checked was spoken first.

After she stops recording, Saaras' words come back to her with a token (``/moments/{id}/listen`` or the
``heard`` message on ``/ws/practice/{id}``). She reads them, may fix anything that was misheard, and sends
them with the token (``/moments/{id}/replies``). The token is an HMAC (the deployment's link key) over her,
the moment, the line, an expiry and a hash of the words as heard, so:

* it can't be made up, or used by another learner, for another moment or for another line;
* it expires after TOKEN_SECONDS;
* the server knows by itself whether she changed the words (an edited reply is stored as typed).

Neither the words nor the token are logged.
"""

from __future__ import annotations

import hashlib
import hmac
import time

TOKEN_SECONDS = 10 * 60


def words_hash(transcript: str) -> str:
    return hashlib.sha256(" ".join(transcript.split()).encode()).hexdigest()[:16]


def _mac(secret: str, uid: str, moment_id: str, turn_id: str, expires: int, digest: str) -> str:
    message = f"heard|{uid}|{moment_id}|{turn_id}|{expires}|{digest}".encode()
    return hmac.new(secret.encode(), message, hashlib.sha256).hexdigest()[:32]


def make_token(secret: str, uid: str, moment_id: str, turn_id: str, transcript: str, now: float | None = None) -> str:
    expires = int(now if now is not None else time.time()) + TOKEN_SECONDS
    digest = words_hash(transcript)
    return f"{expires}.{digest}.{_mac(secret, uid, moment_id, turn_id, expires, digest)}"


def check_token(
    secret: str, uid: str, moment_id: str, turn_id: str, token: str, transcript: str, now: float | None = None
) -> bool | None:
    """None if the token is not valid (made up, expired, another learner, moment or line); else whether she
    edited the words she was shown (True) or sent them as heard (False)."""
    try:
        raw_expires, digest, mac = token.split(".")
        expires = int(raw_expires)
    except (ValueError, AttributeError):
        return None
    current = now if now is not None else time.time()
    if expires < int(current) or expires > current + TOKEN_SECONDS + 60:
        return None
    if not hmac.compare_digest(mac, _mac(secret, uid, moment_id, turn_id, expires, digest)):
        return None
    return words_hash(transcript) != digest
