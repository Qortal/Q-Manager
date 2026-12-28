#!/usr/bin/env node
/**
 * Copies the pdf.js files the PDF viewer fetches at run time into public/pdfjs/, so they always
 * match the installed pdfjs-dist. Run before `vite` and `vite build` ("predev" / "prebuild").
 *
 * Shipped: the JBIG2 / JPEG 2000 / ICC decoders as WebAssembly
 * (scanned PDFs need them; WASM is allowed on the main thread, where our pdf.js "worker" runs)
 * and the CMYK ICC profile. Skipped: the *_nowasm_fallback.js decoders, the quickjs scripting
 * engine, standard_fonts (~550 KB zipped) and cmaps (~1 MB zipped).
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkgDir = join(root, 'node_modules', 'pdfjs-dist');
const outDir = join(root, 'public', 'pdfjs');

const WASM = ['jbig2.wasm', 'openjpeg.wasm', 'qcms_bg.wasm'];
const WASM_LICENCES = ['LICENSE_JBIG2', 'LICENSE_OPENJPEG', 'LICENSE_PDFJS_JBIG2', 'LICENSE_PDFJS_OPENJPEG', 'LICENSE_PDFJS_QCMS', 'LICENSE_QCMS'];

function fail(message) {
  console.error(`copy-pdfjs-assets: ${message}`);
  process.exit(1);
}

if (!existsSync(pkgDir)) fail('node_modules/pdfjs-dist is missing. Run npm install first.');
const { version } = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8'));

// Start clean so files dropped by a pdfjs-dist update don't linger in the zip.
rmSync(outDir, { recursive: true, force: true });
mkdirSync(join(outDir, 'wasm'), { recursive: true });
mkdirSync(join(outDir, 'iccs'), { recursive: true });

let bytes = 0;
const copy = (from, to) => {
  if (!existsSync(from)) fail(`${from} not found in pdfjs-dist ${version}`);
  copyFileSync(from, to);
  bytes += statSync(to).size;
};

for (const f of [...WASM, ...WASM_LICENCES]) copy(join(pkgDir, 'wasm', f), join(outDir, 'wasm', f));
for (const f of readdirSync(join(pkgDir, 'iccs'))) copy(join(pkgDir, 'iccs', f), join(outDir, 'iccs', f));
copy(join(pkgDir, 'LICENSE'), join(outDir, 'LICENSE'));

console.log(`copy-pdfjs-assets: pdfjs-dist ${version} → public/pdfjs (${(bytes / 1024).toFixed(0)} KiB)`);
