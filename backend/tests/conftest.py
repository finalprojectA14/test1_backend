"""Test setup: a separate MySQL database (tasknest_test), migrated with Alembic and re-seeded before every test."""
import json
import os
import tempfile

# Configure BEFORE the app is imported (settings are cached and the engine is created at import time).
# Default test DB: the DATABASE_URL from backend/.env with the database name changed to tasknest_test.
if "TEST_DATABASE_URL" not in os.environ:
    from sqlalchemy.engine import make_url

    from app.core.config import Settings

    os.environ["TEST_DATABASE_URL"] = make_url(Settings().database_url).set(database="tasknest_test").render_as_string(hide_password=False)
os.environ["DATABASE_URL"] = os.environ["TEST_DATABASE_URL"]
os.environ["ENVIRONMENT"] = "test"
os.environ["BCRYPT_ROUNDS"] = "4"
os.environ["SECRET_KEY"] = "test-secret-key-not-for-production"
os.environ["UPLOAD_DIR"] = tempfile.mkdtemp(prefix="tasknest-uploads-")
os.environ["MAX_UPLOAD_MB"] = "1"

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.core.config import BACKEND_DIR
from app.core.ratelimit import login_ip_limiter, login_limiter, reset_limiter
from app.db.session import SessionLocal, engine
from app.main import app
from app.seed.seed import SEED_FILE, load, wipe

SEED = json.loads(SEED_FILE.read_text(encoding="utf-8"))


@pytest.fixture(scope="session", autouse=True)
def migrated_db():
    with engine.begin() as conn:  # start clean so the migration itself is tested
        conn.execute(text("SET FOREIGN_KEY_CHECKS=0"))
        # Every table in the database (also ones dropped by later migrations, e.g. review_marks).
        for table in conn.execute(text("SHOW TABLES")).scalars().all():
            conn.execute(text(f"DROP TABLE IF EXISTS `{table}`"))
        conn.execute(text("SET FOREIGN_KEY_CHECKS=1"))
    cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    cfg.attributes["database_url"] = os.environ["DATABASE_URL"]
    command.upgrade(cfg, "head")
    yield


@pytest.fixture(autouse=True)
def seeded(migrated_db):
    for limiter in (login_limiter, login_ip_limiter, reset_limiter):
        limiter.reset()
    with SessionLocal() as db:
        wipe(db)
        load(db, SEED)
    yield


@pytest.fixture
def client():
    with TestClient(app) as c:
        yield c


_tokens: dict[str, str] = {}


def login(client, email: str, password: str = "demo123") -> dict:
    r = client.post("/api/auth/login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


@pytest.fixture
def as_user(client):
    def _as(name: str) -> dict:
        email = {
            "student": "aarav@tasknest.edu", "leader": "ananya@tasknest.edu", "faculty": "kavitha.rao@tasknest.edu",
            "other_leader": "rohan@tasknest.edu", "other_faculty": "suresh.menon@tasknest.edu", "priya": "priya@tasknest.edu",
            "beta_student": "karan@tasknest.edu",
        }.get(name, name)
        return login(client, email)

    return _as
