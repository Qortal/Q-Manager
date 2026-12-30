import { typeOf } from '../../files/kinds';
import type { FileEntry, Seal } from '../../files/types';
import { askHub } from '../../qortal/hub';
import { Problem, type Reason } from '../source';
import { as64, from64, startOf, to64, typeByContent, type Bytes } from '../../files/bytes';
import { maybeSealed, readId } from './ids';
import { address, askNode, fromNode, NodeAnswer } from './node';
import { isEnvelope, isForGroup, openEnvelope, openGroupLabel, openLabel, ownKeyIn, sumOf, turnStream, type Label, type OwnKey } from './seal';

/** Where something lies on QDN. */
export type Where = Pick<FileEntry, 'service' | 'owner' | 'id'>;
type OnPart = (part: number) => void;

/** How long nothing may move before one is told that nobody has the file right now. */
const PATIENCE_MS = 45_000;
/** The node puts a file together before it answers, and a long film takes a while. */
const BUILD_MS = 5 * 60_000;
/** Opening it takes Hub a while, too. */
const HUB_MS = 10 * 60_000;
const SILENCE_MS = 30_000;

const pause = (ms: number, signal: AbortSignal): Promise<void> =>
  new Promise((go, stop) => {
    const end = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', end);
      if (signal.aborted) stop(new DOMException('Aborted', 'AbortError'));
      else go();
    };
    const timer = setTimeout(end, ms);
    signal.addEventListener('abort', end);
  });

export const fileAddress = ({ service, owner, id }: Where): string => address(['arbitrary', service, owner, ...(id ? [id] : [])]);

/** With these there is nothing to wait for. */
const ENDS: Record<string, Reason> = { NOT_PUBLISHED: 'gone', BLOCKED: 'blocked', BUILD_FAILED: 'unknown', UNSUPPORTED: 'unknown' };

/** Has the node fetch every part of a file, and waits until all are there. */
export async function arrive({ service, owner, id }: Where, signal: AbortSignal, onPart?: OnPart, patience = PATIENCE_MS): Promise<void> {
  const url = address(['arbitrary', 'resource', 'status', service, owner, id || 'default'], { build: true });
  let moved = Date.now();
  let before = '';
  for (let tries = 1; ; tries += 1) {
    const { status = '', localChunkCount: have = 0, totalChunkCount: all = 0 } = await fromNode(url, (answer) => answer.json() as Promise<{ status?: string; localChunkCount?: number; totalChunkCount?: number }>, { signal, ms: BUILD_MS });
    if (status === 'READY') return;
    if (ENDS[status]) throw new Problem(ENDS[status]);
    if (all && have) onPart?.(Math.min(0.95, have / all));
    const now = `${status} ${have}`;
    if (now !== before) moved = Date.now();
    else if (Date.now() - moved >= patience) throw new Problem('waiting');
    before = now;
    await pause(Math.min(1500, 300 * tries), signal);
  }
}

/** Reads an answer piece by piece. When nothing comes for a while, the connection is gone. */
async function readAll(answer: Response, size: number, signal: AbortSignal, onPart?: OnPart): Promise<Blob> {
  const type = answer.headers.get('content-type') ?? '';
  const reader = answer.body?.getReader();
  if (!reader) return answer.blob();
  const all = Number(answer.headers.get('content-length')) || size;
  const parts: Bytes[] = [];
  let have = 0;
  let silent = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = () => void reader.cancel().catch(() => undefined);
  const listen = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      silent = true;
      stop();
    }, SILENCE_MS);
  };
  signal.addEventListener('abort', stop);
  try {
    for (;;) {
      listen();
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (silent) throw new Problem('node');
      if (done) return new Blob(parts, { type });
      parts.push(value);
      have += value.length;
      if (all) onPart?.(Math.min(1, have / all));
    }
  } catch (e) {
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    throw e instanceof Problem ? e : new Problem('node');
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', stop);
  }
}

/** Asks the node for a file that is there. */
async function ask<T>(file: Where, read: (answer: Response) => T | Promise<T>, signal: AbortSignal, headers?: Record<string, string>): Promise<T> {
  try {
    return await fromNode(fileAddress(file), read, { signal, ms: BUILD_MS, headers });
  } catch (e) {
    // 400: the node wants to know which of the files. Else it lost a part of it since a moment ago.
    if (e instanceof NodeAnswer) throw new Problem(e.status === 400 ? 'several' : 'waiting');
    throw e;
  }
}

