import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { Alert, Box, Button, IconButton, Skeleton, Typography } from '@mui/material';
import AccountCircleOutlinedIcon from '@mui/icons-material/AccountCircleOutlined';
import BadgeOutlinedIcon from '@mui/icons-material/BadgeOutlined';
import CloseIcon from '@mui/icons-material/Close';
import CloudOffOutlinedIcon from '@mui/icons-material/CloudOffOutlined';
import FolderOpenOutlinedIcon from '@mui/icons-material/FolderOpenOutlined';
import GroupsOutlinedIcon from '@mui/icons-material/GroupsOutlined';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import SearchOffOutlinedIcon from '@mui/icons-material/SearchOffOutlined';
import { formatQort } from '../files/format';
import { isFiltered } from '../files/order';
import { keyOf, type Folder, type Note } from '../files/types';
import { useNarrowLayout } from '../hub/frame';
import { theSource } from '../source/current';
import { costOf } from '../source/source';
import { canDelete, saveToQdn } from '../state/actions';
import { canAddTo, library, load, loadAccount, shelfOf, type Shelf } from '../state/library';
import { queue } from '../state/queue';
import { remember, wasSeen } from '../state/seen';
import { useShown, type Shown } from '../state/shown';
import { chooseAll, clearFilter, clearSelection, enter, show, view } from '../state/view';
import { listed, sentences, t, type TextKey } from '../text';
import { EmptyState } from './common/EmptyState';
import { BottomBars } from './BottomBars';
import { DropZone } from './DropZone';
import { FileList } from './FileList';
import { Header, PAGE_WIDTH } from './Header';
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

const NOTE_TEXT: Record<Note, TextKey> = { someFiles: 'noteSomeFiles', savedFolders: 'noteSavedFolders', noFolders: 'noteNoFolders', onlyHere: 'noteOnlyHere' };

/** Said until it is closed, and then never again on this device. */
function Hint({ note, action }: { note: Note; action?: ReactNode }) {
  const [hidden, setHidden] = useState(() => wasSeen(note));
  if (hidden) return null;
  return (
    <Alert
      severity="info"
      sx={{ mt: 1.5, alignItems: 'center', '& .MuiAlert-message': { flex: 1 } }}
      action={
        <IconButton
          color="inherit"
          aria-label={t('close')}
          onClick={() => {
            remember(note);
            setHidden(true);
          }}
          sx={{ width: 44, height: 44 }}
        >
          <CloseIcon fontSize="small" />
        </IconButton>
      }
    >
      {t(NOTE_TEXT[note])}
      {action}
    </Alert>
  );
}

/** Folders of 0.2.7 that lie on no other device: one tap brings them to QDN. They also go along with the next file. */
function OldFolders() {
  const saving = library.use((s) => s.saving);
  const sending = queue.use((q) => q.running);
  return (
    <Hint
      note="onlyHere"
      action={
        <Box sx={{ mt: 0.5 }}>
          <Button variant="outlined" color="inherit" disabled={saving || sending} onClick={() => void saveToQdn(true)} sx={{ minHeight: 44 }}>
            {t('saveList', { qort: formatQort(costOf(1)) })}
          </Button>
        </Box>
      }
    />
  );
}

/** What is missing in the list below. What can be read again has a button for it, the rest is said once. */
function Notes({ shelf, again }: { shelf: Shelf; again: () => void }) {
  const { unread = [], notes = [] } = shelf.list ?? {};
  const said = (['someFiles', 'savedFolders'] as const).filter((n) => notes.includes(n)).map((n) => t(NOTE_TEXT[n]));
  const missing = sentences([shelf.failed ? t('notFresh') : '', unread.length ? t('notReadSome', { n: unread.length, names: listed(unread) }) : '', ...said]);
  return (
    <>
      {missing.length ? (
        <Alert severity="warning" sx={{ mt: 1.5, alignItems: 'center' }} action={<Button color="inherit" onClick={again} sx={{ minHeight: 44, whiteSpace: 'nowrap' }}>{t('tryAgain')}</Button>}>
          {missing}
        </Alert>
      ) : null}
      {notes.includes('noFolders') ? <Hint note="noFolders" /> : null}
      {notes.includes('onlyHere') ? <OldFolders /> : null}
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
    if (shelf.failed === 'signIn') return <EmptyState icon={<AccountCircleOutlinedIcon />} title={t('signIn')} body={t('signInBody')} action={<Button variant="contained" onClick={again}>{t('askAgain')}</Button>} />;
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
          icon={<FolderOpenOutlinedIcon />}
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
  if (failed === 'signIn' && !account) return <EmptyState icon={<AccountCircleOutlinedIcon />} title={t('signIn')} body={t('signInBody')} action={<Button variant="contained" onClick={again}>{t('askAgain')}</Button>} />;
  if (account ? !account.groups : failed) return <EmptyState icon={<CloudOffOutlinedIcon />} title={t('notReadGroups')} body={t('notReadBody')} action={<Retry onClick={again} />} />;
  if (!account?.groups) return <Waiting />;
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
