import type { Group } from '../../files/types';
import { askHub } from '../../qortal/hub';
import { Problem } from '../source';
import { address, askNode } from './node';

export interface Me {
  address: string;
  publicKey: string;
  /** the name that is chosen in Hub; older ones don't say */
  chosen: string;
}

const record = (x: unknown): Record<string, unknown> => (typeof x === 'object' && x !== null ? (x as Record<string, unknown>) : {});

/** Hub asks the person first. Declined or failed look the same in every Hub, so both are one Problem. */
export async function askMe(): Promise<Me> {
  const { address: mine, publicKey, name } = record(await askHub({ action: 'GET_USER_ACCOUNT' }).catch(() => null));
  if (typeof mine !== 'string' || !mine) throw new Problem('signIn');
  return { address: mine, publicKey: String(publicKey ?? ''), chosen: typeof name === 'string' ? name : '' };
}

/** Of several names, the only one that can't be sold or renamed. '' when there is none, or the node doesn't say. */
export const primaryOf = async ({ address: mine }: Me): Promise<string> => String(record(await askNode(address(['names', 'primary', mine])).catch(() => null)).name ?? '');

/** All names, the one to publish with first: the one chosen in Hub, else the primary one. */
export async function namesOf(who: Me): Promise<string[]> {
  const [all, primary] = await Promise.all([askNode(address(['names', 'address', who.address], { limit: 0 })), primaryOf(who)]);
  if (!Array.isArray(all)) throw new Problem('node');
  const rank = (name: string) => (name === who.chosen ? 0 : name === primary ? 1 : 2);
  return [...new Set(all.map((x) => String(record(x).name ?? '')).filter(Boolean))].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

const readGroup = (g: Record<string, unknown>): Group => ({ id: Number(g.groupId), name: String(g.groupName ?? g.groupId), open: g.isOpen === true, members: Number(g.memberCount) || 0 });

export async function groupsOf({ address: mine }: Me): Promise<Group[]> {
  const answer = await askNode(address(['groups', 'member', mine]));
  if (!Array.isArray(answer)) throw new Problem('node');
  return answer.map((g) => readGroup(record(g))).sort((a, b) => a.name.localeCompare(b.name));
}

/** A group one isn't in, as the address may name it. */
export const groupWith = async (id: number): Promise<Group> => readGroup(record(await askNode(address(['groups', id]))));

export async function balanceOf({ address: mine }: Me): Promise<number> {
  const qort = await askNode(address(['addresses', 'balance', mine]));
  if (qort === null || !Number.isFinite(Number(qort))) throw new Problem('node');
  return Number(qort);
}

/** Those of these names whose owner is no member (any more). null when the node doesn't say who is one. */
export async function whoLeft(group: number, owners: readonly string[]): Promise<Set<string> | null> {
  const answer = record(await askNode(address(['groups', 'members', group], { limit: 0 })).catch(() => null));
  if (!Array.isArray(answer.members)) return null;
  const members = answer.members.map(record);
  const addresses = new Set(members.map((m) => String(m.member ?? '')));
  const names = new Set(members.map((m) => String(m.primaryName ?? '')).filter(Boolean));
  const left = await Promise.all(
    // A member may have published with a name that isn't the primary one.
    owners.filter((name) => !names.has(name)).map(async (name) => {
      const owner = String(record(await askNode(address(['names', name])).catch(() => null)).owner ?? '');
      return owner && !addresses.has(owner) ? [name] : [];
    }),
  );
  return new Set(left.flat());
}
