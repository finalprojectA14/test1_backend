"""Cloudflare R2 storage backend (S3-compatible API).

moto simulates the S3 API in memory, so these tests send real boto3 requests (signed, to R2's endpoint
format) without a network connection or a Cloudflare account.
"""
import io

import pytest

from app.core.config import Settings, get_settings
from app.services import files
from tests.test_storage import blob  # noqa: F401  (fake Vercel Blob store fixture)

ACCOUNT = "0123456789abcdef0123456789abcdef"
ENDPOINT = f"https://{ACCOUNT}.r2.cloudflarestorage.com"
BUCKET = "tasknest-files"


@pytest.fixture
def r2(monkeypatch):
    monkeypatch.setenv("MOTO_S3_CUSTOM_ENDPOINTS", ENDPOINT)
    from moto import mock_aws

    settings = get_settings()
    for name, value in {
        "r2_account_id": ACCOUNT, "r2_endpoint": "", "r2_access_key_id": "test-key-id",
        "r2_secret_access_key": "test-secret", "r2_bucket": BUCKET, "r2_prefix": "tasknest",
        "storage_backend": "",
    }.items():
        monkeypatch.setattr(settings, name, value)
    files._r2_client.cache_clear()
    with mock_aws():
        client, _, _ = files._r2()
        assert client.meta.endpoint_url == ENDPOINT
        # In real use the bucket is created in the Cloudflare dashboard; moto needs a us-east-1 client for that.
        import boto3

        boto3.client("s3", endpoint_url=ENDPOINT, region_name="us-east-1", aws_access_key_id="x",
                     aws_secret_access_key="x").create_bucket(Bucket=BUCKET)
        assert settings.storage == "r2"
        yield client
    files._r2_client.cache_clear()


def _objects(client) -> dict[str, bytes]:
    listed = client.list_objects_v2(Bucket=BUCKET).get("Contents", [])
    return {o["Key"]: client.get_object(Bucket=BUCKET, Key=o["Key"])["Body"].read() for o in listed}


def _pdf(name="report.pdf", data=b"%PDF-1.4 r2"):
    return {"file": (name, io.BytesIO(data), "application/pdf")}


def test_evidence_in_r2(client, as_user, r2):
    student, faculty, leader = as_user("student"), as_user("faculty"), as_user("leader")
    r = client.post("/api/tasks/k5/evidence", data={"note": "v1"}, files=_pdf("Résumé.pdf"), headers=student)
    assert r.status_code == 201, r.text
    ev = r.json()["evidence"][-1]
    [(key, body)] = _objects(r2).items()
    assert key.startswith("tasknest/k5/") and key.endswith(".pdf") and "sum" not in key  # random key, not the filename
    assert body == b"%PDF-1.4 r2"
    assert r2.head_object(Bucket=BUCKET, Key=key)["ContentType"] == "application/pdf"

    f = client.get(f"/api/tasks/k5/evidence/{ev['id']}/file", headers=faculty)
    assert f.status_code == 200 and f.content == b"%PDF-1.4 r2"
    assert f.headers["content-disposition"] == "attachment; filename*=utf-8''R%C3%A9sum%C3%A9.pdf"
    assert f.headers["x-content-type-options"] == "nosniff"
    assert "r2.cloudflarestorage.com" not in f.text and BUCKET not in r.text  # nothing about the bucket reaches the browser
    assert client.get(f"/api/tasks/k5/evidence/{ev['id']}/file", headers=as_user("other_leader")).status_code == 404

    assert client.delete(f"/api/tasks/k5/evidence/{ev['id']}", headers=leader).status_code == 200
    assert _objects(r2) == {}


def test_r2_review_attachments_and_folder_delete(client, as_user, r2):
    leader, coord = as_user("leader"), as_user("coordinator@tasknest.edu")
    for name in ("slides.pdf", "report.pdf"):
        r = client.post("/api/reviews/r2/attachments", data={"kind": "Presentation"}, files=_pdf(name), headers=leader)
        assert r.status_code == 201, r.text
    att = r.json()["attachments"][-1]
    assert all(k.startswith("tasknest/review-r2/") for k in _objects(r2)) and len(_objects(r2)) == 2
    f = client.get(f"/api/reviews/r2/attachments/{att['id']}", headers=leader)
    assert f.status_code == 200 and f.headers["content-disposition"] == 'inline; filename="report.pdf"'
    # Deleting the review removes its whole folder; other files stay.
    client.post("/api/tasks/k5/evidence", files=_pdf(), headers=as_user("student"))
    assert client.delete("/api/reviews/r2", headers=coord).status_code == 200
    assert [k.split("/")[1] for k in _objects(r2)] == ["k5"]


