export type Kind = 'picture' | 'video' | 'sound' | 'document' | 'page' | 'other';

/** Who can open a file: everybody, only its owner (and holders of the link), or a group's members. */
export type Access = 'public' | 'private' | 'group';

/** With whose key a file is sealed. */
export type Seal =
  /** one's own account; `key` is the file's own key and `by` who sealed it, if a list knows them */
  | { for: 'me'; key?: string; by?: string }
  /** a group; which one is missing for some of the oldest files */
  | { for: 'group'; group?: number };

export interface FileEntry {
  service: string;
  /** the name that published it: only this name can change or delete it */
  owner: string;
  /** the identifier on QDN */
  id: string;
  name: string;
  /** MIME type, '' when unknown */
  type: string;
  size: number;
  /** when it was published, in ms */
  at: number;
  access: Access;
  /** the folder it lies in, null for the top level */
  folder: string | null;
  /** the group it belongs to */
  group?: number;
  /** published by an earlier Q-Manager, or with another app (its name) */
  from?: 'old' | { app: string };
  /** its owner is no longer in the group */
  ownerLeft?: boolean;
  /** missing when everybody can read it as it is */
  seal?: Seal;
  /** nobody knows what it was called: `name` only says what it is */
  nameless?: boolean;
  /** stands above the others in its folder */
  pinned?: boolean;
  /** a small picture that came with a list (a data address) */
  small?: string;
}

export interface Folder {
  id: string;
  name: string;
  parent: string | null;
}

/**
 * What is missing in a list, to be said above the files: some files could not be read, folders saved
 * on QDN could not be read, or there are files of an earlier Q-Manager and nobody knows their folders.
 */
export type Note = 'someFiles' | 'savedFolders' | 'noFolders';

export interface Listing {
  files: FileEntry[];
  folders: Folder[];
  /** names whose list could not be read: their files are missing here, not gone */
  unread: string[];
  notes?: Note[];
  /** the group they are from, when it isn't one of one's own */
  about?: Group;
}

/** Which list on QDN: every name has one of its own, and another one in each of its groups. */
export interface ListId {
  owner: string;
  group?: number;
}

export interface Group {
  id: number;
  name: string;
  /** an open group's files can be opened by everybody */
  open: boolean;
  members: number;
}

export const keyOf = (f: Pick<FileEntry, 'service' | 'owner' | 'id'>): string => `${f.service}/${f.owner}/${f.id}`;
