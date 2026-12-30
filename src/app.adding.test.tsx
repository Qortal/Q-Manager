import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { keyOf, type FileEntry } from './files/types';
import { madeUpSource } from './source/madeUp';
import { Problem, type Source } from './source/source';
import { canReplace } from './state/actions';
import { library, loadMine } from './state/library';
import { queue } from './state/queue';
import { add, dialogGone, file, open, type User } from './test/openApp';

describe('adding', () => {
  it('F1 F9 F24: names what happens and what it costs, then the files are in the list', async () => {
    const user = await open();
    const dialog = await add(user, [new File(['some text'], 'Garden plan.pdf', { type: 'application/pdf' }), new File(['more text'], 'Tent.txt', { type: 'text/plain' })]);
    expect(within(dialog).getByText('There is already a “Garden plan.pdf” here. Both stay, this one is called “Garden plan (2).pdf”.')).toBeVisible();
    expect(within(dialog).getByText('Costs 0.03 QORT')).toBeVisible();
    // Private unless one says otherwise.
    expect(within(dialog).getByRole('radio', { name: /Only me/ })).toBeChecked();
    await user.click(within(dialog).getByRole('button', { name: 'Publish 2 files' }));
    await dialogGone();
    expect(await screen.findByText('2 files are published')).toBeVisible();
    expect(file('Garden plan.pdf')).toBeVisible();
    expect(file('Garden plan (2).pdf')).toBeVisible();
    expect(file('Tent.txt')).toBeVisible();
    await waitFor(() => expect(library.get().account?.balance).toBeCloseTo(12.37));
  });

  it('F3: one that did not get through is sent alone with "Go on"', async () => {
    const user = await open();
    const dialog = await add(user, ['one.txt', 'two.txt', 'three.txt'].map((n) => new File([n], n)));
    await user.click(within(dialog).getByRole('button', { name: 'Publish 3 files' }));
    expect(await screen.findByText('2 of 3 published, 1 is missing')).toBeVisible();
    expect(within(screen.getByRole('region', { name: 'Files on their way' })).getByText('two.txt')).toBeVisible();
    expect(screen.getByText(/What is done is not paid again/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Go on' }));
    expect(await screen.findByText('3 files are published')).toBeVisible();
    expect(queue.get().items.map((i) => i.state)).toEqual(['done', 'done', 'done']);
  });

  it('in a private group says that only its members can open them, and leaves no choice', async () => {
    const user = await open('?groupId=812');
    const dialog = await add(user, [new File(['some text'], 'Tent.txt')]);
    expect(within(dialog).getByText('Members of Harbour walk')).toBeVisible();
    expect(within(dialog).queryByRole('radio')).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: 'Publish 1 file' }));
    await screen.findByText('1 file is published');
    expect(library.get().groups[812].list?.files.find((f) => f.name === 'Tent.txt')).toMatchObject({ access: 'group', group: 812, owner: 'Mara Lind' });
  });

  it('says before a large private file is added that there is no link to it', async () => {
    const user = await open();
    const film = (mb: number) => Object.defineProperty(new File(['a film'], 'Crossing.mp4', { type: 'video/mp4' }), 'size', { value: mb * 1024 * 1024 });
    const dialog = await add(user, [film(50)]);
    expect(within(dialog).getByText('Sealed before they leave this device. You can still give somebody a link.')).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Close' }));
    await dialogGone();
    expect(await add(user, [film(51)])).toHaveTextContent('You can still give somebody a link, but not to files above 50 MB.');
  });

  it('F9: says that photos keep their place and time when one wants that', async () => {
    const user = await open();
    const dialog = await add(user, [new File(['some text'], 'Beach.jpg', { type: 'image/jpeg' })]);
    await user.click(within(dialog).getByRole('switch', { name: /Take place, time and camera out of 1 photo/ }));
    expect(within(dialog).getByText(/The photos keep where and when they were taken/)).toBeVisible();
  });

  it('names the photos whose place can’t be taken out, and knows a photo without an ending', async () => {
    const user = await open();
    const dialog = await add(user, [new File(['a raw photo'], 'IMG_1.dng'), new File([Uint8Array.of(0xff, 0xd8, 0xff, 0xe0)], 'photo')]);
    expect(within(dialog).getByRole('switch', { name: /Take place, time and camera out of 1 photo/ })).toBeChecked();
    expect(within(dialog).getByText(/^IMG_1\.dng can say where and when it was taken/)).toBeVisible();
  });

  it('can’t be done with too little QORT, and says so', async () => {
    const user = await open('', { account: async () => ({ address: 'QMara', names: ['Mara Lind'], groups: [], balance: 0.01 }) });
    const dialog = await add(user, [new File(['some text'], 'Tent.txt')]);
    expect(within(dialog).getByText(/You have 0.01 QORT, that is not enough/)).toBeVisible();
    expect(within(dialog).getByRole('button', { name: 'Publish 1 file' })).toBeDisabled();
  });

  it('opens also before the names are read, and takes the first one as soon as it is there', async () => {
    const user = await open();
    const { account } = library.get();
    act(() => library.set({ account: null }));
    const dialog = await add(user, [new File(['some text'], 'Tent.txt')]);
    expect(within(dialog).getByRole('button', { name: 'Publish 1 file' })).toBeDisabled();
    act(() => library.set({ account }));
    expect(within(dialog).getByRole('button', { name: 'Publish 1 file' })).toBeEnabled();
  });

  it('says when the names can’t be read, and tries again', async () => {
    let answers = false;
    const account = async () => {
      if (!answers) throw new Problem('node');
      return { address: 'QMara', names: ['Mara Lind'], groups: [], balance: 5 };
    };
    const user = await open('', { account });
    const dialog = await add(user, [new File(['some text'], 'Tent.txt')]);
    expect(within(dialog).getByText(/Your names could not be read, so nothing can be published right now/)).toBeVisible();
    answers = true;
    await user.click(within(dialog).getByRole('button', { name: 'Try again' }));
    expect(await within(dialog).findByRole('button', { name: 'Publish 1 file' })).toBeEnabled();
  });

  it('says that it takes a name to publish', async () => {
    const user = await open('', { account: async () => ({ address: 'QMara', names: [], groups: [], balance: 5 }) });
    const dialog = await add(user, [new File(['some text'], 'Tent.txt')]);
    expect(within(dialog).getByText(/You need a name to publish/)).toBeVisible();
    expect(within(dialog).getByRole('button', { name: 'Publish 1 file' })).toBeDisabled();
  });

  it('takes files that are dropped on the window', async () => {
    await open();
    const drop = { dataTransfer: { types: ['Files'], files: [new File(['some text'], 'Dropped.txt')] } };
    fireEvent.dragEnter(window, drop);
    expect(screen.getByText('Drop them to add them here')).toBeVisible();
    fireEvent.drop(window, drop);
    expect(within(await screen.findByRole('dialog')).getByText('Dropped.txt')).toBeVisible();
    expect(screen.queryByText('Drop them to add them here')).toBeNull();
  });
});

