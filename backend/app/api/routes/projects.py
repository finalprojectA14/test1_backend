from fastapi import APIRouter
from sqlalchemy import delete, select

from app.api.deps import DB, CurrentUser, LeaderUser
from app.core.errors import AppError
from app.db.base import utcnow
from app.models import Project, Review, Task, Team, User
from app.schemas.common import OkResponse
from app.schemas.project import ProjectCreate, ProjectGuideUpdate, ProjectOut, ProjectUpdate
from app.services import access, files
from app.services.events import log_activity, notify

router = APIRouter(prefix="/projects", tags=["projects"])


def _announce_guide_change(db, project: Project, team: Team, from_id: str | None, actor: User) -> None:
    """Log a guide change and tell the new guide, the previous guide and (if someone else changed it) the leader."""
    to_id = project.guide_id
    if not to_id or to_id == from_id:
        return
    guide = db.get(User, to_id)
    name = guide.name if guide else "Someone"
    log_activity(db, user_id=actor.id, project_id=project.id, type="project", message=f"made {name} the guide of “{project.title}”")
    if to_id != actor.id:
        notify(db, user_id=to_id, title="New project to guide", message=f"You are now the guide for “{project.title}” ({team.name}).", link=f"projects/{project.id}")
    if from_id and from_id != actor.id:
        notify(db, user_id=from_id, title="Guide changed", message=f"{name} is now the guide for “{project.title}”.", link="projects")
    if team.leader_id and team.leader_id != actor.id:
        notify(db, user_id=team.leader_id, title="Guide changed", message=f"{name} is now the guide for “{project.title}”.", link=f"projects/{project.id}")


@router.get("", response_model=list[ProjectOut])
def list_projects(db: DB, user: CurrentUser):
    project_ids = access.visible_project_ids(db, user)
    # Also include projects of tasks assigned to the user (e.g. after leaving a team).
    assigned = select(Task.project_id).where(Task.assignee_id == user.id)
    q = select(Project).where((Project.id.in_(project_ids)) | (Project.id.in_(assigned))) if project_ids else select(Project).where(Project.id.in_(assigned))
    return db.scalars(q.order_by(Project.created_at.desc())).all()


@router.get("/{project_id}", response_model=ProjectOut)
def get_project(project_id: str, db: DB, user: CurrentUser):
    project = access.get_project_or_404(db, project_id)
    access.ensure_view_project(db, user, project)
    return project


@router.post("", response_model=ProjectOut, status_code=201)
def create_project(body: ProjectCreate, db: DB, user: LeaderUser):
    team = access.get_team_or_404(db, body.team_id)
    access.ensure_team_leader(user, team)
    guide = access.ensure_faculty(db, body.guide_id or team.faculty_id)
    project = Project(
        title=body.title.strip(), description=body.description.strip(), team_id=team.id, guide_id=guide.id, category=body.category.strip(),
        status=body.status, start_date=body.start_date, end_date=body.end_date,
        tech_stack=[s.strip() for s in body.tech_stack if s.strip()], objectives=[o.strip() for o in body.objectives if o.strip()],
        created_by=user.id, completed_at=utcnow() if body.status == "Completed" else None,
    )
    db.add(project)
    db.flush()
    log_activity(db, user_id=user.id, project_id=project.id, type="project", message=f"created project “{project.title}”")
    for m in team.members:
        if m.user_id != user.id:
            notify(db, user_id=m.user_id, title="New project", message=f"You were added to “{project.title}”.", link=f"projects/{project.id}")
    notify(db, user_id=guide.id, title="New project to guide", message=f"{team.name} created “{project.title}” and chose you as its guide.", link=f"projects/{project.id}")
    db.commit()
    return project


@router.put("/{project_id}", response_model=ProjectOut)
def update_project(project_id: str, body: ProjectUpdate, db: DB, user: CurrentUser):
    project = access.get_project_or_404(db, project_id)
    access.ensure_view_project(db, user, project)
    team = access.team_of_project(db, project)
    changes = body.model_dump(exclude_unset=True)

    if user.role == "faculty":
        # The project's guide may only write remarks.
        if set(changes) - {"faculty_remarks"} or not access.is_guide(user, project):
            raise AppError("Faculty can only add remarks to a project.", 403)
        project.faculty_remarks = (changes.get("faculty_remarks") or "").strip()
        log_activity(db, user_id=user.id, project_id=project.id, type="review", message=f"added remarks on “{project.title}”")
        db.commit()
        return project

    access.ensure_team_leader(user, team)
    changes.pop("faculty_remarks", None)
    start = changes.get("start_date") or project.start_date
    end = changes.get("end_date") or project.end_date
    if end < start:
        raise AppError("The submission date must be after the start date.", 422)
    completing = changes.get("status") == "Completed" and project.status != "Completed"
    from_guide = project.guide_id
    if changes.get("guide_id") is not None:
        access.ensure_faculty(db, changes["guide_id"])
    for key, value in changes.items():
        if value is None:
            continue
        if isinstance(value, str):
            value = value.strip()
        if key in ("tech_stack", "objectives"):
            value = [v.strip() for v in value if v.strip()]
        setattr(project, key, value)
    if completing:
        project.completed_at = utcnow()
    elif "status" in changes and changes["status"] != "Completed":
        project.completed_at = None
    log_activity(
        db, user_id=user.id, project_id=project.id, type="complete" if completing else "project",
        message=f"marked project “{project.title}” as completed" if completing else f"updated project “{project.title}”",
    )
    _announce_guide_change(db, project, team, from_guide, user)
    if completing:
        notify(db, user_id=project.guide_id, title="Project completed", message=f"{team.name} completed “{project.title}”.", type="complete", link="completion")
    db.commit()
    return project


@router.put("/{project_id}/guide", response_model=ProjectOut)
def set_project_guide(project_id: str, body: ProjectGuideUpdate, db: DB, user: CurrentUser):
    """Team leader or coordinator: choose the project's faculty guide."""
    project = access.get_project_or_404(db, project_id)
    access.ensure_view_project(db, user, project)
    team = access.team_of_project(db, project)
    if not access.can_change_guide(user, team):
        raise AppError("Only the team leader or the project coordinator can change the guide.", 403)
    guide = access.ensure_faculty(db, body.guide_id)
    from_guide = project.guide_id
    project.guide_id = guide.id
    _announce_guide_change(db, project, team, from_guide, user)
    db.commit()
    return project


@router.delete("/{project_id}", response_model=OkResponse)
def delete_project(project_id: str, db: DB, user: CurrentUser):
    project = access.get_project_or_404(db, project_id)
    access.ensure_view_project(db, user, project)
    access.ensure_team_leader(user, access.team_of_project(db, project))
    task_ids = list(db.scalars(select(Task.id).where(Task.project_id == project.id)))
    review_ids = list(db.scalars(select(Review.id).where(Review.project_id == project.id)))
    title = project.title
    # Database ON DELETE CASCADE removes tasks, subtasks, evidence rows, comments, dependencies, reviews and suggestions.
    db.execute(delete(Project).where(Project.id == project.id))
    log_activity(db, user_id=user.id, type="project", message=f"deleted project “{title}”")
    db.commit()
    for tid in task_ids:
        files.delete_task_folder(tid)
    for rid in review_ids:
        files.delete_task_folder(files.review_folder(rid))
    return OkResponse(message="Project deleted.")
