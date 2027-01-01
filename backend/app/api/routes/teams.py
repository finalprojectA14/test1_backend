from fastapi import APIRouter
from sqlalchemy import func, select

from app.api.deps import DB, CoordinatorUser, CurrentUser, LeaderUser
from app.core.errors import AppError
from app.core.security import hash_password
from app.models import Project, Team, TeamMember, TeamPanelMember, User
from app.schemas.team import LeaderTransfer, MemberAdd, MemberRoleUpdate, TeamCreate, TeamOut, TeamStaffUpdate, TeamUpdate
from app.services import access
from app.services.events import active_project_id, log_activity, notify

router = APIRouter(prefix="/teams", tags=["teams"])


def _apply_guide_to_active_projects(db, team: Team, faculty_id: str) -> list[Project]:
    """Make faculty_id the guide of every project of the team that isn't completed."""
    projects = list(db.scalars(select(Project).where(Project.team_id == team.id, Project.status != "Completed", Project.guide_id != faculty_id)))
    for p in projects:
        p.guide_id = faculty_id
    return projects


def _notify_new_default_guide(db, team: Team, faculty_id: str, moved: list[Project]) -> None:
    if moved:
        titles = ", ".join(f"“{p.title}”" for p in moved)
        message = f"You are now the guide for {team.name} ({titles})."
    else:
        message = f"You are now the default guide for {team.name}."
    notify(db, user_id=faculty_id, title="New team assigned", message=message, link=f"teams/{team.id}")


def _faculty_or_422(db, faculty_id: str) -> User:
    faculty = db.get(User, faculty_id)
    if not faculty or faculty.role != "faculty" or not faculty.is_active:
        raise AppError("Choose a valid faculty guide.", 422)
    return faculty


@router.get("", response_model=list[TeamOut])
def list_teams(db: DB, user: CurrentUser):
    ids = access.visible_team_ids(db, user)
    if not ids:
        return []
    return db.scalars(select(Team).where(Team.id.in_(ids)).order_by(Team.created_at.desc())).all()


@router.get("/{team_id}", response_model=TeamOut)
def get_team(team_id: str, db: DB, user: CurrentUser):
    team = access.get_team_or_404(db, team_id)
    access.ensure_view_team(db, user, team)
    return team


@router.post("", response_model=TeamOut, status_code=201)
def create_team(body: TeamCreate, db: DB, user: LeaderUser):
    _faculty_or_422(db, body.faculty_id)
    team = Team(name=body.name.strip(), description=body.description.strip(), leader_id=user.id, faculty_id=body.faculty_id)
    team.members.append(TeamMember(user_id=user.id, role="Team Leader"))
    db.add(team)
    db.flush()
    log_activity(db, user_id=user.id, type="team", message=f"created team “{team.name}”")
    notify(db, user_id=body.faculty_id, title="New team assigned", message=f"You are now the guide for {team.name}.", link=f"teams/{team.id}")
    db.commit()
    return team


@router.put("/{team_id}", response_model=TeamOut)
def update_team(team_id: str, body: TeamUpdate, db: DB, user: CurrentUser):
    team = access.get_team_or_404(db, team_id)
    access.ensure_view_team(db, user, team)
    access.ensure_team_leader(user, team)
    if body.name is not None:
        team.name = body.name.strip()
    if body.description is not None:
        team.description = body.description.strip()
    if body.faculty_id is not None and body.faculty_id != team.faculty_id:
        _faculty_or_422(db, body.faculty_id)
        team.faculty_id = body.faculty_id
        moved = _apply_guide_to_active_projects(db, team, body.faculty_id) if body.apply_to_projects else []
        if body.faculty_id != user.id:
            _notify_new_default_guide(db, team, body.faculty_id, moved)
    log_activity(db, user_id=user.id, project_id=active_project_id(db, team.id), type="team", message=f"updated team “{team.name}”")
    db.commit()
    return team


@router.post("/{team_id}/members", response_model=TeamOut, status_code=201)
def add_member(team_id: str, body: MemberAdd, db: DB, user: CurrentUser):
    team = access.get_team_or_404(db, team_id)
    access.ensure_view_team(db, user, team)
    access.ensure_team_leader(user, team)
    if body.role.strip().lower() == "team leader":
        raise AppError("A team has exactly one leader.", 422)
    if body.mode == "new":
        email = body.email.strip().lower()
        if db.scalar(select(User.id).where(func.lower(User.email) == email)):
            raise AppError("An account with this email already exists. Add them as an existing student instead.", 409)
        # The leader sets a temporary password and shares it; the student changes it under Profile.
        member = User(name=body.name.strip(), email=email, password_hash=hash_password(body.password), role="student",
                      department=body.department.strip(), skills=[])
        db.add(member)
        db.flush()
    else:
        member = db.get(User, body.user_id)
        if not member or not member.is_active or member.role != "student":
            raise AppError("Choose a valid student.", 422)
    if access.is_member(team, member.id):
        raise AppError("This student is already in the team.", 409)
    team.members.append(TeamMember(user_id=member.id, role=body.role.strip()))
    log_activity(db, user_id=user.id, project_id=active_project_id(db, team.id), type="team", message=f"added {member.name} to {team.name} as {body.role.strip()}")
    message = f"You joined {team.name} as {body.role.strip()}."
    if body.mode == "new":
        message += " Change your temporary password under Profile."
    notify(db, user_id=member.id, title="Added to a team", message=message, link="dashboard")
    db.commit()
    db.refresh(team)
    return team


