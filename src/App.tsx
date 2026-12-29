import { Dialogs } from './components/dialogs/Dialogs';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { Toaster } from './components/common/Toaster';
import { Frame } from './components/Frame';
import { HubTheme } from './hub-theme/HubTheme';
import { useLanguage } from './text';
import { Viewer } from './viewers/Viewer';

export default function App() {
  // Everything below is drawn anew when Hub's language changes, and keeps what is open or typed.
  useLanguage();
  return (
    <HubTheme>
      <ErrorBoundary>
        <Frame />
        <Viewer />
        <Dialogs />
      </ErrorBoundary>
      <Toaster />
    </HubTheme>
  );
}
