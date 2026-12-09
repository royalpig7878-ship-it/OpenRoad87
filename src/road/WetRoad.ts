import type Phaser from 'phaser';
import { Rng } from '../traffic/Rng';
import { lerpColor } from './RoadPalettes';
import { RoadPalette, RoadSegment } from './RoadTypes';
import { shadeColor } from './GroundCover';

/** Puddles are laid out in stretches of this many segments (about 6 m); some stretches have none. */
const STRETCH = 12;
const rng = new Rng(8719);
const puddles = Array.from({ length: 96 }, () => ({ there: rng.next() < 0.5, lat: rng.range(-0.8, 0.8), half: rng.range(0.07, 0.17) }));

/** Furthest segment with puddles and streaks; beyond it only the sheen shows. */
const REACH = 110;

/** The colour the wet road mirrors: the sky at the horizon, a little brighter. */
export const sheenColor = (pal: RoadPalette): number => lerpColor(pal.fog, 0xffffff, 0.22);

/** A paved colour when wet: darker close up, and shiny with reflected sky further off. */
export function wetColor(c: number, sheen: number, wet: number, n: number): number {
  return wet <= 0 ? c : lerpColor(shadeColor(c, 1 - 0.34 * wet), sheen, wet * (0.03 + 0.27 * Math.min(1, n / 75)));
}

/** Shiny wheel tracks, puddles and raindrop flecks on one segment of road (drawn under the painted lines). */
export function drawWetRoad(g: Phaser.GameObjects.Graphics, seg: RoadSegment, pal: RoadPalette, n: number, wet: number, rain: number, time: number, lanes: number): void {
  if (wet < 0.04 || n > REACH) return;
  const p1 = seg.p1.screen, p2 = seg.p2.screen;
  const fade = Math.min(1, (REACH - n) / 30) * wet;
  const neon = seg.cover === 'grid';
  const sheen = sheenColor(pal);
  const strip = (lat1: number, lat2: number, half1: number, half2: number): void => {
    const a1 = p1.x + p1.w * (lat1 - half1), b1 = p1.x + p1.w * (lat1 + half1);
    const a2 = p2.x + p2.w * (lat2 - half2), b2 = p2.x + p2.w * (lat2 + half2);
    g.fillTriangle(a1, p1.y, a2, p2.y, b2, p2.y);
    g.fillTriangle(a1, p1.y, b2, p2.y, b1, p1.y);
  };

  // Wheel tracks. Neon signs reflect as pink and blue streaks.
  for (let lane = 0; lane < lanes; lane++) {
    const c = -1 + ((lane + 0.5) * 2) / lanes;
    g.fillStyle(neon ? lerpColor(sheen, pal.rumble[lane & 1], 0.6) : sheen, (neon ? 0.2 : 0.12) * fade);
    strip(c - 0.14, c - 0.14, 0.05, 0.05);
    strip(c + 0.14, c + 0.14, 0.05, 0.05);
  }

  const stretch = Math.floor(seg.index / STRETCH);
  const p = puddles[stretch % puddles.length];
  if (p.there) {
    // Pointed at both ends, widest in the middle.
    const k = seg.index % STRETCH;
    const w1 = Math.sin((Math.PI * k) / STRETCH), w2 = Math.sin((Math.PI * (k + 1)) / STRETCH);
    const grow = p.half * Math.min(1, wet * 1.3);
    const mirror = neon ? lerpColor(sheen, pal.rumble[stretch & 1], 0.5) : lerpColor(sheen, 0x5c7c9c, 0.45);
    g.fillStyle(0x0c1018, 0.22 * fade); // dark rim
    strip(p.lat, p.lat, grow * 1.18 * w1, grow * 1.18 * w2);
    g.fillStyle(mirror, 0.3 * fade);
    strip(p.lat, p.lat, grow * w1, grow * w2);
    g.fillStyle(0xffffff, 0.1 * fade); // a glint along one side
    strip(p.lat - grow * 0.55 * w1, p.lat - grow * 0.55 * w2, grow * 0.16 * w1, grow * 0.16 * w2);
  }

  // Raindrops hitting the road.
  if (rain > 0.05 && n < 50) {
    const r = (seg.index * 37 + Math.floor(time * 9) * 53) % 101;
    if (r < 55 * rain) {
      const s = Math.max(2, Math.round(p1.w * 0.008));
      g.fillStyle(0xffffff, 0.4 * rain).fillRect(Math.round(p1.x + p1.w * (((r * 17) % 101) / 50.5 - 1) * 0.95), p1.y - 1, s, Math.max(1, s >> 1));
    }
  }
}
