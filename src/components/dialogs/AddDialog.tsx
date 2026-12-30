import { useState } from 'react';
import { Box, Button, ButtonBase, FormControl, IconButton, InputLabel, MenuItem, Select, Typography } from '@mui/material';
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
import { pathTo } from '../../files/order';
import { MAX_BYTES, planFiles, ready, toPublish, whyNotNewer, wholeUpTo, type Planned } from '../../files/plan';
import type { Access, Listing } from '../../files/types';
import { AT_ONCE, costOf } from '../../source/source';
import { canReplace } from '../../state/actions';
import { countLists, groupOf, library, listsFor, loadAccount, shelfOf } from '../../state/library';
import { enqueue, queue } from '../../state/queue';
import { closeDialog, show, view } from '../../state/view';
import { t } from '../../text';
import { statusText } from '../../theme/tone';
import { menuItemSizes } from '../common/ActionMenu';
import { ResponsiveDialog } from '../common/ResponsiveDialog';
import { pickFiles } from '../pick';
import { PhotoData } from './PhotoData';
import { PickedPicture } from './PickedPicture';
import { Price } from './Price';

/** `onReplace`: it can take the place of the one that has its name. */
function FileLine({ planned, onRemove, onReplace }: { planned: Planned; onRemove: () => void; onReplace?: () => void }) {
  const note = planned.problem === 'empty' ? t('emptyFile') : planned.problem === 'tooBig' ? t('tooBig', { size: formatSize(MAX_BYTES) }) : planned.wanted ? t('bothStay', { name: planned.wanted, free: planned.name }) : '';
  return (
    <Box component="li" sx={{ display: 'flex', alignItems: 'center', gap: 1.25, minHeight: 52, py: 0.5 }}>
      <PickedPicture name={planned.name} file={planned.file} />
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography noWrap dir="auto" sx={{ fontSize: 14.5, fontWeight: 600, lineHeight: 1.35 }}>
          {planned.name}
        </Typography>
        <Typography sx={{ fontSize: 13, lineHeight: 1.4, color: planned.problem ? statusText('error') : 'text.secondary', overflowWrap: 'anywhere' }}>{note || formatSize(planned.file.size)}</Typography>
        {onReplace ? (
          <Button size="small" onClick={onReplace} sx={{ minHeight: 44, ml: -0.75 }}>
            {t('replaceInstead')}
          </Button>
        ) : null}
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
  const access: Access = group ? (group.open ? 'public' : 'group') : forWhom;
  // To a large sealed file there is no link, and whoever wants to give one should know that before.
  const large = good.some((p) => p.file.size > wholeUpTo());
  // The list with names and folders is published too: once for the whole batch.
  const lists = n ? countLists(listsFor([{ owner, group: groupId, folder }], changes), true) : 0;
  const cost = costOf(n + lists);
  const approvals = Math.ceil((n + lists) / AT_ONCE);
  const balance = account?.balance ?? null;
  const poor = balance !== null && balance < cost;
  // Why nothing can be published, when it isn't about the files.
  const why = failed ? t(lost && account ? 'notReadGroups' : 'notReadNames') : account && !account.names.length ? t('noName') : poor ? t('notEnough', { qort: formatQort(balance) }) : '';
  const price = !n ? '' : lists > 1 ? t('costLists', { files: t('files', { n }), lists, fee: costOf(1) }) : t(group ? 'costGroup' : 'costAdd', { n, fee: costOf(1) });
  // Somebody who changed a file and adds it again may want that rather than two of them.
  const same = files.length === 1 && planned[0].wanted ? list.files.find((f) => f.folder === folder && f.name === planned[0].wanted && canReplace(f) && whyNotNewer(f, files[0]) !== 'kind') : undefined;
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
          <Price cost={cost} says={[price, approvals > 1 ? t('approvals', { n: approvals, most: AT_ONCE }) : '']} why={why} />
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
          <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 1, color: 'text.secondary', mb: 0.5 }}>
            <Box sx={{ flex: '1 1 auto', maxWidth: '100%', display: 'flex', alignItems: 'center', gap: 0.75 }}>
              <FolderOutlinedIcon aria-hidden sx={{ fontSize: 18 }} />
              <Typography noWrap sx={{ minWidth: 0, fontSize: 14 }}>
                {t('addTo')}: {target}
              </Typography>
            </Box>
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
                  onReplace={same && (() => show({ is: 'replace', file: same, picked: files[0] }))}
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
              <Option on={access === 'private'} icon={<LockOutlinedIcon />} title={t('onlyMe')} body={large ? t('onlyMeLargeBody', { size: formatSize(wholeUpTo()) }) : t('onlyMeBody')} onPick={() => setForWhom('private')} />
              <Option on={access === 'public'} icon={<PublicOutlinedIcon />} title={t('everybody')} body={t('everybodyBody')} onPick={() => setForWhom('public')} />
            </Box>
          )}
        </Box>

        <PhotoData files={good.map((p) => ({ name: p.name, type: p.file.type }))} clean={cleanPhotos} onClean={setCleanPhotos} />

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
