import { device } from '../../device/device';
import { typeOf } from '../../files/kinds';
import { measuresIn } from '../../files/measures';
import { showsWhat, smallOf } from '../../files/small';
import { keyOf, listKeyOf, type FileEntry, type Listing } from '../../files/types';
import { inPlace, join, NO_NOTES, sizeOf, without, withNotes, type Notes } from '../../lists/notes';
import { contentToSend } from '../outgoing';
import { costOf, Problem, reasonOf, type SmallPicture, type Source, type Step, type ToPublish, type ToSave } from '../source';
import { asPhoto, asUrl, draw, type Scene } from './pictures';
import { makeWorld, type World } from './world';

export interface MadeUpOptions {
  now?: number;
  /** how long an answer takes, 0 in tests */
  pause?: number;
  /** what goes wrong: 'names', 'mine' and 'group' can't be read, 'some' leaves two members out, 'nothing' has no files, 'old' has folders of 0.2.7 only on this device */
  broken?: string;
}

const wait = (ms: number, signal?: AbortSignal): Promise<void> =>
  new Promise((done, stop) => {
    const timer = setTimeout(done, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(timer);
      stop(new DOMException('Aborted', 'AbortError'));
    });
  });

const copy = (list: Listing): Listing => ({ files: [...list.files], folders: [...list.folders], unread: [...list.unread] });

/**
 * A little world with made-up people and files, so that every window can be clicked through without
 * a node. It answers like QDN will: it takes a moment, it remembers what was published until the
 * page is closed, and the first time several files go together, one of them doesn't get through.
 */
