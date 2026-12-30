import { ctr } from '@noble/ciphers/aes.js';
import { secretbox } from '@noble/ciphers/salsa.js';
import { cutName } from '../../files/names';
import { askHub } from '../../qortal/hub';
import { Problem } from '../source';
import { as64, from64, startOf, to64, type Bytes } from '../../files/bytes';

/*
 * Sealing files. Two forms, and Hub knows both:
 *
 * The envelope, for all but large files. It is what Hub makes with ENCRYPT_DATA_WITH_SHARING_KEY, and
 * it opens links to it: "qortalGroupEncryptedData", nonce (24 bytes), key nonce (24), public key of
 * whoever sealed it (32), the sealed content, the file's key sealed for each reader (48), how many
 * readers (4). For a private group it is what ENCRYPT_QORTAL_GROUP_DATA makes.
 *
 * "streamed-v1" for large ones: Hub seals them with AES-CTR while it sends them, so they never stand
 * in memory as a whole.
 *
 * Hub alone can seal a key for an account. So it seals something tiny, and the app takes that apart
 * and builds the envelope around the file itself: that takes half the memory, and the key is known
 * before anything is sent.
 */

const BEGIN = new TextEncoder().encode('qortalGroupEncryptedData');
const NONCE = 24;
const HEAD = BEGIN.length + NONCE;
/** key nonce and public key */
const BEFORE = 24 + 32;
const SLOT = 48;
const KEY = 32;
const IV = 16;
/** one reader: oneself */
const ONE = Uint8Array.of(1, 0, 0, 0);
const HUB_MS = 10 * 60_000;

const random = (length: number): Bytes => crypto.getRandomValues(new Uint8Array(length));
const joined = (...parts: Bytes[]): Bytes => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  parts.reduce((at, p) => (out.set(p, at), at + p.length), 0);
  return out;
};

const hubText = async (request: Parameters<typeof askHub>[0]): Promise<string> => {
  const answer = await askHub(request, HUB_MS);
  if (typeof answer !== 'string' || !answer) throw new Problem('unknown');
  return answer;
};

// ---- a file's own key ----------------------------------------------------------------------------

export interface OwnKey {
  key: Bytes;
  /** what stands between nonce and content */
  before: Bytes;
  /** the key, sealed for one's own account */
  slot: Bytes;
}

/** A new key, and the same one as Hub has sealed it for one's own account. */
export interface Lock {
  lock: string;
  key: Bytes;
}

export async function openLock(lock: string): Promise<Bytes> {
  const inside = JSON.parse(new TextDecoder().decode(from64(await hubText({ action: 'DECRYPT_DATA', encryptedData: lock })))) as { key?: unknown };
  const key = typeof inside.key === 'string' ? from64(inside.key) : new Uint8Array();
  if (key.length !== KEY) throw new Problem('unknown');
  return key;
}

export async function makeLock(): Promise<Lock> {
  const lock = await hubText({ action: 'ENCRYPT_DATA_WITH_SHARING_KEY', data64: 'AA==' });
  return { lock, key: await openLock(lock) };
}

/** What stands around the content of an envelope for one reader. Whatever is put between it opens with the same key. */
export function ownKeyIn(sealed: Bytes, key: Bytes): OwnKey {
  const readers = sealed.subarray(-ONE.length);
  // Anything else, and the file could go out in a form that nobody opens again.
  if (!isEnvelope(sealed) || !ONE.every((b, i) => readers[i] === b)) throw new Problem('unknown');
  return { key, before: sealed.slice(HEAD, HEAD + BEFORE), slot: sealed.slice(-SLOT - ONE.length, -ONE.length) };
}

export async function makeKey(): Promise<OwnKey> {
  const { lock, key } = await makeLock();
  return ownKeyIn(from64(lock), key);
}

export const isEnvelope = (bytes: Bytes): boolean => BEGIN.every((b, i) => bytes[i] === b);
/** Ten digits say which of the group's keys it was. */
export const isForGroup = (bytes: Bytes): boolean => /^\d{10}/.test(startOf(bytes, 10));

const envelope = (own: OwnKey, nonce: Bytes, content: Bytes): Bytes[] => [BEGIN, nonce, own.before, secretbox(own.key, nonce).seal(content) as Bytes, own.slot, ONE];

