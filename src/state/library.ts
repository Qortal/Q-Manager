import { newFolderId } from '../files/ids';
import { freeName } from '../files/names';
import { keyOf, type FileEntry, type Folder, type Group, type Listing, type ListId } from '../files/types';
import { forgetContent, theSource } from '../source/current';
import { reasonOf, type Account, type Reason, type ToSave } from '../source/source';
import { createStore } from './store';

/** Where one is: the own files, what other apps published, the list of groups, or one group. */
export type Place = { at: 'mine' } | { at: 'otherApps' } | { at: 'groups' } | { at: 'group'; id: number };

export const samePlace = (a: Place, b: Place): boolean => a.at === b.at && (a.at !== 'group' || (b.at === 'group' && a.id === b.id));

export interface Shelf {
  list: Listing | null;
  /** why the last reading failed; a list from before stays */
  failed: Reason | null;
  /** more may still come */
  reading: boolean;
  /** when it was last read to the end, in ms */
  at: number;
}

/** What is only on this device in one list. */
export interface Pending extends ListId {
  count: number;
}

/** by list (listKey) */
export type Changes = Record<string, Pending>;

interface Library {
  account: Account | null;
  accountFailed: Reason | null;
  mine: Shelf;
  groups: Record<number, Shelf>;
  /** names and folders that are not saved to QDN yet */
  changes: Changes;
  saving: boolean;
}

const UNREAD: Shelf = { list: null, failed: null, reading: false, at: 0 };

export const library = createStore<Library>({ account: null, accountFailed: null, mine: UNREAD, groups: {}, changes: {}, saving: false });

export async function loadAccount(): Promise<void> {
  library.set({ accountFailed: null });
  try {
    const account = await theSource().account();
    library.set({ account });
  } catch (e) {
    // A list that could not be read is not an empty one: say so, and keep what is there.
    library.set({ accountFailed: reasonOf(e) });
  }
}

const setGroup = (id: number, change: (shelf: Shelf) => Shelf) => library.set((s) => ({ groups: { ...s.groups, [id]: change(s.groups[id] ?? UNREAD) } }));

const put = (place: Place, change: (shelf: Shelf) => Shelf): void => {
  if (place.at === 'group') setGroup(place.id, change);
  else library.set((s) => ({ mine: change(s.mine) }));
};

/** Names and folders in this list that still wait to be saved. */
const waits = (place: Place): boolean => Object.values(library.get().changes).some((p) => p.group === (place.at === 'group' ? place.id : undefined));

/** What opened files turned out to be, by key: a list that is read again doesn't know it. */
const learned = new Map<string, string>();
const withLearned = (list: Listing): Listing => (learned.size ? { ...list, files: list.files.map((f) => (f.type ? f : { ...f, type: learned.get(keyOf(f)) ?? '' })) } : list);

/** The reading that counts, by place: what an older one still brings is dropped. */
const readings = new Map<string, symbol>();

async function read(place: Place, ask: (onPart: (list: Listing) => void) => Promise<Listing>): Promise<void> {
  const key = place.at === 'group' ? String(place.id) : 'mine';
  const run = Symbol(key);
  readings.set(key, run);
  const newest = () => readings.get(key) === run;
  put(place, (shelf) => ({ ...shelf, failed: null, reading: true }));
  // What was read takes the place of the list, unless changes in the list from before would get lost.
  const show = (list: Listing) => {
    if (newest()) put(place, (shelf) => ({ ...shelf, list: shelf.list && waits(place) ? shelf.list : withLearned(list) }));
  };
  try {
    show(await ask(show));
    if (newest()) put(place, (shelf) => ({ ...shelf, reading: false, at: Date.now() }));
  } catch (e) {
    if (newest()) put(place, (shelf) => ({ ...shelf, reading: false, failed: reasonOf(e) }));
  }
}

export const loadMine = (): Promise<void> => read({ at: 'mine' }, (onPart) => theSource().mine(onPart));
export const loadGroup = (id: number): Promise<void> => read({ at: 'group', id }, (onPart) => theSource().group(id, onPart));

/** Reads a place again, unless that happened less than `fresh` ms ago. */
export async function load(place: Place, fresh = 0): Promise<void> {
  if (place.at === 'groups') return loadAccount();
  const { list, failed, reading, at } = shelfOf(library.get(), place);
  if (fresh && !failed && (reading || (list && Date.now() - at < fresh))) return;
  return place.at === 'group' ? loadGroup(place.id) : loadMine();
}

export const shelfOf = (s: Library, place: Place): Shelf => (place.at === 'group' ? (s.groups[place.id] ?? UNREAD) : s.mine);

export const groupOf = (s: Library, id: number | undefined): Group | undefined => (id === undefined ? undefined : (s.account?.groups?.find((g) => g.id === id) ?? s.groups[id]?.list?.about));

const placeOfFile = (file: FileEntry): Place => (file.group === undefined ? { at: 'mine' } : { at: 'group', id: file.group });

const listOf = ({ owner, group }: FileEntry): ListId => ({ owner, group });
const listKey = ({ owner, group }: ListId): string => `${group ?? 'mine'}/${owner}`;
/** Folders are in the list of the first name. */
const folderList = (place: Place): ListId => ({ owner: library.get().account?.names[0] ?? '', group: place.at === 'group' ? place.id : undefined });

