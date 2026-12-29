import { keyOf, type FileEntry } from '../../files/types';
import { dotsIn } from './bytes';
import { queueOf } from './node';

/** Twice as wide as the largest tile, for sharp screens. */
const EDGE = 400;
const DOTS_MAX = 50_000_000;
const KEEP = 3000;

/** A small copy, so that a page full of photos doesn't hold every photo in full size. null: it can't be drawn. */
async function shrink(blob: Blob): Promise<string | null> {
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
    const small = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/webp', 0.8));
    return small && URL.createObjectURL(small);
  } finally {
    whole.close();
  }
}

export interface SmallPictures {
  of: (file: FileEntry) => string | null | undefined;
  draw: (file: FileEntry) => Promise<string | null>;
  /** makes one from a file that was opened anyway, so sealed pictures get one too */
  keep: (file: FileEntry, blob: Blob) => void;
}

/** `load` fetches a picture, `mayLoad` says whether it is worth it without being asked. */
export function smallPictures(load: (file: FileEntry) => Promise<Blob>, mayLoad: (file: FileEntry) => boolean): SmallPictures {
  const known = new Map<string, string | null>();
  const onTheWay = new Map<string, Promise<string | null>>();
  // The last one asked for goes first: that is where somebody is looking now.
  const inTurn = queueOf(2, true);
  const keyFor = (file: FileEntry): string => `${keyOf(file)}@${file.at}`;

  const remember = (key: string, picture: string | null): string | null => {
    known.set(key, picture);
    for (const old of [...known.keys()].slice(0, -KEEP)) {
      const url = known.get(old);
      if (url) URL.revokeObjectURL(url);
      known.delete(old);
    }
    return picture;
  };

  return {
    of(file) {
      const there = known.get(keyFor(file));
      if (there) return there;
      if (file.small) return file.small;
      return there === null || !mayLoad(file) ? null : undefined;
    },
    draw(file) {
      const key = keyFor(file);
      let run = onTheWay.get(key);
      if (!run) {
        run = inTurn(() => load(file).then(shrink))
          // Not there right now: the next time this row comes into view it is tried again.
          .then((picture) => remember(key, picture), () => null)
          .finally(() => onTheWay.delete(key));
        onTheWay.set(key, run);
      }
      return run;
    },
    keep(file, blob) {
      const key = keyFor(file);
      if (known.get(key) || onTheWay.has(key)) return;
      void shrink(blob).then((picture) => picture && remember(key, picture), () => undefined);
    },
  };
}
