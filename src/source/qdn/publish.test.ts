import { afterEach, describe, expect, it, vi } from 'vitest';
import { newerVersion } from '../../files/plan';
import { keyOf, MY_LIST, type FileEntry } from '../../files/types';
import { unpack } from '../../lists/format';
import { NO_NOTES, noteOf, notesOf, type FolderNote, type Notes } from '../../lists/notes';
import { linkTo } from '../../qortal/hub';
import { bytes, ends, files, find, listed, listOf, LONG, MARA, names, published, read, send, tree, trips } from '../../test/publishing';
import { standIn } from '../../test/qdn';
import { folder, from64, GARDEN, HARBOUR, keyNo, ME, oldFile, oldList, oldPrivate, openLink, seal, textOf, unseal, unsealForGroup, type Resource, type Thing, type World } from '../../test/world';
import { contentOf, setSource } from '../current';
import type { Source, Step } from '../source';
import { qdnSource } from './index';
import { MY_LIST_ID } from './ids';

afterEach(() => vi.useRealTimers());

describe('a private file', () => {
  it('goes out sealed, and nothing next to it says what it is', async () => {
    const { world, sent } = standIn();
    const items = files({ 'Boat insurance.pdf': LONG });
    expect(ends(items, await send(qdnSource(), items))).toEqual(['done']);

    expect(sent()).toHaveLength(1);
    const [[list, file]] = sent();
    expect(list).toMatchObject({ service: 'DOCUMENT_PRIVATE', name: MARA, identifier: MY_LIST_ID });
    expect(file).toMatchObject({ service: 'FILE', name: MARA, identifier: items[0].entry.id, filename: 'private.sealed' });
    expect((file.file as File).name).toBe('private.sealed');
    const all = JSON.stringify(world.things.map((x) => ({ ...x, data: textOf(bytes(x)) })));
    for (const word of ['Boat', 'insurance', 'pdf', LONG]) expect(all).not.toContain(word);
    // It is the form Hub knows, so it opens there and through links as well.
    const inside = JSON.parse(textOf(unseal(bytes(world.things[1])))) as { data: string; key: string };
    expect(textOf(from64(inside.data))).toBe(LONG);
    expect(from64(inside.key)).toHaveLength(32);
  });

  it('comes back on another device with name, folder and content', async () => {
    standIn();
    const items = files({ 'Boat insurance.pdf': LONG }, { folder: 'f_trips' });
    await send(qdnSource(), items, listOf(items, [trips]));
    const source = qdnSource();
    const all = await source.mine();
    expect(tree(all)).toEqual({ Trips: ['Boat insurance.pdf'] });
    expect(find(all, 'Boat insurance.pdf')).toMatchObject({ access: 'private', type: 'application/pdf', size: LONG.length, seal: { for: 'me', key: expect.any(String) } });
    expect(await read(source, find(all, 'Boat insurance.pdf'))).toBe(LONG);
    expect(all.notes).toEqual([]);
  });

  it('keeps its name when the list is lost', async () => {
    const { world } = standIn();
    const items = files({ 'Boat insurance for the small one with the red sail 2027.pdf': LONG, 'Mühle 🏕.txt': 'a mill' });
    await send(qdnSource(), items);
    world.things = world.things.filter((x) => x.id !== MY_LIST_ID);
    const source = qdnSource();
    const all = await source.mine();
    expect(names(all)).toEqual(['Boat insurance for the small one with the red sail 2027.pdf', 'Mühle 🏕.txt']);
    expect(await read(source, find(all, 'Mühle 🏕.txt'))).toBe('a mill');
  });

  it('F26: opens for others through its link, without being opened here first', async () => {
    const { world } = standIn();
    const items = files({ 'Boat insurance.pdf': LONG });
    await send(qdnSource(), items);
    const source = qdnSource();
    const [entry] = (await source.mine()).files;
    const link = linkTo(entry, source.linkKey(entry));
    expect(openLink(world, link)).toMatchObject({ content: LONG, says: { fileName: 'Boat insurance.pdf', mimeType: 'application/pdf' } });
    // Also when the list is lost: the label next to the file has the key, too.
    world.things = world.things.filter((x) => x.id !== MY_LIST_ID);
    const later = qdnSource();
    const [again] = (await later.mine()).files;
    expect(linkTo(again, later.linkKey(again))).toBe(link);
  });

  it('that is large is sealed while Hub sends it, and opens again', async () => {
    const { world, sent } = standIn();
    const film = new Uint8Array(51 * 1024 * 1024).map((_, i) => i % 251);
    const items = files({ 'Film.mp4': film });
    await send(qdnSource(), items);
    const [, file] = sent()[0];
    expect(file.encryption).toMatchObject({ encryptionType: 'streamed-v1' });
    const [thing] = world.things.filter((x) => x.id === items[0].entry.id);
    expect(bytes(thing)).toHaveLength(film.length);
    expect(bytes(thing).slice(0, 40)).not.toEqual(film.slice(0, 40));

    const same = async (source: Source) => {
      const [entry] = (await source.mine()).files;
      const back = new Uint8Array(await (await source.content(entry, new AbortController().signal)).arrayBuffer());
      return entry.name === 'Film.mp4' && back.length === film.length && back.every((b, i) => b === film[i]);
    };
    expect(await same(qdnSource())).toBe(true);
    // No chat knows this form, so there is no link that would look good and open nothing.
    const source = qdnSource();
    const [film1] = (await source.mine()).files;
    expect(() => source.linkKey(film1)).toThrow(expect.objectContaining({ reason: 'large' }));
    // Its key also lies next to the file, sealed.
    const lists = listed(world);
    world.things = [thing];
    expect(await same(qdnSource())).toBe(true);

    // A byte that was changed on the way is noticed.
    const broken = Uint8Array.from(bytes(thing));
    broken[1000] ^= 1;
    world.things = [...lists, { ...thing, data: broken }];
    await expect(same(qdnSource())).rejects.toMatchObject({ reason: 'locked' });
  }, 60_000);
});

