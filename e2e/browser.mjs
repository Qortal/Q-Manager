/** What the checks in a real browser share: a server that answers like Core, a Hub, and a browser. */
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron, chromium } from 'playwright-core';
import { answerHub, answerNode } from '../src/test/world.ts';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const BASE = '/render/APP/Q-Manager/';
/** The app as it was built. */
export const NEW = path.join(root, 'dist');

/** What Core lets a page load. */
const PAGE_RULES = "default-src 'self' 'unsafe-inline' 'unsafe-eval'; font-src 'self' data:; media-src 'self' data: blob:; img-src 'self' data: blob:; connect-src 'self' wss: blob:;";
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', woff2: 'font/woff2', wasm: 'application/wasm' };

/** As Core puts it into every page: constants, not something on `window`. Files go to the stand-in as base64. */
const BRIDGE = `<script>
const qortalRequest = (() => {
  const to64 = (blob) => new Promise((done) => { const r = new FileReader(); r.onload = () => done({ name: blob.name, type: blob.type, data64: r.result.split(',')[1] }); r.readAsDataURL(blob); });
  const pack = async (x) => (x instanceof Blob ? to64(x) : Array.isArray(x) ? Promise.all(x.map(pack)) : x && typeof x === 'object' ? Object.fromEntries(await Promise.all(Object.entries(x).map(async ([k, v]) => [k, await pack(v)]))) : x);
  return async (request) => { const { value, thrown, error } = await window.__hub(await pack(request)); if (thrown) throw thrown; if (error) throw new Error(error); return value; };
})();
const qortalRequestWithTimeout = (request) => qortalRequest(request);
</script>`;

