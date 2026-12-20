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
import { canEditReview } from '../../utils/permissions';
import { projectGuideId } from '../../utils/guides';
import { byStage, reviewTotals, openRequirements } from '../../utils/reviews';
import { REVIEW_STAGES } from '../../utils/constants';
import { formatDate, daysUntil } from '../../utils/helpers';

const DESCRIPTIONS = {
  faculty: 'Review meetings for the teams you guide – marks, comments, panel, requirement changes, files and summary.',
  leader: 'Record your team’s review meetings and track the changes the panel asked for.',
  student: 'Review meetings of your projects. Your team leader and guide keep these up to date.',
  coordinator: 'Every project review in the department, from Review 0 to the Final Review.',
  panel: 'Reviews of the projects on your panel.',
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

  const canAdd = projects.some((p) => canEditReview(user, teamsById[p.teamId], p));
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
        actions={canAdd && <Link to={`${base}/reviews/new`} className="btn btn-primary"><i className="bi bi-plus-lg" /> Add review</Link>}
      />

      {!projects.length ? (
        <Card><EmptyState icon="bi-clipboard-check" title="No projects yet" message="Reviews appear here once you are part of a project." /></Card>
      ) : (
        <>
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
              const editable = canEditReview(user, team, p);
              return (
                <div className="col-12" key={p.id}>
                  <Card
                    title={<Link to={`${base}/projects/${p.id}`} className="text-body">{p.title}</Link>}
                    subtitle={`${team?.name} · Guide: ${usersById[projectGuideId(p, team)]?.name || '—'} · ${pr.filter((r) => r.status === 'Completed').length} of ${REVIEW_STAGES.length} reviews done`}
                  >
                    <ReviewStages reviews={pr} base={base} onAdd={editable ? (s) => navigate(`${base}/reviews/new?project=${p.id}&stage=${encodeURIComponent(s)}`) : undefined} />
                  </Card>
                </div>
              );
            })}
          </div>

          <Card title="All review meetings" flush>
            <div className="tn-filterbar">
              <Segmented label="Filter by status" value={status} onChange={setStatus} options={['All', 'Scheduled', 'Completed', 'Postponed'].map((s) => ({ value: s, label: s, count: s === 'All' ? reviews.length : reviews.filter((r) => r.status === s).length }))} />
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
                    <tr><th>Review</th><th>Project</th><th>Date</th><th>Status</th><th>Average marks</th><th>Open changes</th><th>Files</th></tr>
                  </thead>
                  <tbody>
                    {list.map((r) => {
                      const t = reviewTotals(r);
                      return (
                        <tr key={r.id}>
                          <td data-label="Review"><Link to={`${base}/reviews/${r.id}`} className="fw-semi">{r.stage}</Link></td>
                          <td data-label="Project">{projectTitle(r.projectId)}</td>
                          <td data-label="Date" className="text-nowrap">{formatDate(r.date)}</td>
                          <td data-label="Status"><ReviewStatusBadge status={r.status} /></td>
                          <td data-label="Average marks">{t.graded ? `${t.average} / ${r.maxMarks}` : '—'}</td>
                          <td data-label="Open changes">{openRequirements(r) || '—'}</td>
                          <td data-label="Files">{r.attachments.length || '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : <EmptyState icon="bi-funnel" title="No reviews match" message={reviews.length ? 'Try a different filter.' : canAdd ? 'Add the first review meeting with the button above.' : 'No review meetings have been recorded yet.'} />}
          </Card>
        </>
      )}
    </>
  );
}
