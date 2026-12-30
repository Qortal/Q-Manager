import { describe, expect, it, vi } from 'vitest';
import type { FileEntry } from '../files/types';
import { fromHub, linkTo, whilePublishing } from './hub';

const file: FileEntry = { service: 'FILE_PRIVATE', owner: 'Mara Lind', id: 'qmf_1', name: 'Boat & sail.jpg', type: 'image/jpeg', size: 1, at: 0, access: 'private', folder: null };

describe('links', () => {
  it('F26: name the file so that Hub can open it, with nothing lost on the way', () => {
    const [kind, query] = linkTo(file).split('?');
    expect(kind).toBe('qortal://use-embed/IMAGE');
    expect(Object.fromEntries(new URLSearchParams(query))).toEqual({ name: 'Mara Lind', identifier: 'qmf_1', service: 'FILE_PRIVATE', mimeType: 'image/jpeg', fileName: 'Boat & sail.jpg' });
  });

  it('everything that is no picture goes as an attachment, and what is unknown is left out', () => {
    expect(linkTo({ ...file, type: '', name: 'old.zip' })).toBe('qortal://use-embed/ATTACHMENT?name=Mara%20Lind&identifier=qmf_1&service=FILE_PRIVATE&fileName=old.zip');
  });

  it('hold nothing a chat could take for the end of a link', () => {
    const link = linkTo({ ...file, owner: 'Mara’s (old) name', name: 'What? 50% <b>of*it</b> & "more"!.jpg' }, 'a+b/c=');
    expect(link).toMatch(/^qortal:\/\/use-embed\/IMAGE\?[A-Za-z0-9%=&_.~-]+$/);
    expect(Object.fromEntries(new URLSearchParams(link.split('?')[1]))).toMatchObject({ name: 'Mara’s (old) name', fileName: 'What? 50% <b>of*it</b> & "more"!.jpg', encryptionType: 'private', key: 'a+b/c=' });
  });

  it('say how large it is and how long it plays, as far as somebody knows, in whole numbers', () => {
    const film = { ...file, name: 'Crossing.webm', type: 'video/webm' };
    expect(linkTo(film, 'k', { bytes: 1234.4, ms: 5400.6, width: 1280, height: 720 })).toMatch(/&key=k&sizeBytes=1234&durationMs=5401&width=1280&height=720$/);
    expect(linkTo(film, '', { bytes: 0, ms: Infinity, width: NaN, height: undefined })).toBe(linkTo(film));
  });

  it('a file nobody knows the name of still says what kind it is', () => {
    expect(linkTo({ ...file, name: 'Private file', type: 'application/pdf', nameless: true })).toContain('fileName=Private%20file.pdf');
  });
});

describe('what Hub says while it publishes', () => {
  const window_ = () => new MessageChannel().port1;

  it('is heard from right above the app (3.1.0) and from the top, past a frame in between (3.0.3 and GO)', () => {
    const [parent, top] = [window_(), window_()];
    const here = { parent, top } as unknown as Window;
    for (const source of [null, here, parent, top]) expect(fromHub(source as MessageEventSource | null, here)).toBe(true);
    expect(fromHub(window_(), here)).toBe(false);
  });

  it('moves the bar of the right file only', () => {
    const tell = vi.fn<Parameters<typeof whilePublishing>[0]>();
    const stop = whilePublishing(tell);
    const say = (source: MessageEventSource | null) =>
      window.dispatchEvent(new MessageEvent('message', { source, data: { action: 'PUBLISH_STATUS', publishLocation: { name: 'Mara%20Lind', identifier: 'qmf_1', service: 'FILE' }, chunks: 3, totalChunks: 12 } }));
    say(window_());
    expect(tell).not.toHaveBeenCalled();
    say(window);
    expect(tell).toHaveBeenCalledTimes(1);
    const [isIt, part, done] = tell.mock.calls[0];
    expect([part, done]).toEqual([0.25, false]);
    const parcel = { service: 'FILE', name: 'Mara Lind', identifier: 'qmf_1' };
    expect([parcel, { ...parcel, identifier: 'qmf_2' }, { ...parcel, name: 'Tomas Reed' }].map((p) => isIt(p as Parameters<typeof isIt>[0]))).toEqual([true, false, false]);
    stop();
    say(window);
    expect(tell).toHaveBeenCalledTimes(1);
  });
});
