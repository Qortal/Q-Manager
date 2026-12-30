import { useId, useState, type ReactNode } from 'react';
import { Box, SwipeableDrawer, Typography } from '@mui/material';
import { styled } from '@mui/material/styles';
import { t as text } from '../../text';

const Puller = styled('div')(({ theme }) => ({
  width: 36,
  height: 5,
  borderRadius: 3,
  backgroundColor: theme.palette.divider,
  margin: '8px auto 4px',
}));

export interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  /** Stays below what scrolls. */
  foot?: ReactNode;
}

const noop = () => {};

/**
 * A sheet that slides up from the bottom and can be dragged down to close (phones: row
 * actions, pickers). SwipeableDrawer always keeps its drawer mounted and listens to the whole
 * document (one per row cost 458 of 2,020 DOM nodes), so this one exists only while open or
 * sliding closed.
 */
export function BottomSheet({ open, onClose, title, children, foot }: BottomSheetProps) {
  const titleId = useId();
  const [shown, setShown] = useState(false);
  if (!open && !shown) return null;
  return (
    <SwipeableDrawer
      anchor="bottom"
      open={open}
      onClose={onClose}
      onOpen={noop}
      disableSwipeToOpen
      // A drawer sits under dialogs (zIndex.drawer): at the modal level, a sheet opened from a
      // dialog (the note editor's Colour and More) comes out on top of it.
      sx={{ zIndex: (t) => t.zIndex.modal }}
      ModalProps={{ onTransitionEnter: () => setShown(true), onTransitionExited: () => setShown(false) }}
      slotProps={{
        // The drawer skips the slide-in when it mounts already open; this one always does.
        transition: { appear: true },
        paper: {
          role: 'dialog',
          'aria-modal': true,
          'aria-labelledby': title ? titleId : undefined,
          'aria-label': title ? undefined : text('actions'),
          sx: {
            borderTopLeftRadius: 16,
            borderTopRightRadius: 16,
            maxHeight: '85dvh',
            display: 'flex',
            flexDirection: 'column',
            backgroundImage: 'none',
            bgcolor: 'background.paper',
            pb: 'env(safe-area-inset-bottom, 0px)',
          },
        },
      }}
    >
      <Puller aria-hidden />
      {title ? (
        <Typography id={titleId} component="h2" sx={{ px: 2, pt: 0.5, pb: 1, fontWeight: 700, fontSize: 17, overflowWrap: 'anywhere' }}>
          {title}
        </Typography>
      ) : null}
      <Box sx={{ overflowY: 'auto', overscrollBehavior: 'contain', px: 1, pb: foot ? 1 : 2 }}>{children}</Box>
      {foot}
    </SwipeableDrawer>
  );
}
