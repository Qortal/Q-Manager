import { afterEach, describe, expect, it, vi } from 'vitest';
import { device, memoryDevice, setDevice } from '../../device/device';
import { planFiles, toPublish } from '../../files/plan';
import { MY_LIST, type FileEntry, type Listing } from '../../files/types';
import { pack, writeNotes } from '../../lists/format';
import { noteOf, notesOf, type FolderNote } from '../../lists/notes';
import { standIn, type StandIn } from '../../test/qdn';
import { HARBOUR, keyNo, ME, seal, type Thing } from '../../test/world';
import { MY_LIST_ID } from './ids';
import { qdnSource } from './index';

const MARA = 'Mara Lind';
const LONG = 'a text that is longer than anything that was deleted';
const trips: FolderNote = { id: 'f_trips', name: 'Trips to the north', parent: null, changed: 5 };
const names = (list: Listing): string[] => list.files.map((f) => f.name).sort();
const find = (list: Listing, name: string): FileEntry => list.files.find((f) => f.name === name) as FileEntry;

/** The app is started. `mine` tells what showed, one after the other. */
function begin() {
  const source = qdnSource({ later: 0 });
  const read = async (what: 'mine' | number = 'mine') => {
    const parts: Listing[] = [];
    const run = what === 'mine' ? source.mine((l) => parts.push(l)) : source.group(what, (l) => parts.push(l));
    const last = await run.catch(() => null);
    return { first: parts[0], last };
  };
  return { source, read };
}
const vault = () => device().get<{ nonce: Uint8Array; data: Uint8Array }>(`vault ${ME}`);
const lock = () => device().get<string>(`lock ${ME}`);
const noted = () => expect.poll(vault).toBeTruthy();
/** A private file with its list, a public one, and a folder. */
async function publishSome(): Promise<StandIn> {
  const qdn = standIn({ groups: [HARBOUR], things: [{ service: 'DOCUMENT', owner: MARA, id: 'pub-q-manager-fjord', data: LONG, files: ['fjord.txt'], type: 'text/plain' }] });
  const { source, read } = begin();
  await read();
  await noted();
  const before = await vault();
  const items = toPublish(planFiles([new File([LONG], 'Boat insurance.pdf')], []), { folder: 'f_trips', access: 'private', owner: MARA });
  await source.publish(items, [{ ...MY_LIST, notes: notesOf(items.map((i) => noteOf(i.entry)), [trips]) }], () => undefined);
  await expect.poll(vault).not.toEqual(before);
  return qdn;
}

afterEach(() => vi.restoreAllMocks());

