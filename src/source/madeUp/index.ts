import { typeOf } from '../../files/kinds';
import { keyOf, type FileEntry, type Listing } from '../../files/types';
import { costOf, Problem, type Source, type Step, type ToPublish, type ToSave } from '../source';
import { asPhoto, asUrl, draw, type Scene } from './pictures';
import { makeWorld, type World } from './world';

export interface MadeUpOptions {
  now?: number;
  /** how long an answer takes, 0 in tests */
  pause?: number;
  /** what goes wrong: 'names', 'mine' and 'group' can't be read, 'some' leaves two members out, 'nothing' has no files */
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
  const pictures = new Map<string, string>();
  const drawings = new Map<Scene, string>();
  let balance = 12.4;
  let stumbled = false;
  let failing = broken;

  const drawing = (scene: Scene): string => {
    let url = drawings.get(scene);
    if (!url) drawings.set(scene, (url = asUrl(draw(scene))));
    return url;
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
  const save = (lists: ToSave[]): void => lists.forEach((l) => put(l.group, l.list));

  return {
    madeUp: true,

    async account() {
      await wait(180 * pause);
      if (breaks('names')) throw new Problem('node');
      return { names: world.names, groups: world.groups, balance };
    },

    async mine() {
      await wait(260 * pause);
      if (breaks('mine')) throw new Problem('node');
      return copy(world.mine);
    },

    async group(id) {
      await wait(320 * pause);
      if (breaks('group')) throw new Problem('node');
      const list = copy(listAt(id));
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

    smallPicture(file) {
      const known = pictures.get(file.id);
      if (known) return known;
      const inside = world.inside.get(file.id);
      return inside && 'scene' in inside ? drawing(inside.scene) : null;
    },

    async publish(files: ToPublish[], lists: ToSave[], onStep: (step: Step) => void) {
      save(lists);
      const stumbles = !stumbled && files.length >= 3 ? files.length - 2 : -1;
      for (const [i, { entry, file }] of files.entries()) {
        for (let progress = 0; progress < 1; progress += 0.2) {
          onStep({ id: entry.id, state: 'sending', progress });
          await wait(150 * pause);
          if (i === stumbles && progress > 0.5) break;
        }
        if (i === stumbles) {
          stumbled = true;
          onStep({ id: entry.id, state: 'failed', reason: 'node' });
          continue;
        }
        added.set(entry.id, file);
        if (typeOf(entry.name, entry.type).startsWith('image/') && typeof URL.createObjectURL === 'function') pictures.set(entry.id, URL.createObjectURL(file));
        balance -= costOf(1);
        const list = listAt(entry.group);
        put(entry.group, { ...list, files: [entry, ...list.files] });
        onStep({ id: entry.id, state: 'done' });
      }
      balance -= costOf(lists.length);
      return { listsSaved: true };
    },

    isPublished: async (file) => added.has(file.id),

    async saveLists(lists: ToSave[]) {
      await wait(500 * pause);
      save(lists);
      balance -= costOf(lists.length);
    },

    async remove(files: FileEntry[]) {
      await wait(700 * pause);
      balance -= costOf(files.length);
      for (const f of files) {
        const url = pictures.get(f.id);
        if (url) URL.revokeObjectURL(url);
        pictures.delete(f.id);
        added.delete(f.id);
        const list = listAt(f.group);
        put(f.group, { ...list, files: list.files.filter((x) => keyOf(x) !== keyOf(f)) });
      }
    },
  };
}
