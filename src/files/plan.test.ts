import { describe, expect, it } from 'vitest';
import { MAX_BYTES, planFiles, ready, serviceFor, toPublish } from './plan';

const file = (name: string, content = 'text', type = '') => new File([content], name, { type });
const big = (name: string, size: number) => Object.defineProperty(file(name), 'size', { value: size });

describe('files about to be published', () => {
  it('F1 F24: two with the same name both stay, also next to one that is there', () => {
    const plan = planFiles([file('notes.txt', 'one'), file('notes.txt', 'two')], ['notes.txt']);
    expect(plan.map((p) => p.name)).toEqual(['notes (2).txt', 'notes (3).txt']);
    expect(plan.every((p) => p.wanted === 'notes.txt')).toBe(true);
  });

  it('F6: an empty file is left out with a reason and stops nobody else', () => {
    const plan = planFiles([file('empty.txt', ''), file('full.txt')], []);
    expect(plan[0].problem).toBe('empty');
    expect(ready(plan).map((p) => p.name)).toEqual(['full.txt']);
  });

  it('one of a single byte is left out, too: on QDN it would count as deleted', () => {
    expect(planFiles([file('a.txt', 'a'), file('ab.txt', 'ab')], []).map((p) => p.problem)).toEqual(['empty', undefined]);
  });

  it('F9: a file larger than Core takes is said before, not after', () => {
    expect(planFiles([big('film.mp4', MAX_BYTES + 1)], [])[0].problem).toBe('tooBig');
    expect(planFiles([big('film.mp4', MAX_BYTES)], [])[0].problem).toBeUndefined();
  });

  it('F9: finds the kind by itself, and a picture over 10 MB does not go as IMAGE', () => {
    expect(serviceFor('picture', 'public', 1000)).toBe('IMAGE');
    expect(serviceFor('picture', 'public', 11 * 1024 * 1024)).toBe('FILE');
    expect(serviceFor('document', 'public', 1000)).toBe('DOCUMENT');
    // The place of a sealed file doesn't tell what it is.
    expect(serviceFor('picture', 'private', 1000)).toBe('FILE');
    expect(serviceFor('sound', 'group', 1000)).toBe('FILE');
  });

  it('every file gets an id of its own and keeps the full name', () => {
    const out = toPublish(planFiles([file('report.pdf'), file('report.docx'), file('empty', '')], []), { folder: 'f1', access: 'private', owner: 'Mara Lind' }, 5);
    expect(out.map((o) => o.entry.name)).toEqual(['report.pdf', 'report.docx']);
    expect(new Set(out.map((o) => o.entry.id)).size).toBe(2);
    expect(out[0].entry).toMatchObject({ owner: 'Mara Lind', access: 'private', folder: 'f1', type: 'application/pdf', at: 5 });
    expect(out[0].entry.group).toBeUndefined();
    expect(out[0].entry.seal).toEqual({ for: 'me' });
  });

  it('only photos lose what the camera wrote, and only when one wants that', () => {
    const files = planFiles([file('Beach.jpg'), file('Tent.txt')], []);
    const to = { folder: null, access: 'public', owner: 'Mara Lind' } as const;
    expect(toPublish(files, { ...to, clean: true }).map((o) => o.clean)).toEqual([true, false]);
    expect(toPublish(files, to).map((o) => o.clean)).toEqual([false, false]);
  });
});
