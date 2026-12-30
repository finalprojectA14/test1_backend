"""Evidence and review file storage.

Three backends, chosen by settings.storage:
  * "local" – files on disk under UPLOAD_DIR (Docker / a normal server).
  * "r2"    – a private Cloudflare R2 bucket, through R2's S3-compatible API.
  * "blob"  – a private Vercel Blob store.

When R2 is in use and a Blob store is still connected, files uploaded before the switch are read from
(and deleted in) Blob if R2 doesn't have them, so moving to R2 needs no copy step.

Either way a file is identified by a relative key "<folder>/<random>.<ext>" stored in the database;
the user's filename is never used in the key. Downloads always go through the API's permission checks
(stored objects are private, so their URLs are never handed to the browser).
"""
import logging
import mimetypes
import shutil
import uuid
from functools import lru_cache
from pathlib import Path, PurePath
from urllib.parse import quote

from fastapi import UploadFile
from fastapi.responses import FileResponse, Response
from starlette.concurrency import run_in_threadpool

from app.core.config import get_settings
from app.core.errors import AppError

log = logging.getLogger(__name__)

ALLOWED_EXTENSIONS = {
    ".pdf", ".doc", ".docx", ".ppt", ".pptx", ".xls", ".xlsx", ".csv", ".txt", ".md",
    ".png", ".jpg", ".jpeg", ".gif", ".webp", ".mp4", ".webm", ".mov",
    ".zip", ".json", ".sql", ".py", ".js", ".jsx", ".ts", ".tsx", ".java", ".c", ".cpp", ".html", ".css",
}
CHUNK = 1024 * 1024


def safe_display_name(filename: str | None) -> str:
    name = PurePath((filename or "file").replace("\\", "/")).name.strip() or "file"
    return "".join(c for c in name if c.isprintable())[:200]


def review_folder(review_id: str) -> str:
    return f"review-{review_id}"


# ---------------------------------------------------------------- Vercel Blob helpers

def _blob():
    """Imported lazily so the local/Docker setup never needs the vercel-blob package."""
    try:
        from vercel.blob import errors as blob_errors
        from vercel.blob import sync as blob_sync
    except ImportError as exc:  # pragma: no cover - configuration error
        raise AppError("File storage is not available on this server.", 503) from exc
    return blob_sync, blob_errors


def _blob_key(rel: str) -> str:
    return f"{get_settings().blob_prefix.strip('/')}/{rel}"


def _blob_folder_prefix(folder: str) -> str:
    return _blob_key(folder).rstrip("/") + "/"


class VercelHeadersMiddleware:
    """Pure ASGI middleware: makes the request's x-vercel-oidc-token visible to the Blob SDK.

    It runs in the same context as the endpoint (and the thread pool copies that context), so the
    SDK's OIDC lookup finds the token of the current request.
    """

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http":
            token = next((v.decode("latin-1") for k, v in scope["headers"] if k == b"x-vercel-oidc-token"), None)
            if token:
                try:
                    from vercel.headers import set_headers
                except ImportError:  # pragma: no cover - vercel-blob not installed
                    set_headers = None
                if set_headers:
                    set_headers({"x-vercel-oidc-token": token})
        await self.app(scope, receive, send)


# ---------------------------------------------------------------- Cloudflare R2 helpers

@lru_cache
def _r2_client(endpoint: str, key_id: str, secret: str):
    """One S3 client per configuration. boto3 is imported lazily (only needed when R2 is used)."""
    try:
        import boto3
        from botocore.config import Config
    except ImportError as exc:  # pragma: no cover - configuration error
        raise AppError("File storage is not available on this server.", 503) from exc
    return boto3.client(
        "s3", endpoint_url=endpoint, aws_access_key_id=key_id, aws_secret_access_key=secret, region_name="auto",
        config=Config(signature_version="s3v4", connect_timeout=5, read_timeout=20, retries={"max_attempts": 3, "mode": "standard"}),
    )


