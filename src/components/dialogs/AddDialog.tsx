import { useEffect, useState } from 'react';
import { Box, Button, ButtonBase, FormControl, FormControlLabel, IconButton, InputLabel, MenuItem, Select, Switch, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import CloseIcon from '@mui/icons-material/Close';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import FolderOutlinedIcon from '@mui/icons-material/FolderOutlined';
import GroupOutlinedIcon from '@mui/icons-material/GroupOutlined';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import PublicOutlinedIcon from '@mui/icons-material/PublicOutlined';
import RadioButtonCheckedIcon from '@mui/icons-material/RadioButtonChecked';
import RadioButtonUncheckedIcon from '@mui/icons-material/RadioButtonUnchecked';
import { formatQort, formatSize } from '../../files/format';
import { typeOf } from '../../files/kinds';
import { pathTo } from '../../files/order';
import { tracesOf } from '../../files/photos';
import { MAX_BYTES, planFiles, ready, toPublish, type Planned } from '../../files/plan';
import type { Access, FileEntry, Listing } from '../../files/types';
import { AT_ONCE, costOf } from '../../source/source';
import { groupOf, library, listsFor, loadAccount, shelfOf } from '../../state/library';
import { enqueue, queue } from '../../state/queue';
import { closeDialog, show, view } from '../../state/view';
import { someNames, t } from '../../text';
import { statusText } from '../../theme/tone';
import { menuItemSizes } from '../common/ActionMenu';
import { ResponsiveDialog } from '../common/ResponsiveDialog';
import { pickFiles } from '../pick';
import { KindIcon } from '../Thumb';

function SmallPicture({ planned }: { planned: Planned }) {
  const type = typeOf(planned.name, planned.file.type);
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!type.startsWith('image/') || typeof URL.createObjectURL !== 'function') return;
    const made = URL.createObjectURL(planned.file);
    // The address belongs to this picture for as long as it is shown.
    const timer = window.setTimeout(() => setUrl(made), 0);
    return () => {
      window.clearTimeout(timer);
      URL.revokeObjectURL(made);
    };
  }, [planned.file, type]);
  const entry: FileEntry = { service: '', owner: '', id: '', name: planned.name, type, size: 0, at: 0, access: 'public', folder: null };
  return (
    <Box aria-hidden sx={{ width: 40, height: 40, flexShrink: 0, borderRadius: 1, overflow: 'hidden', display: 'grid', placeItems: 'center', bgcolor: 'action.hover' }}>
      {url ? <Box component="img" src={url} alt="" loading="lazy" decoding="async" onError={() => setUrl('')} sx={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <KindIcon file={entry} size={22} />}
    </Box>
  );
}

function FileLine({ planned, onRemove }: { planned: Planned; onRemove: () => void }) {
  const note = planned.problem === 'empty' ? t('emptyFile') : planned.problem === 'tooBig' ? t('tooBig', { size: formatSize(MAX_BYTES) }) : planned.wanted ? t('bothStay', { name: planned.wanted, free: planned.name }) : '';
  return (
    <Box component="li" sx={{ display: 'flex', alignItems: 'center', gap: 1.25, minHeight: 52, py: 0.5 }}>
      <SmallPicture planned={planned} />
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography noWrap sx={{ fontSize: 14.5, fontWeight: 600, lineHeight: 1.35 }}>
          {planned.name}
        </Typography>
        <Typography sx={{ fontSize: 13, lineHeight: 1.4, color: planned.problem ? statusText('error') : 'text.secondary', overflowWrap: 'anywhere' }}>{note || formatSize(planned.file.size)}</Typography>
      </Box>
      <IconButton aria-label={t('removeFromList', { name: planned.name })} title={t('removeFromList', { name: planned.name })} onClick={onRemove} sx={{ width: 44, height: 44 }}>
        <CloseIcon fontSize="small" />
      </IconButton>
    </Box>
  );
}

