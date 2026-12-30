import { device } from '../../device/device';
import { cutBytes, diskName } from '../../files/names';
import { kindOf, typeOf, withEnding } from '../../files/kinds';
import { wholeUpTo } from '../../files/plan';
import { canDraw, ofFilm, smallOf } from '../../files/small';
import { keyOf, listKeyOf, MY_LIST, type FileEntry, type Folder, type Group, type Listing, type ListId, type Note, type Seal } from '../../files/types';
import { MOST_PACKED, pack, unpack, writeNotes } from '../../lists/format';
import { folderOf, join, NO_NOTES, noteFor, noteOf, settle, sizeOf, without, type FileNote, type Notes } from '../../lists/notes';
import { askHub, publishAll, type Parcel } from '../../qortal/hub';
import { contentToSend } from '../outgoing';
import { Problem, reasonOf, SURE_MS, wordsOf, type Source, type Step, type ToPublish, type ToSave } from '../source';
import { askMe, balanceOf, groupsOf, groupWith, namesOf, primaryOf, whoLeft, type Me } from './account';
import { as64, to64, type Bytes } from '../../files/bytes';
import { arrive, askLabel, fileAddress, isSealed, keyInFile, openFile, textNextTo, type Opener } from './content';
import { entryOf, groupOfHit, maybeDeleted, sealOf, SEALED_BYTE, type Title } from './entries';
import { groupListId, groupOfList, maybeSealed, MY_LIST_ID, OLD_BACKUPS, readId } from './ids';
import { address, askNode, queueOf } from './node';
import { readOldDevice } from './oldDevice';
import { joinOldLists, readOldList, type OldList } from './oldLists';
import { smallPictures } from './pictures';
import { roomFor, sendBatch } from './publish';
import { keyInLabel, labelForGroup, labelForMe, makeKey, newIv, newKey, openGroupLabel, sealForGroup, sealForMe, sumOf, type OwnKey } from './seal';
import { keyFor, PICTURES_KEPT, sealedDevice, vaultOf, type KnownList, type Remembered, type SeenGroup, type Vault } from './vault';
import { askName, filesOf, filesOfGroup, formerFilesOf, listsOfGroup, myListOf, newestOf, newFilesOf, NOTHING_FOUND, oddFilesOf, titlesOf, together, type Found, type Hit } from './search';

const MB = 1024 * 1024;
/** How long the first view waits for folders that are only on QDN, so that files don't jump into them later. */
const FOR_FOLDERS_MS = 1500;
/** How long nothing may move before something that wasn't asked for is given up. */
const PATIENCE = { list: 30_000, tiny: 8000, picture: 12_000 };
/** Names are asked for in steps, the newest files first, and only so many at one start. */
const NAMES_STEP = 40;
/** With many files, drawing up the list takes a moment: while names come in, this often is enough. */
const TELL_MS = 500;
const NAMES_MAX = 600;
/** In the place of a small picture: there is nothing to draw. */
const NOTHING = -1;
/** Up to this a film may be put together by the node only for its small picture. */
const FILM_TO_BUILD = 100 * MB;
/** A PDF is drawn in the app itself, so only what is quickly done is drawn without being asked. */
const PAGES_UPTO = 5 * MB;
/** Of so many groups the files are kept for the next start. */
const GROUPS_KEPT = 6;
const HUB_MS = 10 * 60_000;
/** "D": the one byte that other apps, too, put in the place of a deleted file. */
const GONE = 'RA==';

/** Newer than everything that can be said about a file. */
const SAID: FileNote = { service: '', owner: '', id: '', name: '', type: '', size: 0, changed: Infinity };

/** What is known about one's own files. It grows while the answers come in. */
interface Own {
  hits: readonly Hit[];
  /** what 0.2.7 and the versions before it kept */
  old: Notes;
  notes: Note[];
  /** one's own lists in groups are not all read (yet), so nobody knows where some files belong */
  blind: boolean;
}

/** What opens a file, as it stands in a list. */
type Keys = Pick<FileNote, 'key' | 'iv' | 'sum'>;

interface ReadyList {
  parcel: Parcel;
  /** it is on QDN now */
  saved: () => void;
}

/** Saved here a moment ago, so it can be newer than what the node lists. */
const isNew = ({ here = 0 }: KnownList): boolean => Date.now() - here < SURE_MS;

const NOBODY: ReadonlySet<string> = new Set();

const pause = (ms: number): Promise<void> => new Promise((go) => setTimeout(go, ms));
const never = (): AbortSignal => new AbortController().signal;
const versionOf = (hit: Pick<Hit, 'service' | 'owner' | 'id' | 'at'>): string => `${keyOf(hit)}@${hit.at}`;
const isFresh = (hit: Hit): boolean => 'fresh' in readId(hit.service, hit.id);
const foldersOf = ({ folders }: Notes, group?: number): Folder[] => [...folders.values()].filter((f) => f.group === group).map(folderOf);

const nodeIsHere = (): boolean => /^(localhost|127\.|\[::1\])/.test(window.location.hostname);

/** Up to this size a picture is fetched without being asked. On one's own computer that costs nothing, on the way with a phone it does. */
function picturesUpTo(): number {
  const { connection } = navigator as Navigator & { connection?: { type?: string; saveData?: boolean } };
  return (nodeIsHere() ? 12 : connection?.saveData || connection?.type === 'cellular' ? 1.5 : 6) * MB;
}

/** A second try, for an answer that got lost on the way. */
async function twice<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch {
    await pause(500);
    return run();
  }
}

/**
 * The files on QDN: what one's names and groups have there, with the folders and names from the new
 * lists and from those of 0.2.7. What is known is noted down on the device, `later` after the last news.
 */
