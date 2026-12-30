#!/usr/bin/env node
/**
 * Clicks through the built app in every size and in Hub's light and dark, and takes the pictures.
 *
 *   npm run build && node e2e/screens.mjs [--sizes tab,phone] [--modes dark] [--languages de,ar] [--only states] [--electron <program>] [--out folder]
 *
 * It serves dist/ the way Core does (a deep address, Core's rules for what a page may load) and
 * lets nothing else through: a request to any other address fails the check. On every screen it
 * looks for errors, sideways scrolling, words that are cut off, targets that are too small to hit,
 * tiny text and problems for screen readers (axe).
 *
 * Needs a Chromium: the one in CHROMIUM, or the newest headless shell Playwright has installed.
 */
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { BASE, openBrowser, root, serve } from './browser.mjs';
import { smallTargets } from './targets.mjs';
import { escape, like, locale, speak, t } from './words.mjs';

const args = process.argv.slice(2);
const option = (name, fallback) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : fallback);
const out = path.resolve(option('out', path.join(root, 'e2e', 'shots')));
mkdirSync(out, { recursive: true });
if (!existsSync(path.join(root, 'dist', 'index.html'))) throw new Error('No dist/: run "npm run build" first');

const { origin, close: closeServer } = await serve({ root: path.join(root, 'dist') });

// ---- the browser ----------------------------------------------------------------------------------
const browser = await openBrowser(option('electron'));
/** Electron's windows know no touch: in a phone's size they still have a mouse. */
const fingers = !option('electron');
const axe = readFileSync(path.join(root, 'node_modules', 'axe-core', 'axe.min.js'), 'utf8');

// Real JPEGs to add: the app's own drawings, photographed.
const { draw } = await import('../src/source/madeUp/pictures.ts');
const studio = await browser.newPage({ viewport: { width: 1200, height: 800 } });
const photo = async (scene) => {
  await studio.setContent(`<body style="margin:0">${draw(scene)}`);
  return studio.screenshot({ type: 'jpeg', quality: 80 });
};
const FILES = [
  { name: 'Harbour at dusk.jpg', mimeType: 'image/jpeg', buffer: await photo('dusk') },
  { name: 'Morning at the pier.jpg', mimeType: 'image/jpeg', buffer: await photo('fog') },
  { name: 'Shells.jpg', mimeType: 'image/jpeg', buffer: await photo('beach') },
  { name: 'What we want to see.txt', mimeType: 'text/plain', buffer: Buffer.from('The old pier\nThe boat house\nThe lighthouse\n') },
];
await studio.close();

const SIZES = {
  tab: { width: 1280, height: 800, search: '' },
  window: { width: 600, height: 680, search: 'groupId=812', inRow: 4 },
  small: { width: 540, height: 520, search: 'groupId=812', inRow: 4 },
  narrow: { width: 320, height: 520, search: 'groupId=812', touch: true, inRow: 2 },
  phone: { width: 390, height: 844, search: '', touch: true, scale: 2, inRow: 3 },
  phone360: { width: 360, height: 640, search: '', touch: true, scale: 2, inRow: 3 },
};
const sizes = option('sizes', Object.keys(SIZES).join()).split(',');
const modes = option('modes', 'dark,light').split(',');
const languages = option('languages', 'en').split(',');
/** The one that is being looked at. */
let language = 'en';

const problems = [];
let pictures = 0;

