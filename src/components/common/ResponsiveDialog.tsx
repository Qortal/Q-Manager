import { useId, type ReactNode } from 'react';
import { Box, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, Typography } from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import CloseIcon from '@mui/icons-material/Close';
import { scrollStop, usePhoneLayout, useVisualViewport } from '../../hub/frame';
import { t } from '../../text';

export interface ResponsiveDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** Buttons for the action bar; on phones it stays above the keyboard. */
  actions?: ReactNode;
  maxWidth?: 'xs' | 'sm' | 'md';
  /** While true nothing closes it (Back, Close, Escape, backdrop): a request to Hub is running. */
  busy?: boolean;
}

const TAP = { minWidth: 44, minHeight: 44 } as const;

/**
 * Full-screen on phones, sized to the visual viewport so the action bar never hides behind the
 * keyboard, with Back on the left; a normal centred dialog with Close elsewhere.
 */
export function ResponsiveDialog({ open, onClose, title, children, actions, maxWidth = 'sm', busy = false }: ResponsiveDialogProps) {
  const phone = usePhoneLayout();
  // Viewport listeners only while a phone dialog is open.
  const viewport = useVisualViewport(open && phone);
  const titleId = useId();
  const close = () => {
    if (!busy) onClose();
  };

  if (phone) {
    return (
      <Dialog
        open={open}
        onClose={close}
        fullScreen
        aria-labelledby={titleId}
        slotProps={{
          container: { sx: { alignItems: 'flex-start' } },
          paper: {
            sx: {
              position: 'fixed',
              top: viewport.offsetTop,
              left: 0,
              right: 0,
              height: viewport.height ? `${viewport.height}px` : '100%',
              maxHeight: 'none',
              m: 0,
              borderRadius: 0,
              // Full screen has no edge to draw: the Black and White themes' dialog outline and
              // shadow would show as a grey line around the screen.
              border: 'none',
              boxShadow: 'none',
              display: 'flex',
              flexDirection: 'column',
              backgroundImage: 'none',
            },
          },
        }}
      >
        <Box
          component="header"
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 0.5,
            flexShrink: 0,
            px: 0.5,
            pt: 'calc(4px + env(safe-area-inset-top, 0px))',
            pb: 0.5,
            borderBottom: 1,
            borderColor: 'divider',
          }}
        >
          <IconButton aria-label={t('back')} onClick={close} disabled={busy} sx={TAP}>
            <ArrowBackIcon className="mirrored" />
          </IconButton>
          <Typography id={titleId} component="h2" sx={{ flex: 1, fontSize: 18, lineHeight: 1.25, fontWeight: 700, overflow: 'hidden', overflowWrap: 'anywhere', display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: 2 }}>
            {title}
          </Typography>
        </Box>
        <Box ref={scrollStop} sx={{ flex: 1, minHeight: 0, overflowY: 'auto', overscrollBehavior: 'contain', p: 2 }}>
          {children}
        </Box>
        {actions ? (
          <Box
            sx={{
              flexShrink: 0,
              display: 'flex',
              flexWrap: 'wrap',
              gap: 1,
              justifyContent: 'flex-end',
              alignItems: 'center',
              p: 1.5,
              pb: 'calc(12px + env(safe-area-inset-bottom, 0px))',
              borderTop: 1,
              borderColor: 'divider',
              bgcolor: 'background.paper',
              '& .MuiButton-root': { minHeight: 44, whiteSpace: 'nowrap' },
            }}
          >
            {actions}
          </Box>
        ) : null}
      </Dialog>
    );
  }

  return (
    <Dialog open={open} onClose={close} fullWidth maxWidth={maxWidth} aria-labelledby={titleId}>
      <DialogTitle id={titleId} component="h2" sx={{ display: 'flex', alignItems: 'center', gap: 1, pr: 1, fontWeight: 700 }}>
        <Box component="span" sx={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
          {title}
        </Box>
        <IconButton aria-label={t('close')} onClick={close} disabled={busy} sx={TAP}>
          <CloseIcon />
        </IconButton>
      </DialogTitle>
      <DialogContent dividers ref={scrollStop}>
        {children}
      </DialogContent>
      {actions ? (
        <DialogActions sx={{ p: 2, gap: 1, '& .MuiButton-root': { minHeight: 44, whiteSpace: 'nowrap' } }}>{actions}</DialogActions>
      ) : null}
    </Dialog>
  );
}
