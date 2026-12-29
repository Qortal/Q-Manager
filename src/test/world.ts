/**
 * A QDN and a Hub for tests, in vitest and in a real browser. They answer like Core and Hub 3.0.3 do.
 * What is sealed looks and is encrypted as Hub does it. Only the keys inside lie open: Hub alone could
 * seal them for an account.
 */
import { ctr } from '@noble/ciphers/aes.js';
import { secretbox } from '@noble/ciphers/salsa.js';

/** Something that is published. */
export interface Thing {
  service: string;
  owner: string;
  id: string;
  data: string | Uint8Array;
  at?: number;
  /** what Core keeps next to a file */
  title?: string;
  description?: string;
  files?: string[];
  type?: string;
  /** READY when it says nothing; a function is asked every time */
  status?: string | (() => { status: string; localChunkCount?: number; totalChunkCount?: number });
}

/** One thing in a call to publish several, as an app hands it over. In a browser check a file comes as base64. */
export interface Resource {
  service: string;
  name: string;
  identifier: string;
  filename?: string;
  title?: string;
  description?: string;
  data64?: string;
  file?: Blob | { name: string; type: string; data64: string };
  encryption?: { encryptionType: string; key: string; iv: string };
}

export interface World {
  things: Thing[];
  names: string[];
  primary?: string;
  /** the name that is chosen in Hub; older ones don't say */
  chosen?: string;
  /** who owns which other name */
  owners: Record<string, string>;
  groups: { groupId: number; groupName: string; isOpen: boolean; memberCount: number }[];
  members: Record<number, { member: string; primaryName?: string }[]>;
  balance: number | null;
  declines: boolean;
  /** gives a status when a question fails, 0 when there is no connection at all */
  fails: (url: string) => number | null;
  /** what becomes of something that is published: it is there, it isn't, or Hub says it isn't and it is all the same */
  fate: (resource: Resource) => 'there' | 'refused' | 'thereAllTheSame';
  /** how a call to publish ends, when it isn't answered like others: the person says no, or nobody answers in time */
  ends?: 'declined' | 'late';
  /** how many publishes of this account wait for a block */
  waiting: number;
}

export const ME = 'QTestAddress111111111111111111111';
export const MY_KEY = 'TestPublicKey1111111111111111111111111111111';
export const HARBOUR = { groupId: 812, groupName: 'Harbour walk', isOpen: false, memberCount: 6 };
export const GARDEN = { groupId: 640, groupName: 'Garden club', isOpen: true, memberCount: 31 };

const bytesOf = (x: string | Uint8Array): Uint8Array => (typeof x === 'string' ? new TextEncoder().encode(x) : x);
export const to64 = (x: string | Uint8Array): string => btoa(Array.from(bytesOf(x), (b) => String.fromCharCode(b)).join(''));
export const from64 = (x: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(x), (c) => c.charCodeAt(0));
export const textOf = (x: Uint8Array): string => new TextDecoder().decode(x);
const joined = (...parts: Uint8Array[]): Uint8Array => Uint8Array.from(parts.flatMap((p) => [...p]));
const random = (length: number): Uint8Array => crypto.getRandomValues(new Uint8Array(length));

/** A file's own key, 32 bytes. */
export const keyNo = (n: number): string => to64(new Uint8Array(32).fill(n));

const FOR_ME = 'qortalGroupEncryptedData';
const LONG_AGO = 'qortalEncryptedData';
/** Which of the group's keys, and the kind of what is in it. */
const FOR_GROUP = '0000000001002';
const groupKey = (group: number): Uint8Array => new Uint8Array(32).map((_, i) => (group >> (8 * (i % 4))) & 255);
/** For whom a file is sealed, with its key: 48 bytes. */
const slotOf = (to: string): Uint8Array => bytesOf(to.slice(0, 16).padEnd(16));

const envelope = (content: Uint8Array, key: Uint8Array, to: string): Uint8Array => {
  const nonce = random(24);
  return joined(bytesOf(FOR_ME), nonce, new Uint8Array(24).fill(7), new Uint8Array(32).fill(8), secretbox(key, nonce).seal(content), slotOf(to), key, Uint8Array.of(1, 0, 0, 0));
};

