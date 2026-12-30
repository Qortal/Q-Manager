import { useEffect, useState } from 'react';
import { Box, Typography } from '@mui/material';
import NoteAddOutlinedIcon from '@mui/icons-material/NoteAddOutlined';
import { view } from '../state/view';
import { t } from '../text';
import { addFiles } from './pick';

const holdsFiles = (e: DragEvent): boolean => !!e.dataTransfer?.types.includes('Files');

/** Files can be dropped anywhere. The whole window says so while they are over it. */
export function DropZone() {
  const [over, setOver] = useState(false);
  const newer = view.use((v) => v.dialog?.is === 'replace');
  useEffect(() => {
    // Every element inside sends its own enter and leave: only when they cancel out are the files gone.
    let depth = 0;
    const blocked = () => {
      const { dialog, open } = view.get();
      return dialog ? dialog.is !== 'add' && dialog.is !== 'replace' : !!open;
    };
    const onEnter = (e: DragEvent) => {
      if (!holdsFiles(e)) return;
      e.preventDefault();
      depth += 1;
      if (!blocked()) setOver(true);
    };
    const onOver = (e: DragEvent) => {
      if (!holdsFiles(e)) return;
      // Without this the browser opens the file in place of the app.
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = blocked() ? 'none' : 'copy';
    };
    const onLeave = (e: DragEvent) => {
      if (!holdsFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (!depth) setOver(false);
    };
    const onDrop = (e: DragEvent) => {
      if (!holdsFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setOver(false);
      if (!blocked()) void addFiles([...(e.dataTransfer?.files ?? [])]);
    };
    window.addEventListener('dragenter', onEnter);
    window.addEventListener('dragover', onOver);
    window.addEventListener('dragleave', onLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onEnter);
      window.removeEventListener('dragover', onOver);
      window.removeEventListener('dragleave', onLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, []);
  if (!over) return null;
  return (
    <Box role="status" sx={{ position: 'fixed', inset: 12, zIndex: 'tooltip', borderRadius: 3, border: 2, borderStyle: 'dashed', borderColor: 'primary.main', bgcolor: 'background.paper', opacity: 0.96, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 1.5, pointerEvents: 'none' }}>
      <NoteAddOutlinedIcon aria-hidden sx={{ fontSize: 52, color: 'primary.main' }} />
      <Typography sx={{ fontSize: 18, fontWeight: 650 }}>{t(newer ? 'dropNewer' : 'dropHere')}</Typography>
    </Box>
  );
}