describe('what is known about files, on this device', () => {
  it('lies there sealed: no name, no id and no key can be read', async () => {
    await publishSome();
    const { nonce, data } = (await vault()) as { nonce: Uint8Array; data: Uint8Array };
    expect(nonce).toHaveLength(24);
    const all = `${await lock()} ${new TextDecoder('latin1').decode(data)}`;
    for (const word of ['Boat', 'insurance', 'fjord', 'qmp_', 'Trips', MARA]) expect(all).not.toContain(word);
  });

  it('shows at the next start before the node has answered, also when it doesn’t answer at all', async () => {
    const { world, asked } = await publishSome();
    world.fails = () => 0;
    asked.length = 0;
    const { first, last } = await begin().read();
    expect(last).toBeNull();
    expect(names(first)).toEqual(['Boat insurance.pdf', 'fjord.txt']);
    expect(first.folders).toMatchObject([{ id: 'f_trips', name: 'Trips to the north' }]);
    expect(find(first, 'Boat insurance.pdf')).toMatchObject({ folder: 'f_trips', access: 'private' });
  });

  it('gives way to the news: what came, what went, what was renamed', async () => {
    const { world } = await publishSome();
    const list = await pack(writeNotes(notesOf([], [{ ...trips, name: 'Journeys', changed: Date.now() + 9 }]), MY_LIST, 1));
    world.things = [
      { service: 'DOCUMENT', owner: MARA, id: 'pub-q-manager-glacier', data: LONG, files: ['glacier.txt'], type: 'text/plain' },
      { service: 'DOCUMENT_PRIVATE', owner: MARA, id: MY_LIST_ID, data: seal.forMe(list), at: Date.now() + 9000 },
    ];
    const { first, last } = await begin().read();
    expect(names(first)).toEqual(['Boat insurance.pdf', 'fjord.txt']);
    expect(names(last as Listing)).toEqual(['glacier.txt']);
    expect(last?.folders).toMatchObject([{ name: 'Journeys' }]);
  });

  it('is asked for only once: names, deletions and a list that is the same', async () => {
    const things: Thing[] = [1, 2, 3].map((i) => ({ service: 'FILE', owner: MARA, id: `qmp_${'ABC'[i - 1]}aBcDeFgHiJkLmNpPqRsTuVwXy`, data: i === 1 ? seal.withKey('D', keyNo(i)) : seal.withKey(LONG, keyNo(i)) }));
    const { asked } = standIn({ things: [...things, { service: 'DOCUMENT', owner: MARA, id: 'pub-q-manager-fjord', data: LONG, files: ['fjord.txt'] }, { service: 'DOCUMENT_PRIVATE', owner: MARA, id: MY_LIST_ID, data: seal.forMe(await pack(writeNotes(notesOf([], [trips]), MY_LIST, 1))) }] });
    const before = await begin().read();
    await noted();
    // The list, the small ones and the names were looked at.
    const more = () => asked.filter((url) => !/\/(search|names|groups|addresses)/.test(url));
    expect(names(before.last as Listing)).toEqual(['Private file', 'Private file', 'fjord.txt']);
    expect(more().length).toBeGreaterThan(4);
    asked.length = 0;
    const { last } = await begin().read();
    expect(names(last as Listing)).toEqual(names(before.last as Listing));
    expect(last?.folders).toHaveLength(1);
    expect(more()).toEqual([]);
  });

  it('says nothing about what waits until the list is read again', async () => {
    const { world } = await publishSome();
    const next = begin();
    await next.read();
    expect(next.source.saved(MY_LIST)?.folders.size).toBe(1);
    // The same start without a node: what the list says now, nobody knows.
    world.fails = () => 0;
    const alone = begin();
    await alone.read();
    expect(alone.source.saved(MY_LIST)).toBeUndefined();
  });

  it('forgets a list that lay under a name that was sold', async () => {
    const { world } = await publishSome();
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 2 * 60 * 60_000 });
    world.names = ['Mara Fotos'];
    const next = begin();
    const { last } = await next.read();
    expect(last?.files).toEqual([]);
    expect(last?.folders).toEqual([]);
    expect(next.source.saved(MY_LIST)?.folders.size).toBe(0);
  });

  it('holds the groups one looked at, too', async () => {
    const { world } = standIn({ groups: [HARBOUR], members: { 812: [{ member: ME }] }, owners: { 'Lea Brandt': 'QLea' }, things: [{ service: 'IMAGE', owner: 'Lea Brandt', id: 'grp-q-manager_0_group_812_eB3dE5gH7j', data: seal.forGroup(LONG, 812), files: ['Pier.jpg'] }] });
    const { last } = await begin().read(812);
    expect(last?.files).toHaveLength(1);
    await noted();
    world.fails = () => 0;
    const { first } = await begin().read(812);
    expect(first.files).toMatchObject([{ owner: 'Lea Brandt', group: 812, ownerLeft: true }]);
    expect((await begin().read()).first.files).toEqual([]);
  });

  it('is of no use to another account, and made anew when nobody can open it', async () => {
    const { world } = await publishSome();
    const before = await vault();
    await device().update<string>(`lock ${ME}`, () => 'AAAA');
    const { first, last } = await begin().read();
    expect(first.files.length).toBeGreaterThan(0);
    expect(names(last as Listing)).toEqual(['Boat insurance.pdf', 'fjord.txt']);
    await expect.poll(vault).not.toEqual(before);
    world.fails = () => 0;
    expect(names((await begin().read()).first)).toEqual(['Boat insurance.pdf', 'fjord.txt']);
  });

  it('isn’t replaced by half of the files', async () => {
    const { world } = await publishSome();
    const before = await vault();
    world.fails = (url) => (url.includes('service=DOCUMENT&') ? 500 : null);
    const { last } = await begin().read();
    expect(last?.notes).toContain('someFiles');
    await new Promise((go) => setTimeout(go, 30));
    expect(await vault()).toEqual(before);
  });

  it('holds small pictures, too, so a sealed one is opened only once', async () => {
    vi.stubGlobal('createImageBitmap', async () => ({ width: 800, height: 600, close: () => undefined }));
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) => done(new Blob(['a small harbour'], { type: 'image/webp' })));
    const jpg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, ...new Array<number>(900).fill(0)]);
    const { asked } = standIn({ things: ['A', 'B'].map((x) => ({ service: 'FILE', owner: MARA, id: `qmp_${x}aBcDeFgHiJkLmNpPqRsTuVwXy`, data: seal.withKey(jpg, keyNo(1)) })) });
    const first = begin();
    const [one, two] = (await first.read()).last?.files ?? [];
    // With it stays what a link says of the file, so nothing is opened for that either.
    const blob = { url: expect.stringMatching(/^blob:/) as string, shows: 'picture', bytes: jpg.length, width: 800, height: 600 };
    expect(first.source.smallPicture(one)).toBeUndefined();
    expect(await first.source.drawSmall?.(one)).toEqual(blob);
    expect(first.source.smallPicture(one)).toEqual(blob);
    // Only that one was loaded for it.
    expect(asked.filter((url) => url.startsWith('/arbitrary/FILE/') && url.includes(two.id))).toEqual([]);
    const lies = () => device().get<{ data: Uint8Array }>(`vault ${ME} 0`);
    await expect.poll(lies).toBeTruthy();
    expect(new TextDecoder('latin1').decode((await lies())?.data)).not.toMatch(/harbour|qmp_|webp/);
    await new Promise((go) => setTimeout(go, 30));

    asked.length = 0;
    const next = begin();
    await next.read();
    // It comes from the device, so the file isn't loaded and opened again.
    expect(next.source.smallPicture(one)).toBeUndefined();
    expect(await next.source.drawSmall?.(one)).toEqual(blob);
    expect(asked.filter((url) => url.includes('qmp_'))).toEqual([]);

    // What lies in its place can be the picture of another file: then it is made anew.
    await device().update(`vault ${ME} 0`, () => ({ nonce: new Uint8Array(24), data: new Uint8Array(99) }));
    const last = begin();
    await last.read();
    expect(await last.source.drawSmall?.(one)).toEqual(blob);
    expect(asked.filter((url) => url.includes(one.id))).not.toEqual([]);
  });

  it('knows the next time what a file without a name is', async () => {
    const pdf = new TextEncoder().encode(`%PDF-1.4 ${'x'.repeat(900)}`);
    standIn({ groups: [HARBOUR], things: [{ service: 'DOCUMENT', owner: 'Lea Brandt', id: 'grp-q-manager_0_group_812_fB3dE5gH7j', data: seal.forGroup(pdf, 812) }] });
    const first = begin();
    const [file] = (await first.read(812)).last?.files ?? [];
    expect(file).toMatchObject({ name: 'File of a group', type: '' });
    await noted();
    const before = await vault();
    await first.source.drawSmall?.(file);
    expect(first.source.typeFound?.(file)).toBe('application/pdf');
    await expect.poll(vault).not.toEqual(before);
    const next = await begin().read(812);
    expect(next.first.files[0].type).toBe('application/pdf');
    expect(next.last?.files[0].type).toBe('application/pdf');
  });

  it('is written to the device it was read from', async () => {
    standIn();
    const mine = device();
    const { read } = begin();
    setDevice(memoryDevice());
    await read();
    await expect.poll(() => mine.get(`vault ${ME}`)).toBeTruthy();
    expect(await vault()).toBeUndefined();
  });
});

