import Phaser from 'phaser';
import type { SceneryArt } from './environments/EnvironmentTypes';
import type { TrafficArtInfo } from '../traffic/TrafficRenderer';

/**
 * Art for road events, drawn into canvas textures at start-up (like the checkpoint gates): traffic cones, a
 * lane-closed barrier with a flashing arrow, and the warning signs that stand beside the road before each event.
 */

/** Signs: 2 m wide boards on a post, about 3.3 m tall. */
const SIGN_W = 96;
const SIGN_H = 160;
const SIGN_PX_PER_M = 48;

interface SignSpec {
  key: string;
  /** Diamond (US warning sign) or a rectangle (information sign). */
  shape: 'diamond' | 'rect';
  bg: string;
  fg: string;
  lines: string[];
}

const SIGNS: SignSpec[] = [
  { key: 'event_sign_roadwork', shape: 'diamond', bg: '#ff8a1a', fg: '#100c08', lines: ['ROAD', 'WORK', 'AHEAD'] },
  { key: 'event_sign_accident', shape: 'diamond', bg: '#ff8a1a', fg: '#100c08', lines: ['CRASH', 'AHEAD'] },
  { key: 'event_sign_fog', shape: 'diamond', bg: '#ffd23f', fg: '#100c08', lines: ['FOG', 'AHEAD'] },
  { key: 'event_sign_police', shape: 'rect', bg: '#f4f0e6', fg: '#1a2a8a', lines: ['POLICE', 'CHECK', 'POINT'] },
  { key: 'event_sign_service', shape: 'rect', bg: '#1a4ab0', fg: '#f4f0e6', lines: ['GAS', 'REPAIRS', 'NEXT', 'RIGHT'] },
  { key: 'event_sign_deer', shape: 'diamond', bg: '#ffd23f', fg: '#100c08', lines: ['WILD', 'LIFE', 'AHEAD'] },
  { key: 'event_sign_toll', shape: 'rect', bg: '#1f6a3a', fg: '#f4f0e6', lines: ['TOLL', 'AHEAD', '30 MPH'] },
  { key: 'event_sign_truckstop', shape: 'rect', bg: '#1a4ab0', fg: '#f4f0e6', lines: ['TRUCK', 'STOP', 'NEXT', 'RIGHT'] },
  { key: 'event_sign_repair', shape: 'rect', bg: '#1a4ab0', fg: '#f4f0e6', lines: ['AUTO', 'REPAIR', 'NEXT', 'RIGHT'] },
  { key: 'event_sign_diner', shape: 'rect', bg: '#1a4ab0', fg: '#f4f0e6', lines: ['DINER', 'NEXT', 'RIGHT'] },
  { key: 'event_sign_motel', shape: 'rect', bg: '#1a4ab0', fg: '#f4f0e6', lines: ['MOTEL', 'NEXT', 'RIGHT'] },
  { key: 'event_sign_rest', shape: 'rect', bg: '#1f6a3a', fg: '#f4f0e6', lines: ['REST', 'AREA', 'NEXT', 'RIGHT'] },
];

/** Roadside buildings (16 px per metre, like the painted scenery): 15 m wide, 9.4 m tall. */
const BLDG_W = 240;
const BLDG_H = 150;
const BLDG_KEYS = ['event_bldg_diner', 'event_bldg_motel', 'event_bldg_repair', 'event_bldg_truckstop', 'event_bldg_rest'];

export const EVENT_SCENERY_ART: Record<string, SceneryArt> = {
  ...Object.fromEntries(SIGNS.map((s) => [s.key, { w: SIGN_W, h: SIGN_H, pxPerMetre: SIGN_PX_PER_M }])),
  ...Object.fromEntries(BLDG_KEYS.map((k) => [k, { w: BLDG_W, h: BLDG_H, pxPerMetre: 16 }])),
};

/** Cones (0.5 m wide) and the barrier (2.6 m wide), drawn like traffic. */
export const EVENT_TRAFFIC_ART: Record<string, TrafficArtInfo> = {
  event_cone: { pxPerMetre: 32, bottomCentre: { x: 8, y: 21 }, size: { w: 16, h: 22 } },
  ...Object.fromEntries(['left', 'right'].flatMap((d) => ['', '_lit'].map((l) => [`event_barrier_${d}${l}`, { pxPerMetre: 24, bottomCentre: { x: 31, y: 43 }, size: { w: 62, h: 44 } }]))),
  // Animals seen side-on as they run across: a deer 1.7 m long, a coyote 1.2 m.
  ...Object.fromEntries(['l', 'r'].flatMap((d) => [0, 1].map((f) => [`event_deer_${d}_${f}`, { pxPerMetre: 20, bottomCentre: { x: 17, y: 31 }, size: { w: 34, h: 32 } }]))),
  ...Object.fromEntries(['l', 'r'].flatMap((d) => [0, 1].map((f) => [`event_coyote_${d}_${f}`, { pxPerMetre: 22, bottomCentre: { x: 13, y: 19 }, size: { w: 26, h: 20 } }]))),
};

