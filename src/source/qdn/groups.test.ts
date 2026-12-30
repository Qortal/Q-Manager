import { describe, expect, it, vi } from 'vitest';
import { memoryDevice, setDevice } from '../../device/device';
import { keyOf, type Listing } from '../../files/types';
import { pack, unpack } from '../../lists/format';
import { noteOf, notesOf, type FolderNote, type Notes } from '../../lists/notes';
import { bytes, ends, files, find, listed, listOf, LONG, MARA, names, published, read, send, tree } from '../../test/publishing';
import { standIn } from '../../test/qdn';
import { GARDEN, HARBOUR, ME, seal, textOf, unsealForGroup, type Thing, type World } from '../../test/world';
import { groupListId } from './ids';
import { qdnSource } from './index';

// So that a small file is sent the way one over 50 MB is, when a test wants that.
const whole = vi.hoisted(() => ({ upTo: 0 }));
vi.mock('../../files/plan', async (real) => {
  const plan = await real<typeof import('../../files/plan')>();
  return { ...plan, wholeUpTo: () => whole.upTo || plan.wholeUpTo() };
});

const LEA = 'Lea Brandt';
const both = [{ member: ME, primaryName: MARA }, { member: 'QLea', primaryName: LEA }];
const folderOf = (owner: string, name: string, group: number, more: Partial<FolderNote> = {}): FolderNote => ({ id: `${owner}/f_${name.toLowerCase()}`, name, parent: null, owner, group, changed: 5, ...more });
/** Another device, or one that was emptied. */
const elsewhere = () => {
  setDevice(memoryDevice());
  return qdnSource();
};
/** What anybody can read in the lists of a group, without any key. */
const inTheOpen = (world: World, group: number): string => world.things.filter((x) => /-files-v1$/.test(x.id) && x.id.includes(`-${group}-`)).map((x) => textOf(bytes(x))).join('\n');

describe('one’s own list in an open group', () => {
  const beds = folderOf(MARA, 'Beds', GARDEN.groupId);
  const tools = folderOf(MARA, 'Tools', GARDEN.groupId, { changed: 9 });
  const seeds = files({ 'Seeds.txt': LONG }, { access: 'public', group: 640, folder: beds.id });
  const things = async (): Promise<Thing[]> => [
    { service: seeds[0].entry.service, owner: MARA, id: seeds[0].entry.id, data: LONG, files: ['Seeds.txt'] },
    await published(notesOf([noteOf(seeds[0].entry)], [beds]), MARA, 640, 'open'),
  ];
  const inside = { groups: [GARDEN], members: { 640: both } };

  it.each<[string, Partial<World>]>([
    ['one was out of the group at the last start', { groups: [], members: { 640: [both[1]] } }],
    ['the node didn’t say which groups one is in', { ...inside, fails: (url) => (url.includes('/groups/member/') ? 500 : null) }],
    ['the node said nothing about the group', { ...inside, groups: [], fails: (url) => (/\/groups\/640$/.test(url) ? 500 : null) }],
  ])('is never taken for an empty one: %s', async (_, first) => {
    const qdn = standIn({ ...first, things: await things() });
    const before = qdnSource({ later: 0 });
    await before.mine();
    await before.group(640);
    // The next start, on the same device.
    Object.assign(qdn.world, { ...inside, fails: () => null });
    const source = qdnSource();
    await source.mine();
    expect(tree(await source.group(640))).toEqual({ Beds: ['Seeds.txt'] });
    await source.saveLists([{ owner: MARA, group: 640, notes: notesOf([], [tools]) }]);
    expect(tree(await elsewhere().group(640))).toEqual({ Beds: ['Seeds.txt'], Tools: [] });
  });
});

