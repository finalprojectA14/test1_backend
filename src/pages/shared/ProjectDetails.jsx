import { useCallback, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { useData } from '../../hooks/useData';
import { useScope } from '../../hooks/useScope';
import { useRoleBase } from '../../hooks/useRoleBase';
import { useAsyncAction } from '../../hooks/useAsyncAction';
import { useTaskFilters } from '../../hooks/useTaskFilters';
import { taskStats, teamContribution, withEffectiveStatus, upcomingDeadlines, projectHealth } from '../../utils/progress';
import { formatDate, daysUntil, pct } from '../../utils/helpers';
import { PageHeader } from '../../components/common/PageHeader';
import { Card } from '../../components/common/Card';
import { StatCard } from '../../components/common/StatCard';
import { ProgressRing, ProgressBar } from '../../components/common/Progress';
import { ProjectStatusBadge } from '../../components/common/Badges';
import { Person } from '../../components/common/Avatar';
import { Tabs } from '../../components/common/Tabs';
import { EmptyState } from '../../components/common/EmptyState';
import { ConfirmDialog } from '../../components/common/Modal';
import { ActivityTimeline } from '../../components/common/ActivityTimeline';
import { DeadlineList } from '../../components/common/DeadlineList';
import { DonutChart } from '../../components/charts/DonutChart';
import { TaskTable } from '../../components/tasks/TaskTable';
import { TaskFilterBar } from '../../components/tasks/TaskFilterBar';
import { KanbanBoard } from '../../components/tasks/KanbanBoard';
import { ContributionTable } from '../../components/progress/ContributionTable';
import { STATUS_META, REVIEW_STAGES } from '../../utils/constants';
import { ReviewStages } from '../../components/reviews/ReviewStages';
import { canChangeGuide, canRequestReview, canScheduleReview } from '../../utils/permissions';
import { projectGuideId } from '../../utils/guides';
import { ChangeGuideModal } from '../../components/projects/ChangeGuideModal';
import { byStage } from '../../utils/reviews';
import { ProgressSummaryModal } from '../../components/ai/ProgressSummaryModal';
import { useAi } from '../../context/AiContext';

export default function ProjectDetails() {
  const { projectId } = useParams();
  const { user } = useAuth();
  const { projectsById, teamsById, usersById, tasks: allTasks, activities, actions } = useData();
  const { projects, reviews } = useScope();
  const base = useRoleBase();
  const navigate = useNavigate();
  const [tab, setTab] = useState('overview');
  const [toDelete, setToDelete] = useState(null);
  const [confirmProject, setConfirmProject] = useState(false);
  const [confirmComplete, setConfirmComplete] = useState(false);
  const [guideModal, setGuideModal] = useState(false);
  const closeGuideModal = useCallback(() => setGuideModal(false), []);
  const { writingEnabled } = useAi();
  const [summaryOpen, setSummaryOpen] = useState(false);
  const closeSummary = useCallback(() => setSummaryOpen(false), []);
  const [deleteTask, deletingTask] = useAsyncAction(actions.deleteTask, 'Task deleted');
  const [deleteProject, deletingProject] = useAsyncAction(actions.deleteProject, 'Project deleted');
  const [updateProject] = useAsyncAction(actions.updateProject, 'Project marked as completed');

  const project = projectsById[projectId];
  const ptasks = useMemo(() => withEffectiveStatus(allTasks.filter((t) => t.projectId === projectId), allTasks), [allTasks, projectId]);
  const filters = useTaskFilters(ptasks);

  if (!project || !projects.some((p) => p.id === projectId)) {
    return <Card><EmptyState icon="bi-folder-x" title="Project not found" message="It may have been deleted, or it belongs to a team you’re not part of." action={<Link to={`${base}/projects`} className="btn btn-primary btn-sm">View projects</Link>} /></Card>;
  }

  const team = teamsById[project.teamId];
  const isLeader = team?.leaderId === user.id;
  const maySummarize = writingEnabled && (isLeader || ['faculty', 'panel', 'coordinator'].includes(user.role));
  const stats = taskStats(ptasks, allTasks);
  const health = projectHealth(project, stats);
  const memberIds = team?.members.map((m) => m.userId) || [];
  const roleOf = (id) => team?.members.find((m) => m.userId === id)?.role;
  const pActivities = activities.filter((a) => a.projectId === projectId);
  const contribution = teamContribution(memberIds, ptasks, pActivities, allTasks);
  const totalDays = Math.max(1, daysUntil(project.endDate) - daysUntil(project.startDate));
  const elapsed = Math.min(totalDays, Math.max(0, -daysUntil(project.startDate)));
  const left = daysUntil(project.endDate);

  const projectReviews = reviews.filter((r) => r.projectId === projectId).sort(byStage);
  const reviewAdd = canScheduleReview(user) ? 'new' : canRequestReview(user, team) ? 'request' : null;
  const canAddReview = Boolean(reviewAdd);
  const guideId = projectGuideId(project, team);
  const guide = usersById[guideId];
  const mayChangeGuide = canChangeGuide(user, team);

  const onDeleteProject = async () => {
    const ok = await deleteProject(project.id);
    if (ok) navigate(`${base}/projects`, { replace: true });
  };

  const tabs = [
    { value: 'overview', label: 'Overview', icon: 'bi-info-circle' },
    { value: 'tasks', label: 'Tasks', icon: 'bi-list-task', count: ptasks.length },
    { value: 'board', label: 'Board', icon: 'bi-kanban' },
    { value: 'team', label: 'Team', icon: 'bi-people', count: memberIds.length },
    { value: 'reviews', label: 'Reviews', icon: 'bi-clipboard-check', count: projectReviews.length },
    { value: 'activity', label: 'Activity', icon: 'bi-clock-history' },
  ];

  return (
    <>
      <PageHeader
        title={project.title}
        description={`${team?.name} · Guide: ${guide?.name || 'not chosen yet'}`}
        crumbs={[{ label: { faculty: 'Project Monitoring', coordinator: 'All Projects', panel: 'Assigned Projects' }[user.role] || 'Projects', to: `${base}/projects` }, { label: project.title }]}
        actions={(
          <>
            {maySummarize && <button type="button" className="btn btn-outline-primary" onClick={() => setSummaryOpen(true)} data-testid="summary-btn"><i className="bi bi-stars" /> Progress summary</button>}
            {user.role === 'panel' && <Link to={`${base}/suggestions?project=${project.id}`} className="btn btn-primary"><i className="bi bi-chat-square-quote" /> Send suggestion</Link>}
            {mayChangeGuide && user.role === 'coordinator' && <button type="button" className="btn btn-outline-primary" onClick={() => setGuideModal(true)}><i className="bi bi-person-badge" /> Change guide</button>}
            {user.role === 'faculty' && <Link to={`${base}/final-summary/${project.id}`} className="btn btn-outline-primary"><i className="bi bi-file-earmark-text" /> Final summary</Link>}
            {isLeader && (
              <>
                <Link to={`${base}/tasks/new?project=${project.id}`} className="btn btn-primary"><i className="bi bi-plus-lg" /> Add task</Link>
                <Link to={`${base}/projects/${project.id}/edit`} className="btn btn-outline-primary"><i className="bi bi-pencil" /> Edit</Link>
                {project.status !== 'Completed' && <button type="button" className="btn btn-light" onClick={() => setConfirmComplete(true)}><i className="bi bi-flag" /> Mark completed</button>}
                <button type="button" className="btn btn-ghost text-danger" onClick={() => setConfirmProject(true)} aria-label="Delete project"><i className="bi bi-trash3" /></button>
              </>
            )}
          </>
        )}
      />

      <div className="tn-card tn-card-body mb-4">
        <div className="row g-4 align-items-center">
          <div className="col-md-auto d-flex justify-content-center">
            <ProgressRing value={stats.progress} size={132} sub="complete" color={stats.progress === 100 ? 'var(--tn-done)' : 'var(--tn-primary)'} />
          </div>
          <div className="col">
            <div className="d-flex flex-wrap gap-2 mb-2">
              <ProjectStatusBadge status={project.status} />
              <span className={`tn-badge ${health.tone}`}>{health.label}</span>
              <span className="tn-chip"><i className="bi bi-tag" />{project.category}</span>
            </div>
            <p className="tn-muted mb-3" style={{ maxWidth: '75ch' }}>{project.description}</p>
            <div className="d-flex justify-content-between small mb-1">
              <span>{formatDate(project.startDate)}</span>
              <span className="tn-muted">{project.status === 'Completed' ? 'Completed' : left >= 0 ? `${left} days to submission` : `${Math.abs(left)} days past submission`}</span>
              <span>{formatDate(project.endDate)}</span>
            </div>
            <ProgressBar value={pct(elapsed, totalDays)} size="sm" tone="accent" label="Time elapsed" />
            <div className="small-xs tn-faint mt-1">Timeline: {pct(elapsed, totalDays)}% of time elapsed · {stats.progress}% of tasks done{health.expected !== undefined && project.status !== 'Completed' ? ` · expected around ${health.expected}% by now` : ''}</div>
          </div>
        </div>
      </div>

      <div className="row g-3 mb-4">
        <div className="col-6 col-lg-3"><StatCard label="Total tasks" value={stats.total} icon="bi-list-task" /></div>
        <div className="col-6 col-lg-3"><StatCard label="Completed" value={stats.completed} icon="bi-check2-circle" tone="done" /></div>
        <div className="col-6 col-lg-3"><StatCard label="Pending" value={stats.pending} icon="bi-hourglass-split" tone="progress" sub={`${stats.inProgress} in progress · ${stats.blocked} blocked`} /></div>
        <div className="col-6 col-lg-3"><StatCard label="Overdue" value={stats.overdue} icon="bi-exclamation-octagon" tone="overdue" /></div>
      </div>

      <Tabs tabs={tabs} value={tab} onChange={setTab} />

      {tab === 'overview' && (
        <div className="row g-4">
          <div className="col-lg-7">
            <Card title="Task status" className="mb-4">
              <DonutChart
                segments={['Completed', 'In Progress', 'To Do', 'Blocked', 'Overdue'].map((s) => ({ label: s, value: ptasks.filter((t) => t.effectiveStatus === s).length, color: STATUS_META[s].color }))}
                centerSub="tasks"
              />
            </Card>
            <Card title="Upcoming deadlines" flush>
              {upcomingDeadlines(ptasks, 5, allTasks).length ? <DeadlineList tasks={upcomingDeadlines(ptasks, 5, allTasks)} showAssignee /> : <EmptyState icon="bi-calendar-check" title="No open tasks" message="Every task in this project is complete." />}
            </Card>
          </div>
          <div className="col-lg-5">
            <Card title="Project guide" className="mb-4" actions={mayChangeGuide && <button type="button" className="btn btn-light btn-sm" onClick={() => setGuideModal(true)}><i className="bi bi-pencil" /> Change</button>}>
              {guide ? <Person user={guide} meta={[guide.designation, guide.department].filter(Boolean).join(' · ')} /> : <p className="small tn-muted mb-0">No guide chosen yet.</p>}
              {team?.facultyId && team.facultyId !== guideId && <div className="small-xs tn-faint mt-2">Team default guide: {usersById[team.facultyId]?.name}</div>}
            </Card>
            <Card title="Objectives" className="mb-4">
              {project.objectives?.length ? (
                <ul className="mb-0 ps-3">{project.objectives.map((o) => <li key={o} className="mb-1">{o}</li>)}</ul>
              ) : <p className="small tn-muted mb-0">No objectives listed.</p>}
              {project.techStack?.length > 0 && (
                <div className="mt-3 d-flex flex-wrap gap-2">{project.techStack.map((t) => <span key={t} className="tn-chip">{t}</span>)}</div>
              )}
            </Card>
            <Card title="Team members" flush>
              <ul className="tn-list">
                {team?.members.map((m) => {
                  const row = contribution.find((r) => r.userId === m.userId);
                  return (
                    <li key={m.userId} className="tn-list-item">
                      <div className="flex-grow-1 min-w-0"><Person user={usersById[m.userId]} meta={m.role} /></div>
                      <div style={{ width: 110 }}><ProgressBar value={row?.completionRate || 0} size="sm" showValue /></div>
                    </li>
                  );
                })}
              </ul>
            </Card>
          </div>
        </div>
      )}

      {tab === 'tasks' && (
        <Card flush>
          <TaskFilterBar {...filters} assigneeIds={memberIds} />
          {filters.filtered.length ? (
            <TaskTable tasks={filters.filtered} showProject={false} onEdit={isLeader ? (t) => navigate(`${base}/tasks/${t.id}/edit`) : undefined} onDelete={isLeader ? setToDelete : undefined} />
          ) : (
            <EmptyState icon="bi-funnel" title="No tasks match these filters" message="Try a different status or clear the filters." action={filters.active ? <button type="button" className="btn btn-light btn-sm" onClick={filters.reset}>Clear filters</button> : isLeader && <Link to={`${base}/tasks/new?project=${project.id}`} className="btn btn-primary btn-sm">Add the first task</Link>} />
          )}
        </Card>
      )}

      {tab === 'board' && (
        <>
          <p className="small tn-muted">{isLeader ? 'Drag cards between columns to change their status.' : 'You can drag your own tasks between columns.'}</p>
          <KanbanBoard tasks={ptasks} canMove={(t) => isLeader || t.assigneeId === user.id} />
        </>
      )}

      {tab === 'team' && (
        <Card title="Member progress & contribution" subtitle="Calculated from tasks in this project" flush actions={isLeader && <Link to={`${base}/team/add?team=${team.id}`} className="btn btn-outline-primary btn-sm"><i className="bi bi-person-plus" /> Add member</Link>}>
          <ContributionTable rows={contribution} roleOf={roleOf} highlightId={user.id} />
        </Card>
      )}

      {tab === 'reviews' && (
        <Card
          title="Project reviews"
          subtitle={`${projectReviews.filter((r) => r.status === 'Completed').length} of ${REVIEW_STAGES.length} completed · Review 0 to Final Review`}
          actions={<Link to={`${base}/reviews`} className="btn btn-light btn-sm">All reviews</Link>}
        >
          <ReviewStages reviews={projectReviews} base={base} addLabel={reviewAdd === 'new' ? 'Schedule' : 'Request'} onAdd={canAddReview ? (s) => navigate(`${base}/reviews/${reviewAdd}?project=${project.id}&stage=${encodeURIComponent(s)}`) : undefined} />
          {!canAddReview && <p className="small tn-muted mt-3 mb-0"><i className="bi bi-eye" /> Open a review to see the panel, guide and coordinator marks and comments, requirement changes, files and the summary. Review dates are arranged by the project coordinator.</p>}
        </Card>
      )}

      {tab === 'activity' && (
        <Card title="Project activity">
          {pActivities.length ? <ActivityTimeline items={pActivities} limit={40} /> : <p className="small tn-muted mb-0">No activity yet.</p>}
        </Card>
      )}

      <ConfirmDialog open={Boolean(toDelete)} onClose={() => setToDelete(null)} pending={deletingTask} onConfirm={async () => { await deleteTask(toDelete.id); setToDelete(null); }} title="Delete this task?" message={`“${toDelete?.title}” will be permanently removed.`} confirmLabel="Delete task" />
      <ConfirmDialog open={confirmProject} onClose={() => setConfirmProject(false)} pending={deletingProject} onConfirm={onDeleteProject} title="Delete this project?" message={`“${project.title}” and all ${ptasks.length} of its tasks will be permanently removed. This can’t be undone.`} confirmLabel="Delete project" />
      <ConfirmDialog
        open={confirmComplete}
        onClose={() => setConfirmComplete(false)}
        onConfirm={async () => { await updateProject(project.id, { status: 'Completed' }); setConfirmComplete(false); }}
        title="Mark project as completed?"
        message={stats.pending ? `${stats.pending} tasks are still open. Your guide will be notified that the project is complete.` : 'All tasks are done. Your guide will be notified that the project is complete.'}
        confirmLabel="Mark completed"
        tone="primary"
      />
      {guideModal && <ChangeGuideModal project={project} team={team} onClose={closeGuideModal} />}
      {summaryOpen && <ProgressSummaryModal open onClose={closeSummary} project={project} />}
    </>
  );
}
