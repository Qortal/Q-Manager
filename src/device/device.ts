/** What the app keeps on this device. Two windows can be open at once, so every change is made in one go. */
export interface Device {
  get: <T>(key: string) => Promise<T | undefined>;
  /** Puts what `change` makes of what is there now; undefined takes it away. Gives back what is there after it. */
  update: <T>(key: string, change: (old: T | undefined) => T | undefined) => Promise<T | undefined>;
}

/** Keeps things until the app is closed: for made-up files, for tests, and where a browser allows no storage. */
export function memoryDevice(): Device {
  const things = new Map<string, unknown>();
  return {
    get: async <T>(key: string) => structuredClone(things.get(key)) as T | undefined,
    update: async <T>(key: string, change: (old: T | undefined) => T | undefined) => {
      const next = change(structuredClone(things.get(key)) as T | undefined);
      if (next === undefined) things.delete(key);
      else things.set(key, structuredClone(next));
      return next;
    },
  };
}

const STORE = 'things';
/** A database that is being changed elsewhere can keep one waiting. */
const PATIENCE = 4000;

const openDatabase = (name: string): Promise<IDBDatabase> =>
  new Promise((done, stop) => {
    const wish = indexedDB.open(name, 1);
    const timer = setTimeout(() => stop(new Error('blocked')), PATIENCE);
    wish.onupgradeneeded = () => wish.result.createObjectStore(STORE);
    wish.onsuccess = () => {
      clearTimeout(timer);
      // A later version of the app may want to change it.
      wish.result.onversionchange = () => wish.result.close();
      done(wish.result);
    };
    wish.onerror = () => {
      clearTimeout(timer);
      stop(wish.error ?? new Error('not opened'));
    };
  });

const answer = <T>(wish: IDBRequest<T>): Promise<T> =>
  new Promise((done, stop) => {
    wish.onsuccess = () => done(wish.result);
    wish.onerror = () => stop(wish.error ?? new Error('not read'));
  });

/**
 * A database of its own. Up to Hub 3.0.3 and in GO all apps share one storage, so its name says whose
 * it is. Without storage, or without room, everything still works until the app is closed.
 */
export function databaseDevice(name: string): Device {
  const memory = memoryDevice();
  let opening: Promise<IDBDatabase | null> | null = null;
  const database = () => (opening ??= openDatabase(name).catch(() => null));

  return {
    get: async <T>(key: string) => {
      const db = await database();
      try {
        const there = db ? await answer(db.transaction(STORE).objectStore(STORE).get(key) as IDBRequest<T | undefined>) : undefined;
        return there ?? (await memory.get<T>(key));
      } catch {
        opening = null;
        return memory.get<T>(key);
      }
    },
    update: async <T>(key: string, change: (old: T | undefined) => T | undefined) => {
      const db = await database();
      if (!db) return memory.update(key, change);
      try {
        return await new Promise<T | undefined>((done, stop) => {
          const run = db.transaction(STORE, 'readwrite');
          const store = run.objectStore(STORE);
          let next: T | undefined;
          const wish = store.get(key) as IDBRequest<T | undefined>;
          wish.onsuccess = () => {
            next = change(wish.result);
            if (next === undefined) store.delete(key);
            else store.put(next, key);
          };
          run.oncomplete = () => done(next);
          run.onerror = run.onabort = () => stop(run.error ?? new Error('not kept'));
        });
      } catch {
        opening = null;
        return memory.update(key, change);
      }
    },
  };
}

let current: Device = memoryDevice();

export const device = (): Device => current;
export const setDevice = (next: Device): void => {
  current = next;
};
