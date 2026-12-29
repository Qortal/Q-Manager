#!/usr/bin/env node
/**
 * Coming from 0.2.7, in a real browser: what the old version left on the device and on QDN is put back
 * into an empty browser, then the built app starts at the same address and has to show all of it.
 *
 *   npm run build && node e2e/old-data.mjs [--old <folder with a build of 0.2.7>] [--electron <program>] [--only C6] [--out folder]
 *
 * With --old that version makes the data itself, looks at it again afterwards, and what it wrote is
 * kept in e2e/old-data.json for the runs without it. With --electron everything runs in the browser of
 * that Electron, as in an older Hub. Nothing here reaches a node or a Hub.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { draw } from '../src/source/madeUp/pictures.ts';
import { tune } from '../src/source/madeUp/sound.ts';
import { folder, GARDEN, HARBOUR, keyNo, makeWorld, ME, oldFile, oldList, seal, to64 } from '../src/test/world.ts';
import { device as openDevice, option, root, runJobs, startChecks } from './browser.mjs';

const OLD = option('old') && path.resolve(option('old'));
const KEPT = path.join(root, 'e2e', 'old-data.json');
const out = path.resolve(option('out') || path.join(root, 'e2e', 'shots'));
mkdirSync(out, { recursive: true });

const check = await startChecks(['--autoplay-policy=no-user-gesture-required']);
const device = (name, world, size) => openDevice(check, name, world, { ...size, old: OLD, oldHub });

/** What the old version asks its Hub for and the new one doesn't (yet). Its files really land on the stand-in QDN. */
function oldHub(world) {
  let n = 0;
  const data = (r) => Uint8Array.from(Buffer.from(r.data64 ?? r.base64 ?? r.file?.data64 ?? r.blob?.data64 ?? '', 'base64'));
  const find = (r) => world.things.find((x) => x.service === r.service && x.owner === r.name && x.id === r.identifier);
  const publish = (r) => {
    world.things = world.things.filter((x) => x !== find(r));
    const name = r.filename ?? r.file?.name;
    world.things.push({ service: r.service, owner: r.name, id: r.identifier, data: data(r), files: name ? [name] : undefined, type: r.file?.type || undefined, at: Date.UTC(2026, 10, 3) });
    return { type: 'ARBITRARY', signature: `signature${++n}`, name: r.name, service: r.service, identifier: r.identifier };
  };
  return {
    GET_ACCOUNT_NAMES: () => world.names.map((name) => ({ name, owner: ME })),
    GET_PRIMARY_NAME: () => world.names[0],
    IS_USING_PUBLIC_NODE: () => false,
    ENCRYPT_DATA: (r) => to64(seal.forMe(data(r))),
    ENCRYPT_DATA_WITH_SHARING_KEY: (r) => to64(seal.withKey(data(r), keyNo(++n))),
    ENCRYPT_QORTAL_GROUP_DATA: (r) => to64(seal.forGroup(data(r), r.groupId)),
    PUBLISH_QDN_RESOURCE: publish,
    PUBLISH_MULTIPLE_QDN_RESOURCES: (r) => r.resources.map(publish),
    GET_QDN_RESOURCE_PROPERTIES: (r) => ({ filename: find(r)?.files?.[0], mimeType: find(r)?.type, size: find(r)?.data.length }),
    FETCH_QDN_RESOURCE: (r) => to64(find(r)?.data ?? ''),
  };
}

const world = (things = [], more = {}) =>
  makeWorld({ names: ['Mara Lind', 'Mara Fotos'], primary: 'Mara Lind', groups: [HARBOUR, GARDEN], members: { 812: [{ member: ME, primaryName: 'Mara Lind' }, { member: 'QLea', primaryName: 'Lea Brandt' }], 640: [{ member: ME }] }, things, ...more });
const open = (page, name) => page.getByRole('button', { name: `Open ${name}`, exact: true });
const inFolder = (page, name) => page.getByRole('button', { name: `Open the folder ${name}`, exact: true });

