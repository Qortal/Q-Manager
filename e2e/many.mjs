#!/usr/bin/env node
/**
 * 10,000 files in a real browser: how long until the first ones show, until a tick is there, a letter in
 * the search has done its work, and the last file is on the screen (F46).
 *
 *   npm run build && node e2e/many.mjs [--files 10000] [--slower 4] [--electron <program>]
 *
 * `--slower 4` lets the browser work as slowly as a phone does. Nothing here reaches a node or a Hub.
 */
import { gzipSync } from 'node:zlib';
import { keyNo, makeWorld, seal } from '../src/test/world.ts';
import { device as openDevice, option, startChecks } from './browser.mjs';

const ALL = Number(option('files') || 10_000);
const SLOWER = Number(option('slower') || 1);
const check = await startChecks();

const studio = await check.browser.newPage({ viewport: { width: 640, height: 400 } });
await studio.setContent('<body style="margin:0;background:linear-gradient(90deg,#c33 50%,#36c 50%)">');
const photo = Uint8Array.from(await studio.screenshot({ type: 'jpeg', quality: 60 }));
await studio.close();

// ---- the files ------------------------------------------------------------------------------------
const NOW = Date.UTC(2026, 10, 3);
const HOUR = 3_600_000;
const letters = (n) => String(n).replace(/\d/g, (d) => 'ABCDEFGHJK'[d]).padStart(26, 'x');
const SUBJECTS = ['Harbour', 'Garden', 'Fjord', 'Boat', 'Letter', 'Recipe', 'Meeting', 'Walk', 'Invoice', 'Photo'];
const nameOf = (i, ending) => `${SUBJECTS[i % SUBJECTS.length]} ${String(i).padStart(5, '0')}.${ending}`;
// Eight folders at the top, with all others in them.
const folders = Array.from({ length: 200 }, (_, i) => ({ id: `f_${i}`, name: `Folder ${i}`, parent: i < 8 ? null : `f_${i % 8}`, changed: 1 }));
const notes = [];
const things = [];
const long = new TextEncoder().encode('A text that is longer than anything that was deleted. '.repeat(20));
const short = long.slice(0, 40);
for (let i = 0; i < ALL; i += 1) {
  const at = NOW - i * HOUR;
  const folder = i % 4 === 3 ? `f_${i % 200}` : null;
  // The smallest ones have to be opened, they could be deleted.
  const text = i % 50 === 1 ? short : long;
  // Half are new, half are from before, and one in ten is from another app.
  if (i % 10 === 9) things.push({ service: 'VIDEO', owner: 'Mara Lind', id: `qtube_vid_${i}`, data: text, title: `Film ${i}`, at });
  else if (i % 10 < 3) things.push({ service: 'DOCUMENT', owner: 'Mara Lind', id: `pub-q-manager-old_${i}`, data: text, files: [nameOf(i, 'txt')], type: 'text/plain', at });
  else if (i % 10 === 3) things.push({ service: 'DOCUMENT_PRIVATE', owner: 'Mara Lind', id: `pvt-q-manager-${letters(i).slice(-10)}`, data: text, at });
  else {
    const open = i % 2 === 0;
    const id = `${open ? 'qmf' : 'qmp'}_${letters(i)}`;
    const service = open ? 'IMAGE' : 'FILE';
    things.push({ service, owner: 'Mara Lind', id, data: open ? photo : text, files: [open ? nameOf(i, 'jpg') : 'private.sealed'], type: open ? 'image/jpeg' : undefined, at });
    notes.push({ service, owner: 'Mara Lind', id, name: nameOf(i, open ? 'jpg' : 'pdf'), type: open ? 'image/jpeg' : 'application/pdf', size: 90_000 + i, at, changed: at, folder, ...(open ? {} : { sealed: 'me', key: keyNo(1) }) });
  }
}
things.push({ service: 'DOCUMENT_PRIVATE', owner: 'Mara Lind', id: 'qmf-list-v1', data: seal.forMe(Uint8Array.from(gzipSync(JSON.stringify({ v: 1, at: NOW, folders, files: notes })))), at: NOW });

let lastAsked = Date.now();
const world = makeWorld({ things, fails: () => ((lastAsked = Date.now()), null) });
const quiet = async () => {
  while (Date.now() - lastAsked < 1000) await new Promise((go) => setTimeout(go, 100));
};

// ---- measuring ------------------------------------------------------------------------------------
console.log(`${ALL.toLocaleString('en')} files${SLOWER > 1 ? `, ${SLOWER} times slower` : ''}`);
const note = (what, ms, most) => {
  console.log(`${String(Math.round(ms)).padStart(7)} ms  ${what}`);
  if (ms > most * SLOWER) check.problems.push(`${what}: ${Math.round(ms)} ms, more than ${most * SLOWER}`);
};
/** Does something in the page, and tells how long it takes until it can be seen. */
const timed = (page, act, seen) =>
  page.evaluate(
    async ([run, ready]) => {
      const go = new Function(`return (${run})`)();
      const done = new Function(`return (${ready})`)();
      const start = performance.now();
      go();
      while (!done()) {
        if (performance.now() - start > 60_000) throw new Error(`Not seen: ${ready}`);
        await new Promise((next) => requestAnimationFrame(next));
      }
      await new Promise((painted) => requestAnimationFrame(() => setTimeout(painted)));
      return performance.now() - start;
    },
    [String(act), String(seen)],
  );
