import { useState } from 'react';
import { Modal } from '../common/Modal';
import { Field } from '../common/Field';
import { validateTeam } from '../../utils/validation';
import { useData } from '../../hooks/useData';

export function TeamFormModal({ open, onClose, onSubmit, initial, pending }) {
  const { users, projects } = useData();
  const faculty = users.filter((u) => u.role === 'faculty');
  const [v, setV] = useState({ name: '', description: '', facultyId: '', ...initial });
  const [applyToProjects, setApplyToProjects] = useState(true);
  const activeProjects = initial?.id ? projects.filter((p) => p.teamId === initial.id && p.status !== 'Completed') : [];
  const guideChanged = Boolean(initial?.id && v.facultyId && v.facultyId !== initial.facultyId);
  const [errors, setErrors] = useState({});

  const submit = async (e) => {
    e.preventDefault();
    const errs = validateTeam(v);
    setErrors(errs);
    if (Object.keys(errs).length) return;
    const ok = await onSubmit({ ...v, applyToProjects: guideChanged && applyToProjects });
    if (ok) { setV({ name: '', description: '', facultyId: '' }); onClose(); }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={initial?.id ? 'Edit team' : 'Create team'}
      footer={(
        <>
          <button type="button" className="btn btn-light" onClick={onClose}>Cancel</button>
          <button type="submit" form="team-form" className="btn btn-primary" disabled={pending}>{initial?.id ? 'Save changes' : 'Create team'}</button>
        </>
      )}
    >
      <form id="team-form" onSubmit={submit} noValidate>
        <Field label="Team name" htmlFor="team-name" error={errors.name}>
          <input id="team-name" className={`form-control ${errors.name ? 'is-invalid' : ''}`} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} maxLength={60} placeholder="e.g. Team Orion" />
        </Field>
        <Field label="Default guide" htmlFor="team-faculty" error={errors.facultyId} hint="Pre-selected as the guide of the team’s new projects. Each project can have its own guide.">
          <select id="team-faculty" className={`form-select ${errors.facultyId ? 'is-invalid' : ''}`} value={v.facultyId} onChange={(e) => setV({ ...v, facultyId: e.target.value })}>
            <option value="">Choose a guide</option>
            {faculty.map((f) => <option key={f.id} value={f.id}>{f.name} – {f.department}</option>)}
          </select>
        </Field>
        {guideChanged && activeProjects.length > 0 && (
          <div className="form-check mb-3">
            <input id="team-apply" type="checkbox" className="form-check-input" checked={applyToProjects} onChange={(e) => setApplyToProjects(e.target.checked)} />
            <label className="form-check-label" htmlFor="team-apply">
              Also make them the guide of {activeProjects.length === 1 ? `“${activeProjects[0].title}”` : `the team’s ${activeProjects.length} active projects`}
            </label>
          </div>
        )}
        <Field label="Description" htmlFor="team-desc" optional className="mb-0">
          <textarea id="team-desc" className="form-control" rows={2} value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} maxLength={200} />
        </Field>
      </form>
    </Modal>
  );
}
