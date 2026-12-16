import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { validateLogin } from '../../utils/validation';
import { DEMO_ACCOUNTS } from '../../data/mockData';
import { Field } from '../../components/common/Field';
import { isApiEnabled } from '../../services/api';
import { ROLE_ICONS } from '../../utils/constants';


export default function Login() {
  useDocumentTitle('Sign in');
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [v, setV] = useState({ email: '', password: '', remember: true });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [pending, setPending] = useState(false);

  const doLogin = async (email, password) => {
    setPending(true);
    setFormError('');
    try {
      const user = await login(email, password, v.remember);
      const from = location.state?.from;
      navigate(from && from.startsWith(`/${user.role}`) ? from : `/${user.role}/dashboard`, { replace: true });
    } catch (err) {
      setFormError(err.message);
      setPending(false);
    }
  };

  const submit = (e) => {
    e.preventDefault();
    const errs = validateLogin(v);
    setErrors(errs);
    if (!Object.keys(errs).length) doLogin(v.email, v.password);
  };

  return (
    <>
      <h1>Sign in to TaskNest</h1>
      <p className="tn-muted mb-4">Pick up where your team left off.</p>

      {formError && <div className="tn-callout danger mb-3" role="alert"><i className="bi bi-exclamation-triangle" />{formError}</div>}

      <form onSubmit={submit} noValidate>
        <Field label="Email" htmlFor="email" error={errors.email}>
          <div className="tn-input-icon">
            <i className="bi bi-envelope" aria-hidden="true" />
            <input id="email" type="email" autoComplete="email" className={`form-control ${errors.email ? 'is-invalid' : ''}`} placeholder="name@college.edu" value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} />
          </div>
        </Field>
        <Field label="Password" htmlFor="password" error={errors.password}>
          <div className="tn-input-icon">
            <i className="bi bi-lock" aria-hidden="true" />
            <input id="password" type={showPw ? 'text' : 'password'} autoComplete="current-password" className={`form-control ${errors.password ? 'is-invalid' : ''}`} placeholder="Your password" value={v.password} onChange={(e) => setV({ ...v, password: e.target.value })} style={{ paddingRight: '2.75rem' }} />
            <button type="button" className="btn btn-ghost btn-icon btn-sm tn-input-action" aria-label={showPw ? 'Hide password' : 'Show password'} onClick={() => setShowPw((s) => !s)}>
              <i className={`bi ${showPw ? 'bi-eye-slash' : 'bi-eye'}`} />
            </button>
          </div>
        </Field>
        <div className="d-flex justify-content-between align-items-center mb-3">
          <div className="form-check">
            <input id="remember" type="checkbox" className="form-check-input" checked={v.remember} onChange={(e) => setV({ ...v, remember: e.target.checked })} />
            <label htmlFor="remember" className="form-check-label small">Keep me signed in</label>
          </div>
          <Link to="/forgot-password" className="small fw-semi">Forgot password?</Link>
        </div>
        <button type="submit" className="btn btn-primary btn-lg w-100" disabled={pending}>
          {pending && <span className="spinner-border spinner-border-sm" aria-hidden="true" />} Sign in
        </button>
      </form>

      <p className="text-center small mt-3 mb-0">New to TaskNest? <Link to="/signup" className="fw-semi">Create an account</Link></p>

      {!isApiEnabled && (
        <>
          <div className="tn-divider">Or explore with a demo account</div>
          <div className="tn-demo-accounts">
            {DEMO_ACCOUNTS.map((a) => (
              <button key={a.role} type="button" className="tn-demo-btn" disabled={pending} onClick={() => doLogin(a.email, 'demo123')}>
                <span className="tn-stat-icon tone-primary"><i className={`bi ${ROLE_ICONS[a.role]}`} /></span>
                <span className="flex-grow-1">
                  <span className="d-block fw-semi small">{a.label}</span>
                  <span className="d-block small-xs tn-muted">{a.name} · {a.email}</span>
                </span>
                <i className="bi bi-arrow-right-short fs-5 tn-muted" aria-hidden="true" />
              </button>
            ))}
          </div>
          <p className="small-xs tn-faint mt-3 mb-0"><i className="bi bi-info-circle" /> Demo authentication only – passwords are checked in your browser and are not secure. Every sample account uses the password <code>demo123</code>.</p>
        </>
      )}
    </>
  );
}
