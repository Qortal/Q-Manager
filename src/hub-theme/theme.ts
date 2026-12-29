import { createTheme, type Theme } from '@mui/material/styles';
import type { ColorMode } from './mode';

declare module '@mui/material/styles' {
  interface TypeBackground {
    /** between the page and the paper */
    surface: string;
    /** a step above the paper */
    elevated: string;
  }
}

const FONT = ['Inter', '"Segoe UI"', 'ui-sans-serif', 'system-ui', 'sans-serif'].join(',');

/** Hub's blue. As text and icons on the light, warm pages it is too pale, so those are deeper. */
export const HUB_BLUE = '#84AFF0';
const ON_BLUE = 'rgba(10, 18, 30, 0.92)';

const PALETTE = {
  dark: {
    primary: { main: HUB_BLUE, dark: '#5A8FE0', light: '#8FB8F3', contrastText: ON_BLUE },
    success: { main: 'rgb(94, 176, 73)' },
    error: { main: 'rgb(224, 108, 108)' },
    background: { default: '#0E0F14', paper: '#1D1F27', surface: '#1B1D24', elevated: '#23262F' },
    text: { primary: 'rgb(244, 247, 251)', secondary: '#989BA7' },
    divider: '#23262F',
    action: { hover: '#23262F', selected: '#262931' },
  },
  light: {
    primary: { main: '#2A56A5', dark: '#234A8F', light: HUB_BLUE, contrastText: '#FFFFFF' },
    success: { main: 'rgb(94, 176, 73)' },
    error: { main: 'rgb(158, 43, 43)' },
    background: { default: '#DDD6CA', paper: '#F6F2EA', surface: '#EEE7DC', elevated: '#E2D9CB' },
    text: { primary: 'rgba(21, 26, 35, 0.94)', secondary: '#4A525E' },
    divider: 'rgba(28, 36, 52, 0.12)',
    action: { hover: 'rgba(28, 36, 52, 0.06)', selected: 'rgba(41, 121, 218, 0.12)', active: 'rgba(21, 26, 35, 0.72)' },
  },
} as const;

/** What is painted before the app is there; index.html has the same two. */
export const PAGE: Record<ColorMode, string> = { dark: '#0E0F14', light: '#EEE7DC' };

/** Hub 3's own look, light or dark. */
export function hubTheme(mode: ColorMode, direction: 'ltr' | 'rtl' = 'ltr'): Theme {
  return createTheme({
    direction,
    palette: { mode, contrastThreshold: 4.5, ...PALETTE[mode] },
    shape: { borderRadius: 8 },
    typography: {
      fontFamily: FONT,
      body1: { fontSize: '1rem', lineHeight: 1.5 },
      body2: { fontSize: '0.875rem', lineHeight: 1.45, letterSpacing: '0.2px' },
    },
    components: {
      MuiCssBaseline: { styleOverrides: { body: { backgroundColor: PAGE[mode] } } },
      // A button doesn't take the page's font by itself.
      MuiButtonBase: { styleOverrides: { root: { fontFamily: 'inherit' } } },
      MuiPaper: { styleOverrides: { root: { backgroundImage: 'none' } } },
      MuiDialog: { styleOverrides: { paper: { borderRadius: 12 } } },
      MuiPopover: { styleOverrides: { paper: { borderRadius: 10 } } },
      MuiButton: {
        defaultProps: { disableElevation: true },
        styleOverrides: {
          root: ({ ownerState }) => ({
            textTransform: 'none',
            fontWeight: 650,
            padding: '8px 16px',
            ...(ownerState.variant === 'contained' && (ownerState.color ?? 'primary') === 'primary' && !ownerState.disabled
              ? {
                  background: 'linear-gradient(180deg, #8FB8F3 0%, #79AAF0 42%, #6FA3F0 100%)',
                  color: ON_BLUE,
                  '&:hover': { background: 'linear-gradient(180deg, #98BFF6 0%, #83B1F3 42%, #76A7F1 100%)' },
                }
              : {}),
          }),
        },
      },
    },
  });
}
