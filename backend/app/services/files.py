"""Evidence file storage on local disk.

Files are stored as UPLOAD_DIR/<task_id>/<random>.<ext>; the user's filename is never used in the path.
"""
import mimetypes
import shutil
import uuid
from pathlib import Path, PurePath

from fastapi import UploadFile

from app.core.config import get_settings
from app.core.errors import AppError

ALLOWED_EXTENSIONS = {
    ".pdf", ".doc", ".docx", ".ppt", ".pptx", ".xls", ".xlsx", ".csv", ".txt", ".md",
    ".png", ".jpg", ".jpeg", ".gif", ".webp", ".mp4", ".webm", ".mov",
    ".zip", ".json", ".sql", ".py", ".js", ".jsx", ".ts", ".tsx", ".java", ".c", ".cpp", ".html", ".css",
}
CHUNK = 1024 * 1024


def safe_display_name(filename: str | None) -> str:
    name = PurePath((filename or "file").replace("\\", "/")).name.strip() or "file"
    return "".join(c for c in name if c.isprintable())[:200]


async def save_upload(task_id: str, upload: UploadFile) -> tuple[str, str, int, str]:
    """Returns (display_name, relative_stored_path, size, content_type).

    task_id is the storage folder name: a task id, or "review-<id>" for review attachments.
    """
    settings = get_settings()
    name = safe_display_name(upload.filename)
    ext = Path(name).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise AppError(f"Files of type '{ext or 'unknown'}' are not allowed.", 415)
    limit = settings.max_upload_mb * 1024 * 1024
    folder = settings.upload_path / task_id
    folder.mkdir(parents=True, exist_ok=True)
    rel = f"{task_id}/{uuid.uuid4().hex}{ext}"
    dest = settings.upload_path / rel
    size = 0
    try:
        with dest.open("wb") as out:
            while chunk := await upload.read(CHUNK):
                size += len(chunk)
                if size > limit:
                    raise AppError(f"The file is larger than {settings.max_upload_mb} MB.", 413)
                out.write(chunk)
    except Exception:
        dest.unlink(missing_ok=True)
        raise
    if size == 0:
        dest.unlink(missing_ok=True)
        raise AppError("The file is empty.", 400)
    content_type = mimetypes.guess_type(name)[0] or "application/octet-stream"
    return name, rel, size, content_type


def absolute_path(rel: str) -> Path:
    base = get_settings().upload_path.resolve()
    path = (base / rel).resolve()
    if base not in path.parents:
        raise AppError("File not found.", 404)
    return path


def delete_file(rel: str | None) -> None:
    if rel:
        try:
            absolute_path(rel).unlink(missing_ok=True)
        except AppError:
            pass


def review_folder(review_id: str) -> str:
    return f"review-{review_id}"


def delete_task_folder(task_id: str) -> None:
    folder = get_settings().upload_path / task_id
    if folder.is_dir() and folder.resolve().parent == get_settings().upload_path.resolve():
        shutil.rmtree(folder, ignore_errors=True)
