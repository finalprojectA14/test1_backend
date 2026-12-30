"""Vercel Blob storage backend and database TLS settings.

The real vercel-blob package is replaced by an in-memory fake, so these tests need no network or account.
"""
import io
import ssl
import sys
import types
from contextvars import ContextVar
from dataclasses import dataclass

import pytest

from app.core.config import Settings, get_settings
from app.db import session as db_session


class BlobError(Exception):
    pass


class BlobNotFoundError(BlobError):
    pass


@dataclass
class _Listed:
    pathname: str


@dataclass
class _Got:
    body: bytes


_headers: ContextVar = ContextVar("fake_vercel_headers", default=None)


class FakeBlobStore:
    def __init__(self):
        self.objects: dict[str, tuple[bytes, str, str]] = {}
        self.fail = False
        self.oidc_tokens: list[str | None] = []

    def put_blob(self, pathname, body, *, access, content_type=None, content_length=None, **_):
        # Like the real SDK, look up the request's OIDC token in the vercel.headers context.
        self.oidc_tokens.append((_headers.get() or {}).get("x-vercel-oidc-token"))
        if self.fail:
            raise BlobError("service down")
        assert access == "private" and content_length == len(body)
        self.objects[pathname] = (bytes(body), content_type, access)

    def get_blob(self, pathname, *, access):
        assert access == "private"
        if pathname not in self.objects:
            raise BlobNotFoundError(pathname)
        return _Got(self.objects[pathname][0])

    def delete_blob(self, pathnames, **_):
        for p in [pathnames] if isinstance(pathnames, str) else pathnames:
            self.objects.pop(p, None)

    def query_blobs(self, *, prefix=None, **_):
        return [_Listed(p) for p in list(self.objects) if p.startswith(prefix or "")]


@pytest.fixture
def blob(monkeypatch):
    store = FakeBlobStore()
    sync = types.ModuleType("vercel.blob.sync")
    for name in ("put_blob", "get_blob", "delete_blob", "query_blobs"):
        setattr(sync, name, getattr(store, name))
    errors = types.ModuleType("vercel.blob.errors")
    errors.BlobError, errors.BlobNotFoundError = BlobError, BlobNotFoundError
    pkg = types.ModuleType("vercel.blob")
    pkg.sync, pkg.errors = sync, errors
    headers = types.ModuleType("vercel.headers")
    headers.set_headers, headers.get_headers = _headers.set, _headers.get
    root = types.ModuleType("vercel")
    root.blob, root.headers = pkg, headers
    modules = {"vercel": root, "vercel.blob": pkg, "vercel.blob.sync": sync, "vercel.blob.errors": errors, "vercel.headers": headers}
    for name, mod in modules.items():
        monkeypatch.setitem(sys.modules, name, mod)
    settings = get_settings()
    monkeypatch.setattr(settings, "blob_store_id", "store_fake")  # Vercel's default (OIDC) connection
    monkeypatch.setattr(settings, "blob_read_write_token", "")
    monkeypatch.setattr(settings, "storage_backend", "")
    assert settings.storage == "blob"
    return store


def _pdf(name="report.pdf", data=b"%PDF-1.4 blob"):
    return {"file": (name, io.BytesIO(data), "application/pdf")}


def test_evidence_in_blob_store(client, as_user, blob):
    student, faculty, leader = as_user("student"), as_user("faculty"), as_user("leader")
    r = client.post("/api/tasks/k5/evidence", data={"note": "v1"}, files=_pdf("Résumé.pdf"), headers=student)
    assert r.status_code == 201, r.text
    ev = r.json()["evidence"][-1]
    [(key, (body, ctype, access))] = blob.objects.items()
    assert key.startswith("tasknest/k5/") and key.endswith(".pdf") and "sum" not in key  # random key, not the filename
    assert body == b"%PDF-1.4 blob" and ctype == "application/pdf" and access == "private"

    f = client.get(f"/api/tasks/k5/evidence/{ev['id']}/file", headers=faculty)
    assert f.status_code == 200 and f.content == b"%PDF-1.4 blob"
    assert f.headers["content-disposition"] == "attachment; filename*=utf-8''R%C3%A9sum%C3%A9.pdf"
    assert f.headers["x-content-type-options"] == "nosniff"
    # Permission checks still apply: another team's leader can't read it.
    assert client.get(f"/api/tasks/k5/evidence/{ev['id']}/file", headers=as_user("other_leader")).status_code == 404

    assert client.delete(f"/api/tasks/k5/evidence/{ev['id']}", headers=leader).status_code == 200
    assert blob.objects == {}


