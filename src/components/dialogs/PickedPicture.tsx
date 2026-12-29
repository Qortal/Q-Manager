import { useEffect, useState } from 'react';
import { Box } from '@mui/material';
import { typeOf } from '../../files/kinds';
import type { FileEntry } from '../../files/types';
import { KindIcon } from '../Thumb';

/** What a file from the disk looks like, before it is published. */
export function PickedPicture({ name, file }: { name: string; file: File }) {
  const type = typeOf(name, file.type);
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!type.startsWith('image/') || typeof URL.createObjectURL !== 'function') return;
    const made = URL.createObjectURL(file);
    // The address belongs to this picture for as long as it is shown.
    const timer = window.setTimeout(() => setUrl(made), 0);
    return () => {
      window.clearTimeout(timer);
      URL.revokeObjectURL(made);
    };
  }, [file, type]);
  const entry: FileEntry = { service: '', owner: '', id: '', name, type, size: 0, at: 0, access: 'public', folder: null };
  return (
    <Box aria-hidden sx={{ width: 40, height: 40, flexShrink: 0, borderRadius: 1, overflow: 'hidden', display: 'grid', placeItems: 'center', bgcolor: 'action.hover' }}>
      {url ? <Box component="img" src={url} alt="" loading="lazy" decoding="async" onError={() => setUrl('')} sx={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <KindIcon file={entry} size={22} />}
    </Box>
  );
}
