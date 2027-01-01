from pydantic import EmailStr, Field, field_validator

from app.schemas.common import CamelModel, Role, SignupRole, StaffRole, UTCDateTime


class UserPublic(CamelModel):
    """Profile visible to other signed-in users (no phone, no password hash)."""

    id: str
    name: str
    email: str
    role: Role
    department: str = ""
    roll_no: str = ""
    designation: str = ""
    bio: str = ""
    skills: list[str] = []
    joined_at: UTCDateTime | None = None


class UserPrivate(UserPublic):
    """The signed-in user's own profile."""

    phone: str = ""
    training_consent: bool = False
    training_consent_at: UTCDateTime | None = None


class AccountDelete(CamelModel):
    password: str = Field(min_length=1, max_length=128)
    confirmation: str = Field(max_length=200)


class AccountRemove(AccountDelete):
    """Coordinator removing someone: the coordinator's own password, "delete <their email>", and for each team
    they lead, the member who takes over (team id → user id)."""

    new_leaders: dict[str, str] = Field(default_factory=dict, max_length=20)


class TrainingConsentIn(CamelModel):
    consent: bool


class UserUpdate(CamelModel):
    name: str = Field(min_length=3, max_length=120)
    email: EmailStr
    phone: str = Field(default="", max_length=30)
    department: str = Field(default="", max_length=120)
    roll_no: str = Field(default="", max_length=40)
    designation: str = Field(default="", max_length=120)
    bio: str = Field(default="", max_length=300)
    skills: list[str] = Field(default_factory=list, max_length=30)

    @field_validator("phone")
    @classmethod
    def _phone(cls, v: str) -> str:
        v = v.strip()
        if v and not all(c.isdigit() or c in "+ -" for c in v):
            raise ValueError("Enter a valid phone number")
        return v

    @field_validator("name", "department", "roll_no", "designation", "bio")
    @classmethod
    def _strip(cls, v: str) -> str:
        return v.strip()


class PasswordChange(CamelModel):
    current: str
    next: str = Field(min_length=6, max_length=128)


class RegisterRequest(CamelModel):
    name: str = Field(min_length=3, max_length=120)
    email: EmailStr
    password: str = Field(min_length=6, max_length=128)
    role: SignupRole
    department: str = Field(min_length=1, max_length=120)
    roll_no: str = Field(default="", max_length=40)

    @field_validator("password")
    @classmethod
    def _mix(cls, v: str) -> str:
        if not (any(c.isdigit() for c in v) and any(c.isalpha() for c in v)):
            raise ValueError("Use a mix of letters and numbers")
        return v


class LoginRequest(CamelModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class TokenResponse(CamelModel):
    user: UserPrivate
    token: str
    token_type: str = "bearer"


class ForgotPasswordRequest(CamelModel):
    email: EmailStr


class ResetPasswordRequest(CamelModel):
    token: str = Field(min_length=10, max_length=200)
    password: str = Field(min_length=6, max_length=128)


class StaffCreate(CamelModel):
    """Coordinator: create a faculty guide or review panel account with a temporary password.

    The coordinator shares the password with the person, who can change it under Profile.
    """

    role: StaffRole
    name: str = Field(min_length=3, max_length=120)
    email: EmailStr
    password: str = Field(min_length=6, max_length=128)
    department: str = Field(default="", max_length=120)
    designation: str = Field(default="", max_length=120)

    @field_validator("password")
    @classmethod
    def _mix(cls, v: str) -> str:
        if not (any(c.isdigit() for c in v) and any(c.isalpha() for c in v)):
            raise ValueError("Use a mix of letters and numbers")
        return v


class StaffPasswordReset(CamelModel):
    """Coordinator: give a faculty guide or panel member a new temporary password (e.g. an account made before temporary passwords)."""

    password: str = Field(min_length=6, max_length=128)

    @field_validator("password", mode="before")
    @classmethod
    def _strip(cls, v):
        return v.strip() if isinstance(v, str) else v

    @field_validator("password")
    @classmethod
    def _mix(cls, v: str) -> str:
        if not (any(c.isdigit() for c in v) and any(c.isalpha() for c in v)):
            raise ValueError("Use a mix of letters and numbers")
        return v
