import { useEffect, useLayoutEffect, useState } from 'react';
import { Alert, Box, Button, IconButton, Skeleton, Typography } from '@mui/material';
import BadgeOutlinedIcon from '@mui/icons-material/BadgeOutlined';
import CloseIcon from '@mui/icons-material/Close';
import CloudOffOutlinedIcon from '@mui/icons-material/CloudOffOutlined';
import FolderOpenOutlinedIcon from '@mui/icons-material/FolderOpenOutlined';
import GroupsOutlinedIcon from '@mui/icons-material/GroupsOutlined';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import SearchOffOutlinedIcon from '@mui/icons-material/SearchOffOutlined';
import { isFiltered } from '../files/order';
import { keyOf, type Folder, type Note } from '../files/types';
import { useNarrowLayout, useSmallTiles } from '../hub/frame';
import { theSource } from '../source/current';
import { canDelete } from '../state/actions';
import { canAddTo, library, load, loadAccount, shelfOf, type Shelf } from '../state/library';
import { remember, wasSeen } from '../state/seen';
import { useShown, type Shown } from '../state/shown';
import { chooseAll, clearFilter, clearSelection, enter, show, view } from '../state/view';
import { listed, sentences, t } from '../text';
import { EmptyState } from './common/EmptyState';
import { BottomBars } from './BottomBars';
import { DropZone } from './DropZone';
import { FILE_TILES, FileList } from './FileList';
import { Header, PAGE_WIDTH } from './Header';
import { Initials } from './Badge';
import { Logo } from './Logo';
import { addFiles, pickFiles, setPickInput } from './pick';
import { groupNote, PlaceRow, Rail } from './Rail';

const NO_FOLDERS: Folder[] = [];

