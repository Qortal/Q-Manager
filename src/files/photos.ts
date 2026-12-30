import { typeByContent } from './bytes';
import { typeOf } from './kinds';

/*
 * Photos say where, when and with what they were taken. All of that stands in parts of its own, next to
 * the picture, so it can be left out without touching the picture itself. What it needs to look right
 * stays: its colours, and which way up it is.
 */

type Bytes = Uint8Array<ArrayBuffer>;
/** A piece of the file as it is, from one byte to another, or something new. */
type Piece = [from: number, to: number] | Bytes;

/** The file isn't built as its kind should be, so nobody can say what is in it. */
export class NotCleaned extends Error {}

const CLEANED = /^image\/(jpeg|png|webp)$/;
/** Films cameras and phones make. They hold the same things and can't be taken apart here, like every other kind of photo. */
const FILMS = /^video\/(mp4|quicktime|x-m4v|3gpp2?|mp2t|x-msvideo)$/;
/** Pictures that are drawn and not taken. */
const DRAWN = /^image\/(gif|bmp|x-ms-bmp|svg.*|x-icon|x-xcf|x-tga|x-xbitmap|x-xpixmap|x-portable-.*|vnd\.(?!adobe).*)$/;

export type Traces = 'none' | 'cleaned' | 'kept';

/** What happens to place, time and camera of a file: there are none, they can be taken out, or they can't. */
export function tracesOf(name: string, said: string): Traces {
  const type = typeOf(name, said);
  if (CLEANED.test(type)) return 'cleaned';
  return FILMS.test(type) || (type.startsWith('image/') && !DRAWN.test(type)) ? 'kept' : 'none';
}

/** A photo or a film can come without an ending. Its first bytes say what it is, and then it is treated as one. */
export async function withType(file: File): Promise<File> {
  if (!/^(application\/octet-stream)?$/.test(typeOf(file.name, file.type))) return file;
  const type = await file.slice(0, 1100).arrayBuffer().then((start) => typeByContent(new Uint8Array(start)), () => '');
  return /^(image|video)\//.test(type) ? new File([file], file.name, { type, lastModified: file.lastModified }) : file;
}

/** By what is in the file: some programs call every picture .jpg. */
const cleanerOf = (bytes: Bytes): ((bytes: Bytes) => Piece[]) | undefined => (bytes[0] === 0xff && bytes[1] === 0xd8 ? jpeg : letters(bytes, 1, 3) === 'PNG' ? png : letters(bytes, 0, 4) === 'RIFF' && letters(bytes, 8, 4) === 'WEBP' ? webp : undefined);

/** The same picture without what the camera wrote. The pieces stay on the disk, so a hundred photos don't fill the memory. */
export async function cleanPhoto(file: Blob): Promise<Blob> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let pieces: Piece[] | undefined;
  try {
    pieces = cleanerOf(bytes)?.(bytes);
  } catch {
    // Not built as such a picture should be.
  }
  if (!pieces) throw new NotCleaned();
  return new Blob(pieces.map((p) => (Array.isArray(p) ? file.slice(p[0], p[1]) : p)), { type: file.type });
}

const letters = (bytes: Bytes, from: number, count: number): string => String.fromCharCode(...bytes.subarray(from, from + count));
const need = (ok: boolean): void => {
  if (!ok) throw new NotCleaned();
};
const view = (bytes: Bytes): DataView => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

/** Which way up a photo is, from what the camera wrote (`II*…` or `MM.*…`). 1: as it is. */
function turnOf(exif: Bytes): number {
  try {
    const at = view(exif);
    const low = letters(exif, 0, 2) === 'II';
    const first = at.getUint32(4, low);
    for (let i = 0; i < at.getUint16(first, low); i += 1) {
      const entry = first + 2 + i * 12;
      if (at.getUint16(entry, low) === 0x0112) return at.getUint16(entry + 8, low);
    }
  } catch {
    // Not readable: then it says nothing about the way up either.
  }
  return 1;
}

/** Only the way up, in the form cameras use. */
const onlyTurn = (turn: number): Bytes => Uint8Array.of(0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, turn, 0, 0, 0, 0, 0, 0);
const isTurned = (turn: number): boolean => turn > 1 && turn <= 8;

