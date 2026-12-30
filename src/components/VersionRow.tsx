import { Box, ButtonBase } from '@mui/material';
import { VERSION } from '../news';
import { show } from '../state/view';
import { listed, t } from '../text';

/** Which version is running, below the places, where it doesn't scroll away. A tap says what is new in it. */
export function VersionRow({ onPick }: { onPick?: () => void }) {
  const version = t('version', { version: VERSION });
  return (
    <Box sx={{ flexShrink: 0, p: 1, borderTop: 1, borderColor: 'divider' }}>
      <ButtonBase
        aria-haspopup="dialog"
        aria-label={listed([version, t('whatsNew')])}
        onClick={() => {
          onPick?.();
          show({ is: 'news' });
        }}
        sx={{ width: '100%', minHeight: 44, px: 1.25, gap: 1.25, justifyContent: 'space-between', borderRadius: 1.5, fontSize: 13, lineHeight: 1.35, color: 'text.secondary', '&:hover': { bgcolor: 'action.hover' } }}
      >
        <span>{version}</span>
        <Box component="span" sx={{ fontWeight: 600, color: 'primary.main' }}>
          {t('whatsNew')}
        </Box>
      </ButtonBase>
    </Box>
  );
}
