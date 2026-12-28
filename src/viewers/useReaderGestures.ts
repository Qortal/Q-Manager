/**
 * Touch and mouse gestures for a scrolling reader. One finger keeps the browser's own scrolling (give the element
 * `touch-action: pan-x pan-y`); two fingers pinch; a mouse drags to pan; the wheel zooms.
 */
import { useEffect, useRef } from 'react';
import { wheelZoomFactor } from './zoom';

export interface ReaderPoint {
  x: number;
  y: number;
}

export interface ReaderGestureHandlers {
  /** Two fingers went down, or a wheel zoom began. */
  onPinchStart?: (focal: ReaderPoint) => void;
  /** `ratio`: finger spread (or wheel zoom) compared with the start. */
  onPinch?: (ratio: number, focal: ReaderPoint) => void;
  onPinchEnd?: (ratio: number, focal: ReaderPoint) => void;
  onDoubleTap?: (point: ReaderPoint) => void;
  /** Every wheel turn zooms, not only ctrl/trackpad pinches (a picture; a PDF scrolls instead). */
  wheelZooms?: boolean;
  /** A mouse drag scrolls the element (a zoomed picture). */
  dragPans?: boolean;
}

const TAP_SLOP_PX = 10;
const TAP_MAX_MS = 350;
const DOUBLE_TAP_MS = 300;
const DOUBLE_TAP_SLOP_PX = 32;
const WHEEL_SETTLE_MS = 180;

export const pointerDistance = (a: ReaderPoint, b: ReaderPoint): number => Math.hypot(a.x - b.x, a.y - b.y);
export const pointerMidpoint = (a: ReaderPoint, b: ReaderPoint): ReaderPoint => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

const touchPoint = (t: { clientX: number; clientY: number }): ReaderPoint => ({ x: t.clientX, y: t.clientY });
const onControl = (target: EventTarget | null) => target instanceof Element && !!target.closest('button, a, input, select, [role="button"]');