/** Opens an envelope with the file's key. Throws when it is another file's. */
export function openEnvelope(sealed: Bytes, key: Bytes): Bytes {
  const readers = new DataView(sealed.buffer, sealed.byteOffset).getUint32(sealed.length - 4, true);
  return secretbox(key, sealed.subarray(BEGIN.length, HEAD)).open(sealed.subarray(HEAD + BEFORE, sealed.length - 4 - SLOT * readers)) as Bytes;
}

// ---- whole files ---------------------------------------------------------------------------------

const LETTERS = new TextEncoder().encode('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/');
const PAD = '='.charCodeAt(0);

/** `{"data": …, "key": …}`: how Hub and 0.2.7 put a file before sealing it. Written straight into bytes, a text of that length would take the room twice. */
function wrapped(content: Bytes, key: Bytes): Bytes {
  const text = new TextEncoder();
  const begin = text.encode('{"data":"');
  const end = text.encode(`","key":"${to64(key)}"}`);
  const out = new Uint8Array(begin.length + Math.ceil(content.length / 3) * 4 + end.length);
  out.set(begin);
  let at = begin.length;
  for (let i = 0; i < content.length; i += 3) {
    const left = content.length - i;
    const three = (content[i] << 16) | ((content[i + 1] ?? 0) << 8) | (content[i + 2] ?? 0);
    out[at++] = LETTERS[three >> 18];
    out[at++] = LETTERS[(three >> 12) & 63];
    out[at++] = left > 1 ? LETTERS[(three >> 6) & 63] : PAD;
    out[at++] = left > 2 ? LETTERS[three & 63] : PAD;
  }
  out.set(end, at);
  return out;
}

const bytesOf = async (blob: Blob): Promise<Bytes> => new Uint8Array(await blob.arrayBuffer());

export const sealForMe = async (content: Blob, own: OwnKey): Promise<Blob> => new Blob(envelope(own, random(NONCE), wrapped(await bytesOf(content), own.key)));

export async function sealForGroup(content: Blob, groupId: number): Promise<Blob> {
  const sealed = from64(await hubText({ action: 'ENCRYPT_QORTAL_GROUP_DATA', data64: await as64(content), groupId }));
  if (!isForGroup(sealed) || sealed.length <= content.size) throw new Problem('unknown');
  return new Blob([sealed]);
}

// ---- large files ---------------------------------------------------------------------------------

const PART = 4 * 1024 * 1024;

export const newIv = (): Bytes => random(IV);
export const newKey = (): Bytes => random(KEY);

/** Missing where the node has no safe address, like one in the network at home. */
const web = (): SubtleCrypto | undefined => (crypto as { subtle?: SubtleCrypto }).subtle;

/** AES-CTR counts blocks of 16 bytes on from the start value. */
function counterAt(iv: Bytes, offset: number): Bytes {
  const out = iv.slice();
  let carry = BigInt(offset / IV);
  for (let i = IV - 1; i >= 0 && carry; i -= 1) {
    carry += BigInt(out[i]);
    out[i] = Number(carry & 0xffn);
    carry >>= 8n;
  }
  return out;
}

async function eachPart(blob: Blob, signal: AbortSignal | undefined, take: (part: Bytes, offset: number) => Promise<void>): Promise<void> {
  for (let offset = 0; offset < blob.size; offset += PART) {
    signal?.throwIfAborted();
    await take(await bytesOf(blob.slice(offset, offset + PART)), offset);
  }
}

/** Turns what was sealed while it was sent back into the file, part by part. The same step seals it. */
export async function turnStream(blob: Blob, key: Bytes, iv: Bytes, signal?: AbortSignal): Promise<Blob> {
  const out: Bytes[] = [];
  const subtle = web();
  const made = await subtle?.importKey('raw', key, 'AES-CTR', false, ['encrypt']);
  await eachPart(blob, signal, async (part, offset) => {
    const counter = counterAt(iv, offset);
    out.push(subtle && made ? new Uint8Array(await subtle.encrypt({ name: 'AES-CTR', counter, length: 128 }, made, part)) : (ctr(key, counter).encrypt(part) as Bytes));
  });
  return new Blob(out);
}

