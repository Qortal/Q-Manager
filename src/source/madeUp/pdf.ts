/** A small PDF writer for the made-up files: pages of text and coloured boxes in A5. */
export type Mark =
  | { text: string; x: number; y: number; size?: number; bold?: boolean; color?: string }
  | { box: [x: number, y: number, w: number, h: number]; color: string }
  | { line: [x: number, y: number][]; color: string; width?: number };

const W = 420;
const H = 595;

const rgb = (hex: string): string => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(3)).join(' ');
/** Letters outside Latin-1 have no place in the built-in fonts; brackets need a backslash. */
const plain = (s: string): string => s.replace(/[^\x20-\xff]/g, '-').replace(/[\\()]/g, '\\$&');

function draw(mark: Mark): string {
  if ('box' in mark) {
    const [x, y, w, h] = mark.box;
    return `${rgb(mark.color)} rg ${x} ${H - y - h} ${w} ${h} re f`;
  }
  if ('line' in mark) {
    return `${rgb(mark.color)} RG ${mark.width ?? 2} w 1 J 1 j ${mark.line.map(([x, y], i) => `${x} ${H - y} ${i ? 'l' : 'm'}`).join(' ')} S`;
  }
  return `BT /F${mark.bold ? 2 : 1} ${mark.size ?? 11} Tf ${rgb(mark.color ?? '#20242c')} rg ${mark.x} ${H - mark.y} Td (${plain(mark.text)}) Tj ET`;
}

export function makePdf(pages: readonly Mark[][]): Blob {
  const objects: string[] = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${5 + i * 2} 0 R`).join(' ')}] >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
  ];
  pages.forEach((marks, i) => {
    const body = marks.map(draw).join('\n');
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + i * 2} 0 R >>`);
    objects.push(`<< /Length ${body.length} >>\nstream\n${body}\nendstream`);
  });
  let out = '%PDF-1.4\n';
  const at: number[] = [];
  objects.forEach((o, i) => {
    at.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const start = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF`;
  // One byte for each letter (Latin-1), as the offsets above count them.
  return new Blob([Uint8Array.from(out, (c) => c.charCodeAt(0))], { type: 'application/pdf' });
}

/** Lines of running text, `x` and `y` of the first one. */
export const lines = (x: number, y: number, texts: readonly string[], gap = 17, size = 11): Mark[] => texts.map((text, i) => ({ text, x, y: y + i * gap, size }));
