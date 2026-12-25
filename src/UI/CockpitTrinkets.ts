import Phaser from 'phaser';
import { CockpitStyle, NEEDLE_RGB, NeedleColor, Swing, leanFor, stepSwing } from '../vehicles/CockpitStyle';

/**
 * The cockpit's personal touches: a charm hanging from the mirror and a toy on the dash, drawn in code
 * as pixel art (no image files), plus recoloured gauge needles. Both trinkets swing with the car.
 */

type Palette = Record<string, string>;

/** Draws pixel-art rows ('.' = clear) into a canvas texture, each art pixel `px` screen pixels wide. */
function gridTexture(scene: Phaser.Scene, key: string, rows: string[], pal: Palette, px: number): void {
  if (scene.textures.exists(key)) return;
  const w = Math.max(...rows.map((r) => r.length));
  const tex = scene.textures.createCanvas(key, w * px, rows.length * px);
  if (!tex) return;
  const ctx = tex.getContext();
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const c = pal[row[x]];
      if (!c) continue;
      ctx.fillStyle = c;
      ctx.fillRect(x * px, y * px, px, px);
    }
  });
  tex.refresh();
}

/** A blank art grid you can draw lines and boxes into, then turn into rows. */
function grid(w: number, h: number) {
  const g = Array.from({ length: h }, () => Array<string>(w).fill('.'));
  const set = (x: number, y: number, c: string) => {
    if (x >= 0 && y >= 0 && x < w && y < h) g[y][x] = c;
  };
  const line = (x0: number, y0: number, x1: number, y1: number, c: string) => {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    for (let i = 0; i <= n; i++) set(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), c);
  };
  const box = (x: number, y: number, bw: number, bh: number, c: string) => {
    for (let j = 0; j < bh; j++) for (let i = 0; i < bw; i++) set(x + i, y + j, c);
  };
  return { set, line, box, rows: () => g.map((r) => r.join('')) };
}

const CHARM_PX = 2;
const TOY_PX = 4;

function makeDice(scene: Phaser.Scene): void {
  const g = grid(21, 26);
  g.line(10, 0, 10, 3, 's');
  g.line(10, 3, 5, 11, 's');
  g.line(10, 3, 15, 16, 's');
  const die = (x: number, y: number, pips: [number, number][]) => {
    g.box(x, y, 9, 9, 'w');
    for (let i = 0; i < 9; i++) {
      g.set(x + i, y + 8, 'e');
      g.set(x + 8, y + i, 'e');
    }
    for (const [i, j] of [[0, 0], [8, 0], [0, 8], [8, 8], [3, -1], [-1, 5], [9, 2], [5, 9]]) g.set(x + i, y + j, i < 0 || j < 0 || i > 8 || j > 8 ? 'e' : '.');
    for (const [i, j] of pips) g.box(x + i, y + j, 2, 2, 'k');
  };
  die(1, 11, [[1, 1], [6, 6], [3, 3]]);
  die(11, 16, [[1, 1], [6, 1], [1, 6], [6, 6]]);
  gridTexture(scene, 'trinket_dice', g.rows(), { s: '#2a2a30', w: '#f6f2ea', e: '#b8b4c8', k: '#18141c' }, CHARM_PX);
}

function makePine(scene: Phaser.Scene): void {
  const g = grid(15, 30);
  g.line(7, 0, 7, 5, 's');
  g.box(6, 5, 3, 2, 'w');
  const tiers: [number, number, number][] = [[7, 6, 5], [11, 6, 6], [16, 7, 6]];
  for (const [top, half, rows] of tiers) {
    for (let r = 0; r < rows; r++) {
      const hw = Math.round((half * (r + 1)) / rows);
      for (let x = 7 - hw; x <= 7 + hw; x++) g.set(x, top + r, x === 7 - hw || x === 7 + hw || r === rows - 1 ? 'd' : 'g');
    }
  }
  g.box(6, 23, 3, 4, 't');
  g.box(4, 9, 7, 2, 'g');
  for (let x = 4; x <= 10; x++) g.set(x, 10, 'd');
  gridTexture(scene, 'trinket_pine', g.rows(), { s: '#2a2a30', w: '#f0f0f0', g: '#3cc05a', d: '#1d7a32', t: '#7a5228' }, CHARM_PX);
}

function makeHorseshoe(scene: Phaser.Scene): void {
  const rows = [
    '......s......',
    '.....s.s.....',
    '....s...s....',
    '...s.....s...',
    '..s.......s..',
    '.YYY.....YYY.',
    '.YNY.....YNY.',
    'YYYY.....YYYY',
    'YNYY.....YYNY',
    'YYYY.....YYYY',
    'YYYYY...YYYYY',
    '.YYYYYYYYYYY.',
    '.oYYNYYYNYYo.',
    '..ooYYYYYoo..',
    '....ooooo....',
  ];
  gridTexture(scene, 'trinket_horseshoe', rows, { s: '#2a2a30', Y: '#ffd23f', N: '#8a6a1a', o: '#c8962a' }, CHARM_PX);
}

