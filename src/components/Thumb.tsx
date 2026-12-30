import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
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
import { learnType } from '../state/library';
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

export function KindIcon({ file, size = 24, pdf = isPdf(file) }: { file: FileEntry; size?: number; pdf?: boolean }) {
  const kind = kindOf(file);
  const Icon = pdf ? PictureAsPdfOutlinedIcon : ICON[kind];
  return <Icon aria-hidden sx={{ fontSize: size, color: kindTone(pdf ? 'pdf' : kind) }} />;
}

const watchSmall = (tell: () => void): (() => void) => theSource().watchSmall?.(tell) ?? (() => undefined);

/** The small picture of a file. One that has to be made first is made when somebody has it in front of them. */
function useSmallPicture(file: FileEntry, wanted: boolean) {
  const box = useRef<HTMLDivElement>(null);
  const [broken, setBroken] = useState('');
  const picture = useSyncExternalStore(watchSmall, () => (wanted ? theSource().smallPicture(file) : null));
  const missing = picture === undefined;
  const key = keyOf(file);
  const latest = useRef(file);
  useEffect(() => {
    latest.current = file;
  });
  useEffect(() => {
    if (!missing || !box.current) return;
    const away = new AbortController();
    const draw = async () => {
      await theSource().drawSmall?.(latest.current, away.signal);
      // Of a file without a name, nobody knew until now what it is.
      learnType(latest.current, theSource().typeFound?.(latest.current) ?? '');
    };
    const stop = whenSeen(box.current, () => void draw());
    return () => {
      stop();
      away.abort();
    };
  }, [missing, key]);
  return { box, picture: picture && picture.url !== broken ? picture : null, onError: () => setBroken(picture?.url ?? '') };
}

/** The small picture of a file, or its kind's icon on a tint of the same colour. Fills its box. */
export function Thumb({ file, icon = 22 }: { file: FileEntry; icon?: number }) {
  const kind = kindOf(file);
  const large = icon > 30;
  // Signs on a picture hide as little of a small tile as of a large one.
  const badge = icon < 40 ? { away: 5, size: 24, icon: 16 } : { away: 8, size: 30, icon: 20 };
  const play = large && icon < 40 ? 26 : icon;
  const { box, picture, onError } = useSmallPicture(file, large || !isPdf(file));
  // Of a file without a name, only its picture says what it is.
  const pdf = isPdf(file) || picture?.shows === 'page';
  const tone = kindTone(pdf ? 'pdf' : kind);
  // In a row, a page would be a white square that says less than its icon.
  const url = pdf && !large ? undefined : picture?.url;
  return (
    <Box ref={box} aria-hidden sx={{ position: 'relative', width: '100%', height: '100%', display: 'grid', placeItems: 'center', overflow: 'hidden', bgcolor: (theme) => alpha(tone(theme), 0.14) }}>
      {url ? <Box component="img" src={url} onError={onError} alt="" loading="lazy" decoding="async" draggable={false} sx={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} /> : <KindIcon file={file} size={icon} pdf={pdf} />}
      {url && (picture?.shows === 'film' || kind === 'video') ? (
        <Box sx={{ position: 'absolute', width: play + 6, height: play + 6, borderRadius: '50%', display: 'grid', placeItems: 'center', bgcolor: 'rgba(10, 12, 18, 0.62)', color: '#fff' }}>
          <PlayArrowRoundedIcon sx={{ fontSize: play }} />
        </Box>
      ) : null}
      {url && pdf ? (
        <Box sx={{ position: 'absolute', insetInlineStart: badge.away, bottom: badge.away, width: badge.size, height: badge.size, borderRadius: 1, display: 'grid', placeItems: 'center', bgcolor: 'background.paper', boxShadow: 1 }}>
          <KindIcon file={file} size={badge.icon} pdf />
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
