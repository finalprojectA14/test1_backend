"""Permanent, self-service account deletion.

The user's row is deleted from the database. Everything that points at it is handled explicitly here (not left to
the database's ON DELETE rules, which some MySQL-compatible hosts don't enforce):

- rows that only matter to that user (their notifications, reset links, team and panel memberships, AI usage,
  suggestions addressed to them) are deleted;
- shared work (tasks, comments, reviews, evidence, activity) stays, with the user's link cleared, so the team's
  project history and marks are not broken – it shows as "Deleted user";
- links with no rule (a team's leader or guide, a project's guide) must be handed over first, so deletion is refused.
"""
from __future__ import annotations

from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.db.base import Base
from app.models import Project, Suggestion, Team, User


def confirmation_phrase(user: User) -> str:
    return f"delete {user.email.strip().lower()}"


def blocker_details(db: Session, user: User, *, by_coordinator: bool = False) -> list[dict]:
    """What must be handed over before this account can be deleted (empty = it can be deleted now).

    Each item: kind (lead | sole | guide | coordinator), message, and teamId/projectId where it applies. For "lead",
    `members` lists who could take over; a coordinator can pick one in the removal dialog.
    """
    items = []
    for team in db.scalars(select(Team).where(Team.leader_id == user.id)):
        others = [m.user_id for m in team.members if m.user_id != user.id]
        if others:
            msg = (f"Leads {team.name}: choose a new leader below." if by_coordinator
                   else f"You lead {team.name}. Make another member the team leader first (Team page → Make leader).")
            items.append({"kind": "lead", "teamId": team.id, "name": team.name, "members": others, "message": msg})
        elif db.scalar(select(Project.id).where(Project.team_id == team.id).limit(1)):
            msg = (f"Is the only member of {team.name}, which has projects. Delete or move its projects first." if by_coordinator
                   else f"You are the only member of {team.name}, which has projects. Ask the coordinator for help.")
            items.append({"kind": "sole", "teamId": team.id, "name": team.name, "message": msg})
        # An empty team with no projects is simply removed with its leader.
    for team in db.scalars(select(Team).where(Team.faculty_id == user.id)):
        msg = (f"Is the default guide of {team.name}: assign another guide in Teams & Panels first." if by_coordinator
               else f"You are the guide for {team.name}. Ask the coordinator to assign another guide first.")
        items.append({"kind": "guide", "teamId": team.id, "name": team.name, "message": msg})
    for project in db.scalars(select(Project).where(Project.guide_id == user.id)):
        msg = (f"Guides the project “{project.title}”: change its guide on the project page first." if by_coordinator
               else f"You are the guide for “{project.title}”. Ask the coordinator to assign another guide first.")
        items.append({"kind": "guide", "projectId": project.id, "name": project.title, "message": msg})
    if user.role == "coordinator":
        others = db.scalar(select(User.id).where(User.role == "coordinator", User.is_active.is_(True), User.id != user.id).limit(1))
        if not others:
            items.append({"kind": "coordinator", "message": "This is the only coordinator. Create another coordinator account first."})
    return items


def blockers(db: Session, user: User) -> list[str]:
    return [b["message"] for b in blocker_details(db, user)]


def hand_over(db: Session, team: Team, old: User, new_id: str) -> User:
    """Make `new_id` (a current member) the team's leader. Team roles swap; account roles follow. Caller commits."""
    new_link = next((m for m in team.members if m.user_id == new_id), None)
    new_leader = db.get(User, new_id)
    if new_id == old.id or not new_link or not new_leader or not new_leader.is_active:
        raise AppError("Choose a current member of the team.", 404)
    old_link = next((m for m in team.members if m.user_id == old.id), None)
    team.leader_id = new_leader.id
    if old_link:
        old_link.role = new_link.role  # the old leader takes over the new leader's role in the team
    new_link.role = "Team Leader"
    new_leader.role = "leader"
    db.flush()
    if old.role == "leader" and not db.scalar(select(Team.id).where(Team.leader_id == old.id).limit(1)):
        old.role = "student"
    return new_leader


def delete_account(db: Session, user: User) -> None:
    """Delete the user row and clean up every reference to it. Caller commits."""
    if reasons := blockers(db, user):
        raise AppError(" ".join(reasons), 409)
    for team in db.scalars(select(Team).where(Team.leader_id == user.id)).all():  # empty, project-less teams only
        db.execute(delete(Suggestion).where(Suggestion.team_id == team.id))
        db.delete(team)
    db.flush()
    users = User.__table__
    for table in Base.metadata.sorted_tables:
        for fk in table.foreign_keys:
            if fk.column.table is not users:
                continue
            col = fk.parent
            if fk.ondelete == "CASCADE":
                db.execute(delete(table).where(col == user.id))
            elif fk.ondelete == "SET NULL":
                db.execute(update(table).where(col == user.id).values({col.name: None}))
            elif db.execute(select(col).where(col == user.id).limit(1)).first():
                raise AppError("This account is still linked to a team or project. Ask the coordinator for help.", 409)
    db.execute(delete(users).where(users.c.id == user.id))
    db.expunge(user)
