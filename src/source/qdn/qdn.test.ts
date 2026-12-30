import { afterEach, describe, expect, it, vi } from 'vitest';
import { MY_LIST, type FileEntry, type Listing } from '../../files/types';
import { noteOf, notesOf } from '../../lists/notes';
import { linkTo } from '../../qortal/hub';
import { reasonOf } from '../source';
import { standIn } from '../../test/qdn';
import { folder, GARDEN, HARBOUR, keyNo, ME, oldFile, oldList, oldPrivate, openLink, seal, type Thing, type World } from '../../test/world';
import { qdnSource } from './index';

const NOW = Date.UTC(2026, 10, 3);
const DAY = 86_400_000;

const thing = (service: string, id: string, data: Thing['data'], more: Partial<Thing> = {}): Thing => ({ service, owner: 'Mara Lind', id, data, ...more });
const LONG = 'a text that is longer than anything that was deleted';

const names = (list: Listing): string[] => list.files.map((f) => f.name).sort();
const find = (list: Listing, name: string): FileEntry => {
  const file = list.files.find((f) => f.name === name);
  if (!file) throw new Error(`${name} is not there, but ${names(list).join(', ')}`);
  return file;
};
/** Folders with what lies in them. */
const tree = ({ files, folders }: Listing): Record<string, string[]> => Object.fromEntries(folders.map((f) => [f.name, files.filter((x) => x.folder === f.id).map((x) => x.name)]));

const onDevice = (list: unknown, address = ME): void => localStorage.setItem(`q-manager-filesystem-v1:${address}`, JSON.stringify(list));
const backup = (list: unknown, more: Partial<Thing> = {}): Thing => thing('DOCUMENT_PRIVATE', 'q-manager-filesystem-v1', seal.forMe(JSON.stringify(list)), more);

const mine = (change: Partial<World>) => {
  const qdn = standIn(change);
  return { qdn, source: qdnSource(), list: () => qdnSource().mine() };
};
const text = async (blob: Blob): Promise<string> => new TextDecoder().decode(await blob.arrayBuffer());
const read = async (source: ReturnType<typeof qdnSource>, file: FileEntry): Promise<[string, string]> => {
  const blob = await source.content(file, new AbortController().signal);
  return [await text(blob), blob.type];
};

afterEach(() => vi.useRealTimers());

