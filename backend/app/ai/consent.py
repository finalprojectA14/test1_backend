"""Training consent: which records may be used to retrain the models, and how close the college is to enough data.

A project is all-or-nothing: its inputs (late ratio, overdue tasks per member…) mix every member's work, so it is
used only if every member of its team opted in (Profile → Privacy).
"""
from __future__ import annotations

from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.ai import features as F
from app.models import Team, TeamMember, User

# The least data `python -m ml.train` accepts for a model (rows, late/poor outcomes, distinct projects).
MIN_ROWS, MIN_POSITIVES, MIN_GROUPS = 200, 30, 20
SNAPSHOTS = (0.3, 0.5, 0.7)  # project risk is learned at several points during each project (one row per point)


def consenting_only(records: dict, consent: dict[str, bool], members: dict[str, set[str]]) -> tuple[dict, int]:
    """Keep only projects whose every team member opted in, and only those projects' tasks, reviews and members."""
    projects = {pid: p for pid, p in records["projects"].items()
                if members.get(p.get("team_id")) and all(consent.get(u) for u in members[p["team_id"]])}
    tasks = [t for t in records["tasks"] if t["project_id"] in projects and (t["assignee_id"] is None or consent.get(t["assignee_id"]))]
    people = {u for p in projects.values() for u in members[p["team_id"]]}
    kept = {
        "tasks": tasks,
        "users": {uid: u for uid, u in records["users"].items() if uid in people},
        "projects": projects,
        "reviews": [r for r in records["reviews"] if r["project_id"] in projects],
    }
    return kept, len(records["projects"]) - len(projects)


def _consent_and_members(db: Session) -> tuple[dict[str, bool], dict[str, set[str]]]:
    consent = dict(db.execute(select(User.id, User.training_consent)).all())
    members: dict[str, set[str]] = {}
    for team_id, user_id in db.execute(select(TeamMember.team_id, TeamMember.user_id)).all():
        members.setdefault(team_id, set()).add(user_id)
    return consent, members


def consenting_records(db: Session) -> tuple[dict, int]:
    """Every record that training may use, and how many projects were left out."""
    from app.ai.service import load_context

    ctx = load_context(db)
    consent, members = _consent_and_members(db)
    records = {"tasks": ctx.tasks, "users": ctx.users, "projects": ctx.projects, "reviews": ctx.reviews}
    return consenting_only(records, consent, members)


def progress(db: Session) -> dict:
    """Coordinator view: how many students and teams agreed, and how much usable training data there is so far.

    Counts only – never which student agreed.
    """
    consent, members = _consent_and_members(db)
    students = list(db.scalars(select(User.id).where(User.is_active.is_(True), User.role.in_(("student", "leader")))))
    teams = []
    for team in db.scalars(select(Team).order_by(Team.name)):
        ids = members.get(team.id, set())
        agreed = sum(1 for u in ids if consent.get(u))
        teams.append({"teamId": team.id, "name": team.name, "members": len(ids), "agreed": agreed, "ready": bool(ids) and agreed == len(ids)})

    kept, _ = consenting_records(db)
    ctx = F.Context(tasks=kept["tasks"], users=kept["users"], projects=kept["projects"], reviews=kept["reviews"])
    now = datetime.now(UTC).replace(tzinfo=None)
    outcomes = [(t["project_id"], F.is_late(t, now)) for t in kept["tasks"]]
    known = [(pid, late) for pid, late in outcomes if late is not None]
    finished = [F.project_is_poor(p, ctx) for p in kept["projects"].values()]
    finished = [poor for poor in finished if poor is not None]
    return {
        "students": len(students),
        "studentsAgreed": sum(1 for u in students if consent.get(u)),
        "teams": teams,
        "taskDelay": {
            "tasks": len(known), "late": sum(1 for _, late in known if late), "projects": len({pid for pid, _ in known}),
            "need": {"tasks": MIN_ROWS, "late": MIN_POSITIVES, "projects": MIN_GROUPS},
        },
        # Each completed project gives one row per snapshot, so fewer projects are needed than rows.
        "projectRisk": {
            "projects": len(finished), "poor": sum(finished),
            "need": {"projects": max(MIN_GROUPS, -(-MIN_ROWS // len(SNAPSHOTS))), "poor": -(-MIN_POSITIVES // len(SNAPSHOTS))},
        },
    }
