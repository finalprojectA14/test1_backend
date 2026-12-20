import { useState } from 'react';
import { useData } from '../../hooks/useData';
import { useAsyncAction } from '../../hooks/useAsyncAction';
import { Modal } from '../common/Modal';
import { Field } from '../common/Field';
import { Person } from '../common/Avatar';
import { projectGuideId } from '../../utils/guides';

/** Team leader / coordinator: choose the faculty guide of one project. Pass a stable onClose (useCallback). */
export function ChangeGuideModal({ project, team, onClose }) {
  const { users, usersById, actions } = useData();
  const current = projectGuideId(project, team);
  const [guideId, setGuideId] = useState(current || '');
  const [error, setError] = useState('');
  const [save, saving] = useAsyncAction(actions.setProjectGuide, 'Project guide updated');
  const guides = users.filter((u) => u.role === 'faculty');

  const submit = async (e) => {
    e.preventDefault();
    if (!guideId) { setError('Choose a faculty guide.'); return; }
    if (guideId === current) { onClose(); return; }
    const ok = await save(project.id, guideId);
    if (ok) onClose();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Project guide"
      footer={(
        <>
          <button type="button" className="btn btn-light" onClick={onClose}>Cancel</button>
          <button type="submit" form="guide-form" className="btn btn-primary" disabled={saving}>{saving && <span className="spinner-border spinner-border-sm" aria-hidden="true" />} Save</button>
        </>
      )}
    >
      <form id="guide-form" onSubmit={submit} noValidate>
        <p className="small tn-muted">
          The guide monitors “{project.title}”, reviews evidence, grades its reviews and writes the final summary.
          {current && <> The current guide is <strong>{usersById[current]?.name}</strong>.</>}
        </p>
        <Field label="Faculty guide" htmlFor="cg-guide" error={error}>
          <select id="cg-guide" className={`form-select ${error ? 'is-invalid' : ''}`} value={guideId} onChange={(e) => { setGuideId(e.target.value); setError(''); }}>
            <option value="">Choose a guide…</option>
            {guides.map((u) => <option key={u.id} value={u.id}>{u.name}{u.designation ? ` · ${u.designation}` : ''}{u.id === team?.facultyId ? ' (team default)' : ''}</option>)}
          </select>
        </Field>
        {guideId && usersById[guideId] && <div className="tn-subtask mb-0"><Person user={usersById[guideId]} meta={usersById[guideId].department} /></div>}
        <p className="small-xs tn-faint mt-3 mb-0">The new guide, the previous guide and the team leader are notified.</p>
      </form>
    </Modal>
  );
}
