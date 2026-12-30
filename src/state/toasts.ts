import { useSyncExternalStore } from 'react';

export interface Toast {
  id: number;
  message: string;
  kind: 'info' | 'success' | 'error';
  /** when it came up */
  since: number;
  action?: { label: string; run: () => void };
}

const KEEP = 5;
let toasts: Toast[] = [];
let nextId = 1;
const timers = new Map<number, ReturnType<typeof setTimeout>>();
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

/** Empties the list (tests). */
export function clearToasts(): void {
  timers.forEach((t) => clearTimeout(t));
  timers.clear();
  toasts = [];
  nextId = 1;
}

function arm(id: number, ms: number): void {
  clearTimeout(timers.get(id));
  timers.delete(id);
  if (ms > 0) timers.set(id, setTimeout(() => dismissToast(id), ms));
}

/**
 * Shows a short message above the bottom bar. `ms` 0 keeps it until dismissed; default 4 s,
 * 7 s for errors, 8 s with an action. The same message already showing just restarts its timer.
 */
export function toast(message: string, opts: { kind?: Toast['kind']; action?: Toast['action']; ms?: number } = {}): number {
  const kind = opts.kind ?? 'info';
  const ms = opts.ms ?? (opts.action ? 8000 : kind === 'error' ? 7000 : 4000);
  const same = !opts.action ? toasts.find((t) => t.message === message && t.kind === kind && !t.action) : undefined;
  const id = same ? same.id : nextId++;
  if (!same) {
    const next: Toast = { id, message, kind, since: Date.now() };
    if (opts.action) next.action = opts.action;
    const all = [...toasts, next];
    for (const old of all.slice(0, Math.max(0, all.length - KEEP))) {
      clearTimeout(timers.get(old.id));
      timers.delete(old.id);
    }
    toasts = all.slice(-KEEP);
    emit();
  }
  arm(id, ms);
  return id;
}

export function dismissToast(id: number): void {
  clearTimeout(timers.get(id));
  timers.delete(id);
  if (!toasts.some((t) => t.id === id)) return;
  toasts = toasts.filter((t) => t.id !== id);
  emit();
}

/** Takes away what is only good news and has been there long enough to be read at a glance. */
export function dismissSeen(): void {
  for (const t of toasts) if (t.kind !== 'error' && !t.action && Date.now() - t.since > 900) dismissToast(t.id);
}

function subscribe(cb: () => void): () => void {
  subs.add(cb);
  return () => {
    subs.delete(cb);
  };
}

const snapshot = () => toasts;

/** The toasts showing now, outside React (tests). */
export const currentToasts = snapshot;

export function useToasts(): Toast[] {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
