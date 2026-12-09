import type Phaser from 'phaser';
import { Rng } from '../traffic/Rng';
import { lerpColor } from './RoadPalettes';
import { RoadPalette, RoadSegment } from './RoadTypes';

/**
 * What grows beside the road. 'grass': blades that stand up, a shaded edge along the shoulder and uneven colour.
 * 'desert' and 'beach': uneven sand with stones, tufts and ripples. 'grid': Neon City's glowing grid.
 */
export type GroundCoverKind = 'grass' | 'desert' | 'beach' | 'grid';

/** Lateral position (road half-widths) where the ground starts, just outside the paved shoulder. */
export const COVER_EDGE = 1.63;
/** How far out tufts are placed. */
const COVER_REACH = 9;
/** Blade height in road half-widths of screen size (about 0.4 m). */
const BLADE = 0.066;
const TUFTS = 12;
const PATTERNS = 64;
/** Segments ahead within which the last few, some, and all the rest of the tufts appear (growing in over GROW segments). */
const NEAR = 40;
const MID = 70;
const FAR = 115;
const GROW = 14;

interface Tuft { range: number; t: number; lat: number; size: number; lean: number }
interface Patch { from: number; to: number; shade: number }

/** Fixed random layouts, reused by segment number (so the ground never swims, and nothing is computed per frame). */
const rng = new Rng(4187);
const tufts: Tuft[][] = Array.from({ length: PATTERNS * 2 }, () => {
  const list = Array.from({ length: TUFTS }, (_, i) => ({
    range: i < 6 ? FAR : i < 9 ? MID : NEAR,
    t: rng.next(),
    // The first two hug the shoulder, so the edge of the grass is ragged; the rest spread out.
    lat: i < 2 ? COVER_EDGE + rng.next() * 0.12 : COVER_EDGE + Math.pow(rng.next(), 1.4) * (COVER_REACH - COVER_EDGE),
    size: 0.6 + rng.next() * 0.8,
    lean: rng.range(-0.35, 0.35),
  }));
  return list.sort((a, b) => b.t - a.t); // far ones are drawn before near ones
});
const patches: Patch[][] = Array.from({ length: PATTERNS * 2 }, () =>
  Array.from({ length: 3 }, () => {
    const from = COVER_EDGE + rng.next() * 8;
    return { from, to: from + 0.6 + rng.next() * 2.6, shade: rng.next() < 0.5 ? 0.88 : 1.1 };
  }),
);

/** Brightens (> 1) or darkens (< 1) a colour. */
export function shadeColor(c: number, f: number): number {
  const ch = (v: number) => Math.min(255, Math.round(v * f));
  return (ch((c >> 16) & 255) << 16) | (ch((c >> 8) & 255) << 8) | ch(c & 255);
}

/** The uneven colour, drawn straight on the ground (before the road). */
export function drawGroundPatches(g: Phaser.GameObjects.Graphics, seg: RoadSegment, pal: RoadPalette, n: number, lod: number, width: number): void {
  if (!seg.cover || seg.cover === 'grid' || n > 150 / lod) return;
  const p1 = seg.p1.screen, p2 = seg.p2.screen;
  const h = Math.max(1, p1.y - p2.y);
  const ground = lerpColor(pal.grass[seg.band], pal.fog, seg.fog);
  // A patch runs for four segments, so it reads as a blotch on the ground rather than a stripe.
  const group = (seg.index >> 2) % PATTERNS;
  for (let s = 0; s < 2; s++) {
    if (s === 0 && pal.groundLeft) continue; // sea
    const side = s === 0 ? -1 : 1;
    const step = seg.index & 3;
    const inset = step === 0 || step === 3 ? 0.35 : 0; // rounded ends
    for (const patch of patches[group * 2 + s]) {
      const a = p1.x + side * p1.w * (patch.from + inset), b = p1.x + side * p1.w * (patch.to - inset);
      const x0 = Math.max(0, Math.min(a, b)), x1 = Math.min(width, Math.max(a, b));
      if (x1 <= x0) continue;
      g.fillStyle(shadeColor(ground, patch.shade), 1).fillRect(Math.round(x0), p2.y, Math.round(x1 - x0), h);
    }
  }
}

