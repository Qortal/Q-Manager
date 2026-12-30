import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { device, memoryDevice, setDevice } from '../../device/device';
import { newerVersion } from '../../files/plan';
import { keyOf, type FileEntry } from '../../files/types';
import { library, loadAccount, loadGroup, loadMine, pinFile } from '../../state/library';
import { enqueue, leaveRest, queue } from '../../state/queue';
import { bytes, ends, files, find, listOf, LONG, MARA, read, send } from '../../test/publishing';
import { standIn } from '../../test/qdn';
import { HARBOUR, ME, textOf } from '../../test/world';
import { setSource } from '../current';
import { qdnSource } from './index';

// So that small files are sealed while they are sent, as those over 50 MB are.
vi.mock('../../files/plan', async (real) => ({ ...(await real<typeof import('../../files/plan')>()), wholeUpTo: () => 10 }));

const NEXT = 'another film, quite different from the first one';
const world812 = () => standIn({ groups: [HARBOUR], members: { 812: [{ member: ME, primaryName: MARA }] } });
const newest = (text = NEXT) => new File([text], 'Film 2.mp4');

beforeEach(() => setDevice(memoryDevice()));
afterEach(() => leaveRest());

describe.each([
  { whose: 'one’s own', to: { access: 'private' as const } },
  { whose: 'one of a private group', to: { access: 'group' as const, group: 812 } },
])('a large sealed file, $whose', ({ to }) => {
  const list = (source: ReturnType<typeof qdnSource>) => (to.group ? source.group(to.group) : source.mine());

  it('gets its newer version under another id, with another key and another beginning, before it is deleted', async () => {
    const { world, sent } = world812();
    const items = files({ 'Film.mp4': LONG }, to);
    const source = qdnSource();
    await send(source, items, listOf(items));
    setSource(source);
    await Promise.all([loadAccount(), to.group ? loadGroup(to.group) : loadMine()]);
    const shown = () => (to.group ? library.get().groups[to.group]?.list : library.get().mine.list)?.files ?? [];
    pinFile(shown()[0], true);
    const [old] = shown();
    expect(old).toMatchObject({ pinned: true, seal: { iv: expect.any(String) } });

    enqueue([newerVersion(old, newest(), false)]);
    await vi.waitFor(() => expect(queue.get()).toMatchObject({ running: false, items: [{ job: 'add', state: 'done' }, { job: 'delete', state: 'done' }] }));

    const [[, first], [, second], [gone]] = sent();
    expect(sent()).toHaveLength(3);
    expect([first.encryption, second.encryption]).toMatchObject([{ encryptionType: 'streamed-v1' }, { encryptionType: 'streamed-v1' }]);
    for (const what of ['key', 'iv'] as const) expect((second.encryption as Record<string, string>)[what]).not.toBe((first.encryption as Record<string, string>)[what]);
    expect(second.identifier).not.toBe(first.identifier);
    expect([gone.identifier, gone.name]).toEqual([old.id, MARA]);
    // The deletion says nothing, and nothing of either film can be read.
    expect(bytes(world.things.filter((x) => x.id === old.id)[0]).length).toBeLessThanOrEqual(1);
    const everything = world.things.map((x) => textOf(bytes(x))).join();
    for (const word of ['Film', 'film', LONG]) expect(everything).not.toContain(word);

    // Another device sees one film, the new one, and so does this one.
    expect(shown()).toMatchObject([{ name: 'Film.mp4', id: second.identifier, pinned: true }]);
    expect(library.get().changes).toEqual({});
    setDevice(memoryDevice());
    const other = qdnSource();
    const there = await list(other);
    expect(there.files).toMatchObject([{ name: 'Film.mp4', pinned: true }]);
    expect(await read(other, find(there, 'Film.mp4'))).toBe(NEXT);
  });

  it('gets it also when it went out just now, and its list was not read again since', async () => {
    const { world, sent } = world812();
    const source = qdnSource();
    setSource(source);
    await Promise.all([loadAccount(), to.group ? loadGroup(to.group) : loadMine()]);
    const shown = () => (to.group ? library.get().groups[to.group]?.list : library.get().mine.list)?.files ?? [];
    const done = (n: number) => vi.waitFor(() => expect([queue.get().running, queue.get().items.map((i) => i.state)]).toEqual([false, Array.from({ length: n }, () => 'done')]));
    enqueue(files({ 'Film.mp4': LONG }, to));
    await done(1);
    const [old] = shown();
    enqueue([newerVersion(old, newest(), false)]);
    await done(2);
    expect(sent().map((all) => all.map((r) => r.identifier))).toEqual([[expect.any(String), old.id], [expect.any(String), shown()[0].id], [old.id]]);
    expect(shown()).toHaveLength(1);
    expect(shown()[0].id).not.toBe(old.id);
    setDevice(memoryDevice());
    const other = qdnSource();
    expect(await read(other, find(await list(other), 'Film.mp4'))).toBe(NEXT);
    expect(world.things.filter((x) => x.id === old.id).map((x) => bytes(x).length)).toEqual([1]);
  });

  it('is named with its key in a list that is saved later than the file, also after a new start', async () => {
    const { world } = world812();
    const items = files({ 'Film.mp4': LONG }, to);
    const source = qdnSource({ later: 0 });
    await Promise.all([source.mine(), list(source)]);
    const vault = () => device().get(`vault ${ME}`);
    await expect.poll(vault).toBeTruthy();
    const before = await vault();
    // Only the file gets through, and the app is closed.
    await send(source, items, []);
    await expect.poll(vault).not.toEqual(before);
    const later = qdnSource({ later: 0 });
    await Promise.all([later.mine(), list(later)]);
    await later.saveLists(listOf(items));
    // Another device, and nothing next to the file: only the list can tell.
    setDevice(memoryDevice());
    world.things.forEach((x) => x.id === items[0].entry.id && Object.assign(x, { title: '', description: '' }));
    const other = qdnSource();
    const film = find(await list(other), 'Film.mp4');
    expect(film.seal).toMatchObject({ key: expect.any(String), iv: expect.any(String), sum: expect.any(String) });
    expect(await read(other, film)).toBe(LONG);
  });

  it('is never sent a second time under the same id, even when that is asked for', async () => {
    const { sent } = world812();
    const items = files({ 'Film.mp4': LONG }, to);
    const source = qdnSource();
    await send(source, items, listOf(items));
    const old = find(await list(source), 'Film.mp4');
    const { iv: _iv, key: _key, ...seal } = old.seal ?? { for: 'me' as const };
    // Also not when only what stands next to it knows how it was sealed.
    for (const [from, entry] of [[source, old], [source, { ...old, seal }], [qdnSource(), { ...old, seal }]] as [typeof source, FileEntry][]) {
      const again = [{ entry: { ...entry, before: old.at }, file: newest() }];
      expect(ends(again, await send(from, again, listOf(again)))).toEqual(['failed']);
    }
    expect(sent()).toHaveLength(1);
    expect(keyOf(items[0].entry)).toBe(keyOf(old));
  });
});
