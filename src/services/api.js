/**
 * Central Axios instance.
 *
 * Demo mode (default): VITE_API_BASE_URL is empty → every service resolves its
 * mock implementation (localStorage). No network requests are made.
 *
 * Live mode: set VITE_API_BASE_URL in .env → services call the REST API instead.
 */
import axios from 'axios';
import { storage } from '../utils/storage';
import { STORAGE_KEYS } from '../utils/constants';

export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').trim();
export const isApiEnabled = API_BASE_URL.length > 0;

const api = axios.create({
  baseURL: API_BASE_URL || undefined,
  timeout: Number(import.meta.env.VITE_API_TIMEOUT) || 15000,
  headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
});

// Attach the bearer token from the stored session.
api.interceptors.request.use((config) => {
  const session = storage.get(STORAGE_KEYS.SESSION);
  if (session?.token) config.headers.Authorization = `Bearer ${session.token}`;
  return config;
});

// Normalise errors into { message, status } and broadcast 401s so the app can sign out.
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    if (status === 401) window.dispatchEvent(new CustomEvent('tasknest:unauthorized'));
    const message = error.response?.data?.message || error.message || 'The request failed. Check your connection and try again.';
    return Promise.reject({ status, message, raw: error });
  },
);

const MOCK_LATENCY = 120;

/**
 * Run the live API call when a backend is configured, otherwise the mock.
 * Both paths resolve to plain data so UI code never needs to know which ran.
 *
 *   return request({ api: () => api.get('/tasks'), mock: () => mockDb.list('tasks') });
 */
export async function request({ api: apiCall, mock }) {
  if (isApiEnabled) {
    const res = await apiCall();
    return res.data;
  }
  await new Promise((r) => setTimeout(r, MOCK_LATENCY));
  const result = await mock();
  return result === undefined ? result : structuredClone(result);
}

/** Download a protected file (sends the bearer token) and save it with the given name. */
export async function downloadFile(url, filename) {
  const res = await api.get(url, { responseType: 'blob' });
  const href = URL.createObjectURL(res.data);
  const a = document.createElement('a');
  a.href = href;
  a.download = filename || 'download';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

export class ServiceError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

export default api;
