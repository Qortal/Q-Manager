import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { device, memoryDevice, setDevice } from './device/device';
import { MY_LIST, type FileEntry } from './files/types';
import { pack, writeNotes } from './lists/format';
import { notesOf } from './lists/notes';
import { library } from './state/library';
import { queue } from './state/queue';
import { clearToasts } from './state/toasts';
import { show, view } from './state/view';
import { add, dialogGone, file, openOnQdn as open } from './test/openApp';
import { folder, GARDEN, HARBOUR, keyNo, ME, oldFile, oldList, oldPrivate, seal, type Thing, type World } from './test/world';

const LONG = 'a text that is longer than anything that was deleted';
const PLAN = 'pvt-q-manager-iFEaPTBMo4';
const old: Thing[] = [
  { service: 'DOCUMENT', owner: 'Mara Lind', id: 'pub-q-manager-fjord', data: LONG, files: ['fjord.txt'], type: 'text/plain' },
  { service: 'DOCUMENT_PRIVATE', owner: 'Mara Lind', id: PLAN, data: seal.withKey('# The plan', keyNo(3)) },
];
const oldFolders = () => localStorage.setItem(`q-manager-filesystem-v1:${ME}`, JSON.stringify(oldList({ public: [folder('Root', folder('Trips', oldFile('fjord.txt')))], private: [folder('Root', oldPrivate('plan.md', PLAN, { sharingKey: keyNo(3) }))] })));

/** The app is closed and opened again: on the same device, or on another one, which knows nothing. */
async function openAgain(world: World, where: 'here' | 'elsewhere', search = '') {
  cleanup();
  [library, view, queue].forEach((store) => store.reset());
  clearToasts();
  if (where === 'elsewhere') {
    setDevice(memoryDevice());
    localStorage.clear();
  }
  return open(world, search);
}
const inFolder = (name: string) => screen.findByRole('button', { name: `Open the folder ${name}` });
const LIST = 'qmf-list-v1';