/** Serves a built app at Q-Manager's address, and, with a `world`, a QDN next to it. `app.root` can change while it runs. */
export async function serve({ root: folder, world, asked = [] }) {
  const app = { root: folder, asked };
  const server = createServer(async (req, res) => {
    const { pathname } = new URL(req.url, 'http://x');
    if (pathname === '/empty') return res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><title>empty</title>');
    if (!pathname.startsWith(BASE)) {
      if (!world || pathname === '/favicon.ico') return res.writeHead(404).end();
      asked.push(`${req.method} ${req.url}`);
      try {
        const answer = answerNode(world, req.url);
        const body = Buffer.from(await answer.arrayBuffer());
        const headers = Object.fromEntries(answer.headers);
        // A player asks for parts.
        const part = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '');
        if (!part || !answer.ok) return res.writeHead(answer.status, { ...headers, 'content-length': body.length }).end(body);
        const end = Math.min(body.length - 1, Number(part[2] || body.length - 1));
        return res.writeHead(206, { ...headers, 'accept-ranges': 'bytes', 'content-range': `bytes ${part[1]}-${end}/${body.length}`, 'content-length': end - Number(part[1]) + 1 }).end(body.subarray(Number(part[1]), end + 1));
      } catch {
        return req.socket.destroy();
      }
    }
    const name = decodeURIComponent(pathname.slice(BASE.length)) || 'index.html';
    const file = path.join(app.root, name);
    if (!file.startsWith(app.root) || !existsSync(file)) return res.writeHead(404).end();
    const page = name === 'index.html';
    res.writeHead(200, { 'content-type': TYPES[file.split('.').pop()] ?? 'application/octet-stream', 'content-security-policy': page ? PAGE_RULES : "default-src 'self'" });
    return res.end(page && world ? readFileSync(file, 'utf8').replace(/<head>/i, (head) => `${head}<base href="${BASE}">${BRIDGE}`) : readFileSync(file));
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  return { app, origin: `http://127.0.0.1:${server.address().port}`, close: () => (server.closeAllConnections(), server.close()) };
}

/** Puts the stand-in Hub behind a page. `more` answers calls in another way, or some the new version doesn't make. */
export async function openHub(page, world, calls = [], more = {}) {
  // Hub tells the app from its own window how far it is.
  const tell = (message) => void page.evaluate((m) => window.postMessage(m, '*'), message).catch(() => undefined);
  await page.exposeFunction('__hub', async (request) => {
    if (!/^(DE|EN)CRYPT_/.test(request.action)) calls.push(request);
    try {
      return { value: more[request.action] ? await more[request.action](request, tell) : await answerHub(world, request, tell) };
    } catch (e) {
      return e instanceof Error ? { error: e.message } : { thrown: e };
    }
  });
}

/** The one in CHROMIUM, or the newest headless shell Playwright has installed. */
function findChromium() {
  if (process.env.CHROMIUM) return process.env.CHROMIUM;
  const cache = path.join(homedir(), '.cache', 'ms-playwright');
  for (const dir of readdirSync(cache).filter((d) => d.startsWith('chromium_headless_shell')).sort().reverse()) {
    for (const sub of readdirSync(path.join(cache, dir))) {
      for (const name of ['chrome-headless-shell', 'headless_shell']) if (existsSync(path.join(cache, dir, sub, name))) return path.join(cache, dir, sub, name);
    }
  }
  throw new Error('No Chromium found: set CHROMIUM');
}

/**
 * Opens a browser. With the program of an Electron it is the one that Electron brings: Hub 3.0.3 has 32,
 * whose Chromium is much older. Its windows never show, know no touch and no phone, and each context has a storage of its own.
 */
export async function openBrowser(electron, args = []) {
  if (!electron) return chromium.launch({ executablePath: findChromium(), args: ['--no-sandbox', ...args] });
  const profile = mkdtempSync(path.join(tmpdir(), 'q-manager-'));
  const app = await _electron.launch({ executablePath: path.resolve(electron), args: ['--no-sandbox', ...(process.env.DISPLAY ? [] : ['--ozone-platform=wayland']), ...args, path.join(root, 'e2e', 'electron.cjs')], env: { ...process.env, CHECK_PROFILE: profile, ELECTRON_DISABLE_SECURITY_WARNINGS: '1' } });
  console.log(`Chromium ${await app.evaluate(() => process.versions.chrome)}`);
  // All its windows are one context to Playwright, and what openHub() needs in each comes with the first call. A window that opens at that moment would go without.
  await app.context().exposeFunction('__first', () => undefined);
  let turn = Promise.resolve();
  let contexts = 0;
  const newContext = async ({ viewport }) => {
    const options = { ...viewport, show: false, useContentSize: true, webPreferences: { partition: `persist:${contexts++}`, backgroundThrottling: false, offscreen: true } };
    const pages = [];
    const rules = [];
    let patience = 30_000;
    const open = async () => {
      const [page] = await Promise.all([app.waitForEvent('window'), app.evaluate(({ BrowserWindow }, o) => new BrowserWindow(o).loadURL('about:blank'), options)]);
      page.setDefaultTimeout(patience);
      await page.waitForLoadState();
      for (const rule of rules) await page.route(...rule);
      pages.push(page);
      return page;
    };
    return {
      setDefaultTimeout: (ms) => (patience = ms),
      route: async (...rule) => void rules.push(rule),
      // One after another: a new window doesn't say who wanted it.
      newPage: () => (turn = turn.catch(() => undefined).then(open)),
      close: () => Promise.all(pages.filter((page) => !page.isClosed()).map((page) => page.close())),
    };
  };
  return {
    newContext,
    newPage: async (o) => (await newContext(o)).newPage(),
    close: async () => {
      await app.close();
      rmSync(profile, { recursive: true, force: true });
    },
  };
}

/**
 * A browser of its own with an empty storage, a QDN and a Hub. `visit` opens the new app or the old one, on the same storage.
 * `check` is what startChecks() gives. With a `host` the address is one of the network at home, where a browser offers less.
 */
export async function device(check, name, world, { width = 1280, height = 800, touch = false, scale = 1, host = '', old: OLD = '', oldHub = () => ({}) } = {}) {
  const { browser, problems } = check;
  const served = await serve({ root: NEW, world });
  const { app, close } = served;
  const origin = host ? served.origin.replace('127.0.0.1', host) : served.origin;
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, deviceScaleFactor: scale, locale: 'en-GB' });
  // Patient, because the computer may be busy with something else.
  context.setDefaultTimeout(20_000);
  const fail = (text) => problems.push(`${name}: ${text}`);
  const calls = [];
  await context.route((url) => url.origin !== origin && !['blob:', 'data:'].includes(url.protocol), (route) => {
    fail(`asks for ${route.request().url()}`);
    return route.abort();
  });
  const blank = async (run, value) => {
    const page = await context.newPage();
    await page.goto(`${origin}/empty`);
    const answer = await page.evaluate(run, value);
    await page.close();
    return answer;
  };
  const visit = async (search = '', old = false, more = {}) => {
    app.root = old ? OLD : NEW;
    const page = await context.newPage();
    if (!old) {
      page.on('pageerror', (e) => fail(`error: ${e.message}`));
      // A file QDN keeps no details for is answered with 404, and the browser writes that down.
      page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !m.location().url.includes('/arbitrary/metadata/') && fail(`console: ${m.text().slice(0, 240)} ${m.location().url}`));
    }
    await openHub(page, world, calls, old ? oldHub(world) : more);
    await page.goto(`${origin}${BASE}?theme=dark${search ? `&${search}` : ''}`);
    return page;
  };
  /** Everything in the storage the old version uses. Keys of the new one begin with q-manager-2. */
  const dump = () =>
    blank(async () => {
      const stores = {};
      const db = await new Promise((done) => {
        const wish = indexedDB.open('FileSystemDB');
        wish.onupgradeneeded = () => wish.transaction.abort();
        wish.onsuccess = () => done(wish.result);
        wish.onerror = () => done(null);
      });
      for (const store of db ? [...db.objectStoreNames] : []) stores[store] = await new Promise((done) => (db.transaction(store).objectStore(store).getAll().onsuccess = (e) => done(e.target.result)));
      const version = db?.version ?? 0;
      db?.close();
      return { version, stores, local: Object.fromEntries(Object.entries(localStorage).filter(([key]) => !key.startsWith('q-manager-2-')).sort(([a], [b]) => (a < b ? -1 : 1))) };
    });
  const putBack = (kept) =>
    blank(async ({ version, stores, local }) => {
      Object.entries(local ?? {}).forEach(([key, value]) => localStorage.setItem(key, value));
      if (!version) return;
      const db = await new Promise((done) => {
        const wish = indexedDB.open('FileSystemDB', version);
        wish.onupgradeneeded = () => {
          for (const store of Object.keys(stores)) wish.result.createObjectStore(store, { keyPath: store === 'fileSystemQManager' ? 'address' : 'name' });
        };
        wish.onsuccess = () => done(wish.result);
      });
      for (const [store, rows] of Object.entries(stores)) {
        const change = db.transaction(store, 'readwrite');
        rows.forEach((row) => change.objectStore(store).put(row));
        await new Promise((done) => (change.oncomplete = done));
      }
      db.close();
    }, kept);
  const databases = () => blank(async () => (await indexedDB.databases()).map((d) => d.name));
  return { visit, dump, putBack, databases, fail, calls, context, close: async () => (await context.close(), close()) };
}

