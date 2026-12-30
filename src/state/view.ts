import { NO_FILTER, type Filter, type Sort } from '../files/order';
import { words } from '../device/words';
import type { FileEntry, Folder } from '../files/types';
import { load, type Place } from './library';
import { createStore } from './store';

export type Dialog =
  | { is: 'add'; files: File[] }
  | { is: 'delete'; files: FileEntry[] }
  /** `picked` is the newer version */
  | { is: 'replace'; file: FileEntry; picked?: File }
  | { is: 'details'; file: FileEntry }
  | { is: 'renameFile'; file: FileEntry }
  | { is: 'renameFolder'; folder: Folder }
  | { is: 'newFolder' }
  | { is: 'move'; files: FileEntry[]; folders: Folder[] }
  | { is: 'deleteFolder'; folder: Folder }
  | { is: 'news' };

export type Layout = 'list' | 'tiles';

interface View {
  place: Place;
  folder: string | null;
  filter: Filter;
  sort: Sort;
  layout: Layout;
  /** keys of the chosen files */
  selected: ReadonlySet<string>;
  /** where a choice with Shift begins */
  anchor: string | null;
  /** key of the file that is being looked at */
  open: string | null;
  dialog: Dialog | null;
}

const NONE: ReadonlySet<string> = new Set();

/** Tiles show what is in a file, so that is how it begins. Who chose the list on this device gets the list. */
const looks = words('q-manager-2-looks');

export const view = createStore<View>({ place: { at: 'mine' }, folder: null, filter: NO_FILTER, sort: 'date', layout: looks.all().includes('list') ? 'list' : 'tiles', selected: NONE, anchor: null, open: null, dialog: null });

/** Going back and forth between places doesn't ask the node each time. */
const FRESH_MS = 60_000;

/** Another place starts at its top level, without the search from before. */
export function go(place: Place): void {
  view.set({ place, folder: null, filter: NO_FILTER, selected: NONE, anchor: null, open: null });
  void load(place, FRESH_MS);
}

export function enter(folder: string | null): void {
  view.set({ folder, filter: NO_FILTER, selected: NONE, anchor: null });
}

export const setFilter = (change: Partial<Filter>): void => view.set((v) => ({ filter: { ...v.filter, ...change }, selected: NONE, anchor: null }));
export const clearFilter = (): void => view.set({ filter: NO_FILTER });

export function showAs(layout: Layout): void {
  if (layout === 'list') looks.add('list');
  else looks.drop(['list']);
  view.set({ layout });
}

export const show = (dialog: Dialog): void => view.set({ dialog });
export const closeDialog = (): void => view.set({ dialog: null });
export const openFile = (key: string | null): void => view.set({ open: key });
export const clearSelection = (): void => view.set({ selected: NONE, anchor: null });

/** Adds or takes away one file; with `range`, everything from the last one chosen to this one. */
export function choose(key: string, order: readonly string[], range = false): void {
  view.set((v) => {
    const selected = new Set(v.selected);
    const from = v.anchor ? order.indexOf(v.anchor) : -1;
    const to = order.indexOf(key);
    if (range && from >= 0 && to >= 0) {
      for (const k of order.slice(Math.min(from, to), Math.max(from, to) + 1)) selected.add(k);
      return { selected };
    }
    if (selected.has(key)) selected.delete(key);
    else selected.add(key);
    return { selected, anchor: key };
  });
}

export const chooseAll = (order: readonly string[]): void => view.set({ selected: new Set(order), anchor: null });

/** Starts where the address says: from a group's chat, Hub opens the app with ?groupId=812 (F37). */
export function startPlace(search: string): Place {
  const id = Number(new URLSearchParams(search).get('groupId'));
  return Number.isSafeInteger(id) && id > 0 ? { at: 'group', id } : { at: 'mine' };
}
