import { useMemo, useState } from 'react';
import { useData } from '../../hooks/useData';
import { TASK_PRIORITIES } from '../../utils/constants';
import { validateTask } from '../../utils/validation';
import { daysFromNow, uid } from '../../utils/helpers';
import { Field } from '../common/Field';
import { StatusBadge } from '../common/Badges';
import { AssigneeSuggestions } from '../ai/AssigneeSuggestions';
import { AiWriteButton } from '../ai/AiWriteButton';

const SETTABLE_STATUSES = ['To Do', 'In Progress', 'Completed', 'Blocked'];

/** Create / edit task form. `projects` limits the choice to projects the leader manages. */
export function TaskForm({ initial, projects, onSubmit, onCancel, submitLabel = 'Create task', pending }) {
  const { teamsById, usersById, tasks } = useData();
  const [v, setV] = useState(() => ({
    projectId: projects[0]?.id || '',
    title: '',
    description: '',
    assigneeId: '',
    priority: 'Medium',
    deadline: daysFromNow(7),
    status: 'To Do',
    dependencies: [],
    subtasks: [],
    ...initial,
  }));
  const [errors, setErrors] = useState({});
  const [newSub, setNewSub] = useState('');
  const isEdit = Boolean(initial?.id);

  const set = (k, val) => setV((s) => ({ ...s, [k]: val }));
  const project = projects.find((p) => p.id === v.projectId);
  const members = project ? teamsById[project.teamId]?.members || [] : [];
  const candidates = useMemo(() => tasks.filter((t) => t.projectId === v.projectId && t.id !== v.id), [tasks, v.projectId, v.id]);

  const changeProject = (id) => setV((s) => ({ ...s, projectId: id, assigneeId: '', dependencies: [] }));
  const toggleDep = (id) => set('dependencies', v.dependencies.includes(id) ? v.dependencies.filter((d) => d !== id) : [...v.dependencies, id]);

  const addSub = () => {
    if (newSub.trim().length < 2) return;
    set('subtasks', [...v.subtasks, { id: uid('s'), title: newSub.trim(), done: false }]);
    setNewSub('');
  };

  const submit = (e) => {
    e.preventDefault();
    const errs = validateTask(v);
    if (project && v.deadline > project.endDate) errs.deadline = `The project ends on ${project.endDate}. Choose a deadline on or before it.`;
    if (v.status === 'Completed' && v.dependencies.some((d) => tasks.find((t) => t.id === d)?.status !== 'Completed')) {
      errs.status = 'This task depends on unfinished tasks, so it cannot be completed yet.';
    }
    setErrors(errs);
    if (Object.keys(errs).length) {
      document.getElementById(`tf-${Object.keys(errs)[0]}`)?.focus();
      return;
    }
    const payload = { ...v, title: v.title.trim(), description: v.description.trim() };
    if (isEdit) delete payload.subtasks; // subtasks are managed on the task page when editing
    onSubmit(payload);
  };

  return (
    <form onSubmit={submit} noValidate>
      <div className="tn-form-section">
        <h3>Task details</h3>
        <p className="small tn-muted">What needs to be done and for which project.</p>
        <div className="row g-3">
          <div className="col-md-6">
            <Field label="Project" htmlFor="tf-projectId" error={errors.projectId} className="">
              <select id="tf-projectId" className={`form-select ${errors.projectId ? 'is-invalid' : ''}`} value={v.projectId} onChange={(e) => changeProject(e.target.value)} disabled={isEdit}>
                <option value="">Choose a project</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
              </select>
            </Field>
          </div>
          <div className="col-md-6">
            <Field label="Task title" htmlFor="tf-title" error={errors.title} className="">
              <input id="tf-title" className={`form-control ${errors.title ? 'is-invalid' : ''}`} value={v.title} onChange={(e) => set('title', e.target.value)} maxLength={120} placeholder="e.g. Build login screen" />
            </Field>
          </div>
          <div className="col-12">
            <Field label="Description" htmlFor="tf-description" optional className="">
              <div className="d-flex justify-content-end mb-2">
                <AiWriteButton label={v.description.trim() ? 'Improve with AI' : 'Draft with AI'} disabled={!project || v.title.trim().length < 3} request={() => ({ kind: 'task_description', projectId: v.projectId, title: v.title, text: v.description })} onDraft={(text) => set('description', text.slice(0, 1500))} />
              </div>
              <textarea id="tf-description" className="form-control" rows={3} value={v.description} onChange={(e) => set('description', e.target.value)} placeholder="Acceptance criteria, links and notes" maxLength={1500} />
            </Field>
          </div>
        </div>
      </div>

      <div className="tn-form-section">
        <h3>Assignment & schedule</h3>
        <p className="small tn-muted">Who owns it, how urgent it is and when it is due.</p>
        <div className="row g-3">
          <div className="col-md-6">
            <Field label="Assigned member" htmlFor="tf-assigneeId" error={errors.assigneeId} className="">
              <select id="tf-assigneeId" className={`form-select ${errors.assigneeId ? 'is-invalid' : ''}`} value={v.assigneeId} onChange={(e) => set('assigneeId', e.target.value)} disabled={!project}>
                <option value="">{project ? 'Choose a member' : 'Choose a project first'}</option>
                {members.map((m) => <option key={m.userId} value={m.userId}>{usersById[m.userId]?.name} – {m.role}</option>)}
              </select>
            </Field>
          </div>
          <div className="col-md-6">
            <Field label="Deadline" htmlFor="tf-deadline" error={errors.deadline} className="">
              <input id="tf-deadline" type="date" className={`form-control ${errors.deadline ? 'is-invalid' : ''}`} value={v.deadline} onChange={(e) => set('deadline', e.target.value)} />
            </Field>
          </div>
          {!isEdit && !v.assigneeId && (
            <div className="col-12">
              <AssigneeSuggestions values={v} onPick={(id) => set('assigneeId', id)} />
            </div>
          )}
          <div className="col-md-6">
            <span className="form-label d-block">Priority</span>
            <div className="tn-segmented" role="radiogroup" aria-label="Priority">
              {TASK_PRIORITIES.map((p) => (
                <button key={p} type="button" role="radio" aria-checked={v.priority === p} className={v.priority === p ? 'active' : ''} onClick={() => set('priority', p)}>{p}</button>
              ))}
            </div>
          </div>
          <div className="col-md-6">
            <Field label="Status" htmlFor="tf-status" error={errors.status} hint="Overdue is applied automatically when the deadline passes." className="">
              <select id="tf-status" className={`form-select ${errors.status ? 'is-invalid' : ''}`} value={v.status === 'Overdue' ? 'To Do' : v.status} onChange={(e) => set('status', e.target.value)}>
                {SETTABLE_STATUSES.map((s) => <option key={s}>{s}</option>)}
              </select>
            </Field>
          </div>
        </div>
      </div>

      <div className="tn-form-section">
        <h3>Dependencies</h3>
        <p className="small tn-muted">This task stays blocked until the selected tasks are completed.</p>
        {candidates.length === 0 ? (
          <p className="small tn-faint mb-0">{project ? 'No other tasks in this project yet.' : 'Choose a project to see its tasks.'}</p>
        ) : (
          <div className="row g-2" style={{ maxHeight: 260, overflowY: 'auto' }}>
            {candidates.map((t) => (
              <div className="col-md-6" key={t.id}>
                <label className={`tn-subtask mb-0 h-100 ${v.dependencies.includes(t.id) ? 'border-primary' : ''}`} style={{ cursor: 'pointer' }}>
                  <input type="checkbox" className="form-check-input" checked={v.dependencies.includes(t.id)} onChange={() => toggleDep(t.id)} />
                  <span className="small flex-grow-1">{t.title}</span>
                  <StatusBadge status={t.status} />
                </label>
              </div>
            ))}
          </div>
        )}
      </div>

      {!isEdit && (
        <div className="tn-form-section">
          <h3>Subtasks</h3>
          <p className="small tn-muted">Break the task into smaller checklist items.</p>
          {v.subtasks.map((s) => (
            <div key={s.id} className="tn-subtask">
              <i className="bi bi-check2-square tn-muted" />
              <span className="small flex-grow-1">{s.title}</span>
              <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Remove ${s.title}`} onClick={() => set('subtasks', v.subtasks.filter((x) => x.id !== s.id))}><i className="bi bi-x-lg" /></button>
            </div>
          ))}
          <div className="input-group input-group-sm" style={{ maxWidth: 520 }}>
            <input className="form-control" placeholder="Add a subtask" aria-label="New subtask" value={newSub} onChange={(e) => setNewSub(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addSub(); } }} />
            <button type="button" className="btn btn-outline-primary" onClick={addSub}><i className="bi bi-plus-lg" /> Add</button>
          </div>
        </div>
      )}

      <div className="d-flex gap-2 justify-content-end pt-2">
        <button type="button" className="btn btn-light" onClick={onCancel}>Cancel</button>
        <button type="submit" className="btn btn-primary" disabled={pending}>
          {pending && <span className="spinner-border spinner-border-sm" aria-hidden="true" />}
          {submitLabel}
        </button>
      </div>
    </form>
  );
}
