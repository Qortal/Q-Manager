import { typeOf } from '../../files/kinds';
import { keyOf } from '../../files/types';
import { Problem } from '../source';
import { groupListEnd, groupOfList, MY_LIST_ID } from './ids';
import { address, askNode } from './node';

/** One thing on QDN, as the node lists it. */
export interface Hit {
  service: string;
  owner: string;
  /** '' for a website or an app without an id */
  id: string;
  /** with the few bytes Core adds, so a bit more than the file has */
  size: number;
  at: number;
  /** only when it was asked for */
  title?: string;
}

/** Everything a name has here counts as a file, from whichever app. */
const FILES = ['IMAGE', 'VIDEO', 'AUDIO', 'FILE', 'FILES', 'ATTACHMENT', 'PODCAST', 'VOICE', 'GIF_REPOSITORY', 'WEBSITE', 'APP', 'GAME'];
/** Here other apps keep notes and sealed data, so only what an earlier Q-Manager put there counts. */
const MIXED = ['DOCUMENT', 'DOCUMENT_PRIVATE', 'FILE_PRIVATE', 'IMAGE_PRIVATE', 'VIDEO_PRIVATE', 'AUDIO_PRIVATE', 'ATTACHMENT_PRIVATE', 'VOICE_PRIVATE'];
/** 0.2.7 let one choose any of forty services. These are the odd ones it was used for. */
const ODD = ['ARBITRARY_DATA', 'THUMBNAIL', 'QCHAT_IMAGE', 'QCHAT_AUDIO', 'QCHAT_ATTACHMENT_PRIVATE', 'METADATA', 'SNAPSHOT'];
const FOR_GROUPS = ['DOCUMENT', 'IMAGE', 'FILE', 'FILES', 'VIDEO', 'AUDIO', 'ATTACHMENT'];

export const isFileService = (service: string): boolean => FILES.includes(service);

/** Some accounts have hundreds of names, and an address may only be so long. */
const NAMES_AT_ONCE = 40;

const text = (x: unknown): string => (typeof x === 'string' ? x : '');

function readHits(raw: unknown): Hit[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((x: Record<string, unknown> | null) => {
    const service = text(x?.service);
    const owner = text(x?.name);
    if (!service || !owner) return [];
    const id = text(x?.identifier);
    const title = text((x?.metadata as { title?: unknown } | undefined)?.title).trim();
    return [{ service, owner, id: id === 'default' ? '' : id, size: Number(x?.size) || 0, at: Number(x?.updated) || Number(x?.created) || 0, ...(title ? { title } : {}) }];
  });
}

/**
 * Asks for each service on its own: without one, Core looks through everything there is and needs ten
 * seconds and more. Titles are left out, with them a service nobody uses takes just as long.
 */
async function ask(questions: readonly { service: string; values: Parameters<typeof address>[1] }[]): Promise<Found> {
  const answers = await Promise.allSettled(questions.map(async ({ service, values }) => readHits(await askNode(address(['arbitrary', 'resources', 'search'], { service, mode: 'ALL', limit: 0, ...values })))));
  return { hits: answers.flatMap((a) => (a.status === 'fulfilled' ? a.value : [])), missing: answers.filter((a) => a.status === 'rejected').length, asked: questions.length };
}

export interface Found {
  hits: Hit[];
  /** how many questions got no answer: that is not "nothing there" */
  missing: number;
  asked: number;
}

export const NOTHING_FOUND: Found = { hits: [], missing: 0, asked: 0 };

/** Two questions can find the same thing. */
export const together = (...found: Found[]): Found => ({ hits: [...new Map(found.flatMap((f) => f.hits).map((h) => [keyOf(h), h])).values()], missing: found.reduce((n, f) => n + f.missing, 0), asked: found.reduce((n, f) => n + f.asked, 0) });

/** Core compares without upper and lower case, so what comes back is compared once more (F21). */
async function ofNames(names: readonly string[], services: readonly string[], more: { identifier?: string; includemetadata?: boolean } = {}): Promise<Found> {
  const exactly = new Set(names);
  const parts: string[][] = [];
  for (let i = 0; i < names.length; i += NAMES_AT_ONCE) parts.push(names.slice(i, i + NAMES_AT_ONCE));
  const found = await ask(services.flatMap((service) => parts.map((name) => ({ service, values: { name, exactmatchnames: true, ...more } }))));
  return { ...found, hits: found.hits.filter((h) => exactly.has(h.owner)) };
}

