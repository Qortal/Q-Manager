import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const promises = Promise as unknown as { withResolvers?: () => { promise: Promise<unknown>; resolve: (x: unknown) => void; reject: (x: unknown) => void } };
const own = promises.withResolvers;
beforeEach(() => vi.resetModules());
afterEach(() => void (promises.withResolvers = own));

it('gives a phone before Chromium 119 what pdf.js needs', async () => {
  delete promises.withResolvers;
  await import('./older');
  const [good, bad] = [promises.withResolvers!(), promises.withResolvers!()];
  good.resolve('page');
  bad.reject(new Error('no page'));
  await expect(good.promise).resolves.toBe('page');
  await expect(bad.promise).rejects.toThrow('no page');
});

it('leaves alone what is there', async () => {
  const there = vi.fn();
  promises.withResolvers = there as never;
  await import('./older');
  expect(promises.withResolvers).toBe(there);
});
