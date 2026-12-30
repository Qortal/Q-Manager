import { useState } from 'react';
import { Box, Button, List, ListItem, ListItemButton, ListItemIcon, ListItemText } from '@mui/material';
import CheckIcon from '@mui/icons-material/Check';
import FolderOutlinedIcon from '@mui/icons-material/FolderOutlined';
import FolderSharedOutlinedIcon from '@mui/icons-material/FolderSharedOutlined';
import { branchOf, placesIn, sortFolders } from '../../files/order';
import type { FileEntry, Folder } from '../../files/types';
import { moveTo } from '../../state/actions';
import { groupOf, library } from '../../state/library';
import { closeDialog, view } from '../../state/view';
import { t } from '../../text';
import { ResponsiveDialog } from '../common/ResponsiveDialog';

/** All folders, each below its own, with how deep it lies. */
function tree(folders: readonly Folder[]): { folder: Folder; depth: number }[] {
  const placeOf = placesIn(folders);
  const inside = new Map<string | null, Folder[]>();
  for (const f of sortFolders(folders)) inside.set(placeOf(f.parent), [...(inside.get(placeOf(f.parent)) ?? []), f]);
  const below = (parent: string | null, depth: number): { folder: Folder; depth: number }[] => (inside.get(parent) ?? []).flatMap((folder) => [{ folder, depth }, ...below(folder.id, depth + 1)]);
  return below(null, 1);
}

export function MoveDialog({ files, folders, all }: { files: FileEntry[]; folders: Folder[]; all: readonly Folder[] }) {
  const place = view.use((v) => v.place);
  const [to, setTo] = useState<string | null>(() => {
    // Out of a search they can come from several folders.
    const from = new Set([...files.map((f) => f.folder), ...folders.map((f) => f.parent)]);
    return from.size === 1 ? [...from][0] : null;
  });
  const there = files.every((f) => f.folder === to) && folders.every((f) => f.parent === to);
  const root = library.use((s) => (place.at === 'group' ? groupOf(s, place.id)?.name : undefined)) ?? t('myFiles');
  // A folder can't go into itself or anything below it.
  const own = new Set(folders.flatMap((f) => [...branchOf(all, f.id)]));
  const n = files.length + folders.length;

  const move = () => {
    moveTo(place, files, folders, to);
    closeDialog();
  };

  const row = (id: string | null, name: string, depth: number) => (
    <ListItem key={id ?? 'root'} disablePadding>
      <ListItemButton selected={to === id} aria-current={to === id ? 'true' : undefined} disabled={!!id && own.has(id)} onClick={() => setTo(id)} sx={{ minHeight: 46, borderRadius: 1, pl: 1.5 + Math.min(depth, 6) * 2.5 }}>
        <ListItemIcon sx={{ minWidth: 36 }}>{id ? <FolderOutlinedIcon /> : <FolderSharedOutlinedIcon />}</ListItemIcon>
        <ListItemText primary={name} slotProps={{ primary: { noWrap: true, dir: 'auto', sx: { fontSize: 15 } } }} />
        {to === id ? <CheckIcon aria-hidden sx={{ color: 'primary.main', fontSize: 20 }} /> : null}
      </ListItemButton>
    </ListItem>
  );

  return (
    <ResponsiveDialog
      open
      onClose={closeDialog}
      maxWidth="xs"
      title={t('moveTitle', { n })}
      actions={
        <>
          <Button color="inherit" onClick={closeDialog}>
            {t('cancel')}
          </Button>
          <Button variant="contained" disabled={there} onClick={move}>
            {t('moveHere')}
          </Button>
        </>
      }
    >
      <Box sx={{ mx: { xs: -1, sm: -1.5 } }}>
        <List aria-label={t('folders')} disablePadding>
          {row(null, root, 0)}
          {tree(all).map(({ folder, depth }) => row(folder.id, folder.name, depth))}
        </List>
      </Box>
    </ResponsiveDialog>
  );
}