// ---- 0.2.7 makes folders and files ----------------------------------------------------------------
if (OLD) {
  const qdn = world();
  const a = await device('0.2.7', qdn);
  const upload = (name, text) => ({ name, mimeType: name.endsWith('.png') ? 'image/png' : 'text/plain', buffer: Buffer.from(text) });
  const publish = async (page, files) => {
    await page.getByText('Publish files').click();
    await page.locator('input[type=file]').last().setInputFiles(files);
    await page.waitForTimeout(250);
    await page.getByText('Publish all').click();
    await page.waitForTimeout(700);
    await page.locator('[aria-label=close]').first().click();
    await page.waitForTimeout(400);
  };
  const makeFolder = async (page, name) => {
    await page.getByText('+Folder').click();
    await page.locator('[role=dialog] input').fill(name);
    await page.getByRole('button', { name: /save/i }).click();
    await page.waitForTimeout(350);
  };
  const tab = async (page, name) => {
    await page.getByText(new RegExp(`^\\s*${name}\\s*$`, 'i')).first().click();
    await page.waitForTimeout(400);
  };
  const page = await a.visit('', true);
  await page.getByText('+Folder').waitFor();
  await page.waitForTimeout(500);
  await makeFolder(page, 'Trips');
  await publish(page, [upload('Fjord in the morning.txt', 'Below the glacier'), upload('notes.txt', 'Tent, stove, rope')]);
  await page.getByText('notes.txt').first().click({ button: 'right' });
  await page.getByRole('menuitem', { name: /^pin/i }).click();
  await page.waitForTimeout(350);
  await page.getByText('Trips').first().dblclick();
  await page.waitForTimeout(400);
  await makeFolder(page, 'Norway');
  await publish(page, [upload('Boat.txt', 'The boat leaves at seven')]);
  await tab(page, 'private');
  await makeFolder(page, 'Papers');
  await page.getByText('Papers').first().dblclick();
  await page.waitForTimeout(400);
  await publish(page, [upload('plan.txt', 'the secret plan')]);
  await tab(page, 'groups');
  for (const [group, name, text] of [['Garden club', 'beds.txt', 'Beans along the wall'], ['Harbour walk', 'walk.txt', 'Along the pier']]) {
    await page.locator('#id-manager-groups').click();
    await page.getByRole('option', { name: group }).click();
    await page.waitForTimeout(400);
    await publish(page, [upload(name, text)]);
  }
  await page.waitForTimeout(1200);
  const kept = await a.dump();
  // "Publish update": the copy of the list goes to QDN.
  await page.locator('[aria-label="QDN backup is out of date"] button').click();
  await page.waitForTimeout(400);
  await page.getByRole('button', { name: /publish update/i }).click();
  await page.waitForTimeout(900);
  await page.close();
  const things = qdn.things.map((x) => ({ ...x, data: Buffer.from(x.data).toString('base64') }));
  const backup = things.filter((x) => x.id === 'q-manager-filesystem-v1');
  if (backup.length !== 1) a.fail('it saved no copy of its list');
  writeFileSync(KEPT, `${JSON.stringify({ device: kept, things: things.filter((x) => !backup.includes(x)), backup: backup[0] }, null, 1)}\n`);
  await a.close();
}

// ---- the new version in its place -----------------------------------------------------------------
const kept = JSON.parse(readFileSync(KEPT, 'utf8'));
const bytes = (x) => ({ ...x, data: Uint8Array.from(Buffer.from(x.data, 'base64')) });
const things = kept.things.map(bytes);
const backup = bytes(kept.backup);

/** All folders and files, each where it was, and what is in them. */
async function showsEverything(page, fail) {
  await inFolder(page, 'Trips').waitFor();
  const rows = async () => page.getByRole('button', { name: /^Open / }).evaluateAll((all) => all.map((b) => b.getAttribute('aria-label').replace(/^Open /, '')));
  const expect = async (where, wanted) => {
    const there = await rows();
    if (JSON.stringify([...there].sort()) !== JSON.stringify([...wanted].sort())) fail(`${where} shows ${there.join(', ')} instead of ${wanted.join(', ')}`);
  };
  // 0.2.7 itself puts _ in the place of every space.
  await expect('the top', ['the folder Trips', 'the folder Papers', 'Fjord_in_the_morning.txt', 'notes.txt']);
  if (!(await page.getByRole('heading', { name: 'Pinned' }).count())) fail('the pin is gone');
  await inFolder(page, 'Trips').click();
  await expect('Trips', ['the folder Norway', 'Boat.txt']);
  await open(page, 'Boat.txt').click();
  await page.getByText('The boat leaves at seven').waitFor();
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'My files' }).last().click();
  await inFolder(page, 'Papers').click();
  await expect('Papers', ['plan.txt']);
  await open(page, 'plan.txt').click();
  await page.getByText('the secret plan').waitFor();
  await page.getByRole('button', { name: 'Close' }).click();
  for (const [group, name, text] of [['Harbour walk', 'walk.txt', 'Along the pier'], ['Garden club', 'beds.txt', 'Beans along the wall']]) {
    await page.getByRole('button', { name: new RegExp(`^${group}`) }).click();
    await open(page, name).click();
    await page.getByText(text).waitFor();
    await page.getByRole('button', { name: 'Close' }).click();
  }
}

