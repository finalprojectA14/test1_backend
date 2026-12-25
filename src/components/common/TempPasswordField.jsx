import { useState } from 'react';
import { Field } from './Field';
import { makeTempPassword } from '../../utils/tempPassword';

/** Temporary password input with show/hide, generate and copy buttons. */
export function TempPasswordField({ id, value, onChange, error, hint, className }) {
  const [show, setShow] = useState(true);
  const [copied, setCopied] = useState(false);
  const change = (next) => { setCopied(false); onChange(next); };
  return (
    <Field label="Temporary password" htmlFor={id} error={error} hint={hint} className={className}>
      <div className="input-group">
        <input id={id} type={show ? 'text' : 'password'} autoComplete="new-password" className={`form-control font-monospace ${error ? 'is-invalid' : ''}`} value={value} onChange={(e) => change(e.target.value)} />
        <button type="button" className="btn btn-outline-secondary" onClick={() => setShow((x) => !x)} aria-label={show ? 'Hide password' : 'Show password'} title={show ? 'Hide' : 'Show'}><i className={`bi ${show ? 'bi-eye-slash' : 'bi-eye'}`} /></button>
        <button type="button" className="btn btn-outline-secondary" onClick={() => change(makeTempPassword())} aria-label="Generate a new password" title="Generate new"><i className="bi bi-arrow-repeat" /></button>
        <button type="button" className="btn btn-outline-secondary" onClick={() => navigator.clipboard?.writeText(value).then(() => setCopied(true), () => {})} aria-label="Copy password" title="Copy"><i className={`bi ${copied ? 'bi-check2' : 'bi-clipboard'}`} /></button>
      </div>
    </Field>
  );
}
