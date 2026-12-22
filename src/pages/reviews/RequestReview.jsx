import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { useData } from '../../hooks/useData';
import { useScope } from '../../hooks/useScope';
import { useRoleBase } from '../../hooks/useRoleBase';
import { useAsyncAction } from '../../hooks/useAsyncAction';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { PageHeader } from '../../components/common/PageHeader';
import { Card } from '../../components/common/Card';
import { Field } from '../../components/common/Field';
import { EmptyState } from '../../components/common/EmptyState';
import { REVIEW_MODES, REVIEW_STAGES } from '../../utils/constants';
import { canRequestReview } from '../../utils/permissions';
import { projectGuideId } from '../../utils/guides';
import { toISODate } from '../../utils/helpers';

/**
 * The team leader asks for a review (/leader/reviews/request). The coordinator and the project's
 * guide are notified; only the coordinator confirms the date and arranges the panel and venue.
 */
export default function RequestReview() {
  const [params] = useSearchParams();
  const { user } = useAuth();
  const { usersById, teamsById, reviews: allReviews, actions } = useData();
  const { projects } = useScope();
  const base = useRoleBase();
  const navigate = useNavigate();
  useDocumentTitle('Request a review');

  const mine = projects.filter((p) => canRequestReview(user, teamsById[p.teamId]));
  const today = toISODate(new Date());
  const [v, setV] = useState(() => ({
    projectId: params.get('project') || (mine.length === 1 ? mine[0].id : ''),
    stage: params.get('stage') || '',
    date: '',
    mode: 'Offline',
    note: '',
  }));
  const [errors, setErrors] = useState({});
  const [send, sending] = useAsyncAction(actions.requestReview, (r) => `${r.stage} requested`);
  const used = useMemo(() => new Set(allReviews.filter((r) => r.projectId === v.projectId).map((r) => r.stage)), [allReviews, v.projectId]);
  const project = mine.find((p) => p.id === v.projectId);
  const guide = usersById[projectGuideId(project, teamsById[project?.teamId])];
  const set = (k, val) => setV((s) => ({ ...s, [k]: val }));

  if (!mine.length) {
    return <Card><EmptyState icon="bi-calendar-x" title="No projects to request a review for" message="Team leaders can request a review once their team has a project." action={<Link to={`${base}/reviews`} className="btn btn-primary btn-sm">Back to reviews</Link>} /></Card>;
  }

  const submit = async (ev) => {
    ev.preventDefault();
    const e = {};
    if (!v.projectId) e.projectId = 'Choose a project.';
    if (!v.stage) e.stage = 'Choose the review number.';
    else if (used.has(v.stage)) e.stage = `${v.stage} has already been requested or scheduled for this project.`;
    if (!v.date) e.date = 'Choose the date you would like.';
    else if (v.date < today) e.date = 'Choose today or a later date.';
    if (v.note.length > 500) e.note = 'Keep the note under 500 characters.';
    setErrors(e);
    if (Object.keys(e).length) return;
    const r = await send(v);
    if (r) navigate(`${base}/reviews/${r.id}`);
  };

  return (
    <>
      <PageHeader
        title="Request a review"
        description="Ask the project coordinator for a review date. Your guide is informed too."
        crumbs={[{ label: 'Project Reviews', to: `${base}/reviews` }, { label: 'Request' }]}
      />
      <Card>
        <form onSubmit={submit} noValidate>
          <div className="tn-callout info mb-4">
            <i className="bi bi-info-circle" />
            <div>Only the project coordinator arranges review dates. They will confirm your date or choose another one, and set the venue and the panel. You can add your slides and reports to the review at any time.</div>
          </div>
          <div className="row g-3">
            <div className="col-md-6">
              <Field label="Project" htmlFor="rq-project" error={errors.projectId} className="">
                <select id="rq-project" className={`form-select ${errors.projectId ? 'is-invalid' : ''}`} value={v.projectId} onChange={(e) => set('projectId', e.target.value)}>
                  <option value="">Choose a project…</option>
                  {mine.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
                </select>
              </Field>
            </div>
            <div className="col-md-6">
              <Field label="Review number" htmlFor="rq-stage" error={errors.stage} className="">
                <select id="rq-stage" className={`form-select ${errors.stage ? 'is-invalid' : ''}`} value={v.stage} onChange={(e) => set('stage', e.target.value)}>
                  <option value="">Choose…</option>
                  {REVIEW_STAGES.map((s) => <option key={s} value={s} disabled={used.has(s)}>{s}{used.has(s) ? ' (already added)' : ''}</option>)}
                </select>
              </Field>
            </div>
            <div className="col-6 col-md-3">
              <Field label="Preferred date" htmlFor="rq-date" error={errors.date} className="">
                <input id="rq-date" type="date" min={today} className={`form-control ${errors.date ? 'is-invalid' : ''}`} value={v.date} onChange={(e) => set('date', e.target.value)} />
              </Field>
            </div>
            <div className="col-6 col-md-3">
              <Field label="Preferred mode" htmlFor="rq-mode" className="">
                <select id="rq-mode" className="form-select" value={v.mode} onChange={(e) => set('mode', e.target.value)}>
                  {REVIEW_MODES.map((m) => <option key={m}>{m}</option>)}
                </select>
              </Field>
            </div>
            <div className="col-12">
              <Field label="Note for the coordinator" htmlFor="rq-note" error={errors.note} optional hint={guide ? `Sent to the project coordinator and to your guide, ${guide.name}.` : 'Sent to the project coordinator.'} className="mb-0">
                <textarea id="rq-note" className={`form-control ${errors.note ? 'is-invalid' : ''}`} rows={3} maxLength={500} value={v.note} onChange={(e) => set('note', e.target.value)} placeholder="e.g. The prototype demo will be ready by then. Afternoons suit the team best." />
              </Field>
            </div>
          </div>
          <div className="d-flex justify-content-end gap-2 pt-4">
            <button type="button" className="btn btn-light" onClick={() => navigate(`${base}/reviews`)}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={sending}>
              {sending && <span className="spinner-border spinner-border-sm" aria-hidden="true" />} Send request
            </button>
          </div>
        </form>
      </Card>
    </>
  );
}
