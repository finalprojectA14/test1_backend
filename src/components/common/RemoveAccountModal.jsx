import { useEffect, useState } from 'react';
import { Modal } from './Modal';
import { useAuth } from '../../hooks/useAuth';
import { useData } from '../../hooks/useData';
import { useToast } from '../../hooks/useToast';
import { authService } from '../../services/authService';

/** Coordinator → People → Remove: permanently delete someone else's account. */
export function RemoveAccountModal({ user, onClose }) {
  const { user: me } = useAuth();
  const { usersById, actions } = useData();
  const toast = useToast();
  const [check, setCheck] = useState(null);
  const [newLeaders, setNewLeaders] = useState({});
  const [typed, setTyped] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    authService.removeCheck(user.id).then((c) => live && setCheck(c)).catch((err) => live && setError(err.message));
    return () => { live = false; };
  }, [user.id]);

  const lead = check?.blockers.filter((b) => b.kind === 'lead') || [];
  const stuck = check?.blockers.filter((b) => b.kind !== 'lead') || [];
  const leadersChosen = lead.every((b) => newLeaders[b.teamId]);
  const matches = check && typed.trim().toLowerCase().split(/\s+/).join(' ') === check.phrase;
  const ready = check && !stuck.length && leadersChosen && matches && password && !busy;

  const submit = async (e) => {
    e.preventDefault();
    if (!ready) return;
    setBusy(true); setError('');
    try {
      await authService.removeAccount(user.id, { password, confirmation: typed, newLeaders }, me.id);
      await actions.refresh();
      toast.success(`${user.name}'s account has been deleted`);
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={() => !busy && onClose()}
      title={`Remove ${user.name}?`}
      footer={check && !stuck.length && (
        <>
          <button type="button" className="btn btn-light" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" form="remove-account-form" className="btn btn-danger" disabled={!ready} data-testid="remove-confirm">
            {busy ? 'Removing…' : 'Remove permanently'}
          </button>
        </>
      )}
    >
      {!check && !error && <p className="tn-muted mb-0">Checking…</p>}
      {stuck.length > 0 && (
        <div className="alert alert-warning mb-0" data-testid="remove-blockers">
          <p className="fw-semibold mb-2">Before {user.name} can be removed:</p>
          <ul className="mb-0 ps-3">{stuck.map((b) => <li key={b.message}>{b.message}</li>)}</ul>
        </div>
      )}
      {check && !stuck.length && (
        <form id="remove-account-form" onSubmit={submit} noValidate>
          <div className="alert alert-danger small">
            {user.name}&rsquo;s account ({user.email}) will be deleted for good: they can&rsquo;t sign in again and it can&rsquo;t be recovered.
            Their team work (tasks, comments, review records) stays with the projects without their name.
            {check.openTasks > 0 && <> They have <strong>{check.openTasks} open task{check.openTasks === 1 ? '' : 's'}</strong>, which will become unassigned.</>}
          </div>
          {lead.map((b) => (
            <div className="mb-3" key={b.teamId}>
              <label htmlFor={`lead-${b.teamId}`} className="form-label small fw-semibold">New leader for {b.name}</label>
              <select id={`lead-${b.teamId}`} className="form-select" value={newLeaders[b.teamId] || ''} onChange={(e) => setNewLeaders({ ...newLeaders, [b.teamId]: e.target.value })} data-testid="new-leader">
                <option value="">Choose a team member…</option>
                {b.members.map((id) => <option key={id} value={id}>{usersById[id]?.name || id}</option>)}
              </select>
            </div>
          ))}
          <label htmlFor="rm-phrase" className="form-label small">To confirm, type <code>{check.phrase}</code></label>
          <input id="rm-phrase" className="form-control mb-3" autoComplete="off" spellCheck="false" value={typed} onChange={(e) => setTyped(e.target.value)} onPaste={(e) => e.preventDefault()} />
          <label htmlFor="rm-password" className="form-label small">Your password (coordinator)</label>
          <input id="rm-password" type="password" className="form-control" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </form>
      )}
      {error && <div className="alert alert-danger small mt-3 mb-0" role="alert">{error}</div>}
    </Modal>
  );
}
