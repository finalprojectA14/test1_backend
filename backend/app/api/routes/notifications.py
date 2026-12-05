from fastapi import APIRouter
from sqlalchemy import select, update

from app.api.deps import DB, CurrentUser
from app.core.errors import AppError
from app.models import Notification
from app.schemas.common import OkResponse
from app.schemas.misc import NotificationOut

router = APIRouter(prefix="/notifications", tags=["notifications"])


def _own(db, user, notification_id: str) -> Notification:
    n = db.get(Notification, notification_id)
    if not n or n.user_id != user.id:
        raise AppError("Notification not found.", 404)
    return n


@router.get("", response_model=list[NotificationOut])
def list_notifications(db: DB, user: CurrentUser, limit: int = 200):
    limit = max(1, min(limit, 500))
    q = select(Notification).where(Notification.user_id == user.id).order_by(Notification.created_at.desc()).limit(limit)
    return db.scalars(q).all()


@router.patch("/{notification_id}/read", response_model=NotificationOut)
def mark_read(notification_id: str, db: DB, user: CurrentUser):
    n = _own(db, user, notification_id)
    n.read = True
    db.commit()
    return n


@router.post("/read-all", response_model=OkResponse)
def mark_all_read(db: DB, user: CurrentUser):
    db.execute(update(Notification).where(Notification.user_id == user.id, Notification.read.is_(False)).values(read=True))
    db.commit()
    return OkResponse()


@router.delete("/{notification_id}", response_model=OkResponse)
def delete_notification(notification_id: str, db: DB, user: CurrentUser):
    db.delete(_own(db, user, notification_id))
    db.commit()
    return OkResponse()
