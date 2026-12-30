import { locale, t } from '../text';

/** What writes a number or a day is made once for a language: making one takes longer than using it a hundred times. */
function perLocale<T>(make: (where: string) => T): () => T {
  let where = '';
  let made: T | undefined;
  return () => {
    if (made === undefined || where !== locale()) {
      where = locale();
      made = make(where);
    }
    return made;
  };
}
const whole = perLocale((where) => new Intl.NumberFormat(where, { maximumFractionDigits: 0 }));
const tenths = perLocale((where) => new Intl.NumberFormat(where, { maximumFractionDigits: 1 }));
const qort = perLocale((where) => new Intl.NumberFormat(where, { maximumFractionDigits: 8, minimumFractionDigits: 2 }));
const thisYear = perLocale((where) => new Intl.DateTimeFormat(where, { day: 'numeric', month: 'short' }));
const otherYear = perLocale((where) => new Intl.DateTimeFormat(where, { day: 'numeric', month: 'short', year: 'numeric' }));
const inNumbers = perLocale((where) => new Intl.DateTimeFormat(where, { day: '2-digit', month: '2-digit', year: 'numeric' }));

/** 0 B, 812 B, 3.4 KB, 12 MB … */
export function formatSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '';
  const units = t('units').split(' ');
  let value = bytes;
  let unit = 0;
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${(unit === 0 || value >= 10 ? whole() : tenths()).format(value)} ${units[unit]}`;
}

const day = (ms: number): number => {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};

/** What is longer has no room in its column, and a Japanese or Chinese sign is as wide as two letters. */
const LONG_DAY = /^.{13}|[\u3000-\u9fff]/;

/** Today, Yesterday, 3 Dec, 3 Dec 2025. */
export function formatDay(ms: number, now: number = Date.now()): string {
  const ago = Math.round((day(now) - day(ms)) / 86_400_000);
  if (ago === 0) return t('today');
  if (ago === 1) return t('yesterday');
  const date = new Date(ms);
  if (date.getFullYear() === new Date(now).getFullYear()) return thisYear().format(date);
  const text = otherYear().format(date);
  return LONG_DAY.test(text) ? inNumbers().format(date) : text;
}

/** A day that is written 2026-12-30: here, not in Greenwich. */
export const formatDate = (day: string): string => new Date(`${day}T00:00`).toLocaleDateString(locale(), { dateStyle: 'long' });

export const formatDateTime = (ms: number): string => new Date(ms).toLocaleString(locale(), { dateStyle: 'long', timeStyle: 'short' });

/** The heading above a month's files. */
export function formatMonth(ms: number, now: number = Date.now()): string {
  const sameYear = new Date(ms).getFullYear() === new Date(now).getFullYear();
  const text = new Date(ms).toLocaleDateString(locale(), { month: 'long', ...(sameYear ? {} : { year: 'numeric' }) });
  return text.charAt(0).toLocaleUpperCase(locale()) + text.slice(1);
}

/** 0.05, 1.2, 12.41: QORT without useless zeros. */
export const formatQort = (amount: number): string => qort().format(amount);
