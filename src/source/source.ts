import type { FileEntry, Group, Listing, ListId } from '../files/types';

export interface Account {
  /** all names of the account; the first is the one to publish with unless another is chosen */
  names: string[];
  groups: Group[];
  /** QORT, null when it could not be read */
  balance: number | null;
}

/** Why something did not work, for one plain sentence (REASON_TEXT). */
export type Reason = 'node' | 'declined' | 'unknown';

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
  account(): Promise<Account>;
  /** the files of one's own names; a name that could not be read is in `unread` */
  mine(): Promise<Listing>;
  /** the files of all members of a group */
  group(id: number): Promise<Listing>;
  content(file: FileEntry, signal: AbortSignal, onPart?: (part: number) => void): Promise<Blob>;
  /** the address of a small picture, null when there is none */
  smallPicture(file: FileEntry): string | null;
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
