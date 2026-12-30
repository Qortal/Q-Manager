import { useState, type ReactNode } from 'react';
import { Box, Button, ButtonBase, Fab, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import CreateNewFolderOutlinedIcon from '@mui/icons-material/CreateNewFolderOutlined';
import FolderSharedIcon from '@mui/icons-material/FolderShared';
import FolderSharedOutlinedIcon from '@mui/icons-material/FolderSharedOutlined';
import GroupsIcon from '@mui/icons-material/Groups';
import GroupsOutlinedIcon from '@mui/icons-material/GroupsOutlined';
import NoteAddOutlinedIcon from '@mui/icons-material/NoteAddOutlined';
import { formatQort } from '../files/format';
import { inGo } from '../hub/go';
import { useHeightVar, useNarrowLayout, usePhoneLayout } from '../hub/frame';
import { costOf } from '../source/source';
import { saveToQdn } from '../state/actions';
import { canMakeFolder, countChanges, countLists, library, listsToSave } from '../state/library';
import { queue } from '../state/queue';
import { go, show, view } from '../state/view';
import { t } from '../text';
import { ActionMenu } from './common/ActionMenu';
import { pickFiles } from './pick';
import { QueueCard } from './QueueCard';
import { RAIL_WIDTH } from './Rail';

/** Names and folders that are only on this device so far, also those of an earlier Q-Manager. All in one list go with one payment, or with the next file. */
function ChangesBar() {
  const n = library.use((s) => countChanges(s.changes));
  const lists = library.use((s) => countLists(listsToSave(s), false, s));
  const sending = queue.use((q) => q.running);
  const saving = library.use((s) => s.saving);
  const phone = usePhoneLayout();
  if (!lists || sending) return null;
  return (
    <Box role="status" sx={{ display: 'flex', alignItems: 'center', gap: 1.5, px: { xs: 1.5, md: 3 }, py: 1, bgcolor: 'background.elevated', borderTop: 1, borderColor: 'divider' }}>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography sx={{ fontSize: 14, fontWeight: 600, lineHeight: 1.35 }}>{n ? t('changes', { n }) : t('changesOld')}</Typography>
        {phone ? null : <Typography sx={{ fontSize: 13, color: 'text.secondary', lineHeight: 1.35 }}>{t('changesBody')}</Typography>}
      </Box>
      <Button variant="contained" disabled={saving} onClick={() => void saveToQdn()} sx={{ minHeight: 44, flexShrink: 0, maxWidth: '50%' }}>
        {t('saveList', { qort: formatQort(costOf(lists)) })}
      </Button>
    </Box>
  );
}

function Tab({ on, label, icon, onClick }: { on: boolean; label: string; icon: ReactNode; onClick: () => void }) {
  return (
    <ButtonBase aria-current={on ? 'page' : undefined} onClick={onClick} sx={{ flex: 1, minHeight: 56, flexDirection: 'column', gap: 0.25, color: on ? 'primary.main' : 'text.secondary' }}>
      {icon}
      <Typography component="span" sx={{ fontSize: 12.5, fontWeight: on ? 650 : 500, lineHeight: 1.2 }}>
        {label}
      </Typography>
    </ButtonBase>
  );
}

/** GO lets its own bar begin with a shade over the lowest 13 pixels of the app. */
const below = (): string => (inGo() ? '12px' : 'env(safe-area-inset-bottom, 0px)');

/** Phones: the two places, and the round button between them for everything new. */
function TabBar() {
  const place = view.use((v) => v.place);
  const folders = library.use((s) => canMakeFolder(s, place));
  const [adding, setAdding] = useState<HTMLElement | null>(null);
  const groups = place.at === 'group' || place.at === 'groups';
  return (
    <Box component="nav" aria-label={t('places')} sx={{ display: 'flex', alignItems: 'center', bgcolor: 'background.paper', borderTop: 1, borderColor: 'divider', px: 1, pb: below() }}>
      <Tab on={!groups} label={t('myFiles')} icon={groups ? <FolderSharedOutlinedIcon /> : <FolderSharedIcon />} onClick={() => go({ at: 'mine' })} />
      <Fab color="primary" aria-label={t('addFiles')} aria-haspopup={folders ? 'menu' : undefined} onClick={(e) => (folders ? setAdding(e.currentTarget) : pickFiles())} sx={{ width: 52, height: 52, mx: 1, flexShrink: 0, boxShadow: 2, bgcolor: '#84AFF0', color: '#0A121E', '&:hover': { bgcolor: '#98BFF6' } }}>
        <AddIcon />
      </Fab>
      <Tab on={groups} label={t('groups')} icon={groups ? <GroupsIcon /> : <GroupsOutlinedIcon />} onClick={() => go({ at: 'groups' })} />
      <ActionMenu
        anchorEl={adding}
        open={!!adding}
        onClose={() => setAdding(null)}
        items={[
          { key: 'files', label: t('addFiles'), icon: <NoteAddOutlinedIcon />, onClick: pickFiles },
          { key: 'folder', label: t('newFolder'), icon: <CreateNewFolderOutlinedIcon />, onClick: () => show({ is: 'newFolder' }) },
        ]}
      />
    </Box>
  );
}

/** Everything that lies at the bottom, one above the other, so nothing covers anything. */
export function BottomBars() {
  const phone = usePhoneLayout();
  const narrow = useNarrowLayout();
  const height = useHeightVar('--qm-bar');
  return (
    <Box ref={height} sx={{ position: 'fixed', zIndex: 'appBar', bottom: 0, right: 0, left: narrow ? 0 : RAIL_WIDTH, display: 'flex', flexDirection: 'column', pointerEvents: 'none', '& > *': { pointerEvents: 'auto' } }}>
      <QueueCard />
      <ChangesBar />
      {phone ? <TabBar /> : null}
    </Box>
  );
}
