/**
 * Project review meetings (Review 0 … Final Review).
 * Live API endpoints:
 *   GET /reviews · POST /reviews (coordinator schedules) · PUT/DELETE /reviews/:id
 *   POST /reviews/request (team leader requests a review date)
 *   POST /reviews/:id/date-request (team leader asks for another date)
 *   POST /reviews/:id/date-request/resolve { accept } (coordinator)
 *   PUT /reviews/:id/evaluations/:section[/:evaluatorId] (panel member / guide / coordinator)
 *   POST /reviews/:id/attachments (multipart) · DELETE /reviews/:id/attachments/:attachmentId
 */
import api, { request, ServiceError } from './api';
import { mockDb } from './mockDb';
import { fileStore } from './fileStore';
import { uid } from '../utils/helpers';
import { projectGuideId } from '../utils/guides';
import { canEditEvaluation, canRemoveReviewFile, canRequestReview, canScheduleReview, canToggleRequirement, canUploadReviewFile } from '../utils/permissions';
import { findEvaluation } from '../utils/reviews';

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

/** Tell the coordinators and the project's guide (a date request from the team leader). */
function notifyCoordinatorsAndGuide(projectId, actorId, { title, message, link }) {
  const project = mockDb.find('projects', projectId);
  const ids = new Set([...mockDb.where('users', (u) => u.role === 'coordinator').map((u) => u.id), projectGuideId(project, teamOf(projectId))]);
  ids.delete(null);
  ids.delete(undefined);
  ids.delete(actorId);
  ids.forEach((userId) => mockDb.notify({ userId, title, message, type: 'review', link }));
}

const me = (actorId) => mockDb.find('users', actorId);
const ctx = (review) => {
  const project = mockDb.find('projects', review.projectId);
  return { project, team: mockDb.find('teams', project?.teamId) };
};
const forbid = (message) => { throw new ServiceError(message, 403); };
const checkScore = (n, max) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= max;

const clean = (values) => ({
  stage: values.stage,
  status: values.status,
  date: values.date,
  mode: values.mode,
  venue: values.venue?.trim() || '',
  panelIds: values.panelIds || [],
  externalPanel: (values.externalPanel || []).map((x) => x.trim()).filter(Boolean),
  maxMarks: Number(values.maxMarks) || 0,
  summary: values.summary?.trim() || '',
  requirementChanges: (values.requirementChanges || []).filter((r) => r.text.trim()).map((r) => ({ id: r.id || uid('rc'), text: r.text.trim(), done: Boolean(r.done) })),
});