/** How long the page was busy so far, all in all and in one go. */
const busy = (page) =>
  page.evaluate(
    () =>
      new Promise((done) => {
        const tasks = [];
        const watcher = new PerformanceObserver((list) => tasks.push(...list.getEntries().map((e) => e.duration)));
        watcher.observe({ type: 'longtask', buffered: true });
        setTimeout(() => {
          watcher.disconnect();
          done({ all: tasks.reduce((a, b) => a + b, 0), longest: Math.max(0, ...tasks) });
        }, 200);
      }),
  );

const a = await openDevice(check, 'many', world);
const start = async () => {
  const page = await a.context.newPage();
  await page.close();
  const opened = await a.visit();
  if (SLOWER > 1) await (await opened.context().newCDPSession(opened)).send('Emulation.setCPUThrottlingRate', { rate: SLOWER });
  return opened;
};
const firstRow = (page) =>
  page.evaluate(
    () =>
      new Promise((done) => {
        const look = () => (document.querySelector('main [aria-label^="Open "]:not([aria-label*="folder"])') ? done(performance.now()) : requestAnimationFrame(look));
        look();
      }),
  );

try {
  let page = await start();
  note('the first files show', await firstRow(page), 4000);
  await quiet();
  const reading = await busy(page);
  note('busy while everything is read', reading.all, 6000);
  note('the longest it was busy in one go', reading.longest, 1000);
  // Two seconds later it notes down what it knows.
  await page.waitForTimeout(2500);
  note('busy with noting it down', (await busy(page)).all - reading.all, 1000);
  console.log(`${String(await page.evaluate(() => document.querySelectorAll('main *').length)).padStart(10)}  things on the page, ${await page.locator('main [aria-label^="Open "]').count()} files and folders drawn`);

  const box = () => document.querySelector('main input[type=checkbox]');
  note('a tick', await timed(page, `() => (${box})().click()`, `() => (${box})().checked && document.querySelector('[role=toolbar]')`), 250);
  note('all of them', await timed(page, () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', ctrlKey: true })), () => [...document.querySelectorAll('main input[type=checkbox]')].every((x) => x.checked)), 600);
  note('none again', await timed(page, () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })), () => !document.querySelector('[role=toolbar]')), 600);
  note('down to the last one', await timed(page, () => window.scrollTo(0, 1e9), () => [...document.querySelectorAll('main [aria-label^="Open "]')].some((x) => x.getBoundingClientRect().top < window.innerHeight && x.getBoundingClientRect().bottom > 0)), 600);
  await page.getByRole('searchbox').or(page.getByRole('textbox', { name: /Search in/ })).first().focus();
  const type = (letter) => `() => { const i = document.querySelector('header input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, i.value + '${letter}'); i.dispatchEvent(new Event('input', { bubbles: true })); }`;
  note('a letter in the search', await timed(page, type('f'), () => document.querySelector('main [aria-label^="Open Fjord"]')), 600);
  note('the next letter', await timed(page, type('j'), () => document.querySelector('header input').value === 'fj'), 600);
  await page.getByRole('button', { name: 'Clear the search' }).click();
  note('as a list', await timed(page, () => document.querySelector('[aria-label="Show as a list"]').click(), () => document.querySelector('main li img')?.naturalWidth), 900);
  note('as tiles again', await timed(page, () => document.querySelector('[aria-label="Show as tiles"]').click(), () => document.querySelector('main li img')?.naturalWidth), 900);
  await page.close();

  page = await start();
  note('the first files show at the second start', await firstRow(page), 2500);
  await quiet();
  note('busy while everything is read again', (await busy(page)).all, 6000);
  await page.close();

  // Far away or on the phone: until the node has listed anything, four seconds go by.
  await a.context.route(/resources\/search/, async (route) => {
    await new Promise((go) => setTimeout(go, 4000));
    await route.continue().catch(() => undefined);
  });
  page = await start();
  note('the first files show with a slow node', await firstRow(page), 2500);
  await page.close();
} catch (e) {
  check.problems.push(`STOPPED: ${String(e.message ?? e).split('\n').slice(0, 5).join(' ')}`);
}
await a.close().catch(() => undefined);
await check.browser.close();
console.log(check.problems.length ? `${check.problems.length} problems:\n${[...new Set(check.problems)].join('\n')}` : 'No problems.');
process.exit(check.problems.length ? 1 : 0);
