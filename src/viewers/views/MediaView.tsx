import { useCallback, useState } from 'react';
import { Box, Typography } from '@mui/material';
import type { Theme } from '@mui/material/styles';
import AudiotrackOutlinedIcon from '@mui/icons-material/AudiotrackOutlined';
import MovieOutlinedIcon from '@mui/icons-material/MovieOutlined';
import { kindTone } from '../../components/Thumb';
import { formatSize } from '../../files/format';
import { typeOf } from '../../files/kinds';
import { t } from '../../text';
import type { ViewProps } from '../types';
import { ViewMessage } from '../ViewMessage';

/** Sound and video with the browser's own controls. With an address, only as much is loaded as is played. */
export function MediaView({ from, size, name, onSave, sound }: Omit<ViewProps, 'blob'> & { from: Blob | string; size: number; sound: boolean }) {
  const [failed, setFailed] = useState(false);
  // The address lives exactly as long as the player.
  const attach = useCallback(
    (el: HTMLMediaElement | null) => {
      if (!el) return;
      if (typeof from === 'string') {
        el.src = from;
        // Taken away, or it goes on loading in the background.
        return () => {
          el.removeAttribute('src');
          el.load();
        };
      }
      const url = URL.createObjectURL(from.type ? from : from.slice(0, from.size, typeOf(name)));
      el.src = url;
      return () => URL.revokeObjectURL(url);
    },
    [from, name],
  );
  const Icon = sound ? AudiotrackOutlinedIcon : MovieOutlinedIcon;
  if (failed) return <ViewMessage icon={<Icon />} title={t('notPlayed')} body={t('openElsewhere')} onSave={onSave} />;

  // A load that was replaced by the next one is no failure.
  const onError = (e: { currentTarget: HTMLMediaElement }) => {
    if (e.currentTarget.error?.code !== 1) setFailed(true);
  };
  const scheme = (theme: Theme) => theme.palette.mode;
  // On a phone a film stays black until it plays. Moved a little, it shows its first picture.
  const firstPicture = (e: { currentTarget: HTMLMediaElement }) => {
    if (e.currentTarget.currentTime === 0) e.currentTarget.currentTime = 0.001;
  };
  if (!sound) return <Box component="video" ref={attach} controls playsInline preload="metadata" aria-label={name} onError={onError} onLoadedData={firstPicture} sx={{ flex: 1, minHeight: 0, width: '100%', bgcolor: '#000', colorScheme: scheme }} />;
  return (
    <Box sx={{ m: 'auto', width: '100%', maxWidth: 460, p: 3, display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 1 }}>
      <Box aria-hidden sx={{ width: 112, height: 112, borderRadius: 4, display: 'grid', placeItems: 'center', bgcolor: 'action.selected', color: kindTone('sound') }}>
        <AudiotrackOutlinedIcon sx={{ fontSize: 56 }} />
      </Box>
      <Typography component="h2" sx={{ mt: 1.5, fontSize: 18, fontWeight: 700, overflowWrap: 'anywhere', maxWidth: '100%' }}>
        {name}
      </Typography>
      <Typography sx={{ fontSize: 14, color: 'text.secondary' }}>{formatSize(size)}</Typography>
      <Box component="audio" ref={attach} controls preload="metadata" aria-label={name} onError={onError} sx={{ mt: 2, width: '100%', minHeight: 54, colorScheme: scheme }} />
    </Box>
  );
}
