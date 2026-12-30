import { useRef, type PointerEvent } from 'react';

const HOLD_MS = 420;
const SLACK_PX = 10;

/**
 * A finger that stays on a row chooses it. The click that follows is swallowed (`wasLong`), and a
 * finger that moves is scrolling (F45).
 */
export function useLongPress(onLong: () => void) {
  const timer = useRef(0);
  const start = useRef({ x: 0, y: 0 });
  const long = useRef(false);
  const stop = () => window.clearTimeout(timer.current);
  return {
    handlers: {
      onPointerDown: (e: PointerEvent) => {
        long.current = false;
        if (e.pointerType === 'mouse') return;
        start.current = { x: e.clientX, y: e.clientY };
        stop();
        timer.current = window.setTimeout(() => {
          long.current = true;
          navigator.vibrate?.(10);
          onLong();
        }, HOLD_MS);
      },
      onPointerMove: (e: PointerEvent) => {
        if (Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > SLACK_PX) stop();
      },
      onPointerUp: stop,
      onPointerCancel: stop,
      onPointerLeave: stop,
    },
    wasLong: () => long.current,
  };
}
