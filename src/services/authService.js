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
