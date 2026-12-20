"""Evidence and review file storage.

Two backends, chosen by settings.storage:
  * "local" – files on disk under UPLOAD_DIR (Docker / a normal server).
  * "blob"  – a private Vercel Blob store (Vercel hosting, where the disk is read-only).

Either way a file is identified by a relative key "<folder>/<random>.<ext>" stored in the database;
the user's filename is never used in the key. Downloads always go through the API's permission checks
(blobs are private, so their URLs are never handed to the browser).
"""
import logging
import mimetypes
import shutil
import uuid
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
        from vercel.blob import sync as blob_sync
        from vercel.blob import errors as blob_errors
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


# ---------------------------------------------------------------- public API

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
        raise AppError("File uploads need Vercel Blob storage. Connect a Blob store to the Vercel project.", 503)
    limit = settings.max_upload_mb * 1024 * 1024
    too_big = AppError(f"The file is larger than {settings.max_upload_mb} MB.", 413)
    rel = f"{folder}/{uuid.uuid4().hex}{ext}"
    content_type = mimetypes.guess_type(name)[0] or "application/octet-stream"

    if settings.storage == "blob":
        data = bytearray()
        while chunk := await upload.read(CHUNK):
            data.extend(chunk)
            if len(data) > limit:
                raise too_big
        if not data:
            raise AppError("The file is empty.", 400)
        blob_sync, blob_errors = _blob()
        try:
            await run_in_threadpool(
                blob_sync.put_blob, _blob_key(rel), bytes(data), access="private",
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
    if get_settings().storage == "blob":
        blob_sync, blob_errors = _blob()
        try:
            result = blob_sync.get_blob(_blob_key(rel), access="private")
        except blob_errors.BlobNotFoundError as exc:
            raise AppError("The file is missing on the server.", 404) from exc
        except blob_errors.BlobError as exc:
            log.warning("Blob download failed: %s", exc)
            raise AppError("The file could not be loaded. Please try again.", 502) from exc
        headers["Content-Disposition"] = _content_disposition(disposition, filename)
        return Response(content=result.body, media_type=media_type, headers=headers)
    path = absolute_path(rel)
    if not path.is_file():
        raise AppError("The file is missing on the server.", 404)
    return FileResponse(path, media_type=media_type, filename=filename, content_disposition_type=disposition, headers=headers)


def delete_file(rel: str | None) -> None:
    """Best effort: a failure here must never undo a database change that already committed."""
    if not rel:
        return
    if get_settings().storage == "blob":
        blob_sync, blob_errors = _blob()
        try:
            blob_sync.delete_blob(_blob_key(rel))
        except blob_errors.BlobError as exc:
            log.warning("Blob delete failed for %s: %s", rel, exc)
        return
    try:
        absolute_path(rel).unlink(missing_ok=True)
    except AppError:
        pass


def delete_task_folder(folder: str) -> None:
    """Remove every stored file of a task (or of a review folder). Best effort."""
    settings = get_settings()
    if settings.storage == "blob":
        blob_sync, blob_errors = _blob()
        try:
            keys = [b.pathname for b in blob_sync.query_blobs(prefix=_blob_folder_prefix(folder))]
            if keys:
                blob_sync.delete_blob(keys)
        except blob_errors.BlobError as exc:
            log.warning("Blob folder delete failed for %s: %s", folder, exc)
        return
    path = settings.upload_path / folder
    if path.is_dir() and path.resolve().parent == settings.upload_path.resolve():
        shutil.rmtree(path, ignore_errors=True)
