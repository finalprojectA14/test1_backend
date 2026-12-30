import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { useData } from '../../hooks/useData';
import { useAsyncAction } from '../../hooks/useAsyncAction';
import { Card } from '../common/Card';
import { Person } from '../common/Avatar';
import { Modal } from '../common/Modal';
import { Field } from '../common/Field';
import { ProgressBar } from '../common/Progress';
import { canEditEvaluation } from '../../utils/permissions';
import { projectGuideId } from '../../utils/guides';
import { findEvaluation, scoreStats } from '../../utils/reviews';
import { formatDateTime, pct } from '../../utils/helpers';
import { AiWriteButton } from '../ai/AiWriteButton';

const EMPTY_TEXT = {
  panel: 'This panel member has not entered marks or comments yet.',
  guide: 'The guide has not entered marks or comments yet.',
  coordinator: 'The coordinator has not entered marks or comments yet.',
};

/**
 * One of the three review sections (panel / guide / coordinator). Each evaluation keeps its own
 * marks and comments; only its owner – or the coordinator, if a correction is needed – can edit it.
 */
export function EvaluationSection({ section, label, icon, review, team, project }) {
  const { user } = useAuth();
  const { usersById } = useData();
  const [editing, setEditing] = useState(null); // { evaluatorId, title }
  const close = useCallback(() => setEditing(null), []);

  // Which entries this section shows: every panel member (plus anyone who left the panel but had
  // already marked), or the single guide / coordinator entry.
  let slots;
  if (section === 'panel') {
    const ids = [...review.panelIds];
    (review.evaluations || []).filter((e) => e.section === 'panel' && !ids.includes(e.evaluatorId)).forEach((e) => ids.push(e.evaluatorId));
    slots = ids.map((id) => ({ evaluatorId: id, person: usersById[id], evaluation: findEvaluation(review, 'panel', id), onPanel: review.panelIds.includes(id) }));
  } else {
    const evaluation = findEvaluation(review, section);
    const personId = evaluation?.evaluatorId || (section === 'guide' ? projectGuideId(project, team) : null);
    slots = [{ evaluatorId: null, person: usersById[personId], evaluation, onPanel: true }];
  }
  const stats = scoreStats((review.evaluations || []).filter((e) => e.section === section));
  const locked = review.status === 'Requested';

  return (
    <Card
      className="mb-4"
      title={<span><i className={`bi ${icon} me-2`} aria-hidden="true" />{label}</span>}
      subtitle={stats.graded ? `Average ${stats.average} of ${review.maxMarks} · highest ${stats.highest}` : `Marks out of ${review.maxMarks}`}
      flush
    >
      <div data-section={section}>
        {section === 'panel' && !slots.length && (
          <p className="small tn-muted m-0 px-4 py-3">No panel members with an account are on this review.{review.externalPanel.length ? ' External examiners’ remarks can be added by the coordinator in the coordinator review.' : ''}</p>
        )}
        {slots.map((slot) => {
          const e = slot.evaluation;
          const canEdit = !locked && canEditEvaluation(user, { review, team, project, section, evaluatorId: slot.evaluatorId });
          const own = section === 'panel' ? slot.evaluatorId === user.id : section === 'coordinator' ? user.role === 'coordinator' : user.role !== 'coordinator';
          const title = section === 'panel' ? `Panel review – ${slot.person?.name || 'Panel member'}` : label;
          return (
            <div key={slot.evaluatorId || section} className="tn-eval px-4 py-3" data-evaluator={slot.evaluatorId || section}>
              <div className="d-flex flex-wrap gap-2 align-items-center mb-2">
                <div className="flex-grow-1 min-w-0">
                  {slot.person ? <Person user={slot.person} meta={section === 'panel' ? (slot.onPanel ? slot.person.designation || 'Panel member' : 'No longer on this panel') : section === 'guide' ? (slot.person.id === projectGuideId(project, team) ? 'Project guide' : 'Previous project guide') : 'Project coordinator'} /> : <span className="small tn-muted">{section === 'guide' ? 'No guide chosen for this project' : 'Not entered yet'}</span>}
                </div>
                {e && <span className="small-xs tn-muted">Updated {formatDateTime(e.updatedAt)}{e.updatedBy && e.updatedBy !== e.evaluatorId ? ` by ${usersById[e.updatedBy]?.name || 'the coordinator'}` : ''}</span>}
                {canEdit && (
                  <button type="button" className="btn btn-light btn-sm" onClick={() => setEditing({ evaluatorId: slot.evaluatorId, title })}>
                    <i className="bi bi-pencil" /> {e ? (own ? 'Edit my review' : 'Correct') : own ? 'Add my review' : 'Add'}
                  </button>
                )}
              </div>
              {e && (e.marks.length || e.comments) ? (
                <>
                  {e.marks.length > 0 && (
                    <ul className="tn-list mb-2">
                      {team?.members.map((m) => {
                        const score = e.marks.find((x) => x.userId === m.userId)?.score;
                        return (
                          <li key={m.userId} className="tn-list-item px-0">
                            <div className="flex-grow-1 min-w-0"><Person user={usersById[m.userId]} meta={m.role} /></div>
                            <div style={{ width: 120 }} className="d-none d-sm-block">{score !== undefined && <ProgressBar value={pct(score, review.maxMarks)} size="sm" />}</div>
                            <div className="fw-semi text-end" style={{ minWidth: 70 }}>{score !== undefined ? `${score} / ${review.maxMarks}` : <span className="tn-faint">—</span>}</div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  {e.comments ? <p className="mb-0 small" style={{ whiteSpace: 'pre-wrap' }}>{e.comments}</p> : <p className="small tn-faint mb-0">No comments.</p>}
                </>
              ) : <p className="small tn-muted mb-0">{locked ? 'Marks and comments can be entered once the coordinator schedules this review.' : EMPTY_TEXT[section]}</p>}
            </div>
          );
        })}
      </div>
      <EvaluationModal open={Boolean(editing)} onClose={close} review={review} team={team} section={section} evaluatorId={editing?.evaluatorId ?? null} title={editing?.title || label} />
    </Card>
  );
}

function EvaluationModal({ open, onClose, review, team, section, evaluatorId, title }) {
  const { usersById, actions } = useData();
  const [save, saving] = useAsyncAction(actions.saveEvaluation, 'Review saved');
  const [marks, setMarks] = useState({});
  const [comments, setComments] = useState('');
  const [errors, setErrors] = useState({});

  useEffect(() => {
    if (!open) return;
    const e = findEvaluation(review, section, evaluatorId);
    setMarks(Object.fromEntries((e?.marks || []).map((m) => [m.userId, String(m.score)])));
    setComments(e?.comments || '');
    setErrors({});
  }, [open, review, section, evaluatorId]);

  const submit = async (ev) => {
    ev.preventDefault();
    const e = {};
    Object.entries(marks).forEach(([id, raw]) => {
      if (raw === '' || raw === undefined) return;
      const n = Number(raw);
      if (!Number.isFinite(n) || n < 0 || n > review.maxMarks) e[id] = `0 – ${review.maxMarks}`;
    });
    if (comments.length > 3000) e.comments = 'Keep comments under 3000 characters.';
    setErrors(e);
    if (Object.keys(e).length) return;
    const payload = {
      marks: Object.entries(marks).filter(([, raw]) => raw !== '' && raw !== undefined).map(([userId, raw]) => ({ userId, score: Number(raw) })),
      comments,
    };
    const ok = await save(review.id, section, evaluatorId, payload);
    if (ok) onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      footer={(
        <>
          <button type="button" className="btn btn-light" onClick={onClose}>Cancel</button>
          <button type="submit" form="evaluation-form" className="btn btn-primary" disabled={saving}>
            {saving && <span className="spinner-border spinner-border-sm" aria-hidden="true" />} Save
          </button>
        </>
      )}
    >
      <form id="evaluation-form" onSubmit={submit} noValidate>
        <p className="small tn-muted">Marks for each team member, out of {review.maxMarks}. Leave a field empty if not graded yet. These marks are kept separate from the other sections.</p>
        {team?.members.map((m) => (
          <div className="tn-subtask mb-2" key={m.userId}>
            <div className="flex-grow-1 min-w-0"><Person user={usersById[m.userId]} meta={m.role} /></div>
            <div style={{ width: 130 }}>
              <div className="input-group input-group-sm">
                <input type="number" min="0" max={review.maxMarks} step="0.5" aria-label={`Marks for ${usersById[m.userId]?.name}`} className={`form-control ${errors[m.userId] ? 'is-invalid' : ''}`} value={marks[m.userId] ?? ''} onChange={(e) => setMarks((s) => ({ ...s, [m.userId]: e.target.value }))} />
                <span className="input-group-text">/ {review.maxMarks}</span>
              </div>
              {errors[m.userId] && <div className="invalid-feedback d-block small-xs">{errors[m.userId]}</div>}
            </div>
          </div>
        ))}
        <Field label="Comments" htmlFor="ev-comments" error={errors.comments} optional className="mb-0 mt-3">
          <div className="d-flex justify-content-end mb-2">
            <AiWriteButton label="Polish notes with AI" disabled={comments.trim().length < 10} request={() => ({ kind: 'review_feedback', reviewId: review.id, text: comments })} onDraft={setComments} />
          </div>
          <textarea id="ev-comments" className={`form-control ${errors.comments ? 'is-invalid' : ''}`} rows={4} maxLength={3000} value={comments} onChange={(e) => setComments(e.target.value)} placeholder="Feedback on the work, the presentation and the demo." />
        </Field>
      </form>
    </Modal>
  );
}
