import { PRIORITY_META, STATUS_META } from '../../utils/constants';

export function StatusBadge({ status }) {
  const meta = STATUS_META[status] || STATUS_META['To Do'];
  return (
    <span className={`tn-badge ${meta.cls}`}>
      <i className={`bi ${meta.icon}`} aria-hidden="true" />
      {status}
    </span>
  );
}

export function PriorityBadge({ priority }) {
  const meta = PRIORITY_META[priority] || PRIORITY_META.Medium;
  return (
    <span className={`tn-priority ${meta.cls}`}>
      <i className={`bi ${meta.icon}`} aria-hidden="true" />
      {priority}
    </span>
  );
}

const PROJECT_TONE = { Planning: 'neutral', Active: 'primary', 'On Hold': 'blocked', Completed: 'done' };

export function ProjectStatusBadge({ status }) {
  return <span className={`tn-badge ${PROJECT_TONE[status] || 'neutral'}`}>{status}</span>;
}

const REVIEW_TONE = { Pending: ['neutral', 'bi-hourglass-split'], Approved: ['done', 'bi-patch-check-fill'], 'Needs Revision': ['blocked', 'bi-arrow-counterclockwise'] };

export function ReviewBadge({ status }) {
  const [tone, icon] = REVIEW_TONE[status] || REVIEW_TONE.Pending;
  return (
    <span className={`tn-badge ${tone}`}>
      <i className={`bi ${icon}`} aria-hidden="true" />
      {status}
    </span>
  );
}

const REVIEW_MEETING_TONE = { Completed: 'done', Scheduled: 'progress', Postponed: 'blocked', Requested: 'todo' };

/** Status of a project review meeting (Requested / Scheduled / Completed / Postponed). */
export function ReviewStatusBadge({ status }) {
  return <span className={`tn-badge ${REVIEW_MEETING_TONE[status] || 'neutral'}`}>{status}</span>;
}
