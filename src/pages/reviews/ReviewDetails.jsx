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
import { ReviewStages } from '../../components/reviews/ReviewStages';
import { EvaluationSection } from '../../components/reviews/EvaluationSection';
import { ReviewStatusBadge } from '../../components/common/Badges';
import { fileIcon } from '../../components/tasks/EvidenceSection';
import { reviewService } from '../../services/reviewService';
import { isApiEnabled } from '../../services/api';
import { canRemoveReviewFile, canRequestReview, canScheduleReview, canToggleRequirement, canUploadReviewFile } from '../../utils/permissions';
import { isProjectGuide, projectGuideId } from '../../utils/guides';

const canEditGuide = (user, team, project) => isProjectGuide(user, team, project);
import { REVIEW_SECTIONS, openRequirements, studentSectionScore } from '../../utils/reviews';
import { formatBytes, formatDate, formatDateTime, toISODate } from '../../utils/helpers';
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
  const [dateOpen, setDateOpen] = useState(false);
  const closeDate = useCallback(() => setDateOpen(false), []);
  const [resolve, resolving] = useAsyncAction(actions.resolveDateRequest, (_r, _id, accept) => (accept ? 'Date accepted – review scheduled' : 'Date request declined'));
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
  const isCoord = canScheduleReview(user);
  const isLeader = canRequestReview(user, team);
  const canUpload = canUploadReviewFile(user, team);
  const canTick = canToggleRequirement(user, team);
  const requested = review.status === 'Requested';
  const canWithdraw = requested && isLeader && !isCoord;
  const projectReviews = reviews.filter((r) => r.projectId === review.projectId);
  const open = openRequirements(review);
  const hasMarks = (review.evaluations || []).some((e) => e.marks.length);
  const roleNote = isCoord
    ? 'You arrange this review. You can enter the coordinator review and correct the panel or guide sections if needed.'
    : isLeader
      ? 'You can add files, tick off requirement changes and ask the coordinator for a date. Marks and comments are entered by the panel, the guide and the coordinator.'
      : user.role === 'panel' || review.panelIds.includes(user.id)
        ? (review.panelIds.includes(user.id) ? 'You can enter and change only your own panel marks and comments.' : 'You are not on the panel of this review, so you can only view it.')
        : canEditGuide(user, team, project)
          ? 'You can enter and change only the guide review. Review dates are arranged by the project coordinator.'
          : 'You have view-only access to this review.';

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
            {isCoord && <Link to={`${base}/reviews/${review.id}/edit`} className="btn btn-outline-primary"><i className={`bi ${requested ? 'bi-calendar-check' : 'bi-pencil'}`} /> {requested ? 'Schedule' : 'Edit details'}</Link>}
            {isLeader && !requested && review.status !== 'Completed' && <button type="button" className="btn btn-outline-primary" onClick={() => setDateOpen(true)}><i className="bi bi-calendar-plus" /> Request another date</button>}
            {isCoord && <button type="button" className="btn btn-outline-danger" onClick={() => setConfirmDelete(true)}><i className="bi bi-trash3" /> Delete</button>}
            {canWithdraw && <button type="button" className="btn btn-outline-danger" onClick={() => setConfirmDelete(true)}><i className="bi bi-x-circle" /> Withdraw request</button>}
          </>
        )}
      />

      <Card className="mb-4" title="Review stages" subtitle={`${team?.name} · from Review 0 to the Final Review`}>
        <ReviewStages reviews={projectReviews} base={base} addLabel={isCoord ? 'Schedule' : 'Request'} onAdd={isCoord || isLeader ? (stage) => navigate(`${base}/reviews/${isCoord ? 'new' : 'request'}?project=${review.projectId}&stage=${encodeURIComponent(stage)}`) : undefined} />
      </Card>

      {review.dateRequest && (
        <div className="tn-callout info mb-4" data-testid="date-request">
          <i className="bi bi-calendar-heart" />
          <div className="flex-grow-1">
            <strong>{usersById[review.dateRequest.requestedBy]?.name || 'The team leader'}</strong>
            {requested ? ' requested this review for ' : ' asked to move this review to '}
            <strong>{formatDate(review.dateRequest.date)}</strong> · {formatDateTime(review.dateRequest.requestedAt)}
            {review.dateRequest.note && <div className="small mt-1">“{review.dateRequest.note}”</div>}
            {isCoord ? (
              <div className="d-flex flex-wrap gap-2 mt-2">
                <button type="button" className="btn btn-primary btn-sm" disabled={resolving} onClick={() => resolve(review.id, true)}><i className="bi bi-check-lg" /> Accept date</button>
                {requested && <Link to={`${base}/reviews/${review.id}/edit`} className="btn btn-light btn-sm"><i className="bi bi-calendar-check" /> Choose another date</Link>}
                {!requested && <button type="button" className="btn btn-light btn-sm" disabled={resolving} onClick={() => resolve(review.id, false)}><i className="bi bi-x-lg" /> Decline</button>}
              </div>
            ) : <div className="small tn-muted mt-1">Waiting for the project coordinator to confirm the date.</div>}
          </div>
        </div>
      )}

      <div className="tn-callout mb-4"><i className="bi bi-shield-lock" /><div>{roleNote}</div></div>

      <div className="row g-4">
        <div className="col-xl-8">
          {hasMarks && (
            <Card title="Marks overview" subtitle={`Each section is marked separately out of ${review.maxMarks}. Panel shows the average of the panel members.`} className="mb-4" flush>
              <div className="table-responsive">
                <table className="table tn-table tn-table-stack mb-0">
                  <thead><tr><th>Student</th>{REVIEW_SECTIONS.map((sec) => <th key={sec.key} className="text-end">{sec.short}</th>)}</tr></thead>
                  <tbody>
                    {team?.members.map((m) => (
                      <tr key={m.userId}>
                        <td data-label="Student"><Person user={usersById[m.userId]} meta={m.role} /></td>
                        {REVIEW_SECTIONS.map((sec) => {
                          const score = studentSectionScore(review, sec.key, m.userId);
                          return <td key={sec.key} data-label={sec.short} className="text-end fw-semi">{score !== undefined ? `${score} / ${review.maxMarks}` : <span className="tn-faint">—</span>}</td>;
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {REVIEW_SECTIONS.map((sec) => <EvaluationSection key={sec.key} section={sec.key} label={sec.label} icon={sec.icon} review={review} team={team} project={project} />)}

          <Card title="Requirement changes" subtitle={review.requirementChanges.length ? `${review.requirementChanges.length - open} of ${review.requirementChanges.length} done` : 'Changes requested by the panel'} className="mb-4">
            {review.requirementChanges.length ? review.requirementChanges.map((rc) => (
              <label key={rc.id} className={`tn-req ${rc.done ? 'done' : ''}`} htmlFor={`rc-${rc.id}`}>
                <input id={`rc-${rc.id}`} type="checkbox" className="form-check-input" checked={rc.done} disabled={!canTick} onChange={() => toggle(review.id, rc.id)} />
                <span className="tn-req-text">{rc.text}</span>
              </label>
            )) : <p className="small tn-muted mb-0">No requirement changes were requested.</p>}
          </Card>

          <Card title="Summary" className="mb-4">
            {review.summary ? <p className="mb-0" style={{ whiteSpace: 'pre-wrap' }}>{review.summary}</p> : <p className="small tn-muted mb-0">No summary yet.</p>}
          </Card>

          <Card title={`Files (${review.attachments.length})`} subtitle="Presentations, reports and PDFs from this review" actions={canUpload && <button type="button" className="btn btn-primary btn-sm" onClick={() => setUploadOpen(true)}><i className="bi bi-cloud-arrow-up" /> Add PDF / file</button>}>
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
                  {canRemoveReviewFile(user, a) && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setToRemove(a)} aria-label={`Remove ${a.name}`}><i className="bi bi-trash3" /></button>}
                </div>
              </div>
            )) : <p className="small tn-muted mb-0">No files yet.{canUpload ? ' Add the presentation, report or any PDF shown in the meeting.' : ''}</p>}
          </Card>
        </div>

        <div className="col-xl-4">
          <Card title="Meeting details" className="mb-4">
            <dl className="tn-dl">
              <dt>Review</dt><dd>{review.stage}</dd>
              <dt>Status</dt><dd><ReviewStatusBadge status={review.status} /></dd>
              <dt>{requested ? 'Requested date' : 'Date'}</dt><dd>{formatDate(review.date)}</dd>
              <dt>Mode</dt><dd>{review.mode}{review.venue ? ` · ${review.venue}` : ''}</dd>
              <dt>Project</dt><dd><Link to={`${base}/projects/${project?.id}`}>{project?.title}</Link></dd>
              <dt>Team</dt><dd>{team?.name}</dd>
              <dt>Guide</dt><dd>{usersById[projectGuideId(project, team)]?.name || '—'}</dd>
              <dt>{requested ? 'Requested by' : 'Added by'}</dt><dd>{usersById[review.createdBy]?.name || '—'}</dd>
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
      <RequestDateModal review={review} open={dateOpen} onClose={closeDate} />
      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        pending={deleting}
        onConfirm={onDelete}
        title={canWithdraw ? `Withdraw the request for ${review.stage}?` : `Delete ${review.stage}?`}
        message={canWithdraw ? 'The coordinator will no longer see this request. Files you added to it are removed too.' : 'All marks and comments (panel, guide and coordinator), requirement changes, files and the summary of this review will be permanently removed.'}
        confirmLabel={canWithdraw ? 'Withdraw request' : 'Delete review'}
      />
      <ConfirmDialog open={Boolean(toRemove)} onClose={() => setToRemove(null)} pending={removingFile} onConfirm={async () => { await removeFile(review.id, toRemove.id); setToRemove(null); }} title="Remove this file?" message={`“${toRemove?.name}” will be removed from ${review.stage}.`} confirmLabel="Remove file" />
    </>
  );
}

/** The team leader asks the coordinator to hold a scheduled review on another date. */
function RequestDateModal({ review, open, onClose }) {
  const { actions } = useData();
  const [send, sending] = useAsyncAction(actions.requestReviewDate, 'Date request sent to the coordinator');
  const [date, setDate] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const today = toISODate(new Date());
  const close = useCallback(() => { setDate(''); setNote(''); setError(''); onClose(); }, [onClose]);
  const submit = async (e) => {
    e.preventDefault();
    if (!date) { setError('Choose the date you would like.'); return; }
    if (date < today) { setError('Choose today or a later date.'); return; }
    const ok = await send(review.id, { date, note });
    if (ok) close();
  };
  return (
    <Modal
      open={open}
      onClose={close}
      title={`Request another date for ${review.stage}`}
      footer={(
        <>
          <button type="button" className="btn btn-light" onClick={close}>Cancel</button>
          <button type="submit" form="date-request-form" className="btn btn-primary" disabled={sending}>
            {sending && <span className="spinner-border spinner-border-sm" aria-hidden="true" />} Send request
          </button>
        </>
      )}
    >
      <form id="date-request-form" onSubmit={submit} noValidate>
        <p className="small tn-muted">Currently on {formatDate(review.date)}. The project coordinator decides; your guide is informed.</p>
        <Field label="Preferred date" htmlFor="dr-date" error={error}>
          <input id="dr-date" type="date" min={today} className={`form-control ${error ? 'is-invalid' : ''}`} value={date} onChange={(e) => { setDate(e.target.value); setError(''); }} />
        </Field>
        <Field label="Reason" htmlFor="dr-note" optional className="mb-0">
          <textarea id="dr-note" className="form-control" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Two members have a university exam on the current date." />
        </Field>
      </form>
    </Modal>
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
