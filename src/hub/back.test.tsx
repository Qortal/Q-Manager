import { act, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { keyOf } from '../files/types';
import { library, type Place } from '../state/library';
import { choose } from '../state/view';
import { file, open } from '../test/openApp';
import { setWidth } from '../test/setup';
import { listenForBack, stepBack } from './back';

const MINE: Place = { at: 'mine' };
const back = (start: Place = MINE): Promise<boolean> => act(async () => stepBack(start));
const title = () => screen.getByRole('heading', { level: 1 }).textContent;
const window_ = () => screen.queryByRole('dialog')?.textContent ?? '';

describe('Back on a phone', () => {
  it('closes what is on top first, then leads a folder up, and only then out of the app', async () => {
    setWidth(360);
    const user = await open();
    await user.click(screen.getByRole('button', { name: 'Open the folder Trips' }));
    await user.click(screen.getByRole('button', { name: 'Open the folder Norway' }));
    expect(title()).toBe('Norway');
    await user.click(screen.getAllByRole('button', { name: /^Open .+\.\w+$/ })[0]);
    expect(window_()).not.toContain('Copy link');
    await user.click(screen.getByRole('button', { name: /^More/ }));
    await vi.waitFor(() => expect(window_()).toContain('Copy link'));
    expect(await back()).toBe(true);
    // The menu is gone, the file under it is still open.
    await vi.waitFor(() => expect(window_()).toContain('· You'));
    expect(window_()).not.toContain('Copy link');
    expect(await back()).toBe(true);
    await vi.waitFor(() => expect(window_()).toBe(''));
    expect(title()).toBe('Norway');
    expect(await back()).toBe(true);
    expect(title()).toBe('Trips');
    expect(await back()).toBe(true);
    expect(title()).toBe('My files');
    expect(await back()).toBe(false);
  });

  it('lets go of what is chosen, and closes the search', async () => {
    setWidth(360);
    const user = await open();
    await user.click(screen.getByRole('button', { name: 'Search' }));
    await user.type(screen.getByRole('textbox'), 'garden');
    expect(file('Garden plan.pdf')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Open the folder Trips' })).toBeNull();
    expect(await back()).toBe(true);
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.getByRole('button', { name: 'Open the folder Trips' })).toBeVisible();
    await act(async () => choose(keyOf(library.get().mine.list!.files[0]), []));
    expect(screen.getByText('1 selected')).toBeVisible();
    expect(await back()).toBe(true);
    expect(screen.queryByText('1 selected')).toBeNull();
    expect(await back()).toBe(false);
  });

  it('goes from a group to the groups and from there to where the app began', async () => {
    setWidth(360);
    const user = await open();
    await user.click(screen.getByRole('button', { name: 'Groups' }));
    await user.click(screen.getByRole('button', { name: /^Harbour walk/ }));
    expect(title()).toBe('Harbour walk');
    expect(await back()).toBe(true);
    expect(title()).toBe('Groups');
    expect(await back()).toBe(true);
    expect(title()).toBe('My files');
    expect(await back()).toBe(false);
  });

  it('leads right back to the chat a group was opened from', async () => {
    setWidth(360);
    await open('?groupId=812');
    expect(await back({ at: 'group', id: 812 })).toBe(false);
  });
});

describe('what GO asks when Back is pressed', () => {
  const PHONE = 'Mozilla/5.0 (Linux; Android 14; Pixel 7; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/138.0.0.0 Mobile Safari/537.36';
  const asks = (data: unknown, source: MessageEventSource | null = window) => act(async () => void window.dispatchEvent(new MessageEvent('message', { data, source })));
  let stop = () => {};
  afterEach(() => {
    stop();
    vi.restoreAllMocks();
  });

  it('is answered at once with what became of it', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(PHONE);
    // A GO that doesn't know the wish yet: nothing comes of it.
    const request = vi.fn(() => Promise.reject(new Error('Unknown action')));
    vi.stubGlobal('qortalRequestWithTimeout', request);
    const says = vi.spyOn(window, 'postMessage').mockImplementation(() => undefined);
    setWidth(360);
    const user = await open();
    stop = listenForBack(MINE);
    expect(request).toHaveBeenCalledExactlyOnceWith({ action: 'SET_BACK_HANDLER', enabled: true }, expect.any(Number));
    await user.click(screen.getByRole('button', { name: 'Open the folder Trips' }));
    await asks({ action: 'ANDROID_BACK', requestedHandler: 'UI', requestId: 'one' });
    expect(says).toHaveBeenLastCalledWith({ action: 'ANDROID_BACK_RESULT', requestedHandler: 'UI', requestId: 'one', consumed: true }, '*');
    expect(title()).toBe('My files');
    await asks({ action: 'ANDROID_BACK', requestedHandler: 'UI', requestId: 'two' });
    expect(says).toHaveBeenLastCalledWith({ action: 'ANDROID_BACK_RESULT', requestedHandler: 'UI', requestId: 'two', consumed: false }, '*');
    // Another app's page has no say in it.
    await asks({ action: 'ANDROID_BACK', requestId: 'three' }, new MessageChannel().port1);
    expect(says).toHaveBeenCalledTimes(2);
  });

  it('is nothing Hub knows of, so nothing is asked for there', () => {
    const request = vi.fn(() => Promise.resolve(true));
    vi.stubGlobal('qortalRequestWithTimeout', request);
    stop = listenForBack(MINE);
    expect(request).not.toHaveBeenCalled();
  });
});
