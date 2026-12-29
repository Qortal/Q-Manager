import { useSyncExternalStore } from 'react';

export interface Store<T> {
  get: () => T;
  set: (change: Partial<T> | ((state: T) => Partial<T>)) => void;
  /** Back to how it began (tests, another source). */
  reset: () => void;
  /** Calls `fn` after every change. Gives back what ends it. */
  watch: (fn: () => void) => () => void;
  /** The part of the state a component shows; it draws again only when that part changes. */
  use: <R>(pick: (state: T) => R) => R;
}

export function createStore<T extends object>(first: T): Store<T> {
  let state = first;
  const watchers = new Set<() => void>();
  const watch = (fn: () => void) => {
    watchers.add(fn);
    return () => {
      watchers.delete(fn);
    };
  };
  const put = (next: T) => {
    state = next;
    watchers.forEach((fn) => fn());
  };
  return {
    get: () => state,
    set: (change) => put({ ...state, ...(typeof change === 'function' ? change(state) : change) }),
    reset: () => put(first),
    watch,
    use: (pick) =>
      useSyncExternalStore(
        watch,
        () => pick(state),
        () => pick(state),
      ),
  };
}