/** What Hub makes of a file before it goes to QDN. */
export const seal = {
  /** ENCRYPT_DATA_WITH_SHARING_KEY: the file and its key together */
  withKey: (data: string | Uint8Array, key: string, to = ME): Uint8Array => envelope(bytesOf(JSON.stringify({ data: to64(data), key })), from64(key), to),
  /** ENCRYPT_DATA: the file itself */
  forMe: (data: string | Uint8Array, to = ME): Uint8Array => envelope(bytesOf(data), random(32), to),
  /** the oldest form, which needs the public key of whoever sealed it */
  longAgo: (data: string | Uint8Array, by = MY_KEY, to = ME): Uint8Array => bytesOf(LONG_AGO + JSON.stringify({ to, by, plain: to64(data) })),
  /** ENCRYPT_QORTAL_GROUP_DATA */
  forGroup: (data: string | Uint8Array, group: number): Uint8Array => {
    const nonce = random(24);
    return joined(bytesOf(FOR_GROUP), nonce, secretbox(groupKey(group), nonce).seal(bytesOf(data)));
  },
  /** what Hub does with a file while it sends it, and back again */
  stream: (data: Uint8Array, key: string, iv: string): Uint8Array => ctr(from64(key), from64(iv)).encrypt(data),
};

/** Opens what is sealed for `to`, or with this key. */
export function unseal(sealed: Uint8Array, { to = ME, key }: { to?: string; key?: string } = {}): Uint8Array {
  if (!textOf(sealed.subarray(0, 24)).startsWith(FOR_ME)) return no();
  const readers = new DataView(sealed.buffer, sealed.byteOffset, sealed.byteLength).getUint32(sealed.length - 4, true);
  if (readers * 48 > sealed.length) return no();
  const content = sealed.subarray(104, sealed.length - 4 - 48 * readers);
  for (let i = 0; i < readers; i += 1) {
    const slot = sealed.subarray(sealed.length - 4 - 48 * (i + 1)).subarray(0, 48);
    const its = slot.slice(16);
    if (key ? to64(its) === key : textOf(slot.subarray(0, 16)) === textOf(slotOf(to))) return secretbox(its, sealed.slice(24, 48)).open(content);
  }
  return no();
}

export const unsealForGroup = (sealed: Uint8Array, group: number): Uint8Array => (textOf(sealed.subarray(0, 13)) === FOR_GROUP ? secretbox(groupKey(group), sealed.slice(13, 37)).open(sealed.subarray(37)) : no());

/** Core encrypts in blocks and tells the size of that: 32 for one byte. */
const listedSize = (data: Uint8Array): number => 32 + Math.floor(data.length / 16) * 16;

const like = (text: string, part: string): boolean => new RegExp(part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/_/g, '.'), 'i').test(text);
const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const missing = (): Response => json({ error: 404, message: 'not found' }, 404);

export const makeWorld = (change: Partial<World> = {}): World => ({ things: [], names: ['Mara Lind'], owners: {}, groups: [], members: {}, balance: 3.25, declines: false, fails: () => null, fate: () => 'there', waiting: 0, ...change });

function search(world: World, query: URLSearchParams): Response {
  const names = query.getAll('name');
  const id = query.get('identifier');
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  return json(
    world.things
      .filter((x) => x.service === query.get('service') && (!names.length || names.some((n) => same(n, x.owner))) && (!id || like(x.id, id)))
      .map((x) => ({
        name: x.owner,
        service: x.service,
        ...(x.id ? { identifier: x.id } : {}),
        size: listedSize(bytesOf(x.data)),
        created: x.at ?? Date.UTC(2026, 8, 2),
        ...(query.get('includemetadata') === 'true' && x.title ? { metadata: { title: x.title, description: x.description } } : {}),
      })),
  );
}

/** What Core answers. Throws when there is no connection. */
export function answerNode(world: World, url: string): Response {
  const { pathname, searchParams } = new URL(url, 'http://node.test');
  const failed = world.fails(url);
  if (failed === 0) throw new TypeError('Failed to fetch');
  if (failed) return json({ error: failed }, failed);

  const path = pathname.split('/').slice(1).map(decodeURIComponent);
  const thing = (from: number) => world.things.find((x) => x.service === path[from] && x.owner === path[from + 1] && (x.id || 'default') === (path[from + 2] ?? 'default'));
  const start = path.slice(0, 2).join('/');
  if (start === 'names/address') return json(world.names.map((name) => ({ name, owner: path[2] })));
  if (start === 'names/primary') return json(world.primary ? { name: world.primary, owner: path[2] } : { owner: path[2] });
  if (path[0] === 'names') {
    const owner = world.owners[path[1]] ?? (world.names.includes(path[1]) ? ME : '');
    return owner ? json({ name: path[1], owner }) : missing();
  }
  if (start === 'groups/member') return json(world.groups);
  if (start === 'groups/members') return json({ memberCount: world.members[Number(path[2])]?.length ?? 0, members: world.members[Number(path[2])] ?? [] });
  if (path[0] === 'groups') return json([...world.groups, HARBOUR, GARDEN].find((g) => g.groupId === Number(path[1])) ?? { error: 1101 });
  if (start === 'addresses/balance') return json(world.balance);
  if (path.slice(0, 3).join('/') === 'arbitrary/resources/search') return search(world, searchParams);
  if (path.slice(0, 3).join('/') === 'arbitrary/resource/status') {
    const found = thing(3);
    const status = found?.status;
    return json(!found ? { status: 'NOT_PUBLISHED' } : typeof status === 'function' ? status() : { status: status ?? 'READY' });
  }
  if (start === 'arbitrary/metadata') {
    const found = thing(2);
    return found?.title || found?.files ? json({ title: found.title, description: found.description, files: found.files, mimeType: found.type }) : missing();
  }
  if (start === 'transactions/unconfirmed') return json([{ type: 'CHAT' }, ...Array.from({ length: world.waiting }, () => ({ type: 'ARBITRARY' }))]);
  if (path[0] === 'arbitrary') {
    const found = thing(1);
    if (!found || (typeof found.status === 'string' && found.status !== 'READY')) return missing();
    if (found.files && found.files.length > 1) return json({ error: 'filepath is required' }, 400);
    return new Response(bytesOf(found.data) as Uint8Array<ArrayBuffer>, { headers: { 'content-type': found.type ?? 'application/octet-stream' } });
  }
  throw new Error(`The stand-in node knows no ${url}`);
}

