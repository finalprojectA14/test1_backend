"""Shared schema building blocks.

* CamelModel: JSON uses camelCase (assigneeId, createdAt…) exactly like the frontend; Python stays snake_case.
* UTCDateTime: naive-UTC DB timestamps are serialised as ISO-8601 with a trailing 'Z'.
"""
from datetime import datetime, timezone
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, PlainSerializer
from pydantic.alias_generators import to_camel


def _utc_iso(dt: datetime | None) -> str | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


UTCDateTime = Annotated[datetime, PlainSerializer(_utc_iso, return_type=str | None)]


class CamelModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, from_attributes=True, extra="ignore")


Role = Literal["student", "leader", "faculty", "coordinator", "panel"]
SignupRole = Literal["student", "leader"]  # faculty / coordinator / panel accounts are created by a coordinator or an administrator script
StaffRole = Literal["faculty", "panel"]  # accounts a coordinator can create
TaskStatus = Literal["To Do", "In Progress", "Completed", "Overdue", "Blocked"]
SettableTaskStatus = Literal["To Do", "In Progress", "Completed", "Blocked"]
Priority = Literal["Low", "Medium", "High", "Critical"]
ProjectStatus = Literal["Planning", "Active", "On Hold", "Completed"]
ReviewStatus = Literal["Pending", "Approved", "Needs Revision"]
ReviewStage = Literal["Review 0", "Review 1", "Review 2", "Review 3", "Final Review"]
MeetingStatus = Literal["Scheduled", "Completed", "Postponed"]  # set by the coordinator; "Requested" comes from a leader request
EvaluationSection = Literal["panel", "guide", "coordinator"]
MeetingMode = Literal["Offline", "Online"]
AttachmentKind = Literal["Presentation", "Report", "Abstract", "Minutes of meeting", "Other"]
SuggestionVisibility = Literal["team", "leader", "member"]


class OkResponse(CamelModel):
    ok: bool = True
    message: str | None = None
