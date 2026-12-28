import { describe, expect, it } from 'vitest';
import { newFileId } from './ids';
import { cleanName, freeName } from './names';

const bytes = (s: string) => new TextEncoder().encode(s).length;

describe('ids', () => {
  it('F1 F2: never come from the name, so no file can take the place of another', () => {
    const ids = Array.from({ length: 5000 }, newFileId);
    expect(new Set(ids).size).toBe(5000);
    for (const id of ids.slice(0, 50)) expect(id).toMatch(/^qmf_[0-9A-Za-z]{26}$/);
  });

  it('F5: always fit into the 64 bytes Core allows', () => {
    expect(bytes(newFileId())).toBeLessThanOrEqual(64);
  });
});

describe('free names', () => {
  it('F24: a second file of the same name gets a number, and both stay', () => {
    expect(freeName('notes.txt', [])).toBe('notes.txt');
    expect(freeName('notes.txt', ['notes.txt'])).toBe('notes (2).txt');
    expect(freeName('notes.txt', ['notes.txt', 'notes (2).txt'])).toBe('notes (3).txt');
  });

  it('counts on from a number that is there', () => {
    expect(freeName('notes (2).txt', ['notes (2).txt', 'notes.txt'])).toBe('notes (3).txt');
  });

  it('F2: works for names without an ending and for those that begin with a dot', () => {
    expect(freeName('README', ['README'])).toBe('README (2)');
    expect(freeName('.profile', ['.profile'])).toBe('.profile (2)');
  });

  it('takes Report.PDF and report.pdf for the same name, and both ways to write ü', () => {
    expect(freeName('Report.PDF', ['report.pdf'])).toBe('Report (2).PDF');
    expect(freeName('Mu\u0308hle.jpg', ['M\u00fchle.jpg'])).toBe('Mu\u0308hle (2).jpg');
  });

  it('F1: tells long names apart that only differ at the end', () => {
    expect(freeName('Harvest plan for the garden 2028.txt', ['Harvest plan for the garden 2027.txt'])).toBe('Harvest plan for the garden 2028.txt');
  });
});

describe('names as they are kept', () => {
  it('F4: stay whole, with their spaces', () => {
    expect(cleanName('Harvest plan for the garden 2027.txt')).toBe('Harvest plan for the garden 2027.txt');
  });

  it('F23: only spaces are no name, and a slash makes no path', () => {
    expect(cleanName('   ')).toBe('');
    expect(cleanName('a/b')).toBe('a-b');
    expect(cleanName(' two\nlines ')).toBe('two lines');
  });

  it('F5: names in any script stay as they are', () => {
    expect(cleanName('秋天花园的收获计划和播种时间表二零二七年.txt')).toBe('秋天花园的收获计划和播种时间表二零二七年.txt');
  });
});