def _r2():
    settings = get_settings()
    from botocore.exceptions import BotoCoreError, ClientError

    client = _r2_client(settings.r2_endpoint_url, settings.r2_access_key_id.strip(), settings.r2_secret_access_key.strip())
    return client, settings.r2_bucket.strip(), (BotoCoreError, ClientError)


def _r2_key(rel: str) -> str:
    return f"{get_settings().r2_prefix.strip('/')}/{rel}"


def _r2_missing(exc: Exception) -> bool:
    code = getattr(exc, "response", {}).get("Error", {}).get("Code", "")
    return code in ("NoSuchKey", "404", "NotFound")


def _blob_get(rel: str) -> bytes | None:
    """Read a file from Vercel Blob; None if it isn't there."""
    blob_sync, blob_errors = _blob()
    try:
        return blob_sync.get_blob(_blob_key(rel), access="private").body
    except blob_errors.BlobNotFoundError:
        return None
    except blob_errors.BlobError as exc:
        log.warning("Blob download failed: %s", exc)
        raise AppError("The file could not be loaded. Please try again.", 502) from exc


def _blob_delete(rel: str) -> None:
    blob_sync, blob_errors = _blob()
    try:
        blob_sync.delete_blob(_blob_key(rel))
    except blob_errors.BlobError as exc:
        log.warning("Blob delete failed for %s: %s", rel, exc)


def _blob_delete_folder(folder: str) -> None:
    blob_sync, blob_errors = _blob()
    try:
        keys = [b.pathname for b in blob_sync.query_blobs(prefix=_blob_folder_prefix(folder))]
        if keys:
            blob_sync.delete_blob(keys)
    except blob_errors.BlobError as exc:
        log.warning("Blob folder delete failed for %s: %s", folder, exc)


# ---------------------------------------------------------------- public API

async def _read_limited(upload: UploadFile, limit: int, too_big: AppError) -> bytes:
    data = bytearray()
    while chunk := await upload.read(CHUNK):
        data.extend(chunk)
        if len(data) > limit:
            raise too_big
    if not data:
        raise AppError("The file is empty.", 400)
    return bytes(data)


async def save_upload(folder: str, upload: UploadFile) -> tuple[str, str, int, str]:
    """Validate and store an upload. Returns (display_name, relative_key, size, content_type).

    folder is a task id, or "review-<id>" for review attachments.
    """
    settings = get_settings()
    name = safe_display_name(upload.filename)
    ext = Path(name).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise AppError(f"Files of type '{ext or 'unknown'}' are not allowed.", 415)
    if settings.storage == "local" and settings.on_vercel:
        raise AppError("File uploads need cloud storage on Vercel. Configure Cloudflare R2 (or connect a Vercel Blob store).", 503)
    limit = settings.max_upload_mb * 1024 * 1024
    too_big = AppError(f"The file is larger than {settings.max_upload_mb} MB.", 413)
    rel = f"{folder}/{uuid.uuid4().hex}{ext}"
    content_type = mimetypes.guess_type(name)[0] or "application/octet-stream"

    if settings.storage == "r2":
        data = await _read_limited(upload, limit, too_big)
        client, bucket, r2_errors = _r2()
        try:
            await run_in_threadpool(client.put_object, Bucket=bucket, Key=_r2_key(rel), Body=data, ContentType=content_type)
        except r2_errors as exc:
            log.warning("R2 upload failed: %s", exc)
            raise AppError("The file could not be stored. Please try again.", 502) from exc
        return name, rel, len(data), content_type

    if settings.storage == "blob":
        data = await _read_limited(upload, limit, too_big)
        blob_sync, blob_errors = _blob()
        try:
            await run_in_threadpool(
                blob_sync.put_blob, _blob_key(rel), data, access="private",
                content_type=content_type, content_length=len(data),
            )
        except blob_errors.BlobError as exc:
            log.warning("Blob upload failed: %s", exc)
            raise AppError("The file could not be stored. Please try again.", 502) from exc
        return name, rel, len(data), content_type

    folder_path = settings.upload_path / folder
    folder_path.mkdir(parents=True, exist_ok=True)
    dest = settings.upload_path / rel
    size = 0
    try:
        with dest.open("wb") as out:
            while chunk := await upload.read(CHUNK):
                size += len(chunk)
                if size > limit:
                    raise too_big
                out.write(chunk)
    except Exception:
        dest.unlink(missing_ok=True)
        raise
    if size == 0:
        dest.unlink(missing_ok=True)
        raise AppError("The file is empty.", 400)
    return name, rel, size, content_type


