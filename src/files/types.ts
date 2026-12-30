export type Kind = 'picture' | 'video' | 'sound' | 'document' | 'page' | 'other';

/** Who can open a file: everybody, only its owner (and holders of the link), or a group's members. */
export type Access = 'public' | 'private' | 'group';

/** What opens a sealed file, as far as a list knows it. */
interface Keys {
  /** the file's own key */
  key?: string;
  /** Hub sealed it while it was sent: where that began, and the checksum of what was inside */
  iv?: string;
  sum?: string;
}

/** With whose key a file is sealed. */
export type Seal =
  /** one's own account; `by` is who sealed it */
  | ({ for: 'me'; by?: string } & Keys)
  /** a group; which one is missing for some of the oldest files */
  | ({ for: 'group'; group?: number } & Keys);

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
  /** no list says how large it is when it is open: `size` is what Core lists, that of the packed and maybe sealed file */
  roughSize?: boolean;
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
  /** its name lies in the open next to a sealed file: a newer version leaves it out, so the list has to say it */
  openName?: boolean;
  /** stands above the others in its folder */
  pinned?: boolean;
  /** a small picture that came with a list (a data address) */
  small?: string;
  /** when its name or folder was last changed, in ms */
  changed?: number;
  /** On its way to QDN: it takes the place of the version from this time, under the same id. */
  before?: number;
}

export interface Folder {
  id: string;
  name: string;
  parent: string | null;
  /** In a group: the member who made it, and everybody sees it. Without one, only oneself does. */
  owner?: string;
  /** from the time when the group was private: its name never goes into a list that lies open */
  sealed?: 'group';
  changed?: number;
}

/**
 * What is to be said above the files: some files could not be read, or only some very small ones, which can
 * be deleted ones; folders saved on QDN could not be read, there are files of an earlier Q-Manager and
 * nobody knows their folders, or folders and names of an earlier Q-Manager are only on this device.
 */
export type Note = 'someFiles' | 'smallFiles' | 'savedFolders' | 'noFolders' | 'onlyHere';

export interface Listing {
  files: FileEntry[];
  folders: Folder[];
  /** names whose list could not be read: their files are missing here, not gone */
  unread: string[];
  notes?: Note[];
  /** the group they are from, when it isn't one of one's own */
  about?: Group;
}

/** Which list on QDN: one's own, whose `owner` is '', or that of one's name in a group. */
export interface ListId {
  owner: string;
  group?: number;
}

export const MY_LIST: ListId = { owner: '' };
export const listKeyOf = ({ owner, group }: ListId): string => (group === undefined ? 'mine' : `${group}/${owner}`);

export interface Group {
  id: number;
  name: string;
  /** an open group's files can be opened by everybody */
  open: boolean;
  members: number;
}

export const keyOf = (f: Pick<FileEntry, 'service' | 'owner' | 'id'>): string => `${f.service}/${f.owner}/${f.id}`;
