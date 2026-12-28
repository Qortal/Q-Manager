import type { FileEntry } from '../files/types';

type Ask = (request: Record<string, unknown>, timeout?: number) => Promise<unknown>;

declare const qortalRequestWithTimeout: Ask | undefined;

/** Hub's window waits for a person, so an answer may take minutes, not the 30 seconds Core allows by itself. */
const PERSON_MS = 5 * 60_000;

/** Core declares it as a constant, not on `window`. Missing in a plain browser. */
const hub = (): Ask | null => (typeof qortalRequestWithTimeout === 'function' ? qortalRequestWithTimeout : null);

/** The link Hub 3.0.3, 3.1 and GO open: `ATTACHMENT` for every kind, `IMAGE` for pictures. */
export function linkTo(file: FileEntry): string {
  const picture = file.type.startsWith('image/');
  const parts = [
    ['name', file.owner],
    ['identifier', file.id],
    ['service', file.service],
    ['mimeType', file.type],
    ['fileName', file.name],
  ].filter(([, value]) => value);
  return `qortal://use-embed/${picture ? 'IMAGE' : 'ATTACHMENT'}?${parts.map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join('&')}`;
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** Hands a file to Hub's own save window, or to the browser when there is no Hub. */
export async function saveBlob(blob: Blob, name: string): Promise<void> {
  const ask = hub();
  if (ask) {
    await ask({ action: 'SAVE_FILE', blob, filename: name, mimeType: blob.type }, PERSON_MS);
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
