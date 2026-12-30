import { words } from '../device/words';
import type { NewVersion } from '../files/plan';
import { keyOf, type FileEntry } from '../files/types';
import { theSource } from '../source/current';
import { reasonOf, wordsOf, type Reason, type Step } from '../source/source';
import { t } from '../text';
import { addFile, dropFile, letGo, library, listsFor, sent, setAccount, whenSaved, withFiles } from './library';
import { createStore } from './store';
import { toast } from './toasts';

export type ItemState = 'waiting' | 'sending' | 'done' | 'failed' | 'unsure';
/** What is to be done with a file. */
export type Job = 'add' | 'delete';

export interface QueueItem {
  job: Job;
  entry: FileEntry;
  /** what is published; missing when the app was closed on the way: then it can only be looked up */
  file?: Blob;
  clean?: boolean;
  state: ItemState;
  /** 0 to 1 while it is sent */
  progress: number;
  reason?: Reason;
  /** what Hub said to it */
  said?: string;
  /** from a window that was closed: it is looked up, and only sent again when somebody says so */
  left?: boolean;
  /** a newer version: it was looked up what is there, before the first try */
  compared?: boolean;
  /** a newer version with an id of its own: the one before, which goes when this one is on QDN, and never sooner */
  instead?: FileEntry;
  /** the deletion of one like that: its newer version */
  newer?: FileEntry;
}

interface Queue {
  items: QueueItem[];
  running: boolean;
  /** the next ones have to wait for a block */
  waits: boolean;
}

/**
 * The files on their way to QDN, or off it. Every file keeps its id from the first try to the last, so
 * trying again can never make a second copy, and what is done is never sent, or paid, twice.
 */
export const queue = createStore<Queue>({ items: [], running: false, waits: false });

export const isOpen = (item: QueueItem): boolean => item.state !== 'done';
/** The files that are on their way, or nobody knows. They have to get there before anything else can be done with them. */
export const busyKeys = (items: readonly QueueItem[]): ReadonlySet<string> =>
  new Set(items.filter((i) => isOpen(i) && i.state !== 'failed').flatMap((i) => [i.entry, ...(i.instead ? [i.instead] : [])].map(keyOf)));
/** It can be sent (again): a deletion needs nothing for that, a file has to be in memory still. */
export const canGoOn = (item: QueueItem): boolean => isOpen(item) && (item.job === 'delete' || !!item.file);

function mark(id: string, change: Partial<QueueItem>): void {
  queue.set((q) => ({ items: q.items.map((i) => (keyOf(i.entry) === id ? { ...i, ...change } : i)) }));
}

function arrived(id: string): void {
  const item = queue.get().items.find((i) => keyOf(i.entry) === id);
  if (!item || item.state === 'done') return;
  mark(id, { state: 'done', progress: 1, reason: undefined, said: undefined });
  if (item.job === 'delete') dropFile(item.entry);
  else addFile(item.entry);
  if (item.instead) oldOneGoes(item.instead, item.entry, item.left);
  void write();
}

/** Its newer version is on QDN, so it can be deleted. After a window was closed it is looked up first: Hub may have gone on. */
function oldOneGoes(entry: FileEntry, newer: FileEntry, left?: boolean): void {
  const key = keyOf(entry);
  const { items } = queue.get();
  if (items.some((i) => keyOf(i.entry) === key && i.job === 'delete' && i.state !== 'failed')) return;
  const next: QueueItem = { job: 'delete', entry, newer, progress: 0, ...(left ? { state: 'unsure', left } : { state: 'waiting' }) };
  queue.set({ items: [...items.filter((i) => keyOf(i.entry) !== key), next] });
}

function onStep(step: Step): void {
  if (step.state === 'done') return arrived(step.id);
  // What got through stays through, whatever is said about it later.
  if (queue.get().items.some((i) => keyOf(i.entry) === step.id && i.state === 'done')) return;
  if (step.state === 'sending') mark(step.id, { state: 'sending', progress: step.progress, reason: undefined, said: undefined });
  else if (step.state === 'failed') mark(step.id, { state: 'failed', reason: step.reason, said: step.said });
  else mark(step.id, { state: 'unsure' });
}

/** Of a newer version there is something under the same id already: only what came after that is it. */
const isThere = async (entry: FileEntry): Promise<boolean> => (entry.before ? (await theSource().newest(entry)) > entry.before : theSource().isPublished(entry));

/** Notes down when what is there now was published, by the clock of the node: the one here can be wrong. */
async function compare(items: readonly QueueItem[]): Promise<void> {
  for (const { entry, compared } of items) {
    if (!entry.before || compared) continue;
    const at = await theSource().newest(entry).catch(() => 0);
    mark(keyOf(entry), { compared: true, entry: { ...entry, before: at || entry.before } });
  }
}

/**
 * Asks QDN what became of these. What Hub calls failed can have got there all the same, and would be
 * paid twice. With `again`, what isn't there waits for its next try. Without an answer it ends at once, and
 * nobody knows about the others either.
 */