/** Turns anti-aliased text into hard pixels of the two sign colours. */
function snap(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, bg: string, fg: string, mask: (px: number, py: number) => boolean): void {
  const hex = (c: string) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
  const [br, bgc, bb] = hex(bg);
  const [fr, fgc, fb] = hex(fg);
  const lumBg = br * 0.3 + bgc * 0.59 + bb * 0.11;
  const img = ctx.getImageData(x, y, w, h);
  for (let py = 0; py < h; py++) for (let px = 0; px < w; px++) {
    if (!mask(px + x, py + y)) continue;
    const i = (py * w + px) * 4;
    const lum = img.data[i] * 0.3 + img.data[i + 1] * 0.59 + img.data[i + 2] * 0.11;
    const isFg = Math.abs(lum - lumBg) > 60;
    img.data[i] = isFg ? fr : br;
    img.data[i + 1] = isFg ? fgc : bgc;
    img.data[i + 2] = isFg ? fb : bb;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, x, y);
}

function drawSign(scene: Phaser.Scene, s: SignSpec): void {
  if (scene.textures.exists(s.key)) return;
  const tex = scene.textures.createCanvas(s.key, SIGN_W, SIGN_H)!;
  const ctx = tex.getContext();
  ctx.imageSmoothingEnabled = false;
  // Post.
  ctx.fillStyle = '#5a5f74';
  ctx.fillRect(SIGN_W / 2 - 3, 60, 6, SIGN_H - 60);
  ctx.fillStyle = '#2a2d3a';
  ctx.fillRect(SIGN_W / 2 + 1, 60, 2, SIGN_H - 60);
  const cx = SIGN_W / 2, cy = 48;
  const inBoard = s.shape === 'diamond'
    ? (px: number, py: number) => Math.abs(px + 0.5 - cx) + Math.abs(py + 0.5 - cy) <= 46
    : (px: number, py: number) => px >= 4 && px < SIGN_W - 4 && py >= 4 && py < 92;
  // Black rim, then the board.
  ctx.fillStyle = '#100c08';
  if (s.shape === 'diamond') {
    ctx.beginPath(); ctx.moveTo(cx, cy - 48); ctx.lineTo(cx + 48, cy); ctx.lineTo(cx, cy + 48); ctx.lineTo(cx - 48, cy); ctx.closePath(); ctx.fill();
    ctx.fillStyle = s.bg;
    ctx.beginPath(); ctx.moveTo(cx, cy - 44); ctx.lineTo(cx + 44, cy); ctx.lineTo(cx, cy + 44); ctx.lineTo(cx - 44, cy); ctx.closePath(); ctx.fill();
  } else {
    ctx.fillRect(2, 2, SIGN_W - 4, 92);
    ctx.fillStyle = s.bg;
    ctx.fillRect(5, 5, SIGN_W - 10, 86);
  }
  ctx.fillStyle = s.fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const n = s.lines.length;
  const size = n >= 4 ? 15 : n === 3 ? 16 : 19;
  ctx.font = `bold ${size}px monospace`;
  s.lines.forEach((line, i) => ctx.fillText(line, cx, cy + (i - (n - 1) / 2) * (size + 2)));
  snap(ctx, 4, 4, SIGN_W - 8, 88, s.bg, s.fg, (px, py) => {
    // Only the inside of the board (not the rim).
    if (s.shape === 'diamond') return Math.abs(px + 0.5 - cx) + Math.abs(py + 0.5 - cy) <= 42;
    return px >= 6 && px < SIGN_W - 6 && py >= 6 && py < 90 && inBoard(px, py);
  });
  tex.refresh();
}

function drawCone(scene: Phaser.Scene): void {
  if (scene.textures.exists('event_cone')) return;
  const tex = scene.textures.createCanvas('event_cone', 16, 22)!;
  const ctx = tex.getContext();
  ctx.imageSmoothingEnabled = false;
  // Base.
  ctx.fillStyle = '#1a1410';
  ctx.fillRect(1, 19, 14, 3);
  // Cone body, widening downwards, with two white bands.
  for (let y = 1; y < 19; y++) {
    const half = 1 + Math.floor((y / 19) * 5.5);
    ctx.fillStyle = (y >= 6 && y <= 8) || (y >= 13 && y <= 15) ? '#f4f0e6' : '#ff6a10';
    ctx.fillRect(8 - half, y, half * 2, 1);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(8 + half - 2, y, 2, 1);
  }
  tex.refresh();
}

