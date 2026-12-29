import { describe, expect, it } from 'vitest';
import type { FileEntry, Listing } from '../files/types';
import { pack, readNotes, unpack, writeNotes } from './format';
import { join, NO_NOTES, noteFor, notesOf, settle, sizeOf, without, withNotes, type FileNote, type FolderNote, type Notes } from './notes';

const MINE = { owner: '' };
const GROUP = { owner: 'Lea Brandt', group: 812 };

const note = (id: string, more: Partial<FileNote> = {}): FileNote => ({ service: 'FILE', owner: 'Mara Lind', id, name: '', type: '', size: 0, changed: 1, ...more });
const folder = (id: string, name: string, more: Partial<FolderNote> = {}): FolderNote => ({ id, name, parent: null, changed: 1, ...more });
const file = (id: string, more: Partial<FileEntry> = {}): FileEntry => ({ service: 'FILE', owner: 'Mara Lind', id, name: id, type: '', size: 5, at: 1, access: 'private', folder: null, ...more });
const one = (notes: Notes): FileNote => [...notes.files.values()][0];
const names = (notes: Notes): string[] => [...notes.folders.values()].map((f) => `${f.name} in ${f.parent ?? 'nothing'}`).sort();

describe('lists that are joined', () => {
  it('F49: keep what only one of them knows, and the newest change of the rest', () => {
    const here = notesOf([note('a', { name: 'Old.txt', changed: 1 }), note('b', { name: 'Only here.txt' })], [folder('f1', 'Trips')]);
    const there = notesOf([note('a', { name: 'New.txt', changed: 2 })], [folder('f1', 'Journeys', { changed: 2 }), folder('f2', 'Papers')]);
    for (const all of [join(here, there), join(there, here)]) {
      expect([...all.files.values()].map((f) => f.name).sort()).toEqual(['New.txt', 'Only here.txt']);
      expect(names(all)).toEqual(['Journeys in nothing', 'Papers in nothing']);
    }
  });

  it('a new name on one device and a new place on the other both count', () => {
    const start = notesOf([note('a', { name: 'Old.txt', folder: 'f1', type: 'text/plain', key: 'k', changed: 1 })]);
    const renamed = notesOf([note('a', { name: 'New.txt', changed: 5 })]);
    const moved = notesOf([note('a', { folder: 'f2', changed: 9 })]);
    for (const all of [join(start, renamed, moved), join(moved, renamed, start), join(renamed, start, moved)]) expect(one(all)).toEqual({ ...note('a'), name: 'New.txt', folder: 'f2', type: 'text/plain', key: 'k', changed: 9 });
    // Moved to the top is something else than nothing said about its place.
    expect(one(join(start, notesOf([note('a', { folder: null, changed: 3 })]))).folder).toBeNull();
  });

  it('keep what a later version wrote, whichever of them is newer', () => {
    const later = notesOf([note('a', { name: 'a.txt', more: { stars: 5, tint: 1 } })], [folder('f1', 'Trips', { more: { color: 'red' } })]);
    const now = notesOf([note('a', { name: 'b.txt', changed: 2 })], [folder('f1', 'Journeys', { changed: 2 })]);
    for (const all of [join(later, now), join(now, later)]) {
      expect(one(all)).toMatchObject({ name: 'b.txt', more: { stars: 5, tint: 1 } });
      expect(all.folders.get('f1')).toMatchObject({ name: 'Journeys', more: { color: 'red' } });
    }
  });

  it('only what is newer still waits', () => {
    const here = notesOf([note('a', { changed: 5 }), note('b', { changed: 5 }), note('c', { changed: 0 })], [folder('f1', 'Trips', { changed: 5 })]);
    const there = notesOf([note('a', { changed: 5 }), note('b', { changed: 4 })], [folder('f1', 'Trips', { changed: 9 })]);
    expect([...without(here, there).files.values()].map((f) => f.id)).toEqual(['b', 'c']);
    expect(without(here, there).folders.size).toBe(0);
    expect(sizeOf(without(there, NO_NOTES))).toBe(3);
  });

  it('a file whose owner an old list doesn’t name is found all the same', () => {
    const old = notesOf([note('a', { owner: '', name: 'Boat.txt', folder: 'f1' })]);
    expect(noteFor(old, { service: 'FILE', owner: 'Mara Fotos', id: 'a' })?.name).toBe('Boat.txt');
    const both = join(old, notesOf([note('a', { name: 'Ship.txt', changed: 3 })]));
    expect(noteFor(both, file('a'))).toMatchObject({ name: 'Ship.txt', folder: 'f1' });
  });
});

