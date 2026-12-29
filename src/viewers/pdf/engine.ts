/**
 * pdf.js, legacy build (the modern one needs built-ins newer than Hub's Chromium 128 and GO's
 * WebView 124), with its worker code on the main thread: once `globalThis.pdfjsWorker` holds
 * the WorkerMessageHandler, pdf.js never creates a Worker or fetches pdf.worker.mjs, which
 * Hub fails to load. ~1.8 MB: only ever reached through import().
 */
import './older';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import { WorkerMessageHandler } from 'pdfjs-dist/legacy/build/pdf.worker.mjs';

const g = globalThis as unknown as { pdfjsWorker?: { WorkerMessageHandler?: unknown } };
if (!g.pdfjsWorker?.WorkerMessageHandler) g.pdfjsWorker = { WorkerMessageHandler };

export { pdfjsLib };
