import { useState } from 'react';
import { Alert, Box, Button, Typography } from '@mui/material';
import { formatQort, formatSize } from '../../files/format';
import { keyOf, type FileEntry } from '../../files/types';
import { costOf, reasonOf, type Reason } from '../../source/source';
import { isMine } from '../../state/actions';
import { deleteFiles } from '../../state/library';
import { REASON_TEXT } from '../../state/reasons';
import { toast } from '../../state/toasts';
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

/** Says what goes, what stays and what it costs before anything happens (F13). `next` is the file to look at after it. */
export function DeleteDialog({ files, next }: { files: FileEntry[]; next: string | null }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<Reason | null>(null);
  const mine = files.filter(isMine);
  const others = files.length - mine.length;
  const names = [...new Set(mine.map((f) => f.owner))];
  const n = mine.length;

  const run = async () => {
    setBusy(true);
    setFailed(null);
    try {
      await deleteFiles(mine);
      if (view.get().open) view.set({ open: next });
      clearSelection();
      closeDialog();
      toast(t('deleted', { n }), { kind: 'success' });
    } catch (e) {
      setFailed(reasonOf(e));
      setBusy(false);
    }
  };

  return (
    <ResponsiveDialog
      open
      busy={busy}
      maxWidth="xs"
      onClose={closeDialog}
      title={t('deleteTitle', { n })}
      actions={
        <>
          <Button color="inherit" disabled={busy} onClick={closeDialog}>
            {t('cancel')}
          </Button>
          <Button variant="contained" color="error" disabled={busy || !n} onClick={() => void run()}>
            {busy ? t('deleteRunning') : t('deleteButton', { n })}
          </Button>
        </>
      }
    >
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <Box component="ul" aria-label={t('deleteTitle', { n })} sx={{ listStyle: 'none', m: 0, p: 0 }}>
          {mine.slice(0, SHOWN).map((f) => (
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
        <Part title={t('deleteGoes')} body={t('deleteGoesBody', { n })} />
        <Part title={t('deleteStays')} body={t('deleteStaysBody', { n })} />
        <Box>
          <Typography sx={{ fontSize: 14.5, fontWeight: 650, color: statusText('error') }}>{t('deleteForGood')}</Typography>
          <Typography sx={{ fontSize: 14, lineHeight: 1.5, color: 'text.secondary' }}>
            {[t('deleteCost', { n, qort: formatQort(costOf(n)) }), names.length > 1 ? t('deleteTwoNames', { names: names.join(', ') }) : ''].filter(Boolean).join(' ')}
          </Typography>
        </Box>
        {failed ? <Alert severity="error">{t('deleteFailed', { reason: t(REASON_TEXT[failed]) })}</Alert> : null}
      </Box>
    </ResponsiveDialog>
  );
}
