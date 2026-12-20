"""Reports: final project summary (JSON) and contribution report (CSV)."""
import csv
import io
from datetime import date

from fastapi import APIRouter
from fastapi.responses import StreamingResponse
from sqlalchemy import select

from app.api.deps import DB, CurrentUser
from app.models import Evidence, Task, User
from app.schemas.common import CamelModel
from app.schemas.misc import MemberMetricsOut, TaskStatsOut
from app.schemas.project import ProjectOut
from app.api.routes.progress import project_contribution_rows, project_tasks
from app.services import access
from app.services.progress import CONTRIBUTION_WEIGHTS, task_stats
from app.services.serializers import task_index

router = APIRouter(prefix="/reports", tags=["reports"])


class ReportMember(MemberMetricsOut):
    name: str
    team_role: str


class ProjectReport(CamelModel):
    generated_on: date
    project: ProjectOut
    team_name: str
    leader_name: str
    faculty_name: str
    stats: TaskStatsOut
    evidence_total: int
    evidence_approved: int
    evidence_pending: int
    members: list[ReportMember]
    weights: dict[str, int]


def _build(db, user, project_id: str) -> ProjectReport:
    project = access.get_project_or_404(db, project_id)
    access.ensure_view_project(db, user, project)
    team = access.team_of_project(db, project)
    tasks = project_tasks(db, project.id)
    stats = task_stats(tasks, task_index(db, tasks))
    names = {u.id: u.name for u in db.scalars(select(User).where(User.id.in_({m.user_id for m in team.members} | {team.leader_id, project.guide_id})))}
    roles = {m.user_id: m.role for m in team.members}
    evidence = list(db.scalars(select(Evidence).join(Task).where(Task.project_id == project.id)))
    rows = project_contribution_rows(db, project)
    return ProjectReport(
        generated_on=date.today(), project=ProjectOut.model_validate(project), team_name=team.name,
        leader_name=names.get(team.leader_id, ""), faculty_name=names.get(project.guide_id, ""), stats=stats,
        evidence_total=len(evidence), evidence_approved=sum(e.review_status == "Approved" for e in evidence),
        evidence_pending=sum(e.review_status == "Pending" for e in evidence),
        members=[ReportMember(**r, name=names.get(r["user_id"], "Unknown"), team_role=roles.get(r["user_id"], "")) for r in rows],
        weights=CONTRIBUTION_WEIGHTS,
    )


@router.get("/projects/{project_id}/summary", response_model=ProjectReport)
def project_summary(project_id: str, db: DB, user: CurrentUser):
    return _build(db, user, project_id)


def _csv_safe(value) -> str:
    """Neutralise spreadsheet formula injection (cells starting with = + - @)."""
    s = str(value)
    return "'" + s if s[:1] in ("=", "+", "-", "@", "\t", "\r") else s


@router.get("/projects/{project_id}/contribution.csv")
def contribution_csv(project_id: str, db: DB, user: CurrentUser):
    report = _build(db, user, project_id)
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["Project", report.project.title])
    w.writerow(["Team", report.team_name])
    w.writerow(["Generated", report.generated_on.isoformat()])
    w.writerow(["Progress %", report.stats.progress])
    w.writerow([])
    w.writerow(["Member", "Team role", "Assigned", "Completed", "Completion %", "Subtasks done", "Evidence", "Comments", "Score", "Contribution %"])
    for m in report.members:
        w.writerow([_csv_safe(m.name), _csv_safe(m.team_role), m.assigned, m.completed, m.completion_rate, m.subtasks_done, m.evidence, m.comments, m.score, m.contribution])
    filename = f"contribution-{report.project.id}.csv"
    return StreamingResponse(iter(["﻿" + buf.getvalue()]), media_type="text/csv; charset=utf-8",
                             headers={"Content-Disposition": f'attachment; filename="{filename}"'})
