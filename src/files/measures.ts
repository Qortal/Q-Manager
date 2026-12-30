/** What can be said about a file before it is loaded, as far as it is known. */
export interface Measures {
  /** how large it is when it is open */
  bytes?: number;
  width?: number;
  height?: number;
  /** how long it plays, in ms */
  ms?: number;
}

/** A whole number above 0, or nothing. */
export const whole = (n: number | undefined): string => (n && Number.isFinite(n) && Math.round(n) > 0 ? String(Math.round(n)) : '');

/** Measures at the end of a file type, and back out of it. */
export const inType = (known: Measures): string =>
  Object.entries(known)
    .map(([what, n]: [string, number | undefined]) => [what, whole(n)])
    .filter(([, n]) => n)
    .map(([what, n]) => `;${what}=${n}`)
    .join('');
export const measuresIn = (type: string): Measures => Object.fromEntries([...type.matchAll(/;(bytes|width|height|ms)=(\d+)/g)].map(([, what, n]) => [what, Number(n)]));

/** How long a sound at this address plays, in ms. undefined: it doesn't say so in time. */
export async function playsFor(address: string, soon: AbortSignal): Promise<number | undefined> {
  const sound = document.createElement('audio');
  // Where no sound can be played at all, nothing is loaded for it.
  if (soon.aborted || !sound.canPlayType('audio/mpeg')) return undefined;
  try {
    return await new Promise((done) => {
      const no = () => done(undefined);
      soon.addEventListener('abort', no, { once: true });
      sound.addEventListener('error', no, { once: true });
      sound.addEventListener('loadedmetadata', () => done(Number.isFinite(sound.duration) ? sound.duration * 1000 : undefined), { once: true });
      sound.preload = 'metadata';
      sound.src = address;
    });
  } finally {
    // Else the browser goes on loading it.
    sound.removeAttribute('src');
    sound.load();
  }
}
