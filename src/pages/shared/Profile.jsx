import { useState } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { useData } from '../../hooks/useData';
import { useScope } from '../../hooks/useScope';
import { useToast } from '../../hooks/useToast';
import { authService } from '../../services/authService';
import { validateProfile } from '../../utils/validation';
import { ROLE_LABELS } from '../../utils/constants';
import { formatDate } from '../../utils/helpers';
import { taskStats } from '../../utils/progress';
import { isApiEnabled } from '../../services/api';
import { PageHeader } from '../../components/common/PageHeader';
import { Card } from '../../components/common/Card';
import { Avatar } from '../../components/common/Avatar';
import { Field } from '../../components/common/Field';
import { Tabs } from '../../components/common/Tabs';
import { TrainingConsentCard } from '../../components/ai/TrainingConsentCard';
import { DeleteAccountCard } from '../../components/common/DeleteAccountCard';

export default function Profile() {
  const { user, updateUser } = useAuth();
  const { usersById, actions } = useData();
  const { teams, myTasks, projects } = useScope();
  const toast = useToast();
  const full = usersById[user.id] || user;
  const [tab, setTab] = useState('details');
  const isStudent = user.role === 'student' || user.role === 'leader';
  const [editing, setEditing] = useState(false);
  const [v, setV] = useState(() => ({ name: full.name, email: full.email, phone: full.phone || '', department: full.department || '', rollNo: full.rollNo || '', designation: full.designation || '', bio: full.bio || '', skillsText: (full.skills || []).join(', ') }));
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });
  const [pwErrors, setPwErrors] = useState({});
  const stats = taskStats(myTasks);
  const set = (k, val) => setV((s) => ({ ...s, [k]: val }));

  const save = async (e) => {
    e.preventDefault();
    const errs = validateProfile(v);
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setSaving(true);
    try {
      const { skillsText, ...rest } = v;
      const updated = await authService.updateProfile(user.id, { ...rest, email: v.email.trim().toLowerCase(), skills: skillsText.split(',').map((s) => s.trim()).filter(Boolean) });
      updateUser(updated);
      await actions.refresh();
      toast.success('Profile saved');
      setEditing(false);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const changePassword = async (e) => {
    e.preventDefault();
    const errs = {};
    if (!pw.current) errs.current = 'Enter your current password.';
    if (pw.next.length < 6 || !/\d/.test(pw.next) || !/[a-zA-Z]/.test(pw.next)) errs.next = 'Use at least 6 characters with letters and numbers.';
    if (pw.confirm !== pw.next) errs.confirm = 'Passwords do not match.';
    setPwErrors(errs);
    if (Object.keys(errs).length) return;
    try {
      await authService.changePassword(user.id, pw.current, pw.next);
      toast.success('Password changed');
      setPw({ current: '', next: '', confirm: '' });
    } catch (err) {
      setPwErrors({ current: err.message });
    }
  };

  const isStudentLike = ['student', 'leader'].includes(user.role);

  return (
    <>
      <PageHeader title="Profile" description="Your account details and how teammates see you." />
      <div className="row g-4">
        <div className="col-lg-4">
          <Card className="mb-4">
            <div className="text-center">
              <Avatar user={full} size="xl" />
              <h2 className="h5 mt-3 mb-1">{full.name}</h2>
              <div className="tn-muted small">{full.designation || ROLE_LABELS[full.role]} · {full.department}</div>
              <span className="tn-badge primary mt-2">{ROLE_LABELS[full.role]}</span>
              {full.bio && <p className="small mt-3 mb-0">{full.bio}</p>}
            </div>
            <hr />
            <dl className="tn-dl">
              <dt>Email</dt><dd className="text-break">{full.email}</dd>
              <dt>Phone</dt><dd>{full.phone || '—'}</dd>
              {isStudentLike && <><dt>Roll number</dt><dd>{full.rollNo || '—'}</dd></>}
              <dt>Member since</dt><dd>{formatDate(full.joinedAt)}</dd>
            </dl>
            {full.skills?.length > 0 && <div className="d-flex flex-wrap gap-2 mt-3">{full.skills.map((s) => <span key={s} className="tn-chip">{s}</span>)}</div>}
          </Card>
          <Card title="At a glance">
            <dl className="tn-dl">
              <dt>Teams</dt><dd>{teams.map((t) => t.name).join(', ') || '—'}</dd>
              <dt>Projects</dt><dd>{projects.length}</dd>
              {isStudentLike && <><dt>Tasks assigned</dt><dd>{stats.total}</dd><dt>Completed</dt><dd>{stats.completed} ({stats.progress}%)</dd></>}
            </dl>
          </Card>
        </div>

        <div className="col-lg-8">
          <Tabs tabs={[{ value: 'details', label: 'Personal details', icon: 'bi-person' }, { value: 'security', label: 'Password', icon: 'bi-shield-lock' }, ...(isStudent ? [{ value: 'privacy', label: 'Privacy', icon: 'bi-incognito' }] : [])]} value={tab} onChange={setTab} />
          {tab === 'privacy' && isStudent && <TrainingConsentCard />}
          {tab === 'details' && (
            <Card title="Personal details" actions={!editing && <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => setEditing(true)}><i className="bi bi-pencil" /> Edit profile</button>}>
              <form onSubmit={save} noValidate>
                <fieldset disabled={!editing}>
                  <div className="row g-3">
                    <div className="col-md-6"><Field label="Full name" htmlFor="pr-name" error={errors.name} className=""><input id="pr-name" className={`form-control ${errors.name ? 'is-invalid' : ''}`} value={v.name} onChange={(e) => set('name', e.target.value)} /></Field></div>
                    <div className="col-md-6"><Field label="Email" htmlFor="pr-email" error={errors.email} className=""><input id="pr-email" type="email" className={`form-control ${errors.email ? 'is-invalid' : ''}`} value={v.email} onChange={(e) => set('email', e.target.value)} /></Field></div>
                    <div className="col-md-6"><Field label="Phone" htmlFor="pr-phone" error={errors.phone} optional className=""><input id="pr-phone" className={`form-control ${errors.phone ? 'is-invalid' : ''}`} value={v.phone} onChange={(e) => set('phone', e.target.value)} /></Field></div>
                    <div className="col-md-6"><Field label="Department" htmlFor="pr-dept" className=""><input id="pr-dept" className="form-control" value={v.department} onChange={(e) => set('department', e.target.value)} /></Field></div>
                    {isStudentLike ? (
                      <div className="col-md-6"><Field label="Roll number" htmlFor="pr-roll" optional className=""><input id="pr-roll" className="form-control" value={v.rollNo} onChange={(e) => set('rollNo', e.target.value)} /></Field></div>
                    ) : (
                      <div className="col-md-6"><Field label="Designation" htmlFor="pr-desig" optional className=""><input id="pr-desig" className="form-control" value={v.designation} onChange={(e) => set('designation', e.target.value)} /></Field></div>
                    )}
                    <div className="col-md-6"><Field label="Skills" htmlFor="pr-skills" hint="Separate with commas." optional className=""><input id="pr-skills" className="form-control" value={v.skillsText} onChange={(e) => set('skillsText', e.target.value)} /></Field></div>
                    <div className="col-12"><Field label="Bio" htmlFor="pr-bio" optional className=""><textarea id="pr-bio" className="form-control" rows={3} maxLength={240} value={v.bio} onChange={(e) => set('bio', e.target.value)} /></Field></div>
                  </div>
                </fieldset>
                {editing && (
                  <div className="d-flex gap-2 justify-content-end mt-3">
                    <button type="button" className="btn btn-light" onClick={() => { setEditing(false); setErrors({}); }}>Cancel</button>
                    <button type="submit" className="btn btn-primary" disabled={saving}>{saving && <span className="spinner-border spinner-border-sm" />} Save profile</button>
                  </div>
                )}
              </form>
            </Card>
          )}
          {tab === 'security' && (
            <Card title="Change password" subtitle={isApiEnabled ? 'Use at least 6 characters with letters and numbers.' : 'Demo mode stores passwords in this browser only.'}>
              <form onSubmit={changePassword} noValidate style={{ maxWidth: 420 }}>
                <Field label="Current password" htmlFor="pw-cur" error={pwErrors.current}><input id="pw-cur" type="password" autoComplete="current-password" className={`form-control ${pwErrors.current ? 'is-invalid' : ''}`} value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} /></Field>
                <Field label="New password" htmlFor="pw-new" error={pwErrors.next}><input id="pw-new" type="password" autoComplete="new-password" className={`form-control ${pwErrors.next ? 'is-invalid' : ''}`} value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} /></Field>
                <Field label="Confirm new password" htmlFor="pw-conf" error={pwErrors.confirm}><input id="pw-conf" type="password" autoComplete="new-password" className={`form-control ${pwErrors.confirm ? 'is-invalid' : ''}`} value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} /></Field>
                <button type="submit" className="btn btn-primary">Change password</button>
              </form>
            </Card>
          )}
          {tab === 'security' && <DeleteAccountCard />}
        </div>
      </div>
    </>
  );
}
