import { describe, expect, it } from 'vitest';
import changelog from '../CHANGELOG.md?raw';
import { version } from '../package.json';
import { VERSION, VERSIONS } from './news';
import { LANGUAGES, textsOf } from './text/language';

describe('what’s new', () => {
  it('begins with the version of package.json, and has the versions and days of CHANGELOG.md', () => {
    expect(VERSION).toBe(version);
    const there = [...changelog.matchAll(/^## \[(\d+\.\d+\.\d+)\] - (\S+)$/gm)].map((line) => ({ version: line[1], day: line[2] }));
    expect(VERSIONS.map((v) => ({ version: v.version, day: v.day }))).toEqual(there.slice(0, VERSIONS.length));
  });

  it('has the same points in every language', async () => {
    const points = async (code: string): Promise<number[]> => {
      const texts = await textsOf(code);
      return VERSIONS.map((v) => String(texts[v.text]).split('\n').filter((point) => point.trim() === point && point).length);
    };
    const english = await points('en');
    for (const code of LANGUAGES) expect(await points(code), code).toEqual(english);
  });
});
