import { Box, ButtonBase } from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import { KIND_TEXT } from '../files/kinds';
import { usePhoneLayout } from '../hub/frame';
import { HUB_BLUE } from '../hub-theme/theme';
import type { Shown } from '../state/shown';
import { setFilter, view } from '../state/view';
import { t } from '../text';

function Chip({ on, label, count, onClick, onRemove }: { on: boolean; label: string; count?: number; onClick: () => void; onRemove?: boolean }) {
  return (
    <ButtonBase
      aria-pressed={onRemove ? undefined : on}
      aria-label={onRemove ? t('takeFilterOff', { filter: label }) : undefined}
      onClick={onClick}
      // A small chip in a tall button: easy to hit, quiet to look at.
      sx={{ minHeight: 44, flexShrink: 0, scrollSnapAlign: 'start', borderRadius: 999, '&:focus-visible': { outline: 'none' }, '&:focus-visible > span': { outline: 2, outlineColor: 'primary.main', outlineOffset: 2 }, '@media (hover: hover)': { '&:hover > span': { borderColor: on ? HUB_BLUE : 'text.secondary' } } }}
    >
      <Box
        component="span"
        sx={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 0.75,
          height: 32,
          px: 1.5,
          borderRadius: 999,
          border: 1,
          fontSize: 14,
          fontWeight: on ? 650 : 500,
          whiteSpace: 'nowrap',
          borderColor: on ? HUB_BLUE : 'divider',
          bgcolor: on ? HUB_BLUE : 'background.paper',
          color: on ? '#0A121E' : 'text.primary',
        }}
      >
        {label}
        {count === undefined ? null : (
          <Box component="span" sx={{ fontWeight: 500, fontVariantNumeric: 'tabular-nums', opacity: on ? 0.8 : 1, color: on ? 'inherit' : 'text.secondary' }}>
            {count}
          </Box>
        )}
        {onRemove ? <CloseIcon aria-hidden sx={{ fontSize: 16, mr: -0.5 }} /> : null}
      </Box>
    </ButtonBase>
  );
}

/** The kinds that are here, with how many of each. What is filtered besides shows first, so nothing is missing without a reason. */
export function Chips({ shown }: { shown: Shown }) {
  const filter = view.use((v) => v.filter);
  const phone = usePhoneLayout();
  const all = shown.kinds.reduce((sum, k) => sum + k.count, 0);
  return (
    <Box role="group" aria-label={t('kind')} sx={{ display: 'flex', gap: 0.75, overflowX: 'auto', scrollbarWidth: 'none', overscrollBehaviorX: 'contain', minWidth: 0, flex: 1, pl: { xs: 1.5, sm: 0 }, pr: { xs: 1.5, sm: 3 }, '&::-webkit-scrollbar': { display: 'none' }, ...(phone ? {} : { maskImage: 'linear-gradient(to right, #000 calc(100% - 28px), transparent)', '[dir=rtl] &': { maskImage: 'linear-gradient(to left, #000 calc(100% - 28px), transparent)' } }) }}>
      {phone && filter.owner ? <Chip on label={t('onlyFrom', { name: filter.owner })} onRemove onClick={() => setFilter({ owner: '' })} /> : null}
      {phone && filter.access !== 'all' ? <Chip on label={t(filter.access === 'public' ? 'onlyPublic' : 'onlyPrivate')} onRemove onClick={() => setFilter({ access: 'all' })} /> : null}
      <Chip on={filter.kind === 'all'} label={t('kindAll')} count={all} onClick={() => setFilter({ kind: 'all' })} />
      {shown.kinds.map((k) => (
        <Chip key={k.kind} on={filter.kind === k.kind} label={t(KIND_TEXT[k.kind])} count={k.count} onClick={() => setFilter({ kind: filter.kind === k.kind ? 'all' : k.kind })} />
      ))}
    </Box>
  );
}
