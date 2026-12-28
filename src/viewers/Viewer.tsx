import { Suspense, useEffect, useRef, useState, type TouchEvent } from 'react';
import { Box, Dialog, IconButton, Typography } from '@mui/material';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import CloseIcon from '@mui/icons-material/Close';
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined';
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import InsertDriveFileOutlinedIcon from '@mui/icons-material/InsertDriveFileOutlined';
import LanguageOutlinedIcon from '@mui/icons-material/LanguageOutlined';
import LinkOutlinedIcon from '@mui/icons-material/LinkOutlined';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import { ActionMenu } from '../components/common/ActionMenu';
import { ErrorBoundary } from '../components/common/ErrorBoundary';
import { PageLoader } from '../components/common/PageLoader';
import { ProgressLine } from '../components/common/ProgressLine';
import { ownerText } from '../components/FileList';
import { fileMenu } from '../components/fileMenu';
import { Thumb } from '../components/Thumb';
import { formatSize } from '../files/format';
import { kindOf, typeOf } from '../files/kinds';
import { keyOf, type FileEntry } from '../files/types';
import { usePhoneLayout } from '../hub/frame';
import { lazyWithRetry } from '../lib/lazyWithRetry';
import { contentOf } from '../source/current';
import { copyLink, isMine, saveToDisk } from '../state/actions';
import { library, shelfOf } from '../state/library';
import { useShown } from '../state/shown';
import { openFile, show, view } from '../state/view';
import { t } from '../text';
import { useTask } from './useTask';
import { MediaView } from './views/MediaView';
import { PictureView } from './views/PictureView';
import { TextView } from './views/TextView';
import { ViewMessage } from './ViewMessage';

const PdfView = lazyWithRetry(() => import('./views/PdfView'));

const TEXT = /^text\/|json|xml/;

function Opening({ part }: { part: number }) {
  return (
    <Box role="status" sx={{ m: 'auto', width: 240, textAlign: 'center' }}>
      <Typography sx={{ mb: 1.5, fontSize: 14, color: 'text.secondary' }}>{part > 0 ? t('openingPart', { percent: Math.round(part * 100) }) : t('opening')}</Typography>
      <ProgressLine value={part > 0 ? part : -1} label={t('opening')} />
    </Box>
  );
}

function Content({ file }: { file: FileEntry }) {
  const [part, setPart] = useState(0);
  const [state, retry] = useTask(keyOf(file), () => contentOf(file, setPart));
  const kind = kindOf(file);
  const type = typeOf(file.name, file.type);
  const onSave = () => void saveToDisk([file]);

  if (kind === 'page') return <ViewMessage error={false} icon={<LanguageOutlinedIcon />} title={t('pageElsewhere')} body={t('pageElsewhereBody')} />;
  const readable = kind !== 'other' && (kind !== 'document' || type === 'application/pdf' || TEXT.test(type));
  if (!readable) return <ViewMessage error={false} icon={<InsertDriveFileOutlinedIcon />} title={t('noViewer')} body={t('noViewerBody')} onSave={onSave} />;
  if (state.status === 'loading') return <Opening part={part} />;
  if (state.status === 'error') return <ViewMessage title={t('notOpened')} body={t('notHere')} onRetry={retry} />;

  const props = { blob: state.value, name: file.name, onSave };
  if (kind === 'picture') return <PictureView {...props} />;
  if (kind === 'video' && !state.value.type.startsWith('video/')) {
    return (
      <ViewMessage
        error={false}
        icon={
          <Box sx={{ width: 'min(420px, 80vw)', aspectRatio: '3 / 2', borderRadius: 2, overflow: 'hidden' }}>
            <Thumb file={file} icon={44} />
          </Box>
        }
        title={t('noFilm')}
      />
    );
  }
  if (kind === 'video' || kind === 'sound') return <MediaView {...props} sound={kind === 'sound'} />;
  if (type === 'application/pdf') return <PdfView {...props} fromSomeoneElse={!isMine(file)} />;
  return <TextView {...props} />;
}

