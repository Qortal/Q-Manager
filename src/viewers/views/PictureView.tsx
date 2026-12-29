import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Box } from '@mui/material';
import AddOutlinedIcon from '@mui/icons-material/AddOutlined';
import BrokenImageOutlinedIcon from '@mui/icons-material/BrokenImageOutlined';
import FitScreenOutlinedIcon from '@mui/icons-material/FitScreenOutlined';
import RemoveOutlinedIcon from '@mui/icons-material/RemoveOutlined';
import RotateRightOutlinedIcon from '@mui/icons-material/RotateRightOutlined';
import { typeOf } from '../../files/kinds';
import { t } from '../../text';
import { ReaderButton, ReaderGroup, ReaderLabel, ReaderToolbar } from '../ReaderToolbar';
import type { ViewProps } from '../types';
import { useReaderGestures, type ReaderPoint } from '../useReaderGestures';
import { ViewMessage } from '../ViewMessage';
import { clampZoom, scrollAfterZoom, stepZoom, ZOOM_MAX, ZOOM_MIN, ZOOM_STEPS } from '../zoom';

const PAD = 8;

type Zoom = 'fit' | number;

/** A picture that fits the window, with zoom (buttons, wheel, two fingers, double tap), pan and turning. */
export function PictureView({ blob, name, onSave }: ViewProps) {
  const [stage, setStage] = useState<HTMLDivElement | null>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const [failed, setFailed] = useState(false);
  const [zoom, setZoom] = useState<Zoom>('fit');
  const [turns, setTurns] = useState(0);
  const pinchStart = useRef(1);

  useEffect(() => {
    if (!stage) return;
    const measure = () => setBox((b) => (b.w === stage.clientWidth && b.h === stage.clientHeight ? b : { w: stage.clientWidth, h: stage.clientHeight }));
    if (typeof ResizeObserver !== 'function') {
      const timer = window.setTimeout(measure, 0);
      return () => window.clearTimeout(timer);
    }
    const watcher = new ResizeObserver(measure);
    watcher.observe(stage);
    return () => watcher.disconnect();
  }, [stage]);

  const attach = useCallback(
    (img: HTMLImageElement | null) => {
      if (!img) return;
      const type = typeOf(name, blob.type);
      const url = URL.createObjectURL(blob.type === type ? blob : blob.slice(0, blob.size, type));
      img.src = url;
      return () => URL.revokeObjectURL(url);
    },
    [blob, name],
  );

  const sideways = turns % 2 === 1;
  const nw = natural ? (sideways ? natural.h : natural.w) : 0;
  const nh = natural ? (sideways ? natural.w : natural.h) : 0;
  const fitScale = Math.max(0.01, natural && box.w > 0 && box.h > 0 ? Math.min((box.w - 2 * PAD) / nw, (box.h - 2 * PAD) / nh, 1) : 1);
  const scale = zoom === 'fit' ? fitScale : zoom;
  const minScale = Math.min(fitScale, ZOOM_MIN / 100);
  const maxScale = Math.max(fitScale, ZOOM_MAX / 100);
  const zoomed = scale > fitScale + 0.001;

  const scaleRef = useRef(scale);
  useEffect(() => {
    scaleRef.current = scale;
  });

  /** Zooms and keeps the spot under `focal` where it is. */
  const zoomTo = useCallback(
    (next: Zoom, focal?: ReaderPoint) => {
      const target = next === 'fit' ? fitScale : clampZoom(next, minScale, maxScale);
      if (stage && Math.abs(target - scaleRef.current) > 1e-4) {
        const r = stage.getBoundingClientRect();
        const ratio = target / scaleRef.current;
        const left = scrollAfterZoom(stage.scrollLeft, focal ? focal.x - r.left : r.width / 2, ratio);
        const top = scrollAfterZoom(stage.scrollTop, focal ? focal.y - r.top : r.height / 2, ratio);
        requestAnimationFrame(() => stage.scrollTo({ left, top }));
      }
      setZoom(next === 'fit' || Math.abs(target - fitScale) < 1e-3 ? 'fit' : target);
    },
    [fitScale, maxScale, minScale, stage],
  );

  const step = (direction: 1 | -1) => zoomTo(stepZoom(scale * 100, direction, ZOOM_STEPS) / 100);
  const toggleFit = () => zoomTo(zoom === 'fit' ? 1 : 'fit');
  const turn = () => setTurns((n) => (n + 1) % 4);

  useReaderGestures(stage, {
    wheelZooms: true,
    dragPans: true,
    onPinchStart: () => {
      pinchStart.current = scaleRef.current;
    },
    onPinch: (ratio, focal) => zoomTo(pinchStart.current * ratio, focal),
    onDoubleTap: (point) => zoomTo(zoomed ? 'fit' : Math.max(fitScale * 2.5, Math.min(1, maxScale)), point),
  });

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === '+' || e.key === '=') step(1);
    else if (e.key === '-') step(-1);
    else if (e.key === '0') zoomTo('fit');
    else return;
    e.preventDefault();
  };

  if (failed) return <ViewMessage icon={<BrokenImageOutlinedIcon />} title={t('pictureNotDrawn')} body={t('openElsewhere')} onSave={onSave} />;

  const percent = Math.round(scale * 100);
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
      <Box
        ref={setStage}
        // A picture has no direction, and zooming counts from its left edge.
        dir="ltr"
        role="region"
        tabIndex={0}
        aria-label={name}
        onKeyDown={onKeyDown}
        data-no-swipe={zoomed ? '' : undefined}
        sx={{
          flex: 1,
          minHeight: 0,
          // Scroll bars only while zoomed in: with a picture that just fits they would come and go.
          overflow: zoomed ? 'auto' : 'hidden',
          display: 'flex',
          touchAction: 'pan-x pan-y',
          overscrollBehavior: 'contain',
          cursor: zoomed ? 'grab' : 'default',
          userSelect: 'none',
          '&:focus-visible': { outline: 2, outlineColor: 'primary.main', outlineOffset: -2 },
        }}
      >
        <Box sx={{ m: 'auto', p: `${PAD}px`, flex: 'none' }}>
          <Box sx={{ position: 'relative', width: nw * scale, height: nh * scale }}>
            <img
              ref={attach}
              alt={name}
              draggable={false}
              // An SVG without a size of its own reports 0: it gets the window's.
              onLoad={(e) => setNatural({ w: e.currentTarget.naturalWidth || Math.max(300, box.w - 2 * PAD), h: e.currentTarget.naturalHeight || Math.max(150, box.h - 2 * PAD) })}
              onError={() => setFailed(true)}
              style={natural ? { position: 'absolute', left: '50%', top: '50%', width: natural.w * scale, height: natural.h * scale, maxWidth: 'none', transform: `translate(-50%, -50%) rotate(${turns * 90}deg)` } : { position: 'absolute', visibility: 'hidden' }}
            />
          </Box>
        </Box>
      </Box>
      <ReaderToolbar label={t('pictureControls')} below>
        <ReaderGroup>
          <ReaderButton label={t('zoomOut')} disabled={!natural || scale <= minScale + 1e-3} onClick={() => step(-1)}>
            <RemoveOutlinedIcon />
          </ReaderButton>
          <ReaderLabel label={zoom === 'fit' ? t('zoomReal', { percent }) : t('zoomAt', { percent })} onClick={natural ? toggleFit : undefined}>
            {percent}%
          </ReaderLabel>
          <ReaderButton label={t('zoomIn')} disabled={!natural || scale >= maxScale - 1e-3} onClick={() => step(1)}>
            <AddOutlinedIcon />
          </ReaderButton>
        </ReaderGroup>
        <ReaderGroup>
          <ReaderButton label={t('zoomFit')} pressed={zoom === 'fit'} disabled={!natural} onClick={() => zoomTo('fit')}>
            <FitScreenOutlinedIcon />
          </ReaderButton>
          <ReaderButton label={t('turn')} disabled={!natural} onClick={turn}>
            <RotateRightOutlinedIcon />
          </ReaderButton>
        </ReaderGroup>
      </ReaderToolbar>
    </Box>
  );
}
