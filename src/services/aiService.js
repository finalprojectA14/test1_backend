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
  assigneeSuggestions: (values) => call(() => api.post('/ai/assignee-suggestions', values)),
};
