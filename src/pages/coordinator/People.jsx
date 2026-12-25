import { useCallback, useState } from 'react';
import { useData } from '../../hooks/useData';
import { useAsyncAction } from '../../hooks/useAsyncAction';
import { PageHeader } from '../../components/common/PageHeader';
import { Card } from '../../components/common/Card';
import { Person } from '../../components/common/Avatar';
import { Modal } from '../../components/common/Modal';
import { Field } from '../../components/common/Field';
import { Segmented } from '../../components/common/Tabs';
import { projectGuideId } from '../../utils/guides';
import { isEmail } from '../../utils/validation';
import { TempPasswordField } from '../../components/common/TempPasswordField';
import { makeTempPassword, isValidTempPassword } from '../../utils/tempPassword';

/** Coordinator: faculty guides and review panel members (/coordinator/people). */
export default function People() {
  const { users, teams, projects, teamsById } = useData();
  const [role, setRole] = useState('panel');
  const [adding, setAdding] = useState(false);
  const [resetting, setResetting] = useState(null);
  const close = useCallback(() => setAdding(false), []);
  const list = users.filter((u) => u.role === role);
  // Guides: the projects they guide. Panel members: the teams whose panel they sit on.
  const assignedTo = (u) => (role === 'faculty'
    ? projects.filter((p) => projectGuideId(p, teamsById[p.teamId]) === u.id).map((p) => p.title)
    : teams.filter((t) => (t.panelIds || []).includes(u.id)).map((t) => t.name));

  return (
    <>
      <PageHeader title="Guides & Panel" description="Faculty guides and the review panel members you can assign to teams." actions={<button type="button" className="btn btn-primary" onClick={() => setAdding(true)}><i className="bi bi-person-plus" /> Add account</button>} />
      <div className="mb-3">
        <Segmented label="Show" value={role} onChange={setRole} options={[
          { value: 'panel', label: 'Panel members', count: users.filter((u) => u.role === 'panel').length },
          { value: 'faculty', label: 'Faculty guides', count: users.filter((u) => u.role === 'faculty').length },
        ]} />
      </div>
      <Card flush>
        <div className="table-responsive">
          <table className="table tn-table tn-table-stack mb-0">
            <thead><tr><th>Name</th><th>Email</th><th>Department</th><th>{role === 'faculty' ? 'Guides projects' : 'On panel for'}</th><th className="text-end"><span className="visually-hidden">Actions</span></th></tr></thead>
            <tbody>
              {list.map((u) => {
                const ts = assignedTo(u);
                return (
                  <tr key={u.id}>
                    <td data-label="Name"><Person user={u} meta={u.designation} /></td>
                    <td data-label="Email" className="small">{u.email}</td>
                    <td data-label="Department" className="small">{u.department || '—'}</td>
                    <td data-label={role === 'faculty' ? 'Guides projects' : 'On panel for'} className="small">{ts.length ? ts.join(', ') : <span className="tn-faint">{role === 'faculty' ? 'No projects' : 'No teams'}</span>}</td>
                    <td className="text-end"><button type="button" className="btn btn-light btn-sm" onClick={() => setResetting(u)} aria-label={`Reset password for ${u.name}`}><i className="bi bi-key" /> Reset password</button></td>
                  </tr>
                );
              })}
              {!list.length && <tr><td colSpan={5} className="small tn-muted">No accounts yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </Card>
      {adding && <AddStaffModal onClose={close} defaultRole={role} />}
      {resetting && <ResetPasswordModal user={resetting} onClose={() => setResetting(null)} />}
    </>
  );
}

function AddStaffModal({ onClose, defaultRole }) {
  const { actions } = useData();
  const [v, setV] = useState(() => ({ role: defaultRole, name: '', email: '', password: makeTempPassword(), department: '', designation: '' }));
  const [errors, setErrors] = useState({});
  const [create, pending] = useAsyncAction(actions.createStaff, (u) => `Account created for ${u.name}. Share the temporary password with them.`);
  const set = (k, val) => setV((s) => ({ ...s, [k]: val }));

  const submit = async (e) => {
    e.preventDefault();
    const errs = {};
    if (v.name.trim().length < 3) errs.name = 'Enter the full name.';
    if (!isEmail(v.email)) errs.email = 'Enter a valid email address.';
    if (!isValidTempPassword(v.password)) errs.password = 'Use at least 6 characters with letters and numbers.';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    const ok = await create({ ...v, password: v.password.trim() });
    if (ok) onClose();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Add a guide or panel member"
      footer={(
        <>
          <button type="button" className="btn btn-light" onClick={onClose}>Cancel</button>
          <button type="submit" form="staff-add-form" className="btn btn-primary" disabled={pending}>{pending && <span className="spinner-border spinner-border-sm" aria-hidden="true" />} Create account</button>
        </>
      )}
    >
      <form id="staff-add-form" onSubmit={submit} noValidate>
        <Field label="Role" htmlFor="sa-role">
          <select id="sa-role" className="form-select" value={v.role} onChange={(e) => set('role', e.target.value)}>
            <option value="panel">Review panel member</option>
            <option value="faculty">Faculty guide</option>
          </select>
        </Field>
        <Field label="Full name" htmlFor="sa-name" error={errors.name}>
          <input id="sa-name" className={`form-control ${errors.name ? 'is-invalid' : ''}`} value={v.name} onChange={(e) => set('name', e.target.value)} placeholder="Dr. Firstname Lastname" />
        </Field>
        <Field label="Email" htmlFor="sa-email" error={errors.email}>
          <input id="sa-email" type="email" className={`form-control ${errors.email ? 'is-invalid' : ''}`} value={v.email} onChange={(e) => set('email', e.target.value)} placeholder="name@college.edu" />
        </Field>
        <TempPasswordField id="sa-password" value={v.password} error={errors.password} hint="Share it with them privately. They can change it under Profile → Change password." onChange={(p) => { setErrors((x) => ({ ...x, password: undefined })); set('password', p); }} />
        <div className="row g-3">
          <div className="col-md-6"><Field label="Department" htmlFor="sa-dept" optional className=""><input id="sa-dept" className="form-control" value={v.department} onChange={(e) => set('department', e.target.value)} /></Field></div>
          <div className="col-md-6"><Field label="Designation" htmlFor="sa-desig" optional className=""><input id="sa-desig" className="form-control" value={v.designation} onChange={(e) => set('designation', e.target.value)} placeholder="Associate Professor" /></Field></div>
        </div>
        <p className="small-xs tn-faint mt-3 mb-0"><i className="bi bi-info-circle" /> They sign in with this email and the temporary password. Copy the password before you create the account – it isn't shown again.</p>
      </form>
    </Modal>
  );
}

/** Coordinator: give a guide or panel member a new temporary password (for accounts made before temporary passwords, or a forgotten one). */
function ResetPasswordModal({ user, onClose }) {
  const { actions } = useData();
  const [password, setPassword] = useState(() => makeTempPassword());
  const [error, setError] = useState('');
  const [reset, pending] = useAsyncAction(actions.resetStaffPassword, `New temporary password set for ${user.name}. Share it with them.`);

  const submit = async (e) => {
    e.preventDefault();
    if (!isValidTempPassword(password)) { setError('Use at least 6 characters with letters and numbers.'); return; }
    const ok = await reset(user.id, password.trim());
    if (ok) onClose();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={`Reset password · ${user.name}`}
      footer={(
        <>
          <button type="button" className="btn btn-light" onClick={onClose}>Cancel</button>
          <button type="submit" form="staff-reset-form" className="btn btn-primary" disabled={pending}>{pending && <span className="spinner-border spinner-border-sm" aria-hidden="true" />} Set password</button>
        </>
      )}
    >
      <form id="staff-reset-form" onSubmit={submit} noValidate>
        <p className="small tn-muted">Their current password stops working. They sign in as <strong>{user.email}</strong> with the new temporary password and can change it under Profile → Change password.</p>
        <TempPasswordField id="sr-password" value={password} error={error} hint="Share it with them privately." onChange={(p) => { setError(''); setPassword(p); }} />
        <p className="small-xs tn-faint mb-0"><i className="bi bi-info-circle" /> Copy the password before you save – it isn’t shown again.</p>
      </form>
    </Modal>
  );
}