function drawBarrier(scene: Phaser.Scene, key: string, lit: boolean, dir: -1 | 1): void {
  if (scene.textures.exists(key)) return;
  const tex = scene.textures.createCanvas(key, 62, 44)!;
  const ctx = tex.getContext();
  ctx.imageSmoothingEnabled = false;
  // Legs.
  ctx.fillStyle = '#2a2d3a';
  ctx.fillRect(4, 30, 4, 14);
  ctx.fillRect(54, 30, 4, 14);
  // Striped board.
  for (let x = 0; x < 62; x++) for (let y = 30; y < 38; y++) {
    ctx.fillStyle = Math.floor((x + y) / 6) % 2 === 0 ? '#ff6a10' : '#f4f0e6';
    ctx.fillRect(x, y, 1, 1);
  }
  // Arrow board above it: black, with amber chevrons pointing to the open side (blinking: lit and unlit frames).
  ctx.fillStyle = '#100c08';
  ctx.fillRect(10, 2, 42, 26);
  ctx.fillStyle = lit ? '#ffb020' : '#3a2a10';
  for (let i = 0; i < 9; i++) {
    // A row of lamps.
    ctx.fillRect(13 + i * 4, 4, 2, 2);
  }
  for (let k = 0; k < 3; k++) {
    const x0 = 16 + k * 10;
    for (let d = 0; d < 7; d++) {
      const x = dir < 0 ? x0 + d : x0 + 6 - d;
      ctx.fillRect(x, 15 - d, 2, 2);
      ctx.fillRect(x, 15 + d, 2, 2);
    }
  }
  tex.refresh();
}

/** Creates every event texture (safe to call twice). */
/** Draws pixels from a little picture: each string is a row, each letter a colour from `pal` ('.' = clear). */
function pixels(ctx: CanvasRenderingContext2D, rows: string[], pal: Record<string, string>, flip: boolean, ox = 0, oy = 0): void {
  const w = Math.max(...rows.map((r) => r.length));
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const c = pal[row[x]];
      if (!c) continue;
      ctx.fillStyle = c;
      ctx.fillRect(ox + (flip ? w - 1 - x : x), oy + y, 1, 1);
    }
  });
}

// A running deer facing right, two leg frames (34 x 32).
const DEER_TOP = [
  '..........................a..a....',
  '..........................aa.a....',
  '...........................aaa....',
  '..........................bbbb....',
  '.........................bbbbbbb..',
  '.........................bbbbbbkk.',
  '.........................bbbb.....',
  '........................bbbb......',
  '.......................bbbb.......',
  '...w..................bbbb........',
  '..ww.bbbbbbbbbbbbbbbbbbbb.........',
  '..wbbbbbbbbbbbbbbbbbbbbbb.........',
  '...bbbbbbbbbbbbbbbbbbbbbb.........',
  '...bbbbbbbbbbbbbbbbbbbbbd.........',
  '...bbbbbbbbbbbbbbbbbbbbdd.........',
  '....bbbbbbbbbbbbbbbbbbdd..........',
  '....ccccccccccccccccccc...........',
  '.....cccc........cccc.............',
];
const DEER_LEGS = [
  [
    '....bb..............bb............',
    '...bb................bb...........',
    '..bb..................bb..........',
    '.bb....................bb.........',
    '.b......................b.........',
    'bb......................bb........',
    'b........................b........',
    'b........................bb.......',
    'k.........................k.......',
    'k.........................k.......',
  ],
  [
    '.....bb...........bb..............',
    '.....bb...........bb..............',
    '.....b.b..........b.b.............',
    '.....b.b..........b.b.............',
    '.....b..b.........b..b............',
    '.....b..b.........b..b............',
    '.....b..b.........b..b............',
    '.....b..b.........b..b............',
    '.....k..k.........k..k............',
    '.....k..k.........k..k............',
  ],
];
const DEER_PAL: Record<string, string> = { a: '#e8d8b0', b: '#9a6432', c: '#7a4a22', d: '#e0c8a0', w: '#f4f0e6', k: '#1a1410' };

