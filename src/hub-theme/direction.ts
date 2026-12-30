import createCache, { type StylisElement, type StylisPlugin } from '@emotion/cache';
import { prefixer } from 'stylis';

/**
 * For a language that is written from right to left the whole page is turned round. The browser
 * does that with rows and texts by itself; what a style calls left or right (MUI's own do, and
 * ours) is turned here, on its way into the page.
 */
const SIDES: Record<string, string> = { left: 'right', right: 'left' };
const otherSide = (text: string): string => text.replace(/(url\([^)]*\)|"[^"]*"|'[^']*')|\b(left|right)\b/g, (all, _kept, side: string) => SIDES[side] ?? all);

/** Top, right, bottom, left: when all four are said, the second and the last change places. */
const FOUR_SIDES = /^(margin|padding|inset|border-(width|style|color)|scroll-(margin|padding))$/;
/** Corners begin at the top left: as many as are said, in the order of the turned ones. */
const CORNERS: Record<number, number[]> = { 2: [1, 0], 3: [1, 0, 1, 2], 4: [1, 0, 3, 2] };

/** "0 8px calc(1px + 2px) 0" in its parts. What is in brackets stays together. */
function partsOf(value: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let part = '';
  for (const c of `${value} `) {
    if (c === '(') depth += 1;
    if (c === ')') depth -= 1;
    if (c !== ' ' || depth) part += c;
    else if (part) {
      parts.push(part);
      part = '';
    }
  }
  return parts;
}

/** Sideways moves. A variable that stands alone may hold both ways, so nobody can turn it here. */
const MOVES = /(translate(?!\(\s*var\([^()]*\)\s*\))(?:X|3d)?\()\s*([^,()]+(?:\([^()]*\))?)/g;
/** The other way: 8px is -8px. */
const back = (length: string): string => (/^-?[\d.]+[a-z%]*$/.test(length) ? (parseFloat(length) === 0 ? length : length.startsWith('-') ? length.slice(1) : `-${length}`) : `calc(-1 * ${length})`);

/** One line of a style, turned round. */
export function turn(name: string, value: string): [string, string] {
  const [, plain, important] = /^(.*?)(\s*!important)?$/s.exec(value) ?? ['', value, ''];
  const parts = partsOf(plain);
  const order = FOUR_SIDES.test(name) && parts.length === 4 ? [0, 3, 2, 1] : name === 'border-radius' && !plain.includes('/') ? CORNERS[parts.length] : undefined;
  const said = order ? order.map((i) => parts[i]).join(' ') : name === 'transform' ? plain.replace(MOVES, (_all, move: string, length: string) => move + back(length.trim())) : otherSide(plain);
  return [otherSide(name), said + (important ?? '')];
}

/** A line can come by twice, when a browser needs the same rule under another name as well. */
const turned = new WeakSet<StylisElement>();
export const turnStyles: StylisPlugin = (element) => {
  if (element.type !== 'decl' || turned.has(element)) return;
  turned.add(element);
  const [name, value] = turn(String(element.props), String(element.children));
  Object.assign(element, { props: name, children: value, value: `${name}:${value};`, length: name.length });
};

/** Where the styles of the page lie, one for each direction. */
export const STYLES = { ltr: createCache({ key: 'qm' }), rtl: createCache({ key: 'qmr', stylisPlugins: [turnStyles, prefixer] }) } as const;
