import { useMemo } from 'react';
import { Box, Typography } from '@mui/material';
import { PageLoader } from '../../components/common/PageLoader';
import { formatSize } from '../../files/format';
import { endingOf } from '../../files/kinds';
import { t } from '../../text';
import { TEXT_MAX_BYTES } from '../limits';
import { MarkdownPage, pageOf } from '../markdown';
import type { ViewProps } from '../types';
import { useTask } from '../useTask';
import { ViewMessage } from '../ViewMessage';

/** Any text in any script (F30), and Markdown as a page. */
export function TextView({ blob, name, onSave }: ViewProps) {
  const [state, retry] = useTask(blob, () => blob.slice(0, TEXT_MAX_BYTES).text());
  const text = state.status === 'ready' ? state.value : '';
  const page = useMemo(() => (endingOf(name) === 'md' ? pageOf(text) : null), [name, text]);
  if (state.status === 'loading') return <PageLoader label={t('opening')} />;
  if (state.status === 'error') return <ViewMessage title={t('notOpened')} onRetry={retry} onSave={onSave} />;
  return (
    <Box role="region" tabIndex={0} aria-label={name} sx={{ flex: 1, minHeight: 0, overflow: 'auto', overscrollBehavior: 'contain', bgcolor: 'background.paper', '&:focus-visible': { outline: 2, outlineColor: 'primary.main', outlineOffset: -2 } }}>
      {page ? (
        <MarkdownPage parts={page} />
      ) : (
        <Box component="pre" sx={{ m: 0, mx: 'auto', maxWidth: 860, px: { xs: 2, sm: 4 }, py: 3, fontFamily: 'ui-monospace, Consolas, monospace', fontSize: 14.5, lineHeight: 1.6, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', unicodeBidi: 'plaintext' }}>
          {text}
        </Box>
      )}
      {blob.size > TEXT_MAX_BYTES ? <Typography sx={{ p: 2, textAlign: 'center', fontSize: 14, color: 'text.secondary' }}>{t('textShort', { size: formatSize(TEXT_MAX_BYTES) })}</Typography> : null}
    </Box>
  );
}