/** The bytes on QDN, sealed or not. */
const load = async (file: Where & { size: number }, signal: AbortSignal, onPart?: OnPart): Promise<Blob> => readAll(await ask(file, (answer) => answer, signal), file.size, signal, onPart);

/** Who may help to open sealed files: one's own public key, and the private groups one is in. */
export interface Opener {
  publicKey: string;
  groups: readonly number[];
}

/**
 * 0.2.7 put a file into `{"data": …, "key": …}` before sealing it, older versions sealed the file
 * itself. A file that is JSON must not be taken for that wrapper (F29).
 */
function unwrap(plain: Bytes): { bytes: Bytes; key?: string } {
  if (!/^\{\s*"(data|key)"\s*:\s*"/.test(startOf(plain, 24))) return { bytes: plain };
  try {
    const inside = JSON.parse(new TextDecoder().decode(plain)) as { data?: unknown; key?: unknown };
    if (typeof inside.data !== 'string' || typeof inside.key !== 'string' || Object.keys(inside).length > 3 || from64(inside.key).length !== 32) return { bytes: plain };
    return { bytes: from64(inside.data), key: inside.key };
  } catch {
    return { bytes: plain };
  }
}

const plainOf = async (request: Parameters<typeof askHub>[0]): Promise<Bytes> => {
  const answer = await askHub(request, HUB_MS);
  if (typeof answer !== 'string') throw new Problem('locked');
  return from64(answer);
};

/** The first of these that works. None does: the file stays locked. */
async function firstOf<T>(ways: readonly (() => Promise<T>)[]): Promise<T> {
  for (const way of ways) {
    try {
      return await way();
    } catch {
      // The next key may fit.
    }
  }
  throw new Problem('locked');
}

const looksSealed = (start: string): boolean => start.startsWith('qortalGroupEncryptedData') || start.startsWith('qortalEncryptedData');

/** Whether a file that is there is sealed. Only its first letters are read, however large it is. */
export const isSealed = (file: Where, signal: AbortSignal): Promise<boolean> =>
  ask(
    file,
    async (answer) => {
      const reader = answer.body?.getReader();
      let start = '';
      while (reader && start.length < 30) {
        const { done, value } = await reader.read();
        if (done) break;
        start += startOf(value, 30);
      }
      // A node that sends all of it anyway is stopped here.
      void reader?.cancel().catch(() => undefined);
      return looksSealed(start);
    },
    signal,
    { range: 'bytes=0-47' },
  );

/** Title and description as they stand next to a file, and what the file itself is called there. '' where there is none. */
export async function textNextTo({ service, owner, id }: Where): Promise<{ title: string; description: string; filename: string }> {
  const says = (await askNode(address(['arbitrary', 'metadata', service, owner, id]), { ms: 10_000 }).catch((e: unknown) => {
    if (e instanceof NodeAnswer) return null;
    throw e;
  })) as { title?: unknown; description?: unknown; files?: unknown } | null;
  const text = (x: unknown): string => (typeof x === 'string' ? x : '');
  const files = Array.isArray(says?.files) ? says.files : [];
  return { title: text(says?.title), description: text(says?.description), filename: files.length === 1 ? text(files[0]) : '' };
}

/** What a new file is called, and what opens it, out of the label next to it. null: there is none for this account. */
export async function askLabel({ id, seal, ...where }: Where & { seal?: Seal }, who: Opener): Promise<{ label: Label; group?: number } | null> {
  const { title, description } = await textNextTo({ id, ...where });
  const text = title + description;
  if (!text) return null;
  const groups = seal?.for !== 'group' ? [] : seal.group === undefined ? who.groups : [seal.group];
  const ways = seal?.for === 'group' ? groups.map((group) => async () => ({ label: await openGroupLabel(text, group), group })) : [async () => ({ label: await openLabel(id, text) })];
  return firstOf(ways).catch(() => null);
}

interface Unsealed {
  content: Blob | Bytes;
  key?: string;
  label?: Label;
  /** it wasn't sealed at all */
  bare?: boolean;
}

async function openStream(raw: Blob, { key, iv, sum = '' }: { key: Bytes; iv: Bytes; sum?: string }, signal: AbortSignal): Promise<Blob> {
  const content = await turnStream(raw, key, iv, signal);
  // Without a safe address there is nothing to check it with.
  if (sum && ![sum, ''].includes(await sumOf(content, signal))) throw new Problem('locked');
  return content;
}

/** Opens sealed bytes, whatever they were sealed with. The first letters tell how, not the id (F35). */
async function unseal(raw: Blob, start: Bytes, file: Where & { seal?: Seal }, who: () => Promise<Opener>, signal: AbortSignal): Promise<Unsealed> {
  const { seal } = file;
  // One byte is what is left of a deleted file.
  if (raw.size > 1 && seal?.iv && seal.key) return { content: await openStream(raw, { key: from64(seal.key), iv: from64(seal.iv), sum: seal.sum }, signal), key: seal.key };

  const mine = seal?.for === 'me' ? seal : undefined;
  if (isEnvelope(start)) {
    if (mine?.key) {
      try {
        const { bytes, key } = unwrap(openEnvelope(new Uint8Array(await raw.arrayBuffer()), from64(mine.key)));
        return { content: bytes, key };
      } catch {
        // The list has a wrong key. The account may open it all the same.
      }
    }
    const { bytes, key } = unwrap(await firstOf([async () => plainOf({ action: 'DECRYPT_DATA', encryptedData: await as64(raw) })]));
    return { content: bytes, key };
  }
  if (startOf(start, 30).startsWith('qortalEncryptedData')) {
    const from = [...new Set([mine?.by, (await who()).publicKey])].filter((k): k is string => !!k);
    const encryptedData = await as64(raw);
    const { bytes, key } = unwrap(await firstOf(from.map((publicKey) => () => plainOf({ action: 'DECRYPT_DATA', encryptedData, publicKey }))));
    return { content: bytes, key };
  }
  if (seal?.for === 'group' && isForGroup(start)) {
    const groups = seal.group === undefined ? (await who()).groups : [seal.group];
    const data64 = await as64(raw);
    return { content: await firstOf(groups.map((groupId) => () => plainOf({ action: 'DECRYPT_QORTAL_GROUP_DATA', data64, groupId }))) };
  }
  // A large file of the new kind in no list that is known: its label has what opens it.
  if (seal && raw.size > 1 && 'fresh' in readId(file.service, file.id)) {
    const label = (await askLabel(file, await who()))?.label;
    if (!label?.key || !label.iv) throw new Problem('locked');
    return { content: await openStream(raw, { key: label.key, iv: label.iv }, signal), key: to64(label.key), label };
  }
  // Not sealed after all.
  return { content: raw, bare: true };
}

/** What one's own file of an earlier Q-Manager is sealed with, out of the file itself. null: it has no key of its own, so no link can open it. */
export async function keyInFile(file: Where & { size: number; seal?: Seal }, who: () => Promise<Opener>, signal: AbortSignal): Promise<OwnKey | null> {
  await arrive(file, signal);
  const raw = await load(file, signal);
  const sealed = new Uint8Array(await raw.arrayBuffer());
  const { key } = await unseal(raw, sealed.subarray(0, 1100), file, who, signal);
  if (!key) return null;
  try {
    openEnvelope(sealed, from64(key));
    return ownKeyIn(sealed, from64(key));
  } catch {
    // The key that came with it is that of something else.
    return null;
  }
}

export interface Opened {
  blob: Blob;
  /** the file's own key, when it came to light */
  key?: string;
  label?: Label;
  /** it wasn't sealed at all */
  bare?: boolean;
}

/** Fetches a file and opens it. The blob knows what kind of file it is, also when nobody knew before. */
export async function openFile(file: Where & Pick<FileEntry, 'size' | 'seal'> & { name?: string; type?: string }, who: () => Promise<Opener>, signal: AbortSignal, onPart?: OnPart, patience?: number): Promise<Opened> {
  await arrive(file, signal, onPart, patience);
  const said = typeOf(file.name ?? '', file.type);
  const raw = await load(file, signal, onPart);
  const start = new Uint8Array(await raw.slice(0, 1100).arrayBuffer());
  if (!file.seal && !(maybeSealed(file.id) && looksSealed(startOf(start, 30)))) {
    const type = said || (raw.type && raw.type !== 'application/octet-stream' ? raw.type : typeByContent(start));
    return { blob: raw.type === type ? raw : raw.slice(0, raw.size, type), bare: true };
  }
  const { content, ...rest } = await unseal(raw, start, file, who, signal);
  signal.throwIfAborted();
  const opened = new Blob([content]);
  const type = said || typeOf(rest.label?.name ?? '') || typeByContent(new Uint8Array(await opened.slice(0, 1100).arrayBuffer()));
  return { blob: opened.slice(0, opened.size, type), ...rest };
}
