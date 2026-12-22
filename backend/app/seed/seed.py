"""Load the demo data (same users, teams, projects and tasks as the frontend's demo mode).

    python -m app.seed.seed            # only if the database is empty
    python -m app.seed.seed --reset    # wipe ALL rows first (asks for confirmation)

Every demo account uses the password  demo123  (stored as a bcrypt hash).
Dates are shifted so deadlines and activity stay relative to today.
"""
import argparse
import json
import sys
from datetime import date, datetime, timedelta
from pathlib import Path

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import hash_password
from app.db.base import Base, utcnow
from app.db.session import SessionLocal
from app.models import (
    Activity, Comment, Evidence, Notification, Project, Review, ReviewAttachment, ReviewEvaluation, ReviewRequirement, Subtask, Suggestion, Task,
    TaskDependency, Team, TeamMember, TeamPanelMember, User,
)

SEED_FILE = Path(__file__).with_name("seed_data.json")
DEMO_PASSWORD = "demo123"


def _dt(value: str | None, shift: timedelta) -> datetime | None:
    if not value:
        return None
    return datetime.fromisoformat(value.replace("Z", "+00:00")).replace(tzinfo=None) + shift


def _d(value: str | None, shift: timedelta) -> date | None:
    return date.fromisoformat(value) + shift if value else None


def wipe(db: Session) -> None:
    for table in reversed(Base.metadata.sorted_tables):
        db.execute(delete(table))
    db.commit()


def _latest_timestamp(node) -> datetime | None:
    """Latest "...At" timestamp anywhere in the seed data."""
    found: list[datetime] = []

    def walk(n):
        if isinstance(n, dict):
            for k, v in n.items():
                if k.endswith("At") and isinstance(v, str) and "T" in v:
                    found.append(_dt(v, timedelta()))
                else:
                    walk(v)
        elif isinstance(n, list):
            for v in n:
                walk(v)

    walk(node)
    return max(found, default=None)


