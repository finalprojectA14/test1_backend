import api, { request, ServiceError } from './api';
import { mockDb } from './mockDb';
import { uid } from '../utils/helpers';
import { projectGuideId } from '../utils/guides';

const nameOf = (id) => mockDb.find('users', id)?.name || 'Someone';

/** Record a guide change and tell the new guide, the previous guide and (if someone else changed it) the leader. */
function announceGuideChange(project, fromId, actorId) {
  const team = mockDb.find('teams', project.teamId);
  const toId = projectGuideId(project, team);
  if (!toId || toId === fromId) return;
  mockDb.logActivity({ userId: actorId, projectId: project.id, type: 'project', message: `made ${nameOf(toId)} the guide of “${project.title}”` });
  if (toId !== actorId) mockDb.notify({ userId: toId, title: 'New project to guide', message: `You are now the guide for “${project.title}” (${team?.name}).`, type: 'info', link: `projects/${project.id}` });
  if (fromId && fromId !== actorId) mockDb.notify({ userId: fromId, title: 'Guide changed', message: `${nameOf(toId)} is now the guide for “${project.title}”.`, type: 'info', link: 'projects' });
  if (team?.leaderId && team.leaderId !== actorId) mockDb.notify({ userId: team.leaderId, title: 'Guide changed', message: `${nameOf(toId)} is now the guide for “${project.title}”.`, type: 'info', link: `projects/${project.id}` });
}

export const projectService = {
  list() {
    return request({ api: () => api.get('/projects'), mock: () => mockDb.all('projects') });
  },

  get(id) {
    return request({ api: () => api.get(`/projects/${id}`), mock: () => mockDb.find('projects', id) });
  },

  create(values, actorId) {
    return request({
      api: () => api.post('/projects', values),
      mock: () => {
        const team = mockDb.find('teams', values.teamId);
        const guideId = values.guideId || team?.facultyId || null;
        const project = mockDb.insert('projects', { id: uid('p'), ...values, guideId, createdBy: actorId, createdAt: new Date().toISOString() });
        mockDb.logActivity({ userId: actorId, projectId: project.id, type: 'project', message: `created project “${project.title}”` });
        team?.members.filter((m) => m.userId !== actorId).forEach((m) =>
          mockDb.notify({ userId: m.userId, title: 'New project', message: `You were added to “${project.title}”.`, type: 'info', link: `projects/${project.id}` }),
        );
        if (guideId) mockDb.notify({ userId: guideId, title: 'New project to guide', message: `${team?.name} created “${project.title}” and chose you as its guide.`, type: 'info', link: `projects/${project.id}` });
        return project;
      },
    });
  },

  update(id, values, actorId) {
    return request({
      api: () => api.put(`/projects/${id}`, values),
      mock: () => {
        const before = mockDb.find('projects', id);
        const fromGuide = projectGuideId(before, mockDb.find('teams', before.teamId));
        const completing = values.status === 'Completed' && before.status !== 'Completed';
        const project = mockDb.update('projects', id, { ...values, ...(completing ? { completedAt: new Date().toISOString() } : {}) });
        mockDb.logActivity({ userId: actorId, projectId: id, type: completing ? 'complete' : 'project', message: completing ? `marked project “${project.title}” as completed` : `updated project “${project.title}”` });
        announceGuideChange(project, fromGuide, actorId);
        if (completing) {
          const team = mockDb.find('teams', project.teamId);
          mockDb.notify({ userId: projectGuideId(project, team), title: 'Project completed', message: `${team?.name} completed “${project.title}”.`, type: 'complete', link: 'completion' });
        }
        return project;
      },
    });
  },

  /** Team leader or coordinator: choose the faculty guide of one project. */
  setGuide(id, guideId, actorId) {
    return request({
      api: () => api.put(`/projects/${id}/guide`, { guideId }),
      mock: () => {
        const before = mockDb.find('projects', id);
        const guide = mockDb.find('users', guideId);
        if (!guide || guide.role !== 'faculty') throw new ServiceError('Choose a faculty guide.', 422);
        const fromGuide = projectGuideId(before, mockDb.find('teams', before.teamId));
        const project = mockDb.update('projects', id, { guideId });
        announceGuideChange(project, fromGuide, actorId);
        return project;
      },
    });
  },

  remove(id, actorId) {
    return request({
      api: () => api.delete(`/projects/${id}`),
      mock: () => {
        const project = mockDb.find('projects', id);
        mockDb.remove('projects', id);
        mockDb.removeWhere('tasks', (t) => t.projectId === id);
        mockDb.logActivity({ userId: actorId, type: 'project', message: `deleted project “${project?.title}”` });
        return { ok: true };
      },
    });
  },
};
