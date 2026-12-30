import { Fragment, memo, useMemo, useState, type MouseEvent, type ReactNode } from 'react';
import { Box, ButtonBase, Checkbox, IconButton, Typography } from '@mui/material';
import type { SxProps, Theme } from '@mui/material/styles';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import { formatDay, formatSize } from '../files/format';
import { pathTo } from '../files/order';
import { keyOf, type FileEntry, type Folder } from '../files/types';
import { NARROW_MEDIA, SMALL_TILES_MEDIA, useMouse, useSmallTiles, useTightLayout } from '../hub/frame';
import { canArrange, isMine } from '../state/actions';
import { canChangeFolder } from '../state/library';
import { queue } from '../state/queue';
import type { Shown } from '../state/shown';
import { choose, enter, openFile, view } from '../state/view';
import { t, useLanguage } from '../text';
import { AccessIcon } from './Badge';
import { ActionMenu, type ActionMenuItem } from './common/ActionMenu';
import { dragged, OVER, useDrop } from './dragging';
import { fileMenu, folderMenu } from './fileMenu';
import { inSpot, Lines, type Spot } from './Lines';
import { FolderThumb, Thumb } from './Thumb';
import { useLongPress } from './useLongPress';

export interface ListProps {
  shown: Shown;
  folders: readonly Folder[];
  /** columns for who, when and how big; otherwise they stand in a second line */
  columns: boolean;
  /** whether it matters who a file is from: in a group, or with several names */
  withOwner: boolean;
}

/** "3.4 MB · Today · Mara Lind". When there is no room for all of it, the names get shorter, each at its own end. */
function Facts({ facts, names = [], size = 13 }: { facts: string[]; names?: string[]; size?: number }) {
  const first = facts.filter(Boolean).join(' · ');
  return (
    <Typography noWrap component="span" sx={{ display: 'flex', minWidth: 0, fontSize: size, color: 'text.secondary', whiteSpace: 'pre' }}>
      {first}
      {names.filter(Boolean).map((name, i) => (
        <Fragment key={i}>
          {first || i ? ' · ' : ''}
          <Box component="span" dir="auto" sx={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {name}
          </Box>
        </Fragment>
      ))}
    </Typography>
  );
}

/** Name, who, when, size, menu. */
const COLUMNS = 'minmax(0, 2.6fr) minmax(0, 1fr) 96px 84px 44px';

export const ownerText = (file: FileEntry, inGroup: boolean): string => (file.ownerLeft ? t('leftGroup', { name: file.owner }) : inGroup && isMine(file) ? t('you') : file.owner);

/** The three dots of a small tile stand beside its last line, in the corner of what can be hit, which is as large as ever. */
const IN_CORNER = { bottom: 0, alignItems: 'flex-end', justifyContent: 'flex-end', p: 0, pr: '1px', pb: '6.5px', '& svg': { fontSize: 17 }, '&:hover': { bgcolor: 'transparent', color: 'text.primary' }, '&:focus-visible svg': { outline: 2, outlineColor: 'primary.main', outlineOffset: -1, borderRadius: 0.5 } } as const;

function MoreButton({ name, items, small = false, sx }: { name: string; items: () => ActionMenuItem[]; small?: boolean; sx?: SxProps<Theme> }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  return (
    <>
      <IconButton
        aria-label={t('more', { name })}
        aria-haspopup="menu"
        aria-expanded={!!anchor}
        disableRipple={small}
        onClick={(e) => {
          e.stopPropagation();
          setAnchor(e.currentTarget);
        }}
        sx={[{ width: 44, height: 44, color: 'text.secondary' }, sx, small && IN_CORNER] as SxProps<Theme>}
      >
        <MoreVertIcon sx={{ fontSize: 20 }} />
      </IconButton>
      <ActionMenu anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)} items={anchor ? items() : []} title={name} />
    </>
  );
}