/** The grass itself, drawn after the segment's road so it can stand in front of farther ground. */
export function drawGrass(g: Phaser.GameObjects.Graphics, seg: RoadSegment, pal: RoadPalette, n: number, lod: number, width: number, maxY: number): void {
  if (seg.cover !== 'grass' || n > FAR / lod) return;
  const p1 = seg.p1.screen, p2 = seg.p2.screen;
  if (p2.y > maxY) return; // below the dashboard
  const base = pal.grass[seg.band];
  const dark = lerpColor(shadeColor(base, 0.66), pal.fog, seg.fog);
  const body = lerpColor(shadeColor(base, 0.88), pal.fog, seg.fog);
  const tip = lerpColor(shadeColor(base, 1.2), pal.fog, seg.fog);
  const simple = n >= MID / lod;
  const pattern = seg.index % PATTERNS;
  for (let s = 0; s < 2; s++) {
    if (s === 0 && pal.groundLeft) continue; // sea
    const side = s === 0 ? -1 : 1;
    // Shadow where the grass stands up beside the flat shoulder.
    const e1 = p1.x + side * p1.w * COVER_EDGE, e2 = p2.x + side * p2.w * COVER_EDGE;
    if ((e1 > 0 && e1 < width) || (e2 > 0 && e2 < width)) {
      const o1 = side * Math.max(1, p1.w * 0.035), o2 = side * Math.max(1, p2.w * 0.035);
      g.fillStyle(dark, 1);
      g.fillTriangle(e1, p1.y, e1 + o1, p1.y, e2 + o2, p2.y);
      g.fillTriangle(e1, p1.y, e2 + o2, p2.y, e2, p2.y);
    }
    for (const u of tufts[pattern * 2 + s]) {
      const grow = Math.min(1, (u.range / lod - n) / GROW);
      if (grow <= 0) continue;
      const w = p1.w + (p2.w - p1.w) * u.t;
      const x = p1.x + (p2.x - p1.x) * u.t + side * w * u.lat;
      const h = w * BLADE * u.size * grow;
      if (x < -h || x > width + h) continue;
      const y = p1.y + (p2.y - p1.y) * u.t;
      const half = h * 0.24;
      const lean = h * u.lean;
      if (simple) {
        g.fillStyle(u.size > 1 ? tip : dark, 1).fillTriangle(x - half * 1.3, y, x + half * 1.3, y, x + lean, y - h);
        continue;
      }
      // Two darker blades splayed behind a pale one.
      g.fillStyle(dark, 1).fillTriangle(x - half * 1.5, y, x + half * 0.4, y, x - half * 2.2 + lean, y - h * 0.8);
      g.fillStyle(body, 1).fillTriangle(x - half * 0.4, y, x + half * 1.5, y, x + half * 2.2 + lean, y - h * 0.85);
      g.fillStyle(tip, 1).fillTriangle(x - half * 0.6, y, x + half * 0.6, y, x + lean, y - h);
    }
  }
}

// ---- Desert floor and beach ----

/** Colours as seen in daylight; `ground` is the daylight ground they are lit relative to. */
const SAND_LOOK = {
  desert: { ground: 0xd8a860, stones: [0x9c5a38, 0xb87848, 0x7c4a34], blade: 0xc09a48, bladeDark: 0x7c6230 },
  beach: { ground: 0xe6d2a0, stones: [0xfaf2e2, 0xa8a49c, 0xe8b8a0], blade: 0xa4b064, bladeDark: 0x64804c },
} as const;

interface Bit { kind: number; range: number; t: number; lat: number; size: number; pick: number }
const bits: Bit[][] = Array.from({ length: PATTERNS * 2 }, () =>
  Array.from({ length: 11 }, (_, i) => ({
    kind: rng.next(),
    range: i < 5 ? FAR : i < 8 ? MID : NEAR,
    t: rng.next(),
    lat: i < 3 ? COVER_EDGE + rng.next() * 0.55 : COVER_EDGE + Math.pow(rng.next(), 1.3) * (COVER_REACH - COVER_EDGE),
    size: 0.5 + rng.next(),
    pick: rng.int(3),
  })).sort((a, b) => b.t - a.t),
);
/** Where the sea starts on the left of a coastal road (road half-widths). */
export const SHORE = 2.2;

const sum = (c: number): number => ((c >> 16) & 255) + ((c >> 8) & 255) + (c & 255);