describe('one’s own files', () => {
  it('F20 F21 C9: files of every earlier version are found by their ids, and only one’s own', async () => {
    const { list } = mine({
      names: ['Mara Lind', 'Mara Fotos'],
      things: [
        thing('DOCUMENT', 'pub-q-manager-harvest_plan_for_the', LONG, { files: ['Harvest_plan_for_the.txt'], type: 'text/plain' }),
        thing('IMAGE', 'q-manager-858-aB3dE5gH7j', LONG, { owner: 'Mara Fotos', files: ['fjord.jpg'], type: 'image/jpeg' }),
        thing('DOCUMENT_PRIVATE', 'pvt-q-manager-iFEaPTBMo4', seal.withKey(LONG, keyNo(1))),
        // The node compares without capitals, and finds parts of names on older versions.
        thing('DOCUMENT', 'pub-q-manager-foreign', LONG, { owner: 'mara lind' }),
        thing('DOCUMENT', 'pub-q-manager-other', LONG, { owner: 'Mara Lindgren' }),
      ],
    });
    const all = await list();
    expect(names(all)).toEqual(['Harvest_plan_for_the.txt', 'Private file', 'fjord.jpg']);
    expect(find(all, 'Private file')).toMatchObject({ access: 'private', nameless: true, seal: { for: 'me' } });
    expect(find(all, 'fjord.jpg')).toMatchObject({ owner: 'Mara Fotos', type: 'image/jpeg', from: 'old' });
  });

  it('files from other apps: public ones with their titles, nothing out of chats and notes', async () => {
    const { list } = mine({
      things: [
        thing('VIDEO', 'qtube_vid_harbour_x1', LONG, { title: 'Harbour at night' }),
        thing('IMAGE', 'something-else', LONG),
        thing('WEBSITE', '', LONG, { title: 'My garden' }),
        thing('IMAGE', 'qchat_812_x', LONG),
        thing('IMAGE', 'grp-q-manager_0_group_812_UG8eMGpnOi64', LONG),
        thing('DOCUMENT', 'qblog_post_1', LONG),
      ],
    });
    const all = await list();
    expect(names(all)).toEqual(['Harbour at night', 'My garden', 'something-else']);
    expect(find(all, 'Harbour at night').from).toEqual({ app: 'Q-Tube' });
    expect(find(all, 'something-else').from).toEqual({ app: '' });
  });

  it('F17: what was deleted stays away, a very small file doesn’t', async () => {
    const { list } = mine({
      things: [
        thing('DOCUMENT', 'pub-q-manager-gone', 'x'),
        thing('IMAGE', 'q-manager-858-aaaaaaaaaa', 'x'),
        thing('DOCUMENT_PRIVATE', 'pvt-q-manager-Aaaaaaaaa1', seal.withKey('x', keyNo(1))),
        thing('DOCUMENT', 'pub-q-manager-short', 'hello', { files: ['short.txt'] }),
        thing('DOCUMENT_PRIVATE', 'pvt-q-manager-Aaaaaaaaa2', seal.withKey('hello', keyNo(2))),
        thing('VIDEO', 'qtube_vid_gone', 'x'),
      ],
    });
    expect(names(await list())).toEqual(['Private file', 'short.txt']);
  });

  it('F17: what can’t be looked at is only shown when a list knows it, and else it is said that it is missing', async () => {
    onDevice(oldList({ public: [folder('Root', oldFile('known.txt'))] }));
    vi.useFakeTimers();
    const { list } = mine({ things: [thing('DOCUMENT', 'pub-q-manager-known', 'hi', { status: 'MISSING_DATA' }), thing('DOCUMENT', 'pub-q-manager-unknown', 'hi', { status: 'MISSING_DATA' })] });
    const run = list();
    await vi.advanceTimersByTimeAsync(30_000);
    const all = await run;
    expect([names(all), all.notes]).toEqual([['known.txt'], ['smallFiles']]);
  });

  it('F17: says nothing about small things of other apps that can’t be looked at', async () => {
    vi.useFakeTimers();
    const { list } = mine({ things: [thing('DOCUMENT', 'pub-q-manager-notes', LONG, { files: ['notes.txt'] }), thing('DOCUMENT', 'qchat_group_1', 'hi', { status: 'MISSING_DATA' })] });
    const run = list();
    await vi.advanceTimersByTimeAsync(30_000);
    expect((await run).notes).toEqual(['noFolders']);
  });

  it('a part the node doesn’t answer is said, and all of it is no empty list (F16, F41)', async () => {
    const things = [thing('DOCUMENT', 'pub-q-manager-notes', LONG, { files: ['notes.txt'] })];
    const some = mine({ things, fails: (url) => (url.includes('service=VIDEO&') ? 500 : null) });
    const all = await some.list();
    expect([names(all), all.notes]).toEqual([['notes.txt'], ['someFiles', 'noFolders']]);
    const none = mine({ things, fails: (url) => (url.includes('/search') ? 0 : null) });
    await expect(none.list()).rejects.toMatchObject({ reason: 'node' });
  });

  it('F41: a sign-in that was declined is asked for again the next time', async () => {
    const { qdn, source } = mine({ declines: true });
    const first = await Promise.allSettled([source.account(), source.mine()]);
    expect(first).toEqual([expect.objectContaining({ reason: expect.objectContaining({ reason: 'signIn' }) }), expect.objectContaining({ reason: expect.objectContaining({ reason: 'signIn' }) })]);
    expect(qdn.hub).toHaveLength(1);
    qdn.world.declines = false;
    expect((await source.account()).names).toEqual(['Mara Lind']);
    expect(qdn.hub).toHaveLength(2);
  });

  it('F40 F42: the primary name stands first, and what can’t be read is not "none"', async () => {
    const { source } = mine({ names: ['Aaa', 'Mara Lind', 'Mara Fotos'], primary: 'Mara Lind', groups: [HARBOUR], fails: (url) => (/groups|balance/.test(url) ? 500 : null) });
    expect(await source.account()).toEqual({ address: ME, names: ['Mara Lind', 'Aaa', 'Mara Fotos'], groups: null, balance: null });
  });

  it('F42: the name chosen in Hub stands before the primary one', async () => {
    const { source } = mine({ names: ['Aaa', 'Mara Lind', 'Mara Fotos'], primary: 'Mara Lind', chosen: 'Mara Fotos' });
    expect((await source.account()).names).toEqual(['Mara Fotos', 'Mara Lind', 'Aaa']);
  });

  it('the first view doesn’t wait for the slowest answer', async () => {
    onDevice(oldList({ public: [folder('Root', folder('Trips', oldFile('fjord.txt')))] }));
    const { source } = mine({ things: [thing('DOCUMENT', 'pub-q-manager-fjord', LONG), backup(oldList({}), { status: 'DOWNLOADING' })] });
    vi.useFakeTimers();
    const parts: Listing[] = [];
    void source.mine((part) => parts.push(part));
    await vi.advanceTimersByTimeAsync(2000);
    expect(tree(parts[0])).toEqual({ Trips: ['fjord.txt'] });
  });
});

