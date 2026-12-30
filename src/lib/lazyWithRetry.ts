import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

/**
 * After a republish, open tabs ask for old chunk names and Core answers index.html (200) or
 * 503, so import() fails: retry once, then reload once (guarded), then let the
 * error boundary show Reload.
 */
const LOAD_ERROR =
  /dynamically imported module|Importing a module script failed|error loading dynamically imported|Unable to preload CSS|Loading (CSS )?chunk|Unexpected token '<'/i;

export function isLoadError(e: unknown): boolean {
  return LOAD_ERROR.test(e instanceof Error ? e.message : String(e ?? ''));
}

const RELOAD_KEY = 'q-manager-2-reload';

/** Whether a reload would lose something: files that are on their way, or were just picked. */
let wouldLose = (): boolean => false;

/** How many parts are being loaded right now that nobody asked for. */
let unasked = 0;

/** Loads a part of the app nobody asked for, like the one for small pictures. The page isn't reloaded when it is missing. */
export async function quietly<T>(load: () => Promise<T>): Promise<T> {
  unasked++;
  try {
    return await load();
  } finally {
    unasked--;
  }
}

/** Reloads the page unless it already did in the last minute, something would be lost, or nobody asked for the part. true when a reload started. */
export function reloadOnce(): boolean {
  if (unasked || wouldLose()) return false;
  try {
    const last = Number(sessionStorage.getItem(RELOAD_KEY) ?? 0);
    if (Date.now() - last < 60_000) return false;
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  } catch {
    return false;
  }
  location.reload();
  return true;
}

export function lazyWithRetry<P extends object>(load: () => Promise<{ default: ComponentType<P> }>): LazyExoticComponent<ComponentType<P>> {
  return lazy(async () => {
    try {
      return await load();
    } catch (e) {
      if (!isLoadError(e)) throw e;
      await new Promise((r) => setTimeout(r, 2000));
      try {
        return await load();
      } catch (again) {
        if (isLoadError(again) && reloadOnce()) return new Promise<never>(() => {});
        throw again;
      }
    }
  });
}

/** Vite's own preload failures (CSS and modulepreload of lazy chunks): reload once. */
export function installPreloadErrorReload(busy: () => boolean): () => void {
  wouldLose = busy;
  const onError = (e: Event) => {
    if (reloadOnce()) e.preventDefault();
  };
  window.addEventListener('vite:preloadError', onError);
  return () => window.removeEventListener('vite:preloadError', onError);
}