/** Stones, dry tufts and wind ripples in the desert; shells, pebbles, dune grass and ripples on the beach. */
export function drawSandDetail(g: Phaser.GameObjects.Graphics, seg: RoadSegment, pal: RoadPalette, n: number, lod: number, width: number, maxY: number): void {
  if ((seg.cover !== 'desert' && seg.cover !== 'beach') || n > FAR / lod) return;
  const p1 = seg.p1.screen, p2 = seg.p2.screen;
  if (p2.y > maxY) return;
  const look = SAND_LOOK[seg.cover];
  const ground = pal.grass[seg.band];
  const light = Math.min(1, sum(ground) / sum(look.ground));
  const lit = (c: number, f = 1): number => lerpColor(shadeColor(c, light * f), pal.fog, seg.fog);
  const ripDark = lerpColor(shadeColor(ground, 0.87), pal.fog, seg.fog);
  const ripLight = lerpColor(shadeColor(ground, 1.07), pal.fog, seg.fog);
  const pattern = seg.index % PATTERNS;
  for (let s = 0; s < 2; s++) {
    const side = s === 0 ? -1 : 1;
    const sea = s === 0 && !!pal.groundLeft;
    for (const u of bits[pattern * 2 + s]) {
      const grow = Math.min(1, (u.range / lod - n) / GROW);
      if (grow <= 0 || (sea && u.lat > SHORE - 0.12)) continue;
      const w = p1.w + (p2.w - p1.w) * u.t;
      const x = p1.x + (p2.x - p1.x) * u.t + side * w * u.lat;
      if (x < -w * 0.5 || x > width + w * 0.5) continue;
      const y = p1.y + (p2.y - p1.y) * u.t;
      if (u.kind < 0.42) {
        // Stone or shell: a shadow, a body and a lit face.
        const r = w * 0.03 * u.size * grow, h = r * 1.1;
        const c = look.stones[u.pick];
        g.fillStyle(ripDark, 1).fillRect(x - r * 0.9, y - 1, r * 2.7, Math.max(1, r * 0.35));
        g.fillStyle(lit(c, 0.72), 1);
        g.fillTriangle(x - r, y, x + r, y, x + r * 0.55, y - h);
        g.fillTriangle(x - r, y, x + r * 0.55, y - h, x - r * 0.5, y - h * 0.85);
        g.fillStyle(lit(c), 1).fillTriangle(x - r * 0.9, y - h * 0.2, x + r * 0.4, y - h * 0.95, x - r * 0.45, y - h * 0.85);
      } else if (u.kind < 0.74 && !sea) {
        const h = w * 0.062 * u.size * grow, half = h * 0.12;
        g.fillStyle(lit(look.bladeDark), 1);
        g.fillTriangle(x - half, y, x + half, y, x - h * 0.6, y - h * 0.7);
        g.fillTriangle(x - half, y, x + half, y, x + h * 0.55, y - h * 0.75);
        g.fillStyle(lit(look.blade), 1);
        g.fillTriangle(x - half, y, x + half, y, x - h * 0.22, y - h);
        g.fillTriangle(x - half, y, x + half, y, x + h * 0.25, y - h * 0.95);
      } else if (u.kind > 0.8 && !sea && u.lat > COVER_EDGE + 0.5) {
        // Wind ripples: short staggered dashes, dark in the hollow and pale on the crest.
        const len = w * 0.17 * u.size * grow, th = Math.max(1, Math.round(w * 0.006));
        for (let i = 0; i < 3; i++) {
          const rx = x + (i === 1 ? 0.7 : i * 0.1) * len, ry = y - i * th * 4;
          g.fillStyle(ripDark, 1).fillRect(rx - len / 2, ry, len, th);
          g.fillStyle(ripLight, 1).fillRect(rx - len / 2, ry - th, len * 0.8, th);
        }
      }
    }
  }
}