/** A checksum of what is inside: this form doesn't notice by itself when something in it was changed. '' where it can't be made. */
export async function sumOf(blob: Blob, signal?: AbortSignal): Promise<string> {
  const subtle = web();
  if (!subtle) return '';
  const sums: Bytes[] = [];
  await eachPart(blob, signal, async (part) => void sums.push(new Uint8Array(await subtle.digest('SHA-256', part))));
  return to64(new Uint8Array(await subtle.digest('SHA-256', joined(...sums))));
}

// ---- labels --------------------------------------------------------------------------------------

/**
 * What a sealed file is called, and what opens it if that isn't in the file itself. It stands sealed in
 * the title and the description next to the file, so a lost list takes no name and no key with it.
 */
export interface Label {
  name: string;
  key?: Bytes;
  iv?: Bytes;
}

const TITLE = 80;
const DESCRIPTION = 240;
/** As base64, title and description hold this many bytes. */
const ROOM = ((TITLE + DESCRIPTION) * 3) / 4;
const TAG = 16;
/** which key, nonce and tag */
const GROUP_HEAD = 10 + 3 + NONCE + TAG;

const packLabel = ({ name, key, iv }: Label, room: number): Bytes => {
  const before = joined(Uint8Array.of((key ? 1 : 0) + (iv ? 2 : 0)), key ?? new Uint8Array(), iv ?? new Uint8Array());
  return joined(before, new TextEncoder().encode(cutName(name, room - before.length)));
};

function unpackLabel(bytes: Bytes): Label {
  const says = bytes[0];
  const afterKey = 1 + (says & 1 ? KEY : 0);
  const afterIv = afterKey + (says & 2 ? IV : 0);
  return { name: new TextDecoder().decode(bytes.subarray(afterIv)), ...(says & 1 ? { key: bytes.slice(1, afterKey) } : {}), ...(says & 2 ? { iv: bytes.slice(afterKey, afterIv) } : {}) };
}

/** Every id is used once, and with it the key: so it can stand in for the random numbers there is no room for. */
const nonceFor = (id: string): Bytes => new TextEncoder().encode(id.slice(-NONCE));

const inTwo = (label: string): { title: string; description?: string } => ({ title: label.slice(0, TITLE), ...(label.length > TITLE ? { description: label.slice(TITLE) } : {}) });

export function labelForMe(id: string, label: Label, own: OwnKey): { title: string; description?: string } {
  const content = packLabel(label, ROOM - BEFORE - SLOT - TAG);
  return inTwo(to64(joined(own.before, own.slot, secretbox(own.key, nonceFor(id)).seal(content) as Bytes)));
}

export const labelForGroup = async (label: Label, groupId: number): Promise<{ title: string; description?: string }> =>
  inTwo(await hubText({ action: 'ENCRYPT_QORTAL_GROUP_DATA', data64: to64(packLabel(label, ROOM - GROUP_HEAD)), groupId }));

/** Reads the label of one's own file. Throws when it is none, or somebody else's. */
export async function openLabel(id: string, text: string): Promise<Label> {
  const bytes = from64(text);
  if (bytes.length <= BEFORE + SLOT + TAG) throw new Problem('locked');
  const sealed = joined(BEGIN, nonceFor(id), bytes.subarray(0, BEFORE), bytes.subarray(BEFORE + SLOT), bytes.subarray(BEFORE, BEFORE + SLOT), ONE);
  return unpackLabel(from64(await hubText({ action: 'DECRYPT_DATA', encryptedData: to64(sealed) })));
}

/** What a file was sealed with, out of the label next to it: what is sealed with it again opens with the same key. */
export async function keyInLabel(id: string, text: string): Promise<OwnKey> {
  const { key, iv } = await openLabel(id, text);
  // One that is sealed while it is sent would need a new start value, and the label has no room for change.
  if (!key || iv) throw new Problem('locked');
  const bytes = from64(text);
  return { key, before: bytes.slice(0, BEFORE), slot: bytes.slice(BEFORE, BEFORE + SLOT) };
}

export async function openGroupLabel(text: string, groupId: number): Promise<Label> {
  if (!isForGroup(from64(text))) throw new Problem('locked');
  return unpackLabel(from64(await hubText({ action: 'DECRYPT_QORTAL_GROUP_DATA', data64: text, groupId })));
}
