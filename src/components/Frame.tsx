import { useEffect } from 'react';
import { Alert, Box, Button, Skeleton, Typography } from '@mui/material';
import CloudOffOutlinedIcon from '@mui/icons-material/CloudOffOutlined';
import FolderOpenOutlinedIcon from '@mui/icons-material/FolderOpenOutlined';
import GroupsOutlinedIcon from '@mui/icons-material/GroupsOutlined';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import SearchOffOutlinedIcon from '@mui/icons-material/SearchOffOutlined';
import { isFiltered } from '../files/order';
import type { Folder } from '../files/types';
import { keyOf } from '../files/types';
import { useNarrowLayout } from '../hub/frame';
import { theSource } from '../source/current';
import { library, load, loadAccount, shelfOf } from '../state/library';
import { useShown, type Shown } from '../state/shown';
import { chooseAll, clearFilter, clearSelection, enter, show, view } from '../state/view';
import { t } from '../text';
import { EmptyState } from './common/EmptyState';
import { BottomBars } from './BottomBars';
import { DropZone } from './DropZone';
import { FileList } from './FileList';
import { Header } from './Header';
import { Initials } from './Badge';
import { addFiles, pickFiles, setPickInput } from './pick';
import { groupNote, PlaceRow, Rail } from './Rail';

const NO_FOLDERS: Folder[] = [];

/** The shape of the list while it is on its way, so nothing jumps when it comes. */
function Waiting() {
  return (
    <Box role="status" sx={{ pt: 2 }}>
      <span className="sr-only">{t('loading')}</span>
      {Array.from({ length: 7 }, (_, i) => (
        <Box key={i} aria-hidden sx={{ display: 'flex', alignItems: 'center', gap: 1.5, px: 1, height: 58 }}>
          <Skeleton variant="rounded" width={44} height={44} />
          <Box sx={{ flex: 1 }}>
            <Skeleton width={`${62 - ((i * 13) % 30)}%`} height={20} />
            <Skeleton width={`${34 - ((i * 7) % 12)}%`} height={16} />
          </Box>
        </Box>
      ))}
    </Box>
  );
}

const Retry = ({ onClick }: { onClick: () => void }) => (
  <Button variant="contained" onClick={onClick}>
    {t('tryAgain')}
  </Button>
);

function Files({ shown, folders }: { shown: Shown; folders: readonly Folder[] }) {
  const { place, folder, filter } = view.use((v) => v);
  const shelf = library.use((s) => shelfOf(s, place));
  const names = library.use((s) => s.account?.names.length ?? 0);
  const narrow = useNarrowLayout();
  const again = () => void load(place);

  if (!shelf.list) return shelf.failed ? <EmptyState icon={<CloudOffOutlinedIcon />} title={t('notReadMine')} body={t('notReadBody')} action={<Retry onClick={again} />} /> : <Waiting />;

  const { unread } = shelf.list;
  const note = shelf.failed ? t('notFresh') : unread.length ? t('notReadSome', { n: unread.length, names: unread.join(', ') }) : '';
  const nothing = !shown.files.length && !shown.folders.length;
  return (
    <>
      {note ? (
        <Alert severity="warning" sx={{ mt: 1.5, alignItems: 'center' }} action={<Button color="inherit" onClick={again} sx={{ minHeight: 44, whiteSpace: 'nowrap' }}>{t('tryAgain')}</Button>}>
          {note}
        </Alert>
      ) : null}
      {!nothing ? (
        <FileList shown={shown} folders={folders} columns={!narrow} withOwner={place.at === 'group' || names > 1} />
      ) : isFiltered(filter) ? (
        <EmptyState icon={<SearchOffOutlinedIcon />} title={t('emptySearch')} body={t('emptySearchBody')} action={<Button onClick={clearFilter}>{t('showAll')}</Button>} />
      ) : place.at === 'otherApps' ? (
        <EmptyState icon={<FolderOpenOutlinedIcon />} title={t('emptyMine')} body={t('otherAppsBody')} />
      ) : (
        <EmptyState
          icon={<FolderOpenOutlinedIcon />}
          title={t(folder ? 'emptyFolder' : place.at === 'group' ? 'emptyGroup' : 'emptyMine')}
          body={folder ? undefined : t(place.at === 'group' ? 'emptyGroupBody' : 'emptyMineBody')}
          action={
            <Button variant="contained" onClick={pickFiles}>
              {t('addFiles')}
            </Button>
          }
        />
      )}
    </>
  );
}

