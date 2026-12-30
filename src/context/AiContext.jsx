import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { useData } from '../hooks/useData';
import { useAuth } from '../hooks/useAuth';
import { aiService } from '../services/aiService';
import { isApiEnabled } from '../services/api';

const EMPTY = { enabled: false, writingEnabled: false, status: null, taskRisk: {}, projectRisk: {} };
const AiContext = createContext(EMPTY);

/**
 * Loads the model predictions once per data refresh (live API only). A failure only hides the AI hints:
 * it never blocks the rest of the app.
 */
export function AiProvider({ children }) {
  const { user } = useAuth();
  const { tasks, projects, reviews } = useData();
  const [state, setState] = useState(EMPTY);

  useEffect(() => {
    if (!isApiEnabled || !user) { setState(EMPTY); return undefined; }
    let alive = true;
    const byId = (list, key) => Object.fromEntries((list || []).map((x) => [x[key], x]));
    Promise.all([
      aiService.status().catch(() => null),
      aiService.taskRisk().catch(() => null),
      aiService.projectRisk().catch(() => null),
    ]).then(([status, taskRisk, projectRisk]) => {
      if (!alive) return;
      setState({ enabled: Boolean(status?.models?.taskDelay || status?.models?.projectRisk), writingEnabled: Boolean(status?.writing?.enabled), status, taskRisk: byId(taskRisk, 'taskId'), projectRisk: byId(projectRisk, 'projectId') });
    });
    return () => { alive = false; };
  }, [user, tasks, projects, reviews]);

  const value = useMemo(() => state, [state]);
  return <AiContext.Provider value={value}>{children}</AiContext.Provider>;
}

export const useAi = () => useContext(AiContext);

/** "trained on sample data" until a model is retrained on real data. */
export function useAiTrainingNote(model = 'taskDelay') {
  const { status } = useAi();
  const info = status?.models?.[model];
  if (!info) return '';
  if (info.dataKind === 'synthetic') return 'AI estimate from a model trained on sample data – treat it as a hint.';
  if (info.dataKind === 'mixed') return `AI estimate from a model trained on ${info.rows} past records (partly sample data).`;
  return `AI estimate from a model trained on ${info.rows} past records.`;
}