function Option({ on, icon, title, body, onPick }: { on: boolean; icon: React.ReactNode; title: string; body: string; onPick: () => void }) {
  return (
    <ButtonBase
      role="radio"
      aria-checked={on}
      onClick={onPick}
      sx={{ flex: '1 1 220px', alignItems: 'flex-start', justifyContent: 'flex-start', textAlign: 'start', gap: 1.25, p: 1.5, borderRadius: 1.5, border: 1, borderColor: on ? 'primary.main' : 'divider', bgcolor: on ? 'action.selected' : 'transparent', '&:hover': { borderColor: on ? 'primary.main' : 'text.secondary' } }}
    >
      <Box aria-hidden sx={{ color: on ? 'primary.main' : 'text.secondary', lineHeight: 0, mt: 0.125 }}>
        {icon}
      </Box>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography sx={{ fontSize: 15, fontWeight: 650, lineHeight: 1.35 }}>{title}</Typography>
        <Typography sx={{ fontSize: 13, lineHeight: 1.45, color: 'text.secondary' }}>{body}</Typography>
      </Box>
      <Box aria-hidden sx={{ color: on ? 'primary.main' : 'text.secondary', lineHeight: 0 }}>
        {on ? <RadioButtonCheckedIcon fontSize="small" /> : <RadioButtonUncheckedIcon fontSize="small" />}
      </Box>
    </ButtonBase>
  );
}

const NOTHING: Listing = { files: [], folders: [], unread: [] };
/** Of many files only the first show, so that the choice below them stays in sight. */
const MANY = 8;
const FIRST = 5;

