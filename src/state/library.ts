import { newFolderId } from '../files/ids';
import { freeName, namelessName } from '../files/names';
import { pathTo } from '../files/order';
import { keyOf, listKeyOf, MY_LIST, type FileEntry, type Folder, type Group, type Listing, type ListId } from '../files/types';
import { folderIn } from '../lists/format';
import { inPlace, join, NO_NOTES, noteOf, notesOf, sizeOf, without, withNotes, type FileNote, type FolderNote, type Notes } from '../lists/notes';
import { forgetContent, theSource } from '../source/current';
import { reasonOf, SURE_MS, type Account, type Reason, type ToSave } from '../source/source';
import { watchLanguage } from '../text';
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

/** What is only on this device so far, by list (listKeyOf). */
export type Changes = Record<string, ToSave>;
/** What was saved from here a short while ago, and when. */
type Recent = Record<string, ToSave & { at: number }>;

interface Library {
  /** whose all this is, '' until Hub has said it */
  address: string;
  account: Account | null;
  accountFailed: Reason | null;
  mine: Shelf;
  groups: Record<number, Shelf>;
  /** names and folders that are not saved to QDN yet */
  changes: Changes;
  /** A device that saves at the same moment doesn't know of these, and its list comes without them. */
  recent: Recent;
  saving: boolean;
}

const UNREAD: Shelf = { list: null, failed: null, reading: false, at: 0 };

export const library = createStore<Library>({ address: '', account: null, accountFailed: null, mine: UNREAD, groups: {}, changes: {}, recent: {}, saving: false });

/** What couldn't be read this time stays as it was known. */
export const setAccount = (now: Account): void => library.set(({ account }) => ({ account: { ...now, groups: now.groups ?? account?.groups ?? null, balance: now.balance ?? account?.balance ?? null } }));

