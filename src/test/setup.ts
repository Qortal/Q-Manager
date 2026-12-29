/** What a browser has and jsdom doesn't, and a fresh app for every test. Nothing here reaches a node or a Hub. */
import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterEach, beforeEach, vi } from 'vitest';
import { memoryDevice, setDevice } from '../device/device';
import { forgetMode } from '../hub-theme/mode';
import { setSource } from '../source/current';
import { library } from '../state/library';
import { queue } from '../state/queue';
import { clearToasts } from '../state/toasts';
import { view } from '../state/view';
import { forgetLanguage } from '../text/language';

// On a busy computer a window takes longer than a second to come up.
configure({ asyncUtilTimeout: 5000 });

let width = 1280;
const lists = new Set<{ query: string; listeners: Set<(e: { matches: boolean }) => void> }>();

/** `(max-width:599.95px), ((pointer: coarse) and (max-height: 500px))` for a window with a mouse. */
const matches = (query: string): boolean =>
  query.split(',').some((part) => {
    const max = /max-width:\s*([\d.]+)px/.exec(part);
    const min = /min-width:\s*([\d.]+)px/.exec(part);
    if (/pointer: coarse|max-height|reduced-motion|hover: none/.test(part)) return false;
    return (!max || width <= Number(max[1])) && (!min || width >= Number(min[1]));
  });

/** The window's width: 1280 a tab, 600 Hub's small window, 360 a phone. */
export function setWidth(px: number): void {
  width = px;
  for (const l of lists) l.listeners.forEach((fn) => fn({ matches: matches(l.query) }));
}

Object.defineProperty(window, 'matchMedia', {
  configurable: true,
  value: (query: string) => {
    const list = { query, listeners: new Set<(e: { matches: boolean }) => void>() };
    lists.add(list);
    return {
      media: query,
      get matches() {
        return matches(query);
      },
      addEventListener: (_: string, fn: (e: { matches: boolean }) => void) => list.listeners.add(fn),
      removeEventListener: (_: string, fn: (e: { matches: boolean }) => void) => list.listeners.delete(fn),
      addListener: (fn: (e: { matches: boolean }) => void) => list.listeners.add(fn),
      removeListener: (fn: (e: { matches: boolean }) => void) => list.listeners.delete(fn),
    };
  },
});

let count = 0;
Object.assign(URL, { createObjectURL: () => `blob:test/${++count}`, revokeObjectURL: () => undefined });
// As in the newest browsers: scrolling returns a promise, so an effect must not return it.
window.scrollTo = (() => Promise.resolve()) as unknown as typeof window.scrollTo;
Object.assign(globalThis, {
  fetch: vi.fn(() => {
    throw new Error('A test must not reach a node');
  }),
});

beforeEach(() => {
  setWidth(1280);
  localStorage.clear();
  sessionStorage.clear();
  forgetMode();
  forgetLanguage();
  setSource(null);
  setDevice(memoryDevice());
  [library, view, queue].forEach((store) => store.reset());
  clearToasts();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