/** One file over the whole window, and the way to the one before and after it. */
export function Viewer() {
  const key = view.use((v) => v.open);
  const place = view.use((v) => v.place);
  const covered = view.use((v) => !!v.dialog);
  const list = library.use((s) => shelfOf(s, place).list);
  const shown = useShown();
  const phone = usePhoneLayout();
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);

  const file = key ? (shown.files.find((f) => keyOf(f) === key) ?? list?.files.find((f) => keyOf(f) === key)) : undefined;
  const at = key ? shown.order.indexOf(key) : -1;
  const previous = at > 0 ? shown.order[at - 1] : undefined;
  const next = at >= 0 ? shown.order[at + 1] : undefined;

  useEffect(() => {
    if (!file || covered) return;
    const onKey = (e: KeyboardEvent) => {
      // A player and a zoomed page use the arrows themselves.
      if (e.altKey || e.ctrlKey || e.metaKey || (e.target instanceof Element && e.target.closest('audio, video, input, [data-no-swipe]'))) return;
      const to = e.key === 'ArrowLeft' ? previous : e.key === 'ArrowRight' ? next : undefined;
      if (to) openFile(to);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [file, covered, previous, next]);

  if (!file) return null;

  const onTouchStart = (e: TouchEvent) => {
    const free = e.touches.length === 1 && !(e.target instanceof Element && e.target.closest('audio, video, [data-no-swipe], [role=toolbar], .table'));
    touch.current = free ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
  };
  const onTouchEnd = (e: TouchEvent) => {
    const from = touch.current;
    touch.current = null;
    if (!from || e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - from.x;
    const dy = e.changedTouches[0].clientY - from.y;
    if (Math.abs(dx) < 64 || Math.abs(dy) > Math.abs(dx) / 2) return;
    const to = dx > 0 ? previous : next;
    if (to) openFile(to);
  };

  const button = { width: 44, height: 44 } as const;
  const actions = [
    { key: 'save', label: t('save'), icon: <DownloadOutlinedIcon />, run: () => void saveToDisk([file]) },
    { key: 'link', label: t('copyLink'), icon: <LinkOutlinedIcon />, run: () => void copyLink(file) },
    { key: 'details', label: t('details'), icon: <InfoOutlinedIcon />, run: () => show({ is: 'details', file }) },
    ...(isMine(file) ? [{ key: 'delete', label: t('remove'), icon: <DeleteOutlinedIcon />, run: () => show({ is: 'delete', files: [file] }) }] : []),
  ];

  return (
    <Dialog open fullScreen transitionDuration={0} onClose={() => openFile(null)} slotProps={{ paper: { 'aria-label': file.name, sx: { height: 'var(--qm-height)', display: 'flex', flexDirection: 'column', bgcolor: 'background.default' } } }}>
      <Box component="header" sx={{ display: 'flex', alignItems: 'center', gap: { xs: 0, sm: 0.5 }, px: { xs: 0.5, sm: 1 }, pt: 'env(safe-area-inset-top, 0px)', minHeight: 56, bgcolor: 'background.paper', borderBottom: 1, borderColor: 'divider', flexShrink: 0 }}>
        <IconButton aria-label={t('close')} title={t('close')} onClick={() => openFile(null)} sx={button}>
          <CloseIcon />
        </IconButton>
        <Box sx={{ flex: 1, minWidth: 0, px: 0.5 }}>
          <Typography component="h1" noWrap sx={{ fontSize: 15.5, fontWeight: 650, lineHeight: 1.3 }}>
            {file.name}
          </Typography>
          <Typography noWrap sx={{ fontSize: 13, lineHeight: 1.3, color: 'text.secondary' }}>
            {[formatSize(file.size), file.group === undefined && !phone ? '' : ownerText(file, true), at >= 0 && !phone ? t('viewer', { i: at + 1, all: shown.order.length }) : ''].filter(Boolean).join(' · ')}
          </Typography>
        </Box>
        {at >= 0 && shown.order.length > 1 ? (
          <>
            <IconButton aria-label={t('previous')} title={t('previous')} disabled={!previous} onClick={() => previous && openFile(previous)} sx={button}>
              <ChevronLeftIcon />
            </IconButton>
            <IconButton aria-label={t('next')} title={t('next')} disabled={!next} onClick={() => next && openFile(next)} sx={button}>
              <ChevronRightIcon />
            </IconButton>
          </>
        ) : null}
        {phone ? (
          <IconButton aria-label={t('more', { name: file.name })} aria-haspopup="menu" onClick={(e) => setMenu(e.currentTarget)} sx={button}>
            <MoreVertIcon />
          </IconButton>
        ) : (
          actions.map((a) => (
            <IconButton key={a.key} aria-label={a.label} title={a.label} onClick={a.run} sx={button}>
              {a.icon}
            </IconButton>
          ))
        )}
        <ActionMenu anchorEl={menu} open={!!menu} onClose={() => setMenu(null)} title={file.name} items={fileMenu(file).filter((i) => i.key !== 'open')} />
      </Box>
      <Box component="main" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd} sx={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        <ErrorBoundary resetKey={key ?? ''}>
          <Suspense fallback={<PageLoader label={t('opening')} />}>
            <Content key={key} file={file} />
          </Suspense>
        </ErrorBoundary>
      </Box>
    </Dialog>
  );
}
