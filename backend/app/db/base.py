import uuid
from datetime import datetime, timezone

from sqlalchemy.orm import DeclarativeBase


class Base(DeclarativeBase):
    pass


def utcnow() -> datetime:
    """Naive UTC timestamp (MySQL DATETIME has no timezone); serialised with a 'Z' suffix."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


def new_id(prefix: str) -> str:
    """Short, URL-safe string IDs (e.g. 'k-3f9a1c2b7d4e'). Strings keep IDs identical to the frontend's."""
    return f"{prefix}-{uuid.uuid4().hex[:12]}"