@router.delete("/{team_id}/members/{user_id}", response_model=TeamOut)
def remove_member(team_id: str, user_id: str, db: DB, user: CurrentUser):
    team = access.get_team_or_404(db, team_id)
    access.ensure_view_team(db, user, team)
    access.ensure_team_leader(user, team)
    if team.leader_id == user_id:
        raise AppError("The team leader cannot be removed.", 400)
    link = next((m for m in team.members if m.user_id == user_id), None)
    if not link:
        raise AppError("This person is not in the team.", 404)
    team.members.remove(link)
    member = db.get(User, user_id)
    log_activity(db, user_id=user.id, project_id=active_project_id(db, team.id), type="team", message=f"removed {member.name if member else 'a member'} from {team.name}")
    notify(db, user_id=user_id, title="Removed from team", message=f"You are no longer a member of {team.name}.")
    db.commit()
    db.refresh(team)
    return team


@router.patch("/{team_id}/members/{user_id}", response_model=TeamOut)
def update_member_role(team_id: str, user_id: str, body: MemberRoleUpdate, db: DB, user: CurrentUser):
    team = access.get_team_or_404(db, team_id)
    access.ensure_view_team(db, user, team)
    access.ensure_team_leader(user, team)
    link = next((m for m in team.members if m.user_id == user_id), None)
    if not link:
        raise AppError("This person is not in the team.", 404)
    role = body.role.strip()
    if team.leader_id == user_id:
        raise AppError("The team leader's role can't be changed.", 400)
    if role.lower() == "team leader":
        raise AppError("A team has exactly one leader.", 422)
    link.role = role
    member = db.get(User, user_id)
    log_activity(db, user_id=user.id, project_id=active_project_id(db, team.id), type="team", message=f"changed {member.name}’s role to {role}")
    notify(db, user_id=user_id, title="Role updated", message=f"Your role in {team.name} is now {role}.")
    db.commit()
    return team


@router.post("/{team_id}/leader", response_model=TeamOut)
def transfer_leadership(team_id: str, body: LeaderTransfer, db: DB, user: CurrentUser):
    """Team leader: hand the team to another member. The old leader becomes a member (and a student account if they
    no longer lead any team); the new leader gets the leader tools the next time they sign in."""
    team = access.get_team_or_404(db, team_id)
    access.ensure_view_team(db, user, team)
    access.ensure_team_leader(user, team)
    if body.user_id == user.id:
        raise AppError("You are already the team leader.", 400)
    new_link = next((m for m in team.members if m.user_id == body.user_id), None)
    new_leader = db.get(User, body.user_id)
    if not new_link or not new_leader or not new_leader.is_active:
        raise AppError("Choose a current member of the team.", 404)
    old_link = next((m for m in team.members if m.user_id == user.id), None)
    team.leader_id = new_leader.id
    if old_link:
        old_link.role = new_link.role  # the old leader takes over the new leader's role in the team
    new_link.role = "Team Leader"
    new_leader.role = "leader"
    db.flush()
    if not db.scalar(select(Team.id).where(Team.leader_id == user.id).limit(1)):
        user.role = "student"
    log_activity(db, user_id=user.id, project_id=active_project_id(db, team.id), type="team", message=f"made {new_leader.name} the leader of {team.name}")
    notify(db, user_id=new_leader.id, title="You are now the team leader",
           message=f"You lead {team.name} now. Sign out and back in to see the leader tools.", link="dashboard")
    db.commit()
    db.refresh(team)
    return team


@router.put("/{team_id}/staff", response_model=TeamOut)
def assign_staff(team_id: str, body: TeamStaffUpdate, db: DB, user: CoordinatorUser):
    """Coordinator: set the team's default guide and review panel (optionally moving its active projects too)."""
    team = access.get_team_or_404(db, team_id)
    _faculty_or_422(db, body.faculty_id)
    panel_ids = list(dict.fromkeys(p for p in body.panel_ids if p and p != body.faculty_id))
    if panel_ids:
        valid = set(db.scalars(select(User.id).where(User.id.in_(panel_ids), User.is_active.is_(True), User.role.in_(("panel", "faculty")))))
        if len(valid) != len(panel_ids):
            raise AppError("Panel members must be active panel or faculty accounts.", 422)
    before = set(team.panel_ids)
    guide_changed = team.faculty_id != body.faculty_id
    team.faculty_id = body.faculty_id
    team.panel_links.clear()
    db.flush()
    team.panel_links.extend(TeamPanelMember(user_id=uid, position=i) for i, uid in enumerate(panel_ids))
    log_activity(db, user_id=user.id, project_id=active_project_id(db, team.id), type="team", message=f"updated the guide and review panel of {team.name}")
    moved = _apply_guide_to_active_projects(db, team, body.faculty_id) if body.apply_to_projects else []
    if guide_changed or moved:
        _notify_new_default_guide(db, team, body.faculty_id, moved)
    for uid in panel_ids:
        if uid not in before:
            notify(db, user_id=uid, title="Added to a review panel", message=f"You are on the review panel for {team.name}.", link="projects")
    db.commit()
    db.refresh(team)
    return team
