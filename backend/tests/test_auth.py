import logging
import re

from tests.conftest import login


def test_health(client):
    assert client.get("/api/health").json() == {"status": "ok", "database": "up"}


def test_login_success_returns_camelcase_user_and_token(client):
    r = client.post("/api/auth/login", json={"email": "ANANYA@tasknest.edu", "password": "demo123"})
    assert r.status_code == 200
    body = r.json()
    assert body["token"] and body["user"]["id"] == "u10"
    assert body["user"]["role"] == "leader" and body["user"]["rollNo"] == "CS21-003"
    assert "passwordHash" not in body["user"] and "password_hash" not in body["user"]


def test_login_wrong_password(client):
    r = client.post("/api/auth/login", json={"email": "ananya@tasknest.edu", "password": "nope"})
    assert r.status_code == 401
    assert r.json()["message"] == "The email or password is incorrect."


def test_login_unknown_email_same_message(client):
    r = client.post("/api/auth/login", json={"email": "ghost@tasknest.edu", "password": "demo123"})
    assert r.status_code == 401 and r.json()["message"] == "The email or password is incorrect."


def test_requires_token(client):
    r = client.get("/api/tasks")
    assert r.status_code == 401 and "sign in" in r.json()["message"].lower()


def test_invalid_token(client):
    r = client.get("/api/tasks", headers={"Authorization": "Bearer abc.def.ghi"})
    assert r.status_code == 401


def test_register_student_and_me(client):
    r = client.post("/api/auth/register", json={"name": "New Student", "email": "new@tasknest.edu", "password": "abc123", "role": "student", "department": "CS", "rollNo": "CS-1"})
    assert r.status_code == 201, r.text
    token = r.json()["token"]
    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"}).json()
    assert me["email"] == "new@tasknest.edu" and me["role"] == "student"
    notes = client.get("/api/notifications", headers={"Authorization": f"Bearer {token}"}).json()
    assert notes[0]["title"] == "Welcome to TaskNest"


def test_register_cannot_self_assign_faculty(client):
    r = client.post("/api/auth/register", json={"name": "Fake Prof", "email": "f@x.edu", "password": "abc123", "role": "faculty", "department": "CS"})
    assert r.status_code == 422


def test_register_duplicate_email(client):
    r = client.post("/api/auth/register", json={"name": "Dup Person", "email": "Aarav@tasknest.edu", "password": "abc123", "role": "student", "department": "CS"})
    assert r.status_code == 409


def test_register_weak_password(client):
    r = client.post("/api/auth/register", json={"name": "Weak Person", "email": "w@x.edu", "password": "abcdef", "role": "student", "department": "CS"})
    assert r.status_code == 422 and "letters and numbers" in r.json()["message"]


def test_forgot_and_reset_password(client, caplog):
    with caplog.at_level(logging.WARNING, logger="tasknest.auth"):
        r = client.post("/api/auth/forgot-password", json={"email": "aarav@tasknest.edu"})
    assert r.status_code == 200
    token = re.search(r"token=([\w-]+)", caplog.text).group(1)
    # Unknown email gets the identical response.
    assert client.post("/api/auth/forgot-password", json={"email": "ghost@x.edu"}).json() == r.json()
    assert client.post("/api/auth/reset-password", json={"token": token, "password": "newpass1"}).status_code == 200
    assert client.post("/api/auth/reset-password", json={"token": token, "password": "newpass2"}).status_code == 400  # single use
    login(client, "aarav@tasknest.edu", "newpass1")


def test_change_password(client, as_user):
    h = as_user("student")
    assert client.post("/api/users/u1/password", json={"current": "wrong", "next": "abc12345"}, headers=h).status_code == 400
    assert client.post("/api/users/u1/password", json={"current": "demo123", "next": "abc12345"}, headers=h).status_code == 200
    login(client, "aarav@tasknest.edu", "abc12345")
    assert client.post("/api/users/u2/password", json={"current": "demo123", "next": "abc12345"}, headers=h).status_code == 403


def test_profile_update_and_phone_privacy(client, as_user):
    h = as_user("student")
    body = {"name": "Aarav S", "email": "aarav@tasknest.edu", "phone": "+91 1", "department": "CS", "rollNo": "X", "designation": "", "bio": "hi", "skills": ["A", " ", "B"], "extra": "ignored"}
    r = client.put("/api/users/u1", json=body, headers=h)
    assert r.status_code == 200 and r.json()["skills"] == ["A", "B"] and r.json()["phone"] == "+91 1"
    assert client.put("/api/users/u2", json=body, headers=h).status_code == 403
    clash = {**body, "email": "priya@tasknest.edu"}
    assert client.put("/api/users/u1", json=clash, headers=h).status_code == 409
    users = {u["id"]: u for u in client.get("/api/users", headers=h).json()}
    assert users["u1"]["phone"] == "+91 1"
    assert users["u2"]["phone"] == ""  # other people's phone numbers are hidden


def test_health_reports_safe_error_code(client, monkeypatch):
    """A failed connection shows only a short code, never the message (which can hold the user or host)."""
    import pymysql
    from sqlalchemy.exc import OperationalError

    from app import main

    class BrokenEngine:
        def connect(self):
            raise OperationalError("SELECT 1", {}, pymysql.err.OperationalError(1045, "Access denied for user 'secret-user'@'10.0.0.1'"))

    monkeypatch.setattr(main, "engine", BrokenEngine())
    body = client.get("/api/health").json()
    assert body == {"status": "degraded", "database": "down", "error": "1045"}
    assert "secret-user" not in str(body)


def test_db_error_code_variants():
    import ssl

    import pymysql
    from sqlalchemy.exc import OperationalError

    from app.main import db_error_code

    def wrap(orig):
        return OperationalError("SELECT 1", {}, orig)

    assert db_error_code(wrap(pymysql.err.OperationalError(1049, "Unknown database 'x'"))) == "1049"
    assert db_error_code(wrap(pymysql.err.OperationalError(2003, "Can't connect to MySQL server on 'h' ([Errno 111])"))) == "2003"
    assert db_error_code(wrap(pymysql.err.OperationalError(2003, "Can't connect ... [SSL: CERTIFICATE_VERIFY_FAILED]"))) == "2003-ssl"
    assert db_error_code(ssl.SSLCertVerificationError("bad cert")) == "ssl"
    assert db_error_code(RuntimeError("boom")) == "RuntimeError"
