import { vi } from 'vitest';
import { answerHub, answerNode, makeWorld, type Resource, type World } from './world';

export interface StandIn {
  world: World;
  /** every address the node was asked for */
  asked: string[];
  /** every call to Hub, but the ones that seal or open something */
  hub: Record<string, unknown>[];
  /** what was published, one list for each approval */
  sent: () => Resource[][];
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
    if (!/^(DE|EN)CRYPT_/.test(String(request.action))) hub.push(request);
    // Hub speaks to the app from its own window.
    return answerHub(world, request, (message) => void window.dispatchEvent(new MessageEvent('message', { data: message })));
  });
  return { world, asked, hub, sent: () => hub.filter((r) => r.action === 'PUBLISH_MULTIPLE_QDN_RESOURCES').map((r) => r.resources as Resource[]) };
}
