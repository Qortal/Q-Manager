import { describe, expect, it } from 'vitest';
import type { Notes } from '../../lists/notes';
import { folder, oldFile, oldList, oldPrivate } from '../../test/world';
import { joinOldLists, readOldList, type OldList } from './oldLists';

interface Used {
  user: number;
  system: number;
}
/** Tests run in Node, the app doesn't. */
declare const process: { cpuUsage: (since?: Used) => Used };

const read = (raw: unknown): OldList => {
  const list = readOldList(raw);
  if (!list) throw new Error('not a list');
  return list;
};
const join = (...raw: unknown[]): Notes => joinOldLists(raw.map(read));

/** `Trips/Norway/fjord.txt` for every file, `Trips/` for every folder. */
function drawn({ folders, files }: Notes, group?: number): string[] {
  const path = (id: string | null | undefined): string => {
    const f = folders.get(id ?? '');
    return f ? `${path(f.parent)}${f.name}/` : '';
  };
  return [...[...folders.values()].filter((f) => f.group === group).map((f) => path(f.id)), ...[...files.values()].filter((f) => f.group === group).map((f) => path(f.folder) + f.name)].sort();
}

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 10, 3);

describe('a list of 0.2.7', () => {
  it('C1: folders, pins and names of the public, the private and the group tree', () => {
    const known = join(
      oldList({
        public: [folder('Root', folder('Trips', oldFile('fjord.txt'), folder('Norway', oldFile('boat.txt', { pinned: true }))), oldFile('notes.txt'))],
        private: [folder('Root', folder('Papers', oldPrivate('plan.txt', 'pvt-q-manager-iFEaPTBMo4')))],
        group: { 812: [folder('Root', folder('Route', oldFile('pier.txt', { group: 812, identifier: 'grp-q-manager_0_group_812_aB3dE5gH7j', encryptionType: 'group' })))] },
      }),
    );
    expect(drawn(known)).toEqual(['Papers/', 'Papers/plan.txt', 'Trips/', 'Trips/Norway/', 'Trips/Norway/boat.txt', 'Trips/fjord.txt', 'notes.txt']);
    expect(drawn(known, 812)).toEqual(['Route/', 'Route/pier.txt']);
    expect(known.files.get('DOCUMENT/Mara Lind/pub-q-manager-boat')).toMatchObject({ pinned: true, type: 'text/plain', size: 420 });
    expect(known.files.get('DOCUMENT_PRIVATE/Mara Lind/pvt-q-manager-iFEaPTBMo4')).toMatchObject({ sealed: 'me' });
  });

  it('C4: a list without a date, without its wrapper, or from another version', () => {
    const data = { public: [folder('Root', oldFile('notes.txt'))], private: [folder('Root')] };
    for (const raw of [{ address: 'Q1', data }, data, { fileSystem: data }, { publishedAt: '2026-04-02T10:00:00Z', data }]) expect(drawn(join(raw))).toEqual(['notes.txt']);
    for (const raw of [null, 7, 'list', [], {}, { data: 'x' }, { data: { public: 'x' } }]) expect(readOldList(raw)).toBeNull();
  });

  it('C3 C7: for a file in both the newer list counts, and what only one of them knows stays', () => {
    const older = oldList({ public: [folder('Root', folder('Trips', oldFile('fjord.txt')), oldFile('walk.txt'))] }, NOW - DAY);
    const newer = oldList({ public: [folder('Root', folder('Sea', oldFile('fjord.txt', { displayName: 'Fjord.txt' })), oldFile('boat.txt'))] }, NOW);
    for (const known of [join(older, newer), join(newer, older)]) expect(drawn(known)).toEqual(['Sea/', 'Sea/Fjord.txt', 'Trips/', 'boat.txt', 'walk.txt']);
  });

  it('C6: an empty list that is newer removes nothing', () => {
    const known = join(oldList({}, NOW), oldList({ public: [folder('Root', folder('Trips', oldFile('fjord.txt')))] }, NOW - 30 * DAY));
    expect(drawn(known)).toEqual(['Trips/', 'Trips/fjord.txt']);
  });

  it('C5: the private index brings names, kinds and keys, and never replaces what the tree says', () => {
    const entry = { service: 'DOCUMENT_PRIVATE', identifier: 'pvt-q-manager-iFEaPTBMo4', qortalName: 'Mara Lind', displayName: 'Plan of the house.pdf', filename: 'data', mimeType: 'application/pdf', sizeInBytes: 81_000, sharingKey: 'abc' };
    const alone = joinOldLists([read({ name: 'Mara Lind', updatedAt: NOW, entries: { x: entry } })]);
    expect([...alone.files.values()]).toEqual([expect.objectContaining({ name: 'Plan of the house.pdf', type: 'application/pdf', key: 'abc', folder: null })]);
    const both = join(oldList({ private: [folder('Root', folder('Papers', oldPrivate('Plan.pdf', 'pvt-q-manager-iFEaPTBMo4', { mimeType: '' })))] }, NOW, { x: entry }));
    expect(drawn(both)).toEqual(['Papers/', 'Papers/Plan.pdf']);
    expect([...both.files.values()][0]).toMatchObject({ type: 'application/pdf', key: 'abc' });
  });

  it('a name like "data" or "blob" says nothing, the next one counts', () => {
    const known = join(oldList({ public: [folder('Root', oldFile('data', { name: 'data.bin', filename: 'harbour map.png' }))] }));
    expect(drawn(known)).toEqual(['harbour map.png']);
  });

  it('C18: difficult lists lose nothing and show nothing twice', () => {
    const known = join(
      // No "Root", a file at the top and in a folder, two folders with one name, one called a/b, one without a name.
      { public: [oldFile('fjord.txt'), folder('Trips', oldFile('fjord.txt')), folder('Trips', oldFile('boat.txt')), folder('a/b', oldFile('c.txt')), folder('a', folder('b', oldFile('d.txt'))), folder(' ', oldFile('e.txt')), null, 'x', { type: 'file', name: 'no id' }], private: [] },
    );
    expect(drawn(known)).toEqual(['Folder without a name/', 'Folder without a name/e.txt', 'Trips/', 'Trips/boat.txt', 'Trips/fjord.txt', 'a/', 'a/b/', 'a/b/', 'a/b/c.txt', 'a/b/d.txt'].sort());
    expect([...known.folders.values()].filter((f) => f.name === 'b' || f.name === 'a/b')).toHaveLength(2);
  });

  it('the same folder has the same id on every device', () => {
    const list = oldList({ public: [folder('Root', folder('Trips', folder('Norway')))], group: { 812: [folder('Root', folder('Trips'))] } });
    const [one, two] = [join(list), join(oldList({ private: [folder('Root', folder('Trips', folder('Norway')))] }))];
    expect([...two.folders.keys()]).toEqual([...one.folders.values()].filter((f) => !f.group).map((f) => f.id));
    expect(one.folders.size).toBe(3);
  });

  it('C18: 2,000 files in 200 folders, and folders 3,000 deep, are read at once', () => {
    const folders = Array.from({ length: 200 }, (_, i) => folder(`Folder ${i}`, ...Array.from({ length: 10 }, (__, j) => oldFile(`file ${i * 10 + j}.txt`, { identifier: `q-manager-858-${i}x${j}` }))));
    let deep = folder('end');
    for (let i = 0; i < 3000; i++) deep = folder(`${i}`, deep);
    // The work it takes, not the time: that also depends on what else the computer does.
    const start = process.cpuUsage();
    const known = join(oldList({ public: [folder('Root', ...folders, deep)] }), oldList({ public: [folder('Root', ...folders)] }, NOW - DAY));
    const { user, system } = process.cpuUsage(start);
    expect((user + system) / 1000).toBeLessThan(2000);
    expect(known.files.size).toBe(2000);
    expect(known.folders.size).toBe(3201);
  });
});