/** One more change that is only on this device, for each of these. */
export function count(lists: readonly ListId[]): void {
  library.set((s) => {
    const changes = { ...s.changes };
    for (const { owner, group } of lists) {
      const key = listKey({ owner, group });
      changes[key] = { owner, group, count: (changes[key]?.count ?? 0) + 1 };
    }
    return { changes };
  });
}

/** Changes one shelf; `touched` are the lists in which it still has to be saved to QDN, one for each change. */
function change(place: Place, fn: (list: Listing) => Listing, touched: readonly ListId[] = []): void {
  put(place, (shelf) => (shelf.list ? { ...shelf, list: fn(shelf.list) } : shelf));
  if (touched.length) count(touched);
}

/** What came to light when a file was opened: a private file without a name is a picture, a text … */
export function learnType(file: FileEntry, type: string): void {
  if (!type || file.type) return;
  learned.set(keyOf(file), type);
  change(placeOfFile(file), withLearned);
}

/** A file that is on QDN now. */
export function addFile(file: FileEntry): void {
  change(placeOfFile(file), (list) => (list.files.some((f) => keyOf(f) === keyOf(file)) ? list : { ...list, files: [file, ...list.files] }));
}

export function renameFile(file: FileEntry, name: string): void {
  if (name === file.name) return;
  change(placeOfFile(file), (list) => ({ ...list, files: list.files.map((f) => (keyOf(f) === keyOf(file) ? { ...f, name } : f)) }), [listOf(file)]);
}

export function createFolder(place: Place, name: string, parent: string | null): Folder {
  const folder: Folder = { id: newFolderId(), name, parent };
  change(place, (list) => ({ ...list, folders: [...list.folders, folder] }), [folderList(place)]);
  return folder;
}

export function renameFolder(place: Place, folder: Folder, name: string): void {
  if (name === folder.name) return;
  change(place, (list) => ({ ...list, folders: list.folders.map((f) => (f.id === folder.id ? { ...f, name } : f)) }), [folderList(place)]);
}

export function moveItems(place: Place, files: readonly FileEntry[], folders: readonly Folder[], to: string | null): number {
  const moved = files.filter((f) => f.folder !== to);
  const keys = new Set(moved.map(keyOf));
  const ids = new Set(folders.filter((f) => f.parent !== to && f.id !== to).map((f) => f.id));
  const touched = [...moved.map(listOf), ...[...ids].map(() => folderList(place))];
  if (touched.length) {
    change(
      place,
      (list) => ({
        ...list,
        files: list.files.map((f) => (keys.has(keyOf(f)) ? { ...f, folder: to } : f)),
        folders: list.folders.map((f) => (ids.has(f.id) ? { ...f, parent: to } : f)),
      }),
      touched,
    );
  }
  return touched.length;
}

/** Only the folder goes. What lies in it moves up, and keeps its own name even if it is taken there. */
export function deleteFolder(place: Place, folder: Folder): void {
  change(
    place,
    (list) => {
      const up = folder.parent;
      const names = list.folders.filter((f) => f.parent === up && f.id !== folder.id).map((f) => f.name);
      return {
        ...list,
        files: list.files.map((f) => (f.folder === folder.id ? { ...f, folder: up } : f)),
        folders: list.folders.filter((f) => f.id !== folder.id).map((f) => (f.parent === folder.id ? { ...f, parent: up, name: freeName(f.name, names) } : f)),
      };
    },
    [folderList(place)],
  );
}

/** Off QDN first, off the list after. When it fails, everything is as it was. */
export async function deleteFiles(files: readonly FileEntry[]): Promise<void> {
  await theSource().remove([...files]);
  files.forEach(forgetContent);
  const gone = new Set(files.map(keyOf));
  const places = new Map(files.map((f) => [f.group ?? -1, placeOfFile(f)]));
  for (const place of places.values()) change(place, (list) => ({ ...list, files: list.files.filter((f) => !gone.has(keyOf(f))) }));
}

/** The lists these files belong to, with what waits in each. */
export function changesFor(files: readonly FileEntry[]): Changes {
  const { changes } = library.get();
  return Object.fromEntries(files.map(listOf).map((id) => [listKey(id), changes[listKey(id)] ?? { ...id, count: 0 }]));
}

export const toSave = (changes: Changes): ToSave[] =>
  Object.values(changes).flatMap(({ owner, group }) => {
    const { list } = shelfOf(library.get(), group === undefined ? { at: 'mine' } : { at: 'group', id: group });
    return list ? [{ owner, group, list }] : [];
  });

/** These are on QDN. What was changed while they were on their way still waits. */
export function forget(saved: Changes): void {
  library.set((s) => ({ changes: Object.fromEntries(Object.entries(s.changes).flatMap(([key, p]) => (p.count > (saved[key]?.count ?? 0) ? [[key, { ...p, count: p.count - (saved[key]?.count ?? 0) }]] : []))) }));
}

export async function saveLists(): Promise<void> {
  const { changes } = library.get();
  library.set({ saving: true });
  try {
    await theSource().saveLists(toSave(changes));
    forget(changes);
  } finally {
    library.set({ saving: false });
  }
}
