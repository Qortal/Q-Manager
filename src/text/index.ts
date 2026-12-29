// With their endings, so that the checks in e2e can read this without a build.
import { createStore } from '../state/store.ts';
import { en, type Forms, type TextKey, type Texts } from './en.ts';

/**
 * Every word the app shows comes from here, so a language is one more file like en.ts, and
 * language.ts says which one Hub speaks. `t('files', { n: 3 })` fills in {n} and picks the form
 * for the number: what is chosen by it has as many forms as the language needs.
 */
export type { TextKey };

/** For dates and numbers: the language as it is written where the browser is at home (en-GB, de-AT). */
function localeFor(language: string): string {
  const here = (typeof navigator === 'undefined' ? [] : (navigator.languages ?? [])).find((l) => l.toLowerCase().split('-')[0] === language) ?? language;
  // Arabic is written with two kinds of digits. These are read everywhere, and stand in names and amounts, too.
  return language === 'ar' ? `${new Intl.Locale(here, { numberingSystem: 'latn' })}` : here;
}

const speaking = (language: string, texts: Texts) => ({ language, texts, locale: localeFor(language), rules: new Intl.PluralRules(language) });
const words = createStore(speaking('en', en));

export const setTexts = (language: string, texts: Texts): void => words.set(speaking(language, texts));

/** The language that shows. A component that uses this is drawn anew when it changes. */
export const useLanguage = (): string => words.use((w) => w.language);
export const watchLanguage = words.watch;

export const locale = (): string => words.get().locale;

/** Arabic is written from right to left, the other languages of Hub aren't. */
export const directionOf = (language: string): 'ltr' | 'rtl' => (language === 'ar' ? 'rtl' : 'ltr');
export const fromRight = (): boolean => directionOf(words.get().language) === 'rtl';
/** The side of the window a line begins at, and the one it ends at: menus have to be told. */
export const lineStart = (): 'left' | 'right' => (fromRight() ? 'right' : 'left');
export const lineEnd = (): 'left' | 'right' => (fromRight() ? 'left' : 'right');

/** Names one after the other. */
export const listed = (names: readonly string[]): string => names.join(t('comma'));

/** Sentences one after the other, without those that have nothing to say. */
export const sentences = (parts: readonly string[]): string => parts.filter(Boolean).join(t('gap'));

/** Some names in a sentence: the first three, and how many more there are. */
export function someNames(names: readonly string[]): string {
  const more = names.length - 3;
  return more > 0 ? t('namesAndMore', { names: listed(names.slice(0, 3)), n: more }) : listed(names);
}

/** Hebrew, Arabic and what else is written from right to left. */
const FROM_RIGHT = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/;

/** A name keeps its own direction inside a sentence of the other one: "plan (2).pdf" would fall apart. */
const inside = (value: string): string => (fromRight() || FROM_RIGHT.test(value) ? `\u2068${value}\u2069` : value);

/** On a phone the app runs in Qortal GO, which never calls itself Hub. Hub is the one with Electron in it. */
const inGo = (): boolean => typeof navigator !== 'undefined' && /Android|iPhone|iPad/.test(navigator.userAgent) && !/Electron/.test(navigator.userAgent);
/** Finnish and Estonian put their endings to the name: in letters of its own a word gets a colon or a hyphen first. */
const ENDINGS: Record<string, string> = { issa: ':ssa', is: '-s' };
const nameIt = (text: string): string => (inGo() ? text.replace(/Hub(issa|is)?/g, (_, ending: string | undefined) => `GO${ENDINGS[ending ?? ''] ?? ''}`) : text);

const formFor = (forms: Forms, n: number, rules: Intl.PluralRules): string => (n === 1 ? forms.only : undefined) ?? forms[rules.select(n)] ?? forms.other;

export function t(key: TextKey, values: Record<string, string | number> = {}): string {
  const { texts, rules, locale: where } = words.get();
  const entry = texts[key];
  const text = typeof entry === 'string' ? entry : formFor(entry, Number(values.n ?? 0), rules);
  return nameIt(text).replace(/\{(\w+)\}/g, (all, name: string) => {
    const value = values[name];
    if (value === undefined) return all;
    return typeof value === 'number' ? value.toLocaleString(where) : inside(value);
  });
}
