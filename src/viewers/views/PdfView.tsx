import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Box, Typography } from '@mui/material';
import AddOutlinedIcon from '@mui/icons-material/AddOutlined';
import ChevronLeftOutlinedIcon from '@mui/icons-material/ChevronLeftOutlined';
import ChevronRightOutlinedIcon from '@mui/icons-material/ChevronRightOutlined';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import PictureAsPdfOutlinedIcon from '@mui/icons-material/PictureAsPdfOutlined';
import RemoveOutlinedIcon from '@mui/icons-material/RemoveOutlined';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { PageLoader } from '../../components/common/PageLoader';
import { PDF_MAX_PAGES } from '../limits';
import { openPdf, PdfOpenError } from '../pdf/loadPdf';
import { ReaderButton, ReaderGroup, ReaderLabel, ReaderToolbar } from '../ReaderToolbar';
import { listed, t } from '../../text';
import type { ViewProps } from '../types';
import { useReaderGestures, type ReaderPoint } from '../useReaderGestures';
import { useTask } from '../useTask';
import { ViewMessage } from '../ViewMessage';
import { canvasPixelRatio, clampZoom, PDF_ZOOM_MAX, PDF_ZOOM_MIN, PDF_ZOOM_STEPS, scrollAfterZoom, stepZoom } from '../zoom';

const PAD = 12;
const GAP = 12;
/** At 100 % a page fills the width, up to this, so a wide screen stays readable. */
const FIT_MAX_WIDTH = 1000;

/** PDFs with the bundled pdf.js: pages drawn as they scroll near, zoom, page indicator. */
export default function PdfView({ blob, onSave, name, fromSomeoneElse = false }: ViewProps) {
  const [state, retry] = useTask(blob, (signal) => openPdf(blob, signal, fromSomeoneElse));
  if (state.status === 'loading') return <PageLoader label={t('pdfOpening')} />;
  if (state.status === 'error') {
    const e = state.error;
    const password = e instanceof PdfOpenError && e.reason === 'password';
    return (
      <ViewMessage
        icon={password ? <LockOutlinedIcon /> : <PictureAsPdfOutlinedIcon />}
        title={password ? t('pdfPassword') : t('pdfNotOpened')}
        body={password ? t('openElsewhere') : e instanceof Error ? e.message : undefined}
        onRetry={password || (e instanceof PdfOpenError && e.reason === 'invalid') ? undefined : retry}
        onSave={onSave}
      />
    );
  }
  return <PdfPages doc={state.value.doc} name={name} incomplete={state.value.incomplete} />;
}

interface PageSize {
  w: number;
  h: number;
}
const A4: PageSize = { w: 595, h: 842 };

