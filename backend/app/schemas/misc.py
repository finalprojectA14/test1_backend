from app.schemas.common import CamelModel, UTCDateTime


class NotificationOut(CamelModel):
    id: str
    user_id: str
    title: str
    message: str
    type: str
    link: str = ""
    read: bool
    created_at: UTCDateTime | None


class ActivityOut(CamelModel):
    id: str
    user_id: str | None
    project_id: str | None = None
    task_id: str | None = None
    type: str
    message: str
    created_at: UTCDateTime | None


class TaskStatsOut(CamelModel):
    total: int
    completed: int
    in_progress: int
    todo: int
    overdue: int
    blocked: int
    pending: int
    progress: int


class MemberMetricsOut(CamelModel):
    user_id: str
    assigned: int
    completed: int
    in_progress: int
    pending: int
    overdue: int
    blocked: int
    completion_rate: int
    evidence: int
    comments: int
    subtasks_done: int
    activity_count: int
    score: int
    contribution: float | None = None
