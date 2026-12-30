import { keyOf, type FileEntry, type Folder, type Listing } from '../files/types';

/**
 * What a list says about one file. Only what is said counts: a note about a new name says nothing about
 * the folder, so it doesn't undo a move that was made on another device. '' and 0 say nothing.
 */
export interface FileNote {
  service: string;
  /** '' where an old list didn't say one */
  owner: string;
  id: string;
  name: string;
  type: string;
  size: number;
  /** null: at the top level */
  folder?: string | null;
  pinned?: boolean;
  sealed?: 'me' | 'group';
  key?: string;
  by?: string;
  iv?: string;
  sum?: string;
  /** a small picture out of a list of 0.2.7 */
  small?: string;
  group?: number;
  /** when the file was published */
  at?: number;
  /** when somebody last changed this, 0 for what comes from 0.2.7 */
  changed: number;
  /** what a later version wrote and this one doesn't know: it is kept */
  more?: Record<string, unknown>;
}

export interface FolderNote extends Folder {
  group?: number;
  changed: number;
  /** deleted: what lies in it has moved up to `parent` */
  gone?: boolean;
  more?: Record<string, unknown>;
}

export interface Notes {
  /** by keyOf() */
  files: ReadonlyMap<string, FileNote>;
  folders: ReadonlyMap<string, FolderNote>;
  /** what a later version wrote into the list itself */
  more?: Record<string, unknown>;
}

export const NO_NOTES: Notes = { files: new Map(), folders: new Map() };

export const notesOf = (files: readonly FileNote[], folders: readonly FolderNote[] = []): Notes => ({ files: new Map(files.map((f) => [keyOf(f), f])), folders: new Map(folders.map((f) => [f.id, f])) });

export const sizeOf = ({ files, folders }: Notes): number => files.size + folders.size;

/** Everything about files, and only the folders of this group or, without one, those of one's own files. */
export const inPlace = ({ files, folders }: Notes, group?: number): Notes => ({ files, folders: new Map([...folders].filter(([, f]) => f.group === group)) });

const said = (value: unknown): boolean => value !== undefined && value !== '' && value !== 0;

/** What a later version wrote stays, also when this one changes the rest. */
const kept = <T extends { more?: Record<string, unknown> }>(first: T, second: T): T => (second.more ? { ...first, more: { ...second.more, ...first.more } } : first);

/** A folder from the time when a group was private stays one, also when it gets another name later. */
const keptFolder = (first: FolderNote, second: FolderNote): FolderNote => kept(second.sealed && !first.sealed ? { ...first, sealed: second.sealed } : first, second);

/** `first` counts. What it doesn't say comes from `second`. */
export const fill = (first: FileNote, second: FileNote): FileNote => kept({ ...second, more: undefined, ...Object.fromEntries(Object.entries(first).filter(([, value]) => said(value))), changed: first.changed }, second);

/** What is known about a file on QDN. An old list doesn't always say who published it. */
export function noteFor({ files }: Notes, file: { service: string; owner: string; id: string }): FileNote | undefined {
  const own = files.get(keyOf(file));
  const nobodys = files.get(keyOf({ ...file, owner: '' }));
  return own && nobodys ? fill(own, nobodys) : (own ?? nobodys);
}

/** Joins lists entry by entry, the newest change counts. What only one of them knows stays (F16, F49). */
export function join(...all: readonly Notes[]): Notes {
  const files = new Map<string, FileNote>();
  const folders = new Map<string, FolderNote>();
  let more: Notes['more'];
  for (const notes of all) {
    if (notes.more) more = { ...notes.more, ...more };
    for (const [key, note] of notes.files) {
      const there = files.get(key);
      files.set(key, !there ? note : note.changed > there.changed ? fill(note, there) : fill(there, note));
    }
    for (const [id, note] of notes.folders) {
      const there = folders.get(id);
      folders.set(id, !there ? note : note.changed > there.changed ? keptFolder(note, there) : keptFolder(there, note));
    }
  }
  return { files, folders, ...(more ? { more } : {}) };
}

/** What `here` says and `there` doesn't, or not any more. */
export const without = (here: Notes, there: Notes): Notes => ({
  files: new Map([...here.files].filter(([key, note]) => note.changed > (there.files.get(key)?.changed ?? -1))),
  folders: new Map([...here.folders].filter(([id, note]) => note.changed > (there.folders.get(id)?.changed ?? -1))),
});

