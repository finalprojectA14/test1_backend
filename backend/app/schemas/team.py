from typing import Literal

from pydantic import EmailStr, Field, field_validator, model_validator

from app.schemas.common import CamelModel, UTCDateTime


class TeamMemberOut(CamelModel):
    user_id: str
    role: str
    joined_at: UTCDateTime | None = None


class TeamOut(CamelModel):
    id: str
    name: str
    description: str = ""
    leader_id: str
    faculty_id: str
    panel_ids: list[str] = []
    members: list[TeamMemberOut]
    created_at: UTCDateTime | None = None


class TeamCreate(CamelModel):
    name: str = Field(min_length=3, max_length=80)
    description: str = Field(default="", max_length=300)
    faculty_id: str


class TeamUpdate(CamelModel):
    name: str | None = Field(default=None, min_length=3, max_length=80)
    description: str | None = Field(default=None, max_length=300)
    faculty_id: str | None = None  # the team's default guide
    apply_to_projects: bool = False  # also make a new default guide the guide of the team's active projects


class MemberAdd(CamelModel):
    mode: Literal["existing", "new"] = "existing"
    user_id: str | None = None
    name: str | None = Field(default=None, max_length=120)
    email: EmailStr | None = None
    department: str = Field(default="", max_length=120)
    # Temporary password for an invited student (mode "new"); they change it under Profile.
    password: str | None = Field(default=None, max_length=128)
    role: str = Field(min_length=2, max_length=60)

    @field_validator("user_id", "name", "email", "password", mode="before")
    @classmethod
    def _blank_is_none(cls, v):
        # The form sends the unused fields as "" (e.g. no email when adding an existing student).
        return None if isinstance(v, str) and not v.strip() else v

    @model_validator(mode="after")
    def _check_mode(self):
        if self.mode == "existing" and not self.user_id:
            raise ValueError("Choose a student to add")
        if self.mode == "new" and (not self.name or len(self.name.strip()) < 3 or not self.email):
            raise ValueError("Enter the student's full name and email")
        if self.mode == "new":
            p = (self.password or "").strip()
            if len(p) < 6 or not any(c.isdigit() for c in p) or not any(c.isalpha() for c in p):
                raise ValueError("Set a temporary password with at least 6 characters, using letters and numbers")
            self.password = p
        else:
            self.password = None
        return self


class MemberRoleUpdate(CamelModel):
    role: str = Field(min_length=2, max_length=60)


class LeaderTransfer(CamelModel):
    user_id: str = Field(min_length=1, max_length=40)


class TeamStaffUpdate(CamelModel):
    """Coordinator: the team's default guide and review panel."""

    faculty_id: str
    panel_ids: list[str] = Field(default_factory=list, max_length=10)
    apply_to_projects: bool = False
