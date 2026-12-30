import { act, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { dialogGone, file, openOnQdn as open } from './test/openApp';
import { setWidth } from './test/setup';
import { folder, HARBOUR, keyNo, ME, oldFile, oldList, oldPrivate, openLink, seal, type Thing, type World } from './test/world';

const thing = (service: string, id: string, data: Thing['data'], more: Partial<Thing> = {}): Thing => ({ service, owner: 'Mara Lind', id, data, ...more });
const LONG = 'a text that is longer than anything that was deleted';

const PLAN = thing('DOCUMENT_PRIVATE', 'pvt-q-manager-iFEaPTBMo4', seal.withKey('# The plan', keyNo(3)));
const things = [
  thing('DOCUMENT', 'pub-q-manager-fjord', 'Below the glacier', { files: ['fjord.txt'], type: 'text/plain' }),
  PLAN,
  thing('DOCUMENT', 'grp-q-manager_0_group_812_aB3dE5gH7j', seal.forGroup('Along the pier', 812), { owner: 'Lea Brandt', files: ['route.txt'] }),
  thing('WEBSITE', '', LONG, { title: 'My garden' }),
];
const world: Partial<World> = { things, groups: [HARBOUR], members: { 812: [{ member: 'QLea', primaryName: 'Lea Brandt' }] } };
const list = oldList({
  public: [folder('Root', folder('Trips', oldFile('fjord.txt', { pinned: true })))],
  private: [folder('Root', folder('Papers', oldPrivate('plan.md', PLAN.id, { sharingKey: keyNo(3), mimeType: 'text/markdown' })))],
});
const known = () => localStorage.setItem(`q-manager-filesystem-v1:${ME}`, JSON.stringify(list));

describe('the app on QDN', () => {
  it('C1: shows the folders of 0.2.7 at once and opens what lies in them', async () => {
    known();
    const { user } = await open(world);
    expect(screen.getByRole('button', { name: 'Open the folder Trips' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Open the folder Papers' }));
    await user.click(screen.getByRole('button', { name: 'Open plan.md' }));
    expect(await screen.findByRole('heading', { name: 'The plan' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Close' }));
    await dialogGone();
  });

  it('offers what can be done with a file of one’s own, and not what can’t', async () => {
    known();
    const { user, hub } = await open(world);
    expect(screen.getByRole('button', { name: 'Add files' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'New folder' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'More about Trips' }));
    expect(screen.getAllByRole('menuitem').map((i) => i.textContent)).toEqual(['Open', 'Rename', 'Move to…', 'Delete folder']);
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Open the folder Trips' }));
    await user.click(screen.getByRole('button', { name: 'More about fjord.txt' }));
    expect(screen.getAllByRole('menuitem').map((i) => i.textContent)).toEqual(['Open', 'Details', 'Copy link', 'Save', 'Rename', 'Move to…', 'Unpin', 'Replace with a newer version…', 'Delete']);
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('checkbox', { name: 'Select fjord.txt' }));
    expect(within(screen.getByRole('toolbar')).getByRole('button', { name: 'Delete' })).toBeEnabled();
    await user.keyboard('{Delete}');
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    await dialogGone();
    // A website is more than a file.
    await user.click(screen.getByRole('button', { name: 'From other apps', current: false }));
    await user.click(screen.getByRole('button', { name: 'More about My garden' }));
    expect(screen.queryByRole('menuitem', { name: 'Delete' })).toBeNull();
    expect(hub.map((r) => r.action)).toEqual(['GET_USER_ACCOUNT']);
  });

  it('F26 F28: copies a link that opens, and says for whom', async () => {
    known();
    const qdn = await open({ ...world, things: [...things, thing('DOCUMENT_PRIVATE', 'pvt-q-manager-oFEaPTBMo4', seal.forMe(LONG))] });
    const { user } = qdn;
    const copy = async (name: string) => {
      await user.click(screen.getByRole('button', { name: `More about ${name}` }));
      await user.click(screen.getByRole('menuitem', { name: 'Copy link' }));
    };
    await user.click(screen.getByRole('button', { name: 'Open the folder Papers' }));
    await copy('plan.md');
    expect(await screen.findByText('Link copied. Whoever has it can open this private file.')).toBeVisible();
    expect(openLink(qdn.world, await navigator.clipboard.readText()).content).toBe('# The plan');

    // Where the browser doesn't let the app, Hub copies it.
    const refused = vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('no'));
    await user.click(screen.getByRole('button', { name: 'My files', current: false }));
    await copy('Private file');
    expect(await screen.findByText(/There is no link for “Private file”.*without a key of its own/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: /^Harbour walk/ }));
    await waitFor(() => expect(file('route.txt')).toBeVisible());
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await copy('route.txt');
    // In any other chat Hub's "Save to disk" does nothing, so this can still be read on the way to the chat.
    const only = 'Link copied. It opens only in the chat of Harbour walk.';
    expect(await screen.findByText(only)).toBeVisible();
    await act(() => vi.advanceTimersByTimeAsync(6000));
    expect(screen.getByText(only)).toBeVisible();
    expect(refused).toHaveBeenCalled();
    expect(qdn.hub.at(-1)).toEqual({ action: 'CREATE_AND_COPY_EMBED_LINK', type: 'ATTACHMENT', name: 'Lea Brandt', identifier: 'grp-q-manager_0_group_812_aB3dE5gH7j', service: 'DOCUMENT', mimeType: 'text/plain', fileName: 'route.txt', encryptionType: 'group', groupId: '812' });
  });

  it('a link says how large the file is, and nothing when only the size of the packed one is known', async () => {
    known();
    const qdn = await open({ ...world, things: [...things, thing('DOCUMENT', 'pub-q-manager-tide', LONG, { files: ['tide.txt'], type: 'text/plain' })] });
    const { user } = qdn;
    const size = async (name: string) => {
      await navigator.clipboard.writeText('');
      await user.click(screen.getByRole('button', { name: `More about ${name}` }));
      await user.click(screen.getByRole('menuitem', { name: 'Copy link' }));
      await waitFor(async () => expect(await navigator.clipboard.readText()).not.toBe(''));
      return openLink(qdn.world, await navigator.clipboard.readText(), 812).says.sizeBytes;
    };
    // It is in no list, and Core only says how large it is when it is packed.
    expect(await size('tide.txt')).toBeUndefined();
    await user.click(screen.getByRole('button', { name: 'Open the folder Trips' }));
    // The list says so.
    expect(await size('fjord.txt')).toBe('420');
    await user.click(screen.getByRole('button', { name: 'My files', current: false }));
    await user.click(screen.getByRole('button', { name: 'Open the folder Papers' }));
    // It was opened for its key, so its own size counts, not that in the list.
    expect(await size('plan.md')).toBe(String('# The plan'.length));
    await user.click(screen.getByRole('button', { name: /^Harbour walk/ }));
    await waitFor(() => expect(file('route.txt')).toBeVisible());
    expect(await size('route.txt')).toBeUndefined();
    await user.click(screen.getByRole('button', { name: 'Open route.txt' }));
    expect(await screen.findByText('Along the pier')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Close' }));
    await dialogGone();
    expect(await size('route.txt')).toBe(String('Along the pier'.length));
  });

  it('F33: saving lets Hub fetch a public file, and hands over a sealed one opened', async () => {
    known();
    const { user, hub } = await open(world);
    const save = async (folderName: string, name: string) => {
      await user.click(screen.getByRole('button', { name: `Open the folder ${folderName}` }));
      await user.click(screen.getByRole('button', { name: `More about ${name}` }));
      await user.click(screen.getByRole('menuitem', { name: 'Save' }));
      await user.click(screen.getByRole('button', { name: 'My files', current: false }));
    };
    await save('Trips', 'fjord.txt');
    await waitFor(() => expect(hub).toHaveLength(2));
    expect(hub[1]).toEqual({ action: 'SAVE_FILE', filename: 'fjord.txt', mimeType: 'text/plain', location: { service: 'DOCUMENT', name: 'Mara Lind', identifier: 'pub-q-manager-fjord' } });
    await save('Papers', 'plan.md');
    await waitFor(() => expect(hub).toHaveLength(3));
    expect(hub[2]).toMatchObject({ action: 'SAVE_FILE', filename: 'plan.md', mimeType: 'text/markdown' });
    expect(await (hub[2].blob as Blob).text()).toBe('# The plan');
  });

  it('F31: a file that takes a while to save says so, and one nobody has says why', async () => {
    let status = 'DOWNLOADING';
    const { user, hub } = await open({ things: [thing('DOCUMENT', 'pub-q-manager-far', LONG, { files: ['far.txt'], status: () => ({ status }) })] });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const save = async () => {
      await user.click(screen.getByRole('button', { name: 'More about far.txt' }));
      await user.click(screen.getByRole('menuitem', { name: 'Save' }));
    };
    await save();
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(screen.getByText('Getting far.txt from QDN…')).toBeVisible();
    status = 'READY';
    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(screen.queryByText('Getting far.txt from QDN…')).toBeNull();
    expect(screen.getByText('far.txt is saved')).toBeVisible();
    expect(hub.at(-1)).toMatchObject({ action: 'SAVE_FILE', filename: 'far.txt' });

    status = 'MISSING_DATA';
    await save();
    await act(() => vi.advanceTimersByTimeAsync(48_000));
    expect(screen.getByText('far.txt could not be saved. Nobody who has it could be reached. Try again later.')).toBeVisible();
    expect(hub.filter((r) => r.action === 'SAVE_FILE')).toHaveLength(1);
    vi.useRealTimers();
  });

  it('C9: a private file in no list says so, and what kind it is comes to light by itself', async () => {
    const { user } = await open(world);
    expect(screen.getByText(/were not found here.*If they still show on another device or with another node, save them there/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'More about Private file' }));
    await user.click(screen.getByRole('menuitem', { name: 'Details' }));
    expect(within(await screen.findByRole('dialog')).getByText(/Not known here/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Close' }));
    await dialogGone();
    await waitFor(() => expect(screen.getByRole('button', { name: /^Documents/ })).toHaveTextContent('2'));
    await user.click(screen.getByRole('button', { name: 'Open Private file' }));
    expect(await screen.findByText('# The plan')).toBeVisible();
  });

  it('the word about missing folders is said once for each account', async () => {
    const { user } = await open(world);
    await user.click(within(screen.getByText(/were not found here/).closest('[role=alert]') as HTMLElement).getByRole('button', { name: 'Close' }));
    expect(screen.queryByText(/were not found here/)).toBeNull();
    expect(JSON.parse(localStorage.getItem('q-manager-2-seen') ?? '')).toEqual([`noFolders ${ME}`]);
  });

  it('C17 F37: from a group’s chat it starts in that group, with everybody’s files', async () => {
    known();
    const { user } = await open(world, '?groupId=812');
    expect(screen.getByRole('heading', { level: 1, name: 'Harbour walk' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Open route.txt' }));
    expect(await screen.findByText('Along the pier')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Close' }));
    await dialogGone();
    await user.click(screen.getByRole('button', { name: 'My files' }));
    expect(await screen.findByRole('button', { name: 'Open the folder Trips' })).toBeVisible();
  });

  it('F41: a declined sign-in has its own page, and a button that asks again', async () => {
    const { user, world: qdn } = await open({ ...world, declines: true });
    expect(screen.getByRole('heading', { name: 'Which files are yours?' })).toBeVisible();
    expect(screen.queryByText(/could not be read/)).toBeNull();
    qdn.declines = false;
    await user.click(screen.getByRole('button', { name: 'Ask again' }));
    expect(await screen.findByRole('button', { name: 'Open fjord.txt' })).toBeVisible();
    expect(await screen.findByRole('button', { name: /^Harbour walk/ })).toBeVisible();
  });

  it('F41: an account without a name says that, and not that something failed', async () => {
    await open({ names: [] });
    expect(screen.getByRole('heading', { name: 'You have no name yet' })).toBeVisible();
  });

  it('F40: groups that can’t be read are said at the side, and can be read again', async () => {
    let down = true;
    const { user } = await open({ ...world, fails: (url) => (down && url.startsWith('/groups/member') ? 500 : null) });
    expect(screen.getByText('Your groups could not be read')).toBeVisible();
    down = false;
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: /^Harbour walk/ })).toBeVisible();
  });

  it('a website opens in Hub, in a tab of its own', async () => {
    const { user, hub } = await open(world);
    await user.click(screen.getByRole('button', { name: 'From other apps' }));
    await user.click(await screen.findByRole('button', { name: 'Open My garden' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Open' }));
    await waitFor(() => expect(hub.at(-1)).toEqual({ action: 'OPEN_NEW_TAB', qortalLink: 'qortal://WEBSITE/Mara Lind' }));
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
  });

  it('a sealed file that no key opens says so, and nothing is tried again and again', async () => {
    const other = thing('DOCUMENT_PRIVATE', 'pvt-q-manager-Aaaaaaaaa1', seal.withKey(LONG.repeat(20), keyNo(1), 'QOther'));
    const { user } = await open({ things: [other] });
    await user.click(screen.getByRole('button', { name: 'Open Private file' }));
    expect(await screen.findByText('It is sealed, and your account has no key that opens it.')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('on a phone: two places, and between them the round button for files and folders', async () => {
    setWidth(360);
    known();
    const { user } = await open(world);
    const bar = within(screen.getAllByRole('navigation', { name: 'Places' }).at(-1) as HTMLElement);
    expect(bar.getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent)).toEqual(['My files', 'Add files', 'Groups']);
    await user.click(bar.getByRole('button', { name: 'Add files' }));
    expect(within(await screen.findByRole('dialog', { name: 'Actions' })).getAllByRole('button').map((b) => b.textContent)).toEqual(['Add files', 'New folder']);
  });

  it('a picture that can’t be drawn keeps its icon, public or private', async () => {
    const drawn = vi.fn(() => Promise.reject(new Error('jsdom draws nothing')));
    vi.stubGlobal('createImageBitmap', drawn);
    const jpg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, ...new Array<number>(60).fill(0)]);
    await open({ things: [thing('IMAGE', 'q-manager-858-aB3dE5gH7j', jpg, { files: ['boat.jpg'], type: 'image/jpeg' }), thing('IMAGE_PRIVATE', 'p-q-manager-858-aB3dE5gH7j', seal.withKey(jpg, keyNo(1)))] });
    await waitFor(() => expect(drawn).toHaveBeenCalledTimes(2));
    expect(file('boat.jpg')).toBeVisible();
    expect(document.querySelector('main li img')).toBeNull();
  });

  it('sealed files show what is in them without being opened, also when nobody knows what they are', async () => {
    vi.stubGlobal('createImageBitmap', async () => ({ width: 800, height: 600, close: () => undefined }));
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) => done(new Blob(['small'], { type: 'image/webp' })));
    const jpg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, ...new Array<number>(900).fill(0)]);
    const inGroup = (service: string, id: string, data: Uint8Array) => thing(service, `grp-q-manager_0_group_812_${id}`, seal.forGroup(data, 812), { owner: 'Lea Brandt' });
    const { asked } = await open({ ...world, things: [inGroup('IMAGE', 'eB3dE5gH7j', jpg), inGroup('DOCUMENT', 'fB3dE5gH7j', jpg), inGroup('DOCUMENT', 'gB3dE5gH7j', new Uint8Array(900).fill(7))] }, '?groupId=812');
    const tiles = () => [...document.querySelectorAll('main li')].map((li) => li.querySelector('img')?.getAttribute('src')?.slice(0, 5) ?? 'icon').sort();
    await waitFor(() => expect(tiles()).toEqual(['blob:', 'blob:', 'icon']));
    // The photo that lies there as a document counts as a picture from now on.
    await waitFor(() => expect(screen.getByRole('button', { name: /^Pictures/ })).toHaveTextContent('2'));
    expect(asked.filter((url) => url.startsWith('/arbitrary/DOCUMENT/') && url.includes('gB3dE5gH7j'))).toHaveLength(1);
  });
});
