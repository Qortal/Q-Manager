import type { FileEntry } from '../files/types';
import { copyText, linkTo, saveBlob } from '../qortal/hub';
import { contentOf } from '../source/current';
import { t } from '../text';
import { library } from './library';
import { toast } from './toasts';

/** Only the name that published a file can change or delete it. */
export function isMine(file: FileEntry): boolean {
  return !!library.get().account?.names.includes(file.owner);
}

export async function copyLink(file: FileEntry): Promise<void> {
  const link = linkTo(file);
  if (await copyText(link)) toast(t(file.access === 'private' ? 'linkPrivate' : file.access === 'group' ? 'linkGroup' : 'linkCopied'), { kind: 'success' });
  else toast(`${t('linkNotCopied')} ${link}`, { kind: 'error', ms: 0 });
}

export async function saveToDisk(files: readonly FileEntry[]): Promise<void> {
  for (const file of files) {
    try {
      const blob = await contentOf(file);
      await saveBlob(blob, file.name);
      toast(t('saved', { name: file.name }), { kind: 'success' });
    } catch {
      toast(`${file.name}: ${t('notOpened')}`, { kind: 'error' });
    }
  }
}
