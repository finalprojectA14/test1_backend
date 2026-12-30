import { useEffect, useState } from 'react';
import { aiService } from '../../services/aiService';
import { useAi, useAiTrainingNote } from '../../context/AiContext';
import { Person } from '../common/Avatar';
import { useData } from '../../hooks/useData';

/** Task form: who is most likely to finish this task on time (team leader, live API only). */
export function AssigneeSuggestions({ values, onPick }) {
  const { enabled } = useAi();
  const { usersById } = useData();
  const note = useAiTrainingNote('taskDelay');
  const [rows, setRows] = useState(null);
  const { projectId, deadline, priority, title, description, dependencies, subtasks } = values;
  const subtaskCount = subtasks?.length || 0;
  const depKey = (dependencies || []).join(',');

  useEffect(() => {
    if (!enabled || !projectId || !deadline) { setRows(null); return undefined; }
    let alive = true;
    const timer = setTimeout(() => {
      aiService.assigneeSuggestions({ projectId, deadline, priority, title, description: description || '', subtasks: subtaskCount, dependencyIds: depKey ? depKey.split(',') : [] })
        .then((r) => { if (alive) setRows(r); })
        .catch(() => { if (alive) setRows(null); });
    }, 400);
    return () => { alive = false; clearTimeout(timer); };
  }, [enabled, projectId, deadline, priority, title, description, subtaskCount, depKey]);

  if (!enabled || !rows?.length) return null;
  return (
    <div className="tn-callout info mt-2 d-block" data-testid="assignee-suggestions">
      <div className="fw-semibold small mb-2"><i className="bi bi-stars" /> Suggested members (most likely to finish on time)</div>
      <ul className="list-unstyled mb-2">
        {rows.slice(0, 3).map((r) => (
          <li key={r.userId} className="d-flex align-items-center justify-content-between gap-2 mb-2">
            <div className="min-w-0">
              <Person user={usersById[r.userId]} meta={`${r.onTimeProbability}% on time${r.reasons?.length ? ` · ${r.reasons.join(' · ')}` : ''}`} />
            </div>
            <button type="button" className="btn btn-light btn-sm" onClick={() => onPick(r.userId)} aria-label={`Assign to ${usersById[r.userId]?.name || 'this member'}`}>Assign</button>
          </li>
        ))}
      </ul>
      <div className="small-xs tn-faint">{note}</div>
    </div>
  );
}
