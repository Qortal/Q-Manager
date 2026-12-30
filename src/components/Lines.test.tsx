import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { inSpot, Lines, linesNear, type Spot } from './Lines';

/** jsdom has no sizes, so these say them: every item is 50 high, and the list begins where `top` says. */
let top = 0;
function sizes(columns = 0) {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    return (this.tagName === 'UL' ? { top, height: 0 } : { top: 0, height: 50 }) as DOMRect;
  });
  const real = window.getComputedStyle.bind(window);
  vi.spyOn(window, 'getComputedStyle').mockImplementation((el) => (el.tagName === 'UL' ? ({ gridTemplateColumns: columns ? Array(columns).fill('100px').join(' ') : 'none', rowGap: columns ? '10px' : 'normal' } as CSSStyleDeclaration) : real(el)));
}
const scrollTo = (y: number) => {
  top = -y;
  fireEvent.scroll(window);
};
const row = (i: number, spot: Spot) => (
  <li key={i} {...inSpot(spot)}>
    <button>{`Row ${i}`}</button>
  </li>
);
const drawn = () => screen.getAllByRole('button').map((b) => Number(b.textContent?.slice(4)));
const height = () => 50;

afterEach(() => {
  top = 0;
  vi.restoreAllMocks();
});

describe('F46 long lists', () => {
  it('knows the lines near the window, in steps, so that not every movement draws something', () => {
    // A window of 800 px on lines of 50: 16 on the screen, 16 above and below it, and up to 8 more.
    expect(linesNear(0, 800, 50, 10_000)).toEqual([0, 32]);
    expect(linesNear(10_000, 800, 50, 10_000)).toEqual([184, 232]);
    expect(linesNear(10_050, 800, 50, 10_000)).toEqual([184, 240]);
    expect(linesNear(10_100, 800, 50, 10_000)).toEqual([184, 240]);
    expect(linesNear(499_200, 800, 50, 10_000)).toEqual([9968, 10_000]);
    // Far below the window, and far above it.
    expect(linesNear(-5000, 800, 50, 100)).toEqual([0, 0]);
    expect(linesNear(90_000, 800, 50, 100)).toEqual([0, 0]);
    // A line that is higher than the window.
    expect(linesNear(0, 300, 900, 5)).toEqual([0, 1]);
  });

  it('draws a few of 10,000, and the page is as long as with all of them', () => {
    sizes();
    render(<Lines count={10_000} item={row} height={height} label="Files" sx={{}} />);
    const list = document.querySelector('ul') as HTMLElement;
    expect(list).toHaveAttribute('aria-label', 'Files');
    expect(drawn()).toEqual(Array.from({ length: 32 }, (_, i) => i));
    expect(list.style.paddingBottom).toBe(`${(10_000 - 32) * 50}px`);

    scrollTo(250_000);
    const [first] = drawn();
    expect(first).toBe(4984);
    expect(screen.getAllByRole('listitem')[0]).toHaveStyle({ marginTop: `${4984 * 50}px` });
    expect(list.style.paddingBottom).toBe(`${(10_000 - 4984 - drawn().length) * 50}px`);
    // Whatever is drawn, it says which one it is, and of how many.
    expect(screen.getAllByRole('listitem')[0]).toHaveAttribute('aria-posinset', '4985');
    expect(screen.getAllByRole('listitem')[0]).toHaveAttribute('aria-setsize', '10000');
  });

  it('knows how many stand next to each other', () => {
    sizes(4);
    render(<Lines count={1002} item={row} height={height} sx={{}} />);
    // Lines of 60 with the gap: 28 of them, and four in each.
    expect(drawn()).toEqual(Array.from({ length: 112 }, (_, i) => i));
    scrollTo(1e6);
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
    scrollTo(251 * 60 - 768);
    expect(drawn().at(-1)).toBe(1001);
    expect(drawn()[0] % 4).toBe(0);
    // All in the first line stand below what isn't drawn.
    expect(screen.getAllByRole('listitem').filter((li) => li.style.marginTop)).toHaveLength(4);
  });

  it('keeps what has the focus, wherever one scrolls to', () => {
    sizes();
    render(<Lines count={10_000} item={row} height={height} sx={{}} />);
    act(() => screen.getByRole('button', { name: 'Row 3' }).focus());
    scrollTo(100_000);
    expect(screen.getByRole('button', { name: 'Row 3' })).toHaveFocus();
    expect(drawn().slice(0, 2)).toEqual([3, 1984]);
    // What isn't drawn between the two still has its room.
    const [held, next] = screen.getAllByRole('listitem');
    expect(held).toHaveStyle({ marginTop: `${3 * 50}px` });
    expect(next).toHaveStyle({ marginTop: `${(1984 - 4) * 50}px` });

    act(() => screen.getByRole('button', { name: 'Row 1990' }).focus());
    scrollTo(0);
    expect(drawn().slice(-2)).toEqual([31, 1990]);
    scrollTo(100_000);
    act(() => (document.activeElement as HTMLElement).blur());
    scrollTo(0);
    expect(drawn().at(-1)).toBe(31);
  });

  it('draws anew when the window changes its size', () => {
    sizes();
    render(<Lines count={500} item={row} height={height} sx={{}} />);
    vi.stubGlobal('innerHeight', 400);
    fireEvent(window, new Event('resize'));
    expect(drawn()).toHaveLength(16);
  });
});