describe('a private group that is opened', () => {
  const walk = folderOf(MARA, 'Walk', HARBOUR.groupId, { sealed: 'group' });
  const tools = folderOf(MARA, 'Tools', HARBOUR.groupId, { changed: 9 });
  const save = (source: ReturnType<typeof qdnSource>, notes: Notes) => source.saveLists([{ owner: MARA, group: 812, notes }]);

  /** Mara puts a small and a large file into it, then it is opened. */
  async function opened() {
    const { world, sent } = standIn({ groups: [HARBOUR], members: { 812: both } });
    const source = qdnSource();
    const small = files({ 'Route.txt': LONG }, { access: 'group', group: 812, folder: walk.id });
    whole.upTo = 10;
    const large = files({ 'Film.mp4': LONG.repeat(3) }, { access: 'group', group: 812, folder: walk.id });
    await send(source, large, listOf(large, [walk]));
    whole.upTo = 0;
    await send(source, small);
    world.groups = [{ ...HARBOUR, isOpen: true }];
    return { world, sent, large: large[0].entry };
  }

  it('gets what is new in the open, and nothing that was sealed, whoever saves', async () => {
    const { world, large } = await opened();
    const sealed = textOf(bytes(listed(world, groupListId(812))[0]));
    for (const source of [qdnSource(), elsewhere()]) {
      await source.mine();
      expect(tree(await source.group(812))).toMatchObject({ Walk: ['Film.mp4', 'Route.txt'] });
      const items = files({ [source ? 'Tide.txt' : '']: LONG }, { access: 'public', group: 812, folder: tools.id });
      expect(ends(items, await send(source, items, listOf(items, [tools])))).toEqual(['done']);
    }
    const open = (await unpack(new Uint8Array(bytes(listed(world, groupListId(812, true))[0])), { owner: MARA, group: 812 })) as Notes;
    expect([...open.folders.values()].map((f) => f.name)).toEqual(['Tools']);
    expect([...open.files.values()].map((f) => f.name)).toEqual(['Tide.txt', 'Tide.txt']);
    // The sealed one was not even touched.
    expect(textOf(bytes(listed(world, groupListId(812))[0]))).toBe(sealed);
    const { key, iv } = (await unpack(new Uint8Array(unsealForGroup(bytes(listed(world, groupListId(812))[0]), 812)), { owner: MARA, group: 812 }))?.files.get(keyOf(large)) ?? {};
    expect(key && iv).toBeTruthy();
    for (const secret of ['Walk', 'Route', 'Film', key as string, iv as string]) expect(inTheOpen(world, 812)).not.toContain(secret);
  });

  it('a new name for what was sealed goes into the sealed list, and only there', async () => {
    const { world, sent } = await opened();
    const source = qdnSource();
    const route = find(await source.group(812), 'Route.txt');
    const note = { ...noteOf(route), name: 'Way.txt', changed: Date.now() + 9 };
    await save(source, notesOf([note], [{ ...walk, sealed: undefined, name: 'Coast', changed: Date.now() + 9 }]));
    // Nobody marked the folder, but its list is known.
    expect(sent().at(-1)?.map((r) => r.identifier)).toEqual([groupListId(812)]);
    expect(tree(await elsewhere().group(812))).toEqual({ Coast: ['Film.mp4', 'Way.txt'] });
    expect(inTheOpen(world, 812)).not.toMatch(/Way|Coast/);
  });

  it('a new member without its key sees what is open, and hears nothing of the rest', async () => {
    const { world } = await opened();
    const source = qdnSource();
    const items = files({ 'Tide.txt': LONG }, { access: 'public', group: 812, folder: tools.id });
    await send(source, items, listOf(items, [tools]));
    // Hub finds no key for this account.
    const { [0]: list } = listed(world, groupListId(812));
    list.data = seal.forGroup('sealed with a key this member never had', 813);
    const all = await elsewhere().group(812);
    expect(tree(all)).toEqual({ Tools: ['Tide.txt'] });
    expect(all.unread).toEqual([]);
  });

  it('one’s own sealed list that no key opens any more stays as it is, and new files still get their list', async () => {
    const { world } = await opened();
    const { [0]: list } = listed(world, groupListId(812));
    list.data = seal.forGroup('sealed with a key that is gone', 813);
    const before = list.data;
    const source = elsewhere();
    expect((await source.mine()).notes).toEqual([]);
    await save(source, notesOf([], [tools]));
    expect(listed(world, groupListId(812))[0].data).toBe(before);
    expect((await elsewhere().group(812)).folders.map((f) => f.name)).toEqual(['Tools']);
    // Nothing goes over what couldn't be read.
    await expect(save(source, notesOf([], [{ ...walk, name: 'Coast', changed: 99 }]))).rejects.toMatchObject({ reason: 'list' });
  });
});

