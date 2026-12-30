"""Model inputs, computed "as of" a moment in time.

Training and the live API use these same functions, so a model always sees inputs computed the same way.
Every input is something that was already known at that moment (no peeking at the outcome).

Records are plain dicts, so they can come from the database, from synthetic data or from a spreadsheet:
  task    – id, project_id, assignee_id, priority, deadline (date), created_at, completed_at (datetime|None),
            n_subtasks, dependency_ids (list), text (title + description)
  user    – id, skills (list[str])
  project – id, team_size, start_date, end_date, completed_at (datetime|None)
  review  – project_id, date, status, pct (0..1 or None: share of marks scored)
"""
from __future__ import annotations

import math
import re
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date, datetime

TASK_FEATURES = [
    "planned_days_log", "priority_high", "priority_low", "subtasks", "dependencies", "open_dependencies",
    "unassigned", "assignee_open_tasks", "assignee_history_log", "assignee_on_time_rate", "skill_match",
]
PROJECT_FEATURES = [
    "planned_weeks", "team_size", "elapsed", "has_task_data", "completion_ratio", "late_ratio",
    "overdue_open_per_member", "has_review", "review_pct",
]
DEFAULT_ON_TIME_RATE = 0.75  # prior used when a student has no finished tasks yet
_WORD = re.compile(r"[a-z0-9+#.]+")


def _day(value: datetime | date) -> date:
    return value.date() if isinstance(value, datetime) else value


def is_late(task: dict, cutoff: datetime | None = None) -> bool | None:
    """Outcome label: finished after the deadline day. None if still open and the deadline isn't past `cutoff`."""
    if task["completed_at"] is not None:
        return _day(task["completed_at"]) > task["deadline"]
    if cutoff is not None and _day(cutoff) > task["deadline"]:
        return True  # never finished and the deadline has passed
    return None


def _done_by(task: dict, moment: datetime) -> bool:
    return task["completed_at"] is not None and task["completed_at"] <= moment


@dataclass
class Context:
    """Indexes over all records, built once per request / training run."""

    tasks: list[dict]
    users: dict[str, dict] = field(default_factory=dict)
    projects: dict[str, dict] = field(default_factory=dict)
    reviews: list[dict] = field(default_factory=list)

    def __post_init__(self):
        self.task_by_id = {t["id"]: t for t in self.tasks}
        self.by_assignee: dict[str, list[dict]] = defaultdict(list)
        self.by_project: dict[str, list[dict]] = defaultdict(list)
        for t in self.tasks:
            if t.get("assignee_id"):
                self.by_assignee[t["assignee_id"]].append(t)
            self.by_project[t["project_id"]].append(t)
        self.reviews_by_project: dict[str, list[dict]] = defaultdict(list)
        for r in self.reviews:
            self.reviews_by_project[r["project_id"]].append(r)


def assignee_record(ctx: Context, user_id: str, as_of: datetime, exclude_task: str | None = None) -> dict:
    """A student's workload and track record at a moment."""
    own = [t for t in ctx.by_assignee.get(user_id, []) if t["id"] != exclude_task]
    open_now = sum(1 for t in own if t["created_at"] <= as_of and not _done_by(t, as_of))
    finished = [t for t in own if _done_by(t, as_of)]
    on_time = sum(1 for t in finished if _day(t["completed_at"]) <= t["deadline"])
    rate = (on_time + 1.5) / (len(finished) + 2) if finished else DEFAULT_ON_TIME_RATE
    return {"open_tasks": open_now, "finished": len(finished), "on_time": on_time, "on_time_rate": rate}


def skill_match(skills: list[str], text: str) -> bool:
    words = set(_WORD.findall((text or "").lower()))
    joined = " ".join(words)
    for skill in skills or []:
        s = skill.strip().lower()
        if len(s) < 2:
            continue
        if s in words or (" " in s and s in joined):
            return True
    return False


