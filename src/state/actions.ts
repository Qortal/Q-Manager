import type { FileEntry, Folder } from '../files/types';
import { kindOf, withEnding } from '../files/kinds';
import { playsFor, type Measures } from '../files/measures';
import { copyLinkTo, hubCanFetch, linkTo, openPage, saveBlob, saveFromQdn } from '../qortal/hub';
import { atHand, contentOf, theSource } from '../source/current';
import { reasonOf } from '../source/source';
import { t } from '../text';
import { canAddTo, groupOf, library, moveItems, saveLists, type Place } from './library';
import { whyOf } from './reasons';
import { dismissToast, toast } from './toasts';
import { clearSelection } from './view';

/** Only the name that published a file can change or delete it. */
export function isMine(file: FileEntry): boolean {
  return !!library.get().account?.names.includes(file.owner);
}

/** Core looks at what comes into these places, and wouldn't take the byte that deletes. */
const WHOLE = /^(WEBSITE|GIF_REPOSITORY|JSON|QCHAT_ATTACHMENT)$/;

/** Websites and apps are more than a file, and what has no id can't be named to Hub. */
export const canBeDeleted = (file: FileEntry): boolean => !!file.id && kindOf(file) !== 'page' && !WHOLE.test(file.service);
export const canDelete = (file: FileEntry): boolean => isMine(file) && canBeDeleted(file);

/** What another app published has its name there, and no place in folders here. */
export const canArrange = (file: FileEntry): boolean => isMine(file) && typeof file.from !== 'object';

/** Only for members of the group a file can be sealed anew. */
const canSeal = ({ seal, group }: FileEntry): boolean => {
  const id = seal?.for === 'group' ? (seal.group ?? group) : undefined;
  return seal?.for !== 'group' || (id !== undefined && canAddTo(library.get(), { at: 'group', id }));
};

/** A newer version can take its place. */
export const canReplace = (file: FileEntry): boolean => canArrange(file) && canBeDeleted(file) && canSeal(file) && !file.nameless;

/** Into another folder, or to the top level with null. */
export function moveTo(place: Place, files: readonly FileEntry[], folders: readonly Folder[], to: string | null): void {
  const n = moveItems(place, files, folders, to);
  clearSelection();
  if (n) toast(t('moved', { n }), { kind: 'success' });
}

/** A website or an app is many files, and opens as a whole. */
export const canSave = (file: FileEntry): boolean => kindOf(file) !== 'page';

/** After this long somebody wants to know that a file is on its way. */
const SLOW_MS = 700;

/** Says that a file is on its way when it takes a while. Gives back what ends that. */
function whileFetching({ name }: FileEntry): () => void {
  let note = 0;
  const slow = setTimeout(() => (note = toast(t('fetching', { name }), { ms: 0 })), SLOW_MS);
  return () => {
    clearTimeout(slow);
    if (note) dismissToast(note);
  };
}

/** The key others need to open a file. For an old private one it is only sure when it was opened with it. */
async function linkKey(file: FileEntry): Promise<string> {
  const known = theSource().linkKey(file);
  if (known !== undefined) return known;
  const arrived = whileFetching(file);
  await contentOf(file).finally(arrived);
  return theSource().linkKey(file) ?? '';
}

/** So long somebody waits for a link only because of how long a sound plays. */
const SOUND_MS = 1000;

/** How long a sound plays, when it was opened a moment ago or is on the node. */
async function soundLasts(file: FileEntry, open: Blob | undefined): Promise<number | undefined> {
  const late = new AbortController();
  const timer = setTimeout(() => late.abort(), SOUND_MS);
  const own = open && URL.createObjectURL(open);
  try {
    const address = own ?? (await theSource().ifHere?.(file, late.signal));
    return address ? await playsFor(address, late.signal) : undefined;
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
    if (own) URL.revokeObjectURL(own);
  }
}

/** What a chat can say about a file before it has loaded it. No sealed file is opened for it. */
async function measuresOf(file: FileEntry): Promise<Measures> {
  const { bytes, width, height, ms } = theSource().smallPicture(file) ?? {};
  const open = await atHand(file);
  // What was seen goes first, then what a list says. Core only knows how large a file is when it is packed.
  const size = open?.size ?? bytes ?? (file.roughSize ? undefined : file.size);
  return { bytes: size, width, height, ms: kindOf(file) === 'sound' ? await soundLasts(file, open) : ms };
}

/** Who can open the link that was copied. */
function linkSays(file: FileEntry, key: string): string {
  if (key) return t('linkPrivate');
  if (file.seal?.for !== 'group') return t('linkCopied');
  const group = groupOf(library.get(), file.group)?.name ?? (file.group === undefined ? '' : t('groupNumber', { id: String(file.group) }));
  return group ? t('linkGroup', { group }) : t('linkSomeGroup');
}

export async function copyLink(file: FileEntry): Promise<void> {
  try {
    const key = await linkKey(file);
    const known = kindOf(file) === 'page' ? {} : await measuresOf(file);
    // Which chat opens a group's link is needed on the way there, so that stays longer.
    const ms = !key && file.seal?.for === 'group' ? 9000 : 4000;
    if (await copyLinkTo(file, key, known)) toast(linkSays(file, key), { kind: 'success', ms });
    else toast(`${t('linkNotCopied')} ${linkTo(file, key, known)}`, { kind: 'error', ms: 0 });
  } catch (e) {
    toast(`${t('noLink', { name: file.name })} ${whyOf(e)}`, { kind: 'error' });
  }
}

export async function saveToDisk(files: readonly FileEntry[]): Promise<void> {
  for (const file of files) {
    const arrived = whileFetching(file);
    try {
      // Hub's own saving breaks off when the node doesn't have the file yet, so it is waited for here.
      const address = hubCanFetch(file) ? await theSource().asItIs?.(file, new AbortController().signal) : null;
      const blob = address ? null : await contentOf(file);
      arrived();
      if (blob) await saveBlob(blob, withEnding(file.name, blob.type));
      else await saveFromQdn(file);
      toast(t('saved', { name: file.name }), { kind: 'success' });
    } catch (e) {
      arrived();
      // Whoever said no in Hub knows it already.
      if (reasonOf(e) !== 'declined') toast(`${t('notSaved', { name: file.name })} ${whyOf(e)}`, { kind: 'error' });
    }
  }
}

/** A website or an app opens where Hub shows such things. */
export async function visit(file: FileEntry): Promise<void> {
  try {
    await openPage(file);
  } catch {
    toast(t('pageNotOpened'), { kind: 'error' });
  }
}

/** Saves the names and folders that are only on this device to QDN. */
export async function saveToQdn(): Promise<void> {
  try {
    await saveLists();
    toast(t('listSaved'), { kind: 'success' });
  } catch (e) {
    toast(whyOf(e), { kind: 'error' });
  }
}
