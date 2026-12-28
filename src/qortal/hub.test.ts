import { describe, expect, it } from 'vitest';
import type { FileEntry } from '../files/types';
import { linkTo } from './hub';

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
});
