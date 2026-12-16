import { useRef, useState } from 'react';
import { useData } from '../../hooks/useData';
import { useAsyncAction } from '../../hooks/useAsyncAction';
import { formatBytes, formatDateTime } from '../../utils/helpers';
import { MAX_EVIDENCE_MB } from '../../utils/constants';
import { Modal } from '../common/Modal';
import { Field } from '../common/Field';
import { ReviewBadge } from '../common/Badges';
import { isApiEnabled } from '../../services/api';
import { taskService } from '../../services/taskService';
import { useToast } from '../../hooks/useToast';

export const fileIcon = (type = '', name = '') => {
  if (type.startsWith('image/')) return 'bi-file-earmark-image';
  if (type.startsWith('video/')) return 'bi-file-earmark-play';
  if (type.includes('pdf')) return 'bi-file-earmark-pdf';
  if (type.includes('sheet') || type.includes('excel') || name.endsWith('.csv')) return 'bi-file-earmark-spreadsheet';
  if (type === 'text/uri-list') return 'bi-link-45deg';
  return 'bi-file-earmark-text';
};

export function EvidenceSection({ task, canUpload, canReview, canRemove }) {
  const { usersById, actions } = useData();
  const [uploadOpen, setUploadOpen] = useState(false);
  const [reviewing, setReviewing] = useState(null);

  return (
    <div>
      {task.evidence.length === 0 && (
        <p className="small tn-muted">No evidence submitted yet{canUpload ? '. Upload a screenshot, document, demo video or link that shows the work.' : '.'}</p>
      )}
      {task.evidence.map((ev) => (
        <div key={ev.id} className="tn-evidence">
          <span className="tn-file-icon"><i className={`bi ${fileIcon(ev.type, ev.name)}`} aria-hidden="true" /></span>
          <div className="flex-grow-1 min-w-0">
            <div className="d-flex flex-wrap gap-2 align-items-center">
              <span className="fw-semi small text-break">{ev.name}</span>
              <ReviewBadge status={ev.reviewStatus} />
            </div>
            <div className="small-xs tn-muted">
              {usersById[ev.uploadedBy]?.name} · {formatDateTime(ev.uploadedAt)}{ev.size ? ` · ${formatBytes(ev.size)}` : ''}
            </div>
            {ev.note && <div className="small mt-1">{ev.note}</div>}
            {ev.link && <a href={ev.link} target="_blank" rel="noreferrer" className="small d-inline-flex gap-1 mt-1"><i className="bi bi-box-arrow-up-right" /> Open link</a>}
            {ev.hasFile && <DownloadEvidence task={task} ev={ev} spaced={Boolean(ev.link)} />}
            {ev.reviewComment && (
              <div className="tn-callout info mt-2 py-2"><i className="bi bi-chat-quote" /><div><strong>{usersById[ev.reviewedBy]?.name}:</strong> {ev.reviewComment}</div></div>
            )}
          </div>
          <div className="d-flex flex-column gap-1">
            {canReview && <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => setReviewing(ev)}>Review</button>}
            {canRemove?.(ev) && <RemoveEvidence task={task} ev={ev} remove={actions.removeEvidence} />}
          </div>
        </div>
      ))}
      {canUpload && (
        <button type="button" className="btn btn-outline-primary btn-sm mt-1" onClick={() => setUploadOpen(true)}>
          <i className="bi bi-cloud-arrow-up" /> Upload evidence
        </button>
      )}
      <UploadEvidenceModal open={uploadOpen} onClose={() => setUploadOpen(false)} task={task} />
      <ReviewEvidenceModal key={reviewing?.id || "none"} evidence={reviewing} onClose={() => setReviewing(null)} task={task} />
    </div>
  );
}