describe('a public file', () => {
  it('goes out as it is, with its name, in the place for its kind', async () => {
    const { world, sent } = standIn();
    const long = `${'Harvest plan for the garden '.repeat(6)}2027.txt`;
    const items = files({ [long]: LONG, 'What? Who: me.jpg': 'no real picture, but larger than nothing' }, { access: 'public' });
    await send(qdnSource(), items);
    const [, plan, photo] = sent()[0];
    expect(plan).toMatchObject({ service: 'DOCUMENT', identifier: expect.stringMatching(/^qmf_/) });
    expect(photo).toMatchObject({ service: 'IMAGE', filename: 'What_ Who_ me.jpg', title: 'What? Who: me.jpg' });
    expect((photo.file as File).type).toBe('image/jpeg');
    expect(textOf(bytes(world.things[1]))).toBe(LONG);
    expect(names(await qdnSource().mine())).toEqual([long, 'What? Who: me.jpg'].sort());
    // Also without the list, as far as there is room for it.
    world.things = world.things.slice(1);
    expect(names(await qdnSource().mine())[0]).toMatch(/^Harvest plan for the garden .*\.txt$/);
  });
});

describe('files in a group', () => {
  const lea = { owner: 'Lea Brandt' };
  const world = { groups: [HARBOUR, GARDEN], members: { 812: [{ member: ME }, { member: 'QLea', primaryName: 'Lea Brandt' }], 640: [{ member: ME }] } };
  const [leas] = files({ 'Tent.txt': 'sleeps four' }, { access: 'group', group: 812, owner: 'Lea Brandt', folder: 'Lea Brandt/f_walk' });
  const leasThing: Thing = { ...lea, service: 'FILE', id: leas.entry.id, data: seal.forGroup('sleeps four', 812), files: ['group.sealed'] };
  const walk: FolderNote = { id: 'Lea Brandt/f_walk', name: 'Walk in March', parent: null, owner: 'Lea Brandt', group: 812, changed: 5 };

  it('of a private one are sealed for its members, the list with them', async () => {
    const { world: qdn, sent } = standIn(world);
    const items = files({ 'Route.txt': LONG }, { access: 'group', group: 812 });
    await send(qdnSource(), items);
    const [[list, file]] = sent();
    expect(list).toMatchObject({ service: 'DOCUMENT', name: MARA, identifier: 'grp-812-files-v1' });
    expect(file).toMatchObject({ service: 'FILE', identifier: expect.stringMatching(/^qmg_/), filename: 'group.sealed' });
    expect(textOf(unsealForGroup(bytes(qdn.things[1]), 812))).toBe(LONG);
    expect(JSON.stringify(qdn.things.map((x) => ({ ...x, data: textOf(bytes(x)) })))).not.toContain('Route');
    const source = qdnSource();
    const all = await source.group(812);
    expect(find(all, 'Route.txt')).toMatchObject({ access: 'group', group: 812, owner: MARA });
    expect(await read(source, find(all, 'Route.txt'))).toBe(LONG);
    // It stands in the group, not among one's own files as well.
    expect((await source.mine()).files).toEqual([]);
  });

  it('of an open one lie there open', async () => {
    const { sent } = standIn(world);
    const items = files({ 'Seeds.txt': LONG }, { access: 'public', group: 640 });
    await send(qdnSource(), items);
    const [[, file]] = sent();
    expect(file).toMatchObject({ service: 'DOCUMENT', identifier: expect.stringMatching(/^qmo_/), filename: 'Seeds.txt', title: 'Seeds.txt' });
    expect(names(await qdnSource().group(640))).toEqual(['Seeds.txt']);
    expect((await qdnSource().mine()).files).toEqual([]);
  });

  it('of others show with their folders, for every member', async () => {
    standIn({ ...world, things: [leasThing, await published(notesOf([noteOf(leas.entry)], [walk]), 'Lea Brandt', 812)] });
    const source = qdnSource();
    const all = await source.group(812);
    expect(tree(all)).toEqual({ 'Walk in March': ['Tent.txt'] });
    expect(all.folders[0].owner).toBe('Lea Brandt');
    expect(await read(source, find(all, 'Tent.txt'))).toBe('sleeps four');
  });

  it('nobody changes the folders or files of somebody else with a list of their own', async () => {
    const [mine] = files({ 'Mine.txt': 'mine' }, { access: 'group', group: 812 });
    const foreign: Notes = { files: new Map([[keyOf(leas.entry), { ...noteOf(leas.entry), name: 'Stolen.txt', changed: 99 }], [keyOf(mine.entry), { ...noteOf(mine.entry), owner: MARA }]]), folders: new Map([[walk.id, { ...walk, name: 'Taken over', changed: 99 }]]) };
    standIn({ ...world, things: [leasThing, await published(notesOf([noteOf(leas.entry)], [walk]), 'Lea Brandt', 812), await published(foreign, 'Tomas Reyes', 812)] });
    const all = await qdnSource().group(812);
    expect(names(all)).toEqual(['Tent.txt']);
    expect(all.folders.map((f) => [f.name, f.owner])).toEqual([['Walk in March', 'Lea Brandt'], ['Taken over', 'Tomas Reyes']]);
    expect(find(all, 'Tent.txt').folder).toBe(walk.id);
  });

  it('a list that lies open in a private group is from nobody with a key, and doesn’t count', async () => {
    standIn({ ...world, things: [leasThing, await published(notesOf([{ ...noteOf(leas.entry), name: 'Click me.txt' }], [walk]), 'Lea Brandt', 812, 'bare')] });
    const all = await qdnSource().group(812);
    expect(all.folders).toEqual([]);
    expect(names(all)).toEqual([]);
  });

  it('a list that can’t be read is said with its owner’s name', async () => {
    const list = await published(notesOf([noteOf(leas.entry)], [walk]), 'Lea Brandt', 812);
    standIn({ ...world, things: [leasThing, { ...list, status: 'BLOCKED' }] });
    expect((await qdnSource().group(812)).unread).toEqual(['Lea Brandt']);
  });
});

