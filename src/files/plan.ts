import type { ToPublish } from '../source/source';
import { newFileId } from './ids';
import { kindOf, typeOf } from './kinds';
import { cleanName, freeName } from './names';
import { tracesOf } from './photos';
import type { Access, FileEntry, Kind } from './types';

const MB = 1024 * 1024;
/** Core's limit for one file. */
export const MAX_BYTES = 2048 * MB;
/** Core takes pictures as IMAGE up to here, larger ones go as FILE. */
const IMAGE_MAX_BYTES = 10 * MB;

/** From here on a sealed file is sealed while it is sent. Phones have less memory. */
export const wholeUpTo = (): number => (matchMedia('(pointer: coarse)').matches ? 16 : 50) * MB;

export interface Planned {
  file: File;
  /** the name it gets: its own, or one that is free here */
  name: string;
  /** what it is called on the disk, when that name is taken here */
  wanted?: string;
  problem?: 'empty' | 'tooBig';
}

/**
 * Names for new files next to those that are `taken` in the same folder, and next to each other.
 * Two files with the same name both stay (F1, F2, F24).
 */
export function planFiles(files: readonly File[], taken: readonly string[]): Planned[] {
  const used = [...taken];
  return files.map((file) => {
    const own = cleanName(file.name) || 'file';
    // A single byte would go, and be gone at once: that is how QDN deletes.
    if (file.size <= 1) return { file, name: own, problem: 'empty' as const };
    if (file.size > MAX_BYTES) return { file, name: own, problem: 'tooBig' as const };
    const name = freeName(own, used);
    used.push(name);
    return name === own ? { file, name } : { file, name, wanted: own };
  });
}

export const ready = (planned: readonly Planned[]): Planned[] => planned.filter((p) => !p.problem);

const PUBLIC_SERVICE: Record<Kind, string> = { picture: 'IMAGE', video: 'VIDEO', sound: 'AUDIO', document: 'DOCUMENT', page: 'FILE', other: 'FILE' };

/**
 * The kind of a sealed file stays unsaid. It doesn't go to FILE_PRIVATE either: Hub takes only text
 * there, no files, which needs several times the memory and lets a few photos fill one approval.
 */
export function serviceFor(kind: Kind, access: Access, size: number): string {
  if (access !== 'public') return 'FILE';
  return kind === 'picture' && size > IMAGE_MAX_BYTES ? 'FILE' : PUBLIC_SERVICE[kind];
}

export interface AddTo {
  folder: string | null;
  access: Access;
  owner: string;
  group?: number;
  /** take place, time and camera out of photos */
  clean?: boolean;
}

/** Gives every file its id. From here on it keeps it, whatever happens on the way. */
export function toPublish(planned: readonly Planned[], to: AddTo, now: number = Date.now()): ToPublish[] {
  return ready(planned).map(({ file, name }) => {
    const type = typeOf(name, file.type);
    const entry: FileEntry = { service: serviceFor(kindOf({ name, type, service: '' }), to.access, file.size), owner: to.owner, id: newFileId(to.access, to.group !== undefined), name, type, size: file.size, at: now, access: to.access, folder: to.folder };
    if (to.group !== undefined) entry.group = to.group;
    if (to.access !== 'public') entry.seal = to.access === 'private' ? { for: 'me' } : { for: 'group', group: to.group };
    return { entry, file, clean: !!to.clean && tracesOf(name, file.type) === 'cleaned' };
  });
}

// ---- a newer version -----------------------------------------------------------------------------

/**
 * A large private file, sealed while it was sent, never gets another content under its id: that would be
 * sealed with the same key and the same beginning, and two such files give away what is in them. So its
 * newer version is a file of its own, with a new id and a new key. No link opens the old one anyway.
 */
export const needsNewPlace = ({ seal }: Pick<FileEntry, 'seal'>): boolean => !!seal?.iv;

/** What it may weigh to go out in the same place and in the same form, which the links that are out expect. */
export function mostFor({ service, seal }: Pick<FileEntry, 'service' | 'seal'>): number {
  const most = /^IMAGE(_PRIVATE)?$/.test(service) ? IMAGE_MAX_BYTES : MAX_BYTES;
  if (!seal || needsNewPlace({ seal })) return most;
  // Sealed for oneself it is written as text first, which takes a third more.
  const inside = seal.for === 'me' ? ((most - 1024) * 3) / 4 : most - 1024;
  return Math.min(wholeUpTo(), inside);
}

/** Why this can't take the place of a file. Its links say what kind it is, so another kind wouldn't open from them. */
export function whyNotNewer(old: FileEntry, file: File): 'empty' | 'tooBig' | 'kind' | null {
  if (file.size <= 1) return 'empty';
  if (file.size > mostFor(old)) return 'tooBig';
  const before = typeOf(old.name, old.type);
  return !before || typeOf(file.name, file.type) === before ? null : 'kind';
}

/** What is to be published, and the older version that goes when it is on QDN. */
export interface NewVersion extends ToPublish {
  instead?: FileEntry;
}

/** The next version of a file: another content under the same id, name and folder. Or, where that can't be, a new file with the same name in the same folder. */
export function newerVersion(old: FileEntry, file: File, clean: boolean, now: number = Date.now()): NewVersion {
  if (needsNewPlace(old)) {
    const { name, folder, access, owner, group } = old;
    const [next] = toPublish([{ file, name }], { folder, access, owner, group, clean }, now);
    return { ...next, entry: { ...next.entry, ...(old.pinned ? { pinned: true } : {}) }, instead: old };
  }
  return {
    entry: { ...old, size: file.size, at: now, before: old.at, changed: Math.max(now, (old.changed ?? 0) + 1) },
    file,
    clean: clean && tracesOf(file.name, file.type) === 'cleaned',
  };
}
