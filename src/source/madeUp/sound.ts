/** A short tune as a WAV file: one note after the other, soft at both ends. */
export function tune(notes: readonly (readonly [hertz: number, seconds: number])[]): Blob {
  const rate = 16_000;
  const samples: number[] = [];
  for (const [hertz, seconds] of notes) {
    const count = Math.round(seconds * rate);
    for (let i = 0; i < count; i++) {
      const at = i / rate;
      const fade = Math.min(1, i / 400, (count - i) / 2400);
      const wave = Math.sin(2 * Math.PI * hertz * at) + 0.35 * Math.sin(4 * Math.PI * hertz * at);
      samples.push(hertz ? wave * fade * 0.3 : 0);
    }
  }
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const text = (at: number, s: string) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((s, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 32767, true));
  return new Blob([view.buffer], { type: 'audio/wav' });
}