describe('a batch', () => {
  const many = (n: number) => files(Object.fromEntries(Array.from({ length: n }, (_, i) => [`${i}.txt`, `content ${i}`])), { access: 'public' });

  it('of 60 files takes three approvals, and the list goes first', async () => {
    const { sent, world } = standIn();
    const items = many(60);
    expect(new Set(ends(items, await send(qdnSource(), items)))).toEqual(new Set(['done']));
    expect(sent().map((s) => s.length)).toEqual([25, 25, 11]);
    expect(sent()[0][0].identifier).toBe(MY_LIST_ID);
    expect(listed(world)).toHaveLength(1);
    expect((await qdnSource().mine()).files).toHaveLength(60);
    expect(world.balance).toBeCloseTo(3.25 - 0.61);
  });

  it('waits for a block when too much is on its way already', async () => {
    const { sent, world } = standIn({ waiting: 24 });
    const source = qdnSource();
    const items = many(3);
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const waits: boolean[] = [];
    const run = source.publish(items, listOf(items), () => undefined, (w) => waits.push(w));
    await vi.waitFor(() => expect(waits).toEqual([true]));
    await vi.advanceTimersByTimeAsync(30_000);
    expect(sent()).toEqual([]);
    world.waiting = 2;
    await vi.advanceTimersByTimeAsync(11_000);
    await run;
    expect([waits, sent().length]).toEqual([[true, false], 1]);
  });

  it('F3: declined, nothing more is asked, and going on asks for the same ids', async () => {
    const { sent, world } = standIn({ ends: 'declined' });
    const source = qdnSource();
    const items = many(30);
    const steps = await send(source, items);
    expect(new Set(steps.filter((s) => s.state === 'failed').map((s) => s.state === 'failed' && s.reason))).toEqual(new Set(['declined']));
    expect(sent()).toHaveLength(1);
    expect(world.things).toEqual([]);
    world.ends = undefined;
    await send(source, items);
    expect(sent().slice(1).flat().map((r) => r.identifier)).toEqual([MY_LIST_ID, ...items.map((i) => i.entry.id)]);
  });

  it('F3: says which one didn’t get through, and pays the list only once', async () => {
    const refuse = (r: Resource) => (r.filename === '1.txt' ? 'refused' : 'there');
    const { sent, world } = standIn({ fate: refuse });
    const source = qdnSource();
    const items = many(3);
    const steps = await send(source, items);
    expect(ends(items, steps)).toEqual(['done', 'failed', 'done']);
    expect(steps.find((s) => s.state === 'failed')).toMatchObject({ reason: 'unknown', said: 'The node refused the publish' });
    expect(await source.isPublished(items[1].entry)).toBe(false);
    world.fate = () => 'there';
    await send(source, [items[1]], listOf(items));
    expect(sent()[1].map((r) => r.identifier)).toEqual([items[1].entry.id]);
  });

  it('F3: what Hub calls failed can have got there, and nobody knows after a silence', async () => {
    const { world } = standIn({ fate: (r) => (r.filename === '0.txt' ? 'thereAllTheSame' : 'there') });
    const source = qdnSource();
    const [first, ...others] = many(3);
    expect(ends([first], await send(source, [first]))).toEqual(['failed']);
    expect(await source.isPublished(first.entry)).toBe(true);
    world.ends = 'late';
    expect(ends(others, await send(source, others))).toEqual(['unsure', 'unsure']);
    expect(await source.isPublished(others[0].entry)).toBe(true);
  });

  it('a file that can’t be made ready stops none of the others, and is not paid', async () => {
    const { sent } = standIn();
    const items = files({ 'No photo.jpg': 'this is a text', 'Tent.txt': 'sleeps four' }, { access: 'public', clean: true });
    const steps = await send(qdnSource(), items);
    expect(ends(items, steps)).toEqual(['failed', 'done']);
    expect(steps.find((s) => s.state === 'failed')).toMatchObject({ reason: 'photo' });
    expect(sent()[0].map((r) => r.filename)).toEqual(['list.sealed', 'Tent.txt']);
  });
});

