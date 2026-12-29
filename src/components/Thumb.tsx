import { useEffect, useRef, useState } from 'react';
import { Box } from '@mui/material';
import { alpha, type Theme } from '@mui/material/styles';
import type { SvgIconComponent } from '@mui/icons-material';
import AudiotrackOutlinedIcon from '@mui/icons-material/AudiotrackOutlined';
import DescriptionOutlinedIcon from '@mui/icons-material/DescriptionOutlined';
import FolderIcon from '@mui/icons-material/Folder';
import ImageOutlinedIcon from '@mui/icons-material/ImageOutlined';
import InsertDriveFileOutlinedIcon from '@mui/icons-material/InsertDriveFileOutlined';
import LanguageOutlinedIcon from '@mui/icons-material/LanguageOutlined';
import MovieOutlinedIcon from '@mui/icons-material/MovieOutlined';
import PictureAsPdfOutlinedIcon from '@mui/icons-material/PictureAsPdfOutlined';
import PlayArrowRoundedIcon from '@mui/icons-material/PlayArrowRounded';
import { kindOf } from '../files/kinds';
import { keyOf, type FileEntry, type Kind } from '../files/types';
import { theSource } from '../source/current';
import { whenSeen } from './whenSeen';

const ICON: Record<Kind, SvgIconComponent> = {
  picture: ImageOutlinedIcon,
  video: MovieOutlinedIcon,
  sound: AudiotrackOutlinedIcon,
  document: DescriptionOutlinedIcon,
  page: LanguageOutlinedIcon,
  other: InsertDriveFileOutlinedIcon,
};

/** One colour for each kind, light enough for dark mode and dark enough for light mode. */
const TONE: Record<Kind | 'pdf', [dark: string, light: string]> = {
  picture: ['#6fcfb4', '#16705a'],
  video: ['#b99cf2', '#6640ac'],
  sound: ['#f0b26b', '#8f5410'],
  document: ['#84aff0', '#2a56a5'],
  pdf: ['#f08a80', '#b0382c'],
  page: ['#7cc7e8', '#1b6785'],
  other: ['#a9afbd', '#5a6170'],
};

export const kindTone = (kind: Kind | 'pdf') => (theme: Theme): string => TONE[kind][theme.palette.mode === 'dark' ? 0 : 1];

const isPdf = (file: Pick<FileEntry, 'type'>): boolean => file.type === 'application/pdf';

export function KindIcon({ file, size = 24 }: { file: FileEntry; size?: number }) {
  const kind = kindOf(file);
  const Icon = isPdf(file) ? PictureAsPdfOutlinedIcon : ICON[kind];
  return <Icon aria-hidden sx={{ fontSize: size, color: kindTone(isPdf(file) ? 'pdf' : kind) }} />;
}

/** The small picture of a file. One that has to be made first is made when somebody has it in front of them. */
function useSmallPicture(file: FileEntry) {
  const box = useRef<HTMLDivElement>(null);
  const [drawn, setDrawn] = useState<string | null>(null);
  const [broken, setBroken] = useState('');
  const known = theSource().smallPicture(file);
  const missing = known === undefined && !drawn;
  const key = keyOf(file);
  const latest = useRef(file);
  useEffect(() => {
    latest.current = file;
  });
  useEffect(() => {
    if (!missing || !box.current) return;
    let gone = false;
    const stop = whenSeen(box.current, () => {
      void theSource()
        .drawSmall?.(latest.current)
        .then((picture) => {
          if (!gone) setDrawn(picture);
        });
    });
    return () => {
      gone = true;
      stop();
    };
  }, [missing, key]);
  const picture = known ?? drawn;
  return { box, picture: picture && picture !== broken ? picture : null, onError: () => setBroken(picture ?? '') };
}

/** The small picture of a file, or its kind's icon on a tint of the same colour. Fills its box. */
export function Thumb({ file, icon = 22 }: { file: FileEntry; icon?: number }) {
  const kind = kindOf(file);
  const { box, picture, onError } = useSmallPicture(file);
  const tone = kindTone(isPdf(file) ? 'pdf' : kind);
  return (
    <Box ref={box} aria-hidden sx={{ position: 'relative', width: '100%', height: '100%', display: 'grid', placeItems: 'center', overflow: 'hidden', bgcolor: (theme) => alpha(tone(theme), 0.14) }}>
      {picture ? <Box component="img" src={picture} onError={onError} alt="" loading="lazy" decoding="async" draggable={false} sx={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} /> : <KindIcon file={file} size={icon} />}
      {picture && kind === 'video' ? (
        <Box sx={{ position: 'absolute', width: icon + 6, height: icon + 6, borderRadius: '50%', display: 'grid', placeItems: 'center', bgcolor: 'rgba(10, 12, 18, 0.62)', color: '#fff' }}>
          <PlayArrowRoundedIcon sx={{ fontSize: icon }} />
        </Box>
      ) : null}
    </Box>
  );
}

export function FolderThumb({ size = 22 }: { size?: number }) {
  return (
    <Box aria-hidden sx={{ width: '100%', height: '100%', display: 'grid', placeItems: 'center', bgcolor: (theme) => alpha(theme.palette.primary.main, 0.14) }}>
      <FolderIcon sx={{ fontSize: size, color: 'primary.main' }} />
    </Box>
  );
}