def task_features(task: dict, ctx: Context, as_of: datetime, assignee_id: str | None = "__task__") -> tuple[dict, dict]:
    """Inputs for the task delay model, plus readable facts used to explain a prediction.

    assignee_id lets the assignment feature ask "what if this person did it?" (default: the task's own assignee).
    """
    who = task.get("assignee_id") if assignee_id == "__task__" else assignee_id
    planned = max(0, (task["deadline"] - _day(task["created_at"])).days)
    deps = list(task.get("dependency_ids") or [])
    open_deps = sum(1 for d in deps if (dt := ctx.task_by_id.get(d)) is not None and not _done_by(dt, as_of))
    rec = assignee_record(ctx, who, as_of, exclude_task=task["id"]) if who else None
    skills = (ctx.users.get(who) or {}).get("skills", []) if who else []
    features = {
        "planned_days_log": math.log1p(planned),
        "priority_high": 1.0 if task.get("priority") in ("High", "Critical") else 0.0,
        "priority_low": 1.0 if task.get("priority") == "Low" else 0.0,
        "subtasks": float(min(task.get("n_subtasks") or 0, 10)),
        "dependencies": float(min(len(deps), 6)),
        "open_dependencies": float(min(open_deps, 6)),
        "unassigned": 0.0 if who else 1.0,
        "assignee_open_tasks": float(min(rec["open_tasks"], 15)) if rec else 0.0,
        "assignee_history_log": math.log1p(rec["finished"]) if rec else 0.0,
        "assignee_on_time_rate": rec["on_time_rate"] if rec else DEFAULT_ON_TIME_RATE,
        "skill_match": 1.0 if who and skill_match(skills, task.get("text", "")) else 0.0,
    }
    facts = {
        "planned_days": planned, "open_dependencies": open_deps, "subtasks": task.get("n_subtasks") or 0,
        "priority": task.get("priority"), "assignee_id": who,
        "open_tasks": rec["open_tasks"] if rec else 0, "finished": rec["finished"] if rec else 0,
        "on_time": rec["on_time"] if rec else 0, "skill_match": bool(features["skill_match"]),
    }
    return features, facts


def project_features(project: dict, ctx: Context, as_of: datetime) -> tuple[dict, dict]:
    """Inputs for the project risk model at a moment during the project."""
    planned_days = max(1, (project["end_date"] - project["start_date"]).days)
    today = _day(as_of)
    team_size = max(1, int(project.get("team_size") or 1))
    tasks = [t for t in ctx.by_project.get(project["id"], []) if t["created_at"] <= as_of]
    done = sum(1 for t in tasks if _done_by(t, as_of))
    due = [t for t in tasks if t["deadline"] < today]
    late = sum(1 for t in due if not (_done_by(t, as_of) and _day(t["completed_at"]) <= t["deadline"]))
    overdue_open = sum(1 for t in due if not _done_by(t, as_of))
    marks = [r["pct"] for r in ctx.reviews_by_project.get(project["id"], [])
             if r.get("pct") is not None and r["date"] <= today and r.get("status") == "Completed"]
    features = {
        "planned_weeks": planned_days / 7,
        "team_size": float(team_size),
        "elapsed": min(1.5, max(0.0, (today - project["start_date"]).days / planned_days)),
        "has_task_data": 1.0 if tasks else 0.0,
        "completion_ratio": done / len(tasks) if tasks else 0.0,
        "late_ratio": late / len(due) if due else 0.0,
        "overdue_open_per_member": min(overdue_open / team_size, 5.0),
        "has_review": 1.0 if marks else 0.0,
        "review_pct": sum(marks) / len(marks) if marks else 0.0,
    }
    facts = {
        "tasks": len(tasks), "done": done, "due": len(due), "late": late, "overdue_open": overdue_open,
        "review_pct": features["review_pct"] if marks else None, "reviews": len(marks),
    }
    return features, facts


def project_is_poor(project: dict, ctx: Context, pass_pct: float = 0.5) -> bool | None:
    """Outcome label: finished late (or not at all), or the final review average was below pass_pct."""
    if project.get("completed_at") is None and project.get("status") != "Completed":
        return None
    late = project.get("completed_at") is not None and _day(project["completed_at"]) > project["end_date"]
    marks = [r["pct"] for r in ctx.reviews_by_project.get(project["id"], []) if r.get("pct") is not None and r.get("status") == "Completed"]
    weak = bool(marks) and (sum(marks) / len(marks)) < pass_pct
    return late or weak
