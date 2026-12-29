import type { ReactNode } from 'react';
import { Box, Button, Typography } from '@mui/material';
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined';
import { t } from '../text';

/**
 * A preview that couldn't be drawn (an unplayable video, a damaged PDF): what happened in plain
 * words, Retry when it might help, and Save, never a blank area.
 */
export function ViewMessage({
  title,
  body,
  onRetry,
  onSave,
  action,
  icon,
  error = true,
}: {
  title: string;
  body?: string;
  onRetry?: () => void;
  onSave?: () => void;
  /** another button */
  action?: ReactNode;
  icon?: ReactNode;
  /** role=alert (a failure) or role=status (a notice) */
  error?: boolean;
}) {
  return (
    <Box
      role={error ? 'alert' : 'status'}
      sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 1, px: 2, py: 5, m: 'auto', maxWidth: 480 }}
    >
      {icon ? <Box aria-hidden sx={{ color: 'text.secondary', lineHeight: 0, '& svg': { fontSize: 44 } }}>{icon}</Box> : null}
      <Typography component="h2" sx={{ fontWeight: 700, fontSize: 17 }}>
        {title}
      </Typography>
      {body ? (
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>
          {body}
        </Typography>
      ) : null}
      {onRetry || onSave || action ? (
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', justifyContent: 'center', mt: 1, '& .MuiButton-root': { minHeight: 44 } }}>
          {onRetry ? (
            <Button variant="contained" onClick={onRetry}>
              {t('tryAgain')}
            </Button>
          ) : null}
          {onSave ? (
            <Button variant={onRetry ? 'outlined' : 'contained'} startIcon={<DownloadOutlinedIcon />} onClick={onSave}>
              {t('save')}
            </Button>
          ) : null}
          {action}
        </Box>
      ) : null}
    </Box>
  );
}
