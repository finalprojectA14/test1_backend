import logging
from datetime import timedelta

from fastapi import APIRouter, Request
from sqlalchemy import func, select

from app.api.deps import DB, CurrentUser
from app.core.config import get_settings
from app.core.errors import AppError
from app.core.ratelimit import login_ip_limiter, login_limiter, reset_limiter
from app.services.mailer import send_password_reset
from app.core.security import create_access_token, hash_password, hash_reset_token, new_reset_token, verify_password
from app.db.base import utcnow
from app.models import PasswordResetToken, User
from app.schemas.common import OkResponse
from app.schemas.user import ForgotPasswordRequest, LoginRequest, RegisterRequest, ResetPasswordRequest, TokenResponse, UserPrivate
from app.services.events import notify

router = APIRouter(prefix="/auth", tags=["auth"])
log = logging.getLogger("tasknest.auth")
RESET_TTL = timedelta(minutes=30)
# Used to keep login timing similar whether or not the email exists.
_DUMMY_HASH = hash_password("timing-equaliser")


def find_by_email(db, email: str) -> User | None:
    return db.scalar(select(User).where(func.lower(User.email) == email.strip().lower()))


def client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def token_response(user: User) -> TokenResponse:
    return TokenResponse(user=UserPrivate.model_validate(user), token=create_access_token(user.id, user.role))


@router.post("/login", response_model=TokenResponse)
def login(body: LoginRequest, request: Request, db: DB):
    ip = client_ip(request)
    login_ip_limiter.hit(ip)
    login_limiter.hit(f"{ip}|{body.email.strip().lower()}")
    user = find_by_email(db, body.email)
    ok = verify_password(body.password, user.password_hash if user else _DUMMY_HASH)
    if not user or not ok or not user.is_active:
        raise AppError("The email or password is incorrect.", 401)
    return token_response(user)


@router.post("/register", response_model=TokenResponse, status_code=201)
def register(body: RegisterRequest, db: DB):
    email = body.email.strip().lower()
    if find_by_email(db, email):
        raise AppError("An account with this email already exists.", 409)
    user = User(
        name=body.name.strip(), email=email, password_hash=hash_password(body.password), role=body.role,
        department=body.department.strip(), roll_no=body.roll_no.strip(), skills=[],
    )
    db.add(user)
    db.flush()
    notify(db, user_id=user.id, title="Welcome to TaskNest", message="Your account is ready. Explore your dashboard to get started.")
    db.commit()
    return token_response(user)


@router.get("/me", response_model=UserPrivate)
def me(user: CurrentUser):
    return user


@router.post("/forgot-password", response_model=OkResponse)
def forgot_password(body: ForgotPasswordRequest, request: Request, db: DB):
    """Always answers the same way so the response doesn't reveal which emails exist.

    The link is emailed when SMTP is configured (SMTP_HOST…); otherwise it is written to the server log.
    """
    reset_limiter.hit(client_ip(request))
    user = find_by_email(db, body.email)
    if user and user.is_active:
        raw, digest = new_reset_token()
        db.add(PasswordResetToken(user_id=user.id, token_hash=digest, expires_at=utcnow() + RESET_TTL))
        db.commit()
        url = f"{get_settings().frontend_url.rstrip('/')}/reset-password?token={raw}"
        if not send_password_reset(user.email, user.name, url):
            log.warning("Password reset requested for user %s. Reset link (valid 30 min): %s", user.id, url)
    return OkResponse(message="If an account exists for that email, a reset link has been sent.")


@router.post("/reset-password", response_model=OkResponse)
def reset_password(body: ResetPasswordRequest, db: DB):
    record = db.scalar(select(PasswordResetToken).where(PasswordResetToken.token_hash == hash_reset_token(body.token)))
    if not record or record.used or record.expires_at < utcnow():
        raise AppError("This reset link is invalid or has expired. Request a new one.", 400)
    pw = body.password
    if not (any(c.isdigit() for c in pw) and any(c.isalpha() for c in pw)):
        raise AppError("Use a mix of letters and numbers.", 422)
    user = db.get(User, record.user_id)
    user.password_hash = hash_password(pw)
    record.used = True
    db.commit()
    return OkResponse(message="Your password has been reset. You can sign in now.")
