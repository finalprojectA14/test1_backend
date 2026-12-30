"""ORM → response-schema conversion for objects with computed fields."""
from sqlalchemy import select
from sqlalchemy.orm import selectinload
from sqlalchemy.orm import Session

from app.models import TASK_LOAD_OPTIONS, Task, User
from app.schemas.task import CommentOut, EvidenceOut, SubtaskOut, TaskOut
from app.schemas.user import UserPrivate
from app.services.progress import effective_status


def task_index(db: Session, tasks: list[Task]) -> dict[str, Task]:
    """Tasks plus every task they depend on, keyed by id (for Blocked detection)."""
    by_id = {t.id: t for t in tasks}
    missing = {d for t in tasks for d in t.dependency_ids if d not in by_id}
    if missing:
        by_id.update({t.id: t for t in db.scalars(select(Task).where(Task.id.in_(missing)).options(selectinload(Task.dependency_links)))})
    return by_id


def task_out(task: Task, by_id: dict[str, Task]) -> TaskOut:
    return TaskOut(
        id=task.id,
        project_id=task.project_id,
        title=task.title,
        description=task.description or "",
        assignee_id=task.assignee_id,
        created_by=task.created_by,
        priority=task.priority,
        deadline=task.deadline,
        status=task.status,
        effective_status=effective_status(task, by_id),
        dependencies=task.dependency_ids,
        subtasks=[SubtaskOut.model_validate(s) for s in task.subtasks],
        evidence=[
            EvidenceOut(
                id=e.id, name=e.name, size=e.size, type=e.content_type, note=e.note or "", link=e.link or "",
                has_file=bool(e.stored_path), uploaded_by=e.uploaded_by, uploaded_at=e.uploaded_at,
                review_status=e.review_status, review_comment=e.review_comment or "", reviewed_by=e.reviewed_by,
            )
            for e in task.evidence
        ],
        comments=[CommentOut.model_validate(c) for c in task.comments],
        created_at=task.created_at,
        updated_at=task.updated_at,
        completed_at=task.completed_at,
    )


def tasks_out(db: Session, tasks: list[Task]) -> list[TaskOut]:
    by_id = task_index(db, tasks)
    return [task_out(t, by_id) for t in tasks]


def one_task_out(db: Session, task: Task) -> TaskOut:
    return task_out(task, task_index(db, [task]))


def user_out(user: User, viewer: User) -> UserPrivate:
    """Phone numbers and training consent are private: only the user themself sees theirs."""
    out = UserPrivate.model_validate(user)
    if user.id != viewer.id:
        out.phone = ""
        out.training_consent = False
        out.training_consent_at = None
    return out