// A running coyote facing right (26 x 20).
const COYOTE_TOP = [
  '...................g..g...',
  '...................gg.gg..',
  '...................ggggg..',
  '..................gggggggk',
  '..................ggggggg.',
  '..................ggggg...',
  'tt...............gggg.....',
  '.ttt.gggggggggggggggg.....',
  '..tttggggggggggggggg......',
  '....ggggggggggggggggd.....',
  '....gggggggggggggggdd.....',
  '.....ddddddddddddddd......',
];
const COYOTE_LEGS = [
  [
    '....gg...........gg.......',
    '...gg.............gg......',
    '..gg...............gg.....',
    '.gg.................gg....',
    '.g...................g....',
    'gg...................gg...',
    'k.....................k...',
    'k.....................k...',
  ],
  [
    '.....gg.........gg........',
    '.....g.g........g.g.......',
    '.....g.g........g.g.......',
    '.....g..g.......g..g......',
    '.....g..g.......g..g......',
    '.....g..g.......g..g......',
    '.....k..k.......k..k......',
    '.....k..k.......k..k......',
  ],
];
const COYOTE_PAL: Record<string, string> = { g: '#a8906a', t: '#8a7454', d: '#d8c8a8', k: '#1a1410' };

function drawAnimals(scene: Phaser.Scene): void {
  for (const dir of ['l', 'r'] as const) {
    for (const f of [0, 1]) {
      const deer = `event_deer_${dir}_${f}`;
      if (!scene.textures.exists(deer)) {
        const tex = scene.textures.createCanvas(deer, 34, 32)!;
        const ctx = tex.getContext();
        pixels(ctx, [...DEER_TOP, ...DEER_LEGS[f]].slice(0, 32), DEER_PAL, dir === 'l', 0, 4);
        tex.refresh();
      }
      const coyote = `event_coyote_${dir}_${f}`;
      if (!scene.textures.exists(coyote)) {
        const tex = scene.textures.createCanvas(coyote, 26, 20)!;
        const ctx = tex.getContext();
        pixels(ctx, [...COYOTE_TOP, ...COYOTE_LEGS[f]], COYOTE_PAL, dir === 'l');
        tex.refresh();
      }
    }
  }
}

