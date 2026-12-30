import { words } from '../../device/words';
import { quietly } from '../../lib/lazyWithRetry';
import { loadPdfEngine, openPdf } from './loadPdf';

/** A page that isn't drawn after this long is given up. */
const GIVE_UP_MS = 10_000;

/** What is being drawn right now. When it is still there at the next start, the app stood still over it. */
const drawing = words('q-manager-2-drawing');
const stuck: ReadonlySet<string> = new Set(drawing.all());

/** Says which file it is without saying where it is from: its size, and a sum of its end, where a PDF has its table of contents. */
async function markOf(blob: Blob): Promise<string> {
  let sum = 0;
  for (const byte of new Uint8Array(await blob.slice(-64 * 1024).arrayBuffer())) sum = (Math.imul(sum, 31) + byte) | 0;
  return `${blob.size} ${sum}`;
}

/** Between two pages the app gets its turn. */
const rest = (): Promise<void> => new Promise((go) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(() => go(), { timeout: 1000 }) : setTimeout(go, 60)));

let before: Promise<unknown> = Promise.resolve();

/**
 * The upper part of a PDF's first page, for a tile: as wide as asked, in its shape of 4 to 3. One after another, and how
 * long it took. No canvas: it took too long. A file the app stood still over isn't tried again, or it would hold up
 * everything each time it comes into view, unless it was `opened` by somebody.
 */
export function firstPage(blob: Blob, width: number, opened = false): Promise<{ canvas: HTMLCanvasElement | null; ms: number }> {
  const run = before.then(async () => {
    const mark = await markOf(blob);
    if (stuck.has(mark) && !opened) throw new Error('stood still');
    await quietly(loadPdfEngine);
    await rest();
    const began = performance.now();
    const end = new AbortController();
    const timer = setTimeout(() => end.abort(), GIVE_UP_MS);
    // An app that is closed in the middle of it still gets to take its note back, one that stands still doesn't.
    const done = () => drawing.drop([mark]);
    window.addEventListener('pagehide', done);
    drawing.add(mark);
    try {
      const { doc } = await openPdf(blob, end.signal, true);
      const page = await doc.getPage(1);
      const viewport = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width });
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = Math.max(1, Math.round(Math.min(viewport.height, width * 0.75)));
      const task = page.render({ canvas, viewport });
      end.signal.addEventListener('abort', () => task.cancel(), { once: true });
      await task.promise;
      return { canvas, ms: performance.now() - began };
    } catch (e) {
      if (!end.signal.aborted) throw e;
      return { canvas: null, ms: performance.now() - began };
    } finally {
      done();
      window.removeEventListener('pagehide', done);
      clearTimeout(timer);
      end.abort();
    }
  });
  before = run.catch(() => undefined);
  return run;
}