/**
 * Takes deleted folders out: what lies in one shows in the next one above that is still there. Two
 * devices can move two folders into each other; one of them then comes back to the top, the same one
 * everywhere, so that nothing is hidden in the circle. No folder is walked through twice, so that a list
 * of somebody else can't hold one up with a thousand of them in each other.
 */
export function settle({ files, folders }: Notes): Notes {
  const ends = new Map<string, string | null>();
  const living = (id: string | null): string | null => {
    const passed = new Set<string>();
    let at = id;
    while (at && folders.get(at)?.gone && !ends.has(at) && !passed.has(at)) {
      passed.add(at);
      at = folders.get(at)?.parent ?? null;
    }
    const end = !at || passed.has(at) ? null : ends.has(at) ? (ends.get(at) ?? null) : at;
    passed.forEach((folder) => ends.set(folder, end));
    return end;
  };
  const alive = new Map<string, FolderNote>();
  for (const [id, folder] of folders) if (!folder.gone) alive.set(id, { ...folder, parent: living(folder.parent) });

  /** those that lead to the top */
  const fine = new Set<string>();
  for (const id of alive.keys()) {
    const way = new Set<string>();
    let at: string | null = id;
    while (at && alive.has(at) && !fine.has(at) && !way.has(at)) {
      way.add(at);
      at = alive.get(at)?.parent ?? null;
    }
    if (at && way.has(at)) {
      const [first] = [...way].slice([...way].indexOf(at)).sort();
      alive.set(first, { ...(alive.get(first) as FolderNote), parent: null });
    }
    way.forEach((folder) => fine.add(folder));
  }
  return { files: new Map([...files].map(([key, note]) => [key, note.folder ? { ...note, folder: living(note.folder) } : note])), folders: alive };
}

/** Everything a list needs to know about a file that was published just now. */
export function noteOf(file: FileEntry): FileNote {
  const { service, owner, id, name, type, size, folder, at, group, seal } = file;
  // Of a newer version only that is new: a name or a move from another device isn't undone.
  if (file.before) return { service, owner, id, name: file.openName ? name : '', type: file.openName ? type : '', size, at, ...(group === undefined ? {} : { group }), ...(seal?.for === 'group' ? { sealed: seal.for } : {}), changed: file.changed ?? at };
  const note: FileNote = { service, owner, id, name, type, size, folder, at, changed: file.changed ?? at };
  if (group !== undefined) note.group = group;
  if (file.pinned) note.pinned = true;
  if (seal) {
    note.sealed = seal.for;
    if (seal.key) note.key = seal.key;
    if (seal.iv) note.iv = seal.iv;
    if (seal.sum) note.sum = seal.sum;
  }
  return note;
}

/** A folder as it shows. */
export const folderOf = ({ id, name, parent, owner, sealed, changed }: FolderNote): Folder => ({ id, name, parent, changed, ...(owner ? { owner } : {}), ...(sealed ? { sealed } : {}) });

/** A list of files as it looks with these notes. Only those that are newer than what it shows count. */
export function withNotes(list: Listing, notes: Notes): Listing {
  if (!sizeOf(notes)) return list;
  const newer = [...notes.folders.values()].filter((f) => f.changed > (list.folders.find((x) => x.id === f.id)?.changed ?? -1));
  const all = settle({
    files: new Map(),
    folders: new Map([...list.folders.map((f): FolderNote => ({ ...f, changed: f.changed ?? 0 })), ...newer].map((f) => [f.id, f])),
  }).folders;
  const gone = new Map(newer.filter((f) => f.gone).map((f) => [f.id, f.parent]));
  const up = (id: string | null): string | null => {
    let at = id;
    for (let steps = gone.size; at && gone.has(at) && steps; steps -= 1) at = gone.get(at) ?? null;
    return at;
  };
  return {
    ...list,
    files: list.files.map((file) => {
      const note = notes.files.get(keyOf(file));
      const changed = note && note.changed > (file.changed ?? 0) ? note : undefined;
      if (!changed) return gone.size ? { ...file, folder: up(file.folder) } : file;
      const next: FileEntry = { ...file, folder: up(changed.folder === undefined ? file.folder : changed.folder), changed: changed.changed };
      if (changed.name) {
        next.name = changed.name;
        delete next.nameless;
      }
      if (changed.type) next.type = changed.type;
      if (changed.size) next.size = changed.size;
      if (changed.pinned !== undefined) next.pinned = changed.pinned;
      // The small picture out of a list of 0.2.7 shows what was there before.
      if (changed.at) delete next.small;
      return next;
    }),
    folders: [...all.values()].map(folderOf),
  };
}
