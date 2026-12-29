import { Box, Typography } from '@mui/material';
import { formatQort } from '../../files/format';
import { library } from '../../state/library';
import { t } from '../../text';
import { statusText } from '../../theme/tone';

/** What it costs and what for, and why nothing can be published, when it isn't about the files. */
export function Price({ cost, says, why }: { cost: number; says: readonly string[]; why: string }) {
  const balance = library.use((s) => s.account?.balance ?? null);
  return (
    <Box role="status" sx={{ flex: '1 1 180px', minWidth: 0, textAlign: 'start' }}>
      <Typography sx={{ fontSize: 15, fontWeight: 650, lineHeight: 1.35 }}>{t('cost', { qort: formatQort(cost) })}</Typography>
      <Typography sx={{ fontSize: 13, lineHeight: 1.4, color: 'text.secondary' }}>{[...says, why || balance === null ? '' : t('balance', { qort: formatQort(balance) })].filter(Boolean).join(' ')}</Typography>
      {why ? <Typography sx={{ fontSize: 13, lineHeight: 1.4, color: statusText('error') }}>{why}</Typography> : null}
    </Box>
  );
}
