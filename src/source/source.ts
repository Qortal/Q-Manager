import type { FileEntry, Group, Listing, ListId } from '../files/types';

export interface Account {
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
  | 'unknown';

export class Problem extends Error {
  constructor(readonly reason: Reason) {
    super(reason);
  }
}

export const reasonOf = (e: unknown): Reason => (e instanceof Problem ? e.reason : 'unknown');

export interface ToPublish {
  entry: FileEntry;
  file: Blob;
}

export interface ToSave extends ListId {
  list: Listing;
}

/** What happens to one file while a batch is published, by its id. */
export type Step =
  | { id: string; state: 'sending'; progress: number }
  | { id: string; state: 'done' }
  | { id: string; state: 'failed'; reason: Reason }
  /** no answer in time: it may be on QDN or not */
  | { id: string; state: 'unsure' };

/**
 * Where files come from and go to. The windows only know this; the first version stands on made-up
 * files, the next one on QDN. Every call can throw a Problem.
 */
export interface Source {
  readonly madeUp: boolean;
  /** it can only show files, not publish, change or delete anything */
  readonly onlyLooks?: boolean;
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
  /** The address of a small picture. null: there is none, undefined: `drawSmall` has to make it first. */
  smallPicture(file: FileEntry): string | null | undefined;
  /** Makes the small picture of a file somebody has in front of them. */
  drawSmall?(file: FileEntry): Promise<string | null>;
  /**
   * Publishes files, and with them the lists they belong to, with one approval. Reports every file,
   * says at the end whether the lists went too, and throws when the whole batch did not start.
   */
  publish(files: ToPublish[], lists: ToSave[], onStep: (step: Step) => void): Promise<{ listsSaved: boolean }>;
  /** Looks a file up on QDN, also among waiting transactions. */
  isPublished(file: FileEntry): Promise<boolean>;
  /** Publishes only the lists, each for the price of a file. */
  saveLists(lists: ToSave[]): Promise<void>;
  /** Puts the empty byte in the place of each file, under the name that published it. */
  remove(files: FileEntry[]): Promise<void>;
}

/** What each publish costs. Counted in hundredths, so 3 files don't cost 0.030000000000000002. */
export const costOf = (publishes: number): number => publishes / 100;
