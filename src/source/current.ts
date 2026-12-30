import { keyOf, type FileEntry } from '../files/types';
import type { Source } from './source';

/** How many opened files stay in memory, and how much they may take: enough to go back and forth, not a whole evening of films. */
const KEEP = 6;
const KEEP_BYTES = 256 * 1024 * 1024;

interface Opening {
  run: Promise<Blob>;
  stop: AbortController;
  /** which version of the file this is */
  at: number;
  /** how many want it; when nobody does any more, it isn't loaded to the end */
  wanted: number;
  /** how large it is, once it is here */
  size?: number;
  onPart: Set<(part: number) => void>;
}

let source: Source | null = null;
const contents = new Map<string, Opening>();

/** The one source the app uses: QDN in Hub, made-up files in a plain browser. */
export function theSource(): Source {
  if (!source) throw new Error('No source yet');
  return source;
}

export function setSource(next: Source | null): void {
  source = next;
  contents.clear();
}

/** Lets go of the ones that were opened first, never of the last one. */
function tidy(): void {
  let bytes = 0;
  [...contents].reverse().forEach(([key, opening], i) => {
    bytes += opening.size ?? 0;
    if (i && (i >= KEEP || bytes > KEEP_BYTES)) contents.delete(key);
  });
}

/**
 * A file's content, fetched once and kept while it is being looked at. It stops when nobody waits for it any
 * more. Another device can put a newer version in its place: that one is fetched anew.
 */
export function contentOf(file: FileEntry, onPart?: (part: number) => void, signal?: AbortSignal): Promise<Blob> {
  const key = keyOf(file);
  let opening = contents.get(key);
  if (opening?.at !== file.at) {
    const stop = new AbortController();
    const onParts: Opening['onPart'] = new Set();
    const mine: Opening = { run: theSource().content(file, stop.signal, (part) => onParts.forEach((tell) => tell(part))), stop, at: file.at, wanted: 0, onPart: onParts };
    opening = mine;
    contents.delete(key);
    contents.set(key, mine);
    mine.run.then(
      (blob) => {
        mine.size = blob.size;
        tidy();
      },
      // What failed is asked for again the next time.
      () => contents.get(key) === mine && contents.delete(key),
    );
  }
  const mine = opening;
  mine.wanted += 1;
  if (onPart) mine.onPart.add(onPart);
  signal?.addEventListener(
    'abort',
    () => {
      mine.wanted -= 1;
      if (onPart) mine.onPart.delete(onPart);
      if (mine.wanted || mine.size !== undefined) return;
      mine.stop.abort();
      if (contents.get(key) === mine) contents.delete(key);
    },
    { once: true },
  );
  return mine.run;
}

/** The content of a file that was opened a moment ago. */
export async function atHand(file: FileEntry): Promise<Blob | undefined> {
  const there = contents.get(keyOf(file));
  return there?.at === file.at && there.size !== undefined ? there.run : undefined;
}

/** How often a file got another content since the app was opened. */
const turns = new Map<string, number>();

/** It has another content now, or none any more. */
export function forgetContent(file: FileEntry): void {
  const key = keyOf(file);
  contents.delete(key);
  turns.set(key, (turns.get(key) ?? 0) + 1);
}

/** Whoever shows a file begins anew when this is another number. */
export const turnOf = (file: FileEntry): number => turns.get(keyOf(file)) ?? 0;
