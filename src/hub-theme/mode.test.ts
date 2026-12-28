import { describe, expect, it } from 'vitest';
import { MODE_KEY, modeFromMessage, noteMode, readMode } from './mode';

const at = (search: string) => window.history.replaceState(null, '', `/${search}`);

describe('F43: Hub’s light and dark', () => {
  it('comes from the address and is remembered for a reload without it', () => {
    at('?theme=light');
    expect(readMode()).toBe('light');
    at('');
    // Core says "light" whatever Hub shows, and it says "dark" here to tell the two apart.
    (window as { _qdnTheme?: string })._qdnTheme = 'dark';
    expect(readMode()).toBe('light');
    expect(localStorage.getItem(MODE_KEY)).toBe('light');
    delete (window as { _qdnTheme?: string })._qdnTheme;
  });

  it('what Hub says while the app is open is newer than the address', () => {
    at('?theme=light');
    noteMode('dark');
    expect(readMode()).toBe('dark');
    at('');
  });

  it('only listens to Hub’s own message', () => {
    expect(modeFromMessage({ action: 'THEME_CHANGED', theme: 'dark' })).toBe('dark');
    expect(modeFromMessage({ action: 'THEME_CHANGED', theme: 'pink' })).toBeNull();
    expect(modeFromMessage({ action: 'OTHER', theme: 'dark' })).toBeNull();
    expect(modeFromMessage(null)).toBeNull();
    expect(modeFromMessage('dark')).toBeNull();
  });
});
