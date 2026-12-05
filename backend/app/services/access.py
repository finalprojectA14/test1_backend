"""Role-based visibility and permission rules (the server-side source of truth).

Visibility
  faculty – teams they guide, and those teams' projects/tasks
  leader  – teams they lead or belong to
  student – teams they belong to
  Everyone also sees tasks assigned to them.
"""
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models import TASK_LOAD_OPTIONS, Project, Task, Team, TeamMember, User

FORBIDDEN = "You don't have permission to do that."


def visible_team_ids(db: Session, user: User) -> set[str]:
    if user.role == "faculty":
        return set(db.scalars(select(Team.id).where(Team.faculty_id == user.id)))
    member_of = select(TeamMember.team_id).where(TeamMember.user_id == user.id)
    return set(db.scalars(select(Team.id).where(or_(Team.leader_id == user.id, Team.id.in_(member_of)))))


def visible_project_ids(db: Session, user: User, team_ids: set[str] | None = None) -> set[str]:
    team_ids = visible_team_ids(db, user) if team_ids is None else team_ids
    if not team_ids:
        return set()
    return set(db.scalars(select(Project.id).where(Project.team_id.in_(team_ids))))


def visible_task_query(db: Session, user: User):
    project_ids = visible_project_ids(db, user)
    cond = Task.assignee_id == user.id
    if project_ids:
        cond = or_(cond, Task.project_id.in_(project_ids))
    return select(Task).where(cond).options(*TASK_LOAD_OPTIONS)


def team_of_project(db: Session, project: Project) -> Team:
    team = db.get(Team, project.team_id)
    if not team:
        raise AppError("The project's team no longer exists.", 404)
    return team


def get_team_or_404(db: Session, team_id: str) -> Team:
    team = db.get(Team, team_id)
    if not team:
        raise AppError("Team not found.", 404)
    return team


def get_project_or_404(db: Session, project_id: str) -> Project:
    project = db.get(Project, project_id)
    if not project:
        raise AppError("Project not found.", 404)
    return project


def get_task_or_404(db: Session, task_id: str) -> Task:
    task = db.get(Task, task_id, options=TASK_LOAD_OPTIONS)
    if not task:
        raise AppError("Task not found.", 404)
    return task


def can_view_team(db: Session, user: User, team: Team) -> bool:
    return team.id in visible_team_ids(db, user)


def ensure_view_team(db: Session, user: User, team: Team) -> None:
    if not can_view_team(db, user, team):
        raise AppError("Team not found.", 404)  # don't reveal existence


def ensure_view_project(db: Session, user: User, project: Project) -> None:
    if project.team_id not in visible_team_ids(db, user):
        raise AppError("Project not found.", 404)


def can_view_task(db: Session, user: User, task: Task) -> bool:
    if task.assignee_id == user.id:
        return True
    project = db.get(Project, task.project_id)
    return bool(project) and project.team_id in visible_team_ids(db, user)


def ensure_view_task(db: Session, user: User, task: Task) -> None:
    if not can_view_task(db, user, task):
        raise AppError("Task not found.", 404)


def is_team_leader(user: User, team: Team) -> bool:
    return user.role == "leader" and team.leader_id == user.id


def ensure_team_leader(user: User, team: Team) -> None:
    if not is_team_leader(user, team):
        raise AppError("Only the team leader can do that.", 403)


def task_team(db: Session, task: Task) -> Team:
    return team_of_project(db, get_project_or_404(db, task.project_id))


def ensure_assignee_or_leader(db: Session, user: User, task: Task) -> Team:
    team = task_team(db, task)
    if task.assignee_id != user.id and not is_team_leader(user, team):
        raise AppError("Only the assignee or the team leader can do that.", 403)
    return team


def is_member(team: Team, user_id: str) -> bool:
    return any(m.user_id == user_id for m in team.members)
