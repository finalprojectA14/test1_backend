"""Answers the /api/ai endpoints: reads the database, builds model inputs and explains predictions."""
from __future__ import annotations

from datetime import date

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.ai import features as F
from app.ai.model import Model, Prediction, load, top_reasons
from app.db.base import utcnow
from app.models import (
    Project,
    Review,
    ReviewEvaluation,
    Subtask,
    Task,
    TaskDependency,
    Team,
    TeamMember,
    User,
)

TASK_MODEL, PROJECT_MODEL = "task_delay", "project_risk"


# ---------------------------------------------------------------- database → records

def review_pct(max_marks: float, evaluations: list[ReviewEvaluation]) -> float | None:
    """Share of marks scored in a review: the average over its sections that have marks."""
    if not max_marks:
        return None
    parts = []
    for ev in evaluations:
        scores = [m.get("score") for m in (ev.marks or []) if isinstance(m, dict) and isinstance(m.get("score"), (int, float))]
        if scores:
            parts.append(min(1.0, (sum(scores) / len(scores)) / max_marks))
    return sum(parts) / len(parts) if parts else None


def load_context(db: Session) -> F.Context:
    """Every task, student, project and review, as plain records (small: one college's projects)."""
    subtasks = dict(db.execute(select(Subtask.task_id, func.count()).group_by(Subtask.task_id)).all())
    deps: dict[str, list[str]] = {}
    for task_id, dep in db.execute(select(TaskDependency.task_id, TaskDependency.depends_on_id)):
        deps.setdefault(task_id, []).append(dep)
    tasks = [
        {"id": t.id, "project_id": t.project_id, "assignee_id": t.assignee_id, "priority": t.priority, "deadline": t.deadline,
         "created_at": t.created_at, "completed_at": t.completed_at, "status": t.status,
         "n_subtasks": subtasks.get(t.id, 0), "dependency_ids": deps.get(t.id, []), "text": f"{t.title} {t.description or ''}"}
        for t in db.scalars(select(Task))
    ]
    users = {u.id: {"id": u.id, "skills": list(u.skills or [])} for u in db.scalars(select(User).where(User.role.in_(("student", "leader"))))}
    sizes = dict(db.execute(select(TeamMember.team_id, func.count()).group_by(TeamMember.team_id)).all())
    projects = {
        p.id: {"id": p.id, "team_id": p.team_id, "team_size": sizes.get(p.team_id, 1), "start_date": p.start_date,
               "end_date": p.end_date, "completed_at": p.completed_at, "status": p.status, "title": p.title}
        for p in db.scalars(select(Project))
    }
    evals: dict[str, list[ReviewEvaluation]] = {}
    for ev in db.scalars(select(ReviewEvaluation)):
        evals.setdefault(ev.review_id, []).append(ev)
    reviews = [
        {"project_id": r.project_id, "date": r.meeting_date, "status": r.status, "pct": review_pct(r.max_marks, evals.get(r.id, []))}
        for r in db.scalars(select(Review))
    ]
    return F.Context(tasks=tasks, users=users, projects=projects, reviews=reviews)


# ---------------------------------------------------------------- explanations

def _plural(n: int, word: str) -> str:
    return f"{n} {word}{'' if n == 1 else 's'}"


def explain_task(facts: dict, *, show_track_record: bool):
    def explain(name: str) -> str | None:
        f = facts
        if name == "planned_days_log":
            return f"Only {_plural(f['planned_days'], 'day')} planned" if f["planned_days"] <= 5 else f"Long task ({f['planned_days']} days planned)"
        if name == "priority_high":
            return f"{f['priority']} priority" if f["priority"] in ("High", "Critical") else None
        if name == "priority_low":
            return "Low priority (often left for later)" if f["priority"] == "Low" else None
        if name == "subtasks":
            return f"Large task ({_plural(f['subtasks'], 'subtask')})" if f["subtasks"] else None
        if name in ("open_dependencies", "dependencies"):
            return f"Waiting on {_plural(f['open_dependencies'], 'unfinished task')}" if f["open_dependencies"] else None
        if name == "unassigned":
            return "No one is assigned yet" if not f["assignee_id"] else None
        if name == "assignee_open_tasks":
            return f"Assignee has {_plural(f['open_tasks'], 'other open task')}" if f["open_tasks"] else None
        if name in ("assignee_on_time_rate", "assignee_history_log"):
            if not show_track_record:
                return None
            if f["finished"]:
                return f"Assignee finished {f['on_time']} of {f['finished']} past tasks on time"
            return "Assignee has no finished tasks on record yet" if f["assignee_id"] else None
        if name == "skill_match":
            return "Task doesn't mention the assignee's listed skills" if f["assignee_id"] and not f["skill_match"] else None
        return None
    return explain