export function useReaderGestures(node: HTMLElement | null, handlers: ReaderGestureHandlers): void {
  const ref = useRef(handlers);
  useEffect(() => {
    ref.current = handlers;
  });

  useEffect(() => {
    if (!node) return;
    let pinch: { distance: number; ratio: number; focal: ReaderPoint } | null = null;
    let pinched = false;
    let single: (ReaderPoint & { at: number; moved: boolean; control: boolean }) | null = null;
    let lastTap = { at: 0, x: 0, y: 0 };
    let frame = 0;
    let wheel: { ratio: number; focal: ReaderPoint } | null = null;
    let wheelTimer = 0;
    let mouse: (ReaderPoint & { at: number; left: number; top: number; dragged: boolean }) | null = null;

    const tap = (point: ReaderPoint) => {
      const now = Date.now();
      if (now - lastTap.at < DOUBLE_TAP_MS && pointerDistance(lastTap, point) < DOUBLE_TAP_SLOP_PX) {
        lastTap = { at: 0, x: 0, y: 0 };
        ref.current.onDoubleTap?.(point);
        return;
      }
      lastTap = { at: now, ...point };
    };

    const endPinch = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      const done = pinch;
      pinch = null;
      if (done) ref.current.onPinchEnd?.(done.ratio, done.focal);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length >= 2) {
        const a = touchPoint(e.touches[0]);
        const b = touchPoint(e.touches[1]);
        if (!pinch) {
          pinch = { distance: Math.max(1, pointerDistance(a, b)), ratio: 1, focal: pointerMidpoint(a, b) };
          ref.current.onPinchStart?.(pinch.focal);
        }
        pinched = true;
        single = null;
        return;
      }
      if (e.touches.length === 1) {
        pinched = false;
        single = { ...touchPoint(e.touches[0]), at: Date.now(), moved: false, control: onControl(e.target) };
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (pinch && e.touches.length >= 2) {
        if (e.cancelable) e.preventDefault();
        const a = touchPoint(e.touches[0]);
        const b = touchPoint(e.touches[1]);
        pinch.ratio = Math.max(1, pointerDistance(a, b)) / pinch.distance;
        pinch.focal = pointerMidpoint(a, b);
        if (!frame) {
          frame = requestAnimationFrame(() => {
            frame = 0;
            if (pinch) ref.current.onPinch?.(pinch.ratio, pinch.focal);
          });
        }
        return;
      }
      if (single && e.touches.length === 1 && pointerDistance(single, touchPoint(e.touches[0])) > TAP_SLOP_PX) single.moved = true;
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (pinch) {
        if (e.touches.length < 2) endPinch();
        return;
      }
      const start = single;
      single = null;
      if (!start || pinched || e.touches.length > 0 || start.control || start.moved) return;
      const t = e.changedTouches[0];
      if (t && Date.now() - start.at < TAP_MAX_MS) tap(touchPoint(t));
    };

    const onTouchCancel = () => {
      single = null;
      endPinch();
    };

    // Mouse and pen: taps (double click to zoom) and drag to pan.
    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || e.button !== 0 || onControl(e.target)) {
        mouse = null;
        return;
      }
      mouse = { x: e.clientX, y: e.clientY, at: Date.now(), left: node.scrollLeft, top: node.scrollTop, dragged: false };
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!mouse || e.pointerType === 'touch' || !ref.current.dragPans) return;
      const dx = e.clientX - mouse.x;
      const dy = e.clientY - mouse.y;
      if (!mouse.dragged && Math.hypot(dx, dy) < TAP_SLOP_PX / 2) return;
      mouse.dragged = true;
      node.scrollLeft = mouse.left - dx;
      node.scrollTop = mouse.top - dy;
    };
    const onPointerUp = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || !mouse) return;
      const start = mouse;
      mouse = null;
      const point = { x: e.clientX, y: e.clientY };
      if (!start.dragged && pointerDistance(start, point) <= TAP_SLOP_PX / 2 && Date.now() - start.at < TAP_MAX_MS * 2) tap(point);
    };

    const onWheel = (e: WheelEvent) => {
      const pinchGesture = e.ctrlKey || e.metaKey;
      if (!(pinchGesture || ref.current.wheelZooms) || !ref.current.onPinch) return;
      e.preventDefault();
      const focal = { x: e.clientX, y: e.clientY };
      if (!wheel) {
        wheel = { ratio: 1, focal };
        ref.current.onPinchStart?.(focal);
      }
      wheel.ratio *= wheelZoomFactor(e);
      wheel.focal = focal;
      ref.current.onPinch?.(wheel.ratio, focal);
      window.clearTimeout(wheelTimer);
      wheelTimer = window.setTimeout(() => {
        const done = wheel;
        wheel = null;
        if (done) ref.current.onPinchEnd?.(done.ratio, done.focal);
      }, WHEEL_SETTLE_MS);
    };

    node.addEventListener('touchstart', onTouchStart, { passive: true });
    node.addEventListener('touchmove', onTouchMove, { passive: false });
    node.addEventListener('touchend', onTouchEnd);
    node.addEventListener('touchcancel', onTouchCancel);
    node.addEventListener('pointerdown', onPointerDown);
    node.addEventListener('pointermove', onPointerMove);
    node.addEventListener('pointerup', onPointerUp);
    node.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      node.removeEventListener('touchstart', onTouchStart);
      node.removeEventListener('touchmove', onTouchMove);
      node.removeEventListener('touchend', onTouchEnd);
      node.removeEventListener('touchcancel', onTouchCancel);
      node.removeEventListener('pointerdown', onPointerDown);
      node.removeEventListener('pointermove', onPointerMove);
      node.removeEventListener('pointerup', onPointerUp);
      node.removeEventListener('wheel', onWheel);
      if (frame) cancelAnimationFrame(frame);
      window.clearTimeout(wheelTimer);
    };
  }, [node]);
}
