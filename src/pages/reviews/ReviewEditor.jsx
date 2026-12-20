import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { useData } from '../../hooks/useData';
import { useScope } from '../../hooks/useScope';
import { useRoleBase } from '../../hooks/useRoleBase';
import { useAsyncAction } from '../../hooks/useAsyncAction';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { PageHeader } from '../../components/common/PageHeader';
import { Card } from '../../components/common/Card';
import { Field } from '../../components/common/Field';
import { EmptyState } from '../../components/common/EmptyState';
import { Person } from '../../components/common/Avatar';
import { REVIEW_MODES, REVIEW_STAGES, REVIEW_STATUSES } from '../../utils/constants';
import { canEditReview, canGradeReview } from '../../utils/permissions';
import { projectGuideId } from '../../utils/guides';
import { toISODate, uid } from '../../utils/helpers';

const DEFAULT_MAX = { 'Review 0': 10, 'Review 1': 20, 'Review 2': 30, 'Review 3': 30, 'Final Review': 50 };

function blank(projectId, stage, team) {
  return {
    projectId: projectId || '',
    stage: stage || '',
    status: 'Scheduled',
    date: toISODate(new Date()),
    mode: 'Offline',
    venue: '',
    panelIds: team?.panelIds ? [...team.panelIds] : [],
    externalPanel: '',
    maxMarks: DEFAULT_MAX[stage] || 10,
    marks: {},
    comments: '',
    requirementChanges: [],
    summary: '',
  };
}

function fromReview(r) {
  return {
    ...r,
    externalPanel: (r.externalPanel || []).join('\n'),
    marks: Object.fromEntries((r.marks || []).map((m) => [m.userId, String(m.score)])),
    requirementChanges: r.requirementChanges.map((x) => ({ ...x })),
  };
}

