import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { keyOf } from './files/types';
import { madeUpSource } from './source/madeUp';
import { Problem, type Source } from './source/source';
import { library } from './state/library';
import { queue } from './state/queue';
import { add, dialogGone, file, open } from './test/openApp';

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

  it('F9: says that photos keep their place and time when one wants that', async () => {
    const user = await open();
    const dialog = await add(user, [new File(['some text'], 'Beach.jpg', { type: 'image/jpeg' })]);
    await user.click(within(dialog).getByRole('switch', { name: /Take place, time and camera out of 1 photo/ }));
    expect(within(dialog).getByText(/The photos keep where and when they were taken/)).toBeVisible();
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
    expect(screen.getByText(/You declined it in Hub\./)).toBeVisible();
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
