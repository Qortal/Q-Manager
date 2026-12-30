import { useCallback, useEffect, useRef, useState } from 'react';

export type TaskState<T> = { status: 'loading' } | { status: 'ready'; value: T } | { status: 'error'; error: unknown };

const LOADING = { status: 'loading' } as const;

/**
 * Runs `run` for each `key` (a Blob, a path…) and on retry; a newer key or unmount aborts the
 * old run, whose result is then dropped. The state is derived from the key, so a new key reads
 * as loading at once, with no stale value in between.
 */
export function useTask<T>(key: unknown, run: (signal: AbortSignal) => Promise<T>): [TaskState<T>, () => void] {
  const runRef = useRef(run);
  useEffect(() => {
    runRef.current = run;
  });
  const [attempt, setAttempt] = useState(0);
  const [done, setDone] = useState<{ key: unknown; attempt: number; state: TaskState<T> } | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    runRef.current(ctrl.signal).then(
      (value) => {
        if (!ctrl.signal.aborted) setDone({ key, attempt, state: { status: 'ready', value } });
      },
      (error: unknown) => {
        if (!ctrl.signal.aborted) setDone({ key, attempt, state: { status: 'error', error } });
      },
    );
    return () => ctrl.abort();
  }, [key, attempt]);

  const retry = useCallback(() => setAttempt((a) => a + 1), []);
  const state: TaskState<T> = done && done.key === key && done.attempt === attempt ? done.state : LOADING;
  return [state, retry];
}