const only = { GET_USER_ACCOUNT: 1 };
const jobs = {
  'C1 C11: folders only on the device': async (name) => {
    const a = await device(name, world(things));
    await a.putBack(kept.device);
    const before = await a.dump();
    if (JSON.stringify(before) !== JSON.stringify(kept.device)) a.fail('the test did not put everything back');
    const page = await a.visit();
    await showsEverything(page, a.fail);
    await page.close();
    if (JSON.stringify(await a.dump()) !== JSON.stringify(before)) a.fail('something in the old storage changed');
    if (a.calls.some((c) => !only[c.action])) a.fail(`asked Hub for ${a.calls.map((c) => c.action).join(', ')}`);
    if (OLD) {
      const back = await a.visit('', true);
      await back.getByText('+Folder').waitFor();
      await back.getByText('Trips').first().waitFor();
      await back.getByText('notes.txt').first().waitFor();
    }
    await a.close();
  },
  'C1: saved with one tap, they are there on another device': async (name) => {
    const qdn = world(things);
    const a = await device(name, qdn);
    await a.putBack(kept.device);
    const page = await a.visit();
    await page.getByRole('button', { name: 'Save for 0.01 QORT' }).click();
    await page.getByText('Your list is saved to QDN').waitFor();
    if (await page.getByText(/are only on this device/).count()) a.fail('it still offers to save them');
    const sent = a.calls.filter((c) => c.action.startsWith('PUBLISH'));
    if (sent.length !== 1 || sent[0].resources.length !== 1) a.fail('it published more than the list');
    if (JSON.stringify(await a.dump()) !== JSON.stringify(kept.device)) a.fail('something in the old storage changed');
    await a.close();
    const b = await device(`${name}, the other one`, qdn);
    await showsEverything(await b.visit(), b.fail);
    await b.close();
  },
  'C2: only the second copy': async (name) => {
    const a = await device(name, world(things));
    await a.putBack({ local: kept.device.local });
    await showsEverything(await a.visit(), a.fail);
    await a.close();
  },
  'C12 C14: an empty storage': async (name) => {
    const a = await device(name, world(things));
    const page = await a.visit();
    await page.getByText(/folders of your earlier Q-Manager were not found here/).waitFor();
    await open(page, 'Boat.txt').waitFor();
    await open(page, 'Private file').click();
    await page.getByText('the secret plan').waitFor();
    if ((await a.databases()).includes('FileSystemDB')) a.fail('looking for the old database made one');
    await a.close();
  },
  'C13: an empty storage and the copy on QDN': async (name) => {
    const a = await device(name, world([...things, backup]));
    await showsEverything(await a.visit(), a.fail);
    await a.close();
  },
  'C6: 0.2.7 started on a new device before, and wrote an empty list': async (name) => {
    const a = await device(name, world([...things, backup]));
    if (OLD) {
      const old = await a.visit('', true);
      await old.getByText('+Folder').waitFor();
      await old.waitForTimeout(700);
      await old.close();
      if (!(await a.dump()).version) a.fail('0.2.7 wrote no list');
    } else await a.putBack({ version: 2, stores: { fileSystemQManager: [oldList({}, Date.now())], privateResourceIndex: [] }, local: {} });
    await showsEverything(await a.visit(), a.fail);
    await a.close();
  },
  'C3 C4 C5: lists of older versions, and broken ones': async (name) => {
    const list = (folderName, updatedAt) => oldList({ public: [folder('Root', folder(folderName, oldFile('Boat.txt')))] }, updatedAt);
    const key = `q-manager-filesystem-v1:${ME}`;
    const shapes = {
      'database version 1, without a date': [{ version: 1, stores: { fileSystemQManager: [{ address: ME, data: list('Old').data }] } }, 'Old'],
      'the copy is newer': [{ version: 2, stores: { fileSystemQManager: [list('A', 5)], privateResourceIndex: [] }, local: { [key]: JSON.stringify(list('B', 9)) } }, 'B'],
      'equally old: the database': [{ version: 2, stores: { fileSystemQManager: [list('A', 7)], privateResourceIndex: [] }, local: { [key]: JSON.stringify(list('B', 7)) } }, 'A'],
      'a broken copy': [{ version: 2, stores: { fileSystemQManager: [list('A', 7)], privateResourceIndex: [] }, local: { [key]: '{"version":2,"upda' } }, 'A'],
    };
    await Promise.all(
      Object.entries(shapes).map(async ([shape, [storage, where]]) => {
        const a = await device(`${name}, ${shape}`, world(things));
        await a.putBack(storage);
        const page = await a.visit();
        await inFolder(page, where).click();
        await open(page, 'Boat.txt').waitFor();
        await a.close();
      }),
    );
  },
  'C17: the first start comes from a group’s chat': async (name) => {
    const a = await device(name, world(things));
    await a.putBack(kept.device);
    const page = await a.visit('groupId=812');
    await open(page, 'walk.txt').waitFor();
    await page.getByRole('button', { name: 'My files', exact: true }).click();
    await inFolder(page, 'Trips').waitFor();
    await a.close();
  },
  'C18: 2,000 files in 200 folders': async (name) => {
    const many = Array.from({ length: 2000 }, (_, i) => ({ service: 'DOCUMENT', owner: 'Mara Lind', id: `q-manager-858-${String(i).padStart(10, '0')}`, data: `the text of file number ${i}`, at: Date.UTC(2026, 0, 1) + i * 3_600_000 }));
    const folders = Array.from({ length: 200 }, (_, i) => folder(`Folder ${i}`, ...many.slice(i * 9, i * 9 + 9).map((x, j) => oldFile(`File ${i * 9 + j}.txt`, { identifier: x.id }))));
    const a = await device(name, world(many));
    const list = oldList({ public: [folder('Root', ...folders, ...many.slice(1800).map((x, i) => oldFile(`Loose ${i}.txt`, { identifier: x.id })))] });
    await a.putBack({ version: 2, stores: { fileSystemQManager: [list], privateResourceIndex: [] }, local: {} });
    const page = await a.visit();
    const start = Date.now();
    await inFolder(page, 'Folder 0').waitFor();
    if (Date.now() - start > 3000) a.fail(`the first look took ${Date.now() - start} ms`);
    // Only what is near the window is drawn, so one looks further down for the rest.
    const seen = new Set();
    for (let y = 0; y < (await page.evaluate(() => document.documentElement.scrollHeight)); y += 700) {
      await page.evaluate((to) => window.scrollTo(0, to), y);
      await page.waitForTimeout(20);
      for (const label of await page.getByRole('button', { name: /^Open / }).evaluateAll((all) => all.map((b) => b.getAttribute('aria-label')))) seen.add(label);
    }
    for (const [what, all] of [[/^Open the folder Folder \d+$/, 200], [/^Open Loose /, 200]]) if ([...seen].filter((label) => what.test(label)).length !== all) a.fail(`not all ${all} of ${what} are there`);
    await a.close();
  },
};

