import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { formatDay, formatMonth, formatQort, formatSize } from '../files/format';
import { en, type Forms, type TextKey, type Texts } from './en';
import { listed, sentences, setTexts, someNames, t } from './index';
import { LANGUAGES, textsOf } from './language';

afterEach(() => setTexts('en', en));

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

const all: Record<string, Texts> = {};
beforeAll(async () => {
  for (const code of LANGUAGES) all[code] = await textsOf(code);
});

const KEYS = Object.keys(en) as TextKey[];

describe('in GO', () => {
  const PHONE = 'Mozilla/5.0 (Linux; Android 14; Pixel 7; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/138.0.0.0 Mobile Safari/537.36';
  afterEach(() => vi.restoreAllMocks());

  it('no text speaks of Hub, in no language', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(PHONE);
    for (const code of LANGUAGES) {
      setTexts(code, all[code]);
      for (const key of KEYS) expect(t(key, { n: 2 }), `${code} ${key}`).not.toContain('Hub');
    }
    setTexts('en', en);
    expect(t('reasonDeclined')).toBe('It wasn’t approved in GO.');
    setTexts('fi', all.fi);
    expect(t('reasonDeclined')).toBe('Sitä ei hyväksytty GO:ssa.');
    setTexts('et', all.et);
    expect(t('reasonDeclined')).toBe('Seda ei kinnitatud GO-s.');
  });

  it('a file called so keeps its name', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(PHONE);
    expect(someNames(['Hub plan.pdf'])).toBe('Hub plan.pdf');
    expect(t('notSaved', { name: 'Hub plan.pdf' })).toContain('Hub plan.pdf');
  });
});
/** Numbers of every kind the twelve languages tell apart. */
const SOME = [0, 1, 2, 3, 5, 11, 21, 22, 100, 101, 103, 1_000_000];
/** Between other words, so they don't stand at the end of a sentence. */
const LOOSE: TextKey[] = ['comma', 'gap'];
const formsOf = (entry: string | Forms): string[] => (typeof entry === 'string' ? [entry] : Object.values(entry));
/** Every {value} that isn't a number, called by its name, so that one that got lost is missed. */
const VALUES = Object.fromEntries([...new Set(KEYS.flatMap((key) => formsOf(en[key]).flatMap((form) => [...form.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))))].filter((name) => name !== 'n').map((name) => [name, `<${name}>`]));
const markers = (text: string): string[] => [...text.matchAll(/<\w+>/g)].map((m) => m[0]).sort();
/** How a sentence ends, whatever its marks look like in the language. */
const END: Record<string, string> = { '。': '.', '？': '?', '؟': '?', '：': ':' };
const endOf = (text: string): string => {
  const last = END[text.slice(-1)] ?? text.slice(-1);
  return /[.?:…]/.test(last) ? last : '';
};
/** Names and words that are the same in every language. */
const kept = (text: string): string[] => [...new Set(text.match(/QORT|QDN|PDF|Hub|Q-Manager|Qortal/g))].sort();
/** The problems of a language, each with its text: an empty list is a good one. */
const problems = (code: string, find: (text: string, english: string, key: TextKey) => boolean): string[] =>
  KEYS.filter((key) => !LOOSE.includes(key)).flatMap((key) => formsOf(all[code][key]).filter((text) => find(text, formsOf(en[key]).at(-1) as string, key)).map((text) => `${key}: ${text}`));

