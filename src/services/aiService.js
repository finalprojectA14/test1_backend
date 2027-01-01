import api, { isApiEnabled } from './api';

/**
 * Predictions from the backend's trained models (/api/ai). Only available with the live API:
 * demo mode has no models, so every call resolves to null and the AI hints stay hidden.
 */
const call = async (fn) => (isApiEnabled ? (await fn()).data : null);

export const aiService = {
  status: () => call(() => api.get('/ai/status')),
  taskRisk: () => call(() => api.get('/ai/task-risk')),
  projectRisk: () => call(() => api.get('/ai/project-risk')),
  /** Coordinator: consent counts (never names) and how much real training data there is so far. */
  trainingProgress: () => call(() => api.get('/ai/training-progress')),
  assigneeSuggestions: (values) => call(() => api.post('/ai/assignee-suggestions', values)),
  /** Writing help (Claude): { kind, projectId?, reviewId?, title?, text? } → { text, truncated, remainingToday }. */
  write: (values) => call(() => api.post('/ai/write', values, { timeout: 90000 })),
};