/** Opens, or chooses while something is chosen (or with Ctrl, Cmd and Shift). */
function useFileClick(file: FileEntry, order: readonly string[]) {
  const key = keyOf(file);
  const selected = view.use((v) => v.selected.has(key));
  const choosing = view.use((v) => v.selected.size > 0);
  const { handlers, wasLong } = useLongPress(() => choose(key, order));
  const onClick = (e: MouseEvent) => {
    if (wasLong()) return;
    if (e.shiftKey || e.ctrlKey || e.metaKey || choosing) choose(key, order, e.shiftKey);
    else openFile(key);
  };
  return { selected, choosing, onClick, handlers, toggle: (range: boolean) => choose(key, order, range) };
}

/** The tick box can be hit only while it can be seen: a finger on the small picture opens the file. */
const SHOWN = { opacity: 1, pointerEvents: 'auto' } as const;

const rowSx = (selected: boolean): SxProps<Theme> => ({
  position: 'relative',
  display: 'flex',
  alignItems: 'center',
  borderRadius: 1.5,
  bgcolor: selected ? 'action.selected' : 'transparent',
  '@media (hover: hover)': {
    '&:hover': { bgcolor: selected ? 'action.selected' : 'action.hover' },
    '&:hover .pick': SHOWN,
  },
  '& .pick:focus-within': SHOWN,
});

const LEAVING = { opacity: 0.5 } as const;

/** The tick box lies over the small picture: shown on hover, and everywhere while choosing. */
function Pick({ name, selected, choosing, onPick, size, children }: { name: string; selected: boolean; choosing: boolean; onPick: (range: boolean) => void; size: number; children: ReactNode }) {
  return (
    <Box sx={{ position: 'relative', width: size, height: size, flexShrink: 0, borderRadius: 1, overflow: 'hidden' }}>
      {children}
      <Box className="pick" sx={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', bgcolor: selected ? 'primary.main' : 'rgba(12, 14, 20, 0.55)', ...(selected || choosing ? SHOWN : { opacity: 0, pointerEvents: 'none' }), transition: 'opacity 120ms' }}>
        <Checkbox
          checked={selected}
          slotProps={{ input: { 'aria-label': t('selectFile', { name }) } }}
          onClick={(e) => {
            e.stopPropagation();
            onPick(e.shiftKey);
          }}
          onChange={() => undefined}
          sx={{ width: size, height: size, p: 0, color: '#fff', '&.Mui-checked': { color: 'primary.contrastText' } }}
        />
      </Box>
    </Box>
  );
}

interface FileProps extends Spot {
  file: FileEntry;
  shown: Shown;
  withOwner: boolean;
  where: string;
  inGroup: boolean;
  mouse: boolean;
  /** it is being deleted */
  leaving: boolean;
  /** a tile with little room */
  small: boolean;
}

/** One of the chosen files takes the others along, any other goes alone. */
function heldWith(file: FileEntry, shown: Shown): FileEntry[] {
  const { selected } = view.get();
  return selected.has(keyOf(file)) ? shown.files.filter((f) => selected.has(keyOf(f)) && canArrange(f)) : [file];
}

const drag = ({ file, shown, mouse }: FileProps) => (mouse && canArrange(file) ? dragged(() => ({ files: heldWith(file, shown), folders: [] })) : {});

/** Only what has changed is drawn again: a tick in a long list, or the rows that come in at its end. */
const FileRow = memo(function FileRow({ columns, ...props }: FileProps & { columns: boolean }) {
  const { file, shown, withOwner, where, inGroup, leaving } = props;
  const { selected, choosing, onClick, handlers, toggle } = useFileClick(file, shown.order);
  const owner = withOwner ? ownerText(file, inGroup) : '';
  return (
    <Box component="li" {...inSpot(props)} {...drag(props)} sx={[rowSx(selected), leaving && LEAVING] as SxProps<Theme>}>
      <Box sx={{ pl: 1, py: 0.75, position: 'relative', zIndex: 1 }} onClick={onClick}>
        <Pick name={file.name} selected={selected} choosing={choosing} onPick={toggle} size={44}>
          <Thumb file={file} />
        </Pick>
      </Box>
      <ButtonBase
        {...handlers}
        onClick={onClick}
        onContextMenu={(e) => {
          // A long touch opens the browser's own menu otherwise.
          if ((e.nativeEvent as unknown as { pointerType?: string }).pointerType === 'touch') e.preventDefault();
        }}
        aria-label={t('openFile', { name: file.name })}
        sx={{ flex: 1, minWidth: 0, minHeight: 58, px: 1.5, textAlign: 'start', justifyContent: 'flex-start', borderRadius: 1.5, display: 'grid', gridTemplateColumns: columns ? COLUMNS.replace(' 44px', '') : 'minmax(0, 1fr)', alignItems: 'center', columnGap: 2 }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Typography noWrap dir="auto" sx={{ fontSize: 15, fontWeight: 600, lineHeight: 1.35 }}>
            {file.name}
          </Typography>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, minWidth: 0 }}>
            <AccessIcon access={file.access} />
            {leaving ? <Facts facts={[t('leaving')]} /> : columns ? <Facts facts={[t(file.access === 'public' ? 'public' : file.access === 'private' ? 'private' : 'groupOnly')]} names={[where]} /> : <Facts facts={[formatSize(file.size), formatDay(file.at)]} names={[owner, where]} />}
          </Box>
        </Box>
        {columns ? (
          <>
            <Typography noWrap component="span" dir="auto" sx={{ fontSize: 14, color: 'text.secondary' }}>
              {owner}
            </Typography>
            <Typography noWrap component="span" sx={{ fontSize: 14, color: 'text.secondary' }}>
              {formatDay(file.at)}
            </Typography>
            <Typography noWrap component="span" sx={{ fontSize: 14, color: 'text.secondary', textAlign: 'end', fontVariantNumeric: 'tabular-nums' }}>
              {formatSize(file.size)}
            </Typography>
          </>
        ) : null}
      </ButtonBase>
      <MoreButton name={file.name} items={() => fileMenu(file)} sx={{ mr: 0.5 }} />
    </Box>
  );
});