export async function loadAccount(): Promise<void> {
  library.set({ accountFailed: null });
  try {
    const asking = theSource().account();
    // Whose it is doesn't need the node, and from then on what is changed here stays on the device.
    const address = await theSource().whose().catch(() => '');
    library.set({ address });
    await bringBack();
    setAccount(await asking);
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

const groupAt = (place: Place): number | undefined => (place.at === 'group' ? place.id : undefined);

// ---- what is only on this device -----------------------------------------------------------------

type Held = Pick<Library, 'changes' | 'recent'>;

interface Lines {
  files: FileNote[];
  folders: FolderNote[];
}

interface Kept extends ListId, Lines {
  recent?: Lines & { at: number };
}

/** On the device, without the keys of files: they bring those along. */
const linesOf = ({ files, folders }: Notes): Lines => ({ files: [...files.values()].map(({ key: _key, ...rest }) => rest), folders: [...folders.values()] });

const toKept = ({ changes, recent }: Held): Record<string, Kept> =>
  Object.fromEntries(
    Object.entries({ ...recent, ...changes }).map(([key, { owner, group }]) => {
      const before = recent[key];
      return [key, { owner, group, ...linesOf(changes[key]?.notes ?? NO_NOTES), ...(before ? { recent: { ...linesOf(before.notes), at: before.at } } : {}) }];
    }),
  );

function fromKept(kept: Record<string, Kept> = {}): Held {
  const held: Held = { changes: {}, recent: {} };
  for (const [key, { owner, group, files, folders, recent }] of Object.entries(kept)) {
    if (files.length || folders.length) held.changes[key] = { owner, group, notes: notesOf(files, folders) };
    if (recent) held.recent[key] = { owner, group, notes: notesOf(recent.files, recent.folders), at: recent.at };
  }
  return held;
}

const holds = ({ changes, recent }: Held): boolean => Object.keys(changes).length + Object.keys(recent).length > 0;

const both = <T extends ToSave>(a: Record<string, T>, b: Record<string, T>): Record<string, T> =>
  Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map((key) => [key, { ...(a[key] ?? b[key]), notes: join(a[key]?.notes ?? NO_NOTES, b[key]?.notes ?? NO_NOTES) }]));

/**
 * What QDN knows waits no longer. What was saved and isn't there any more waits again: another device
 * saved at the same moment. As long as a list couldn't be read, nothing is known about it.
 */
function sorted(all: Held): Held {
  if (!holds(all)) return all;
  const { changes, recent } = all;
  const held: Held = { changes: {}, recent: {} };
  for (const [key, { owner, group }] of Object.entries({ ...recent, ...changes })) {
    const there = theSource().saved({ owner, group });
    if (!there) {
      if (changes[key]) held.changes[key] = changes[key];
      if (recent[key]) held.recent[key] = recent[key];
      continue;
    }
    const { notes: old, at: before } = recent[key] ?? { notes: NO_NOTES, at: 0 };
    const now = changes[key]?.notes ?? NO_NOTES;
    const fresh = without(now, there);
    const saved = without(now, fresh);
    const lost = without(old, there);
    // A new name says nothing about a move that is saved already: so only what is lost is said once more.
    const waits = join(fresh, lost);
    const known = join(saved, without(old, lost));
    const at = sizeOf(saved) ? Date.now() : before;
    if (sizeOf(waits)) held.changes[key] = { owner, group, notes: waits };
    if (sizeOf(known) && Date.now() - at < SURE_MS) held.recent[key] = { owner, group, notes: known, at };
  }
  return held;
}

/** Changes the device and the app in the same way. Another window may have put something there, too. */
async function keep(change: (held: Held) => Held): Promise<void> {
  library.set(change);
  const { address } = library.get();
  if (!address) return;
  await theSource().safe.update<Record<string, Kept>>(`changes ${address}`, (kept) => {
    const next = change(fromKept(kept));
    return holds(next) ? toKept(next) : undefined;
  });
}

/** What was held on this device when the app was closed, together with what was changed before it was known whose it is. */
async function bringBack(): Promise<void> {
  const { address, changes, recent } = library.get();
  if (!address) return;
  const kept = fromKept(await theSource().safe.get<Record<string, Kept>>(`changes ${address}`));
  const all: Held = { changes: both(changes, kept.changes), recent: both(recent, kept.recent) };
  await keep((held) => sorted({ changes: both(held.changes, all.changes), recent: both(held.recent, all.recent) }));
  for (const place of places()) put(place, (shelf) => (shelf.list ? { ...shelf, list: withChanges(place, shelf.list) } : shelf));
}

const places = (): Place[] => [{ at: 'mine' }, ...Object.keys(library.get().groups).map((id): Place => ({ at: 'group', id: Number(id) }))];

/** The list as it was read, with what waits on this device. */
const withChanges = (place: Place, list: Listing): Listing => withNotes(list, inPlace(join(...Object.values(library.get().changes).map((c) => c.notes)), groupAt(place)));

/** Puts something into a list. It shows at once, stays on this device, and waits until the list is saved. */
function touch(place: Place, list: ListId, files: readonly FileNote[], folders: readonly FolderNote[] = []): void {
  const notes = notesOf(files, folders);
  if (!sizeOf(notes)) return;
  void keep(({ changes, recent }) => ({ changes: both<ToSave>({ [listKeyOf(list)]: { owner: list.owner, group: list.group, notes } }, changes), recent }));
  put(place, (shelf) => (shelf.list ? { ...shelf, list: withChanges(place, shelf.list) } : shelf));
}

/** Lets go of everything that QDN knows by now, also of what another window has put on the device. */
export const letGo = (): Promise<void> => keep(sorted);

export const countChanges = (changes: Changes): number => Object.values(changes).reduce((sum, c) => sum + sizeOf(c.notes), 0);

// ---- reading -------------------------------------------------------------------------------------

/** What opened files turned out to be, by key: a list that is read again doesn't know it. */
const learned = new Map<string, string>();
const withLearned = (list: Listing): Listing => {
  const type = (f: FileEntry): string => f.type || (learned.get(keyOf(f)) ?? '');
  return learned.size ? { ...list, files: list.files.map((f) => (type(f) === f.type ? f : { ...f, type: type(f) })) } : list;
};

/** The reading that counts, by place: what an older one still brings is dropped. */
const readings = new Map<string, symbol>();

async function read(place: Place, ask: (onPart: (list: Listing) => void) => Promise<Listing>): Promise<void> {
  const key = place.at === 'group' ? String(place.id) : 'mine';
  const run = Symbol(key);
  readings.set(key, run);
  const newest = () => readings.get(key) === run;
  put(place, (shelf) => ({ ...shelf, failed: null, reading: true }));
  const show = (list: Listing) => {
    if (!newest()) return;
    library.set(sorted);
    put(place, (shelf) => ({ ...shelf, list: withChanges(place, withLearned(list)) }));
  };
  try {
    show(await ask(show));
    if (!newest()) return;
    put(place, (shelf) => ({ ...shelf, reading: false, at: Date.now() }));
    // Another device may have saved the same, or the answer to a saving got lost.
    await letGo();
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

/** When one's groups couldn't be read, it may be one of them. */
const isIn = (s: Library, group: number): boolean => !s.account?.groups || s.account.groups.some((g) => g.id === group);

/** Into a group one isn't in, nothing can be added: it would show there as from somebody who has left. */
export const canAddTo = (s: Library, place: Place): boolean => place.at === 'mine' || (place.at === 'group' && isIn(s, place.id));

/** A folder in a group belongs to a name, so the names have to be known. */
export const canMakeFolder = (s: Library, place: Place): boolean => place.at === 'mine' || (place.at === 'group' && !!s.account?.names.length && isIn(s, place.id));

export const groupOf = (s: Library, id: number | undefined): Group | undefined => (id === undefined ? undefined : (s.account?.groups?.find((g) => g.id === id) ?? s.groups[id]?.list?.about));

// ---- changing ------------------------------------------------------------------------------------

const placeOfFile = (file: FileEntry): Place => (file.group === undefined ? { at: 'mine' } : { at: 'group', id: file.group });
/** Files in a group stand in the list of the name that published them, all others in one's own. */
export const listOf = ({ owner, group }: Pick<FileEntry, 'owner' | 'group'>): ListId => (group === undefined ? MY_LIST : { owner, group });
/** A folder others see stands in the list of whoever made it, any other in one's own. */
const listOfFolder = (group: number | undefined, { owner }: Folder): ListId => (group === undefined || !owner ? MY_LIST : { owner, group });

/** Later than what was there, also when the clock of another device is ahead. */
const later = (before = 0): number => Math.max(Date.now(), before + 1);

const said = ({ service, owner, id, group, seal, changed }: FileEntry, what: Pick<Partial<FileNote>, 'name' | 'folder' | 'pinned'>): FileNote => ({ service, owner, id, name: '', type: '', size: 0, ...(group === undefined ? {} : { group }), ...(seal?.for === 'group' ? { sealed: seal.for } : {}), ...what, changed: later(changed) });
/** Whoever names a folder in a private group tells only its members, also when it is opened before that is saved. */
const folderNote = (group: number | undefined, folder: Folder, what: Partial<FolderNote>): FolderNote => ({ ...folder, ...(group === undefined ? {} : { group }), ...(folder.owner && !groupOf(library.get(), group)?.open ? { sealed: 'group' } : {}), ...what, changed: later(folder.changed) });

/** Changes only what is shown. */
function change(place: Place, fn: (list: Listing) => Listing): void {
  put(place, (shelf) => (shelf.list ? { ...shelf, list: fn(shelf.list) } : shelf));
}

/** What came to light when a file was opened: a private file without a name is a picture, a text … */
export function learnType(file: FileEntry, type: string): void {
  if (!type || file.type) return;
  learned.set(keyOf(file), type);
  change(placeOfFile(file), withLearned);
}

/** A file that is on QDN now, new or as the next version of one. Its place and its name wait here until its list is there, too. */
export function addFile(file: FileEntry): void {
  const place = placeOfFile(file);
  const { before, ...rest } = file;
  // How it was sealed says what can be done with it, also before its list is read again.
  const seal = theSource().sealOf(file);
  const now: FileEntry = { ...rest, ...(seal ? { seal } : {}) };
  const isIt = (f: FileEntry) => keyOf(f) === keyOf(file);
  if (before) forgetContent(file);
  change(place, (list) => {
    if (!list.files.some(isIt)) return { ...list, files: [now, ...list.files] };
    return before ? { ...list, files: list.files.map((f) => (isIt(f) ? { ...f, at: now.at } : f)) } : list;
  });
  touch(place, listOf(file), [noteOf(file)]);
}

export function renameFile(file: FileEntry, name: string): void {
  if (name !== file.name) touch(placeOfFile(file), listOf(file), [said(file, { name })]);
}

/** Pinned files stand above all others. */
export const pinFile = (file: FileEntry, pinned: boolean): void => touch(placeOfFile(file), listOf(file), [said(file, { pinned })]);

/** A folder in a group shows for all members, unless it lies in one that only oneself sees. */
export function createFolder(place: Place, name: string, parent: string | null): Folder {
  const group = groupAt(place);
  const above = parent ? shelfOf(library.get(), place).list?.folders.find((f) => f.id === parent) : undefined;
  const owner = group === undefined || (above && !above.owner) ? undefined : library.get().account?.names[0];
  const folder: Folder = { id: owner ? folderIn(owner, newFolderId()) : newFolderId(), name, parent, ...(owner ? { owner } : {}) };
  touch(place, listOfFolder(group, folder), [], [folderNote(group, folder, {})]);
  return folder;
}

export function renameFolder(place: Place, folder: Folder, name: string): void {
  const group = groupAt(place);
  if (name !== folder.name) touch(place, listOfFolder(group, folder), [], [folderNote(group, folder, { name })]);
}

export function moveItems(place: Place, files: readonly FileEntry[], folders: readonly Folder[], to: string | null): number {
  const group = groupAt(place);
  const moved = files.filter((f) => f.folder !== to);
  const down = folders.filter((f) => f.parent !== to && f.id !== to);
  for (const file of moved) touch(place, listOf(file), [said(file, { folder: to })]);
  for (const folder of down) touch(place, listOfFolder(group, folder), [], [folderNote(group, folder, { parent: to })]);
  return moved.length + down.length;
}

/** Only the folder goes. What lies in it moves up, and one whose name is taken there gets a free one. */
export function deleteFolder(place: Place, folder: Folder): void {
  const group = groupAt(place);
  const all = shelfOf(library.get(), place).list?.folders ?? [];
  const names = all.filter((f) => f.parent === folder.parent && f.id !== folder.id).map((f) => f.name);
  touch(place, listOfFolder(group, folder), [], [folderNote(group, folder, { gone: true })]);
  for (const child of all.filter((f) => f.parent === folder.id && canChangeFolder(f))) {
    const name = freeName(child.name, names);
    names.push(name);
    if (name !== child.name) renameFolder(place, { ...child, parent: folder.parent }, name);
  }
}

/** Only whoever made a folder in a group can change it. */
export const canChangeFolder = (folder: Folder): boolean => !folder.owner || !!library.get().account?.names.includes(folder.owner);

/** A file that is no longer on QDN leaves the list, and nothing about it waits any longer. */
export function dropFile(file: FileEntry): void {
  const key = keyOf(file);
  forgetContent(file);
  const rest = <T extends ToSave>(lists: Record<string, T>): Record<string, T> =>
    Object.fromEntries(
      Object.entries(lists).flatMap(([list, all]) => {
        const notes = { ...all.notes, files: new Map([...all.notes.files].filter(([k]) => k !== key)) };
        return sizeOf(notes) ? [[list, { ...all, notes }]] : [];
      }),
    );
  void keep(({ changes, recent }) => ({ changes: rest(changes), recent: rest(recent) }));
  change(placeOfFile(file), (list) => ({ ...list, files: list.files.filter((f) => keyOf(f) !== key) }));
}

// ---- saving --------------------------------------------------------------------------------------

/**
 * The lists that go along with these files: what is said about them, and what waits in the same lists
 * anyway. A folder they lie in can wait in another one, that goes along, too: else they would lie
 * nowhere for everybody else.
 */
export function listsFor(files: readonly Pick<FileEntry, 'owner' | 'group' | 'folder'>[], changes: Changes = library.get().changes): ToSave[] {
  const lists = new Map<string, ToSave>();
  const take = (id: ListId) => {
    const key = listKeyOf(id);
    if (!lists.has(key)) lists.set(key, { ...id, notes: changes[key]?.notes ?? NO_NOTES });
  };
  files.forEach((file) => take(listOf(file)));
  for (const [key, change] of Object.entries(changes)) {
    const above = files.flatMap((f) => pathTo([...change.notes.folders.values()], f.folder));
    if (above.length && !lists.has(key)) take(change);
  }
  return [...lists.values()];
}

/** How many lists on QDN that is. In an open group, what is sealed from the time when it was private has one of its own. */
export function countLists(lists: readonly ToSave[], adding = false, s: Library = library.get()): number {
  return lists.reduce((n, { group, notes }) => {
    if (!groupOf(s, group)?.open) return n + 1;
    const sealed = [...notes.files.values(), ...notes.folders.values()].map((note) => !!note.sealed);
    return n + (sealed.includes(true) && (adding || sealed.includes(false)) ? 2 : 1);
  }, 0);
}

/** The same lists with what is to be said about new files. */
export const withFiles = (lists: readonly ToSave[], files: readonly FileEntry[]): ToSave[] =>
  lists.map((list) => ({ ...list, notes: join(notesOf(files.filter((f) => listKeyOf(listOf(f)) === listKeyOf(list)).map(noteOf)), list.notes) }));

/** These lists were sent. What is on QDN waits no longer. */
export async function sent(lists: readonly ToSave[]): Promise<void> {
  await letGo();
  // The first list takes along everything 0.2.7 knew.
  const mine = lists.find((l) => l.group === undefined);
  const there = mine && theSource().saved(mine);
  if (there && !sizeOf(without(mine.notes, there))) change({ at: 'mine' }, (list) => ({ ...list, notes: list.notes?.filter((n) => n !== 'onlyHere') }));
}

/** The lists that wait to be saved. With one's own goes all an earlier Q-Manager knew, so that waits as well. */
export function listsToSave({ changes, mine }: Library = library.get()): ToSave[] {
  const own = listKeyOf(MY_LIST);
  const old = !changes[own] && mine.list?.notes?.includes('onlyHere');
  return [...(old ? [{ ...MY_LIST, notes: NO_NOTES }] : []), ...Object.values(changes)];
}

/** Saves everything that is only on this device. */
export async function saveLists(): Promise<void> {
  const lists = listsToSave();
  library.set({ saving: true });
  try {
    await theSource().saveLists(lists);
    await sent(lists);
  } catch (e) {
    // Of two lists, one may have got there.
    await letGo();
    throw e;
  } finally {
    library.set({ saving: false });
  }
}

/** Files that are added while a list is being saved wait for it: else it would be paid twice. */
export const whenSaved = (): Promise<void> =>
  new Promise((go) => {
    if (!library.get().saving) return go();
    const stop = library.watch(() => {
      if (library.get().saving) return;
      stop();
      go();
    });
  });

/** Files whose name nobody knows are called by what they are: in another language they are called anew. */
watchLanguage(() => {
  const anew = (shelf: Shelf): Shelf => (shelf.list ? { ...shelf, list: { ...shelf.list, files: shelf.list.files.map((f) => (f.nameless && f.seal ? { ...f, name: namelessName(f.seal) } : f)) } } : shelf);
  library.set(({ mine, groups }) => ({ mine: anew(mine), groups: Object.fromEntries(Object.entries(groups).map(([id, shelf]) => [id, anew(shelf)])) }));
});
