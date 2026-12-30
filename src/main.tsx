import './hub-theme/fonts.css';
import './index.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { watchFrameHeight } from './hub/frame';
import { installPreloadErrorReload } from './lib/lazyWithRetry';
import { canGoOn, queue } from './state/queue';
import { start } from './state/start';
import { view } from './state/view';
import { startLanguage } from './text/language';

// The size of Hub's or GO's frame, not of the screen.
watchFrameHeight();
// After an update, a page that is still open asks for parts that are gone: it reloads once, but not over files on their way or in an open window.
installPreloadErrorReload(() => !!view.get().dialog || queue.get().items.some(canGoOn));

const root = document.getElementById('root');
if (!root) throw new Error('No #root element');
void Promise.all([startLanguage(), start(window.location.search)]).then(() =>
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  ),
);
