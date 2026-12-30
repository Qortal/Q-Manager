import { render } from '@testing-library/react';
import { Box } from '@mui/material';
import { describe, expect, it } from 'vitest';
import { speak } from '../text/language';
import { turn } from './direction';
import { HubTheme } from './HubTheme';

const turned = (name: string, value: string) => turn(name, value).join(': ');

describe('a page that is written from right to left', () => {
  it('turns what a style calls left and right', () => {
    expect(turned('margin-left', '8px')).toBe('margin-right: 8px');
    expect(turned('right', '0')).toBe('left: 0');
    expect(turned('text-align', 'left')).toBe('text-align: right');
    expect(turned('border-top-left-radius', '4px')).toBe('border-top-right-radius: 4px');
    expect(turned('transform-origin', 'top left')).toBe('transform-origin: top right');
  });

  it('turns four sides and the corners', () => {
    expect(turned('padding', '1px 2px 3px 4px')).toBe('padding: 1px 4px 3px 2px');
    expect(turned('padding', '1px calc(2px + 3px) 3px var(--x, 4px)')).toBe('padding: 1px var(--x, 4px) 3px calc(2px + 3px)');
    expect(turned('margin', '1px 2px')).toBe('margin: 1px 2px');
    expect(turned('margin', '0 0 0 auto !important')).toBe('margin: 0 auto 0 0 !important');
    expect(turned('border-radius', '1px 2px 3px 4px')).toBe('border-radius: 2px 1px 4px 3px');
    expect(turned('border-radius', '9px 9px 0 0')).toBe('border-radius: 9px 9px 0 0');
    expect(turned('border-radius', '1px 2px')).toBe('border-radius: 2px 1px');
  });

  it('moves the other way', () => {
    expect(turned('transform', 'translateX(-100%)')).toBe('transform: translateX(100%)');
    expect(turned('transform', 'translate(14px, -9px) scale(0.75)')).toBe('transform: translate(-14px, -9px) scale(0.75)');
    expect(turned('transform', 'translate3d(calc(1px + 2%), 0, 0)')).toBe('transform: translate3d(calc(-1 * calc(1px + 2%)), 0, 0)');
    expect(turned('transform', 'translateX(0)')).toBe('transform: translateX(0)');
    expect(turned('transform', 'rotate(90deg)')).toBe('transform: rotate(90deg)');
    expect(turned('transform', 'translate(var(--x), 1px)')).toBe('transform: translate(calc(-1 * var(--x)), 1px)');
    // MUI's marks keep both ways in one variable. Turned here the rule would be void, and a hidden mark would show.
    expect(turned('transform', 'scale(0) translate(var(--both))')).toBe('transform: scale(0) translate(var(--both))');
  });

  it('leaves alone what isn’t a side', () => {
    expect(turned('background', 'url(arrow-left.svg) no-repeat')).toBe('background: url(arrow-left.svg) no-repeat');
    expect(turned('content', '"left"')).toBe('content: "left"');
    expect(turned('box-shadow', '0 1px 2px 3px #000')).toBe('box-shadow: 0 1px 2px 3px #000');
    expect(turned('font-family', 'Bright, sans-serif')).toBe('font-family: Bright, sans-serif');
  });

  it('is what the app’s own styles get in Arabic, once, and only there', async () => {
    const { container, rerender } = render(<HubTheme>{null}</HubTheme>);
    const page = (
      <HubTheme>
        <Box sx={{ ml: '7px', borderRight: '3px solid' }} data-testid="box" />
      </HubTheme>
    );
    rerender(page);
    const box = () => getComputedStyle(container.querySelector('[data-testid=box]') as Element);
    expect([box().marginLeft, box().marginRight, box().borderRightWidth]).toEqual(['7px', '0', '3px']);
    await speak('ar');
    await expect.poll(() => [box().marginLeft, box().marginRight, box().borderLeftWidth]).toEqual(['0', '7px', '3px']);
  });
});
