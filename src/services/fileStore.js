/**
 * Browser file store for review attachments in demo mode.
 * Files are kept in IndexedDB (built into every modern browser, no dependency) so a
 * PDF uploaded to a review can be opened or downloaded later from the same browser.
 * With a backend configured, attachments are uploaded to the API instead and this is unused.
 */
const DB_NAME = 'tasknest.files';
const STORE = 'files';

let dbPromise;
function open() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') { reject(new Error('File storage is not available in this browser.')); return; }
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

async function tx(mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    t.oncomplete = () => resolve(req?.result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('The file could not be saved. The browser may be out of storage space.'));
  });
}

export const fileStore = {
  put: (id, blob) => tx('readwrite', (s) => s.put(blob, id)),
  get: (id) => tx('readonly', (s) => s.get(id)),
  remove: (id) => tx('readwrite', (s) => s.delete(id)),
};
