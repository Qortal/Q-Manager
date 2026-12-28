import { Box, CircularProgress, Typography } from '@mui/material';
import { t } from '../../text';

/**
 * A centred spinner for a whole page or panel. The spinner's role is dropped: GO hides any
 * modal holding a role=progressbar while it publishes, and the text says it all.
 */
export function PageLoader({ label = t('loading') }: { label?: string }) {
  return (
    <Box
      role="status"
      aria-live="polite"
      sx={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 2,
        minHeight: 'min(320px, 60vh)',
        width: '100%',
        p: 3,
        color: 'text.secondary',
      }}
    >
      <CircularProgress size={36} aria-hidden role="presentation" />
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
        {label}
      </Typography>
    </Box>
  );
}
