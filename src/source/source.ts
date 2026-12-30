import type { Device } from '../device/device';
import type { Measures } from '../files/measures';
import type { Shows } from '../files/small';
import type { FileEntry, Group, Listing, ListId, Seal } from '../files/types';
import type { Notes } from '../lists/notes';

export interface Account {
  address: string;
  /** all names of the account; the first is the one to publish with unless another is chosen */
  names: string[];
  /** null when they could not be read */
  groups: Group[] | null;
  /** QORT, null when it could not be read */
  balance: number | null;
}

/** Why something did not work, for one plain sentence (REASON_TEXT). */
export type Reason =
  /** no answer from the node */
  | 'node'
  | 'declined'
  /** Hub didn't say whose account it is */
  | 'signIn'
  /** nobody who has the file is there right now */
  | 'waiting'
  /** no longer on QDN */
  | 'gone'
  /** sealed, and no key here fits */
  | 'locked'
  /** the node leaves it out, its owner has blocked it */
  | 'blocked'
  /** it holds several files */
  | 'several'
  /** the list on QDN couldn't be read, so nothing is saved over it */
  | 'list'
  /** a photo from which place and camera couldn't be taken out */
  | 'photo'
  /** the app was closed before it was there, and the file is gone from memory */
  | 'closed'
  /** the same with a newer version: the one before is still there */
  | 'notReplaced'
  /** the node doesn't know the newer version yet, so the one before isn't deleted */
  | 'notThere'
  /** the app was closed before it was deleted */
  | 'stopped'
  /** a sealed file so large that no chat opens it from a link */
  | 'large'
  /** sealed without a key of its own, so there is none for a link */
  | 'noKey'
  /** nobody answered in time: nobody knows */
  | 'late'
  | 'noName'
  | 'unknown';

/** `said` is what Hub or the node said to it, where there is no better reason. */
export class Problem extends Error {
  constructor(
    readonly reason: Reason,
    readonly said = '',
  ) {
    super(said || reason);
  }
}

export const reasonOf = (e: unknown): Reason => (e instanceof Problem ? e.reason : 'unknown');
export const wordsOf = (e: unknown): string => (e instanceof Problem ? e.said : '');

export interface ToPublish {
  /** with `before` it takes the place of what is there under its id, else that has to be a new one */
  entry: FileEntry;
  file: Blob;
  /** place, time and camera go out of it first */
  clean?: boolean;
}

/** What is to go into a list on QDN, next to what is there. */
export interface ToSave extends ListId {
  notes: Notes;
}

/** What happens to one file while a batch is published or deleted. `id` is its key (keyOf). */
export type Step =
  | { id: string; state: 'sending'; progress: number }
  | { id: string; state: 'done' }
  | { id: string; state: 'failed'; reason: Reason; said?: string }
  /** no answer in time: it may be on QDN or not */
  | { id: string; state: 'unsure' };

/** The same one each time, as long as nothing changes. With it stands what is known of the whole file. */
export interface SmallPicture extends Measures {
  url: string;
  shows: Shows;
}

/**
 * Where files come from and go to. The windows only know this; the first version stands on made-up
 * files, the next one on QDN. Every call can throw a Problem.
 */
export interface Source {
  readonly madeUp: boolean;
  /** A drawer on this device for what only this account may read. */
  readonly safe: Device;
  /** The address of the account. Hub knows it, also when the node says nothing. */
  whose(): Promise<string>;
  account(): Promise<Account>;
  /**
   * The files of one's own names; a name that could not be read is in `unread`. `onPart` gets what is
   * known so far, each time a bit more, so that nobody waits for the slowest answer.
   */
  mine(onPart?: (list: Listing) => void): Promise<Listing>;
  /** the files of all members of a group */
  group(id: number, onPart?: (list: Listing) => void): Promise<Listing>;
  content(file: FileEntry, signal: AbortSignal, onPart?: (part: number) => void): Promise<Blob>;
  /** The address of a file that isn't sealed, once the node has all of it, for a player or for Hub. null: it has to be opened first. */
  asItIs?(file: FileEntry, signal: AbortSignal, onPart?: (part: number) => void): Promise<string | null>;
  /** The same address, but only when all of the file is on the node already: nothing is fetched for it. Else it throws a Problem. */
  ifHere?(file: FileEntry, signal: AbortSignal): Promise<string>;
  /** How a file is sealed, with all that is known here: of one that went out just now, only the source knows what it was sealed with. */
  sealOf(file: FileEntry): Seal | undefined;
  /**
   * What a link needs so that others can open a file: the key of a private one, '' for all that need
   * none. undefined: only opening it tells. Throws a Problem when no link can open it.
   */
  linkKey(file: FileEntry): string | undefined;
  /** The address of a small picture. null: there is none, undefined: `drawSmall` has to make it first. */
  smallPicture(file: FileEntry): SmallPicture | null | undefined;
  /** Makes the small picture of a file somebody has in front of them, unless `signal` ends before it is its turn. */
  drawSmall?(file: FileEntry, signal?: AbortSignal): Promise<SmallPicture | null>;
  /** What kind of file it turned out to be when it was opened, where nothing else says it. '' : nobody knows. */
  typeFound?(file: FileEntry): string;
  /** Calls `tell` whenever there is a new small picture. Gives back what ends it. */
  watchSmall?(tell: () => void): () => void;
  /**
   * Publishes files, and with them the lists they belong to: the lists go first, so that no file is
   * there without its name. Large batches need several approvals. Tells about every file, and throws
   * when nothing could begin. `onWait` says when it has to wait for a block.
   */
  publish(files: ToPublish[], lists: ToSave[], onStep: (step: Step) => void, onWait?: (waits: boolean) => void): Promise<void>;
  /** Looks a new file up on QDN, also among waiting transactions. */
  isPublished(file: FileEntry): Promise<boolean>;
  /** When the newest version of a file was published, by the clock of the node, also while it waits for a block. 0: there is none. */
  newest(file: FileEntry): Promise<number>;
  /** Publishes only the lists, each for the price of a file. */
  saveLists(lists: ToSave[]): Promise<void>;
  /** What this list says on QDN, read or saved here. undefined: nobody knows (yet, or any more). */
  saved(list: ListId): Notes | undefined;
  /**
   * Puts one byte in the place of each file, under the name that published it: the way QDN deletes.
   * Tells about every file, and needs one approval for each portion, as `publish` does.
   */
  remove(files: FileEntry[], onStep: (step: Step) => void, onWait?: (waits: boolean) => void): Promise<void>;
  /** Whether the newest thing in the place of a file is that byte, also while it waits for a block. */
  isDeleted(file: FileEntry): Promise<boolean>;
}

/** After this long every node knows of a list that was saved, so no other device can undo it unawares any more. */
export const SURE_MS = 60 * 60_000;

/** Core lets an account have this many publishes waiting for a block, and Hub asks for so many at once. */
export const AT_ONCE = 25;

/** What each publish costs. Counted in hundredths, so 3 files don't cost 0.030000000000000002. */
export const costOf = (publishes: number): number => publishes / 100;
