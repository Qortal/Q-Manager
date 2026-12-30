import { loadPdfEngine, openPdf } from './loadPdf';

/** A page that isn't drawn after this long is given up. */
const GIVE_UP_MS = 10_000;

/** Between two pages the app gets its turn. */
const rest = (): Promise<void> => new Promise((go) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(() => go(), { timeout: 1000 }) : setTimeout(go, 60)));

let before: Promise<unknown> = Promise.resolve();

/** The upper part of a PDF's first page, for a tile: as wide as asked, in its shape of 4 to 3. One after another, and how long it took. */
export function firstPage(blob: Blob, width: number): Promise<{ canvas: HTMLCanvasElement; ms: number }> {
  const run = before.then(async () => {
    await loadPdfEngine();
    await rest();
    const began = performance.now();
    const end = new AbortController();
    const timer = setTimeout(() => end.abort(), GIVE_UP_MS);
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
    } finally {
      clearTimeout(timer);
      end.abort();
    }
  });
  before = run.catch(() => undefined);
  return run;
}
