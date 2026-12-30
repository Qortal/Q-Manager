import { typeOf } from '../../files/kinds';
import type { FileEntry, Folder, Group, Listing } from '../../files/types';
import { lines, makePdf, type Mark } from './pdf';
import type { Scene } from './pictures';
import { tune } from './sound';

/** What a made-up file holds: a drawing, a text, or something made when it is opened. */
export type Inside = { scene: Scene } | { text: string } | { make: () => Blob } | null;

export interface World {
  names: string[];
  groups: Group[];
  mine: Listing;
  byGroup: Record<number, Listing>;
  inside: Map<string, Inside>;
}

const DAY = 86_400_000;
const HOUR = 3_600_000;
const KB = 1024;
const MB = 1024 * KB;

const heading = (text: string, sub: string, color: string): Mark[] => [
  { box: [0, 0, 420, 92], color },
  { text, x: 32, y: 48, size: 21, bold: true, color: '#ffffff' },
  { text: sub, x: 32, y: 70, size: 11, color: '#ffffff' },
];

const foot = (page: number, of: number): Mark => ({ text: `${page} / ${of}`, x: 376, y: 574, size: 9, color: '#7a8190' });

function routePdf(): Blob {
  const walk: [number, number][] = [[70, 440], [96, 396], [90, 340], [140, 300], [204, 306], [246, 262], [300, 250], [338, 196]];
  return makePdf([
    [
      ...heading('Harbour walk', 'The way from the old pier to the lighthouse', '#2a56a5'),
      { box: [32, 116, 356, 360], color: '#e9f1e4' },
      { box: [32, 352, 356, 124], color: '#cfe4ef' },
      { box: [232, 116, 156, 66], color: '#d9e8cf' },
      { line: walk, color: '#d9584a', width: 4 },
      ...walk.filter((_, i) => i % 2 === 0).map(([x, y]): Mark => ({ box: [x - 5, y - 5, 10, 10], color: '#20242c' })),
      { text: 'Old pier', x: 84, y: 446, size: 10, bold: true },
      { text: 'Boat house', x: 102, y: 336, size: 10, bold: true },
      { text: 'Bakery', x: 214, y: 324, size: 10, bold: true },
      { text: 'Lighthouse', x: 276, y: 184, size: 10, bold: true },
      { text: 'Harbour', x: 250, y: 430, size: 12, color: '#4d7f98' },
      ...lines(32, 504, ['6.4 kilometres, about two hours with a stop at the bakery.', 'The last part is steep. Take good shoes when it has rained.']),
      foot(1, 3),
    ],
    [
      ...heading('What we pass', 'Four stops', '#2a56a5'),
      ...['Old pier', 'Boat house', 'Bakery', 'Lighthouse'].flatMap((stop, i): Mark[] => [
        { box: [32, 122 + i * 104, 6, 78], color: ['#d9584a', '#e0a33a', '#5e9145', '#2a56a5'][i] },
        { text: stop, x: 52, y: 138 + i * 104, size: 14, bold: true },
        ...lines(52, 158 + i * 104, [
          ['We meet at the green bench.', 'The ferry comes in at ten past ten.'],
          ['The big doors are open on Sundays.', 'Ask for the old photos on the wall.'],
          ['Cinnamon buns until they are gone.', 'There is a table for ten at the back.'],
          ['172 steps. The view reaches the islands.', 'The key hangs with the keeper.'],
        ][i], 17, 11),
      ]),
      foot(2, 3),
    ],
    [
      ...heading('What to bring', 'A short list', '#2a56a5'),
      ...['Good shoes', 'A warm jacket, it is windy at the top', 'Something to drink', 'A cup for the coffee', 'A bag for shells', 'A light for the stairs'].flatMap((item, i): Mark[] => [
        { box: [32, 124 + i * 38, 14, 14], color: '#dbe3f0' },
        { text: item, x: 58, y: 136 + i * 38, size: 12 },
      ]),
      foot(3, 3),
    ],
  ]);
}

