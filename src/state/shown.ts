import { useMemo } from 'react';
import { branchOf, countKinds, filterFiles, isFiltered, placesIn, sections, sortFiles, sortFolders, type Filter, type Section, type Sort } from '../files/order';
import { keyOf, type FileEntry, type Folder, type Kind, type Listing } from '../files/types';
import { useLanguage } from '../text';
import { library, shelfOf, type Place } from './library';
import { view } from './view';

export interface Shown {
  /** folders of this level; none while something is searched or filtered */
  folders: Folder[];
  files: FileEntry[];
  sections: Section[];
  /** how many of each kind lie here and in the folders below */
  kinds: { kind: Kind; count: number }[];
  /** everything here and in the folders below, before the filter */
  all: FileEntry[];
  filtered: boolean;
  /** the names files here come from */
  owners: string[];
  /** in the order they are drawn, for choosing with Shift and for "next file" */
  order: string[];
  /** how many files and folders lie in each folder, without what is further below */
  inFolder: ReadonlyMap<string, number>;
}

const belongs = (place: Place) => (f: FileEntry) => (typeof f.from === 'object') === (place.at === 'otherApps');

/** What one place shows. A search or filter looks through the folders below, too. */
export function shownOf(list: Listing | null, place: Place, folder: string | null, filter: Filter, sort: Sort): Shown {
  const folders = place.at === 'otherApps' ? [] : (list?.folders ?? []);
  const files = (list?.files ?? []).filter(place.at === 'group' ? () => true : belongs(place));
  const placeOf = placesIn(folders);
  const at = placeOf(folder);
  const branch = at ? branchOf(folders, at) : null;
  const all = branch ? files.filter((f) => f.folder && branch.has(f.folder)) : files;
  const filtered = isFiltered(filter);
  const here = filtered ? filterFiles(all, filter) : all.filter((f) => placeOf(f.folder) === at);
  const sorted = sortFiles(here, sort);
  const inFolder = new Map<string, number>();
  for (const id of [...all.map((f) => f.folder), ...folders.map((f) => f.parent)]) if (id) inFolder.set(id, (inFolder.get(id) ?? 0) + 1);
  return {
    folders: filtered ? [] : sortFolders(folders.filter((f) => placeOf(f.parent) === at)),
    files: sorted,
    sections: sections(sorted, sort),
    kinds: countKinds(filterFiles(all, filter, false)),
    all,
    filtered,
    owners: [...new Set(files.map((f) => f.owner))].sort((a, b) => a.localeCompare(b)),
    order: sorted.map(keyOf),
    inFolder,
  };
}

export function useShown(): Shown {
  const place = view.use((v) => v.place);
  const folder = view.use((v) => v.folder);
  const filter = view.use((v) => v.filter);
  const sort = view.use((v) => v.sort);
  const list = library.use((s) => shelfOf(s, place).list);
  const language = useLanguage();
  return useMemo(() => {
    // The headings are texts, and names are put in order the way the language does it.
    void language;
    return shownOf(list, place, folder, filter, sort);
  }, [language, list, place, folder, filter, sort]);
}