describe('the drawer for what waits', () => {
  it('is sealed, and every window of the account opens it', async () => {
    standIn();
    const [one, two] = [qdnSource().safe, qdnSource().safe];
    // Both make a key at the same moment, and one of them counts.
    await Promise.all([one.update<string[]>('changes', (all = []) => [...all, 'Boat insurance']), two.update<string[]>('changes', (all = []) => [...all, 'Tax 2026'])]);
    expect(await qdnSource().safe.get('changes')).toEqual(['Boat insurance', 'Tax 2026']);
    const there = await device().get<{ data: Uint8Array }>('changes');
    expect(new TextDecoder('latin1').decode(there?.data)).not.toMatch(/Boat|Tax/);
    expect(await one.update('changes', () => undefined)).toBeUndefined();
    expect(await device().get('changes')).toBeUndefined();
  });

  it('keeps things in memory when Hub doesn’t say whose it is, and leaves the device alone', async () => {
    const { world } = standIn({ declines: true });
    const { safe } = qdnSource();
    await safe.update('changes', () => 'Boat insurance');
    expect(await safe.get('changes')).toBe('Boat insurance');
    expect(await device().get('changes')).toBeUndefined();
    world.declines = false;
    expect(await qdnSource().safe.get('changes')).toBeUndefined();
  });
});
