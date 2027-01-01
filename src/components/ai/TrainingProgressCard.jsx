import { useEffect, useState } from 'react';
import { Card } from '../common/Card';
import { ProgressBar } from '../common/Progress';
import { aiService } from '../../services/aiService';

const pct = (n, d) => (d ? Math.round((n / d) * 100) : 0);

/** parts: [[have, need, label], …] – the model can be retrained when every part is met. */
function DataRow({ label, parts, testId }) {
  const enough = parts.every(([have, need]) => have >= need);
  const value = Math.min(...parts.map(([have, need]) => pct(have, need)));
  return (
    <div className="mb-3" data-testid={testId}>
      <div className="d-flex justify-content-between align-items-baseline gap-2">
        <span className="fw-semibold small">{label}</span>
        <span className={`badge ${enough ? 'bg-success-subtle text-success-emphasis' : 'bg-secondary-subtle text-secondary-emphasis'}`}>{enough ? 'Enough to retrain' : 'Not enough yet'}</span>
      </div>
      <div className="small-xs tn-muted tabular mt-1">{parts.map(([have, need, what]) => `${have} of ${need} ${what}`).join(' · ')}</div>
      <ProgressBar value={value} size="sm" tone={enough ? 'bg-success' : undefined} label={`${label} data collected`} />
    </div>
  );
}

/** Coordinator dashboard: how many students and teams agreed to model training, and how much real data there is. */
export function TrainingProgressCard() {
  const [data, setData] = useState(null);
  const [showTeams, setShowTeams] = useState(false);

  useEffect(() => {
    let live = true;
    aiService.trainingProgress().then((d) => live && setData(d)).catch(() => {});
    return () => { live = false; };
  }, []);

  if (!data) return null; // demo mode, or the request failed
  const ready = data.teams.filter((t) => t.ready).length;
  return (
    <div data-testid="training-progress">
      <Card title="Model training data" subtitle="Students who agreed under Profile → Privacy" className="mb-4">
        <div className="row g-3 mb-3">
          <div className="col-6">
            <div className="h4 mb-0 tabular">{data.studentsAgreed}<span className="tn-muted fs-6"> / {data.students}</span></div>
            <div className="small-xs tn-muted">students agreed</div>
          </div>
          <div className="col-6">
            <div className="h4 mb-0 tabular">{ready}<span className="tn-muted fs-6"> / {data.teams.length}</span></div>
            <div className="small-xs tn-muted">teams fully agreed</div>
          </div>
        </div>
        <DataRow label="Task delay model" testId="data-tasks" parts={[
          [data.taskDelay.tasks, data.taskDelay.need.tasks, 'finished tasks'],
          [data.taskDelay.late, data.taskDelay.need.late, 'late'],
          [data.taskDelay.projects, data.taskDelay.need.projects, 'projects'],
        ]} />
        <DataRow label="Project risk model" testId="data-projects" parts={[
          [data.projectRisk.projects, data.projectRisk.need.projects, 'completed projects'],
          [data.projectRisk.poor, data.projectRisk.need.poor, 'weak or late'],
        ]} />
        {data.teams.length > 0 && (
          <>
            <button type="button" className="btn btn-link btn-sm p-0" onClick={() => setShowTeams((v) => !v)} aria-expanded={showTeams}>
              {showTeams ? 'Hide teams' : 'Show teams'}
            </button>
            {showTeams && (
              <ul className="list-unstyled small mt-2 mb-0" data-testid="training-teams">
                {data.teams.map((t) => (
                  <li key={t.teamId} className="d-flex justify-content-between py-1 border-bottom">
                    <span className="text-truncate">{t.name}</span>
                    <span className={`tabular text-nowrap ${t.ready ? 'text-success' : 'tn-muted'}`}>{t.ready ? <><i className="bi bi-check-circle" /> all agreed</> : `${t.agreed} of ${t.members} agreed`}</span>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
        <p className="small-xs tn-faint mt-3 mb-0">
          Consent is optional and doesn&rsquo;t affect marks. Only whole teams count, and only finished work. Numbers only &ndash; it never shows which student agreed.
        </p>
      </Card>
    </div>
  );
}
