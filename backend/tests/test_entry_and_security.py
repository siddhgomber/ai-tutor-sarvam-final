from __future__ import annotations

import time

from fastapi.testclient import TestClient

from ai_tutor.config import Settings
from ai_tutor.main import create_app
from ai_tutor.security.links import sign_entry, signed_entry_url

from .conftest import ADMIN_PASSWORD, CSRF, enter, make_settings

LINK_SECRET = "k" * 40


def test_entry_sets_httponly_cookie_and_redirects_to_bare_url(client: TestClient) -> None:
    r = client.get("/in", params={"uid": "t-1", "name": "  Priya   Sharma "}, follow_redirects=False)
    assert r.status_code == 303 and r.headers["location"] == "/?in=1"
    cookie = r.headers["set-cookie"]
    assert "ai_tutor_session=" in cookie and "HttpOnly" in cookie and "SameSite=lax" in cookie and "Path=/" in cookie
    assert r.headers["cache-control"] == "no-store" and r.headers["referrer-policy"] == "no-referrer"
    me = client.get("/api/me").json()
    assert me == {"uid": "t-1", "name": "Priya Sharma", "firstName": "Priya"}


def test_entry_rejects_bad_input(client: TestClient) -> None:
    for params in (
        {"uid": "", "name": "A"},
        {"uid": "a b", "name": "A"},
        {"uid": "../x", "name": "A"},
        {"uid": "ok", "name": "<script>"},
        {"uid": "x" * 200, "name": "A"},
    ):
        r = client.get("/in", params=params, follow_redirects=False)
        assert r.status_code == 400, params
        assert "set-cookie" not in r.headers


def test_same_uid_updates_name_and_keeps_progress(client: TestClient) -> None:
    enter(client, "t-2", "Old Name")
    client.post("/api/tutor/moments/morning-greeting/run", json={}, headers=CSRF)
    enter(client, "t-2", "New Name")
    assert client.get("/api/me").json()["name"] == "New Name"
    assert client.get("/api/tutor/progress").json()["moments"][0]["status"] == "in_progress"


def test_no_cookie_means_no_access(client: TestClient) -> None:
    assert client.get("/api/tutor/progress").status_code == 403
    page = client.get("/")
    assert page.status_code == 403 and "Session not available" in page.text


def test_pages_served_with_cookie_and_assets_cached(learner: TestClient) -> None:
    page = learner.get("/moments/morning-greeting")
    assert page.status_code == 200 and "<div id=root>" in page.text and page.headers["cache-control"] == "no-store"
    asset = learner.get("/assets/app.js")
    assert asset.status_code == 200 and "immutable" in asset.headers["cache-control"]
    traversal = learner.get("/assets/..%2F..%2F..%2Fpyproject.toml")
    assert traversal.status_code == 404 and "[project]" not in traversal.text


def test_admin_console_page_loads_without_learner_cookie(client: TestClient) -> None:
    assert client.get("/admin").status_code == 200
    assert client.get("/admin/learners").status_code == 200


def test_csrf_header_required_for_mutations(learner: TestClient) -> None:
    assert learner.post("/api/tutor/moments/morning-greeting/run", json={}).status_code == 403
    assert (
        learner.post(
            "/api/tutor/moments/morning-greeting/run", json={}, headers={**CSRF, "Origin": "https://evil.example"}
        ).status_code
        == 403
    )
    assert (
        learner.post(
            "/api/tutor/moments/morning-greeting/run", json={}, headers={**CSRF, "Origin": "http://testserver"}
        ).status_code
        == 200
    )


def test_security_headers(client: TestClient) -> None:
    r = client.get("/api/health")
    assert r.json()["ok"] is True
    for h in ("x-content-type-options", "referrer-policy", "x-frame-options", "permissions-policy", "x-request-id"):
        assert h in r.headers
    assert r.headers["cache-control"] == "no-store"


def test_sign_out_ends_session(learner: TestClient) -> None:
    assert learner.post("/api/signout", headers=CSRF).status_code == 204
    assert learner.get("/api/tutor/progress").status_code == 403


def test_entry_rate_limited(tmp_path) -> None:  # type: ignore[no-untyped-def]
    settings = make_settings(tmp_path, in_per_minute_ip=3)
    with TestClient(create_app(settings)) as c:
        codes = [
            c.get("/in", params={"uid": f"u{i}", "name": "A"}, follow_redirects=False).status_code for i in range(4)
        ]
    assert codes == [303, 303, 303, 429]


