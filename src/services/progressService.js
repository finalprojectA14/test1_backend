/**
 * Progress & contribution reports.
 * Demo mode computes everything in the browser from tasks (see utils/progress.js).
 * With a backend these map to report endpoints so heavy aggregation can move server-side.
 */
import api, { request, downloadFile } from './api';
import { mockDb } from './mockDb';
import { taskStats, teamContribution, memberMetrics } from '../utils/progress';

const projectTasks = (projectId) => mockDb.where('tasks', (t) => t.projectId === projectId);

export const progressService = {
  getProjectProgress(projectId) {
    return request({
      api: () => api.get(`/progress/projects/${projectId}`),
      mock: () => taskStats(projectTasks(projectId), mockDb.all('tasks')),
    });
  },

  getProjectContribution(projectId) {
    return request({
      api: () => api.get(`/progress/projects/${projectId}/contribution`),
      mock: () => {
        const project = mockDb.find('projects', projectId);
        const team = mockDb.find('teams', project.teamId);
        return teamContribution(team.members.map((m) => m.userId), projectTasks(projectId), mockDb.all('activities'), mockDb.all('tasks'));
      },
    });
  },

  /** Live API only: server-generated CSV of the contribution table. */
  downloadContributionCsv(projectId) {
    return downloadFile(`/reports/projects/${projectId}/contribution.csv`, `contribution-${projectId}.csv`);
  },

  getMemberProgress(userId) {
    return request({
      api: () => api.get(`/progress/members/${userId}`),
      mock: () => memberMetrics(userId, mockDb.all('tasks'), mockDb.all('activities')),
    });
  },
};
