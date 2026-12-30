import { Suspense, useEffect, useRef, useState, type TouchEvent } from 'react';
import { Box, Button, Dialog, IconButton, Typography } from '@mui/material';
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
import { keyOf, type FileEntry, type Kind } from '../files/types';
import { usePhoneLayout } from '../hub/frame';
import { lazyWithRetry } from '../lib/lazyWithRetry';
import { contentOf, theSource, turnOf } from '../source/current';
import { reasonOf, type Reason } from '../source/source';
import { canDelete, canSave, copyLink, isMine, saveToDisk, visit } from '../state/actions';
import { learnType, library, shelfOf } from '../state/library';
import { REASON_TEXT } from '../state/reasons';
import { useShown } from '../state/shown';
import { openFile, show, view } from '../state/view';
import { fromRight, t } from '../text';
import { GUESS_MAX_BYTES } from './limits';
import { useTask } from './useTask';
import { MediaView } from './views/MediaView';
import { PictureView } from './views/PictureView';
import { TextView } from './views/TextView';
import { ViewMessage } from './ViewMessage';

const PdfView = lazyWithRetry(() => import('./views/PdfView'));

/** What a file is shown with. 'unknown': only its content can tell. */
type Look = 'picture' | 'film' | 'sound' | 'pdf' | 'text' | 'none' | 'unknown';

function lookOf(said: string, kind: Kind = 'other'): Look {
  const type = said.split(';')[0].trim();
  if (!type) return kind === 'video' ? 'film' : kind === 'sound' ? 'sound' : 'unknown';
  if (type === 'application/pdf') return 'pdf';
  if (type.startsWith('image/')) return 'picture';
  if (type.startsWith('video/')) return 'film';
  if (type.startsWith('audio/')) return 'sound';
  return /^(text\/.*|application\/(json|xml|[\w.-]+\+(json|xml)))$/.test(type) ? 'text' : 'none';
}

function Opening({ part }: { part: number }) {
  return (
    <Box role="status" sx={{ m: 'auto', width: 240, textAlign: 'center' }}>
      <Typography sx={{ mb: 1.5, fontSize: 14, color: 'text.secondary' }}>{part > 0 ? t('openingPart', { percent: Math.round(part * 100) }) : t('opening')}</Typography>
      <ProgressLine value={part > 0 ? part : -1} label={t('opening')} />
    </Box>
  );
}

const NoViewer = ({ onSave }: { onSave: () => void }) => <ViewMessage error={false} icon={<InsertDriveFileOutlinedIcon />} title={t('noViewer')} body={t('openElsewhere')} onSave={onSave} />;

/** These can change by themselves, so trying again may help. */
const MAY_PASS: readonly Reason[] = ['node', 'waiting', 'unknown'];

