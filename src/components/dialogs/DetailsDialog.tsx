import { Fragment } from 'react';
import { Box, Button, Typography } from '@mui/material';
import LinkOutlinedIcon from '@mui/icons-material/LinkOutlined';
import { formatDateTime, formatSize } from '../../files/format';
import { kindOf, ONE_KIND_TEXT } from '../../files/kinds';
import { pathTo } from '../../files/order';
import type { FileEntry, Folder } from '../../files/types';
import { canLink, copyLink } from '../../state/actions';
import { groupOf, library } from '../../state/library';
import { closeDialog } from '../../state/view';
import { t } from '../../text';
import { ResponsiveDialog } from '../common/ResponsiveDialog';
import { ownerText } from '../FileList';
import { Thumb } from '../Thumb';

export function DetailsDialog({ file, folders }: { file: FileEntry; folders: readonly Folder[] }) {
  const group = library.use((s) => groupOf(s, file.group));
  const open = file.access === 'public' ? t('publicBody') : file.access === 'private' ? t('privateBody') : group ? t('groupOnlyBody', { group: group.name }) : t('someGroupOnlyBody');
  const rows: [string, string][] = [
    ...(file.nameless ? [[t('name'), t('nameUnknown')] as [string, string]] : []),
    [t('kind'), t(ONE_KIND_TEXT[kindOf(file)])],
    [t('size'), formatSize(file.size)],
    [t('added'), formatDateTime(file.at)],
    [t('by'), ownerText(file, false)],
    ...(file.from ? [[t('with'), file.from === 'old' ? t('oldApp') : file.from.app || t('otherApp')] as [string, string]] : []),
    [t('access'), open],
    [t('inFolder'), [group?.name ?? t('myFiles'), ...pathTo(folders, file.folder).map((f) => f.name)].join(' › ')],
    [t('onQdn'), [file.service, file.owner, file.id].filter(Boolean).join(' / ')],
  ];
  return (
    <ResponsiveDialog
      open
      onClose={closeDialog}
      maxWidth="xs"
      title={t('details')}
      actions={
        canLink(file) ? (
          <Button startIcon={<LinkOutlinedIcon />} onClick={() => void copyLink(file)}>
            {t('copyLink')}
          </Button>
        ) : undefined
      }
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 2 }}>
        <Box sx={{ width: 64, height: 64, borderRadius: 1.5, overflow: 'hidden', flexShrink: 0 }}>
          <Thumb file={file} icon={30} />
        </Box>
        <Typography component="h3" sx={{ fontSize: 16, fontWeight: 650, minWidth: 0, overflowWrap: 'anywhere' }}>
          {file.name}
        </Typography>
      </Box>
      <Box component="dl" sx={{ m: 0, display: 'grid', gridTemplateColumns: 'minmax(84px, auto) minmax(0, 1fr)', columnGap: 2, rowGap: 1, fontSize: 14, lineHeight: 1.45 }}>
        {rows.map(([label, value]) => (
          <Fragment key={label}>
            <Box component="dt" sx={{ color: 'text.secondary' }}>
              {label}
            </Box>
            <Box component="dd" sx={{ m: 0, overflowWrap: 'anywhere' }}>
              {value}
            </Box>
          </Fragment>
        ))}
      </Box>
    </ResponsiveDialog>
  );
}
