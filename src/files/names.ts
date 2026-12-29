import { t } from '../text';
import { endingOf } from './kinds';
import type { Seal } from './types';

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

/** A name as it is kept: no spaces around it, no line breaks or slashes, no half letters, at most 200 characters. */
export function cleanName(name: string): string {
  return name
    .replace(/[\\/]/g, '-')
    .replace(/\p{Cc}+/gu, ' ')
    .trim()
    .slice(0, 200)
    .replace(/\p{Cs}/gu, '')
    .trim();
}

/** Whole letters of a text, up to so many bytes: Core counts bytes, and half a letter is none. */
export function cutBytes(text: string, most: number): string {
  const all = new TextEncoder().encode(text);
  if (all.length <= most) return text;
  let end = most;
  while (end && (all[end] & 0xc0) === 0x80) end -= 1;
  return new TextDecoder().decode(all.subarray(0, end));
}

/** A name that has to fit loses its middle, never its ending. */
export function cutName(name: string, most: number): string {
  if (new TextEncoder().encode(name).length <= most) return name;
  const ending = endingOf(name);
  const tail = ending && ending.length <= 10 ? `….${name.slice(-ending.length)}` : '…';
  return cutBytes(name, most - new TextEncoder().encode(tail).length) + tail;
}

/**
 * The name a file has on the disks of nodes. Windows knows no `:` or `?` in names, and no disk takes
 * more than 255 bytes; one such file would stop for everybody who has such a node.
 */
export const diskName = (name: string): string => cutName(name.replace(/[<>:"|?*]/g, '_').replace(/[. ]+$/, ''), 180) || 'file';

/** What a sealed file is called whose name nobody knows. */
export const namelessName = ({ for: whom }: Seal): string => t(whom === 'group' ? 'groupFile' : 'privateFile');
