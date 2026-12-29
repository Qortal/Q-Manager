import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { CacheProvider } from '@emotion/react';
import { CssBaseline, GlobalStyles } from '@mui/material';
import { ThemeProvider } from '@mui/material/styles';
import { directionOf, useLanguage } from '../text';
import { STYLES } from './direction';
import { modeFromMessage, noteMode, readMode, type ColorMode } from './mode';
import { hubTheme, PAGE } from './theme';

/** Dresses the app in Hub's colours and changes with Hub's own light and dark switch, without a reload. It also turns it round for Arabic. */
export function HubTheme({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<ColorMode>(readMode);
  const direction = directionOf(useLanguage());
  const theme = useMemo(() => hubTheme(mode, direction), [mode, direction]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const next = modeFromMessage(event.data);
      if (!next) return;
      noteMode(next);
      setMode(next);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = mode;
    root.style.colorScheme = mode;
    root.style.background = PAGE[mode];
  }, [mode]);

  const p = theme.palette;
  return (
    <CacheProvider value={STYLES[direction]}>
      <ThemeProvider theme={theme}>
        <CssBaseline />
        <GlobalStyles styles={{ ':root': { '--hub-primary': p.primary.main, '--hub-divider': p.divider, '--hub-text-secondary': p.text.secondary } }} />
        {children}
      </ThemeProvider>
    </CacheProvider>
  );
}
