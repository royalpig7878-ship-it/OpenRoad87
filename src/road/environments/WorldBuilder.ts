import { lerpColor, lerpPalette, paletteForTime, tintPalette } from '../RoadPalettes';
import { RoadConfig, RoadPalette, RoadSegment } from '../RoadTypes';
import { TrackBuilder } from '../TrackBuilder';
import { Rng } from '../../traffic/Rng';
import { randomRoad } from '../RandomRoad';
import { Environment, SceneryArt, TimeOfDay, Zone } from './EnvironmentTypes';
import { placeScenery } from './SceneryPlacer';

/** Segments on each side of a zone boundary over which colours/backdrop/scenery blend. */
export const TRANSITION_SEGMENTS = 60;

/** Length of a road before it comes round again (about 11 km: longer than any race), and of each part of the journey. */
export const ROAD_SEGMENTS = 9000;
export const JOURNEY_SEGMENTS = 1400;

export interface World {
  segments: RoadSegment[];
  zones: Zone[];
  trackLength: number;
}

/**
 * Builds the road for one or more environments chained end to end (each zone is a made-up road in that
 * environment's style; the same seed gives the same road), then places scenery for every zone. Palettes are applied separately so the time of day can change.
 */
export function buildWorld(cfg: RoadConfig, envs: Environment[], art: Record<string, SceneryArt>, seed = 87, length = envs.length > 1 ? JOURNEY_SEGMENTS : ROAD_SEGMENTS): World {
  const rng = new Rng(seed);
  const builder = new TrackBuilder(cfg);
  const zones: Zone[] = [];
  for (const env of envs) {
    const start = builder.segments.length;
    randomRoad(builder, env.road, rng, length);
    if (env.railSide) builder.restrictBarriers(start, env.railSide);
    zones.push({ env, start, end: builder.segments.length });
  }
  zones.forEach((z, zi) => {
    for (let i = z.start; i < z.end; i++) {
      builder.segments[i].zone = zi;
      builder.segments[i].fence = z.env.fence;
      builder.segments[i].cover = z.env.cover;
    }
  });
  placeScenery(builder.segments, zones, art, cfg, { seed, transition: TRANSITION_SEGMENTS });
  return { segments: builder.segments, zones, trackLength: builder.trackLength };
}

/** Which zone a segment is in and, near a boundary, which neighbour it is blending with (t in 0..0.5). */
export function blendAt(world: World, index: number): { zone: number; neighbour: number; t: number } {
  const { zones } = world;
  const zi = world.segments[index].zone;
  const z = zones[zi];
  const n = zones.length;
  if (n === 1) return { zone: zi, neighbour: zi, t: 0 };
  const T = TRANSITION_SEGMENTS;
  const dStart = index - z.start;
  const dEnd = z.end - 1 - index;
  if (dStart < T) return { zone: zi, neighbour: (zi - 1 + n) % n, t: 0.5 * (1 - dStart / T) };
  if (dEnd < T) return { zone: zi, neighbour: (zi + 1) % n, t: 0.5 * (1 - dEnd / T) };
  return { zone: zi, neighbour: zi, t: 0 };
}

/**
 * Assigns every segment its palette for the given time of day: the zone's own colours, blended with the
 * neighbouring zone's across boundaries. `timeFor` lets a zone keep its own time (e.g. the night expressway).
 */
export function applyPalettes(world: World, timeFor: (env: Environment) => TimeOfDay, gloom = 0): void {
  const base = new Map<number, RoadPalette>();
  const paletteOf = (zi: number) => {
    let p = base.get(zi);
    if (!p) {
      const env = world.zones[zi].env;
      const time = timeFor(env);
      p = env.fixedLook ? env.palette : paletteForTime(env.palette, time);
      // Overcast: daylight colours go grey (Neon City and the night only dim a little; they are dark already).
      if (gloom > 0 && time !== 'storm') {
        const dark = env.fixedLook || time === 'night';
        p = tintPalette(p, dark ? 0x080a14 : 0x3a4048, (dark ? 0.2 : 0.42) * gloom, dark ? p.fog : lerpColor(p.fog, 0x6a7078, gloom));
      }
      base.set(zi, p);
    }
    return p;
  };
  if (world.zones.length === 1) {
    const p = paletteOf(0);
    for (const seg of world.segments) seg.palette = p;
    return;
  }
  const cache = new Map<string, RoadPalette>();
  world.segments.forEach((seg, i) => {
    const { zone, neighbour, t } = blendAt(world, i);
    const q = Math.round(t * 20); // quantise so segments share palette objects
    if (neighbour === zone || q === 0) {
      seg.palette = paletteOf(zone);
      return;
    }
    const key = `${zone}:${neighbour}:${q}`;
    let p = cache.get(key);
    if (!p) {
      p = lerpPalette(paletteOf(zone), paletteOf(neighbour), q / 20);
      cache.set(key, p);
    }
    seg.palette = p;
  });
}
