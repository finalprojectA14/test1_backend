/**
 * Panel suggestions. A suggestion is visible to the whole team ('team'), or privately
 * to the team leader ('leader') or one member ('member') – plus its author.
 * Live API endpoints: GET/POST /suggestions, PATCH /suggestions/:id/acknowledge, DELETE /suggestions/:id.
 */
import api, { request, ServiceError } from './api';
import { mockDb } from './mockDb';
import { uid } from '../utils/helpers';

export const suggestionService = {
  /** In live mode the backend filters by visibility; the mock filters with canSeeSuggestion in the UI scope. */
  list() {
    return request({ api: () => api.get('/suggestions'), mock: () => mockDb.all('suggestions') });
  },

  create(values, actorId) {
    return request({
      api: () => api.post('/suggestions', values),
      mock: () => {
        const project = mockDb.find('projects', values.projectId);
        const team = mockDb.find('teams', project?.teamId);
        if (!team) throw new ServiceError('Choose a project.', 400);
        const recipientId = values.visibility === 'leader' ? team.leaderId : values.visibility === 'member' ? values.recipientId : null;
        if (values.visibility === 'member' && !team.members.some((m) => m.userId === recipientId)) throw new ServiceError('Choose a member of this team.', 400);
        const s = mockDb.insert('suggestions', {
          id: uid('sg'),
          projectId: project.id,
          teamId: team.id,
          authorId: actorId,
          visibility: values.visibility,
          recipientId,
          text: values.text.trim(),
          createdAt: new Date().toISOString(),
          acknowledged: false,
        });
        const author = mockDb.find('users', actorId);
        const targets = recipientId ? [recipientId] : team.members.map((m) => m.userId);
        targets.forEach((userId) => mockDb.notify({
          userId,
          title: 'Panel suggestion',
          message: `${author?.name} ${recipientId ? 'sent you a private suggestion' : `posted a suggestion for ${team.name}`} on “${project.title}”.`,
          type: 'suggestion',
          link: 'suggestions',
        }));
        return s;
      },
    });
  },

  acknowledge(id, actorId) {
    return request({
      api: () => api.patch(`/suggestions/${id}/acknowledge`),
      mock: () => {
        const s = mockDb.update('suggestions', id, (x) => ({ acknowledged: !x.acknowledged, acknowledgedBy: actorId, acknowledgedAt: new Date().toISOString() }));
        if (s.acknowledged) {
          const who = mockDb.find('users', actorId);
          mockDb.notify({ userId: s.authorId, title: 'Suggestion addressed', message: `${who?.name} marked your suggestion as addressed.`, type: 'suggestion', link: 'suggestions' });
        }
        return s;
      },
    });
  },

  remove(id) {
    return request({
      api: () => api.delete(`/suggestions/${id}`),
      mock: () => { mockDb.remove('suggestions', id); return { ok: true }; },
    });
  },
};
