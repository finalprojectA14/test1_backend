import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card } from './Card';
import { Modal } from './Modal';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../hooks/useToast';
import { authService } from '../../services/authService';

/** Profile → Password: permanently delete one's own account, after typing "delete <email>" and the password. */
export function DeleteAccountCard() {
  const { user, logout } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [check, setCheck] = useState(null);
  const [password, setPassword] = useState('');
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const start = async () => {
    setPassword(''); setTyped(''); setError(''); setCheck(null); setOpen(true);
    try {
      setCheck(await authService.deleteCheck(user.id));
    } catch (err) {
      setError(err.message);
    }
  };

  const matches = check && typed.trim().toLowerCase().split(/\s+/).join(' ') === check.phrase;
  const confirm = async (e) => {
    e.preventDefault();
    if (!matches || !password) return;
    setBusy(true); setError('');
    try {
      await authService.deleteAccount(user.id, password, typed);
      setOpen(false);
      logout();
      toast.success('Your account has been deleted.');
      navigate('/login', { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const blocked = check?.blockers?.length > 0;
  return (
    <>
      <Card title="Delete account" subtitle="Permanently remove your account from TaskNest" className="mt-4 border-danger-subtle">
        <p className="small mb-3">
          Your account, profile, notifications and team memberships are deleted and <strong>can&rsquo;t be recovered</strong>.
          Work you did for a team (tasks, comments, review records) stays with the project but no longer shows your name.
        </p>
        <button type="button" className="btn btn-outline-danger btn-sm" onClick={start} data-testid="delete-account">
          <i className="bi bi-trash3" /> Delete my account
        </button>
      </Card>

      <Modal
        open={open}
        onClose={() => !busy && setOpen(false)}
        title="Delete your account?"
        footer={!blocked && check && (
          <>
            <button type="button" className="btn btn-light" onClick={() => setOpen(false)} disabled={busy}>Cancel</button>
            <button type="submit" form="delete-account-form" className="btn btn-danger" disabled={!matches || !password || busy} data-testid="delete-confirm">
              {busy ? 'Deleting…' : 'Delete permanently'}
            </button>
          </>
        )}
      >
        {!check && !error && <p className="tn-muted mb-0">Checking…</p>}
        {blocked && (
          <div className="alert alert-warning mb-0" data-testid="delete-blockers">
            <p className="fw-semibold mb-2">Before you can delete your account:</p>
            <ul className="mb-0 ps-3">{check.blockers.map((b) => <li key={b}>{b}</li>)}</ul>
          </div>
        )}
        {check && !blocked && (
          <form id="delete-account-form" onSubmit={confirm} noValidate>
            <div className="alert alert-danger small">
              This is permanent. You won&rsquo;t be able to sign in again or get this account back.
            </div>
            <label htmlFor="del-phrase" className="form-label small">
              To confirm, type <code>{check.phrase}</code>
            </label>
            <input id="del-phrase" className="form-control mb-3" autoComplete="off" spellCheck="false" value={typed} onChange={(e) => setTyped(e.target.value)} onPaste={(e) => e.preventDefault()} />
            <label htmlFor="del-password" className="form-label small">Your password</label>
            <input id="del-password" type="password" className="form-control" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </form>
        )}
        {error && <div className="alert alert-danger small mt-3 mb-0" role="alert">{error}</div>}
      </Modal>
    </>
  );
}