function makeDog(scene: Phaser.Scene): void {
  gridTexture(scene, 'trinket_dog_body', [
    '....RRRR....',
    '...BBWWBB...',
    '..BBBWWBBB..',
    '..BBBWWBBB..',
    '.BBBBWWBBBB.',
    '.BBBBBBBBBB.',
    '.BBbBBBBbBB.',
    '.WWW....WWW.',
    'DDDDDDDDDDDD',
  ], { R: '#e8344a', B: '#b07a3e', b: '#7a5228', W: '#f0e0c0', D: '#3a3548' }, TOY_PX);
  gridTexture(scene, 'trinket_dog_head', [
    '.bb......bb.',
    'bbbBBBBBBbbb',
    'bbBBBBBBBBbb',
    'bbBBBBBBBBbb',
    '.bBKBBBBKBb.',
    '..BBBBBBBB..',
    '..BBWWWWBB..',
    '..BWWKKWWB..',
    '...WWWWWW...',
  ], { B: '#b07a3e', b: '#7a5228', W: '#f0e0c0', K: '#18141c' }, TOY_PX);
}

function makeHula(scene: Phaser.Scene): void {
  gridTexture(scene, 'trinket_hula_top', [
    '...HHH...',
    '..HHHHH..',
    '..HSSSH..',
    '..HKSKH..',
    '..HSSSH..',
    '...SSS...',
    'PYPYPYPYP',
    'S.CCSCC.S',
    'S.SSSSS.S',
    '...SSS...',
  ], { H: '#18141c', S: '#d89a6a', K: '#18141c', P: '#ff5ac8', Y: '#ffd23f', C: '#7a5228' }, TOY_PX);
  gridTexture(scene, 'trinket_hula_skirt', [
    'GgGgGgGgG',
    'GgGgGgGgG',
    'GgGgGgGgG',
    'GgG.G.GgG',
  ], { G: '#4cc05a', g: '#2a7a34' }, TOY_PX);
  gridTexture(scene, 'trinket_hula_base', [
    '...S.S...',
    '...S.S...',
    '.DDDDDDD.',
  ], { S: '#d89a6a', D: '#7a5228' }, TOY_PX);
}

function makeCactus(scene: Phaser.Scene): void {
  gridTexture(scene, 'trinket_cactus', [
    '....G....',
    '...GGG...',
    '...GgG...',
    '.G.GGG...',
    '.G.GgG.G.',
    '.GGGGG.G.',
    '...GgGGG.',
    '...GGG...',
    '...GgG...',
    '..TTTTT..',
    '..TtttT..',
    '...ttt...',
  ], { G: '#4cc05a', g: '#2a7a34', T: '#e07a4a', t: '#b0543a' }, TOY_PX);
}

/** Creates every trinket texture once (cheap: a few small canvases). */
export function createTrinketTextures(scene: Phaser.Scene): void {
  makeDice(scene);
  makePine(scene);
  makeHorseshoe(scene);
  makeDog(scene);
  makeHula(scene);
  makeCactus(scene);
}

/** The gauge needle in another colour (the red part recoloured, its shading kept). Returns the texture key. */
export function needleTexture(scene: Phaser.Scene, base: string, color: NeedleColor): string {
  const rgb = NEEDLE_RGB[color];
  if (rgb === null || !scene.textures.exists(base)) return base;
  const key = `${base}_${color}`;
  if (scene.textures.exists(key)) return key;
  const src = scene.textures.get(base).getSourceImage() as HTMLImageElement | HTMLCanvasElement;
  const tex = scene.textures.createCanvas(key, src.width, src.height);
  if (!tex) return base;
  const ctx = tex.getContext();
  ctx.drawImage(src, 0, 0);
  const img = ctx.getImageData(0, 0, src.width, src.height);
  const d = img.data;
  const [cr, cg, cb] = [(rgb >> 16) & 255, (rgb >> 8) & 255, rgb & 255];
  for (let i = 0; i < d.length; i += 4) {
    const [r, g, b] = [d[i], d[i + 1], d[i + 2]];
    if (d[i + 3] === 0 || r < 120 || r < g * 1.6 || r < b * 1.6) continue; // only the red part
    const k = Math.min(1.15, r / 230);
    d[i] = Math.min(255, cr * k);
    d[i + 1] = Math.min(255, cg * k);
    d[i + 2] = Math.min(255, cb * k);
  }
  ctx.putImageData(img, 0, 0);
  tex.refresh();
  return key;
}

