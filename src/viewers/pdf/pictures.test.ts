import { describe, expect, it } from 'vitest';
import { hasHugePicture } from './pictures';

const pdf = (text: string, before = 0) => new TextEncoder().encode(`${' '.repeat(before)}%PDF-1.7\n${text}`);

describe('hasHugePicture', () => {
  it('finds the size in either order, also with another dictionary in between', () => {
    expect(hasHugePicture(pdf('<< /Subtype /Image /Width 9000 /Height 6000 >>'), 50_000_000)).toBe(true);
    expect(hasHugePicture(pdf('<< /Height 6000 /DecodeParms << /K -1 /Columns 9000 >> /Width 9000 >>'), 50_000_000)).toBe(true);
  });

  it('says nothing about pictures that are drawn', () => {
    expect(hasHugePicture(pdf('<< /Subtype /Image /Width 4000 /Height 3000 >> << /Subtype /Image /Height 3000 /Width 4000 >>'), 50_000_000)).toBe(false);
    expect(hasHugePicture(pdf('no picture at all'), 50_000_000)).toBe(false);
  });

  it('finds one that lies across two steps', () => {
    expect(hasHugePicture(pdf('<< /Width 9000 /Height 6000 >>', 1024 * 1024 - 25), 50_000_000)).toBe(true);
  });
});