/** Phones and small windows: every group one is in. */
function Groups() {
  const account = library.use((s) => s.account);
  const failed = library.use((s) => s.accountFailed);
  if (!account) return failed ? <EmptyState icon={<CloudOffOutlinedIcon />} title={t('notReadGroups')} body={t('notReadBody')} action={<Retry onClick={() => void loadAccount()} />} /> : <Waiting />;
  if (!account.groups.length) return <EmptyState icon={<GroupsOutlinedIcon />} title={t('noGroups')} body={t('noGroupsBody')} />;
  return (
    <Box sx={{ pt: 1 }}>
      {account.groups.map((g) => (
        <PlaceRow key={g.id} place={{ at: 'group', id: g.id }} icon={<Initials name={g.name} square size={40} />} label={g.name} note={groupNote(g)} end={g.open ? null : <LockOutlinedIcon aria-hidden sx={{ fontSize: 18, color: 'text.secondary', mr: 1 }} />} big />
      ))}
    </Box>
  );
}

/** Escape lets go of the choice, Ctrl+A takes all, Delete asks. Never while something is typed or a window is open. */
function useKeys(shown: Shown): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const { dialog, open, selected } = view.get();
      const typing = e.target instanceof HTMLElement && !!e.target.closest('input:not([type=checkbox]), textarea, [contenteditable], [role=menu], [role=dialog]');
      if (dialog || open || typing) return;
      if (e.key === 'Escape' && selected.size) clearSelection();
      else if (e.key.toLowerCase() === 'a' && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && shown.order.length) chooseAll(shown.order);
      else if (e.key === 'Delete' && selected.size) show({ is: 'delete', files: shown.files.filter((f) => selected.has(keyOf(f))) });
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [shown]);
}

export function Frame() {
  const place = view.use((v) => v.place);
  const folder = view.use((v) => v.folder);
  const folders = library.use((s) => (place.at === 'otherApps' ? NO_FOLDERS : (shelfOf(s, place).list?.folders ?? NO_FOLDERS)));
  const narrow = useNarrowLayout();
  const shown = useShown();
  useKeys(shown);

  // Another place or folder starts at its top. (In braces: newer browsers return a promise from
  // scrollTo, and what an effect returns is called when it ends.)
  const where = `${place.at} ${place.at === 'group' ? place.id : ''} ${folder ?? ''}`;
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [where]);

  // A folder that is gone leads back up instead of to an empty page.
  const lost = !!folder && folders.length > 0 && !folders.some((f) => f.id === folder);
  useEffect(() => {
    if (lost) enter(null);
  }, [lost]);

  return (
    <Box sx={{ display: 'flex', minHeight: 'var(--qm-height)' }}>
      {narrow ? null : <Rail />}
      <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <Header shown={shown} folders={folders} />
        <Box component="main" sx={{ flex: 1, px: { xs: 0.5, sm: 1, md: 2 }, pb: 'calc(var(--qm-bar, 0px) + 24px)', maxWidth: 1240, width: '100%' }}>
          {place.at === 'groups' ? <Groups /> : <Files shown={shown} folders={folders} />}
          {narrow && theSource().madeUp ? <Typography sx={{ pt: 3, textAlign: 'center', fontSize: 13, color: 'text.secondary' }}>{t('madeUpShort')}</Typography> : null}
        </Box>
      </Box>
      <BottomBars />
      <DropZone />
      <input ref={setPickInput} type="file" multiple hidden data-testid="pick" onChange={(e) => addFiles([...(e.target.files ?? [])])} />
    </Box>
  );
}