describe('the list on QDN', () => {
  const save = (source: Source, notes: Notes) => source.saveLists([{ ...MY_LIST, notes }]);
  const norway: FolderNote = { id: 'f_norway', name: 'Norway', parent: 'f_trips', changed: 7 };

  it('F16 F49: what another device saved meanwhile stays', async () => {
    const { world } = standIn();
    const here = qdnSource();
    await here.mine();
    await save(qdnSource(), notesOf([], [trips]));
    await save(here, notesOf([], [norway]));
    expect((await qdnSource().mine()).folders.map((f) => f.name)).toEqual(['Norway', 'Trips']);
    expect(listed(world)).toHaveLength(1);
  });

  it('the newest change of a name counts, whoever saves last', async () => {
    standIn();
    await save(qdnSource(), notesOf([], [{ ...trips, name: 'Journeys', changed: 20 }]));
    await save(qdnSource(), notesOf([], [{ ...trips, name: 'Old name', changed: 10 }]));
    expect((await qdnSource().mine()).folders.map((f) => f.name)).toEqual(['Journeys']);
  });

  it('that can’t be read is not replaced, and files go without it', async () => {
    const kept = { ...(await published(notesOf([], [trips]), MARA)), status: 'BLOCKED' };
    const { world, sent } = standIn({ things: [kept] });
    const source = qdnSource();
    expect((await source.mine()).notes).toEqual(['savedFolders']);
    await expect(save(source, notesOf([], [norway]))).rejects.toMatchObject({ reason: 'list' });
    expect(sent()).toEqual([]);
    const items = files({ 'Tent.txt': 'sleeps four' });
    expect(ends(items, await send(source, items))).toEqual(['done']);
    expect(sent()[0]).toHaveLength(1);
    expect(listed(world)).toEqual([kept]);
    // Its name waits on the device, and stands sealed next to the file as well. What the list says, nobody knows.
    expect(source.saved(MY_LIST)).toBeUndefined();
  });

  it('isn’t looked for when the node doesn’t answer, and nothing is saved over it', async () => {
    const { world, sent } = standIn({ things: [await published(notesOf([], [trips]), MARA)] });
    const source = qdnSource();
    await source.mine();
    world.fails = (url) => (url.includes(MY_LIST_ID) ? 500 : null);
    await expect(save(source, notesOf([], [norway]))).rejects.toMatchObject({ reason: 'list' });
    expect(sent()).toEqual([]);
  });

  it('lies under the primary name, the only one of several that can’t be sold', async () => {
    const { world } = standIn({ names: ['Mara Fotos', MARA], primary: MARA, chosen: 'Mara Fotos' });
    await save(qdnSource(), notesOf([], [trips]));
    expect(listed(world).map((x) => x.owner)).toEqual([MARA]);
    // Nobody can say which one it is: it stays where it is.
    world.fails = (url) => (url.includes('/names/primary/') ? 500 : null);
    await save(qdnSource(), notesOf([], [norway]));
    expect(listed(world).map((x) => x.owner)).toEqual([MARA]);
    expect((await qdnSource().mine()).folders.map((f) => f.name)).toEqual(['Norway', 'Trips']);
  });

  it('is joined with a copy that lies under another name, also when that can’t be read for a while', async () => {
    const copy = { ...(await published(notesOf([], [trips]), 'Mara Fotos')), status: 'BLOCKED' };
    const { world } = standIn({ names: ['Mara Fotos', MARA], primary: MARA, things: [copy] });
    const source = qdnSource();
    expect((await source.mine()).notes).toEqual(['savedFolders']);
    await save(source, notesOf([], [norway]));
    expect(listed(world).map((x) => x.owner).sort()).toEqual(['Mara Fotos', MARA]);
    copy.status = 'READY';
    expect((await qdnSource().mine()).folders.map((f) => f.name).sort()).toEqual(['Norway', 'Trips']);
  });

  it('says what the newest one says, also when a device wrote it that didn’t know the one before', async () => {
    const { world } = standIn();
    const source = qdnSource();
    expect(source.saved(MY_LIST)).toBeUndefined();
    await source.mine();
    expect(source.saved(MY_LIST)).toEqual(NO_NOTES);
    await save(source, notesOf([], [trips]));
    expect([...(source.saved(MY_LIST)?.folders.keys() ?? [])]).toEqual(['f_trips']);
    world.things = [{ ...(await published(notesOf([], [norway]), MARA)), at: Date.now() + 5000 }];
    expect((await source.mine()).folders.map((f) => f.name)).toEqual(['Norway']);
    expect([...(source.saved(MY_LIST)?.folders.keys() ?? [])]).toEqual(['f_norway']);
  });

  it('believes for an hour that what was saved here will show, then only the node', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { world } = standIn({ things: [{ ...(await published(notesOf([], [trips]), MARA)), at: Date.now() - 5000 }] });
    const before = [...world.things];
    const source = qdnSource();
    await source.mine();
    await save(source, notesOf([], [norway]));
    // The node never got it.
    world.things = before;
    expect((await source.mine()).folders.map((f) => f.name).sort()).toEqual(['Norway', 'Trips']);
    expect(source.saved(MY_LIST)?.folders.size).toBe(2);
    vi.setSystemTime(Date.now() + 61 * 60_000);
    expect(source.saved(MY_LIST)).toBeUndefined();
    expect((await source.mine()).folders.map((f) => f.name)).toEqual(['Trips']);
    expect(source.saved(MY_LIST)?.folders.size).toBe(1);
  });

  it('keeps what a later version wrote into it', async () => {
    const later = { ...trips, more: { color: 'red' } };
    const { world } = standIn({ things: [await published(notesOf([], [later]), MARA)] });
    await save(qdnSource(), notesOf([], [{ ...trips, name: 'Journeys', changed: 9 }]));
    const text = textOf(await gunzip(unsealList(listed(world)[0])));
    expect(JSON.parse(text)).toMatchObject({ v: 1, folders: [{ id: 'f_trips', name: 'Journeys', color: 'red' }] });
  });

  it('costs nothing when nothing in it is new, or when somebody says no', async () => {
    const { world, sent } = standIn();
    const source = qdnSource();
    await save(source, notesOf([], [trips]));
    await save(source, notesOf([], [trips]));
    expect(sent()).toHaveLength(1);
    world.ends = 'declined';
    await expect(save(source, notesOf([], [norway]))).rejects.toMatchObject({ reason: 'declined' });
    expect(source.saved(MY_LIST)?.folders.size).toBe(1);
  });

  it('C1: the first one takes along everything 0.2.7 had only on this device', async () => {
    const plan = 'pvt-q-manager-iFEaPTBMo4';
    localStorage.setItem(`q-manager-filesystem-v1:${ME}`, JSON.stringify(oldList({ public: [folder('Root', folder('Trips', oldFile('fjord.txt', { pinned: true })))], private: [folder('Root', oldPrivate('plan.txt', plan))] })));
    const things: Thing[] = [
      { service: 'DOCUMENT', owner: MARA, id: 'pub-q-manager-fjord', data: LONG },
      { service: 'DOCUMENT_PRIVATE', owner: MARA, id: plan, data: seal.forMe(LONG) },
    ];
    const { world } = standIn({ things });
    const source = qdnSource();
    expect((await source.mine()).notes).toEqual(['onlyHere']);
    await save(source, NO_NOTES);

    // Another device, without the old lists.
    localStorage.clear();
    const all = await qdnSource().mine();
    expect(tree(all)).toEqual({ Trips: ['fjord.txt'] });
    expect(names(all)).toEqual(['fjord.txt', 'plan.txt']);
    expect(find(all, 'fjord.txt').pinned).toBe(true);
    expect(all.notes).toEqual([]);
    expect(world.things).toHaveLength(3);
  });

  it('C1: isn’t offered when the backup of 0.2.7 knows it all', async () => {
    const list = oldList({ public: [folder('Root', folder('Trips', oldFile('fjord.txt')))] });
    localStorage.setItem(`q-manager-filesystem-v1:${ME}`, JSON.stringify(list));
    standIn({ things: [{ service: 'DOCUMENT', owner: MARA, id: 'pub-q-manager-fjord', data: LONG }, { service: 'DOCUMENT_PRIVATE', owner: MARA, id: 'q-manager-filesystem-v1', data: seal.forMe(JSON.stringify(list)) }] });
    expect((await qdnSource().mine()).notes).toEqual([]);
  });
});

