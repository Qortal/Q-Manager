import { endingOf } from './kinds';

/** Names are told apart without upper and lower case, as most disks do. */
export const sameName = (name: string): string => name.normalize('NFC').toLocaleLowerCase();

/**
 * `report.pdf` when nothing here is called that, else `report (2).pdf`, `report (3).pdf` … A new
 * file never takes the name, or the place, of another.
 */
export function freeName(name: string, taken: Iterable<string>): string {
  const used = new Set([...taken].map(sameName));
  if (!used.has(sameName(name))) return name;
  const ending = endingOf(name);
  const tail = ending ? name.slice(name.length - ending.length - 1) : '';
  const stem = (ending ? name.slice(0, -tail.length) : name).replace(/ \(\d+\)$/, '');
  for (let n = 2; ; n++) {
    const next = `${stem} (${n})${tail}`;
    if (!used.has(sameName(next))) return next;
  }
}

/** A name as it is kept: no spaces around it, no line breaks or slashes, at most 200 characters. */
export function cleanName(name: string): string {
  return name
    .replace(/[\\/]/g, '-')
    .replace(/\p{Cc}+/gu, ' ')
    .trim()
    .slice(0, 200)
    .trim();
}
