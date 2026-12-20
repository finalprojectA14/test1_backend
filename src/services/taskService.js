import api, { request, ServiceError, downloadFile } from './api';
import { mockDb } from './mockDb';
import { projectGuideId } from '../utils/guides';
import { uid } from '../utils/helpers';
import { unmetDependencies } from '../utils/progress';

const leaderOf = (projectId) => {
  const project = mockDb.find('projects', projectId);
  return mockDb.find('teams', project?.teamId)?.leaderId;
};
const nameOf = (userId) => mockDb.find('users', userId)?.name || 'Someone';

export const taskService = {
  list() {
    return request({ api: () => api.get('/tasks'), mock: () => mockDb.all('tasks') });
  },

  get(id) {
    return request({ api: () => api.get(`/tasks/${id}`), mock: () => mockDb.find('tasks', id) });
  },

  create(values, actorId) {
    return request({
      api: () => api.post('/tasks', values),
      mock: () => {
        const now = new Date().toISOString();
        const t = mockDb.insert('tasks', {
          id: uid('k'),
          evidence: [],
          comments: [],
          subtasks: [],
          dependencies: [],
          status: 'To Do',
          ...values,
          createdBy: actorId,
          createdAt: now,
          updatedAt: now,
          completedAt: values.status === 'Completed' ? now : null,
        });
        mockDb.logActivity({ userId: actorId, projectId: t.projectId, taskId: t.id, type: 'task', message: `created task “${t.title}”` });
        if (t.assigneeId !== actorId) mockDb.notify({ userId: t.assigneeId, title: 'Task assigned', message: `You were assigned “${t.title}”.`, type: 'assign', link: `tasks/${t.id}` });
        return t;
      },
    });
  },

  update(id, values, actorId) {
    return request({
      api: () => api.put(`/tasks/${id}`, values),
      mock: () => {
        const before = { ...mockDb.find('tasks', id) };
        const patch = { ...values, updatedAt: new Date().toISOString() };
        if (values.status === 'Completed' && before.status !== 'Completed') patch.completedAt = patch.updatedAt;
        if (values.status && values.status !== 'Completed') patch.completedAt = null;
        const t = mockDb.update('tasks', id, patch);
        mockDb.logActivity({ userId: actorId, projectId: t.projectId, taskId: id, type: 'task', message: `edited task “${t.title}”` });
        if (values.assigneeId && values.assigneeId !== before.assigneeId) {
          mockDb.logActivity({ userId: actorId, projectId: t.projectId, taskId: id, type: 'assign', message: `assigned “${t.title}” to ${nameOf(values.assigneeId)}` });
          mockDb.notify({ userId: values.assigneeId, title: 'Task assigned', message: `You were assigned “${t.title}”.`, type: 'assign', link: `tasks/${id}` });
        }
        return t;
      },
    });
  },

  remove(id, actorId) {
    return request({
      api: () => api.delete(`/tasks/${id}`),
      mock: () => {
        const t = mockDb.find('tasks', id);
        mockDb.remove('tasks', id);
        // Drop the deleted task from other tasks' dependency lists.
        mockDb.all('tasks').forEach((x) => {
          if (x.dependencies?.includes(id)) mockDb.update('tasks', x.id, { dependencies: x.dependencies.filter((d) => d !== id) });
        });
        mockDb.logActivity({ userId: actorId, projectId: t?.projectId, type: 'task', message: `deleted task “${t?.title}”` });
        return { ok: true };
      },
    });
  },

  changeStatus(id, status, actorId) {
    return request({
      api: () => api.patch(`/tasks/${id}/status`, { status }),
      mock: () => {
        const t = mockDb.find('tasks', id);
        if (['In Progress', 'Completed'].includes(status)) {
          const unmet = unmetDependencies(t, mockDb.all('tasks'));
          if (unmet.length) throw new ServiceError(`Finish “${unmet[0].title}” first – this task depends on it.`, 409);
        }
        const now = new Date().toISOString();
        mockDb.update('tasks', id, { status, updatedAt: now, completedAt: status === 'Completed' ? now : null });
        mockDb.logActivity({ userId: actorId, projectId: t.projectId, taskId: id, type: status === 'Completed' ? 'complete' : 'status', message: status === 'Completed' ? `completed “${t.title}”` : `moved “${t.title}” to ${status}` });
        const leader = leaderOf(t.projectId);
        if (leader && leader !== actorId) mockDb.notify({ userId: leader, title: `Task ${status.toLowerCase()}`, message: `${nameOf(actorId)} moved “${t.title}” to ${status}.`, type: status === 'Completed' ? 'complete' : 'status', link: `tasks/${id}` });
        if (t.assigneeId !== actorId) mockDb.notify({ userId: t.assigneeId, title: 'Task status changed', message: `“${t.title}” is now ${status}.`, type: 'status', link: `tasks/${id}` });
        return mockDb.find('tasks', id);
      },
    });
  },

  addSubtask(taskId, title, actorId) {
    return request({
      api: () => api.post(`/tasks/${taskId}/subtasks`, { title }),
      mock: () => {
        const t = mockDb.mutate('tasks', taskId, (x) => x.subtasks.push({ id: uid('s'), title: title.trim(), done: false }));
        mockDb.logActivity({ userId: actorId, projectId: t.projectId, taskId, type: 'subtask', message: `added subtask “${title.trim()}” to “${t.title}”` });
        return t;
      },
    });
  },

  toggleSubtask(taskId, subtaskId, actorId) {
    return request({
      api: () => api.patch(`/tasks/${taskId}/subtasks/${subtaskId}/toggle`),
      mock: () => {
        let sub;
        const t = mockDb.mutate('tasks', taskId, (x) => {
          sub = x.subtasks.find((s) => s.id === subtaskId);
          sub.done = !sub.done;
          x.updatedAt = new Date().toISOString();
        });
        mockDb.logActivity({ userId: actorId, projectId: t.projectId, taskId, type: 'subtask', message: `${sub.done ? 'completed' : 'reopened'} subtask “${sub.title}”` });
        return t;
      },
    });
  },

  removeSubtask(taskId, subtaskId) {
    return request({
      api: () => api.delete(`/tasks/${taskId}/subtasks/${subtaskId}`),
      mock: () => mockDb.mutate('tasks', taskId, (x) => {
        x.subtasks = x.subtasks.filter((s) => s.id !== subtaskId);
      }),
    });
  },

  addComment(taskId, text, actorId) {
    return request({
      api: () => api.post(`/tasks/${taskId}/comments`, { text }),
      mock: () => {
        const t = mockDb.mutate('tasks', taskId, (x) => x.comments.push({ id: uid('c'), userId: actorId, text: text.trim(), createdAt: new Date().toISOString() }));
        mockDb.logActivity({ userId: actorId, projectId: t.projectId, taskId, type: 'comment', message: `commented on “${t.title}”` });
        const notifyIds = new Set([t.assigneeId, leaderOf(t.projectId)]);
        notifyIds.delete(actorId);
        notifyIds.forEach((uidTo) => mockDb.notify({ userId: uidTo, title: 'New comment', message: `${nameOf(actorId)} commented on “${t.title}”.`, type: 'comment', link: `tasks/${taskId}` }));
        return t;
      },
    });
  },

  /**
   * Evidence upload. In demo mode only file metadata is stored (no file bytes).
   * With a backend this becomes a multipart/form-data upload.
   */
  uploadEvidence(taskId, { file, note, link }, actorId) {
    return request({
      api: () => {
        const form = new FormData();
        if (file) form.append('file', file);
        form.append('note', note || '');
        form.append('link', link || '');
        return api.post(`/tasks/${taskId}/evidence`, form, { headers: { 'Content-Type': 'multipart/form-data' } });
      },
      mock: () => {
        const item = {
          id: uid('e'),
          name: file ? file.name : link,
          size: file ? file.size : 0,
          type: file ? file.type || 'application/octet-stream' : 'text/uri-list',
          note: note?.trim() || '',
          link: link?.trim() || '',
          uploadedBy: actorId,
          uploadedAt: new Date().toISOString(),
          reviewStatus: 'Pending',
          reviewComment: '',
          reviewedBy: null,
        };
        const t = mockDb.mutate('tasks', taskId, (x) => x.evidence.push(item));
        mockDb.logActivity({ userId: actorId, projectId: t.projectId, taskId, type: 'evidence', message: `uploaded evidence “${item.name}”` });
        const project = mockDb.find('projects', t.projectId);
        const team = mockDb.find('teams', project?.teamId);
        [team?.leaderId, projectGuideId(project, team)].filter((x) => x && x !== actorId).forEach((to) =>
          mockDb.notify({ userId: to, title: 'Evidence uploaded', message: `${nameOf(actorId)} uploaded “${item.name}” for “${t.title}”.`, type: 'evidence', link: `tasks/${taskId}` }),
        );
        return t;
      },
    });
  },

  reviewEvidence(taskId, evidenceId, { status, comment }, actorId) {
    return request({
      api: () => api.patch(`/tasks/${taskId}/evidence/${evidenceId}/review`, { status, comment }),
      mock: () => {
        let ev;
        const t = mockDb.mutate('tasks', taskId, (x) => {
          ev = x.evidence.find((e) => e.id === evidenceId);
          ev.reviewStatus = status;
          ev.reviewComment = comment?.trim() || '';
          ev.reviewedBy = actorId;
        });
        mockDb.logActivity({ userId: actorId, projectId: t.projectId, taskId, type: 'review', message: `marked evidence “${ev.name}” as ${status}` });
        mockDb.notify({ userId: ev.uploadedBy, title: status === 'Approved' ? 'Evidence approved' : 'Evidence needs revision', message: `${nameOf(actorId)}: ${ev.reviewComment || `“${ev.name}” was marked ${status}.`}`, type: 'review', link: `tasks/${taskId}` });
        return t;
      },
    });
  },

  /** Live API only: evidence files are stored on the server (demo mode keeps metadata only). */
  downloadEvidence(taskId, evidence) {
    return downloadFile(`/tasks/${taskId}/evidence/${evidence.id}/file`, evidence.name);
  },

  removeEvidence(taskId, evidenceId, actorId) {
    return request({
      api: () => api.delete(`/tasks/${taskId}/evidence/${evidenceId}`),
      mock: () => {
        let name;
        const t = mockDb.mutate('tasks', taskId, (x) => {
          name = x.evidence.find((e) => e.id === evidenceId)?.name;
          x.evidence = x.evidence.filter((e) => e.id !== evidenceId);
        });
        mockDb.logActivity({ userId: actorId, projectId: t.projectId, taskId, type: 'evidence', message: `removed evidence “${name}”` });
        return t;
      },
    });
  },
};
