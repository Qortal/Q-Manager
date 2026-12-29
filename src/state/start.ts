import { databaseDevice, setDevice } from '../device/device';
import { listenForBack } from '../hub/back';
import { inHub } from '../qortal/hub';
import { setSource } from '../source/current';
import { qdnSource } from '../source/qdn';
import { library, load, loadAccount } from './library';
import { watchBatches } from './queue';
import { startPlace, view } from './view';

/**
 * Begins at the place the address names, with the files on QDN. Without a Hub there are none: then
 * made-up files stand in, and `?made-up=names|mine|group|some|nothing|old|slow` shows how it looks
 * when something is wrong.
 */
export async function start(search: string): Promise<void> {
  const wish = new URLSearchParams(search).get('made-up');
  if (inHub() && wish === null) {
    setDevice(databaseDevice('q-manager-2'));
    setSource(qdnSource());
    // What was on its way when the app was closed belongs to an account: as soon as that is known, it is looked up.
    const stop = library.watch(() => {
      if (!library.get().account) return;
      stop();
      watchBatches();
    });
  } else {
    const { madeUpSource } = await import('../source/madeUp');
    setSource(madeUpSource({ broken: wish ?? '', pause: wish === 'slow' ? 12 : 1 }));
  }
  const place = startPlace(search);
  view.set({ place });
  listenForBack(place);
  void loadAccount();
  void load(place);
}