/** The shore on the left of a coastal road: damp sand, foam that washes in and out, and wave crests out at sea. */
export function drawShore(g: Phaser.GameObjects.Graphics, seg: RoadSegment, pal: RoadPalette, n: number, time: number): void {
  if (seg.cover !== 'beach' || !pal.groundLeft || n > 200) return;
  const p1 = seg.p1.screen, p2 = seg.p2.screen;
  const band = (from1: number, to1: number, from2: number, to2: number, c: number): void => {
    const a1 = p1.x - p1.w * from1, b1 = p1.x - p1.w * to1, a2 = p2.x - p2.w * from2, b2 = p2.x - p2.w * to2;
    if (Math.max(a1, a2) < 0) return;
    g.fillStyle(lerpColor(c, pal.fog, seg.fog), 1);
    g.fillTriangle(a1, p1.y, a2, p2.y, b2, p2.y);
    g.fillTriangle(a1, p1.y, b2, p2.y, b1, p1.y);
  };
  const edge = (i: number): number => SHORE + Math.sin(i * 0.31 + time * 0.9) * 0.07 + Math.sin(i * 0.11 - time * 0.6) * 0.06;
  const e1 = edge(seg.index), e2 = edge(seg.index + 1);
  const sea = pal.groundLeft[seg.band];
  band(SHORE - 0.2, e1, SHORE - 0.2, e2, shadeColor(pal.grass[seg.band], 0.8));
  band(e1, e1 + 0.55, e2, e2 + 0.55, lerpColor(sea, 0x9ff0e0, 0.28)); // shallows
  const white = lerpColor(sea, 0xffffff, 0.8);
  band(e1, e1 + 0.07, e2, e2 + 0.07, white);
  band(e1 + 0.3, e1 + 0.335, e2 + 0.3, e2 + 0.335, lerpColor(sea, 0xffffff, 0.45));
  // Crests come and go.
  const h = (seg.index * 73) % 97;
  const lift = Math.sin(time * 1.3 + h);
  if (h % 3 === 0 && lift > 0) {
    const x = p1.x - p1.w * (3 + (h % 13) * 0.75);
    const len = p1.w * 0.45 * lift;
    if (x > 0) g.fillStyle(lerpColor(lerpColor(sea, 0xffffff, 0.5 * lift), pal.fog, seg.fog), 1).fillRect(Math.max(0, x - len), p1.y - 1, Math.min(len, x), Math.max(1, Math.round(p1.w * 0.006)));
  }
}

// ---- Neon City ----

/** Segments between the grid's cross lines, and the spacing of the lines along the road (road half-widths). */
const GRID_STEP = 8;
const GRID_LANE = 1.1;
const GRID_LINES = 12;

/** A glowing grid over the ground, with some of its tiles lit. */
export function drawGrid(g: Phaser.GameObjects.Graphics, seg: RoadSegment, pal: RoadPalette, n: number, lod: number, width: number): void {
  if (seg.cover !== 'grid' || n > 220 / lod) return;
  const p1 = seg.p1.screen, p2 = seg.p2.screen;
  const ground = pal.grass[seg.band];
  const glow = (c: number, a: number): number => lerpColor(lerpColor(ground, c, a), pal.fog, Math.min(1, seg.fog + n / 700));
  const row = Math.floor(seg.index / GRID_STEP);
  const h = Math.max(1, p1.y - p2.y);
  for (let s = 0; s < 2; s++) {
    const side = s === 0 ? -1 : 1;
    const color = pal.rumble[s]; // a different colour each side
    for (let i = 0; i < GRID_LINES; i++) {
      const lat = COVER_EDGE + i * GRID_LANE;
      const x1 = p1.x + side * p1.w * lat, x2 = p2.x + side * p2.w * lat;
      // A lit tile between this line and the next.
      const r = (row * 31 + i * 17 + s * 7) % 19;
      if (r < 3) {
        const o = x1 + side * p1.w * GRID_LANE;
        const a = Math.max(0, Math.min(x1, o)), b = Math.min(width, Math.max(x1, o));
        if (b > a) g.fillStyle(glow(color, r === 0 ? 0.36 : 0.18), 1).fillRect(a, p2.y, b - a, h);
      }
      if ((x1 < -20 && x2 < -20) || (x1 > width + 20 && x2 > width + 20)) continue;
      const t1 = Math.max(0.7, p1.w * 0.012), t2 = Math.max(0.7, p2.w * 0.012);
      g.fillStyle(glow(color, i === 0 ? 0.95 : 0.72), 1);
      g.fillTriangle(x1 - t1, p1.y, x2 - t2, p2.y, x2 + t2, p2.y);
      g.fillTriangle(x1 - t1, p1.y, x2 + t2, p2.y, x1 + t1, p1.y);
    }
    if (seg.index % GRID_STEP === 0) {
      const edge = p1.x + side * p1.w * COVER_EDGE;
      const a = side < 0 ? 0 : Math.max(0, edge), b = side < 0 ? Math.min(width, edge) : width;
      const th = Math.max(1, Math.round(p1.w * 0.006));
      if (b > a) g.fillStyle(glow(color, 0.72), 1).fillRect(a, p1.y - th, b - a, th);
    }
  }
}
