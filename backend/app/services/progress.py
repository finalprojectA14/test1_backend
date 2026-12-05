"""Progress & contribution calculations – identical formulas to the frontend's src/utils/progress.js.

Project progress   = completed tasks / total tasks × 100
Completion rate    = member's completed / member's assigned × 100
Contribution score = completed tasks × 10 + completed subtasks × 2 + evidence × 3 + comments × 1
Contribution %     = member score / sum of members' scores × 100 (one decimal)
"""
from datetime import date
from math import floor

from app.models import Task

CONTRIBUTION_WEIGHTS = {"completed_tasks": 10, "subtasks_done": 2, "evidence": 3, "comments": 1}


def pct(part: int, total: int) -> int:
    # JS Math.round semantics (half up) to match the frontend exactly.
    return floor(part / total * 100 + 0.5) if total else 0


def unmet_dependencies(task: Task, by_id: dict[str, Task]) -> list[Task]:
    return [by_id[d] for d in task.dependency_ids if d in by_id and by_id[d].status != "Completed"]


def effective_status(task: Task, by_id: dict[str, Task] | None = None, today: date | None = None) -> str:
    today = today or date.today()
    if task.status == "Completed":
        return "Completed"
    if task.status == "Overdue" or (task.deadline and task.deadline < today):
        return "Overdue"
    if task.status == "Blocked":
        return "Blocked"
    if by_id is not None and unmet_dependencies(task, by_id):
        return "Blocked"
    return task.status


def task_stats(tasks: list[Task], by_id: dict[str, Task]) -> dict:
    s = {"total": len(tasks), "completed": 0, "in_progress": 0, "todo": 0, "overdue": 0, "blocked": 0}
    for t in tasks:
        st = effective_status(t, by_id)
        key = {"Completed": "completed", "In Progress": "in_progress", "Overdue": "overdue", "Blocked": "blocked"}.get(st, "todo")
        s[key] += 1
    s["pending"] = s["total"] - s["completed"]
    s["progress"] = pct(s["completed"], s["total"])
    return s


def member_metrics(user_id: str, tasks: list[Task], activities: list, by_id: dict[str, Task]) -> dict:
    assigned = [t for t in tasks if t.assignee_id == user_id]
    stats = task_stats(assigned, by_id)
    task_ids = {t.id for t in tasks}
    evidence = sum(1 for t in tasks for e in t.evidence if e.uploaded_by == user_id)
    comments = sum(1 for t in tasks for c in t.comments if c.user_id == user_id)
    subtasks_done = sum(1 for t in assigned for s in t.subtasks if s.done)
    activity_count = sum(1 for a in activities if a.user_id == user_id and (not a.task_id or a.task_id in task_ids))
    w = CONTRIBUTION_WEIGHTS
    score = stats["completed"] * w["completed_tasks"] + subtasks_done * w["subtasks_done"] + evidence * w["evidence"] + comments * w["comments"]
    return {
        "user_id": user_id,
        "assigned": stats["total"],
        "completed": stats["completed"],
        "in_progress": stats["in_progress"],
        "pending": stats["pending"],
        "overdue": stats["overdue"],
        "blocked": stats["blocked"],
        "completion_rate": stats["progress"],
        "evidence": evidence,
        "comments": comments,
        "subtasks_done": subtasks_done,
        "activity_count": activity_count,
        "score": score,
    }


def team_contribution(member_ids: list[str], tasks: list[Task], activities: list, by_id: dict[str, Task]) -> list[dict]:
    rows = [member_metrics(uid, tasks, activities, by_id) for uid in member_ids]
    total = sum(r["score"] for r in rows)
    for r in rows:
        r["contribution"] = floor(r["score"] / total * 1000 + 0.5) / 10 if total else 0
    return sorted(rows, key=lambda r: r["contribution"], reverse=True)