def load(db: Session, data: dict, today: date | None = None) -> dict[str, int]:
    # Dates (deadlines, review dates) move by whole days so "due in 3 days" stays true.
    day_shift = timedelta(days=((today or date.today()) - date.fromisoformat(data["generatedOn"])).days)
    # Timestamps move by the same days, but never into the future: the seed was generated late in
    # the day, so loading it earlier in the day would otherwise date some items after "now".
    shift = day_shift
    latest = _latest_timestamp(data)
    if latest is not None and today is None:
        overshoot = latest + shift - utcnow()
        if overshoot > timedelta():
            shift -= overshoot + timedelta(minutes=1)
    pw = hash_password(DEMO_PASSWORD)
    for u in data["users"]:
        db.add(User(
            id=u["id"], name=u["name"], email=u["email"].lower(), password_hash=pw, role=u["role"],
            department=u.get("department", ""), roll_no=u.get("rollNo", ""), designation=u.get("designation", ""),
            phone=u.get("phone", ""), bio=u.get("bio", ""), skills=u.get("skills", []), joined_at=_dt(u.get("joinedAt"), shift),
        ))
    db.flush()
    for t in data["teams"]:
        team = Team(id=t["id"], name=t["name"], description=t.get("description", ""), leader_id=t["leaderId"], faculty_id=t["facultyId"], created_at=_dt(t.get("createdAt"), shift))
        team.members = [TeamMember(user_id=m["userId"], role=m["role"], joined_at=_dt(m.get("joinedAt"), shift)) for m in t["members"]]
        team.panel_links = [TeamPanelMember(user_id=uid, position=i) for i, uid in enumerate(t.get("panelIds", []))]
        db.add(team)
    db.flush()
    team_guides = {t["id"]: t["facultyId"] for t in data["teams"]}
    for p in data["projects"]:
        db.add(Project(
            id=p["id"], title=p["title"], description=p["description"], team_id=p["teamId"], category=p["category"], status=p["status"],
            guide_id=p.get("guideId") or team_guides[p["teamId"]],
            start_date=_d(p["startDate"], day_shift), end_date=_d(p["endDate"], day_shift), tech_stack=p.get("techStack", []),
            objectives=p.get("objectives", []), faculty_remarks=p.get("facultyRemarks", "") or "", created_by=p.get("createdBy"),
            created_at=_dt(p.get("createdAt"), shift), completed_at=_dt(p.get("completedAt"), shift),
        ))
    db.flush()
    for k in data["tasks"]:
        task = Task(
            id=k["id"], project_id=k["projectId"], title=k["title"], description=k.get("description", ""), assignee_id=k.get("assigneeId"),
            created_by=k.get("createdBy"), priority=k["priority"], deadline=_d(k["deadline"], day_shift), status=k["status"],
            created_at=_dt(k.get("createdAt"), shift), updated_at=_dt(k.get("updatedAt"), shift), completed_at=_dt(k.get("completedAt"), shift),
        )
        task.subtasks = [Subtask(id=s["id"], title=s["title"], done=s["done"], position=i) for i, s in enumerate(k.get("subtasks", []))]
        task.comments = [Comment(id=c["id"], user_id=c["userId"], text=c["text"], created_at=_dt(c["createdAt"], shift)) for c in k.get("comments", [])]
        # Demo evidence has metadata only (no file bytes), exactly as in demo mode.
        task.evidence = [Evidence(
            id=e["id"], uploaded_by=e["uploadedBy"], name=e["name"], stored_path=None, size=e.get("size", 0),
            content_type=e.get("type") or "application/octet-stream", note=e.get("note", ""), link=e.get("link", ""),
            uploaded_at=_dt(e["uploadedAt"], shift), review_status=e.get("reviewStatus", "Pending"),
            review_comment=e.get("reviewComment", "") or "", reviewed_by=e.get("reviewedBy"),
        ) for e in k.get("evidence", [])]
        db.add(task)
    db.flush()
    for k in data["tasks"]:
        for dep in k.get("dependencies", []):
            db.add(TaskDependency(task_id=k["id"], depends_on_id=dep))
    for a in data["activities"]:
        db.add(Activity(id=a["id"], user_id=a.get("userId"), project_id=a.get("projectId"), task_id=a.get("taskId"), type=a["type"], message=a["message"], created_at=_dt(a["createdAt"], shift)))
    for r in data.get("reviews", []):
        review = Review(
            id=r["id"], project_id=r["projectId"], stage=r["stage"], status=r["status"], meeting_date=_d(r["date"], day_shift), mode=r.get("mode", "Offline"),
            venue=r.get("venue", ""), panel_ids=r.get("panelIds", []), external_panel=r.get("externalPanel", []), max_marks=r.get("maxMarks", 10),
            summary=r.get("summary", ""), created_by=r.get("createdBy"),
            created_at=_dt(r.get("createdAt"), shift), updated_at=_dt(r.get("updatedAt"), shift),
        )
        dr = r.get("dateRequest")
        if dr:
            review.date_request_date = _d(dr["date"], day_shift)
            review.date_request_note = dr.get("note", "")
            review.date_request_by = dr.get("requestedBy")
            review.date_request_at = _dt(dr.get("requestedAt"), shift)
        review.evaluations = [ReviewEvaluation(
            id=e["id"], section=e["section"], slot=e["evaluatorId"] if e["section"] == "panel" else e["section"],
            evaluator_id=e.get("evaluatorId"), marks=e.get("marks", []), comments=e.get("comments", ""),
            updated_by=e.get("updatedBy"), updated_at=_dt(e.get("updatedAt"), shift),
        ) for e in r.get("evaluations", [])]
        review.requirement_changes = [ReviewRequirement(id=q["id"], text=q["text"], done=q["done"], position=i) for i, q in enumerate(r.get("requirementChanges", []))]
        # Sample attachments have details only (no file), exactly as in demo mode.
        review.attachments = [ReviewAttachment(
            id=a["id"], name=a["name"], stored_path=None, size=a.get("size", 0), content_type=a.get("type") or "application/octet-stream",
            kind=a.get("kind", "Other"), uploaded_by=a.get("uploadedBy"), uploaded_at=_dt(a.get("uploadedAt"), shift),
        ) for a in r.get("attachments", [])]
        db.add(review)
    for g in data.get("suggestions", []):
        db.add(Suggestion(
            id=g["id"], project_id=g["projectId"], team_id=g["teamId"], author_id=g.get("authorId"), visibility=g["visibility"],
            recipient_id=g.get("recipientId"), text=g["text"], acknowledged=g.get("acknowledged", False), created_at=_dt(g["createdAt"], shift),
        ))
    for n in data["notifications"]:
        db.add(Notification(id=n["id"], user_id=n["userId"], title=n["title"], message=n["message"], type=n.get("type", "info"), link=n.get("link", ""), read=n.get("read", False), created_at=_dt(n["createdAt"], shift)))
    db.commit()
    return {name: len(data.get(name, [])) for name in ("users", "teams", "projects", "tasks", "reviews", "suggestions", "activities", "notifications")}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--reset", action="store_true", help="delete ALL existing rows before loading")
    parser.add_argument("--yes", action="store_true", help="don't ask for confirmation with --reset")
    args = parser.parse_args(argv)
    if get_settings().is_production:
        print("Refusing to load demo data when ENVIRONMENT=production.", file=sys.stderr)
        return 2
    data = json.loads(SEED_FILE.read_text(encoding="utf-8"))
    with SessionLocal() as db:
        existing = db.scalar(select(func.count()).select_from(User))
        if existing and not args.reset:
            print(f"The database already has {existing} users. Use --reset to wipe it and reload the demo data.", file=sys.stderr)
            return 1
        if args.reset:
            if not args.yes and input("This deletes ALL data in the database. Type 'reset' to continue: ").strip() != "reset":
                print("Cancelled.")
                return 1
            wipe(db)
        counts = load(db, data)
    print("Demo data loaded:", ", ".join(f"{v} {k}" for k, v in counts.items()))
    print(f"Sign in with any demo account (e.g. ananya@tasknest.edu) and the password {DEMO_PASSWORD}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
