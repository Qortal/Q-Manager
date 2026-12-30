import { useCallback, useEffect, useState } from 'react';
import { useMediaQuery } from '@mui/material';

export const APP_HEIGHT_VAR = '--qm-height';
export const FRAMED_CLASS = 'qm-framed';

export function isFramed(win: Window = window): boolean {
  try {
    return win.parent !== win;
  } catch {
    return true;
  }
}

/**
 * The height the app really has. In Hub/GO's frame that is the frame, and the smaller of
 * innerHeight and the visual viewport (some Android WebViews shrink only the latter for the
 * keyboard). A top-level page uses 100dvh.
 */
export function appHeight(win: Window = window): string {
  if (!isFramed(win)) return '100dvh';
  const inner = win.innerHeight > 0 ? Math.round(win.innerHeight) : 0;
  const vv = win.visualViewport && win.visualViewport.height > 0 ? Math.round(win.visualViewport.height) : 0;
  const h = inner && vv ? Math.min(inner, vv) : inner || vv;
  return h ? `${h}px` : '100%';
}

/** Keeps `--qm-height` and the `qm-framed` class current. Returns the unsubscribe. */
export function watchFrameHeight(): () => void {
  const root = document.documentElement;
  const apply = () => {
    root.classList.toggle(FRAMED_CLASS, isFramed());
    root.style.setProperty(APP_HEIGHT_VAR, appHeight());
  };
  apply();
  const vv = window.visualViewport;
  window.addEventListener('resize', apply);
  vv?.addEventListener('resize', apply);
  vv?.addEventListener('scroll', apply);
  return () => {
    window.removeEventListener('resize', apply);
    vv?.removeEventListener('resize', apply);
    vv?.removeEventListener('scroll', apply);
  };
}

/** Touch screens shorter than 500 px: phones in landscape (Hub's frame is ~266 px tall there). */
export const LANDSCAPE_PHONE_MEDIA = '(pointer: coarse) and (max-height: 500px)';

/**
 * Phone layout below 600 px wide whatever the device, plus phones in landscape. Styled code
 * uses the same query: `[`@media ${PHONE_MEDIA}`]: {…}`.
 */
export const PHONE_MEDIA = `(max-width:599.95px), (${LANDSCAPE_PHONE_MEDIA})`;

export const NARROW_MEDIA = '(max-width:899.95px)';

export function usePhoneLayout(): boolean {
  return useMediaQuery(`@media ${PHONE_MEDIA}`);
}

/** Up to here file tiles are small. Above it, four large ones fit beside the list of places, so nothing jumps while somebody drags the panel wider. */
export const SMALL_TILES_MEDIA = '(max-width:1019.95px)';
export const useSmallTiles = (): boolean => useMediaQuery(SMALL_TILES_MEDIA);

/** Two or three folders next to each other are as narrow as they get. */
export const useTightLayout = (): boolean => useMediaQuery('(max-width: 699.95px)');

/** Below 900 px there is no room for the list of places at the side. */
export function useNarrowLayout(): boolean {
  return useMediaQuery(NARROW_MEDIA);
}

/** Things can be dragged, but not on a phone: there a finger scrolls, and one that stays chooses. */
export function useMouse(): boolean {
  return !useMediaQuery('(pointer: coarse)');
}

export interface VisualViewportSize {
  /** visible height; shrinks when the on-screen keyboard opens */
  height: number;
  offsetTop: number;
}

function readViewport(): VisualViewportSize {
  if (typeof window === 'undefined') return { height: 0, offsetTop: 0 };
  const vv = window.visualViewport;
  return { height: Math.round(vv?.height ?? window.innerHeight), offsetTop: Math.round(vv?.offsetTop ?? 0) };
}

/** Tracks the visual viewport (listeners only while `enabled`), so phone dialogs stay above the keyboard. */
export function useVisualViewport(enabled: boolean): VisualViewportSize {
  const [size, setSize] = useState<VisualViewportSize>(readViewport);
  useEffect(() => {
    if (!enabled) return;
    const vv = window.visualViewport;
    const update = () =>
      setSize((prev) => {
        const next = readViewport();
        return prev.height === next.height && prev.offsetTop === next.offsetTop ? prev : next;
      });
    update();
    vv?.addEventListener('resize', update);
    vv?.addEventListener('scroll', update);
    window.addEventListener('resize', update);
    return () => {
      vv?.removeEventListener('resize', update);
      vv?.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [enabled]);
  return size;
}

/** Keeps a CSS variable at the height of the element, for what has to stay clear of it. */
export function useHeightVar(name: string) {
  return useCallback(
    (el: HTMLElement | null) => {
      if (!el) return;
      const root = document.documentElement;
      const measure = () => root.style.setProperty(name, `${Math.ceil(el.getBoundingClientRect().height)}px`);
      measure();
      const watcher = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
      watcher?.observe(el);
      return () => {
        watcher?.disconnect();
        root.style.removeProperty(name);
      };
    },
    [name],
  );
}

/**
 * As a ref: something that scrolls, with nothing in it to tab to, gets a place in the tab order, else
 * nobody could read on with the keyboard. Browsers do that themselves from Chromium 130 on, and Hub
 * 3.0.3 has an older one.
 */
export function scrollStop(el: HTMLElement | null) {
  if (!el) return;
  const look = () => {
    if (el.scrollHeight > el.clientHeight && !el.querySelector('a[href], button:enabled, input:enabled, [tabindex="0"]')) el.tabIndex = 0;
    else el.removeAttribute('tabindex');
  };
  look();
  const watcher = typeof ResizeObserver === 'function' ? new ResizeObserver(look) : null;
  [el, ...el.children].forEach((x) => watcher?.observe(x));
  return () => watcher?.disconnect();
}
