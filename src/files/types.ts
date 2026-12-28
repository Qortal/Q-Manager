export type Kind = 'picture' | 'video' | 'sound' | 'document' | 'page' | 'other';

/** Who can open a file: everybody, only its owner (and holders of the link), or a group's members. */
export type Access = 'public' | 'private' | 'group';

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
}

export interface Folder {
  id: string;
  name: string;
  parent: string | null;
}

export interface Listing {
  files: FileEntry[];
  folders: Folder[];
  /** names whose list could not be read: their files are missing here, not gone */
  unread: string[];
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
