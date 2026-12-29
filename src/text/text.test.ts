import { describe, expect, it } from 'vitest';
import { someNames, t } from './index';

describe('texts', () => {
  it('fills in values and picks the form for the number', () => {
    expect(t('queueDone', { n: 1 })).toBe('1 file is published');
    expect(t('queueDone', { n: 2 })).toBe('2 files are published');
  });

  it('names the first three of many', () => {
    expect(someNames(['a.txt'])).toBe('a.txt');
    expect(someNames(['a.txt', 'b.txt', 'c.txt'])).toBe('a.txt, b.txt, c.txt');
    expect(someNames(['a.txt', 'b.txt', 'c.txt', 'd.txt', 'e.txt'])).toBe('a.txt, b.txt, c.txt and 2 more');
  });
});
