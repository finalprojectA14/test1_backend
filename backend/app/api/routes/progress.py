from fastapi import APIRouter
from sqlalchemy import select

from app.api.deps import DB, CurrentUser
from app.core.errors import AppError
from app.models import TASK_LOAD_OPTIONS, Activity, Task, User
from app.schemas.misc import MemberMetricsOut, TaskStatsOut
from app.services import access
from app.services.progress import member_metrics, task_stats, team_contribution
from app.services.serializers import task_index

router = APIRouter(prefix="/progress", tags=["progress"])


def project_tasks(db, project_id: str) -> list[Task]:
    return list(db.scalars(select(Task).where(Task.project_id == project_id).options(*TASK_LOAD_OPTIONS)))


def project_contribution_rows(db, project) -> list[dict]:
    team = access.team_of_project(db, project)
    tasks = project_tasks(db, project.id)
    activities = list(db.scalars(select(Activity).where(Activity.user_id.in_([m.user_id for m in team.members]))))
    return team_contribution([m.user_id for m in team.members], tasks, activities, task_index(db, tasks))


@router.get("/projects/{project_id}", response_model=TaskStatsOut)
def project_progress(project_id: str, db: DB, user: CurrentUser):
    project = access.get_project_or_404(db, project_id)
    access.ensure_view_project(db, user, project)
    tasks = project_tasks(db, project.id)
    return task_stats(tasks, task_index(db, tasks))


@router.get("/projects/{project_id}/contribution", response_model=list[MemberMetricsOut])
def project_contribution(project_id: str, db: DB, user: CurrentUser):
    project = access.get_project_or_404(db, project_id)
    access.ensure_view_project(db, user, project)
    return project_contribution_rows(db, project)


@router.get("/members/{member_id}", response_model=MemberMetricsOut)
def member_progress(member_id: str, db: DB, user: CurrentUser):
    """A member's metrics across the projects the requesting user can see."""
    member = db.get(User, member_id)
    if not member:
        raise AppError("User not found.", 404)
    if member_id == user.id:
        tasks = list(db.scalars(access.visible_task_query(db, user)))
    else:
        project_ids = access.visible_project_ids(db, user)
        tasks = list(db.scalars(select(Task).where(Task.project_id.in_(project_ids)).options(*TASK_LOAD_OPTIONS))) if project_ids else []
        if not any(t.assignee_id == member_id for t in tasks) and not _shares_team(db, user, member_id):
            raise AppError("User not found.", 404)
    activities = list(db.scalars(select(Activity).where(Activity.user_id == member_id)))
    return member_metrics(member_id, tasks, activities, task_index(db, tasks))


def _shares_team(db, user, member_id: str) -> bool:
    from app.models import Team

    for team_id in access.visible_team_ids(db, user):
        team = db.get(Team, team_id)
        if team.leader_id == member_id or access.is_member(team, member_id):
            return True
    return False
