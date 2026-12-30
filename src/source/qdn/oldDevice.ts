import { readOldList, type OldList } from './oldLists';

const DATABASE = 'FileSystemDB';
/** A database that is being changed elsewhere can keep one waiting. */
const PATIENCE = 4000;

/** Opens a database, and leaves none behind where there was none (C11). */
const openIfThere = (name: string): Promise<IDBDatabase | null> =>
  new Promise((done, stop) => {
    const wish = indexedDB.open(name);
    const timer = setTimeout(() => stop(new Error('blocked')), PATIENCE);
    let missing = false;
    wish.onupgradeneeded = () => {
      missing = true;
      wish.transaction?.abort();
    };
    wish.onsuccess = () => {
      clearTimeout(timer);
      done(wish.result);
    };
    wish.onerror = () => {
      clearTimeout(timer);
      if (missing) done(null);
      else stop(wish.error ?? new Error('not opened'));
    };
  });

const get = (db: IDBDatabase, store: string, key: string): Promise<unknown> =>
  new Promise((done) => {
    if (!db.objectStoreNames.contains(store)) return done(null);
    const wish = db.transaction(store, 'readonly').objectStore(store).get(key);
    wish.onsuccess = () => done(wish.result);
    wish.onerror = () => done(null);
  });

const local = (key: string): unknown => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
};

/**
 * What 0.2.7 and the versions before it kept on this device for one account: its database, and the
 * second copy next to it. It only looks. A part that is broken or can't be read is left out (C3).
 */
export async function readOldDevice(address: string, names: readonly string[]): Promise<OldList[]> {
  const found: unknown[] = [];
  const whose = [address, ...names];
  try {
    const db = await openIfThere(DATABASE);
    if (db) {
      try {
        found.push(await get(db, 'fileSystemQManager', address));
        for (const who of whose) found.push(await get(db, 'privateResourceIndex', who));
      } finally {
        db.close();
      }
    }
  } catch {
    // No storage, or it is blocked: the second copy and the backup on QDN are still there.
  }
  // Equally old copies: the database, which stands first, counts.
  found.push(local(`q-manager-filesystem-v1:${address}`), ...whose.map((who) => local(`q-manager-private-index-v1:${who}`)));
  return found.flatMap((raw) => readOldList(raw) ?? []);
}