function PdfPages({ doc, name, incomplete }: { doc: PDFDocumentProxy; name: string; incomplete: boolean }) {
  const numPages = doc.numPages;
  // Each page is an element (only drawing is lazy), so a 100,000-page file shows its first pages.
  const shown = Math.min(numPages, PDF_MAX_PAGES);
  const [scroller, setScrollerState] = useState<HTMLDivElement | null>(null);
  // The same element for imperative scrolling (state values must not be mutated).
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const setScroller = useCallback((el: HTMLDivElement | null) => {
    scrollerRef.current = el;
    setScrollerState(el);
  }, []);
  const [width, setWidth] = useState(0);
  const [zoom, setZoom] = useState(100);
  const [first, setFirst] = useState<PageSize | null>(null);
  const [sizes, setSizes] = useState<Record<number, PageSize>>({});
  const [near, setNear] = useState<ReadonlySet<number>>(() => new Set([0]));
  const [current, setCurrent] = useState(1);
  const [pinch, setPinch] = useState<{ ratio: number; ox: number; oy: number } | null>(null);
  const pageEls = useRef<(HTMLElement | null)[]>([]);
  const content = useRef<HTMLDivElement>(null);
  const pendingScroll = useRef<{ left: number; top: number } | null>(null);
  const zoomRef = useRef(zoom);
  useEffect(() => {
    zoomRef.current = zoom;
  });

  useEffect(() => {
    let alive = true;
    void doc.getPage(1).then(
      (p) => {
        const v = p.getViewport({ scale: 1 });
        if (alive) setFirst({ w: v.width, h: v.height });
      },
      // It says itself that it can't be drawn, and the others can be fine.
      () => alive && setFirst(A4),
    );
    return () => {
      alive = false;
    };
  }, [doc]);

  useEffect(() => {
    if (!scroller) return;
    const measure = () => setWidth(scroller.clientWidth);
    if (typeof ResizeObserver !== 'function') {
      const t = window.setTimeout(measure, 0);
      return () => window.clearTimeout(t);
    }
    const ro = new ResizeObserver(measure);
    ro.observe(scroller);
    return () => ro.disconnect();
  }, [scroller]);

  const fitWidth = Math.max(160, Math.min(FIT_MAX_WIDTH, (width || 600) - 2 * PAD));
  const cssScale = first ? (fitWidth / first.w) * (zoom / 100) : 0;

  // Pages near the visible area get drawn; the rest stay blank placeholders (and free their canvas).
  useEffect(() => {
    if (!scroller || !cssScale || typeof IntersectionObserver !== 'function') return;
    const io = new IntersectionObserver(
      (entries) =>
        setNear((prev) => {
          const next = new Set(prev);
          for (const e of entries) {
            const i = Number((e.target as HTMLElement).dataset.index);
            if (e.isIntersecting) next.add(i);
            else next.delete(i);
          }
          return next.size === prev.size && [...next].every((i) => prev.has(i)) ? prev : next;
        }),
      { root: scroller, rootMargin: '150% 0px' },
    );
    pageEls.current.forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, [scroller, cssScale, shown]);

  useLayoutEffect(() => {
    const p = pendingScroll.current;
    const el = scrollerRef.current;
    if (!p || !el) return;
    pendingScroll.current = null;
    el.scrollLeft = p.left;
    el.scrollTop = p.top;
  }, [cssScale, scroller]);

  const onSize = useCallback((i: number, w: number, h: number) => {
    setSizes((prev) => (prev[i] && prev[i].w === w && prev[i].h === h ? prev : { ...prev, [i]: { w, h } }));
  }, []);

  const zoomTo = useCallback(
    (target: number, focal?: ReaderPoint) => {
      const next = Math.round(clampZoom(target, PDF_ZOOM_MIN, PDF_ZOOM_MAX));
      const now = zoomRef.current;
      if (next === now) return;
      if (scroller) {
        const r = scroller.getBoundingClientRect();
        const fx = focal ? focal.x - r.left : r.width / 2;
        const fy = focal ? focal.y - r.top : 0;
        pendingScroll.current = {
          left: scrollAfterZoom(scroller.scrollLeft, fx, next / now),
          top: scrollAfterZoom(scroller.scrollTop, fy, next / now),
        };
      }
      setZoom(next);
    },
    [scroller],
  );

  const goTo = (page: number) => {
    const el = pageEls.current[Math.min(shown, Math.max(1, page)) - 1];
    if (scroller && el) scroller.scrollTo({ top: el.offsetTop - PAD });
  };

  const onScroll = () => {
    if (!scroller) return;
    const mark = scroller.scrollTop + scroller.clientHeight / 3;
    // Pages are stacked in order: binary search for the last one starting above the mark.
    let lo = 0;
    let hi = shown - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      const el = pageEls.current[mid];
      if (el && el.offsetTop <= mark) lo = mid;
      else hi = mid - 1;
    }
    if (lo + 1 !== current) setCurrent(lo + 1);
  };

  useReaderGestures(scroller, {
    onPinchStart: (focal) => {
      const box = content.current?.getBoundingClientRect();
      setPinch({ ratio: 1, ox: box ? focal.x - box.left : 0, oy: box ? focal.y - box.top : 0 });
    },
    onPinch: (ratio) => setPinch((p) => (p ? { ...p, ratio } : p)),
    onPinchEnd: (ratio, focal) => {
      setPinch(null);
      zoomTo(zoomRef.current * ratio, focal);
    },
    onDoubleTap: (point) => zoomTo(zoomRef.current > 101 ? 100 : 200, point),
  });

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === '+' || e.key === '=') zoomTo(stepZoom(zoom, 1, PDF_ZOOM_STEPS));
    else if (e.key === '-') zoomTo(stepZoom(zoom, -1, PDF_ZOOM_STEPS));
    else if (e.key === '0') zoomTo(100);
    else return;
    e.preventDefault();
  };

  if (!first) return <PageLoader label={t('pdfOpening')} />;
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
      <ReaderToolbar label={t('pdfControls')}>
        <ReaderGroup>
          <ReaderButton label={t('pagePrevious')} disabled={current <= 1} onClick={() => goTo(current - 1)}>
            <ChevronLeftOutlinedIcon className="mirrored" />
          </ReaderButton>
          <ReaderLabel label={t('pageOf', { page: current, all: numPages })}>
            {current} / {numPages}
          </ReaderLabel>
          <ReaderButton label={t('pageNext')} disabled={current >= shown} onClick={() => goTo(current + 1)}>
            <ChevronRightOutlinedIcon className="mirrored" />
          </ReaderButton>
        </ReaderGroup>
        <ReaderGroup>
          <ReaderButton label={t('zoomOut')} disabled={zoom <= PDF_ZOOM_MIN} onClick={() => zoomTo(stepZoom(zoom, -1, PDF_ZOOM_STEPS))}>
            <RemoveOutlinedIcon />
          </ReaderButton>
          <ReaderLabel label={t('zoomAt', { percent: zoom })} onClick={zoom === 100 ? undefined : () => zoomTo(100)}>
            {zoom}%
          </ReaderLabel>
          <ReaderButton label={t('zoomIn')} disabled={zoom >= PDF_ZOOM_MAX} onClick={() => zoomTo(stepZoom(zoom, 1, PDF_ZOOM_STEPS))}>
            <AddOutlinedIcon />
          </ReaderButton>
        </ReaderGroup>
      </ReaderToolbar>
      {incomplete ? (
        // Above the pages, on the first view at every size: the page it explains may be blank.
        <Typography role="note" component="p" variant="caption" sx={{ flexShrink: 0, px: 1, py: 0.5, fontSize: 13, lineHeight: 1.35, textAlign: 'center', color: 'text.secondary', bgcolor: 'background.paper', borderBottom: 1, borderColor: 'divider', '& > span': { display: 'inline-block' } }}>
          {t('pdfPicturesLimited')}
        </Typography>
      ) : null}
      <Box
        ref={setScroller}
        // Pages have no direction, and zooming counts from their left edge.
        dir="ltr"
        role="region"
        tabIndex={0}
        aria-label={listed([name, t('pageOf', { page: current, all: numPages })])}
        onScroll={onScroll}
        onKeyDown={onKeyDown}
        data-no-swipe={zoom > 100 ? '' : undefined}
        sx={{
          flex: 1,
          minHeight: 0,
          overflow: 'auto',
          // Room for the scrollbar is kept either way: a page that fits only without one would otherwise flicker (ImageView).
          scrollbarGutter: 'stable',
          overscrollBehavior: 'contain',
          touchAction: 'pan-x pan-y',
          bgcolor: 'action.hover',
          '&:focus-visible': { outline: 2, outlineColor: 'primary.main', outlineOffset: -2 },
        }}
      >
        <Box
          ref={content}
          sx={{
            position: 'relative',
            width: 'max-content',
            minWidth: '100%',
            p: `${PAD}px`,
            transformOrigin: pinch ? `${pinch.ox}px ${pinch.oy}px` : undefined,
            transform: pinch ? `scale(${pinch.ratio})` : undefined,
          }}
        >
          {Array.from({ length: shown }, (_, i) => {
            const size = sizes[i] ?? first;
            return (
              <PdfPage
                key={i}
                doc={doc}
                index={i}
                cssScale={cssScale}
                width={size.w * cssScale}
                height={size.h * cssScale}
                near={near.has(i)}
                onSize={onSize}
                register={(el) => {
                  pageEls.current[i] = el;
                }}
              />
            );
          })}
          {shown < numPages ? (
            <Box role="note" sx={{ maxWidth: 480, mx: 'auto', mt: `${GAP}px`, p: 2, textAlign: 'center', color: 'text.secondary', fontSize: 14 }}>
              {t('pdfFirstPages', { shown, all: numPages })}
            </Box>
          ) : null}
        </Box>
      </Box>
    </Box>
  );
}

