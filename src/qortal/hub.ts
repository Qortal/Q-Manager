import { kindOf, withEnding } from '../files/kinds';
import { whole, type Measures } from '../files/measures';
import type { FileEntry } from '../files/types';
import { Problem } from '../source/source';

type Ask = (request: Record<string, unknown>, timeout?: number) => Promise<unknown>;

declare const qortalRequestWithTimeout: Ask | undefined;

/** Hub's window waits for a person, so an answer may take minutes, not the 30 seconds Core allows by itself. */
const PERSON_MS = 5 * 60_000;

/** Core declares it as a constant, not on `window`. Missing in a plain browser. */
const hub = (): Ask | null => (typeof qortalRequestWithTimeout === 'function' ? qortalRequestWithTimeout : null);

export const inHub = (): boolean => hub() !== null;

/** Hub and Core reject with a text or an object as often as with an Error. */
const words = (e: unknown): string => {
  if (typeof e === 'string') return e;
  if (typeof e !== 'object' || e === null) return '';
  const { message, error, reason } = e as { message?: unknown; error?: unknown; reason?: unknown };
  return words(message) || words(error) || words(reason);
};

/**
 * Hub says no in the language of whoever uses it. Newer ones add a sign that is the same in all of
 * them. "The node refused the publish" is something else, so only words for a person count.
 */
const DECLINED = /declin|abgelehnt|rechaz|keeldu|kieltäyt|refusé|rifiutat|recusou|отклонил|رفض|拒否|拒绝/i;
/** Core's own words when nobody answered in time. */
const TOO_LATE = /timed out|timeout/i;

export function problemOf(e: unknown): Problem {
  if (e instanceof Problem) return e;
  const said = words(e).trim();
  const code = typeof e === 'object' && e !== null ? String((e as { code?: unknown }).code ?? '') : '';
  if (code === 'USER_DECLINED' || DECLINED.test(said)) return new Problem('declined');
  return TOO_LATE.test(said) ? new Problem('late') : new Problem('unknown', said);
}

/** Asks Hub for something. Whatever goes wrong comes back as a Problem. */
export async function askHub(request: { action: string } & Record<string, unknown>, ms = PERSON_MS): Promise<unknown> {
  const ask = hub();
  if (!ask) throw new Problem('unknown');
  try {
    return await ask(request, ms);
  } catch (e) {
    throw problemOf(e);
  }
}

// ---- publishing ----------------------------------------------------------------------------------

/** One thing on its way to QDN, as Hub wants to have it. */
export interface Parcel {
  service: string;
  name: string;
  identifier: string;
  filename?: string;
  title?: string;
  description?: string;
  file?: Blob;
  data64?: string;
  encryption?: { encryptionType: 'streamed-v1'; key: string; iv: string };
}

export interface Sent {
  /** what Hub says did not get through, with its words. That can be wrong: it may have got there after all. */
  failed: ReadonlyMap<Parcel, string>;
  /** nobody knows about these */
  unsure: ReadonlySet<Parcel>;
  /** somebody stopped it on the way */
  stopped: boolean;
}

/** Large files over a slow line: longer than anything really takes. */
const EACH_MS = 30 * 60_000;

/** Hub writes ids as they stand in an address. */
const plain = (x: unknown): string => {
  try {
    return decodeURIComponent(String(x ?? ''));
  } catch {
    return String(x ?? '');
  }
};

interface Named {
  identifier?: unknown;
  name?: unknown;
  service?: unknown;
  reason?: unknown;
}

/** Two names can have lists with the same id, and old files of two kinds, too. An older Hub leaves the name or the kind out. */
const isFor = (parcel: Parcel) => (x: Named | null) => plain(x?.identifier) === parcel.identifier && (!x?.name || plain(x.name) === parcel.name) && (!x?.service || plain(x.service) === parcel.service);

/** `{error: {unsuccessfulPublishes: […]}}`: some of it didn't get through. Hub rejects with it, others answer with it. */
function readFailed(answer: unknown): { list: (Named | null)[]; stopped: boolean } | null {
  const error = (answer as { error?: { unsuccessfulPublishes?: unknown; cancelled?: unknown } } | null)?.error;
  return Array.isArray(error?.unsuccessfulPublishes) ? { list: error.unsuccessfulPublishes as (Named | null)[], stopped: error.cancelled === true } : null;
}