describe('deleting', () => {
  it('F13: says what goes, what stays and what it costs before anything happens', async () => {
    const remove = vi.fn<Source['remove']>(async (files, onStep) => files.forEach((f) => onStep({ id: keyOf(f), state: 'done' })));
    const user = await open('', { remove });
    await user.click(screen.getByRole('checkbox', { name: 'Select Garden plan.pdf' }));
    await user.click(screen.getByRole('checkbox', { name: 'Select Under the red sail.jpg' }));
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete 2 files?' });
    for (const text of ['What goes', 'What stays', 'This can’t be undone.', /Costs 0.02 QORT/]) expect(within(dialog).getByText(text)).toBeVisible();
    expect(remove).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Delete 2 files' }));
    await dialogGone();
    expect(await screen.findByText('2 files are deleted')).toBeVisible();
    // Files of two of one's names go in one call, so Hub asks once.
    expect(remove).toHaveBeenCalledTimes(1);
    expect(file('Garden plan.pdf')).toBeNull();
  });

  it('F7: declined in Hub, the file stays and it says why', async () => {
    const user = await open('', { remove: () => Promise.reject(new Problem('declined')) });
    await user.click(screen.getByRole('button', { name: 'More about Garden plan.pdf' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Delete 1 file' }));
    expect(await screen.findByText('0 of 1 deleted, 1 is still there')).toBeVisible();
    // Hub says the same after a no and when its question ran out, so the app doesn't claim that somebody declined.
    expect(screen.getByText(/It wasn’t approved in Hub\./)).toBeVisible();
    await dialogGone();
    await user.click(screen.getByRole('button', { name: 'Keep the rest' }));
    expect(screen.queryByText(/still there/)).toBeNull();
    expect(file('Garden plan.pdf')).toBeVisible();
  });

  it('a file on its way out says so in the list, and is as before when it stays', async () => {
    let end: (e: Error) => void = () => undefined;
    const user = await open('', { remove: () => new Promise((_, stop) => (end = stop)) });
    await user.click(screen.getByRole('button', { name: 'More about Garden plan.pdf' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete 1 file' }));
    await dialogGone();
    const row = file('Garden plan.pdf')?.closest('li') as HTMLElement;
    expect(await within(row).findByText('Deleting…')).toBeVisible();
    act(() => end(new Problem('declined')));
    await waitFor(() => expect(within(row).queryByText('Deleting…')).toBeNull());
  });

  it('needs enough QORT, and says how often Hub asks', async () => {
    const user = await open('', { account: async () => ({ ...(await madeUpSource({ pause: 0 }).account()), balance: 0.01 }) });
    await user.keyboard('{Control>}a{/Control}{Delete}');
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('You have 0.01 QORT, that is not enough.')).toBeVisible();
    expect(within(dialog).getByRole('button', { name: /^Delete \d+ files$/ })).toBeDisabled();
  });

  it('says what it can’t delete, and that an entry in another app stays', async () => {
    const user = await open('?made-up=names');
    await user.click(screen.getByRole('button', { name: 'From other apps', current: false }));
    await user.keyboard('{Control>}a{/Control}{Delete}');
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/a website, an app or a collection and stays|websites, apps or collections and stay/)).toBeVisible();
    expect(within(dialog).getByText(/If there is a page about it in that app, delete it there, too/)).toBeVisible();
  });

  it('leaves the files of others alone', async () => {
    const user = await open('?groupId=812');
    await user.click(screen.getByRole('button', { name: 'More about Everyone at the pier.jpg' }));
    expect(await screen.findByRole('menuitem', { name: 'Save' })).toBeVisible();
    expect(screen.queryByRole('menuitem', { name: 'Delete' })).toBeNull();
  });
});

describe('a newer version', () => {
  const PLAN = 'Garden plan.pdf';
  const plan = () => library.get().mine.list?.files.find((f) => f.name === PLAN) as FileEntry;
  const pdf = (text: string, name = 'Plan, second try.pdf') => new File([text], name, { type: 'application/pdf' });
  const start = async (user: User, name = PLAN) => {
    await user.click(screen.getByRole('button', { name: `More about ${name}` }));
    await user.click(await screen.findByRole('menuitem', { name: 'Replace with a newer version…' }));
    return screen.findByRole('dialog', { name: 'Replace with a newer version' });
  };

  it('F11: says what stays, what goes and what it costs, and does nothing without a file', async () => {
    const user = await open();
    const dialog = await start(user);
    const button = within(dialog).getByRole('button', { name: 'Replace' });
    for (const text of [/all links stay/, /The old version goes for good/, 'Costs 0.02 QORT', /Everybody on Qortal can open it/]) expect(within(dialog).getByText(text)).toBeVisible();
    expect(within(within(dialog).getByRole('region', { name: 'On QDN now' })).getByText(PLAN)).toBeVisible();
    expect(button).toBeDisabled();
    // Another kind would not open from the links that are out.
    await user.upload(screen.getByTestId('pick-newer'), new File(['a text'], 'Plan.txt', { type: 'text/plain' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Choose one like “Garden plan.pdf”');
    expect(button).toBeDisabled();
    await user.upload(screen.getByTestId('pick-newer'), pdf('x'));
    expect(within(dialog).getByRole('alert')).toHaveTextContent('This file is empty');
    await user.upload(screen.getByTestId('pick-newer'), pdf('the second plan'));
    expect(within(dialog).queryByRole('alert')).toBeNull();
    expect(within(within(dialog).getByRole('region', { name: 'The new version' })).getByText('Plan, second try.pdf')).toBeVisible();

    const { id, folder } = plan();
    await user.click(button);
    await dialogGone();
    expect(await screen.findByText('1 file is published')).toBeVisible();
    // Name, folder and place are those of the one before.
    expect(screen.getAllByRole('button', { name: /^Open Garden plan/ })).toHaveLength(1);
    expect(plan()).toMatchObject({ id, folder, size: 15 });
  });

  it('is offered to whoever adds a file again', async () => {
    const user = await open();
    const dialog = await add(user, [pdf('the second plan', PLAN)]);
    await user.click(within(dialog).getByRole('button', { name: 'Replace the one there…' }));
    const next = await screen.findByRole('dialog', { name: 'Replace with a newer version' });
    await user.click(within(next).getByRole('button', { name: 'Replace' }));
    expect(await screen.findByText('1 file is published')).toBeVisible();
    expect(plan().size).toBe(15);
    // Not for something else that only has its name, and not when there are several.
    await user.upload(screen.getByTestId('pick'), new File(['a text'], PLAN, { type: 'text/plain' }));
    expect(within(await screen.findByRole('dialog')).queryByRole('button', { name: 'Replace the one there…' })).toBeNull();
    await user.upload(screen.getByTestId('pick'), pdf('more', PLAN));
    expect(within(screen.getByRole('dialog')).queryByRole('button', { name: 'Replace the one there…' })).toBeNull();
  });

  it('photos lose their place here, too, unless one wants it otherwise', async () => {
    const publish = vi.fn<Source['publish']>(async (files, _lists, onStep) => files.forEach((f) => onStep({ id: keyOf(f.entry), state: 'done' })));
    const user = await open('', { publish });
    const dialog = await start(user, 'Under the red sail.jpg');
    expect(within(dialog).queryByRole('switch')).toBeNull();
    await user.upload(screen.getByTestId('pick-newer'), new File(['a photo'], 'IMG_2.jpg', { type: 'image/jpeg' }));
    const clean = within(dialog).getByRole('switch', { name: /Take place, time and camera out of 1 photo/ });
    expect(clean).toBeChecked();
    await user.click(clean);
    expect(within(dialog).getByText(/Everybody who can open them can read it/)).toBeVisible();
    await user.click(clean);
    await user.click(within(dialog).getByRole('button', { name: 'Replace' }));
    await waitFor(() => expect(publish).toHaveBeenCalled());
    expect(publish.mock.calls[0][0]).toMatchObject([{ clean: true, entry: { name: 'Under the red sail.jpg', before: expect.any(Number) } }]);
  });

  it('on its way, the file can neither be replaced again nor deleted', async () => {
    let end: () => void = () => undefined;
    const user = await open('', { publish: (files, _lists, onStep) => new Promise((go) => (end = () => (onStep({ id: keyOf(files[0].entry), state: 'done' }), go()))) });
    const dialog = await start(user);
    await user.upload(screen.getByTestId('pick-newer'), pdf('the second plan'));
    await user.click(within(dialog).getByRole('button', { name: 'Replace' }));
    await dialogGone();
    const again = await start(user);
    expect(within(again).getByText(/It is still on its way/)).toBeVisible();
    await user.upload(screen.getByTestId('pick-newer'), pdf('the third plan'));
    expect(within(again).getByRole('button', { name: 'Replace' })).toBeDisabled();
    await user.keyboard('{Escape}');
    await dialogGone();
    await user.click(screen.getByRole('button', { name: `More about ${PLAN}` }));
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }));
    const deleting = await screen.findByRole('dialog', { name: 'Delete 1 file?' });
    expect(within(deleting).getByRole('button', { name: 'Delete 1 file' })).toBeDisabled();
    expect(within(deleting).getByText(/It is still on its way/)).toBeVisible();
    await waitFor(() => expect(queue.get().items[0].state).toBe('waiting'));
    act(() => end());
    await waitFor(() => expect(within(deleting).getByRole('button', { name: 'Delete 1 file' })).toBeEnabled());
  });

  it('of a large private file is a new file, and the old one goes after it, which costs more and is said before', async () => {
    const LARGE = 'Old photos.zip';
    const user = await open();
    const dialog = await start(user, LARGE);
    expect(dialog).toHaveTextContent('It is large and sealed, so the new version goes out as a new file with a key of its own.');
    expect(dialog).toHaveTextContent('When the new one is on QDN, the old one is deleted. You are asked twice.');
    expect(dialog).toHaveTextContent('The new version, your list and the deletion of the old one, 0.01 QORT each.');
    expect(dialog).toHaveTextContent('0.03 QORT');
    // To the old one there is no link, so nothing is said about any.
    expect(within(dialog).getByText('Only you can open it.')).toBeVisible();
    expect(dialog).not.toHaveTextContent(/link/);
    await user.upload(screen.getByTestId('pick-newer'), pdf('a plan'));
    expect(within(dialog).getByRole('alert')).toHaveTextContent('This is another kind of file. Choose one like “Old photos.zip”.');
    await user.upload(screen.getByTestId('pick-newer'), new File(['newer photos'], 'Photos.zip', { type: 'application/zip' }));
    const old = library.get().mine.list?.files.find((f) => f.name === LARGE);
    await user.click(within(dialog).getByRole('button', { name: 'Replace' }));
    await dialogGone();
    expect(await screen.findByText('1 file is published · 1 file is deleted')).toBeVisible();
    const now = library.get().mine.list?.files.filter((f) => f.name === LARGE) ?? [];
    expect(now).toMatchObject([{ size: 12, folder: old?.folder }]);
    expect(now[0].id).not.toBe(old?.id);
  });

  it('can be dropped onto the window that asks for it', async () => {
    const user = await open();
    const dialog = await start(user);
    const drop = { dataTransfer: { types: ['Files'], files: [pdf('the second plan')] } };
    fireEvent.dragEnter(window, drop);
    expect(screen.getByText('Drop it to take it as the new version')).toBeVisible();
    fireEvent.drop(window, drop);
    expect(await within(dialog).findByText('Plan, second try.pdf')).toBeVisible();
  });

  it('isn’t offered for what others published, nor for websites', async () => {
    const user = await open('?groupId=812');
    await user.click(screen.getByRole('button', { name: 'More about Everyone at the pier.jpg' }));
    expect(await screen.findByRole('menuitem', { name: 'Save' })).toBeVisible();
    expect(screen.queryByRole('menuitem', { name: /Replace/ })).toBeNull();
    await act(() => loadMine());
    const mine = plan();
    expect(canReplace(mine)).toBe(true);
    expect(canReplace({ ...mine, nameless: true })).toBe(false);
    expect(canReplace({ ...mine, service: 'WEBSITE' })).toBe(false);
    expect(canReplace({ ...mine, from: { app: 'Q-Share' } })).toBe(false);
    // Only members have the key of a group.
    expect(canReplace({ ...mine, access: 'group', group: 812, seal: { for: 'group', group: 812 } })).toBe(true);
    expect(canReplace({ ...mine, access: 'group', group: 4, seal: { for: 'group', group: 4 } })).toBe(false);
    expect(canReplace({ ...mine, access: 'group', seal: { for: 'group' } })).toBe(false);
  });
});
