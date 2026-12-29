import { vi } from 'vitest';
import { answerHub, answerNode, makeWorld, type World } from './world';

export interface StandIn {
  world: World;
  /** every address the node was asked for */
  asked: string[];
  /** every call to Hub, but the ones that open sealed files */
  hub: Record<string, unknown>[];
}

/** Puts a QDN and a Hub in place until the end of the test. */
export function standIn(change: Partial<World> = {}): StandIn {
  const world = makeWorld(change);
  const asked: string[] = [];
  const hub: StandIn['hub'] = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    await Promise.resolve();
    init.signal?.throwIfAborted();
    if (init.method && init.method !== 'GET') throw new Error(`A test must not write: ${url}`);
    asked.push(url);
    return answerNode(world, url);
  });
  vi.stubGlobal('qortalRequestWithTimeout', async (request: Record<string, unknown>) => {
    if (!String(request.action).startsWith('DECRYPT_')) hub.push(request);
    return answerHub(world, request);
  });
  return { world, asked, hub };
}
