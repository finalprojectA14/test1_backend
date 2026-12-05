import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { authService } from '../../services/authService';
import { isEmail } from '../../utils/validation';
import { Field } from '../../components/common/Field';
import { isApiEnabled } from '../../services/api';

export default function ForgotPassword() {
  useDocumentTitle('Reset password');
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [pending, setPending] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!isEmail(email)) { setError('Enter the email address you signed up with.'); return; }
    setError('');
    setPending(true);
    await authService.requestPasswordReset(email);
    setPending(false);
    setSent(true);
  };

  if (sent) {
    return (
      <div className="text-center">
        <span className="tn-empty-icon tone-done" style={{ background: 'var(--tn-done-bg)', color: 'var(--tn-done)' }}><i className="bi bi-envelope-check" /></span>
        <h1 className="h3">Check your inbox</h1>
        <p className="tn-muted">If an account exists for <strong>{email}</strong>, we’ve sent a link to reset your password. The link expires in 30 minutes.</p>
        {!isApiEnabled && <p className="small-xs tn-faint">Demo mode: no email is actually sent. Sample accounts use the password <code>demo123</code>.</p>}
        <div className="d-flex gap-2 justify-content-center mt-3">
          <button type="button" className="btn btn-light" onClick={() => setSent(false)}>Use a different email</button>
          <Link to="/login" className="btn btn-primary">Back to sign in</Link>
        </div>
      </div>
    );
  }

  return (
    <>
      <Link to="/login" className="small fw-semi d-inline-flex gap-1 mb-4"><i className="bi bi-arrow-left" /> Back to sign in</Link>
      <h1>Reset your password</h1>
      <p className="tn-muted mb-4">Enter your account email and we’ll send you a reset link.</p>
      <form onSubmit={submit} noValidate>
        <Field label="Email" htmlFor="fp-email" error={error}>
          <div className="tn-input-icon">
            <i className="bi bi-envelope" aria-hidden="true" />
            <input id="fp-email" type="email" autoComplete="email" className={`form-control ${error ? 'is-invalid' : ''}`} placeholder="name@college.edu" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
        </Field>
        <button type="submit" className="btn btn-primary btn-lg w-100" disabled={pending}>
          {pending && <span className="spinner-border spinner-border-sm" aria-hidden="true" />} Send reset link
        </button>
      </form>
    </>
  );
}
