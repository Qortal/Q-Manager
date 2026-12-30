import { keyOf, type FileEntry } from '../../files/types';
import { dotsIn } from '../../files/bytes';
import { queueOf } from './node';

/** Twice as wide as the largest tile, for sharp screens. */
const EDGE = 400;
const DOTS_MAX = 50_000_000;
const KEEP = 3000;

/** A small copy, so that a page full of photos doesn't hold every photo in full size. null: it can't be drawn. */
async function shrink(blob: Blob): Promise<Blob | null> {
  if (!/^image\/(png|jpeg|gif|webp|avif|bmp)/.test(blob.type) || typeof createImageBitmap !== 'function') return null;
  if (dotsIn(new Uint8Array(await blob.slice(0, 256 * 1024).arrayBuffer())) > DOTS_MAX) return null;
  const whole = await createImageBitmap(blob);
  try {
    // A tile is filled, so the short side counts; a very long picture isn't kept at its full length.
    const scale = Math.min(1, EDGE / Math.min(whole.width, whole.height), (3 * EDGE) / Math.max(whole.width, whole.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(whole.width * scale));
    canvas.height = Math.max(1, Math.round(whole.height * scale));
    canvas.getContext('2d')?.drawImage(whole, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/webp', 0.8));
  } finally {
    whole.close();
  }
}

export interface SmallPictures {
  of: (file: FileEntry) => string | null | undefined;
  draw: (file: FileEntry) => Promise<string | null>;
  /** makes one from a file that is in memory anyway, opened or just published, so sealed pictures get one too */
  keep: (file: FileEntry, blob: Blob) => void;
  watch: (tell: () => void) => () => void;
}

/** Where small pictures stay when the app is closed. */
export interface PictureStore {
  has: (key: string) => boolean;
  /** Throws when it can't be opened. */
  get: (key: string) => Promise<Blob>;
  put: (key: string, picture: Blob) => void;
  drop: (key: string) => void;
}

/** `load` fetches a picture, `mayLoad` says whether it is worth it without being asked. */
export function smallPictures(load: (file: FileEntry) => Promise<Blob>, mayLoad: (file: FileEntry) => boolean, store: PictureStore): SmallPictures {
  const known = new Map<string, string | null>();
  const onTheWay = new Map<string, Promise<string | null>>();
  const watchers = new Set<() => void>();
  // The last one asked for goes first: that is where somebody is looking now.
  const inTurn = queueOf(2, true);
  // Another content can come under the same id. When a new file was published is only known once it is on QDN, but how large it is, its list says at once.
  const keyFor = (file: FileEntry): string => `${keyOf(file)}@${file.from ? file.at : file.size}`;

  const remember = (key: string, small: Blob | null): string | null => {
    const picture = small && URL.createObjectURL(small);
    known.set(key, picture);
    for (const old of [...known.keys()].slice(0, -KEEP)) {
      const url = known.get(old);
      if (url) URL.revokeObjectURL(url);
      known.delete(old);
    }
    watchers.forEach((tell) => tell());
    return picture;
  };
  /** From here, else out of the file. */
  const get = async (key: string, from: () => Promise<Blob | null>): Promise<Blob | null> => {
    if (store.has(key)) {
      const there = await store.get(key).catch(() => store.drop(key));
      if (there) return there;
    }
    const whole = await from();
    const small = whole && (await shrink(whole));
    if (small) store.put(key, small);
    return small;
  };
  const make = (key: string, from: () => Promise<Blob | null>): Promise<string | null> => {
    const run = inTurn(() => get(key, from))
      // Not there right now: the next time this row comes into view it is tried again.
      .then((picture) => remember(key, picture), () => null)
      .finally(() => onTheWay.delete(key));
    onTheWay.set(key, run);
    return run;
  };

  return {
    of(file) {
      const key = keyFor(file);
      const there = known.get(key);
      if (there) return there;
      if (file.small) return file.small;
      return onTheWay.has(key) || (there !== null && (store.has(key) || mayLoad(file))) ? undefined : null;
    },
    draw(file) {
      const key = keyFor(file);
      // A sealed one is never opened without being asked.
      return onTheWay.get(key) ?? make(key, async () => (mayLoad(file) ? load(file) : null));
    },
    keep(file, blob) {
      const key = keyFor(file);
      if (!known.get(key) && !onTheWay.has(key)) void make(key, () => Promise.resolve(blob));
    },
    watch(tell) {
      watchers.add(tell);
      return () => watchers.delete(tell);
    },
  };
}
