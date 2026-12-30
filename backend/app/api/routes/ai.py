"""Predictions from the trained models: task delay risk, project risk and assignee suggestions.

Everyone only gets predictions for tasks and projects they can already see.
"""
from datetime import date
from typing import Literal

from fastapi import APIRouter
from pydantic import Field
from sqlalchemy import select

from app.ai import service
from app.api.deps import DB, CurrentUser
from app.models import Project
from app.schemas.common import CamelModel
from app.services import access

router = APIRouter(prefix="/ai", tags=["ai"])


class AssigneeQuery(CamelModel):
    project_id: str
    deadline: date
    priority: Literal["Low", "Medium", "High"] = "Medium"
    title: str = Field(default="", max_length=120)
    description: str = Field(default="", max_length=5000)
    subtasks: int = Field(default=0, ge=0, le=50)
    dependency_ids: list[str] = Field(default_factory=list, max_length=50)


@router.get("/status")
def ai_status(user: CurrentUser):
    """Which models are loaded, when and on what data they were trained, and how well they tested."""
    return service.status()


@router.get("/task-risk")
def task_risk(db: DB, user: CurrentUser, project_id: str | None = None):
    """Delay risk for the open tasks the user can see (optionally one project's)."""
    query = access.visible_task_query(db, user)
    if project_id:
        query = query.where(service.Task.project_id == project_id)
    return service.task_risks(db, user, list(db.scalars(query).unique()))


@router.get("/project-risk")
def project_risk(db: DB, user: CurrentUser):
    """Risk of finishing late or with weak review marks, for the active projects the user can see."""
    ids = access.visible_project_ids(db, user)
    projects = list(db.scalars(select(Project).where(Project.id.in_(ids)))) if ids else []
    return service.project_risks(db, projects)


@router.post("/assignee-suggestions")
def assignee_suggestions(body: AssigneeQuery, db: DB, user: CurrentUser):
    """Team leader: which team member is most likely to finish a new task on time."""
    project = access.get_project_or_404(db, body.project_id)
    access.ensure_view_project(db, user, project)
    team = access.team_of_project(db, project)
    access.ensure_team_leader(user, team)
    candidates = [m.user_id for m in team.members]
    return service.assignee_suggestions(
        db, project, deadline=body.deadline, priority=body.priority, title=body.title, description=body.description,
        subtasks=body.subtasks, dependency_ids=body.dependency_ids, candidates=candidates,
    )