function PdfPage({
  doc,
  index,
  cssScale,
  width,
  height,
  near,
  onSize,
  register,
}: {
  doc: PDFDocumentProxy;
  index: number;
  cssScale: number;
  width: number;
  height: number;
  near: boolean;
  onSize: (i: number, w: number, h: number) => void;
  register: (el: HTMLElement | null) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!near || !canvas) {
      if (canvas && canvas.width) {
        canvas.width = 0;
        canvas.height = 0;
        void doc.getPage(index + 1).then((p) => p.cleanup(), () => undefined);
      }
      return;
    }
    let cancelled = false;
    let task: RenderTask | null = null;
    // A short wait lets a burst of zoom steps settle before drawing.
    const timer = window.setTimeout(async () => {
      try {
        const page = await doc.getPage(index + 1);
        if (cancelled) return;
        const base = page.getViewport({ scale: 1 });
        onSize(index, base.width, base.height);
        const cssW = base.width * cssScale;
        const cssH = base.height * cssScale;
        const viewport = page.getViewport({ scale: cssScale * canvasPixelRatio(cssW, cssH, window.devicePixelRatio) });
        // Draw off screen so the old page stays up until the new one is ready.
        const scratch = document.createElement('canvas');
        scratch.width = Math.floor(viewport.width);
        scratch.height = Math.floor(viewport.height);
        task = page.render({ canvas: scratch, viewport });
        await task.promise;
        if (cancelled || !canvasRef.current) return;
        const target = canvasRef.current;
        target.width = scratch.width;
        target.height = scratch.height;
        target.getContext('2d')?.drawImage(scratch, 0, 0);
        scratch.width = 0;
        scratch.height = 0;
      } catch (e) {
        const name = e && typeof e === 'object' && 'name' in e ? String((e as { name: unknown }).name) : '';
        if (!cancelled && name !== 'RenderingCancelledException') setFailed(true);
      }
    }, 40);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      task?.cancel();
    };
  }, [cssScale, doc, index, near, onSize]);

  return (
    <Box
      ref={register}
      data-index={index}
      aria-label={t('pageNumber', { page: index + 1 })}
      role="img"
      sx={{
        position: 'relative',
        width,
        height,
        mx: 'auto',
        mb: `${GAP}px`,
        bgcolor: 'common.white',
        boxShadow: 1,
        '&:last-of-type': { mb: 0 },
      }}
    >
      <canvas ref={canvasRef} style={{ display: 'block', width: '100%', height: '100%' }} />
      {failed ? (
        <Box role="status" sx={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', color: 'grey.800', fontSize: 14, p: 2, textAlign: 'center' }}>
          {t('pageNotDrawn')}
        </Box>
      ) : null}
    </Box>
  );
}