function jpeg(bytes: Bytes): Piece[] {
  const at = view(bytes);
  const out: Piece[] = [[0, 2]];
  let turn = 1;
  let i = 2;
  for (;;) {
    need(bytes[i] === 0xff);
    // Any number of these may stand before a mark.
    while (bytes[i + 1] === 0xff) i += 1;
    const mark = bytes[i + 1];
    if (mark === 0xd9) break;
    need(i + 4 <= bytes.length);
    const end = i + 2 + at.getUint16(i + 2);
    need(end <= bytes.length);
    const says = letters(bytes, i + 4, 12);
    if (mark === 0xe1 && says.startsWith('Exif\0')) turn = turnOf(bytes.slice(i + 10, end));
    // Of what programs may add, only what the colours need stays.
    const adds = (mark >= 0xe0 && mark <= 0xef) || mark === 0xfe;
    if (!adds || mark === 0xe0 || (mark === 0xe2 && says === 'ICC_PROFILE\0') || (mark === 0xee && says.startsWith('Adobe'))) out.push([i, end]);
    i = end;
    if (mark !== 0xda) continue;
    // The picture itself: up to the next real mark.
    const from = i;
    while (i + 1 < bytes.length && !(bytes[i] === 0xff && bytes[i + 1] !== 0 && !(bytes[i + 1] >= 0xd0 && bytes[i + 1] <= 0xd7) && bytes[i + 1] !== 0xff)) i += 1;
    out.push([from, i]);
    // Some cameras forget the end.
    if (i + 1 >= bytes.length) {
      out[out.length - 1] = [from, bytes.length];
      break;
    }
  }
  // Phones put a second picture or a short film behind the end, with all it knows.
  out.push(Uint8Array.of(0xff, 0xd9));
  if (isTurned(turn)) {
    const exif = onlyTurn(turn);
    out.splice(1, 0, Uint8Array.of(0xff, 0xe1, 0, 2 + 6 + exif.length, 0x45, 0x78, 0x69, 0x66, 0, 0, ...exif));
  }
  return out;
}

const PNG_ADDS = /^(eXIf|tEXt|iTXt|zTXt|tIME)$/;

function png(bytes: Bytes): Piece[] {
  need(letters(bytes, 0, 8) === '\x89PNG\r\n\x1a\n');
  const at = view(bytes);
  const out: Piece[] = [[0, 8]];
  for (let i = 8; ; ) {
    need(i + 12 <= bytes.length);
    const kind = letters(bytes, i + 4, 4);
    const end = i + 12 + at.getUint32(i);
    need(end <= bytes.length);
    if (!PNG_ADDS.test(kind)) out.push([i, end]);
    if (kind === 'IEND') return out;
    i = end;
  }
}

function webp(bytes: Bytes): Piece[] {
  const at = view(bytes);
  const parts: Piece[] = [];
  let turn = 1;
  let head: Bytes | undefined;
  for (let i = 12; i + 8 <= bytes.length; ) {
    const kind = letters(bytes, i, 4);
    const size = at.getUint32(i + 4, true);
    const end = Math.min(bytes.length, i + 8 + size + (size % 2));
    need(i + 8 + size <= bytes.length);
    if (kind === 'EXIF') turn = turnOf(bytes.slice(i + 8 + (letters(bytes, i + 8, 4) === 'Exif' ? 6 : 0), i + 8 + size));
    else if (kind === 'VP8X') parts.push((head = bytes.slice(i, end)));
    else if (kind !== 'XMP ') parts.push([i, end]);
    i = end;
  }
  need(parts.length > 0);
  // The head says which parts there are.
  if (head) head[8] &= ~0x0c;
  if (head && isTurned(turn)) {
    const exif = onlyTurn(turn);
    head[8] |= 0x08;
    parts.push(Uint8Array.of(0x45, 0x58, 0x49, 0x46, exif.length, 0, 0, 0, ...exif));
  }
  const length = 4 + parts.reduce((n, p) => n + (Array.isArray(p) ? p[1] - p[0] : p.length), 0);
  const begin = new Uint8Array(12);
  begin.set(bytes.subarray(0, 12));
  view(begin).setUint32(4, length, true);
  return [begin, ...parts];
}