describe('deleted folders', () => {
  it('give what lies in them to the next one above that is still there', () => {
    const all = settle(notesOf([note('a', { folder: 'low' }), note('b', { folder: 'top' })], [folder('top', 'Top'), folder('mid', '', { parent: 'top', gone: true }), folder('low', '', { parent: 'mid', gone: true }), folder('leaf', 'Leaf', { parent: 'low' })]));
    expect([...all.files.values()].map((f) => f.folder)).toEqual(['top', 'top']);
    expect(names(all)).toEqual(['Leaf in top', 'Top in nothing']);
  });

  it('stay deleted when an older list still has them, and come back when they are used again', () => {
    const gone = notesOf([], [folder('f1', '', { gone: true, changed: 5 })]);
    expect(settle(join(notesOf([], [folder('f1', 'Trips')]), gone)).folders.size).toBe(0);
    expect(settle(join(notesOf([], [folder('f1', 'Trips', { changed: 9 })]), gone)).folders.size).toBe(1);
  });

  it('two that were moved into each other on two devices hide nothing', () => {
    const all = settle(notesOf([], [folder('a', 'A', { parent: 'b' }), folder('b', 'B', { parent: 'a' }), folder('c', 'C', { parent: 'a' })]));
    const tops = [...all.folders.values()].filter((f) => f.parent === null);
    expect(tops).toHaveLength(1);
    expect(all.folders.size).toBe(3);
    // The same for deleted ones in a circle.
    const circle = settle(notesOf([note('x', { folder: 'a' })], [folder('a', '', { parent: 'b', gone: true }), folder('b', '', { parent: 'a', gone: true })]));
    expect(one(circle).folder).toBeNull();
  });

  it('the same one of a circle stands at the top on every device', () => {
    const circle = [folder('a', 'A', { parent: 'b' }), folder('b', 'B', { parent: 'c' }), folder('c', 'C', { parent: 'a' }), folder('d', 'D', { parent: 'c' })];
    for (const order of [circle, [...circle].reverse(), [circle[2], circle[3], circle[0], circle[1]]]) expect(names(settle(notesOf([], order)))).toEqual(['A in nothing', 'B in c', 'C in a', 'D in c']);
  });

  it('a thousand in each other hold nobody up', () => {
    const chain = (n: number, gone: boolean) => Array.from({ length: n }, (_, i) => folder(`f${gone}${i}`, 'Deep', { parent: i + 1 < n ? `f${gone}${i + 1}` : null, ...(gone ? { gone } : {}) }));
    const files = Array.from({ length: 8000 }, (_, i) => note(`q${i}`, { folder: `ftrue${i % 2000}` }));
    const from = performance.now();
    const all = settle(notesOf(files, [...chain(2000, true), ...chain(3000, false)]));
    expect(performance.now() - from).toBeLessThan(300);
    expect([...all.files.values()].every((f) => f.folder === null)).toBe(true);
  });
});

