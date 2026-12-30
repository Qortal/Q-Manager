#!/usr/bin/env node
/**
 * Adding files and saving names and folders, in a real browser: with its own storage, its own sealing,
 * files from the disk, and a Hub that takes what is published. What one device sent has to be there on
 * another one, and nothing may get lost when the app is closed on the way.
 *
 *   npm run build && node e2e/saving.mjs [--electron <program>] [--only closed]
 *
 * Nothing here reaches a node or a Hub.
 */
import { answerHub, GARDEN, HARBOUR, makeWorld, ME, openLink, textOf } from '../src/test/world.ts';
import { device as openDevice, runJobs, startChecks } from './browser.mjs';

const HOME = 'node.home';
const check = await startChecks([`--host-resolver-rules=MAP ${HOME} 127.0.0.1`]);
const device = (name, world, more) => openDevice(check, name, world, more);

const world = (more = {}) => makeWorld({ names: ['Mara Lind', 'Mara Fotos'], primary: 'Mara Lind', groups: [HARBOUR, GARDEN], members: { 812: [{ member: ME, primaryName: 'Mara Lind' }, { member: 'QLea', primaryName: 'Lea Brandt' }], 640: [{ member: ME }] }, ...more });
const open = (page, name) => page.getByRole('button', { name: `Open ${name}`, exact: true });
const inFolder = (page, name) => page.getByRole('button', { name: `Open the folder ${name}`, exact: true });
const text = (name, content) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(content) });
const pick = (page, files) => page.getByTestId('pick').setInputFiles(files);
const publish = async (page, n) => {
  await page.getByRole('button', { name: n === 1 ? 'Publish 1 file' : `Publish ${n} files`, exact: true }).click();
  await page.getByText(n === 1 ? '1 file is published' : `${n} files are published`, { exact: true }).waitFor();
};
const reads = async (page, name, content) => {
  await open(page, name).click();
  await page.getByText(content).waitFor();
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('dialog').waitFor({ state: 'detached' });
};
/** As when a tab in Hub is closed: the app hears of it. */
const leave = async (page) => {
  await page.goto('about:blank');
  await page.close();
};
const thing = (qdn, begins) => qdn.things.filter((x) => x.id.startsWith(begins));

/** A photo as a camera makes it: with its place, turned by a quarter. */
const studio = await check.browser.newPage({ viewport: { width: 640, height: 400 } });
await studio.setContent('<body style="margin:0;background:linear-gradient(90deg,#c33 50%,#36c 50%)">');
const plain = await studio.screenshot({ type: 'jpeg', quality: 90 });
await studio.setContent('<body style="margin:0;background:#2a4">');
const green = { name: 'Harbour, greener.jpg', mimeType: 'image/jpeg', buffer: await studio.screenshot({ type: 'jpeg', quality: 90 }) };
await studio.close();
const exif = [0x49, 0x49, 42, 0, 8, 0, 0, 0, 1, 0, 0x12, 1, 3, 0, 1, 0, 0, 0, 6, 0, 0, 0, 0, 0, 0, 0, ...Buffer.from('GPS 60 23 N BERGEN')];
const photo = { name: 'Harbour.jpg', mimeType: 'image/jpeg', buffer: Buffer.concat([plain.subarray(0, 2), Buffer.from([0xff, 0xe1, 0, exif.length + 8, ...Buffer.from('Exif\0\0'), ...exif]), plain.subarray(2), Buffer.from('BERGEN')]) };

