import datetime as dt

from pydantic import Field

from app.schemas.common import CamelModel, MeetingMode, MeetingStatus, ReviewStage, SuggestionVisibility, UTCDateTime


class MarkIn(CamelModel):
    user_id: str
    score: float = Field(ge=0, le=100)


class MarkOut(CamelModel):
    user_id: str
    score: float


class RequirementIn(CamelModel):
    id: str | None = Field(default=None, max_length=40)
    text: str = Field(max_length=300)
    done: bool = False


class RequirementOut(CamelModel):
    id: str
    text: str
    done: bool


class AttachmentOut(CamelModel):
    id: str
    name: str
    size: int
    type: str
    kind: str
    uploaded_by: str | None = None
    uploaded_at: UTCDateTime | None = None
    stored: bool  # false for sample data that has details only, no file


class ReviewOut(CamelModel):
    id: str
    project_id: str
    stage: str
    status: str
    date: dt.date
    mode: str
    venue: str = ""
    panel_ids: list[str] = []
    external_panel: list[str] = []
    max_marks: float
    marks: list[MarkOut] = []
    comments: str = ""
    requirement_changes: list[RequirementOut] = []
    attachments: list[AttachmentOut] = []
    summary: str = ""
    created_by: str | None = None
    created_at: UTCDateTime | None = None
    updated_at: UTCDateTime | None = None


class ReviewBase(CamelModel):
    stage: ReviewStage
    status: MeetingStatus = "Scheduled"
    date: dt.date
    mode: MeetingMode = "Offline"
    venue: str = Field(default="", max_length=120)
    panel_ids: list[str] = Field(default_factory=list, max_length=20)
    external_panel: list[str] = Field(default_factory=list, max_length=20)
    max_marks: float = Field(default=10, gt=0, le=100)
    comments: str = Field(default="", max_length=3000)
    summary: str = Field(default="", max_length=3000)
    requirement_changes: list[RequirementIn] = Field(default_factory=list, max_length=50)
    # Only the faculty guide and the coordinator may send marks; omit to keep the current ones.
    marks: list[MarkIn] | None = None


class ReviewCreate(ReviewBase):
    project_id: str


class ReviewUpdate(ReviewBase):
    pass


class SuggestionOut(CamelModel):
    id: str
    project_id: str
    team_id: str
    author_id: str | None = None
    visibility: str
    recipient_id: str | None = None
    text: str
    acknowledged: bool
    acknowledged_by: str | None = None
    acknowledged_at: UTCDateTime | None = None
    created_at: UTCDateTime | None = None


class SuggestionCreate(CamelModel):
    project_id: str
    visibility: SuggestionVisibility
    recipient_id: str | None = None
    text: str = Field(min_length=1, max_length=1000)

