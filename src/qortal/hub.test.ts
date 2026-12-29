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

  it('hold nothing a chat could take for the end of a link', () => {
    const link = linkTo({ ...file, owner: 'Mara’s (old) name', name: 'What? 50% <b>of*it</b> & "more"!.jpg' }, 'a+b/c=');
    expect(link).toMatch(/^qortal:\/\/use-embed\/IMAGE\?[A-Za-z0-9%=&_.~-]+$/);
    expect(Object.fromEntries(new URLSearchParams(link.split('?')[1]))).toMatchObject({ name: 'Mara’s (old) name', fileName: 'What? 50% <b>of*it</b> & "more"!.jpg', encryptionType: 'private', key: 'a+b/c=' });
  });

  it('a file nobody knows the name of still says what kind it is', () => {
    expect(linkTo({ ...file, name: 'Private file', type: 'application/pdf', nameless: true })).toContain('fileName=Private%20file.pdf');
  });
});
