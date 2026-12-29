import { describe, expect, it } from 'vitest';
import { newFileId } from './ids';
import { cleanName, cutBytes, cutName, diskName, freeName } from './names';

const bytes = (s: string) => new TextEncoder().encode(s).length;

describe('ids', () => {
  it('F1 F2: never come from the name, so no file can take the place of another', () => {
    const ids = Array.from({ length: 5000 }, () => newFileId('public'));
    expect(new Set(ids).size).toBe(5000);
    for (const id of ids.slice(0, 50)) expect(id).toMatch(/^qmf_[0-9A-Za-z]{26}$/);
  });

  it('say only how a file is sealed, not its kind, its name or its group', () => {
    expect([newFileId('private'), newFileId('group', true), newFileId('public', true)].map((id) => id.slice(0, 4))).toEqual(['qmp_', 'qmg_', 'qmo_']);
  });

  it('F5: always fit into the 64 bytes Core allows', () => {
    expect(bytes(newFileId('private'))).toBeLessThanOrEqual(64);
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

  it('lose half a letter: no address on a node can be made with one', () => {
    expect(cleanName('Hut \ud83c am See.jpg')).toBe('Hut  am See.jpg');
    expect(cleanName('Hut 🏕 am See.jpg')).toBe('Hut 🏕 am See.jpg');
    // The cut at 200 letters goes through the middle of the last one.
    expect(cleanName(`${'a'.repeat(199)}🏕`)).toBe('a'.repeat(199));
  });

  it('F5: names in any script stay as they are', () => {
    expect(cleanName('秋天花园的收获计划和播种时间表二零二七年.txt')).toBe('秋天花园的收获计划和播种时间表二零二七年.txt');
  });
});

describe('names next to a file on QDN', () => {
  it('F5: are cut by bytes, between two letters', () => {
    expect(cutBytes('Mühle', 2)).toBe('M');
    expect(cutBytes('Mühle', 3)).toBe('Mü');
    expect(bytes(cutBytes('秋天花园的收获计划和播种时间表二零二七年.txt', 80))).toBeLessThanOrEqual(80);
    expect(cutBytes('short', 80)).toBe('short');
  });

  it('a long one loses its middle, not its ending', () => {
    const name = cutName(`${'Harvest plan '.repeat(30)}.pdf`, 60);
    expect(name).toMatch(/^Harvest plan .*….pdf$/);
    expect(bytes(name)).toBeLessThanOrEqual(60);
  });

  it('every disk can take them', () => {
    expect(diskName('What? Who: me.txt')).toBe('What_ Who_ me.txt');
    expect(diskName('ends with dots...')).toBe('ends with dots');
    expect(diskName('???')).toBe('___');
    expect(bytes(diskName(`${'秋'.repeat(200)}.jpg`))).toBeLessThanOrEqual(180);
    expect(diskName(`${'秋'.repeat(200)}.jpg`)).toMatch(/\.jpg$/);
  });
});