/** How much lies in a folder, and in a group whose it is. */
const AboutFolder = ({ folder, count, inGroup, size }: { folder: Folder; count: number; inGroup: boolean; size?: number }) => (
  <Facts facts={[t('items', { n: count })]} names={[!inGroup ? '' : !folder.owner ? t('onlyYouSee') : canChangeFolder(folder) ? t('you') : folder.owner]} size={size} />
);
const TWO_LINES = { display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: 2, overflow: 'hidden', overflowWrap: 'anywhere' } as const;

interface FolderProps extends Spot {
  folder: Folder;
  count: number;
  inGroup: boolean;
  mouse: boolean;
}

const dragFolder = (folder: Folder, mouse: boolean) => (mouse && canChangeFolder(folder) ? dragged(() => ({ files: [], folders: [folder] })) : {});

const FolderRow = memo(function FolderRow({ folder, count, inGroup, mouse, ...spot }: FolderProps) {
  useLanguage();
  const { over, target } = useDrop(folder.id);
  return (
    <Box component="li" {...inSpot(spot)} {...target} {...dragFolder(folder, mouse)} sx={[rowSx(false), over && OVER] as SxProps<Theme>}>
      <ButtonBase onClick={() => enter(folder.id)} aria-label={t('openFolder', { name: folder.name })} sx={{ flex: 1, minWidth: 0, minHeight: 58, pl: 1, pr: 1.5, justifyContent: 'flex-start', textAlign: 'start', gap: 1.5, borderRadius: 1.5 }}>
        <Box sx={{ width: 44, height: 44, borderRadius: 1, overflow: 'hidden', flexShrink: 0 }}>
          <FolderThumb />
        </Box>
        <Box sx={{ minWidth: 0 }}>
          <Typography noWrap dir="auto" sx={{ fontSize: 15, fontWeight: 600, lineHeight: 1.35 }}>
            {folder.name}
          </Typography>
          <AboutFolder folder={folder} count={count} inGroup={inGroup} />
        </Box>
      </ButtonBase>
      {canChangeFolder(folder) ? <MoreButton name={folder.name} items={() => folderMenu(folder)} sx={{ mr: 0.5 }} /> : null}
    </Box>
  );
});