const unsealList = (thing: Thing): Uint8Array => from64((JSON.parse(textOf(unseal(bytes(thing)))) as { data: string }).data);
const gunzip = async (packed: Uint8Array): Promise<Uint8Array> => {
  return new Uint8Array(await new Response(new Response(Uint8Array.from(packed)).body?.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
};

describe('a newer version', () => {
  const next = (old: FileEntry, content: string) => newerVersion(old, new File([content], old.name), false);

  it('opens here as soon as the list says that another device has published it', async () => {
    standIn();
    const [here, there] = [qdnSource(), qdnSource()];
    setSource(here);
    const items = files({ 'Plan.txt': LONG });
    await send(here, items, listOf(items));
    const open = async () => textOf(new Uint8Array(await (await contentOf(find(await here.mine(), 'Plan.txt'))).arrayBuffer()));
    expect(await open()).toBe(LONG);
    await send(there, [next(find(await there.mine(), 'Plan.txt'), `${LONG}, and newer`)]);
    expect(await open()).toBe(`${LONG}, and newer`);
  });
  const NEWER = 'what is in it from now on, and it is a good bit longer than before';
  /** What lies there for a file, without the content. */
  const label = (world: World, { id }: FileEntry) => world.things.filter((x) => x.id === id).map(({ service, owner, title, description, files: filename }) => ({ service, owner, title, description, filename }));

  it('of a private file opens from the links that are out, and tells nobody more than before', async () => {
    const { world } = standIn();
    const items = files({ 'Boat insurance.pdf': LONG });
    await send(qdnSource(), items);
    const source = qdnSource();
    const [before] = (await source.mine()).files;
    const link = linkTo(before, source.linkKey(before));
    const lay = label(world, before);
    const [first] = world.things.filter((x) => x.id === before.id).map(bytes);

    // It was renamed meanwhile. Its label is sealed with numbers that come from the id, so it must not change.
    const item = next({ ...before, name: 'The red boat.pdf' }, NEWER);
    expect(ends([item], await send(source, [item]))).toEqual(['done']);
    expect(label(world, before)).toEqual(lay);
    const [second] = world.things.filter((x) => x.id === before.id).map(bytes);
    // The same key for the same account, and another start for what is inside.
    expect(second.slice(48, 104)).toEqual(first.slice(48, 104));
    expect(second.slice(-52)).toEqual(first.slice(-52));
    expect(second.slice(24, 48)).not.toEqual(first.slice(24, 48));
    expect(openLink(world, link)).toMatchObject({ content: NEWER });

    const later = qdnSource();
    const [after] = (await later.mine()).files;
    // The name in the list stays what the list says: it was only said here that it is newer.
    expect(after).toMatchObject({ id: before.id, name: 'Boat insurance.pdf', size: NEWER.length });
    expect(await read(later, after)).toBe(NEWER);
    expect(linkTo(after, later.linkKey(after))).toBe(link);
  });

  it('of a file in a private group is sealed for its members', async () => {
    const { world } = standIn({ groups: [HARBOUR] });
    const items = files({ 'Route.txt': LONG }, { access: 'group', group: 812 });
    await send(qdnSource(), items);
    const source = qdnSource();
    const [before] = (await source.group(812)).files;
    const link = linkTo(before, source.linkKey(before));
    const lay = label(world, before);
    const item = next(before, NEWER);
    await send(source, [item]);
    expect(label(world, before)).toEqual(lay);
    expect(openLink(world, link, 812)).toMatchObject({ content: NEWER });
    expect((await qdnSource().group(812)).files).toMatchObject([{ name: 'Route.txt', size: NEWER.length }]);
  });

  it('of a public one goes to the same place, also when 0.2.7 published it', async () => {
    const { world, sent } = standIn({ things: [{ service: 'DOCUMENT', owner: MARA, id: 'pub-q-manager-fjord', data: LONG, files: ['fjord.txt'], type: 'text/plain' }] });
    const source = qdnSource();
    const [before] = (await source.mine()).files;
    const link = linkTo(before, source.linkKey(before));
    const item = next(before, NEWER);
    await send(source, [item]);
    expect(sent()[0].at(-1)).toMatchObject({ service: 'DOCUMENT', name: MARA, identifier: 'pub-q-manager-fjord', filename: 'fjord.txt' });
    expect(openLink(world, link)).toMatchObject({ content: NEWER });
    expect((await qdnSource().mine()).files).toHaveLength(1);
  });

  it('of a public one keeps the name all others know, whatever it is called here by now', async () => {
    const { world, sent } = standIn({ things: [{ service: 'DOCUMENT', owner: MARA, id: 'pub-q-manager-nameless', data: LONG }] });
    const source = qdnSource();
    const [item] = files({ 'Scan.txt': LONG }, { access: 'public' });
    await send(source, [item]);
    const lay = label(world, item.entry);
    const old = (await source.mine()).files.find((f) => f.from === 'old') as FileEntry;
    await send(source, [next({ ...item.entry, name: 'Letter to the lawyer.txt' }, NEWER), next({ ...old, name: 'Letter from the lawyer.txt' }, NEWER)]);
    expect(label(world, item.entry)).toEqual(lay);
    const [one, two] = sent()[1].filter((r) => r.identifier !== MY_LIST_ID);
    expect([one.filename, one.title, two.filename, two.title]).toEqual(['Scan.txt', 'Scan.txt', 'file.txt', undefined]);
    expect([one, two].map((r) => (r.file as File).name)).toEqual(['Scan.txt', 'file.txt']);
  });

  it('F12: goes out under the name that published it, whichever is chosen in Hub', async () => {
    const { world, sent } = standIn({ names: [MARA, 'Mara Fotos'], primary: MARA, chosen: MARA, things: [{ service: 'IMAGE', owner: 'Mara Fotos', id: 'pub-q-manager-fjord', data: LONG, files: ['fjord.jpg'], type: 'image/jpeg' }] });
    const source = qdnSource();
    expect((await source.account()).names[0]).toBe(MARA);
    const [before] = (await source.mine()).files;
    await send(source, [next(before, NEWER)]);
    expect(sent()[0].map((r) => [r.name, r.identifier])).toEqual([[MARA, MY_LIST_ID], ['Mara Fotos', 'pub-q-manager-fjord']]);
    expect((await qdnSource().mine()).files).toMatchObject([{ owner: 'Mara Fotos', name: 'fjord.jpg', size: NEWER.length }]);
    expect(world.things.filter((x) => x.service === 'IMAGE')).toHaveLength(1);
  });

  it('C1: of a private file of 0.2.7 opens from the links that version gave out', async () => {
    const id = 'pvt-q-manager-iFEaPTBMo4';
    localStorage.setItem(`q-manager-filesystem-v1:${ME}`, JSON.stringify(oldList({ private: [folder('Root', oldPrivate('plan.md', id, { sharingKey: keyNo(9) }))] })));
    const { world, sent } = standIn({ things: [{ service: 'DOCUMENT_PRIVATE', owner: MARA, id, data: seal.withKey(LONG, keyNo(3)) }] });
    const source = qdnSource();
    const [before] = (await source.mine()).files;
    const link = linkTo(before, keyNo(3));
    expect(openLink(world, link).content).toBe(LONG);
    await send(source, [next(before, NEWER)]);
    // The list has a wrong key. The right one is in the file, and Hub takes no files for private places.
    const parcel = sent()[0].at(-1);
    expect(parcel).toEqual({ service: 'DOCUMENT_PRIVATE', name: MARA, identifier: id, data64: expect.any(String) });
    expect(openLink(world, link).content).toBe(NEWER);
    const later = qdnSource();
    const [after] = (await later.mine()).files;
    expect(after).toMatchObject({ name: 'plan.md', size: NEWER.length });
    expect(await read(later, after)).toBe(NEWER);
    expect(later.linkKey(after)).toBe(keyNo(3));
  });

  it('F27: of a private file without a key of its own gets one, and then there is a link', async () => {
    const id = 'pvt-q-manager-oFEaPTBMo4';
    localStorage.setItem(`q-manager-filesystem-v1:${ME}`, JSON.stringify(oldList({ private: [folder('Root', oldPrivate('plan.md', id))] })));
    const { world } = standIn({ things: [{ service: 'DOCUMENT_PRIVATE', owner: MARA, id, data: seal.forMe(LONG) }] });
    const source = qdnSource();
    const [before] = (await source.mine()).files;
    await read(source, before);
    expect(() => source.linkKey(before)).toThrow(expect.objectContaining({ reason: 'noKey' }));
    const item = next(before, NEWER);
    await send(source, [item]);
    expect(await read(source, item.entry)).toBe(NEWER);
    expect(openLink(world, linkTo(before, source.linkKey(item.entry))).content).toBe(NEWER);
  });

  it('of an old file in a private group goes out sealed, and nothing says its name', async () => {
    const id = 'grp-q-manager_0_group_812_aB3dE5gH7j';
    localStorage.setItem(`q-manager-filesystem-v1:${ME}`, JSON.stringify(oldList({ group: { 812: [folder('Root', oldFile('route.txt', { identifier: id, group: 812, groupName: 'Harbour walk', encryptionType: 'group' }))] } })));
    const { world, sent } = standIn({ groups: [HARBOUR], things: [{ service: 'DOCUMENT', owner: MARA, id, data: seal.forGroup(LONG, 812) }] });
    const source = qdnSource();
    const [before] = (await source.group(812)).files;
    expect(before.name).toBe('route.txt');
    const link = linkTo(before, source.linkKey(before));
    await send(source, [next(before, NEWER)]);
    expect(openLink(world, link, 812).content).toBe(NEWER);
    expect(sent()[0].at(-1)).toMatchObject({ service: 'DOCUMENT', identifier: id, filename: 'group.sealed' });
    expect(JSON.stringify(world.things.filter((x) => x.id === id).map(({ title, description, files: filename }) => [title, description, filename]))).not.toContain('route');
  });

  it('of a sealed file with its name next to it doesn’t show the name any more, and the list keeps it', async () => {
    const id = 'grp-q-manager_0_group_812_eB3dE5gH7j';
    const { world } = standIn({ groups: [HARBOUR], things: [{ service: 'IMAGE', owner: MARA, id, data: seal.forGroup(LONG, 812), files: ['Everyone at the pier.jpg'], type: 'image/jpeg' }] });
    const source = qdnSource();
    const [before] = (await source.group(812)).files;
    expect(before).toMatchObject({ name: 'Everyone at the pier.jpg', type: 'image/jpeg' });
    await send(source, [next(before, NEWER)]);
    const [after] = (await qdnSource().group(812)).files;
    expect(after).toMatchObject({ name: 'Everyone at the pier.jpg', type: 'image/jpeg', size: NEWER.length });
    expect(after.nameless).toBeUndefined();
    expect(JSON.stringify(world.things.map((x) => ({ ...x, data: textOf(bytes(x)) })))).not.toContain('pier');
  });

  it('counts by the clock of the node: it says when the newest one came', async () => {
    const { world } = standIn({ things: [{ service: 'DOCUMENT', owner: MARA, id: 'pub-q-manager-fjord', data: LONG, files: ['fjord.txt'], type: 'text/plain', at: 5000 }] });
    const source = qdnSource();
    const [before] = (await source.mine()).files;
    expect(await source.newest(before)).toBe(5000);
    // Hub says it failed, and it got there all the same.
    world.fate = () => 'thereAllTheSame';
    const item = next(before, NEWER);
    expect(ends([item], await send(source, [item]))).toEqual(['failed']);
    expect(await source.newest(before)).toBeGreaterThan(5000);
    expect(await source.newest({ ...before, id: 'pub-q-manager-never' })).toBe(0);
  });

  it('isn’t sent when nobody can tell what stands next to the one before', async () => {
    const { world, sent } = standIn();
    const items = files({ 'Boat insurance.pdf': LONG });
    await send(qdnSource(), items);
    const source = qdnSource();
    const [before] = (await source.mine()).files;
    world.fails = (url) => (url.includes('/metadata/') ? 404 : null);
    const item = next(before, NEWER);
    expect(await send(source, [item])).toContainEqual(expect.objectContaining({ state: 'failed', reason: 'waiting' }));
    expect(sent()).toHaveLength(1);
  });
});

describe('deleting', () => {
  const steps: Step[] = [];
  const remove = async (source: Source, all: FileEntry[]): Promise<Record<string, string>> => {
    steps.length = 0;
    await source.remove(all, (step) => steps.push(step));
    return Object.fromEntries(all.map((f) => [f.name, steps.filter((s) => s.id === keyOf(f)).at(-1)?.state ?? 'nothing']));
  };
  const publishedAs = (id: string, owner = MARA, service = 'DOCUMENT', data: Thing['data'] = LONG): Thing => ({ service, owner, id, data, files: [`${id.replace(/^\w+-q-manager-/, '')}.txt`] });

  it('F8 F15: puts one byte in exactly the place of each file, under its own name', async () => {
    const private1 = { service: 'DOCUMENT_PRIVATE', owner: MARA, id: 'pvt-q-manager-iFEaPTBMo4', data: seal.withKey(LONG, keyNo(1)) };
    // 0.2.7 put some private files into public places, and deleted them somewhere else.
    const private2 = { service: 'DOCUMENT', owner: MARA, id: 'pvt-q-manager-aFEaPTBMo4', data: seal.withKey(LONG, keyNo(2)) };
    const { world, sent } = standIn({ names: [MARA, 'Mara Fotos'], things: [publishedAs('pub-q-manager-plan'), publishedAs('pub-q-manager-plan', 'Mara Fotos'), private1, private2] });
    const source = qdnSource();
    const all = (await source.mine()).files;
    expect(all).toHaveLength(4);
    expect(new Set(Object.values(await remove(source, all)))).toEqual(new Set(['done']));
    // One approval, also for two names.
    expect(sent()).toHaveLength(1);
    expect(sent()[0].map((r) => [r.service, r.name, r.identifier]).sort()).toEqual([
      ['DOCUMENT', 'Mara Fotos', 'pub-q-manager-plan'],
      ['DOCUMENT', MARA, 'pub-q-manager-plan'],
      ['DOCUMENT', MARA, 'pvt-q-manager-aFEaPTBMo4'],
      ['DOCUMENT_PRIVATE', MARA, 'pvt-q-manager-iFEaPTBMo4'],
    ]);
    expect(world.things).toHaveLength(4);
    for (const thing of world.things) {
      const left = thing.service === 'DOCUMENT_PRIVATE' ? from64((JSON.parse(textOf(unseal(bytes(thing)))) as { data: string }).data) : bytes(thing);
      expect(textOf(left)).toBe('D');
      // Nothing next to it says any more what was there.
      expect([thing.title, thing.files]).toEqual([undefined, undefined]);
    }
    expect(world.balance).toBeCloseTo(3.25 - 0.04);
    // F17: gone here, and on every other device.
    expect((await source.mine()).files).toEqual([]);
    expect((await qdnSource().mine()).files).toEqual([]);
  });

  it('F17: stays away when the node still tells of the file for a while', async () => {
    const { world } = standIn({ things: [publishedAs('pub-q-manager-plan')] });
    const source = qdnSource();
    const all = (await source.mine()).files;
    const before = world.things;
    await remove(source, all);
    world.things = before;
    expect((await source.mine()).files).toEqual([]);
  });

  it('one that is refused stops none of the others and can be looked up', async () => {
    const { world } = standIn({ things: ['a', 'b', 'c'].map((x) => publishedAs(`pub-q-manager-${x}`)), fate: (r) => (r.identifier.endsWith('b') ? 'refused' : r.identifier.endsWith('c') ? 'thereAllTheSame' : 'there') });
    const source = qdnSource();
    const all = (await source.mine()).files;
    expect(await remove(source, all)).toEqual({ 'a.txt': 'done', 'b.txt': 'failed', 'c.txt': 'failed' });
    expect(await Promise.all(all.map((f) => source.isDeleted(f)))).toEqual([true, false, true]);
    expect(names(await source.mine())).toEqual(['b.txt']);
    world.fails = () => 500;
    await expect(source.isDeleted(find({ files: all, folders: [], unread: [] }, 'b.txt'))).rejects.toBeTruthy();
  });

  it('a very small file isn’t taken for a deleted one', async () => {
    const small = files({ 'Note.txt': 'ok' }, { access: 'public' });
    standIn();
    const source = qdnSource();
    await send(source, small);
    expect(await source.isDeleted((await source.mine()).files[0])).toBe(false);
  });

  it('60 files take three approvals, and after a no nothing more is asked', async () => {
    const { world, sent } = standIn({ things: Array.from({ length: 60 }, (_, i) => publishedAs(`pub-q-manager-${i}`)) });
    const source = qdnSource();
    const all = (await source.mine()).files;
    world.ends = 'declined';
    expect(new Set(Object.values(await remove(source, all)))).toEqual(new Set(['failed']));
    expect(sent()).toHaveLength(1);
    world.ends = undefined;
    await remove(source, all);
    expect(sent().slice(1).map((s) => s.length)).toEqual([25, 25, 10]);
    expect((await qdnSource().mine()).files).toEqual([]);
  });

  it('the list lets go of a deleted file the next time it is saved, and not for a payment of its own', async () => {
    const { world, sent } = standIn();
    const source = qdnSource();
    const items = files({ 'Route.txt': LONG, 'Tent.txt': LONG });
    await send(source, items);
    await remove(source, [items[0].entry]);
    await source.saveLists([{ ...MY_LIST, notes: NO_NOTES }]);
    expect(sent()).toHaveLength(2);
    // What was said about it on this device waits for nothing.
    expect(source.saved(MY_LIST)?.files.get(keyOf(items[0].entry))?.changed).toBe(Infinity);
    await source.saveLists([{ ...MY_LIST, notes: notesOf([], [trips]) }]);
    expect(sent()).toHaveLength(3);
    const list = await unpack(from64((JSON.parse(textOf(unseal(bytes(listed(world)[0])))) as { data: string }).data), MY_LIST);
    expect([...(list as Notes).files.values()].map((f) => f.name)).toEqual(['Tent.txt']);
  });

  it('in a group takes only the byte, whether the group is private or not', async () => {
    const { world } = standIn({ groups: [HARBOUR, GARDEN], members: { 812: [{ member: ME }], 640: [{ member: ME }] } });
    const source = qdnSource();
    const sealed = files({ 'Route.txt': LONG }, { access: 'group', group: 812 });
    const open = files({ 'Seeds.txt': LONG }, { access: 'public', group: 640 });
    await send(source, sealed);
    await send(source, open);
    await remove(source, [...sealed, ...open].map((i) => i.entry));
    expect(world.things.filter((x) => /^qm[go]_/.test(x.id)).map((x) => textOf(bytes(x)))).toEqual(['D', 'D']);
    expect([(await qdnSource().group(812)).files, (await qdnSource().group(640)).files]).toEqual([[], []]);
  });
});

describe('while names are still asked for', () => {
  const old = (id: string): Thing => ({ service: 'DOCUMENT', owner: MARA, id, data: LONG, files: ['fjord.txt'] });
  const world = { groups: [GARDEN], members: { 640: [{ member: ME }] }, things: [old('pub-q-manager-fjord'), old('grp-q-manager_1_group_640_aB3dE5gH7j')] };
  /** Reads the files, and stops before the names are in. */
  async function reading(group?: number) {
    const before = fetch;
    let go = () => undefined as void;
    const wait = new Promise<void>((done) => (go = done));
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      if (/\/arbitrary\/metadata\/.*q-manager/.test(url)) await wait;
      return before(url, init);
    });
    const source = qdnSource();
    let parts = 0;
    const run = group === undefined ? source.mine(() => (parts += 1)) : source.group(group, () => (parts += 1));
    await expect.poll(() => parts).toBeGreaterThan(1);
    return { source, end: () => (go(), run) };
  }

  it.each([['my files', undefined], ['a group', 640]])('a new file stays in %s, and a deleted one away', async (_, group) => {
    standIn(world);
    const { source, end } = await reading(group);
    const [stays, goes] = files({ 'Packing.md': LONG, 'Draft.md': LONG }, group ? { access: 'public', group } : {});
    await send(source, [stays, goes], listOf([stays, goes]));
    // A newer version of it, and then it is deleted: the old one doesn't come back either.
    const next = newerVersion(goes.entry, new File([`${LONG}!`], 'Draft.md'), false, Date.now() + 5);
    await send(source, [next]);
    await source.remove([next.entry], () => undefined);
    expect(names(await end())).toEqual(['Packing.md', 'fjord.txt']);
  });

  it('a file whose list didn’t get there stands in its group all the same, under its name', async () => {
    standIn({ ...world, fate: (r) => (r.identifier.endsWith('-files-v1') ? 'refused' : 'there') });
    const source = qdnSource();
    const items = files({ 'Packing.md': LONG }, { access: 'public', group: 640 });
    expect(ends(items, await send(source, items))).toEqual(['done']);
    expect(names(await source.group(640))).toEqual(['Packing.md', 'fjord.txt']);
    expect(names(await source.mine())).toEqual(['fjord.txt']);
  });
});
