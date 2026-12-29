import { FILE_IDS } from '../../files/ids';

/** The list 0.2.7 saves to QDN, and the one before it: DOCUMENT_PRIVATE, sealed for one's own account. */
export const OLD_BACKUPS: readonly string[] = ['q-manager-filesystem-v1', 'qmgr-db-backup'];

/** The new list of one's own, sealed for one's own account. */
export const MY_LIST_ID = 'qmf-list-v1';
/**
 * The lists of a name in a group. The id says how one lies there, whatever the group is at the moment:
 * sealed for its members, or open. A private group can be opened, and what was sealed must stay so.
 */
export const groupListId = (group: number, open = false): string => `${open ? 'gpub' : 'grp'}-${group}-files-v1`;
/** What both of them end with, for one group or for all. */
export const groupListEnd = (group?: number): string => (group === undefined ? '-files-v1' : `-${group}-files-v1`);
/** The group a list belongs to, undefined when it is none. */
export const groupOfList = (id: string): { group: number; open: boolean } | undefined => {
  const [, kind, group] = /^(grp|gpub)-([1-9]\d*)-files-v1$/.exec(id) ?? [];
  return kind ? { group: Number(group), open: kind === 'gpub' } : undefined;
};

/** What an id says about the thing behind it. */
export type IdSays =
  /** one's own file; `title` is what the id of an earlier Q-Manager still holds of its name */
  | { is: 'mine'; sealed: boolean; title: string; fresh?: true }
  /** a file for a group; the oldest ids and the new ones don't say which */
  | { is: 'group'; group?: number; sealed: boolean; title: string; fresh?: true }
  /** a list, or a picture out of a chat in Hub */
  | { is: 'nothing' }
  /** another app's */
  | { is: 'other' };

const RANDOM = /^[A-Za-z0-9]{10}$/;
/** Hub's chat gives its pictures nearly the ids of group files, with twelve letters at the end (F39). `general` is the chat of no group. */
const CHAT_PICTURE = /^(grp-)?q-manager_[01]_group_[^_]+_[A-Za-z0-9]{12}$/;
/** Ids made from names are in lower case, so ten letters with a capital among them are the random part. */
const RANDOM_END = /(^|-)(?=[a-z0-9]*[A-Z])[A-Za-z0-9]{10}$/;

/** `harvest_plan_for_the` → `harvest plan for the`; '' when nothing of a name is in it. */
function titleIn(rest: string): string {
  if (rest.startsWith('858-')) return '';
  const title = rest.replace(RANDOM_END, '').replace(/_+/g, ' ').trim();
  return title === 'untitled' ? '' : title;
}

const NEW_ID = new RegExp(`^(${Object.values(FILE_IDS).join('|')})[A-Za-z0-9]{26}$`);

/** Reads the ids of this and every earlier Q-Manager. Core finds more than was asked for, so every hit goes through here. */
export function readId(service: string, id: string): IdSays {
  const privateService = service.endsWith('_PRIVATE');
  if (OLD_BACKUPS.includes(id) || CHAT_PICTURE.test(id) || id === MY_LIST_ID || groupOfList(id) !== undefined) return { is: 'nothing' };

  const now = NEW_ID.exec(id)?.[1];
  if (now) return { is: now === FILE_IDS.public || now === FILE_IDS.private ? 'mine' : 'group', sealed: now === FILE_IDS.private || now === FILE_IDS.group, title: '', fresh: true };

  const own = /^(pub|pvt|p)-q-manager-(.*)$/.exec(id);
  if (own) return own[1] === 'pub' ? { is: 'mine', sealed: privateService, title: titleIn(own[2]) } : { is: 'mine', sealed: true, title: titleIn(own[2]) };
  if (id.startsWith('q-manager-858-')) return { is: 'mine', sealed: privateService, title: '' };

  const group = /^grp-q-manager_([01])_group_(\d+)_(.*)$/.exec(id);
  if (group) return RANDOM.test(group[3]) ? { is: 'group', group: Number(group[2]), sealed: group[1] === '0', title: '' } : { is: 'other' };
  const older = /^(grp|gpub)-(\d+)-q-manager-?(.*)$/.exec(id);
  if (older) return { is: 'group', group: Number(older[2]), sealed: older[1] === 'grp', title: titleIn(older[3]) };
  if (id.startsWith('grp-q-manager-858-')) return { is: 'group', sealed: true, title: '' };
  return { is: 'other' };
}

/** The oldest files were sealed in places for public ones, and neither their id nor their place tells. */
export const maybeSealed = (id: string): boolean => id.startsWith('q-manager-858-');

/** Apps that name their files so that one can tell where they come from. */
const APPS: readonly [RegExp, string][] = [
  [/^qtube_/, 'Q-Tube'],
  [/^qshare_/, 'Q-Share'],
  [/^(qmusic_|earbump_|enjoymusic_)/, 'Q-Music'],
  [/^qpodcasts?[-_]/, 'Q-Podcasts'],
  [/^nodefm-/, 'Node FM'],
  [/^qdrive_/, 'Q-Drive'],
  [/^qblog/, 'Q-Blog'],
  [/^q-store|^qshop/, 'Q-Shop'],
];

/** The app a file was published with, '' when the id doesn't tell. */
export const appOf = (id: string): string => APPS.find(([begins]) => begins.test(id))?.[1] ?? '';