describe('a list of files with changes that wait', () => {
  const list: Listing = { files: [file('a', { folder: 'f1', changed: 5 }), file('b', { nameless: true })], folders: [{ id: 'f1', name: 'Trips', parent: null, changed: 5 }], unread: [] };

  it('shows them', () => {
    const next = withNotes(list, notesOf([note('a', { name: 'Boat.txt', changed: 6 }), note('b', { name: 'Known.txt', folder: 'f2', changed: 6 })], [folder('f2', 'Papers', { changed: 6 })]));
    expect(next.files).toMatchObject([{ name: 'Boat.txt', folder: 'f1' }, { name: 'Known.txt', folder: 'f2' }]);
    expect(next.files[1].nameless).toBeUndefined();
    expect(next.folders.map((f) => f.name)).toEqual(['Trips', 'Papers']);
  });

  it('F10: of a newer version the size counts, and the small picture of 0.2.7 is that of another one', () => {
    const seen = { ...list, files: [file('a', { folder: 'f1', size: 5, small: 'data:image/png;base64,AA==', changed: 5 })] };
    expect(withNotes(seen, notesOf([note('a', { name: 'Boat.txt', changed: 6 })])).files[0]).toMatchObject({ size: 5, small: expect.any(String) });
    const next = withNotes(seen, notesOf([note('a', { name: '', size: 900, at: 8, changed: 8 })])).files[0];
    expect(next).toMatchObject({ name: 'a', folder: 'f1', size: 900 });
    expect(next.small).toBeUndefined();
  });

  it('leaves out those that are older than what it shows', () => {
    const next = withNotes(list, notesOf([note('a', { name: 'Older.txt', changed: 4 })], [folder('f1', 'Older', { changed: 4 })]));
    expect(next.files[0].name).toBe('a');
    expect(next.folders[0].name).toBe('Trips');
  });

  it('of a folder that was deleted moves its files up', () => {
    const next = withNotes(list, notesOf([], [folder('f1', '', { gone: true, changed: 6 })]));
    expect(next.folders).toEqual([]);
    expect(next.files[0].folder).toBeNull();
  });
});

