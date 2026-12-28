import { Dialogs } from './components/dialogs/Dialogs';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { Toaster } from './components/common/Toaster';
import { Frame } from './components/Frame';
import { HubTheme } from './hub-theme/HubTheme';
import { Viewer } from './viewers/Viewer';

export default function App() {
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
