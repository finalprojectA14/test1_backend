import { Link } from 'react-router-dom';
import { projectGuideId } from '../../utils/guides';
import { useData } from '../../hooks/useData';
import { useScope } from '../../hooks/useScope';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { Card } from '../../components/common/Card';
import { StatCard } from '../../components/common/StatCard';
import { ProgressBar } from '../../components/common/Progress';
import { AvatarStack } from '../../components/common/Avatar';
import { EmptyState } from '../../components/common/EmptyState';
import { NotificationList } from '../../components/common/NotificationList';
import { UpcomingReviews } from '../../components/reviews/UpcomingReviews';
import { taskStats, projectHealth } from '../../utils/progress';
import { REVIEW_STAGES } from '../../utils/constants';
import { greeting } from '../../utils/greeting';
import { ProjectRiskCard } from '../../components/ai/ProjectRiskCard';
import { TrainingProgressCard } from '../../components/ai/TrainingProgressCard';

export default function CoordinatorDashboard() {
  useDocumentTitle('Coordinator dashboard');
  const { users, usersById, notifications, tasks: allTasks } = useData();
  const { user, teams, projects, activeProjects, tasks, reviews } = useScope();
  const unassigned = teams.filter((t) => !(t.panelIds || []).length);
  const scheduled = reviews.filter((r) => r.status === 'Scheduled');
  const completed = reviews.filter((r) => r.status === 'Completed');
  const dateRequests = reviews.filter((r) => r.dateRequest);
  const panelCount = users.filter((u) => u.role === 'panel').length;
  const guideCount = users.filter((u) => u.role === 'faculty').length;

  return (
    <>
      <section className="tn-hero mb-4">
        <div className="flex-grow-1" style={{ position: 'relative', zIndex: 1 }}>
          <h1>{greeting()}, {user.name}</h1>
          <p>You coordinate {teams.length} teams and {activeProjects.length} active projects. {scheduled.length ? `${scheduled.length} review ${scheduled.length === 1 ? 'meeting is' : 'meetings are'} scheduled.` : 'No review meetings are scheduled.'}{dateRequests.length ? ` ${dateRequests.length} review date ${dateRequests.length === 1 ? 'request is' : 'requests are'} waiting for you.` : ''}{unassigned.length ? ` ${unassigned.length} ${unassigned.length === 1 ? 'team has' : 'teams have'} no review panel yet.` : ''}</p>
          <div className="tn-hero-meta">
            <div><strong>{completed.length}</strong>reviews completed</div>
            <div><strong>{scheduled.length}</strong>scheduled</div>
            <div><strong>{guideCount}</strong>guides</div>
            <div><strong>{panelCount}</strong>panel members</div>
          </div>
          <div className="d-flex gap-2 mt-3 flex-wrap">
            <Link to="/coordinator/teams" className="btn btn-light btn-sm"><i className="bi bi-diagram-3" /> Assign guides & panels</Link>
            <Link to="/coordinator/reviews/new" className="btn btn-light btn-sm"><i className="bi bi-calendar-plus" /> Schedule a review</Link>
            {dateRequests.length > 0 && <Link to="/coordinator/reviews" className="btn btn-light btn-sm"><i className="bi bi-calendar-heart" /> Date requests ({dateRequests.length})</Link>}
          </div>
        </div>
      </section>

      <div className="row g-3 mb-4">
        <div className="col-6 col-md-3"><StatCard label="Teams" value={teams.length} icon="bi-people" to="/coordinator/teams" sub={`${unassigned.length} without a panel`} /></div>
        <div className="col-6 col-md-3"><StatCard label="Active projects" value={activeProjects.length} icon="bi-folder2-open" tone="todo" to="/coordinator/projects" sub={`${projects.length - activeProjects.length} completed`} /></div>
        <div className="col-6 col-md-3"><StatCard label="Scheduled reviews" value={scheduled.length} icon="bi-calendar-event" tone="progress" to="/coordinator/reviews" /></div>
        <div className="col-6 col-md-3"><StatCard label="Completed reviews" value={completed.length} icon="bi-clipboard-check" tone="done" to="/coordinator/reviews" /></div>
      </div>

      <div className="row g-4 mb-4">
        <div className="col-xl-7">
          <Card title="Review progress by project" subtitle={`Stages completed out of ${REVIEW_STAGES.length} (Review 0 – Final Review)`} flush actions={<Link to="/coordinator/reviews" className="btn btn-light btn-sm">All reviews</Link>}>
            {activeProjects.length ? (
              <ul className="tn-list">
                {activeProjects.map((p) => {
                  const team = teams.find((t) => t.id === p.teamId);
                  const done = reviews.filter((r) => r.projectId === p.id && r.status === 'Completed').length;
                  const s = taskStats(tasks.filter((k) => k.projectId === p.id), allTasks);
                  const h = projectHealth(p, s);
                  return (
                    <li key={p.id}>
                      <Link to={`/coordinator/projects/${p.id}`} className="tn-list-item">
                        <div className="flex-grow-1 min-w-0">
                          <div className="d-flex justify-content-between gap-2"><span className="fw-semi text-truncate">{p.title}</span><span className={`tn-badge ${h.tone}`}>{h.label}</span></div>
                          <div className="small-xs tn-muted text-truncate mb-2">{team?.name} · Guide {usersById[projectGuideId(p, team)]?.name || '—'} · {done}/{REVIEW_STAGES.length} reviews · tasks {s.progress}% done</div>
                          <ProgressBar value={Math.round((done / REVIEW_STAGES.length) * 100)} size="sm" showValue />
                        </div>
                        <AvatarStack users={(team?.panelIds || []).map((id) => usersById[id])} max={3} />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : <EmptyState icon="bi-folder2" title="No active projects" />}
          </Card>
        </div>
        <div className="col-xl-5">
          <ProjectRiskCard />
          <TrainingProgressCard />
          <Card title="Upcoming reviews" flush className="mb-4" actions={<Link to="/coordinator/reviews" className="btn btn-light btn-sm">View all</Link>}>
            <UpcomingReviews reviews={reviews} base="/coordinator" />
          </Card>
          <Card title="Notifications" flush actions={<Link to="/coordinator/notifications" className="btn btn-light btn-sm">View all</Link>}>
            {notifications.length ? <NotificationList items={notifications.slice(0, 4)} compact /> : <EmptyState icon="bi-bell" title="No notifications" />}
          </Card>
        </div>
      </div>
    </>
  );
}
