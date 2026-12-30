import type { FileEntry, Group } from '../files/types';
import { t } from '../text';

/** Who can open a file, in one sentence. To one that was sealed while it was sent there is no link to give. */
export const accessText = (file: Pick<FileEntry, 'access' | 'seal'>, group?: Group): string =>
  (file.access === 'public' ? t('publicBody') : file.access === 'private' ? t(file.seal?.iv ? 'privateNoLinkBody' : 'privateBody') : group ? t('groupOnlyBody', { group: group.name }) : t('someGroupOnlyBody'));
