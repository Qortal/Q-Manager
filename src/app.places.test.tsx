import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Listing } from './files/types';
import { library } from './state/library';
import { show } from './state/view';
import { VERSION, VERSIONS } from './news';
import { dialogGone, file, open } from './test/openApp';
import { setWidth } from './test/setup';

describe('F37 F38: opened from a group’s chat', () => {
  it('starts in that group and shows the files of all members', async () => {
    await open('?groupId=812');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Harbour walk');
    expect(file('Everyone at the pier.jpg')).toBeVisible();
    expect(file('Route to the lighthouse.pdf')).toBeVisible();
    expect(screen.getAllByText('Oskar Winter').length).toBeGreaterThan(0);
    expect(screen.getByText('Rune Dahl, left the group')).toBeVisible();
  });

  it('without a group it starts with my files, of all my names', async () => {
    await open('?groupId=nonsense');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('My files');
    expect(screen.getAllByText('Mara Fotos').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Mara Lind').length).toBeGreaterThan(0);
  });

  it('says whose files are missing when a member’s list can’t be read', async () => {
    const user = await open('?groupId=812', {}, 'some');
    expect(screen.getByText('The files of 2 members could not be read just now.')).toBeVisible();
    expect(file('Everyone at the pier.jpg')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: 'Open Everyone at the pier.jpg' })).toBeVisible();
    expect(screen.queryByText(/could not be read/)).toBeNull();
  });
});

describe('F16 F40 F41: a node that does not answer', () => {
  it('says so and offers to try again, never "no files"', async () => {
    const user = await open('', {}, 'mine');
    expect(screen.getByText('Your files could not be read')).toBeVisible();
    expect(screen.queryByText('No files yet')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: 'Open Garden plan.pdf' })).toBeVisible();
  });
});

