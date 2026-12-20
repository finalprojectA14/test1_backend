import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { projectGuideId } from '../../utils/guides';
import { useData } from '../../hooks/useData';
import { useScope } from '../../hooks/useScope';
import { useAsyncAction } from '../../hooks/useAsyncAction';
import { PageHeader } from '../../components/common/PageHeader';
import { Card } from '../../components/common/Card';
import { StatCard } from '../../components/common/StatCard';
import { ProgressRing } from '../../components/common/Progress';
import { StatusBadge, ProjectStatusBadge, PriorityBadge } from '../../components/common/Badges';
import { Person } from '../../components/common/Avatar';
import { EmptyState } from '../../components/common/EmptyState';
import { DonutChart } from '../../components/charts/DonutChart';
import { ContributionTable } from '../../components/progress/ContributionTable';
import { ContributionFormula } from '../../components/progress/ContributionFormula';
import { ProjectPicker } from '../../components/progress/ProjectPicker';
import { taskStats, teamContribution } from '../../utils/progress';
import { formatDate, pct } from '../../utils/helpers';
import { isApiEnabled } from '../../services/api';
import { progressService } from '../../services/progressService';
import { useToast } from '../../hooks/useToast';

const SERIES = ['var(--tn-series-1)', 'var(--tn-series-2)', 'var(--tn-series-3)', 'var(--tn-series-4)', 'var(--tn-series-5)', '#008a17', '#6a4ce2', '#ec4647'];

