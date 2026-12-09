import { Rng } from '../traffic/Rng';
import { Curve, TrackBuilder } from './TrackBuilder';

/** The character of a road: what it is made of. The layout itself is made up fresh for every drive. */
export interface RoadStyle {
  /** How often each kind of section turns up (relative). */
  mix: { straight: number; bend: number; esses: number; hill: number; slope: number };
  /** Bend strengths to pick from (repeat one to make it more common). */
  bends: number[];
  /** Section lengths in segments. */
  bendLength: [number, number];
  straightLength: [number, number];
  /** Rolling hills: height (in segment lengths) and length. */
  hillHeight: [number, number];
  hillLength: [number, number];
  /** Long climbs and descents: height change. */
  climb: [number, number];
  /** Guard rails on the bends. */
  rails: boolean;
}

type Kind = keyof RoadStyle['mix'];
/** The road never strays further than this above or below its start (segment lengths). */
const MAX_HEIGHT = 24;
/** Segments of climb for each segment length of height, so no hill is a wall. */
const CLIMB_RUN = 8;

/** Adds about `length` segments of made-up road in this style, starting with a short straight and ending at height 0. */
export function randomRoad(t: TrackBuilder, style: RoadStyle, rng: Rng, length: number): void {
  const from = t.segments.length;
  const between = (r: [number, number]): number => Math.round(r[0] + rng.next() * (r[1] - r[0]));
  const strength = (): number => style.bends[rng.int(style.bends.length)];
  const kinds = Object.keys(style.mix) as Kind[];
  let last: Kind = 'straight';
  let dir = rng.next() < 0.5 ? -1 : 1;
  let hairpin = false;

  t.straight(8 + rng.int(8));
  while (t.segments.length - from < length - 260) {
    // Bends may follow bends; nothing else comes twice running.
    const options = kinds.filter((k) => style.mix[k] > 0 && (k === 'bend' || k !== last));
    let roll = rng.next() * options.reduce((n, k) => n + style.mix[k], 0);
    const kind = options.find((k) => (roll -= style.mix[k]) < 0) ?? 'bend';
    last = kind;
    if (kind === 'straight') t.straight(Math.max(4, Math.round(between(style.straightLength) / 3)));
    else if (kind === 'hill') t.hill(between(style.hillLength), between(style.hillHeight));
    else if (kind === 'slope') {
      let rise = between(style.climb) * (rng.next() < 0.5 ? -1 : 1);
      if (Math.abs(t.height + rise) > MAX_HEIGHT) rise = -rise;
      t.slope(Math.max(70, Math.abs(rise) * CLIMB_RUN), rise, rng.next() < 0.4 ? dir * Curve.Easy : 0, style.rails);
    } else {
      dir = rng.next() < 0.65 ? -dir : dir;
      let c = strength();
      if (c >= Curve.Hairpin && hairpin) c = Curve.Medium; // never two hairpins running
      hairpin = c >= Curve.Hairpin;
      const bend = between(style.bendLength);
      t.curve(hairpin ? Math.min(bend, 42) : bend, dir * c, 0, style.rails);
      if (kind === 'esses') {
        for (let n = 1 + rng.int(2); n > 0; n--) {
          dir = -dir;
          t.curve(Math.round(between(style.bendLength) * 0.8), dir * Math.min(strength(), Curve.Hard), 0, style.rails);
        }
      }
    }
  }
  t.close(Math.max(40, Math.round(Math.abs(t.height) * CLIMB_RUN)));
}
