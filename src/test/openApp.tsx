import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect } from 'vitest';
import App from '../App';
import { setSource } from '../source/current';
import { madeUpSource } from '../source/madeUp';
import { qdnSource } from '../source/qdn';
import type { Source } from '../source/source';
import { load, loadAccount } from '../state/library';
import { startPlace, view } from '../state/view';
import { standIn, type StandIn } from './qdn';
import type { World } from './world';

export type User = ReturnType<typeof userEvent.setup>;

/** The app as Hub opens it, without the made-up waiting. `change` replaces parts of the source, `broken` is a made-up trouble. */
export async function open(search = '', change: Partial<Source> = {}, broken = ''): Promise<User> {
  setSource({ ...madeUpSource({ pause: 0, broken }), ...change });
  return begin(search);
}

/** The app on a stand-in QDN. With the world of an earlier one it is another device, or the same one later. */
export async function openOnQdn(world: Partial<World>, search = ''): Promise<StandIn & { user: User }> {
  const qdn = standIn(world);
  setSource(qdnSource());
  return { ...qdn, user: await begin(search) };
}

async function begin(search: string): Promise<User> {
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
