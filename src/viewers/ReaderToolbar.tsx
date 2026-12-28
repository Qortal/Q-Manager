/** One slim row of controls above a preview: 44 px targets, labelled buttons, theme colours. */
import type { MouseEvent, ReactNode } from 'react';
import { Box, ButtonBase, IconButton, Typography } from '@mui/material';

export function ReaderToolbar({ children, label, below = false }: { children: ReactNode; label: string; /** under what it controls */ below?: boolean }) {
  return (
    <Box
      role="toolbar"
      aria-label={label}
      sx={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: { xs: 'space-between', sm: 'center' },
        flexWrap: 'wrap',
        columnGap: { xs: 0.5, sm: 2 },
        flexShrink: 0,
        px: 1,
        pt: 0.25,
        [below ? 'borderTop' : 'borderBottom']: 1,
        borderColor: 'divider',
        pb: below ? 'max(2px, env(safe-area-inset-bottom, 0px))' : 0.25,
        bgcolor: 'background.paper',
        color: 'text.primary',
      }}
    >
      {children}
    </Box>
  );
}

export function ReaderGroup({ children }: { children: ReactNode }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', flexShrink: 0, gap: 0.25, '@media (max-width: 352px)': { flexWrap: 'wrap', flexShrink: 1, minWidth: 0 } }}>
      {children}
    </Box>
  );
}

export function ReaderButton({
  label,
  onClick,
  disabled,
  pressed,
  children,
}: {
  label: string;
  onClick: (event: MouseEvent<HTMLButtonElement>) => void;
  disabled?: boolean;
  /** a toggle: aria-pressed and the primary colour when on */
  pressed?: boolean;
  children: ReactNode;
}) {
  return (
    <IconButton
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      color={pressed ? 'primary' : 'inherit'}
      disabled={disabled}
      onClick={onClick}
      sx={{ width: 44, height: 44, '& svg': { fontSize: 22 } }}
    >
      {children}
    </IconButton>
  );
}

/** A value between two buttons (page, zoom); tappable when it resets something. */
export function ReaderLabel({ label, onClick, children }: { label: string; onClick?: () => void; children: ReactNode }) {
  const sx = {
    minWidth: 52,
    minHeight: 44,
    px: 0.75,
    borderRadius: 1,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '0.875rem',
    fontVariantNumeric: 'tabular-nums',
    whiteSpace: 'nowrap',
    color: 'inherit',
  } as const;
  if (onClick) {
    return (
      <ButtonBase aria-label={label} title={label} onClick={onClick} sx={sx}>
        {children}
      </ButtonBase>
    );
  }
  return (
    <Typography component="span" aria-label={label} sx={sx}>
      {children}
    </Typography>
  );
}
