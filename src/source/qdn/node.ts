import { Problem } from '../source';

const LIMIT_MS = 20_000;

/** Lets only so many run at once. The others wait; with `newest`, the last one to come goes next. */
export function queueOf(atOnce: number, newest = false): <T>(run: () => Promise<T>) => Promise<T> {
  let running = 0;
  const waiting: (() => void)[] = [];
  return async (run) => {
    // Whoever is woken takes over a place that stays counted, so nobody slips in between.
    if (running >= atOnce) await new Promise<void>((go) => waiting.push(go));
    else running += 1;
    try {
      return await run();
    } finally {
      const next = newest ? waiting.pop() : waiting.shift();
      if (next) next();
      else running -= 1;
    }
  };
}

/** A browser opens six connections to one address. One stays free for the file somebody wants to see. */
const inTurn = queueOf(5);

/** The answer of the node when it isn't "fine": 404 is an answer, no connection is a Problem. */
export class NodeAnswer extends Error {
  constructor(readonly status: number) {
    super(`node answered ${status}`);
  }
}

const query = (values: Record<string, string | number | boolean | readonly string[]>): string =>
  Object.entries(values)
    .flatMap(([key, value]) => (Array.isArray(value) ? value : [value]).map((v) => `${key}=${encodeURIComponent(String(v))}`))
    .join('&');

/** An address on the node. Every part is written so that names with spaces, slashes or # arrive whole. */
export const address = (parts: readonly (string | number)[], values: Parameters<typeof query>[0] = {}): string => {
  const asked = query(values);
  return `/${parts.map((p) => encodeURIComponent(p)).join('/')}${asked ? `?${asked}` : ''}`;
};

interface Limits {
  signal?: AbortSignal;
  ms?: number;
  headers?: Record<string, string>;
}

/**
 * One request; `read` takes its answer apart. Both together are stopped after `ms` or by `signal`. No
 * connection, no time left, an answer without sense or a node in trouble: Problem('node').
 */
export async function fromNode<T>(url: string, read: (answer: Response) => T | Promise<T>, { signal, ms = LIMIT_MS, headers }: Limits = {}): Promise<T> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), ms);
  const pass = () => stop.abort();
  signal?.addEventListener('abort', pass);
  try {
    signal?.throwIfAborted();
    const answer = await fetch(url, { signal: stop.signal, headers });
    if (answer.status >= 500) throw new Problem('node');
    if (!answer.ok) throw new NodeAnswer(answer.status);
    return await read(answer);
  } catch (e) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    if (e instanceof Problem || e instanceof NodeAnswer) throw e;
    throw new Problem('node');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', pass);
  }
}

/** Asks the node for facts, a few at a time so that a small node isn't overrun. */
export const askNode = (url: string, limits: Limits = {}): Promise<unknown> => inTurn(() => fromNode(url, (answer) => answer.json() as Promise<unknown>, limits));
