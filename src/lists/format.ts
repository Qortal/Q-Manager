import { cleanName } from '../files/names';
import { keyOf, type ListId } from '../files/types';
import type { FileNote, FolderNote, Notes } from './notes';

/** Somebody else's list can hold anything, so it is only read up to here. */
const MOST = { files: 20_000, folders: 5000 };

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const text = (x: unknown, most: number): string => (typeof x === 'string' && x.length <= most ? x : '');
const count = (x: unknown): number => (typeof x === 'number' && Number.isFinite(x) && x > 0 ? x : 0);
const array = (x: unknown, most: number): Obj[] => (Array.isArray(x) ? x.slice(0, most).filter(isObj) : []);

const FILE_FIELDS = ['service', 'owner', 'id', 'name', 'type', 'size', 'folder', 'pinned', 'sealed', 'key', 'by', 'iv', 'sum', 'group', 'at', 'changed'];
const FOLDER_FIELDS = ['id', 'name', 'parent', 'group', 'changed', 'gone'];
const unknownIn = (x: Obj, known: readonly string[]): Obj | undefined => {
  const more = Object.entries(x).filter(([key]) => !known.includes(key));
  return more.length ? Object.fromEntries(more) : undefined;
};

/**
 * A folder in a group is called after who made it, so nobody can rename or delete the folder of
 * somebody else by using its id in a list of their own. Where files lie is always said with the whole
 * id: one without a name is a folder that only its owner sees, and at the top for everybody else.
 */
export const folderIn = (owner: string, id: string): string => `${owner}/${id}`;
const plainId = (id: string): string => id.slice(id.lastIndexOf('/') + 1);

/** Reads what a list on QDN holds. null: this is none. */
export function readNotes(raw: unknown, { owner: by, group: inGroup }: ListId): Notes | null {
  if (!isObj(raw) || !count(raw.v) || !Array.isArray(raw.files) || !Array.isArray(raw.folders)) return null;
  const shared = inGroup !== undefined;
  const place = (x: unknown): string | null => text(x, 500) || null;

  const files = new Map<string, FileNote>();
  for (const x of array(raw.files, MOST.files)) {
    const note: FileNote = { service: text(x.service, 40), owner: shared ? by : text(x.owner, 400), id: text(x.id, 64), name: cleanName(text(x.name, 1000)), type: text(x.type, 200), size: count(x.size), changed: count(x.changed) };
    // An old list doesn't always say who published a file. In a group's list that is always its owner.
    if (!note.service || !(note.id || note.owner)) continue;
    if (x.folder === null || typeof x.folder === 'string') note.folder = place(x.folder);
    if (typeof x.pinned === 'boolean') note.pinned = x.pinned;
    if (x.sealed === 'me' || x.sealed === 'group') note.sealed = x.sealed;
    for (const field of ['key', 'by', 'iv', 'sum'] as const) if (text(x[field], 200)) note[field] = text(x[field], 200);
    const group = shared ? inGroup : count(x.group);
    if (group) note.group = group;
    if (count(x.at)) note.at = count(x.at);
    const more = unknownIn(x, FILE_FIELDS);
    if (more) note.more = more;
    files.set(keyOf(note), note);
  }

  const folders = new Map<string, FolderNote>();
  for (const x of array(raw.folders, MOST.folders)) {
    const own = text(x.id, 500);
    if (!own) continue;
    const id = shared ? folderIn(by, plainId(own)) : own;
    const note: FolderNote = { id, name: cleanName(text(x.name, 1000)), parent: place(x.parent), changed: count(x.changed) };
    if (x.gone === true) note.gone = true;
    else if (!note.name) continue;
    if (shared) note.owner = by;
    const group = shared ? inGroup : count(x.group);
    if (group) note.group = group;
    const more = unknownIn(x, FOLDER_FIELDS);
    if (more) note.more = more;
    folders.set(id, note);
  }
  return { files, folders };
}

const GZIP = [0x1f, 0x8b];

async function through({ writable, readable }: CompressionStream | DecompressionStream, bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const writer = writable.getWriter();
  // What goes wrong shows at the other end, too.
  writer.write(bytes).catch(() => undefined);
  writer.close().catch(() => undefined);
  return new Uint8Array(await new Response(readable).arrayBuffer());
}

/** A list as bytes, packed: names and ids that repeat take a fifth of the room. */
export const pack = (text: string): Promise<Uint8Array<ArrayBuffer>> => through(new CompressionStream('gzip'), new TextEncoder().encode(text));

/** The text in these bytes, packed or not. */
export const textIn = async (bytes: Uint8Array<ArrayBuffer>): Promise<string> => new TextDecoder().decode(GZIP.every((b, i) => bytes[i] === b) ? await through(new DecompressionStream('gzip'), bytes) : bytes);

/** Reads bytes that are a list. null: they are none, like the one byte left by a deletion. */
export async function unpack(bytes: Uint8Array<ArrayBuffer>, id: ListId): Promise<Notes | null> {
  try {
    return readNotes(JSON.parse(await textIn(bytes)), id);
  } catch {
    return null;
  }
}

const spoken = (x: Obj): Obj => Object.fromEntries(Object.entries(x).filter(([, value]) => value !== undefined && value !== '' && value !== 0));

/** The list as it goes to QDN. A group's list says neither its group nor its owner in every line. */
export function writeNotes({ files, folders }: Notes, { group: inGroup }: ListId, at: number): string {
  const shared = inGroup !== undefined;
  return JSON.stringify({
    v: 1,
    at,
    folders: [...folders.values()].map(({ more, id, name, parent, group, changed, gone }) => ({ ...more, ...spoken({ id: shared ? plainId(id) : id, name, group: shared ? undefined : group, gone: gone || undefined }), parent, changed })),
    files: [...files.values()].map(({ more, small: _small, owner, group, folder, ...said }) => ({ ...more, ...spoken({ ...said, owner: shared ? undefined : owner, group: shared ? undefined : group }), ...(folder === undefined ? {} : { folder }) })),
  });
}
