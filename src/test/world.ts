/**
 * A QDN and a Hub for tests, in vitest and in a real browser. They answer like Core and Hub 3.0.3 do.
 * What is sealed lies in an envelope with the right beginning, so nothing is really encrypted.
 */

/** Something that is published. */
export interface Thing {
  service: string;
  owner: string;
  id: string;
  data: string | Uint8Array;
  at?: number;
  /** what Core keeps next to a file */
  title?: string;
  files?: string[];
  type?: string;
  /** READY when it says nothing; a function is asked every time */
  status?: string | (() => { status: string; localChunkCount?: number; totalChunkCount?: number });
}

export interface World {
  things: Thing[];
  names: string[];
  primary?: string;
  /** who owns which other name */
  owners: Record<string, string>;
  groups: { groupId: number; groupName: string; isOpen: boolean; memberCount: number }[];
  members: Record<number, { member: string; primaryName?: string }[]>;
  balance: number | null;
  declines: boolean;
  /** gives a status when a question fails, 0 when there is no connection at all */
  fails: (url: string) => number | null;
}

export const ME = 'QTestAddress111111111111111111111';
export const MY_KEY = 'TestPublicKey1111111111111111111111111111111';
export const HARBOUR = { groupId: 812, groupName: 'Harbour walk', isOpen: false, memberCount: 6 };
export const GARDEN = { groupId: 640, groupName: 'Garden club', isOpen: true, memberCount: 31 };

const bytesOf = (x: string | Uint8Array): Uint8Array => (typeof x === 'string' ? new TextEncoder().encode(x) : x);
export const to64 = (x: string | Uint8Array): string => btoa(Array.from(bytesOf(x), (b) => String.fromCharCode(b)).join(''));
const from64 = (x: string): string => new TextDecoder().decode(Uint8Array.from(atob(x), (c) => c.charCodeAt(0)));

/** A file's own key, 32 bytes. */
export const keyNo = (n: number): string => to64(new Uint8Array(32).fill(n));

/** What Hub makes of a file before it goes to QDN. */
export const seal = {
  /** ENCRYPT_DATA_WITH_SHARING_KEY, as 0.2.7 did it: the file and its key together */
  withKey: (data: string | Uint8Array, key: string, to = ME): Uint8Array => bytesOf(`qortalGroupEncryptedData${JSON.stringify({ to, key, plain: to64(JSON.stringify({ data: to64(data), key })) })}`),
  /** ENCRYPT_DATA: the file itself */
  forMe: (data: string | Uint8Array, to = ME): Uint8Array => bytesOf(`qortalGroupEncryptedData${JSON.stringify({ to, plain: to64(data) })}`),
  /** the oldest form, which needs the public key of whoever sealed it */
  longAgo: (data: string | Uint8Array, by = MY_KEY, to = ME): Uint8Array => bytesOf(`qortalEncryptedData${JSON.stringify({ to, by, plain: to64(data) })}`),
  /** ENCRYPT_QORTAL_GROUP_DATA */
  forGroup: (data: string | Uint8Array, group: number): Uint8Array => bytesOf(`0000000001${JSON.stringify({ group, plain: to64(data) })}`),
};

/** Core encrypts in blocks and tells the size of that: 32 for one byte. */
const listedSize = (data: Uint8Array): number => 32 + Math.floor(data.length / 16) * 16;

const like = (text: string, part: string): boolean => new RegExp(part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/_/g, '.'), 'i').test(text);
const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const missing = (): Response => json({ error: 404, message: 'not found' }, 404);

export const makeWorld = (change: Partial<World> = {}): World => ({ things: [], names: ['Mara Lind'], owners: {}, groups: [], members: {}, balance: 3.25, declines: false, fails: () => null, ...change });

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
        ...(query.get('includemetadata') === 'true' && x.title ? { metadata: { title: x.title } } : {}),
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
  if (path[0] === 'groups') return json([HARBOUR, GARDEN, ...world.groups].find((g) => g.groupId === Number(path[1])) ?? { error: 1101 });
  if (start === 'addresses/balance') return json(world.balance);
  if (path.slice(0, 3).join('/') === 'arbitrary/resources/search') return search(world, searchParams);
  if (path.slice(0, 3).join('/') === 'arbitrary/resource/status') {
    const found = thing(3);
    const status = found?.status;
    return json(!found ? { status: 'NOT_PUBLISHED' } : typeof status === 'function' ? status() : { status: status ?? 'READY' });
  }
  if (start === 'arbitrary/metadata') {
    const found = thing(2);
    return found?.title || found?.files ? json({ title: found.title, files: found.files, mimeType: found.type }) : missing();
  }
  if (path[0] === 'arbitrary') {
    const found = thing(1);
    if (!found || (typeof found.status === 'string' && found.status !== 'READY')) return missing();
    if (found.files && found.files.length > 1) return json({ error: 'filepath is required' }, 400);
    return new Response(bytesOf(found.data) as Uint8Array<ArrayBuffer>, { headers: { 'content-type': found.type ?? 'application/octet-stream' } });
  }
  throw new Error(`The stand-in node knows no ${url}`);
}

const open = (sealed64: unknown, begins: string): Record<string, string> => {
  const text = from64(String(sealed64));
  if (!text.startsWith(begins)) throw new Error('Unable to decrypt');
  return JSON.parse(text.slice(begins.length)) as Record<string, string>;
};
const no = (): never => {
  throw new Error('Unable to decrypt');
};

/** What Hub answers. It throws a text or an Error, as Hub does. */
export async function answerHub(world: World, request: Record<string, unknown>): Promise<unknown> {
  switch (request.action) {
    case 'DECRYPT_DATA': {
      const long = from64(String(request.encryptedData)).startsWith('qortalEncryptedData');
      const { to, by, plain } = open(request.encryptedData, long ? 'qortalEncryptedData' : 'qortalGroupEncryptedData');
      return to !== ME || (long && by !== request.publicKey) ? no() : plain;
    }
    case 'DECRYPT_DATA_WITH_SHARING_KEY': {
      const { key, plain } = open(request.encryptedData, 'qortalGroupEncryptedData');
      return key && key === request.key ? (JSON.parse(from64(plain)) as { data: string }).data : no();
    }
    case 'DECRYPT_QORTAL_GROUP_DATA': {
      const { group, plain } = open(request.data64, '0000000001');
      return Number(group) === request.groupId && world.groups.some((g) => g.groupId === Number(group)) ? plain : no();
    }
  }
  switch (request.action) {
    case 'GET_USER_ACCOUNT':
      // Hub answers with a text, not with an Error.
      if (world.declines) throw 'User declined request';
      return { address: ME, publicKey: MY_KEY };
    case 'SAVE_FILE':
    case 'OPEN_NEW_TAB':
      return true;
    default:
      throw new Error(`The stand-in Hub knows no ${String(request.action)}`);
  }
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