export const reviewService = {
  list() {
    return request({ api: () => api.get('/reviews'), mock: () => mockDb.all('reviews') });
  },

  /** The coordinator schedules a review meeting (date, venue, panel, maximum marks…). */
  create(values, actorId) {
    return request({
      api: () => api.post('/reviews', values),
      mock: () => {
        if (!canScheduleReview(me(actorId))) forbid('Only the project coordinator schedules reviews.');
        if (mockDb.where('reviews', (r) => r.projectId === values.projectId && r.stage === values.stage).length) {
          throw new ServiceError(`${values.stage} already exists for this project.`, 409);
        }
        const now = new Date().toISOString();
        const review = mockDb.insert('reviews', {
          id: uid('r'),
          projectId: values.projectId,
          ...clean(values),
          evaluations: [],
          dateRequest: null,
          attachments: [],
          createdBy: actorId,
          createdAt: now,
          updatedAt: now,
        });
        const project = mockDb.find('projects', values.projectId);
        mockDb.logActivity({ userId: actorId, projectId: project.id, type: 'review', message: `scheduled ${review.stage} for “${project.title}”` });
        notifyAll(project.id, actorId, { title: `${review.stage} ${review.status === 'Completed' ? 'recorded' : 'scheduled'}`, message: `${review.stage} for “${project.title}” on ${review.date}.`, link: `reviews/${review.id}` });
        return review;
      },
    });
  },

  /** The team leader asks the coordinator for a review: { projectId, stage, date, mode, note }. */
  requestReview(values, actorId) {
    return request({
      api: () => api.post('/reviews/request', values),
      mock: () => {
        const project = mockDb.find('projects', values.projectId);
        if (!project || !canRequestReview(me(actorId), teamOf(project.id))) forbid('Only the team leader can request a review for this project.');
        if (mockDb.where('reviews', (r) => r.projectId === values.projectId && r.stage === values.stage).length) {
          throw new ServiceError(`${values.stage} already exists for this project.`, 409);
        }
        const now = new Date().toISOString();
        const team = teamOf(project.id);
        const review = mockDb.insert('reviews', {
          id: uid('r'),
          projectId: project.id,
          stage: values.stage,
          status: 'Requested',
          date: values.date,
          mode: values.mode || 'Offline',
          venue: '',
          panelIds: team?.panelIds ? [...team.panelIds] : [],
          externalPanel: [],
          maxMarks: 10,
          evaluations: [],
          requirementChanges: [],
          attachments: [],
          summary: '',
          dateRequest: { date: values.date, note: values.note?.trim() || '', requestedBy: actorId, requestedAt: now },
          createdBy: actorId,
          createdAt: now,
          updatedAt: now,
        });
        mockDb.logActivity({ userId: actorId, projectId: project.id, type: 'review', message: `requested ${review.stage} for “${project.title}” on ${review.date}` });
        notifyCoordinatorsAndGuide(project.id, actorId, { title: `${review.stage} requested`, message: `${me(actorId)?.name} asked for ${review.stage} of “${project.title}” on ${review.date}.`, link: `reviews/${review.id}` });
        return review;
      },
    });
  },

  /** The team leader asks for a different date for a review that is already scheduled: { date, note }. */
  requestDate(id, values, actorId) {
    return request({
      api: () => api.post(`/reviews/${id}/date-request`, values),
      mock: () => {
        const existing = mockDb.find('reviews', id);
        if (!existing) throw new ServiceError('This review no longer exists.', 404);
        const { project, team } = ctx(existing);
        if (!canRequestReview(me(actorId), team)) forbid('Only the team leader can request a review date.');
        if (existing.status === 'Completed') throw new ServiceError('This review is already completed.', 409);
        const review = mockDb.update('reviews', id, { dateRequest: { date: values.date, note: values.note?.trim() || '', requestedBy: actorId, requestedAt: new Date().toISOString() }, updatedAt: new Date().toISOString() });
        mockDb.logActivity({ userId: actorId, projectId: project.id, type: 'review', message: `asked to move ${review.stage} of “${project.title}” to ${values.date}` });
        notifyCoordinatorsAndGuide(project.id, actorId, { title: `New date requested for ${review.stage}`, message: `${me(actorId)?.name} asked to hold ${review.stage} of “${project.title}” on ${values.date}.`, link: `reviews/${review.id}` });
        return review;
      },
    });
  },

  /** The coordinator accepts (moves the review to the requested date) or declines a date request. */
  resolveDateRequest(id, accept, actorId) {
    return request({
      api: () => api.post(`/reviews/${id}/date-request/resolve`, { accept }),
      mock: () => {
        const existing = mockDb.find('reviews', id);
        if (!existing?.dateRequest) throw new ServiceError('There is no open date request for this review.', 404);
        if (!canScheduleReview(me(actorId))) forbid('Only the project coordinator arranges review dates.');
        const { project } = ctx(existing);
        const asked = existing.dateRequest;
        const patch = { dateRequest: null, updatedAt: new Date().toISOString() };
        if (accept) {
          patch.date = asked.date;
          if (existing.status === 'Requested' || existing.status === 'Postponed') patch.status = 'Scheduled';
        }
        const review = mockDb.update('reviews', id, patch);
        mockDb.logActivity({ userId: actorId, projectId: project.id, type: 'review', message: `${accept ? 'accepted' : 'declined'} the requested date for ${review.stage} of “${project.title}”` });
        mockDb.notify({ userId: asked.requestedBy, title: accept ? `${review.stage} scheduled` : `Date request declined`, message: accept ? `${review.stage} of “${project.title}” is scheduled for ${review.date}.` : `The coordinator could not hold ${review.stage} on ${asked.date}. They will arrange another date.`, type: 'review', link: `reviews/${review.id}` });
        if (accept) notifyAll(project.id, actorId, { title: `${review.stage} scheduled`, message: `${review.stage} for “${project.title}” on ${review.date}.`, link: `reviews/${review.id}` });
        return review;
      },
    });
  },

  /** The coordinator edits the meeting: date, status, venue, panel, maximum marks, requirement changes, summary. */
  update(id, values, actorId) {
    return request({
      api: () => api.put(`/reviews/${id}`, values),
      mock: () => {
        const existing = mockDb.find('reviews', id);
        if (!existing) throw new ServiceError('This review no longer exists.', 404);
        if (!canScheduleReview(me(actorId))) forbid('Only the project coordinator changes review details.');
        if (values.stage !== existing.stage && mockDb.where('reviews', (r) => r.id !== id && r.projectId === existing.projectId && r.stage === values.stage).length) {
          throw new ServiceError(`${values.stage} already exists for this project.`, 409);
        }
        const patch = { ...clean(values), updatedAt: new Date().toISOString() };
        if (existing.status === 'Requested' && patch.status !== 'Requested') patch.dateRequest = null;
        const review = mockDb.update('reviews', id, patch);
        const project = mockDb.find('projects', review.projectId);
        mockDb.logActivity({ userId: actorId, projectId: project.id, type: 'review', message: `updated ${review.stage} details for “${project.title}”` });
        if (existing.status === 'Requested' && review.status !== 'Requested') {
          notifyAll(project.id, actorId, { title: `${review.stage} scheduled`, message: `${review.stage} for “${project.title}” on ${review.date}.`, link: `reviews/${review.id}` });
        } else if (existing.status !== 'Completed' && review.status === 'Completed') {
          notifyAll(project.id, actorId, { title: `${review.stage} completed`, message: `Marks and comments for ${review.stage} of “${project.title}” can now be entered and viewed.`, link: `reviews/${review.id}` });
        }
        return review;
      },
    });
  },

  /**
   * Save one evaluation section: { marks: [{ userId, score }], comments }.
   * section 'panel' needs evaluatorId (the panel member); 'guide' and 'coordinator' don't.
   */
  saveEvaluation(id, section, evaluatorId, values, actorId) {
    return request({
      api: () => api.put(`/reviews/${id}/evaluations/${section}${section === 'panel' ? `/${evaluatorId}` : ''}`, values),
      mock: () => {
        const existing = mockDb.find('reviews', id);
        if (!existing) throw new ServiceError('This review no longer exists.', 404);
        const { project, team } = ctx(existing);
        const panelId = section === 'panel' ? evaluatorId : null;
        if (!canEditEvaluation(me(actorId), { review: existing, team, project, section, evaluatorId: panelId })) {
          forbid('You can only change your own marks and comments.');
        }
        const memberIds = new Set(team?.members.map((m) => m.userId) || []);
        const marks = (values.marks || []).filter((m) => m.score !== '' && m.score !== null && m.score !== undefined).map((m) => ({ userId: m.userId, score: Number(m.score) }));
        if (marks.some((m) => !memberIds.has(m.userId))) throw new ServiceError('Marks can only be given to members of this team.', 422);
        if (marks.some((m) => !checkScore(m.score, existing.maxMarks))) throw new ServiceError(`Marks must be between 0 and ${existing.maxMarks}.`, 422);
        const now = new Date().toISOString();
        const review = mockDb.mutate('reviews', id, (r) => {
          r.evaluations = r.evaluations || [];
          const current = findEvaluation(r, section, panelId);
          const evaluator = { panel: panelId, guide: projectGuideId(project, team), coordinator: me(actorId).role === 'coordinator' ? actorId : current?.evaluatorId ?? null }[section];
          const entry = { section, evaluatorId: evaluator, marks, comments: values.comments?.trim() || '', updatedBy: actorId, updatedAt: now };
          if (current) Object.assign(current, entry);
          else r.evaluations.push({ id: uid('ev'), ...entry });
          r.updatedAt = now;
        });
        const label = section === 'panel' ? `panel review${actorId !== panelId ? ` of ${mockDb.find('users', panelId)?.name}` : ''}` : `${section} review`;
        mockDb.logActivity({ userId: actorId, projectId: project.id, type: 'review', message: `saved the ${label} for ${review.stage} of “${project.title}”` });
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
        const { team } = ctx(review);
        const withdraw = review.status === 'Requested' && canRequestReview(me(actorId), team);
        if (!canScheduleReview(me(actorId)) && !withdraw) forbid('Only the project coordinator deletes reviews.');
        await Promise.all(review.attachments.filter((a) => a.stored).map((a) => fileStore.remove(a.id).catch(() => {})));
        mockDb.remove('reviews', id);
        const project = mockDb.find('projects', review.projectId);
        mockDb.logActivity({ userId: actorId, projectId: review.projectId, type: 'review', message: `${withdraw && !canScheduleReview(me(actorId)) ? 'withdrew the request for' : 'deleted'} ${review.stage} of “${project?.title}”` });
        return { ok: true };
      },
    });
  },

  toggleRequirement(id, rcId, actorId) {
    return request({
      api: () => api.post(`/reviews/${id}/requirements/${rcId}/toggle`),
      mock: () => {
        const existing = mockDb.find('reviews', id);
        if (!existing) throw new ServiceError('This review no longer exists.', 404);
        if (!canToggleRequirement(me(actorId), ctx(existing).team)) forbid('Only the team leader ticks off requirement changes.');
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
        const existing = mockDb.find('reviews', id);
        if (!existing) throw new ServiceError('This review no longer exists.', 404);
        if (!canUploadReviewFile(me(actorId), ctx(existing).team)) forbid('Only the team leader and the coordinator upload review files.');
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
        const file = mockDb.find('reviews', id)?.attachments.find((a) => a.id === attachmentId);
        if (file && !canRemoveReviewFile(me(actorId), file)) forbid('Only the person who uploaded a file, or the coordinator, can remove it.');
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
