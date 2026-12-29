import type { Access } from './types';

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

function randomLetters(count: number): string {
  let out = '';
  // Bytes past the last full round of letters are thrown away, so each letter is equally likely.
  const limit = 256 - (256 % LETTERS.length);
  while (out.length < count) {
    for (const byte of crypto.getRandomValues(new Uint8Array(count))) {
      if (byte < limit && out.length < count) out += LETTERS[byte % LETTERS.length];
    }
  }
  return out;
}

/** The first letters say only how a file is sealed: not at all, for oneself, for a group, or that it lies open in a group. */
export const FILE_IDS = { public: 'qmf_', private: 'qmp_', group: 'qmg_', open: 'qmo_' } as const;

/**
 * A new file's id on QDN: random, so it can never replace another file, and it tells neither the
 * name nor the kind nor which group. 30 of the 64 bytes Core allows.
 */
export const newFileId = (access: Access, inGroup = false): string => FILE_IDS[access === 'public' && inGroup ? 'open' : access] + randomLetters(26);

export const newFolderId = (): string => `f_${randomLetters(12)}`;
