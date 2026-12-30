/** Hub's light or dark: how the app learns about it, now and while it is open. */
export type ColorMode = 'light' | 'dark';

/** Remembered for reloads that lose it. index.html reads the same key before anything is drawn. */
export const MODE_KEY = 'q-manager-2-hub-mode';

/** What Hub said while this page is open: newer than the address. */
let told: ColorMode | null = null;

const isMode = (value: unknown): value is ColorMode => value === 'light' || value === 'dark';

function remember(mode: ColorMode): void {
  try {
    localStorage.setItem(MODE_KEY, mode);
  } catch {
    // Private windows: it holds for this page.
  }
}

/**
 * Hub and GO open an app with `?theme=light`, and Core repeats it as `_qdnTheme`. A reload without
 * it makes Core say "light" whatever Hub shows, so what was remembered comes before that (F43).
 */
export function readMode(): ColorMode {
  if (told) return told;
  const fromUrl = new URLSearchParams(location.search).get('theme');
  if (isMode(fromUrl)) {
    remember(fromUrl);
    return fromUrl;
  }
  let kept: string | null = null;
  try {
    kept = localStorage.getItem(MODE_KEY);
  } catch {
    // Private windows.
  }
  const said = (window as { _qdnTheme?: string })._qdnTheme;
  return [kept, said].find(isMode) ?? 'dark';
}

/** Hub posts `{ action: 'THEME_CHANGED', theme }` when its own switch is used. */
export function modeFromMessage(data: unknown): ColorMode | null {
  const { action, theme } = (data ?? {}) as { action?: unknown; theme?: unknown };
  return action === 'THEME_CHANGED' && isMode(theme) ? theme : null;
}

export function noteMode(mode: ColorMode): void {
  told = mode;
  remember(mode);
}

export function forgetMode(): void {
  told = null;
}
