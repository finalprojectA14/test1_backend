import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { useData } from '../../hooks/useData';
import { useScope } from '../../hooks/useScope';
import { projectGuideId } from '../../utils/guides';
import { useRoleBase } from '../../hooks/useRoleBase';
import { useAsyncAction } from '../../hooks/useAsyncAction';
import { effectiveStatus, unmetDependencies } from '../../utils/progress';
import { formatDate, formatDateTime, relativeDue } from '../../utils/helpers';
import { PageHeader } from '../../components/common/PageHeader';
import { Card } from '../../components/common/Card';
import { StatusBadge, PriorityBadge } from '../../components/common/Badges';
import { Person } from '../../components/common/Avatar';
import { EmptyState } from '../../components/common/EmptyState';
import { ConfirmDialog } from '../../components/common/Modal';
import { ActivityTimeline } from '../../components/common/ActivityTimeline';
import { SubtaskList } from '../../components/tasks/SubtaskList';
import { CommentSection } from '../../components/tasks/CommentSection';
import { EvidenceSection } from '../../components/tasks/EvidenceSection';
import { TaskRiskCard } from '../../components/ai/TaskRiskCard';

const SETTABLE = ['To Do', 'In Progress', 'Completed', 'Blocked'];

export default function TaskDetails() {
  const { taskId } = useParams();
  const { user } = useAuth();
  const { tasksById, tasks: allTasks, projectsById, teamsById, usersById, activities, actions } = useData();
  const { projects } = useScope();
  const base = useRoleBase();
  const navigate = useNavigate();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [changeStatus, changing] = useAsyncAction(actions.changeTaskStatus, (_r, _id, s) => `Status changed to ${s}`);
  const [deleteTask, deleting] = useAsyncAction(actions.deleteTask, 'Task deleted');

  // Faculty, coordinators and panel members reach tasks through projects (they have no task list page).
  const noTaskList = ['faculty', 'coordinator', 'panel'].includes(user.role);
  const task = tasksById[taskId];
  const inScope = task && (projects.some((p) => p.id === task.projectId) || task.assigneeId === user.id);

  if (!task || !inScope) {
    return (
      <Card>
        <EmptyState icon="bi-search" title="Task not found" message="This task was deleted or you don’t have access to it." action={<Link to={noTaskList ? `${base}/projects` : `${base}/tasks`} className="btn btn-primary btn-sm">{noTaskList ? 'Back to projects' : 'Back to tasks'}</Link>} />
      </Card>
    );
  }

  const project = projectsById[task.projectId];
  const team = teamsById[project?.teamId];
  const isAssignee = task.assigneeId === user.id;
  const isLeader = team?.leaderId === user.id;
  const isFaculty = projectGuideId(project, team) === user.id; // the project's guide reviews evidence
  const canWork = isAssignee || isLeader;
  const status = effectiveStatus(task, allTasks);
  const unmet = unmetDependencies(task, allTasks);
  const dependents = allTasks.filter((t) => t.dependencies?.includes(task.id));
  const history = activities.filter((a) => a.taskId === task.id);
  const listPath = noTaskList ? `${base}/projects/${project.id}` : `${base}/tasks`;
  const isPanel = user.role === 'panel';

  const onDelete = async () => {
    const ok = await deleteTask(task.id);
    if (ok) navigate(`${base}/tasks`, { replace: true });
  };

  return (
    <>
      <PageHeader
        title={task.title}
        docTitle={task.title}
        crumbs={[
          { label: noTaskList ? 'Projects' : user.role === 'leader' ? 'Task List' : 'My Tasks', to: noTaskList ? `${base}/projects` : `${base}/tasks` },
          { label: project?.title, to: `${base}/projects/${project?.id}` },
          { label: 'Task' },
        ]}
        actions={(
          <>
            <Link to={listPath} className="btn btn-light"><i className="bi bi-arrow-left" /> Back</Link>
            {isLeader && <Link to={`${base}/tasks/${task.id}/edit`} className="btn btn-outline-primary"><i className="bi bi-pencil" /> Edit task</Link>}
            {isLeader && <button type="button" className="btn btn-outline-danger" onClick={() => setConfirmDelete(true)}><i className="bi bi-trash3" /> Delete</button>}
          </>
        )}
      />

      <div className="row g-4">
        <div className="col-xl-8">
          <Card className="mb-4">
            <div className="d-flex flex-wrap gap-2 align-items-center mb-3">
              <StatusBadge status={status} />
              <PriorityBadge priority={task.priority} />
              <span className="tn-chip"><i className="bi bi-calendar3" />{formatDate(task.deadline)} · {status === 'Completed' ? 'done' : relativeDue(task.deadline)}</span>
            </div>
            <h2 className="h6 tn-muted mb-2">Description</h2>
            <p className="mb-0" style={{ whiteSpace: 'pre-wrap' }}>{task.description || <span className="tn-faint">No description provided.</span>}</p>

            {unmet.length > 0 && (
              <div className="tn-callout warn mt-3">
                <i className="bi bi-slash-circle" />
                <div>
                  <strong>Blocked by {unmet.length} unfinished {unmet.length === 1 ? 'task' : 'tasks'}.</strong> This task can’t be started or completed until{' '}
                  {unmet.map((d, i) => <span key={d.id}>{i > 0 && ', '}<Link to={`${base}/tasks/${d.id}`}>{d.title}</Link></span>)} {unmet.length === 1 ? 'is' : 'are'} done.
                </div>
              </div>
            )}
            {status === 'Overdue' && (
              <div className="tn-callout danger mt-3"><i className="bi bi-exclamation-octagon" /><div><strong>This task is overdue.</strong> {isLeader ? 'Extend the deadline or reassign it from Edit task.' : 'Finish it as soon as possible or ask your team leader to extend the deadline.'}</div></div>
            )}

            {canWork && (
              <div className="mt-4 pt-3 border-top">
                <span className="form-label d-block">Update status</span>
                <div className="tn-segmented" role="radiogroup" aria-label="Task status">
                  {SETTABLE.map((s) => (
                    <button key={s} type="button" role="radio" aria-checked={task.status === s} className={task.status === s ? 'active' : ''} disabled={changing} onClick={() => task.status !== s && changeStatus(task.id, s)}>
                      {s}
                    </button>
                  ))}
                </div>
                <div className="form-text">Overdue is shown automatically once the deadline passes and the task isn’t completed.</div>
              </div>
            )}
          </Card>

          <Card title="Subtasks" subtitle="Checklist of smaller steps" className="mb-4">
            <SubtaskList task={task} canToggle={canWork} canManage={isLeader} />
          </Card>

          <Card title="Evidence" subtitle={isFaculty ? 'Review the work submitted for this task' : 'Proof of work for your guide and team'} className="mb-4">
            <EvidenceSection
              task={task}
              canUpload={canWork}
              canReview={isFaculty}
              canRemove={(ev) => (ev.uploadedBy === user.id && ev.reviewStatus !== 'Approved') || isLeader}
            />
          </Card>

          <Card title={`Comments (${task.comments.length})`} subtitle="Discussion between members, leader and guide">
            <CommentSection task={task} canComment={!isPanel} />
            {isPanel && <p className="small tn-muted mb-0 mt-2"><i className="bi bi-eye" /> Panel members have view-only access. <Link to={`${base}/suggestions?project=${project.id}`}>Send a suggestion</Link> instead.</p>}
          </Card>
        </div>

        <div className="col-xl-4">
          {status !== 'Completed' && <TaskRiskCard task={task} />}
          <Card title="Details" className="mb-4">
            <dl className="tn-dl">
              <dt>Assigned to</dt>
              <dd><Person user={usersById[task.assigneeId]} meta={team?.members.find((m) => m.userId === task.assigneeId)?.role} /></dd>
              <dt>Status</dt>
              <dd><StatusBadge status={status} /></dd>
              <dt>Priority</dt>
              <dd><PriorityBadge priority={task.priority} /></dd>
              <dt>Deadline</dt>
              <dd>{formatDate(task.deadline)}</dd>
              <dt>Project</dt>
              <dd><Link to={`${base}/projects/${project?.id}`}>{project?.title}</Link></dd>
              <dt>Team</dt>
              <dd>{team?.name}</dd>
              <dt>Created by</dt>
              <dd>{usersById[task.createdBy]?.name || '—'}</dd>
              <dt>Created</dt>
              <dd>{formatDateTime(task.createdAt)}</dd>
              <dt>Last updated</dt>
              <dd>{formatDateTime(task.updatedAt)}</dd>
              {task.completedAt && <><dt>Completed</dt><dd>{formatDateTime(task.completedAt)}</dd></>}
            </dl>
          </Card>

          <Card title="Dependencies" subtitle="Tasks that must finish first" className="mb-4" flush>
            {task.dependencies?.length ? (
              <ul className="tn-list">
                {task.dependencies.map((id) => tasksById[id]).filter(Boolean).map((d) => (
                  <li key={d.id}><Link to={`${base}/tasks/${d.id}`} className="tn-list-item"><span className="flex-grow-1 small fw-semi">{d.title}</span><StatusBadge status={effectiveStatus(d, allTasks)} /></Link></li>
                ))}
              </ul>
            ) : <p className="small tn-muted m-0 px-4 py-3">No dependencies.</p>}
            {dependents.length > 0 && (
              <>
                <div className="small-xs fw-semi tn-muted px-4 pt-3 pb-1 border-top">Waiting on this task</div>
                <ul className="tn-list">
                  {dependents.map((d) => (
                    <li key={d.id}><Link to={`${base}/tasks/${d.id}`} className="tn-list-item"><span className="flex-grow-1 small">{d.title}</span><StatusBadge status={effectiveStatus(d, allTasks)} /></Link></li>
                  ))}
                </ul>
              </>
            )}
          </Card>

          <Card title="Task history">
            {history.length ? <ActivityTimeline items={history} limit={8} /> : <p className="small tn-muted m-0">No activity yet.</p>}
          </Card>
        </div>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={onDelete}
        pending={deleting}
        title="Delete this task?"
        message={`“${task.title}” and its subtasks, evidence and comments will be permanently removed. Tasks that depend on it will no longer list it as a dependency.`}
        confirmLabel="Delete task"
      />
    </>
  );
}
