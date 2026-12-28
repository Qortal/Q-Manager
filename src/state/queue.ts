import type { FileEntry } from '../files/types';
import { theSource } from '../source/current';
import { reasonOf, type Reason, type Step, type ToPublish } from '../source/source';
import { addFile, changesFor, count, forget, library, toSave } from './library';
import { createStore } from './store';

export type ItemState = 'waiting' | 'sending' | 'done' | 'failed' | 'unsure';

export interface QueueItem {
  entry: FileEntry;
  file: Blob;
  state: ItemState;
  /** 0 to 1 while it is sent */
  progress: number;
  reason?: Reason;
}

interface Queue {
  items: QueueItem[];
  running: boolean;
}

/**
 * The files on their way to QDN. Every file keeps its id from the first try to the last, so trying
 * again can never make a second copy, and what is done is never sent, or paid, twice.
 */
export const queue = createStore<Queue>({ items: [], running: false });

export const isOpen = (item: QueueItem): boolean => item.state !== 'done';

function mark(id: string, change: Partial<QueueItem>): void {
  queue.set((q) => ({ items: q.items.map((i) => (i.entry.id === id ? { ...i, ...change } : i)) }));
}

function arrived(id: string): void {
  const item = queue.get().items.find((i) => i.entry.id === id);
  if (!item || item.state === 'done') return;
  mark(id, { state: 'done', progress: 1, reason: undefined });
  addFile(item.entry);
}

function onStep(step: Step): void {
  if (step.state === 'done') arrived(step.id);
  else if (step.state === 'sending') mark(step.id, { state: 'sending', progress: step.progress, reason: undefined });
  else if (step.state === 'failed') mark(step.id, { state: 'failed', reason: step.reason });
  else mark(step.id, { state: 'unsure' });
}

/** Asks QDN for each file nobody knows about. Returns false when it could not be asked. */
async function lookUpUnsure(): Promise<boolean> {
  for (const item of queue.get().items.filter((i) => i.state === 'unsure')) {
    try {
      if (await theSource().isPublished(item.entry)) arrived(item.entry.id);
      else mark(item.entry.id, { state: 'waiting', progress: 0 });
    } catch {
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
    if (!(await lookUpUnsure())) return;
    let next = queue.get().items.filter(isOpen);
    while (next.length) {
      const batch = new Set(next.map((i) => i.entry.id));
      for (const id of batch) mark(id, { state: 'waiting', progress: 0, reason: undefined });
      // Names and folders that still wait in the same lists go along: the list is paid for anyway.
      const lists = changesFor(next.map((i) => i.entry));
      try {
        const { listsSaved } = await theSource().publish(next.map(({ entry, file }) => ({ entry, file })), toSave(lists), onStep);
        if (listsSaved) forget(lists);
        else count(queue.get().items.filter((i) => batch.has(i.entry.id) && i.state === 'done').map((i) => i.entry));
        // Nobody said how it ended: not sure, so it is looked up before anything is sent again.
        for (const i of queue.get().items) if (batch.has(i.entry.id) && (i.state === 'waiting' || i.state === 'sending')) mark(i.entry.id, { state: 'unsure' });
      } catch (e) {
        const reason = reasonOf(e);
        for (const i of queue.get().items) if (batch.has(i.entry.id) && isOpen(i)) mark(i.entry.id, { state: 'failed', reason });
      }
      next = queue.get().items.filter((i) => i.state === 'waiting' && !batch.has(i.entry.id));
    }
  } finally {
    queue.set({ running: false });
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
  queue.set({ items: [...left, ...files.map(({ entry, file }): QueueItem => ({ entry, file, state: 'waiting', progress: 0 }))] });
  void goOn();
}

/** Forgets what is not on QDN. What is on its way right now can't be called back. */
export function leaveRest(): void {
  if (queue.get().running) return;
  queue.set({ items: [] });
}