describe('coming from 0.2.7', () => {
  const PLAN = thing('DOCUMENT_PRIVATE', 'pvt-q-manager-iFEaPTBMo4', seal.withKey('the plan', keyNo(3)));
  const FJORD = thing('DOCUMENT', 'pub-q-manager-fjord', LONG);
  const PIER = thing('DOCUMENT', 'grp-q-manager_0_group_812_aB3dE5gH7j', seal.forGroup('the pier', 812));
  const things = [PLAN, FJORD, PIER];
  const full = (at = NOW) =>
    oldList(
      {
        public: [folder('Root', folder('Trips', oldFile('fjord.txt', { pinned: true })))],
        private: [folder('Root', folder('Papers', oldPrivate('plan.txt', PLAN.id, { sharingKey: keyNo(3) })))],
        group: { 812: [folder('Root', folder('Route', oldFile('pier.txt', { group: 812, identifier: PIER.id, encryptionType: 'group' })))] },
      },
      at,
    );

  it('C1 C2: folders, pins, private and group files that are only on this device', async () => {
    onDevice(full());
    const { source, qdn } = mine({ things, groups: [HARBOUR] });
    const all = await source.mine();
    expect(tree(all)).toEqual({ Trips: ['fjord.txt'], Papers: ['plan.txt'] });
    expect(find(all, 'fjord.txt').pinned).toBe(true);
    expect(await read(source, find(all, 'plan.txt'))).toEqual(['the plan', 'text/plain']);
    const group = await source.group(812);
    expect(tree(group)).toEqual({ Route: ['pier.txt'] });
    expect(await read(source, find(group, 'pier.txt'))).toEqual(['the pier', 'text/plain']);
    // C11: reading changes nothing, neither here nor on QDN.
    expect(Object.keys(localStorage)).toEqual([`q-manager-filesystem-v1:${ME}`]);
    expect(JSON.parse(localStorage.getItem(`q-manager-filesystem-v1:${ME}`) ?? '')).toEqual(full());
    expect(qdn.hub.map((r) => r.action)).toEqual(['GET_USER_ACCOUNT']);
  });

  it('C6 C13: a backup on QDN, also when the device has a newer, empty list', async () => {
    onDevice(oldList({}, NOW + DAY));
    const { list } = mine({ things: [...things, backup(full())], groups: [HARBOUR] });
    const all = await list();
    expect(tree(all)).toEqual({ Trips: ['fjord.txt'], Papers: ['plan.txt'] });
    expect(all.notes).toEqual([]);
  });

  it('C7: the device, the backup and the older backup are joined', async () => {
    onDevice(oldList({ public: [folder('Root', folder('Sea', oldFile('fjord.txt')))] }, NOW + DAY));
    const older = thing('DOCUMENT_PRIVATE', 'qmgr-db-backup', seal.longAgo(JSON.stringify(oldList({ public: [folder('Root', folder('Garden', oldFile('beds.txt')))] }, NOW - 90 * DAY))));
    const { list } = mine({ things: [...things, thing('DOCUMENT', 'pub-q-manager-beds', LONG), backup(full()), older], groups: [HARBOUR] });
    expect(tree(await list())).toEqual({ Sea: ['fjord.txt'], Trips: [], Papers: ['plan.txt'], Garden: ['beds.txt'] });
  });

  it('C8 F16: a backup that can’t be read just now is said, and the device’s folders are there', async () => {
    onDevice(oldList({ public: [folder('Root', folder('Trips', oldFile('fjord.txt')))] }));
    vi.useFakeTimers();
    const { list } = mine({ things: [FJORD, backup(full(), { status: 'MISSING_DATA' })] });
    const run = list();
    await vi.advanceTimersByTimeAsync(120_000);
    const all = await run;
    expect(all.notes).toEqual(['savedFolders']);
    expect(tree(all)).toEqual({ Trips: ['fjord.txt'] });
  });

  it('C12 C14: an empty storage and no backup: all files are there, and it is said that folders are missing', async () => {
    const { list } = mine({ things, groups: [HARBOUR] });
    const all = await list();
    expect(names(all)).toEqual(['Private file', 'fjord']);
    expect(all.notes).toEqual(['noFolders']);
    expect((await mine({ things: [] }).list()).notes).toEqual([]);
  });

  it('C16: everybody sees only their own list', async () => {
    onDevice(oldList({ public: [folder('Root', folder('Somebody else’s', oldFile('fjord.txt')))] }), 'QSomebodyElse');
    const { list } = mine({ things: [FJORD] });
    expect((await list()).folders).toEqual([]);
  });

  it('C16: a file of a name that was sold since is shown, but only that one', async () => {
    onDevice(oldList({ public: [folder('Root', folder('Trips', oldFile('fjord.txt', { qortalName: 'Old Name' })))] }));
    const { list } = mine({ things: [{ ...FJORD, owner: 'Old Name' }, thing('DOCUMENT', 'pub-q-manager-theirs', LONG, { owner: 'Old Name' })] });
    const all = await list();
    expect(tree(all)).toEqual({ Trips: ['fjord.txt'] });
    expect(names(all)).toEqual(['fjord.txt']);
  });

  it('C17 F37: starting in a group’s chat brings the own folders of that group along', async () => {
    onDevice(full());
    const { source } = mine({ things, groups: [HARBOUR] });
    expect(tree(await source.group(812))).toEqual({ Route: ['pier.txt'] });
  });

  it('C18: files that were deleted meanwhile leave the folder empty, and an odd place is looked at, too', async () => {
    onDevice(oldList({ public: [folder('Root', folder('Trips', oldFile('gone.txt'), oldFile('odd.txt', { service: 'ARBITRARY_DATA', identifier: 'q-manager-858-aB3dE5gH7j' })))] }));
    const { list } = mine({ things: [thing('DOCUMENT', 'pub-q-manager-gone', 'x'), thing('ARBITRARY_DATA', 'q-manager-858-aB3dE5gH7j', LONG)] });
    expect(tree(await list())).toEqual({ Trips: ['odd.txt'] });
  });
});

