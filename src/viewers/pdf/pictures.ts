const STEP = 1024 * 1024;
/** Longer than a picture's dictionary, so none is cut between two steps. */
const OVERLAP = 2048;
const SIZE = /\/Width\s+(\d+)[^]{0,600}?\/Height\s+(\d+)|\/Height\s+(\d+)[^]{0,600}?\/Width\s+(\d+)/g;

/**
 * Whether a PDF holds a picture with more than `max` pixels. The description of a picture is never
 * packed, so its width and height stand in the file as plain text.
 */
export function hasHugePicture(pdf: Uint8Array, max: number): boolean {
  const decoder = new TextDecoder('latin1');
  for (let at = 0; at < pdf.length; at += STEP) {
    for (const [, w1, h1, h2, w2] of decoder.decode(pdf.subarray(at, at + STEP + OVERLAP)).matchAll(SIZE)) {
      if (Number(w1 ?? w2) * Number(h1 ?? h2) > max) return true;
    }
  }
  return false;
}
