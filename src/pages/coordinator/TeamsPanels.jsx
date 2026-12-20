import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { useData } from '../../hooks/useData';
import { useScope } from '../../hooks/useScope';
import { useAsyncAction } from '../../hooks/useAsyncAction';
import { PageHeader } from '../../components/common/PageHeader';
import { Card } from '../../components/common/Card';
import { Person, AvatarStack } from '../../components/common/Avatar';
import { ProgressBar } from '../../components/common/Progress';
import { EmptyState } from '../../components/common/EmptyState';
import { Modal } from '../../components/common/Modal';
import { Field } from '../../components/common/Field';
import { taskStats } from '../../utils/progress';
import { REVIEW_STAGES } from '../../utils/constants';
import { projectGuideId } from '../../utils/guides';

/** Coordinator: every team with its guide and review panel (/coordinator/teams). */
export default function TeamsPanels() {
  const { usersById, tasks: allTasks } = useData();
  const { teams, projects, tasks, reviews } = useScope();
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState(null);
  const close = useCallback(() => setEditing(null), []);
  const list = teams.filter((t) => !q.trim() || `${t.name} ${t.members.map((m) => usersById[m.userId]?.name).join(' ')}`.toLowerCase().includes(q.trim().toLowerCase()));

  return (
    <>
      <PageHeader title="Teams & Panels" description="Set each team’s default guide and review panel. Change one project’s guide from its project page." actions={(
        <div className="tn-input-icon" style={{ minWidth: 260 }}>
          <i className="bi bi-search" aria-hidden="true" />
          <input type="search" className="form-control" placeholder="Search teams or students" aria-label="Search teams" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      )} />
      {!list.length && <Card><EmptyState icon="bi-people" title={teams.length ? 'No teams match' : 'No teams yet'} message={teams.length ? 'Try another search.' : 'Teams appear here when team leaders create them.'} /></Card>}
      <div className="row g-3">
        {list.map((t) => {
          const tp = projects.filter((p) => p.teamId === t.id);
          const current = tp.find((p) => p.status !== 'Completed') || tp[0];
          const s = taskStats(tasks.filter((k) => k.projectId === current?.id), allTasks);
          const done = reviews.filter((r) => r.projectId === current?.id && r.status === 'Completed').length;
          const panel = (t.panelIds || []).map((id) => usersById[id]).filter(Boolean);
          return (
            <div className="col-md-6 col-xxl-4" key={t.id}>
              <div className="tn-card tn-card-body h-100 d-flex flex-column">
                <div className="d-flex justify-content-between align-items-start gap-2">
                  <div className="min-w-0"><h3 className="h6 mb-0">{t.name}</h3><div className="small tn-muted">{t.members.length} members · Leader {usersById[t.leaderId]?.name}</div></div>
                  <AvatarStack users={t.members.map((m) => usersById[m.userId])} max={3} />
                </div>
                <dl className="tn-dl my-3">
                  <dt>Default guide</dt><dd>{usersById[t.facultyId] ? <Person user={usersById[t.facultyId]} /> : <span className="tn-badge overdue">Not assigned</span>}</dd>
                  {tp.length > 0 && (
                    <>
                      <dt>Project guides</dt>
                      <dd>
                        <ul className="list-unstyled mb-0 small">
                          {tp.map((p) => <li key={p.id} className="text-truncate"><Link to={`/coordinator/projects/${p.id}`}>{p.title}</Link>: {usersById[projectGuideId(p, t)]?.name || <span className="tn-faint">no guide</span>}</li>)}
                        </ul>
                      </dd>
                    </>
                  )}
                  <dt>Review panel</dt>
                  <dd>{panel.length ? <div className="d-flex flex-column gap-1">{panel.map((u) => <Person key={u.id} user={u} />)}</div> : <span className="tn-badge blocked">No panel yet</span>}</dd>
                </dl>
                <div className="mt-auto">
                  {current ? (
                    <>
                      <Link to={`/coordinator/projects/${current.id}`} className="small fw-semi text-truncate d-block mb-1">{current.title}</Link>
                      <ProgressBar value={s.progress} showValue />
                      <div className="small-xs tn-muted mt-1">{s.completed}/{s.total} tasks · {done}/{REVIEW_STAGES.length} reviews done</div>
                    </>
                  ) : <div className="small tn-faint">No project yet</div>}
                  <button type="button" className="btn btn-outline-primary btn-sm w-100 mt-3" onClick={() => setEditing(t)}><i className="bi bi-person-gear" /> Default guide & panel</button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {editing && <AssignStaffModal team={editing} onClose={close} />}
    </>
  );
}

function AssignStaffModal({ team, onClose }) {
  const { users, projects, actions } = useData();
  const [facultyId, setFacultyId] = useState(team.facultyId || '');
  const [panelIds, setPanelIds] = useState(team.panelIds || []);
  const [applyToProjects, setApplyToProjects] = useState(true);
  const [error, setError] = useState('');
  const activeProjects = projects.filter((p) => p.teamId === team.id && p.status !== 'Completed');
  const guideChanged = facultyId && facultyId !== team.facultyId;
  const [save, saving] = useAsyncAction(actions.assignTeamStaff, `${team.name} updated`);
  const guides = users.filter((u) => u.role === 'faculty');
  const pool = users.filter((u) => (u.role === 'panel' || u.role === 'faculty') && u.id !== facultyId);
  const toggle = (id) => setPanelIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));

  const submit = async (e) => {
    e.preventDefault();
    if (!facultyId) { setError('Choose a faculty guide.'); return; }
    const ok = await save(team.id, { facultyId, panelIds: panelIds.filter((id) => id !== facultyId), applyToProjects: guideChanged && applyToProjects });
    if (ok) onClose();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={`Default guide & panel · ${team.name}`}
      size="lg"
      footer={(
        <>
          <button type="button" className="btn btn-light" onClick={onClose}>Cancel</button>
          <button type="submit" form="staff-form" className="btn btn-primary" disabled={saving}>{saving && <span className="spinner-border spinner-border-sm" aria-hidden="true" />} Save</button>
        </>
      )}
    >
      <form id="staff-form" onSubmit={submit} noValidate>
        <Field label="Default guide" htmlFor="st-guide" error={error} hint="Pre-selected as the guide of this team’s new projects.">
          <select id="st-guide" className={`form-select ${error ? 'is-invalid' : ''}`} value={facultyId} onChange={(e) => { setFacultyId(e.target.value); setError(''); }}>
            <option value="">Choose a guide…</option>
            {guides.map((u) => <option key={u.id} value={u.id}>{u.name}{u.designation ? ` · ${u.designation}` : ''}</option>)}
          </select>
        </Field>
        {guideChanged && activeProjects.length > 0 && (
          <div className="form-check mb-3">
            <input id="st-apply" type="checkbox" className="form-check-input" checked={applyToProjects} onChange={(e) => setApplyToProjects(e.target.checked)} />
            <label className="form-check-label" htmlFor="st-apply">
              Also make them the guide of {activeProjects.length === 1 ? `“${activeProjects[0].title}”` : `this team’s ${activeProjects.length} active projects`}
            </label>
          </div>
        )}
        <span className="form-label d-block">Review panel members</span>
        <p className="small tn-muted">Panel members can view this team’s progress and reviews, and send suggestions. They can’t change anything.</p>
        <div className="row g-2">
          {pool.map((u) => (
            <div className="col-md-6" key={u.id}>
              <label className="tn-subtask mb-0" htmlFor={`st-${u.id}`} style={{ cursor: 'pointer' }}>
                <input id={`st-${u.id}`} type="checkbox" className="form-check-input" checked={panelIds.includes(u.id)} onChange={() => toggle(u.id)} />
                <Person user={u} meta={u.role === 'panel' ? (u.designation || 'Panel member') : 'Faculty'} />
              </label>
            </div>
          ))}
        </div>
        {!pool.length && <p className="small tn-faint">No panel accounts yet. Add them under Guides & Panel.</p>}
      </form>
    </Modal>
  );
}