async function lookUp(which: (item: QueueItem) => boolean, again: boolean): Promise<void> {
  const seen = new Set<string>();
  // One that got there can bring the next one along: the version before it.
  const nextOne = () => queue.get().items.find((i) => (i.state === 'unsure' || i.state === 'failed') && which(i) && !seen.has(keyOf(i.entry)));
  for (let item = nextOne(); item; item = nextOne()) {
    const { job, entry, instead } = item;
    const id = keyOf(entry);
    seen.add(id);
    try {
      if (await (job === 'delete' ? theSource().isDeleted(entry) : isThere(entry))) arrived(id);
      else mark(id, again && canGoOn(item) ? { state: 'waiting', progress: 0, reason: undefined, said: undefined, left: undefined } : { state: 'failed', reason: job === 'delete' ? 'stopped' : entry.before || instead ? 'notReplaced' : 'closed' });
    } catch {
      return mark(id, { state: 'unsure', reason: 'node', said: undefined });
    }
  }
}

/** A deletion can't be taken back. So the node itself has to say that the newer version is there before the one before goes. */
async function beSure(): Promise<void> {
  for (const { entry, newer, state } of queue.get().items) {
    if (!newer || state !== 'waiting') continue;
    const there = await theSource().isPublished(newer).catch(() => null);
    if (!there) mark(keyOf(entry), { state: 'failed', reason: there === null ? 'node' : 'notThere' });
  }
}

/** Sends some files that go together, and says of each what became of it. */
async function send(job: Job, items: readonly QueueItem[]): Promise<void> {
  const onWait = (waits: boolean) => queue.set({ waits });
  const entries = items.map((i) => i.entry);
  if (job === 'delete') return theSource().remove(entries, onStep, onWait);
  // Names and folders that still wait in the same lists go along: the list is paid for anyway.
  const lists = withFiles(listsFor(entries), entries);
  await theSource().publish(items.flatMap(({ entry, file, clean }) => (file ? [{ entry, file, clean }] : [])), lists, onStep, onWait);
  await sent(lists);
}

/** Sends what waits, after others were looked up. One run at a time: what is added meanwhile goes next, also while it only looks. */
async function run(first: () => Promise<void>): Promise<void> {
  if (queue.get().running) return;
  queue.set({ running: true });
  try {
    await whenSaved();
    await first();
    for (;;) {
      await beSure();
      const [next, ...others] = queue.get().items.filter((i) => i.state === 'waiting');
      if (!next) break;
      const { job } = next;
      const batch = [next, ...others.filter((i) => i.job === job)];
      const ids = new Set(batch.map((i) => keyOf(i.entry)));
      const now = () => queue.get().items.filter((i) => ids.has(keyOf(i.entry)));
      await compare(batch);
      // First written down, then sent: whatever happens, it can be looked up (F3).
      await write();
      try {
        await send(job, now());
        // Nobody said how it ended: not sure, so it is looked up before anything is sent again.
        for (const i of now()) if (i.state === 'waiting' || i.state === 'sending') mark(keyOf(i.entry), { state: 'unsure' });
      } catch (e) {
        for (const i of now()) if (isOpen(i)) mark(keyOf(i.entry), { state: 'failed', reason: reasonOf(e), said: wordsOf(e) });
        await letGo();
      }
    }
  } finally {
    queue.set({ running: false, waits: false });
    tellDeleted();
    void write();
    void refreshBalance();
  }
}

/** Somebody wants the rest, too. What was sent before is looked up first. */
export const goOn = (): Promise<void> => run(() => lookUp(() => true, true));

/** Finds out what became of files another window has left. None of them is sent. */
const onlyLook = (): Promise<void> => run(() => lookUp((i) => !!i.left, false));

/** When nothing but deletions was to do and all are done, a short word is enough. What didn't work stays on the card. */
function tellDeleted(): void {
  const { items } = queue.get();
  if (!items.length || items.some((i) => isOpen(i) || i.job !== 'delete')) return;
  queue.set({ items: [] });
  toast(t('deleted', { n: items.length }), { kind: 'success' });
}

async function refreshBalance(): Promise<void> {
  // The last one stays when it can't be read.
  await theSource().account().then(setAccount, () => undefined);
}

function put(items: readonly Omit<QueueItem, 'state' | 'progress'>[]): void {
  // A finished batch makes room for the new one.
  const left = queue.get().items.some(isOpen) ? queue.get().items : [];
  // What is on its way stays as it is, and a deletion that failed is looked up first. Else what failed makes room for what is wanted now.
  const open = new Map(left.filter(isOpen).map((i) => [keyOf(i.entry), i]));
  const fresh = items.filter((i) => {
    const there = open.get(keyOf(i.entry));
    return !there || (there.state === 'failed' && !(there.job === 'delete' && i.job === 'delete'));
  });
  const again = new Set(fresh.map((i) => keyOf(i.entry)));
  // The same for a newer version with an id of its own, where the one before is what both have in common.
  const olds = new Set(fresh.flatMap((i) => (i.instead ? [keyOf(i.instead)] : [])));
  const makesRoom = (i: QueueItem) => again.has(keyOf(i.entry)) || (i.state === 'failed' && !!i.instead && olds.has(keyOf(i.instead)));
  queue.set({ items: [...left.filter((i) => !makesRoom(i)), ...fresh.map((i): QueueItem => ({ ...i, state: 'waiting', progress: 0 }))] });
  // What is stuck stays so until somebody wants it again: whoever adds a file isn't asked once more for what they declined.
  const wanted = new Set(items.map((i) => keyOf(i.entry)));
  void run(() => lookUp((i) => wanted.has(keyOf(i.entry)), true));
}

