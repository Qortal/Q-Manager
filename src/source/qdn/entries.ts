import { typeOf } from '../../files/kinds';
import { namelessName } from '../../files/names';
import type { FileEntry, Seal } from '../../files/types';
import { noteFor, type Notes } from '../../lists/notes';
import { appOf, readId } from './ids';
import { isFileService, type Hit } from './search';

/** The name and kind QDN has for a file. */
export interface Title {
  name: string;
  type: string;
}

/** The group a file belongs to: its id says it, or for the oldest ones a list. */
export function groupOfHit(hit: Hit, known: Notes): number | undefined {
  const says = readId(hit.service, hit.id);
  if (says.is === 'group') return says.group ?? noteFor(known, hit)?.group;
  return says.is === 'other' ? noteFor(known, hit)?.group : undefined;
}

export function sealOf(hit: Hit, known: Notes): Seal | undefined {
  const says = readId(hit.service, hit.id);
  const note = noteFor(known, hit);
  const keys = { ...(note?.key ? { key: note.key } : {}), ...(note?.iv ? { iv: note.iv } : {}), ...(note?.sum ? { sum: note.sum } : {}) };
  if (says.is === 'group' ? says.sealed : note?.sealed === 'group') return { for: 'group', group: (says.is === 'group' ? says.group : undefined) ?? note?.group, ...keys };
  if (says.is === 'group') return undefined;
  return note?.sealed === 'me' || (says.is === 'mine' && says.sealed) ? { for: 'me', ...(note?.by ? { by: note.by } : {}), ...keys } : undefined;
}

/** One byte takes no more than this in the node's list, however it is sealed. */
export const SEALED_BYTE = 600;

/**
 * A deleted file stays in the node's list as one byte (F17), sealed like the file before it. The node
 * says how much room it takes: 32 bytes for one byte, 80 sealed for a group, up to 600 for oneself.
 * 'no': surely not deleted. 'yes': no real picture, film or sound is that small. 'look': its content tells.
 */
export function maybeDeleted(hit: Hit, known: Notes): 'no' | 'yes' | 'look' {
  const seal = sealOf(hit, known);
  if (hit.size > (!seal ? 32 : seal.for === 'group' ? 80 : SEALED_BYTE)) return 'no';
  return seal || /^(FILE|FILES|ATTACHMENT|DOCUMENT)$/.test(hit.service) ? 'look' : 'yes';
}

/** "Some bytes" is no kind. */
const realType = (type: string): string => (type === 'application/octet-stream' ? '' : type);

/** A file on QDN with everything that is known about it. null: nothing to show, like a list or a picture out of a chat. */
export function entryOf(hit: Hit, known: Notes, title?: Title | null): FileEntry | null {
  const says = readId(hit.service, hit.id);
  const note = noteFor(known, hit);
  if (says.is === 'nothing') return null;
  const foreign = says.is === 'other' && !note;
  if (foreign && (!isFileService(hit.service) || /^qchat_/.test(hit.id))) return null;

  const seal = sealOf(hit, known);
  // What an id still holds of a name has lost its ending and its capitals.
  const name = note?.name || title?.name || (says.is === 'mine' || says.is === 'group' ? says.title : '');
  const entry: FileEntry = {
    service: hit.service,
    owner: hit.owner,
    id: hit.id,
    name: name || (seal ? namelessName(seal) : hit.id || hit.owner),
    type: realType(typeOf(name, note?.type || title?.type)),
    size: note?.size || hit.size,
    at: hit.at,
    access: !seal ? 'public' : seal.for === 'group' ? 'group' : 'private',
    folder: note?.folder ?? null,
  };
  if (foreign) entry.from = { app: appOf(hit.id) };
  else if (!('fresh' in says)) entry.from = 'old';
  if (note?.changed) entry.changed = note.changed;
  if (seal) entry.seal = seal;
  if (!note?.size) entry.roughSize = true;
  if (!name) entry.nameless = true;
  if (seal && entry.from === 'old' && !note?.name && title?.name) entry.openName = true;
  if (note?.pinned) entry.pinned = true;
  // Of a newer version the list says when it was published: the old picture is that of another content.
  if (note?.small && !note.at) entry.small = note.small;
  return entry;
}