export const args = process.argv.slice(2);
export const option = (name) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : '');

/** Opens the browser for a check, and collects what is wrong. */
export async function startChecks(browserArgs = []) {
  if (!existsSync(path.join(NEW, 'index.html'))) throw new Error('No dist/: run "npm run build" first');
  const started = Date.now();
  return { browser: await openBrowser(option('electron'), browserArgs), problems: [], started };
}

/** Runs the jobs, four at a time, those with `--only` in their name, and says how it went. */
export async function runJobs({ browser, problems, started }, jobs) {
  const queue = Object.entries(jobs).filter(([name]) => name.includes(option('only')));
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      for (let job = queue.shift(); job; job = queue.shift()) {
        const [name, run] = job;
        await run(name).catch((e) => problems.push(`${name}: STOPPED: ${String(e.message ?? e).split('\n').slice(0, 5).join(' ')}`));
        console.log(`${problems.some((p) => p.startsWith(name)) ? 'WRONG' : 'fine '} ${name}`);
      }
    }),
  );
  await browser.close();
  console.log(`${Math.round((Date.now() - started) / 1000)} s`);
  console.log(problems.length ? `${problems.length} problems:\n${[...new Set(problems)].join('\n')}` : 'No problems.');
  process.exit(problems.length ? 1 : 0);
}
