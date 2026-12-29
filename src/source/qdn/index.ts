import { typeOf } from '../../files/kinds';
import { keyOf, type Group, type Listing, type Note, type Seal } from '../../files/types';
import { Problem, type Source } from '../source';
import { askMe, balanceOf, groupsOf, groupWith, namesOf, whoLeft, type Me } from './account';
import { arrive, fileAddress, isSealed, openFile, type Opener } from './content';
import { entryOf, groupOfHit, maybeDeleted, sealOf, type Title } from './entries';
import { maybeSealed, OLD_BACKUPS, readId } from './ids';
import { queueOf } from './node';
import { readOldDevice } from './oldDevice';
import { joinOldLists, knownFile, readOldList, type Known, type OldFolder, type OldList } from './oldLists';
import { smallPictures } from './pictures';
import { askName, filesOf, filesOfGroup, formerFilesOf, NOTHING_FOUND, oddFilesOf, titlesOf, together, type Found, type Hit } from './search';

const MB = 1024 * 1024;
/** How long the first view waits for folders that are only on QDN, so that files don't jump into them later. */
const FOR_FOLDERS_MS = 1500;
/** How long nothing may move before something that wasn't asked for is given up. */
const PATIENCE = { backup: 30_000, tiny: 8000, picture: 12_000 };
/** Names are asked for in steps, the newest files first, and only so many at one start. */
const NAMES_STEP = 40;
const NAMES_MAX = 600;

/** What is known about one's own files. It grows while the answers come in. */
interface Own {
  hits: readonly Hit[];
  known: Known;
  notes: Note[];
}

const NOTHING_KNOWN: Known = { folders: [], files: new Map() };
const NOBODY: ReadonlySet<string> = new Set();

const pause = (ms: number): Promise<void> => new Promise((go) => setTimeout(go, ms));
const never = (): AbortSignal => new AbortController().signal;
const versionOf = (hit: Hit): string => `${keyOf(hit)}@${hit.at}`;
const foldersOf = ({ folders }: Known, group?: number) => folders.filter((f: OldFolder) => f.group === group).map(({ id, name, parent }) => ({ id, name, parent }));

/** On one's own computer large pictures cost nothing, over the air they do. */
const nodeIsHere = (): boolean => /^(localhost|127\.|\[::1\])/.test(window.location.hostname);

/**
 * The files on QDN: what one's names and groups have there, with the folders and names from the lists
 * of 0.2.7 and the versions before it. It only looks: publishing, changing and deleting come later.
 */