describe('files of a group', () => {
  const lea = { owner: 'Lea Brandt' };
  const things = [
    thing('DOCUMENT', 'grp-q-manager_0_group_812_aB3dE5gH7j', seal.forGroup(LONG, 812)),
    thing('DOCUMENT', 'grp-q-manager_0_group_812_bB3dE5gH7j', seal.forGroup(LONG, 812), { ...lea, files: ['route.pdf'], type: 'application/pdf' }),
    thing('IMAGE', 'grp-812-q-manager-old_pier', seal.forGroup(LONG, 812), { owner: 'Tomas Reyes' }),
    // The chat's own pictures, another group whose number begins alike, and a deleted one.
    thing('IMAGE', 'grp-q-manager_0_group_812_UG8eMGpnOi64', LONG, lea),
    thing('DOCUMENT', 'grp-q-manager_0_group_8123_aB3dE5gH7j', seal.forGroup(LONG, 8123), lea),
    thing('DOCUMENT', 'grp-q-manager_0_group_812_cB3dE5gH7j', seal.forGroup('x', 812), lea),
  ];
  const world: Partial<World> = {
    things,
    groups: [HARBOUR],
    members: { 812: [{ member: ME, primaryName: 'Mara Lind' }, { member: 'QLea', primaryName: 'Lea B' }] },
    owners: { 'Lea Brandt': 'QLea', 'Tomas Reyes': 'QTomas' },
  };

  it('F38 F39: shows the files of all members, not the pictures of its chat', async () => {
    const { source } = mine(world);
    const all = await source.group(812);
    expect(names(all)).toEqual(['File of a group', 'old pier', 'route.pdf']);
    expect(all.files.every((f) => f.group === 812 && f.access === 'group')).toBe(true);
    // Lea published with a name that isn't the primary one, Tomas is no member any more.
    expect(all.files.filter((f) => f.ownerLeft).map((f) => f.owner)).toEqual(['Tomas Reyes']);
    // They stand in the group, not among one's own files as well.
    expect((await source.mine()).files).toEqual([]);
  });

  it('without an account the files of the group are there all the same', async () => {
    const { source } = mine({ ...world, declines: true });
    const all = await source.group(812);
    expect(names(all)).toEqual(['File of a group', 'old pier', 'route.pdf']);
    expect(all.about).toEqual({ id: 812, name: 'Harbour walk', open: false, members: 6 });
  });

  it('own folders that can’t be read at all: the files of the group are there, and it is said', async () => {
    const { qdn, source } = mine({ ...world, fails: (url) => (url.includes('/names/address/') ? 500 : null) });
    const all = await source.group(812);
    expect(names(all)).toEqual(['File of a group', 'old pier', 'route.pdf']);
    expect(all.notes).toEqual(['savedFolders']);
    qdn.world.fails = () => null;
    expect((await source.group(812)).notes).toEqual([]);
  });

  it('files of an open group can be opened by everybody', async () => {
    const { source } = mine({ groups: [GARDEN], things: [thing('DOCUMENT', 'grp-q-manager_1_group_640_aB3dE5gH7j', 'beds', { files: ['beds.txt'] }), thing('IMAGE', 'gpub-640-q-manager-shed', LONG)] });
    const all = await source.group(640);
    expect(all.files.map((f) => `${f.name}: ${f.access}`).sort()).toEqual(['beds.txt: public', 'shed: public']);
    expect(await read(source, find(all, 'beds.txt'))).toEqual(['beds', 'text/plain']);
  });

  it('own files of a group one has left stay among one’s own', async () => {
    const { source } = mine({ things: things.slice(0, 1) });
    expect((await source.mine()).files).toMatchObject([{ access: 'group', seal: { for: 'group', group: 812 } }]);
  });
});