function Loaded({ file, look, onSave }: { file: FileEntry; look: Look; onSave: () => void }) {
  const [part, setPart] = useState(0);
  const [state, retry] = useTask(keyOf(file), async (signal): Promise<Blob | string> => {
    const address = look === 'film' || look === 'sound' ? await theSource().asItIs?.(file, signal, setPart) : null;
    return address ?? contentOf(file, setPart, signal);
  });

  // A private file nobody knew anything about turned out to be a picture: the list may say so, too.
  const found = look === 'unknown' && state.status === 'ready' && state.value instanceof Blob ? state.value.type : '';
  const latest = useRef(file);
  useEffect(() => {
    latest.current = file;
  });
  useEffect(() => {
    if (found) learnType(latest.current, found);
  }, [found]);

  if (state.status === 'loading') return <Opening part={part} />;
  if (state.status === 'error') {
    const reason = reasonOf(state.error);
    return <ViewMessage title={t('notOpened')} body={t(REASON_TEXT[reason])} onRetry={MAY_PASS.includes(reason) ? retry : undefined} />;
  }
  const from = state.value;
  const shown = look === 'unknown' && from instanceof Blob ? lookOf(from.type) : look;
  if (theSource().madeUp && shown === 'film' && from instanceof Blob && !from.type.startsWith('video/')) {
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
  if (shown === 'film' || shown === 'sound') return <MediaView from={from} size={file.size} name={file.name} onSave={onSave} sound={shown === 'sound'} />;
  if (typeof from === 'string') return <NoViewer onSave={onSave} />;
  const props = { blob: from, name: file.name, onSave };
  if (shown === 'picture') return <PictureView {...props} />;
  if (shown === 'pdf') return <PdfView {...props} fromSomeoneElse={!isMine(file)} />;
  if (shown === 'text') return <TextView {...props} />;
  return <NoViewer onSave={onSave} />;
}

function Content({ file }: { file: FileEntry }) {
  const kind = kindOf(file);
  // Decided once: what comes to light on the way must not start it anew.
  const [look] = useState(() => lookOf(typeOf(file.name, file.type), kind));
  const onSave = () => void saveToDisk([file]);

  if (kind === 'page') {
    const real = !theSource().madeUp;
    return (
      <ViewMessage
        error={false}
        icon={<LanguageOutlinedIcon />}
        title={t('pageElsewhere')}
        body={real ? undefined : t('pageMadeUp')}
        action={
          real ? (
            <Button variant="contained" onClick={() => void visit(file)}>
              {t('open')}
            </Button>
          ) : undefined
        }
      />
    );
  }
  if (look === 'none' || (look === 'unknown' && file.size > GUESS_MAX_BYTES)) return <NoViewer onSave={onSave} />;
  return <Loaded file={file} look={look} onSave={onSave} />;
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
      const [back, on] = fromRight() ? ['ArrowRight', 'ArrowLeft'] : ['ArrowLeft', 'ArrowRight'];
      const to = e.key === back ? previous : e.key === on ? next : undefined;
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
    const to = dx > 0 !== fromRight() ? previous : next;
    if (to) openFile(to);
  };

  const button = { width: 44, height: 44 } as const;
  const actions = [
    ...(canSave(file) ? [{ key: 'save', label: t('save'), icon: <DownloadOutlinedIcon />, run: () => void saveToDisk([file]) }] : []),
    { key: 'link', label: t('copyLink'), icon: <LinkOutlinedIcon />, run: () => void copyLink(file) },
    { key: 'details', label: t('details'), icon: <InfoOutlinedIcon />, run: () => show({ is: 'details', file }) },
    ...(canDelete(file) ? [{ key: 'delete', label: t('remove'), icon: <DeleteOutlinedIcon />, run: () => show({ is: 'delete', files: [file] }) }] : []),
  ];

  return (
    <Dialog open fullScreen transitionDuration={0} onClose={() => openFile(null)} slotProps={{ paper: { 'aria-label': file.name, sx: { height: 'var(--qm-height)', display: 'flex', flexDirection: 'column', bgcolor: 'background.default' } } }}>
      <Box component="header" sx={{ display: 'flex', alignItems: 'center', gap: { xs: 0, sm: 0.5 }, px: { xs: 0.5, sm: 1 }, pt: 'env(safe-area-inset-top, 0px)', minHeight: 56, bgcolor: 'background.paper', borderBottom: 1, borderColor: 'divider', flexShrink: 0 }}>
        <IconButton aria-label={t('close')} title={t('close')} onClick={() => openFile(null)} sx={button}>
          <CloseIcon />
        </IconButton>
        <Box sx={{ flex: 1, minWidth: 0, px: 0.5 }}>
          <Typography component="h1" noWrap dir="auto" sx={{ fontSize: 15.5, fontWeight: 650, lineHeight: 1.3 }}>
            {file.name}
          </Typography>
          <Typography noWrap sx={{ fontSize: 13, lineHeight: 1.3, color: 'text.secondary' }}>
            {[formatSize(file.size), file.group === undefined && !phone ? '' : ownerText(file, true), at >= 0 && !phone ? t('viewer', { i: at + 1, all: shown.order.length }) : ''].filter(Boolean).join(' · ')}
          </Typography>
        </Box>
        {at >= 0 && shown.order.length > 1 ? (
          <>
            <IconButton aria-label={t('previous')} title={t('previous')} disabled={!previous} onClick={() => previous && openFile(previous)} sx={button}>
              <ChevronLeftIcon className="mirrored" />
            </IconButton>
            <IconButton aria-label={t('next')} title={t('next')} disabled={!next} onClick={() => next && openFile(next)} sx={button}>
              <ChevronRightIcon className="mirrored" />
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
            <Content key={`${key}#${turnOf(file)}`} file={file} />
          </Suspense>
        </ErrorBoundary>
      </Box>
    </Dialog>
  );
}
