import { describe, expect, it } from 'vitest';
import { scrollStop } from './frame';

/** jsdom gives everything a height of 0. */
function box(inside: string, height: number, content: number): HTMLElement {
  const el = document.createElement('div');
  el.innerHTML = inside;
  Object.defineProperties(el, { clientHeight: { value: height }, scrollHeight: { value: content } });
  return el;
}

describe('something that scrolls', () => {
  const stops = (el: HTMLElement): boolean => (scrollStop(el), el.tabIndex === 0);

  it('can be reached with the keyboard, also in browsers that don’t see to it themselves', () => {
    expect(stops(box('<p>One</p><p>Two</p>', 100, 400))).toBe(true);
  });

  it('gets no place of its own when all of it shows, or something in it has one', () => {
    expect(stops(box('<p>One</p>', 100, 100))).toBe(false);
    expect(stops(box('<p>One</p><button>Two</button>', 100, 400))).toBe(false);
    expect(stops(box('<p>One</p><button disabled>Two</button>', 100, 400))).toBe(true);
  });
});
