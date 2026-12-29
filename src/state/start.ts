import { inHub } from '../qortal/hub';
import { setSource } from '../source/current';
import { qdnSource } from '../source/qdn';
import { load, loadAccount } from './library';
import { startPlace, view } from './view';

/**
 * Begins at the place the address names, with the files on QDN. Without a Hub there are none: then
 * made-up files stand in, and `?made-up=names|mine|group|some|nothing|slow` shows how it looks when
 * something is wrong.
 */
export async function start(search: string): Promise<void> {
  const wish = new URLSearchParams(search).get('made-up');
  if (inHub() && wish === null) setSource(qdnSource());
  else {
    const { madeUpSource } = await import('../source/madeUp');
    setSource(madeUpSource({ broken: wish ?? '', pause: wish === 'slow' ? 12 : 1 }));
  }
  const place = startPlace(search);
  view.set({ place });
  void loadAccount();
  void load(place);
}
