import { useNavigate } from 'react-router-dom';
import { useData } from '../../hooks/useData';
import { useRoleBase } from '../../hooks/useRoleBase';
import { timeAgo } from '../../utils/helpers';

export const NOTIF_META = {
  deadline: ['bi-alarm', 'tone-accent'],
  overdue: ['bi-exclamation-octagon', 'tone-overdue'],
  comment: ['bi-chat-left-text', 'tone-primary'],
  review: ['bi-patch-check', 'tone-done'],
  assign: ['bi-person-check', 'tone-progress'],
  evidence: ['bi-paperclip', 'tone-accent'],
  blocked: ['bi-slash-circle', 'tone-blocked'],
  complete: ['bi-check2-circle', 'tone-done'],
  status: ['bi-arrow-repeat', 'tone-progress'],
  suggestion: ['bi-chat-square-quote', 'tone-accent'],
  info: ['bi-info-circle', 'tone-primary'],
};

export function NotificationList({ items, compact = false, onNavigate, showActions = false }) {
  const { actions } = useData();
  const base = useRoleBase();
  const navigate = useNavigate();

  const open = (n) => {
    if (!n.read) actions.markNotificationRead(n.id);
    if (n.link) navigate(`${base}/${n.link}`);
    onNavigate?.();
  };

  return (
    <div>
      {items.map((n) => {
        const [icon, tone] = NOTIF_META[n.type] || NOTIF_META.info;
        return (
          <div key={n.id} className={`tn-notif ${n.read ? '' : 'unread'}`}>
            <span className={`tn-stat-icon ${tone}`} style={{ width: 34, height: 34 }}><i className={`bi ${icon}`} aria-hidden="true" /></span>
            <button type="button" className="flex-grow-1 text-start bg-transparent border-0 p-0 min-w-0" onClick={() => open(n)}>
              <div className="tn-notif-title">{n.title}</div>
              <div className={`tn-notif-msg ${compact ? 'text-truncate' : ''}`}>{n.message}</div>
              <div className="small-xs tn-faint mt-1">{timeAgo(n.createdAt)}</div>
            </button>
            {showActions && (
              <div className="d-flex gap-1 align-items-start">
                {!n.read && (
                  <button type="button" className="btn btn-ghost btn-icon btn-sm" title="Mark as read" aria-label="Mark as read" onClick={() => actions.markNotificationRead(n.id)}>
                    <i className="bi bi-check2" />
                  </button>
                )}
                <button type="button" className="btn btn-ghost btn-icon btn-sm" title="Delete" aria-label="Delete notification" onClick={() => actions.deleteNotification(n.id)}>
                  <i className="bi bi-trash3" />
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
