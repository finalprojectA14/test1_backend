import { Link, useNavigate } from 'react-router-dom';
import { useData } from '../../hooks/useData';
import { useRoleBase } from '../../hooks/useRoleBase';
import { formatDate, relativeDue } from '../../utils/helpers';
import { subtaskProgress } from '../../utils/progress';
import { StatusBadge, PriorityBadge } from '../common/Badges';
import { Person } from '../common/Avatar';
import { ProgressBar } from '../common/Progress';
import { RiskBadge } from '../ai/RiskBadge';
import { useAi } from '../../context/AiContext';

/** Responsive task table (stacks into cards on phones). */
export function TaskTable({ tasks, showAssignee = true, showProject = true, onEdit, onDelete }) {
  const { usersById, projectsById } = useData();
  const { taskRisk } = useAi();
  const base = useRoleBase();
  const navigate = useNavigate();
  const hasActions = onEdit || onDelete;

  return (
    <div className="table-responsive">
      <table className="tn-table tn-table-stack">
        <thead>
          <tr>
            <th>Task</th>
            {showAssignee && <th>Assigned to</th>}
            <th>Priority</th>
            <th>Deadline</th>
            <th>Status</th>
            <th style={{ minWidth: 120 }}>Subtasks</th>
            {hasActions && <th className="text-end">Actions</th>}
          </tr>
        </thead>
        <tbody>
          {tasks.map((t) => {
            const sp = subtaskProgress(t);
            return (
              <tr key={t.id} className="is-clickable" onClick={(e) => { if (!e.target.closest('a,button')) navigate(`${base}/tasks/${t.id}`); }}>
                <td style={{ maxWidth: 340 }}>
                  <Link to={`${base}/tasks/${t.id}`} className="tn-task-title d-block text-truncate">{t.title}</Link>
                  {showProject && <div className="small-xs tn-muted text-truncate">{projectsById[t.projectId]?.title}</div>}
                </td>
                {showAssignee && <td data-label="Assigned to"><Person user={usersById[t.assigneeId]} /></td>}
                <td data-label="Priority"><PriorityBadge priority={t.priority} /></td>
                <td data-label="Deadline">
                  <div>
                    <div className="tabular">{formatDate(t.deadline)}</div>
                    {t.effectiveStatus !== 'Completed' && <div className={`small-xs ${t.effectiveStatus === 'Overdue' ? 'text-danger' : 'tn-muted'}`}>{relativeDue(t.deadline)}</div>}
                  </div>
                </td>
                <td data-label="Status"><StatusBadge status={t.effectiveStatus} />{t.effectiveStatus !== 'Overdue' && t.effectiveStatus !== 'Completed' && <div className="mt-1"><RiskBadge risk={taskRisk[t.id]} /></div>}</td>
                <td data-label="Subtasks">
                  {sp.total ? (
                    <div style={{ minWidth: 110 }}>
                      <ProgressBar value={sp.percent} size="sm" />
                      <div className="small-xs tn-muted mt-1">{sp.done}/{sp.total} done</div>
                    </div>
                  ) : <span className="small-xs tn-faint">None</span>}
                </td>
                {hasActions && (
                  <td data-label="Actions" className="text-end text-nowrap">
                    {onEdit && <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Edit ${t.title}`} title="Edit" onClick={() => onEdit(t)}><i className="bi bi-pencil" /></button>}
                    {onDelete && <button type="button" className="btn btn-ghost btn-icon btn-sm text-danger" aria-label={`Delete ${t.title}`} title="Delete" onClick={() => onDelete(t)}><i className="bi bi-trash3" /></button>}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