describe('a list on QDN', () => {
  const full = notesOf(
    [note('qmp_1', { name: 'Boat.txt', type: 'text/plain', size: 5, folder: 'f_1', pinned: true, sealed: 'me', key: 'k', by: 'b', iv: 'i', sum: 's', at: 7, changed: 8, more: { stars: 5 } }), note('qmf_2', { folder: null }), note('old', { owner: '', group: 640 })],
    [folder('f_1', 'Trips'), folder('f_2', '', { parent: 'f_1', gone: true, changed: 4 }), folder('f_3', 'Songs', { group: 812, changed: 2, more: { color: 'red' } })],
  );

  it('comes back as it was, packed or not', async () => {
    const text = writeNotes(full, MINE, 1);
    const packed = await pack(text);
    expect([packed[0], packed[1]]).toEqual([0x1f, 0x8b]);
    expect(await unpack(packed, MINE)).toEqual(full);
    expect(await unpack(new TextEncoder().encode(text), MINE)).toEqual(full);
  });

  it('takes little room: 2,000 files in less than 150 KB', async () => {
    const many = notesOf(Array.from({ length: 2000 }, (_, i) => note(`qmp_${crypto.randomUUID().slice(0, 26)}`, { name: `Holiday in the hills ${i}.jpg`, type: 'image/jpeg', size: 3_000_000 + i, folder: 'f_1', sealed: 'me', at: 1_790_000_000_000 + i * 977 })));
    expect((await pack(writeNotes(many, MINE, 1))).length).toBeLessThan(150_000);
  });

  it('that isn’t one, or is broken, is none', async () => {
    for (const bytes of ['', 'x', '[]', '{"files":[]}', '{"v":0,"files":[],"folders":[]}']) expect(await unpack(new TextEncoder().encode(bytes), MINE)).toBeNull();
    const packed = await pack(writeNotes(full, MINE, 1));
    expect(await unpack(packed.slice(0, 60), MINE)).toBeNull();
  });

  it('keeps what a later version wrote into the list itself, and one in another form isn’t read', async () => {
    const later = { v: 1, at: 5, files: [], folders: [], tags: ['red'] };
    const read = readNotes(later, MINE) as Notes;
    expect(JSON.parse(writeNotes(join(notesOf([], [folder('f_1', 'Trips')]), read), MINE, 6))).toMatchObject({ v: 1, at: 6, tags: ['red'], folders: [{ id: 'f_1' }] });
    expect(readNotes({ ...later, v: 2 }, MINE)).toBeNull();
  });

  it('of one’s own is read whole, one of somebody else only when it isn’t too large', async () => {
    const many = Array.from({ length: 21_000 }, (_, i) => ({ service: 'FILE', id: `q${i}`, changed: 1 }));
    expect(readNotes({ v: 1, files: many, folders: [] }, GROUP)?.files.size).toBe(21_000);
    expect(readNotes({ v: 1, files: many, folders: [] }, GROUP, true)).toBeNull();
    // A few letters on QDN can be a hundred million here.
    const small = await pack(`{"v":1,"files":[],"folders":[],"x":"${' '.repeat(30_000_000)}"}`);
    expect(small.length).toBeLessThan(40_000);
    expect(await unpack(small, GROUP, true)).toBeNull();
  });

  it('of a group speaks only for whoever published it', () => {
    const raw = { v: 1, files: [{ service: 'FILE', owner: 'Mara Lind', id: 'qmg_1', name: 'Mine now.txt', group: 5, folder: 'Mara Lind/f_9', changed: 1 }], folders: [{ id: 'f_1', name: 'Walk', parent: null, changed: 1 }, { id: 'Mara Lind/f_9', name: 'Taken', parent: 'Mara Lind/f_9', changed: 1 }] };
    const notes = readNotes(raw, GROUP);
    expect([...(notes?.files.values() ?? [])]).toEqual([expect.objectContaining({ owner: 'Lea Brandt', group: 812, folder: 'Mara Lind/f_9' })]);
    expect([...(notes?.folders.values() ?? [])].map((f) => [f.id, f.owner, f.group])).toEqual([['Lea Brandt/f_1', 'Lea Brandt', 812], ['Lea Brandt/f_9', 'Lea Brandt', 812]]);
  });

  it('of a group comes back as it was, too', async () => {
    const notes = notesOf([note('qmg_1', { owner: 'Lea Brandt', group: 812, name: 'Tent.txt', folder: 'Lea Brandt/f_1' })], [folder('Lea Brandt/f_1', 'Walk', { owner: 'Lea Brandt', group: 812 })]);
    const text = writeNotes(notes, GROUP, 1);
    expect(await unpack(await pack(text), GROUP)).toEqual(notes);
    // Whose it is and for which group stands in its place on QDN already.
    expect(text).not.toContain('812');
  });

  it('of somebody else can hold anything, and nothing breaks', () => {
    const wild = { v: 1, files: [null, 5, {}, { service: 'FILE' }, { service: 'FILE', id: 'x'.repeat(65) }, { service: 7, id: 'a' }, { service: 'FILE', owner: 'O', id: 'ok', name: { a: 1 }, size: -5, type: 'x'.repeat(999), folder: 7, sealed: 'you', changed: 'soon', at: NaN }], folders: [{ id: 'f', name: '' }, { id: 5, name: 'a' }, { id: 'g', name: '../../\u0000x', parent: 3 }] };
    const notes = readNotes(wild, MINE);
    expect([...(notes?.files.values() ?? [])]).toEqual([{ service: 'FILE', owner: 'O', id: '', name: '', type: '', size: 0, changed: 0 }, { service: 'FILE', owner: 'O', id: 'ok', name: '', type: '', size: 0, changed: 0 }].slice(1));
    expect([...(notes?.folders.values() ?? [])]).toEqual([{ id: 'g', name: '..-..- x', parent: null, changed: 0 }]);
  });
});