/** What is about to be published: under which names, for whom, and what it costs. Nothing is paid before the button. */
export function AddDialog({ files }: { files: File[] }) {
  const place = view.use((v) => v.place);
  const folder = view.use((v) => v.folder);
  const list = library.use((s) => shelfOf(s, place).list) ?? NOTHING;
  const account = library.use((s) => s.account);
  const changes = library.use((s) => s.changes);
  const onTheWay = queue.use((q) => q.items);
  const groupId = place.at === 'group' ? place.id : undefined;
  const group = library.use((s) => groupOf(s, groupId));
  // Without knowing the group, nobody knows whether its files have to be sealed.
  const lost = groupId !== undefined && !group;
  const failed = library.use((s) => !!s.accountFailed) && (!account || lost);
  const [forWhom, setForWhom] = useState<Access>('private');
  const [chosen, setChosen] = useState('');
  const [cleanPhotos, setCleanPhotos] = useState(true);
  const [all, setAll] = useState(false);

  // The names may arrive after the window has opened.
  const owner = chosen || (account?.names[0] ?? '');
  const near = [...list.files, ...onTheWay.map((i) => i.entry).filter((f) => f.group === groupId)];
  const planned = planFiles(files, near.filter((f) => f.folder === folder).map((f) => f.name));
  const short = !all && planned.length > MANY;
  const good = ready(planned);
  const n = good.length;
  const traces = (what: ReturnType<typeof tracesOf>) => good.filter((p) => tracesOf(p.name, p.file.type) === what);
  const photos = traces('cleaned').length;
  const kept = traces('kept').map((p) => p.name);
  const access: Access = group ? (group.open ? 'public' : 'group') : forWhom;
  // The list with names and folders is published too: once for the whole batch.
  const lists = n ? listsFor([{ owner, group: groupId, folder }], changes).length : 0;
  const cost = costOf(n + lists);
  const approvals = Math.ceil((n + lists) / AT_ONCE);
  const balance = account?.balance ?? null;
  const poor = balance !== null && balance < cost;
  // Why nothing can be published, when it isn't about the files.
  const why = failed ? t(lost && account ? 'notReadGroups' : 'notReadNames') : account && !account.names.length ? t('noName') : poor ? t('notEnough', { qort: formatQort(balance) }) : '';
  const price = !n ? '' : lists > 1 ? t('costLists', { files: t('files', { n }), lists }) : t(group ? 'costGroup' : 'costAdd', { n });
  const target = [group?.name ?? t('myFiles'), ...pathTo(list.folders, folder).map((f) => f.name)].join(' › ');

  const publish = () => {
    enqueue(toPublish(planned, { folder, access, owner, group: groupId, clean: cleanPhotos }));
    closeDialog();
  };

  return (
    <ResponsiveDialog
      open
      onClose={closeDialog}
      title={t('addTitle', { n: files.length })}
      actions={
        <>
          <Box role="status" sx={{ flex: '1 1 180px', minWidth: 0, textAlign: 'start' }}>
            <Typography sx={{ fontSize: 15, fontWeight: 650, lineHeight: 1.35 }}>{t('cost', { qort: formatQort(cost) })}</Typography>
            <Typography sx={{ fontSize: 13, lineHeight: 1.4, color: 'text.secondary' }}>{[price, approvals > 1 ? t('approvals', { n: approvals, most: AT_ONCE }) : '', why || balance === null ? '' : t('balance', { qort: formatQort(balance) })].filter(Boolean).join(' ')}</Typography>
            {why ? <Typography sx={{ fontSize: 13, lineHeight: 1.4, color: statusText('error') }}>{why}</Typography> : null}
          </Box>
          {failed ? (
            <Button variant="contained" onClick={() => void loadAccount()}>
              {t('tryAgain')}
            </Button>
          ) : (
            <Button variant="contained" disabled={!n || !owner || lost || poor} onClick={publish}>
              {t('publishFiles', { n })}
            </Button>
          )}
        </>
      }
    >
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
        <Box>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, color: 'text.secondary', mb: 0.5 }}>
            <FolderOutlinedIcon aria-hidden sx={{ fontSize: 18 }} />
            <Typography noWrap sx={{ flex: 1, minWidth: 0, fontSize: 14 }}>
              {t('addTo')}: {target}
            </Typography>
            <Button size="small" startIcon={<AddIcon />} onClick={pickFiles} sx={{ minHeight: 44, flexShrink: 0 }}>
              {t('addMore')}
            </Button>
          </Box>
          <Box component="ul" aria-label={t('addTitle', { n: files.length })} sx={{ listStyle: 'none', m: 0, p: 0 }}>
            {planned.map((p, i) =>
              short && i >= FIRST && !p.problem ? null : (
                <FileLine
                  key={`${i} ${p.file.name}`}
                  planned={p}
                  onRemove={() => {
                    const rest = files.filter((_, k) => k !== i);
                    if (rest.length) show({ is: 'add', files: rest });
                    else closeDialog();
                  }}
                />
              ),
            )}
          </Box>
          {short ? (
            <Button size="small" startIcon={<ExpandMoreIcon />} onClick={() => setAll(true)} sx={{ minHeight: 44 }}>
              {t('allFiles', { n: planned.length })}
            </Button>
          ) : null}
        </Box>

        <Box>
          <Typography component="h3" id="for-whom" sx={{ fontSize: 14, fontWeight: 650, mb: 1 }}>
            {t('whoCanOpen')}
          </Typography>
          {group ? (
            <Box sx={{ display: 'flex', gap: 1.25, p: 1.5, borderRadius: 1.5, bgcolor: 'action.hover' }}>
              <Box aria-hidden sx={{ color: 'text.secondary', lineHeight: 0, mt: 0.125 }}>
                {group.open ? <PublicOutlinedIcon /> : <GroupOutlinedIcon />}
              </Box>
              <Box sx={{ minWidth: 0 }}>
                <Typography sx={{ fontSize: 15, fontWeight: 650, lineHeight: 1.35 }}>{group.open ? t('everybody') : t('membersOf', { group: group.name })}</Typography>
                <Typography sx={{ fontSize: 13, lineHeight: 1.45, color: 'text.secondary' }}>{t(group.open ? 'openGroupBody' : 'membersOfBody')}</Typography>
              </Box>
            </Box>
          ) : (
            <Box role="radiogroup" aria-labelledby="for-whom" sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
              <Option on={access === 'private'} icon={<LockOutlinedIcon />} title={t('onlyMe')} body={t('onlyMeBody')} onPick={() => setForWhom('private')} />
              <Option on={access === 'public'} icon={<PublicOutlinedIcon />} title={t('everybody')} body={t('everybodyBody')} onPick={() => setForWhom('public')} />
            </Box>
          )}
        </Box>

        {photos || kept.length ? (
          <Box>
            {photos ? <FormControlLabel control={<Switch checked={cleanPhotos} onChange={(e) => setCleanPhotos(e.target.checked)} />} label={t('photoData', { n: photos })} sx={{ minHeight: 44, mr: 0, '& .MuiFormControlLabel-label': { fontSize: 14.5 } }} /> : null}
            <Typography role="status" sx={{ fontSize: 13, lineHeight: 1.45, color: statusText('warning') }}>
              {[photos && !cleanPhotos ? t('photoDataOff') : '', kept.length ? t('photoDataKept', { n: kept.length, names: someNames(kept) }) : ''].filter(Boolean).join(' ')}
            </Typography>
          </Box>
        ) : null}

        {account && account.names.length > 1 ? (
          <FormControl size="small" fullWidth>
            <InputLabel id="publish-as">{t('publishAs')}</InputLabel>
            <Select labelId="publish-as" label={t('publishAs')} value={owner} onChange={(e) => setChosen(e.target.value)} sx={{ '& .MuiSelect-select': { display: 'flex', alignItems: 'center', minHeight: '46px !important', boxSizing: 'border-box' } }}>
              {account.names.map((name) => (
                <MenuItem key={name} value={name} sx={menuItemSizes}>
                  {name}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        ) : null}
      </Box>
    </ResponsiveDialog>
  );
}