describe('adding files on QDN', () => {
  it('a private one goes out sealed, and opens on another device', async () => {
    const { user, world, sent } = await open({ balance: 3.25 });
    const dialog = await add(user, [new File(['# Tent, stove, rope'], 'Packing.md')]);
    expect(within(dialog).getByText('Costs 0.02 QORT')).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Publish 1 file' }));
    expect(await screen.findByText('1 file is published')).toBeVisible();
    expect(sent()).toHaveLength(1);
    expect(library.get().changes).toEqual({});
    await waitFor(() => expect(library.get().account?.balance).toBe(3.23));

    const next = await openAgain(world, 'elsewhere');
    await next.user.click(screen.getByRole('button', { name: 'Open Packing.md' }));
    expect(await screen.findByRole('heading', { name: 'Tent, stove, rope' })).toBeVisible();
    await next.user.click(screen.getByRole('button', { name: 'Close' }));
    await dialogGone();
  });

  it('a list that doesn’t get through waits on this device, and no other app can read what is in it', async () => {
    const { user, world } = await open({ fate: (r) => (r.identifier === LIST ? 'refused' : 'there') });
    const dialog = await add(user, [new File(['# Tent, stove, rope'], 'Packing.md')]);
    await user.click(within(dialog).getByRole('button', { name: 'Publish 1 file' }));
    expect(await screen.findByText('1 file is published')).toBeVisible();
    expect(screen.getByText('1 change is only on this device')).toBeVisible();
    const kept = await device().get<{ data: Uint8Array }>(`changes ${ME}`);
    expect(new TextDecoder('latin1').decode(kept?.data)).not.toMatch(/Packing|key|stove|qmp_/);

    world.fate = () => 'there';
    const next = await openAgain(world, 'here');
    expect(screen.getByText('1 change is only on this device')).toBeVisible();
    await next.user.click(screen.getByRole('button', { name: 'Save for 0.01 QORT' }));
    expect(await screen.findByText('Your list is saved to QDN')).toBeVisible();
    expect(screen.queryByText(/only on this device/)).toBeNull();
    await openAgain(next.world, 'elsewhere');
    expect(file('Packing.md')).toBeVisible();
  });

  it('says in Hub’s words why something didn’t get through', async () => {
    const { user } = await open({ fate: () => 'refused' });
    const dialog = await add(user, [new File([LONG], 'Tent.txt')]);
    await user.click(within(dialog).getByRole('button', { name: 'Publish 1 file' }));
    expect(await screen.findByText('0 of 1 published, 1 is missing')).toBeVisible();
    expect(screen.getByText(/Hub says: The node refused the publish/)).toBeVisible();
  });

  it('a photo nobody can take apart isn’t published with its place in it', async () => {
    const { user, sent } = await open({});
    const dialog = await add(user, [new File([LONG], 'Beach.jpg')]);
    expect(within(dialog).getByRole('switch', { name: /Take place, time and camera out of 1 photo/ })).toBeChecked();
    await user.click(within(dialog).getByRole('button', { name: 'Publish 1 file' }));
    expect(await screen.findByText(/Place and camera could not be taken out of a photo/)).toBeVisible();
    expect(sent()).toEqual([]);
  });

  it('names those whose place can’t be taken out here', async () => {
    const { user } = await open({});
    const dialog = await add(user, [new File([LONG], 'Boat.mov'), new File([LONG], 'Tent.txt')]);
    expect(within(dialog).getByText(/Boat\.mov can say where and when it was taken/)).toBeVisible();
    expect(within(dialog).queryByRole('switch')).toBeNull();
  });

  it('many need several approvals, and the window says so', async () => {
    const { user } = await open({});
    const dialog = await add(user, Array.from({ length: 30 }, (_, i) => new File([LONG], `${i}.txt`)));
    expect(within(dialog).getByText('Costs 0.31 QORT')).toBeVisible();
    expect(within(dialog).getByText(/Hub asks you 2 times, for up to 25 at once/)).toBeVisible();
    // Of so many only the first show, and the choice below them stays in sight.
    expect(within(dialog).getAllByRole('listitem')).toHaveLength(5);
    await user.click(within(dialog).getByRole('button', { name: 'Show all 30 files' }));
    expect(within(dialog).getAllByRole('listitem')).toHaveLength(30);
  });

  it('of many files those that can’t be published always show', async () => {
    const { user } = await open({});
    const dialog = await add(user, Array.from({ length: 12 }, (_, i) => new File([i === 9 ? '' : LONG], `${i}.txt`)));
    expect(within(dialog).getAllByRole('listitem').map((li) => li.textContent)).toEqual([...[0, 1, 2, 3, 4].map((i) => expect.stringContaining(`${i}.txt`)), expect.stringContaining('9.txtThis file is empty')]);
    expect(within(dialog).getByRole('button', { name: 'Publish 11 files' })).toBeEnabled();
  });
});

