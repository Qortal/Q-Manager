import { Box, Button, Typography } from '@mui/material';
import { formatQort, formatSize } from '../../files/format';
import { keyOf, type FileEntry } from '../../files/types';
import { AT_ONCE, costOf } from '../../source/source';
import { canBeDeleted, canDelete, isMine } from '../../state/actions';
import { library } from '../../state/library';
import { busyKeys, deleteFiles, queue } from '../../state/queue';
import { clearSelection, closeDialog, view } from '../../state/view';
import { t } from '../../text';
import { statusText } from '../../theme/tone';
import { ResponsiveDialog } from '../common/ResponsiveDialog';
import { Thumb } from '../Thumb';

const SHOWN = 4;

function Part({ title, body }: { title: string; body: string }) {
  return (
    <Box>
      <Typography component="h3" sx={{ fontSize: 14, fontWeight: 650 }}>
        {title}
      </Typography>
      <Typography sx={{ fontSize: 14, lineHeight: 1.5, color: 'text.secondary' }}>{body}</Typography>
    </Box>
  );
}

/** The apps some of these were published with. */
const appsOf = (files: readonly FileEntry[]): string[] => [...new Set(files.flatMap((f) => (typeof f.from === 'object' ? [f.from.app || t('otherApp')] : [])))];

/** Says what goes, what stays and what it costs before anything happens (F13). `next` is the file to look at after it. */
export function DeleteDialog({ files, next }: { files: FileEntry[]; next: string | null }) {
  const balance = library.use((s) => s.account?.balance ?? null);
  const going = files.filter(canDelete);
  const n = going.length;
  const others = files.filter((f) => !isMine(f)).length;
  const pages = files.filter((f) => isMine(f) && !canBeDeleted(f)).length;
  const apps = appsOf(going);
  const cost = costOf(n);
  const poor = balance !== null && balance < cost;
  const approvals = Math.ceil(n / AT_ONCE);
  const onTheWay = queue.use((q) => q.items);
  const keys = busyKeys(onTheWay);
  const busy = going.filter((f) => keys.has(keyOf(f))).length;

  const run = () => {
    deleteFiles(going);
    if (view.get().open) view.set({ open: next });
    clearSelection();
    closeDialog();
  };

  return (
    <ResponsiveDialog
      open
      maxWidth="xs"
      onClose={closeDialog}
      title={t('deleteTitle', { n })}
      actions={
        <>
          <Button color="inherit" onClick={closeDialog}>
            {t('cancel')}
          </Button>
          <Button variant="contained" color="error" disabled={!n || poor || !!busy} onClick={run}>
            {t('deleteButton', { n })}
          </Button>
        </>
      }
    >
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <Box component="ul" aria-label={t('deleteTitle', { n })} sx={{ listStyle: 'none', m: 0, p: 0 }}>
          {going.slice(0, SHOWN).map((f) => (
            <Box component="li" key={keyOf(f)} sx={{ display: 'flex', alignItems: 'center', gap: 1.25, minHeight: 44 }}>
              <Box sx={{ width: 36, height: 36, borderRadius: 1, overflow: 'hidden', flexShrink: 0 }}>
                <Thumb file={f} icon={20} />
              </Box>
              <Typography noWrap sx={{ flex: 1, minWidth: 0, fontSize: 14.5, fontWeight: 600 }}>
                {f.name}
              </Typography>
              <Typography sx={{ fontSize: 13, color: 'text.secondary', flexShrink: 0 }}>{formatSize(f.size)}</Typography>
            </Box>
          ))}
          {n > SHOWN ? (
            <Typography component="li" sx={{ fontSize: 14, color: 'text.secondary', pt: 0.5 }}>
              {t('deleteAnd', { n: n - SHOWN })}
            </Typography>
          ) : null}
        </Box>
        {others ? <Typography sx={{ fontSize: 14 }}>{t('deleteNotYours', { n: others })}</Typography> : null}
        {pages ? <Typography sx={{ fontSize: 14 }}>{t('deleteNotHere', { n: pages })}</Typography> : null}
        <Part title={t('deleteGoes')} body={[t('deleteGoesBody', { n }), apps.length ? t('deleteOtherApps', { apps: apps.join(', ') }) : ''].filter(Boolean).join(' ')} />
        <Part title={t('deleteStays')} body={t('deleteStaysBody', { n })} />
        <Box>
          <Typography sx={{ fontSize: 14.5, fontWeight: 650, color: statusText('error') }}>{t('deleteForGood')}</Typography>
          <Typography sx={{ fontSize: 14, lineHeight: 1.5, color: 'text.secondary' }}>
            {[t('deleteCost', { n, qort: formatQort(cost) }), approvals > 1 ? t('approvals', { n: approvals, most: AT_ONCE }) : ''].filter(Boolean).join(' ')}
          </Typography>
          {busy || poor ? <Typography sx={{ fontSize: 14, lineHeight: 1.5, color: statusText('error') }}>{busy ? t('stillOnWay', { n: busy }) : t('notEnough', { qort: formatQort(balance ?? 0) })}</Typography> : null}
        </Box>
      </Box>
    </ResponsiveDialog>
  );
}
