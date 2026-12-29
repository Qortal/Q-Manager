import type { FileEntry } from '../files/types';
import { kindOf, withEnding } from '../files/kinds';
import { copyText, hubCanFetch, linkTo, openPage, saveBlob, saveFromQdn } from '../qortal/hub';
import { contentOf, theSource } from '../source/current';
import { reasonOf } from '../source/source';
import { t } from '../text';
import { library, saveLists } from './library';
import { whyOf } from './reasons';
import { dismissToast, toast } from './toasts';

/** Only the name that published a file can change or delete it. */
export function isMine(file: FileEntry): boolean {
  return !!library.get().account?.names.includes(file.owner);
}

/** Deleting files on QDN comes with a later version. */
export const canDelete = (file: FileEntry): boolean => isMine(file) && !theSource().keepsAll;

/** What another app published has its name there, and no place in folders here. */
export const canArrange = (file: FileEntry): boolean => isMine(file) && typeof file.from !== 'object';

/** A website or an app is many files, and opens as a whole. */
export const canSave = (file: FileEntry): boolean => kindOf(file) !== 'page';

/** A link to a sealed file needs its key, and that comes with the links. */
export const canLink = (file: FileEntry): boolean => !file.seal;

export async function copyLink(file: FileEntry): Promise<void> {
  const link = linkTo(file);
  if (await copyText(link)) toast(t(file.access === 'private' ? 'linkPrivate' : file.access === 'group' ? 'linkGroup' : 'linkCopied'), { kind: 'success' });
  else toast(`${t('linkNotCopied')} ${link}`, { kind: 'error', ms: 0 });
}

/** After this long somebody wants to know that a file is on its way. */
const SLOW_MS = 700;

export async function saveToDisk(files: readonly FileEntry[]): Promise<void> {
  for (const file of files) {
    let note = 0;
    const slow = setTimeout(() => (note = toast(t('fetching', { name: file.name }), { ms: 0 })), SLOW_MS);
    const arrived = () => {
      clearTimeout(slow);
      if (note) dismissToast(note);
    };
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

/** Saves names and folders to QDN: all that waits, or only one's own list. */
export async function saveToQdn(onlyMine = false): Promise<void> {
  try {
    await saveLists(onlyMine);
    toast(t('listSaved'), { kind: 'success' });
  } catch (e) {
    toast(whyOf(e), { kind: 'error' });
  }
}
