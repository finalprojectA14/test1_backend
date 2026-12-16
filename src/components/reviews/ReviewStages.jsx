import { Link } from 'react-router-dom';
import { REVIEW_STAGES } from '../../utils/constants';
import { formatDate } from '../../utils/helpers';
import { reviewTotals } from '../../utils/reviews';

/** Review 0 … Final Review tracker for one project. Each recorded stage links to its details. */
export function ReviewStages({ reviews, base, onAdd }) {
  return (
    <div className="tn-stages" role="list" aria-label="Review stages">
      {REVIEW_STAGES.map((stage) => {
        const r = reviews.find((x) => x.stage === stage);
        if (!r) {
          return onAdd ? (
            <button key={stage} type="button" role="listitem" className="tn-stage empty text-start" onClick={() => onAdd(stage)}>
              <div className="tn-stage-name"><i className="bi bi-plus-circle" aria-hidden="true" />{stage}</div>
              <div className="tn-stage-meta">Add meeting details</div>
            </button>
          ) : (
            <div key={stage} role="listitem" className="tn-stage empty">
              <div className="tn-stage-name"><i className="bi bi-circle" aria-hidden="true" />{stage}</div>
              <div className="tn-stage-meta">Not scheduled</div>
            </div>
          );
        }
        const done = r.status === 'Completed';
        const t = reviewTotals(r);
        return (
          <Link key={stage} role="listitem" to={`${base}/reviews/${r.id}`} className={`tn-stage ${done ? 'done' : r.status === 'Scheduled' ? 'scheduled' : ''}`}>
            <div className="tn-stage-name"><i className={`bi ${done ? 'bi-check-circle-fill' : r.status === 'Scheduled' ? 'bi-calendar-event' : 'bi-pause-circle'}`} aria-hidden="true" />{stage}</div>
            <div className="tn-stage-meta">{done && t.graded ? `Avg ${t.average}/${r.maxMarks} · ` : `${r.status} · `}{formatDate(r.date)}</div>
          </Link>
        );
      })}
    </div>
  );
}
