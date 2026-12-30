import { describe, expect, it } from 'vitest';
import { branchOf, countKinds, filterFiles, NO_FILTER, pathTo, placesIn, sections, sortFiles } from './order';
import type { FileEntry, Folder } from './types';

const make = (name: string, more: Partial<FileEntry> = {}): FileEntry => ({ service: 'FILE', owner: 'Mara Lind', id: name, name, type: '', size: 10, at: 0, access: 'public', folder: null, ...more });
const names = (files: FileEntry[]) => files.map((f) => f.name);
const NOW = new Date(2026, 11, 20).getTime();

describe('F47 order', () => {
  const files = [make('b 10.txt', { at: 1, size: 5 }), make('b 2.txt', { at: 3, size: 9 }), make('a.jpg', { at: 2, size: 7 })];

  it('newest first, by name as a person counts, by size and by kind', () => {
    expect(names(sortFiles(files, 'date'))).toEqual(['b 2.txt', 'a.jpg', 'b 10.txt']);
    expect(names(sortFiles(files, 'name'))).toEqual(['a.jpg', 'b 2.txt', 'b 10.txt']);
    expect(names(sortFiles(files, 'size'))).toEqual(['b 2.txt', 'a.jpg', 'b 10.txt']);
    expect(names(sortFiles(files, 'kind'))).toEqual(['a.jpg', 'b 2.txt', 'b 10.txt']);
  });

  it('puts a heading above every month, with the year when it is another one', () => {
    const list = [make('new', { at: NOW }), make('old', { at: new Date(2026, 10, 3).getTime() }), make('older', { at: new Date(2025, 11, 3).getTime() })];
    expect(sections(list, 'date', NOW).map((s) => s.title)).toEqual(['December', 'November', 'December 2025']);
    expect(sections(list, 'name', NOW).map((s) => s.title)).toEqual(['']);
    expect(sections([], 'name', NOW)).toEqual([]);
  });
});

describe('F47 search and filter', () => {
  const files = [make('Harbour at dusk.jpg'), make('Harbour map.pdf', { owner: 'Oskar Winter', access: 'private' }), make('Mühle.txt')];

  it('finds words in any order, in upper or lower case, and by who it is from', () => {
    expect(names(filterFiles(files, { ...NO_FILTER, text: 'dusk HARB' }))).toEqual(['Harbour at dusk.jpg']);
    expect(names(filterFiles(files, { ...NO_FILTER, text: 'oskar' }))).toEqual(['Harbour map.pdf']);
    expect(names(filterFiles(files, { ...NO_FILTER, text: 'mu\u0308hle' }))).toEqual(['Mühle.txt']);
    expect(filterFiles(files, { ...NO_FILTER, text: '   ' })).toHaveLength(3);
  });

  it('by kind, by name and by who can open them', () => {
    expect(names(filterFiles(files, { ...NO_FILTER, kind: 'document' }))).toEqual(['Harbour map.pdf', 'Mühle.txt']);
    expect(names(filterFiles(files, { ...NO_FILTER, owner: 'Oskar Winter' }))).toEqual(['Harbour map.pdf']);
    expect(names(filterFiles(files, { ...NO_FILTER, access: 'private' }))).toEqual(['Harbour map.pdf']);
  });

  it('counts the kinds that are there and only those', () => {
    expect(countKinds(files)).toEqual([{ kind: 'picture', count: 1 }, { kind: 'document', count: 2 }]);
  });
});

describe('folders', () => {
  const folders: Folder[] = [{ id: 'a', name: 'A', parent: null }, { id: 'b', name: 'B', parent: 'a' }, { id: 'c', name: 'C', parent: 'b' }, { id: 'x', name: 'X', parent: 'y' }, { id: 'y', name: 'Y', parent: 'x' }];

  it('the path leads from the top to the folder, and a loop ends it', () => {
    expect(pathTo(folders, 'c').map((f) => f.name)).toEqual(['A', 'B', 'C']);
    expect(pathTo(folders, 'x').map((f) => f.name)).toEqual(['Y', 'X']);
    expect(pathTo(folders, null)).toEqual([]);
  });

  it('a branch is the folder and everything below it', () => {
    expect([...branchOf(folders, 'b')]).toEqual(['b', 'c']);
    expect([...branchOf(folders, 'x')].sort()).toEqual(['x', 'y']);
  });

  it('what lies in a folder that is gone shows at the top, never nowhere', () => {
    expect(placesIn(folders)('gone')).toBeNull();
    expect(placesIn(folders)('b')).toBe('b');
  });
});
