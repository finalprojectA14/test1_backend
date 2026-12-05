from fastapi import APIRouter
from sqlalchemy import func, select

from app.api.deps import DB, CurrentUser
from app.core.errors import AppError
from app.core.security import hash_password, verify_password
from app.models import User
from app.schemas.common import OkResponse
from app.schemas.user import PasswordChange, UserPrivate, UserUpdate
from app.services.serializers import user_out

router = APIRouter(prefix="/users", tags=["users"])


@router.get("", response_model=list[UserPrivate])
def list_users(db: DB, user: CurrentUser):
    """Directory of active users (needed for member pickers, faculty selection and name display)."""
    users = db.scalars(select(User).where(User.is_active.is_(True)).order_by(User.name))
    return [user_out(u, user) for u in users]


@router.get("/{user_id}", response_model=UserPrivate)
def get_user(user_id: str, db: DB, user: CurrentUser):
    target = db.get(User, user_id)
    if not target or not target.is_active:
        raise AppError("User not found.", 404)
    return user_out(target, user)


@router.put("/{user_id}", response_model=UserPrivate)
def update_profile(user_id: str, body: UserUpdate, db: DB, user: CurrentUser):
    if user_id != user.id:
        raise AppError("You can only edit your own profile.", 403)
    email = body.email.strip().lower()
    clash = db.scalar(select(User.id).where(func.lower(User.email) == email, User.id != user.id))
    if clash:
        raise AppError("Another account already uses this email.", 409)
    for field in ("name", "phone", "department", "roll_no", "designation", "bio"):
        setattr(user, field, getattr(body, field))
    user.email = email
    user.skills = [s.strip()[:40] for s in body.skills if s.strip()]
    db.commit()
    return user


@router.post("/{user_id}/password", response_model=OkResponse)
def change_password(user_id: str, body: PasswordChange, db: DB, user: CurrentUser):
    if user_id != user.id:
        raise AppError("You can only change your own password.", 403)
    if not verify_password(body.current, user.password_hash):
        raise AppError("Your current password is incorrect.", 400)
    if not (any(c.isdigit() for c in body.next) and any(c.isalpha() for c in body.next)):
        raise AppError("Use at least 6 characters with letters and numbers.", 422)
    user.password_hash = hash_password(body.next)
    db.commit()
    return OkResponse(message="Password changed.")
