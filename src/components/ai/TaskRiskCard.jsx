import { Card } from '../common/Card';
import { useAi, useAiTrainingNote } from '../../context/AiContext';
import { RiskBadge } from './RiskBadge';

/** Task details: the delay prediction and why. */
export function TaskRiskCard({ task }) {
  const { enabled, taskRisk } = useAi();
  const note = useAiTrainingNote('taskDelay');
  const risk = taskRisk[task.id];
  if (!enabled || !risk) return null;
  return (
    <div data-testid="task-risk">
    <Card title="Delay risk" subtitle="Chance this task misses its deadline" className="mb-4">
      <div className="d-flex align-items-center gap-2 mb-2">
        <RiskBadge risk={risk} showLow />
        <span className="h5 mb-0 tabular">{risk.probability}%</span>
      </div>
      {risk.reasons?.length > 0 ? (
        <ul className="small mb-2 ps-3">{risk.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
      ) : <p className="small tn-muted mb-2">Nothing stands out: it looks on track.</p>}
      <p className="small-xs tn-faint mb-0"><i className="bi bi-stars" /> {note}</p>
    </Card>
    </div>
  );
}
