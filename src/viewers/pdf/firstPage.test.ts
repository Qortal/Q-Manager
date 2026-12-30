import { afterEach, describe, expect, it, vi } from 'vitest';

const pdf = (inside: string) => new Blob([`%PDF-1.4 ${inside}`], { type: 'application/pdf' });
const page = { getViewport: ({ scale }: { scale: number }) => ({ width: 600 * scale, height: 800 * scale }), render: () => ({ promise: Promise.resolve(), cancel: () => undefined }) };
const opens = async () => ({ doc: { getPage: async () => page } });
const standsStill = () => new Promise<never>(() => undefined);

/** The app is started. `open` is what happens when it opens a PDF. */
async function begin(open: (blob: Blob, signal: AbortSignal) => Promise<unknown>) {
  vi.resetModules();
  const openPdf = vi.fn(open);
  vi.doMock('./loadPdf', () => ({ loadPdfEngine: async () => ({}), openPdf }));
  return { draw: (await import('./firstPage')).firstPage, openPdf };
}

afterEach(() => {
  vi.useRealTimers();
  vi.doUnmock('./loadPdf');
  localStorage.clear();
});

describe('the first page of a PDF, small', () => {
  it('is the upper part of it, and leaves nothing behind on the device', async () => {
    const { draw } = await begin(opens);
    const { canvas } = await draw(pdf('a letter'), 400);
    expect([canvas?.width, canvas?.height]).toEqual([400, 300]);
    expect(localStorage).toHaveLength(0);
  });

  it('isn’t drawn again when the app stood still over it, but others are', async () => {
    const first = await begin(standsStill);
    void first.draw(pdf('a bad one'), 400);
    await expect.poll(() => first.openPdf.mock.calls.length).toBe(1);
    expect(JSON.stringify({ ...localStorage })).not.toMatch(/bad|PDF/);

    const next = await begin(opens);
    await expect(next.draw(pdf('a bad one'), 400)).rejects.toThrow('stood still');
    expect(next.openPdf).not.toHaveBeenCalled();
    expect((await next.draw(pdf('a good one'), 400)).canvas).not.toBeNull();
    // Somebody opened it, and the app is still there.
    expect((await next.draw(pdf('a bad one'), 400, true)).canvas).not.toBeNull();
  });

  it('is drawn the next time when the app was only closed in the middle of it', async () => {
    const first = await begin(standsStill);
    void first.draw(pdf('a letter'), 400);
    await expect.poll(() => first.openPdf.mock.calls.length).toBe(1);
    window.dispatchEvent(new Event('pagehide'));
    expect((await (await begin(opens)).draw(pdf('a letter'), 400)).canvas).not.toBeNull();
  });

  it('is given up when it takes too long', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { draw } = await begin((_, signal) => new Promise((_go, stop) => signal.addEventListener('abort', () => stop(new Error('aborted')))));
    const drawn = draw(pdf('a very long one'), 400);
    await vi.advanceTimersByTimeAsync(12_000);
    expect((await drawn).canvas).toBeNull();
    expect((await drawn).ms).toBeGreaterThan(9000);
  });
});
