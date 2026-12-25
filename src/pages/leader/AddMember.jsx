import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useData } from '../../hooks/useData';
import { useScope } from '../../hooks/useScope';
import { useAsyncAction } from '../../hooks/useAsyncAction';
import { PageHeader } from '../../components/common/PageHeader';
import { Card } from '../../components/common/Card';
import { Field } from '../../components/common/Field';
import { Segmented } from '../../components/common/Tabs';
import { Person } from '../../components/common/Avatar';
import { EmptyState } from '../../components/common/EmptyState';
import { MEMBER_ROLES } from '../../utils/constants';
import { validateMember } from '../../utils/validation';
import { TempPasswordField } from '../../components/common/TempPasswordField';
import { makeTempPassword, isValidTempPassword } from '../../utils/tempPassword';

export default function AddMember() {
  const { users, actions } = useData();
  const { teams } = useScope();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [v, setV] = useState(() => ({ teamId: params.get('team') || teams[0]?.id || '', mode: 'existing', userId: '', name: '', email: '', department: '', password: makeTempPassword(), role: 'Frontend Developer' }));
  const [q, setQ] = useState('');
  const [errors, setErrors] = useState({});
  const [add, pending] = useAsyncAction(actions.addMember, (_t, _id, p) => (p.mode === 'new' ? `Account created for ${p.name}. Share the temporary password with them.` : 'Member added to the team'));
  const set = (k, val) => setV((s) => ({ ...s, [k]: val }));
  const team = teams.find((t) => t.id === v.teamId);

  const candidates = useMemo(() => {
    const inTeam = new Set(team?.members.map((m) => m.userId));
    const term = q.trim().toLowerCase();
    return users.filter((u) => u.role === 'student' && !inTeam.has(u.id) && (!term || `${u.name} ${u.email} ${u.department} ${(u.skills || []).join(' ')}`.toLowerCase().includes(term)));
  }, [users, team, q]);

  if (!teams.length) {
    return <><PageHeader title="Add Member" /><Card><EmptyState icon="bi-people" title="Create a team first" action={<Link to="/leader/team" className="btn btn-primary btn-sm">Team Management</Link>} /></Card></>;
  }

  const submit = async (e) => {
    e.preventDefault();
    const errs = validateMember(v, users.map((u) => u.email.toLowerCase()));
    if (v.mode === 'new' && !isValidTempPassword(v.password)) errs.password = 'Use at least 6 characters with letters and numbers.';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    // Send only the fields for the chosen mode (the unused ones are empty strings).
    const payload = v.mode === 'existing'
      ? { mode: 'existing', userId: v.userId, role: v.role }
      : { mode: 'new', name: v.name.trim(), email: v.email.trim(), department: v.department.trim(), password: v.password.trim(), role: v.role };
    const ok = await add(v.teamId, payload);
    if (ok) navigate(`/leader/team?team=${v.teamId}`);
  };

  return (
    <>
      <PageHeader title="Add Member" description="Add a student to your team and give them a role." crumbs={[{ label: 'Team Management', to: '/leader/team' }, { label: 'Add member' }]} />
      <div className="row g-4">
        <div className="col-xl-8">
          <Card>
            <form onSubmit={submit} noValidate>
              <div className="row g-3 mb-3">
                <div className="col-md-6">
                  <Field label="Team" htmlFor="am-team" className="">
                    <select id="am-team" className="form-select" value={v.teamId} onChange={(e) => { set('teamId', e.target.value); set('userId', ''); }}>
                      {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </select>
                  </Field>
                </div>
                <div className="col-md-6">
                  <Field label="Role in team" htmlFor="am-role" error={errors.role} className="">
                    <select id="am-role" className={`form-select ${errors.role ? 'is-invalid' : ''}`} value={v.role} onChange={(e) => set('role', e.target.value)}>
                      {MEMBER_ROLES.filter((r) => r !== 'Team Leader').map((r) => <option key={r}>{r}</option>)}
                    </select>
                  </Field>
                </div>
              </div>

              <div className="mb-3">
                <Segmented label="How to add" value={v.mode} onChange={(m) => { set('mode', m); setErrors({}); }} options={[{ value: 'existing', label: 'Existing student', icon: 'bi-search' }, { value: 'new', label: 'Invite new student', icon: 'bi-envelope-plus' }]} />
              </div>

              {v.mode === 'existing' ? (
                <>
                  <div className="tn-input-icon mb-2">
                    <i className="bi bi-search" aria-hidden="true" />
                    <input type="search" className="form-control" placeholder="Search by name, email, department or skill" aria-label="Search students" value={q} onChange={(e) => setQ(e.target.value)} />
                  </div>
                  {errors.userId && <div className="invalid-feedback d-block mb-2">{errors.userId}</div>}
                  <div className="row g-2" role="radiogroup" aria-label="Students" style={{ maxHeight: 380, overflowY: 'auto' }}>
                    {candidates.map((u) => (
                      <div className="col-md-6" key={u.id}>
                        <label className={`tn-subtask mb-0 h-100 ${v.userId === u.id ? 'border-primary' : ''}`} style={{ cursor: 'pointer', background: v.userId === u.id ? 'var(--tn-primary-soft)' : undefined }}>
                          <input type="radio" className="form-check-input" name="student" checked={v.userId === u.id} onChange={() => set('userId', u.id)} />
                          <span className="flex-grow-1 min-w-0">
                            <Person user={u} meta={`${u.department}${u.skills?.length ? ` · ${u.skills.slice(0, 2).join(', ')}` : ''}`} />
                          </span>
                        </label>
                      </div>
                    ))}
                    {candidates.length === 0 && <p className="small tn-muted">No students found. Try another search, or invite a new student.</p>}
                  </div>
                </>
              ) : (
                <div className="row g-3">
                  <div className="col-md-6"><Field label="Full name" htmlFor="am-name" error={errors.name} className=""><input id="am-name" className={`form-control ${errors.name ? 'is-invalid' : ''}`} value={v.name} onChange={(e) => set('name', e.target.value)} /></Field></div>
                  <div className="col-md-6"><Field label="College email" htmlFor="am-email" error={errors.email} className=""><input id="am-email" type="email" className={`form-control ${errors.email ? 'is-invalid' : ''}`} value={v.email} onChange={(e) => set('email', e.target.value)} /></Field></div>
                  <div className="col-md-6"><Field label="Department" htmlFor="am-dept" optional className=""><input id="am-dept" className="form-control" value={v.department} onChange={(e) => set('department', e.target.value)} /></Field></div>
                  <div className="col-md-6"><TempPasswordField id="am-password" value={v.password} error={errors.password} hint="Share it with the student privately." className="" onChange={(p) => { setErrors((x) => ({ ...x, password: undefined })); set('password', p); }} /></div>
                  <div className="col-12"><div className="tn-callout info"><i className="bi bi-info-circle" /><div>An account is created for the student. They sign in with this email and the temporary password, and can change it under <strong>Profile → Change password</strong>. Copy the password before you add them – it isn’t shown again.</div></div></div>
                </div>
              )}

              <div className="d-flex gap-2 justify-content-end mt-4">
                <Link to="/leader/team" className="btn btn-light">Cancel</Link>
                <button type="submit" className="btn btn-primary" disabled={pending}>{pending && <span className="spinner-border spinner-border-sm" />} Add to {team?.name}</button>
              </div>
            </form>
          </Card>
        </div>
        <div className="col-xl-4">
          <Card title={`Current members · ${team?.members.length || 0}`} flush>
            <ul className="tn-list">
              {team?.members.map((m) => <li key={m.userId} className="tn-list-item"><Person user={users.find((u) => u.id === m.userId)} meta={m.role} /></li>)}
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}
