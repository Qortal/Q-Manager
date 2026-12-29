import { pathTo } from '../files/order';
import { askHub, fromHub } from '../qortal/hub';
import { library, samePlace, shelfOf, type Place } from '../state/library';
import { clearSelection, enter, go, view } from '../state/view';
import { NARROW_MEDIA } from './frame';
import { inGo } from './go';

const escape = (el: Element): void => void el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));

/** The menu, sheet or window on top. What lies below it is hidden from screen readers, and so is one that is just closing. */
const onTop = (): Element | undefined => [...document.querySelectorAll('.MuiModal-root:not([aria-hidden="true"])')].pop();

/** One step back: what is open closes, then a folder up, then to where the app began. False when there is nothing left. */
export function stepBack(start: Place): boolean {
  if (document.fullscreenElement) {
    void document.exitFullscreen();
    return true;
  }
  const open = onTop();
  if (open) {
    // The same as Escape. A window that must not close right now stays open, and the app with it.
    escape(open);
    return true;
  }
  const { place, folder, selected, filter } = view.get();
  if (selected.size) {
    clearSelection();
    return true;
  }
  const narrow = window.matchMedia(NARROW_MEDIA).matches;
  // Where there is little room, the search stands in place of the title until it is closed.
  const search = document.querySelector('[role=search] input');
  if (search && (narrow || filter.text)) {
    escape(search);
    return true;
  }
  if (folder) {
    const path = pathTo(shelfOf(library.get(), place).list?.folders ?? [], folder);
    enter(path[path.length - 2]?.id ?? null);
    return true;
  }
  if (samePlace(place, start)) return false;
  go(place.at === 'group' && narrow ? { at: 'groups' } : start);
  return true;
}

/**
 * Android's Back leads out of the app, whatever is open in it. When an app says that it listens, GO asks it first and
 * waits 0.4 seconds for the answer.
 */
export function listenForBack(start: Place): () => void {
  if (!inGo()) return () => undefined;
  const hear = (e: MessageEvent): void => {
    const asks = e.data as { action?: unknown; requestId?: unknown } | null;
    if (asks?.action !== 'ANDROID_BACK' || !fromHub(e.source)) return;
    window.parent.postMessage({ action: 'ANDROID_BACK_RESULT', requestedHandler: 'UI', requestId: asks.requestId, consumed: stepBack(start) }, '*');
  };
  window.addEventListener('message', hear);
  // A GO that doesn't know this says so, and Back stays as it is there.
  askHub({ action: 'SET_BACK_HANDLER', enabled: true }).catch(() => undefined);
  return () => window.removeEventListener('message', hear);
}
