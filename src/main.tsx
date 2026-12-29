import './hub-theme/fonts.css';
import './index.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { watchFrameHeight } from './hub/frame';
import { installPreloadErrorReload } from './lib/lazyWithRetry';
import { start } from './state/start';
import { startLanguage } from './text/language';

// The size of Hub's or GO's frame, not of the screen.
watchFrameHeight();
// After an update, a page that is still open asks for parts that are gone: it reloads once.
installPreloadErrorReload();

const root = document.getElementById('root');
if (!root) throw new Error('No #root element');
void Promise.all([startLanguage(), start(window.location.search)]).then(() =>
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  ),
);
