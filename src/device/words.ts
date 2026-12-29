export interface Words {
  all: () => string[];
  add: (word: string) => void;
  drop: (some: readonly string[]) => void;
}

/** A few words that are kept on this device at once, without any waiting: also while the app is being closed. */
export function words(key: string): Words {
  const all = (): string[] => {
    try {
      const list: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
      return Array.isArray(list) ? list.map(String) : [];
    } catch {
      return [];
    }
  };
  const put = (list: readonly string[]): void => {
    try {
      if (list.length) localStorage.setItem(key, JSON.stringify(list));
      else localStorage.removeItem(key);
    } catch {
      // No room or no storage: then nobody knows it the next time.
    }
  };
  return { all, add: (word) => put([...new Set([...all(), word])]), drop: (some) => put(all().filter((word) => !some.includes(word))) };
}
