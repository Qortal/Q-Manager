import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactElement } from 'react';
import { flushSync } from 'react-dom';
import { Box } from '@mui/material';
import type { SxProps, Theme } from '@mui/material/styles';

/** Where a row or tile stands: its number, of how many, and how much room of others that aren't drawn is above it. */
export interface Spot {
  at: number;
  of: number;
  above: number;
}

/** For the list item: a screen reader hears "12 of 10,000", whatever is drawn. */
export const inSpot = ({ at, of, above }: Spot): { 'aria-posinset': number; 'aria-setsize': number; style?: CSSProperties } => ({ 'aria-posinset': at, 'aria-setsize': of, ...(above ? { style: { marginTop: above } } : {}) });

interface Drawn {
  columns: number;
  /** how far it is from one line to the next */
  line: number;
  from: number;
  to: number;
  /** a line further away that has the focus, else -1: it stays, or the keyboard would begin at the top of the page again */
  held: number;
}

/** So far one can scroll before something new is drawn. */
const STEP_PX = 400;

/** Which of so many lines are near a window of this height, one window above and below it. `top` is how far the window's upper edge is below the first line. */
export function linesNear(top: number, height: number, line: number, lines: number): [from: number, to: number] {
  const step = Math.max(1, Math.round(STEP_PX / line));
  const from = Math.max(0, Math.floor((top - height) / line / step) * step);
  const to = Math.min(lines, Math.ceil((top + 2 * height) / line / step) * step);
  return from < to ? [from, to] : [0, 0];
}

const blocks = new Set<() => void>();
/** Before the browser shows the next picture, so there is never an empty one. */
const look = () => flushSync(() => blocks.forEach((measure) => measure()));

function watch(measure: () => void): () => void {
  if (!blocks.size) {
    window.addEventListener('scroll', look, { passive: true });
    window.addEventListener('resize', look);
  }
  blocks.add(measure);
  return () => {
    blocks.delete(measure);
    if (blocks.size) return;
    window.removeEventListener('scroll', look);
    window.removeEventListener('resize', look);
  };
}

interface LinesProps {
  count: number;
  /** One of them: a list item that takes `inSpot(spot)`. All are equally high. */
  item: (index: number, spot: Spot) => ReactElement;
  /** how high one is in a column of this width, until one was measured */
  height: (width: number) => number;
  label?: string;
  sx?: SxProps<Theme>;
}

/**
 * A list, or a grid, that draws only what is near the window. What isn't drawn keeps its room, so the
 * page is as long as it would be, and 10,000 files are as quick as twenty (F46).
 */
export function Lines({ count, item, height, label, sx = null }: LinesProps) {
  const box = useRef<HTMLUListElement>(null);
  const [{ columns, line, from, to, held }, setDrawn] = useState<Drawn>(() => ({ columns: 1, line: height(0), from: 0, to: 0, held: -1 }));

  const measure = useCallback(() => {
    const list = box.current;
    if (!list) return;
    const { gridTemplateColumns, rowGap } = getComputedStyle(list);
    const widths = /^[\d.]+px( [\d.]+px)*$/.test(gridTemplateColumns) ? gridTemplateColumns.split(' ') : ['0'];
    const columns = widths.length;
    const line = (list.firstElementChild?.getBoundingClientRect().height || height(parseFloat(widths[0]))) + (parseFloat(rowGap) || 0);
    const [from, to] = linesNear(-list.getBoundingClientRect().top, window.innerHeight, line, Math.ceil(count / columns));
    const focused = list.contains(document.activeElement) ? document.activeElement?.closest('[aria-posinset]')?.getAttribute('aria-posinset') : null;
    const at = focused ? Math.floor((Number(focused) - 1) / columns) : -1;
    const held = at < from || at >= to ? at : -1;
    setDrawn((was) => (was.columns === columns && was.from === from && was.to === to && was.held === held && Math.abs(was.line - line) < 0.5 ? was : { columns, line, from, to, held }));
  }, [count, height]);

  useLayoutEffect(() => {
    measure();
  });
  useEffect(() => {
    return watch(measure);
  }, [measure]);

  const parts = held < 0 ? [[from, to]] : held < from ? [[held, held + 1], [from, to]] : [[from, to], [held, held + 1]];
  const items: ReactElement[] = [];
  let end = 0;
  for (const [first, last] of parts) {
    if (first >= last) continue;
    for (let i = first * columns; i < Math.min(last * columns, count); i += 1) items.push(item(i, { at: i + 1, of: count, above: i < (first + 1) * columns ? (first - end) * line : 0 }));
    end = last;
  }
  // flow-root: else the room above the first one would move the list itself.
  return (
    <Box component="ul" ref={box} aria-label={label} sx={[{ display: 'flow-root', listStyle: 'none', m: 0, p: 0 }, ...(Array.isArray(sx) ? sx : [sx])]} style={{ paddingBottom: Math.max(0, Math.ceil(count / columns) - end) * line }}>
      {items}
    </Box>
  );
}