describe('opening', () => {
  const JSON_FILE = JSON.stringify({ data: 'not a wrapper', key: 'short' });
  const cases: [string, Thing, string, string][] = [
    ['public', thing('DOCUMENT', 'pub-q-manager-walk', 'Привет, море', { files: ['walk.txt'], type: 'text/plain' }), 'Привет, море', 'text/plain'],
    ['private, sealed with a key of its own', thing('DOCUMENT_PRIVATE', 'pvt-q-manager-Aaaaaaaaa1', seal.withKey('ключ', keyNo(1))), 'ключ', 'text/plain'],
    ['private, sealed as it is', thing('DOCUMENT_PRIVATE', 'p-q-manager-858-aB3dE5gH7j', seal.forMe('Ελλάδα')), 'Ελλάδα', 'text/plain'],
    ['private in the oldest way', thing('FILE_PRIVATE', 'q-manager-858-aB3dE5gH7j', seal.longAgo('long ago')), 'long ago', 'text/plain'],
    ['F29: a private JSON file that looks like the wrapper', thing('DOCUMENT_PRIVATE', 'pvt-q-manager-Aaaaaaaaa2', seal.forMe(JSON_FILE)), JSON_FILE, 'text/plain'],
    ['sealed, but in a place for public files', thing('DOCUMENT', 'q-manager-858-bB3dE5gH7j', seal.forMe('hidden')), 'hidden', 'text/plain'],
    ['a public file that only looks sealed stays as it is', thing('DOCUMENT', 'pub-q-manager-envelope', 'qortalGroupEncryptedData and more', { files: ['envelope.txt'] }), 'qortalGroupEncryptedData and more', 'text/plain'],
  ];
  it.each(cases)('F30 F35 %s', async (_, what, inside, type) => {
    const { source } = mine({ things: [what] });
    const [file] = (await source.mine()).files;
    expect(await read(source, file)).toEqual([inside, type]);
  });

  it('F35: the oldest group files don’t say which group, so every private one is tried', async () => {
    const { source } = mine({ groups: [GARDEN, HARBOUR], things: [thing('DOCUMENT', 'grp-q-manager-858-aB3dE5gH7j', seal.forGroup(LONG, 812))] });
    await source.account();
    const [file] = (await source.mine()).files;
    expect(await read(source, file)).toEqual([LONG, 'text/plain']);
  });

  it('a private file nobody knows is recognised by what is in it', async () => {
    const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new Array<number>(20).fill(0)]);
    const { source } = mine({ things: [thing('IMAGE_PRIVATE', 'p-q-manager-858-aB3dE5gH7j', seal.withKey(png, keyNo(1)))] });
    const [file] = (await source.mine()).files;
    expect((await source.content(file, new AbortController().signal)).type).toBe('image/png');
  });

  it('says why: sealed for somebody else, deleted since, blocked, several files', async () => {
    const things = [
      thing('DOCUMENT_PRIVATE', 'pvt-q-manager-Aaaaaaaaa1', seal.withKey(LONG.repeat(20), keyNo(1), 'QOther')),
      thing('DOCUMENT', 'pub-q-manager-blocked', LONG, { status: 'BLOCKED' }),
      thing('FILES', 'pub-q-manager-many', LONG, { files: ['a.txt', 'b.txt'] }),
      thing('DOCUMENT', 'pub-q-manager-gone', LONG),
    ];
    const { source, qdn } = mine({ things });
    const all = await source.mine();
    qdn.world.things = things.slice(0, 3);
    const reasons = await Promise.all(all.files.map((f) => source.content(f, new AbortController().signal).then(() => 'opened', (e: { reason: string }) => `${f.id}: ${e.reason}`)));
    expect(reasons.sort()).toEqual(['pub-q-manager-blocked: blocked', 'pub-q-manager-gone: gone', 'pub-q-manager-many: several', 'pvt-q-manager-Aaaaaaaaa1: locked']);
  });

  it('F31: a file on its way shows how far it is, and one that nobody has ends with a word', async () => {
    let have = 0;
    const { source, qdn } = mine({ things: [thing('DOCUMENT', 'pub-q-manager-far', LONG, { status: () => (have >= 4 ? { status: 'READY' } : { status: 'DOWNLOADING', localChunkCount: ++have, totalChunkCount: 4 }) })] });
    const [file] = (await source.mine()).files;
    vi.useFakeTimers();
    const parts: number[] = [];
    const run = source.content(file, new AbortController().signal, (part) => parts.push(part));
    await vi.advanceTimersByTimeAsync(20_000);
    expect(await text(await run)).toBe(LONG);
    expect(parts.slice(0, 4)).toEqual([0.25, 0.5, 0.75, 0.95]);

    qdn.world.things[0].status = 'MISSING_DATA';
    const stuck = source.content(file, new AbortController().signal).catch((e: { reason: string }) => e.reason);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(await stuck).toBe('waiting');
  });

  it('F34: public films play from the node, without being loaded whole', async () => {
    const film = (id: string, data: Thing['data'], more: Partial<Thing> = {}) => thing('VIDEO', id, data, more);
    const { source, qdn } = mine({
      things: [
        film('pub-q-manager-boat #1/2', LONG, { files: ['boat.mp4'] }),
        film('q-manager-858-aB3dE5gH7j', LONG, { files: ['pier.mp4'] }),
        film('q-manager-858-bB3dE5gH7j', seal.forMe(LONG), { files: ['sealed.mp4'] }),
        thing('VIDEO_PRIVATE', 'p-q-manager-858-cB3dE5gH7j', seal.withKey(LONG.repeat(20), keyNo(1))),
      ],
    });
    const all = await source.mine();
    const address = async (name: string) => {
      const before = qdn.asked.length;
      const answer = await source.asItIs?.(find(all, name), new AbortController().signal);
      return [answer, qdn.asked.length - before];
    };
    expect(await address('boat.mp4')).toEqual([`/arbitrary/VIDEO/Mara%20Lind/pub-q-manager-boat%20%231%2F2?v=${find(all, 'boat.mp4').at}`, 1]);
    // Neither the id nor the place of the oldest files tells whether they are sealed, their first letters do.
    expect(await address('pier.mp4')).toEqual([`/arbitrary/VIDEO/Mara%20Lind/q-manager-858-aB3dE5gH7j?v=${find(all, 'pier.mp4').at}`, 2]);
    expect(await address('sealed.mp4')).toEqual([null, 2]);
    expect(await address('Private file')).toEqual([null, 0]);
  });

  it('no sound is fetched only because of how long it plays', async () => {
    const sound = (id: string, more: Partial<Thing> = {}, data: Thing['data'] = LONG) => thing('AUDIO', id, data, { files: [`${id}.mp3`], ...more });
    const { source, qdn } = mine({ things: [sound('pub-q-manager-bell'), sound('pub-q-manager-far', { status: 'PUBLISHED' }), sound('q-manager-858-aB3dE5gH7j', {}, seal.forMe(LONG)), thing('AUDIO', 'grp-q-manager_0_group_812_bB3dE5gH7j', seal.forGroup(LONG, 812))] });
    const { files } = await source.mine();
    const before = qdn.asked.length;
    const address = (file: FileEntry) => source.ifHere?.(file, new AbortController().signal).catch((e: unknown) => reasonOf(e));
    const says = Object.fromEntries(await Promise.all(files.map(async (file) => [file.id, await address(file)] as const)));
    expect(says).toMatchObject({ 'pub-q-manager-bell': expect.stringMatching(/^\/arbitrary\/AUDIO\/Mara%20Lind\/pub-q-manager-bell\?v=\d+$/), 'pub-q-manager-far': 'waiting', 'q-manager-858-aB3dE5gH7j': 'locked' });
    // Asked with `build`, the node would begin to fetch it.
    expect(qdn.asked.slice(before).filter((url) => url.includes('build=true'))).toEqual([]);
  });

  it('a closed window stops the loading', async () => {
    const { source } = mine({ things: [thing('DOCUMENT', 'pub-q-manager-far', LONG, { status: 'DOWNLOADING' })] });
    const [file] = (await source.mine()).files;
    const stop = new AbortController();
    const run = source.content(file, stop.signal);
    stop.abort();
    await expect(run).rejects.toMatchObject({ name: 'AbortError' });
  });
});

