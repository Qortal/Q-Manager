import { publishAll, whilePublishing, type Parcel, type Sent } from '../../qortal/hub';
import { AT_ONCE, Problem, reasonOf, wordsOf, type Step } from '../source';
import { address, askNode } from './node';

const LOOK_MS = 10_000;
/** Blocks come about once a minute. When nothing moves for this long, Hub shall say what is wrong. */
const WAIT_MS = 20 * 60_000;

const pause = (ms: number): Promise<void> => new Promise((go) => setTimeout(go, ms));

async function countWaiting(publicKey: string): Promise<number> {
  const all = await askNode(address(['transactions', 'unconfirmed'], { creator: publicKey, limit: 100 }));
  return Array.isArray(all) ? all.filter((x: { type?: unknown } | null) => x?.type !== 'CHAT').length : 0;
}

/** Waits until so many more publishes fit in. */
export async function roomFor(count: number, publicKey: string, onWait: (waits: boolean) => void): Promise<void> {
  const end = Date.now() + WAIT_MS;
  let waits = false;
  // A node that doesn't tell is no reason to stop: Hub tries each one several times.
  while (Date.now() < end && (await countWaiting(publicKey).catch(() => 0)) + count > AT_ONCE) {
    if (!waits) onWait((waits = true));
    await pause(LOOK_MS);
  }
  if (waits) onWait(false);
}

/** One file of a batch. */
export interface Item {
  /** its key (keyOf) */
  id: string;
  /** makes what is sent, when its turn has come */
  prepare: () => Promise<Parcel>;
}

export interface Batch {
  publicKey: string;
  /** the lists, ready to go; they are in the first portion */
  lists?: Parcel[];
  items: readonly Item[];
  onStep: (step: Step) => void;
  onWait: (waits: boolean) => void;
  /** the lists are on QDN */
  onLists?: () => void;
}

/**
 * Sends a batch in portions, one approval for each. The lists go first. When somebody says no, or
 * nobody answers, nothing more is asked: what is left can go on later, under the same ids.
 */
export async function sendBatch({ publicKey, lists = [], items, onStep, onWait, onLists }: Batch): Promise<void> {
  const left = [...items];
  const fail = (all: readonly Item[], e: unknown) => all.forEach(({ id }) => onStep({ id, state: 'failed', reason: reasonOf(e), said: wordsOf(e) }));

  let first = lists;
  while (left.length) {
    const portion = left.splice(0, AT_ONCE - first.length);
    await roomFor(portion.length + first.length, publicKey, onWait);
    const sending: { item: Item; parcel: Parcel }[] = [];
    for (const item of portion) {
      onStep({ id: item.id, state: 'sending', progress: 0 });
      try {
        sending.push({ item, parcel: await item.prepare() });
      } catch (e) {
        fail([item], e);
      }
    }
    // Nobody pays for a list of files that don't come.
    if (!sending.length) continue;

    const stop = whilePublishing((isIt, part, done) => {
      const id = sending.find((s) => isIt(s.parcel))?.item.id;
      if (id) onStep(done ? { id, state: 'done' } : { id, state: 'sending', progress: part });
    });
    let sent: Sent;
    try {
      sent = await publishAll([...first, ...sending.map((s) => s.parcel)]);
    } catch (e) {
      if (reasonOf(e) === 'late') sending.forEach(({ item }) => onStep({ id: item.id, state: 'unsure' }));
      else fail(sending.map((s) => s.item), e);
      return fail(left, e);
    } finally {
      stop();
    }
    const stopped = sent.stopped ? new Problem('declined') : null;
    for (const { item, parcel } of sending) {
      const said = sent.failed.get(parcel);
      if (said !== undefined) fail([item], stopped ?? new Problem('unknown', said));
      else onStep({ id: item.id, state: sent.unsure.has(parcel) ? 'unsure' : 'done' });
    }
    if (first.length && first.every((p) => !sent.failed.has(p) && !sent.unsure.has(p))) onLists?.();
    if (stopped) return fail(left, stopped);
    first = [];
  }
}
