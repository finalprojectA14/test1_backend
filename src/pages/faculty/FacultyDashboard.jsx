import { Link } from 'react-router-dom';
import { useData } from '../../hooks/useData';
import { useScope } from '../../hooks/useScope';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { Card } from '../../components/common/Card';
import { StatCard } from '../../components/common/StatCard';
import { ProgressRing, ProgressBar } from '../../components/common/Progress';
import { EmptyState } from '../../components/common/EmptyState';
import { AvatarStack } from '../../components/common/Avatar';
import { ActivityTimeline } from '../../components/common/ActivityTimeline';
import { NotificationList } from '../../components/common/NotificationList';
import { DeadlineList } from '../../components/common/DeadlineList';
import { BarChart } from '../../components/charts/BarChart';
import { TaskTable } from '../../components/tasks/TaskTable';
import { taskStats, upcomingDeadlines, projectHealth } from '../../utils/progress';
import { greeting } from '../../utils/greeting';
import { ProjectRiskCard } from '../../components/ai/ProjectRiskCard';

export default function FacultyDashboard() {
  useDocumentTitle('Faculty dashboard');
  const { usersById, notifications, tasks: allTasks } = useData();
  const { user, teams, projects, activeProjects, tasks, activities, memberIds } = useScope();
  const activeIds = new Set(activeProjects.map((p) => p.id));
  const activeTasks = tasks.filter((t) => activeIds.has(t.projectId));
  const all = taskStats(tasks, allTasks);
  const active = taskStats(activeTasks, allTasks);
  const pendingEvidence = tasks.flatMap((t) => t.evidence.filter((e) => e.reviewStatus === 'Pending'));
  const overdue = activeTasks.filter((t) => t.effectiveStatus === 'Overdue');
  const studentCount = memberIds.length;

  return (
    <>
      <section className="tn-hero mb-4">
        <ProgressRing value={active.progress} size={124} stroke={11} sub="active work done" color="var(--tn-accent)" track="rgba(255,255,255,0.12)" />
        <div className="flex-grow-1" style={{ position: 'relative', zIndex: 1 }}>
          <h1>{greeting()}, {user.name}</h1>
          <p>You guide {teams.length} {teams.length === 1 ? 'team' : 'teams'} and {studentCount} students. {pendingEvidence.length ? `${pendingEvidence.length} evidence ${pendingEvidence.length === 1 ? 'item is' : 'items are'} waiting for your review.` : 'No evidence is waiting for review.'}</p>
          <div className="tn-hero-meta">
            <div><strong>{activeProjects.length}</strong>active projects</div>
            <div><strong>{overdue.length}</strong>overdue tasks</div>
            <div><strong>{projects.length - activeProjects.length}</strong>completed projects</div>
          </div>
          <div className="d-flex gap-2 mt-3 flex-wrap">
            <Link to="/faculty/evidence" className="btn btn-light btn-sm"><i className="bi bi-patch-check" /> Review evidence</Link>
            <Link to="/faculty/projects" className="btn btn-light btn-sm"><i className="bi bi-binoculars" /> Monitor projects</Link>
          </div>
        </div>
      </section>

      <div className="row g-3 mb-4">
        <div className="col-6 col-md-4 col-xl"><StatCard label="Teams" value={teams.length} icon="bi-people" to="/faculty/teams" sub={`${studentCount} students`} /></div>
        <div className="col-6 col-md-4 col-xl"><StatCard label="Total projects" value={projects.length} icon="bi-folder2-open" tone="todo" to="/faculty/projects" /></div>
        <div className="col-6 col-md-4 col-xl"><StatCard label="Total tasks" value={all.total} icon="bi-list-task" tone="progress" sub={`${all.completed} completed`} /></div>
        <div className="col-6 col-md-6 col-xl"><StatCard label="Pending tasks" value={active.pending} icon="bi-hourglass-split" tone="blocked" sub="in active projects" /></div>
        <div className="col-12 col-md-6 col-xl"><StatCard label="Overdue" value={overdue.length} icon="bi-exclamation-octagon" tone="overdue" /></div>
      </div>

      <div className="row g-4 mb-4">
        <div className="col-xl-7">
          <Card title="Project progress comparison" subtitle="Completed vs open tasks per project">
            {projects.length ? (
              <BarChart
                data={projects.map((p) => { const s = taskStats(tasks.filter((t) => t.projectId === p.id), allTasks); return { label: p.title.split(' ').slice(0, 2).join(' '), completed: s.completed, open: s.pending }; })}
                stacked
                series={[{ key: 'completed', label: 'Completed', color: 'var(--tn-done)' }, { key: 'open', label: 'Open', color: 'var(--tn-progress)' }]}
              />
            ) : <EmptyState icon="bi-folder2" title="No projects to show" />}
          </Card>
        </div>
        <div className="col-xl-5">
          <ProjectRiskCard />
          <Card title="Teams at a glance" flush actions={<Link to="/faculty/teams" className="btn btn-light btn-sm">All teams</Link>}>
            <ul className="tn-list">
              {teams.map((t) => {
                const p = activeProjects.find((x) => x.teamId === t.id) || projects.find((x) => x.teamId === t.id);
                const s = taskStats(tasks.filter((k) => k.projectId === p?.id), allTasks);
                const h = p ? projectHealth(p, s) : null;
                return (
                  <li key={t.id}>
                    <Link to={`/faculty/teams/${t.id}`} className="tn-list-item">
                      <div className="flex-grow-1 min-w-0">
                        <div className="d-flex justify-content-between gap-2"><span className="fw-semi">{t.name}</span>{h && <span className={`tn-badge ${h.tone}`}>{h.label}</span>}</div>
                        <div className="small-xs tn-muted text-truncate mb-2">{p?.title || 'No project yet'} · Leader {usersById[t.leaderId]?.name}</div>
                        <ProgressBar value={s.progress} size="sm" showValue />
                      </div>
                      <AvatarStack users={t.members.map((m) => usersById[m.userId])} max={3} />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </Card>
        </div>
      </div>

      <Card title="Overdue tasks" subtitle="Across all teams you guide" flush className="mb-4" actions={<Link to="/faculty/projects?tab=attention" className="btn btn-light btn-sm">Pending & overdue</Link>}>
        {overdue.length ? <TaskTable tasks={overdue} /> : <EmptyState icon="bi-emoji-smile" title="No overdue tasks" message="All teams are meeting their deadlines." />}
      </Card>

      <div className="row g-4">
        <div className="col-xl-4">
          <Card title="Upcoming deadlines" flush>
            {upcomingDeadlines(activeTasks.filter((t) => t.effectiveStatus !== 'Overdue'), 5, allTasks).length
              ? <DeadlineList tasks={upcomingDeadlines(activeTasks.filter((t) => t.effectiveStatus !== 'Overdue'), 5, allTasks)} showAssignee />
              : <EmptyState icon="bi-calendar" title="No upcoming deadlines" />}
          </Card>
        </div>
        <div className="col-xl-4">
          <Card title="Recent activity" actions={<Link to="/faculty/activity" className="btn btn-light btn-sm">History</Link>}>
            <ActivityTimeline items={activities} limit={7} showProject />
          </Card>
        </div>
        <div className="col-xl-4">
          <Card title="Notifications" flush actions={<Link to="/faculty/notifications" className="btn btn-light btn-sm">View all</Link>}>
            {notifications.length ? <NotificationList items={notifications.slice(0, 5)} compact /> : <EmptyState icon="bi-bell" title="No notifications" />}
          </Card>
        </div>
      </div>
    </>
  );
}
