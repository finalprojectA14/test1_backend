import { Link } from 'react-router-dom';
import { useData } from '../../hooks/useData';
import { useScope } from '../../hooks/useScope';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { Card } from '../../components/common/Card';
import { StatCard } from '../../components/common/StatCard';
import { ProgressBar } from '../../components/common/Progress';
import { AvatarStack } from '../../components/common/Avatar';
import { EmptyState } from '../../components/common/EmptyState';
import { UpcomingReviews } from '../../components/reviews/UpcomingReviews';
import { taskStats, projectHealth } from '../../utils/progress';
import { relativeDue } from '../../utils/helpers';
import { greeting } from '../../utils/greeting';
import { ProjectRiskCard } from '../../components/ai/ProjectRiskCard';

export default function PanelDashboard() {
  useDocumentTitle('Panel dashboard');
  const { usersById, tasks: allTasks } = useData();
  const { user, teams, activeProjects, tasks, reviews, suggestions } = useScope();
  const mine = suggestions.filter((s) => s.authorId === user.id);
  const overdue = tasks.filter((t) => t.effectiveStatus === 'Overdue' && activeProjects.some((p) => p.id === t.projectId));

  return (
    <>
      <section className="tn-hero mb-4">
        <div className="flex-grow-1" style={{ position: 'relative', zIndex: 1 }}>
          <h1>{greeting()}, {user.name}</h1>
          <p>You are on the review panel for {teams.length} {teams.length === 1 ? 'team' : 'teams'}. You can follow their progress and send suggestions – to the whole team, or privately to the leader or a member.</p>
          <div className="tn-hero-meta">
            <div><strong>{activeProjects.length}</strong>projects to review</div>
            <div><strong>{reviews.filter((r) => r.status === 'Scheduled').length}</strong>upcoming reviews</div>
            <div><strong>{mine.filter((s) => !s.acknowledged).length}</strong>open suggestions</div>
          </div>
          <div className="d-flex gap-2 mt-3 flex-wrap">
            <Link to="/panel/suggestions" className="btn btn-light btn-sm"><i className="bi bi-chat-square-quote" /> Send a suggestion</Link>
            <Link to="/panel/reviews" className="btn btn-light btn-sm"><i className="bi bi-clipboard-check" /> Review history</Link>
          </div>
        </div>
      </section>

      <div className="row g-3 mb-4">
        <div className="col-6 col-md-3"><StatCard label="Teams" value={teams.length} icon="bi-people" to="/panel/projects" /></div>
        <div className="col-6 col-md-3"><StatCard label="Active projects" value={activeProjects.length} icon="bi-folder2-open" tone="todo" to="/panel/projects" /></div>
        <div className="col-6 col-md-3"><StatCard label="Overdue tasks" value={overdue.length} icon="bi-exclamation-octagon" tone="overdue" /></div>
        <div className="col-6 col-md-3"><StatCard label="Suggestions sent" value={mine.length} icon="bi-chat-square-quote" tone="done" to="/panel/suggestions" sub={`${mine.filter((s) => s.acknowledged).length} addressed`} /></div>
      </div>

      <div className="row g-4">
        <div className="col-xl-7">
          <Card title="Project progress" subtitle="View only" flush>
            {activeProjects.length ? (
              <ul className="tn-list">
                {activeProjects.map((p) => {
                  const team = teams.find((t) => t.id === p.teamId);
                  const s = taskStats(tasks.filter((k) => k.projectId === p.id), allTasks);
                  const h = projectHealth(p, s);
                  return (
                    <li key={p.id} className="tn-list-item">
                      <div className="flex-grow-1 min-w-0">
                        <div className="d-flex justify-content-between gap-2"><Link to={`/panel/projects/${p.id}`} className="fw-semi text-truncate">{p.title}</Link><span className={`tn-badge ${h.tone}`}>{h.label}</span></div>
                        <div className="small-xs tn-muted text-truncate mb-2">{team?.name} · {s.completed}/{s.total} tasks · {s.overdue} overdue · {relativeDue(p.endDate)}</div>
                        <ProgressBar value={s.progress} size="sm" showValue />
                      </div>
                      <div className="d-flex flex-column align-items-end gap-2">
                        <AvatarStack users={team?.members.map((m) => usersById[m.userId]) || []} max={3} />
                        <Link to={`/panel/suggestions?project=${p.id}`} className="btn btn-outline-primary btn-sm"><i className="bi bi-chat-square-quote" /> Suggest</Link>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : <EmptyState icon="bi-clipboard-check" title="No projects assigned" message="The project coordinator adds you to review panels." />}
          </Card>
        </div>
        <div className="col-xl-5">
          <ProjectRiskCard />
          <Card title="Upcoming reviews" flush actions={<Link to="/panel/reviews" className="btn btn-light btn-sm">View all</Link>}>
            <UpcomingReviews reviews={reviews} base="/panel" />
          </Card>
        </div>
      </div>
    </>
  );
}
