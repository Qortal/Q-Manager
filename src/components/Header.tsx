import { useEffect, useRef, useState } from 'react';
import { Box, Button, ButtonBase, IconButton, InputBase, Popover, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import CloseIcon from '@mui/icons-material/Close';
import CreateNewFolderOutlinedIcon from '@mui/icons-material/CreateNewFolderOutlined';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import GridViewOutlinedIcon from '@mui/icons-material/GridViewOutlined';
import SearchIcon from '@mui/icons-material/Search';
import SortIcon from '@mui/icons-material/Sort';
import TuneIcon from '@mui/icons-material/Tune';
import ViewListOutlinedIcon from '@mui/icons-material/ViewListOutlined';
import { formatSize } from '../files/format';
import { pathTo, totalSize, type Sort } from '../files/order';
import type { Folder } from '../files/types';
import { useHeightVar, useNarrowLayout, usePhoneLayout } from '../hub/frame';
import { canMakeFolder, groupOf, library, type Place } from '../state/library';
import type { Shown } from '../state/shown';
import { enter, setFilter, show, showAs, view } from '../state/view';
import { lineStart, t, type TextKey } from '../text';
import { BottomSheet } from './common/BottomSheet';
import { Chips } from './Chips';
import { Choices, type ChoiceGroup } from './Choices';
import { OVER, useDrop } from './dragging';
import { Logo } from './Logo';
import { pickFiles } from './pick';
import { groupNote, PlaceList } from './Rail';
import { SelectionBar } from './SelectionBar';
import { VersionRow } from './VersionRow';

/** On a very wide screen a row must not become so long that nobody finds its end. The list and what is above it end at the same place. */
export const PAGE_WIDTH = 1520;

const TITLE = { fontSize: { xs: 19, md: 21 }, fontWeight: 700, letterSpacing: '-0.01em', lineHeight: 1.3 } as const;

function usePlaceName(place: Place): string {
  const group = library.use((s) => (place.at === 'group' ? groupOf(s, place.id) : undefined));
  if (place.at === 'group') return group?.name ?? t('groupNumber', { id: place.id });
  return t(place.at === 'mine' ? 'myFiles' : place.at === 'otherApps' ? 'otherApps' : 'groups');
}

/** Where one is, and the way to every other place when there is no room for them at the side. */
function PlaceSwitcher({ name }: { name: string }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const phone = usePhoneLayout();
  const close = () => setAnchor(null);
  const list = <PlaceList notes onPick={close} />;
  const version = <VersionRow onPick={close} />;
  return (
    <>
      <ButtonBase aria-haspopup="dialog" aria-expanded={!!anchor} onClick={(e) => setAnchor(e.currentTarget)} sx={{ minHeight: 44, minWidth: 0, maxWidth: '100%', px: 1, mx: -1, borderRadius: 1, '&:hover': { bgcolor: 'action.hover' } }}>
        <Typography component="h1" noWrap dir="auto" sx={TITLE}>
          {name}
        </Typography>
        <ExpandMoreIcon aria-hidden sx={{ color: 'text.secondary', flexShrink: 0 }} />
        <span className="sr-only">{`${t('comma')}${t('places')}`}</span>
      </ButtonBase>
      {phone ? (
        <BottomSheet open={!!anchor} onClose={close} title={t('places')} foot={version}>
          {list}
        </BottomSheet>
      ) : (
        <Popover open={!!anchor} anchorEl={anchor} onClose={close} anchorOrigin={{ vertical: 'bottom', horizontal: lineStart() }} transformOrigin={{ vertical: 'top', horizontal: lineStart() }} slotProps={{ paper: { role: 'dialog', 'aria-label': t('places'), sx: { width: 300, maxHeight: '70dvh', display: 'flex', flexDirection: 'column' } } }}>
          <Box sx={{ minHeight: 0, overflowY: 'auto', p: 1 }}>{list}</Box>
          {version}
        </Popover>
      )}
    </>
  );
}

/** Leads back, and takes files that are dropped on it. */
function Step({ id, name, first }: { id: string | null; name: string; first: boolean }) {
  const { over, target } = useDrop(id);
  return (
    <ButtonBase {...target} onClick={() => enter(id)} sx={{ minHeight: 44, minWidth: 44, px: 0.75, ml: first ? -0.75 : 0, borderRadius: 1, '&:hover': { bgcolor: 'action.hover' }, ...(over ? OVER : {}) }}>
      <Typography component="span" noWrap dir="auto" sx={{ ...TITLE, fontWeight: 500, color: 'text.secondary' }}>
        {name}
      </Typography>
    </ButtonBase>
  );
}

/** My files › Trips › Norway. Every step but the last leads back. */
function Path({ root, path }: { root: string; path: Folder[] }) {
  return (
    <Box component="nav" aria-label={t('folders')} sx={{ minWidth: 0 }}>
      <Box component="ol" sx={{ display: 'flex', alignItems: 'center', listStyle: 'none', m: 0, p: 0, minWidth: 0 }}>
        {[{ id: null, name: root }, ...path].map((step, i, all) => {
          const last = i === all.length - 1;
          return (
            <Box component="li" key={step.id ?? 'root'} aria-current={last ? 'location' : undefined} sx={{ display: 'flex', alignItems: 'center', minWidth: last ? 60 : 0, flexShrink: last ? 1 : 2 }}>
              {i ? <ChevronRightIcon aria-hidden className="mirrored" sx={{ color: 'text.secondary', flexShrink: 0 }} /> : null}
              {last ? (
                <Typography component="h1" noWrap dir="auto" sx={TITLE}>
                  {step.name}
                </Typography>
              ) : (
                <Step id={step.id} name={step.name} first={!i} />
              )}
            </Box>
          );
        })}
      </Box>
    </Box>
  );
}

function SearchField({ place, onClose }: { place: string; onClose?: () => void }) {
  const text = view.use((v) => v.filter.text);
  const input = useRef<HTMLInputElement>(null);
  const small = !!onClose;
  useEffect(() => {
    if (small) input.current?.focus();
  }, [small]);
  return (
    <Box role="search" sx={{ display: 'flex', alignItems: 'center', gap: 1, height: 46, pl: 1.5, pr: 0, borderRadius: 999, border: 1, borderColor: 'divider', bgcolor: 'background.paper', flex: small ? 1 : '0 1 260px', minWidth: 0, '&:focus-within': { borderColor: 'primary.main' } }}>
      <SearchIcon aria-hidden sx={{ fontSize: 20, color: 'text.secondary', flexShrink: 0 }} />
      <InputBase
        inputRef={input}
        value={text}
        onChange={(e) => setFilter({ text: e.target.value })}
        onKeyDown={(e) => {
          if (e.key !== 'Escape') return;
          e.stopPropagation();
          setFilter({ text: '' });
          onClose?.();
        }}
        placeholder={small ? t('searchIn', { place }) : t('search')}
        slotProps={{ input: { 'aria-label': t('searchIn', { place }), type: 'text', enterKeyHint: 'search', autoComplete: 'off', spellCheck: false } }}
        // 16 px, or a phone zooms into the field.
        // As tall as the field around it, so a click anywhere in it lands in the text.
        sx={{ flex: 1, minWidth: 0, alignSelf: 'stretch', fontSize: { xs: 16, md: 14.5 } }}
      />
      {text || small ? (
        <IconButton
          aria-label={t('clearSearch')}
          onClick={() => {
            setFilter({ text: '' });
            onClose?.();
          }}
          sx={{ width: 44, height: 44 }}
        >
          <CloseIcon fontSize="small" />
        </IconButton>
      ) : null}
    </Box>
  );
}

const SORTS: [Sort, TextKey][] = [
  ['date', 'sortDate'],
  ['name', 'name'],
  ['size', 'sortSize'],
  ['kind', 'kind'],
];

function useChoiceGroups(shown: Shown): { sort: ChoiceGroup; owner: ChoiceGroup | null; access: ChoiceGroup | null } {
  const { place, sort, filter } = view.use((v) => v);
  const inGroup = place.at === 'group';
  return {
    sort: { title: t('sortBy'), choices: SORTS.map(([key, text]) => ({ key, label: t(text), on: sort === key, pick: () => view.set({ sort: key }) })) },
    owner:
      shown.owners.length > 1 || filter.owner
        ? {
            title: t(inGroup ? 'whoseFiles' : 'whichName'),
            choices: [{ key: '', label: t(inGroup ? 'everyone' : 'allNames'), on: !filter.owner, pick: () => setFilter({ owner: '' }) }, ...shown.owners.map((name) => ({ key: name, label: name, on: filter.owner === name, pick: () => setFilter({ owner: name }) }))],
          }
        : null,
    access:
      place.at === 'mine'
        ? {
            title: t('filterAccess'),
            choices: (['all', 'public', 'private'] as const).map((key) => ({ key, label: t(key === 'all' ? 'anyAccess' : key === 'public' ? 'onlyPublic' : 'onlyPrivate'), on: filter.access === key, pick: () => setFilter({ access: key }) })),
          }
        : null,
  };
}

/** Tiles or a list, one tap away in every width. */
function LayoutSwitch() {
  const list = view.use((v) => v.layout === 'list');
  const label = t(list ? 'showAsTiles' : 'showAsList');
  return (
    <IconButton aria-label={label} title={label} onClick={() => showAs(list ? 'tiles' : 'list')} sx={{ width: 44, height: 44, color: 'text.secondary' }}>
      {list ? <GridViewOutlinedIcon /> : <ViewListOutlinedIcon />}
    </IconButton>
  );
}

const chosen = (group: ChoiceGroup): string => group.choices.find((c) => c.on)?.label ?? '';
const isGroup = (g: ChoiceGroup | null): g is ChoiceGroup => !!g;

export function Header({ shown, folders }: { shown: Shown; folders: readonly Folder[] }) {
  const place = view.use((v) => v.place);
  const folder = view.use((v) => v.folder);
  const filter = view.use((v) => v.filter);
  const choosing = view.use((v) => v.selected.size > 0);
  const group = library.use((s) => (place.at === 'group' ? groupOf(s, place.id) : undefined));
  const phone = usePhoneLayout();
  const narrow = useNarrowLayout();
  const [searching, setSearching] = useState(false);
  const height = useHeightVar('--qm-header');
  const name = usePlaceName(place);
  const path = pathTo(folders, folder);
  const groups = useChoiceGroups(shown);
  const list = place.at !== 'groups';
  const canFile = library.use((s) => canMakeFolder(s, place));
  const parent = path[path.length - 2] ?? null;
  const smallSearch = narrow && (searching || !!filter.text);
  const about = [group && !path.length ? groupNote(group) : '', shown.all.length ? t('filesAndSize', { n: shown.all.length, size: formatSize(totalSize(shown.all)) }) : ''].filter(Boolean).join(' · ');

  const title = (
    <Box sx={{ flex: 1, minWidth: 0 }}>
      {narrow && path.length ? (
        <Typography component="h1" noWrap dir="auto" sx={{ ...TITLE, lineHeight: 1.25 }}>
          {path[path.length - 1].name}
        </Typography>
      ) : narrow ? (
        <Box sx={{ display: 'flex', alignItems: 'center', minWidth: 0, gap: 1.25, '@media (max-width: 399.95px)': { gap: 1 } }}>
          {/* The name of the place needs the room more. */}
          <Logo size={28} sx={{ '@media (max-width: 399.95px)': { width: 24, height: 24 }, '@media (max-width: 339.95px)': { display: 'none' } }} />
          <PlaceSwitcher name={name} />
        </Box>
      ) : (
        <Path root={name} path={path} />
      )}
      {narrow && path.length ? (
        <Typography noWrap sx={{ fontSize: 13, color: 'text.secondary', lineHeight: 1.3 }}>
          {[name, ...path.slice(0, -1).map((f) => f.name)].join(' › ')}
        </Typography>
      ) : !narrow && about ? (
        <Typography noWrap sx={{ fontSize: 13, color: 'text.secondary', lineHeight: 1.3, mt: -0.25 }}>
          {about}
        </Typography>
      ) : null}
    </Box>
  );

  return (
    <Box component="header" ref={height} sx={{ position: 'sticky', top: 0, zIndex: 'appBar', bgcolor: (theme) => (theme.palette.mode === 'dark' ? 'background.default' : 'background.surface'), borderBottom: 1, borderColor: 'divider', pt: 'env(safe-area-inset-top, 0px)' }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: { xs: 0.5, md: 1 }, minHeight: { xs: 56, md: 68 }, px: { xs: 1.5, md: 3 }, maxWidth: PAGE_WIDTH }}>
        {choosing ? (
          <SelectionBar shown={shown} />
        ) : smallSearch ? (
          <SearchField place={path.length ? path[path.length - 1].name : name} onClose={() => setSearching(false)} />
        ) : (
          <>
            {narrow && path.length ? (
              <IconButton aria-label={t('back')} onClick={() => enter(parent?.id ?? null)} sx={{ width: 44, height: 44, ml: -1 }}>
                <ArrowBackIcon className="mirrored" />
              </IconButton>
            ) : null}
            {title}
            {!list ? null : narrow ? (
              <IconButton aria-label={t('search')} title={t('search')} onClick={() => setSearching(true)} sx={{ width: 44, height: 44, color: 'text.secondary' }}>
                <SearchIcon />
              </IconButton>
            ) : (
              <SearchField place={path.length ? path[path.length - 1].name : name} />
            )}
            {!list ? null : phone ? (
              <>
                <LayoutSwitch />
                <Choices label={t('viewOptions')} icon={<TuneIcon />} marked={!!filter.owner || filter.access !== 'all'} groups={[groups.owner, groups.access, groups.sort].filter(isGroup)} />
              </>
            ) : (
              <>
                {canFile ? (
                  <IconButton aria-label={t('newFolder')} title={t('newFolder')} onClick={() => show({ is: 'newFolder' })} sx={{ width: 44, height: 44, color: 'text.secondary' }}>
                    <CreateNewFolderOutlinedIcon />
                  </IconButton>
                ) : null}
                <LayoutSwitch />
              </>
            )}
            {narrow && !phone ? (
              <Button variant="contained" startIcon={<AddIcon />} onClick={pickFiles} sx={{ minHeight: 44, ml: 0.5, flexShrink: 0 }}>
                {t('addFiles')}
              </Button>
            ) : null}
          </>
        )}
      </Box>
      {list && shown.all.length ? (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, pb: { xs: 0.5, sm: 0.75 }, px: { xs: 0, sm: 1.5, md: 3 }, maxWidth: PAGE_WIDTH }}>
          <Chips shown={shown} />
          {phone ? null : (
            <>
              {[groups.owner, groups.access].filter(isGroup).length ? (
                <Choices label={t('viewOptions')} marked={!!filter.owner || filter.access !== 'all'} text={filter.owner || (filter.access !== 'all' ? t(filter.access === 'public' ? 'onlyPublic' : 'onlyPrivate') : chosen(groups.owner ?? (groups.access as ChoiceGroup)))} groups={[groups.owner, groups.access].filter(isGroup)} />
              ) : null}
              {narrow ? <Choices label={t('sortBy')} icon={<SortIcon />} groups={[groups.sort]} /> : <Choices label={t('sortBy')} text={chosen(groups.sort)} groups={[groups.sort]} />}
            </>
          )}
        </Box>
      ) : null}
    </Box>
  );
}
