import { useState, type MouseEvent, type ReactNode } from 'react';
import { Box, ButtonBase, Checkbox, IconButton, Typography } from '@mui/material';
import type { SxProps, Theme } from '@mui/material/styles';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import { formatDay, formatSize } from '../files/format';
import { pathTo } from '../files/order';
import { keyOf, type FileEntry, type Folder } from '../files/types';
import { useMouse } from '../hub/frame';
import { canArrange, isMine } from '../state/actions';
import { canChangeFolder } from '../state/library';
import type { Shown } from '../state/shown';
import { choose, enter, openFile, view } from '../state/view';
import { t } from '../text';
import { AccessIcon } from './Badge';
import { ActionMenu, type ActionMenuItem } from './common/ActionMenu';
import { dragged, OVER, useDrop } from './dragging';
import { fileMenu, folderMenu } from './fileMenu';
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

/** Name, who, when, size, menu. */
const COLUMNS = 'minmax(0, 2.6fr) minmax(0, 1fr) 96px 84px 44px';

export const ownerText = (file: FileEntry, inGroup: boolean): string => (file.ownerLeft ? t('leftGroup', { name: file.owner }) : inGroup && isMine(file) ? t('you') : file.owner);

function MoreButton({ name, items, sx }: { name: string; items: () => ActionMenuItem[]; sx?: SxProps<Theme> }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  return (
    <>
      <IconButton
        aria-label={t('more', { name })}
        aria-haspopup="menu"
        aria-expanded={!!anchor}
        onClick={(e) => {
          e.stopPropagation();
          setAnchor(e.currentTarget);
        }}
        sx={{ width: 44, height: 44, color: 'text.secondary', ...sx }}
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

interface FileProps {
  file: FileEntry;
  order: readonly string[];
  withOwner: boolean;
  where: string;
  inGroup: boolean;
  /** what goes along when it is dragged; nothing where it can't be */
  held?: () => FileEntry[];
}

const drag = (held?: () => FileEntry[]) => (held ? dragged(() => ({ files: held(), folders: [] })) : {});

function FileRow({ file, order, columns, withOwner, where, inGroup, held }: FileProps & { columns: boolean }) {
  const { selected, choosing, onClick, handlers, toggle } = useFileClick(file, order);
  const small = [formatSize(file.size), formatDay(file.at), withOwner ? ownerText(file, inGroup) : '', where].filter(Boolean).join(' · ');
  return (
    <Box component="li" {...drag(held)} sx={rowSx(selected)}>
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
          <Typography noWrap sx={{ fontSize: 15, fontWeight: 600, lineHeight: 1.35 }}>
            {file.name}
          </Typography>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, minWidth: 0 }}>
            <AccessIcon access={file.access} />
            <Typography noWrap component="span" sx={{ fontSize: 13, color: 'text.secondary' }}>
              {columns ? [t(file.access === 'public' ? 'public' : file.access === 'private' ? 'private' : 'groupOnly'), where].filter(Boolean).join(' · ') : small}
            </Typography>
          </Box>
        </Box>
        {columns ? (
          <>
            <Typography noWrap component="span" sx={{ fontSize: 14, color: 'text.secondary' }}>
              {withOwner ? ownerText(file, inGroup) : ''}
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
}

/** How much lies in a folder, and in a group whose it is. */
const aboutFolder = (folder: Folder, count: number, inGroup: boolean): string =>
  [t('itemsInFolder', { n: count }), !inGroup ? '' : !folder.owner ? t('onlyYouSee') : canChangeFolder(folder) ? t('you') : folder.owner].filter(Boolean).join(' · ');

interface FolderProps {
  folder: Folder;
  count: number;
  inGroup: boolean;
  mouse: boolean;
}

const dragFolder = (folder: Folder, mouse: boolean) => (mouse && canChangeFolder(folder) ? dragged(() => ({ files: [], folders: [folder] })) : {});

function FolderRow({ folder, count, inGroup, mouse }: FolderProps) {
  const { over, target } = useDrop(folder.id);
  return (
    <Box component="li" {...target} {...dragFolder(folder, mouse)} sx={[rowSx(false), over && OVER] as SxProps<Theme>}>
      <ButtonBase onClick={() => enter(folder.id)} aria-label={t('openFolder', { name: folder.name })} sx={{ flex: 1, minWidth: 0, minHeight: 58, pl: 1, pr: 1.5, justifyContent: 'flex-start', textAlign: 'start', gap: 1.5, borderRadius: 1.5 }}>
        <Box sx={{ width: 44, height: 44, borderRadius: 1, overflow: 'hidden', flexShrink: 0 }}>
          <FolderThumb />
        </Box>
        <Box sx={{ minWidth: 0 }}>
          <Typography noWrap sx={{ fontSize: 15, fontWeight: 600, lineHeight: 1.35 }}>
            {folder.name}
          </Typography>
          <Typography noWrap sx={{ fontSize: 13, color: 'text.secondary' }}>
            {aboutFolder(folder, count, inGroup)}
          </Typography>
        </Box>
      </ButtonBase>
      {canChangeFolder(folder) ? <MoreButton name={folder.name} items={() => folderMenu(folder)} sx={{ mr: 0.5 }} /> : null}
    </Box>
  );
}

function FileTile({ file, order, withOwner, where, inGroup, held }: FileProps) {
  const { selected, choosing, onClick, handlers, toggle } = useFileClick(file, order);
  return (
    <Box component="li" {...drag(held)} sx={{ position: 'relative', minWidth: 0, borderRadius: 2, border: 1, borderColor: selected ? 'primary.main' : 'divider', bgcolor: selected ? 'action.selected' : 'background.paper', overflow: 'hidden', '@media (hover: hover)': { '&:hover': { borderColor: selected ? 'primary.main' : 'text.secondary' }, '&:hover .pick': SHOWN }, '& .pick:focus-within': SHOWN }}>
      <ButtonBase {...handlers} onClick={onClick} aria-label={t('openFile', { name: file.name })} sx={{ display: 'block', width: '100%', textAlign: 'start' }}>
        <Box sx={{ aspectRatio: '4 / 3' }}>
          <Thumb file={file} icon={40} />
        </Box>
        <Box sx={{ pl: 1.25, pr: 5, py: 1, minWidth: 0 }}>
          <Typography noWrap sx={{ fontSize: 14, fontWeight: 600, lineHeight: 1.35 }}>
            {file.name}
          </Typography>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, minWidth: 0 }}>
            <AccessIcon access={file.access} size={14} />
            <Typography noWrap component="span" sx={{ fontSize: 12.5, color: 'text.secondary' }}>
              {[where || formatDay(file.at), withOwner ? ownerText(file, inGroup) : formatSize(file.size)].join(' · ')}
            </Typography>
          </Box>
        </Box>
      </ButtonBase>
      <Box sx={{ position: 'absolute', top: 8, left: 8 }}>
        <Pick name={file.name} selected={selected} choosing={choosing} onPick={toggle} size={32}>
          <span />
        </Pick>
      </Box>
      <MoreButton name={file.name} items={() => fileMenu(file)} sx={{ position: 'absolute', right: 0, bottom: 6 }} />
    </Box>
  );
}

function FolderTile({ folder, count, inGroup, mouse }: FolderProps) {
  const { over, target } = useDrop(folder.id);
  return (
    <Box component="li" {...target} {...dragFolder(folder, mouse)} sx={{ position: 'relative', minWidth: 0, borderRadius: 2, border: 1, borderColor: 'divider', bgcolor: 'background.paper', '@media (hover: hover)': { '&:hover': { borderColor: 'text.secondary' } }, ...(over ? OVER : {}) }}>
      <ButtonBase onClick={() => enter(folder.id)} aria-label={t('openFolder', { name: folder.name })} sx={{ width: '100%', minHeight: 60, pl: 1, pr: 5.5, gap: 1.25, justifyContent: 'flex-start', textAlign: 'start', borderRadius: 2 }}>
        <Box sx={{ width: 40, height: 40, borderRadius: 1, overflow: 'hidden', flexShrink: 0 }}>
          <FolderThumb />
        </Box>
        <Box sx={{ minWidth: 0 }}>
          <Typography noWrap sx={{ fontSize: 14, fontWeight: 600, lineHeight: 1.35 }}>
            {folder.name}
          </Typography>
          <Typography noWrap sx={{ fontSize: 12.5, color: 'text.secondary' }}>
            {aboutFolder(folder, count, inGroup)}
          </Typography>
        </Box>
      </ButtonBase>
      {canChangeFolder(folder) ? <MoreButton name={folder.name} items={() => folderMenu(folder)} sx={{ position: 'absolute', right: 0, top: 8 }} /> : null}
    </Box>
  );
}

const Heading = ({ children }: { children: ReactNode }) => (
  <Typography component="h2" sx={{ px: 1, pt: 2, pb: 0.75, fontSize: 13, fontWeight: 600, color: 'text.secondary' }}>
    {children}
  </Typography>
);

const plainList = { listStyle: 'none', m: 0, p: 0 } as const;
const tiles = (min: number) => ({ ...plainList, display: 'grid', gridTemplateColumns: `repeat(auto-fill, minmax(min(${min}px, calc(50% - 6px)), 1fr))`, gap: 1.5 });

export function FileList({ shown, folders, columns, withOwner }: ListProps) {
  const layout = view.use((v) => v.layout);
  const inGroup = view.use((v) => v.place.at === 'group');
  const mouse = useMouse();
  // One of the chosen files takes the others along, any other goes alone.
  const heldWith = (file: FileEntry) => {
    if (!mouse || !canArrange(file)) return undefined;
    return () => {
      const { selected } = view.get();
      return selected.has(keyOf(file)) ? shown.files.filter((f) => selected.has(keyOf(f)) && canArrange(f)) : [file];
    };
  };
  const countIn = (id: string) => shown.all.filter((f) => f.folder === id).length + folders.filter((f) => f.parent === id).length;
  // A search looks into the folders below, so a hit says where it lies.
  const where = (file: FileEntry) => (shown.filtered ? pathTo(folders, file.folder).map((f) => f.name).join(' › ') : '');

  if (layout === 'tiles') {
    return (
      <>
        {shown.folders.length ? (
          <Box component="ul" aria-label={t('folders')} sx={{ ...tiles(190), pt: 1.5 }}>
            {shown.folders.map((f) => (
              <FolderTile key={f.id} folder={f} count={countIn(f.id)} inGroup={inGroup} mouse={mouse} />
            ))}
          </Box>
        ) : null}
        {shown.sections.map((s) => (
          <section key={s.title || 'all'} aria-label={s.title || undefined}>
            {s.title ? <Heading>{s.title}</Heading> : <Box sx={{ height: 12 }} />}
            <Box component="ul" sx={tiles(168)}>
              {s.files.map((f) => (
                <FileTile key={keyOf(f)} file={f} order={shown.order} withOwner={withOwner} where={where(f)} inGroup={inGroup} held={heldWith(f)} />
              ))}
            </Box>
          </section>
        ))}
      </>
    );
  }

  return (
    <>
      {shown.folders.length ? (
        <Box component="ul" aria-label={t('folders')} sx={{ ...plainList, pt: 1 }}>
          {shown.folders.map((f) => (
            <FolderRow key={f.id} folder={f} count={countIn(f.id)} inGroup={inGroup} mouse={mouse} />
          ))}
        </Box>
      ) : null}
      {shown.sections.map((s) => (
        <section key={s.title || 'all'} aria-label={s.title || undefined}>
          {s.title ? <Heading>{s.title}</Heading> : <Box sx={{ height: 8 }} />}
          <Box component="ul" sx={plainList}>
            {s.files.map((f) => (
              <FileRow key={keyOf(f)} file={f} order={shown.order} columns={columns} withOwner={withOwner} where={where(f)} inGroup={inGroup} held={heldWith(f)} />
            ))}
          </Box>
        </section>
      ))}
    </>
  );
}
