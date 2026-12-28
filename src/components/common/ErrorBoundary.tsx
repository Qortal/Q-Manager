import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Box, Button } from '@mui/material';
import ErrorOutlineOutlinedIcon from '@mui/icons-material/ErrorOutlineOutlined';
import { t } from '../../text';
import { EmptyState } from './EmptyState';

export interface ErrorBoundaryProps {
  children: ReactNode;
  /** a new key (e.g. the route) clears the error and tries again */
  resetKey?: string;
  fallback?: ReactNode;
}

interface State {
  failed: boolean;
}

/**
 * Catches render errors and failed lazy chunks below it, so one bad file or screen never
 * blanks the app. "Try again" keeps what is open; "Reload" starts over.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: unknown, info: ErrorInfo): void {
    console.error('Q-Manager could not show this part:', error, info.componentStack);
  }

  componentDidUpdate(prev: ErrorBoundaryProps): void {
    if (prev.resetKey !== this.props.resetKey && this.state.failed) this.setState({ failed: false });
  }

  private retry = () => this.setState({ failed: false });

  render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    if (this.props.fallback !== undefined) return this.props.fallback;
    return (
      <Box role="alert" sx={{ maxWidth: 520, mx: 'auto', p: 2 }}>
        <EmptyState
          icon={<ErrorOutlineOutlinedIcon />}
          title={t('broke')}
          body={t('brokeBody')}
          action={
            <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', justifyContent: 'center' }}>
              <Button variant="contained" onClick={this.retry}>
                {t('tryAgain')}
              </Button>
              <Button onClick={() => window.location.reload()}>{t('reload')}</Button>
            </Box>
          }
        />
      </Box>
    );
  }
}
