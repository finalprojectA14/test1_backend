import { Link } from 'react-router-dom';
import { useData } from '../../hooks/useData';
import { useScope } from '../../hooks/useScope';
import { PageHeader } from '../../components/common/PageHeader';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { Card } from '../../components/common/Card';
import { StatCard } from '../../components/common/StatCard';
import { ProgressRing, ProgressBar } from '../../components/common/Progress';
import { Person } from '../../components/common/Avatar';
import { EmptyState } from '../../components/common/EmptyState';
import { DeadlineList } from '../../components/common/DeadlineList';
import { ActivityTimeline } from '../../components/common/ActivityTimeline';
import { NotificationList } from '../../components/common/NotificationList';
import { BarChart } from '../../components/charts/BarChart';
import { DonutChart } from '../../components/charts/DonutChart';
import { taskStats, upcomingDeadlines, teamContribution } from '../../utils/progress';
import { STATUS_META } from '../../utils/constants';
import { greeting } from '../../utils/greeting';
import { ProjectRiskCard } from '../../components/ai/ProjectRiskCard';

export default function LeaderDashboard() {
  useDocumentTitle('Leader dashboard');
  const { usersById, notifications, tasks: allTasks } = useData();
  const { user, projects, activeProjects, teams, tasks, activities, memberIds } = useScope();
  const activeIds = new Set(activeProjects.map((p) => p.id));
  const activeTasks = tasks.filter((t) => activeIds.has(t.projectId));
  const all = taskStats(tasks, allTasks);
  const active = taskStats(activeTasks, allTasks);
  const contribution = teamContribution(memberIds, activeTasks, activities, allTasks);
  const roleOf = (id) => teams.flatMap((t) => t.members).find((m) => m.userId === id)?.role;

  if (!teams.length) {
    return (
      <>
        <PageHeader title="Dashboard" docTitle="Leader dashboard" />
        <div className="tn-card"><EmptyState icon="bi-people" title="Create your first team" message="Set up a team, choose your faculty guide, then add members and create a project." action={<Link to="/leader/team" className="btn btn-primary btn-sm">Go to Team Management</Link>} /></div>
      </>
    );
  }

  return (
    <>
      <section className="tn-hero mb-4">
        <ProgressRing value={active.progress} size={124} stroke={11} sub="active work done" color="var(--tn-accent)" track="rgba(255,255,255,0.12)" />
        <div className="flex-grow-1" style={{ position: 'relative', zIndex: 1 }}>
          <h1>{greeting()}, {user.name.split(' ')[0]}</h1>
          <p>{active.overdue ? `${active.overdue} overdue and ${active.blocked} blocked ${active.blocked === 1 ? 'task needs' : 'tasks need'} a decision from you.` : 'Your team has no overdue tasks. Keep the momentum going.'}</p>
          <div className="tn-hero-meta">
            <div><strong>{activeProjects.length}</strong>active projects</div>
            <div><strong>{memberIds.length}</strong>team members</div>
            <div><strong>{active.inProgress}</strong>tasks in progress</div>
          </div>
          <div className="d-flex gap-2 mt-3 flex-wrap">
            <Link to="/leader/tasks/new" className="btn btn-light btn-sm"><i className="bi bi-plus-lg" /> Create task</Link>
            <Link to="/leader/team/add" className="btn btn-light btn-sm"><i className="bi bi-person-plus" /> Add member</Link>
            <Link to="/leader/projects/new" className="btn btn-light btn-sm"><i className="bi bi-folder-plus" /> New project</Link>
          </div>
        </div>
      </section>

      <div className="row g-3 mb-4">
        <div className="col-6 col-md-4 col-xl"><StatCard label="Total projects" value={projects.length} icon="bi-folder2-open" to="/leader/projects" sub={`${activeProjects.length} active`} /></div>
        <div className="col-6 col-md-4 col-xl"><StatCard label="Total tasks" value={all.total} icon="bi-list-task" tone="todo" to="/leader/tasks" /></div>
        <div className="col-6 col-md-4 col-xl"><StatCard label="Completed" value={all.completed} icon="bi-check2-circle" tone="done" sub={`${all.progress}% overall`} /></div>
        <div className="col-6 col-md-6 col-xl"><StatCard label="Pending" value={all.pending} icon="bi-hourglass-split" tone="progress" sub={`${all.blocked} blocked`} /></div>
        <div className="col-12 col-md-6 col-xl"><StatCard label="Overdue" value={all.overdue} icon="bi-exclamation-octagon" tone="overdue" to="/leader/tasks" /></div>
      </div>

      <div className="row g-4 mb-4">
        <div className="col-xl-8">
          <Card title="Member progress" subtitle="Tasks in active projects" actions={<Link to="/leader/progress" className="btn btn-light btn-sm">Progress dashboard</Link>}>
            <BarChart
              data={contribution.map((r) => ({ label: usersById[r.userId]?.name.split(' ')[0], completed: r.completed, pending: r.pending - r.overdue, overdue: r.overdue }))}
              stacked
              series={[{ key: 'completed', label: 'Completed', color: 'var(--tn-done)' }, { key: 'pending', label: 'Pending', color: 'var(--tn-progress)' }, { key: 'overdue', label: 'Overdue', color: 'var(--tn-overdue)' }]}
            />
          </Card>
        </div>
        <div className="col-xl-4">
          <ProjectRiskCard />
          <Card title="Task status" subtitle="Active projects" className="h-100">
            <DonutChart size={150} segments={['Completed', 'In Progress', 'To Do', 'Blocked', 'Overdue'].map((s) => ({ label: s, value: activeTasks.filter((t) => t.effectiveStatus === s).length, color: STATUS_META[s].color }))} centerSub="tasks" />
          </Card>
        </div>
      </div>

      <div className="row g-4 mb-4">
        <div className="col-xl-6">
          <Card title="Project progress">
            {projects.map((p) => {
              const ps = taskStats(tasks.filter((t) => t.projectId === p.id), allTasks);
              return (
                <Link key={p.id} to={`/leader/projects/${p.id}`} className="d-block mb-3 text-reset text-decoration-none">
                  <div className="d-flex justify-content-between small mb-1"><span className="fw-semi">{p.title}</span><span className="fw-semi">{ps.progress}%</span></div>
                  <ProgressBar value={ps.progress} />
                  <div className="small-xs tn-muted mt-1">{ps.completed}/{ps.total} tasks · {ps.overdue} overdue · {p.status}</div>
                </Link>
              );
            })}
          </Card>
        </div>
        <div className="col-xl-6">
          <Card title="Upcoming deadlines" flush actions={<Link to="/leader/tasks" className="btn btn-light btn-sm">Task list</Link>}>
            {upcomingDeadlines(activeTasks, 5, allTasks).length ? <DeadlineList tasks={upcomingDeadlines(activeTasks, 5, allTasks)} showAssignee /> : <EmptyState icon="bi-calendar-check" title="No open tasks" />}
          </Card>
        </div>
      </div>

      <div className="row g-4">
        <div className="col-xl-4">
          <Card title="Individual contribution" subtitle="Share of active-project work" flush actions={<Link to="/leader/contribution" className="btn btn-light btn-sm">Details</Link>}>
            <ul className="tn-list">
              {contribution.map((r) => (
                <li key={r.userId} className="tn-list-item">
                  <div className="flex-grow-1 min-w-0"><Person user={usersById[r.userId]} meta={roleOf(r.userId)} /></div>
                  <div style={{ width: 110 }}><ProgressBar value={r.contribution} size="sm" tone="accent" showValue /></div>
                </li>
              ))}
            </ul>
          </Card>
        </div>
        <div className="col-xl-4">
          <Card title="Recent activity" actions={<Link to="/leader/activity" className="btn btn-light btn-sm">History</Link>}>
            <ActivityTimeline items={activities} limit={7} />
          </Card>
        </div>
        <div className="col-xl-4">
          <Card title="Notifications" flush actions={<Link to="/leader/notifications" className="btn btn-light btn-sm">View all</Link>}>
            {notifications.length ? <NotificationList items={notifications.slice(0, 5)} compact /> : <EmptyState icon="bi-bell" title="No notifications" />}
          </Card>
        </div>
      </div>
    </>
  );
}