const gardenPdf = (): Blob =>
  makePdf([
    [
      ...heading('Garden plan', 'What grows where next year', '#4c7a3a'),
      ...[['Tomatoes', '#d9584a'], ['Beans', '#5e9145'], ['Carrots', '#e08a3a'], ['Lettuce', '#9cc07c'], ['Pumpkins', '#e0a33a'], ['Flowers', '#b56aa5']].flatMap(([bed, color], i): Mark[] => {
        const x = 32 + (i % 2) * 184;
        const y = 122 + Math.floor(i / 2) * 118;
        return [{ box: [x, y, 172, 104], color: '#efe6da' }, { box: [x, y, 172, 8], color }, { text: bed, x: x + 14, y: y + 34, size: 14, bold: true }, ...lines(x + 14, y + 56, [`Bed ${i + 1}, sown in ${['April', 'May', 'March', 'April', 'May', 'May'][i]}`, ['South side', 'Along the fence', 'Sandy corner', 'Half shade', 'By the compost', 'Everywhere'][i]], 16, 10)];
      }),
      ...lines(32, 500, ['The beds move one place every year.', 'Water from the barrel first.']),
      foot(1, 2),
    ],
    [...heading('Who waters when', 'June to August', '#4c7a3a'), ...['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Weekend'].flatMap((day, i): Mark[] => [{ box: [32, 118 + i * 44, 356, 34], color: i % 2 ? '#f3f0ea' : '#e6eee0' }, { text: day, x: 46, y: 140 + i * 44, size: 12, bold: true }, { text: ['Mara', 'Lea', 'Tomas', 'Mara', 'Oskar', 'Whoever is there'][i], x: 190, y: 140 + i * 44, size: 12 }]), foot(2, 2)],
  ]);

const letterPdf = (title: string, sub: string, color: string, rows: string[]) => (): Blob => makePdf([[...heading(title, sub, color), ...lines(32, 132, rows, 19), foot(1, 1)]]);

const TIDES = `Tide times at the old pier, this week

Day         High     Low
Monday      04:12    10:26
Tuesday     04:58    11:10
Wednesday   05:41    11:52
Thursday    06:23    12:34
Friday      07:06    13:17
Saturday    07:52    14:03
Sunday      08:44    14:58

The low path under the boat house is dry for about
two hours around low tide.
`;

const PACKING = `For the week in Norway

[x] tent and pegs
[x] two warm jackets
[ ] stove and gas
[ ] map 1 : 50,000
[ ] rope for the boat
[ ] coffee (a lot)
[x] first aid
[ ] charger that works in the car
`;

const BUNS = `# Cinnamon buns

Makes about 24. Takes two hours, most of it is waiting.

## Dough

- 500 g flour
- 75 g sugar
- 25 g fresh yeast
- 250 ml warm milk
- 75 g soft butter
- a little salt and cardamom

## Filling

- 100 g soft butter
- 90 g sugar
- 2 spoons of cinnamon

## How

1. Stir the yeast into the warm milk, add everything else, **knead for ten minutes**.
2. Let it rest under a cloth for 45 minutes.
3. Roll it out, spread the filling, roll it up, cut slices as thick as a thumb.
4. Another 30 minutes of rest.
5. Bake at 225 °C for 8 to 10 minutes.

> Oskar says: twice the filling. He is right.
`;

const CAKES = `# Who brings which cake

| Who | What |
|---|---|
| Lea | plum cake |
| Oskar | cinnamon buns |
| Tomas | something with chocolate |
| Mara | coffee, two big cans |

We still need plates. *Tomas asks the bakery.*
`;

const READING = `# Reading list

- **The summer book**, again
- something about knots
- the one Lea talks about all the time
- *Birds of the coast*, for the windowsill

## Done

- two about lighthouses, both good
`;

type Row = {
  name: string;
  size: number;
  days: number;
  inside: Inside;
  owner?: string;
  folder?: string;
  access?: FileEntry['access'];
  service?: string;
  type?: string;
  from?: FileEntry['from'];
  ownerLeft?: boolean;
};

const SERVICE: Record<string, string> = { image: 'IMAGE', video: 'VIDEO', audio: 'AUDIO' };