describe('links', () => {
  const PRIVATE = 'pvt-q-manager-iFEaPTBMo4';
  const sealed = (data: Thing['data'], more: Partial<Thing> = {}): Thing => thing('DOCUMENT_PRIVATE', PRIVATE, data, more);
  /** The link as the app makes it: a private file is opened first when nothing else tells its key. */
  const link = async (source: ReturnType<typeof qdnSource>, file: FileEntry): Promise<string> => {
    if (source.linkKey(file) === undefined) await source.content(file, new AbortController().signal);
    return linkTo(file, source.linkKey(file));
  };

  it('F26: to a private file open for whoever has them, whatever key the old list has (F10)', async () => {
    const { qdn, source } = mine({ things: [sealed(seal.withKey(LONG, keyNo(1)))] });
    onDevice(oldList({ private: [folder('Root', oldPrivate('Plan (2).txt', PRIVATE, { sharingKey: keyNo(9) }))] }));
    const file = find(await source.mine(), 'Plan (2).txt');
    expect(source.linkKey(file)).toBeUndefined();
    expect(openLink(qdn.world, await link(source, file))).toMatchObject({ type: 'ATTACHMENT', content: LONG, says: { fileName: 'Plan (2).txt', mimeType: 'text/plain', key: keyNo(1) } });
    // F27: nothing is published for it, so the links from before stay good.
    expect(qdn.sent()).toEqual([]);
  });

  it('F27: a file without a key of its own gets none, and isn’t published again for it', async () => {
    const { qdn, source } = mine({ things: [sealed(seal.forMe(LONG)), thing('DOCUMENT', 'pvt-q-manager-bFEaPTBMo4', seal.longAgo(LONG))] });
    for (const file of (await source.mine()).files) await expect(link(source, file)).rejects.toMatchObject({ reason: 'noKey' });
    expect(qdn.sent()).toEqual([]);
  });

  it('to the oldest files say whether they are sealed, which their id doesn’t', async () => {
    const { qdn, source } = mine({ things: [thing('DOCUMENT', 'q-manager-858-aB3dE5gH7j', LONG), thing('DOCUMENT', 'q-manager-858-bB3dE5gH7j', seal.withKey(LONG, keyNo(4)))] });
    const links = await Promise.all((await source.mine()).files.map((file) => link(source, file)));
    expect(links.map((x) => openLink(qdn.world, x)).map(({ content, says }) => [content, says.key])).toEqual([[LONG, undefined], [LONG, keyNo(4)]]);
  });

  it('F28: to a file of a private group open where its chat is on the screen, and name the group', async () => {
    const { qdn, source } = mine({ groups: [HARBOUR], members: { 812: [{ member: ME }] }, things: [thing('DOCUMENT', 'grp-q-manager_0_group_812_aB3dE5gH7j', seal.forGroup(LONG, 812), { files: ['route.txt'] })] });
    const made = await link(source, (await source.group(812)).files[0]);
    expect(openLink(qdn.world, made, 812)).toMatchObject({ content: LONG, says: { encryptionType: 'group', groupId: '812', fileName: 'route.txt' } });
    expect(() => openLink(qdn.world, made, 640)).toThrow();
  });

  it('C10: links from before open as before, also when a file got another name and place', async () => {
    const things = [sealed(seal.withKey(LONG, keyNo(1))), thing('DOCUMENT', 'pub-q-manager-notes', LONG, { files: ['notes.txt'] })];
    const { qdn, source } = mine({ things });
    onDevice(oldList({ private: [folder('Root', oldPrivate('Plan.txt', PRIVATE, { sharingKey: keyNo(1) }))] }));
    // As Hub made them for 0.2.7.
    const before = [`qortal://use-embed/ATTACHMENT?name=Mara%20Lind&service=DOCUMENT_PRIVATE&identifier=${PRIVATE}&encryptionType=private&key=${encodeURIComponent(keyNo(1))}&mimeType=text%2Fplain&fileName=Plan.txt`, 'qortal://use-embed/ATTACHMENT?name=Mara%20Lind&service=DOCUMENT&identifier=pub-q-manager-notes&mimeType=text%2Fplain&fileName=notes.txt'];
    const files = (await source.mine()).files;
    const trips = { id: 'f_trips', name: 'Trips', parent: null, changed: 5 };
    await source.saveLists([{ ...MY_LIST, notes: notesOf(files.map((f) => ({ ...noteOf(f), name: `New ${f.name}`, folder: 'f_trips', changed: 9 })), [trips]) }]);
    expect(qdn.sent().flat()).toHaveLength(1);
    expect(before.map((x) => openLink(qdn.world, x).content)).toEqual([LONG, LONG]);
  });
});