/** One window: opens the app, and `shot` checks and photographs whatever is on it. */
async function openApp(size, mode, search = SIZES[size].search) {
  const { width, height, touch = false, scale = 1 } = SIZES[size];
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, hasTouch: touch, isMobile: touch, locale: 'en-GB', acceptDownloads: true });
  // Patient, because the computer may be busy with something else.
  context.setDefaultTimeout(20_000);
  const where = `${size} ${mode} ${language}`;
  const fail = (text) => problems.push(`${where}: ${text}`);
  await context.route((url) => url.origin !== origin && !['blob:', 'data:'].includes(url.protocol), (route) => {
    fail(`asks for ${route.request().url()}`);
    return route.abort();
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => fail(`error: ${e.message}`));
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && fail(`console: ${m.text().slice(0, 240)}`));
  await page.goto(`${origin}${BASE}?theme=${mode}&lang=${language}${search ? `&${search}` : ''}`);

  const check = async (name) => {
    const found = await page.evaluate(() => {
      const wide = document.documentElement.scrollWidth - window.innerWidth;
      const tiny = new Set();
      for (const el of document.querySelectorAll('body *')) {
        const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
        if (own && parseFloat(getComputedStyle(el).fontSize) < 12 && !el.closest('.sr-only, [aria-hidden=true]')) tiny.add(el.textContent.trim().slice(0, 30));
      }
      // Whatever sticks out of the window at a side can't be reached (rows that scroll sideways may).
      const cut = [...document.querySelectorAll('button, h1, h2, h3, input')].filter((el) => {
        if (getComputedStyle(el).opacity === '0') return false;
        const r = el.getBoundingClientRect();
        return r.width > 2 && (r.right > window.innerWidth + 1 || r.left < -1) && !el.closest('[role=group], [aria-hidden=true]');
      });
      // The app's own words have to be there whole. A name may end in "…" (dir="auto", or in a row of several things): it is shown whole elsewhere.
      const half = new Set();
      const line = document.createRange();
      for (const el of document.querySelectorAll('body *')) {
        const own = [...el.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim());
        if (!own.length || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || el.closest('[dir=auto], .sr-only, [aria-hidden=true], [role=dialog] main, script, style') || el.textContent.includes(' · ')) continue;
        line.setStart(own[0], 0);
        line.setEnd(own.at(-1), own.at(-1).length);
        const words = line.getBoundingClientRect();
        const around = (el.closest('button, [role=button], [role=menuitem]') ?? document.body).getBoundingClientRect();
        const box = el.getBoundingClientRect();
        const hides = getComputedStyle(el).overflowX !== 'visible';
        if ((hides && (words.right > box.right + 1 || words.left < box.left - 1 || words.bottom > box.bottom + 8)) || (!el.closest('[role=group]') && (words.right > around.right + 1 || words.left < around.left - 1))) half.add(el.textContent.trim().slice(0, 40));
      }
      // A dot that says "something is chosen here" is always in the page, only without a size.
      const marks = [...document.querySelectorAll('.MuiBadge-invisible')].filter((el) => el.getBoundingClientRect().width > 0.5).length;
      return { wide, marks, tiny: [...tiny], half: [...half], cut: cut.map((el) => (el.getAttribute('aria-label') || el.textContent).slice(0, 40)) };
    });
    if (found.wide > 0) fail(`${name}: ${found.wide} px wider than the window`);
    if (found.marks) fail(`${name}: a mark shows that should be hidden`);
    if (found.tiny.length) fail(`${name}: tiny text: ${found.tiny.join(' | ')}`);
    if (found.half.length) fail(`${name}: words cut off: ${found.half.join(' | ')}`);
    if (found.cut.length) fail(`${name}: outside the window: ${found.cut.join(' | ')}`);
    const little = await page.evaluate(smallTargets, touch ? 44 : 40);
    if (little.length) fail(`${name}: too small to hit: ${little.join(' | ')}`);
  };
  const readers = async (name) => {
    await page.evaluate(axe);
    const { violations } = await page.evaluate(() => window.axe.run(document, { resultTypes: ['violations'] }));
    for (const v of violations) fail(`${name}: axe ${v.id} (${v.impact}): ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);
  };
  /** Waits until nothing moves any more, checks the screen and takes its picture. */
  const shot = async (name, { still = true, deep = true } = {}) => {
    if (still) await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))));
    await check(name);
    await page.screenshot({ path: path.join(out, `${[size, mode, ...(language === 'en' ? [] : [language]), name].join('-')}.png`) });
    pictures += 1;
    if (deep) await readers(name);
  };
  const button = (name, exact = true) => page.getByRole('button', { name, exact });
  const press = (name, exact) => button(name, exact).first().click();
  /** The button that says where one is, and opens the other places. */
  const here = (name) => page.getByRole('button', { name: new RegExp(`^${escape(name)}\\s*${escape(t('comma').trim())}`) });
  return { page, context, shot, button, press, here, fail, size, mode, phone: width < 600, narrow: width < 900 };
}

/** Adds the four files; the third one doesn't get through the first time. */
async function addFiles(a, prefix) {
  const { page, shot, press, fail } = a;
  await page.getByTestId('pick').setInputFiles(FILES);
  await page.getByRole('dialog').waitFor();
  await page.waitForTimeout(150);
  await shot(`${prefix}1-ask`);
  await press(t('publishFiles', { n: 4 }));
  await page.getByRole('status').filter({ hasText: like('queueRunning', { i: /\d/, all: 4 }) }).waitFor();
  await page.waitForTimeout(700);
  await shot(`${prefix}2-on-the-way`, { still: false, deep: false });
  await page.getByText(t('queueStuck', { done: 3, all: 4, n: 1 })).waitFor({ timeout: 9000 });
  await press(t('showQueue'));
  await shot(`${prefix}3-one-missing`);
  await press(t('goOn'));
  await page.getByText(t('queueDone', { n: 4 })).waitFor({ timeout: 9000 });
  const names = await page.getByRole('button', { name: like('openFile') }).evaluateAll((all) => all.map((b) => b.getAttribute('aria-label')));
  for (const f of FILES) if (names.filter((n) => n === t('openFile', { name: f.name })).length !== 1) fail(`"${f.name}" is ${names.filter((n) => n === t('openFile', { name: f.name })).length} times in the list`);
  if (!names.includes(t('openFile', { name: 'Harbour at dusk (2).jpg' }))) fail('the second "Harbour at dusk.jpg" got no name of its own');
  if (await page.getByText(like('changes')).count()) fail('the list was paid for with the files, but still counts as not saved');
  await shot(`${prefix}4-published`, { deep: false });
  await page.getByRole('region', { name: t('queue') }).getByRole('button', { name: t('close') }).click();
}

/** Puts a newer photo in the place of one that was added before. */
async function replaceOne(a, prefix) {
  const { page, shot, press, phone, fail } = a;
  // Read in the list: a tile leaves the size out where files of several names are together.
  const size = async () => {
    await press(t('showAsList'));
    const row = await page.locator('li', { has: button }).first().innerText();
    await press(t('showAsTiles'));
    return row;
  };
  const button = page.getByRole('button', { name: t('openFile', { name: 'Shells.jpg' }), exact: true });
  const before = await size();
  await press(t('more', { name: 'Shells.jpg' }));
  await page.getByRole(phone ? 'button' : 'menuitem', { name: t('replace') }).click();
  await page.getByRole('dialog', { name: t('replaceTitle') }).waitFor();
  await page.waitForTimeout(300);
  await shot(`${prefix}5-replace`);
  await page.getByTestId('pick-newer').setInputFiles({ ...FILES[1], name: 'Shells in the fog.jpg' });
  await page.getByRole('region', { name: t('replaceNew') }).locator('img').waitFor();
  await page.waitForTimeout(150);
  await shot(`${prefix}6-newer`);
  await press(t('replaceButton'));
  await page.getByText(t('queueDone', { n: 1 })).waitFor({ timeout: 9000 });
  if ((await button.count()) !== 1) fail('the newer version is not in the place of the old one');
  if ((await size()) === before) fail('the newer version has the size of the old one in the list');
  await shot(`${prefix}7-replaced`, { deep: false });
  await page.getByRole('region', { name: t('queue') }).getByRole('button', { name: t('close') }).click();
}

async function openPictureAndPdf(a, picture, pdf) {
  const { page, shot, press, fail } = a;
  await press(t('openFile', { name: picture }));
  await page.waitForFunction(() => document.querySelector('[role=dialog] main img')?.naturalWidth > 0);
  await page.waitForTimeout(100);
  await shot('5-picture');
  await press(t('zoomIn'));
  await press(t('close'));
  await press(t('openFile', { name: pdf }));
  // F32: this browser has no PDF window of its own, the app draws the pages itself.
  // The page is on its canvas once some of it has a colour (looked at in a small copy, so the page's own canvas stays as it is).
  await page.waitForFunction(() => [...document.querySelectorAll('canvas')].some((c) => {
    if (c.width < 50) return false;
    const copy = new OffscreenCanvas(8, 8).getContext('2d', { willReadFrequently: true });
    copy.drawImage(c, 0, 0, 8, 8);
    return copy.getImageData(4, 1, 1, 1).data[3] === 255;
  }), undefined, { timeout: 15_000, polling: 200 });
  await page.waitForTimeout(200);
  if (!(await page.getByText('1 / ').count())) fail('the PDF says no page number');
  await shot('6-pdf');
  await press(t('close'));
}

/** Chooses files and deletes them. `others` are from somebody else: they are chosen too, and stay. */
async function deleteSome(a, names, { prefix = '', others = [] } = {}) {
  const { page, shot, press, phone, fail } = a;
  const chosen = [...names, ...others];
  for (const [i, name] of chosen.entries()) {
    const row = page.getByRole('button', { name: t('openFile', { name }), exact: true });
    if (phone && !i) {
      // A finger that stays on a row chooses it, the next ones only need a tap.
      const box = await row.boundingBox();
      await row.dispatchEvent('pointerdown', { pointerType: 'touch', clientX: box.x + 40, clientY: box.y + 20 });
      await page.waitForTimeout(480);
      await row.dispatchEvent('pointerup', { pointerType: 'touch' });
    } else await row.click(i ? {} : { modifiers: ['Control'] });
  }
  await page.getByText(like('selected', { n: chosen.length })).first().waitFor();
  await shot(`${prefix}7-chosen`);
  await press(t('remove'));
  await page.getByRole('dialog').waitFor();
  if (others.length) await page.getByText(t('deleteNotYours', { n: 1 })).waitFor();
  await shot(`${prefix}8-delete`);
  await press(t('deleteButton', { n: names.length }));
  await page.getByText(t('deleted', { n: names.length })).waitFor();
  for (const name of names) if (await page.getByRole('button', { name: t('openFile', { name }), exact: true }).count()) fail(`"${name}" is still in the list`);
  for (const name of others) if (!(await page.getByRole('button', { name: t('openFile', { name }), exact: true }).count())) fail(`"${name}" is from somebody else and is gone`);
  await shot(`${prefix}9-deleted`, { deep: false });
  // As long as a person needs to read it: the next tap then takes the message away.
  await page.waitForTimeout(1000);
}

/** Which version it is, and what each one brought: below the places, which the title opens when there is no panel on the left. */
async function version({ page, shot, press, here, phone, narrow }, place, prefix) {
  if (narrow) {
    await here(place).click();
    await page.waitForTimeout(300);
    await shot(`${prefix}places`);
  }
  await page.getByRole('button', { name: t('whatsNew') }).click();
  await page.waitForTimeout(300);
  await shot(`${prefix}whats-new`);
  await press(t(phone ? 'back' : 'close'));
  await page.waitForTimeout(300);
}

/** From the own files: folders, tiles, search, a new name, details. */
/** How many files are next to each other, and how wide each is. */
const row = (page) =>
  page
    .locator('main ul', { has: page.locator('input[type=checkbox]') })
    .first()
    .evaluate((ul) => ({ files: getComputedStyle(ul).gridTemplateColumns.split(' ').length, wide: Math.round(ul.firstElementChild.getBoundingClientRect().width) }));

/** Three or four files next to each other where it is narrow, two on the smallest phones: larger ones would show too few. */
async function inRow({ page, fail }, size) {
  const { inRow: right, height, width } = SIZES[size];
  if (right) {
    const { files } = await row(page);
    if (files !== right) fail(`${files} files in a row, not ${right}`);
    return;
  }
  // Somebody drags the panel wider: they grow a little, then one more comes into the row. Never two huge ones.
  let before = 3;
  for (let to = 360; to <= 1010; to += 10) {
    await page.setViewportSize({ width: to, height });
    const { files, wide } = await row(page);
    if (files < 3 || Math.abs(files - before) > 1 || wide < 104 || wide > 180) fail(`dragged to ${to}: ${files} files in a row, ${before} before, each ${wide} px wide`);
    before = files;
  }
  await page.setViewportSize({ width, height });
}

async function mine(size, mode) {
  const a = await openApp(size, mode);
  const { page, shot, press, phone, narrow, fail } = a;
  await page.getByRole('button', { name: t('openFile', { name: 'Harbour at dusk.jpg' }) }).waitFor();
  await inRow(a, size);
  await shot('1-my-files');
  await version(a, t('myFiles'), '1-');
  await press(t('showAsList'));
  await page.waitForTimeout(300);
  await shot('1-my-files-list');
  await press(t('showAsTiles'));
  await press(t('openFolder', { name: 'Trips' }));
  await press(t('openFolder', { name: 'Norway' }));
  if (phone) {
    await press(t('viewOptions'));
    await page.waitForTimeout(300);
    await shot('2-order');
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({ state: 'detached' });
  }
  await shot('2-folder-tiles');
  await press(t(phone ? 'back' : 'myFiles'));
  if (phone) await press(t('back'));
  if (narrow) await press(t('search'));
  await page.getByRole('textbox', { name: t('searchIn', { place: t('myFiles') }) }).fill('harbour');
  await shot('2-search', { deep: false });
  // A large private one: its newer version is a file of its own, and the window says what that means.
  await page.getByRole('textbox', { name: t('searchIn', { place: t('myFiles') }) }).fill('old photos');
  await press(t('more', { name: 'Old photos.zip' }));
  await page.getByRole(phone ? 'button' : 'menuitem', { name: t('replace') }).click();
  await page.getByRole('dialog', { name: t('replaceTitle') }).waitFor();
  await page.waitForTimeout(300);
  await shot('2-replace-large');
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'detached' });
  await press(t('clearSearch'));
  await page.waitForTimeout(300);
  await openPictureAndPdf(a, 'Harbour at dusk.jpg', 'Garden plan.pdf');
  await deleteSome(a, ['Reading list.md', 'Boat insurance.pdf']);
  await press(t('more', { name: 'Garden plan.pdf' }));
  await page.waitForTimeout(300);
  await shot('3-menu');
  await page.getByRole(phone ? 'button' : 'menuitem', { name: t('rename') }).click();
  await page.getByRole('textbox', { name: t('name') }).fill('Garden plan for next year.pdf');
  await shot('3-rename', { deep: false });
  await page.getByRole('dialog').getByRole('button', { name: t('rename') }).click();
  await page.getByRole('dialog').waitFor({ state: 'detached' });
  await press(t('more', { name: 'Garden plan for next year.pdf' }));
  await page.getByRole(phone ? 'button' : 'menuitem', { name: t('details') }).click();
  await page.getByText(t('onQdn'), { exact: true }).waitFor();
  await page.waitForTimeout(300);
  await shot('3-details');
  await press(t(phone ? 'back' : 'close'));
  await page.getByRole('dialog').waitFor({ state: 'detached' });
  await shot('3-renamed', { deep: false });
  // A new folder, and the file into it.
  await press(t(phone ? 'addFiles' : 'newFolder'));
  if (phone) await page.getByRole('button', { name: t('newFolder') }).click();
  await page.getByRole('textbox', { name: t('name') }).fill('Garden');
  await page.waitForTimeout(300);
  await shot('4-new-folder');
  await press(t('create'));
  await page.getByRole('dialog').waitFor({ state: 'detached' });
  await press(t('more', { name: 'Garden plan for next year.pdf' }));
  await page.getByRole(phone ? 'button' : 'menuitem', { name: t('moveTo') }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Garden', exact: true }).click();
  await page.waitForTimeout(300);
  await shot('4-move');
  await press(t('moveHere'));
  await page.getByRole('dialog').waitFor({ state: 'detached' });
  if (await page.getByRole('button', { name: t('openFile', { name: 'Garden plan for next year.pdf' }) }).count()) fail('a moved file is still in its old place');
  await shot('4-moved', { deep: false });
  // With the mouse: into a folder, and out of it onto the path at the top. A finger scrolls instead.
  if ((!phone || fingers) && (await page.locator('li[draggable=true]').count()) > 0 === phone) fail(phone ? 'a finger would drag files' : 'the mouse can not drag files');
  if (!phone) {
    const tune = page.getByRole('button', { name: t('openFile', { name: 'Morning tune.wav' }), exact: true });
    const [from, onto] = [await tune.boundingBox(), await page.getByRole('button', { name: t('openFolder', { name: 'Garden' }), exact: true }).boundingBox()];
    await page.mouse.move(from.x + 60, from.y + 20);
    await page.mouse.down();
    await page.mouse.move(onto.x + 60, onto.y + 40, { steps: 6 });
    await page.waitForTimeout(150);
    await shot('4-dragging', { deep: false });
    await page.mouse.up();
    await page.getByText(t('moved', { n: 1 })).first().waitFor();
    if (await tune.count()) fail('a file dragged into a folder is still in its old place');
    await press(t('openFolder', { name: 'Garden' }));
    await tune.dragTo(page.getByRole('navigation', { name: t('folders') }).getByRole('button').first());
    await tune.waitFor({ state: 'detached' });
    await page.getByRole('navigation', { name: t('folders') }).getByRole('button').first().click();
    await tune.waitFor();
    await page.waitForTimeout(1000);
  }
  if (!phone) {
    const held = await page.evaluateHandle(() => {
      const data = new DataTransfer();
      data.items.add(new File(['dropped'], 'Dropped.txt', { type: 'text/plain' }));
      return data;
    });
    await page.dispatchEvent('main', 'dragenter', { dataTransfer: held });
    await shot('4-drop');
    await page.dispatchEvent('main', 'drop', { dataTransfer: held });
    await page.getByRole('dialog', { name: t('addTitle', { n: 1 }) }).waitFor();
    await press(t('close'));
    await page.getByRole('dialog').waitFor({ state: 'detached' });
  }
  await addFiles(a, 'a');
  await replaceOne(a, 'a');
  // Somewhere else and back: what was added is still there, what was deleted isn't.
  if (narrow) await a.here(t('myFiles')).click();
  await page.getByRole('button', { name: t('otherApps') }).click();
  await page.getByRole('button', { name: like('openFile') }).first().waitFor();
  await shot('b1-other-apps');
  if (narrow) await a.here(t('otherApps')).click();
  await page.getByRole('button', { name: t('myFiles'), exact: true }).last().click();
  await page.getByRole('button', { name: t('openFile', { name: 'Shells.jpg' }) }).waitFor();
  if (await page.getByRole('button', { name: t('openFile', { name: 'Boat insurance.pdf' }) }).count()) fail('a deleted file is back');
  await press(t('openFolder', { name: 'Garden' }));
  if (!(await page.getByRole('button', { name: t('openFile', { name: 'Garden plan for next year.pdf' }) }).count())) fail('a new name or folder is forgotten');
  await a.context.close();
}

/** From a group's chat: straight to the files of all its members. */
async function group(size, mode) {
  const a = await openApp(size, mode, 'groupId=812');
  const { page, shot, press, phone, narrow, fail } = a;
  await page.getByRole('button', { name: t('openFile', { name: 'Everyone at the pier.jpg' }) }).waitFor();
  await inRow(a, size);
  await shot('g1-group');
  if (narrow) await version(a, 'Harbour walk', 'g2-');
  if (phone) {
    await page.getByRole('navigation', { name: t('places') }).getByRole('button', { name: t('groups') }).click();
    await page.getByRole('button', { name: /Garden club/ }).waitFor();
    await shot('g2-groups');
    await page.getByRole('button', { name: /Harbour walk/ }).click();
  }
  if (size !== 'tab') await openPictureAndPdf(a, 'Everyone at the pier.jpg', 'Route to the lighthouse.pdf');
  await press(t('openFile', { name: 'Who brings which cake.md' }));
  await page.getByRole('table').waitFor();
  await shot('g3-text');
  await press(t('close'));
  if (fingers && a.size.startsWith('phone')) {
    // F45: a finger on a row scrolls the list.
    const box = await page.getByRole('button', { name: t('openFile', { name: 'Tide times.txt' }) }).boundingBox();
    const cdp = await a.context.newCDPSession(page);
    const touch = (type, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: box.x + 60, y }] });
    await touch('touchStart', box.y + 20);
    for (let y = 0; y <= 260; y += 20) await touch('touchMove', box.y + 20 - y);
    await touch('touchEnd');
    await page.waitForTimeout(200);
    if ((await page.evaluate(() => window.scrollY)) < 100) fail('F45: a finger on a row does not scroll the list');
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(100);
  }
  await addFiles(a, 'g4');
  await deleteSome(a, ['Harbour at dusk (2).jpg', 'Shells.jpg'], { prefix: 'g', others: ['Tide times.txt'] });
  // From the group to one's own files.
  if (phone) await page.getByRole('navigation', { name: t('places') }).getByRole('button', { name: t('myFiles') }).click();
  else {
    if (narrow) await page.getByRole('button', { name: /^Harbour walk/ }).click();
    await page.getByRole('button', { name: t('myFiles'), exact: true }).last().click();
  }
  await page.getByRole('button', { name: t('openFile', { name: 'Garden plan.pdf' }), exact: true }).waitFor();
  await shot('g10-my-files');
  // Hub's own switch, while the app is open.
  const before = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await page.evaluate((theme) => window.postMessage({ action: 'THEME_CHANGED', theme }, '*'), mode === 'dark' ? 'light' : 'dark');
  await page.waitForTimeout(300);
  if ((await page.evaluate(() => getComputedStyle(document.body).backgroundColor)) === before) fail('the colours do not follow Hub');
  // The same for its language: from left to right, from right to left and back.
  for (const next of ['ar', 'fi', language]) {
    await page.evaluate((to) => window.postMessage({ action: 'LANGUAGE_CHANGED', language: to }, '*'), next);
    await page.waitForFunction(([lang, dir]) => document.documentElement.lang === lang && document.documentElement.dir === dir, [next, next === 'ar' ? 'rtl' : 'ltr']);
    await shot(`g11-in-${next}`, { deep: false });
  }
  await a.context.close();
}

/** When something is missing or empty. */
async function states(size, mode) {
  for (const [name, search, text] of [['s1-not-read', 'made-up=mine', t('notReadMine')], ['s2-nothing-yet', 'made-up=nothing', t('emptyMine')], ['s3-some-missing', 'made-up=some&groupId=812', like('notReadSome')]]) {
    const a = await openApp(size, mode, search);
    await a.page.getByText(text).waitFor();
    await a.shot(name);
    await a.context.close();
  }
  // The names can't be read: the window for adding opens all the same, says why it has to wait and tries again.
  const a = await openApp(size, mode, 'made-up=names');
  await a.page.getByTestId('pick').setInputFiles({ name: 'Tent.txt', mimeType: 'text/plain', buffer: Buffer.from('sleeps four') });
  await a.page.getByText(t('notReadNames')).waitFor();
  await a.shot('s4-no-names');
  await a.press(t('tryAgain'));
  await a.page.getByRole('button', { name: t('publishFiles', { n: 1 }) }).waitFor();
  const again = async (files) => {
    await a.press(t(a.phone ? 'back' : 'close'));
    await a.page.getByRole('dialog').waitFor({ state: 'detached' });
    await a.page.getByTestId('pick').setInputFiles(files);
  };
  // So large that there is no link to it when it is private, which is sooner on a phone. That takes more lines.
  if (SIZES[size].touch && fingers) {
    await again({ name: 'Crossing.mp4', mimeType: 'video/mp4', buffer: Buffer.alloc(17 * 1024 * 1024) });
    await a.page.getByText(like('onlyMeLargeBody')).waitFor();
    await a.shot('s4-large');
  }
  // More than Hub takes at once, and a film nobody can take the place out of.
  await again([FILES[0], { name: 'Boat trip.mov', mimeType: 'video/quicktime', buffer: Buffer.from('no real film') }, ...Array.from({ length: 28 }, (_, i) => ({ name: `Page ${i + 1}.txt`, mimeType: 'text/plain', buffer: Buffer.from(`the text of page ${i + 1}`) }))]);
  await a.page.getByText(t('approvals', { n: 2, most: 25 })).waitFor();
  await a.page.waitForTimeout(150);
  await a.shot('s5-many');
  await a.page.getByText(like('photoDataKept')).scrollIntoViewIfNeeded();
  await a.shot('s5-many-below', { deep: false });
  await a.press(t('allFiles', { n: 30 }));
  if ((await a.page.getByRole('dialog').getByRole('listitem').count()) !== 30) a.fail('not all 30 files show');
  await a.context.close();
  // Folders of 0.2.7 that lie only here: one tap, and nobody asks any more.
  const b = await openApp(size, mode, 'made-up=old');
  await b.page.getByText(t('changesOld')).waitFor();
  await b.shot('s6-old-folders');
  await b.press(t('saveList', { qort: (0.01).toLocaleString(locale(), { minimumFractionDigits: 2 }) }));
  await b.page.getByText(t('listSaved')).waitFor();
  await b.shot('s6-saved', { deep: false });
  if (await b.page.getByText(t('changesOld')).count() || await b.page.getByText(like('changes')).count()) b.fail('it still offers to save the old folders');
  await b.context.close();
}

const work = () => sizes.flatMap((size) => modes.flatMap((mode) => [...(SIZES[size].search ? [] : [mine]), group, ...(['tab', 'narrow', 'phone'].includes(size) ? [states] : [])].map((run) => ({ name: `${size} ${mode} ${run.name}`, run: () => run(size, mode) })))).filter((job) => job.name.includes(option('only', '')));
const started = Date.now();
for (language of languages) {
  await speak(language);
  const jobs = work();
  await Promise.all(
    Array.from({ length: Number(option('at-once', '4')) }, async () => {
      for (let job = jobs.shift(); job; job = jobs.shift()) {
        try {
          await job.run();
        } catch (e) {
          problems.push(`${job.name} ${language}: STOPPED: ${String(e.message ?? e).split('\n').slice(0, 4).join(' ')}`);
        }
      }
    }),
  );
}
await browser.close();
closeServer();
console.log(`${pictures} pictures in ${out}, ${Math.round((Date.now() - started) / 1000)} s`);
console.log(problems.length ? `${problems.length} problems:\n${[...new Set(problems)].join('\n')}` : 'No problems.');
process.exit(problems.length ? 1 : 0);
