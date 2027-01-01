from fastapi import APIRouter
from sqlalchemy import func, select

from app.api.deps import DB, CoordinatorUser, CurrentUser
from app.core.errors import AppError
from app.core.security import hash_password, verify_password
from app.db.base import utcnow
from app.models import Task, Team, User
from app.schemas.common import OkResponse
from app.schemas.user import (
    AccountDelete,
    AccountRemove,
    PasswordChange,
    StaffCreate,
    StaffPasswordReset,
    TrainingConsentIn,
    UserPrivate,
    UserUpdate,
)
from app.services import accounts
from app.services.events import log_activity, notify
from app.services.serializers import user_out

router = APIRouter(prefix="/users", tags=["users"])


@router.get("", response_model=list[UserPrivate])
def list_users(db: DB, user: CurrentUser):
    """Directory of active users (needed for member pickers, faculty selection and name display)."""
    users = db.scalars(select(User).where(User.is_active.is_(True)).order_by(User.name))
    return [user_out(u, user) for u in users]


@router.post("/staff", response_model=UserPrivate, status_code=201)
def create_staff(body: StaffCreate, db: DB, user: CoordinatorUser):
    """Coordinator: add a faculty guide or review panel account with a temporary password to share with them."""
    email = body.email.strip().lower()
    if db.scalar(select(User.id).where(func.lower(User.email) == email)):
        raise AppError("An account with this email already exists.", 409)
    staff = User(
        name=body.name.strip(), email=email, password_hash=hash_password(body.password), role=body.role,
        department=body.department.strip(), designation=body.designation.strip(), skills=[],
    )
    db.add(staff)
    db.flush()
    log_activity(db, user_id=user.id, type="team", message=f"added {staff.name} as a {'faculty guide' if body.role == 'faculty' else 'review panel member'}")
    notify(db, user_id=staff.id, title="Welcome to TaskNest", message="The project coordinator created your account. Change your temporary password under Profile.")
    db.commit()
    return user_out(staff, user)


@router.post("/{user_id}/reset-password", response_model=OkResponse)
def reset_staff_password(user_id: str, body: StaffPasswordReset, db: DB, user: CoordinatorUser):
    """Coordinator: set a new temporary password for a faculty guide or panel member and share it with them."""
    target = db.get(User, user_id)
    if not target or not target.is_active:
        raise AppError("User not found.", 404)
    if target.role not in ("faculty", "panel"):
        raise AppError("You can only reset passwords for faculty guides and panel members.", 403)
    target.password_hash = hash_password(body.password)
    log_activity(db, user_id=user.id, type="team", message=f"reset the password for {target.name}")
    notify(db, user_id=target.id, title="Password reset", message="The project coordinator set a new temporary password for you. Change it under Profile.")
    db.commit()
    return OkResponse(message="Password reset.")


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


@router.put("/{user_id}/training-consent", response_model=UserPrivate)
def set_training_consent(user_id: str, body: TrainingConsentIn, db: DB, user: CurrentUser):
    """Opt in to (or withdraw from) using one's finished project records to train the prediction models."""
    if user_id != user.id:
        raise AppError("Only you can change your own consent.", 403)
    if user.training_consent != body.consent:
        user.training_consent = body.consent
        user.training_consent_at = utcnow()
        db.commit()
    return user


@router.get("/{user_id}/delete-check")
def delete_check(user_id: str, db: DB, user: CurrentUser):
    """Before deleting: what must be handed over first, and the exact phrase to type."""
    if user_id != user.id:
        raise AppError("You can only delete your own account.", 403)
    return {"blockers": accounts.blockers(db, user), "phrase": accounts.confirmation_phrase(user)}


@router.post("/{user_id}/delete", response_model=OkResponse)
def delete_account(user_id: str, body: AccountDelete, db: DB, user: CurrentUser):
    """Permanently delete one's own account. Needs the password and the typed phrase "delete <email>"."""
    if user_id != user.id:
        raise AppError("You can only delete your own account.", 403)
    if not verify_password(body.password, user.password_hash):
        raise AppError("Your password is incorrect.", 400)
    if " ".join(body.confirmation.lower().split()) != accounts.confirmation_phrase(user):
        raise AppError(f"Type “{accounts.confirmation_phrase(user)}” exactly to confirm.", 422)
    accounts.delete_account(db, user)
    db.commit()
    return OkResponse(message="Your account has been deleted.")


def _removable(db, user_id: str, coordinator: User) -> User:
    if user_id == coordinator.id:
        raise AppError("To delete your own account, use Profile → Password → Delete account.", 400)
    target = db.get(User, user_id)
    if not target:
        raise AppError("User not found.", 404)
    return target


@router.get("/{user_id}/remove-check")
def remove_check(user_id: str, db: DB, user: CoordinatorUser):
    """Coordinator: before removing someone, what must be handed over, and the exact phrase to type."""
    target = _removable(db, user_id, user)
    return {
        "blockers": accounts.blocker_details(db, target, by_coordinator=True),
        "phrase": accounts.confirmation_phrase(target),
        "openTasks": db.scalar(select(func.count()).select_from(Task).where(Task.assignee_id == target.id, Task.status != "Completed")) or 0,
    }


@router.post("/{user_id}/remove", response_model=OkResponse)
def remove_account(user_id: str, body: AccountRemove, db: DB, user: CoordinatorUser):
    """Coordinator: permanently delete someone else's account. Needs the coordinator's password, the typed phrase
    "delete <their email>", and a new leader for each team they lead."""
    target = _removable(db, user_id, user)
    if not verify_password(body.password, user.password_hash):
        raise AppError("Your password is incorrect.", 400)
    if " ".join(body.confirmation.lower().split()) != accounts.confirmation_phrase(target):
        raise AppError(f"Type “{accounts.confirmation_phrase(target)}” exactly to confirm.", 422)
    for team_id, new_id in body.new_leaders.items():
        team = db.get(Team, team_id)
        if not team or team.leader_id != target.id:
            raise AppError("That team isn't led by this person.", 422)
        new_leader = accounts.hand_over(db, team, target, new_id)
        notify(db, user_id=new_leader.id, title="You are now the team leader",
               message=f"The coordinator made you the leader of {team.name}. Sign out and back in to see the leader tools.", link="dashboard")
    name = target.name
    accounts.delete_account(db, target)
    db.commit()
    return OkResponse(message=f"{name}'s account has been deleted.")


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
