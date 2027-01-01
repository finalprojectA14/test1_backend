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
from app.models import Project, Team, TeamMember, User


def confirmation_phrase(user: User) -> str:
    return f"delete {user.email.strip().lower()}"


def blockers(db: Session, user: User) -> list[str]:
    """What must be handed over before this account can be deleted (empty = it can be deleted now)."""
    reasons = []
    for team in db.scalars(select(Team).where(Team.leader_id == user.id)):
        others = db.scalar(select(TeamMember.user_id).where(TeamMember.team_id == team.id, TeamMember.user_id != user.id).limit(1))
        if others:
            reasons.append(f"You lead {team.name}. Make another member the team leader first (Team page → Make leader).")
        else:
            reasons.append(f"You are the only member of {team.name}. Ask the coordinator to close the team first.")
    guided = [t.name for t in db.scalars(select(Team).where(Team.faculty_id == user.id))]
    guided += [p.title for p in db.scalars(select(Project).where(Project.guide_id == user.id))]
    if guided:
        reasons.append("You are the guide for " + ", ".join(dict.fromkeys(guided)) + ". Ask the coordinator to assign another guide first.")
    if user.role == "coordinator":
        others = db.scalar(select(User.id).where(User.role == "coordinator", User.is_active.is_(True), User.id != user.id).limit(1))
        if not others:
            reasons.append("You are the only coordinator. Create another coordinator account first, so TaskNest isn't left without one.")
    return reasons


def delete_account(db: Session, user: User) -> None:
    """Delete the user row and clean up every reference to it. Caller commits."""
    if reasons := blockers(db, user):
        raise AppError(" ".join(reasons), 409)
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
