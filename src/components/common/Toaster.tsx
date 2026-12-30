import { useEffect, useRef } from 'react';
import { Box, Button, IconButton, Paper, Typography } from '@mui/material';
import { keyframes } from '@mui/material/styles';
import CheckCircleOutlinedIcon from '@mui/icons-material/CheckCircleOutlined';
import CloseIcon from '@mui/icons-material/Close';
import ErrorOutlineOutlinedIcon from '@mui/icons-material/ErrorOutlineOutlined';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import { t as text } from '../../text';
import { dismissSeen, dismissToast, useToasts, type Toast } from '../../state/toasts';
import { GRAPHIC_CONTRAST, statusText } from '../../theme/tone';

const VISIBLE = 3;

const rise = keyframes`
  from { opacity: 0; transform: translateY(8px); }
  to { opacity: 1; transform: none; }
`;

const ICON = { info: InfoOutlinedIcon, success: CheckCircleOutlinedIcon, error: ErrorOutlineOutlinedIcon } as const;
/** The kind's icon and edge, at 3:1 like any meaningful graphic (success.main is 2.4:1 in light mode). */
const TONE = { info: 'primary.main', success: statusText('success', GRAPHIC_CONTRAST), error: statusText('error', GRAPHIC_CONTRAST) } as const;

function ToastCard({ t }: { t: Toast }) {
  const Icon = ICON[t.kind];
  return (
    <Paper
      elevation={6}
      sx={{
        pointerEvents: 'auto',
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        pl: 1.5,
        pr: 0.5,
        py: 0.5,
        minHeight: 48,
        borderLeft: 4,
        borderColor: TONE[t.kind],
        bgcolor: 'background.paper',
        animation: `${rise} 160ms ease-out`,
        '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
      }}
    >
      <Icon aria-hidden sx={{ color: TONE[t.kind], fontSize: 20, flexShrink: 0 }} />
      <Typography variant="body2" sx={{ flex: 1, minWidth: 0, py: 1, overflowWrap: 'anywhere', color: 'text.primary' }}>
        {t.message}
      </Typography>
      {t.action ? (
        <Button
          size="small"
          onClick={() => {
            dismissToast(t.id);
            t.action?.run();
          }}
          sx={{ minHeight: 44, flexShrink: 0, whiteSpace: 'nowrap' }}
        >
          {t.action.label}
        </Button>
      ) : null}
      <IconButton aria-label={text('close')} onClick={() => dismissToast(t.id)} sx={{ minWidth: 44, minHeight: 44, flexShrink: 0 }}>
        <CloseIcon fontSize="small" />
      </IconButton>
    </Paper>
  );
}

const BOTTOM = 'calc(16px + var(--qm-bar, 0px) + env(safe-area-inset-bottom, 0px))';

/** The newest three, above whatever lies at the bottom (--qm-bar). A polite live region: screen readers hear each one. */
export function Toaster() {
  const toasts = useToasts().slice(-VISIBLE);
  const some = toasts.length > 0;
  const box = useRef<HTMLDivElement>(null);
  // The next tap takes good news away, so it never lies over the menu or window that opens.
  useEffect(() => {
    if (!some) return;
    const onTap = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) dismissSeen();
    };
    window.addEventListener('pointerdown', onTap, true);
    return () => window.removeEventListener('pointerdown', onTap, true);
  }, [some]);
  return (
    <Box
      ref={box}
      role="status"
      aria-live="polite"
      sx={(theme) => ({
        position: 'fixed',
        zIndex: theme.zIndex.snackbar,
        left: 'max(16px, env(safe-area-inset-left, 0px))',
        right: 'max(16px, env(safe-area-inset-right, 0px))',
        bottom: BOTTOM,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'stretch',
        gap: 1,
        maxWidth: 480,
        mx: 'auto',
        pointerEvents: 'none',
      })}
    >
      {toasts.map((t) => (
        <ToastCard key={t.id} t={t} />
      ))}
    </Box>
  );
}