def test_secure_cookie_and_hsts_in_production(tmp_path) -> None:  # type: ignore[no-untyped-def]
    settings: Settings = make_settings(
        tmp_path, environment="production", allow_sqlite_in_production=True, entry_link_secret=LINK_SECRET
    )
    with TestClient(create_app(settings), base_url="https://tutor.example") as c:
        r = c.get(signed_entry_url("https://tutor.example", LINK_SECRET, "t", "A", None), follow_redirects=False)
        assert "Secure" in r.headers["set-cookie"]
        assert "strict-transport-security" in r.headers
        assert c.get("/api/docs").status_code in (403, 404)


def test_ready_reports_database(client: TestClient) -> None:
    body = client.get("/api/ready").json()
    assert body == {
        "ok": True,
        "database": "ok",
        "database_kind": body["database_kind"],
        "database_fallback": False,
        "signed_links": "none",  # development without ENTRY_LINK_SECRET accepts unsigned links
        "evaluator": "rules",
        "hearing": "demo",  # the offline checker: no speech recognition
    }
    assert body["database_kind"] in {"sqlite", "postgresql"}  # postgresql when TEST_DATABASE_URL is set


def test_framing_denied_by_default(client: TestClient) -> None:
    r = client.get("/api/health")
    assert r.headers["x-frame-options"] == "DENY" and "frame-ancestors 'none'" in r.headers["content-security-policy"]


def test_embedding_in_host_app(tmp_path) -> None:  # type: ignore[no-untyped-def]
    settings = make_settings(tmp_path, embed_origins="https://host.example")
    with TestClient(create_app(settings), base_url="https://tutor.example") as c:
        r = c.get("/in", params={"uid": "t", "name": "A"}, follow_redirects=False)
        assert "SameSite=none" in r.headers["set-cookie"] and "Secure" in r.headers["set-cookie"]
        assert "x-frame-options" not in r.headers
        assert "frame-ancestors 'self' https://host.example" in r.headers["content-security-policy"]


def test_oversized_request_rejected(learner: TestClient) -> None:
    r = learner.post(
        "/api/tutor/moments/morning-greeting/replies",
        content=b"x",
        headers={**CSRF, "Content-Length": str(50 * 1024 * 1024), "Content-Type": "application/octet-stream"},
    )
    assert r.status_code == 413


def test_streamed_upload_without_a_length_is_refused(learner: TestClient) -> None:
    def chunks():  # type: ignore[no-untyped-def]
        yield b"x" * 1024

    r = learner.post("/api/tutor/moments/morning-greeting/replies", content=chunks(), headers=CSRF)
    assert r.status_code == 411


def test_rate_limiter_forgets_old_keys() -> None:
    from ai_tutor.security.ratelimit import RateLimiter

    rl = RateLimiter(5, window_seconds=0.0)
    for i in range(10_050):
        rl.allow(f"k{i}")
    assert len(rl._hits) < 10_050  # stale keys were dropped


def test_signed_links_are_required_when_a_secret_is_set(tmp_path) -> None:  # type: ignore[no-untyped-def]
    settings = make_settings(tmp_path, entry_link_secret=LINK_SECRET)
    with TestClient(create_app(settings)) as c:
        # Unsigned, or signed with the wrong key, or edited after signing: refused, no cookie.
        now = int(time.time())
        bad = [
            {"uid": "t-9", "name": "Priya"},
            {"uid": "t-9", "name": "Priya", "ts": str(now), "sig": sign_entry("wrong-" * 8, "t-9", "Priya", None, now)},
            {"uid": "t-10", "name": "Priya", "ts": str(now), "sig": sign_entry(LINK_SECRET, "t-9", "Priya", None, now)},
            {"uid": "t-9", "name": "Priya", "ts": "soon", "sig": "x" * 64},
        ]
        for params in bad:
            r = c.get("/in", params=params, follow_redirects=False)
            assert r.status_code == 403 and "set-cookie" not in r.headers, params
        # Too old (beyond the 5-minute window) or from the future.
        for stamp in (now - 600, now + 600):
            params = {
                "uid": "t-9",
                "name": "Priya",
                "ts": str(stamp),
                "sig": sign_entry(LINK_SECRET, "t-9", "Priya", None, stamp),
            }
            assert c.get("/in", params=params, follow_redirects=False).status_code == 403
        # A fresh, correctly signed link (with a centre) gets in.
        r = c.get(
            signed_entry_url("http://testserver", LINK_SECRET, "t-9", "Priya Sharma", "pune-01"), follow_redirects=False
        )
        assert r.status_code == 303 and "ai_tutor_session=" in r.headers["set-cookie"]
        assert c.get("/api/me").json()["name"] == "Priya Sharma"


