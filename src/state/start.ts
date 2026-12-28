import { setSource } from '../source/current';
import { madeUpSource } from '../source/madeUp';
import { load, loadAccount } from './library';
import { startPlace, view } from './view';

/** Begins at the place the address names. `?made-up=names|mine|group|some|nothing|slow` shows how it looks when something is wrong. */
export function start(search: string): void {
  const wish = new URLSearchParams(search).get('made-up') ?? '';
  setSource(madeUpSource({ broken: wish, pause: wish === 'slow' ? 12 : 1 }));
  const place = startPlace(search);
  view.set({ place });
  void loadAccount();
  void load(place);
}
