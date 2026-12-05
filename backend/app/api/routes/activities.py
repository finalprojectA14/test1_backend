from datetime import date, datetime, time, timedelta

from fastapi import APIRouter, Query
from sqlalchemy import and_, or_, select

from app.api.deps import DB, CurrentUser
from app.models import Activity, Team, TeamMember
from app.schemas.misc import ActivityOut
from app.services import access

router = APIRouter(prefix="/activities", tags=["activities"])


def visible_activity_condition(db, user):
    team_ids = access.visible_team_ids(db, user)
    project_ids = access.visible_project_ids(db, user, team_ids)
    conds = [Activity.user_id == user.id]
    if project_ids:
        conds.append(Activity.project_id.in_(project_ids))
    if team_ids:
        people = set(db.scalars(select(TeamMember.user_id).where(TeamMember.team_id.in_(team_ids))))
        for leader_id, faculty_id in db.execute(select(Team.leader_id, Team.faculty_id).where(Team.id.in_(team_ids))):
            people.update({leader_id, faculty_id})
        # Team-level events (no project) by people in the user's teams.
        conds.append(and_(Activity.project_id.is_(None), Activity.user_id.in_(people)))
    return or_(*conds)


@router.get("", response_model=list[ActivityOut])
def list_activities(
    db: DB, user: CurrentUser,
    project_id: str | None = Query(None, alias="projectId"), user_id: str | None = Query(None, alias="userId"),
    type: str | None = None, date_from: date | None = Query(None, alias="from"), date_to: date | None = Query(None, alias="to"),
    limit: int = 500,
):
    q = select(Activity).where(visible_activity_condition(db, user))
    if project_id:
        q = q.where(Activity.project_id == project_id)
    if user_id:
        q = q.where(Activity.user_id == user_id)
    if type:
        q = q.where(Activity.type == type)
    if date_from:
        q = q.where(Activity.created_at >= datetime.combine(date_from, time.min))
    if date_to:
        q = q.where(Activity.created_at < datetime.combine(date_to + timedelta(days=1), time.min))
    limit = max(1, min(limit, 2000))
    return db.scalars(q.order_by(Activity.created_at.desc()).limit(limit)).all()