def test_first_admin_from_environment(tmp_path) -> None:  # type: ignore[no-untyped-def]
    settings = make_settings(tmp_path, admin_bootstrap_username="ops", admin_bootstrap_password=ADMIN_PASSWORD)
    with TestClient(create_app(settings)) as c:
        r = c.post("/api/admin/login", json={"username": "ops", "password": ADMIN_PASSWORD}, headers=CSRF)
        assert r.status_code == 200, r.text
    # Never overwrites: a second start with another password changes nothing.
    again = make_settings(
        tmp_path / "again",
        database_url=settings.database_url,
        admin_bootstrap_username="ops",
        admin_bootstrap_password="Another-Pass-123",
    )
    with TestClient(create_app(again)) as c:
        assert (
            c.post(
                "/api/admin/login", json={"username": "ops", "password": "Another-Pass-123"}, headers=CSRF
            ).status_code
            == 401
        )
        assert (
            c.post("/api/admin/login", json={"username": "ops", "password": ADMIN_PASSWORD}, headers=CSRF).status_code
            == 200
        )


def test_weak_bootstrap_password_is_ignored(tmp_path) -> None:  # type: ignore[no-untyped-def]
    settings = make_settings(tmp_path, admin_bootstrap_username="ops", admin_bootstrap_password="short")
    with TestClient(create_app(settings)) as c:
        assert (
            c.post("/api/admin/login", json={"username": "ops", "password": "short"}, headers=CSRF).status_code == 401
        )


def test_production_makes_and_keeps_its_own_link_key(tmp_path) -> None:  # type: ignore[no-untyped-def]
    """No ENTRY_LINK_SECRET and no PostgreSQL: the container still starts (SQLite fallback), makes its own key,
    refuses unsigned links, and keeps the same key across restarts."""
    settings = make_settings(tmp_path, environment="production", entry_link_secret="")
    if not settings.database_url.startswith("sqlite"):
        settings = make_settings(
            tmp_path / "pg", environment="production", entry_link_secret="", database_url=settings.database_url
        )
    with TestClient(create_app(settings), base_url="https://tutor.example") as c:
        ready = c.get("/api/ready").json()
        assert ready["signed_links"] == "generated"
        assert ready["database_fallback"] is settings.is_sqlite
        r = c.get("/in", params={"uid": "t-1", "name": "Priya"}, follow_redirects=False)
        assert r.status_code == 403 and "set-cookie" not in r.headers
        key = c.app.state.ai_tutor.link_secret  # type: ignore[attr-defined]
        assert len(key) >= 32
    with TestClient(create_app(settings), base_url="https://tutor.example") as c:  # a restart
        assert c.app.state.ai_tutor.link_secret == key  # type: ignore[attr-defined]
        r = c.get(signed_entry_url("https://tutor.example", key, "t-1", "Priya", None), follow_redirects=False)
        assert r.status_code == 303 and "ai_tutor_session=" in r.headers["set-cookie"]


def test_admin_can_reveal_the_link_key(tmp_path) -> None:  # type: ignore[no-untyped-def]
    settings = make_settings(
        tmp_path,
        entry_link_secret=LINK_SECRET,
        admin_bootstrap_username="ops",
        admin_bootstrap_password=ADMIN_PASSWORD,
    )
    with TestClient(create_app(settings)) as c:
        assert c.get("/api/admin/link-secret").status_code == 401
        r = c.post("/api/admin/login", json={"username": "ops", "password": ADMIN_PASSWORD}, headers=CSRF)
        assert r.status_code == 200
        info = c.get("/api/admin/link-secret").json()
        assert info["source"] == "env" and info["secret"] is None and info["ephemeral"] is False
        body = c.post("/api/admin/link-secret/reveal", headers=CSRF).json()
        assert body["source"] == "env" and body["secret"] == LINK_SECRET
        audit = c.get("/api/admin/audit").json()["items"]
        assert any(a["action"] == "link_secret.revealed" for a in audit)


