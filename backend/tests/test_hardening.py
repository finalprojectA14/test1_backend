"""Phase 3: performance and hardening checks."""
from datetime import date, timedelta

from sqlalchemy import event

from app.db.session import engine


class QueryCounter:
    def __init__(self):
        self.count = 0

    def __enter__(self):
        event.listen(engine, "before_cursor_execute", self._inc)
        return self

    def __exit__(self, *exc):
        event.remove(engine, "before_cursor_execute", self._inc)

    def _inc(self, *args, **kwargs):
        self.count += 1


def test_task_list_query_count_does_not_grow_with_tasks(client, as_user):
    leader = as_user("leader")
    with QueryCounter() as before:
        n_before = len(client.get("/api/tasks", headers=leader).json())
    future = (date.today() + timedelta(days=5)).isoformat()
    for i in range(25):
        r = client.post("/api/tasks", headers=leader, json={"projectId": "p1", "title": f"Bulk task {i}", "assigneeId": "u1", "deadline": future,
                                                             "subtasks": [{"title": "Step one"}, {"title": "Step two"}]})
        assert r.status_code == 201, r.text
    with QueryCounter() as after:
        n_after = len(client.get("/api/tasks", headers=leader).json())
    assert n_after == n_before + 25
    assert after.count == before.count <= 10  # constant – no N+1 queries


def test_contribution_query_count_is_constant(client, as_user):
    with QueryCounter() as q:
        client.get("/api/progress/projects/p1/contribution", headers=as_user("leader"))
    assert q.count <= 15


def test_login_rate_limited(client):
    for _ in range(10):
        assert client.post("/api/auth/login", json={"email": "aarav@tasknest.edu", "password": "wrong1"}).status_code == 401
    r = client.post("/api/auth/login", json={"email": "aarav@tasknest.edu", "password": "demo123"})
    assert r.status_code == 429 and "Too many attempts" in r.json()["message"] and int(r.headers["retry-after"]) > 0
    # Other accounts from the same IP are still allowed (until the per-IP limit).
    assert client.post("/api/auth/login", json={"email": "priya@tasknest.edu", "password": "demo123"}).status_code == 200


def test_forgot_password_rate_limited(client):
    codes = [client.post("/api/auth/forgot-password", json={"email": "x@y.edu"}).status_code for _ in range(6)]
    assert codes == [200] * 5 + [429]


def test_gzip_and_security_headers(client, as_user):
    r = client.get("/api/activities", headers={**as_user("faculty"), "Accept-Encoding": "gzip"})
    assert r.status_code == 200 and r.headers.get("content-encoding") == "gzip"
    assert r.headers["x-content-type-options"] == "nosniff" and r.headers["x-frame-options"] == "DENY"


def test_cors_preflight_allows_frontend_origin(client):
    r = client.options("/api/tasks", headers={"Origin": "http://localhost:5173", "Access-Control-Request-Method": "GET", "Access-Control-Request-Headers": "authorization"})
    assert r.status_code == 200 and r.headers["access-control-allow-origin"] == "http://localhost:5173"
    r = client.options("/api/tasks", headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "GET"})
    assert "access-control-allow-origin" not in r.headers


def test_unexpected_errors_return_generic_json(client, as_user, monkeypatch):
    from app.api.routes import notifications

    def boom(*a, **k):
        raise RuntimeError("secret internal detail")

    monkeypatch.setattr(notifications, "_own", boom)
    from fastapi.testclient import TestClient
    from app.main import app

    with TestClient(app, raise_server_exceptions=False) as c:
        r = c.patch("/api/notifications/n1/read", headers=as_user("student"))
    assert r.status_code == 500 and "secret" not in r.text and r.json()["message"].startswith("Something went wrong")


def test_reset_email_sent_when_smtp_configured(client, monkeypatch):
    sent = {}
    monkeypatch.setattr("app.api.routes.auth.send_password_reset", lambda to, name, url: sent.update(to=to, url=url) or True)
    assert client.post("/api/auth/forgot-password", json={"email": "aarav@tasknest.edu"}).status_code == 200
    assert sent["to"] == "aarav@tasknest.edu" and "/reset-password?token=" in sent["url"]


def test_production_refuses_placeholder_secret():
    import pytest

    from app.core.config import PLACEHOLDER_SECRET, Settings

    with pytest.raises(RuntimeError):
        Settings(environment="production", secret_key=PLACEHOLDER_SECRET).check_production_safety()