def explain_candidate(facts: dict):
    """Reasons a person is a good fit (inputs that lowered the delay risk the most)."""
    def explain(name: str) -> str | None:
        f = facts
        if name == "assignee_open_tasks":
            return "No other open tasks" if f["open_tasks"] == 0 else f"Only {_plural(f['open_tasks'], 'other open task')}"
        if name in ("assignee_on_time_rate", "assignee_history_log"):
            return f"Finished {f['on_time']} of {f['finished']} past tasks on time" if f["finished"] else None
        if name == "skill_match":
            return "Skills match the task" if f["skill_match"] else None
        return None
    return explain


def explain_project(facts: dict):
    def explain(name: str) -> str | None:
        f = facts
        if name == "late_ratio":
            return f"{f['late']} of {f['due']} tasks due so far were late" if f["late"] else None
        if name == "overdue_open_per_member":
            return f"{_plural(f['overdue_open'], 'overdue task')} still open" if f["overdue_open"] else None
        if name == "completion_ratio":
            return f"Only {f['done']} of {f['tasks']} tasks done" if f["tasks"] else None
        if name in ("review_pct", "has_review"):
            if f["review_pct"] is not None:
                return f"Review marks so far: {round(f['review_pct'] * 100)}%"
            return "No review marks yet"
        if name == "has_task_data":
            return "No tasks recorded yet" if not f["tasks"] else None
        return None
    return explain


# ---------------------------------------------------------------- predictions

def _model(name: str) -> Model:
    model = load(name)
    if model is None:
        from app.core.errors import AppError

        raise AppError("The prediction model hasn't been trained yet.", 503)
    return model


def _pct(p: float) -> int:
    return round(p * 100)


def task_risks(db: Session, user: User, tasks: list[Task]) -> list[dict]:
    model = _model(TASK_MODEL)
    ctx = load_context(db)
    now = utcnow()
    today = now.date()
    staff = user.role in ("faculty", "coordinator", "panel")
    project_ids = {t.project_id for t in tasks}
    leader_of = dict(db.execute(select(Project.id, Team.leader_id).join(Team, Project.team_id == Team.id).where(Project.id.in_(project_ids))).all()) if project_ids else {}
    out = []
    for t in tasks:
        rec = ctx.task_by_id.get(t.id)
        if rec is None or rec["completed_at"] is not None or t.status == "Done":
            continue
        values, facts = F.task_features(rec, ctx, now)
        pred = model.predict(values)
        # Students see their own track record, never a classmate's. Leaders and staff see it.
        is_leader = leader_of.get(t.project_id) == user.id
        reasons = top_reasons(pred, explain_task(facts, show_track_record=staff or is_leader or t.assignee_id == user.id)) if pred.level != "low" else []
        overdue = rec["deadline"] < today
        if overdue:
            reasons = [f"Past its deadline ({_plural((today - rec['deadline']).days, 'day')})", *reasons][:3]
        out.append({"taskId": t.id, "probability": _pct(pred.probability), "level": "overdue" if overdue else pred.level, "reasons": reasons})
    return out


def project_risks(db: Session, projects: list[Project]) -> list[dict]:
    model = _model(PROJECT_MODEL)
    ctx = load_context(db)
    now = utcnow()
    out = []
    for p in projects:
        rec = ctx.projects.get(p.id)
        if rec is None or p.status == "Completed" or p.completed_at is not None:
            continue
        values, facts = F.project_features(rec, ctx, now)
        pred = model.predict(values)
        out.append({"projectId": p.id, "probability": _pct(pred.probability), "level": pred.level,
                    "reasons": top_reasons(pred, explain_project(facts)) if pred.level != "low" else []})
    return out


def assignee_suggestions(db: Session, project: Project, *, deadline: date, priority: str, title: str, description: str,
                         subtasks: int, dependency_ids: list[str], candidates: list[str]) -> list[dict]:
    """Rank the team's students by their predicted chance of finishing this (draft) task on time."""
    model = _model(TASK_MODEL)
    ctx = load_context(db)
    now = utcnow()
    draft = {"id": "__draft__", "project_id": project.id, "assignee_id": None, "priority": priority, "deadline": deadline,
             "created_at": now, "completed_at": None, "n_subtasks": subtasks, "dependency_ids": dependency_ids,
             "text": f"{title} {description}"}
    ranked = []
    for uid in candidates:
        values, facts = F.task_features(draft, ctx, now, assignee_id=uid)
        pred: Prediction = model.predict(values)
        good = Prediction(pred.probability, pred.level, {k: -v for k, v in pred.contributions.items()})
        ranked.append({"userId": uid, "onTimeProbability": _pct(1 - pred.probability), "risk": pred.level,
                       "reasons": top_reasons(good, explain_candidate(facts), limit=2, min_push=0.05)})
    ranked.sort(key=lambda r: -r["onTimeProbability"])
    return ranked


def status() -> dict:
    models = {}
    for key, name in (("taskDelay", TASK_MODEL), ("projectRisk", PROJECT_MODEL)):
        m = load(name)
        models[key] = m.info if m else None
    return {"models": models}

