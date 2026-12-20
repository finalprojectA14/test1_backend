/**
 * Project review meetings (Review 0 … Final Review).
 * Live API endpoints: GET/POST /reviews, PUT/DELETE /reviews/:id,
 * POST /reviews/:id/attachments (multipart), DELETE /reviews/:id/attachments/:attachmentId.
 */
import api, { request, ServiceError } from './api';
import { mockDb } from './mockDb';
import { fileStore } from './fileStore';
import { uid } from '../utils/helpers';
import { projectGuideId } from '../utils/guides';

const teamOf = (projectId) => mockDb.find('teams', mockDb.find('projects', projectId)?.teamId);

/** Tell everyone involved in the project (team, project guide, panel, coordinators) except the actor. */
function notifyAll(projectId, actorId, { title, message, link }) {
  const team = teamOf(projectId);
  if (!team) return;
  const coordinators = mockDb.where('users', (u) => u.role === 'coordinator').map((u) => u.id);
  const guide = projectGuideId(mockDb.find('projects', projectId), team);
  const ids = new Set([...team.members.map((m) => m.userId), guide, ...(team.panelIds || []), ...coordinators]);
  ids.delete(null);
  ids.delete(actorId);
  ids.forEach((userId) => mockDb.notify({ userId, title, message, type: 'review', link }));
}

const clean = (values) => ({
  stage: values.stage,
  status: values.status,
  date: values.date,
  mode: values.mode,
  venue: values.venue?.trim() || '',
  panelIds: values.panelIds || [],
  externalPanel: (values.externalPanel || []).map((x) => x.trim()).filter(Boolean),
  maxMarks: Number(values.maxMarks) || 0,
  comments: values.comments?.trim() || '',
  summary: values.summary?.trim() || '',
  requirementChanges: (values.requirementChanges || []).filter((r) => r.text.trim()).map((r) => ({ id: r.id || uid('rc'), text: r.text.trim(), done: Boolean(r.done) })),
});

