import { secretbox } from '@noble/ciphers/salsa.js';
import type { Device } from '../../device/device';
import { MY_LIST, type Group, type ListId } from '../../files/types';
import { pack, readNotes, textIn, writeNotes } from '../../lists/format';
import { NO_NOTES, type Notes } from '../../lists/notes';
import type { Bytes } from './bytes';
import type { Title } from './entries';
import type { Hit } from './search';
import { makeLock, openLock, type Lock } from './seal';

/** What the newest version of a list says, word for word. */
export interface KnownList {
  id: ListId;
  /** it lies open in a group */
  open?: true;
  version: string;
  at: number;
  notes: Notes;
  /** when it was saved here, as long as the node hasn't listed it */
  here?: number;
}

/** What was last seen in a group. */
export interface SeenGroup {
  hits: readonly Hit[];
  /** those of whom it was known that they are no members any more */
  left: readonly string[];
  about?: Group;
}

/** Everything that is known about the files of an account. */
export interface Remembered {
  hits: readonly Hit[];
  /** what 0.2.7 and the versions before it kept */
  old: Notes;
  blind: boolean;
  /** all groups one is in, and the private ones among them */
  groups: { mine: number[]; sealed: number[] };
  seen: [number, SeenGroup][];
  /** by where they lie */
  lists: [string, KnownList][];
  labels: Notes;
  titles: [string, Title | null][];
  deleted: [string, boolean][];
  /** in which place the small picture of a file lies, the newest at the end */
  pictures: [string, number][];
}

/** Another number, and an earlier version of the app makes nothing of it. */
const FORM = 2;
/** So many small pictures stay on the device. */
export const PICTURES_KEPT = 1000;

type Written = Omit<Remembered, 'old' | 'lists' | 'labels'> & { v: number; old: string; labels: string; lists: [string, Omit<KnownList, 'notes'> & { notes: string }][] };

export const asText = ({ old, lists, labels, ...rest }: Remembered): string =>
  JSON.stringify({ v: FORM, ...rest, old: writeNotes(old, MY_LIST, 0), labels: writeNotes(labels, MY_LIST, 0), lists: lists.map(([place, list]) => [place, { ...list, notes: writeNotes(list.notes, list.id, 0) }]) } satisfies Written);

function fromText(text: string): Remembered | undefined {
  const { v, old, lists, labels, ...rest } = JSON.parse(text) as Written;
  if (v !== FORM) return undefined;
  const notes = (written: string, id: ListId): Notes => readNotes(JSON.parse(written), id) ?? NO_NOTES;
  return { ...rest, old: notes(old, MY_LIST), labels: notes(labels, MY_LIST), lists: lists.map(([place, list]) => [place, { ...list, notes: notes(list.notes, list.id) }]) };
}

interface Sealed {
  nonce: Bytes;
  data: Bytes;
}
/** With the key of all this, which only Hub opens, and only for this account. */
type Locked = Sealed & { lock: string };

export interface Vault {
  /** What was put in the last time. undefined: nothing, or it can't be opened. */
  open: () => Promise<Remembered | undefined>;
  /** Puts it in the place of what was there. */
  put: (what: Remembered) => Promise<void>;
  /** The small picture in a numbered place. Throws when it can't be opened, or is the one of another file. */
  picture: (at: number, name: string) => Promise<Blob>;
  putPicture: (at: number, name: string, picture: Blob) => Promise<void>;
}

const NONCE = 24;
const seal = (key: Bytes, content: Bytes): Sealed => {
  const nonce = crypto.getRandomValues(new Uint8Array(NONCE));
  return { nonce, data: secretbox(key, nonce).seal(content) as Bytes };
};
const unseal = (key: Bytes, { nonce, data }: Sealed): Bytes => secretbox(key, nonce).open(data) as Bytes;

/**
 * A place on this device for what is known about an account's files, so that they show at once the next
 * time. Names and keys of private files are in it, and up to Hub 3.0.3 and in GO every app can read what
 * lies on the device: so it is sealed the way the files on QDN are.
 */
export function vaultOf(device: Device, address: string): Vault {
  const place = `vault ${address}`;
  let lock: Promise<Lock> | null = null;
  let before = '';
  const key = async (): Promise<Lock> => {
    lock ??= makeLock();
    return lock.catch((e: unknown) => {
      lock = null;
      throw e;
    });
  };
  return {
    async open() {
      const there = await device.get<Locked>(place);
      if (!there) return undefined;
      const mine: Lock = { lock: there.lock, key: await openLock(there.lock) };
      before = await textIn(unseal(mine.key, there));
      lock ??= Promise.resolve(mine);
      return fromText(before);
    },
    async put(what) {
      const text = asText(what);
      if (text === before) return;
      const mine = await key();
      const sealed: Locked = { lock: mine.lock, ...seal(mine.key, await pack(text)) };
      await device.update<Locked>(place, () => sealed);
      before = text;
    },
    async picture(at, name) {
      const there = await device.get<Sealed>(`${place} ${at}`);
      if (!there) throw new Error('not there');
      const all = unseal((await key()).key, there);
      const end = all.indexOf(0);
      const [whose, type] = JSON.parse(new TextDecoder().decode(all.subarray(0, end))) as [string, string];
      if (whose !== name) throw new Error('another one');
      return new Blob([all.subarray(end + 1)], { type });
    },
    async putPicture(at, name, picture) {
      const content = new Blob([JSON.stringify([name, picture.type]), Uint8Array.of(0), picture]);
      const sealed = seal((await key()).key, new Uint8Array(await content.arrayBuffer()));
      await device.update<Sealed>(`${place} ${at}`, () => sealed);
    },
  };
}
