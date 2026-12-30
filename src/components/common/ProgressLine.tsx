import { Box } from '@mui/material';
import { keyframes } from '@mui/material/styles';
import { t } from '../../text';

const slide = keyframes`
  from { transform: translateX(-100%); }
  to { transform: translateX(250%); }
`;

/** 0..1 → 0..100, null for indeterminate (-1 or anything not a finite number ≥ 0). */
export function progressPercent(value: number): number | null {
  if (!Number.isFinite(value) || value < 0) return null;
  return Math.round(Math.min(1, value) * 100);
}

/**
 * A thin progress bar made of plain divs, never role=progressbar: GO hides any modal that holds
 * one while its own publish window runs. Screen readers get a visually hidden text instead.
 */
export function ProgressLine({ value, label }: { value: number; label?: string }) {
  const pct = progressPercent(value);
  // A label that already ends with the percentage ("Fetching from peers… 42%") isn't given it twice.
  const text = label && /\d\s?%$/.test(label) ? label : `${label ? `${label}: ` : ''}${pct === null ? t('working') : `${pct}%`}`;
  return (
    <Box sx={{ width: '100%' }}>
      <Box
        aria-hidden
        data-progress={pct === null ? 'indeterminate' : pct}
        sx={{ position: 'relative', height: 4, borderRadius: 2, overflow: 'hidden', bgcolor: 'action.selected' }}
      >
        <Box
          sx={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            left: 0,
            borderRadius: 2,
            bgcolor: 'primary.main',
            ...(pct === null
              ? {
                  width: '40%',
                  animation: `${slide} 1.2s ease-in-out infinite`,
                  '@media (prefers-reduced-motion: reduce)': { animation: 'none', transform: 'none', width: '100%', opacity: 0.4 },
                }
              : { width: `${pct}%`, transition: 'width 150ms linear' }),
          }}
        />
      </Box>
      <span className="sr-only">{text}</span>
    </Box>
  );
}
