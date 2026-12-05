import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { validateSignup } from '../../utils/validation';
import { Field } from '../../components/common/Field';
import { isApiEnabled } from '../../services/api';

const ROLES = [
  { value: 'student', label: 'Student', icon: 'bi-person' },
  { value: 'leader', label: 'Team Leader', icon: 'bi-star' },
  { value: 'faculty', label: 'Faculty', icon: 'bi-mortarboard' },
];
// With a real backend, faculty accounts are created by an administrator (backend/app/scripts/create_user.py).
const SIGNUP_ROLES = isApiEnabled ? ROLES.filter((r) => r.value !== 'faculty') : ROLES;

const strength = (pw = '') => {
  let s = 0;
  if (pw.length >= 6) s += 1;
  if (pw.length >= 10) s += 1;
  if (/\d/.test(pw) && /[a-zA-Z]/.test(pw)) s += 1;
  if (/[^a-zA-Z0-9]/.test(pw)) s += 1;
  return s;
};
const STRENGTH_LABEL = ['Too short', 'Weak', 'Fair', 'Good', 'Strong'];
const STRENGTH_COLOR = ['var(--tn-line)', 'var(--tn-overdue)', 'var(--tn-blocked)', 'var(--tn-progress)', 'var(--tn-done)'];

export default function Signup() {
  useDocumentTitle('Create account');
  const { register } = useAuth();
  const navigate = useNavigate();
  const [v, setV] = useState({ name: '', email: '', role: 'student', department: '', rollNo: '', password: '', confirm: '', agree: false });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [pending, setPending] = useState(false);
  const set = (k, val) => setV((s) => ({ ...s, [k]: val }));
  const st = strength(v.password);

  const submit = async (e) => {
    e.preventDefault();
    const errs = validateSignup(v);
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setPending(true);
    setFormError('');
    try {
      const user = await register(v);
      navigate(`/${user.role}/dashboard`, { replace: true });
    } catch (err) {
      setFormError(err.message);
      setPending(false);
    }
  };

  return (
    <>
      <h1>Create your account</h1>
      <p className="tn-muted mb-4">Join your team’s workspace in under a minute.</p>
      {formError && <div className="tn-callout danger mb-3" role="alert"><i className="bi bi-exclamation-triangle" />{formError}</div>}
      <form onSubmit={submit} noValidate>
        <div className="mb-3">
          <span className="form-label d-block">I am a</span>
          <div className="tn-role-options" role="radiogroup" aria-label="Role">
            {SIGNUP_ROLES.map((r) => (
              <button key={r.value} type="button" role="radio" aria-checked={v.role === r.value} className={`tn-role-option ${v.role === r.value ? 'active' : ''}`} onClick={() => set('role', r.value)}>
                <i className={`bi ${r.icon}`} aria-hidden="true" />{r.label}
              </button>
            ))}
          </div>
          {errors.role && <div className="invalid-feedback d-block">{errors.role}</div>}
          {isApiEnabled && <div className="form-text">Faculty accounts are created by your institution's administrator.</div>}
        </div>
        <Field label="Full name" htmlFor="su-name" error={errors.name}>
          <input id="su-name" autoComplete="name" className={`form-control ${errors.name ? 'is-invalid' : ''}`} value={v.name} onChange={(e) => set('name', e.target.value)} />
        </Field>
        <Field label="College email" htmlFor="su-email" error={errors.email}>
          <input id="su-email" type="email" autoComplete="email" className={`form-control ${errors.email ? 'is-invalid' : ''}`} placeholder="name@college.edu" value={v.email} onChange={(e) => set('email', e.target.value)} />
        </Field>
        <div className="row g-3 mb-3">
          <div className="col-sm-6">
            <Field label="Department" htmlFor="su-dept" error={errors.department} className="">
              <input id="su-dept" className={`form-control ${errors.department ? 'is-invalid' : ''}`} placeholder="Computer Science" value={v.department} onChange={(e) => set('department', e.target.value)} />
            </Field>
          </div>
          <div className="col-sm-6">
            <Field label={v.role === 'faculty' ? 'Employee ID' : 'Roll number'} htmlFor="su-roll" optional className="">
              <input id="su-roll" className="form-control" value={v.rollNo} onChange={(e) => set('rollNo', e.target.value)} />
            </Field>
          </div>
        </div>
        <Field label="Password" htmlFor="su-pw" error={errors.password}>
          <input id="su-pw" type="password" autoComplete="new-password" className={`form-control ${errors.password ? 'is-invalid' : ''}`} value={v.password} onChange={(e) => set('password', e.target.value)} />
          {v.password && (
            <>
              <div className="tn-strength" aria-hidden="true">{[1, 2, 3, 4].map((i) => <span key={i} style={{ background: i <= st ? STRENGTH_COLOR[st] : undefined }} />)}</div>
              <div className="form-text">Password strength: {STRENGTH_LABEL[st]}</div>
            </>
          )}
        </Field>
        <Field label="Confirm password" htmlFor="su-confirm" error={errors.confirm}>
          <input id="su-confirm" type="password" autoComplete="new-password" className={`form-control ${errors.confirm ? 'is-invalid' : ''}`} value={v.confirm} onChange={(e) => set('confirm', e.target.value)} />
        </Field>
        <div className="form-check mb-3">
          <input id="su-agree" type="checkbox" className={`form-check-input ${errors.agree ? 'is-invalid' : ''}`} checked={v.agree} onChange={(e) => set('agree', e.target.checked)} />
          <label htmlFor="su-agree" className="form-check-label small">I agree to the TaskNest terms and the college’s academic integrity policy.</label>
          {errors.agree && <div className="invalid-feedback d-block">{errors.agree}</div>}
        </div>
        <button type="submit" className="btn btn-primary btn-lg w-100" disabled={pending}>
          {pending && <span className="spinner-border spinner-border-sm" aria-hidden="true" />} Create account
        </button>
      </form>
      <p className="text-center small mt-3 mb-0">Already have an account? <Link to="/login" className="fw-semi">Sign in</Link></p>
    </>
  );
}