const no = (): never => {
  throw new Error('Unable to decrypt');
};

const SEALED_ONLY = /_PRIVATE$/;
const bytesLong = (text = ''): number => bytesOf(text).length;

/** What Hub and Core look at before anybody is asked. */
function refuse(world: World, r: Resource): string | null {
  if (!world.names.includes(r.name)) return `The name ${r.name}, does not belong to the publisher.`;
  if (!r.identifier || bytesLong(r.identifier) > 64) return `Invalid identifier ${r.identifier}`;
  if (!r.file === !r.data64) return 'No data or file provided';
  if (SEALED_ONLY.test(r.service) && (r.file || !new RegExp(`^(${FOR_ME}|${LONG_AGO}|\\d{10})`).test(textOf(from64(r.data64 ?? '').subarray(0, 24))))) return 'Only encrypted data can go into private services';
  if (r.encryption && !(r.file && r.encryption.encryptionType === 'streamed-v1')) return 'Encryption while it is sent needs a file';
  // Core cuts these without a word, so an app has to do it before.
  if (bytesLong(r.title) > 80 || bytesLong(r.description) > 240) return `Title or description of ${r.identifier} is too long`;
  return null;
}

async function put(world: World, r: Resource): Promise<void> {
  const { file } = r;
  const data = !file ? from64(r.data64 ?? '') : 'data64' in file ? from64(file.data64) : new Uint8Array(await file.arrayBuffer());
  const before = world.things.find((x) => x.service === r.service && x.owner === r.name && x.id === r.identifier);
  const name = r.filename ?? (file && 'name' in file ? String(file.name) : '');
  const thing: Thing = { service: r.service, owner: r.name, id: r.identifier, data: r.encryption ? seal.stream(data, r.encryption.key, r.encryption.iv) : data, at: Date.now(), title: r.title, description: r.description, files: name ? [name] : undefined, type: file?.type || undefined };
  world.things = [...world.things.filter((x) => x !== before), thing];
  if (world.balance !== null) world.balance = Math.round((world.balance - 0.01) * 100) / 100;
}

/** Hub publishes one after the other, and tells how far it is. */
async function publishAll(world: World, all: Resource[], tell: (message: unknown) => void): Promise<unknown> {
  for (const r of all) {
    const why = refuse(world, r);
    if (why) throw new Error(why);
  }
  if (world.ends === 'declined') throw 'User declined request';
  const failed: unknown[] = [];
  const done: unknown[] = [];
  for (const r of all) {
    const place = { service: r.service, name: encodeURIComponent(r.name), identifier: encodeURIComponent(r.identifier) };
    const says = (more: Record<string, unknown>) => tell({ action: 'PUBLISH_STATUS', publishLocation: place, chunks: 1, totalChunks: 2, filename: r.filename, requestedHandler: 'UI', ...more });
    says({});
    const fate = world.fate(r);
    if (fate !== 'refused') await put(world, r);
    if (fate !== 'there') failed.push({ reason: 'The node refused the publish', identifier: r.identifier, service: r.service, name: r.name });
    else {
      done.push({ type: 'ARBITRARY', signature: `signature of ${r.identifier}`, identifier: r.identifier });
      if (world.ends !== 'late') says({ chunks: 2, processed: true });
    }
  }
  if (world.ends === 'late') throw new Error('The request timed out');
  if (failed.length) throw { message: 'Some of your publishes have failed.', error: { unsuccessfulPublishes: failed } };
  return done;
}

