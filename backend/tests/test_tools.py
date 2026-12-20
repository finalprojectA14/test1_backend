"""Mailer, seed CLI, create_user script and token expiry."""
from datetime import datetime, timedelta, timezone

import jwt

from app.core.config import get_settings


class FakeSMTP:
    sent = []

    def __init__(self, host, port, timeout):
        self.host, self.port = host, port

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False

    def starttls(self, context):
        self.tls = True

    def login(self, user, password):
        self.user = user

    def send_message(self, msg):
        FakeSMTP.sent.append(msg)


def test_mailer_sends_when_configured(monkeypatch):
    from app.services import mailer

    s = get_settings()
    monkeypatch.setattr(s, "smtp_host", "smtp.example.test")
    monkeypatch.setattr(s, "smtp_username", "bot@example.test")
    monkeypatch.setattr(mailer.smtplib, "SMTP", FakeSMTP)
    FakeSMTP.sent.clear()
    assert mailer.send_password_reset("a@b.edu", "Aarav", "http://x/reset-password?token=abc") is True
    msg = FakeSMTP.sent[0]
    assert msg["To"] == "a@b.edu" and "token=abc" in msg.get_content()


def test_mailer_disabled_or_failing(monkeypatch):
    from app.services import mailer

    s = get_settings()
    assert mailer.send_password_reset("a@b.edu", "A", "u") is False  # SMTP_HOST empty
    monkeypatch.setattr(s, "smtp_host", "smtp.example.test")

    def broken(*a, **k):
        raise OSError("connection refused")

    monkeypatch.setattr(mailer.smtplib, "SMTP", broken)
    assert mailer.send_password_reset("a@b.edu", "A", "u") is False


def test_expired_token_rejected(client):
    s = get_settings()
    past = datetime.now(timezone.utc) - timedelta(hours=1)
    token = jwt.encode({"sub": "u1", "role": "student", "iat": past - timedelta(hours=1), "exp": past}, s.secret_key, algorithm="HS256")
    r = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 401 and "expired" in r.json()["message"]


def test_token_signed_with_other_key_rejected(client):
    token = jwt.encode({"sub": "u13", "role": "faculty", "exp": datetime.now(timezone.utc) + timedelta(hours=1)}, "attacker-key-0123456789-0123456789-abcdef", algorithm="HS256")
    assert client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"}).status_code == 401


def test_seed_cli_refuses_non_empty_db_and_production(monkeypatch, capsys):
    from app.seed import seed

    assert seed.main([]) == 1  # data already loaded by the fixture
    assert "--reset" in capsys.readouterr().err
    monkeypatch.setattr("builtins.input", lambda _: "no")
    assert seed.main(["--reset"]) == 1  # confirmation declined
    assert seed.main(["--reset", "--yes"]) == 0
    monkeypatch.setattr(get_settings(), "environment", "production")
    assert seed.main(["--reset", "--yes"]) == 2


def test_create_user_script(monkeypatch, client):
    from app.scripts import create_user

    answers = iter(["prof1234", "prof1234"])
    monkeypatch.setattr(create_user.getpass, "getpass", lambda prompt="": next(answers))
    assert create_user.main(["--role", "faculty", "--name", "Dr. New Guide", "--email", "New.Guide@college.edu", "--department", "CS"]) == 0
    r = client.post("/api/auth/login", json={"email": "new.guide@college.edu", "password": "prof1234"})
    assert r.status_code == 200 and r.json()["user"]["role"] == "faculty"
    answers = iter(["prof1234", "prof1234"])
    assert create_user.main(["--role", "faculty", "--name", "Dup", "--email", "new.guide@college.edu"]) == 1  # duplicate
    answers = iter(["short", "short"])
    assert create_user.main(["--role", "faculty", "--name", "Weak", "--email", "weak@college.edu"]) == 1


def test_seed_timestamps_are_never_in_the_future():
    from sqlalchemy import func, select

    from app.db.base import utcnow
    from app.db.session import SessionLocal
    from app.models import Activity, Notification

    with SessionLocal() as db:
        latest = max(db.scalar(select(func.max(Notification.created_at))), db.scalar(select(func.max(Activity.created_at))))
    assert latest <= utcnow()
