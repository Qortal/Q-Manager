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
import { costOf, reasonOf } from '../source/source';
import { useHeightVar, useNarrowLayout, usePhoneLayout } from '../hub/frame';
import { canWrite } from '../state/actions';
import { library, saveLists } from '../state/library';
import { queue } from '../state/queue';
import { REASON_TEXT } from '../state/reasons';
import { toast } from '../state/toasts';
import { go, show, view } from '../state/view';
import { t } from '../text';
import { ActionMenu } from './common/ActionMenu';
import { pickFiles } from './pick';
import { QueueCard } from './QueueCard';
import { RAIL_WIDTH } from './Rail';

/** Names and folders that are only on this device so far. All in one list go with one payment, or with the next file. */
function ChangesBar() {
  const lists = Object.values(library.use((s) => s.changes));
  const sending = queue.use((q) => q.running);
  const saving = library.use((s) => s.saving);
  const phone = usePhoneLayout();
  if (!lists.length || sending) return null;
  const save = async () => {
    try {
      await saveLists();
      toast(t('listSaved'), { kind: 'success' });
    } catch (e) {
      toast(t(REASON_TEXT[reasonOf(e)]), { kind: 'error' });
    }
  };
  return (
    <Box role="status" sx={{ display: 'flex', alignItems: 'center', gap: 1.5, px: { xs: 1.5, md: 3 }, py: 1, bgcolor: 'background.elevated', borderTop: 1, borderColor: 'divider' }}>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography sx={{ fontSize: 14, fontWeight: 600, lineHeight: 1.35 }}>{t('changes', { n: lists.reduce((sum, l) => sum + l.count, 0) })}</Typography>
        {phone ? null : <Typography sx={{ fontSize: 13, color: 'text.secondary', lineHeight: 1.35 }}>{t('changesBody')}</Typography>}
      </Box>
      <Button variant="contained" disabled={saving} onClick={() => void save()} sx={{ minHeight: 44, flexShrink: 0, maxWidth: '50%' }}>
        {t('saveList', { qort: formatQort(costOf(lists.length)) })}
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

/** Phones: the two places, and the round button between them for everything new. */
function TabBar() {
  const at = view.use((v) => v.place.at);
  const [adding, setAdding] = useState<HTMLElement | null>(null);
  const groups = at === 'group' || at === 'groups';
  return (
    <Box component="nav" aria-label={t('places')} sx={{ display: 'flex', alignItems: 'center', bgcolor: 'background.paper', borderTop: 1, borderColor: 'divider', px: 1, pb: 'env(safe-area-inset-bottom, 0px)' }}>
      <Tab on={!groups} label={t('myFiles')} icon={groups ? <FolderSharedOutlinedIcon /> : <FolderSharedIcon />} onClick={() => go({ at: 'mine' })} />
      {canWrite() ? (
        <Fab color="primary" aria-label={t('addFiles')} aria-haspopup={at === 'mine' || at === 'group' ? 'menu' : undefined} onClick={(e) => (at === 'mine' || at === 'group' ? setAdding(e.currentTarget) : pickFiles())} sx={{ width: 52, height: 52, mx: 1, flexShrink: 0, boxShadow: 2, bgcolor: '#84AFF0', color: '#0A121E', '&:hover': { bgcolor: '#98BFF6' } }}>
          <AddIcon />
        </Fab>
      ) : null}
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