export function madeUpSource({ now, pause = 1, broken = '' }: MadeUpOptions = {}): Source {
  const world: World = makeWorld(now);
  const added = new Map<string, Blob>();
  const pictures = new Map<string, SmallPicture | null>();
  const drawing = new Map<string, Promise<SmallPicture | null>>();
  const watching = new Set<() => void>();
  const drawings = new Map<Scene, SmallPicture>();
  let balance = 12.4;
  let stumbled = false;
  let failing = broken;

  const scenery = (scene: Scene): SmallPicture => {
    let small = drawings.get(scene);
    if (!small) drawings.set(scene, (small = { url: asUrl(draw(scene)), shows: 'picture' }));
    return small;
  };

  /** Something is broken once; "Try again" then works. */
  const breaks = (what: string): boolean => {
    if (failing !== what) return false;
    failing = '';
    return true;
  };

  const NOTHING: Listing = { files: [], folders: [], unread: [] };
  if (broken === 'nothing') Object.assign(world, { mine: NOTHING, groups: [] });

  /** What lies on the made-up QDN: the own files, or those of a group. */
  const listAt = (group: number | undefined): Listing => (group === undefined ? world.mine : (world.byGroup[group] ?? NOTHING));
  const put = (group: number | undefined, list: Listing): void => {
    if (group === undefined) world.mine = copy(list);
    else world.byGroup[group] = copy(list);
  };
  /** The lists on it, as far as something in them was changed. */
  const lists = new Map<string, Notes>();
  const saved = (list: Parameters<typeof listKeyOf>[0]): Notes => lists.get(listKeyOf(list)) ?? NO_NOTES;
  /** Pays only for those with something new in them. */
  const save = (all: ToSave[]): void => {
    const fresh = all.filter((l) => sizeOf(without(l.notes, saved(l))));
    fresh.forEach((l) => lists.set(listKeyOf(l), join(l.notes, saved(l))));
    balance -= costOf(fresh.length);
  };
  const read = (group?: number): Listing => withNotes(copy(listAt(group)), inPlace(join(...lists.values()), group));

  return {
    madeUp: true,

    get safe() {
      return device();
    },

    whose: () => Promise.resolve('QMadeUpAccount'),

    async account() {
      await wait(180 * pause);
      if (breaks('names')) throw new Problem('node');
      return { address: 'QMadeUpAccount', names: world.names, groups: world.groups, balance };
    },

    async mine() {
      await wait(260 * pause);
      if (breaks('mine')) throw new Problem('node');
      return broken === 'old' ? { ...read(), notes: ['onlyHere'] } : read();
    },

    async group(id) {
      await wait(320 * pause);
      if (breaks('group')) throw new Problem('node');
      const list = read(id);
      if (!breaks('some')) return list;
      const unread = ['Lea Brandt', 'Tomas Reyes'];
      return { ...list, files: list.files.filter((f) => !unread.includes(f.owner)), unread };
    },

    async content(file, signal, onPart) {
      for (let part = 0; part < 1; part += 0.34) {
        onPart?.(part);
        await wait(90 * pause, signal);
      }
      const real = added.get(file.id);
      if (real) return real;
      const inside = world.inside.get(file.id);
      if (!inside) return new Blob([new Uint8Array(64)], { type: file.type });
      if ('text' in inside) return new Blob([inside.text], { type: file.type });
      if ('make' in inside) return inside.make();
      return asPhoto(draw(inside.scene));
    },

    sealOf: (file) => file.seal,

    linkKey(file) {
      if (file.access !== 'private') return '';
      if (file.size > 50 * 1024 * 1024) throw new Problem('large');
      return 'bWFkZSB1cA==';
    },

    smallPicture(file) {
      const known = pictures.get(file.id);
      if (known !== undefined) return known;
      const inside = world.inside.get(file.id);
      if (inside && 'scene' in inside) return scenery(inside.scene);
      return inside && 'make' in inside && file.type === 'application/pdf' ? undefined : null;
    },

    /** The first page of a PDF, from what is really in it. */
    drawSmall(file) {
      const make = async (): Promise<SmallPicture | null> => {
        const inside = world.inside.get(file.id);
        const small = inside && 'make' in inside ? await smallOf(await inside.make()).catch(() => null) : null;
        const picture = small && { url: URL.createObjectURL(small), shows: showsWhat(small.type), ...measuresIn(small.type) };
        pictures.set(file.id, picture);
        watching.forEach((tell) => tell());
        return picture;
      };
      const now = drawing.get(file.id) ?? make();
      drawing.set(file.id, now);
      return now;
    },

    watchSmall(tell) {
      watching.add(tell);
      return () => watching.delete(tell);
    },

    async publish(files: ToPublish[], all: ToSave[], onStep: (step: Step) => void) {
      save(all);
      const stumbles = !stumbled && files.length >= 3 ? files.length - 2 : -1;
      for (const [i, item] of files.entries()) {
        const { entry } = item;
        const id = keyOf(entry);
        let file: Blob;
        try {
          file = await contentToSend(item);
        } catch (e) {
          onStep({ id, state: 'failed', reason: reasonOf(e) });
          continue;
        }
        for (let progress = 0; progress < 1; progress += 0.2) {
          onStep({ id, state: 'sending', progress });
          await wait(150 * pause);
          if (i === stumbles && progress > 0.5) break;
        }
        if (i === stumbles) {
          stumbled = true;
          onStep({ id, state: 'failed', reason: 'node' });
          continue;
        }
        added.set(entry.id, file);
        if (typeOf(entry.name, entry.type).startsWith('image/') && typeof URL.createObjectURL === 'function') pictures.set(entry.id, { url: URL.createObjectURL(file), shows: 'picture' });
        balance -= costOf(1);
        const list = listAt(entry.group);
        const { before: _before, ...now } = entry;
        put(entry.group, { ...list, files: [now, ...list.files.filter((f) => keyOf(f) !== id)] });
        onStep({ id, state: 'done' });
      }
    },

    isPublished: async (file) => added.has(file.id),

    newest: async (file) => listAt(file.group).files.find((f) => keyOf(f) === keyOf(file))?.at ?? 0,

    async saveLists(all: ToSave[]) {
      await wait(500 * pause);
      save(all);
    },

    saved,

    async remove(files: FileEntry[], onStep: (step: Step) => void) {
      for (const f of files) {
        onStep({ id: keyOf(f), state: 'sending', progress: 0 });
        await wait(400 * pause);
        balance -= costOf(1);
        const small = pictures.get(f.id);
        if (small) URL.revokeObjectURL(small.url);
        pictures.delete(f.id);
        added.delete(f.id);
        const list = listAt(f.group);
        put(f.group, { ...list, files: list.files.filter((x) => keyOf(x) !== keyOf(f)) });
        onStep({ id: keyOf(f), state: 'done' });
      }
    },

    isDeleted: async (file) => !listAt(file.group).files.some((f) => keyOf(f) === keyOf(file)),
  };
}
