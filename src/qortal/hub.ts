import { kindOf } from '../files/kinds';
import type { FileEntry } from '../files/types';
import { maybeSealed } from '../source/qdn/ids';
import { Problem } from '../source/source';

type Ask = (request: Record<string, unknown>, timeout?: number) => Promise<unknown>;

declare const qortalRequestWithTimeout: Ask | undefined;

/** Hub's window waits for a person, so an answer may take minutes, not the 30 seconds Core allows by itself. */
const PERSON_MS = 5 * 60_000;

/** Core declares it as a constant, not on `window`. Missing in a plain browser. */
const hub = (): Ask | null => (typeof qortalRequestWithTimeout === 'function' ? qortalRequestWithTimeout : null);

export const inHub = (): boolean => hub() !== null;

/** Hub and Core reject with a text or an object as often as with an Error. */
const words = (e: unknown): string => (typeof e === 'string' ? e : typeof e === 'object' && e !== null ? [e as { message?: unknown }, e as { error?: unknown }].map((x) => String(('message' in x ? x.message : 'error' in x ? x.error : '') ?? '')).join(' ') : '');

/** Asks Hub for something. Whatever goes wrong comes back as a Problem. */
export async function askHub(request: { action: string } & Record<string, unknown>, ms = PERSON_MS): Promise<unknown> {
  const ask = hub();
  if (!ask) throw new Problem('unknown');
  try {
    return await ask(request, ms);
  } catch (e) {
    throw new Problem(/declin|denied|reject/i.test(words(e)) ? 'declined' : 'unknown');
  }
}

const pageLink = ({ service, owner, id }: FileEntry): string => `qortal://${service}/${owner}${id ? `?identifier=${encodeURIComponent(id)}` : ''}`;

/** Opens a website or an app in a tab of its own. */
export const openPage = (file: FileEntry): Promise<unknown> => askHub({ action: 'OPEN_NEW_TAB', qortalLink: pageLink(file) });

/** The link Hub 3.0.3, 3.1 and GO open: `ATTACHMENT` for every kind, `IMAGE` for pictures. */
export function linkTo(file: FileEntry): string {
  if (kindOf(file) === 'page') return pageLink(file);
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

/** Hub fetches a public file from the node by itself, however large it is. Its address is built without care for these signs. */
export const hubCanFetch = (file: FileEntry): boolean => inHub() && !file.seal && !maybeSealed(file.id) && !/[#?%/\\]/.test(file.owner + file.id);

export const saveFromQdn = (file: FileEntry): Promise<unknown> => askHub({ action: 'SAVE_FILE', filename: file.name, mimeType: file.type || 'application/octet-stream', location: { service: file.service, name: file.owner, ...(file.id ? { identifier: file.id } : {}) } }, 60 * 60_000);

/** Hands a file to Hub's own save window, or to the browser when there is no Hub. */
export async function saveBlob(blob: Blob, name: string): Promise<void> {
  if (inHub()) {
    await askHub({ action: 'SAVE_FILE', blob, filename: name, mimeType: blob.type || 'application/octet-stream' });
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
