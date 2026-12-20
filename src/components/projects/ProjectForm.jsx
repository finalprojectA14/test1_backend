import { useState } from 'react';
import { PROJECT_CATEGORIES, PROJECT_STATUSES } from '../../utils/constants';
import { validateProject } from '../../utils/validation';
import { daysFromNow } from '../../utils/helpers';
import { useData } from '../../hooks/useData';
import { Field } from '../common/Field';

export function ProjectForm({ initial, teams, onSubmit, onCancel, submitLabel = 'Create project', pending }) {
  const { users, usersById } = useData();
  const guides = users.filter((u) => u.role === 'faculty');
  const [v, setV] = useState(() => ({
    title: '',
    description: '',
    teamId: teams[0]?.id || '',
    category: '',
    status: 'Active',
    startDate: daysFromNow(0),
    endDate: daysFromNow(90),
    techStackText: (initial?.techStack || []).join(', '),
    objectivesText: (initial?.objectives || []).join('\n'),
    ...initial,
    guideId: initial?.guideId || teams.find((t) => t.id === (initial?.teamId || teams[0]?.id))?.facultyId || '',
  }));
  const [errors, setErrors] = useState({});
  const set = (k, val) => setV((s) => ({ ...s, [k]: val }));
  const team = teams.find((t) => t.id === v.teamId);
  // Picking another team pre-selects that team's default guide, unless a guide was already chosen by hand.
  const [guideTouched, setGuideTouched] = useState(Boolean(initial?.guideId));
  const chooseTeam = (teamId) => setV((s) => ({ ...s, teamId, guideId: guideTouched ? s.guideId : (teams.find((t) => t.id === teamId)?.facultyId || '') }));

  const submit = (e) => {
    e.preventDefault();
    const errs = validateProject(v);
    setErrors(errs);
    if (Object.keys(errs).length) {
      document.getElementById(`pf-${Object.keys(errs)[0]}`)?.focus();
      return;
    }
    const { techStackText, objectivesText, ...rest } = v;
    onSubmit({
      ...rest,
      title: v.title.trim(),
      description: v.description.trim(),
      techStack: techStackText.split(',').map((s) => s.trim()).filter(Boolean),
      objectives: objectivesText.split('\n').map((s) => s.trim()).filter(Boolean),
    });
  };

  return (
    <form onSubmit={submit} noValidate>
      <div className="tn-form-section">
        <h3>About the project</h3>
        <p className="small tn-muted">The title and summary your team and guide will see.</p>
        <Field label="Project title" htmlFor="pf-title" error={errors.title}>
          <input id="pf-title" className={`form-control ${errors.title ? 'is-invalid' : ''}`} value={v.title} onChange={(e) => set('title', e.target.value)} maxLength={100} placeholder="e.g. Smart Attendance System" />
        </Field>
        <Field label="Description" htmlFor="pf-description" error={errors.description} hint={`${v.description.length}/600 characters`}>
          <textarea id="pf-description" className={`form-control ${errors.description ? 'is-invalid' : ''}`} rows={4} value={v.description} onChange={(e) => set('description', e.target.value)} maxLength={600} placeholder="What problem does it solve, and for whom?" />
        </Field>
        <div className="row g-3">
          <div className="col-md-6">
            <Field label="Category" htmlFor="pf-category" error={errors.category} className="">
              <select id="pf-category" className={`form-select ${errors.category ? 'is-invalid' : ''}`} value={v.category} onChange={(e) => set('category', e.target.value)}>
                <option value="">Choose a category</option>
                {PROJECT_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
              </select>
            </Field>
          </div>
          <div className="col-md-6">
            <Field label="Status" htmlFor="pf-status" className="">
              <select id="pf-status" className="form-select" value={v.status} onChange={(e) => set('status', e.target.value)}>
                {PROJECT_STATUSES.map((s) => <option key={s}>{s}</option>)}
              </select>
            </Field>
          </div>
        </div>
      </div>

      <div className="tn-form-section">
        <h3>Team, guide & timeline</h3>
        <p className="small tn-muted">The team doing the work, the faculty member guiding it and the submission window.</p>
        <div className="row g-3">
          <div className="col-md-6">
            <Field label="Team" htmlFor="pf-teamId" error={errors.teamId} hint={team ? `${team.members.length} members · Default guide: ${usersById[team.facultyId]?.name || '—'}` : ''} className="">
              <select id="pf-teamId" className={`form-select ${errors.teamId ? 'is-invalid' : ''}`} value={v.teamId} onChange={(e) => chooseTeam(e.target.value)}>
                <option value="">Choose a team</option>
                {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </Field>
          </div>
          <div className="col-md-6">
            <Field label="Project guide" htmlFor="pf-guideId" error={errors.guideId} hint="The faculty member who guides and grades this project." className="">
              <select id="pf-guideId" className={`form-select ${errors.guideId ? 'is-invalid' : ''}`} value={v.guideId} onChange={(e) => { setGuideTouched(true); set('guideId', e.target.value); }}>
                <option value="">Choose a guide</option>
                {guides.map((u) => <option key={u.id} value={u.id}>{u.name}{u.designation ? ` · ${u.designation}` : ''}{team && u.id === team.facultyId ? ' (team default)' : ''}</option>)}
              </select>
            </Field>
          </div>
          <div className="col-6">
            <Field label="Start date" htmlFor="pf-startDate" error={errors.startDate} className="">
              <input id="pf-startDate" type="date" className={`form-control ${errors.startDate ? 'is-invalid' : ''}`} value={v.startDate} onChange={(e) => set('startDate', e.target.value)} />
            </Field>
          </div>
          <div className="col-6">
            <Field label="Submission date" htmlFor="pf-endDate" error={errors.endDate} className="">
              <input id="pf-endDate" type="date" className={`form-control ${errors.endDate ? 'is-invalid' : ''}`} value={v.endDate} onChange={(e) => set('endDate', e.target.value)} />
            </Field>
          </div>
        </div>
      </div>

      <div className="tn-form-section">
        <h3>Scope</h3>
        <p className="small tn-muted">Objectives and technologies help your guide review progress.</p>
        <div className="row g-3">
          <div className="col-md-6">
            <Field label="Objectives" htmlFor="pf-objectives" hint="One objective per line." optional className="">
              <textarea id="pf-objectives" className="form-control" rows={4} value={v.objectivesText} onChange={(e) => set('objectivesText', e.target.value)} placeholder={'Mark attendance with QR codes\nWeekly attendance reports'} />
            </Field>
          </div>
          <div className="col-md-6">
            <Field label="Technology stack" htmlFor="pf-tech" hint="Separate with commas." optional className="">
              <input id="pf-tech" className="form-control" value={v.techStackText} onChange={(e) => set('techStackText', e.target.value)} placeholder="React, Node.js, MongoDB" />
            </Field>
          </div>
        </div>
      </div>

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
