import api, { request, ServiceError } from './api';
import { mockDb } from './mockDb';
import { isValidTempPassword } from '../utils/tempPassword';
import { uid } from '../utils/helpers';

const activeProjectId = (teamId) => mockDb.where('projects', (p) => p.teamId === teamId && p.status !== 'Completed')[0]?.id;

/** Make `facultyId` the guide of every project of the team that isn't completed. Returns the projects changed. */
function applyGuideToActiveProjects(teamId, facultyId) {
  const changed = mockDb.where('projects', (p) => p.teamId === teamId && p.status !== 'Completed' && p.guideId !== facultyId);
  changed.forEach((p) => mockDb.update('projects', p.id, { guideId: facultyId }));
  return changed;
}

export const teamService = {
  list() {
    return request({ api: () => api.get('/teams'), mock: () => mockDb.all('teams') });
  },

  create(values, actorId) {
    return request({
      api: () => api.post('/teams', values),
      mock: () => {
        const team = mockDb.insert('teams', {
          id: uid('t'),
          name: values.name.trim(),
          description: values.description?.trim() || '',
          leaderId: actorId,
          facultyId: values.facultyId,
          panelIds: [],
          members: [{ userId: actorId, role: 'Team Leader', joinedAt: new Date().toISOString() }],
          createdAt: new Date().toISOString(),
        });
        mockDb.logActivity({ userId: actorId, type: 'team', message: `created team “${team.name}”` });
        mockDb.notify({ userId: values.facultyId, title: 'New team assigned', message: `You are now the guide for ${team.name}.`, type: 'info', link: `teams/${team.id}` });
        return team;
      },
    });
  },

  /** values.applyToProjects: also make a new default guide the guide of the team's active projects. */
  update(id, values, actorId) {
    return request({
      api: () => api.put(`/teams/${id}`, values),
      mock: () => {
        const { applyToProjects, ...fields } = values;
        const before = mockDb.find('teams', id);
        const team = mockDb.update('teams', id, fields);
        mockDb.logActivity({ userId: actorId, projectId: activeProjectId(id), type: 'team', message: `updated team “${team.name}”` });
        if (fields.facultyId && fields.facultyId !== before.facultyId) {
          const moved = applyToProjects ? applyGuideToActiveProjects(id, fields.facultyId) : [];
          if (fields.facultyId !== actorId) {
            mockDb.notify({ userId: fields.facultyId, title: 'New team assigned', message: moved.length ? `You are now the guide for ${team.name} (${moved.map((p) => `“${p.title}”`).join(', ')}).` : `You are now the default guide for ${team.name}.`, type: 'info', link: `teams/${team.id}` });
          }
        }
        return team;
      },
    });
  },

  /** Coordinator: assign the default guide and review panel of a team (optionally moving its active projects too). */
  assignStaff(teamId, { facultyId, panelIds, applyToProjects = false }, actorId) {
    return request({
      api: () => api.put(`/teams/${teamId}/staff`, { facultyId, panelIds, applyToProjects }),
      mock: () => {
        const before = mockDb.find('teams', teamId);
        const added = panelIds.filter((id) => !(before.panelIds || []).includes(id));
        const guideChanged = before.facultyId !== facultyId;
        const team = mockDb.update('teams', teamId, { facultyId, panelIds: [...panelIds] });
        mockDb.logActivity({ userId: actorId, projectId: activeProjectId(teamId), type: 'team', message: `updated the guide and review panel of ${team.name}` });
        const moved = applyToProjects ? applyGuideToActiveProjects(teamId, facultyId) : [];
        if (guideChanged || moved.length) {
          mockDb.notify({ userId: facultyId, title: 'New team assigned', message: moved.length ? `You are now the guide for ${team.name} (${moved.map((p) => `“${p.title}”`).join(', ')}).` : `You are now the default guide for ${team.name}.`, type: 'info', link: `teams/${team.id}` });
        }
        added.forEach((userId) => mockDb.notify({ userId, title: 'Added to a review panel', message: `You are on the review panel for ${team.name}.`, type: 'info', link: 'projects' }));
        return team;
      },
    });
  },

  /** Add an existing student (values.userId) or invite a new one (values.name + values.email). */
  addMember(teamId, values, actorId) {
    return request({
      api: () => api.post(`/teams/${teamId}/members`, values),
      mock: () => {
        let userId = values.userId;
        if (values.mode === 'new') {
          if (!isValidTempPassword(values.password)) throw new ServiceError('Set a temporary password with at least 6 characters, using letters and numbers.', 422);
          const user = mockDb.insert('users', {
            id: uid('u'),
            name: values.name.trim(),
            email: values.email.trim().toLowerCase(),
            password: values.password.trim(),
            role: 'student',
            department: values.department?.trim() || '',
            rollNo: '',
            phone: '',
            bio: '',
            skills: [],
            joinedAt: new Date().toISOString(),
          });
          userId = user.id;
        }
        const team = mockDb.find('teams', teamId);
        if (team.members.some((m) => m.userId === userId)) throw new ServiceError('This student is already in the team.', 409);
        mockDb.mutate('teams', teamId, (t) => t.members.push({ userId, role: values.role, joinedAt: new Date().toISOString() }));
        const user = mockDb.find('users', userId);
        mockDb.logActivity({ userId: actorId, projectId: activeProjectId(teamId), type: 'team', message: `added ${user.name} to ${team.name} as ${values.role}` });
        mockDb.notify({ userId, title: 'Added to a team', message: `You joined ${team.name} as ${values.role}.`, type: 'info', link: 'dashboard' });
        return mockDb.find('teams', teamId);
      },
    });
  },

  removeMember(teamId, userId, actorId) {
    return request({
      api: () => api.delete(`/teams/${teamId}/members/${userId}`),
      mock: () => {
        const team = mockDb.find('teams', teamId);
        if (team.leaderId === userId) throw new ServiceError('The team leader cannot be removed.', 400);
        mockDb.mutate('teams', teamId, (t) => {
          t.members = t.members.filter((m) => m.userId !== userId);
        });
        const user = mockDb.find('users', userId);
        mockDb.logActivity({ userId: actorId, projectId: activeProjectId(teamId), type: 'team', message: `removed ${user?.name} from ${team.name}` });
        mockDb.notify({ userId, title: 'Removed from team', message: `You are no longer a member of ${team.name}.`, type: 'info' });
        return mockDb.find('teams', teamId);
      },
    });
  },

  /** Team leader hands the team to another member (they swap team roles). */
  transferLeadership(teamId, userId, actorId) {
    return request({
      api: () => api.post(`/teams/${teamId}/leader`, { userId }),
      mock: () => {
        const team = mockDb.find('teams', teamId);
        if (team.leaderId !== actorId) throw new ServiceError('Only the team leader can do that.', 403);
        const target = team.members.find((m) => m.userId === userId);
        if (!target || userId === actorId) throw new ServiceError('Choose a current member of the team.', 404);
        mockDb.mutate('teams', teamId, (t) => {
          const mine = t.members.find((m) => m.userId === actorId);
          const theirs = t.members.find((m) => m.userId === userId);
          if (mine) mine.role = theirs.role;
          theirs.role = 'Team Leader';
          t.leaderId = userId;
        });
        mockDb.update('users', userId, { role: 'leader' });
        if (!mockDb.where('teams', (t) => t.leaderId === actorId).length) mockDb.update('users', actorId, { role: 'student' });
        const user = mockDb.find('users', userId);
        mockDb.logActivity({ userId: actorId, projectId: activeProjectId(teamId), type: 'team', message: `made ${user.name} the leader of ${team.name}` });
        mockDb.notify({ userId, title: 'You are now the team leader', message: `You lead ${team.name} now. Sign out and back in to see the leader tools.`, type: 'info', link: 'dashboard' });
        return mockDb.find('teams', teamId);
      },
    });
  },

  updateMemberRole(teamId, userId, role, actorId) {
    return request({
      api: () => api.patch(`/teams/${teamId}/members/${userId}`, { role }),
      mock: () => {
        mockDb.mutate('teams', teamId, (t) => {
          const m = t.members.find((x) => x.userId === userId);
          if (m) m.role = role;
        });
        const user = mockDb.find('users', userId);
        const team = mockDb.find('teams', teamId);
        mockDb.logActivity({ userId: actorId, projectId: activeProjectId(teamId), type: 'team', message: `changed ${user?.name}’s role to ${role}` });
        mockDb.notify({ userId, title: 'Role updated', message: `Your role in ${team.name} is now ${role}.`, type: 'info' });
        return team;
      },
    });
  },
};
