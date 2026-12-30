import { Box, Typography } from '@mui/material';
import { formatDate } from '../../files/format';
import { VERSIONS } from '../../news';
import { closeDialog } from '../../state/view';
import { t } from '../../text';
import { ResponsiveDialog } from '../common/ResponsiveDialog';

/** What each version brought. The first one is the version that is running. */
export function NewsDialog() {
  return (
    <ResponsiveDialog open onClose={closeDialog} title={t('whatsNew')}>
      {VERSIONS.map(({ version, day, text }) => (
        <Box component="section" key={version} sx={{ '& + &': { mt: 3 } }}>
          <Typography component="h3" sx={{ fontSize: 16, fontWeight: 650, lineHeight: 1.35 }}>
            {t('version', { version })}
          </Typography>
          <Typography sx={{ fontSize: 13, lineHeight: 1.45, color: 'text.secondary' }}>{formatDate(day)}</Typography>
          <Box component="ul" sx={{ m: 0, mt: 1, pl: 2.5, fontSize: 14.5, lineHeight: 1.5, '& > li + li': { mt: 0.75 } }}>
            {t(text)
              .split('\n')
              .map((point) => (
                <li key={point}>{point}</li>
              ))}
          </Box>
        </Box>
      ))}
    </ResponsiveDialog>
  );
}
