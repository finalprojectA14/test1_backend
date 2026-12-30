import { Link } from 'react-router-dom';
import { Card } from '../common/Card';
import { useData } from '../../hooks/useData';
import { useRoleBase } from '../../hooks/useRoleBase';
import { useAi, useAiTrainingNote } from '../../context/AiContext';
import { RiskBadge } from './RiskBadge';

/** Dashboard card: active projects ranked by predicted risk of finishing late or with weak review marks. */
export function ProjectRiskCard({ limit = 5 }) {
  const { enabled, projectRisk } = useAi();
  const { projectsById } = useData();
  const base = useRoleBase();
  const note = useAiTrainingNote('projectRisk');
  const rows = Object.values(projectRisk).filter((r) => projectsById[r.projectId]).sort((a, b) => b.probability - a.probability).slice(0, limit);
  if (!enabled || !rows.length) return null;
  return (
    <div data-testid="project-risk">
    <Card title="Project risk" subtitle="Chance of finishing late or with weak review marks" flush className="mb-4">
      <ul className="tn-list">
        {rows.map((r) => (
          <li key={r.projectId} className="tn-list-item">
            <div className="d-flex justify-content-between align-items-start gap-2">
              <div className="min-w-0">
                <Link to={`${base}/projects/${r.projectId}`} className="fw-semibold text-truncate d-block">{projectsById[r.projectId].title}</Link>
                {r.reasons?.length > 0 && <div className="small-xs tn-muted">{r.reasons.join(' · ')}</div>}
              </div>
              <div className="text-end text-nowrap">
                <RiskBadge risk={r} showLow />
                <div className="small-xs tn-muted tabular mt-1">{r.probability}%</div>
              </div>
            </div>
          </li>
        ))}
      </ul>
      <p className="small-xs tn-faint px-3 py-2 mb-0"><i className="bi bi-stars" /> {note}</p>
    </Card>
    </div>
  );
}
