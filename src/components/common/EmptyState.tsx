import type { ReactNode } from 'react';
import { Box, Typography } from '@mui/material';

export interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  body?: string;
  /** the next step, e.g. a "Publish files" button */
  action?: ReactNode;
}

/** What this place is and what to do next, instead of a blank list. */
export function EmptyState({ icon, title, body, action }: EmptyStateProps) {
  return (
    <Box
      role="status"
      sx={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        textAlign: 'center',
        gap: 1,
        px: 2,
        py: 5,
        color: 'text.secondary',
      }}
    >
      <Box aria-hidden sx={{ color: 'text.secondary', lineHeight: 0, '& svg': { fontSize: 48 } }}>
        {icon}
      </Box>
      <Typography component="h2" sx={{ fontWeight: 700, fontSize: 17, color: 'text.primary' }}>
        {title}
      </Typography>
      {body ? (
        <Typography variant="body2" sx={{ maxWidth: 420 }}>
          {body}
        </Typography>
      ) : null}
      {action ? <Box sx={{ mt: 1, '& .MuiButton-root': { minHeight: 44 } }}>{action}</Box> : null}
    </Box>
  );
}
