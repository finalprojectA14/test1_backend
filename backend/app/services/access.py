"""Role-based visibility and permission rules (the server-side source of truth).

Visibility
  faculty – the projects they guide (and their tasks), plus teams they are the default guide of
  leader  – teams they lead or belong to
  student – teams they belong to
  coordinator – every team
  panel   – teams whose review panel they sit on (view only)
  Everyone also sees tasks assigned to them.
"""
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models import TASK_LOAD_OPTIONS, Project, Suggestion, Task, Team, TeamMember, TeamPanelMember, User

FORBIDDEN = "You don't have permission to do that."


def visible_team_ids(db: Session, user: User) -> set[str]:
    if user.role == "coordinator":
        return set(db.scalars(select(Team.id)))
    if user.role == "panel":
        return set(db.scalars(select(TeamPanelMember.team_id).where(TeamPanelMember.user_id == user.id)))
    if user.role == "faculty":
        guided = select(Project.team_id).where(Project.guide_id == user.id)
        return set(db.scalars(select(Team.id).where(or_(Team.faculty_id == user.id, Team.id.in_(guided)))))
    member_of = select(TeamMember.team_id).where(TeamMember.user_id == user.id)
    return set(db.scalars(select(Team.id).where(or_(Team.leader_id == user.id, Team.id.in_(member_of)))))


def visible_project_ids(db: Session, user: User, team_ids: set[str] | None = None) -> set[str]:
    if user.role == "faculty":  # a guide sees only the projects they guide
        return set(db.scalars(select(Project.id).where(Project.guide_id == user.id)))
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


def can_view_project(db: Session, user: User, project: Project) -> bool:
    if user.role == "faculty":
        return project.guide_id == user.id
    return project.team_id in visible_team_ids(db, user)


def ensure_view_project(db: Session, user: User, project: Project) -> None:
    if not can_view_project(db, user, project):
        raise AppError("Project not found.", 404)


def can_view_task(db: Session, user: User, task: Task) -> bool:
    if task.assignee_id == user.id:
        return True
    project = db.get(Project, task.project_id)
    return bool(project) and can_view_project(db, user, project)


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


# ---------- project reviews & panel suggestions ----------

def is_guide(user: User, project: Project) -> bool:
    """The project's faculty guide."""
    return user.role == "faculty" and project.guide_id == user.id


def can_change_guide(user: User, team: Team) -> bool:
    """Choose a project's guide: the team leader and the coordinator."""
    return user.role == "coordinator" or is_team_leader(user, team)


def ensure_faculty(db: Session, user_id: str | None) -> User:
    faculty = db.get(User, user_id) if user_id else None
    if not faculty or faculty.role != "faculty" or not faculty.is_active:
        raise AppError("Choose a valid faculty guide.", 422)
    return faculty


def can_request_review(user: User, team: Team) -> bool:
    """Ask the coordinator for a review or a new review date: the team leader."""
    return is_team_leader(user, team)


def can_schedule_review(user: User) -> bool:
    """Schedule reviews, edit their details (date, panel, maximum marks, changes, summary), accept dates, delete."""
    return user.role == "coordinator"


def can_upload_review_file(user: User, team: Team) -> bool:
    """Add files to a review: the team leader and the coordinator."""
    return user.role == "coordinator" or is_team_leader(user, team)


def can_toggle_requirement(user: User, team: Team) -> bool:
    """Tick off requirement changes: the team leader and the coordinator."""
    return user.role == "coordinator" or is_team_leader(user, team)


def can_edit_evaluation(user: User, review, project: Project, section: str, panel_member_id: str | None) -> bool:
    """Each section is kept separate: a panel member edits only their own panel evaluation, the project's
    guide only the guide section, the coordinator the coordinator section – and may correct any section."""
    if review.status == "Requested":
        return False
    if user.role == "coordinator":
        return True
    if section == "panel":
        return panel_member_id == user.id and user.id in (review.panel_ids or [])
    if section == "guide":
        return is_guide(user, project)
    return False


def can_see_suggestion(user: User, s: Suggestion, team: Team | None, project: Project | None) -> bool:
    """Team-wide: the team, the project's guide, the team's panel and coordinators. Private: only the author and the recipient."""
    if s.author_id == user.id or s.recipient_id == user.id:
        return True
    if s.visibility != "team" or team is None:
        return False
    return (
        user.role == "coordinator"
        or (project is not None and is_guide(user, project))
        or user.id in team.panel_ids
        or team.leader_id == user.id
        or is_member(team, user.id)
    )