/** Final Contribution Summary – a printable end-of-project report. */
export default function FinalSummary() {
  const { projectId } = useParams();
  const navigate = useNavigate();
  const { usersById, teamsById, tasks: allTasks, actions } = useData();
  const { projects, tasks, activities } = useScope();
  const fallback = projects.find((p) => p.status === 'Completed')?.id || projects[0]?.id;
  const project = projects.find((p) => p.id === (projectId || fallback));
  const [remarks, setRemarks] = useState(project?.facultyRemarks || '');
  const [save, saving] = useAsyncAction(actions.updateProject, 'Remarks saved');

  useEffect(() => { setRemarks(project?.facultyRemarks || ''); }, [project?.id, project?.facultyRemarks]);

  if (!project) return <><PageHeader title="Final Contribution Summary" /><Card><EmptyState icon="bi-file-earmark-text" title="No projects yet" /></Card></>;

  const team = teamsById[project.teamId];
  const ptasks = tasks.filter((t) => t.projectId === project.id);
  const pacts = activities.filter((a) => a.projectId === project.id);
  const s = taskStats(ptasks, allTasks);
  const rows = teamContribution(team.members.map((m) => m.userId), ptasks, pacts, allTasks);
  const evidence = ptasks.flatMap((t) => t.evidence);
  const approved = evidence.filter((e) => e.reviewStatus === 'Approved').length;
  const done = ptasks.filter((t) => t.completedAt);
  const onTime = done.filter((t) => t.completedAt.slice(0, 10) <= t.deadline).length;
  const colorOf = (id) => SERIES[team.members.findIndex((m) => m.userId === id) % SERIES.length];
  const roleOf = (id) => team.members.find((m) => m.userId === id)?.role;

  return (
    <>
      <PageHeader
        title="Final Contribution Summary"
        description={`${project.title} · ${team.name}`}
        crumbs={[{ label: 'Project Completion', to: '/faculty/completion' }, { label: 'Final summary' }]}
        actions={(
          <>
            <ProjectPicker projects={projects} value={project.id} onChange={(id) => navigate(`/faculty/final-summary/${id}`)} />
            {isApiEnabled && <CsvButton projectId={project.id} />}
            <button type="button" className="btn btn-primary" onClick={() => window.print()}><i className="bi bi-printer" /> Print / save as PDF</button>
          </>
        )}
      />

      <Card className="mb-4">
        <div className="row g-4 align-items-center">
          <div className="col-md-auto text-center"><ProgressRing value={s.progress} size={130} sub="tasks complete" color={s.progress === 100 ? 'var(--tn-done)' : 'var(--tn-primary)'} /></div>
          <div className="col">
            <div className="d-flex gap-2 mb-2 flex-wrap"><ProjectStatusBadge status={project.status} /><span className="tn-chip">{project.category}</span></div>
            <h2 className="h4 mb-1">{project.title}</h2>
            <p className="tn-muted small mb-3">{project.description}</p>
            <dl className="tn-dl" style={{ maxWidth: 560 }}>
              <dt>Team</dt><dd>{team.name} ({team.members.length} members)</dd>
              <dt>Team leader</dt><dd>{usersById[team.leaderId]?.name}</dd>
              <dt>Guide</dt><dd>{usersById[projectGuideId(project, team)]?.name}</dd>
              <dt>Duration</dt><dd>{formatDate(project.startDate)} – {formatDate(project.endDate)}</dd>
              {project.completedAt && <><dt>Completed on</dt><dd>{formatDate(project.completedAt)}</dd></>}
            </dl>
          </div>
        </div>
      </Card>

      <div className="row g-3 mb-4">
        <div className="col-6 col-lg-3"><StatCard label="Tasks completed" value={`${s.completed}/${s.total}`} icon="bi-check2-circle" tone="done" /></div>
        <div className="col-6 col-lg-3"><StatCard label="On-time delivery" value={`${pct(onTime, done.length)}%`} icon="bi-stopwatch" tone="progress" sub={`${onTime} of ${done.length} completed tasks`} /></div>
        <div className="col-6 col-lg-3"><StatCard label="Evidence approved" value={`${approved}/${evidence.length}`} icon="bi-patch-check" tone="accent" /></div>
        <div className="col-6 col-lg-3"><StatCard label="Recorded activities" value={pacts.length} icon="bi-lightning" tone="todo" /></div>
      </div>

      <div className="row g-4 mb-4">
        <div className="col-xl-5">
          <Card title="Final contribution share" className="h-100">
            <DonutChart segments={rows.map((r) => ({ label: usersById[r.userId]?.name, value: r.score, color: colorOf(r.userId) }))} centerSub="points" />
          </Card>
        </div>
        <div className="col-xl-7">
          <Card title="Member summaries" className="h-100" flush>
            <ul className="tn-list">
              {rows.map((r) => (
                <li key={r.userId} className="tn-list-item">
                  <div className="flex-grow-1 min-w-0"><Person user={usersById[r.userId]} meta={roleOf(r.userId)} /></div>
                  <div className="small text-end">
                    <div className="fw-semi">{r.contribution}% contribution</div>
                    <div className="small-xs tn-muted">{r.completed}/{r.assigned} tasks · {r.evidence} evidence · {r.comments} comments</div>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>

      <Card title="Contribution breakdown" flush className="mb-4"><ContributionTable rows={rows} roleOf={roleOf} /></Card>
      <div className="mb-4"><ContributionFormula /></div>

      <Card title="Task record" subtitle="Every task with its owner and outcome" flush className="mb-4">
        <div className="table-responsive">
          <table className="tn-table tn-table-stack">
            <thead><tr><th>Task</th><th>Owner</th><th>Priority</th><th>Deadline</th><th>Completed</th><th>Status</th></tr></thead>
            <tbody>
              {ptasks.sort((a, b) => (a.deadline > b.deadline ? 1 : -1)).map((t) => (
                <tr key={t.id}>
                  <td><Link to={`/faculty/tasks/${t.id}`} className="tn-task-title">{t.title}</Link></td>
                  <td data-label="Owner">{usersById[t.assigneeId]?.name}</td>
                  <td data-label="Priority"><PriorityBadge priority={t.priority} /></td>
                  <td data-label="Deadline" className="small">{formatDate(t.deadline)}</td>
                  <td data-label="Completed" className="small">{t.completedAt ? <>{formatDate(t.completedAt)} {t.completedAt.slice(0, 10) <= t.deadline ? <span className="text-success">· on time</span> : <span className="text-danger">· late</span>}</> : '—'}</td>
                  <td data-label="Status"><StatusBadge status={t.effectiveStatus} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Guide remarks" subtitle="Saved with the project and visible in this report">
        <textarea className="form-control mb-2" rows={4} value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Overall assessment, strengths, and areas to improve" aria-label="Guide remarks" maxLength={1500} />
        <div className="d-flex justify-content-between align-items-center tn-no-print">
          <span className="small-xs tn-faint">{remarks.length}/1500</span>
          <button type="button" className="btn btn-primary btn-sm" disabled={saving || remarks === (project.facultyRemarks || '')} onClick={() => save(project.id, { facultyRemarks: remarks.trim() })}>Save remarks</button>
        </div>
      </Card>
    </>
  );
}

function CsvButton({ projectId }) {
  const toast = useToast();
  const download = () => progressService.downloadContributionCsv(projectId).catch((err) => toast.error(err.message || 'The report could not be downloaded.'));
  return <button type="button" className="btn btn-outline-primary" onClick={download}><i className="bi bi-filetype-csv" /> Download CSV</button>;
}
