import { t } from '../../text';
import { keyOf, type Folder } from '../../files/types';

/**
 * What 0.2.7 and the versions before it kept: a tree of folders and files, and an index of what they
 * knew about private files. Both lie on the device, and as a backup on QDN. All of it is only read.
 */
export interface OldList {
  /** when it was written, 0 when it doesn't say */
  at: number;
  /** the public and the private tree */
  mine: unknown[];
  groups: [group: number, nodes: unknown[]][];
  index: unknown[];
}

/** What an old list knows about one file. */
export interface OldFile {
  service: string;
  owner: string;
  id: string;
  name: string;
  type: string;
  size: number;
  folder: string | null;
  pinned: boolean;
  sealed?: 'me' | 'group';
  key?: string;
  by?: string;
  small?: string;
  group?: number;
}

export interface OldFolder extends Folder {
  group?: number;
}

export interface Known {
  folders: OldFolder[];
  /** by keyOf(); without an owner where the list didn't say one */
  files: Map<string, OldFile>;
}

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const text = (x: unknown): string => (typeof x === 'string' ? x : '');
const count = (x: unknown): number => (Number.isFinite(Number(x)) && Number(x) > 0 ? Number(x) : 0);
const time = (x: unknown): number => count(x) || count(Date.parse(text(x)));

/** Reads every shape an old list was ever kept in. null: this is none. */
export function readOldList(raw: unknown): OldList | null {
  if (!isObj(raw)) return null;
  const body = isObj(raw.data) ? raw.data : isObj(raw.fileSystem) ? raw.fileSystem : raw;
  const index = [raw.privateResourceIndex, body.privateResourceIndex, body].map((x) => (isObj(x) ? x.entries : undefined)).find((x) => typeof x === 'object' && x !== null);
  const trees = Array.isArray(body.public) || Array.isArray(body.private);
  if (!trees && !index) return null;
  const list = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
  return {
    at: time(raw.updatedAt) || time(raw._updatedAt) || time(raw.publishedAt),
    mine: [...list(body.public), ...list(body.private)],
    groups: isObj(body.group) ? Object.entries(body.group).flatMap(([id, nodes]) => (count(id) ? [[count(id), list(nodes)] as [number, unknown[]]] : [])) : [],
    index: Object.values(index ?? {}),
  };
}

/** Names 0.2.7 gave when it didn't know better. */
const SAYS_NOTHING = /^(|data|file|blob|resource|preview|unknown|untitled|data\..*)$/i;
const nameIn = (...from: unknown[]): string => from.map((x) => text(x).trim()).find((x) => !SAYS_NOTHING.test(x)) ?? '';

const hash = (s: string, seed: number): string => {
  let h = seed;
  for (const c of s) h = Math.imul(h ^ (c.codePointAt(0) ?? 0), 16777619);
  return ((h ^ (h >>> 15)) >>> 0).toString(36).padStart(7, '0');
};

/** The same folder gets the same id on every device and at every start. */
const folderId = (group: number | undefined, path: readonly string[]): string => {
  const where = JSON.stringify([group ?? 0, ...path]);
  return `f_old${hash(where, 0x811c9dc5)}${hash(where, 0x1b873593)}`;
};

function readFile(node: Obj): OldFile | null {
  const id = text(node.identifier);
  const service = text(node.service) || text(isObj(node.service) ? node.service.name : '') || text(node.serviceName);
  if (!id || !service) return null;
  const said = text(node.encryptionType).toLowerCase();
  const file: OldFile = {
    service: service.toUpperCase(),
    owner: text(node.qortalName),
    id,
    name: nameIn(node.displayName, node.name, node.filename),
    type: text(node.mimeType) === 'application/octet-stream' ? '' : text(node.mimeType),
    size: count(node.sizeInBytes),
    folder: null,
    pinned: node.pinned === true,
  };
  if (said === 'private' || said === 'group') file.sealed = said === 'group' ? 'group' : 'me';
  if (text(node.sharingKey)) file.key = text(node.sharingKey);
  if (text(node.publicKey)) file.by = text(node.publicKey);
  if (text(node.thumbnailData64)) file.small = `data:${text(node.thumbnailMimeType) || 'image/jpeg'};base64,${text(node.thumbnailData64)}`;
  const group = count(node.group) || count(node.groupId);
  if (group) file.group = group;
  return file;
}

