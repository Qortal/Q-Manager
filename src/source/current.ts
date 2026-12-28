import { keyOf, type FileEntry } from '../files/types';
import { madeUpSource } from './madeUp';
import type { Source } from './source';

/** How many opened files stay in memory: enough to go back and forth, not a whole evening of films. */
const KEEP = 4;

let source: Source | null = null;
const contents = new Map<string, Promise<Blob>>();

/** The one source the app uses. The first version only has the made-up one. */
export function theSource(): Source {
  source ??= madeUpSource();
  return source;
}

export function setSource(next: Source | null): void {
  source = next;
  contents.clear();
}

/** A file's content, fetched once and kept while it is being looked at. */
export function contentOf(file: FileEntry, onPart?: (part: number) => void): Promise<Blob> {
  const key = keyOf(file);
  const known = contents.get(key);
  if (known) return known;
  const run = theSource().content(file, new AbortController().signal, onPart);
  contents.set(key, run);
  for (const old of [...contents.keys()].slice(0, -KEEP)) contents.delete(old);
  // What failed is asked for again the next time.
  run.catch(() => {
    if (contents.get(key) === run) contents.delete(key);
  });
  return run;
}

export const forgetContent = (file: FileEntry): boolean => contents.delete(keyOf(file));
