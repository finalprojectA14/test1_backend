"""Predictions from the trained models: task delay risk, project risk and assignee suggestions.

Everyone only gets predictions for tasks and projects they can already see.
"""
from datetime import date
from typing import Literal

from fastapi import APIRouter
from pydantic import Field
from sqlalchemy import select

from app.ai import consent, service, writing
from app.api.deps import DB, CoordinatorUser, CurrentUser
from app.core.errors import AppError
from app.models import Project, Review, Task, User
from app.schemas.common import CamelModel, Priority
from app.services import access

router = APIRouter(prefix="/ai", tags=["ai"])


class AssigneeQuery(CamelModel):
    project_id: str
    deadline: date
    priority: Priority = "Medium"
    title: str = Field(default="", max_length=120)
    description: str = Field(default="", max_length=5000)
    subtasks: int = Field(default=0, ge=0, le=50)
    dependency_ids: list[str] = Field(default_factory=list, max_length=50)


@router.get("/status")
def ai_status(user: CurrentUser):
    """Which models are loaded, when and on what data they were trained, how well they tested, and writing help."""
    return {**service.status(), "writing": writing.status()}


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


@router.get("/training-progress")
def training_progress(db: DB, user: CoordinatorUser):
    """Coordinator: how many students and teams agreed to training, and how much usable real data there is so far."""
    return consent.progress(db)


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


# ---------------------------------------------------------------- writing help (Claude API)

STAFF = ("faculty", "panel", "coordinator")


class WriteIn(CamelModel):
    kind: Literal["task_description", "progress_summary", "review_feedback"]
    project_id: str | None = None
    review_id: str | None = None
    title: str = Field(default="", max_length=120)
    text: str = Field(default="", max_length=5000)  # the user's draft or rough notes


def _first(name: str | None) -> str:
    return (name or "").split(" ")[0] or "Unassigned"


def _task_facts(db, user, body: WriteIn) -> str:
    if not body.project_id or len(body.title.strip()) < 3:
        raise AppError("Choose a project and enter a task title first.", 422)
    project = access.get_project_or_404(db, body.project_id)
    access.ensure_view_project(db, user, project)
    access.ensure_team_leader(user, access.team_of_project(db, project))
    stack = ", ".join(project.tech_stack or [])
    return (f"Project: {project.title}\nTech stack: {stack or 'not given'}\nTask title: {body.title.strip()}\n"
            f"User's draft description: {body.text.strip() or '(none)'}")


def _summary_facts(db, user, body: WriteIn) -> str:
    if not body.project_id:
        raise AppError("Choose a project first.", 422)
    project = access.get_project_or_404(db, body.project_id)
    access.ensure_view_project(db, user, project)
    team = access.team_of_project(db, project)
    if user.role not in STAFF and not access.is_team_leader(user, team):
        raise AppError("Progress summaries are for the team leader and staff.", 403)
    today = writing._today()
    tasks = db.scalars(select(Task).where(Task.project_id == project.id).order_by(Task.deadline)).all()
    names = {u.id: u.name for u in db.scalars(select(User).where(User.id.in_({t.assignee_id for t in tasks if t.assignee_id}))).all()}
    lines = []
    for t in tasks[:80]:
        status = "Overdue" if t.status != "Completed" and t.deadline < today else t.status
        done = f", finished {t.completed_at.date().isoformat()}" if t.completed_at else ""
        lines.append(f"- {t.title} | {status} | due {t.deadline.isoformat()} | {_first(names.get(t.assignee_id))}{done}")
    done = sum(1 for t in tasks if t.status == "Completed")
    return (f"Project: {project.title} ({project.status})\nRuns {project.start_date.isoformat()} to {project.end_date.isoformat()}; today is {today.isoformat()}\n"
            f"Tasks: {len(tasks)} total, {done} completed\nTask list (title | status | deadline | assignee):\n" + ("\n".join(lines) or "(no tasks yet)")
            + (f"\nExtra notes from {user.role}: {body.text.strip()}" if body.text.strip() else ""))


def _feedback_facts(db, user, body: WriteIn) -> str:
    if not body.review_id:
        raise AppError("Choose a review first.", 422)
    if len(body.text.strip()) < 10:
        raise AppError("Write a few rough notes first; the AI turns them into feedback.", 422)
    review = db.get(Review, body.review_id)
    if not review:
        raise AppError("Review not found.", 404)
    project = access.get_project_or_404(db, review.project_id)
    access.ensure_view_project(db, user, project)
    if user.role not in STAFF:
        raise AppError("Review feedback is written by the panel, the guide or the coordinator.", 403)
    return f"Project: {project.title}\nReview: {review.stage}\nReviewer's rough notes:\n{body.text.strip()}"


FACTS = {"task_description": _task_facts, "progress_summary": _summary_facts, "review_feedback": _feedback_facts}


@router.post("/write")
def write(body: WriteIn, db: DB, user: CurrentUser):
    """A draft from Claude for the user to edit. Counts towards the user's daily limit when it succeeds."""
    writing.client()  # 503 when writing help isn't configured
    facts = FACTS[body.kind](db, user, body)
    writing.ensure_quota(db, user.id)
    draft = writing.write(body.kind, facts)
    used = writing.record_use(db, user.id)
    return {"text": draft.text, "model": draft.model, "truncated": draft.truncated,
            "remainingToday": max(0, writing.get_settings().writing_daily_limit - used)}