const FileTile = memo(function FileTile(props: FileProps) {
  const { file, shown, withOwner, where, inGroup, leaving, small } = props;
  const { selected, choosing, onClick, handlers, toggle } = useFileClick(file, shown.order);
  const owner = withOwner ? ownerText(file, inGroup) : '';
  // A small one has room for one thing: where it lies, who else it is from, or its day.
  const oneThing = leaving ? t('leaving') : where || (owner && !isMine(file) ? owner : formatDay(file.at));
  return (
    <Box component="li" {...inSpot(props)} {...drag(props)} sx={{ ...(leaving ? LEAVING : {}), position: 'relative', minWidth: 0, borderRadius: small ? 1.5 : 2, border: 1, borderColor: selected ? 'primary.main' : 'divider', bgcolor: selected ? 'action.selected' : 'background.paper', overflow: 'hidden', '@media (hover: hover)': { '&:hover': { borderColor: selected ? 'primary.main' : 'text.secondary' }, '&:hover .pick': SHOWN }, '& .pick:focus-within': SHOWN }}>
      <ButtonBase {...handlers} onClick={onClick} aria-label={t('openFile', { name: file.name })} sx={{ display: 'block', width: '100%', textAlign: 'start' }}>
        <Box sx={{ aspectRatio: '4 / 3' }}>
          <Thumb file={file} icon={small ? 32 : 40} />
        </Box>
        <Box sx={{ minWidth: 0, ...(small ? { px: 1, py: 0.75 } : { pl: 1.25, pr: 5, py: 1 }) }}>
          <Typography noWrap dir="auto" sx={{ fontSize: small ? 12.5 : 14, fontWeight: 600, lineHeight: 1.35 }}>
            {file.name}
          </Typography>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: small ? '3px' : 0.5, pr: small ? 1 : 0, minWidth: 0 }}>
            <AccessIcon access={file.access} size={small ? 13 : 14} />
            {small ? <Facts facts={[]} names={[oneThing]} size={12} /> : leaving ? <Facts facts={[t('leaving')]} size={12.5} /> : <Facts facts={[where ? '' : formatDay(file.at), withOwner ? '' : formatSize(file.size)]} names={[where, owner]} size={12.5} />}
          </Box>
        </Box>
      </ButtonBase>
      <Box sx={{ position: 'absolute', top: small ? 5 : 8, left: small ? 5 : 8 }}>
        <Pick name={file.name} selected={selected} choosing={choosing} onPick={toggle} size={32}>
          <span />
        </Pick>
      </Box>
      <MoreButton name={file.name} items={() => fileMenu(file)} small={small} sx={{ position: 'absolute', right: 0, bottom: 6 }} />
    </Box>
  );
});

const FolderTile = memo(function FolderTile({ folder, count, inGroup, mouse, ...spot }: FolderProps) {
  useLanguage();
  // With little room the name counts. Whose it is, the list says.
  const tight = useTightLayout();
  const { over, target } = useDrop(folder.id);
  return (
    <Box component="li" {...inSpot(spot)} {...target} {...dragFolder(folder, mouse)} sx={{ position: 'relative', minWidth: 0, borderRadius: 2, border: 1, borderColor: 'divider', bgcolor: 'background.paper', '@media (hover: hover)': { '&:hover': { borderColor: 'text.secondary' } }, ...(over ? OVER : {}) }}>
      <ButtonBase onClick={() => enter(folder.id)} aria-label={t('openFolder', { name: folder.name })} sx={{ width: '100%', minHeight: 60, pl: tight ? 0.75 : 1, pr: tight ? 4.25 : 5.5, gap: tight ? 1 : 1.25, justifyContent: 'flex-start', textAlign: 'start', borderRadius: 2 }}>
        <Box sx={{ width: tight ? 28 : 40, height: tight ? 28 : 40, borderRadius: 1, overflow: 'hidden', flexShrink: 0 }}>
          <FolderThumb />
        </Box>
        <Box sx={{ minWidth: 0 }}>
          <Typography dir="auto" sx={{ ...TWO_LINES, fontSize: 14, fontWeight: 600, lineHeight: 1.3 }}>
            {folder.name}
          </Typography>
          <AboutFolder folder={folder} count={count} inGroup={inGroup && !tight} size={tight ? 12 : 12.5} />
        </Box>
      </ButtonBase>
      {canChangeFolder(folder) ? <MoreButton name={folder.name} items={() => folderMenu(folder)} sx={{ position: 'absolute', right: 0, top: 8 }} /> : null}
    </Box>
  );
});

