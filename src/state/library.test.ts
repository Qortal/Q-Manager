import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { device } from '../device/device';
import { NO_NOTES } from '../lists/notes';
import { setSource, theSource } from '../source/current';
import { madeUpSource } from '../source/madeUp';
import { Problem, type Source, type ToSave } from '../source/source';
import { countChanges, countLists, createFolder, deleteFolder, dropFile, library, loadAccount, loadGroup, loadMine, moveItems, pinFile, renameFile, renameFolder, saveLists, type Place } from './library';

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

/** How many changes wait in each list. */
const waiting = () => Object.fromEntries(Object.entries(library.get().changes).map(([key, c]) => [key, countChanges({ [key]: c })]));
/** What is on the device, and what a person sees after a new start. */
const kept = () => device().get<Record<string, { files: object[]; folders: object[]; recent?: { files: object[]; folders: object[]; at: number } }>>(`changes ${library.get().account?.address}`);
const startAgain = async () => {
  library.reset();
  await Promise.all([loadAccount(), loadMine()]);
};

beforeEach(async () => {
  made();
  await Promise.all([loadAccount(), loadMine()]);
});

afterEach(() => void vi.useRealTimers());

describe('deleting', () => {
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
    renameFile(file('Garden plan.pdf'), 'Garden 2027.pdf');
    const trip = createFolder(MINE, 'Sailing', null);
    expect(moveItems(MINE, [file('Garden 2027.pdf')], [folder('Papers')], trip.id)).toBe(2);
    // One file and two folders, however often each of them was changed.
    expect(waiting()).toEqual({ mine: 3 });
    const before = (await theSource().account()).balance ?? 0;
    await saveLists();
    expect((await theSource().account()).balance).toBeCloseTo(before - 0.01);
    expect(library.get()).toMatchObject({ changes: {}, saving: false });
    expect(file('Garden 2027.pdf').folder).toBe(trip.id);
  });

  it('files of all one’s names stand in one list', async () => {
    const asked: ToSave[] = [];
    made({ saveLists: async (lists) => void asked.push(...lists) });
    renameFile(file('Garden plan.pdf'), 'Garden 2027.pdf');
    renameFile(file('Under the red sail.jpg'), 'Red sail.jpg');
    expect(waiting()).toEqual({ mine: 2 });
    await saveLists();
    expect(asked.map((l) => [l.owner, l.group, [...l.notes.files.values()].map((f) => f.name).sort()])).toEqual([['', undefined, ['Garden 2027.pdf', 'Red sail.jpg']]]);
  });

  it('in a group stand in the list of the name that made them', async () => {
    const place: Place = { at: 'group', id: 812 };
    await loadGroup(812);
    const here = () => library.get().groups[812].list;
    const [walk, maps] = ['Walk in March', 'Maps'].map((name) => here()?.folders.find((f) => f.name === name));
    const mine = here()?.files.find((f) => f.name === 'Red sail.jpg');
    if (!walk || !maps || !mine) throw new Error('not there');
    renameFolder(place, walk, 'Walk in April');
    expect(createFolder(place, 'Songs', walk.id)).toMatchObject({ owner: 'Mara Lind', id: expect.stringMatching(/^Mara Lind\/f_/) });
    // One's own file can lie in the folder of somebody else.
    moveItems(place, [mine], [], maps.id);
    expect(waiting()).toEqual({ '812/Mara Lind': 3 });
    expect(here()?.folders.map((f) => f.name).sort()).toEqual(['Maps', 'Songs', 'Walk in April']);
  });

  it('made while a group is private are marked, so that they stay sealed when it is opened, and then cost a list of their own', async () => {
    await loadGroup(812);
    const place: Place = { at: 'group', id: 812 };
    const walk = createFolder(place, 'Secret walk', null);
    const lists = () => Object.values(library.get().changes);
    expect([...lists()[0].notes.folders.values()]).toMatchObject([{ name: 'Secret walk', sealed: 'group' }]);
    expect(countLists(lists())).toBe(1);
    library.set((s) => ({ account: s.account && { ...s.account, groups: s.account.groups?.map((g) => ({ ...g, open: true })) ?? null } }));
    // The mark stays when it gets another name later. A new one lies open, in another list.
    renameFolder(place, library.get().groups[812].list?.folders.find((f) => f.id === walk.id) as typeof walk, 'Secret way');
    expect(countLists(lists())).toBe(1);
    createFolder(place, 'Tide tables', null);
    expect(Object.fromEntries([...lists()[0].notes.folders.values()].map((f) => [f.name, f.sealed]))).toEqual({ 'Secret way': 'group', 'Tide tables': undefined });
    expect(countLists(lists())).toBe(2);
  });

  it('stay waiting when saving fails, also when the files are read again', async () => {
    made({ saveLists: () => Promise.reject(new Problem('declined')) });
    createFolder(MINE, 'Sailing', null);
    await expect(saveLists()).rejects.toMatchObject({ reason: 'declined' });
    expect(library.get().saving).toBe(false);
    await loadMine();
    expect(waiting()).toEqual({ mine: 1 });
    expect(folder('Sailing')).toBeTruthy();
  });

  it('what is changed while the list is on its way still waits', async () => {
    const real = theSource();
    made({ saved: real.saved, saveLists: async (lists) => (createFolder(MINE, 'Skiing', null), real.saveLists(lists)) });
    createFolder(MINE, 'Sailing', null);
    await saveLists();
    expect([...library.get().changes.mine.notes.folders.values()].map((f) => f.name)).toEqual(['Skiing']);
  });

  it('made before it is known whose they are stay on the device, also when the node never says more', async () => {
    library.reset();
    const names = { get: () => undefined as void };
    made({ account: () => new Promise((_, stop) => (names.get = () => stop(new Problem('node')))) });
    await loadMine();
    const early = createFolder(MINE, 'Before', null);
    const asking = loadAccount();
    await vi.waitFor(async () => expect(await device().get('changes QMadeUpAccount')).toBeTruthy());
    names.get();
    await asking;
    expect(library.get()).toMatchObject({ address: 'QMadeUpAccount', account: null, accountFailed: 'node' });
    createFolder(MINE, 'After', early.id);
    made();
    await startAgain();
    expect(list().folders.map((f) => f.name)).toEqual(expect.arrayContaining(['Before', 'After']));
  });

  it('are still there after the app was closed, without any key', async () => {
    createFolder(MINE, 'Sailing', null);
    renameFile(file('Reading list.md'), 'Books.md');
    await startAgain();
    expect(folder('Sailing')).toBeTruthy();
    expect(file('Books.md')).toBeTruthy();
    expect(waiting()).toEqual({ mine: 2 });
    await saveLists();
    expect(await kept()).toMatchObject({ mine: { files: [], folders: [], recent: { files: [{ name: 'Books.md' }], folders: [{ name: 'Sailing' }] } } });
  });

  it('that a device undid which saved at the same moment wait again, also after a new start', async () => {
    createFolder(MINE, 'Sailing', null);
    await saveLists();
    expect(waiting()).toEqual({});
    const real = theSource();
    // The list the other device wrote says nothing about it.
    const undone: Partial<Source> = { account: real.account, mine: async () => ({ ...(await real.mine()), folders: [] }), saved: () => NO_NOTES };
    made(undone);
    await loadMine();
    expect(waiting()).toEqual({ mine: 1 });
    expect(folder('Sailing')).toBeTruthy();

    // The same, when the app was closed in between.
    made(real);
    await saveLists();
    await expect.poll(async () => (await kept())?.mine.folders).toEqual([]);
    made({ ...undone, saved: () => undefined });
    await startAgain();
    // As long as nobody knows what the list says, nothing waits.
    expect(waiting()).toEqual({});
    made(undone);
    await loadMine();
    expect(waiting()).toEqual({ mine: 1 });
    expect(folder('Sailing')).toBeTruthy();
  });

  it('say only what is new, not what was saved a moment before', async () => {
    renameFile(file('Garden plan.pdf'), 'Garden 2027.pdf');
    await saveLists();
    pinFile(file('Garden 2027.pdf'), true);
    await loadMine();
    // Another device may have renamed it since: that isn't undone.
    expect([...library.get().changes.mine.notes.files.values()]).toMatchObject([{ name: '', pinned: true }]);
    expect(library.get().recent.mine.notes.files.size).toBe(1);
    expect(file('Garden 2027.pdf').pinned).toBe(true);
  });

  it('are forgotten here an hour after they were saved, if they are still on QDN then', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    createFolder(MINE, 'Sailing', null);
    await saveLists();
    vi.setSystemTime(Date.now() + 59 * 60_000);
    await loadMine();
    expect(await kept()).toMatchObject({ mine: { recent: { folders: [{ name: 'Sailing' }] } } });
    vi.setSystemTime(Date.now() + 2 * 60_000);
    await loadMine();
    expect(await kept()).toBeUndefined();
    expect(library.get()).toMatchObject({ changes: {}, recent: {} });
    expect(folder('Sailing')).toBeTruthy();
  });

  it('a file’s key stays out of what lies on the device', async () => {
    library.set((s) => ({ mine: { ...s.mine, list: { ...list(), files: [{ ...file('Reading list.md'), seal: { for: 'me', key: 'the key', iv: 'the start' } }] } } }));
    const { addFile } = await import('./library');
    addFile({ ...file('Reading list.md'), id: 'qmp_new' });
    await saveLists().catch(() => undefined);
    createFolder(MINE, 'Sailing', null);
    addFile({ ...file('Reading list.md'), id: 'qmp_newer' });
    await expect.poll(kept).toBeTruthy();
    expect(JSON.stringify(await kept())).not.toContain('the key');
  });

  it('what another device saved meanwhile is not undone, and waits no longer', async () => {
    renameFile(file('Garden plan.pdf'), 'Garden 2027.pdf');
    const [note] = [...library.get().changes.mine.notes.files.values()];
    // The same change is on QDN already, for example because the answer to a saving got lost.
    made({ saved: () => ({ files: new Map([[`${note.service}/${note.owner}/${note.id}`, note]]), folders: new Map() }) });
    await loadMine();
    expect(library.get().changes).toEqual({});
  });

  it('the same name or the same place is no change', () => {
    renameFile(file('Garden plan.pdf'), 'Garden plan.pdf');
    expect(moveItems(MINE, [file('Garden plan.pdf')], [], null)).toBe(0);
    expect(waiting()).toEqual({});
  });
});

describe('the made-up world', () => {
  it('remembers what was saved and deleted when it is read again', async () => {
    createFolder(MINE, 'Sailing', null);
    await saveLists();
    await theSource().remove([file('Garden plan.pdf')], () => undefined);
    dropFile(file('Garden plan.pdf'));
    await loadMine();
    expect(folder('Sailing')).toBeTruthy();
    expect(list().files.some((f) => f.name === 'Garden plan.pdf')).toBe(false);
  });
});