describe('folders', () => {
  it('F23: a folder needs a name of its own, and is saved with the list for one payment', async () => {
    const user = await open();
    await user.click(screen.getByRole('button', { name: 'New folder' }));
    const dialog = await screen.findByRole('dialog', { name: 'New folder' });
    const field = within(dialog).getByRole('textbox', { name: 'Name' });
    await user.type(field, '   ');
    await user.click(within(dialog).getByRole('button', { name: 'Create' }));
    expect(within(dialog).getByText('Give it a name.')).toBeVisible();
    await user.type(field, 'trips');
    await user.click(within(dialog).getByRole('button', { name: 'Create' }));
    expect(within(dialog).getByText('There is already something with this name here.')).toBeVisible();
    await user.type(field, ' 2027');
    await user.click(within(dialog).getByRole('button', { name: 'Create' }));
    await dialogGone();
    expect(screen.getByRole('button', { name: 'Open the folder trips 2027' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Save for 0.01 QORT' }));
    expect(await screen.findByText('Your list is saved to QDN')).toBeVisible();
    expect(screen.queryByText(/only on this device/)).toBeNull();
  });

  it('moves files, but never a folder into itself', async () => {
    const user = await open();
    await user.click(screen.getByRole('button', { name: 'More about Trips' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Move to…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Move 1 item' });
    expect(within(dialog).getByRole('button', { name: 'Norway' })).toHaveAttribute('aria-disabled', 'true');
    await user.click(within(dialog).getByRole('button', { name: 'Papers' }));
    await user.click(within(dialog).getByRole('button', { name: 'Move here' }));
    await dialogGone();
    await user.click(screen.getByRole('button', { name: 'Open the folder Papers' }));
    expect(screen.getByRole('button', { name: 'Open the folder Trips' })).toBeVisible();
  });
});

describe('files out of several folders', () => {
  it('come together in one of them', async () => {
    const user = await open();
    const list = () => library.get().mine.list as Listing;
    const two = [...new Map(list().files.filter((f) => f.folder).map((f) => [f.folder, f])).values()].slice(0, 2);
    act(() => show({ is: 'move', files: two, folders: [] }));
    const dialog = await screen.findByRole('dialog', { name: 'Move 2 items' });
    const [to] = list().folders.filter((f) => f.id === two[0].folder);
    await user.click(within(dialog).getByRole('button', { name: to.name }));
    await user.click(within(dialog).getByRole('button', { name: 'Move here' }));
    await dialogGone();
    expect(two.map((f) => list().files.find((x) => x.id === f.id)?.folder)).toEqual([to.id, to.id]);
  });
});

describe('dragging with the mouse', () => {
  const row = (name: string) => screen.getByRole('button', { name }).closest('li') as HTMLElement;
  const step = (name: string) => within(screen.getByRole('navigation', { name: 'Folders' })).getByRole('button', { name });

  /** Drags one thing over another and lets go. Says whether it was taken there. */
  function drag(from: HTMLElement, onto: HTMLElement): boolean {
    const dataTransfer = { types: ['application/x-q-manager'], files: [], setData: () => undefined, setDragImage: () => undefined };
    fireEvent.dragStart(from, { dataTransfer });
    fireEvent.dragEnter(onto, { dataTransfer });
    const taken = !fireEvent.dragOver(onto, { dataTransfer });
    fireEvent.drop(onto, { dataTransfer });
    fireEvent.dragEnd(from, { dataTransfer });
    return taken;
  }

  it('puts a file into a folder, and out of it onto the path at the top', async () => {
    const user = await open();
    expect(drag(row('Open Garden plan.pdf'), row('Open the folder Papers'))).toBe(true);
    expect(screen.getByText('1 item moved')).toBeVisible();
    expect(file('Garden plan.pdf')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Open the folder Papers' }));
    expect(drag(row('Open Garden plan.pdf'), step('My files'))).toBe(true);
    expect(file('Garden plan.pdf')).toBeNull();
    await user.click(step('My files'));
    expect(file('Garden plan.pdf')).toBeVisible();
  });

  it('takes the chosen files along together', async () => {
    const user = await open();
    await user.click(screen.getByRole('checkbox', { name: 'Select Garden plan.pdf' }));
    await user.click(screen.getByRole('checkbox', { name: 'Select Reading list.md' }));
    drag(row('Open Reading list.md'), row('Open the folder Papers'));
    expect(screen.getByText('2 items moved')).toBeVisible();
    expect(file('Garden plan.pdf')).toBeNull();
    expect(screen.queryByRole('toolbar')).toBeNull();
  });

  it('F48: a file dropped on another one stays where it is', async () => {
    await open();
    const folders = screen.getAllByRole('button', { name: /^Open the folder / }).length;
    expect(drag(row('Open Garden plan.pdf'), row('Open Reading list.md'))).toBe(false);
    expect(file('Garden plan.pdf')).toBeVisible();
    expect(screen.getAllByRole('button', { name: /^Open the folder / })).toHaveLength(folders);
    expect(screen.queryByText(/only on this device/)).toBeNull();
  });

  it('files from the computer are never taken for a row that was dragged before', async () => {
    await open();
    // The row was scrolled away meanwhile, so nobody heard of the end of it.
    fireEvent.dragStart(row('Open Garden plan.pdf'), { dataTransfer: { setData: () => undefined, setDragImage: () => undefined } });
    const dataTransfer = { types: ['Files'], files: [] };
    fireEvent.dragOver(row('Open the folder Papers'), { dataTransfer });
    fireEvent.drop(row('Open the folder Papers'), { dataTransfer });
    expect(file('Garden plan.pdf')).toBeVisible();
    expect(screen.queryByText('1 item moved')).toBeNull();
  });

  it('a folder goes into another one, never into itself', async () => {
    await open();
    expect(drag(row('Open the folder Trips'), row('Open the folder Trips'))).toBe(false);
    expect(drag(row('Open the folder Trips'), row('Open the folder Papers'))).toBe(true);
    expect(screen.queryByRole('button', { name: 'Open the folder Trips' })).toBeNull();
  });

  it('a finger on a touch screen drags nothing', async () => {
    await open();
    const from = row('Open Garden plan.pdf');
    // jsdom has no pointer events of its own.
    from.dispatchEvent(Object.assign(new Event('pointerdown', { bubbles: true }), { pointerType: 'touch' }));
    expect(drag(from, row('Open the folder Papers'))).toBe(false);
    from.dispatchEvent(Object.assign(new Event('pointerdown', { bubbles: true }), { pointerType: 'mouse' }));
    expect(drag(from, row('Open the folder Papers'))).toBe(true);
  });

  it('files of others can’t be dragged, and a small picture isn’t taken for a new file', async () => {
    await open('?groupId=812');
    expect(row('Open Tide times.txt')).not.toHaveAttribute('draggable', 'true');
    expect(row('Open Harbour at dusk.jpg')).toHaveAttribute('draggable', 'true');
    for (const picture of document.querySelectorAll('li img')) expect(picture).toHaveAttribute('draggable', 'false');
  });
});

describe('pinned files', () => {
  it('stand above the others, and can be taken off again', async () => {
    const user = await open();
    const menu = async (name: string, item: string) => {
      await user.click(screen.getByRole('button', { name: `More about ${name}` }));
      await user.click(await screen.findByRole('menuitem', { name: item }));
    };
    await menu('Reading list.md', 'Pin to the top');
    expect(within(screen.getByRole('region', { name: 'Pinned' })).getByRole('button', { name: 'Open Reading list.md' })).toBeVisible();
    expect(screen.getByText('1 change is only on this device')).toBeVisible();
    await menu('Reading list.md', 'Unpin');
    expect(screen.queryByRole('region', { name: 'Pinned' })).toBeNull();
    expect(file('Reading list.md')).toBeVisible();
  });
});

describe('F44: small windows', () => {
  it('a phone has the places at the bottom and everything new behind one button', async () => {
    setWidth(360);
    const user = await open();
    await user.click(screen.getByRole('button', { name: 'Groups' }));
    await user.click(await screen.findByRole('button', { name: /Harbour walk/ }));
    expect(await screen.findByRole('button', { name: 'Open Tide times.txt' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Add files' }));
    expect(await screen.findByRole('button', { name: 'New folder' })).toBeVisible();
  });

  it('Hub’s small window leads to every place from the title', async () => {
    setWidth(600);
    const user = await open('?groupId=812');
    await user.click(screen.getByRole('button', { name: /Harbour walk/ }));
    await user.click(within(await screen.findByRole('dialog', { name: 'Places' })).getByRole('button', { name: 'My files' }));
    expect(await screen.findByRole('button', { name: 'Open Garden plan.pdf' })).toBeVisible();
  });
});

describe('the version', () => {
  const row = { name: `Version ${VERSION}, What’s new` };

  it('stands below the places on the left, and a tap says what each one brought', async () => {
    const user = await open();
    await user.click(within(screen.getByRole('navigation', { name: 'Places' })).getByRole('button', row));
    const dialog = await screen.findByRole('dialog', { name: 'What’s new' });
    expect(within(dialog).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(VERSIONS.map((v) => `Version ${v.version}`));
    expect(within(dialog).getAllByText('December 30, 2026').length).toBeGreaterThan(0);
    expect(within(dialog).getByText('One tap changes between tiles and a list').tagName).toBe('LI');
    await user.click(within(dialog).getByRole('button', { name: 'Close' }));
    await dialogGone();
  });

  it.each([600, 360])('is below the other places in a window of %i, too', async (width) => {
    setWidth(width);
    const user = await open();
    await user.click(screen.getByRole('button', { name: /^My files.*Places$/ }));
    await user.click(within(await screen.findByRole('dialog', { name: 'Places' })).getByRole('button', row));
    expect(await screen.findByRole('dialog', { name: 'What’s new' })).toBeVisible();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Places' })).toBeNull());
  });
});

describe('F43: Hub’s colours', () => {
  it('change at once when Hub changes them', async () => {
    await open();
    expect(document.documentElement.dataset.theme).toBe('dark');
    act(() => void window.dispatchEvent(new MessageEvent('message', { data: { action: 'THEME_CHANGED', theme: 'light' } })));
    expect(document.documentElement.dataset.theme).toBe('light');
  });
});