/** What Hub answers. It throws a text, an object or an Error, as Hub does. `tell` gets what it says meanwhile. */
export async function answerHub(world: World, request: Record<string, unknown>, tell: (message: unknown) => void = () => undefined): Promise<unknown> {
  const given = () => from64(String(request.data64 ?? request.encryptedData));
  const inGroup = () => world.groups.some((g) => g.groupId === request.groupId) || no();
  switch (request.action) {
    case 'DECRYPT_DATA': {
      const long = textOf(given().subarray(0, 24)).startsWith(LONG_AGO);
      if (!long) return to64(unseal(given()));
      const { to, by, plain } = JSON.parse(textOf(given()).slice(LONG_AGO.length)) as Record<string, string>;
      return to !== ME || by !== request.publicKey ? no() : plain;
    }
    case 'DECRYPT_DATA_WITH_SHARING_KEY':
      return (JSON.parse(textOf(unseal(given(), { key: String(request.key) }))) as { data: string }).data;
    case 'DECRYPT_QORTAL_GROUP_DATA':
      return inGroup() && to64(unsealForGroup(given(), Number(request.groupId)));
    case 'ENCRYPT_DATA_WITH_SHARING_KEY':
      return to64(seal.withKey(given(), to64(random(32))));
    case 'ENCRYPT_QORTAL_GROUP_DATA':
      return inGroup() && to64(seal.forGroup(given(), Number(request.groupId)));
    case 'PUBLISH_MULTIPLE_QDN_RESOURCES':
      return publishAll(world, request.resources as Resource[], tell);
    case 'GET_USER_ACCOUNT':
      // Hub answers with a text, not with an Error.
      if (world.declines) throw 'User declined request';
      return { address: ME, publicKey: MY_KEY, ...(world.chosen ? { name: world.chosen, primaryName: world.primary } : {}) };
    case 'CREATE_AND_COPY_EMBED_LINK':
      if (!['type', 'name', 'service', 'identifier'].every((x) => request[x]) || (request.encryptionType === 'private' && !request.key)) throw new Error('Missing fields');
      return 'the link';
    case 'SAVE_FILE':
    case 'OPEN_NEW_TAB':
      return true;
    default:
      throw new Error(`The stand-in Hub knows no ${String(request.action)}`);
  }
}

/** Opens a link the way the chats of Hub 3.0.3, 3.1 and GO do. `group` is the one whose chat is on the screen. */
export function openLink(world: World, link: string, group = -1): { type: string; says: Record<string, string>; content: string } {
  const [type, query = ''] = link.slice('qortal://use-embed/'.length).split('?');
  const pairs = query.split('&').map((pair) => pair.split('='));
  const says = Object.fromEntries(pairs.filter(([key, value]) => key && value).map(([key, value]) => [key, decodeURIComponent(value.replace(/<\/?[^>]+(>|$)/g, ''))]));
  const thing = world.things.find((x) => x.service === says.service && x.owner === says.name && x.id === says.identifier);
  if (!thing) throw new Error('This link leads nowhere');
  const data = bytesOf(thing.data);
  if (says.encryptionType === 'group') return { type, says, content: textOf(unsealForGroup(data, group)) };
  if (says.encryptionType !== 'private') return { type, says, content: textOf(data) };
  return { type, says, content: textOf(from64((JSON.parse(textOf(unseal(data, { key: says.key, to: 'somebody else' }))) as { data: string }).data)) };
}

// ---- lists as 0.2.7 writes them ------------------------------------------------------------------

export const folder = (name: string, ...children: unknown[]) => ({ type: 'folder', name, children });
export const oldFile = (name: string, more: Record<string, unknown> = {}) => ({
  type: 'file',
  name,
  displayName: name,
  mimeType: 'text/plain',
  sizeInBytes: 420,
  qortalName: 'Mara Lind',
  identifier: `pub-q-manager-${name.replace(/\.\w+$/, '').toLowerCase().slice(0, 20)}`,
  service: 'DOCUMENT',
  ...more,
});
export const oldPrivate = (name: string, id: string, more: Record<string, unknown> = {}) => oldFile(name, { service: 'DOCUMENT_PRIVATE', identifier: id, encryptionType: 'private', ...more });

interface Trees {
  public?: unknown[];
  private?: unknown[];
  group?: Record<string, unknown[]>;
}

/** What lies in its database, in the second copy and in the backup. */
export const oldList = ({ public: open = [folder('Root')], private: sealed = [folder('Root')], group = {} }: Trees, updatedAt = Date.UTC(2026, 10, 3), index: Record<string, unknown> = {}) => ({
  address: ME,
  version: 2,
  updatedAt,
  data: { public: open, private: sealed, group },
  privateResourceIndex: { version: 1, updatedAt, entries: index },
});
