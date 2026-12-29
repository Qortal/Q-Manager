/** What the tests about publishing have in common: files, lists, and a way to send them. */
import { planFiles, toPublish, type AddTo } from '../files/plan';
import { keyOf, MY_LIST, type FileEntry, type Listing } from '../files/types';
import { pack, writeNotes } from '../lists/format';
import { noteOf, notesOf, type FolderNote, type Notes } from '../lists/notes';
import type { Source, Step, ToPublish, ToSave } from '../source/source';
import { groupListId, MY_LIST_ID } from '../source/qdn/ids';
import { seal, textOf, type Thing, type World } from './world';

export const MARA = 'Mara Lind';
export const LONG = 'a text that is longer than anything that was deleted';
export const names = (list: Listing): string[] => list.files.map((f) => f.name).sort();
export const files = (contents: Record<string, string | Uint8Array<ArrayBuffer>>, to: Partial<AddTo> = {}): ToPublish[] =>
  toPublish(planFiles(Object.entries(contents).map(([name, content]) => new File([content], name)), []), { folder: null, access: 'private', owner: MARA, ...to });
/** The lists that go along, as the library puts them together. */
export const listOf = (items: readonly ToPublish[], folders: readonly FolderNote[] = []): ToSave[] => {
  const { group, owner } = items[0].entry;
  return [{ ...(group === undefined ? MY_LIST : { owner, group }), notes: notesOf(items.map((i) => noteOf(i.entry)), folders) }];
};
export async function send(source: Source, items: ToPublish[], lists = listOf(items)): Promise<Step[]> {
  const steps: Step[] = [];
  await source.publish(items, lists, (step) => steps.push(step));
  return steps;
}
/** How it ended for each file, in the order they were added. */
export const ends = (items: readonly ToPublish[], steps: readonly Step[]): string[] => items.map(({ entry }) => steps.filter((s) => s.id === keyOf(entry)).at(-1)?.state ?? 'nothing');
export const read = async (source: Source, file: FileEntry): Promise<string> => textOf(new Uint8Array(await (await source.content(file, new AbortController().signal)).arrayBuffer()));
export const find = (list: Listing, name: string): FileEntry => {
  const file = list.files.find((f) => f.name === name);
  if (!file) throw new Error(`${name} is not there, but ${names(list).join(', ')}`);
  return file;
};
export const tree = ({ files: all, folders }: Listing): Record<string, string[]> => Object.fromEntries(folders.map((f) => [f.name, all.filter((x) => x.folder === f.id).map((x) => x.name)]));
export const bytes = (thing: Thing): Uint8Array => (typeof thing.data === 'string' ? new TextEncoder().encode(thing.data) : thing.data);
export const listed = (world: World, id: string = MY_LIST_ID): Thing[] => world.things.filter((x) => x.id === id);
export const trips: FolderNote = { id: 'f_trips', name: 'Trips', parent: null, changed: 5 };

/** A list somebody published: sealed for its readers, open in an open group, or bare where a sealed one belongs. */
export const published = async (notes: Notes, owner: string, group?: number, how: 'sealed' | 'open' | 'bare' = 'sealed'): Promise<Thing> => {
  const content = await pack(writeNotes(notes, { owner: group === undefined ? '' : owner, group }, 1));
  if (group === undefined) return { service: 'DOCUMENT_PRIVATE', owner, id: MY_LIST_ID, data: seal.forMe(content) };
  return { service: 'DOCUMENT', owner, id: groupListId(group, how === 'open'), data: how === 'sealed' ? seal.forGroup(content, group) : content };
};