def test_r2_missing_file_and_failures(client, as_user, r2):
    student = as_user("student")
    ev = client.post("/api/tasks/k5/evidence", data={"note": "v1"}, files=_pdf(), headers=student).json()["evidence"][-1]
    for key in _objects(r2):
        r2.delete_object(Bucket=BUCKET, Key=key)
    assert client.get(f"/api/tasks/k5/evidence/{ev['id']}/file", headers=student).status_code == 404
    assert client.post("/api/tasks/k5/evidence", files=_pdf(data=b""), headers=student).status_code == 400
    big = b"x" * (get_settings().max_upload_mb * 1024 * 1024 + 1)
    assert client.post("/api/tasks/k5/evidence", files=_pdf(data=big), headers=student).status_code == 413
    assert _objects(r2) == {}
    # Storage unavailable (here: the bucket is gone) → a clear 502, not a crash.
    r2.delete_bucket(Bucket=BUCKET)
    r = client.post("/api/tasks/k5/evidence", files=_pdf(), headers=student)
    assert r.status_code == 502 and "could not be stored" in r.json()["message"]
    assert client.get(f"/api/tasks/k5/evidence/{ev['id']}/file", headers=student).status_code == 502


def test_files_from_vercel_blob_still_work_after_moving_to_r2(client, as_user, blob, r2):  # noqa: F811
    """Files uploaded before the switch are read from (and deleted in) Blob while it is still connected."""
    store = blob
    assert get_settings().blob_connected and get_settings().storage == "r2"  # R2 wins when both are configured

    student, leader = as_user("student"), as_user("leader")
    ev = client.post("/api/tasks/k5/evidence", files=_pdf(data=b"old"), headers=student).json()["evidence"][-1]
    # Pretend this file was uploaded to Blob before the move: take it out of R2, put it in Blob.
    [key] = _objects(r2)
    r2.delete_object(Bucket=BUCKET, Key=key)
    store.objects[key] = (b"old", "application/pdf", "private")
    f = client.get(f"/api/tasks/k5/evidence/{ev['id']}/file", headers=student)
    assert f.status_code == 200 and f.content == b"old"
    assert client.delete(f"/api/tasks/k5/evidence/{ev['id']}", headers=leader).status_code == 200
    assert store.objects == {}
    # New uploads go to R2, not Blob.
    client.post("/api/tasks/k5/evidence", files=_pdf(data=b"new"), headers=student)
    assert list(_objects(r2).values()) == [b"new"] and store.objects == {}


def test_r2_settings():
    base = {"secret_key": "x" * 40, "blob_store_id": "", "blob_read_write_token": "", "r2_account_id": "", "r2_endpoint": "",
            "r2_access_key_id": "", "r2_secret_access_key": "", "r2_bucket": ""}
    full = {**base, "r2_account_id": ACCOUNT, "r2_access_key_id": "id", "r2_secret_access_key": "s", "r2_bucket": BUCKET}
    assert Settings(**full, storage_backend="").storage == "r2"
    assert Settings(**full, storage_backend="").r2_endpoint_url == ENDPOINT
    assert Settings(**{**full, "r2_endpoint": "http://localhost:9000"}, storage_backend="").r2_endpoint_url == "http://localhost:9000"
    assert Settings(**{**full, "blob_store_id": "store_1"}, storage_backend="").storage == "r2"
    assert Settings(**{**full, "r2_bucket": ""}, storage_backend="").storage == "local"  # incomplete → not used
    Settings(**full, storage_backend="r2").check_production_safety()
    with pytest.raises(RuntimeError, match="R2_BUCKET"):
        Settings(**base, storage_backend="r2").check_production_safety()
