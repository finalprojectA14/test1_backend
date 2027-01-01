/**
 * DEMO AUTHENTICATION – not real security.
 * In demo mode credentials are checked against sample users in localStorage.
 * With a backend, these map to POST /auth/login, /auth/register, /auth/forgot-password.
 */
import api, { request, ServiceError } from './api';
import { mockDb } from './mockDb';
import { uid } from '../utils/helpers';

const publicUser = (u) => {
  if (!u) return u;
  const { password: _pw, ...rest } = u;
  return rest;
};

export const authService = {
  login(email, password) {
    return request({
      api: () => api.post('/auth/login', { email, password }),
      mock: () => {
        const user = mockDb.where('users', (u) => u.email.toLowerCase() === email.trim().toLowerCase())[0];
        if (!user || user.password !== password) throw new ServiceError('The email or password is incorrect.', 401);
        return { user: publicUser(user), token: `demo-${user.id}-${Date.now()}` };
      },
    });
  },

  register(values) {
    return request({
      api: () => api.post('/auth/register', values),
      mock: () => {
        const email = values.email.trim().toLowerCase();
        if (mockDb.where('users', (u) => u.email.toLowerCase() === email).length) {
          throw new ServiceError('An account with this email already exists.', 409);
        }
        const user = mockDb.insert('users', {
          id: uid('u'),
          name: values.name.trim(),
          email,
          password: values.password,
          role: values.role,
          department: values.department.trim(),
          rollNo: values.rollNo?.trim() || '',
          phone: '',
          bio: '',
          skills: [],
          joinedAt: new Date().toISOString(),
        });
        mockDb.notify({ userId: user.id, title: 'Welcome to TaskNest', message: 'Your account is ready. Explore your dashboard to get started.', type: 'info' });
        return { user: publicUser(user), token: `demo-${user.id}-${Date.now()}` };
      },
    });
  },

  /** Coordinator: create a panel member or faculty guide account with a temporary password. */
  createStaff(values) {
    return request({
      api: () => api.post('/users/staff', values),
      mock: () => {
        const email = values.email.trim().toLowerCase();
        if (mockDb.where('users', (u) => u.email.toLowerCase() === email).length) throw new ServiceError('An account with this email already exists.', 409);
        const password = (values.password || '').trim();
        if (password.length < 6 || !/[a-z]/i.test(password) || !/\d/.test(password)) throw new ServiceError('Use at least 6 characters with letters and numbers.', 422);
        const user = mockDb.insert('users', {
          id: uid('u'),
          name: values.name.trim(),
          email,
          password,
          role: values.role,
          department: values.department?.trim() || '',
          designation: values.designation?.trim() || '',
          phone: '',
          bio: '',
          skills: [],
          joinedAt: new Date().toISOString(),
        });
        mockDb.notify({ userId: user.id, title: 'Welcome to TaskNest', message: 'The project coordinator created your account. Change your temporary password under Profile.', type: 'info' });
        return publicUser(user);
      },
    });
  },

  /** Coordinator: set a new temporary password for a faculty guide or panel member. */
  resetStaffPassword(userId, password) {
    return request({
      api: () => api.post(`/users/${userId}/reset-password`, { password }),
      mock: () => {
        const target = mockDb.find('users', userId);
        if (!target) throw new ServiceError('User not found.', 404);
        if (!['faculty', 'panel'].includes(target.role)) throw new ServiceError('You can only reset passwords for faculty guides and panel members.', 403);
        const next = (password || '').trim();
        if (next.length < 6 || !/[a-z]/i.test(next) || !/\d/.test(next)) throw new ServiceError('Use at least 6 characters with letters and numbers.', 422);
        mockDb.mutate('users', userId, (u) => { u.password = next; });
        mockDb.notify({ userId, title: 'Password reset', message: 'The project coordinator set a new temporary password for you. Change it under Profile.', type: 'info' });
        return { ok: true };
      },
    });
  },

  requestPasswordReset(email) {
    return request({
      api: () => api.post('/auth/forgot-password', { email }),
      // Always respond the same way so the UI doesn't reveal which emails exist.
      mock: () => ({ ok: true }),
    });
  },

  /** Live API only: completes the reset with the token from the emailed link. */
  resetPassword(token, password) {
    return request({
      api: () => api.post('/auth/reset-password', { token, password }),
      mock: () => {
        throw new ServiceError('Password reset links work only when a backend is connected.', 400);
      },
    });
  },

  updateProfile(userId, values) {
    return request({
      api: () => api.put(`/users/${userId}`, values),
      mock: () => {
        const clash = mockDb.where('users', (u) => u.id !== userId && u.email.toLowerCase() === values.email.trim().toLowerCase());
        if (clash.length) throw new ServiceError('Another account already uses this email.', 409);
        return publicUser(mockDb.update('users', userId, values));
      },
    });
  },

  /** The signed-in account as stored now (e.g. after a role change). */
  me(userId) {
    return request({
      api: () => api.get('/auth/me'),
      mock: () => publicUser(mockDb.find('users', userId)),
    });
  },

  /** Before deleting: what must be handed over first, and the exact phrase to type ("delete <email>"). */
  deleteCheck(userId) {
    return request({
      api: () => api.get(`/users/${userId}/delete-check`),
      mock: () => {
        const user = mockDb.find('users', userId);
        const blockers = [];
        mockDb.where('teams', (t) => t.leaderId === userId).forEach((t) => blockers.push(
          t.members.some((m) => m.userId !== userId)
            ? `You lead ${t.name}. Make another member the team leader first (Team page → Make leader).`
            : `You are the only member of ${t.name}. Ask the coordinator to close the team first.`,
        ));
        const guided = [...mockDb.where('teams', (t) => t.facultyId === userId).map((t) => t.name), ...mockDb.where('projects', (p) => p.guideId === userId).map((p) => p.title)];
        if (guided.length) blockers.push(`You are the guide for ${[...new Set(guided)].join(', ')}. Ask the coordinator to assign another guide first.`);
        if (user.role === 'coordinator' && !mockDb.where('users', (u) => u.role === 'coordinator' && u.id !== userId).length) {
          blockers.push("You are the only coordinator. Create another coordinator account first, so TaskNest isn't left without one.");
        }
        return { blockers, phrase: `delete ${user.email.trim().toLowerCase()}` };
      },
    });
  },

  /** Coordinator: before removing someone – blockers ({kind, message, teamId?, members?}), the phrase, open tasks. */
  removeCheck(userId) {
    return request({
      api: () => api.get(`/users/${userId}/remove-check`),
      mock: () => {
        const user = mockDb.find('users', userId);
        const blockers = [];
        mockDb.where('teams', (t) => t.leaderId === userId).forEach((t) => {
          const members = t.members.map((m) => m.userId).filter((id) => id !== userId);
          if (members.length) blockers.push({ kind: 'lead', teamId: t.id, name: t.name, members, message: `Leads ${t.name}: choose a new leader below.` });
          else if (mockDb.where('projects', (p) => p.teamId === t.id).length) blockers.push({ kind: 'sole', teamId: t.id, name: t.name, message: `Is the only member of ${t.name}, which has projects. Delete or move its projects first.` });
        });
        mockDb.where('teams', (t) => t.facultyId === userId).forEach((t) => blockers.push({ kind: 'guide', teamId: t.id, name: t.name, message: `Is the default guide of ${t.name}: assign another guide in Teams & Panels first.` }));
        mockDb.where('projects', (p) => p.guideId === userId).forEach((p) => blockers.push({ kind: 'guide', projectId: p.id, name: p.title, message: `Guides the project “${p.title}”: change its guide on the project page first.` }));
        const openTasks = mockDb.where('tasks', (t) => t.assigneeId === userId && t.status !== 'Completed').length;
        return { blockers, phrase: `delete ${user.email.trim().toLowerCase()}`, openTasks };
      },
    });
  },

  /** Coordinator: permanently delete someone else's account. newLeaders: { teamId: userId } for teams they lead. */
  removeAccount(userId, { password, confirmation, newLeaders = {} }, actorId) {
    return request({
      api: () => api.post(`/users/${userId}/remove`, { password, confirmation, newLeaders }),
      mock: async () => {
        const me = mockDb.find('users', actorId);
        if (userId === actorId) throw new ServiceError('To delete your own account, use Profile → Password → Delete account.', 400);
        if (me.password !== password) throw new ServiceError('Your password is incorrect.', 400);
        const { blockers, phrase } = await this.removeCheck(userId);
        if (confirmation.trim().toLowerCase().split(/\s+/).join(' ') !== phrase) throw new ServiceError(`Type “${phrase}” exactly to confirm.`, 422);
        const left = blockers.filter((b) => b.kind !== 'lead' || !newLeaders[b.teamId]);
        if (left.length) throw new ServiceError(left.map((b) => b.message).join(' '), 409);
        Object.entries(newLeaders).forEach(([teamId, newId]) => {
          mockDb.mutate('teams', teamId, (t) => {
            const old = t.members.find((m) => m.userId === userId);
            const next = t.members.find((m) => m.userId === newId);
            if (old && next) old.role = next.role;
            if (next) next.role = 'Team Leader';
            t.leaderId = newId;
          });
          mockDb.update('users', newId, { role: 'leader' });
        });
        mockDb.where('teams', (t) => t.leaderId === userId).forEach((t) => mockDb.remove('teams', t.id)); // empty teams
        mockDb.where('teams', (t) => t.members.some((m) => m.userId === userId) || (t.panelIds || []).includes(userId)).forEach((t) => mockDb.mutate('teams', t.id, (x) => {
          x.members = x.members.filter((m) => m.userId !== userId);
          if (x.panelIds) x.panelIds = x.panelIds.filter((id) => id !== userId);
        }));
        mockDb.where('tasks', (t) => t.assigneeId === userId).forEach((t) => mockDb.update('tasks', t.id, { assigneeId: null }));
        mockDb.removeWhere('notifications', (n) => n.userId === userId);
        mockDb.remove('users', userId);
        return { ok: true };
      },
    });
  },

  /** Permanently delete one's own account (password + the typed phrase). Cannot be undone. */
  deleteAccount(userId, password, confirmation) {
    return request({
      api: () => api.post(`/users/${userId}/delete`, { password, confirmation }),
      mock: async () => {
        const user = mockDb.find('users', userId);
        if (user.password !== password) throw new ServiceError('Your password is incorrect.', 400);
        const phrase = `delete ${user.email.trim().toLowerCase()}`;
        if (confirmation.trim().toLowerCase().split(/\s+/).join(' ') !== phrase) throw new ServiceError(`Type “${phrase}” exactly to confirm.`, 422);
        const { blockers } = await this.deleteCheck(userId);
        if (blockers.length) throw new ServiceError(blockers.join(' '), 409);
        mockDb.where('teams', (t) => t.members.some((m) => m.userId === userId) || (t.panelIds || []).includes(userId)).forEach((t) => mockDb.mutate('teams', t.id, (x) => {
          x.members = x.members.filter((m) => m.userId !== userId);
          if (x.panelIds) x.panelIds = x.panelIds.filter((id) => id !== userId);
        }));
        mockDb.where('tasks', (t) => t.assigneeId === userId).forEach((t) => mockDb.update('tasks', t.id, { assigneeId: null }));
        mockDb.removeWhere('notifications', (n) => n.userId === userId);
        mockDb.remove('users', userId);
        return { ok: true };
      },
    });
  },

  /** Opt in to (or withdraw from) using one's finished project records to train the prediction models. */
  setTrainingConsent(userId, consent) {
    return request({
      api: () => api.put(`/users/${userId}/training-consent`, { consent }),
      mock: () => publicUser(mockDb.update('users', userId, { trainingConsent: consent, trainingConsentAt: new Date().toISOString() })),
    });
  },

  changePassword(userId, current, next) {
    return request({
      api: () => api.post(`/users/${userId}/password`, { current, next }),
      mock: () => {
        const user = mockDb.find('users', userId);
        if (user.password !== current) throw new ServiceError('Your current password is incorrect.', 400);
        mockDb.update('users', userId, { password: next });
        return { ok: true };
      },
    });
  },

  listUsers() {
    return request({
      api: () => api.get('/users'),
      mock: () => mockDb.all('users').map(publicUser),
    });
  },

  resetDemoData() {
    mockDb.reset();
  },
};
