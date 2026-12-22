import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { useData } from '../../hooks/useData';
import { useScope } from '../../hooks/useScope';
import { useRoleBase } from '../../hooks/useRoleBase';
import { PageHeader } from '../../components/common/PageHeader';
import { Card } from '../../components/common/Card';
import { EmptyState } from '../../components/common/EmptyState';
import { Segmented } from '../../components/common/Tabs';
import { ReviewStatusBadge } from '../../components/common/Badges';
import { ReviewStages } from '../../components/reviews/ReviewStages';
import { canRequestReview, canScheduleReview } from '../../utils/permissions';
import { projectGuideId } from '../../utils/guides';
import { byStage, openRequirements, sectionSummary } from '../../utils/reviews';
import { REVIEW_STAGES } from '../../utils/constants';
import { formatDate, daysUntil } from '../../utils/helpers';

const DESCRIPTIONS = {
  faculty: 'Reviews of the projects you guide. Enter your guide marks and comments; the coordinator arranges the dates.',
  leader: 'Request review dates from the coordinator, add your files and track the changes the panel asked for.',
  student: 'Review meetings of your projects, with marks and comments from the panel, the guide and the coordinator.',
  coordinator: 'Every project review in the department, from Review 0 to the Final Review. You arrange the dates.',
  panel: 'Reviews of the projects on your panel. Enter your own marks and comments.',
};

/** Project Reviews list for every role (/:role/reviews). */
export default function ReviewsList() {
  const { user } = useAuth();
  const { teamsById, usersById } = useData();
  const { projects, reviews } = useScope();
  const base = useRoleBase();
  const navigate = useNavigate();
  const [status, setStatus] = useState('All');
  const [stage, setStage] = useState('');
  const [projectId, setProjectId] = useState('');

  const isCoord = canScheduleReview(user);
  const canRequest = projects.some((p) => canRequestReview(user, teamsById[p.teamId]));
  const canAdd = isCoord || canRequest;
  const requests = reviews.filter((r) => r.dateRequest);
  const upcoming = reviews.filter((r) => r.status === 'Scheduled' && daysUntil(r.date) >= 0).sort((a, b) => a.date.localeCompare(b.date));
  const list = useMemo(() => reviews
    .filter((r) => (status === 'All' || r.status === status) && (!stage || r.stage === stage) && (!projectId || r.projectId === projectId))
    .sort((a, b) => b.date.localeCompare(a.date)), [reviews, status, stage, projectId]);
  const projectTitle = (id) => projects.find((p) => p.id === id)?.title;

  return (
    <>
      <PageHeader
        title="Project Reviews"
        description={DESCRIPTIONS[user.role]}
        actions={isCoord
          ? <Link to={`${base}/reviews/new`} className="btn btn-primary"><i className="bi bi-calendar-plus" /> Schedule a review</Link>
          : canRequest && <Link to={`${base}/reviews/request`} className="btn btn-primary"><i className="bi bi-calendar-plus" /> Request a review</Link>}
      />

      {!projects.length ? (
        <Card><EmptyState icon="bi-clipboard-check" title="No projects yet" message="Reviews appear here once you are part of a project." /></Card>
      ) : (
        <>
          {requests.length > 0 && (
            <div className="tn-callout mb-4" data-testid="date-requests">
              <i className="bi bi-calendar-heart" />
              <div>
                <strong>{isCoord ? 'Date requests waiting for you:' : 'Date requests waiting for the coordinator:'}</strong>{' '}
                {requests.map((r, i) => (
                  <span key={r.id}>{i > 0 && ' · '}<Link to={`${base}/reviews/${r.id}`}>{r.stage} – {projectTitle(r.projectId)}</Link> on {formatDate(r.dateRequest.date)}</span>
                ))}
              </div>
            </div>
          )}
          {upcoming.length > 0 && (
            <div className="tn-callout info mb-4">
              <i className="bi bi-calendar-event" />
              <div>
                <strong>Upcoming:</strong>{' '}
                {upcoming.slice(0, 3).map((r, i) => (
                  <span key={r.id}>{i > 0 && ' · '}<Link to={`${base}/reviews/${r.id}`}>{r.stage} – {projectTitle(r.projectId)}</Link> on {formatDate(r.date)}</span>
                ))}
              </div>
            </div>
          )}

          <div className="row g-3 mb-4">
            {projects.map((p) => {
              const team = teamsById[p.teamId];
              const pr = reviews.filter((r) => r.projectId === p.id).sort(byStage);
              const add = isCoord ? 'new' : canRequestReview(user, team) ? 'request' : null;
              return (
                <div className="col-12" key={p.id}>
                  <Card
                    title={<Link to={`${base}/projects/${p.id}`} className="text-body">{p.title}</Link>}
                    subtitle={`${team?.name} · Guide: ${usersById[projectGuideId(p, team)]?.name || '—'} · ${pr.filter((r) => r.status === 'Completed').length} of ${REVIEW_STAGES.length} reviews done`}
                  >
                    <ReviewStages reviews={pr} base={base} addLabel={isCoord ? 'Schedule' : 'Request'} onAdd={add ? (s) => navigate(`${base}/reviews/${add}?project=${p.id}&stage=${encodeURIComponent(s)}`) : undefined} />
                  </Card>
                </div>
              );
            })}
          </div>

          <Card title="All review meetings" flush>
            <div className="tn-filterbar">
              <Segmented label="Filter by status" value={status} onChange={setStatus} options={['All', 'Requested', 'Scheduled', 'Completed', 'Postponed'].map((s) => ({ value: s, label: s, count: s === 'All' ? reviews.length : reviews.filter((r) => r.status === s).length }))} />
              <select className="form-select form-select-sm" style={{ maxWidth: 170 }} aria-label="Filter by review number" value={stage} onChange={(e) => setStage(e.target.value)}>
                <option value="">All reviews</option>
                {REVIEW_STAGES.map((s) => <option key={s}>{s}</option>)}
              </select>
              {projects.length > 1 && (
                <select className="form-select form-select-sm" style={{ maxWidth: 260 }} aria-label="Filter by project" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                  <option value="">All projects</option>
                  {projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
                </select>
              )}
            </div>
            {list.length ? (
              <div className="table-responsive">
                <table className="table tn-table tn-table-stack mb-0">
                  <thead>
                    <tr><th>Review</th><th>Project</th><th>Date</th><th>Status</th><th>Average marks (panel · guide · coordinator)</th><th>Open changes</th><th>Files</th></tr>
                  </thead>
                  <tbody>
                    {list.map((r) => {
                      const marks = sectionSummary(r);
                      return (
                        <tr key={r.id}>
                          <td data-label="Review"><Link to={`${base}/reviews/${r.id}`} className="fw-semi">{r.stage}</Link></td>
                          <td data-label="Project">{projectTitle(r.projectId)}</td>
                          <td data-label="Date" className="text-nowrap">{formatDate(r.date)}</td>
                          <td data-label="Status"><ReviewStatusBadge status={r.status} /></td>
                          <td data-label="Average marks">{marks ? `${marks} (of ${r.maxMarks})` : '—'}</td>
                          <td data-label="Open changes">{openRequirements(r) || '—'}</td>
                          <td data-label="Files">{r.attachments.length || '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : <EmptyState icon="bi-funnel" title="No reviews match" message={reviews.length ? 'Try a different filter.' : canAdd ? (isCoord ? 'Schedule the first review with the button above.' : 'Request the first review with the button above.') : 'No review meetings have been recorded yet.'} />}
          </Card>
        </>
      )}
    </>
  );
}
