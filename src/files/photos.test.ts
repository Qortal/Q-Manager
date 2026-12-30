import { describe, expect, it } from 'vitest';
import { cleanPhoto, NotCleaned, tracesOf, withType } from './photos';

type Bytes = Uint8Array<ArrayBuffer>;
const text = (x: string): number[] => [...x].map((c) => c.charCodeAt(0));
const clean = async (...bytes: number[]): Promise<Bytes> => new Uint8Array(await (await cleanPhoto(new Blob([Uint8Array.from(bytes)]))).arrayBuffer());
const reads = (bytes: Bytes): string => String.fromCharCode(...bytes);

/** What a camera writes: which way up, and where. */
const exif = (turn: number): number[] => [...text('II'), 42, 0, 8, 0, 0, 0, 2, 0, 0x12, 1, 3, 0, 1, 0, 0, 0, turn, 0, 0, 0, 0x25, 0x88, 4, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...text('60 23 N BERGEN')];
const upright = [...text('MM'), 0, 42, 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, 6];

describe('photos before they go out', () => {
  it('F9: are told apart: cleaned, kept as they are, nothing in them', () => {
    expect(['Beach.jpg', 'Beach.PNG', 'Beach.webp'].map((n) => tracesOf(n, ''))).toEqual(['cleaned', 'cleaned', 'cleaned']);
    expect(['Beach.heic', 'Beach.mov', 'Scan.tiff'].map((n) => tracesOf(n, ''))).toEqual(['kept', 'kept', 'kept']);
    expect(['Plan.pdf', 'Song.mp3', 'Drawing.svg'].map((n) => tracesOf(n, ''))).toEqual(['none', 'none', 'none']);
  });

  it('nobody takes raw photos apart, and kinds nobody has heard of are no exception', () => {
    expect(['Beach.dng', 'DSC_1.NEF', 'IMG_1.CR2', 'A7.ARW', 'Beach.heif', 'Beach.3gp'].map((n) => tracesOf(n, ''))).toEqual(Array(6).fill('kept'));
    expect(['image/x-adobe-dng', 'image/x-something-new', 'image/vnd.adobe.photoshop'].map((type) => tracesOf('Beach', type))).toEqual(Array(3).fill('kept'));
    expect(['image/gif', 'image/bmp', 'image/vnd.dwg', 'image/x-portable-pixmap'].map((type) => tracesOf('House', type))).toEqual(Array(4).fill('none'));
  });

  it('are known without an ending, too', async () => {
    const one = async (name: string, start: (string | number)[], type = '') => {
      const file = await withType(new File([Uint8Array.from(start.flatMap((x) => (typeof x === 'string' ? text(x) : [x])))], name, { type, lastModified: 5 }));
      return [file.name, file.type, file.lastModified, tracesOf(file.name, file.type)];
    };
    expect(await one('photo', [0xff, 0xd8, 0xff, 0xe1])).toEqual(['photo', 'image/jpeg', 5, 'cleaned']);
    expect(await one('IMG_1.backup', [0xff, 0xd8, 0xff, 0xe1], 'application/octet-stream')).toEqual(['IMG_1.backup', 'image/jpeg', 5, 'cleaned']);
    expect(await one('raw', ['II*', 0, 8, 0, 0, 0])).toEqual(['raw', 'image/tiff', 5, 'kept']);
    expect(await one('phone', [0, 0, 0, 24, 'ftypheic'])).toEqual(['phone', 'image/heic', 5, 'kept']);
    expect(await one('film', [0, 0, 0, 24, 'ftypisom'])).toEqual(['film', 'video/mp4', 5, 'kept']);
    // All others stay what they say.
    expect(await one('README', ['# Tents'])).toEqual(['README', '', 5, 'none']);
    expect(await one('notes.txt', [0xff, 0xd8, 0xff, 0xe1])).toEqual(['notes.txt', '', 5, 'none']);
  });
});

