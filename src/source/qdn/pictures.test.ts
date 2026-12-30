import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FileEntry } from '../../files/types';
import { Problem } from '../source';
import { smallPictures, type PictureStore } from './pictures';

const file = (n: number): FileEntry => ({ service: 'IMAGE', owner: 'Mara Lind', id: `qmf_${n}`, name: `${n}.jpg`, type: 'image/jpeg', size: 1000 + n, at: 1, access: 'public', folder: null });
const nowhere: PictureStore = { has: () => false, get: () => Promise.reject(new Error('empty')), put: () => undefined, drop: () => undefined };
const small = new Blob(['small'], { type: 'image/webp' });
const seen = () => new AbortController();
const settled = () => new Promise((go) => setTimeout(go));

/** Gives back what was asked for, in turn, and lets the oldest one come through. */
function byHand() {
  const asked: string[] = [];
  const open: (() => void)[] = [];
  const make = (f: FileEntry) => {
    asked.push(f.name);
    return new Promise<Blob>((go) => open.push(() => go(small)));
  };
  return { asked, make, next: async () => (open.shift()?.(), settled()) };
}

beforeEach(() => vi.useRealTimers());

describe('small pictures', () => {
  it('are made from the top, three at once, and not for what is out of sight by then', async () => {
    const { asked, make, next } = byHand();
    const pictures = smallPictures(make, () => true, nowhere);
    const tiles = [1, 2, 3, 4, 5, 6].map((n) => ({ n, away: seen() }));
    tiles.forEach(({ n, away }) => void pictures.draw(file(n), away.signal));
    await settled();
    expect(asked).toEqual(['1.jpg', '2.jpg', '3.jpg']);
    tiles[3].away.abort();
    tiles[4].away.abort();
    await next();
    expect(asked).toEqual(['1.jpg', '2.jpg', '3.jpg', '6.jpg']);
    expect(pictures.of(file(1))?.url).toMatch(/^blob:/);
    // Whoever comes back to it gets it.
    expect(pictures.of(file(4))).toBeUndefined();
    void pictures.draw(file(4), seen().signal);
    await next();
    expect(asked.at(-1)).toBe('4.jpg');
  });

  it('are made as long as one of those who asked still looks', async () => {
    const { asked, make, next } = byHand();
    const pictures = smallPictures(make, () => true, nowhere);
    [1, 2, 3].forEach((n) => void pictures.draw(file(n)));
    const [row, tile] = [seen(), seen()];
    const first = pictures.draw(file(4), row.signal);
    const second = pictures.draw(file(4), tile.signal);
    row.abort();
    await next();
    await next();
    await next();
    await next();
    expect(asked).toEqual(['1.jpg', '2.jpg', '3.jpg', '4.jpg']);
    expect(await first).toBe(await second);
  });

  it.each([
    ['isn’t here right now', new Problem('waiting'), 60_000],
    ['is opened by no key', new Problem('locked'), 600_000],
    ['is broken', new Error('no picture'), 600_000],
  ])('of a file that %s: the icon stays, and it is tried again later', async (_, why, rest) => {
    vi.useFakeTimers();
    const make = vi.fn(() => Promise.reject(why));
    const pictures = smallPictures(make, () => true, nowhere);
    expect(await pictures.draw(file(1), seen().signal)).toBeNull();
    expect(pictures.of(file(1))).toBeNull();
    vi.advanceTimersByTime(rest - 1000);
    expect(pictures.of(file(1))).toBeNull();
    vi.advanceTimersByTime(2000);
    expect(pictures.of(file(1))).toBeUndefined();
  });

  it('what has nothing to draw is noted down and not opened again', async () => {
    const kept = new Map<string, Blob | null>();
    const store: PictureStore = { has: (k) => kept.has(k), get: async (k) => kept.get(k) ?? null, put: (k, p) => void kept.set(k, p), drop: (k) => void kept.delete(k) };
    const make = vi.fn(async () => null);
    expect(await smallPictures(make, () => true, store).draw(file(1))).toBeNull();
    const next = smallPictures(make, () => true, store);
    expect(await next.draw(file(1))).toBeNull();
    expect(next.of(file(1))).toBeNull();
    expect(make).toHaveBeenCalledTimes(1);
  });
});