// ---- real pictures and sound from QDN ---------------------------------------------------------------
const studio = await check.browser.newPage({ viewport: { width: 1200, height: 800 } });
const photo = async (scene) => {
  await studio.setContent(`<body style="margin:0">${draw(scene)}`);
  return Uint8Array.from(await studio.screenshot({ type: 'jpeg', quality: 80 }));
};
const day = (d) => Date.UTC(2026, 11, d, 9, 30);
const picture = async (id, scene, name, more = {}) => ({ service: 'IMAGE', owner: 'Mara Lind', id, data: await photo(scene), files: [name], type: 'image/jpeg', at: day(20), ...more });
const full = [
  ...things.map((x, i) => ({ ...x, at: day(3 + i) })),
  await picture('q-manager-858-aB3dE5gH7j', 'dusk', 'Harbour at dusk.jpg', { at: day(27) }),
  await picture('q-manager-858-bB3dE5gH7j', 'lighthouse', 'Lighthouse.jpg', { at: day(24) }),
  await picture('p-q-manager-858-cB3dE5gH7j', 'cabin', '', { service: 'IMAGE_PRIVATE', files: undefined, type: undefined, data: seal.withKey(await photo('cabin'), keyNo(9)), at: day(22) }),
  { service: 'AUDIO', owner: 'Mara Fotos', id: 'q-manager-858-dB3dE5gH7j', data: new Uint8Array(await tune([[440, 0.4], [554, 0.4], [659, 0.8]]).arrayBuffer()), files: ['Bell of the harbour.wav'], type: 'audio/wav', at: day(21) },
  await picture('grp-q-manager_0_group_812_eB3dE5gH7j', 'friends', '', { service: 'DOCUMENT', owner: 'Lea Brandt', files: ['Everyone at the pier.jpg'], data: seal.forGroup(await photo('friends'), 812), at: day(26) }),
  { service: 'WEBSITE', owner: 'Mara Lind', id: '', data: 'x'.repeat(5000), title: 'My garden', at: day(12) },
  await picture('qblog_post_picture_1', 'garden', 'garden.jpg', { title: 'The garden in June', at: day(18) }),
];
await studio.close();