export function qdnSource(): Source {
  let signIn: Promise<Me> | null = null;
  let own: Promise<Own> | null = null;
  let groups: { mine: Set<number>; sealed: number[] } | null = null;
  /** keys that came to light when files were opened */
  const keys = new Map<string, string>();
  /** What QDN calls files that are in no list. null: it doesn't know either. */
  const titles = new Map<string, Title | null>();
  /** Which of the smallest files were deleted. null: couldn't be looked at. */
  const deleted = new Map<string, boolean | null>();
  const looking = queueOf(3);

  /** Asked once. Declined or failed: the next one who needs it asks again. */
  const me = (): Promise<Me> => {
    signIn ??= askMe().catch((e: unknown) => {
      signIn = null;
      throw e;
    });
    return signIn;
  };

  const readGroups = async (who: Me) => {
    const all = await groupsOf(who);
    groups = { mine: new Set(all.map((g) => g.id)), sealed: all.filter((g) => !g.open).map((g) => g.id) };
    return all;
  };

  const opener = async (): Promise<Opener> => ({ publicKey: signIn ? await signIn.then((m) => m.publicKey, () => '') : '', groups: groups?.sealed ?? [] });

  const open = async (hit: Hit, seal: Seal | undefined, patience: number): Promise<Blob> => (await openFile({ ...hit, seal }, opener, never(), undefined, patience)).blob;

  // ---- deleted files -----------------------------------------------------------------------------

  /** Opens the smallest ones: one byte in the place of a file is how QDN deletes. */
  const look = (hits: readonly Hit[], known: Known): Promise<unknown> =>
    Promise.all(
      hits
        .filter((hit) => typeof deleted.get(versionOf(hit)) !== 'boolean' && maybeDeleted(hit, known) === 'look')
        .map((hit) => looking(async () => void deleted.set(versionOf(hit), await open(hit, sealOf(hit, known), PATIENCE.tiny).then((blob) => blob.size <= 1, () => null)))),
    );

  /** What couldn't be looked at (yet) stays out, unless a list knows it. */
  const alive = (hits: readonly Hit[], known: Known): Hit[] =>
    hits.filter((hit) => {
      const maybe = maybeDeleted(hit, known);
      if (maybe !== 'look') return maybe === 'no';
      const says = deleted.get(versionOf(hit));
      return says === false || (says === null && !!knownFile(known, hit));
    });

  // ---- names that are in no list -----------------------------------------------------------------

  /** Asks QDN what files were called, and tells after every step. */
  const askTitles = async (hits: readonly Hit[], known: Known, tell: () => void): Promise<void> => {
    const open = alive(hits, known).filter((hit) => !titles.has(versionOf(hit)) && !knownFile(known, hit)?.name && entryOf(hit, known));
    // Other apps give their files titles, and one question for each service brings them all.
    const foreign = open.filter((hit) => readId(hit.service, hit.id).is === 'other');
    if (foreign.length) {
      const found = await titlesOf([...new Set(foreign.map((h) => h.owner))], [...new Set(foreign.map((h) => h.service))]);
      const says = new Map(found.hits.map((h) => [keyOf(h), h.title]));
      for (const hit of foreign) {
        const title = says.get(keyOf(hit));
        if (says.has(keyOf(hit))) titles.set(versionOf(hit), title ? { name: title, type: '' } : null);
      }
      tell();
    }
    // A private file tells its name to nobody.
    const mine = open.filter((hit) => readId(hit.service, hit.id).is !== 'other' && sealOf(hit, known)?.for !== 'me').sort((a, b) => b.at - a.at).slice(0, NAMES_MAX);
    for (let i = 0; i < mine.length; i += NAMES_STEP) {
      await Promise.all(mine.slice(i, i + NAMES_STEP).map((hit) => askName(hit, !!sealOf(hit, known)).then((title) => void titles.set(versionOf(hit), title), () => undefined)));
      tell();
    }
  };

  // ---- one's own files ---------------------------------------------------------------------------

  /** The folders and names 0.2.7 saved to QDN. null: there are none in it, or it isn't sealed for this account. */
  const readBackup = async (hit: Hit): Promise<OldList | null> => {
    for (let tries = 1; ; tries += 1) {
      try {
        return readOldList(JSON.parse(await (await open(hit, { for: 'me' }, PATIENCE.backup)).text()));
      } catch (e) {
        if (e instanceof Problem && e.reason === 'gone') return null;
        if (tries === 2) throw e;
        await pause(500);
      }
    }
  };

  /** Reads everything one's own names have. `tell` gets the first view, before the slow answers are in. */
  const readOwn = async (tell: (own: Own) => void): Promise<Own> => {
    const who = await me();
    const [names] = await Promise.all([namesOf(who), groups ? null : readGroups(who).catch(() => null)]);
    if (!names.length) return { hits: [], known: NOTHING_KNOWN, notes: [] };
    const [lists, first] = await Promise.all([readOldDevice(who.address, names), filesOf(names)]);
    if (first.missing === first.asked) throw new Problem('node');

    let found: Found = first;
    let unread = false;
    const state = (): Own => {
      const known = joinOldLists(lists);
      const notes: Note[] = [];
      if (found.missing) notes.push('someFiles');
      if (unread) notes.push('savedFolders');
      else if (!known.files.size && !known.folders.length && found.hits.some((h) => readId(h.service, h.id).is === 'mine')) notes.push('noFolders');
      return { hits: found.hits, known, notes };
    };

    const saved = Promise.all(
      first.hits.filter((h) => OLD_BACKUPS.includes(h.id)).map((hit) =>
        readBackup(hit).then(
          (list) => void (list && lists.push(list)),
          // Not read is not "no folders": it is said, and nothing is ever saved over it (C8, F16).
          () => void (unread = true),
        ),
      ),
    );
    await Promise.race([Promise.all([saved, look(first.hits, joinOldLists(lists))]), pause(FOR_FOLDERS_MS)]);
    tell(state());

    await saved;
    // Files in places only an old list knows, and files of names that are no longer one's own.
    const files = [...joinOldLists(lists).files.values()];
    const mine = new Set(names);
    const former = files.filter((f) => f.owner && !mine.has(f.owner));
    const formerFiles = new Set(former.map(keyOf));
    const [odd, others] = await Promise.all([
      oddFilesOf(names, files.map((f) => f.service)),
      former.length ? formerFilesOf([...new Set(former.map((f) => f.owner))], [...new Set(former.map((f) => f.service))]) : NOTHING_FOUND,
    ]);
    found = together(first, odd, { ...others, hits: others.hits.filter((h) => formerFiles.has(keyOf(h))) });
    return state();
  };

  /** Everything that isn't shown in a group one is in. A group one has left has no place of its own any more. */
  const listOfMine = ({ hits, known, notes }: Own): Listing => ({
    files: alive(hits, known).flatMap((hit) => {
      const group = groupOfHit(hit, known);
      return group !== undefined && (!groups || groups.mine.has(group)) ? [] : (entryOf(hit, known, titles.get(versionOf(hit))) ?? []);
    }),
    folders: foldersOf(known),
    unread: [],
    notes,
  });

  /** The files of a group: everybody's, and what one's own list knows about one's own. */
  const listOfGroup = (id: number, found: Found, all: Own | null, left: ReadonlySet<string>, about?: Group): Listing => {
    const known = all?.known ?? NOTHING_KNOWN;
    // The oldest ids don't say which group they belong to, one's own list does.
    const hits = new Map([...(all?.hits ?? []), ...found.hits].filter((hit) => groupOfHit(hit, known) === id).map((hit) => [keyOf(hit), hit]));
    return {
      files: alive([...hits.values()], known).flatMap((hit) => {
        const entry = entryOf(hit, known, titles.get(versionOf(hit)));
        return entry ? [{ ...entry, group: id, ...(left.has(hit.owner) ? { ownerLeft: true } : {}) }] : [];
      }),
      folders: foldersOf(known, id),
      unread: [],
      notes: [...(found.missing ? (['someFiles'] as const) : []), ...(all?.notes.includes('savedFolders') ? (['savedFolders'] as const) : [])],
      about,
    };
  };

  const pictures = smallPictures(
    async (file) => (await openFile(file, opener, never(), undefined, PATIENCE.picture)).blob,
    (file) => !file.seal && typeOf(file.name, file.type).startsWith('image/') && file.size <= (nodeIsHere() ? 12 : 1.5) * MB,
  );

  const later = (): Promise<never> => Promise.reject(new Problem('unknown'));

  return {
    madeUp: false,
    onlyLooks: true,

    async account() {
      const who = await me();
      const [names, all, balance] = await Promise.all([namesOf(who), readGroups(who).catch(() => null), balanceOf(who).catch(() => null)]);
      return { names, groups: all, balance };
    },

    async mine(onPart = () => undefined) {
      const run = readOwn((part) => onPart(listOfMine(part)));
      own = run;
      const all = await run.catch((e: unknown) => {
        if (own === run) own = null;
        throw e;
      });
      const tell = () => onPart(listOfMine(all));
      tell();
      await Promise.all([look(all.hits, all.known).then(tell), askTitles(all.hits, all.known, tell)]);
      return listOfMine(all);
    },

    async group(id, onPart = () => undefined) {
      // Without an account, or when it can't be read, the files of the group are still there.
      const run = (own ??= readOwn(() => undefined));
      const mine = run.catch(() => {
        if (own === run) own = null;
        return null;
      });
      const [found, soon] = await Promise.all([filesOfGroup(id), Promise.race([mine, pause(FOR_FOLDERS_MS).then(() => null)])]);
      if (found.missing === found.asked) throw new Problem('node');
      const here: Found = { ...found, hits: found.hits.filter((hit) => groupOfHit(hit, NOTHING_KNOWN) === id) };
      await Promise.race([look(here.hits, soon?.known ?? NOTHING_KNOWN), pause(FOR_FOLDERS_MS)]);
      onPart(listOfGroup(id, here, soon, NOBODY));

      const all = await mine;
      const [left, about] = await Promise.all([whoLeft(id, [...new Set(here.hits.map((h) => h.owner))]), groups?.mine.has(id) ? undefined : groupWith(id).catch(() => undefined)]);
      const known = all?.known ?? NOTHING_KNOWN;
      const hits = [...here.hits, ...(all?.hits ?? []).filter((hit) => groupOfHit(hit, known) === id)];
      const now = () => listOfGroup(id, here, all, left, about);
      const tell = () => onPart(now());
      tell();
      await Promise.all([look(hits, known).then(tell), askTitles(hits, known, tell)]);
      return now();
    },

    async content(file, signal, onPart) {
      const found = keys.get(keyOf(file));
      const seal = file.seal?.for === 'me' && !file.seal.key && found ? { ...file.seal, key: found } : file.seal;
      const { blob, key } = await openFile({ ...file, seal }, opener, signal, onPart);
      if (key) keys.set(keyOf(file), key);
      pictures.keep(file, blob);
      return blob;
    },

    async asItIs(file, signal, onPart) {
      if (file.seal) return null;
      await arrive(file, signal, onPart);
      return maybeSealed(file.id) && (await isSealed(file, signal)) ? null : fileAddress(file);
    },

    smallPicture: pictures.of,
    drawSmall: pictures.draw,

    publish: later,
    isPublished: later,
    saveLists: later,
    remove: later,
  };
}
