import { measuresIn } from '../../files/measures';
import { canDraw, showsWhat, smallOf } from '../../files/small';
import { kindOf } from '../../files/kinds';
import { keyOf, type FileEntry } from '../../files/types';
import { reasonOf, type SmallPicture } from '../source';
import { queueOf } from './node';

const KEEP = 3000;
/** How long nobody asks again for a file that just isn't here, and for one that can't be opened or drawn. */
const AWAY_MS = 60_000;
const BROKEN_MS = 10 * 60_000;

export interface SmallPictures {
  of: (file: FileEntry) => SmallPicture | null | undefined;
  /** Without `signal` it is made in any case, with it only while somebody has the file in front of them. */
  draw: (file: FileEntry, signal?: AbortSignal) => Promise<SmallPicture | null>;
  /** makes one from a file that is in memory anyway, opened or just published */
  keep: (file: FileEntry, blob: Blob) => void;
  watch: (tell: () => void) => () => void;
}

/** Where small pictures stay when the app is closed. */
export interface PictureStore {
  has: (key: string) => boolean;
  /** null: there is nothing to draw. Throws when it can't be opened. */
  get: (key: string) => Promise<Blob | null>;
  put: (key: string, picture: Blob | null) => void;
  drop: (key: string) => void;
}

interface Run {
  /** who waits for it */
  asked: (AbortSignal | undefined)[];
  made: Promise<SmallPicture | null>;
}

/** `make` gets a file and draws it small, null when there is nothing to draw. `worthIt` says whether it may without being asked. */
export function smallPictures(make: (file: FileEntry) => Promise<Blob | null>, worthIt: (file: FileEntry) => boolean, store: PictureStore): SmallPictures {
  const known = new Map<string, SmallPicture | null>();
  /** those 0.2.7 kept in its list */
  const fromOld = new WeakMap<FileEntry, SmallPicture>();
  const onTheWay = new Map<string, Run>();
  /** until when it isn't tried again */
  const rests = new Map<string, number>();
  const watchers = new Set<() => void>();
  // One after another from the top, as one reads. What is out of sight by then is left out.
  const inTurn = queueOf(3);
  // Another content can come under the same id. When a new file was published is only known once it is on QDN, but how large it is, its list says at once.
  const keyFor = (file: FileEntry): string => `${keyOf(file)}@${file.from ? file.at : file.size}`;

  const remember = (key: string, small: Blob | null): SmallPicture | null => {
    const picture = small && { url: URL.createObjectURL(small), shows: showsWhat(small.type), ...measuresIn(small.type) };
    known.set(key, picture);
    for (const old of [...known.keys()].slice(0, -KEEP)) {
      const was = known.get(old);
      if (was) URL.revokeObjectURL(was.url);
      known.delete(old);
    }
    watchers.forEach((tell) => tell());
    return picture;
  };
  /** From here, else out of the file. */
  const get = async (key: string, from: () => Promise<Blob | null>): Promise<Blob | null> => {
    if (store.has(key)) {
      const there = await store.get(key).catch(() => {
        store.drop(key);
        return undefined;
      });
      if (there !== undefined) return there;
    }
    const small = await from();
    store.put(key, small);
    return small;
  };
  const start = (key: string, from: () => Promise<Blob | null>, asked: Run['asked']): Promise<SmallPicture | null> => {
    const made = inTurn(async () => {
      if (asked.every((s) => s?.aborted)) return null;
      try {
        return remember(key, await get(key, from));
      } catch (e) {
        rests.set(key, Date.now() + (/^(waiting|node)$/.test(reasonOf(e)) ? AWAY_MS : BROKEN_MS));
        return null;
      }
    }).finally(() => onTheWay.delete(key));
    onTheWay.set(key, { asked, made });
    return made;
  };

  return {
    of(file) {
      const key = keyFor(file);
      const there = known.get(key);
      if (there) return there;
      if (file.small) {
        const old = fromOld.get(file) ?? { url: file.small, shows: kindOf(file) === 'video' ? 'film' : 'picture' };
        fromOld.set(file, old);
        return old;
      }
      if (there === null) return null;
      return onTheWay.has(key) || store.has(key) || (worthIt(file) && !((rests.get(key) ?? 0) > Date.now())) ? undefined : null;
    },
    draw(file, signal) {
      const key = keyFor(file);
      const run = onTheWay.get(key);
      if (!run) return start(key, () => make(file), [signal]);
      run.asked.push(signal);
      return run.made;
    },
    keep(file, blob) {
      const key = keyFor(file);
      if (blob.type && canDraw(blob.type) && !known.get(key) && !onTheWay.has(key)) void start(key, () => smallOf(blob, true), [undefined]);
    },
    watch(tell) {
      watchers.add(tell);
      return () => watchers.delete(tell);
    },
  };
}
