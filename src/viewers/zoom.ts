/** Zoom steps for the picture and PDF views. */

/** Percent of "fit". */
export const ZOOM_MIN = 25;
export const ZOOM_MAX = 800;
export const ZOOM_STEPS = [25, 50, 75, 100, 125, 150, 200, 300, 400, 600, 800] as const;
export const PDF_ZOOM_MIN = 50;
export const PDF_ZOOM_MAX = 400;
export const PDF_ZOOM_STEPS = [50, 75, 100, 125, 150, 200, 250, 300, 400] as const;

/**
 * Largest canvas the PDF reader draws, in device pixels: a sharp page on a phone wants ~3 device
 * pixels per CSS pixel, which at high zoom would take hundreds of MB.
 */
export const MAX_CANVAS_PIXELS = 1 << 23;

export function clampZoom(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

/** The next preset above or below `current`, so odd pinch values step cleanly. */
export function stepZoom(current: number, direction: 1 | -1, steps: readonly number[]): number {
  if (direction > 0) return steps.find((s) => s > current + 0.5) ?? steps[steps.length - 1];
  return [...steps].reverse().find((s) => s < current - 0.5) ?? steps[0];
}

/** Device pixels per CSS pixel for a canvas, kept under `maxPixels`. */
export function canvasPixelRatio(cssWidth: number, cssHeight: number, devicePixelRatio: number, maxPixels = MAX_CANVAS_PIXELS): number {
  const wanted = Math.max(1, devicePixelRatio || 1);
  const area = Math.max(1, cssWidth * cssHeight);
  return Math.min(wanted, Math.sqrt(maxPixels / area));
}

/** Scroll offset that keeps the spot under `focal` (from the scroller's edge) still after growing by `ratio`. */
export function scrollAfterZoom(scroll: number, focal: number, ratio: number): number {
  return Math.max(0, (scroll + focal) * ratio - focal);
}

/**
 * A wheel event as a zoom factor. A trackpad pinch arrives as a ctrl wheel whose deltaY is
 * 100·ln(scale); a mouse notch (~100 px) zooms about 18 %.
 */
export function wheelZoomFactor(e: { deltaY: number; deltaMode?: number; ctrlKey?: boolean; metaKey?: boolean }): number {
  const px = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
  const clamped = Math.max(-300, Math.min(300, px));
  return Math.exp(-clamped * (e.ctrlKey || e.metaKey ? 0.01 : 0.002));
}
