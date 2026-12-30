import { Button, Typography } from '@mui/material';
import { placesIn } from '../../files/order';
import { keyOf, type Folder } from '../../files/types';
import { createFolder, deleteFolder, library, renameFile, renameFolder, shelfOf } from '../../state/library';
import { useShown } from '../../state/shown';
import { toast } from '../../state/toasts';
import { closeDialog, view } from '../../state/view';
import { t } from '../../text';
import { ResponsiveDialog } from '../common/ResponsiveDialog';
import { AddDialog } from './AddDialog';
import { DeleteDialog } from './DeleteDialog';
import { DetailsDialog } from './DetailsDialog';
import { MoveDialog } from './MoveDialog';
import { NameDialog } from './NameDialog';
import { NewsDialog } from './NewsDialog';
import { ReplaceDialog } from './ReplaceDialog';

const NO_FOLDERS: Folder[] = [];

/** The one window that is open over the list. */
export function Dialogs() {
  const dialog = view.use((v) => v.dialog);
  const place = view.use((v) => v.place);
  const folder = view.use((v) => v.folder);
  const open = view.use((v) => v.open);
  const list = library.use((s) => shelfOf(s, place).list);
  const folders = list?.folders ?? NO_FOLDERS;
  const shown = useShown();
  if (!dialog) return null;
  const placeOf = placesIn(folders);

  /** Everything with a name in one folder. */
  const namesIn = (id: string | null, but = ''): string[] => [
    ...folders.filter((f) => placeOf(f.parent) === id && f.id !== but).map((f) => f.name),
    ...(list?.files ?? []).filter((f) => typeof f.from !== 'object' && placeOf(f.folder) === id && keyOf(f) !== but).map((f) => f.name),
  ];

  switch (dialog.is) {
    case 'news':
      return <NewsDialog />;
    case 'add':
      return <AddDialog files={dialog.files} />;
    case 'delete': {
      const at = open ? shown.order.indexOf(open) : -1;
      return <DeleteDialog files={dialog.files} next={at < 0 ? null : (shown.order[at + 1] ?? shown.order[at - 1] ?? null)} />;
    }
    case 'replace':
      return <ReplaceDialog file={dialog.file} picked={dialog.picked} />;
    case 'details':
      return <DetailsDialog file={dialog.file} folders={folders} />;
    case 'move':
      return <MoveDialog files={dialog.files} folders={dialog.folders} all={folders} />;
    case 'newFolder': {
      const parent = placeOf(folder);
      return <NameDialog title={t('newFolder')} button={t('create')} taken={namesIn(parent)} onName={(name) => createFolder(place, name, parent)} />;
    }
    case 'renameFile':
      return <NameDialog title={t('rename')} button={t('rename')} first={dialog.file.name} taken={namesIn(placeOf(dialog.file.folder), keyOf(dialog.file))} body={t('renameBody')} onName={(name) => renameFile(dialog.file, name)} />;
    case 'renameFolder':
      return <NameDialog title={t('rename')} button={t('rename')} first={dialog.folder.name} taken={namesIn(placeOf(dialog.folder.parent), dialog.folder.id)} onName={(name) => renameFolder(place, dialog.folder, name)} />;
    case 'deleteFolder':
      return (
        <ResponsiveDialog
          open
          onClose={closeDialog}
          maxWidth="xs"
          title={t('deleteFolderTitle', { name: dialog.folder.name })}
          actions={
            <>
              <Button color="inherit" onClick={closeDialog}>
                {t('cancel')}
              </Button>
              <Button
                variant="contained"
                color="error"
                onClick={() => {
                  deleteFolder(place, dialog.folder);
                  closeDialog();
                  toast(t('folderDeleted'), { kind: 'success' });
                }}
              >
                {t('deleteFolder')}
              </Button>
            </>
          }
        >
          <Typography sx={{ fontSize: 15, lineHeight: 1.5 }}>{t('deleteFolderBody')}</Typography>
        </ResponsiveDialog>
      );
  }
}
