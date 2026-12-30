"""Training rows from the three data sources: synthetic, the TaskNest database, and the past-projects spreadsheet."""
from __future__ import annotations

import csv
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from pathlib import Path

from app.ai import features as F

SNAPSHOTS = (0.3, 0.5, 0.7)  # project risk is learned at several points during each project


@dataclass
class Rows:
    X: list[list[float]]
    y: list[int]
    groups: list[str]  # project id: rows of one project never end up in both training and test data
    source: list[str]


def _empty() -> Rows:
    return Rows([], [], [], [])


def _add(rows: Rows, names: list[str], values: dict, label: bool, group: str, source: str) -> None:
    rows.X.append([float(values[n]) for n in names])
    rows.y.append(int(label))
    rows.groups.append(group)
    rows.source.append(source)


# ---------------------------------------------------------------- record sources

def synthetic_records(n_projects: int, seed: int) -> dict:
    from ml.synthetic import generate

    return generate(n_projects, seed)


def database_records() -> dict:
    """Finished work in the database that DATABASE_URL (backend/.env) points to, from consenting students only."""
    from sqlalchemy import select

    from app.ai.service import load_context
    from app.db.session import SessionLocal
    from app.models import TeamMember, User

    with SessionLocal() as db:
        ctx = load_context(db)
        consent = dict(db.execute(select(User.id, User.training_consent)).all())
        members: dict[str, set[str]] = {}
        for team_id, user_id in db.execute(select(TeamMember.team_id, TeamMember.user_id)).all():
            members.setdefault(team_id, set()).add(user_id)
    records = {"tasks": ctx.tasks, "users": ctx.users, "projects": ctx.projects, "reviews": ctx.reviews}
    kept, skipped = consenting_only(records, consent, members)
    print(f"   database: {len(kept['projects'])} projects used, {skipped} left out (a team member hasn't agreed to training)")
    return kept


def consenting_only(records: dict, consent: dict[str, bool], members: dict[str, set[str]]) -> tuple[dict, int]:
    """Keep only projects whose every team member opted in, and only those projects' tasks, reviews and members.

    A project is all-or-nothing because its inputs (late ratio, overdue tasks per member…) mix every member's work.
    """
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


def task_rows(records: dict, source: str, cutoff: datetime) -> Rows:
    """One row per task whose outcome is known, with inputs as they were when the task was created."""
    ctx = F.Context(tasks=records["tasks"], users=records["users"], projects=records["projects"], reviews=records["reviews"])
    rows = _empty()
    for t in records["tasks"]:
        label = F.is_late(t, cutoff)
        if label is None:
            continue
        values, _ = F.task_features(t, ctx, t["created_at"])
        _add(rows, F.TASK_FEATURES, values, label, f"{source}:{t['project_id']}", source)
    return rows


def project_rows(records: dict, source: str, pass_pct: float) -> Rows:
    """Rows for finished projects, at 30 / 50 / 70 % of their planned time."""
    ctx = F.Context(tasks=records["tasks"], users=records["users"], projects=records["projects"], reviews=records["reviews"])
    rows = _empty()
    for p in records["projects"].values():
        label = F.project_is_poor(p, ctx, pass_pct)
        if label is None:
            continue
        span = (p["end_date"] - p["start_date"]).days
        for frac in SNAPSHOTS:
            moment = datetime.combine(p["start_date"], datetime.min.time()) + timedelta(days=span * frac)
            values, _ = F.project_features(p, ctx, moment)
            _add(rows, F.PROJECT_FEATURES, values, label, f"{source}:{p['id']}", source)
    return rows


# ---------------------------------------------------------------- past-projects spreadsheet

CSV_REQUIRED = ("project_code", "team_size", "start_date", "planned_end_date", "actual_completion_date", "final_review_pct")
CSV_COLUMNS = (
    "project_code", "academic_year", "category", "team_size", "start_date", "planned_end_date", "actual_completion_date",
    "tasks_created_by_midpoint", "tasks_done_by_midpoint", "tasks_due_by_midpoint", "tasks_late_by_midpoint",
    "overdue_open_at_midpoint", "midpoint_review_pct", "final_review_pct",
)


def _num(row: dict, key: str) -> float | None:
    raw = (row.get(key) or "").strip().rstrip("%")
    return float(raw) if raw else None


def _date(row: dict, key: str, line: int) -> date:
    raw = (row.get(key) or "").strip()
    try:
        return date.fromisoformat(raw)
    except ValueError as exc:
        raise ValueError(f"Line {line}: {key} must be a date like 2025-01-31 (got '{raw}')") from exc


def csv_project_rows(path: Path, pass_pct: float) -> Rows:
    """Rows from the past-projects spreadsheet (one row per finished project, at its midpoint)."""
    rows = _empty()
    with path.open(newline="", encoding="utf-8-sig") as fh:
        reader = csv.DictReader(fh)
        missing = [c for c in CSV_REQUIRED if c not in (reader.fieldnames or [])]
        if missing:
            raise ValueError(f"{path.name} is missing the column(s): {', '.join(missing)}")
        for line, row in enumerate(reader, start=2):
            if not (row.get("project_code") or "").strip() or row["project_code"].startswith("#"):
                continue
            start, end = _date(row, "start_date", line), _date(row, "planned_end_date", line)
            actual = _date(row, "actual_completion_date", line)
            final = _num(row, "final_review_pct")
            team = _num(row, "team_size")
            if final is None or not team or end <= start:
                raise ValueError(f"Line {line}: team_size, dates and final_review_pct are required (and the end must be after the start)")
            created, done = _num(row, "tasks_created_by_midpoint"), _num(row, "tasks_done_by_midpoint")
            due, late = _num(row, "tasks_due_by_midpoint"), _num(row, "tasks_late_by_midpoint")
            overdue, mid_review = _num(row, "overdue_open_at_midpoint"), _num(row, "midpoint_review_pct")
            has_tasks = bool(created)
            values = {
                "planned_weeks": (end - start).days / 7,
                "team_size": team,
                "elapsed": 0.5,
                "has_task_data": 1.0 if has_tasks else 0.0,
                "completion_ratio": (done or 0) / created if has_tasks else 0.0,
                "late_ratio": (late or 0) / due if due else 0.0,
                "overdue_open_per_member": min((overdue or 0) / team, 5.0),
                "has_review": 1.0 if mid_review is not None else 0.0,
                "review_pct": (mid_review or 0) / 100,
            }
            label = actual > end or final / 100 < pass_pct
            _add(rows, F.PROJECT_FEATURES, values, label, f"csv:{row['project_code'].strip()}", "csv")
    return rows


def merge(*parts: Rows) -> Rows:
    out = _empty()
    for p in parts:
        out.X += p.X
        out.y += p.y
        out.groups += p.groups
        out.source += p.source
    return out
