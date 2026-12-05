"""Server-side side effects: activity history and notifications (ported from the frontend's mockDb)."""
from sqlalchemy.orm import Session

from app.models import Activity, Notification, Project, Team, User


def log_activity(db: Session, *, user_id: str | None, type: str, message: str, project_id: str | None = None, task_id: str | None = None) -> None:
    db.add(Activity(user_id=user_id, project_id=project_id, task_id=task_id, type=type, message=message[:400]))


def notify(db: Session, *, user_id: str | None, title: str, message: str, type: str = "info", link: str = "") -> None:
    if not user_id:
        return
    db.add(Notification(user_id=user_id, title=title[:120], message=message[:400], type=type, link=link))


def name_of(db: Session, user_id: str | None) -> str:
    user = db.get(User, user_id) if user_id else None
    return user.name if user else "Someone"


def active_project_id(db: Session, team_id: str) -> str | None:
    project = (
        db.query(Project).filter(Project.team_id == team_id, Project.status != "Completed").order_by(Project.created_at.desc()).first()
    )
    return project.id if project else None


def leader_of_project(db: Session, project_id: str) -> str | None:
    project = db.get(Project, project_id)
    team = db.get(Team, project.team_id) if project else None
    return team.leader_id if team else None