export const enqueue = (files: readonly NewVersion[]): void => put(files.map(({ entry, file, clean, instead }) => ({ job: 'add', entry, file, clean, ...(instead ? { instead } : {}) })));

/** A file leaves the list when QDN has taken its deletion, not before (F7). */
export const deleteFiles = (files: readonly FileEntry[]): void => put(files.map((entry) => ({ job: 'delete', entry })));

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
  /** keys of those that were to be deleted */
  leaving?: string[];
  /** by the key of a newer version: the one before, which was to go after it */
  instead?: Record<string, FileEntry>;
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

/** The lists on QDN have the keys, and here nobody needs them. */
function withoutKeys({ small: _small, ...entry }: FileEntry): FileEntry {
  if (!entry.seal) return entry;
  const { key: _key, iv: _iv, sum: _sum, ...seal } = entry.seal;
  return { ...entry, seal };
}

/** Writes down what is on its way. */
async function write(): Promise<void> {
  const { address } = library.get();
  // Of an older version that is to go, the newer one is written down: that comes first, also in the next window.
  const open = queue.get().items.filter(isOpen).map((i): QueueItem => (i.newer ? { ...i, job: 'add', entry: i.newer, instead: i.entry } : i));
  const entries = open.map(({ entry }) => withoutKeys(entry));
  const leaving = open.filter((i) => i.job === 'delete').map((i) => keyOf(i.entry));
  const instead = Object.fromEntries(open.flatMap((i) => (i.instead ? [[keyOf(i.entry), withoutKeys(i.instead)]] : [])));
  clearInterval(signs);
  if (entries.length) signs = setInterval(() => void write(), SIGN_MS);
  if (!address) return;
  await theSource().safe.update<Record<string, Kept>>(`batches ${address}`, (all = {}) => {
    const { [WINDOW]: _mine, ...others } = all;
    const next = entries.length ? { ...others, [WINDOW]: { at: Date.now(), entries, ...(leaving.length ? { leaving } : {}), ...(Object.keys(instead).length ? { instead } : {}) } } : others;
    return Object.keys(next).length ? next : undefined;
  });
}

/** Takes over what windows that are gone have left, and looks up what became of it. */
export async function takeOver(): Promise<void> {
  const { address } = library.get();
  if (!address) return;
  let found: Pick<QueueItem, 'job' | 'entry' | 'instead'>[] = [];
  const said = closed.all();
  await theSource().safe.update<Record<string, Kept>>(`batches ${address}`, (all = {}) => {
    const isGone = ([window, { at }]: [string, Kept]) => window !== WINDOW && (said.includes(window) || Date.now() - at > GONE_MS);
    const left = Object.entries(all).filter(isGone).map(([, batch]) => batch);
    found = left.flatMap(({ entries, leaving = [], instead = {} }) =>
      entries.map((entry) => {
        const old = instead[keyOf(entry)];
        return { job: leaving.includes(keyOf(entry)) ? 'delete' : 'add', entry, ...(old ? { instead: old } : {}) } as const;
      }),
    );
    if (!left.length) return Object.keys(all).length ? all : undefined;
    // They are this window's now: when it is closed before they were looked up, the next one finds them.
    const mine = [...left, ...(all[WINDOW] ? [all[WINDOW]] : [])];
    return { ...Object.fromEntries(Object.entries(all).filter((one) => !isGone(one))), [WINDOW]: { at: Date.now(), entries: mine.flatMap((b) => b.entries), leaving: mine.flatMap((b) => b.leaving ?? []), instead: Object.assign({}, ...mine.map((b) => b.instead)) as Record<string, FileEntry> } };
  });
  closed.drop(said);
  const here = new Set(queue.get().items.map((i) => keyOf(i.entry)));
  const items = found.filter(({ entry }) => !here.has(keyOf(entry))).map((i): QueueItem => ({ ...i, state: 'unsure', progress: 0, left: true }));
  if (!items.length) return;
  queue.set((q) => ({ items: [...items, ...q.items] }));
  await onlyLook();
  for (let i = 0; i < LOOK_AGAIN && queue.get().items.some((x) => x.left && isOpen(x)); i += 1) {
    await new Promise((go) => setTimeout(go, LOOK_AGAIN_MS));
    await onlyLook();
  }
}

/** Begins to look after files that were left on their way. */
export function watchBatches(): void {
  void takeOver();
  setTimeout(() => void takeOver(), GONE_MS + SIGN_MS);
  window.addEventListener('pagehide', () => queue.get().items.some(isOpen) && closed.add(WINDOW));
  window.addEventListener('pageshow', () => closed.drop([WINDOW]));
}