describe('an open group that is made private', () => {
  const beds = folderOf(MARA, 'Beds', GARDEN.groupId);
  const pond = folderOf(LEA, 'Pond', GARDEN.groupId);
  const leas = files({ 'Fish.txt': LONG }, { access: 'public', group: 640, owner: LEA, folder: pond.id })[0].entry;
  const closed = { groups: [{ ...GARDEN, isOpen: false }], members: { 640: both } };
  const things = async (): Promise<Thing[]> => [
    { service: leas.service, owner: LEA, id: leas.id, data: LONG, files: ['Fish.txt'] },
    await published(notesOf([noteOf(leas)], [pond]), LEA, 640, 'open'),
    await published(notesOf([], [beds]), MARA, 640, 'open'),
  ];

  it('keeps what its members said while it was open, and what is new goes sealed', async () => {
    const { world, sent } = standIn({ ...closed, things: await things() });
    const source = qdnSource();
    await source.mine();
    expect(tree(await source.group(640))).toEqual({ Beds: [], Pond: ['Fish.txt'] });
    await source.saveLists([{ owner: MARA, group: 640, notes: notesOf([], [folderOf(MARA, 'Compost', 640, { changed: 9, sealed: 'group' })]) }]);
    expect(sent().at(-1)?.map((r) => r.identifier)).toEqual([groupListId(640)]);
    expect(inTheOpen(world, 640)).not.toContain('Compost');
    expect(tree(await elsewhere().group(640))).toEqual({ Beds: [], Pond: ['Fish.txt'], Compost: [] });
  });

  it('an open list of somebody who is no member doesn’t count, and when nobody can say who is one, that is said', async () => {
    const { world } = standIn({ ...closed, things: await things(), members: { 640: [both[0]] }, owners: { [LEA]: 'QLea' } });
    const all = await qdnSource().group(640);
    expect(tree(all)).toEqual({ Beds: [] });
    expect(all.unread).toEqual([]);
    world.fails = (url) => (url.includes('/groups/members/') ? 500 : null);
    expect((await elsewhere().group(640)).unread).toEqual([LEA, MARA]);
  });
});

describe('a list of somebody else', () => {
  const garden = { groups: [GARDEN], members: { 640: [both[0]] }, owners: { Stranger: 'QStranger', [LEA]: 'QLea' } };
  const junk = async (text: string): Promise<Thing> => ({ service: 'DOCUMENT', owner: 'Stranger', id: groupListId(640, true), data: await pack(text) });

  it('that fills the memory is not read, and of a stranger nobody hears', async () => {
    standIn({ ...garden, things: [await junk(`{"v":1,"files":[],"folders":[],"x":"${' '.repeat(40_000_000)}"}`)] });
    const all = await qdnSource().group(640);
    expect(all).toMatchObject({ files: [], folders: [], unread: [], notes: [] });
  });

  it('can name any place on QDN: only real ones are asked for', async () => {
    const said = Array.from({ length: 300 }, (_, i) => ({ service: `PLACE_${i}`, id: `qmo_${i}`, changed: 1 }));
    const { asked } = standIn({ ...garden, things: [await junk(JSON.stringify({ v: 1, files: [...said, { service: 'DOCUMENT', id: 'qmo_a', changed: 1 }], folders: [] }))] });
    expect((await qdnSource().group(640)).notes).toEqual([]);
    expect(asked.filter((url) => url.includes('PLACE_'))).toEqual([]);
    expect(asked.length).toBeLessThan(60);
  });

  it('shows no empty folder of somebody who isn’t in the group, which nobody could ever delete', async () => {
    const pond = folderOf(LEA, 'Pond', 640);
    const inside = folderOf(LEA, 'Fish', 640, { parent: pond.id });
    const [fish] = files({ 'Carp.txt': LONG }, { access: 'public', group: 640, owner: LEA, folder: inside.id });
    const notes = notesOf([noteOf(fish.entry)], [pond, inside, folderOf(LEA, 'Empty', 640)]);
    standIn({ ...garden, things: [{ service: fish.entry.service, owner: LEA, id: fish.entry.id, data: LONG, files: ['Carp.txt'] }, await published(notes, LEA, 640, 'open'), await junk('{"v":1,"files":[],"folders":[{"id":"f_ad","name":"Buy this"}]}')] });
    const all: Listing = await qdnSource().group(640);
    expect(names(all)).toEqual(['Carp.txt']);
    expect(all.folders.map((f) => f.name)).toEqual(['Pond', 'Fish']);
  });
});

it('a file of the group opens as before after all that', async () => {
  const { world } = standIn({ groups: [HARBOUR], members: { 812: both } });
  const items = files({ 'Route.txt': LONG }, { access: 'group', group: 812 });
  await send(qdnSource(), items);
  world.groups = [{ ...HARBOUR, isOpen: true }];
  const source = elsewhere();
  expect(await read(source, find(await source.group(812), 'Route.txt'))).toBe(LONG);
});
