import { darken, decomposeColor, getContrastRatio, lighten, recomposeColor, type Theme } from '@mui/material/styles';

/** WCAG AA: text reads at 4.5:1; icons and other graphics that carry meaning at 3:1. */
export const TEXT_CONTRAST = 4.5;
export const GRAPHIC_CONTRAST = 3;

export type StatusColor = 'success' | 'warning' | 'error' | 'info';

/** `color` painted over a solid `base`, as one solid colour (alpha flattened). */
export function flattenColor(color: string, base: string): string {
  const c = decomposeColor(color);
  const a = c.values[3] ?? 1;
  if (a >= 1 || c.type.startsWith('hsl')) return color;
  const b = decomposeColor(base);
  const mix = [0, 1, 2].map((i) => Math.round(c.values[i] * a + b.values[i] * (1 - a)));
  return recomposeColor({ type: 'rgb', values: [mix[0], mix[1], mix[2]] });
}

/**
 * The solid surfaces the app draws text on: the page, the paper (dialogs, menus, cards) and the
 * two steps around it.
 */
export function textSurfaces(theme: Theme): string[] {
  const p = theme.palette;
  const base = p.mode === 'dark' ? p.common.black : p.common.white;
  const page = flattenColor(p.background.default, base);
  const out = [page, flattenColor(p.background.paper, page)];
  for (const extra of [p.background.surface, p.background.elevated]) out.push(flattenColor(extra, page));
  return out;
}

/** The lowest contrast `color` reads at on any of `surfaces`. */
export function lowestContrast(color: string, surfaces: readonly string[]): number {
  return Math.min(...surfaces.map((s) => getContrastRatio(flattenColor(color, s), s)));
}

const cache = new WeakMap<Theme, Map<string, string>>();

/**
 * A status colour as text (or, with `min` 3, as an icon) that reads on every surface the app
 * draws on. The palette's `main` tones are fills: as text they read as low as 2.4:1 (light
 * success) and 2.8:1 (its warning). The first that reads at `min` wins: `main`, the mode's own
 * tone (`dark` in light mode, `light` in dark mode), then `main` stepped darker (light mode) or
 * lighter (dark mode) by tenths, so the hue stays; else the body text colour.
 */
export function statusTone(theme: Theme, color: StatusColor, min: number = TEXT_CONTRAST): string {
  let byKey = cache.get(theme);
  if (!byKey) {
    byKey = new Map();
    cache.set(theme, byKey);
  }
  const key = `${color}@${min}`;
  const hit = byKey.get(key);
  if (hit) return hit;
  const p = theme.palette;
  const dark = p.mode === 'dark';
  const surfaces = textSurfaces(theme);
  const main = p[color].main;
  const candidates = [main, dark ? p[color].light : p[color].dark];
  for (let k = 1; k <= 9; k++) candidates.push(dark ? lighten(main, k / 10) : darken(main, k / 10));
  const picked = candidates.find((c) => lowestContrast(c, surfaces) >= min) ?? p.text.primary;
  byKey.set(key, picked);
  return picked;
}

/** The text colour of a status, for `sx`: `sx={{ color: statusText('success') }}`. */
export const statusText =
  (color: StatusColor, min: number = TEXT_CONTRAST) =>
  (theme: Theme): string =>
    statusTone(theme, color, min);
