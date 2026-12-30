import { afterEach, describe, expect, it, vi } from 'vitest';
import { installPreloadErrorReload, quietly } from './lazyWithRetry';

describe('a part of the app that is gone after an update', () => {
  let busy = false;
  const reload = vi.fn();
  let stop = (): void => undefined;
  const missing = () => window.dispatchEvent(new Event('vite:preloadError', { cancelable: true }));
  const begin = () => {
    vi.stubGlobal('location', { reload });
    stop = installPreloadErrorReload(() => busy);
  };
  afterEach(() => {
    stop();
    reload.mockClear();
    busy = false;
  });

  it('makes the page reload, but not over and over', () => {
    begin();
    // What was prevented is not thrown any more: the page is on its way out.
    expect(missing()).toBe(false);
    expect(missing()).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('never while files are on their way or were just picked', () => {
    begin();
    busy = true;
    expect(missing()).toBe(true);
    expect(reload).not.toHaveBeenCalled();
    busy = false;
    expect(missing()).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('never for a part nobody asked for, like the one for small pictures', async () => {
    begin();
    const load = async () => {
      expect(missing()).toBe(true);
      throw new Error('gone');
    };
    await expect(quietly(load)).rejects.toThrow('gone');
    expect(reload).not.toHaveBeenCalled();
    // Then somebody opens such a file.
    expect(missing()).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