const Heading = ({ children }: { children: ReactNode }) => (
  <Typography component="h2" sx={{ px: 1, pt: 2, pb: 0.75, fontSize: 13, fontWeight: 600, color: 'text.secondary' }}>
    {children}
  </Typography>
);

const inRow = (min: string, gap: number) => ({ gap, gridTemplateColumns: `repeat(auto-fill, minmax(${min}, 1fr))` });
/** Their edge stands under that of the title. Rows stand out by as much, because they light up as a whole. */
const tiles = (wide: string, narrow: string, where: string) => ({ display: 'grid', mx: 1, ...inRow(wide, 1.5), [`@media ${where}`]: inRow(narrow, 1) });
/**
 * Three files in a row on a phone, four in Hub's side panel. Somebody who drags it wider sees them grow a little, from 105 px
 * to 175 at most, until there is room for one more: what a tile needs at least grows with the row, but more slowly.
 */
export const FILE_TILES = tiles('168px', 'clamp(104px, 52px + 12%, 168px)', SMALL_TILES_MEDIA);
const FOLDER_TILES = { ...tiles('190px', 'clamp(min(148px, 50% - 4px), 30%, 190px)', NARROW_MEDIA), mt: 1.5 };

/** How high each of them is: a row, a folder's tile, and a file's, with a picture of 4 to 3 above two lines of text. */
const ROW = () => 58;
const FOLDER_TILE = () => 62;
const FILE_TILE = (width: number) => (width - 2) * 0.75 + 56;
const SMALL_FILE_TILE = (width: number) => (width - 2) * 0.75 + 49;

export function FileList({ shown, folders, columns, withOwner }: ListProps) {
  const inTiles = view.use((v) => v.layout === 'tiles');
  const inGroup = view.use((v) => v.place.at === 'group');
  const mouse = useMouse();
  const small = useSmallTiles();
  const onTheirWay = queue.use((q) => q.items);
  const leaving = useMemo(() => new Set(onTheirWay.flatMap((i) => (i.job === 'delete' && (i.state === 'waiting' || i.state === 'sending') ? [keyOf(i.entry)] : []))), [onTheirWay]);
  // A search looks into the folders below, so a hit says where it lies.
  const where = (file: FileEntry) => (shown.filtered ? pathTo(folders, file.folder).map((f) => f.name).join(' › ') : '');

  const folderAt = (i: number, spot: Spot) => {
    const folder = shown.folders[i];
    const props = { ...spot, folder, count: shown.inFolder.get(folder.id) ?? 0, inGroup, mouse };
    return inTiles ? <FolderTile key={folder.id} {...props} /> : <FolderRow key={folder.id} {...props} />;
  };
  const fileAt = (files: readonly FileEntry[]) => (i: number, spot: Spot) => {
    const file = files[i];
    const key = keyOf(file);
    const props = { ...spot, file, shown, withOwner, where: where(file), inGroup, mouse, small, leaving: leaving.has(key) };
    return inTiles ? <FileTile key={key} {...props} /> : <FileRow key={key} {...props} columns={columns} />;
  };

  // Rows and tiles are not equally high, so each begins anew.
  return (
    <Fragment key={inTiles ? 'tiles' : 'rows'}>
      {shown.folders.length ? <Lines count={shown.folders.length} item={folderAt} height={inTiles ? FOLDER_TILE : ROW} label={t('folders')} sx={inTiles ? FOLDER_TILES : { mt: 1 }} /> : null}
      {shown.sections.map((s) => (
        <section key={s.title || 'all'} aria-label={s.title || undefined}>
          {s.title ? <Heading>{s.title}</Heading> : <Box sx={{ height: inTiles ? 12 : 8 }} />}
          <Lines count={s.files.length} item={fileAt(s.files)} height={inTiles ? (small ? SMALL_FILE_TILE : FILE_TILE) : ROW} sx={inTiles ? FILE_TILES : undefined} />
        </section>
      ))}
    </Fragment>
  );
}
