import { device } from '../device/device';
import { words } from '../device/words';
import type { FileEntry } from '../files/types';
import { theSource } from '../source/current';
import { reasonOf, wordsOf, type Reason, type Step, type ToPublish } from '../source/source';
import { addFile, letGo, library, listsFor, sent, whenSaved, withFiles } from './library';
import { createStore } from './store';

export type ItemState = 'waiting' | 'sending' | 'done' | 'failed' | 'unsure';

export interface QueueItem {
  entry: FileEntry;
  /** missing when the app was closed on the way: then it can only be looked up */
  file?: Blob;
  clean?: boolean;
  state: ItemState;
  /** 0 to 1 while it is sent */
  progress: number;
  reason?: Reason;
  /** what Hub said to it */
  said?: string;
}

interface Queue {
  items: QueueItem[];
  running: boolean;
  /** the next ones have to wait for a block */
  waits: boolean;
}

/**
 * The files on their way to QDN. Every file keeps its id from the first try to the last, so trying
 * again can never make a second copy, and what is done is never sent, or paid, twice.
 */
export const queue = createStore<Queue>({ items: [], running: false, waits: false });

export const isOpen = (item: QueueItem): boolean => item.state !== 'done';
/** Still in memory, so it can be sent (again). */
export const canGoOn = (item: QueueItem): boolean => isOpen(item) && !!item.file;

function mark(id: string, change: Partial<QueueItem>): void {
  queue.set((q) => ({ items: q.items.map((i) => (i.entry.id === id ? { ...i, ...change } : i)) }));
}

function arrived(id: string): void {
  const item = queue.get().items.find((i) => i.entry.id === id);
  if (!item || item.state === 'done') return;
  mark(id, { state: 'done', progress: 1, reason: undefined, said: undefined });
  addFile(item.entry);
  void write();
}

function onStep(step: Step): void {
  if (step.state === 'done') return arrived(step.id);
  // What got through stays through, whatever is said about it later.
  if (queue.get().items.some((i) => i.entry.id === step.id && i.state === 'done')) return;
  if (step.state === 'sending') mark(step.id, { state: 'sending', progress: step.progress, reason: undefined, said: undefined });
  else if (step.state === 'failed') mark(step.id, { state: 'failed', reason: step.reason, said: step.said });
  else mark(step.id, { state: 'unsure' });
}

/**
 * Asks QDN for every file that was sent before. What Hub calls failed can have got there all the same,
 * and would be paid twice. Returns false when it could not be asked.
 */
async function lookUp(): Promise<boolean> {
  for (const item of queue.get().items.filter((i) => i.state === 'unsure' || i.state === 'failed')) {
    try {
      if (await theSource().isPublished(item.entry)) arrived(item.entry.id);
      else mark(item.entry.id, item.file ? { state: 'waiting', progress: 0 } : { state: 'failed', reason: 'closed' });
    } catch {
      mark(item.entry.id, { state: 'unsure', reason: 'node', said: undefined });
      return false;
    }
  }
  return true;
}

/** Sends everything that is not on QDN yet. One run at a time; files added meanwhile go next. */
export async function goOn(): Promise<void> {
  if (queue.get().running) return;
  queue.set({ running: true });
  try {
    await whenSaved();
    if (!(await lookUp())) return;
    let next = queue.get().items.filter(canGoOn);
    while (next.length) {
      // First written down, then sent: whatever happens, it can be looked up (F3).
      await write();
      const batch = new Set(next.map((i) => i.entry.id));
      for (const id of batch) mark(id, { state: 'waiting', progress: 0, reason: undefined, said: undefined });
      // Names and folders that still wait in the same lists go along: the list is paid for anyway.
      const entries = next.map((i) => i.entry);
      const lists = withFiles(listsFor(entries), entries);
      try {
        await theSource().publish(next.flatMap(({ entry, file, clean }) => (file ? [{ entry, file, clean }] : [])), lists, onStep, (waits) => queue.set({ waits }));
        await sent(lists);
        // Nobody said how it ended: not sure, so it is looked up before anything is sent again.
        for (const i of queue.get().items) if (batch.has(i.entry.id) && (i.state === 'waiting' || i.state === 'sending')) mark(i.entry.id, { state: 'unsure' });
      } catch (e) {
        for (const i of queue.get().items) if (batch.has(i.entry.id) && isOpen(i)) mark(i.entry.id, { state: 'failed', reason: reasonOf(e), said: wordsOf(e) });
        await letGo();
      }
      next = queue.get().items.filter((i) => i.state === 'waiting' && canGoOn(i) && !batch.has(i.entry.id));
    }
  } finally {
    queue.set({ running: false, waits: false });
    void write();
    void refreshBalance();
  }
}