describe('a JPEG', () => {
  const part = (mark: number, body: number[]) => [0xff, mark, (body.length + 2) >> 8, (body.length + 2) & 255, ...body];
  const jfif = part(0xe0, [...text('JFIF'), 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]);
  const colours = part(0xe2, [...text('ICC_PROFILE'), 0, 1, 1, 7, 7]);
  const adobe = part(0xee, [...text('Adobe'), 0, 100, 0, 0, 0, 0, 1]);
  const table = part(0xdb, [0, 1, 2, 3]);
  /** the picture itself, with 0xff in it, a restart mark and a second scan as progressive ones have it */
  const scans = [...part(0xda, [1, 1, 0]), 5, 0xff, 0, 6, 0xff, 0xd0, 7, ...part(0xc4, [9, 9]), ...part(0xda, [1, 2, 0]), 8, 0xff, 0, 9];
  const end = [0xff, 0xd9];
  const camera = (turn: number) => part(0xe1, [...text('Exif'), 0, 0, ...exif(turn)]);
  const more = [part(0xe1, text('http://ns.adobe.com/xap/1.0/\0<place>BERGEN</place>')), part(0xed, text('Photoshop 3.0\0BERGEN')), part(0xe2, text('MPF\0BERGEN')), part(0xfe, text('taken in BERGEN'))].flat();
  const second = [0xff, 0xd8, ...camera(1), ...scans, ...end];

  it('loses place, time, camera, and what hangs behind its end; the picture stays byte for byte', async () => {
    const out = await clean(0xff, 0xd8, ...jfif, ...camera(1), ...more, ...colours, ...adobe, ...table, ...scans, ...end, ...second);
    expect([...out]).toEqual([0xff, 0xd8, ...jfif, ...colours, ...adobe, ...table, ...scans, ...end]);
  });

  it('keeps which way up it is, and only that', async () => {
    const out = await clean(0xff, 0xd8, ...camera(6), ...table, ...scans, ...end);
    expect([...out]).toEqual([0xff, 0xd8, ...part(0xe1, [...text('Exif'), 0, 0, ...upright, 0, 0, 0, 0, 0, 0]), ...table, ...scans, ...end]);
    expect(reads(out)).not.toContain('BERGEN');
  });

  it('without its end, as some cameras leave it, gets one', async () => {
    expect([...(await clean(0xff, 0xd8, ...table, ...scans))]).toEqual([0xff, 0xd8, ...table, ...scans, ...end]);
  });

  it('that isn’t built as one doesn’t go out at all', async () => {
    for (const bytes of [[...text('no picture')], [0xff, 0xd8], [0xff, 0xd8, 1, 2, 3, 4], [0xff, 0xd8, ...table, 0xff, 0xe1, 0xff, 0xff, 1]]) await expect(clean(...bytes)).rejects.toBeInstanceOf(NotCleaned);
  });
});

describe('a PNG', () => {
  const head = [0x89, ...text('PNG\r\n'), 0x1a, 10];
  const part = (kind: string, body: number[]) => [0, 0, 0, body.length, ...text(kind), ...body, 1, 2, 3, 4];
  const picture = [part('IHDR', [1, 2, 3]), part('iCCP', [7]), part('IDAT', [5, 6]), part('IDAT', [7])].flat();

  it('loses its texts, times and what a camera wrote', async () => {
    const out = await clean(...head, ...part('IHDR', [1, 2, 3]), ...part('iCCP', [7]), ...part('tEXt', text('Author BERGEN')), ...part('eXIf', exif(1)), ...part('tIME', [1]), ...part('iTXt', text('BERGEN')), ...part('IDAT', [5, 6]), ...part('zTXt', [1]), ...part('IDAT', [7]), ...part('IEND', []), ...text('BERGEN'));
    expect([...out]).toEqual([...head, ...picture, ...part('IEND', [])]);
  });

  it('that breaks off doesn’t go out', async () => {
    await expect(clean(...head, ...picture)).rejects.toBeInstanceOf(NotCleaned);
  });
});

describe('a WebP', () => {
  const part = (kind: string, body: number[]) => [...text(kind), body.length, 0, 0, 0, ...body, ...(body.length % 2 ? [0] : [])];
  const webp = (...parts: number[][]) => {
    const all = parts.flat();
    return [...text('RIFF'), all.length + 4, 0, 0, 0, ...text('WEBP'), ...all];
  };
  const picture = part('VP8 ', [1, 2, 3]);

  it('loses what a camera wrote, and its head no longer speaks of it', async () => {
    const out = await clean(...webp(part('VP8X', [0x2c, 0, 0, 0, 1, 0, 0, 1, 0, 0]), part('ICCP', [7, 7]), picture, part('EXIF', exif(1)), part('XMP ', text('BERGEN'))));
    expect([...out]).toEqual(webp(part('VP8X', [0x20, 0, 0, 0, 1, 0, 0, 1, 0, 0]), part('ICCP', [7, 7]), picture));
  });

  it('keeps which way up it is', async () => {
    const out = await clean(...webp(part('VP8X', [0x08, 0, 0, 0, 1, 0, 0, 1, 0, 0]), picture, part('EXIF', exif(6))));
    expect([...out]).toEqual(webp(part('VP8X', [0x08, 0, 0, 0, 1, 0, 0, 1, 0, 0]), picture, part('EXIF', [...upright, 0, 0, 0, 0, 0, 0])));
  });
});
