import type { ReactNode } from 'react';
import { Box, Button, IconButton, Typography } from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined';
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined';
import DriveFileMoveOutlinedIcon from '@mui/icons-material/DriveFileMoveOutlined';
import SelectAllIcon from '@mui/icons-material/SelectAll';
import { formatSize } from '../files/format';
import { totalSize } from '../files/order';
import { keyOf } from '../files/types';
import { useNarrowLayout } from '../hub/frame';
import { canChange, canSave, canWrite, saveToDisk } from '../state/actions';
import type { Shown } from '../state/shown';
import { chooseAll, clearSelection, show, view } from '../state/view';
import { t } from '../text';
import { statusText } from '../theme/tone';

/** What can be done with the chosen files, in the place of the title. */
export function SelectionBar({ shown }: { shown: Shown }) {
  const selected = view.use((v) => v.selected);
  const narrow = useNarrowLayout();
  const files = shown.files.filter((f) => selected.has(keyOf(f)));
  const mine = files.filter(canChange);
  const savable = files.filter(canSave);
  const movable = mine.filter((f) => typeof f.from !== 'object');
  const actions: { key: string; label: string; icon: ReactNode; off: boolean; danger?: boolean; run: () => void }[] = [
    { key: 'all', label: t('selectAll'), icon: <SelectAllIcon />, off: files.length === shown.files.length, run: () => chooseAll(shown.order) },
    { key: 'save', label: t('save'), icon: <DownloadOutlinedIcon />, off: !savable.length, run: () => void saveToDisk(savable) },
    ...(canWrite()
      ? [
          { key: 'move', label: t('move'), icon: <DriveFileMoveOutlinedIcon />, off: !movable.length, run: () => show({ is: 'move', files: movable, folders: [] }) },
          { key: 'delete', label: t('remove'), icon: <DeleteOutlinedIcon />, off: !mine.length, danger: true, run: () => show({ is: 'delete', files }) },
        ]
      : []),
  ];
  return (
    <Box role="toolbar" aria-label={t('selected', { n: files.length })} sx={{ display: 'flex', alignItems: 'center', gap: { xs: 0, md: 0.5 }, flex: 1, minWidth: 0 }}>
      <IconButton aria-label={t('clearSelection')} title={t('clearSelection')} onClick={clearSelection} sx={{ width: 44, height: 44 }}>
        <CloseIcon />
      </IconButton>
      <Typography component="h1" noWrap sx={{ flex: 1, minWidth: 0, fontWeight: 650, fontSize: 16 }}>
        <span role="status">{narrow ? t('selected', { n: files.length }) : t('selectedSize', { n: files.length, size: formatSize(totalSize(files)) })}</span>
      </Typography>
      {actions.map((a) =>
        narrow ? (
          <IconButton key={a.key} aria-label={a.label} title={a.label} disabled={a.off} onClick={a.run} sx={{ width: 44, height: 44, color: a.danger && !a.off ? statusText('error') : 'text.primary' }}>
            {a.icon}
          </IconButton>
        ) : (
          <Button key={a.key} color="inherit" startIcon={a.icon} disabled={a.off} onClick={a.run} sx={{ minHeight: 44, px: 1.5, fontWeight: 550, color: a.danger && !a.off ? statusText('error') : 'text.primary' }}>
            {a.label}
          </Button>
        ),
      )}
    </Box>
  );
}
