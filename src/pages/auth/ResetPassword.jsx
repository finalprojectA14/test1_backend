import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { authService } from '../../services/authService';
import { Field } from '../../components/common/Field';

/** Opened from the emailed reset link: /reset-password?token=... (live API only). */
export default function ResetPassword() {
  useDocumentTitle('Choose a new password');
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const [pw, setPw] = useState({ next: '', confirm: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [done, setDone] = useState(false);
  const [pending, setPending] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    const errs = {};
    if (pw.next.length < 6 || !/\d/.test(pw.next) || !/[a-zA-Z]/.test(pw.next)) errs.next = 'Use at least 6 characters with letters and numbers.';
    if (pw.confirm !== pw.next) errs.confirm = 'Passwords do not match.';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setPending(true);
    setFormError('');
    try {
      await authService.resetPassword(token, pw.next);
      setDone(true);
    } catch (err) {
      setFormError(err.message);
    } finally {
      setPending(false);
    }
  };

  if (!token) {
    return (
      <div className="text-center">
        <h1 className="h3">Reset link missing</h1>
        <p className="tn-muted">Open the link from your email again, or request a new one.</p>
        <Link to="/forgot-password" className="btn btn-primary mt-2">Request a new link</Link>
      </div>
    );
  }

  if (done) {
    return (
      <div className="text-center">
        <span className="tn-empty-icon tone-done" style={{ background: 'var(--tn-done-bg)', color: 'var(--tn-done)' }}><i className="bi bi-shield-check" /></span>
        <h1 className="h3">Password updated</h1>
        <p className="tn-muted">You can now sign in with your new password.</p>
        <Link to="/login" className="btn btn-primary mt-2">Go to sign in</Link>
      </div>
    );
  }

  return (
    <>
      <Link to="/login" className="small fw-semi d-inline-flex gap-1 mb-4"><i className="bi bi-arrow-left" /> Back to sign in</Link>
      <h1>Choose a new password</h1>
      <p className="tn-muted mb-4">Enter a new password for your TaskNest account.</p>
      {formError && <div className="tn-callout danger mb-3" role="alert"><i className="bi bi-exclamation-triangle" /><div>{formError} <Link to="/forgot-password">Request a new link</Link></div></div>}
      <form onSubmit={submit} noValidate>
        <Field label="New password" htmlFor="rp-new" error={errors.next}>
          <input id="rp-new" type="password" autoComplete="new-password" className={`form-control ${errors.next ? 'is-invalid' : ''}`} value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} />
        </Field>
        <Field label="Confirm new password" htmlFor="rp-confirm" error={errors.confirm}>
          <input id="rp-confirm" type="password" autoComplete="new-password" className={`form-control ${errors.confirm ? 'is-invalid' : ''}`} value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} />
        </Field>
        <button type="submit" className="btn btn-primary btn-lg w-100" disabled={pending}>
          {pending && <span className="spinner-border spinner-border-sm" aria-hidden="true" />} Save new password
        </button>
      </form>
    </>
  );
}