const looks = async (name, size, prefix) => {
  const a = await device(name, world(full), size);
  await a.putBack(kept.device);
  const page = await a.visit();
  const shot = (what) => page.screenshot({ path: path.join(out, `qdn-${prefix}-${what}.png`) });
  const drawn = (label) => page.waitForFunction((n) => [...document.querySelectorAll('li')].find((li) => li.querySelector(`[aria-label="Open ${n}"]`))?.querySelector('img')?.naturalWidth > 0, label);
  await drawn('Harbour at dusk.jpg');
  await drawn('Lighthouse.jpg');
  await shot('1-my-files');
  // The sealed photo has no small picture until it was opened, and then its kind is known, too.
  await open(page, 'Private file').click();
  await page.waitForFunction(() => document.querySelector('[role=dialog] main img')?.naturalWidth === 1200);
  await shot('2-private-photo');
  await page.getByRole('button', { name: 'Close' }).click();
  await drawn('Private file');
  // Sound plays from the node's own address, bit by bit.
  await open(page, 'Bell of the harbour.wav').click();
  const player = page.locator('[role=dialog] audio');
  await player.waitFor();
  await page.waitForFunction(() => document.querySelector('[role=dialog] audio')?.duration > 1);
  if (!/\/arbitrary\/AUDIO\/Mara%20Fotos\/q-manager-858-dB3dE5gH7j\?v=\d+$/.test(await player.evaluate((el) => el.src))) a.fail('the sound is loaded whole instead of played from the node');
  await player.evaluate((el) => el.play());
  await page.waitForFunction(() => document.querySelector('[role=dialog] audio')?.currentTime > 0.05);
  await shot('3-sound');
  await page.getByRole('button', { name: 'Close' }).click();
  if (size.touch) await page.getByRole('navigation', { name: 'Places' }).getByRole('button', { name: 'Groups' }).click();
  await page.getByRole('button', { name: /^Harbour walk/ }).click();
  await open(page, 'Everyone at the pier.jpg').click();
  await page.waitForFunction(() => document.querySelector('[role=dialog] main img')?.naturalWidth === 1200);
  await page.getByRole('button', { name: 'Close' }).click();
  await drawn('Everyone at the pier.jpg');
  // The circle of the last tap fades.
  await page.waitForTimeout(700);
  await shot('4-group');
  if (a.calls.some((c) => !only[c.action])) a.fail(`asked Hub for ${a.calls.map((c) => c.action).join(', ')}`);
  await a.close();
};
jobs['pictures and sound, in a tab'] = (name) => looks(name, {}, 'tab');
jobs['pictures and sound, on a phone'] = (name) => looks(name, { width: 390, height: 844, touch: true, scale: 2 }, 'phone');

await runJobs(check, jobs);