describe('a newer version on QDN', () => {
  it('shows at once where the old one was open, keeps its name, and is there on another device', async () => {
    const { user, world, sent } = await open({ balance: 3.25 });
    const dialog = await add(user, [new File(['# Tent, stove, rope'], 'Packing.md')]);
    await user.click(within(dialog).getByRole('button', { name: 'Publish 1 file' }));
    expect(await screen.findByText('1 file is published')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Open Packing.md' }));
    expect(await screen.findByRole('heading', { name: 'Tent, stove, rope' })).toBeVisible();
    act(() => show({ is: 'replace', file: library.get().mine.list?.files[0] as FileEntry }));
    await user.upload(screen.getByTestId('pick-newer'), new File(['# Only the rope'], 'Packing, short.md'));
    await user.click(within(screen.getByRole('dialog', { name: 'Replace with a newer version' })).getByRole('button', { name: 'Replace' }));
    expect(await screen.findByRole('heading', { name: 'Only the rope' })).toBeVisible();
    await waitFor(() => expect(library.get().account?.balance).toBe(3.21));
    expect(library.get().changes).toEqual({});
    expect(sent()).toHaveLength(2);

    const next = await openAgain(world, 'elsewhere');
    expect(library.get().mine.list?.files).toMatchObject([{ name: 'Packing.md', size: 15 }]);
    await next.user.click(screen.getByRole('button', { name: 'Open Packing.md' }));
    expect(await screen.findByRole('heading', { name: 'Only the rope' })).toBeVisible();
    await next.user.click(screen.getByRole('button', { name: 'Close' }));
    await dialogGone();
  });
});

describe('folders and names on QDN', () => {
  it('F18 F19: go into the list with one tap, and are there on another device', async () => {
    const { user, world, sent } = await open({ things: old });
    await user.click(screen.getByRole('button', { name: 'New folder' }));
    await user.type(within(await screen.findByRole('dialog')).getByRole('textbox'), 'Journeys');
    await user.click(screen.getByRole('button', { name: 'Create' }));
    await dialogGone();
    await user.click(screen.getByRole('button', { name: /^More about fjord/ }));
    await user.click(await screen.findByRole('menuitem', { name: 'Rename' }));
    const name = within(await screen.findByRole('dialog')).getByRole('textbox');
    await user.clear(name);
    await user.type(name, 'Glacier.txt');
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Rename' }));
    await dialogGone();
    expect(screen.getByText('2 changes are only on this device')).toBeVisible();
    // Nothing is published for a click alone.
    expect(sent()).toEqual([]);

    const next = await openAgain(world, 'here');
    expect(file('Glacier.txt')).toBeVisible();
    await next.user.click(screen.getByRole('button', { name: 'Save for 0.01 QORT' }));
    expect(await screen.findByText('Your list is saved to QDN')).toBeVisible();
    await openAgain(next.world, 'elsewhere');
    expect(await inFolder('Journeys')).toBeVisible();
    expect(file('Glacier.txt')).toBeVisible();
  });

  it('wait again when another device has saved at the same moment and didn’t know of them', async () => {
    const { user, world } = await open({ things: old });
    const before = [...world.things];
    await user.click(screen.getByRole('button', { name: 'New folder' }));
    await user.type(within(await screen.findByRole('dialog')).getByRole('textbox'), 'Journeys');
    await user.click(screen.getByRole('button', { name: 'Create' }));
    await dialogGone();
    await user.click(screen.getByRole('button', { name: 'Save for 0.01 QORT' }));
    expect(await screen.findByText('Your list is saved to QDN')).toBeVisible();

    const theirs = await pack(writeNotes(notesOf([], [{ id: 'f_norway', name: 'Norway', parent: null, changed: 5 }]), MY_LIST, 1));
    const next = await openAgain({ ...world, things: [...before, { service: 'DOCUMENT_PRIVATE', owner: 'Mara Lind', id: LIST, data: seal.forMe(theirs), at: Date.now() + 5000 }] }, 'here');
    expect(await inFolder('Norway')).toBeVisible();
    expect(await inFolder('Journeys')).toBeVisible();
    expect(screen.getByText('1 change is only on this device')).toBeVisible();
    await next.user.click(screen.getByRole('button', { name: 'Save for 0.01 QORT' }));
    expect(await screen.findByText('Your list is saved to QDN')).toBeVisible();
    await openAgain(next.world, 'elsewhere');
    expect(await inFolder('Norway')).toBeVisible();
    expect(await inFolder('Journeys')).toBeVisible();
  });

  it('F25: looking at a private file changes nothing that would have to be saved', async () => {
    const { user } = await open({ things: old });
    await user.click(screen.getByRole('button', { name: 'Open Private file' }));
    expect(await screen.findByText(/The plan/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Close' }));
    await dialogGone();
    expect(library.get().changes).toEqual({});
    expect(screen.queryByText(/only on this device/)).toBeNull();
  });

  it('in a group show for every member', async () => {
    const { user, world } = await open({ groups: [HARBOUR, GARDEN], members: { 812: [{ member: ME }, { member: 'QLea', primaryName: 'Lea Brandt' }] } }, '?groupId=812');
    await user.click(screen.getByRole('button', { name: 'New folder' }));
    await user.type(within(await screen.findByRole('dialog')).getByRole('textbox'), 'Walk in March');
    await user.click(screen.getByRole('button', { name: 'Create' }));
    await dialogGone();
    await user.click(await inFolder('Walk in March'));
    const dialog = await add(user, [new File([LONG], 'Route.txt')]);
    expect(within(dialog).getByText(/Harbour walk › Walk in March/)).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Publish 1 file' }));
    expect(await screen.findByText('1 file is published')).toBeVisible();

    // Lea has other names, and is in the same group.
    const leas = await openAgain({ ...world, names: ['Lea Brandt'], primary: 'Lea Brandt' }, 'elsewhere', '?groupId=812');
    await leas.user.click(await inFolder('Walk in March'));
    expect(file('Route.txt')).toBeVisible();
    // The folder of somebody else can't be changed.
    await leas.user.click(screen.getByRole('button', { name: 'Harbour walk' }));
    expect(screen.queryByRole('button', { name: 'More about Walk in March' })).toBeNull();
  });
});

describe('C1: folders of 0.2.7 that lie only on this device', () => {
  it('are offered to be saved, and after one tap every device has them', async () => {
    oldFolders();
    const { user, world, sent } = await open({ things: old });
    expect(screen.getByText('Your earlier folders are only on this device')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Save for 0.01 QORT' }));
    await waitFor(() => expect(screen.queryByText(/are only on this device/)).toBeNull());
    expect(sent().map((s) => s.map((r) => r.identifier))).toEqual([[LIST]]);
    // What 0.2.7 kept stays as it was: it can still be used.
    expect(localStorage.getItem(`q-manager-filesystem-v1:${ME}`)).toContain('Trips');

    const next = await openAgain(world, 'elsewhere');
    await next.user.click(await inFolder('Trips'));
    expect(file('fjord.txt')).toBeVisible();
  });

  it('go along with the first file, and then nobody asks any more', async () => {
    oldFolders();
    const { user, world, sent } = await open({ things: old });
    const dialog = await add(user, [new File([LONG], 'Tent.txt')]);
    expect(within(dialog).getByText('Costs 0.02 QORT')).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Publish 1 file' }));
    expect(await screen.findByText('1 file is published')).toBeVisible();
    await waitFor(() => expect(screen.queryByText(/are only on this device/)).toBeNull());
    expect(sent()).toHaveLength(1);
    await openAgain(world, 'elsewhere');
    expect(await inFolder('Trips')).toBeVisible();
    expect(file('plan.md')).toBeVisible();
    expect(file('Tent.txt')).toBeVisible();
  });

  it('the offer stays until they are saved, and what is new goes along for the same fee', async () => {
    oldFolders();
    const first = await open({ things: old });
    const { user, world, sent } = await openAgain(first.world, 'here');
    expect(screen.getByText('Your earlier folders are only on this device')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'New folder' }));
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'Tents');
    await user.click(screen.getByRole('button', { name: 'Create' }));
    expect(await screen.findByText('1 change is only on this device')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Save for 0.01 QORT' }));
    await waitFor(() => expect(screen.queryByText(/only on this device/)).toBeNull());
    expect(sent().map((s) => s.map((r) => r.identifier))).toEqual([[LIST]]);
    await openAgain(world, 'elsewhere');
    expect(await inFolder('Tents')).toBeVisible();
    expect(await inFolder('Trips')).toBeVisible();
  });
});