/** A lit-up sign board with hard-edged text. */
function board(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, bg: string, fg: string, text: string, size: number): void {
  ctx.fillStyle = '#100c08';
  ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = fg;
  ctx.font = `bold ${size}px monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + w / 2, y + h / 2 + 1);
  snap(ctx, x, y, w, h, bg, fg, () => true);
}

function windowsRow(ctx: CanvasRenderingContext2D, x0: number, y: number, n: number, w: number, h: number, gap: number, glass: string): void {
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = '#2a2d3a';
    ctx.fillRect(x0 + i * (w + gap) - 1, y - 1, w + 2, h + 2);
    ctx.fillStyle = glass;
    ctx.fillRect(x0 + i * (w + gap), y, w, h);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(x0 + i * (w + gap) + 1, y + 1, 2, h - 2);
  }
}

function drawBuildings(scene: Phaser.Scene): void {
  const make = (key: string, paint: (ctx: CanvasRenderingContext2D) => void) => {
    if (scene.textures.exists(key)) return;
    const tex = scene.textures.createCanvas(key, BLDG_W, BLDG_H)!;
    const ctx = tex.getContext();
    ctx.imageSmoothingEnabled = false;
    paint(ctx);
    tex.refresh();
  };
  const ground = (ctx: CanvasRenderingContext2D) => {
    ctx.fillStyle = '#5a5a62';
    ctx.fillRect(0, BLDG_H - 6, BLDG_W, 6);
    ctx.fillStyle = '#6e6e78';
    ctx.fillRect(0, BLDG_H - 6, BLDG_W, 1);
  };
  // Diner: a long chrome railcar with a red stripe and a big DINER sign on the roof.
  make('event_bldg_diner', (ctx) => {
    ground(ctx);
    ctx.fillStyle = '#c8ccd8';
    ctx.fillRect(20, 78, 200, 66);
    ctx.fillStyle = '#e8ecf4';
    ctx.fillRect(20, 78, 200, 8);
    ctx.fillStyle = '#b02030';
    ctx.fillRect(20, 120, 200, 8);
    ctx.fillStyle = '#9aa0b0';
    ctx.fillRect(16, 72, 208, 8);
    windowsRow(ctx, 30, 92, 9, 16, 22, 5, '#ffe08a');
    ctx.fillStyle = '#5a3a2a';
    ctx.fillRect(112, 92, 16, 52);
    ctx.fillStyle = '#5a5f74';
    ctx.fillRect(116, 40, 4, 32);
    board(ctx, 70, 14, 100, 30, '#ff3a6a', '#fff4d0', 'DINER', 22);
  });
  // Motel: a two-storey row of doors and a tall MOTEL / VACANCY sign.
  make('event_bldg_motel', (ctx) => {
    ground(ctx);
    ctx.fillStyle = '#d8b890';
    ctx.fillRect(76, 70, 156, 74);
    ctx.fillStyle = '#8a4a3a';
    ctx.fillRect(72, 64, 164, 8);
    ctx.fillRect(76, 104, 156, 4);
    for (let i = 0; i < 5; i++) {
      for (const y of [78, 114]) {
        ctx.fillStyle = '#2a5a8a';
        ctx.fillRect(84 + i * 29, y, 10, 22);
        ctx.fillStyle = '#ffe08a';
        ctx.fillRect(97 + i * 29, y + 4, 9, 8);
      }
    }
    ctx.fillStyle = '#5a5f74';
    ctx.fillRect(34, 50, 4, 94);
    board(ctx, 4, 8, 64, 24, '#ff5ac8', '#fff4d0', 'MOTEL', 15);
    board(ctx, 4, 36, 64, 14, '#1a1a2a', '#60ff90', 'VACANCY', 10);
  });
  // Auto repair: a workshop with two open garage doors.
  make('event_bldg_repair', (ctx) => {
    ground(ctx);
    ctx.fillStyle = '#8a9098';
    ctx.fillRect(20, 62, 200, 82);
    ctx.fillStyle = '#5a5f6a';
    ctx.fillRect(16, 56, 208, 8);
    for (const x of [34, 104]) {
      ctx.fillStyle = '#1a1c22';
      ctx.fillRect(x, 84, 58, 60);
      ctx.fillStyle = '#c8ccd0';
      for (let y = 84; y < 104; y += 4) ctx.fillRect(x, y, 58, 2);
    }
    windowsRow(ctx, 176, 90, 2, 14, 18, 6, '#a8d8ff');
    board(ctx, 40, 24, 160, 26, '#ffd23f', '#100c08', 'AUTO REPAIR', 18);
  });
  // Truck stop: a wide canopy over diesel pumps, a shop and a TRUCK STOP sign.
  make('event_bldg_truckstop', (ctx) => {
    ground(ctx);
    ctx.fillStyle = '#b8bcc8';
    ctx.fillRect(150, 82, 84, 62);
    windowsRow(ctx, 160, 96, 3, 16, 20, 6, '#ffe08a');
    ctx.fillStyle = '#1f6a3a';
    ctx.fillRect(4, 60, 150, 12);
    ctx.fillStyle = '#e8e8e8';
    ctx.fillRect(4, 72, 150, 3);
    for (const x of [14, 72, 140]) {
      ctx.fillStyle = '#c8ccd0';
      ctx.fillRect(x, 75, 4, 69);
    }
    for (const x of [36, 100]) {
      ctx.fillStyle = '#1f6a3a';
      ctx.fillRect(x, 116, 12, 28);
      ctx.fillStyle = '#f4f0e6';
      ctx.fillRect(x + 2, 120, 8, 6);
    }
    board(ctx, 148, 30, 88, 26, '#1f6a3a', '#ffd23f', 'TRUCK STOP', 12);
  });
  // Rest area: a small brick building, a tree and a picnic table.
  make('event_bldg_rest', (ctx) => {
    ground(ctx);
    ctx.fillStyle = '#9a5a3a';
    ctx.fillRect(100, 92, 90, 52);
    ctx.fillStyle = '#5a3a2a';
    ctx.beginPath();
    ctx.moveTo(92, 94);
    ctx.lineTo(145, 66);
    ctx.lineTo(198, 94);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#2a2d3a';
    ctx.fillRect(116, 108, 14, 36);
    ctx.fillRect(160, 108, 14, 36);
    ctx.fillStyle = '#5a3a1a';
    ctx.fillRect(44, 96, 8, 48);
    ctx.fillStyle = '#3a7a3a';
    ctx.beginPath();
    ctx.arc(48, 82, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#7a5a3a';
    ctx.fillRect(66, 126, 26, 4);
    ctx.fillRect(68, 130, 3, 14);
    ctx.fillRect(87, 130, 3, 14);
    board(ctx, 104, 36, 82, 22, '#1f6a3a', '#f4f0e6', 'REST AREA', 13);
  });
}

export function createEventTextures(scene: Phaser.Scene): void {
  drawAnimals(scene);
  drawBuildings(scene);
  drawCone(scene);
  for (const dir of [-1, 1] as const) {
    const name = dir < 0 ? 'left' : 'right';
    drawBarrier(scene, `event_barrier_${name}`, false, dir);
    drawBarrier(scene, `event_barrier_${name}_lit`, true, dir);
  }
  for (const s of SIGNS) drawSign(scene, s);
}
