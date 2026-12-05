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


Role = Literal["student", "leader", "faculty"]
SignupRole = Literal["student", "leader"]  # faculty accounts are created by an administrator script
TaskStatus = Literal["To Do", "In Progress", "Completed", "Overdue", "Blocked"]
SettableTaskStatus = Literal["To Do", "In Progress", "Completed", "Blocked"]
Priority = Literal["Low", "Medium", "High", "Critical"]
ProjectStatus = Literal["Planning", "Active", "On Hold", "Completed"]
ReviewStatus = Literal["Pending", "Approved", "Needs Revision"]


class OkResponse(CamelModel):
    ok: bool = True
    message: str | None = None
