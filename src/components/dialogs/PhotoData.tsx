import { Box, FormControlLabel, Switch, Typography } from '@mui/material';
import { tracesOf } from '../../files/photos';
import { someNames, t } from '../../text';
import { statusText } from '../../theme/tone';

/** What photos and films tell about where they were taken, and the switch that takes it out. */
export function PhotoData({ files, clean, onClean }: { files: readonly { name: string; type: string }[]; clean: boolean; onClean: (clean: boolean) => void }) {
  const traces = (what: ReturnType<typeof tracesOf>) => files.filter((f) => tracesOf(f.name, f.type) === what);
  const photos = traces('cleaned').length;
  const kept = traces('kept').map((f) => f.name);
  if (!photos && !kept.length) return null;
  return (
    <Box>
      {photos ? <FormControlLabel control={<Switch checked={clean} onChange={(e) => onClean(e.target.checked)} />} label={t('photoData', { n: photos })} sx={{ minHeight: 44, mr: 0, '& .MuiFormControlLabel-label': { fontSize: 14.5 } }} /> : null}
      <Typography role="status" sx={{ fontSize: 13, lineHeight: 1.45, color: statusText('warning') }}>
        {[photos && !clean ? t('photoDataOff') : '', kept.length ? t('photoDataKept', { n: kept.length, names: someNames(kept) }) : ''].filter(Boolean).join(' ')}
      </Typography>
    </Box>
  );
}