/** `first` counts; what it doesn't know comes from `second`. */
const fill = (first: OldFile, second: OldFile): OldFile => ({
  ...second,
  ...Object.fromEntries(Object.entries(first).filter(([, value]) => value !== '' && value !== 0 && value !== undefined)),
  folder: first.folder,
  pinned: first.pinned,
}) as OldFile;

/**
 * Joins all lists of one account. What only one of them knows stays, for a file in several the newest
 * counts, and an empty list removes nothing (C6, C7). Folders with the same path are one folder, so
 * the old trees for public and private files become one, and a file in two folders stands in one (C18).
 */
export function joinOldLists(lists: readonly OldList[]): Known {
  const folders = new Map<string, OldFolder>();
  const files = new Map<string, OldFile>();

  const readTree = (nodes: readonly unknown[], group: number | undefined, found: Map<string, OldFile>): void => {
    // A stack instead of calls inside calls: a list can be nested as deep as somebody likes.
    const open: { nodes: readonly unknown[]; path: string[]; folder: string | null }[] = [{ nodes, path: [], folder: null }];
    for (let level = open.shift(); level; level = open.shift()) {
      const top = level.path.length === 0 && level.nodes === nodes;
      for (const node of level.nodes) {
        if (!isObj(node)) continue;
        const inside = Array.isArray(node.children) ? node.children : [];
        if (node.type === 'folder' || (node.type !== 'file' && inside.length)) {
          if (top && text(node.name) === 'Root') {
            open.push({ nodes: inside, path: [], folder: null });
            continue;
          }
          const name = text(node.name).trim() || t('namelessFolder');
          const path = [...level.path, name];
          const id = folderId(group, path);
          if (!folders.has(id)) folders.set(id, { id, name, parent: level.folder, ...(group === undefined ? {} : { group }) });
          open.push({ nodes: inside, path, folder: id });
          continue;
        }
        const file = readFile(node);
        if (!file) continue;
        file.folder = level.folder;
        if (group !== undefined) file.group ??= group;
        const key = keyOf(file);
        const before = found.get(key);
        // Twice in one list: the place in a folder counts more than the one at the top.
        found.set(key, before ? (before.folder || !file.folder ? fill(before, file) : fill(file, before)) : file);
      }
    }
  };

  const newestFirst = lists.map((list, i) => ({ list, i })).sort((a, b) => b.list.at - a.list.at || a.i - b.i);
  for (const { list } of newestFirst) {
    const found = new Map<string, OldFile>();
    readTree(list.mine, undefined, found);
    for (const [group, nodes] of list.groups) readTree(nodes, group, found);
    for (const [key, file] of found) files.set(key, files.has(key) ? fill(files.get(key) as OldFile, file) : file);
  }
  // The index only adds what the trees don't say: keys, kinds and names of private files (C5).
  for (const { list } of newestFirst) {
    for (const entry of list.index) {
      const file = isObj(entry) ? readFile(entry) : null;
      if (file) files.set(keyOf(file), files.has(keyOf(file)) ? fill(files.get(keyOf(file)) as OldFile, file) : file);
    }
  }
  return { folders: [...folders.values()], files };
}

/** What the lists know about a file on QDN. */
export const knownFile = (known: Known, file: { service: string; owner: string; id: string }): OldFile | undefined => known.files.get(keyOf(file)) ?? known.files.get(keyOf({ ...file, owner: '' }));
