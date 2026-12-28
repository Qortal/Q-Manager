/** Drawn landscapes that stand in for photos, 1200 × 800. Every one comes out the same each time. */
export type Scene = 'dusk' | 'fog' | 'lighthouse' | 'fjord' | 'cabin' | 'garden' | 'forest' | 'sail' | 'beach' | 'buns' | 'friends' | 'hills';

const W = 1200;
const H = 800;

function numbers(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let n = Math.imul(a ^ (a >>> 15), 1 | a);
    n = (n + Math.imul(n ^ (n >>> 7), 61 | n)) ^ n;
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
  };
}

/** A range of hills: a soft line across the picture, filled down to the bottom. */
function ridge(seed: number, y: number, rough: number, color: string, opacity = 1, steps = 9): string {
  const next = numbers(seed);
  const points = Array.from({ length: steps + 1 }, (_, i) => [Math.round((i * W) / steps), Math.round(y + (next() - 0.5) * 2 * rough)]);
  let d = `M-10 ${H}L-10 ${points[0][1]}`;
  for (let i = 0; i < points.length - 1; i++) {
    const [x, py] = points[i];
    const [nx, ny] = points[i + 1];
    d += `Q${x} ${py} ${(x + nx) / 2} ${(py + ny) / 2}`;
  }
  const last = points[points.length - 1];
  return `<path d="${d}L${W + 10} ${last[1]}L${W + 10} ${H}Z" fill="${color}" opacity="${opacity}"/>`;
}

/** Mountains: straight edges, snow on the tops. */
function peaks(seed: number, y: number, height: number, color: string, snow = ''): string {
  const next = numbers(seed);
  let out = '';
  for (let x = -120; x < W; x += 170 + next() * 120) {
    const w = 210 + next() * 180;
    const h = height * (0.6 + next() * 0.5);
    out += `<path d="M${x} ${y}L${x + w * 0.52} ${y - h}L${x + w * 1.15} ${y}Z" fill="${color}"/>`;
    if (snow) out += `<path d="M${x + w * 0.52} ${y - h}L${x + w * 0.4} ${y - h * 0.74}L${x + w * 0.5} ${y - h * 0.8}L${x + w * 0.58} ${y - h * 0.7}L${x + w * 0.68} ${y - h * 0.78}Z" fill="${snow}"/>`;
  }
  return out;
}

const sky = (...stops: string[]): string =>
  `<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1">${stops.map((c, i) => `<stop offset="${i / (stops.length - 1)}" stop-color="${c}"/>`).join('')}</linearGradient></defs><rect width="${W}" height="${H}" fill="url(#s)"/>`;
const box = (x: number, y: number, w: number, h: number, color: string, more = ''): string => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${color}" ${more}/>`;
const dot = (x: number, y: number, r: number, color: string, more = ''): string => `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}" ${more}/>`;
const shape = (d: string, color: string, more = ''): string => `<path d="${d}" fill="${color}" ${more}/>`;

/** Light on water: short bars, wider towards the viewer. */
function glitter(seed: number, x: number, from: number, color: string): string {
  const next = numbers(seed);
  let out = '';
  for (let y = from + 8; y < H; y += 12 + (y - from) / 14) {
    const w = 60 + (y - from) * 0.55 * (0.6 + next() * 0.8);
    out += box(Math.round(x - w / 2 + (next() - 0.5) * 40), Math.round(y), Math.round(w), 3 + (y - from) / 70, color, `rx="3" opacity="${(0.75 - (y - from) / 700).toFixed(2)}"`);
  }
  return out;
}

const pine = (x: number, y: number, h: number, color: string): string =>
  shape([0, 0.28, 0.54].map((k) => `M${x} ${y - h * (1 - k * 0.55)}L${x - h * (0.14 + k * 0.22)} ${y - h * (0.62 - k)}L${x + h * (0.14 + k * 0.22)} ${y - h * (0.62 - k)}Z`).join(''), color);

const cloud = (x: number, y: number, k: number, color = '#fff', opacity = 0.85): string =>
  `<g opacity="${opacity}" fill="${color}"><ellipse cx="${x}" cy="${y}" rx="${90 * k}" ry="${22 * k}"/><ellipse cx="${x - 30 * k}" cy="${y - 16 * k}" rx="${38 * k}" ry="${26 * k}"/><ellipse cx="${x + 26 * k}" cy="${y - 20 * k}" rx="${46 * k}" ry="${32 * k}"/></g>`;

