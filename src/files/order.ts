import { formatMonth } from './format';
import { kindOf, KINDS } from './kinds';
import { sameName } from './names';
import { locale, t } from '../text';
import type { Access, FileEntry, Folder, Kind } from './types';

export type Sort = 'date' | 'name' | 'size' | 'kind';

export interface Filter {
  text: string;
  kind: Kind | 'all';
  /** a name, or '' for everybody */
  owner: string;
  access: Access | 'all';
}

export const NO_FILTER: Filter = { text: '', kind: 'all', owner: '', access: 'all' };

export const isFiltered = (f: Filter): boolean => !!f.text.trim() || f.kind !== 'all' || !!f.owner || f.access !== 'all';

/** What a search looks through, made once for each file: with every letter all of them are searched. */
const searched = new WeakMap<FileEntry, string>();
function searchedIn(file: FileEntry): string {
  let text = searched.get(file);
  if (text === undefined) searched.set(file, (text = `${sameName(file.name)} ${sameName(file.owner)}`));
  return text;
}

/** Every word has to be in the name (or in who it is from), in any order. */
const matchesText = (file: FileEntry, words: string[]): boolean => words.every((w) => searchedIn(file).includes(w));

export function filterFiles(files: readonly FileEntry[], filter: Filter, withKind = true): FileEntry[] {
  const words = sameName(filter.text).split(/\s+/).filter(Boolean);
  return files.filter(
    (f) =>
      (!withKind || filter.kind === 'all' || kindOf(f) === filter.kind) &&
      (!filter.owner || f.owner === filter.owner) &&
      (filter.access === 'all' || f.access === filter.access) &&
      matchesText(f, words),
  );
}

export function sortFiles(files: readonly FileEntry[], by: Sort): FileEntry[] {
  const names = new Intl.Collator(locale(), { numeric: true, sensitivity: 'base' });
  const byName = (a: FileEntry, b: FileEntry) => names.compare(a.name, b.name) || b.at - a.at;
  const order: Record<Sort, (a: FileEntry, b: FileEntry) => number> = {
    date: (a, b) => b.at - a.at || byName(a, b),
    name: byName,
    size: (a, b) => b.size - a.size || byName(a, b),
    kind: (a, b) => KINDS.indexOf(kindOf(a)) - KINDS.indexOf(kindOf(b)) || byName(a, b),
  };
  // Pinned files stay on top, whatever the order.
  return [...files].sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || order[by](a, b));
}

export function sortFolders(folders: readonly Folder[]): Folder[] {
  const names = new Intl.Collator(locale(), { numeric: true, sensitivity: 'base' });
  return [...folders].sort((a, b) => names.compare(a.name, b.name));
}

export interface Section {
  title: string;
  files: FileEntry[];
}

/** Newest first gets a heading for each month, every other order is one block. */
export function sections(files: readonly FileEntry[], by: Sort, now: number = Date.now()): Section[] {
  const pinned = files.filter((f) => f.pinned);
  const rest = files.filter((f) => !f.pinned);
  const out: Section[] = pinned.length ? [{ title: t('pinned'), files: pinned }] : [];
  if (by !== 'date') return rest.length ? [...out, { title: pinned.length ? t('moreFiles') : '', files: rest }] : out;
  // Newest first: a month ends with the first file from before it.
  let begins = Infinity;
  for (const f of rest) {
    if (f.at < begins) {
      const day = new Date(f.at);
      begins = new Date(day.getFullYear(), day.getMonth()).getTime();
      out.push({ title: formatMonth(f.at, now), files: [] });
    }
    out[out.length - 1].files.push(f);
  }
  return out;
}

export function countKinds(files: readonly FileEntry[]): { kind: Kind; count: number }[] {
  const counts = new Map<Kind, number>();
  for (const f of files) counts.set(kindOf(f), (counts.get(kindOf(f)) ?? 0) + 1);
  return KINDS.filter((k) => counts.has(k)).map((kind) => ({ kind, count: counts.get(kind) ?? 0 }));
}

export const totalSize = (files: readonly FileEntry[]): number => files.reduce((sum, f) => sum + f.size, 0);

/** From the top level down to `id`. Ends early when a folder is missing, so a loop can't hang it. */
export function pathTo(folders: readonly Folder[], id: string | null): Folder[] {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const path: Folder[] = [];
  for (let at = id ? byId.get(id) : undefined; at && !path.includes(at); at = at.parent ? byId.get(at.parent) : undefined) path.unshift(at);
  return path;
}

/** `id` and every folder below it. */
export function branchOf(folders: readonly Folder[], id: string): Set<string> {
  const out = new Set([id]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const f of folders) {
      if (f.parent && out.has(f.parent) && !out.has(f.id)) {
        out.add(f.id);
        grew = true;
      }
    }
  }
  return out;
}

/** Tells where something shows: a file or folder whose own folder is gone is at the top level, never nowhere. */
export function placesIn(folders: readonly Folder[]): (folder: string | null) => string | null {
  const there = new Set(folders.map((f) => f.id));
  return (folder) => (folder && there.has(folder) ? folder : null);
}