def test_oidc_token_from_request_reaches_blob_sdk(client, as_user, blob):
    student = as_user("student")
    r = client.post("/api/tasks/k5/evidence", files=_pdf(), headers={**student, "x-vercel-oidc-token": "oidc-abc"})
    assert r.status_code == 201, r.text
    r = client.post("/api/tasks/k5/evidence", files=_pdf(), headers=student)  # no header: nothing leaks over
    assert r.status_code == 201, r.text
    assert blob.oidc_tokens == ["oidc-abc", None]


def test_blob_missing_file_and_failures(client, as_user, blob):
    student = as_user("student")
    ev = client.post("/api/tasks/k5/evidence", data={"note": "v1"}, files=_pdf(), headers=student).json()["evidence"][-1]
    blob.objects.clear()
    assert client.get(f"/api/tasks/k5/evidence/{ev['id']}/file", headers=student).status_code == 404
    blob.fail = True
    r = client.post("/api/tasks/k5/evidence", data={"note": "v2"}, files=_pdf(), headers=student)
    assert r.status_code == 502 and "could not be stored" in r.json()["message"]
    blob.fail = False
    assert client.post("/api/tasks/k5/evidence", files=_pdf(data=b""), headers=student).status_code == 400
    big = b"x" * (get_settings().max_upload_mb * 1024 * 1024 + 1)
    assert client.post("/api/tasks/k5/evidence", files=_pdf(data=big), headers=student).status_code == 413
    assert blob.objects == {}


def test_review_attachments_in_blob_store(client, as_user, blob):
    faculty, coord = as_user("leader"), as_user("coordinator@tasknest.edu")
    r = client.post("/api/reviews/r2/attachments", data={"kind": "Presentation"}, files=_pdf("slides.pdf"), headers=faculty)
    assert r.status_code == 201, r.text
    att = r.json()["attachments"][-1]
    assert list(blob.objects)[0].startswith("tasknest/review-r2/")
    f = client.get(f"/api/reviews/r2/attachments/{att['id']}", headers=faculty)
    assert f.status_code == 200 and f.content == b"%PDF-1.4 blob" and f.headers["content-disposition"] == 'inline; filename="slides.pdf"'
    # Deleting the review removes its whole blob folder.
    assert client.delete("/api/reviews/r2", headers=coord).status_code == 200
    assert blob.objects == {}


def test_upload_on_vercel_without_blob_is_refused(client, as_user, monkeypatch):
    monkeypatch.setenv("VERCEL", "1")
    assert get_settings().storage == "local"
    r = client.post("/api/tasks/k5/evidence", files=_pdf(), headers=as_user("student"))
    assert r.status_code == 503 and "Cloudflare R2" in r.json()["message"]


def test_storage_settings_validation():
    base = {"secret_key": "x" * 40, "blob_store_id": "", "blob_read_write_token": "", "r2_account_id": "", "r2_endpoint": "",
            "r2_access_key_id": "", "r2_secret_access_key": "", "r2_bucket": ""}
    assert Settings(**base, storage_backend="").storage == "local"
    assert Settings(**{**base, "blob_read_write_token": "tok"}, storage_backend="").storage == "blob"
    assert Settings(**{**base, "blob_store_id": "store_1"}, storage_backend="").storage == "blob"
    assert Settings(**{**base, "blob_store_id": "store_1"}, storage_backend="LOCAL").storage == "local"
    with pytest.raises(RuntimeError, match="BLOB_STORE_ID"):
        Settings(**base, storage_backend="blob").check_production_safety()
    with pytest.raises(RuntimeError, match="STORAGE_BACKEND"):
        Settings(**base, storage_backend="s3").check_production_safety()


def test_database_tls_options(monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "database_ssl", True)
    monkeypatch.setattr(settings, "database_ssl_ca", "")
    monkeypatch.delenv("VERCEL", raising=False)
    kwargs = db_session._engine_kwargs()
    ctx = kwargs["connect_args"]["ssl"]
    assert isinstance(ctx, ssl.SSLContext) and ctx.verify_mode == ssl.CERT_REQUIRED and ctx.check_hostname
    assert ctx.cert_store_stats()["x509_ca"] > 0  # trusted CAs were loaded
    monkeypatch.setenv("VERCEL", "1")
    assert db_session._engine_kwargs()["pool_size"] == 2
    monkeypatch.setattr(settings, "database_ssl", False)
    assert "connect_args" not in db_session._engine_kwargs()