async function refreshBalance(): Promise<void> {
  try {
    const account = await theSource().account();
    library.set({ account });
  } catch {
    // The last balance stays.
  }
}

export function enqueue(files: readonly ToPublish[]): void {
  // A finished batch makes room for the new one.
  const left = queue.get().items.some(isOpen) ? queue.get().items : [];
  queue.set({ items: [...left, ...files.map(({ entry, file, clean }): QueueItem => ({ entry, file, clean, state: 'waiting', progress: 0 }))] });
  void goOn();
}

/** Forgets what is not on QDN. What is on its way right now can't be called back. */
export function leaveRest(): void {
  if (queue.get().running) return;
  queue.set({ items: [] });
  void write();
}

// ---- on the device -------------------------------------------------------------------------------

/** Files that were on their way in one window, without what is in them. */
interface Kept {
  /** when that window last said that it is there */
  at: number;
  entries: FileEntry[];
}

const WINDOW = Math.random().toString(36).slice(2);
/** Windows that were closed with files on their way. */
const closed = words('q-manager-2-closed');
const SIGN_MS = 15_000;
/** Without a sign for this long, a window is gone, too: it had no time to say so. */
const GONE_MS = 50_000;
/** Hub goes on when the app is closed, so what isn't there yet may still come. */
const LOOK_AGAIN_MS = 30_000;
const LOOK_AGAIN = 20;

let signs: ReturnType<typeof setInterval> | undefined;

/** Writes down what is on its way. */
async function write(): Promise<void> {
  const address = library.get().account?.address;
  const entries = queue.get().items.filter(isOpen).map(({ entry }) => entry);
  clearInterval(signs);
  if (entries.length) signs = setInterval(() => void write(), SIGN_MS);
  if (!address) return;
  await device().update<Record<string, Kept>>(`batches ${address}`, (all = {}) => {
    const { [WINDOW]: _mine, ...others } = all;
    const next = entries.length ? { ...others, [WINDOW]: { at: Date.now(), entries } } : others;
    return Object.keys(next).length ? next : undefined;
  });
}

/** Takes over what windows that are gone have left, and looks up what became of it. */
export async function takeOver(): Promise<void> {
  const address = library.get().account?.address;
  if (!address) return;
  let found: FileEntry[] = [];
  const said = closed.all();
  await device().update<Record<string, Kept>>(`batches ${address}`, (all = {}) => {
    const isGone = ([window, { at }]: [string, Kept]) => window !== WINDOW && (said.includes(window) || Date.now() - at > GONE_MS);
    found = Object.entries(all).filter(isGone).flatMap(([, kept]) => kept.entries);
    const rest = Object.entries(all).filter((one) => !isGone(one));
    return rest.length ? Object.fromEntries(rest) : undefined;
  });
  closed.drop(said);
  const here = new Set(queue.get().items.map((i) => i.entry.id));
  const items = found.filter((entry) => !here.has(entry.id)).map((entry): QueueItem => ({ entry, state: 'unsure', progress: 0 }));
  if (!items.length) return;
  queue.set((q) => ({ items: [...items, ...q.items] }));
  await write();
  await goOn();
  for (let i = 0; i < LOOK_AGAIN && queue.get().items.some((x) => x.reason === 'closed'); i += 1) {
    await new Promise((go) => setTimeout(go, LOOK_AGAIN_MS));
    if (!queue.get().running) await lookUp();
  }
  await write();
}

/** Begins to look after files that were left on their way. */
export function watchBatches(): void {
  void takeOver();
  setTimeout(() => void takeOver(), GONE_MS + SIGN_MS);
  window.addEventListener('pagehide', () => queue.get().items.some(isOpen) && closed.add(WINDOW));
  window.addEventListener('pageshow', () => closed.drop([WINDOW]));
}
