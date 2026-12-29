import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined';
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined';
import DriveFileMoveOutlinedIcon from '@mui/icons-material/DriveFileMoveOutlined';
import DriveFileRenameOutlineOutlinedIcon from '@mui/icons-material/DriveFileRenameOutlineOutlined';
import FolderOpenOutlinedIcon from '@mui/icons-material/FolderOpenOutlined';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import LinkOutlinedIcon from '@mui/icons-material/LinkOutlined';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import { keyOf, type FileEntry, type Folder } from '../files/types';
import { canChange, canLink, canSave, canWrite, copyLink, saveToDisk } from '../state/actions';
import { enter, openFile, show } from '../state/view';
import { t } from '../text';
import type { ActionMenuItem } from './common/ActionMenu';

/** What can be done with one file. Files of others can be looked at, saved and shared, not changed. */
export function fileMenu(file: FileEntry): ActionMenuItem[] {
  const mine = canChange(file);
  const movable = mine && typeof file.from !== 'object';
  return [
    { key: 'open', label: t('open'), icon: <VisibilityOutlinedIcon />, onClick: () => openFile(keyOf(file)) },
    { key: 'details', label: t('details'), icon: <InfoOutlinedIcon />, onClick: () => show({ is: 'details', file }) },
    ...(canLink(file) ? [{ key: 'link', label: t('copyLink'), icon: <LinkOutlinedIcon />, onClick: () => void copyLink(file) }] : []),
    ...(canSave(file) ? [{ key: 'save', label: t('save'), icon: <DownloadOutlinedIcon />, onClick: () => void saveToDisk([file]) }] : []),
    ...(movable
      ? [
          { key: 'rename', label: t('rename'), icon: <DriveFileRenameOutlineOutlinedIcon />, onClick: () => show({ is: 'renameFile', file }) },
          { key: 'move', label: t('moveTo'), icon: <DriveFileMoveOutlinedIcon />, onClick: () => show({ is: 'move', files: [file], folders: [] }) },
        ]
      : []),
    ...(mine ? [{ key: 'delete', label: t('remove'), icon: <DeleteOutlinedIcon />, danger: true, onClick: () => show({ is: 'delete', files: [file] }) }] : []),
  ];
}

/** Nothing at all while folders can't be changed: a tap on the folder opens it. */
export function folderMenu(folder: Folder): ActionMenuItem[] {
  if (!canWrite()) return [];
  return [
    { key: 'open', label: t('open'), icon: <FolderOpenOutlinedIcon />, onClick: () => enter(folder.id) },
    { key: 'rename', label: t('rename'), icon: <DriveFileRenameOutlineOutlinedIcon />, onClick: () => show({ is: 'renameFolder', folder }) },
    { key: 'move', label: t('moveTo'), icon: <DriveFileMoveOutlinedIcon />, onClick: () => show({ is: 'move', files: [], folders: [folder] }) },
    { key: 'delete', label: t('deleteFolder'), icon: <DeleteOutlinedIcon />, danger: true, onClick: () => show({ is: 'deleteFolder', folder }) },
  ];
}
