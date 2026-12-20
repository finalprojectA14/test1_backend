"""Review panel suggestions.

Panel members write them for teams on their panel – to the whole team, or privately to the
leader or one member. Private suggestions are visible only to the author and the recipient.
"""
from fastapi import APIRouter
from sqlalchemy import or_, select

from app.api.deps import DB, CurrentUser, PanelUser
from app.core.errors import AppError
from app.db.base import utcnow
from app.models import Project, Suggestion, Team
from app.schemas.common import OkResponse
from app.schemas.review import SuggestionCreate, SuggestionOut
from app.services import access
from app.services.events import notify

router = APIRouter(prefix="/suggestions", tags=["suggestions"])


def _get(db, suggestion_id: str, user) -> tuple[Suggestion, Team | None]:
    s = db.get(Suggestion, suggestion_id)
    team = db.get(Team, s.team_id) if s else None
    project = db.get(Project, s.project_id) if s else None
    if not s or not access.can_see_suggestion(user, s, team, project):
        raise AppError("Suggestion not found.", 404)
    return s, team


@router.get("", response_model=list[SuggestionOut])
def list_suggestions(db: DB, user: CurrentUser):
    team_ids = access.visible_team_ids(db, user)
    cond = or_(Suggestion.author_id == user.id, Suggestion.recipient_id == user.id)
    if team_ids:
        cond = or_(cond, Suggestion.team_id.in_(team_ids))
    rows = db.scalars(select(Suggestion).where(cond).order_by(Suggestion.created_at.desc())).all()
    teams = {t.id: t for t in db.scalars(select(Team).where(Team.id.in_({s.team_id for s in rows})))} if rows else {}
    projects = {p.id: p for p in db.scalars(select(Project).where(Project.id.in_({s.project_id for s in rows})))} if rows else {}
    return [s for s in rows if access.can_see_suggestion(user, s, teams.get(s.team_id), projects.get(s.project_id))]


@router.post("", response_model=SuggestionOut, status_code=201)
def create_suggestion(body: SuggestionCreate, db: DB, user: PanelUser):
    project = access.get_project_or_404(db, body.project_id)
    team = access.team_of_project(db, project)
    if user.id not in team.panel_ids:
        raise AppError("You can only send suggestions to teams on your review panel.", 403)
    if body.visibility == "leader":
        recipient_id = team.leader_id
    elif body.visibility == "member":
        if not body.recipient_id or not access.is_member(team, body.recipient_id):
            raise AppError("Choose a member of this team.", 422)
        recipient_id = body.recipient_id
    else:
        recipient_id = None
    s = Suggestion(project_id=project.id, team_id=team.id, author_id=user.id, visibility=body.visibility,
                   recipient_id=recipient_id, text=body.text.strip())
    if not s.text:
        raise AppError("Write your suggestion.", 422)
    db.add(s)
    targets = [recipient_id] if recipient_id else [m.user_id for m in team.members]
    what = "sent you a private suggestion" if recipient_id else f"posted a suggestion for {team.name}"
    for uid in targets:
        notify(db, user_id=uid, title="Panel suggestion", message=f"{user.name} {what} on “{project.title}”.", type="suggestion", link="suggestions")
    db.commit()
    db.refresh(s)
    return s


@router.patch("/{suggestion_id}/acknowledge", response_model=SuggestionOut)
def acknowledge(suggestion_id: str, db: DB, user: CurrentUser):
    """Toggle "addressed". The recipient, or for team-wide suggestions the team leader."""
    s, team = _get(db, suggestion_id, user)
    allowed = s.recipient_id == user.id if s.recipient_id else bool(team and team.leader_id == user.id)
    if not allowed:
        raise AppError("Only the person the suggestion was sent to can mark it as addressed.", 403)
    s.acknowledged = not s.acknowledged
    s.acknowledged_by = user.id
    s.acknowledged_at = utcnow()
    if s.acknowledged:
        notify(db, user_id=s.author_id, title="Suggestion addressed", message=f"{user.name} marked your suggestion as addressed.", type="suggestion", link="suggestions")
    db.commit()
    db.refresh(s)
    return s


@router.delete("/{suggestion_id}", response_model=OkResponse)
def delete_suggestion(suggestion_id: str, db: DB, user: CurrentUser):
    s, _team = _get(db, suggestion_id, user)
    if s.author_id != user.id:
        raise AppError("Only the author can delete a suggestion.", 403)
    db.delete(s)
    db.commit()
    return OkResponse(message="Suggestion deleted.")
