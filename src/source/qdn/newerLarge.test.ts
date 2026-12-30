import { beforeEach, describe, expect, it, vi } from 'vitest';
import { device, memoryDevice, setDevice } from '../../device/device';
import { keyOf, type FileEntry } from '../../files/types';
import { ends, files, find, listOf, LONG, MARA, read, send } from '../../test/publishing';
import { standIn } from '../../test/qdn';
import { HARBOUR, ME } from '../../test/world';
import { qdnSource } from './index';

// So that small files are sealed while they are sent, as those over 50 MB are.
vi.mock('../../files/plan', async (real) => ({ ...(await real<typeof import('../../files/plan')>()), wholeUpTo: () => 10 }));

const NEXT = 'another film, quite different from the first one';
const world812 = () => standIn({ groups: [HARBOUR], members: { 812: [{ member: ME, primaryName: MARA }] } });
const newest = (text = NEXT) => new File([text], 'Film 2.mp4');

beforeEach(() => setDevice(memoryDevice()));

describe.each([
  { whose: 'one’s own', to: { access: 'private' as const } },
  { whose: 'one of a private group', to: { access: 'group' as const, group: 812 } },
])('a large sealed file, $whose', ({ to }) => {
  const list = (source: ReturnType<typeof qdnSource>) => (to.group ? source.group(to.group) : source.mine());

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