/** Add review meeting details (/…/reviews/new) and edit them (/…/reviews/:reviewId/edit). */
export default function ReviewEditor() {
  const { reviewId } = useParams();
  const [params] = useSearchParams();
  const { user } = useAuth();
  const { users, usersById, teamsById, reviews: allReviews, actions } = useData();
  const { projects, reviews } = useScope();
  const base = useRoleBase();
  const navigate = useNavigate();
  const editing = reviews.find((r) => r.id === reviewId);
  useDocumentTitle(editing ? `Edit ${editing.stage}` : 'Add review');

  const editableProjects = projects.filter((p) => canEditReview(user, teamsById[p.teamId], p));
  const initialProject = editing?.projectId || params.get('project') || (editableProjects.length === 1 ? editableProjects[0].id : '');
  const [v, setV] = useState(() => (editing ? fromReview(editing) : blank(initialProject, params.get('stage'), teamsById[projects.find((p) => p.id === initialProject)?.teamId])));
  const [errors, setErrors] = useState({});
  const [create, creating] = useAsyncAction(actions.createReview, (r) => `${r.stage} saved`);
  const [update, updating] = useAsyncAction(actions.updateReview, 'Review saved');

  const project = projects.find((p) => p.id === v.projectId);
  const team = teamsById[project?.teamId];
  const canGrade = canGradeReview(user, team, project);
  const usedStages = useMemo(() => new Set(allReviews.filter((r) => r.projectId === v.projectId && r.id !== editing?.id).map((r) => r.stage)), [allReviews, v.projectId, editing]);
  const panelPool = users.filter((u) => u.role === 'panel' || (u.role === 'faculty' && u.id !== projectGuideId(project, team)));

  if ((reviewId && !editing) || (editing && !canEditReview(user, teamsById[projects.find((p) => p.id === editing.projectId)?.teamId], projects.find((p) => p.id === editing.projectId)))) {
    return <Card><EmptyState icon="bi-clipboard-x" title="You can’t edit this review" message="Only the team leader, the guide and the project coordinator can change review details." action={<Link to={`${base}/reviews`} className="btn btn-primary btn-sm">Back to reviews</Link>} /></Card>;
  }
  if (!editableProjects.length) {
    return <Card><EmptyState icon="bi-clipboard-x" title="No projects to review" message="Reviews can be added for projects you lead, guide or coordinate." action={<Link to={`${base}/reviews`} className="btn btn-primary btn-sm">Back to reviews</Link>} /></Card>;
  }

  const set = (k, val) => setV((s) => ({ ...s, [k]: val }));
  const setProject = (id) => {
    const t = teamsById[projects.find((p) => p.id === id)?.teamId];
    setV((s) => ({ ...s, projectId: id, panelIds: t?.panelIds ? [...t.panelIds] : [], marks: {} }));
  };
  const setStage = (stage) => setV((s) => ({ ...s, stage, maxMarks: editing ? s.maxMarks : DEFAULT_MAX[stage] || s.maxMarks }));
  const togglePanel = (id) => set('panelIds', v.panelIds.includes(id) ? v.panelIds.filter((x) => x !== id) : [...v.panelIds, id]);
  const setReq = (i, patch) => set('requirementChanges', v.requirementChanges.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  const validate = () => {
    const e = {};
    if (!v.projectId) e.projectId = 'Choose a project.';
    if (!v.stage) e.stage = 'Choose the review number.';
    else if (usedStages.has(v.stage)) e.stage = `${v.stage} already exists for this project. Open it from the reviews list to edit it.`;
    if (!v.date) e.date = 'Choose the meeting date.';
    const max = Number(v.maxMarks);
    if (!Number.isFinite(max) || max <= 0 || max > 100) e.maxMarks = 'Enter maximum marks between 1 and 100.';
    if (canGrade) {
      Object.entries(v.marks).forEach(([id, raw]) => {
        if (raw === '' || raw === undefined) return;
        const n = Number(raw);
        if (!Number.isFinite(n) || n < 0 || n > max) e[`mark-${id}`] = `0 – ${v.maxMarks}`;
      });
    }
    if (v.requirementChanges.some((r) => r.text.length > 300)) e.requirementChanges = 'Keep each requirement change under 300 characters.';
    return e;
  };

  const submit = async (ev) => {
    ev.preventDefault();
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) return;
    const payload = {
      ...v,
      externalPanel: v.externalPanel.split(/\n|,/),
      maxMarks: Number(v.maxMarks),
    };
    if (canGrade) {
      payload.marks = Object.entries(v.marks).filter(([, raw]) => raw !== '' && raw !== undefined).map(([userId, raw]) => ({ userId, score: Number(raw) }));
    } else {
      delete payload.marks;
    }
    if (editing) {
      const ok = await update(editing.id, payload);
      if (ok) navigate(`${base}/reviews/${editing.id}`);
    } else {
      const r = await create(payload);
      if (r) navigate(`${base}/reviews/${r.id}`);
    }
  };

  return (
    <>
      <PageHeader
        title={editing ? `Edit ${editing.stage}` : 'Add review meeting'}
        description={project ? project.title : 'Record the details of a project review meeting.'}
        crumbs={[{ label: 'Project Reviews', to: `${base}/reviews` }, ...(editing ? [{ label: editing.stage, to: `${base}/reviews/${editing.id}` }] : []), { label: editing ? 'Edit' : 'Add' }]}
      />
      <Card>
        <form onSubmit={submit} noValidate>
          <section className="tn-form-section">
            <h3>Meeting</h3>
            <p className="small tn-muted">Which review this is, when and where it takes place.</p>
            <div className="row g-3">
              <div className="col-md-6">
                <Field label="Project" htmlFor="rv-project" error={errors.projectId} className="">
                  <select id="rv-project" className={`form-select ${errors.projectId ? 'is-invalid' : ''}`} value={v.projectId} onChange={(e) => setProject(e.target.value)} disabled={Boolean(editing)}>
                    <option value="">Choose a project…</option>
                    {editableProjects.map((p) => <option key={p.id} value={p.id}>{p.title} · {teamsById[p.teamId]?.name}</option>)}
                  </select>
                </Field>
              </div>
              <div className="col-md-6">
                <Field label="Review number" htmlFor="rv-stage" error={errors.stage} className="">
                  <select id="rv-stage" className={`form-select ${errors.stage ? 'is-invalid' : ''}`} value={v.stage} onChange={(e) => setStage(e.target.value)}>
                    <option value="">Choose…</option>
                    {REVIEW_STAGES.map((s) => <option key={s} value={s} disabled={usedStages.has(s)}>{s}{usedStages.has(s) ? ' (already added)' : ''}</option>)}
                  </select>
                </Field>
              </div>
              <div className="col-6 col-md-3">
                <Field label="Status" htmlFor="rv-status" className="">
                  <select id="rv-status" className="form-select" value={v.status} onChange={(e) => set('status', e.target.value)}>
                    {REVIEW_STATUSES.map((s) => <option key={s}>{s}</option>)}
                  </select>
                </Field>
              </div>
              <div className="col-6 col-md-3">
                <Field label="Date" htmlFor="rv-date" error={errors.date} className="">
                  <input id="rv-date" type="date" className={`form-control ${errors.date ? 'is-invalid' : ''}`} value={v.date} onChange={(e) => set('date', e.target.value)} />
                </Field>
              </div>
              <div className="col-6 col-md-3">
                <Field label="Mode" htmlFor="rv-mode" className="">
                  <select id="rv-mode" className="form-select" value={v.mode} onChange={(e) => set('mode', e.target.value)}>
                    {REVIEW_MODES.map((s) => <option key={s}>{s}</option>)}
                  </select>
                </Field>
              </div>
              <div className="col-6 col-md-3">
                <Field label={v.mode === 'Online' ? 'Meeting link / platform' : 'Venue'} htmlFor="rv-venue" optional className="">
                  <input id="rv-venue" className="form-control" value={v.venue} maxLength={120} onChange={(e) => set('venue', e.target.value)} placeholder={v.mode === 'Online' ? 'Google Meet' : 'Seminar Hall 2'} />
                </Field>
              </div>
            </div>
          </section>

          <section className="tn-form-section">
            <h3>Panel members</h3>
            <p className="small tn-muted">Faculty on the review panel. Panel members with a TaskNest account can view the project’s progress and send suggestions.</p>
            {panelPool.length ? (
              <div className="row g-2 mb-3">
                {panelPool.map((u) => (
                  <div className="col-md-6" key={u.id}>
                    <label className="tn-subtask mb-0" htmlFor={`pm-${u.id}`} style={{ cursor: 'pointer' }}>
                      <input id={`pm-${u.id}`} type="checkbox" className="form-check-input" checked={v.panelIds.includes(u.id)} onChange={() => togglePanel(u.id)} />
                      <Person user={u} meta={u.designation || (u.role === 'panel' ? 'Panel member' : 'Faculty')} />
                    </label>
                  </div>
                ))}
              </div>
            ) : <p className="small tn-faint">No panel accounts yet. The project coordinator can add them.</p>}
            <Field label="Other panel members" htmlFor="rv-external" hint="External examiners or industry experts without an account – one per line." optional className="mb-0">
              <textarea id="rv-external" className="form-control" rows={2} value={v.externalPanel} onChange={(e) => set('externalPanel', e.target.value)} placeholder="Mr. Sanjay Rao (Industry, MapTech)" />
            </Field>
          </section>

          <section className="tn-form-section">
            <h3>Marks</h3>
            <p className="small tn-muted">{canGrade ? 'Marks awarded to each team member in this review. Leave a field empty if not graded yet.' : 'Marks are entered by the faculty guide or the project coordinator.'}</p>
            <div className="row g-3 mb-2">
              <div className="col-6 col-md-3">
                <Field label="Maximum marks" htmlFor="rv-max" error={errors.maxMarks} className="">
                  <input id="rv-max" type="number" min="1" max="100" className={`form-control ${errors.maxMarks ? 'is-invalid' : ''}`} value={v.maxMarks} onChange={(e) => set('maxMarks', e.target.value)} disabled={!canGrade} />
                </Field>
              </div>
            </div>
            {canGrade && team && (
              <div className="row g-2">
                {team.members.map((m) => (
                  <div className="col-md-6" key={m.userId}>
                    <div className="tn-subtask mb-0">
                      <div className="flex-grow-1 min-w-0"><Person user={usersById[m.userId]} meta={m.role} /></div>
                      <div style={{ width: 120 }}>
                        <div className="input-group input-group-sm">
                          <input type="number" min="0" max={v.maxMarks} step="0.5" aria-label={`Marks for ${usersById[m.userId]?.name}`} className={`form-control ${errors[`mark-${m.userId}`] ? 'is-invalid' : ''}`} value={v.marks[m.userId] ?? ''} onChange={(e) => set('marks', { ...v.marks, [m.userId]: e.target.value })} />
                          <span className="input-group-text">/ {v.maxMarks || 0}</span>
                        </div>
                        {errors[`mark-${m.userId}`] && <div className="invalid-feedback d-block small-xs">{errors[`mark-${m.userId}`]}</div>}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {canGrade && !team && <p className="small tn-faint mb-0">Choose a project to enter marks.</p>}
          </section>

          <section className="tn-form-section">
            <h3>Comments and requirement changes</h3>
            <Field label="Panel comments" htmlFor="rv-comments" optional>
              <textarea id="rv-comments" className="form-control" rows={4} maxLength={3000} value={v.comments} onChange={(e) => set('comments', e.target.value)} placeholder="What the panel said about the work, the presentation and the demo." />
            </Field>
            <span className="form-label d-block">Requirement changes</span>
            <p className="small tn-muted mb-2">Changes the panel asked for. The team ticks them off as they are done.</p>
            {v.requirementChanges.map((r, i) => (
              <div className="d-flex gap-2 align-items-center mb-2" key={r.id}>
                <input type="checkbox" className="form-check-input m-0 flex-shrink-0" aria-label="Done" checked={r.done} onChange={(e) => setReq(i, { done: e.target.checked })} />
                <input className="form-control form-control-sm" aria-label={`Requirement change ${i + 1}`} value={r.text} maxLength={300} onChange={(e) => setReq(i, { text: e.target.value })} placeholder="e.g. Add role-based access to the admin dashboard" />
                <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label="Remove requirement change" onClick={() => set('requirementChanges', v.requirementChanges.filter((_, j) => j !== i))}><i className="bi bi-x-lg" /></button>
              </div>
            ))}
            {errors.requirementChanges && <div className="invalid-feedback d-block mb-2">{errors.requirementChanges}</div>}
            <button type="button" className="btn btn-light btn-sm" onClick={() => set('requirementChanges', [...v.requirementChanges, { id: uid('rc'), text: '', done: false }])}><i className="bi bi-plus-lg" /> Add requirement change</button>
          </section>

          <section className="tn-form-section">
            <h3>Summary</h3>
            <Field label="Meeting summary" htmlFor="rv-summary" hint="The outcome of the review in a few sentences. PDFs and other files can be attached after saving." optional className="mb-0">
              <textarea id="rv-summary" className="form-control" rows={4} maxLength={3000} value={v.summary} onChange={(e) => set('summary', e.target.value)} />
            </Field>
          </section>

          <div className="d-flex justify-content-end gap-2 pt-2">
            <button type="button" className="btn btn-light" onClick={() => navigate(editing ? `${base}/reviews/${editing.id}` : `${base}/reviews`)}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={creating || updating}>
              {(creating || updating) && <span className="spinner-border spinner-border-sm" aria-hidden="true" />} {editing ? 'Save changes' : 'Save review'}
            </button>
          </div>
        </form>
      </Card>
    </>
  );
}
