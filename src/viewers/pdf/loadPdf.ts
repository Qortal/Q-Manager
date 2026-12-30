import type { PDFDocumentProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { isLoadError, reloadOnce } from '../../lib/lazyWithRetry';
import { t } from '../../text';
import { IMAGE_MAX_PIXELS } from '../limits';
import { hasHugePicture } from './pictures';

export interface OpenPdf {
  doc: PDFDocumentProxy;
  /** a picture was too large to be drawn, so something is missing on a page */
  incomplete: boolean;
}

type Engine = typeof import('./engine');

let engine: Promise<Engine> | null = null;

/** The pdf.js chunk, once; a stale chunk after an app update retries, then reloads once. */
export function loadPdfEngine(): Promise<Engine> {
  if (!engine) {
    engine = import('./engine')
      .catch(async (e: unknown) => {
        if (!isLoadError(e)) throw e;
        await new Promise((r) => setTimeout(r, 2000));
        try {
          return await import('./engine');
        } catch (again) {
          if (isLoadError(again) && reloadOnce()) return new Promise<never>(() => {});
          throw again;
        }
      })
      .catch((e: unknown) => {
        engine = null;
        throw e;
      });
  }
  return engine;
}

/** Start fetching pdf.js while the file itself is still on its way. */
export function prefetchPdfEngine(): void {
  void loadPdfEngine().catch(() => undefined);
}

/** Where scripts/copy-pdfjs-assets.mjs put pdf.js's decoders, beside index.html. */
const pdfAssetUrl = (dir: 'wasm' | 'iccs'): string => new URL(`./pdfjs/${dir}/`, document.baseURI).href;

export class PdfOpenError extends Error {
  constructor(
    message: string,
    readonly reason: 'password' | 'invalid' | 'timeout' | 'other',
  ) {
    super(message);
  }
}

const OPEN_TIMEOUT_MS = 240_000;

function openError(e: unknown): PdfOpenError {
  const name = e && typeof e === 'object' && 'name' in e ? String((e as { name: unknown }).name) : '';
  if (name === 'PasswordException') return new PdfOpenError(t('pdfPassword'), 'password');
  if (name === 'InvalidPDFException') return new PdfOpenError(t('pdfBroken'), 'invalid');
  return new PdfOpenError(e instanceof Error && e.message ? e.message : t('pdfNotOpened'), 'other');
}

/**
 * Parses a PDF. The loading task (and with it the document) is destroyed when `signal` aborts,
 * which the viewer does on unmount and when the file changes. With `limitPictures` (someone else's
 * file) pdf.js leaves out a picture past IMAGE_MAX_PIXELS and draws the rest of the page; your own
 * large scans draw in full.
 */
export async function openPdf(blob: Blob, signal: AbortSignal, limitPictures = false): Promise<OpenPdf> {
  const { pdfjsLib } = await loadPdfEngine();
  if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
  // A fresh copy from the Blob: pdf.js may detach (transfer) it, and nothing else holds it.
  const data = new Uint8Array(await blob.arrayBuffer());
  if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
  const incomplete = limitPictures && hasHugePicture(data, IMAGE_MAX_PIXELS);
  const task = pdfjsLib.getDocument({
    data,
    // Only errors: that it works without a worker of its own is on purpose (engine.ts).
    verbosity: 0,
    wasmUrl: pdfAssetUrl('wasm'),
    iccUrl: pdfAssetUrl('iccs'),
    useWorkerFetch: false,
    isOffscreenCanvasSupported: false,
    disableStream: true,
    disableAutoFetch: true,
    stopAtErrors: false,
    // -1 is pdf.js's own "no limit"
    maxImageSize: limitPictures ? IMAGE_MAX_PIXELS : -1,
  });
  const destroy = () => void task.destroy().catch(() => undefined);
  signal.addEventListener('abort', destroy, { once: true });
  let timer = 0;
  try {
    const doc = await Promise.race([
      task.promise,
      new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => reject(new PdfOpenError(t('pdfTooLong'), 'timeout')), OPEN_TIMEOUT_MS);
      }),
    ]);
    return { doc, incomplete };
  } catch (e) {
    destroy();
    throw e instanceof PdfOpenError ? e : openError(e);
  } finally {
    window.clearTimeout(timer);
  }
}
