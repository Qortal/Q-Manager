import { describe, expect, it } from 'vitest';
import { inType, measuresIn, playsFor } from './measures';
import { showsWhat } from './small';

describe('what is known of a file next to its small picture', () => {
  it('comes back out of the type as it went in, and only what is a number above 0', () => {
    const type = `image/webp;of=film${inType({ bytes: 48_211, width: 1280, height: 720.2, ms: 5400.4 })}`;
    expect(measuresIn(type)).toEqual({ bytes: 48_211, width: 1280, height: 720, ms: 5400 });
    expect(showsWhat(type)).toBe('film');
    expect(inType({ bytes: undefined, width: 0, height: -3, ms: Infinity })).toBe('');
  });

  it('is nothing for those that were made before', () => {
    expect([measuresIn('image/webp'), measuresIn('image/webp;of=page')]).toEqual([{}, {}]);
    expect([showsWhat('image/webp'), showsWhat('image/webp;of=page')]).toEqual(['picture', 'page']);
  });

  it('asks for nothing where no sound can be played', async () => {
    expect(await playsFor('blob:none', new AbortController().signal)).toBeUndefined();
  });
});
