import { Box } from '@mui/material';
import type { Theme } from '@mui/material/styles';
import GroupOutlinedIcon from '@mui/icons-material/GroupOutlined';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import PublicOutlinedIcon from '@mui/icons-material/PublicOutlined';
import type { Access } from '../files/types';
import { t } from '../text';

const ICON = { public: PublicOutlinedIcon, private: LockOutlinedIcon, group: GroupOutlinedIcon } as const;
const TEXT = { public: 'public', private: 'private', group: 'groupOnly' } as const;

/** A lock, a globe or a group: who can open a file. */
export function AccessIcon({ access, size = 15 }: { access: Access; size?: number }) {
  const Icon = ICON[access];
  return (
    <Box component="span" title={t(TEXT[access])} sx={{ display: 'inline-flex', flexShrink: 0 }}>
      <Icon aria-hidden sx={{ fontSize: size, color: 'text.secondary' }} />
      <span className="sr-only">{t(TEXT[access])}</span>
    </Box>
  );
}

const HUES = [212, 164, 28, 268, 340, 190, 48, 128];

const hueOf = (text: string): number => HUES[[...text].reduce((sum, c) => (sum * 31 + (c.codePointAt(0) ?? 0)) >>> 0, 7) % HUES.length];

const initials = (name: string): string =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => [...w][0])
    .join('')
    .toLocaleUpperCase();

/** A round mark with the first letters, always in the same colour for the same name. */
export function Initials({ name, size = 28, square = false }: { name: string; size?: number; square?: boolean }) {
  const hue = hueOf(name);
  return (
    <Box
      aria-hidden
      component="span"
      sx={{
        width: size,
        height: size,
        flexShrink: 0,
        borderRadius: square ? '28%' : '50%',
        display: 'inline-grid',
        placeItems: 'center',
        fontSize: Math.round(size * 0.4),
        fontWeight: 700,
        letterSpacing: '0.01em',
        lineHeight: 1,
        bgcolor: (theme: Theme) => (theme.palette.mode === 'dark' ? `hsl(${hue} 34% 28%)` : `hsl(${hue} 42% 82%)`),
        color: (theme: Theme) => (theme.palette.mode === 'dark' ? `hsl(${hue} 72% 86%)` : `hsl(${hue} 60% 22%)`),
      }}
    >
      {initials(name)}
    </Box>
  );
}