/** The shape of what is on its way, so nothing jumps when it comes. */
function Waiting({ rows = false }: { rows?: boolean }) {
  const inTiles = view.use((v) => v.layout === 'tiles') && !rows;
  const small = useSmallTiles();
  if (inTiles)
    return (
      <Box role="status" sx={{ pt: 5.25 }}>
        <span className="sr-only">{t('loading')}</span>
        <Box aria-hidden sx={FILE_TILES}>
          {Array.from({ length: 8 }, (_, i) => (
            <Box key={i} sx={{ borderRadius: 2, border: 1, borderColor: 'divider', overflow: 'hidden' }}>
              <Skeleton variant="rectangular" sx={{ aspectRatio: '4 / 3', height: 'auto' }} />
              <Box sx={small ? { height: 47, px: 1, py: 0.5 } : { height: 56, px: 1.25, py: 1 }}>
                <Skeleton width={`${72 - ((i * 13) % 30)}%`} height={20} />
                <Skeleton width={`${48 - ((i * 7) % 14)}%`} height={16} />
              </Box>
            </Box>
          ))}
        </Box>
      </Box>
    );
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

/** Said until it is closed, and then never again on this device for this account. */
function Hint({ note, says }: { note: Note; says: string }) {
  const what = `${note} ${library.use((s) => s.address)}`;
  const [closed, setClosed] = useState('');
  if (closed === what || wasSeen(what)) return null;
  return (
    <Alert
      severity="info"
      sx={{ mt: 1.5, alignItems: 'center', '& .MuiAlert-message': { flex: 1 } }}
      action={
        <IconButton
          color="inherit"
          aria-label={t('close')}
          onClick={() => {
            remember(what);
            setClosed(what);
          }}
          sx={{ width: 44, height: 44 }}
        >
          <CloseIcon fontSize="small" />
        </IconButton>
      }
    >
      {says}
    </Alert>
  );
}

/** What is missing in the list below. What can be read again has a button for it, the rest is said once. */
function Notes({ shelf, again }: { shelf: Shelf; again: () => void }) {
  const { unread = [], notes = [] } = shelf.list ?? {};
  const missing = sentences([
    shelf.failed ? t('notFresh') : '',
    unread.length ? t('notReadSome', { n: unread.length, names: listed(unread) }) : '',
    notes.includes('someFiles') ? t('noteSomeFiles') : '',
    notes.includes('savedFolders') ? t('noteSavedFolders') : '',
  ]);
  return (
    <>
      {missing.length ? (
        <Alert severity="warning" sx={{ mt: 1.5, alignItems: 'center' }} action={<Button color="inherit" onClick={again} sx={{ minHeight: 44, whiteSpace: 'nowrap' }}>{t('tryAgain')}</Button>}>
          {missing}
        </Alert>
      ) : null}
      {notes.includes('smallFiles') ? <Hint note="smallFiles" says={t('noteSmallFiles')} /> : null}
      {notes.includes('noFolders') ? <Hint note="noFolders" says={t('noteNoFolders')} /> : null}
    </>
  );
}

function Files({ shown, folders }: { shown: Shown; folders: readonly Folder[] }) {
  const { place, folder, filter } = view.use((v) => v);
  const shelf = library.use((s) => shelfOf(s, place));
  const account = library.use((s) => s.account);
  const adding = library.use((s) => canAddTo(s, place));
  const narrow = useNarrowLayout();
  const again = () => {
    if (!library.get().account) void loadAccount();
    void load(place);
  };

  if (!shelf.list) {
    if (!shelf.failed) return <Waiting />;
    if (shelf.failed === 'signIn') return <EmptyState icon={<Logo size={64} />} title={t('signIn')} body={t('signInBody')} action={<Button variant="contained" onClick={again}>{t('askAgain')}</Button>} />;
    return <EmptyState icon={<CloudOffOutlinedIcon />} title={t(place.at === 'group' ? 'notReadGroup' : 'notReadMine')} body={t('notReadBody')} action={<Retry onClick={again} />} />;
  }

  const nothing = !shown.files.length && !shown.folders.length;
  // More may still come: "no files yet" is only said when that is sure.
  if (nothing && shelf.reading && !isFiltered(filter)) return <Waiting />;
  return (
    <>
      <Notes shelf={shelf} again={again} />
      {!nothing ? (
        <FileList shown={shown} folders={folders} columns={!narrow} withOwner={place.at === 'group' || (account?.names.length ?? 0) > 1 || shown.owners.length > 1} />
      ) : isFiltered(filter) ? (
        <EmptyState icon={<SearchOffOutlinedIcon />} title={t('emptySearch')} body={t('emptySearchBody')} action={<Button onClick={clearFilter}>{t('showAll')}</Button>} />
      ) : place.at !== 'group' && account?.names.length === 0 ? (
        <EmptyState icon={<BadgeOutlinedIcon />} title={t('noNameTitle')} body={t('noNameBody')} action={<Button onClick={again}>{t('tryAgain')}</Button>} />
      ) : place.at === 'otherApps' ? (
        <EmptyState icon={<FolderOpenOutlinedIcon />} title={t('emptyMine')} body={t('otherAppsBody')} />
      ) : (
        <EmptyState
          icon={folder || place.at === 'group' ? <FolderOpenOutlinedIcon /> : <Logo size={64} />}
          title={t(folder ? 'emptyFolder' : place.at === 'group' ? 'emptyGroup' : 'emptyMine')}
          body={folder ? undefined : t(place.at === 'group' ? 'emptyGroupBody' : 'emptyMineBody')}
          action={
            adding ? (
              <Button variant="contained" onClick={pickFiles}>
                {t('addFiles')}
              </Button>
            ) : undefined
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
  const again = () => void loadAccount();
  if (failed === 'signIn' && !account) return <EmptyState icon={<Logo size={64} />} title={t('signIn')} body={t('signInBody')} action={<Button variant="contained" onClick={again}>{t('askAgain')}</Button>} />;
  if (account ? !account.groups : failed) return <EmptyState icon={<CloudOffOutlinedIcon />} title={t('notReadGroups')} body={t('notReadBody')} action={<Retry onClick={again} />} />;
  if (!account?.groups) return <Waiting rows />;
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
      const chosen = shown.files.filter((f) => selected.has(keyOf(f)));
      const typing = e.target instanceof HTMLElement && !!e.target.closest('input:not([type=checkbox]), textarea, [contenteditable], [role=menu], [role=dialog]');
      if (dialog || open || typing) return;
      if (e.key === 'Escape' && selected.size) clearSelection();
      else if (e.key.toLowerCase() === 'a' && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && shown.order.length) chooseAll(shown.order);
      else if (e.key === 'Delete' && chosen.some(canDelete)) show({ is: 'delete', files: chosen });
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

  // Another place or folder starts at its top, and so does what was found, or another order. (In
  // braces: newer browsers return a promise from scrollTo, and what an effect returns is called when it ends.)
  const begins = view.use(({ place: at, folder: inside, filter, sort, layout }) => JSON.stringify([at, inside, filter, sort, layout]));
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [begins]);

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
        <Box component="main" sx={{ flex: 1, px: { xs: 0.5, sm: 1, md: 2 }, pb: 'calc(var(--qm-bar, 0px) + 24px)', maxWidth: PAGE_WIDTH, width: '100%' }}>
          {place.at === 'groups' ? <Groups /> : <Files shown={shown} folders={folders} />}
          {narrow && theSource().madeUp ? <Typography sx={{ pt: 3, px: 2, textAlign: 'center', fontSize: 13, color: 'text.secondary' }}>{t('madeUpShort')}</Typography> : null}
        </Box>
      </Box>
      <BottomBars />
      <DropZone />
      <input ref={setPickInput} type="file" multiple hidden data-testid="pick" onChange={(e) => void addFiles([...(e.target.files ?? [])])} />
    </Box>
  );
}
