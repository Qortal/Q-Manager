import { locale, t } from '../text';

const UNITS = ['B', 'KB', 'MB', 'GB', 'TB'];

/** 0 B, 812 B, 3.4 KB, 12 MB … */
export function formatSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '';
  let value = bytes;
  let unit = 0;
  while (value >= 1000 && unit < UNITS.length - 1) {
    value /= 1024;
    unit++;
  }
  const digits = unit === 0 || value >= 10 ? 0 : 1;
  return `${value.toLocaleString(locale(), { maximumFractionDigits: digits, minimumFractionDigits: 0 })} ${UNITS[unit]}`;
}

const day = (ms: number): number => {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};

/** Today, Yesterday, 3 Dec, 3 Dec 2025. */
export function formatDay(ms: number, now: number = Date.now()): string {
  const ago = Math.round((day(now) - day(ms)) / 86_400_000);
  if (ago === 0) return t('today');
  if (ago === 1) return t('yesterday');
  const sameYear = new Date(ms).getFullYear() === new Date(now).getFullYear();
  return new Date(ms).toLocaleDateString(locale(), { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) });
}

export const formatDateTime = (ms: number): string => new Date(ms).toLocaleString(locale(), { dateStyle: 'long', timeStyle: 'short' });

/** The heading above a month's files. */
export function formatMonth(ms: number, now: number = Date.now()): string {
  const sameYear = new Date(ms).getFullYear() === new Date(now).getFullYear();
  const text = new Date(ms).toLocaleDateString(locale(), { month: 'long', ...(sameYear ? {} : { year: 'numeric' }) });
  return text.charAt(0).toLocaleUpperCase(locale()) + text.slice(1);
}

/** 0.05, 1.2, 12.41: QORT without useless zeros. */
export const formatQort = (amount: number): string => amount.toLocaleString(locale(), { maximumFractionDigits: 8, minimumFractionDigits: 2 });