def absolute_path(rel: str) -> Path:
    base = get_settings().upload_path.resolve()
    path = (base / rel).resolve()
    if base not in path.parents:
        raise AppError("File not found.", 404)
    return path


def _content_disposition(kind: str, filename: str) -> str:
    quoted = quote(filename)
    if quoted != filename:
        return f"{kind}; filename*=utf-8''{quoted}"
    return f'{kind}; filename="{filename}"'


def file_response(rel: str, *, filename: str, media_type: str, inline: bool = False) -> Response:
    """Send a stored file to the browser (after the caller has checked permissions)."""
    disposition = "inline" if inline else "attachment"
    headers = {"X-Content-Type-Options": "nosniff"}
    settings = get_settings()
    if settings.storage in ("r2", "blob"):
        body = None
        if settings.storage == "r2":
            client, bucket, r2_errors = _r2()
            try:
                body = client.get_object(Bucket=bucket, Key=_r2_key(rel))["Body"].read()
            except r2_errors as exc:
                if not _r2_missing(exc):
                    log.warning("R2 download failed: %s", exc)
                    raise AppError("The file could not be loaded. Please try again.", 502) from exc
            if body is None and settings.blob_connected:
                body = _blob_get(rel)  # uploaded before the move to R2
        else:
            body = _blob_get(rel)
        if body is None:
            raise AppError("The file is missing on the server.", 404)
        headers["Content-Disposition"] = _content_disposition(disposition, filename)
        return Response(content=body, media_type=media_type, headers=headers)
    path = absolute_path(rel)
    if not path.is_file():
        raise AppError("The file is missing on the server.", 404)
    return FileResponse(path, media_type=media_type, filename=filename, content_disposition_type=disposition, headers=headers)


def delete_file(rel: str | None) -> None:
    """Best effort: a failure here must never undo a database change that already committed."""
    if not rel:
        return
    settings = get_settings()
    if settings.storage == "r2":
        client, bucket, r2_errors = _r2()
        try:
            client.delete_object(Bucket=bucket, Key=_r2_key(rel))
        except r2_errors as exc:
            log.warning("R2 delete failed for %s: %s", rel, exc)
        if settings.blob_connected:
            _blob_delete(rel)
        return
    if settings.storage == "blob":
        _blob_delete(rel)
        return
    try:
        absolute_path(rel).unlink(missing_ok=True)
    except AppError:
        pass


def delete_task_folder(folder: str) -> None:
    """Remove every stored file of a task (or of a review folder). Best effort."""
    settings = get_settings()
    if settings.storage == "r2":
        client, bucket, r2_errors = _r2()
        prefix = _r2_key(folder).rstrip("/") + "/"
        try:
            for page in client.get_paginator("list_objects_v2").paginate(Bucket=bucket, Prefix=prefix):
                keys = [{"Key": o["Key"]} for o in page.get("Contents", [])]
                if keys:  # at most 1000 per page, the delete_objects limit
                    client.delete_objects(Bucket=bucket, Delete={"Objects": keys, "Quiet": True})
        except r2_errors as exc:
            log.warning("R2 folder delete failed for %s: %s", folder, exc)
        if settings.blob_connected:
            _blob_delete_folder(folder)
        return
    if settings.storage == "blob":
        _blob_delete_folder(folder)
        return
    path = settings.upload_path / folder
    if path.is_dir() and path.resolve().parent == settings.upload_path.resolve():
        shutil.rmtree(path, ignore_errors=True)
