import type { ReactNode } from 'react';
import { Box, Button, ButtonBase, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import AppsOutlinedIcon from '@mui/icons-material/AppsOutlined';
import FolderSharedOutlinedIcon from '@mui/icons-material/FolderSharedOutlined';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import type { Group } from '../files/types';
import { theSource } from '../source/current';
import { canWrite } from '../state/actions';
import { library, loadAccount, samePlace, type Place } from '../state/library';
import { REASON_TEXT } from '../state/reasons';
import { go, view } from '../state/view';
import { t } from '../text';
import { Initials } from './Badge';
import { pickFiles } from './pick';

export const RAIL_WIDTH = 248;

/** One place to go to: at the side on a wide screen, in the list of places elsewhere. */
export function PlaceRow({ place, icon, label, note, end, onPick, big = false }: { place: Place; icon: ReactNode; label: string; note?: string; end?: ReactNode; onPick?: () => void; /** a page of its own, not a menu */ big?: boolean }) {
  const here = view.use((v) => samePlace(v.place, place));
  return (
    <ButtonBase
      aria-current={here ? 'page' : undefined}
      onClick={() => {
        go(place);
        onPick?.();
      }}
      sx={{
        width: '100%',
        minHeight: big ? 64 : 44,
        px: 1.25,
        py: 0.5,
        gap: big ? 1.75 : 1.25,
        justifyContent: 'flex-start',
        textAlign: 'start',
        borderRadius: 1.5,
        color: here ? 'primary.main' : 'text.primary',
        bgcolor: here ? 'action.selected' : 'transparent',
        '&:hover': { bgcolor: here ? 'action.selected' : 'action.hover' },
      }}
    >
      <Box aria-hidden sx={{ width: big ? 40 : 28, height: big ? 40 : 28, display: 'grid', placeItems: 'center', flexShrink: 0, color: here ? 'primary.main' : 'text.secondary' }}>
        {icon}
      </Box>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography noWrap sx={{ fontSize: big ? 15.5 : 14.5, fontWeight: here || big ? 650 : 500, lineHeight: 1.35 }}>
          {label}
        </Typography>
        {note ? (
          <Typography noWrap sx={{ fontSize: 13, color: 'text.secondary', lineHeight: 1.35 }}>
            {note}
          </Typography>
        ) : null}
      </Box>
      {end}
    </ButtonBase>
  );
}

export const groupNote = (group: Group): string => [t(group.open ? 'openGroup' : 'privateGroup'), t('members', { n: group.members })].join(' · ');

const NO_GROUPS: Group[] = [];

export function PlaceList({ notes = false, onPick }: { notes?: boolean; onPick?: () => void }) {
  const account = library.use((s) => s.account);
  const failed = library.use((s) => s.accountFailed);
  const groups = account?.groups ?? NO_GROUPS;
  const place = view.use((v) => v.place);
  // No groups and unknown groups look the same, so the second is said. Whose account it is, the page itself asks, but for a group it doesn't.
  const missing = account ? (account.groups ? '' : t('notReadGroups')) : !failed ? '' : failed !== 'signIn' ? t('notReadGroups') : place.at === 'group' ? t(REASON_TEXT[failed]) : '';
  return (
    <>
      <PlaceRow place={{ at: 'mine' }} icon={<FolderSharedOutlinedIcon />} label={t('myFiles')} onPick={onPick} />
      <PlaceRow place={{ at: 'otherApps' }} icon={<AppsOutlinedIcon />} label={t('otherApps')} onPick={onPick} />
      {groups.length ? (
        <Typography component="h2" sx={{ px: 1.25, pt: 2, pb: 0.5, fontSize: 13, fontWeight: 600, color: 'text.secondary' }}>
          {t('yourGroups')}
        </Typography>
      ) : null}
      {groups.map((g) => (
        <PlaceRow
          key={g.id}
          place={{ at: 'group', id: g.id }}
          icon={<Initials name={g.name} square />}
          label={g.name}
          note={notes ? groupNote(g) : undefined}
          end={g.open || notes ? null : <LockOutlinedIcon titleAccess={t('privateGroup')} sx={{ fontSize: 15, color: 'text.secondary', flexShrink: 0 }} />}
          onPick={onPick}
        />
      ))}
      {missing ? (
        <Box role="status" sx={{ px: 1.25, pt: 2 }}>
          <Typography sx={{ fontSize: 13, lineHeight: 1.45, color: 'text.secondary' }}>{missing}</Typography>
          <Button size="small" onClick={() => void loadAccount()} sx={{ minHeight: 44, mx: -1 }}>
            {t('tryAgain')}
          </Button>
        </Box>
      ) : null}
    </>
  );
}

/** What kind of version this is, as long as it isn't the whole app. null: there is nothing to say. */
export function sourceNote(): { title: string; body: string; short: string } | null {
  if (theSource().madeUp) return { title: t('madeUp'), body: t('madeUpBody'), short: t('madeUpShort') };
  return canWrite() ? null : { title: t('onlyLooks'), body: t('onlyLooksBody'), short: t('onlyLooksBody') };
}

export function Rail() {
  const note = sourceNote();
  return (
    <Box
      component="nav"
      aria-label={t('places')}
      sx={{ width: RAIL_WIDTH, flexShrink: 0, position: 'sticky', top: 0, height: 'var(--qm-height)', display: 'flex', flexDirection: 'column', bgcolor: 'background.surface', borderInlineEnd: 1, borderColor: 'divider' }}
    >
      <Typography component="p" sx={{ px: 2.25, pt: 2, pb: 1.5, fontSize: 17, fontWeight: 700, letterSpacing: '-0.01em' }}>
        {t('appName')}
      </Typography>
      {canWrite() ? (
        <Box sx={{ px: 1.5, pb: 1.5 }}>
          <Button variant="contained" fullWidth startIcon={<AddIcon />} onClick={pickFiles} sx={{ minHeight: 44 }}>
            {t('addFiles')}
          </Button>
        </Box>
      ) : null}
      <Box sx={{ flex: 1, minHeight: 0, overflowY: 'auto', px: 1, pb: 1 }}>
        <PlaceList />
      </Box>
      {note ? (
        <Box sx={{ m: 1.5, p: 1.5, borderRadius: 1.5, bgcolor: 'action.hover' }}>
          <Typography sx={{ fontSize: 13, fontWeight: 650 }}>{note.title}</Typography>
          <Typography sx={{ fontSize: 13, lineHeight: 1.45, color: 'text.secondary' }}>{note.body}</Typography>
        </Box>
      ) : null}
    </Box>
  );
}
