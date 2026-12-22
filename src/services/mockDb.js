/**
 * Mock persistence engine used while no backend is configured.
 * Data lives in localStorage under STORAGE_KEYS.DB and is seeded from data/mockData.js.
 * A real backend replaces this module entirely – nothing in the UI imports it directly.
 */
import { buildSeed, buildV2Additions, buildV4Reviews, SEED_VERSION } from '../data/mockData';
import { storage } from '../utils/storage';
import { STORAGE_KEYS } from '../utils/constants';
import { uid } from '../utils/helpers';

// Created on first use, so live-API mode never builds or stores the demo data.
let db = null;
const ensure = () => {
  if (db) return db;
  db = storage.get(STORAGE_KEYS.DB);
  if (!db || !db.version) {
    db = buildSeed();
    storage.set(STORAGE_KEYS.DB, db);
  } else if (db.version < SEED_VERSION) {
    if (db.version < 2) {
      // Version 2: add the coordinator / panel accounts, panel assignments, review meetings and
      // suggestions without touching the user's own changes.
      const add = buildV2Additions();
      const emails = new Set(db.users.map((u) => u.email.toLowerCase()));
      db.users.push(...add.users.filter((u) => !emails.has(u.email.toLowerCase())));
      db.teams.forEach((t) => { if (!Array.isArray(t.panelIds)) t.panelIds = add.panelIds[t.id] || []; });
      const projectIds = new Set(db.projects.map((p) => p.id));
      db.reviews = db.reviews || add.reviews.filter((r) => projectIds.has(r.projectId));
      db.suggestions = db.suggestions || add.suggestions.filter((x) => projectIds.has(x.projectId));
      db.notifications = [...add.notifications, ...db.notifications];
    }
    if (db.version < 3) {
      // Version 3: every project gets its own guide, starting with its team's guide.
      const teamGuide = Object.fromEntries(db.teams.map((t) => [t.id, t.facultyId]));
      db.projects.forEach((p) => { if (!p.guideId) p.guideId = teamGuide[p.teamId] || null; });
    }
    if (db.version < 4) {
      // Version 4: marks and comments move into separate panel / guide / coordinator sections.
      // Sample reviews take the new sample sections; reviews added in the browser keep their
      // marks and comments in the coordinator section (the coordinator can correct them).
      const seed = buildV4Reviews();
      const seedById = Object.fromEntries(seed.map((r) => [r.id, r]));
      db.reviews = (db.reviews || []).map((r) => {
        if (Array.isArray(r.evaluations)) return r;
        const { marks = [], comments = '', ...rest } = r;
        const evaluations = seedById[r.id]
          ? seedById[r.id].evaluations
          : (marks.length || comments) ? [{ id: uid('ev'), section: 'coordinator', evaluatorId: null, marks, comments, updatedBy: r.createdBy, updatedAt: r.updatedAt }] : [];
        return { ...rest, evaluations, dateRequest: null };
      });
      const projectIds = new Set(db.projects.map((p) => p.id));
      seed.filter((r) => r.status === 'Requested' && projectIds.has(r.projectId)
        && !db.reviews.some((x) => x.projectId === r.projectId && x.stage === r.stage)).forEach((r) => db.reviews.push(r));
    }
    db.version = SEED_VERSION;
    storage.set(STORAGE_KEYS.DB, db);
  }
  return db;
};

const persist = () => storage.set(STORAGE_KEYS.DB, db);

export const mockDb = {
  all: (collection) => ensure()[collection],
  find: (collection, id) => ensure()[collection].find((x) => x.id === id),
  where: (collection, fn) => ensure()[collection].filter(fn),
  insert(collection, item) {
    ensure();
    db[collection].unshift(item);
    persist();
    return item;
  },
  update(collection, id, patch) {
    ensure();
    const item = db[collection].find((x) => x.id === id);
    if (!item) return null;
    Object.assign(item, typeof patch === 'function' ? patch(item) : patch);
    persist();
    return item;
  },
  /** Mutate an item in place with a callback, then persist. */
  mutate(collection, id, fn) {
    ensure();
    const item = db[collection].find((x) => x.id === id);
    if (!item) return null;
    fn(item);
    persist();
    return item;
  },
  remove(collection, id) {
    ensure();
    db[collection] = db[collection].filter((x) => x.id !== id);
    persist();
  },
  removeWhere(collection, fn) {
    ensure();
    db[collection] = db[collection].filter((x) => !fn(x));
    persist();
  },
  /** Server-side side effects the backend would normally own. */
  logActivity({ userId, projectId, taskId, type, message }) {
    ensure();
    db.activities.unshift({ id: uid('a'), userId, projectId, taskId, type, message, createdAt: new Date().toISOString() });
    persist();
  },
  notify({ userId, title, message, type = 'info', link = '' }) {
    if (!userId) return;
    ensure();
    db.notifications.unshift({ id: uid('n'), userId, title, message, type, link, read: false, createdAt: new Date().toISOString() });
    persist();
  },
  reset() {
    db = buildSeed();
    persist();
  },
};