const person = (x: number, y: number, h: number, color: string): string =>
  dot(x, y - h * 0.9, h * 0.1, color) + `<rect x="${x - h * 0.13}" y="${y - h * 0.78}" width="${h * 0.26}" height="${h * 0.44}" rx="${h * 0.1}" fill="${color}"/>` + box(x - h * 0.11, y - h * 0.4, h * 0.09, h * 0.4, color, 'rx="4"') + box(x + h * 0.02, y - h * 0.4, h * 0.09, h * 0.4, color, 'rx="4"');

const DRAW: Record<Scene, () => string> = {
  dusk: () =>
    sky('#2a2350', '#7b3f72', '#e0776a', '#f7bd74', '#f7bd74') + dot(760, 470, 62, '#ffe9b8') + ridge(4, 470, 26, '#5b3a66', 0.75) + ridge(9, 492, 16, '#3b2a52') + box(0, 500, W, 300, '#54345f') + box(0, 500, W, 300, '#e58a6c', 'opacity=".28"') + glitter(5, 760, 500, '#ffd9a0') + shape('M120 640h330l-34 52H164z', '#1b1530') + box(270, 440, 8, 200, '#1b1530') + shape('M282 452v170h118z', '#2b2145') + shape('M264 474v148h-78z', '#241b3b'),
  fog: () =>
    sky('#b9c7cf', '#d5dde0', '#c3ced2') + ridge(11, 330, 40, '#9fb1b9', 0.6) + ridge(12, 400, 36, '#8a9fa8', 0.6) + ridge(13, 455, 26, '#758b95', 0.65) + box(0, 480, W, 320, '#aebcc2') + box(0, 480, W, 60, '#dfe6e8', 'opacity=".7"') + shape('M560 800L596 500h8L840 800z', '#5a5147') + Array.from({ length: 9 }, (_, i) => box(590 - i * i * 1.2, 505 + i * i * 4, 22 + i * 26, 3 + i, '#463f37')).join('') + [0, 1, 2, 3].map((i) => box(584 - i * i * 7 - i * 4, 470 + i * i * 22, 5 + i * 4, 60 + i * 44, '#332d27') + box(612 + i * i * 22 + i * 10, 470 + i * i * 22, 5 + i * 4, 60 + i * 44, '#332d27')).join('') + box(0, 420, W, 110, '#dfe6e8', 'opacity=".45"'),
  lighthouse: () =>
    sky('#4f9bd3', '#a9d3ec', '#eaf4f7') + cloud(250, 170, 1.3) + cloud(960, 110, 0.9) + cloud(620, 250, 0.6, '#fff', 0.7) + box(0, 520, W, 280, '#2f7ea6') + box(0, 520, W, 40, '#4d9abd') + glitter(3, 300, 560, '#bfe3ee') + shape('M640 800C690 640 760 600 830 590C940 575 1080 560 1200 600V800z', '#5d6b52') + shape('M640 800C690 700 760 660 850 652C960 640 1090 640 1200 670V800z', '#47543f') + shape('M872 590L888 280h52l16 310z', '#f5f1ea') + shape('M876 520h76l3 44h-82zM881 420h66l3 44h-72zM885 330h58l3 40h-64z', '#c8453b') + box(880, 262, 68, 20, '#3b3f46') + box(892, 222, 44, 42, '#ffe08a') + shape('M884 224L914 186L944 224z', '#c8453b'),
  fjord: () =>
    sky('#86b6d8', '#cfe3ee', '#f3eee3') + cloud(860, 130, 1) + peaks(21, 520, 330, '#7d97ab', '#f4f7f9') + peaks(35, 540, 230, '#4d6b74', '#e7eef0') + ridge(8, 520, 14, '#3c5a4c') + box(0, 545, W, 255, '#3f7488') + `<g transform="matrix(1 0 0 -.45 0 790)" opacity=".28">${peaks(35, 540, 230, '#1d3a44')}</g>` + glitter(6, 480, 560, '#b7d6df') + shape('M170 548h92v-42h-92z', '#b23a2f') + shape('M160 508L216 470L272 508z', '#3a3230') + box(206, 520, 18, 28, '#f3e7cf') + box(180, 516, 14, 14, '#ffe9a8') + box(236, 516, 14, 14, '#ffe9a8') + pine(120, 550, 80, '#26403a') + pine(300, 552, 64, '#26403a') + pine(330, 552, 90, '#2c4a42'),
  cabin: () => {
    const next = numbers(77);
    const stars = Array.from({ length: 70 }, () => dot(next() * W, next() * 380, 0.8 + next() * 1.8, '#fff', `opacity="${(0.3 + next() * 0.7).toFixed(2)}"`)).join('');
    return sky('#0d1838', '#22365f', '#5b6e95') + stars + dot(980, 150, 46, '#f6efd9') + dot(962, 138, 42, '#1a2b50', 'opacity=".85"') + ridge(31, 470, 60, '#3a4f78') + ridge(32, 560, 30, '#8fa3c4') + [90, 170, 240, 960, 1040, 1130].map((x, i) => pine(x, 610 + (i % 3) * 14, 190 + (i % 2) * 60, '#16263f')).join('') + ridge(33, 620, 18, '#dbe5f2') + box(470, 520, 260, 120, '#5a3b2c') + shape('M440 528L600 418L760 528z', '#eef3fa') + shape('M470 528L600 440L730 528z', '#4a2f23') + box(512, 556, 54, 46, '#ffd37a') + box(536, 556, 4, 46, '#5a3b2c') + box(628, 552, 46, 88, '#3a241a') + box(666, 420, 30, 60, '#4a2f23') + cloud(690, 372, 0.5, '#cfd8e6', 0.5) + shape('M480 640h260l70 160H380z', '#ffd37a', 'opacity=".12"');
  },
  garden: () => {
    const next = numbers(5);
    const colors = ['#e8574f', '#f3b13e', '#f07fa8', '#8a63c9', '#fff3d6'];
    let beds = '';
    for (let r = 0; r < 5; r++) {
      const y = 520 + r * r * 14;
      beds += shape(`M${-40} ${y + 26 + r * 8}L${W + 40} ${y + 10 + r * 8}V${y + 40 + r * 13}L-40 ${y + 60 + r * 14}z`, '#5b4232');
      for (let i = 0; i < 26; i++) {
        const x = i * 48 + next() * 22;
        const k = 7 + r * 3.2;
        const top = y - k * 1.6 + next() * 8 + 16 + r * 8 - x * 0.012;
        beds += dot(x, top + k * 1.8, k * 1.1, '#3f7d3c') + dot(x, top + k * 0.5, k * 0.75, colors[(i + r) % colors.length]);
      }
    }
    return sky('#7fc0e6', '#d8eef6', '#eef4dc') + dot(180, 130, 54, '#fff2b8') + cloud(560, 140, 1.1) + ridge(41, 400, 26, '#86b06a') + ridge(42, 450, 18, '#6d9c55') + box(860, 330, 190, 150, '#a5643f') + shape('M840 338L955 262L1070 338z', '#6d3d28') + box(925, 392, 56, 88, '#53301f') + box(878, 372, 34, 34, '#d7ecf2') + box(0, 478, W, 322, '#77a556') + beds;
  },
  forest: () => {
    const next = numbers(15);
    let trunks = '';
    for (let layer = 0; layer < 3; layer++) for (let x = -20; x < W; x += 60 + next() * 90) trunks += box(Math.round(x), 0, 14 + layer * 16 + next() * 10, 640 + layer * 60, ['#7f9a72', '#4f6b49', '#2c3f2c'][layer], `opacity="${[0.7, 0.9, 1][layer]}"`);
    return sky('#dbe8b8', '#a9c787', '#6d9157') + trunks + [180, 430, 700].map((x) => shape(`M${x} 0h90l240 800h-190z`, '#fff8cf', 'opacity=".22"')).join('') + ridge(51, 660, 22, '#3a5a34') + shape('M470 800C520 730 610 700 600 660h40c30 60 -10 90 130 140z', '#c9b184');
  },
  sail: () =>
    sky('#3d8fc4', '#8fc6e2', '#d9eef4') + cloud(240, 150, 1) + cloud(930, 210, 0.7) + ridge(61, 440, 12, '#7fa7a0', 0.8) + box(0, 450, W, 350, '#1f7f93') + box(0, 450, W, 70, '#3b9aa9') + glitter(17, 820, 470, '#c5ecee') + box(592, 170, 9, 400, '#6b4a33') + shape('M608 180C760 300 790 440 780 540H608z', '#fbf6ea') + shape('M585 210C500 330 450 440 440 540h145z', '#f1ded0') + shape('M608 420C700 420 760 440 786 470C790 500 786 520 780 540H608z', '#d9584a') + shape('M400 570h430c-20 60 -60 84 -110 84H500c-50 0 -86 -34 -100 -84z', '#7a4326') + shape('M400 570h430l-6 18H406z', '#f1ded0'),
  beach: () =>
    sky('#63b4dd', '#bfe3ee', '#f6ecd2') + cloud(860, 130, 0.9) + box(0, 380, W, 420, '#36a3b2') + shape('M0 470C260 440 420 560 700 540C900 525 1060 470 1200 480V800H0z', '#8fd6d3') + shape('M0 520C260 490 430 610 710 588C910 574 1060 515 1200 528V800H0z', '#fff') + shape('M0 536C260 506 430 628 710 606C910 592 1060 532 1200 546V800H0z', '#efd9a8') + box(796, 470, 9, 220, '#7b5a3a', 'transform="rotate(8 800 690)"') + shape('M640 512A190 150 0 0 1 1008 562z', '#e2574c') + shape('M722 418A190 150 0 0 1 900 440L880 545L760 528z', '#fff') + shape('M600 700l170 -26l60 40l-176 30z', '#3f7fb0') + dot(420, 700, 34, '#f3b13e') + shape('M420 666a34 34 0 0 1 0 68a60 60 0 0 0 0 -68z', '#fff'),
  buns: () =>
    box(0, 0, W, H, '#c9a27a') + [0, 1, 2, 3, 4, 5].map((i) => box(0, i * 140, W, 132, i % 2 ? '#c39a70' : '#cda880')).join('') + `<ellipse cx="600" cy="420" rx="430" ry="300" fill="#7c5a3e" opacity=".35"/><ellipse cx="600" cy="400" rx="420" ry="290" fill="#f3efe8"/><ellipse cx="600" cy="400" rx="340" ry="226" fill="#e4ddd1"/>` + [[430, 340], [600, 300], [770, 345], [470, 480], [640, 460], [790, 490]].map(([x, y]) => dot(x, y + 8, 88, '#a9682f', 'opacity=".45"') + dot(x, y, 86, '#d98f45') + `<path d="M${x} ${y}m-6 0a6 6 0 1 1 12 6a22 22 0 1 1 -36 -14a40 40 0 1 1 66 34a60 60 0 0 1 -92 6" fill="none" stroke="#8b4a1f" stroke-width="13" stroke-linecap="round"/>` + [[-30, -34], [22, -42], [44, 12], [-46, 14], [6, 46]].map(([a, b]) => box(x + a, y + b, 10, 10, '#fff', 'rx="2" opacity=".92"')).join('')).join(''),
  friends: () =>
    sky('#35406f', '#a5618a', '#f0977a', '#f9cf92') + dot(600, 430, 80, '#fff0c4') + ridge(71, 440, 22, '#6c4c78', 0.8) + box(0, 465, W, 335, '#6a4673') + glitter(8, 600, 470, '#ffdca8') + box(0, 640, W, 26, '#231a33') + [80, 260, 440, 620, 800, 980, 1140].map((x) => box(x, 660, 18, 140, '#231a33')).join('') + [[330, 190], [420, 220], [520, 200], [640, 226], [745, 196], [850, 214]].map(([x, h]) => person(x, 642, h, '#1a1328')).join(''),
  hills: () =>
    sky('#5aa2d6', '#bfe0ef', '#f4efd9') + cloud(300, 160, 1.2) + cloud(780, 110, 0.8) + ridge(81, 380, 60, '#9cc07c') + ridge(82, 460, 50, '#7dab5c') + ridge(83, 560, 40, '#5f9145') + shape('M560 800C600 700 760 660 700 600C660 560 560 560 590 510h16c-10 40 90 50 130 90c60 70 -60 110 -30 200z', '#e8d9ae') + [120, 210, 900, 1010, 1090].map((x, i) => box(x - 5, 560 + (i % 2) * 40, 10, 40, '#5b4232') + dot(x, 540 + (i % 2) * 40, 38, '#3d6b34')).join(''),
};

export const draw = (scene: Scene): string => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${DRAW[scene]()}</svg>`;

export const asUrl = (svg: string): string => `data:image/svg+xml,${encodeURIComponent(svg)}`;

/** The drawing as a real JPEG, so saving it gives a picture. Without a canvas (tests) it stays a drawing. */
export async function asPhoto(svg: string): Promise<Blob> {
  const drawing = new Blob([svg], { type: 'image/svg+xml' });
  try {
    const img = new Image();
    img.src = asUrl(svg);
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = W * 2;
    canvas.height = H * 2;
    const pen = canvas.getContext('2d');
    if (!pen) return drawing;
    pen.drawImage(img, 0, 0, canvas.width, canvas.height);
    return (await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.88))) ?? drawing;
  } catch {
    return drawing;
  }
}