export function makeWorld(now: number = Date.now()): World {
  const inside = new Map<string, Inside>();
  let count = 0;
  const entry = (row: Row, group?: Group): FileEntry => {
    count += 1;
    const type = row.type ?? typeOf(row.name);
    const access = row.access ?? (group && !group.open ? 'group' : 'public');
    const id = row.from === 'old' ? `pub-q-manager-made-up-${count}` : `qmf_madeUpFile${String(count).padStart(12, '0')}`;
    const service = row.service ?? (access !== 'public' ? 'FILE' : (SERVICE[type.split('/')[0]] ?? 'DOCUMENT'));
    const file: FileEntry = { service, owner: row.owner ?? 'Mara Lind', id, name: row.name, type, size: row.size, at: now - row.days * DAY - ((count * 37) % 9) * HOUR, access, folder: row.folder ?? null };
    if (group) file.group = group.id;
    if (row.from) file.from = row.from;
    // As large ones are: sealed while they were sent.
    if (access === 'private' && row.size > 50 * MB) file.seal = { for: 'me', key: 'bWFkZSB1cA==', iv: 'bWFkZSB1cA==' };
    if (row.ownerLeft) file.ownerLeft = true;
    inside.set(id, row.inside);
    return file;
  };
  const folder = (id: string, name: string, parent: string | null = null): Folder => ({ id, name, parent });
  /** Everybody in the group sees it, and only its owner can change it. */
  const shared = (owner: string, id: string, name: string): Folder => ({ ...folder(`${owner}/${id}`, name), owner });

  const harbour: Group = { id: 812, name: 'Harbour walk', open: false, members: 6 };
  const garden: Group = { id: 640, name: 'Garden club', open: true, members: 31 };
  const games: Group = { id: 1103, name: 'Board games on Friday', open: false, members: 9 };

  const mine: Listing = {
    unread: [],
    folders: [folder('f_trips', 'Trips'), folder('f_norway', 'Norway', 'f_trips'), folder('f_recipes', 'Recipes'), folder('f_papers', 'Papers')],
    files: [
      entry({ name: 'Harbour at dusk.jpg', size: 3.4 * MB, days: 0, inside: { scene: 'dusk' } }),
      entry({ name: 'Garden plan.pdf', size: 418 * KB, days: 1, inside: { make: gardenPdf } }),
      entry({ name: 'Reading list.md', size: 2.1 * KB, days: 3, inside: { text: READING }, access: 'private' }),
      entry({ name: 'Boat insurance.pdf', size: 226 * KB, days: 6, inside: { make: letterPdf('Boat insurance', 'For the small one with the red sail', '#3b4a66', ['Dear Mara,', '', 'your boat is insured from the first of May until the', 'end of October. In winter it is insured on land.', '', 'Please send us a new photo of the hull once a year.', '', 'Kind regards,', 'Harbour Mutual']) }, access: 'private' }),
      entry({ name: 'Morning tune.wav', size: 154 * KB, days: 9, inside: { make: () => tune([[392, 0.35], [440, 0.35], [494, 0.35], [587, 0.7], [0, 0.1], [494, 0.35], [440, 0.35], [392, 1]]) } }),
      entry({ name: 'Under the red sail.jpg', size: 2.9 * MB, days: 24, inside: { scene: 'sail' }, owner: 'Mara Fotos' }),
      entry({ name: 'Old photos.zip', size: 118 * MB, days: 41, inside: null, access: 'private', from: 'old' }),
      entry({ name: 'First swim.mp4', size: 64 * MB, days: 47, inside: { scene: 'beach' }, from: 'old' }),
      entry({ name: 'Fjord in the morning.jpg', size: 4.2 * MB, days: 55, inside: { scene: 'fjord' }, folder: 'f_norway', owner: 'Mara Fotos' }),
      entry({ name: 'The cabin at night.jpg', size: 3.1 * MB, days: 56, inside: { scene: 'cabin' }, folder: 'f_norway', owner: 'Mara Fotos' }),
      entry({ name: 'Green hills.jpg', size: 2.7 * MB, days: 57, inside: { scene: 'hills' }, folder: 'f_norway', owner: 'Mara Fotos' }),
      entry({ name: 'In the forest.jpg', size: 3.8 * MB, days: 58, inside: { scene: 'forest' }, folder: 'f_norway', owner: 'Mara Fotos', access: 'private' }),
      entry({ name: 'Packing list.txt', size: 0.3 * KB, days: 70, inside: { text: PACKING }, folder: 'f_trips', access: 'private' }),
      entry({ name: 'Cinnamon buns.md', size: 1.2 * KB, days: 33, inside: { text: BUNS }, folder: 'f_recipes' }),
      entry({ name: 'Cinnamon buns.jpg', size: 2.2 * MB, days: 33, inside: { scene: 'buns' }, folder: 'f_recipes' }),
      entry({ name: 'Rent for the boat place.pdf', size: 96 * KB, days: 120, inside: { make: letterPdf('Boat place 14', 'Rent for one year', '#3b4a66', ['Place 14 at the old pier, 6 metres.', '', 'Paid until the end of December.', 'Water and light are included.']) }, folder: 'f_papers', access: 'private', from: 'old' }),
      entry({ name: 'Sailing with Oskar', size: 212 * MB, days: 19, inside: { scene: 'sail' }, service: 'VIDEO', type: 'video/mp4', from: { app: 'Q-Tube' } }),
      entry({ name: 'Mara’s pictures', size: 5.6 * MB, days: 80, inside: { scene: 'hills' }, service: 'WEBSITE', type: '', from: { app: 'Web builder' }, owner: 'Mara Fotos' }),
      entry({ name: 'A year at the harbour.jpg', size: 1.9 * MB, days: 88, inside: { scene: 'lighthouse' }, from: { app: 'Q-Blog' } }),
    ],
  };

  const byGroup: Record<number, Listing> = {
    812: {
      unread: [],
      folders: [shared('Mara Lind', 'f_march', 'Walk in March'), shared('Oskar Winter', 'f_maps', 'Maps')],
      files: [
        entry({ name: 'Everyone at the pier.jpg', size: 3.6 * MB, days: 0, inside: { scene: 'friends' }, owner: 'Lea Brandt' }, harbour),
        entry({ name: 'Route to the lighthouse.pdf', size: 612 * KB, days: 1, inside: { make: routePdf }, owner: 'Oskar Winter' }, harbour),
        entry({ name: 'Tide times.txt', size: 0.5 * KB, days: 1, inside: { text: TIDES }, owner: 'Tomas Reyes' }, harbour),
        entry({ name: 'Who brings which cake.md', size: 0.4 * KB, days: 2, inside: { text: CAKES }, owner: 'Lea Brandt' }, harbour),
        entry({ name: 'The lighthouse.jpg', size: 4.4 * MB, days: 8, inside: { scene: 'lighthouse' }, owner: 'Oskar Winter' }, harbour),
        entry({ name: 'Harbour at dusk.jpg', size: 3.4 * MB, days: 9, inside: { scene: 'dusk' } }, harbour),
        entry({ name: 'Horn of the ferry.wav', size: 98 * KB, days: 12, inside: { make: () => tune([[110, 1.4], [0, 0.4], [110, 1.6]]) }, owner: 'Tomas Reyes' }, harbour),
        entry({ name: 'Pier in the fog.jpg', size: 2.3 * MB, days: 36, inside: { scene: 'fog' }, owner: 'Rune Dahl', ownerLeft: true }, harbour),
        entry({ name: 'Ferry comes in.mp4', size: 48 * MB, days: 37, inside: { scene: 'fog' }, owner: 'Lea Brandt' }, harbour),
        entry({ name: 'On the beach.jpg', size: 3.3 * MB, days: 62, inside: { scene: 'beach' }, owner: 'Lea Brandt', folder: 'Mara Lind/f_march' }, harbour),
        entry({ name: 'Buns at the bakery.jpg', size: 2.6 * MB, days: 62, inside: { scene: 'buns' }, owner: 'Oskar Winter', folder: 'Mara Lind/f_march' }, harbour),
        entry({ name: 'Red sail.jpg', size: 2.9 * MB, days: 63, inside: { scene: 'sail' }, folder: 'Mara Lind/f_march' }, harbour),
        entry({ name: 'Harbour map.pdf', size: 540 * KB, days: 90, inside: { make: routePdf }, owner: 'Oskar Winter', folder: 'Oskar Winter/f_maps' }, harbour),
      ],
    },
    640: {
      unread: [],
      folders: [],
      files: [
        entry({ name: 'Garden plan.pdf', size: 418 * KB, days: 2, inside: { make: gardenPdf } }, garden),
        entry({ name: 'The beds in June.jpg', size: 3.9 * MB, days: 16, inside: { scene: 'garden' }, owner: 'Ines Marlo' }, garden),
        entry({ name: 'Seeds to swap.txt', size: 0.2 * KB, days: 21, inside: { text: 'To give away:\n- blue beans, a whole jar\n- tall sunflowers\n- lettuce that never bolts\n\nWanted:\n- early peas\n' }, owner: 'Lea Brandt' }, garden),
        entry({ name: 'Behind the shed.jpg', size: 2.8 * MB, days: 44, inside: { scene: 'hills' }, owner: 'Ines Marlo' }, garden),
      ],
    },
    1103: { unread: [], folders: [], files: [] },
  };

  return { names: ['Mara Lind', 'Mara Fotos'], groups: [harbour, garden, games], mine, byGroup, inside };
}
