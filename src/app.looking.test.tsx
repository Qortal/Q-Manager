import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Problem } from './source/source';
import { view } from './state/view';
import { dialogGone, file, open } from './test/openApp';
import { setWidth } from './test/setup';

describe('opening', () => {
  it('F36: one click shows the picture, and the arrows lead to the next file', async () => {
    const user = await open();
    await user.click(screen.getByRole('button', { name: 'Open Harbour at dusk.jpg' }));
    const viewer = await screen.findByRole('dialog', { name: 'Harbour at dusk.jpg' });
    expect(await within(viewer).findByAltText('Harbour at dusk.jpg')).toBeInTheDocument();
    await user.keyboard('{ArrowRight}');
    expect(await screen.findByRole('dialog', { name: 'Garden plan.pdf' })).toBeVisible();
    await user.keyboard('{ArrowLeft}');
    await user.click(within(await screen.findByRole('dialog', { name: 'Harbour at dusk.jpg' })).getByRole('button', { name: 'Close' }));
    await dialogGone();
  });

  it('F29 F30: text in any script, and Markdown as a page', async () => {
    const user = await open('', { content: async (f) => new Blob([f.name.endsWith('.md') ? '# Список\n\nПривет, море' : '{"a": [1, 2]}'], { type: f.type }) });
    await user.click(screen.getByRole('button', { name: 'Open Reading list.md' }));
    expect(await screen.findByRole('heading', { name: 'Список' })).toBeVisible();
    expect(screen.getByText('Привет, море')).toBeVisible();
  });

  it('F31: a file that can’t be had right now says why and can be tried again', async () => {
    let tries = 0;
    const user = await open('', { content: async (f) => (tries++ ? new Blob(['# At last'], { type: f.type }) : Promise.reject(new Problem('waiting'))) });
    await user.click(screen.getByRole('button', { name: 'Open Reading list.md' }));
    expect(await screen.findByText('Nobody who has it could be reached. Try again later.')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'At last' })).toBeVisible();
  });

  it('F33: a zip is not shown, but can be saved', async () => {
    const user = await open();
    await user.click(screen.getByRole('button', { name: 'Open Old photos.zip' }));
    expect(await screen.findByText('This kind of file doesn’t open here')).toBeVisible();
    expect(screen.getAllByRole('button', { name: 'Save' }).length).toBeGreaterThan(0);
  });
});

describe('finding', () => {
  it('F47: search looks into the folders, kinds narrow it, and "Show all" brings everything back', async () => {
    const user = await open();
    expect(file('Fjord in the morning.jpg')).toBeNull();
    await user.type(screen.getByRole('textbox', { name: 'Search in My files' }), 'fjord');
    expect(file('Fjord in the morning.jpg')).toBeVisible();
    expect(file('Garden plan.pdf')).toBeNull();
    expect(screen.getByText(/Trips › Norway/)).toBeVisible();
    await user.type(screen.getByRole('textbox', { name: 'Search in My files' }), 'xyz');
    await user.click(await screen.findByRole('button', { name: 'Show all' }));
    expect(file('Garden plan.pdf')).toBeVisible();
    await user.click(screen.getByRole('button', { name: /^Sound/ }));
    expect(file('Morning tune.wav')).toBeVisible();
    expect(file('Garden plan.pdf')).toBeNull();
  });

  it('begins with tiles, shows a list after one tap, and knows that the next time', async () => {
    const atNextStart = async () => {
      vi.resetModules();
      return (await import('./state/view')).view.get().layout;
    };
    const user = await open();
    expect(await atNextStart()).toBe('tiles');
    await user.click(screen.getByRole('button', { name: 'Show as a list' }));
    expect(file('Harbour at dusk.jpg')).toHaveTextContent(/\d (KB|MB)/);
    expect(await atNextStart()).toBe('list');
    await user.click(screen.getByRole('button', { name: 'Show as tiles' }));
    expect(await atNextStart()).toBe('tiles');
  });

  it('a small tile has one thing below the name: who else it is from, or its day', async () => {
    // A lock or a globe comes first, in words for a screen reader.
    const below = (name: string) => file(name)?.textContent.replace(name, '').replace('Members only', '');
    setWidth(1280);
    await open('?groupId=812');
    expect(below('Tide times.txt')).toBe('Yesterday · Tomas Reyes');
    expect(below('Harbour at dusk.jpg')).toMatch(/^[A-Z][a-z]+ \d+ · You$/);
    cleanup();
    setWidth(390);
    await open('?groupId=812');
    expect(below('Tide times.txt')).toBe('Tomas Reyes');
    expect(below('Harbour at dusk.jpg')).toMatch(/^[A-Z][a-z]+ \d+$/);
    expect(screen.getByRole('button', { name: 'More about Tide times.txt' })).toBeVisible();
    expect(screen.getByRole('checkbox', { name: 'Select Tide times.txt' })).toBeInTheDocument();
  });

  it('what was found shows from its beginning, however far down one was', async () => {
    const user = await open();
    const scrollTo = vi.spyOn(window, 'scrollTo');
    await user.type(screen.getByRole('textbox', { name: 'Search in My files' }), 'f');
    expect(scrollTo).toHaveBeenCalledExactlyOnceWith(0, 0);
    await user.click(screen.getByRole('button', { name: /^Pictures/ }));
    expect(scrollTo).toHaveBeenCalledTimes(2);
    // A tick is no reason to jump.
    await user.click(screen.getAllByRole('checkbox')[0]);
    expect(scrollTo).toHaveBeenCalledTimes(2);
  });

  it('chooses from one file to another with Shift, all with Ctrl+A, and lets go with Escape', async () => {
    const user = await open();
    await user.click(screen.getByRole('checkbox', { name: 'Select Harbour at dusk.jpg' }));
    await user.keyboard('{Shift>}');
    await user.click(screen.getByRole('button', { name: 'Open Boat insurance.pdf' }));
    await user.keyboard('{/Shift}');
    expect(screen.getByText(/^4 selected/)).toBeVisible();
    fireEvent.keyDown(document.body, { key: 'a', ctrlKey: true });
    expect(screen.getByText(new RegExp(`^${view.get().selected.size} selected`))).toBeVisible();
    expect(view.get().selected.size).toBeGreaterThan(7);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(screen.queryByText(/selected/)).toBeNull();
  });
});
