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


class EvaluationIn(CamelModel):
    marks: list[MarkIn] = Field(default_factory=list, max_length=20)
    comments: str = Field(default="", max_length=3000)


class EvaluationOut(CamelModel):
    id: str
    section: str
    evaluator_id: str | None = None
    marks: list[MarkOut] = []
    comments: str = ""
    updated_by: str | None = None
    updated_at: UTCDateTime | None = None


class DateRequestOut(CamelModel):
    date: dt.date
    note: str = ""
    requested_by: str | None = None
    requested_at: UTCDateTime | None = None


class ReviewRequestIn(CamelModel):
    """The team leader asks the coordinator for a review."""

    project_id: str
    stage: ReviewStage
    date: dt.date
    mode: MeetingMode = "Offline"
    note: str = Field(default="", max_length=500)


class DateRequestIn(CamelModel):
    date: dt.date
    note: str = Field(default="", max_length=500)


class DateRequestResolve(CamelModel):
    accept: bool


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
    evaluations: list[EvaluationOut] = []
    date_request: DateRequestOut | None = None
    requirement_changes: list[RequirementOut] = []
    attachments: list[AttachmentOut] = []
    summary: str = ""
    created_by: str | None = None
    created_at: UTCDateTime | None = None
    updated_at: UTCDateTime | None = None


class ReviewBase(CamelModel):
    """Meeting details – only the coordinator sends these. Marks and comments go to /evaluations."""

    stage: ReviewStage
    status: MeetingStatus = "Scheduled"
    date: dt.date
    mode: MeetingMode = "Offline"
    venue: str = Field(default="", max_length=120)
    panel_ids: list[str] = Field(default_factory=list, max_length=20)
    external_panel: list[str] = Field(default_factory=list, max_length=20)
    max_marks: float = Field(default=10, gt=0, le=100)  # per section
    summary: str = Field(default="", max_length=3000)
    requirement_changes: list[RequirementIn] = Field(default_factory=list, max_length=50)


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