describe.each(LANGUAGES)('every text in %s', (code) => {
  it('is there, says the same values for every number, and leaves no gap', () => {
    expect(Object.keys(all[code]).sort()).toEqual([...KEYS].sort());
    const rules = new Intl.PluralRules(code);
    const forms = [...rules.resolvedOptions().pluralCategories, 'only'];
    expect(KEYS.filter((key) => typeof all[code][key] !== 'string' && Object.keys(all[code][key]).some((form) => !forms.includes(form)))).toEqual([]);
    for (const n of SOME) {
      setTexts('en', en);
      const english = KEYS.map((key) => t(key, { ...VALUES, n }));
      setTexts(code, all[code]);
      KEYS.forEach((key, i) => {
        const text = t(key, { ...VALUES, n });
        expect(text, `${key} for ${n}`).not.toMatch(/[{}]|undefined/);
        expect(markers(text), `${key} for ${n}: ${text}`).toEqual(markers(english[i]));
        // The number itself may only be left out by a form for no other one: "a file", "both".
        if (!formsOf(en[key]).at(-1)?.includes('{n}') || /\d/.test(text)) return;
        const alone = SOME.every((other) => other === n || rules.select(other) !== rules.select(n));
        expect(alone || (n === 1 && (all[code][key] as Forms).only), `${key} doesn’t say ${n}: ${text}`).toBeTruthy();
      });
    }
  });

  it('ends like the English one, keeps the names, and is written plainly', () => {
    expect(problems(code, (text, english) => endOf(text) !== endOf(english))).toEqual([]);
    expect(problems(code, (text, english) => kept(text).join() !== kept(english).join())).toEqual([]);
    expect(problems(code, (text) => /[!！'"]| {2}|^\s|\s$/.test(text))).toEqual([]);
  });

  it('is translated', () => {
    if (code === 'en') return;
    const same = KEYS.filter((key) => !LOOSE.includes(key) && JSON.stringify(all[code][key]) === JSON.stringify(en[key]));
    expect(same.length, same.join(' ')).toBeLessThan(10);
  });
});

describe('numbers and days as the language writes them', () => {
  const NOW = new Date(2026, 10, 20, 12).getTime();
  const shown = (code: string) => {
    setTexts(code, all[code]);
    return [formatSize(3_500_000), formatDay(new Date(2025, 8, 3).getTime(), NOW), formatMonth(new Date(2025, 8, 3).getTime(), NOW), formatQort(1.5)].map((text) => text.replace(/[\u00a0\u202f]/g, ' '));
  };

  it('in German, Russian and Japanese', () => {
    expect(shown('de')).toEqual(['3,3 MB', '03.09.2025', 'September 2025', '1,50']);
    expect(shown('ru')).toEqual(['3,3 МБ', '03.09.2025', 'Сентябрь 2025 г.', '1,50']);
    expect(shown('ja')).toEqual(['3.3 MB', '2025/09/03', '2025年9月', '1.50']);
  });

  it('in Arabic with the digits that names and amounts have, too', () => {
    expect(shown('ar').join(' ')).toMatch(/^[^\u0660-\u0669]*$/);
    expect(shown('ar')[0]).toBe('3.3 م.ب');
  });

  it('never needs more room for a day than a column has', () => {
    for (const code of LANGUAGES) {
      setTexts(code, all[code]);
      for (let month = 0; month < 12; month += 1) for (const year of [2025, 2026]) expect(formatDay(new Date(year, month, 28).getTime(), NOW).length, `${code}: ${formatDay(new Date(year, month, 28).getTime(), NOW)}`).toBeLessThan(13);
    }
  });
});

describe('sentences and lists of names', () => {
  it('are joined the way the language does it', () => {
    setTexts('ja', all.ja);
    expect(listed(['a.txt', 'b.txt'])).toBe('a.txt、b.txt');
    expect(sentences(['一。', '', '二。'])).toBe('一。二。');
    setTexts('de', all.de);
    expect(sentences(['Eins.', '', 'Zwei.'])).toBe('Eins. Zwei.');
  });

  it('a name keeps its own direction in a sentence of the other one', () => {
    setTexts('ar', all.ar);
    expect(t('openFile', { name: 'plan (2).pdf' })).toBe('فتح \u2068plan (2).pdf\u2069');
    setTexts('en', en);
    expect(t('openFile', { name: 'plan (2).pdf' })).toBe('Open plan (2).pdf');
    expect(t('openFile', { name: 'خطة (2).pdf' })).toBe('Open \u2068خطة (2).pdf\u2069');
  });
});
