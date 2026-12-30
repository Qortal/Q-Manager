import { useRef, useState, type ReactNode } from 'react';
import { Box, Button, Typography } from '@mui/material';
import GroupOutlinedIcon from '@mui/icons-material/GroupOutlined';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import PublicOutlinedIcon from '@mui/icons-material/PublicOutlined';
import { formatDateTime, formatQort, formatSize } from '../../files/format';
import { mostFor, needsNewPlace, newerVersion, whyNotNewer } from '../../files/plan';
import { keyOf, type FileEntry } from '../../files/types';
import { costOf } from '../../source/source';
import { countLists, groupOf, library, listsFor, withFiles } from '../../state/library';
import { busyKeys, enqueue, queue } from '../../state/queue';
import { closeDialog } from '../../state/view';
import { listed, t } from '../../text';
import { statusText } from '../../theme/tone';
import { accessText } from '../access';
import { ResponsiveDialog } from '../common/ResponsiveDialog';
import { addFiles } from '../pick';
import { Thumb } from '../Thumb';
import { PhotoData } from './PhotoData';
import { PickedPicture } from './PickedPicture';
import { Price } from './Price';

function Version({ label, picture, name, says, children }: { label: string; picture: ReactNode; name: string; says: string; children?: ReactNode }) {
  return (
    <Box component="section" aria-label={label}>
      <Typography component="h3" sx={{ fontSize: 14, fontWeight: 650, mb: 0.5 }}>
        {label}
      </Typography>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end', columnGap: 1.25, minHeight: 48 }}>
        {picture}
        <Box sx={{ flex: '1 1 170px', minWidth: 0 }}>
          <Typography noWrap dir="auto" sx={{ fontSize: 14.5, fontWeight: 600, lineHeight: 1.35 }}>
            {name}
          </Typography>
          <Typography sx={{ fontSize: 13, lineHeight: 1.4, color: 'text.secondary' }}>{says}</Typography>
        </Box>
        {children}
      </Box>
    </Box>
  );
}

/**
 * A newer version in the place of a file: links to it stay, what was in it goes. A large private one goes out
 * as a new file, and the old one is deleted after it. It says so before anything happens.
 */
export function ReplaceDialog({ file, picked }: { file: FileEntry; picked?: File }) {
  const input = useRef<HTMLInputElement>(null);
  const [clean, setClean] = useState(true);
  const balance = library.use((s) => s.account?.balance ?? null);
  const changes = library.use((s) => s.changes);
  const group = library.use((s) => groupOf(s, file.group));
  const busy = queue.use((q) => busyKeys(q.items).has(keyOf(file)));
  const problem = picked ? whyNotNewer(file, picked) : null;
  const anew = needsNewPlace(file);
  const cost = costOf((anew ? 2 : 1) + countLists(withFiles(listsFor([file], changes), [{ ...file, before: file.at }])));
  const poor = balance !== null && balance < cost;
  const AccessIcon = file.access === 'public' ? PublicOutlinedIcon : file.access === 'private' ? LockOutlinedIcon : GroupOutlinedIcon;
  const why = problem === 'empty' ? t('emptyFile') : problem === 'tooBig' ? t('tooBig', { size: formatSize(mostFor(file)) }) : problem ? t(anew ? 'replaceOther' : 'replaceKind', { name: file.name }) : '';

  const choose = (
    <Button variant={picked ? 'text' : 'outlined'} onClick={() => input.current?.click()} sx={{ minHeight: 44, flexShrink: 0 }}>
      {t(picked ? 'chooseOther' : 'chooseFile')}
    </Button>
  );
  return (
    <ResponsiveDialog
      open
      maxWidth="xs"
      onClose={closeDialog}
      title={t('replaceTitle')}
      actions={
        <>
          <Price cost={cost} says={[anew ? t('costAnew', { fee: costOf(1) }) : t(file.group === undefined ? 'costAdd' : 'costGroup', { n: 1, fee: costOf(1) })]} why={busy ? t('stillOnWay', { n: 1 }) : poor ? t('notEnough', { qort: formatQort(balance) }) : ''} />
          <Button
            variant="contained"
            disabled={!picked || !!problem || poor || busy}
            onClick={() => {
              if (picked) enqueue([newerVersion(file, picked, clean)]);
              closeDialog();
            }}
          >
            {t('replaceButton')}
          </Button>
        </>
      }
    >
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <Box>
          <Typography sx={{ fontSize: 14.5, lineHeight: 1.5 }}>{t(anew ? 'replaceAnew' : 'replaceBody')}</Typography>
          <Typography sx={{ mt: 0.5, fontSize: 14.5, fontWeight: 650, lineHeight: 1.5, color: statusText('error') }}>{t('replaceGone')}</Typography>
        </Box>
        <Version
          label={t('replaceOld')}
          picture={
            <Box sx={{ width: 40, height: 40, borderRadius: 1, overflow: 'hidden', flexShrink: 0 }}>
              <Thumb file={file} icon={22} />
            </Box>
          }
          name={file.name}
          says={listed([formatSize(file.size), formatDateTime(file.at)])}
        />
        {picked ? (
          <Version label={t('replaceNew')} picture={<PickedPicture name={picked.name} file={picked} />} name={picked.name} says={listed([formatSize(picked.size), formatDateTime(picked.lastModified)])}>
            {choose}
          </Version>
        ) : (
          <Box>{choose}</Box>
        )}
        {why ? (
          <Typography role="alert" sx={{ fontSize: 14, lineHeight: 1.45, color: statusText('error') }}>
            {why}
          </Typography>
        ) : null}
        {picked && !problem ? <PhotoData files={[picked]} clean={clean} onClean={setClean} /> : null}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, color: 'text.secondary' }}>
          <AccessIcon aria-hidden sx={{ fontSize: 20 }} />
          <Typography sx={{ fontSize: 14, lineHeight: 1.45 }}>{accessText(file, group)}</Typography>
        </Box>
        <input
          ref={input}
          type="file"
          hidden
          data-testid="pick-newer"
          onChange={(e) => {
            void addFiles([...(e.target.files ?? [])]);
            e.target.value = '';
          }}
        />
      </Box>
    </ResponsiveDialog>
  );
}
