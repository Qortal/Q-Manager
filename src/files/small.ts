import { quietly } from '../lib/lazyWithRetry';
import { dotsIn } from './bytes';

/** Twice as wide as the largest tile, for sharp screens. */
const EDGE = 400;
const DOTS_MAX = 50_000_000;
/** A film that has shown nothing after this long is given up. */
const FILM_MS = 20_000;
/** A page is drawn where the app itself runs. If one takes longer than this, no other one is drawn without being asked. */
const PAGE_MS = 2500;

/** What a small picture was taken from. It stands in its type, so it stays with it on the device. */
export type Shows = 'picture' | 'page' | 'film';
export const showsWhat = (type: string): Shows => (/;of=(page|film)$/.exec(type)?.[1] as Shows | undefined) ?? 'picture';

const PICTURE = /^image\/(png|jpeg|gif|webp|avif|bmp)/;
const PDF = 'application/pdf';
let slowPages = false;

/** Whether a small picture can be made of such a file. '' : nobody knows before it is open. */
export const canDraw = (type: string): boolean => !type || PICTURE.test(type) || type.startsWith('video/') || (type === PDF && !slowPages);

const asPicture = (canvas: HTMLCanvasElement, of: Shows): Promise<Blob | null> => new Promise((done) => canvas.toBlob((small) => done(small && small.slice(0, small.size, `image/webp;of=${of}`)), 'image/webp', 0.8));

/** A tile is filled, so the short side counts; a very long picture isn't kept at its full length. */
function drawn(what: CanvasImageSource, width: number, height: number, of: Shows): Promise<Blob | null> {
  const scale = Math.min(1, EDGE / Math.min(width, height), (3 * EDGE) / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  canvas.getContext('2d')?.drawImage(what, 0, 0, canvas.width, canvas.height);
  return asPicture(canvas, of);
}

async function ofPicture(blob: Blob): Promise<Blob | null> {
  if (dotsIn(new Uint8Array(await blob.slice(0, 256 * 1024).arrayBuffer())) > DOTS_MAX) return null;
  const whole = await createImageBitmap(blob);
  try {
    return await drawn(whole, whole.width, whole.height, 'picture');
  } finally {
    whole.close();
  }
}

async function ofPage(blob: Blob, opened: boolean): Promise<Blob | null> {
  const { firstPage } = await quietly(() => import('../viewers/pdf/firstPage'));
  const { canvas, ms } = await firstPage(blob, EDGE, opened);
  if (ms > PAGE_MS) slowPages = true;
  return canvas && asPicture(canvas, 'page');
}

/** A moment of a film, a little after its beginning, which is often black. null: there is only sound in it. */
export async function ofFilm(address: string): Promise<Blob | null> {
  const film = document.createElement('video');
  // Where no film can be played at all, nothing is loaded for it.
  if (!film.canPlayType('video/webm')) return null;
  let late: ReturnType<typeof setTimeout> | undefined;
  const until = (what: string) =>
    new Promise<void>((go, stop) => {
      const no = () => stop(new Error('film'));
      film.addEventListener(what, () => go(), { once: true });
      film.addEventListener('error', no, { once: true });
      late = setTimeout(no, FILM_MS);
    }).finally(() => clearTimeout(late));
  try {
    film.muted = true;
    film.playsInline = true;
    film.preload = 'auto';
    film.src = address;
    await until('loadeddata');
    if (!film.videoWidth) return null;
    if (Number.isFinite(film.duration)) {
      film.currentTime = Math.min(1, film.duration / 3);
      await until('seeked');
    }
    return await drawn(film, film.videoWidth, film.videoHeight, 'film');
  } finally {
    // Else the browser goes on loading it.
    film.removeAttribute('src');
    film.load();
  }
}

/** A small copy of a file, so that a page full of photos doesn't hold every photo in full size. null: there is nothing to draw. Throws when it is broken. `opened`: somebody looked at it. */
export async function smallOf(blob: Blob, opened = false): Promise<Blob | null> {
  // Where nothing can be drawn, nothing is loaded for it either.
  if (typeof createImageBitmap !== 'function') return null;
  if (PICTURE.test(blob.type)) return ofPicture(blob);
  if (blob.type === PDF) return ofPage(blob, opened);
  if (!blob.type.startsWith('video/')) return null;
  const address = URL.createObjectURL(blob);
  return ofFilm(address).finally(() => URL.revokeObjectURL(address));
}
