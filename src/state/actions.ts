import type { FileEntry } from '../files/types';
import { kindOf, withEnding } from '../files/kinds';
import { copyText, hubCanFetch, linkTo, openPage, saveBlob, saveFromQdn } from '../qortal/hub';
import { contentOf, theSource } from '../source/current';
import { reasonOf } from '../source/source';
import { t } from '../text';
import { library } from './library';
import { REASON_TEXT } from './reasons';
import { toast } from './toasts';

/** Only the name that published a file can change or delete it. */
export function isMine(file: FileEntry): boolean {
  return !!library.get().account?.names.includes(file.owner);
}

/** Whether anything can be added, changed or deleted here at all. */
export const canWrite = (): boolean => !theSource().onlyLooks;

export const canChange = (file: FileEntry): boolean => canWrite() && isMine(file);

/** A website or an app is many files, and opens as a whole. */
export const canSave = (file: FileEntry): boolean => kindOf(file) !== 'page';

/** A link to a sealed file needs its key, and that comes with the links. */
export const canLink = (file: FileEntry): boolean => !file.seal;

export async function copyLink(file: FileEntry): Promise<void> {
  const link = linkTo(file);
  if (await copyText(link)) toast(t(file.access === 'private' ? 'linkPrivate' : file.access === 'group' ? 'linkGroup' : 'linkCopied'), { kind: 'success' });
  else toast(`${t('linkNotCopied')} ${link}`, { kind: 'error', ms: 0 });
}

export async function saveToDisk(files: readonly FileEntry[]): Promise<void> {
  for (const file of files) {
    try {
      if (hubCanFetch(file)) await saveFromQdn(file);
      else {
        const blob = await contentOf(file);
        await saveBlob(blob, withEnding(file.name, blob.type));
      }
      toast(t('saved', { name: file.name }), { kind: 'success' });
    } catch (e) {
      const reason = reasonOf(e);
      // Whoever said no in Hub knows it already.
      if (reason !== 'declined') toast([t('notSaved', { name: file.name }), reason === 'unknown' ? '' : t(REASON_TEXT[reason])].filter(Boolean).join(' '), { kind: 'error' });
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
