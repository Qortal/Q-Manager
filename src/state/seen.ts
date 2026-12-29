/** What was read once on this device and needn't be said again. */
const KEY = 'q-manager-2-seen';

function all(): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(list) ? list.map(String) : [];
  } catch {
    return [];
  }
}

export const wasSeen = (what: string): boolean => all().includes(what);

export function remember(what: string): void {
  try {
    localStorage.setItem(KEY, JSON.stringify([...new Set([...all(), what])]));
  } catch {
    // No room or no storage: it is said again the next time.
  }
}
