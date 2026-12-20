import { useCallback, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { useData } from '../../hooks/useData';
import { useScope } from '../../hooks/useScope';
import { useRoleBase } from '../../hooks/useRoleBase';
import { useAsyncAction } from '../../hooks/useAsyncAction';
import { useToast } from '../../hooks/useToast';
import { PageHeader } from '../../components/common/PageHeader';
import { Card } from '../../components/common/Card';
import { EmptyState } from '../../components/common/EmptyState';
import { Person } from '../../components/common/Avatar';
import { Modal, ConfirmDialog } from '../../components/common/Modal';
import { Field } from '../../components/common/Field';
import { ProgressBar } from '../../components/common/Progress';
import { ReviewStages } from '../../components/reviews/ReviewStages';
import { ReviewStatusBadge } from '../../components/common/Badges';
import { fileIcon } from '../../components/tasks/EvidenceSection';
import { reviewService } from '../../services/reviewService';
import { isApiEnabled } from '../../services/api';
import { canEditReview, canGradeReview } from '../../utils/permissions';
import { projectGuideId } from '../../utils/guides';
import { reviewTotals, openRequirements } from '../../utils/reviews';
import { formatBytes, formatDate, formatDateTime, pct } from '../../utils/helpers';
import { MAX_REVIEW_FILE_MB, REVIEW_ATTACHMENT_KINDS } from '../../utils/constants';

export default function ReviewDetails() {
  const { reviewId } = useParams();
  const { user } = useAuth();
  const { usersById, teamsById, projectsById, actions } = useData();
  const { reviews } = useScope();
  const base = useRoleBase();
  const navigate = useNavigate();
  const toast = useToast();
  const [uploadOpen, setUploadOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [toRemove, setToRemove] = useState(null);
  const [toggle] = useAsyncAction(actions.toggleRequirement);
  const [removeReview, deleting] = useAsyncAction(actions.deleteReview, 'Review deleted');
  const [removeFile, removingFile] = useAsyncAction(actions.removeReviewAttachment, 'File removed');
  const closeUpload = useCallback(() => setUploadOpen(false), []);

  const review = reviews.find((r) => r.id === reviewId);
  if (!review) {
    return <Card><EmptyState icon="bi-clipboard-x" title="Review not found" message="It may have been deleted, or it belongs to a project you can’t see." action={<Link to={`${base}/reviews`} className="btn btn-primary btn-sm">Back to reviews</Link>} /></Card>;
  }

  const project = projectsById[review.projectId];
  const team = teamsById[project?.teamId];
  const canEdit = canEditReview(user, team, project);
  const canGrade = canGradeReview(user, team, project);
  const totals = reviewTotals(review);
  const projectReviews = reviews.filter((r) => r.projectId === review.projectId);
  const marksOf = (id) => review.marks.find((m) => m.userId === id)?.score;
  const open = openRequirements(review);

  const openFile = async (a, download = false) => {
    try {
      const blob = await reviewService.fetchAttachment(review.id, a);
      if (!blob) {
        toast.info('This is sample data – only the file details were saved, not the file itself.');
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      if (download) {
        link.download = a.name;
      } else {
        link.target = '_blank';
        link.rel = 'noopener';
      }
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err) {
      toast.error(err?.message || 'The file could not be opened.');
    }
  };

  const onDelete = async () => {
    const ok = await removeReview(review.id);
    if (ok) navigate(`${base}/reviews`, { replace: true });
  };

  return (
    <>
      <PageHeader
        title={`${review.stage} · ${project?.title}`}
        docTitle={`${review.stage} – ${project?.title}`}
        crumbs={[{ label: 'Project Reviews', to: `${base}/reviews` }, { label: project?.title, to: `${base}/projects/${project?.id}` }, { label: review.stage }]}
        actions={(
          <>
            <Link to={`${base}/reviews`} className="btn btn-light"><i className="bi bi-arrow-left" /> Back</Link>
            {canEdit && <Link to={`${base}/reviews/${review.id}/edit`} className="btn btn-outline-primary"><i className="bi bi-pencil" /> Edit details</Link>}
            {canGrade && <button type="button" className="btn btn-outline-danger" onClick={() => setConfirmDelete(true)}><i className="bi bi-trash3" /> Delete</button>}
          </>
        )}
      />

      <Card className="mb-4" title="Review stages" subtitle={`${team?.name} · from Review 0 to the Final Review`}>
        <ReviewStages reviews={projectReviews} base={base} onAdd={canEdit ? (stage) => navigate(`${base}/reviews/new?project=${review.projectId}&stage=${encodeURIComponent(stage)}`) : undefined} />
      </Card>

      {!canEdit && (
        <div className="tn-callout info mb-4"><i className="bi bi-eye" /><div>You have view-only access to this review. {user.role === 'panel' ? 'Use Suggestions to send feedback to the team.' : 'Your team leader and guide keep it up to date.'}</div></div>
      )}

      <div className="row g-4">
        <div className="col-xl-8">
          <Card title="Marks" subtitle={totals.graded ? `Average ${totals.average} of ${review.maxMarks} · highest ${totals.highest}` : `Out of ${review.maxMarks}`} className="mb-4" flush actions={canGrade && <Link to={`${base}/reviews/${review.id}/edit`} className="btn btn-light btn-sm"><i className="bi bi-pencil" /> Enter marks</Link>}>
            {review.marks.length ? (
              <ul className="tn-list">
                {team?.members.map((m) => {
                  const score = marksOf(m.userId);
                  return (
                    <li key={m.userId} className="tn-list-item">
                      <div className="flex-grow-1 min-w-0"><Person user={usersById[m.userId]} meta={m.role} /></div>
                      <div style={{ width: 140 }} className="d-none d-sm-block">{score !== undefined && <ProgressBar value={pct(score, review.maxMarks)} size="sm" />}</div>
                      <div className="fw-semi text-end" style={{ minWidth: 70 }}>{score !== undefined ? `${score} / ${review.maxMarks}` : <span className="tn-faint">—</span>}</div>
                    </li>
                  );
                })}
              </ul>
            ) : <p className="small tn-muted m-0 px-4 py-3">{review.status === 'Completed' ? 'Marks have not been entered yet.' : 'Marks are entered after the review meeting.'}</p>}
          </Card>

          <Card title="Panel comments" className="mb-4">
            {review.comments ? <p className="mb-0" style={{ whiteSpace: 'pre-wrap' }}>{review.comments}</p> : <p className="small tn-muted mb-0">No comments recorded yet.</p>}
          </Card>

          <Card title="Requirement changes" subtitle={review.requirementChanges.length ? `${review.requirementChanges.length - open} of ${review.requirementChanges.length} done` : 'Changes requested by the panel'} className="mb-4">
            {review.requirementChanges.length ? review.requirementChanges.map((rc) => (
              <label key={rc.id} className={`tn-req ${rc.done ? 'done' : ''}`} htmlFor={`rc-${rc.id}`}>
                <input id={`rc-${rc.id}`} type="checkbox" className="form-check-input" checked={rc.done} disabled={!canEdit} onChange={() => toggle(review.id, rc.id)} />
                <span className="tn-req-text">{rc.text}</span>
              </label>
            )) : <p className="small tn-muted mb-0">No requirement changes were requested.</p>}
          </Card>

          <Card title="Summary" className="mb-4">
            {review.summary ? <p className="mb-0" style={{ whiteSpace: 'pre-wrap' }}>{review.summary}</p> : <p className="small tn-muted mb-0">No summary yet.</p>}
          </Card>

          <Card title={`Files (${review.attachments.length})`} subtitle="Presentations, reports and PDFs from this review" actions={canEdit && <button type="button" className="btn btn-primary btn-sm" onClick={() => setUploadOpen(true)}><i className="bi bi-cloud-arrow-up" /> Add PDF / file</button>}>
            {review.attachments.length ? review.attachments.map((a) => (
              <div key={a.id} className="tn-evidence">
                <span className="tn-file-icon"><i className={`bi ${fileIcon(a.type, a.name)}`} aria-hidden="true" /></span>
                <div className="flex-grow-1 min-w-0">
                  <div className="d-flex flex-wrap gap-2 align-items-center"><span className="fw-semi small text-break">{a.name}</span><span className="tn-badge neutral">{a.kind}</span></div>
                  <div className="small-xs tn-muted">{usersById[a.uploadedBy]?.name} · {formatDateTime(a.uploadedAt)} · {formatBytes(a.size)}</div>
                </div>
                <div className="d-flex gap-1 flex-wrap justify-content-end">
                  <button type="button" className="btn btn-light btn-sm" onClick={() => openFile(a)}><i className="bi bi-eye" /> Open</button>
                  <button type="button" className="btn btn-light btn-sm" onClick={() => openFile(a, true)} aria-label={`Download ${a.name}`}><i className="bi bi-download" /></button>
                  {canEdit && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setToRemove(a)} aria-label={`Remove ${a.name}`}><i className="bi bi-trash3" /></button>}
                </div>
              </div>
            )) : <p className="small tn-muted mb-0">No files yet.{canEdit ? ' Add the presentation, report or any PDF shown in the meeting.' : ''}</p>}
          </Card>
        </div>

        <div className="col-xl-4">
          <Card title="Meeting details" className="mb-4">
            <dl className="tn-dl">
              <dt>Review</dt><dd>{review.stage}</dd>
              <dt>Status</dt><dd><ReviewStatusBadge status={review.status} /></dd>
              <dt>Date</dt><dd>{formatDate(review.date)}</dd>
              <dt>Mode</dt><dd>{review.mode}{review.venue ? ` · ${review.venue}` : ''}</dd>
              <dt>Project</dt><dd><Link to={`${base}/projects/${project?.id}`}>{project?.title}</Link></dd>
              <dt>Team</dt><dd>{team?.name}</dd>
              <dt>Guide</dt><dd>{usersById[projectGuideId(project, team)]?.name || '—'}</dd>
              <dt>Recorded by</dt><dd>{usersById[review.createdBy]?.name || '—'}</dd>
              <dt>Last updated</dt><dd>{formatDateTime(review.updatedAt)}</dd>
            </dl>
          </Card>
          <Card title="Panel members" flush>
            <ul className="tn-list">
              {review.panelIds.map((id) => <li key={id} className="tn-list-item"><Person user={usersById[id]} meta={usersById[id]?.designation || 'Panel member'} /></li>)}
              {review.externalPanel.map((name) => <li key={name} className="tn-list-item"><span className="tn-file-icon" style={{ width: 32, height: 32, fontSize: '0.95rem' }}><i className="bi bi-person-badge" /></span><span className="small fw-semi">{name}</span><span className="tn-badge neutral ms-auto">External</span></li>)}
              {!review.panelIds.length && !review.externalPanel.length && <li className="tn-list-item small tn-muted">No panel members recorded.</li>}
            </ul>
          </Card>
        </div>
      </div>

      <UploadReviewFile review={review} open={uploadOpen} onClose={closeUpload} />
      <ConfirmDialog open={confirmDelete} onClose={() => setConfirmDelete(false)} pending={deleting} onConfirm={onDelete} title={`Delete ${review.stage}?`} message="Marks, comments, requirement changes, files and the summary of this review will be permanently removed." confirmLabel="Delete review" />
      <ConfirmDialog open={Boolean(toRemove)} onClose={() => setToRemove(null)} pending={removingFile} onConfirm={async () => { await removeFile(review.id, toRemove.id); setToRemove(null); }} title="Remove this file?" message={`“${toRemove?.name}” will be removed from ${review.stage}.`} confirmLabel="Remove file" />
    </>
  );
}

function UploadReviewFile({ review, open, onClose }) {
  const { actions } = useData();
  const [add, pending] = useAsyncAction(actions.addReviewAttachment, (_r, _id, p) => `“${p.file.name}” added`);
  const [file, setFile] = useState(null);
  const [kind, setKind] = useState('Presentation');
  const [error, setError] = useState('');
  const [drag, setDrag] = useState(false);
  const inputRef = useRef(null);

  const close = useCallback(() => { setFile(null); setError(''); setKind('Presentation'); onClose(); }, [onClose]);
  const pick = (f) => {
    if (!f) return;
    if (f.size > MAX_REVIEW_FILE_MB * 1024 * 1024) { setError(`This file is ${formatBytes(f.size)}. Choose a file under ${MAX_REVIEW_FILE_MB} MB.`); return; }
    setError('');
    setFile(f);
    if (f.type === 'application/pdf' && kind === 'Presentation' && /report|abstract|minutes/i.test(f.name)) setKind(/abstract/i.test(f.name) ? 'Abstract' : /minutes/i.test(f.name) ? 'Minutes of meeting' : 'Report');
  };
  const submit = async (e) => {
    e.preventDefault();
    if (!file) { setError('Choose a PDF or other file to upload.'); return; }
    const ok = await add(review.id, { file, kind });
    if (ok) close();
  };

  return (
    <Modal
      open={open}
      onClose={close}
      title={`Add a file to ${review.stage}`}
      footer={(
        <>
          <button type="button" className="btn btn-light" onClick={close}>Cancel</button>
          <button type="submit" form="review-file-form" className="btn btn-primary" disabled={pending}>
            {pending && <span className="spinner-border spinner-border-sm" aria-hidden="true" />} Upload
          </button>
        </>
      )}
    >
      <form id="review-file-form" onSubmit={submit} noValidate>
        <p className="small tn-muted">{isApiEnabled ? 'The file is uploaded to the server. Everyone who can see this review can open it.' : 'In demo mode the file is stored in this browser, so it can be opened again from this device.'}</p>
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
          <i className="bi bi-file-earmark-pdf d-block mb-1" aria-hidden="true" />
          {file ? (
            <div><strong className="text-body">{file.name}</strong><div className="small">{formatBytes(file.size)} · click to choose another file</div></div>
          ) : (
            <div><strong className="text-body">Drop a PDF here or click to browse</strong><div className="small">PDF, slides, documents or images up to {MAX_REVIEW_FILE_MB} MB</div></div>
          )}
          <input ref={inputRef} type="file" className="d-none" accept=".pdf,.ppt,.pptx,.doc,.docx,.xls,.xlsx,.txt,.zip,image/*,application/pdf" onChange={(e) => pick(e.target.files[0])} aria-label="Review file" />
        </div>
        {error && <div className="invalid-feedback d-block mb-2">{error}</div>}
        <Field label="File type" htmlFor="rf-kind" className="mb-0">
          <select id="rf-kind" className="form-select" value={kind} onChange={(e) => setKind(e.target.value)}>
            {REVIEW_ATTACHMENT_KINDS.map((k) => <option key={k}>{k}</option>)}
          </select>
        </Field>
      </form>
    </Modal>
  );
}