/** How the ids of the new files and of one's own lists begin, and that of the oldest backup, too. */
const NEW = 'qm';

/** What the names have on QDN, their lists with it, without the odd places. */
export const filesOf = async (names: readonly string[]): Promise<Found> =>
  together(...(await Promise.all([ofNames(names, FILES), ofNames(names, MIXED, { identifier: 'q-manager' }), ofNames(names, ['DOCUMENT', 'DOCUMENT_PRIVATE'], { identifier: NEW }), ofNames(names, ['DOCUMENT'], { identifier: groupListEnd() })])));

/** The newest version of one's own list, under whichever of the names it lies. */
export const myListOf = async (names: readonly string[]): Promise<Found> => {
  const found = await ofNames(names, ['DOCUMENT_PRIVATE'], { identifier: MY_LIST_ID });
  return { ...found, hits: found.hits.filter((h) => h.id === MY_LIST_ID).sort((a, b) => b.at - a.at) };
};

/** The newest version of one file, also one that still waits for a block. undefined: the node lists none. */
export async function newestOf({ service, owner, id }: Pick<Hit, 'service' | 'owner' | 'id'>): Promise<Hit | undefined> {
  const found = await ofNames([owner], [service], { identifier: id });
  if (found.missing) throw new Problem('node');
  return found.hits.find((h) => h.id === id);
}

/** The lists of a group: everybody's, or only that of one name. */
export const listsOfGroup = async (group: number, owner?: string): Promise<Found> => {
  const identifier = groupListEnd(group);
  const found = owner === undefined ? await ask([{ service: 'DOCUMENT', values: { identifier } }]) : await ofNames([owner], ['DOCUMENT'], { identifier });
  return { ...found, hits: found.hits.filter((h) => groupOfList(h.id)?.group === group) };
};

/** New files of these names. Which of them belong to a group is only in their lists, and those can name any place: only real ones are asked for. */
export const newFilesOf = (names: readonly string[], services: readonly string[]): Promise<Found> => ofNames(names, services.filter((s) => FOR_GROUPS.includes(s)), { identifier: NEW });

/** The odd places, and those only an old list knows. */
export const oddFilesOf = (names: readonly string[], known: readonly string[]): Promise<Found> => ofNames(names, [...new Set([...ODD, ...known])].filter((s) => !FILES.includes(s) && !MIXED.includes(s)), { identifier: 'q-manager' });

/** The same files once more, now with their titles. Only for services in which something was found. */
export const titlesOf = (names: readonly string[], services: readonly string[]): Promise<Found> => ofNames(names, services, { includemetadata: true });

/** Exactly these services of names that aren't one's own any more. */
export const formerFilesOf = (names: readonly string[], services: readonly string[]): Promise<Found> => ofNames(names, services);

/** What members put into a group, under both kinds of ids it ever had. More comes back than belongs there. */
export const filesOfGroup = (group: number): Promise<Found> => ask(FOR_GROUPS.flatMap((service) => [`_group_${group}_`, `-${group}-q-manager`].map((identifier) => ({ service, values: { identifier } }))));

/** The name and kind a file was published with: Core keeps them next to the file, and has them without loading it. */
export async function askName({ service, owner, id }: Pick<Hit, 'service' | 'owner' | 'id'>, sealed: boolean): Promise<{ name: string; type: string } | null> {
  const says = (await askNode(address(['arbitrary', 'metadata', service, owner, id || 'default']), { ms: 10_000 })) as { title?: unknown; files?: unknown; mimeType?: unknown } | null;
  const files = Array.isArray(says?.files) ? says.files.map(text) : [];
  const file = files.length === 1 ? files[0] : '';
  // A sealed file mostly lies there under a name the node made up. One with a real ending is its own.
  if (sealed) return typeOf(file) ? { name: file, type: typeOf(file) } : null;
  // A long name is cut in the title, not in the name of the file.
  const title = text(says?.title);
  const name = title && !file.startsWith(title) ? title : file || title;
  return name ? { name, type: typeOf(file || name, text(says?.mimeType)) } : null;
}