/** Publishes several things with one approval. Throws a Problem when nothing was sent, or when nobody knows ('late'). */
export async function publishAll(parcels: readonly Parcel[]): Promise<Sent> {
  const ask = hub();
  if (!ask) throw new Problem('unknown');
  let answer: unknown;
  try {
    answer = await ask({ action: 'PUBLISH_MULTIPLE_QDN_RESOURCES', resources: parcels }, parcels.length * EACH_MS);
  } catch (e) {
    if (!readFailed(e)) throw problemOf(e);
    answer = e;
  }
  const says = readFailed(answer);
  if (says) {
    const failed = new Map(parcels.flatMap((p) => {
      const mine = says.list.find(isFor(p));
      return mine ? [[p, words(mine.reason)] as const] : [];
    }));
    // Whoever stopped it may have had the ones before taken back, too.
    return { failed, unsure: new Set(says.stopped ? parcels.filter((p) => !failed.has(p)) : []), stopped: says.stopped };
  }
  const taken = Array.isArray(answer) ? (answer as (Named | null)[]) : [];
  return { failed: new Map(), unsure: new Set(taken.length === parcels.length ? [] : parcels.filter((p) => !taken.some(isFor(p)))), stopped: false };
}

/**
 * Whether a message comes from Hub. From 3.1.0 on the app stands right below Hub, so it is the parent or the app's own
 * window. In 3.0.3 and in GO a frame of Hub's lies between them, and it speaks from the window at the top.
 */
export const fromHub = (source: MessageEventSource | null, here: Pick<Window, 'parent' | 'top'> = window): boolean =>
  !source || source === here || source === here.parent || source === here.top;

/** Tells how far each thing is while Hub publishes. Gives back what ends it. */
export function whilePublishing(tell: (isIt: (parcel: Parcel) => boolean, part: number, done: boolean) => void): () => void {
  const hear = (e: MessageEvent): void => {
    const says = e.data as { action?: unknown; publishLocation?: Named; chunks?: unknown; totalChunks?: unknown; processed?: unknown } | null;
    if (says?.action !== 'PUBLISH_STATUS' || !fromHub(e.source)) return;
    const all = Number(says.totalChunks) || 0;
    const place = says.publishLocation ?? null;
    tell((parcel) => isFor(parcel)(place), all ? Math.min(1, (Number(says.chunks) || 0) / all) : 0, says.processed === true);
  };
  window.addEventListener('message', hear);
  return () => window.removeEventListener('message', hear);
}

const pageLink = ({ service, owner, id }: FileEntry): string => `qortal://${service}/${owner}${id ? `?identifier=${encodeURIComponent(id)}` : ''}`;

/** Opens a website or an app in a tab of its own. */
export const openPage = (file: FileEntry): Promise<unknown> => askHub({ action: 'OPEN_NEW_TAB', qortalLink: pageLink(file) });

/** In an address nothing but letters, numbers and -_.~ stays as it is, so no chat cuts a link at a bracket. */
const inLink = (value: string): string => encodeURIComponent(value).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/**
 * What a link says about a file, with the names Hub has for it. `key` is that of a private one. What is `known` of its
 * size and length is for a card that shows it before the file is there; a Hub that doesn't know these names leaves them out.
 */
function linkParts(file: FileEntry, key: string, known: Measures): { type: string; parts: Record<string, string> } {
  const group = !key && file.seal?.for === 'group';
  const all = {
    name: file.owner,
    identifier: file.id,
    service: file.service,
    mimeType: file.type,
    fileName: withEnding(file.name, file.type),
    encryptionType: key ? 'private' : group ? 'group' : '',
    key,
    // Hub leaves it out so far and takes the group on the screen. One that reads it can open the link anywhere (F28).
    groupId: group && file.group !== undefined ? String(file.group) : '',
    sizeBytes: whole(known.bytes),
    durationMs: whole(known.ms),
    width: whole(known.width),
    height: whole(known.height),
  };
  return { type: file.type.startsWith('image/') ? 'IMAGE' : 'ATTACHMENT', parts: Object.fromEntries(Object.entries(all).filter(([, value]) => value)) };
}

/** The link Hub 3.0.3, 3.1 and GO open: `ATTACHMENT` for every kind, `IMAGE` for pictures. */
export function linkTo(file: FileEntry, key = '', known: Measures = {}): string {
  if (kindOf(file) === 'page') return pageLink(file);
  const { type, parts } = linkParts(file, key, known);
  return `qortal://use-embed/${type}?${Object.entries(parts).map(([name, value]) => `${name}=${inLink(value)}`).join('&')}`;
}

/** Copies the link to a file. When the browser doesn't let the app, Hub does it from its own window. */
export async function copyLinkTo(file: FileEntry, key = '', known: Measures = {}): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(linkTo(file, key, known));
    return true;
  } catch {
    if (kindOf(file) === 'page' || !inHub()) return false;
    const { type, parts } = linkParts(file, key, known);
    return askHub({ action: 'CREATE_AND_COPY_EMBED_LINK', type, ...parts }).then(() => true, () => false);
  }
}

/** Hub fetches a file that isn't sealed by itself, however large it is, but puts its address together without care for these signs. */
export const hubCanFetch = (file: FileEntry): boolean => inHub() && !/[#?%/\\]/.test(file.owner + file.id);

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
