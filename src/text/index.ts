import { en, type Texts, type TextKey } from './en';

/**
 * Every word the app shows comes from here, so a language is one more file like en.ts.
 * `t('files', { n: 3 })` fills in {n} and picks the form for the number.
 */
let texts: Texts = en;
let language = 'en';

export type { TextKey };

export function setTexts(code: string, next: Texts): void {
  language = code;
  texts = next;
}

/** Some names in a sentence: the first three, and how many more there are. */
export function someNames(names: string[]): string {
  const more = names.length - 3;
  return more > 0 ? t('namesAndMore', { names: names.slice(0, 3).join(', '), n: more }) : names.join(', ');
}

/** The language for dates and numbers. */
export const locale = (): string => language;

export function t(key: TextKey, values: Record<string, string | number> = {}): string {
  const entry = texts[key];
  const form = typeof entry === 'string' ? entry : new Intl.PluralRules(language).select(Number(values.n ?? 0)) === 'one' ? entry.one : entry.other;
  return form.replace(/\{(\w+)\}/g, (all, name: string) => {
    const value = values[name];
    if (value === undefined) return all;
    return typeof value === 'number' ? value.toLocaleString(language) : value;
  });
}