const jobs = {
  'private files, sealed here and opened on another device': async (name) => {
    const qdn = world();
    const a = await device(name, qdn);
    const page = await a.visit();
    await page.getByRole('button', { name: 'Add files' }).first().waitFor();
    await pick(page, [photo, text('Packing.txt', 'Tent, stove, rope')]);
    await publish(page, 2);
    // Its small picture is there at once, without opening it.
    await page.waitForFunction(() => [...document.querySelectorAll('main li img')].some((i) => i.naturalWidth > 0));
    const all = qdn.things.map((x) => `${textOf(Uint8Array.from(x.data))} ${JSON.stringify({ ...x, data: '' })}`).join();
    for (const word of ['Harbour', 'Packing', 'stove', 'BERGEN', 'jpeg']) if (all.includes(word)) a.fail(`"${word}" can be read on QDN`);
    if (a.calls.filter((c) => c.action.startsWith('PUBLISH')).length !== 1) a.fail('it asked more than once');
    await a.close();

    const b = await device(`${name}, the other one`, qdn);
    const other = await b.visit();
    await reads(other, 'Packing.txt', 'Tent, stove, rope');
    await open(other, 'Harbour.jpg').click();
    // Turned as the camera held it.
    await other.waitForFunction(() => document.querySelector('[role=dialog] main img')?.naturalHeight === 640);
    await b.close();
  },
  'the next start shows everything before the node has answered, small pictures too': async (name) => {
    const a = await device(name, world());
    let page = await a.visit();
    await page.getByRole('button', { name: 'Add files' }).first().waitFor();
    await pick(page, [photo, text('Packing.txt', 'Tent, stove, rope')]);
    await publish(page, 2);
    const small = () => [...document.querySelectorAll('main li img')].some((i) => i.naturalWidth > 0);
    await page.waitForFunction(small);
    // Two seconds after the last news it notes down what it knows.
    await page.waitForTimeout(3000);
    const kept = await page.evaluate(async () => {
      const db = await new Promise((done) => (indexedDB.open('q-manager-2').onsuccess = (e) => done(e.target.result)));
      const all = await new Promise((done) => (db.transaction('things').objectStore('things').getAll().onsuccess = (e) => done(e.target.result)));
      db.close();
      return all.map((x) => (typeof x === 'string' ? x : x.data ? new TextDecoder('latin1').decode(x.data) : JSON.stringify(x)));
    });
    // The key, what the app knows, what it saved just now, and one small picture.
    if (kept.length !== 4) a.fail(`it lies there wrongly: ${kept.map((x) => x.length)}`);
    for (const word of ['Harbour', 'Packing', 'qmp_', 'webp', 'Mara']) if (kept.join().includes(word)) a.fail(`"${word}" can be read on the device`);
    await page.close();

    await a.context.route(/\/(arbitrary|names|groups|addresses|transactions)\//, () => undefined);
    page = await a.visit();
    await open(page, 'Packing.txt').waitFor();
    await page.waitForFunction(small);
    await a.close();
  },
  'a newer version opens from the links that are out, here and on another device': async (name) => {
    const qdn = world();
    const a = await device(name, qdn);
    const page = await a.visit();
    await page.getByRole('button', { name: 'Add files' }).first().waitFor();
    await pick(page, [photo, text('Packing.txt', 'Tent, stove, rope')]);
    await publish(page, 2);
    await page.evaluate(() => void (navigator.clipboard.writeText = async (link) => void (window.copied = link)));
    const menu = async (file, what) => {
      await page.getByRole('button', { name: `More about ${file}` }).click();
      await page.getByRole('menuitem', { name: what }).click();
    };
    const replace = async (file, newer) => {
      await menu(file, 'Replace with a newer version…');
      await page.getByTestId('pick-newer').setInputFiles(newer);
      await page.getByRole('region', { name: 'The new version' }).getByText(newer.name).waitFor();
      await page.getByRole('button', { name: 'Replace', exact: true }).click();
      await page.getByText('1 file is published', { exact: true }).waitFor();
    };
    await menu('Packing.txt', 'Copy link');
    const link = await (await page.waitForFunction(() => window.copied)).jsonValue();
    if (openLink(qdn, link).content !== 'Tent, stove, rope') a.fail('the link opens something else from the start');
    await replace('Packing.txt', text('Packing, short.txt', 'Only the rope this time'));
    if (openLink(qdn, link).content !== 'Only the rope this time') a.fail('the link that is out doesn’t open the newer version');
    await reads(page, 'Packing.txt', 'Only the rope this time');

    // The small picture changes with it, without opening the file.
    const colour = () => {
      const img = document.querySelector('main li img');
      if (!img?.naturalWidth) return '';
      const pen = new OffscreenCanvas(1, 1).getContext('2d');
      pen.drawImage(img, 0, 0, 1, 1);
      const [red, greenish] = pen.getImageData(0, 0, 1, 1).data;
      return greenish > 1.5 * red ? 'green' : 'other';
    };
    if ((await (await page.waitForFunction(colour)).jsonValue()) !== 'other') a.fail('the photo is green from the start');
    await replace('Harbour.jpg', green);
    await page.waitForFunction(`(${colour})() === 'green'`);
    if (thing(qdn, 'qmp_').length !== 2) a.fail('there are more or fewer than two files');
    await a.close();

    const b = await device(`${name}, the other one`, qdn);
    const other = await b.visit();
    await reads(other, 'Packing.txt', 'Only the rope this time');
    await open(other, 'Harbour.jpg').click();
    await other.waitForFunction(() => document.querySelector('[role=dialog] main img')?.naturalWidth === 640);
    await b.close();
  },
  'a public photo goes out without its place': async (name) => {
    const qdn = world();
    const a = await device(name, qdn);
    const page = await a.visit();
    await page.getByRole('button', { name: 'Add files' }).first().waitFor();
    await pick(page, [photo]);
    await page.getByRole('radio', { name: /Everybody/ }).click();
    await publish(page, 1);
    const [there] = thing(qdn, 'qmf_').filter((x) => x.service === 'IMAGE');
    if (!there || there.files?.[0] !== 'Harbour.jpg' || there.type !== 'image/jpeg') a.fail('it lies there wrongly');
    if (textOf(Uint8Array.from(there.data)).includes('BERGEN')) a.fail('its place can be read');
    await open(page, 'Harbour.jpg').click();
    await page.waitForFunction(() => document.querySelector('[role=dialog] main img')?.naturalHeight === 640);
    await a.close();
  },
  'names and folders wait here, are there after a new start, and go to QDN with one tap': async (name) => {
    const qdn = world();
    const a = await device(name, qdn);
    let page = await a.visit();
    await page.getByRole('button', { name: 'Add files' }).first().waitFor();
    await pick(page, [text('One.txt', 'the first one'), text('Two.txt', 'the second one')]);
    await publish(page, 2);
    await page.getByRole('button', { name: 'New folder' }).click();
    await page.getByRole('dialog').getByRole('textbox').fill('Trips');
    await page.getByRole('button', { name: 'Create' }).click();
    await inFolder(page, 'Trips').waitFor();
    await page.getByRole('button', { name: 'More about One.txt' }).click();
    await page.getByRole('menuitem', { name: 'Rename' }).click();
    await page.getByRole('dialog').getByRole('textbox').fill('First.txt');
    await page.getByRole('dialog').getByRole('button', { name: 'Rename' }).click();
    await page.getByRole('button', { name: 'More about First.txt' }).click();
    await page.getByRole('menuitem', { name: 'Move to…' }).click();
    await page.getByRole('dialog').getByText('Trips').click();
    await page.getByRole('button', { name: 'Move here' }).click();
    await page.getByText('2 changes are only on this device').waitFor();
    await page.close();

    page = await a.visit();
    await page.getByText('2 changes are only on this device').waitFor();
    await inFolder(page, 'Trips').click();
    await reads(page, 'First.txt', 'the first one');
    await page.getByRole('button', { name: 'Save for 0.01 QORT' }).click();
    await page.getByText('Your list is saved to QDN').waitFor();
    await page.close();
    page = await a.visit();
    await inFolder(page, 'Trips').waitFor();
    if (await page.getByText(/only on this device/).count()) a.fail('it still waits after a new start');
    await a.close();

    const b = await device(`${name}, the other one`, qdn);
    const other = await b.visit();
    await inFolder(other, 'Trips').click();
    await reads(other, 'First.txt', 'the first one');
    await b.close();
  },
  'closed while Hub publishes: the names come back, nothing goes twice': async (name) => {
    const qdn = world();
    const a = await device(name, qdn);
    let go = () => undefined;
    const mayGo = new Promise((ready) => (go = ready));
    let asked = () => undefined;
    const isAsked = new Promise((ready) => (asked = ready));
    let done = () => undefined;
    const isDone = new Promise((ready) => (done = ready));
    let page = await a.visit('', false, {
      PUBLISH_MULTIPLE_QDN_RESOURCES: async (request, tell) => {
        asked();
        await mayGo;
        return answerHub(qdn, request, tell).finally(done);
      },
    });
    await page.getByRole('button', { name: 'Add files' }).first().waitFor();
    await pick(page, [text('One.txt', 'the first one'), text('Two.txt', 'the second one')]);
    await page.getByRole('button', { name: 'Publish 2 files' }).click();
    await isAsked;
    await page.getByText('Keep Q-Manager open until it is done.').waitFor();
    await leave(page);

    // Hub hasn't got to it yet when the app is opened again.
    page = await a.visit();
    await page.getByText('0 of 2 published, 2 are missing').waitFor();
    // Which ones, so that they can be added again.
    await page.getByText('One.txt, Two.txt').waitFor();
    await leave(page);
    go();
    await isDone;
    page = await a.visit();
    await page.getByText('2 files are published', { exact: true }).waitFor();
    await reads(page, 'Two.txt', 'the second one');
    if (a.calls.filter((c) => c.action.startsWith('PUBLISH')).length !== 1) a.fail('it was sent twice');
    if (thing(qdn, 'qmp_').length !== 2) a.fail('there are more or fewer than two files');
    await a.close();
  },
  'two windows at once undo nothing of each other': async (name) => {
    const qdn = world();
    const a = await device(name, qdn);
    const [one, two] = [await a.visit(), await a.visit()];
    const makes = async (page, folder) => {
      await page.getByRole('button', { name: 'New folder' }).click();
      await page.getByRole('dialog').getByRole('textbox').fill(folder);
      await page.getByRole('button', { name: 'Create' }).click();
      await inFolder(page, folder).waitFor();
    };
    await makes(one, 'Trips');
    await makes(two, 'Papers');
    await one.getByRole('button', { name: 'Save for 0.01 QORT' }).click();
    await one.getByText('Your list is saved to QDN').waitFor();
    await two.getByRole('button', { name: 'Save for 0.01 QORT' }).click();
    await two.getByText('Your list is saved to QDN').waitFor();
    const again = await a.visit();
    await inFolder(again, 'Trips').waitFor();
    await inFolder(again, 'Papers').waitFor();
    if (await again.getByText(/only on this device/).count()) a.fail('something still waits');
    await a.close();
  },
  // There a browser offers no cryptography of its own and no clipboard.
  'a node in the network at home, on a phone, with a large film': async (name) => {
    const qdn = world();
    const a = await device(name, qdn, { width: 390, height: 844, touch: true, host: HOME });
    const page = await a.visit();
    if (await page.evaluate(() => 'subtle' in crypto && !!crypto.subtle)) a.fail('the test is not on such an address');
    await page.getByRole('button', { name: 'Add files' }).first().waitFor();
    const film = Buffer.alloc(17 * 1024 * 1024, 'film and sound ');
    await pick(page, [{ name: 'Film.txt', mimeType: 'text/plain', buffer: film }, text('Packing.txt', 'Tent, stove, rope')]);
    await publish(page, 2);
    // The windows of an Electron know no touch, and what isn't a phone seals larger files as a whole.
    const phone = await page.evaluate(() => matchMedia('(pointer: coarse)').matches);
    if (phone && !qdn.things.some((x) => x.data.length === film.length)) a.fail('it was not sealed while it was sent');
    if (qdn.things.some((x) => textOf(Uint8Array.from(x.data.slice(0, 5000))).includes('film'))) a.fail('it can be read on QDN');
    await a.close();
    const b = await device(`${name}, the other one`, qdn, { width: 390, height: 844, touch: true, host: HOME });
    const other = await b.visit();
    await reads(other, 'Packing.txt', 'Tent, stove, rope');
    await reads(other, 'Film.txt', /film and sound film and sound/);
    await b.close();
  },
  // It never gets other content under its id: what it is sealed with may be used only once.
  'a large private film gets a newer version as a file of its own, and only then the old one goes': async (name) => {
    const qdn = world();
    const phone = { width: 390, height: 844, touch: true };
    const a = await device(name, qdn, phone);
    const page = await a.visit();
    await page.getByRole('button', { name: 'Add files' }).first().waitFor();
    // The windows of an Electron know no touch, and what isn't a phone seals larger files as a whole.
    if (!(await page.evaluate(() => matchMedia('(pointer: coarse)').matches))) return a.close();
    const film = (words) => ({ name: 'Film.txt', mimeType: 'text/plain', buffer: Buffer.alloc(17 * 1024 * 1024, words) });
    await pick(page, [film('film and sound ')]);
    await publish(page, 1);
    const [{ id: old }] = thing(qdn, 'qmp_');
    await page.getByRole('button', { name: 'More about Film.txt' }).click();
    await page.getByRole('button', { name: 'Replace with a newer version…' }).click();
    await page.getByText('When the new one is on QDN, the old one is deleted. You are asked twice.').waitFor();
    await page.getByTestId('pick-newer').setInputFiles(film('another film '));
    await page.getByRole('button', { name: 'Replace', exact: true }).click();
    await page.getByText('1 file is published · 1 file is deleted', { exact: true }).waitFor();
    const sent = a.calls.filter((c) => c.action.startsWith('PUBLISH')).map((c) => c.resources);
    if (sent.map((r) => r.length).join() !== '2,2,1' || sent[2][0].identifier !== old) a.fail(`it was sent in ${sent.map((r) => r.map((x) => x.identifier).join(' and ')).join(', then ')}`);
    const secrets = sent.flat().flatMap(({ encryption }) => (encryption ? [encryption.key, encryption.iv] : []));
    if (secrets.length !== 4 || new Set(secrets).size !== 4) a.fail('a key or its beginning was used for both');
    const left = thing(qdn, 'qmp_').map((x) => (x.id === old ? x.data.length <= 1 : x.data.length === 17 * 1024 * 1024));
    if (left.join() !== 'true,true') a.fail('the old one is still there, or the new one is not');
    await a.close();
    const b = await device(`${name}, the other one`, qdn, phone);
    const other = await b.visit();
    await reads(other, 'Film.txt', /another film another film/);
    if ((await open(other, 'Film.txt').count()) !== 1) b.fail('there is more than one film');
    await b.close();
  },
  'more than Hub takes at once, in two portions': async (name) => {
    const qdn = world();
    const a = await device(name, qdn);
    const page = await a.visit();
    await page.getByRole('button', { name: 'Add files' }).first().waitFor();
    await pick(page, Array.from({ length: 30 }, (_, i) => text(`Page ${i}.txt`, `the text of page ${i}`)));
    await page.getByText(/Hub asks you 2 times/).waitFor();
    await publish(page, 30);
    const sent = a.calls.filter((c) => c.action.startsWith('PUBLISH')).map((c) => c.resources.length);
    if (sent.join() !== '25,6') a.fail(`it was sent in ${sent.join()}`);
    await a.close();
    const b = await device(`${name}, the other one`, qdn);
    const other = await b.visit();
    await open(other, 'Page 29.txt').waitFor();
    // Only what is near the window is drawn, but each says of how many it is.
    if (!(await other.locator('main li[aria-setsize="30"]').count())) b.fail('not all are there');
    await b.close();
  },
};
await runJobs(check, jobs);
