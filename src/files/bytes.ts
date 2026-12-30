export type Bytes = Uint8Array<ArrayBuffer>;

/** Base64 in steps, so a long film never stands in memory as one more text. */
const STEP = 1024 * 1024;

export function from64(text: string): Bytes {
  const end = text.length - (text.endsWith('==') ? 2 : text.endsWith('=') ? 1 : 0);
  const out = new Uint8Array(Math.floor((end * 3) / 4));
  let to = 0;
  for (let at = 0; at < text.length; at += STEP) {
    const part = atob(text.slice(at, at + STEP));
    for (let i = 0; i < part.length; i++) out[to++] = part.charCodeAt(i);
  }
  return to === out.length ? out : out.slice(0, to);
}

/** Base64 of something small. */
export function to64(bytes: Bytes): string {
  let text = '';
  for (let at = 0; at < bytes.length; at += 0x8000) text += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return btoa(text);
}

/** Base64 of something that may be large: the browser makes it. */
export const as64 = (blob: Blob): Promise<string> =>
  new Promise((done, stop) => {
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result);
      done(url.slice(url.indexOf(',') + 1));
    };
    reader.onerror = () => stop(reader.error ?? new Error('not read'));
    reader.readAsDataURL(blob);
  });

export const startOf = (bytes: Bytes, letters: number): string => String.fromCharCode(...bytes.subarray(0, letters));

const at = (bytes: Bytes, place: number): number => bytes[place] ?? 0;

/** Whether this is a text in any script: valid UTF-8 without the signs only programs use. */
function isText(bytes: Bytes): boolean {
  const start = bytes.subarray(0, 4096);
  if (start.some((b) => b < 9 || (b > 13 && b < 32 && b !== 27))) return false;
  try {
    // The last letter may be cut in half.
    new TextDecoder('utf-8', { fatal: true }).decode(start, { stream: true });
    return true;
  } catch {
    return false;
  }
}

/** What a file is by its first bytes, for files nobody knows the name of. '' when they don't tell. */
export function typeByContent(bytes: Bytes): string {
  const start = startOf(bytes, 16);
  if (start.startsWith('\x89PNG')) return 'image/png';
  if (start.startsWith('\xff\xd8\xff')) return 'image/jpeg';
  if (start.startsWith('GIF8')) return 'image/gif';
  // Most raw photos are built like this, too.
  if (start.startsWith('II*\0') || start.startsWith('MM\0*')) return 'image/tiff';
  if (start.startsWith('RIFF')) return start.slice(8, 12) === 'WEBP' ? 'image/webp' : start.slice(8, 12) === 'WAVE' ? 'audio/wav' : 'video/x-msvideo';
  if (start.startsWith('%PDF-')) return 'application/pdf';
  if (start.startsWith('PK\x03\x04')) return 'application/zip';
  if (start.slice(4, 8) === 'ftyp') {
    const brand = start.slice(8, 12);
    return /^(avif|avis)/.test(brand) ? 'image/avif' : /^(hei|hev|mif1|msf1)/.test(brand) ? 'image/heic' : brand.startsWith('crx') ? 'image/x-canon-cr3' : brand.startsWith('M4A') ? 'audio/mp4' : 'video/mp4';
  }
  if (start.startsWith('\x1aE\xdf\xa3')) return 'video/webm';
  if (start.startsWith('OggS')) return 'audio/ogg';
  if (start.startsWith('fLaC')) return 'audio/flac';
  if (start.startsWith('ID3') || (at(bytes, 0) === 0xff && (at(bytes, 1) & 0xe6) === 0xe2)) return 'audio/mpeg';
  if (start.startsWith('\x1f\x8b')) return 'application/gzip';
  if (start.startsWith('7z\xbc\xaf')) return 'application/x-7z-compressed';
  if (start.startsWith('Rar!')) return 'application/vnd.rar';
  if (!bytes.length || !isText(bytes)) return '';
  return /^\s*(<\?xml[^>]*>\s*)?(<!--[^]*?-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i.test(startOf(bytes, 1024)) ? 'image/svg+xml' : 'text/plain';
}

/**
 * How many dots a picture has, read from its first bytes. A small file can hold a picture so large that
 * drawing it takes all memory, so it is looked at before it is drawn by itself. 0: can't tell.
 */
export function dotsIn(bytes: Bytes): number {
  const two = (i: number) => at(bytes, i) * 256 + at(bytes, i + 1);
  const low = (i: number) => at(bytes, i) + at(bytes, i + 1) * 256;
  switch (typeByContent(bytes)) {
    case 'image/png':
      return (two(16) * 65536 + two(18)) * (two(20) * 65536 + two(22));
    case 'image/gif':
      return low(6) * low(8);
    case 'image/webp': {
      const kind = startOf(bytes.slice(12, 16), 4);
      if (kind === 'VP8X') return (low(24) + at(bytes, 26) * 65536 + 1) * (low(27) + at(bytes, 29) * 65536 + 1);
      if (kind === 'VP8L') return ((low(21) & 0x3fff) + 1) * ((((at(bytes, 22) >> 6) | (low(23) << 2)) & 0x3fff) + 1);
      return (low(26) & 0x3fff) * (low(28) & 0x3fff);
    }
    case 'image/jpeg':
      for (let i = 2; i < bytes.length - 9 && at(bytes, i) === 0xff; i += 2 + two(i + 2)) {
        const mark = at(bytes, i + 1);
        if (mark >= 0xc0 && mark <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mark)) return two(i + 5) * two(i + 7);
      }
      return 0;
    default:
      return 0;
  }
}
