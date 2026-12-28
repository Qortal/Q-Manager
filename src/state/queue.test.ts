import { waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { planFiles, toPublish } from '../files/plan';
import { setSource } from '../source/current';
import { madeUpSource } from '../source/madeUp';
import { Problem, type Source, type Step, type ToPublish } from '../source/source';
import { createFolder, library, loadAccount, loadMine } from './library';
import { enqueue, goOn, leaveRest, queue } from './queue';

type Send = (files: ToPublish[], onStep: (step: Step) => void) => Promise<void | { listsSaved: boolean }>;

/** A source that publishes as each test says and remembers what it was asked for. */
function withPublish(...sends: Send[]) {
  const asked: string[][] = [];
  const onQdn = new Set<string>();
  const source: Source = {
    ...madeUpSource({ pause: 0 }),
    publish: async (files, _lists, onStep) => {
      asked.push(files.map((f) => f.entry.name));
      const send = sends.shift();
      if (!send) throw new Error('asked once too often');
      return (await send(files, onStep)) ?? { listsSaved: true };
    },
    isPublished: async (file) => onQdn.has(file.id),
  };
  setSource(source);
  return { asked, onQdn };
}

const three = () => toPublish(planFiles(['one.txt', 'two.txt', 'three.txt'].map((n) => new File([n], n)), []), { folder: null, access: 'private', owner: 'Mara Lind' });
const all: Send = async (files, onStep) => files.forEach((f) => onStep({ id: f.entry.id, state: 'done' }));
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
      onStep({ id: files[0].entry.id, state: 'done' });
      onStep({ id: files[1].entry.id, state: 'failed', reason: 'node' });
      onStep({ id: files[2].entry.id, state: 'done' });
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
      onStep({ id: files[0].entry.id, state: 'done' });
      onStep({ id: files[1].entry.id, state: 'unsure' });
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
    enqueue(toPublish(planFiles([new File(['4'], 'four.txt')], []), { folder: null, access: 'private', owner: 'Mara Lind' }));
    void goOn();
    expect(asked).toHaveLength(1);
    free();
    await ended();
    expect(asked).toEqual([['one.txt', 'two.txt', 'three.txt'], ['four.txt']]);
    expect(states()).toEqual(['done', 'done', 'done', 'done']);
  });

  it('a finished batch makes room for the next, one that is stuck does not', async () => {
    withPublish(all, async (files, onStep) => files.forEach((f) => onStep({ id: f.entry.id, state: 'failed', reason: 'node' })), all);
    enqueue(three());
    await ended();
    enqueue(three());
    await ended();
    expect(states()).toEqual(['failed', 'failed', 'failed']);
    leaveRest();
    expect(queue.get().items).toEqual([]);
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
    withPublish(async (files, onStep) => {
      await all(files, onStep);
      return { listsSaved: false };
    });
    enqueue(three());
    await ended();
    expect(states()).toEqual(['done', 'done', 'done']);
    expect(Object.values(library.get().changes)).toEqual([{ owner: 'Mara Lind', group: undefined, count: 3 }]);
  });
});