export function qdnSource({ later = 2000 } = {}): Source {
  const here = device();
  let signIn: Promise<Me> | null = null;
  let own: Promise<Own> | null = null;
  /** one's own names, as far as they were asked for */
  let myNames: ReadonlySet<string> = NOBODY;
  /** `old`: as it was at the last start */
  let groups: { mine: Set<number>; sealed: number[]; old?: true } | null = null;
  /** The new lists on QDN, by where they lie: one's own can lie under two names. */
  const lists = new Map<string, KnownList>();
  /** Lists of which nobody knows what they say now, by where they lie: not read yet, or they can't be read. */
  const unreadLists = new Map<string, string>();
  /** all places in which one's own lists can lie were looked at */
  let searched = false;
  /** Names and keys that stand sealed next to files. They only count where no list says anything. */
  const labels = new Map<string, FileNote>();
  /** keys that were made here, or came to light when files were opened */
  const keys = new Map<string, Keys>();
  /** What opening a file showed: the key that really fits, or that it isn't sealed at all. */
  const opened = new Map<string, { key?: string; bare?: boolean; large?: boolean }>();
  /** What QDN calls files that are in no list. null: it doesn't know either. */
  const titles = new Map<string, Title | null>();
  /** What kind of file it is, of those where only the file itself says it. */
  const kinds = new Map<string, string>();
  const titleOf = (version: string): Title | null | undefined => {
    const [title, type] = [titles.get(version), kinds.get(version)];
    return type && !title?.type ? { name: title?.name ?? '', type } : title;
  };
  /** Which versions of files are gone: one byte, or what was there before it. null: couldn't be looked at. */
  const deleted = new Map<string, boolean | null>();
  /** The keys of deleted files. When a list is saved, what it says about them is left out. */
  const gone = new Set<string>();
  /** With these a file is sealed, at every try with the same ones. */
  const making = new Map<string, { own?: OwnKey; key?: Bytes; iv?: Bytes }>();
  const looking = queueOf(3);
  /** What was last known about one's own files, and whether that is from now. */
  let last: Own | null = null;
  let fresh = false;
  /** Where small pictures lie in the vault, the newest at the end. */
  const places = new Map<string, number>();
  /** The groups that were looked at, the last one at the end. */
  const seen = new Map<number, SeenGroup & { old?: true }>();

  /**
   * What was published here, and what was deleted: a list that was read before doesn't know it, and the node
   * may need a while. It counts for an hour, or until the node lists something newer.
   */
  const done = new Map<string, { hit?: Hit; at: number; here: number }>();

  /** Asked once. Declined or failed: the next one who needs it asks again. */
  const me = (): Promise<Me> => {
    signIn ??= askMe().catch((e: unknown) => {
      signIn = null;
      throw e;
    });
    return signIn;
  };

  /** The key for what lies on this device. */
  let locking: Promise<Bytes> | null = null;
  const deviceKey = (): Promise<Bytes> => {
    locking ??= me()
      .then((who) => keyFor(here, who.address))
      .catch((e: unknown) => {
        locking = null;
        throw e;
      });
    return locking;
  };

  /** What is there now: what was read, and what was done here since. */
  const current = (hits: readonly Hit[]): readonly Hit[] => {
    if (!done.size) return hits;
    const all = new Map(hits.map((h) => [keyOf(h), h]));
    for (const [key, { hit, at, here: when }] of done) {
      const there = all.get(key)?.at ?? -1;
      if (Date.now() - when > SURE_MS) done.delete(key);
      else if (!hit && there <= at) all.delete(key);
      else if (hit && there < at) all.set(key, hit);
    }
    return [...all.values()];
  };

  /** A file has got there. All of it is known here, also when the list that says it didn't get there. */
  const cameThrough = (entry: FileEntry, size: number): void => {
    const { service, owner, id, at } = entry;
    const key = keyOf(entry);
    const hit: Hit = { service, owner, id, size, at };
    done.set(key, { hit, at, here: Date.now() });
    if (!entry.before) labels.set(key, { ...noteOf(entry), ...keys.get(key), changed: 0 });
    deleted.set(versionOf(hit), false);
  };

  const wentAway = (file: FileEntry): void => {
    const key = keyOf(file);
    done.set(key, { at: file.at, here: Date.now() });
    deleted.set(versionOf(file), true);
    gone.add(key);
  };

  const readNames = async (who: Me): Promise<string[]> => {
    const all = await namesOf(who);
    myNames = new Set(all);
    return all;
  };

  const readGroups = async (who: Me) => {
    const all = await groupsOf(who);
    groups = { mine: new Set(all.map((g) => g.id)), sealed: all.filter((g) => !g.open).map((g) => g.id) };
    return all;
  };

  const opener = async (): Promise<Opener> => ({ publicKey: signIn ? await signIn.then((m) => m.publicKey, () => '') : '', groups: groups?.sealed ?? [] });

  const open = (hit: Hit, seal: Seal | undefined, patience: number) => openFile({ ...hit, seal }, opener, never(), undefined, patience);

  /** What a list says on QDN, as far as it was read. */
  const onQdn = (id: ListId): Notes => join(...[...lists.values()].filter((l) => listKeyOf(l.id) === listKeyOf(id)).map((l) => l.notes));

  /** Everything that is known about files and folders, from wherever it comes. */
  const known = (old: Notes = NO_NOTES): Notes => settle(join(...[...lists.values()].map((l) => l.notes), old, { files: labels, folders: NO_NOTES.folders }));

  // ---- deleted files -----------------------------------------------------------------------------

  /** Opens the smallest ones: one byte in the place of a file is how QDN deletes. */
  const look = (hits: readonly Hit[], all: Notes): Promise<unknown> =>
    Promise.all(
      hits
        .filter((hit) => typeof deleted.get(versionOf(hit)) !== 'boolean' && maybeDeleted(hit, all) === 'look')
        .map((hit) => looking(async () => void deleted.set(versionOf(hit), await open(hit, sealOf(hit, all), PATIENCE.tiny).then(({ blob }) => blob.size <= 1, () => null)))),
    );

  /** Those that are there, and notes down which ones are gone. What couldn't be looked at (yet) stays out, unless a list knows it. */
  const alive = (hits: readonly Hit[], all: Notes): Hit[] =>
    hits.filter((hit) => {
      const says = deleted.get(versionOf(hit));
      const maybe = says ? 'yes' : maybeDeleted(hit, all);
      if (maybe === 'yes') gone.add(keyOf(hit));
      else if (maybe === 'no' || says === false) gone.delete(keyOf(hit));
      return maybe === 'look' ? says === false || (says === null && !!noteFor(all, hit)) : maybe === 'no';
    });

  /** Very small ones that nobody has right now, and no list knows. They stay out, and that is said. */
  const inDoubt = (hits: readonly Hit[], all: Notes): Hit[] => hits.filter((hit) => deleted.get(versionOf(hit)) === null && maybeDeleted(hit, all) === 'look' && !noteFor(all, hit));

  // ---- names that are in no list -----------------------------------------------------------------

  /** The name of a new file that lies there sealed, and what opens it. */
  const readLabel = async (hit: Hit, seal: Seal): Promise<void> => {
    const found = await askLabel({ ...hit, seal }, await opener());
    titles.set(versionOf(hit), null);
    if (!found) return;
    const { label, group } = found;
    labels.set(keyOf(hit), { service: hit.service, owner: hit.owner, id: hit.id, name: label.name, type: typeOf(label.name), size: 0, sealed: seal.for, changed: 0, ...(label.key ? { key: to64(label.key) } : {}), ...(label.iv ? { iv: to64(label.iv) } : {}), ...(group === undefined ? {} : { group }) });
  };

  /** Asks QDN what files were called, and tells now and then. Whoever calls it tells once more at the end. */
  const askTitles = async (hits: readonly Hit[], old: Notes, tell: () => void): Promise<void> => {
    const all = known(old);
    const nameless = alive(hits, all).filter((hit) => !titles.has(versionOf(hit)) && !noteFor(all, hit)?.name && entryOf(hit, all));
    // Other apps give their files titles, and one question for each service brings them all.
    const foreign = nameless.filter((hit) => readId(hit.service, hit.id).is === 'other');
    if (foreign.length) {
      const found = await titlesOf([...new Set(foreign.map((h) => h.owner))], [...new Set(foreign.map((h) => h.service))]);
      const says = new Map(found.hits.map((h) => [keyOf(h), h.title]));
      for (const hit of foreign) {
        const title = says.get(keyOf(hit));
        if (says.has(keyOf(hit))) titles.set(versionOf(hit), title ? { name: title, type: '' } : null);
      }
      tell();
    }
    const mine = nameless
      .flatMap((hit) => {
        const seal = sealOf(hit, all);
        const label = seal && isFresh(hit) ? seal : undefined;
        // An old private file tells its name to nobody.
        return readId(hit.service, hit.id).is === 'other' || (seal?.for === 'me' && !label) ? [] : [{ hit, seal, label }];
      })
      .sort((a, b) => b.hit.at - a.hit.at)
      .slice(0, NAMES_MAX);
    let told = Date.now();
    for (let i = 0; i < mine.length; i += NAMES_STEP) {
      await Promise.all(mine.slice(i, i + NAMES_STEP).map(({ hit, seal, label }) => (label ? readLabel(hit, label) : askName(hit, !!seal).then((title) => void titles.set(versionOf(hit), title))).catch(() => undefined)));
      if (Date.now() - told < TELL_MS) continue;
      tell();
      told = Date.now();
    }
  };

  // ---- lists -------------------------------------------------------------------------------------

  /** The folders and names 0.2.7 saved to QDN. null: there are none in it, or it isn't sealed for this account. */
  const readBackup = (hit: Hit): Promise<OldList | null> =>
    twice(() =>
      open(hit, { for: 'me' }, PATIENCE.list).then(
        async ({ blob }) => readOldList(JSON.parse(await blob.text())),
        (e: unknown) => {
          if (reasonOf(e) === 'gone') return null;
          throw e;
        },
      ),
    );

  /**
   * Reads a new list, if that version of it isn't known yet. Its id says whether it is sealed. When one that
   * should be lies there open, it is from somebody without a key, and counts only under one's own name.
   */
  const readList = async (hit: Hit, id: ListId): Promise<void> => {
    const place = keyOf(hit);
    const there = lists.get(place);
    if (there && (there.version === versionOf(hit) || (there.at > hit.at && isNew(there)))) {
      unreadLists.delete(place);
      return;
    }
    unreadLists.set(place, listKeyOf(id));
    const foreign = id.group !== undefined && !myNames.has(hit.owner);
    if (foreign && hit.size > MOST_PACKED) throw new Problem('list');
    const isOpen = !!groupOfList(hit.id)?.open;
    const { blob, bare } = await twice(() => open(hit, id.group === undefined ? { for: 'me' } : isOpen ? undefined : { for: 'group', group: id.group }, PATIENCE.list));
    if (foreign && bare && !isOpen) return forgetList(place);
    const notes = await unpack(new Uint8Array(await blob.arrayBuffer()), id, foreign);
    // One byte is what is left of a deleted one.
    if (!notes && blob.size > 1) throw new Problem('list');
    lists.set(place, { id, ...(isOpen ? { open: true } : {}), version: versionOf(hit), at: hit.at, notes: notes ?? NO_NOTES });
    unreadLists.delete(place);
  };

  const forgetList = (place: string): void => {
    lists.delete(place);
    unreadLists.delete(place);
  };

  /** What opens a file, as it stands next to it. A list that is saved later than its files names it, too. */
  const inLabel = (id: string): Keys => {
    const { key, iv, sum } = labels.get(id) ?? {};
    return { ...(key ? { key } : {}), ...(iv ? { iv } : {}), ...(sum ? { sum } : {}) };
  };

  /** The way a list is written: without files that are gone and, when it is sealed, with the keys that came to light. */
  const forQdn = ({ files, folders, ...rest }: Notes, sealed: boolean): Notes => ({ ...rest, folders, files: new Map([...files].flatMap(([key, note]) => (gone.has(key) ? [] : [[key, sealed ? { ...inLabel(key), ...note, ...keys.get(key) } : note]]))) });

  /**
   * Lists as they go to QDN: what is there now, read again, with what is new. So two devices don't undo each
   * other, and what couldn't be read is never replaced (F16, F49). None: QDN knows it all.
   */
  const prepareList = async ({ owner, group, notes }: ToSave): Promise<ReadyList[]> => {
    const id: ListId = { owner, group };
    const who = await me();
    const names = await readNames(who);
    if (!names.length) throw new Problem('noName');
    const found = group === undefined ? await myListOf(names) : await listsOfGroup(group, owner);
    if (found.missing) throw new Problem('list');
    const failed = new Set<string>();
    await Promise.all(found.hits.map((hit) => readList(hit, id).catch(() => void failed.add(keyOf(hit)))));

    const write = async (what: Notes, base: (place: string) => Notes, name: string, seal?: Seal): Promise<ReadyList[]> => {
      if (!sizeOf(what)) return [];
      const where = group === undefined ? { service: 'DOCUMENT_PRIVATE', identifier: MY_LIST_ID } : { service: 'DOCUMENT', identifier: groupListId(group, !seal) };
      const place = keyOf({ ...where, owner: name, id: where.identifier });
      // A copy under another name isn't replaced, and joined again as soon as it can be read.
      if (failed.has(place)) throw new Problem('list');
      if (!sizeOf(without(forQdn(what, !!seal), onQdn(id)))) return [];
      const all = forQdn(join(what, base(place)), !!seal);
      const content = to64(await pack(writeNotes(all, id, Date.now())));
      const data64 = !seal ? content : await askHub(seal.for === 'me' ? { action: 'ENCRYPT_DATA_WITH_SHARING_KEY', data64: content } : { action: 'ENCRYPT_QORTAL_GROUP_DATA', data64: content, groupId: group }, HUB_MS);
      if (typeof data64 !== 'string') throw new Problem('unknown');
      // Newer than the one it replaces. Which time QDN gives it shows when it is listed, and the clock here can be wrong.
      const at = Math.max(0, ...found.hits.filter((h) => keyOf(h) === place).map((h) => h.at)) + 1;
      const saved = () => {
        lists.set(place, { id, ...(seal ? {} : { open: true }), version: '', at, notes: all, here: Date.now() });
        // A copy that can't be read doesn't keep what was just saved waiting.
        for (const [other, key] of unreadLists) if (key === listKeyOf(id)) unreadLists.delete(other);
      };
      return [{ parcel: { ...where, name, filename: seal ? 'list.sealed' : 'list.json.gz', data64 }, saved }];
    };

    if (group === undefined) {
      const primary = await primaryOf(who);
      const name = names.includes(primary) ? primary : (found.hits[0]?.owner ?? names[0]);
      // The first time, all that 0.2.7 knew goes along (C1).
      const old = await (own ?? Promise.reject(new Error('not read'))).then((o) => o.old, () => NO_NOTES);
      return write(join(notes, old), () => onQdn(id), name, { for: 'me' });
    }
    const base = (place: string) => lists.get(place)?.notes ?? NO_NOTES;
    // Asked once more: only when it is sure that a group is open now, something may lie there open.
    const { closed, open: rest } = (await groupWith(group)).open ? apart(notes, base(keyOf({ service: 'DOCUMENT', owner, id: groupListId(group) }))) : { closed: notes, open: NO_NOTES };
    return [...(await write(closed, base, owner, { for: 'group', group })), ...(await write(rest, base, owner))];
  };

  // ---- what is known at the start ----------------------------------------------------------------

  let vault: Vault | null = null;
  let opening: Promise<void> | null = null;

  /** What was in the vault counts until something newer is known. */
  const takeOver = (known: Remembered): void => {
    known.pictures.forEach(([file, at]) => places.set(file, at));
    known.kinds?.forEach(([version, type]) => kinds.set(version, type));
    if (searched) return;
    groups ??= { mine: new Set(known.groups.mine), sealed: known.groups.sealed, old: true };
    for (const [place, list] of known.lists) {
      if (lists.has(place)) continue;
      lists.set(place, list);
      unreadLists.set(place, listKeyOf(list.id));
    }
    const add = <T>(to: Map<string, T>, from: Iterable<readonly [string, T]>) => [...from].forEach(([key, value]) => to.has(key) || to.set(key, value));
    add(labels, known.labels.files);
    add(titles, known.titles);
    add(deleted, known.deleted);
    for (const [id, group] of known.seen) if (!seen.has(id)) seen.set(id, { ...group, old: true });
    if (!fresh) last = { hits: known.hits, old: known.old, notes: [], blind: known.blind };
  };

  /** Opens the vault, once. Whatever goes wrong with it: then the files are read as if there were none. */
  const remembered = (): Promise<void> =>
    (opening ??= me()
      .then(async (who) => {
        vault = vaultOf(here, who.address, deviceKey);
        const known = await vault.open();
        if (known) takeOver(known);
      })
      .catch(() => {
        opening = null;
      }));

  /** Only what is about files that are shown: the rest would pile up. */
  const allKnown = (): Remembered => {
    const groupsKept = [...seen].slice(-GROUPS_KEPT);
    const { old = NO_NOTES, blind = false } = last ?? {};
    const hits = current(last?.hits ?? []);
    const shown = [...hits, ...groupsKept.flatMap(([, group]) => group.hits)];
    const files = new Set(shown.map(keyOf));
    const versions = new Set(shown.map(versionOf));
    const visited = new Set(groupsKept.map(([id]) => id));
    const mine = new Set(hits.map((h) => h.owner));
    return {
      hits,
      old,
      blind,
      groups: { mine: [...(groups?.mine ?? [])], sealed: groups?.sealed ?? [] },
      seen: groupsKept.map(([id, { hits: there, left, about }]) => [id, { hits: there, left, about }]),
      lists: [...lists].filter(([, { id }]) => id.group === undefined || visited.has(id.group) || mine.has(id.owner)),
      labels: { files: new Map([...labels].filter(([key]) => files.has(key))), folders: NO_NOTES.folders },
      titles: [...titles].filter(([version]) => versions.has(version)),
      kinds: [...kinds].filter(([version]) => versions.has(version)),
      deleted: [...deleted].flatMap(([version, is]) => (is !== null && versions.has(version) ? [[version, is] as [string, boolean]] : [])),
      pictures: [...places],
    };
  };

  let timer: ReturnType<typeof setTimeout> | undefined;
  /** Notes down what is known, for the next start. Not at once: with many files it takes a moment, and more may come. */
  const noteDown = (): void => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const note = async () => {
        await remembered();
        // Half of the files would be less than what is there.
        if (last && !last.notes.includes('someFiles')) await vault?.put(allKnown());
      };
      note().catch(() => undefined);
    }, later);
  };

  // ---- one's own files ---------------------------------------------------------------------------

  /** Reads everything one's own names have. `tell` gets the first view, before the slow answers are in. */
  const readOwn = async (tell: (own: Own) => void): Promise<Own> => {
    const who = await me();
    const [names] = await Promise.all([readNames(who), groups && !groups.old ? null : readGroups(who).catch(() => null)]);
    if (!names.length) {
      fresh = true;
      return (last = { hits: [], old: NO_NOTES, notes: [], blind: false });
    }
    // What the vault knows about a list needn't be loaded and opened once more.
    const [onDevice, first] = await Promise.all([readOldDevice(who.address, names), filesOf(names), Promise.race([remembered(), pause(FOR_FOLDERS_MS)])]);
    if (first.missing === first.asked) throw new Problem('node');

    let found: Found = first;
    let unread = false;
    let blind = false;
    const backups: OldList[] = [];
    const old = () => joinOldLists([...onDevice, ...backups]);
    const mine = () => onQdn(MY_LIST);
    const state = (complete: boolean): Own => {
      const notes: Note[] = [];
      if (found.missing || blind) notes.push('someFiles');
      if (unread) notes.push('savedFolders');
      else if (!sizeOf(old()) && !sizeOf(mine()) && found.hits.some((h) => readId(h.service, h.id).is === 'mine' && !isFresh(h))) notes.push('noFolders');
      else if (complete && onlyHere(joinOldLists(onDevice), join(mine(), joinOldLists(backups)))) notes.push('onlyHere');
      return { hits: found.hits, old: old(), notes, blind: blind || !complete };
    };

    const reading = Promise.all(
      first.hits.map((hit) => {
        // Not read is not "no folders": it is said, and nothing is ever saved over it (C8, F16).
        const failed = () => void (unread = true);
        if (OLD_BACKUPS.includes(hit.id)) return readBackup(hit).then((list) => void (list && backups.push(list)), failed);
        if (hit.id === MY_LIST_ID) return hit.service === 'DOCUMENT_PRIVATE' ? readList(hit, MY_LIST).catch(failed) : undefined;
        const group = groupOfList(hit.id)?.group;
        if (group === undefined || hit.service !== 'DOCUMENT') return undefined;
        return readList(hit, { owner: hit.owner, group }).catch((e: unknown) => {
          // A group one has left keeps its key to itself, and so can one that is open by now: that is nothing to talk about.
          if (!groups || (groups.mine.has(group) && (reasonOf(e) !== 'locked' || groups.sealed.includes(group)))) blind = true;
          else unreadLists.delete(keyOf(hit));
        });
      }),
    );
    await Promise.race([Promise.all([reading, look(first.hits, known(old()))]), pause(FOR_FOLDERS_MS)]);
    fresh = true;
    tell(state(false));

    await reading;
    searched = !first.missing;
    if (searched) {
      // A list the node doesn't have any more, like one under a name that was sold, says nothing.
      const there = new Set(first.hits.map(keyOf));
      for (const place of [...unreadLists.keys()]) {
        const list = lists.get(place);
        if (!list || there.has(place) || !(list.id.group === undefined || names.includes(list.id.owner))) continue;
        if (!isNew(list)) lists.delete(place);
        unreadLists.delete(place);
      }
    }
    // Files in places only a list knows, and files of names that are no longer one's own.
    const files = [...join(mine(), old()).files.values()];
    const now = new Set(names);
    const former = files.filter((f) => f.owner && !now.has(f.owner));
    const formerFiles = new Set(former.map(keyOf));
    const [odd, others] = await Promise.all([
      oddFilesOf(names, files.map((f) => f.service)),
      former.length ? formerFilesOf([...new Set(former.map((f) => f.owner))], [...new Set(former.map((f) => f.service))]) : NOTHING_FOUND,
    ]);
    found = together(first, odd, { ...others, hits: others.hits.filter((h) => formerFiles.has(keyOf(h))) });
    return (last = state(true));
  };

  /** Everything that isn't shown in a group one is in. A group one has left has no place of its own any more. */
  const listOfMine = ({ hits, old, notes, blind }: Own): Listing => {
    const all = known(old);
    const now = current(hits);
    const shown = (hit: Hit): FileEntry[] => {
      const group = groupOfHit(hit, all);
      if (group === undefined ? blind && isFresh(hit) && readId(hit.service, hit.id).is === 'group' : !groups || groups.mine.has(group)) return [];
      const entry = entryOf(hit, all, titleOf(versionOf(hit)));
      return entry ? [entry] : [];
    };
    return {
      files: alive(now, all).flatMap(shown),
      folders: foldersOf(all),
      unread: [],
      notes: inDoubt(now, all).flatMap(shown).length ? [...notes, 'smallFiles'] : notes,
    };
  };

  /** The files of a group: everybody's, with the folders of all members. An empty one of somebody who has left could never be deleted by anybody. */
  const listOfGroup = (id: number, { hits, missing }: { hits: readonly Hit[]; missing: number }, mine: Own | null, unread: ReadonlySet<string>, left: ReadonlySet<string>, about?: Group): Listing => {
    const all = known(mine?.old);
    // The oldest ids don't say which group they belong to, the lists do.
    const here = [...new Map(current([...(mine?.hits ?? []), ...hits]).filter((hit) => groupOfHit(hit, all) === id).map((hit) => [keyOf(hit), hit])).values()];
    const files = alive(here, all).flatMap((hit): FileEntry[] => {
      const entry = entryOf(hit, all, titleOf(versionOf(hit)));
      return entry ? [{ ...entry, group: id, ...(left.has(hit.owner) ? { ownerLeft: true } : {}) }] : [];
    });
    const used = new Set<string>();
    if (left.size) for (const { folder } of files) for (let at = folder; at && !used.has(at); at = all.folders.get(at)?.parent ?? null) used.add(at);
    return {
      files,
      folders: foldersOf(all, id).filter((f) => !f.owner || !left.has(f.owner) || used.has(f.id)),
      unread: [...unread].sort((a, b) => a.localeCompare(b)),
      notes: [...(missing ? (['someFiles'] as const) : []), ...(inDoubt(here, all).length ? (['smallFiles'] as const) : []), ...(mine?.notes.includes('savedFolders') ? (['savedFolders'] as const) : [])],
      about,
    };
  };

  /** Opens a file, and notes down what came to light with it: its key, and whether it is sealed at all. */
  const openNow = async (file: FileEntry, signal: AbortSignal, onPart?: (part: number) => void, patience?: number): Promise<Blob> => {
    const seal = file.seal ? { ...keys.get(keyOf(file)), ...file.seal } : undefined;
    const { blob, key, bare, label } = await openFile({ ...file, seal }, opener, signal, onPart, patience);
    if (key) keys.set(keyOf(file), { ...keys.get(keyOf(file)), key, ...(label?.iv ? { iv: to64(label.iv) } : {}) });
    opened.set(versionOf(file), { key, bare, large: !!label?.iv });
    if (blob.type && !typeOf(file.name, file.type)) kinds.set(versionOf(file), blob.type);
    return blob;
  };

  /** Of a film that lies open, the browser takes only as much as it needs. */
  const isFilm = (file: FileEntry): boolean => kindOf(file) === 'video' && !file.seal;

  /** Where a player gets a file that lies open. With the time in it: it remembers for a while what it got, and a newer version has the same address. */
  const addressOf = (file: FileEntry): string => `${fileAddress(file)}?v=${file.at}`;

  /** Only when all of the file is here: no node fetches a whole film for a small picture, or a sound for a link. */
  const ifHere = async (file: FileEntry, signal: AbortSignal): Promise<string> => {
    if (file.seal) throw new Problem('locked');
    const { status, localChunkCount: have = 0, totalChunkCount: all = 0 } = (await askNode(address(['arbitrary', 'resource', 'status', file.service, file.owner, file.id || 'default']), { signal })) as { status?: string; localChunkCount?: number; totalChunkCount?: number };
    if (status !== 'READY' && !(all && have >= all && file.size <= FILM_TO_BUILD)) throw new Problem('waiting');
    if (maybeSealed(file.id) && (await isSealed(file, signal))) throw new Problem('locked');
    return addressOf(file);
  };

  const momentOf = async (file: FileEntry): Promise<Blob | null> => ofFilm(await ifHere(file, never()));

  /** What gets a small picture without being asked: what is quickly here and quickly drawn. */
  const worthIt = (file: FileEntry): boolean => {
    if (isFilm(file)) return nodeIsHere();
    const type = typeOf(file.name, file.type);
    if (file.size > picturesUpTo() || !canDraw(type)) return false;
    // Of strangers' PDFs none is opened unasked. A sealed one is from somebody in the group.
    if (type === 'application/pdf') return file.size <= PAGES_UPTO && (file.group === undefined || !!file.seal);
    return kindOf(file) === 'picture' || !!file.seal;
  };

  const pictures = smallPictures(
    async (file) => (isFilm(file) ? momentOf(file) : smallOf(await openNow(file, never(), undefined, PATIENCE.picture))),
    worthIt,
    {
      has: (file) => places.has(file),
      get: async (file) => {
        const at = places.get(file) ?? NOTHING;
        if (at === NOTHING) return null;
        if (!vault) throw new Error('not open');
        return vault.picture(at, file);
      },
      put: (file, picture) => {
        void remembered().then(() => {
          if (!picture) {
            places.set(file, NOTHING);
            return noteDown();
          }
          const at = (([...places.values()].filter((place) => place !== NOTHING).at(-1) ?? -1) + 1) % PICTURES_KEPT;
          for (const [other, its] of places) if (its === at || other === file) places.delete(other);
          places.set(file, at);
          return vault?.putPicture(at, file, picture).then(noteDown);
        }).catch(() => places.delete(file));
      },
      drop: (file) => void places.delete(file),
    },
  );

  // ---- publishing --------------------------------------------------------------------------------

  /** Makes what a file is sealed with. That comes first: the list that goes along names it. */
  const giveKeys = async (item: ToPublish): Promise<void> => {
    const { entry, file } = item;
    if (!entry.seal || entry.before || making.has(entry.id)) return;
    const mine = entry.seal.for === 'me' ? await makeKey() : undefined;
    const large = file.size > wholeUpTo();
    const key = mine?.key ?? (large ? newKey() : undefined);
    const iv = large ? newIv() : undefined;
    const sum = large ? await sumOf(await contentToSend(item)) : '';
    making.set(entry.id, { own: mine, key, iv });
    if (key) keys.set(keyOf(entry), { key: to64(key), ...(iv ? { iv: to64(iv) } : {}), ...(sum ? { sum } : {}) });
  };

  /**
   * The next version of a sealed file. Whatever opens the one before opens it, too, so links that are out
   * go on working. What stands next to it goes out again as it is.
   */
  const nextParcel = async (item: ToPublish, seal: Seal): Promise<Parcel> => {
    const { entry } = item;
    const { service, owner, id } = entry;
    // A key and its beginning are never used for two contents.
    if (seal.iv || keys.get(keyOf(entry))?.iv) throw new Problem('unknown');
    const { title, description } = await textNextTo(entry);
    if (!title && entry.from !== 'old') throw new Problem('waiting');
    const content = await contentToSend(item);
    const there = { service, name: owner, identifier: id, ...(title ? { title } : {}), ...(description ? { description } : {}) };
    let sealed: Blob;
    if (seal.for === 'group') {
      const group = seal.group ?? entry.group;
      if (group === undefined) throw new Problem('unknown');
      // Even when no list says how it was sealed: `keyInLabel` looks for the same with one's own.
      if ('fresh' in readId(service, id) && (await openGroupLabel(title + description, group)).iv) throw new Problem('unknown');
      sealed = await sealForGroup(content, group);
    } else {
      // An old one has nothing next to it. Without a key of its own no link opens it, so it can get a new one.
      const old = async () => (await keyInFile({ ...entry, seal: { ...keys.get(keyOf(entry)), ...seal } }, opener, never())) ?? makeKey();
      sealed = await sealForMe(content, entry.from === 'old' ? await old() : await keyInLabel(id, title + description));
    }
    // Hub takes no files for private places.
    if (service.endsWith('_PRIVATE')) return { ...there, data64: await as64(sealed) };
    const filename = seal.for === 'group' ? 'group.sealed' : 'private.sealed';
    return { ...there, filename, file: new File([sealed], filename) };
  };

  const parcelOf = async (item: ToPublish): Promise<Parcel> => {
    const { entry } = item;
    if (entry.before && entry.seal) return nextParcel(item, entry.seal);
    const where = { service: entry.service, name: entry.owner, identifier: entry.id };
    const content = await contentToSend(item);
    if (!entry.seal && entry.before) {
      // It may have another name by now, in a list only its owner can read: for all others it keeps the one it has.
      const { title, description, filename: known } = await textNextTo(entry);
      if (!title && entry.from !== 'old') throw new Problem('waiting');
      const filename = known || diskName(title || withEnding('file', typeOf(entry.name, entry.type)));
      return { ...where, filename, ...(title ? { title } : {}), ...(description ? { description } : {}), file: new File([content], filename, { type: entry.type }) };
    }
    if (!entry.seal) {
      const filename = diskName(entry.name);
      return { ...where, filename, title: cutBytes(entry.name, 80), file: new File([content], filename, { type: entry.type }) };
    }
    const { own: mine, key, iv } = making.get(entry.id) ?? {};
    const { seal } = entry;
    const group = seal.for === 'group' ? seal.group : undefined;
    // Never out of the house unsealed.
    if (seal.for === 'me' ? !mine : group === undefined) throw new Problem('unknown');
    const label = mine ? labelForMe(entry.id, { name: entry.name, key, iv }, mine) : await labelForGroup({ name: entry.name, key, iv }, group as number);
    const filename = mine ? 'private.sealed' : 'group.sealed';
    if (key && iv) return { ...where, filename, ...label, file: new File([content], filename), encryption: { encryptionType: 'streamed-v1', key: to64(key), iv: to64(iv) } };
    return { ...where, filename, ...label, file: new File([mine ? await sealForMe(content, mine) : await sealForGroup(content, group as number)], filename) };
  };

  return {
    madeUp: false,
    safe: sealedDevice(here, deviceKey),
    whose: async () => (await me()).address,

    async account() {
      const who = await me();
      const [names, all, balance] = await Promise.all([readNames(who), readGroups(who).catch(() => null), balanceOf(who).catch(() => null)]);
      return { address: who.address, names, groups: all, balance };
    },

    async mine(onPart = () => undefined) {
      const run = readOwn((part) => onPart(listOfMine(part)));
      own = run;
      const before = remembered().then(() => last && !fresh && onPart(listOfMine(last)));
      const all = await run.catch(async (e: unknown) => {
        if (own === run) own = null;
        await Promise.race([before, pause(FOR_FOLDERS_MS)]);
        throw e;
      });
      const tell = () => onPart(listOfMine(all));
      tell();
      // Asking for many names takes a while, and nobody has to wait for it.
      noteDown();
      await Promise.all([look(all.hits, known(all.old)).then(tell), askTitles(all.hits, all.old, tell)]);
      noteDown();
      return listOfMine(all);
    },

    async group(id, onPart = () => undefined) {
      // Without an account, or when it can't be read, the files of the group are still there.
      const run = (own ??= readOwn(() => undefined));
      const mine = run.catch((e: unknown): Own | null => {
        if (own === run) own = null;
        // One's own lists also know folders of the group, from before there was a list for each group.
        return e instanceof Problem && e.reason === 'signIn' ? null : { hits: [], old: NO_NOTES, notes: ['savedFolders'], blind: true };
      });
      let begun = false;
      const before = remembered().then(() => {
        const group = seen.get(id);
        if (group?.old && !begun) onPart(listOfGroup(id, { hits: group.hits, missing: 0 }, last, NOBODY, new Set(group.left), group.about));
      });
      const [first, there, soon] = await Promise.all([filesOfGroup(id), listsOfGroup(id), Promise.race([mine, pause(FOR_FOLDERS_MS).then(() => null)])]);
      if (first.missing === first.asked) {
        await Promise.race([before, pause(FOR_FOLDERS_MS)]);
        throw new Problem('node');
      }
      let found: Found = { ...first, missing: first.missing + there.missing, hits: first.hits.filter((hit) => groupOfHit(hit, NO_NOTES) === id) };
      const unread = new Set<string>();
      const leaving = whoLeft(id, [...new Set([...found.hits, ...there.hits].map((h) => h.owner))]);

      let asked: Promise<Group | undefined> | undefined;
      const now = () => (asked ??= groupWith(id).catch(() => undefined));

      /**
       * Everybody can put a list there. A sealed one is from somebody who had a key. One that lies open counts in
       * an open group, and in a private one when it is from a member: from the time when the group was open.
       */
      const readOne = async (hit: Hit): Promise<void> => {
        const place = keyOf(hit);
        try {
          if (groupOfList(hit.id)?.open && !(await now())?.open) {
            const left = await leaving;
            if (!left) throw new Problem('node');
            if (left.has(hit.owner)) return forgetList(place);
          }
          await looking(() => readList(hit, { owner: hit.owner, group: id }));
        } catch (e) {
          // One that no key opens is not for this group, or from before it was open. Nobody has to hear of it.
          const strange = /^(locked|list)$/.test(reasonOf(e)) && (await leaving)?.has(hit.owner);
          if (strange || (reasonOf(e) === 'locked' && (await now())?.open)) unreadLists.delete(place);
          else unread.add(hit.owner);
        }
      };

      const reading = (async () => {
        // A list the node doesn't have any more says nothing.
        const places = new Set(there.hits.map(keyOf));
        if (!there.missing) for (const [place, list] of lists) if (list.id.group === id && !places.has(place) && !isNew(list)) forgetList(place);
        if (!there.hits.length) return;
        await Promise.all(there.hits.map(readOne));
        const said = there.hits.flatMap((hit) => [...onQdn({ owner: hit.owner, group: id }).files.values()]);
        if (said.length) found = together(found, await newFilesOf([...new Set(said.map((f) => f.owner))], [...new Set(said.map((f) => f.service))]));
      })();
      await Promise.race([Promise.all([reading, look(found.hits, known(soon?.old))]), pause(FOR_FOLDERS_MS)]);
      begun = true;
      onPart(listOfGroup(id, found, soon, unread, NOBODY));

      const all = await mine;
      await reading;
      const [left, about] = await Promise.all([leaving.then((names) => names ?? NOBODY), groups?.mine.has(id) ? undefined : now()]);
      const notes = known(all?.old);
      const hits = current([...found.hits, ...(all?.hits ?? [])]).filter((hit) => groupOfHit(hit, notes) === id);
      const result = () => listOfGroup(id, found, all, unread, left, about);
      const tell = () => onPart(result());
      tell();
      await Promise.all([look(hits, notes).then(tell), askTitles(hits, all?.old ?? NO_NOTES, tell)]);
      seen.delete(id);
      if (!found.missing) seen.set(id, { hits, left: [...left], about });
      noteDown();
      return result();
    },

    async content(file, signal, onPart) {
      const blob = await openNow(file, signal, onPart);
      pictures.keep(file, blob);
      return blob;
    },

    async asItIs(file, signal, onPart) {
      if (file.seal) return null;
      await arrive(file, signal, onPart);
      return maybeSealed(file.id) && (await isSealed(file, signal)) ? null : addressOf(file);
    },

    ifHere,

    sealOf: (file) => file.seal && { ...keys.get(keyOf(file)), ...file.seal },

    linkKey(file) {
      const { seal } = file;
      if (!seal && !maybeSealed(file.id)) return '';
      const known = { ...keys.get(keyOf(file)), ...seal };
      const found = opened.get(versionOf(file));
      if (known.iv || found?.large) throw new Problem('large');
      if (seal?.for === 'group' || found?.bare) return '';
      // The new ones were sealed here. The list of an old one can have a key that doesn't fit (F10).
      if (known.key && 'fresh' in readId(file.service, file.id)) return known.key;
      // Publishing it again with a new key would end all links that are out already (F27).
      if (found && !found.key) throw new Problem('noKey');
      return found?.key;
    },

    smallPicture: pictures.of,
    drawSmall: pictures.draw,
    typeFound: (file) => kinds.get(versionOf(file)) ?? '',
    watchSmall: pictures.watch,

    async publish(files, toSave, onStep, onWait = () => undefined) {
      const { publicKey } = await me();
      const going: ToPublish[] = [];
      for (const item of files) {
        try {
          await giveKeys(item);
          going.push(item);
        } catch (e) {
          onStep({ id: keyOf(item.entry), state: 'failed', reason: reasonOf(e), said: wordsOf(e) });
        }
      }
      if (!going.length) return;
      const ready: ReadyList[] = [];
      for (const list of toSave) {
        // What QDN knows since the first try isn't paid again.
        if (!sizeOf(without(list.notes, onQdn(list)))) continue;
        // The files can go without it: their names go with them, and the list waits on the device.
        ready.push(...(await prepareList(list).catch(() => [])));
      }
      const tell = (step: Step) => {
        const item = step.state === 'done' ? going.find((i) => keyOf(i.entry) === step.id) : undefined;
        // Right now it is in memory. Later it would have to be opened first.
        if (item) pictures.keep(item.entry, item.file.slice(0, item.file.size, item.entry.type));
        if (item) cameThrough(item.entry, item.file.size);
        onStep(step);
      };
      await sendBatch({ publicKey, lists: ready.map((r) => r.parcel), items: going.map((item) => ({ id: keyOf(item.entry), prepare: () => parcelOf(item) })), onStep: tell, onWait, onLists: () => ready.forEach((r) => r.saved()) });
      noteDown();
    },

    async isPublished(file) {
      const { status } = (await askNode(address(['arbitrary', 'resource', 'status', file.service, file.owner, file.id]))) as { status?: string };
      if (!status) throw new Problem('node');
      if (status === 'NOT_PUBLISHED') return false;
      cameThrough(file, file.size);
      return true;
    },

    newest: async (file) => (await newestOf(file))?.at ?? 0,

    async saveLists(toSave) {
      const { publicKey } = await me();
      const ready: ReadyList[] = [];
      for (const list of toSave) ready.push(...(await prepareList(list)));
      if (!ready.length) return;
      await roomFor(ready.length, publicKey, () => undefined);
      const { failed, unsure } = await publishAll(ready.map((r) => r.parcel));
      ready.filter(({ parcel }) => !failed.has(parcel) && !unsure.has(parcel)).forEach((r) => r.saved());
      noteDown();
      if (failed.size) throw new Problem('unknown', [...failed.values()][0]);
      if (unsure.size) throw new Problem('late');
    },

    saved(list) {
      const key = listKeyOf(list);
      const read = [...lists.values()].filter((l) => listKeyOf(l.id) === key);
      // What was saved here long ago may never have got there: only the node can tell.
      if ([...unreadLists.values()].includes(key) || !(searched || read.length) || read.some((l) => l.here && !isNew(l))) return undefined;
      const there = onQdn(list);
      // Nothing that is said about a deleted file waits any longer, also when another device deleted it.
      return gone.size ? { ...there, files: new Map([...there.files, ...[...gone].map((key) => [key, SAID] as const)]) } : there;
    },

    async remove(files, onStep, onWait = () => undefined) {
      const { publicKey } = await me();
      const parcel = async ({ service, owner, id }: FileEntry): Promise<Parcel> => {
        // Private places take nothing that lies open, not even this.
        const data64 = service.endsWith('_PRIVATE') ? await askHub({ action: 'ENCRYPT_DATA_WITH_SHARING_KEY', data64: GONE }, HUB_MS) : GONE;
        if (typeof data64 !== 'string') throw new Problem('unknown');
        return { service, name: owner, identifier: id, data64 };
      };
      const byKey = new Map(files.map((file) => [keyOf(file), file]));
      const tell = (step: Step) => {
        const file = step.state === 'done' ? byKey.get(step.id) : undefined;
        if (file) wentAway(file);
        onStep(step);
      };
      await sendBatch({ publicKey, items: files.map((file) => ({ id: keyOf(file), prepare: () => parcel(file) })), onStep: tell, onWait });
      noteDown();
    },

    async isDeleted(file) {
      const now = await newestOf(file);
      if (!now || now.size > SEALED_BYTE) return false;
      // A note of three words is small, too: only what is in it tells.
      const is = (await open(now, file.seal, PATIENCE.tiny)).blob.size <= 1;
      if (is) wentAway(file);
      return is;
    },
  };
}

/** What in a group that is open now only those may know who had its key: the files sealed with it, and folders from that time, which its sealed list knows. */
function apart({ files, folders }: Notes, there: Notes): { closed: Notes; open: Notes } {
  const isSealed = ({ service, id, sealed }: FileNote): boolean => {
    const says = readId(service, id);
    return sealed === 'group' || (says.is === 'group' && says.sealed);
  };
  const part = (closed: boolean): Notes => ({ files: new Map([...files].filter(([, f]) => isSealed(f) === closed)), folders: new Map([...folders].filter(([key, f]) => (!!f.sealed || there.folders.has(key)) === closed)) });
  return { closed: part(true), open: part(false) };
}

/** Folders, places and names of private files that QDN doesn't know: with this device they would be gone. */
function onlyHere(device: Notes, there: Notes): boolean {
  const { files, folders } = without(device, there);
  return folders.size > 0 || [...files.values()].some((f) => !!f.sealed && !!f.name);
}
