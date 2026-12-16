import { Link } from 'react-router-dom';
import { useData } from '../../hooks/useData';
import { ReviewStatusBadge } from '../common/Badges';
import { daysUntil } from '../../utils/helpers';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Scheduled review meetings, soonest first, as a date-tile list. */
export function UpcomingReviews({ reviews, base, limit = 5 }) {
  const { projectsById } = useData();
  const items = reviews.filter((r) => r.status === 'Scheduled').sort((a, b) => a.date.localeCompare(b.date)).slice(0, limit);
  if (!items.length) return <p className="small tn-muted m-0 px-4 py-3">No review meetings scheduled.</p>;
  return (
    <ul className="tn-list">
      {items.map((r) => {
        const d = new Date(`${r.date}T00:00:00`);
        const n = daysUntil(r.date);
        return (
          <li key={r.id}>
            <Link to={`${base}/reviews/${r.id}`} className="tn-list-item">
              <div className={`tn-date-tile ${n < 0 ? 'overdue' : n <= 7 ? 'soon' : ''}`}><div className="d">{d.getDate()}</div><div className="m">{MONTHS[d.getMonth()]}</div></div>
              <div className="flex-grow-1 min-w-0">
                <div className="fw-semi small">{r.stage}</div>
                <div className="small-xs tn-muted text-truncate">{projectsById[r.projectId]?.title}{r.venue ? ` · ${r.venue}` : ''}</div>
              </div>
              {n < 0 ? <span className="tn-badge overdue">Date passed</span> : <ReviewStatusBadge status={r.status} />}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
