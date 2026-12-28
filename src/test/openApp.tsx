import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect } from 'vitest';
import App from '../App';
import { setSource } from '../source/current';
import { madeUpSource } from '../source/madeUp';
import type { Source } from '../source/source';
import { load, loadAccount } from '../state/library';
import { startPlace, view } from '../state/view';

export type User = ReturnType<typeof userEvent.setup>;

/** The app as Hub opens it, without the made-up waiting. `change` replaces parts of the source, `broken` is a made-up trouble. */
export async function open(search = '', change: Partial<Source> = {}, broken = ''): Promise<User> {
  setSource({ ...madeUpSource({ pause: 0, broken }), ...change });
  const place = startPlace(search);
  view.set({ place });
  // jsdom knows no hovering: the tick boxes a mouse would bring up can be clicked all the same.
  const user = userEvent.setup({ pointerEventsCheck: 0 });
  render(<App />);
  await act(async () => {
    await Promise.all([loadAccount(), load(place)]);
  });
  return user;
}

export const file = (name: string): HTMLElement | null => screen.queryByRole('button', { name: `Open ${name}` });

export async function add(user: User, files: File[]): Promise<HTMLElement> {
  await user.upload(screen.getByTestId('pick'), files);
  return screen.findByRole('dialog');
}

export const dialogGone = (): Promise<void> => waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