/**
 * The dash's top edge at one x: the lowest windshield (see-through) pixel of the dash art, so a toy
 * sits on the dash of every car.
 */
export function dashTopAt(scene: Phaser.Scene, dashKey: string, x: number, fallback = 300): number {
  if (!scene.textures.exists(dashKey)) return fallback;
  for (let y = 420; y > 120; y--) {
    if (scene.textures.getPixelAlpha(x, y, dashKey) < 20) return y + 1;
  }
  return fallback;
}

export interface TrinketPlace {
  /** Where the charm's string is tied (bottom of the mirror). */
  charm: { x: number; y: number };
  /** Where the toy stands (top of the dash). */
  toy: { x: number; y: number };
  depth: number;
  /** For the garage preview: drawn smaller, shifted. */
  scale?: number;
}

export class CockpitTrinkets {
  readonly objects: Phaser.GameObjects.Image[] = [];
  private charm?: Phaser.GameObjects.Image;
  private parts: { img: Phaser.GameObjects.Image; role: 'head' | 'skirt' | 'top' | 'cactus'; baseY: number }[] = [];
  private swing: Swing = { angle: 0, vel: 0 };
  private toySwing: Swing = { angle: 0, vel: 0 };
  private nod: Swing = { angle: 0, vel: 0 };
  private lastSpeed = 0;
  private time = 0;

  constructor(scene: Phaser.Scene, style: CockpitStyle, place: TrinketPlace) {
    createTrinketTextures(scene);
    const s = place.scale ?? 1;
    const add = (x: number, y: number, key: string, ox: number, oy: number) => {
      const img = scene.add.image(x, y, key).setOrigin(ox, oy).setScale(s).setDepth(place.depth);
      this.objects.push(img);
      return img;
    };
    if (style.charm !== 'none') this.charm = add(place.charm.x, place.charm.y, `trinket_${style.charm}`, 0.5, 0);
    const { x, y } = place.toy;
    const u = TOY_PX * s;
    if (style.toy === 'dog') {
      add(x, y, 'trinket_dog_body', 0.5, 1);
      const head = add(x, y - 7 * u, 'trinket_dog_head', 0.5, 0.95);
      this.parts.push({ img: head, role: 'head', baseY: head.y });
    } else if (style.toy === 'hula') {
      add(x, y, 'trinket_hula_base', 0.5, 1);
      const skirt = add(x, y - 2 * u, 'trinket_hula_skirt', 0.5, 0.95);
      const top = add(x, y - 5 * u, 'trinket_hula_top', 0.5, 0.95);
      this.parts.push({ img: skirt, role: 'skirt', baseY: skirt.y }, { img: top, role: 'top', baseY: top.y });
    } else if (style.toy === 'cactus') {
      const c = add(x, y, 'trinket_cactus', 0.5, 1);
      this.parts.push({ img: c, role: 'cactus', baseY: c.y });
    }
  }

  /** Swings the charm and wobbles the toy from the car's steering and speed changes. */
  update(dt: number, steer: number, speedKph: number): void {
    if (dt <= 0) return;
    this.time += dt;
    const accel = (speedKph - this.lastSpeed) / dt; // km/h per second
    this.lastSpeed = speedKph;
    const lean = leanFor(steer, speedKph);
    stepSwing(this.swing, lean, dt);
    stepSwing(this.toySwing, -lean * 0.5, dt, 60, 4);
    // Speeding up tips the head back, braking or a crash nods it forward (capped).
    stepSwing(this.nod, Phaser.Math.Clamp(accel * 0.25, -20, 20), dt, 50, 3);
    this.charm?.setAngle(this.swing.angle);
    const moving = Math.min(1, speedKph / 40);
    for (const p of this.parts) {
      if (p.role === 'head') {
        p.img.setAngle(this.toySwing.angle * 1.4);
        p.img.setY(p.baseY + this.nod.angle * 0.12 * p.img.scaleY);
      } else if (p.role === 'skirt') {
        p.img.setAngle(this.toySwing.angle + Math.sin(this.time * 5) * 8 * (0.3 + 0.7 * moving));
      } else if (p.role === 'top') {
        p.img.setAngle(this.toySwing.angle * 0.5 - Math.sin(this.time * 5) * 3 * (0.3 + 0.7 * moving));
      } else {
        p.img.setAngle(this.toySwing.angle * 0.35);
      }
    }
  }

  destroy(): void {
    this.objects.forEach((o) => o.destroy());
    this.objects.length = 0;
    this.parts = [];
    this.charm = undefined;
  }
}
