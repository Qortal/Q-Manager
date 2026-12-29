import { beforeEach, describe, expect, it } from 'vitest';
import { setSource } from '../source/current';
import { madeUpSource } from '../source/madeUp';
import { Problem, type Source } from '../source/source';
import { createFolder, deleteFiles, deleteFolder, library, loadAccount, loadGroup, loadMine, moveItems, renameFile, saveLists, type Place } from './library';

const MINE: Place = { at: 'mine' };
const made = (change: Partial<Source> = {}) => setSource({ ...madeUpSource({ pause: 0 }), ...change });
const list = () => {
  const l = library.get().mine.list;
  if (!l) throw new Error('not read');
  return l;
};
const file = (name: string) => {
  const f = list().files.find((x) => x.name === name);
  if (!f) throw new Error(`${name} is not there`);
  return f;
};
const folder = (name: string) => {
  const f = list().folders.find((x) => x.name === name);
  if (!f) throw new Error(`${name} is not there`);
  return f;
};

const waiting = () => Object.values(library.get().changes).map((c) => c.count);

beforeEach(async () => {
  made();
  await Promise.all([loadAccount(), loadMine()]);
});

describe('deleting', () => {
  it('F7: a file leaves the list only when QDN took the deletion', async () => {
    made({ remove: () => Promise.reject(new Problem('declined')) });
    await expect(deleteFiles([file('Garden plan.pdf')])).rejects.toMatchObject({ reason: 'declined' });
    expect(file('Garden plan.pdf')).toBeTruthy();
    made();
    await deleteFiles([file('Garden plan.pdf')]);
    expect(list().files.some((f) => f.name === 'Garden plan.pdf')).toBe(false);
  });

  it('F8: every file goes with the name that published it', async () => {
    const asked: string[] = [];
    made({ remove: async (files) => void asked.push(...files.map((f) => `${f.owner}: ${f.name}`)) });
    await deleteFiles([file('Garden plan.pdf'), file('Under the red sail.jpg')]);
    expect(asked).toEqual(['Mara Lind: Garden plan.pdf', 'Mara Fotos: Under the red sail.jpg']);
  });

  it('F14: only the folder goes, what lies in it moves up and stays', () => {
    const before = list().files.length;
    deleteFolder(MINE, folder('Norway'));
    expect(list().folders.map((f) => f.name)).toEqual(['Trips', 'Recipes', 'Papers']);
    expect(list().files).toHaveLength(before);
    expect(file('Fjord in the morning.jpg').folder).toBe(folder('Trips').id);
  });
});

describe('a node that does not answer', () => {
  it('F16 F41: the list from before stays, and it is said that it is not fresh', async () => {
    const before = list().files.length;
    made({ mine: () => Promise.reject(new Problem('node')), account: () => Promise.reject(new Problem('node')) });
    await Promise.all([loadMine(), loadAccount()]);
    expect(library.get().mine.failed).toBe('node');
    expect(list().files).toHaveLength(before);
    expect(library.get().accountFailed).toBe('node');
    expect(library.get().account?.names).toEqual(['Mara Lind', 'Mara Fotos']);
  });

  it('F40: groups that can’t be read are not the same as no groups', async () => {
    library.reset();
    made({ account: () => Promise.reject(new Problem('node')), group: () => Promise.reject(new Problem('node')) });
    await Promise.all([loadAccount(), loadGroup(812)]);
    expect(library.get()).toMatchObject({ account: null, accountFailed: 'node' });
    expect(library.get().groups[812]).toMatchObject({ list: null, failed: 'node', reading: false });
  });
});

describe('names and folders', () => {
  it('count as changes until the list is saved, all for one payment', async () => {
    const asked: number[] = [];
    made({ saveLists: async (lists) => void asked.push(lists.length) });
    renameFile(file('Garden plan.pdf'), 'Garden 2027.pdf');
    const trip = createFolder(MINE, 'Sailing', null);
    expect(moveItems(MINE, [file('Garden 2027.pdf')], [folder('Papers')], trip.id)).toBe(2);
    expect(waiting()).toEqual([4]);
    await saveLists();
    expect(asked).toEqual([1]);
    expect(library.get()).toMatchObject({ changes: {}, saving: false });
    expect(file('Garden 2027.pdf').folder).toBe(trip.id);
  });

  it('of two names are two lists', async () => {
    const asked: string[] = [];
    made({ saveLists: async (lists) => void asked.push(...lists.map((l) => l.owner)) });
    renameFile(file('Garden plan.pdf'), 'Garden 2027.pdf');
    renameFile(file('Under the red sail.jpg'), 'Red sail.jpg');
    expect(waiting()).toEqual([1, 1]);
    await saveLists();
    expect(asked).toEqual(['Mara Lind', 'Mara Fotos']);
  });

  it('stay waiting when saving fails, also when the files are read again', async () => {
    made({ saveLists: () => Promise.reject(new Problem('declined')) });
    createFolder(MINE, 'Sailing', null);
    await expect(saveLists()).rejects.toMatchObject({ reason: 'declined' });
    expect(library.get().saving).toBe(false);
    await loadMine();
    expect(waiting()).toEqual([1]);
    expect(folder('Sailing')).toBeTruthy();
  });

  it('what is changed while the list is on its way still waits', async () => {
    made({ saveLists: async () => void createFolder(MINE, 'Skiing', null) });
    createFolder(MINE, 'Sailing', null);
    await saveLists();
    expect(waiting()).toEqual([1]);
  });

  it('the same name or the same place is no change', () => {
    renameFile(file('Garden plan.pdf'), 'Garden plan.pdf');
    expect(moveItems(MINE, [file('Garden plan.pdf')], [], null)).toBe(0);
    expect(waiting()).toEqual([]);
  });
});

describe('the made-up world', () => {
  it('remembers what was saved and deleted when it is read again', async () => {
    createFolder(MINE, 'Sailing', null);
    await saveLists();
    await deleteFiles([file('Garden plan.pdf')]);
    await loadMine();
    expect(folder('Sailing')).toBeTruthy();
    expect(list().files.some((f) => f.name === 'Garden plan.pdf')).toBe(false);
  });
});
