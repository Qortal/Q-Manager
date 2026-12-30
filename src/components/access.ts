import type { FileEntry, Group } from '../files/types';
import { t } from '../text';

/** Who can open a file, in one sentence. */
export const accessText = (file: Pick<FileEntry, 'access'>, group?: Group): string => (file.access === 'public' ? t('publicBody') : file.access === 'private' ? t('privateBody') : group ? t('groupOnlyBody', { group: group.name }) : t('someGroupOnlyBody'));
