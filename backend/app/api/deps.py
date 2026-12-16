"""Request dependencies: DB session, current user from the Bearer JWT, role guards."""
from typing import Annotated

import jwt
from fastapi import Depends, Request
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.core.security import decode_access_token
from app.db.session import get_db
from app.models import User

DB = Annotated[Session, Depends(get_db)]


def get_current_user(request: Request, db: DB) -> User:
    header = request.headers.get("Authorization", "")
    scheme, _, token = header.partition(" ")
    if scheme.lower() != "bearer" or not token:
        raise AppError("Please sign in to continue.", 401)
    try:
        payload = decode_access_token(token)
    except jwt.ExpiredSignatureError:
        raise AppError("Your session has expired. Please sign in again.", 401)
    except jwt.PyJWTError:
        raise AppError("Your session is invalid. Please sign in again.", 401)
    user = db.get(User, payload["sub"])
    if not user or not user.is_active:
        raise AppError("Your account is no longer available.", 401)
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


def require_roles(*roles: str):
    def _guard(user: CurrentUser) -> User:
        if user.role not in roles:
            raise AppError("You don't have permission to do that.", 403)
        return user

    return _guard


LeaderUser = Annotated[User, Depends(require_roles("leader"))]
FacultyUser = Annotated[User, Depends(require_roles("faculty"))]
CoordinatorUser = Annotated[User, Depends(require_roles("coordinator"))]
PanelUser = Annotated[User, Depends(require_roles("panel"))]
