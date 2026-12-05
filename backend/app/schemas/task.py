from datetime import date

from pydantic import Field

from app.schemas.common import CamelModel, Priority, ReviewStatus, SettableTaskStatus, TaskStatus, UTCDateTime


class SubtaskOut(CamelModel):
    id: str
    title: str
    done: bool


class EvidenceOut(CamelModel):
    id: str
    name: str
    size: int = 0
    type: str
    note: str = ""
    link: str = ""
    has_file: bool = False
    uploaded_by: str | None
    uploaded_at: UTCDateTime | None
    review_status: ReviewStatus
    review_comment: str = ""
    reviewed_by: str | None = None


class CommentOut(CamelModel):
    id: str
    user_id: str | None
    text: str
    created_at: UTCDateTime | None


class TaskOut(CamelModel):
    id: str
    project_id: str
    title: str
    description: str = ""
    assignee_id: str | None
    created_by: str | None
    priority: Priority
    deadline: date
    status: TaskStatus
    effective_status: TaskStatus
    dependencies: list[str] = []
    subtasks: list[SubtaskOut] = []
    evidence: list[EvidenceOut] = []
    comments: list[CommentOut] = []
    created_at: UTCDateTime | None
    updated_at: UTCDateTime | None
    completed_at: UTCDateTime | None = None


class SubtaskIn(CamelModel):
    title: str = Field(min_length=2, max_length=120)
    done: bool = False


class TaskCreate(CamelModel):
    project_id: str
    title: str = Field(min_length=3, max_length=120)
    description: str = Field(default="", max_length=1500)
    assignee_id: str
    priority: Priority = "Medium"
    deadline: date
    status: SettableTaskStatus = "To Do"
    dependencies: list[str] = Field(default_factory=list, max_length=50)
    subtasks: list[SubtaskIn] = Field(default_factory=list, max_length=50)


class TaskUpdate(CamelModel):
    """Partial update. Extra fields the frontend sends (comments, evidence…) are ignored."""

    title: str | None = Field(default=None, min_length=3, max_length=120)
    description: str | None = Field(default=None, max_length=1500)
    assignee_id: str | None = None
    priority: Priority | None = None
    deadline: date | None = None
    status: TaskStatus | None = None
    dependencies: list[str] | None = Field(default=None, max_length=50)


class StatusChange(CamelModel):
    status: SettableTaskStatus


class SubtaskCreate(CamelModel):
    title: str = Field(min_length=2, max_length=120)


class CommentCreate(CamelModel):
    text: str = Field(min_length=1, max_length=1000)


class EvidenceReview(CamelModel):
    status: ReviewStatus
    comment: str = Field(default="", max_length=1000)