export const reviewService = {
  list() {
    return request({ api: () => api.get('/reviews'), mock: () => mockDb.all('reviews') });
  },

  create(values, actorId) {
    return request({
      api: () => api.post('/reviews', values),
      mock: () => {
        if (mockDb.where('reviews', (r) => r.projectId === values.projectId && r.stage === values.stage).length) {
          throw new ServiceError(`${values.stage} already exists for this project.`, 409);
        }
        const now = new Date().toISOString();
        const review = mockDb.insert('reviews', {
          id: uid('r'),
          projectId: values.projectId,
          ...clean(values),
          marks: values.marks || [],
          attachments: [],
          createdBy: actorId,
          createdAt: now,
          updatedAt: now,
        });
        const project = mockDb.find('projects', values.projectId);
        mockDb.logActivity({ userId: actorId, projectId: project.id, type: 'review', message: `added ${review.stage} meeting details for “${project.title}”` });
        notifyAll(project.id, actorId, { title: `${review.stage} ${review.status === 'Completed' ? 'recorded' : 'scheduled'}`, message: `${review.stage} for “${project.title}” on ${review.date}.`, link: `reviews/${review.id}` });
        return review;
      },
    });
  },

  update(id, values, actorId) {
    return request({
      api: () => api.put(`/reviews/${id}`, values),
      mock: () => {
        const existing = mockDb.find('reviews', id);
        if (!existing) throw new ServiceError('This review no longer exists.', 404);
        if (values.stage !== existing.stage && mockDb.where('reviews', (r) => r.id !== id && r.projectId === existing.projectId && r.stage === values.stage).length) {
          throw new ServiceError(`${values.stage} already exists for this project.`, 409);
        }
        const patch = { ...clean(values), updatedAt: new Date().toISOString() };
        if (values.marks) patch.marks = values.marks;
        const review = mockDb.update('reviews', id, patch);
        const project = mockDb.find('projects', review.projectId);
        mockDb.logActivity({ userId: actorId, projectId: project.id, type: 'review', message: `updated ${review.stage} details for “${project.title}”` });
        if (existing.status !== 'Completed' && review.status === 'Completed') {
          notifyAll(project.id, actorId, { title: `${review.stage} completed`, message: `Marks, comments and the summary for ${review.stage} of “${project.title}” are available.`, link: `reviews/${review.id}` });
        }
        return review;
      },
    });
  },

  remove(id, actorId) {
    return request({
      api: () => api.delete(`/reviews/${id}`),
      mock: async () => {
        const review = mockDb.find('reviews', id);
        if (!review) return { ok: true };
        await Promise.all(review.attachments.filter((a) => a.stored).map((a) => fileStore.remove(a.id).catch(() => {})));
        mockDb.remove('reviews', id);
        const project = mockDb.find('projects', review.projectId);
        mockDb.logActivity({ userId: actorId, projectId: review.projectId, type: 'review', message: `deleted ${review.stage} of “${project?.title}”` });
        return { ok: true };
      },
    });
  },

  toggleRequirement(id, rcId, actorId) {
    return request({
      api: () => api.post(`/reviews/${id}/requirements/${rcId}/toggle`),
      mock: () => {
        const review = mockDb.mutate('reviews', id, (r) => {
          const rc = r.requirementChanges.find((x) => x.id === rcId);
          if (rc) rc.done = !rc.done;
          r.updatedAt = new Date().toISOString();
        });
        const rc = review.requirementChanges.find((x) => x.id === rcId);
        mockDb.logActivity({ userId: actorId, projectId: review.projectId, type: 'review', message: `marked a ${review.stage} requirement change as ${rc?.done ? 'done' : 'pending'}` });
        return review;
      },
    });
  },

  /** payload: { file: File, kind: 'Presentation' | 'Report' | … } */
  addAttachment(id, { file, kind }, actorId) {
    return request({
      api: () => {
        const form = new FormData();
        form.append('file', file);
        form.append('kind', kind);
        return api.post(`/reviews/${id}/attachments`, form, { headers: { 'Content-Type': 'multipart/form-data' } });
      },
      mock: async () => {
        const attachmentId = uid('ra');
        await fileStore.put(attachmentId, file);
        const review = mockDb.mutate('reviews', id, (r) => {
          r.attachments.push({ id: attachmentId, name: file.name, size: file.size, type: file.type || 'application/octet-stream', kind, uploadedBy: actorId, uploadedAt: new Date().toISOString(), stored: true });
          r.updatedAt = new Date().toISOString();
        });
        mockDb.logActivity({ userId: actorId, projectId: review.projectId, type: 'evidence', message: `attached “${file.name}” to ${review.stage}` });
        return review;
      },
    });
  },

  removeAttachment(id, attachmentId, actorId) {
    return request({
      api: () => api.delete(`/reviews/${id}/attachments/${attachmentId}`),
      mock: async () => {
        await fileStore.remove(attachmentId).catch(() => {});
        let name = '';
        const review = mockDb.mutate('reviews', id, (r) => {
          name = r.attachments.find((a) => a.id === attachmentId)?.name || '';
          r.attachments = r.attachments.filter((a) => a.id !== attachmentId);
        });
        mockDb.logActivity({ userId: actorId, projectId: review.projectId, type: 'evidence', message: `removed “${name}” from ${review.stage}` });
        return review;
      },
    });
  },

  /** Returns a Blob for the attachment, or null when only its details were saved (sample data). */
  async fetchAttachment(reviewId, attachment) {
    if (!attachment.stored && !attachment.url) return null;
    return request({
      api: () => api.get(`/reviews/${reviewId}/attachments/${attachment.id}`, { responseType: 'blob' }),
      mock: async () => (await fileStore.get(attachment.id)) || null,
    });
  },
};