def test_a_short_link_secret_is_ignored_not_fatal(tmp_path) -> None:  # type: ignore[no-untyped-def]
    settings = make_settings(tmp_path, environment="production", entry_link_secret="short")
    with TestClient(create_app(settings), base_url="https://tutor.example") as c:
        assert c.get("/api/ready").json()["signed_links"] == "generated"
        key = c.app.state.ai_tutor.link_secret  # type: ignore[attr-defined]
        assert key != "short" and len(key) >= 32


def test_health_names_the_version_and_release(client: TestClient, monkeypatch) -> None:  # type: ignore[no-untyped-def]
    from ai_tutor import __version__

    monkeypatch.setenv("RAILWAY_GIT_COMMIT_SHA", "2d5a804abcdef0123456789")
    assert client.get("/api/health").json() == {"ok": True, "version": __version__, "release": "2d5a804abcde"}


def test_sign_in_problems_are_explained_and_counted(tmp_path) -> None:  # type: ignore[no-untyped-def]
    settings = make_settings(
        tmp_path, entry_link_secret=LINK_SECRET, admin_bootstrap_username="ops", admin_bootstrap_password=ADMIN_PASSWORD
    )
    now = int(time.time())
    with TestClient(create_app(settings)) as c:
        # Expired: the "expired" page. Wrong key: a different, honest page.
        old = signed_entry_url("http://testserver", LINK_SECRET, "t-1", "Priya", None, ts=now - 900)
        assert "This link has expired" in c.get(old, follow_redirects=False).text
        wrong = signed_entry_url("http://testserver", "w" * 40, "t-1", "Priya", None)
        r = c.get(wrong, follow_redirects=False)
        assert r.status_code == 403 and "couldn’t be checked" in r.text
        # Milliseconds (Java's currentTimeMillis) are accepted; the signature covers ts as sent.
        ms = str(now * 1000)
        params = {"uid": "t-2", "name": "Meera", "ts": ms, "sig": sign_entry(LINK_SECRET, "t-2", "Meera", None, ms)}
        assert c.get("/in", params=params, follow_redirects=False).status_code == 303
        # The admin console says why links failed (reason and age only).
        c.post("/api/admin/login", json={"username": "ops", "password": ADMIN_PASSWORD}, headers=CSRF)
        problems = c.get("/api/admin/link-secret").json()["problems"]
        assert problems["counts"] == {"expired": 1, "bad_signature": 1}
        assert problems["lastReason"] == "bad_signature"


def test_a_browser_that_drops_the_cookie_gets_told(client: TestClient) -> None:
    r = client.get("/in", params={"uid": "t-1", "name": "Priya"}, follow_redirects=False)
    assert r.headers["location"] == "/?in=1"
    client.cookies.clear()  # the browser / WebView refused it
    page = client.get("/?in=1")
    assert page.status_code == 403 and "couldn’t keep you signed in" in page.text


def test_cookies_drop_secure_only_on_plain_http_lan_addresses(tmp_path) -> None:  # type: ignore[no-untyped-def]
    settings = make_settings(tmp_path, cookie_secure=True)
    for base, secure in (
        ("https://elsa.example", True),
        ("http://localhost:8000", True),
        ("http://192.168.1.20:8000", False),
    ):
        with TestClient(create_app(settings), base_url=base) as c:
            cookie = c.get("/in", params={"uid": "t-1", "name": "Priya"}, follow_redirects=False).headers["set-cookie"]
            assert ("Secure" in cookie) is secure, base


def test_check_link_cli_explains(tmp_path, monkeypatch, capsys) -> None:  # type: ignore[no-untyped-def]
    from ai_tutor import cli
    from ai_tutor.config import get_settings

    monkeypatch.setenv("ENTRY_LINK_SECRET", LINK_SECRET)
    monkeypatch.setenv("DATABASE_URL", f"sqlite+aiosqlite:///{(tmp_path / 'cli.db').as_posix()}")
    get_settings.cache_clear()
    try:
        good = signed_entry_url("http://x", LINK_SECRET, "t-1", "Priya", None)
        assert cli.main(["check-link", good]) == 0 and "OK" in capsys.readouterr().out
        bad = signed_entry_url("http://x", "z" * 40, "t-1", "Priya", None)
        assert cli.main(["check-link", bad]) == 1
        out = capsys.readouterr().out
        assert "bad_signature" in out and LINK_SECRET not in out
    finally:
        get_settings.cache_clear()
