import { waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { device } from '../device/device';
import { planFiles, toPublish } from '../files/plan';
import { keyOf, type FileEntry } from '../files/types';
import { setSource } from '../source/current';
import { madeUpSource } from '../source/madeUp';
import { Problem, type Source, type Step, type ToPublish } from '../source/source';
import { createFolder, library, loadAccount, loadMine, renameFile } from './library';
import { deleteFiles, enqueue, goOn, leaveRest, queue, takeOver } from './queue';

type Send = (files: ToPublish[], onStep: (step: Step) => void) => Promise<void>;
type Remove = (files: FileEntry[], onStep: (step: Step) => void) => Promise<void>;

/** A source that publishes as each test says and remembers what it was asked for. */
function withPublish(...sends: Send[]) {
  const asked: string[][] = [];
  const onQdn = new Set<string>();
  const made = madeUpSource({ pause: 0 });
  const lists = { get: true };
  const source: Source = {
    ...made,
    publish: async (files, all, onStep) => {
      asked.push(files.map((f) => f.entry.name));
      if (lists.get) await made.saveLists(all);
      const send = sends.shift();
      if (!send) throw new Error('asked once too often');
      await send(files, onStep);
    },
    isPublished: async (file) => onQdn.has(file.id),
  };
  setSource(source);
  return { asked, onQdn, lists };
}

const three = () => toPublish(planFiles(['one.txt', 'two.txt', 'three.txt'].map((n) => new File([n], n)), []), { folder: null, access: 'private', owner: 'Mara Lind' });
const all: Send = async (files, onStep) => files.forEach((f) => onStep({ id: keyOf(f.entry), state: 'done' }));
const states = () => queue.get().items.map((i) => i.state);
const inList = (name: string) => library.get().mine.list?.files.filter((f) => f.name === name).length;
const ended = () => waitFor(() => expect(queue.get().running).toBe(false));

beforeEach(async () => {
  setSource(madeUpSource({ pause: 0 }));
  await Promise.all([loadAccount(), loadMine()]);
});

describe('F3: a batch that breaks off', () => {
  it('goes on with only what is missing, and nothing is paid or listed twice', async () => {
    const { asked } = withPublish(async (files, onStep) => {
      onStep({ id: keyOf(files[0].entry), state: 'done' });
      onStep({ id: keyOf(files[1].entry), state: 'failed', reason: 'node' });
      onStep({ id: keyOf(files[2].entry), state: 'done' });
    }, all);
    enqueue(three());
    await ended();
    expect(states()).toEqual(['done', 'failed', 'done']);
    // What got through is in the list at once, not only when everything did.
    expect(['one.txt', 'two.txt', 'three.txt'].map(inList)).toEqual([1, 0, 1]);

    const before = queue.get().items[1].entry.id;
    await goOn();
    expect(asked).toEqual([['one.txt', 'two.txt', 'three.txt'], ['two.txt']]);
    expect(states()).toEqual(['done', 'done', 'done']);
    expect(queue.get().items[1].entry.id).toBe(before);
    expect(['one.txt', 'two.txt', 'three.txt'].map(inList)).toEqual([1, 1, 1]);
  });

  it('looks up first what nobody knows about, and does not send it again when it is there', async () => {
    const { asked, onQdn } = withPublish(async (files, onStep) => {
      onStep({ id: keyOf(files[0].entry), state: 'done' });
      onStep({ id: keyOf(files[1].entry), state: 'unsure' });
      onQdn.add(files[1].entry.id);
      // Nothing at all is said about the third one.
    }, all);
    enqueue(three());
    await ended();
    expect(states()).toEqual(['done', 'unsure', 'unsure']);
    await goOn();
    expect(asked[1]).toEqual(['three.txt']);
    expect(states()).toEqual(['done', 'done', 'done']);
    expect(inList('two.txt')).toBe(1);
  });

  it('sends nothing while it can’t be looked up', async () => {
    const { asked } = withPublish(async () => undefined);
    enqueue(three());
    await ended();
    setSource({ ...madeUpSource({ pause: 0 }), isPublished: () => Promise.reject(new Problem('node')) });
    await goOn();
    expect(asked).toHaveLength(1);
    expect(states()).toEqual(['unsure', 'unsure', 'unsure']);
  });

  it('a declined batch says so and can be tried again', async () => {
    withPublish(() => Promise.reject(new Problem('declined')), all);
    enqueue(three());
    await ended();
    expect(queue.get().items.map((i) => i.reason)).toEqual(['declined', 'declined', 'declined']);
    await goOn();
    expect(states()).toEqual(['done', 'done', 'done']);
  });
});

describe('the queue', () => {
  it('runs once at a time, and files added meanwhile go next', async () => {
    let free = () => undefined as void;
    const { asked } = withPublish(async (files, onStep) => {
      await new Promise<void>((done) => (free = done));
      await all(files, onStep);
    }, all);
    enqueue(three());
    await waitFor(() => expect(asked).toHaveLength(1));
    enqueue(toPublish(planFiles([new File(['four'], 'four.txt')], []), { folder: null, access: 'private', owner: 'Mara Lind' }));
    void goOn();
    expect(asked).toHaveLength(1);
    free();
    await ended();
    expect(asked).toEqual([['one.txt', 'two.txt', 'three.txt'], ['four.txt']]);
    expect(states()).toEqual(['done', 'done', 'done', 'done']);
  });

  it('a finished batch makes room for the next, one that is stuck does not', async () => {
    withPublish(all, async (files, onStep) => files.forEach((f) => onStep({ id: keyOf(f.entry), state: 'failed', reason: 'node' })), all);
    enqueue(three());
    await ended();
    enqueue(three());
    await ended();
    expect(states()).toEqual(['failed', 'failed', 'failed']);
    leaveRest();
    expect(queue.get().items).toEqual([]);
  });
});

describe('deleting', () => {
  const DELETE = ['Garden plan.pdf', 'Under the red sail.jpg', 'Morning tune.wav'];
  /** A source that deletes as each test says and remembers what it was asked for. */
  function withRemove(...sends: Remove[]) {
    const asked: string[][] = [];
    const offQdn = new Set<string>();
    const looked: string[] = [];
    setSource({
      ...madeUpSource({ pause: 0 }),
      remove: async (files, onStep) => {
        asked.push(files.map((f) => `${f.owner}: ${f.name}`));
        const send = sends.shift();
        if (!send) throw new Error('asked once too often');
        await send(files, onStep);
      },
      isDeleted: async (file) => {
        looked.push(file.name);
        return offQdn.has(file.name);
      },
    });
    return { asked, offQdn, looked };
  }
  const entry = (name: string): FileEntry => library.get().mine.list?.files.find((f) => f.name === name) as FileEntry;
  const entries = () => DELETE.map(entry);
  const gone: Remove = async (files, onStep) => files.forEach((f) => onStep({ id: keyOf(f), state: 'done' }));

  it('F7: a file leaves the list only when QDN took its deletion, each one by itself', async () => {
    const { asked, looked } = withRemove(async (files, onStep) => {
      onStep({ id: keyOf(files[0]), state: 'done' });
      onStep({ id: keyOf(files[1]), state: 'failed', reason: 'unknown', said: 'The node refused it' });
      onStep({ id: keyOf(files[2]), state: 'done' });
    }, gone);
    deleteFiles(entries());
    // Nothing is gone before it is.
    expect(DELETE.map(inList)).toEqual([1, 1, 1]);
    await ended();
    expect(states()).toEqual(['done', 'failed', 'done']);
    expect(DELETE.map(inList)).toEqual([0, 1, 0]);

    await goOn();
    expect(looked).toEqual(['Under the red sail.jpg']);
    // F8: with the name that published it, and only what is still there.
    expect(asked).toEqual([['Mara Lind: Garden plan.pdf', 'Mara Fotos: Under the red sail.jpg', 'Mara Lind: Morning tune.wav'], ['Mara Fotos: Under the red sail.jpg']]);
    expect(DELETE.map(inList)).toEqual([0, 0, 0]);
    // With all of them gone there is nothing left to say on the card.
    expect(states()).toEqual([]);
  });

  it('declined, everything stays, and adding a file doesn’t ask for the deletion again', async () => {
    const { asked } = withRemove(() => Promise.reject(new Problem('declined')), gone);
    deleteFiles(entries().slice(0, 1));
    await ended();
    expect(queue.get().items.map((i) => [i.state, i.reason])).toEqual([['failed', 'declined']]);
    enqueue(three().slice(0, 2));
    await ended();
    expect(asked).toHaveLength(1);
    expect(states()).toEqual(['failed', 'done', 'done']);
    expect(inList('Garden plan.pdf')).toBe(1);
    // Whoever asks for it once more gets it once more.
    deleteFiles(entries().slice(0, 1));
    await ended();
    expect(asked).toHaveLength(2);
    expect(inList('Garden plan.pdf')).toBe(0);
  });

  it('pays nothing twice when nobody knows what became of it', async () => {
    const { asked, offQdn } = withRemove(async (files, onStep) => files.forEach((f) => onStep({ id: keyOf(f), state: 'unsure' })), gone);
    deleteFiles(entries());
    await ended();
    offQdn.add('Garden plan.pdf').add('Morning tune.wav');
    await goOn();
    expect(asked[1]).toEqual(['Mara Fotos: Under the red sail.jpg']);
    expect(DELETE.map(inList)).toEqual([0, 0, 0]);
  });

  it('lets go of a name that was waiting for a file that is gone', async () => {
    withRemove(gone);
    renameFile(entry('Garden plan.pdf'), 'Beds.pdf');
    createFolder({ at: 'mine' }, 'Sailing', null);
    deleteFiles([entry('Beds.pdf')]);
    await ended();
    const { files, folders } = library.get().changes.mine.notes;
    expect([files.size, folders.size]).toEqual([0, 1]);
  });

  it('a window that was closed on the way: what is gone goes, the rest isn’t sent without asking', async () => {
    const { asked, offQdn } = withRemove(gone);
    const address = library.get().account?.address;
    const left = entries().map((e) => ({ ...e }));
    await device().update(`batches ${address}`, () => ({ other: { at: 0, entries: left, leaving: left.map(keyOf) } }));
    offQdn.add('Garden plan.pdf');
    vi.useFakeTimers({ shouldAdvanceTime: true });
    void takeOver();
    await waitFor(() => expect(states()).toEqual(['done', 'failed', 'failed']));
    expect(queue.get().items[1].reason).toBe('stopped');
    expect(DELETE.map(inList)).toEqual([0, 1, 1]);
    expect(asked).toEqual([]);
    await goOn();
    expect(asked).toHaveLength(1);
    expect(DELETE.map(inList)).toEqual([0, 0, 0]);
  });

  it('writes down what is on its way without the keys of files', async () => {
    let seen = '';
    withRemove(async (files, onStep) => {
      seen = JSON.stringify(await device().get(`batches ${library.get().account?.address}`));
      await gone(files, onStep);
    });
    const file = entry('Garden plan.pdf');
    deleteFiles([{ ...file, seal: { for: 'me', key: 'the key', iv: 'the start' } }]);
    await ended();
    expect(seen).toContain('Garden plan.pdf');
    expect(seen).not.toMatch(/the key|the start/);
  });
});

describe('the list that goes with the files', () => {
  it('takes names and folders along that still waited, for the same payment', async () => {
    withPublish(all);
    createFolder({ at: 'mine' }, 'Sailing', null);
    createFolder({ at: 'mine' }, 'Skiing', null);
    enqueue(three());
    await ended();
    expect(library.get().changes).toEqual({});
  });

  it('waits on this device with its new files when only the files got through', async () => {
    withPublish(all).lists.get = false;
    enqueue(three());
    await ended();
    expect(states()).toEqual(['done', 'done', 'done']);
    expect([...library.get().changes.mine.notes.files.values()].map((f) => f.name).sort()).toEqual(['one.txt', 'three.txt', 'two.txt']);
  });
});

describe('an app that is closed while files are on their way', () => {
  /** What another window left behind. */
  const leave = (at: number) => device().update(`batches ${library.get().account?.address}`, () => ({ other: { at, entries: three().map((f) => f.entry) } }));

  it('F3: looks up at the next start what became of them, and says it', async () => {
    const { asked, onQdn } = withPublish();
    const left = await leave(0);
    left?.other.entries.slice(0, 2).forEach((e) => onQdn.add(e.id));
    vi.useFakeTimers({ shouldAdvanceTime: true });
    void takeOver();
    await waitFor(() => expect(states()).toEqual(['done', 'done', 'failed']));
    expect(queue.get().items[2].reason).toBe('closed');
    // Their names come back, and nothing is sent again.
    expect(['one.txt', 'two.txt', 'three.txt'].map(inList)).toEqual([1, 1, 0]);
    expect(asked).toEqual([]);
    // Hub goes on by itself, so the last one may still come.
    onQdn.add(queue.get().items[2].entry.id);
    await vi.advanceTimersByTimeAsync(31_000);
    await waitFor(() => expect(states()).toEqual(['done', 'done', 'done']));
    await waitFor(async () => expect(await device().get(`batches ${library.get().account?.address}`)).toBeUndefined());
  });

  it('leaves the files of a window that is still open alone, and takes them as soon as it says that it closes', async () => {
    const { onQdn } = withPublish();
    const left = await leave(Date.now());
    await takeOver();
    expect(states()).toEqual([]);
    left?.other.entries.forEach((e) => onQdn.add(e.id));
    localStorage.setItem('q-manager-2-closed', '["other"]');
    await takeOver();
    expect(states()).toEqual(['done', 'done', 'done']);
    expect(localStorage.getItem('q-manager-2-closed')).toBeNull();
  });

  it('writes down what is on its way before anything is sent', async () => {
    let seen: unknown;
    withPublish(async (files, onStep) => {
      seen = await device().get(`batches ${library.get().account?.address}`);
      await all(files, onStep);
    });
    enqueue(three());
    await ended();
    expect(Object.values(seen as Record<string, { entries: { name: string }[] }>)[0].entries.map((e) => e.name)).toEqual(['one.txt', 'two.txt', 'three.txt']);
    await waitFor(async () => expect(await device().get(`batches ${library.get().account?.address}`)).toBeUndefined());
  });
});