function DownloadEvidence({ task, ev, spaced }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const download = async () => {
    setBusy(true);
    try {
      await taskService.downloadEvidence(task.id, ev);
    } catch (err) {
      toast.error(err.message || 'The file could not be downloaded.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <button type="button" className={`btn btn-link btn-sm p-0 small d-inline-flex gap-1 mt-1 text-decoration-none ${spaced ? 'ms-3' : ''}`} disabled={busy} onClick={download}>
      <i className="bi bi-download" /> Download
    </button>
  );
}

function RemoveEvidence({ task, ev, remove }) {
  const [run, pending] = useAsyncAction(remove, 'Evidence removed');
  return (
    <button type="button" className="btn btn-ghost btn-sm text-danger" disabled={pending} onClick={() => run(task.id, ev.id)} aria-label={`Remove ${ev.name}`}>
      <i className="bi bi-trash3" />
    </button>
  );
}

export function UploadEvidenceModal({ open, onClose, task }) {
  const { actions } = useData();
  const inputRef = useRef(null);
  const [file, setFile] = useState(null);
  const [note, setNote] = useState('');
  const [link, setLink] = useState('');
  const [drag, setDrag] = useState(false);
  const [errors, setErrors] = useState({});
  const [upload, pending] = useAsyncAction(actions.uploadEvidence, 'Evidence uploaded');

  const close = () => {
    setFile(null); setNote(''); setLink(''); setErrors({});
    onClose();
  };

  const pick = (f) => {
    if (!f) return;
    if (f.size > MAX_EVIDENCE_MB * 1024 * 1024) {
      setErrors({ file: `This file is ${formatBytes(f.size)}. Choose a file under ${MAX_EVIDENCE_MB} MB.` });
      return;
    }
    setErrors({});
    setFile(f);
  };

  const submit = async (e) => {
    e.preventDefault();
    const errs = {};
    if (!file && !link.trim()) errs.file = 'Choose a file or paste a link.';
    if (link.trim() && !/^https?:\/\/\S+\.\S+/.test(link.trim())) errs.link = 'Enter a full link starting with http:// or https://';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    const ok = await upload(task.id, { file, note, link });
    if (ok) close();
  };

  return (
    <Modal
      open={open}
      onClose={close}
      title="Upload evidence"
      footer={(
        <>
          <button type="button" className="btn btn-light" onClick={close}>Cancel</button>
          <button type="submit" form="evidence-form" className="btn btn-primary" disabled={pending}>
            {pending && <span className="spinner-border spinner-border-sm" aria-hidden="true" />} Upload evidence
          </button>
        </>
      )}
    >
      <form id="evidence-form" onSubmit={submit} noValidate>
        <p className="small tn-muted">For <strong>{task.title}</strong>. {isApiEnabled ? 'The file is uploaded securely and your team leader and faculty guide are notified.' : 'In demo mode only the file name and size are saved – the file itself stays on your device.'}</p>
        <div
          className={`tn-dropzone mb-2 ${drag ? 'drag' : ''}`}
          role="button"
          tabIndex={0}
          onClick={() => inputRef.current?.click()}
          onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && inputRef.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files[0]); }}
        >
          <i className="bi bi-cloud-arrow-up d-block mb-1" aria-hidden="true" />
          {file ? (
            <div><strong className="text-body">{file.name}</strong><div className="small">{formatBytes(file.size)} · click to choose another file</div></div>
          ) : (
            <div><strong className="text-body">Drop a file here or click to browse</strong><div className="small">Images, PDFs, documents or videos up to {MAX_EVIDENCE_MB} MB</div></div>
          )}
          <input ref={inputRef} type="file" className="d-none" onChange={(e) => pick(e.target.files[0])} aria-label="Evidence file" />
        </div>
        {errors.file && <div className="invalid-feedback d-block mb-2">{errors.file}</div>}
        <Field label="Link" htmlFor="ev-link" error={errors.link} hint="GitHub pull request, Figma file, Google Drive folder…" optional>
          <input id="ev-link" type="url" className={`form-control ${errors.link ? 'is-invalid' : ''}`} placeholder="https://" value={link} onChange={(e) => setLink(e.target.value)} />
        </Field>
        <Field label="Note" htmlFor="ev-note" optional className="mb-0">
          <textarea id="ev-note" className="form-control" rows={2} placeholder="What does this evidence show?" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
        </Field>
      </form>
    </Modal>
  );
}

export function ReviewEvidenceModal({ evidence, onClose, task }) {
  const { actions } = useData();
  const [status, setStatus] = useState('Approved');
  const [comment, setComment] = useState('');
  const [error, setError] = useState('');
  const [review, pending] = useAsyncAction(actions.reviewEvidence, (_r, _t, _e, p) => (p.status === 'Approved' ? 'Evidence approved' : 'Revision requested'));

  const submit = async (e) => {
    e.preventDefault();
    if (status === 'Needs Revision' && !comment.trim()) { setError('Tell the student what to change.'); return; }
    const ok = await review(task.id, evidence.id, { status, comment });
    if (ok) { setComment(''); setError(''); onClose(); }
  };

  return (
    <Modal
      open={Boolean(evidence)}
      onClose={onClose}
      title="Review evidence"
      footer={(
        <>
          <button type="button" className="btn btn-light" onClick={onClose}>Cancel</button>
          <button type="submit" form="review-form" className="btn btn-primary" disabled={pending}>Save review</button>
        </>
      )}
    >
      {evidence && (
        <form id="review-form" onSubmit={submit} noValidate>
          <p className="small mb-3"><i className="bi bi-paperclip" /> <strong>{evidence.name}</strong></p>
          <div className="d-flex gap-2 mb-3 flex-wrap" role="radiogroup" aria-label="Review decision">
            {['Approved', 'Needs Revision', 'Pending'].map((s) => (
              <button key={s} type="button" role="radio" aria-checked={status === s} className={`btn btn-sm ${status === s ? 'btn-primary' : 'btn-light'}`} onClick={() => setStatus(s)}>{s}</button>
            ))}
          </div>
          <Field label="Feedback" htmlFor="rev-comment" error={error} optional={status !== 'Needs Revision'} className="mb-0">
            <textarea id="rev-comment" className={`form-control ${error ? 'is-invalid' : ''}`} rows={3} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Feedback for the student" />
          </Field>
        </form>
      )}
    </Modal>
  );
}
