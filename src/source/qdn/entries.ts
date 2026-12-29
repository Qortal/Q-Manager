import { typeOf } from '../../files/kinds';
import type { FileEntry, Seal } from '../../files/types';
import { t } from '../../text';
import { appOf, readId } from './ids';
import { knownFile, type Known } from './oldLists';
import { isFileService, type Hit } from './search';

/** The name and kind QDN has for a file. */
export interface Title {
  name: string;
  type: string;
}

/** The group a file belongs to: its id says it, or for the oldest ones a list. */
export function groupOfHit(hit: Hit, known: Known): number | undefined {
  const says = readId(hit.service, hit.id);
  if (says.is === 'group') return says.group ?? knownFile(known, hit)?.group;
  return says.is === 'other' ? knownFile(known, hit)?.group : undefined;
}

export function sealOf(hit: Hit, known: Known): Seal | undefined {
  const says = readId(hit.service, hit.id);
  const old = knownFile(known, hit);
  if (says.is === 'group') return says.sealed ? { for: 'group', group: says.group ?? old?.group } : undefined;
  if (old?.sealed === 'group') return { for: 'group', group: old.group };
  return old?.sealed === 'me' || (says.is === 'mine' && says.sealed) ? { for: 'me', key: old?.key, by: old?.by } : undefined;
}

/**
 * A deleted file stays in the node's list as one byte (F17), sealed like the file before it. The node
 * says how much room it takes: 32 bytes for one byte, 80 sealed for a group, up to 600 for oneself.
 * 'no': surely not deleted. 'yes': no real picture, film or sound is that small. 'look': its content tells.
 */
export function maybeDeleted(hit: Hit, known: Known): 'no' | 'yes' | 'look' {
  const seal = sealOf(hit, known);
  if (hit.size > (!seal ? 32 : seal.for === 'group' ? 80 : 600)) return 'no';
  return seal || /^(FILE|FILES|ATTACHMENT|DOCUMENT)$/.test(hit.service) ? 'look' : 'yes';
}

/** "Some bytes" is no kind. */
const realType = (type: string): string => (type === 'application/octet-stream' ? '' : type);

/** A file on QDN with everything that is known about it. null: nothing to show, like a list or a picture out of a chat. */
export function entryOf(hit: Hit, known: Known, title?: Title | null): FileEntry | null {
  const says = readId(hit.service, hit.id);
  const old = knownFile(known, hit);
  if (says.is === 'nothing') return null;
  const foreign = says.is === 'other' && !old;
  if (foreign && (!isFileService(hit.service) || /^qchat_/.test(hit.id))) return null;

  const seal = sealOf(hit, known);
  // What an id still holds of a name has lost its ending and its capitals.
  const name = old?.name || title?.name || (says.is === 'mine' || says.is === 'group' ? says.title : '');
  const entry: FileEntry = {
    service: hit.service,
    owner: hit.owner,
    id: hit.id,
    name: name || (seal ? t(seal.for === 'group' ? 'groupFile' : 'privateFile') : hit.id || hit.owner),
    type: realType(typeOf(name, old?.type || title?.type)),
    size: old?.size || hit.size,
    at: hit.at,
    access: !seal ? 'public' : seal.for === 'group' ? 'group' : 'private',
    folder: old?.folder ?? null,
    from: foreign ? { app: appOf(hit.id) } : 'old',
  };
  if (seal) entry.seal = seal;
  if (!name) entry.nameless = true;
  if (old?.pinned) entry.pinned = true;
  if (old?.small) entry.small = old.small;
  return entry;
}
