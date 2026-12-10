import { RoadConfig, RoadSegment } from '../RoadTypes';
import { TrackBuilder } from '../TrackBuilder';
import { Rng } from '../../traffic/Rng';
import { randomRoad } from '../RandomRoad';
import { Environment, SceneryArt } from './EnvironmentTypes';
import { placeScenery } from './SceneryPlacer';
import { TRANSITION_SEGMENTS, World } from './WorldBuilder';

/**
 * The endless free-drive road. The world is a loop of AREA_SLOTS areas, each AREA_SEGMENTS long (about 2.3 miles),
 * one environment each. Once the player is halfway through an area, the area after it (one they last drove two
 * areas ago, far out of sight) is rebuilt as a brand-new road in a new environment. So the road never repeats,
 * the next area is always waiting, and nothing changes anywhere the player can see.
 *
 * Every area starts and ends level at height 0 (the random road eases back down), so any area joins any other.
 */
export const AREA_SEGMENTS = 3000;
export const AREA_SLOTS = 3;

/** Builds one area: exactly AREA_SEGMENTS segments of new road with its scenery, starting and ending at height 0. */
export function buildArea(cfg: RoadConfig, env: Environment, art: Record<string, SceneryArt>, seed: number): RoadSegment[] {
  const b = new TrackBuilder(cfg);
  randomRoad(b, env.road, new Rng(seed), AREA_SEGMENTS - 700);
  if (b.segments.length > AREA_SEGMENTS) b.segments.length = AREA_SEGMENTS; // never happens in practice (tested), but stay exact
  const pad = AREA_SEGMENTS - b.segments.length;
  if (pad > 0) b.addSection(pad, 0, 0, 0); // level straight to fill the area exactly
  b.segments[b.segments.length - 1].p2.world.y = 0;
  if (env.railSide) b.restrictBarriers(0, env.railSide);
  for (const s of b.segments) {
    s.fence = env.fence;
    s.cover = env.cover;
  }
  // An empty second zone makes the scenery thin out towards both ends of the area, where it meets the next one.
  placeScenery(b.segments, [{ env, start: 0, end: AREA_SEGMENTS }, { env, start: AREA_SEGMENTS, end: AREA_SEGMENTS }], art, cfg, { seed, transition: TRANSITION_SEGMENTS });
  return b.segments;
}

/** Puts a freshly built area into slot `slot` of the world (renumbering its segments to fit). */
export function setArea(world: World, cfg: RoadConfig, slot: number, env: Environment, segs: RoadSegment[]): void {
  const base = slot * AREA_SEGMENTS;
  segs.forEach((s, i) => {
    const n = base + i;
    s.index = n;
    s.p1.world.z = n * cfg.segmentLength;
    s.p2.world.z = (n + 1) * cfg.segmentLength;
    s.band = Math.floor(n / cfg.rumbleLength) % 2 === 0 ? 0 : 1;
    s.zone = slot;
    world.segments[n] = s;
  });
  world.zones[slot] = { env, start: base, end: base + AREA_SEGMENTS };
}

/** A new endless world: `envs[i]` in slot i (the player starts at the beginning of slot 0). */
export function buildEndless(cfg: RoadConfig, envs: Environment[], art: Record<string, SceneryArt>, seed: number): World {
  const world: World = { segments: new Array(AREA_SEGMENTS * AREA_SLOTS), zones: [], trackLength: AREA_SEGMENTS * AREA_SLOTS * cfg.segmentLength };
  for (let slot = 0; slot < AREA_SLOTS; slot++) setArea(world, cfg, slot, envs[slot % envs.length], buildArea(cfg, envs[slot % envs.length], art, seed + slot * 7919));
  return world;
}

/** Which area slot a segment is in, and how far into it (0..1). */
export function areaAt(index: number): { slot: number; t: number } {
  const slot = Math.floor(index / AREA_SEGMENTS) % AREA_SLOTS;
  return { slot, t: (index - slot * AREA_SEGMENTS) / AREA_SEGMENTS };
}

/** Picks the next environment: any of `pool` except the current one (when there is a choice). */
export function nextEnv(pool: Environment[], current: Environment, rand: () => number = Math.random): Environment {
  const choices = pool.length > 1 ? pool.filter((e) => e.id !== current.id) : pool;
  return choices[Math.floor(rand() * choices.length)];
}

/** How hard free drive is in area number `stage` (0 = the first area): traffic level and police level. */
export function endlessDifficulty(stage: number): { traffic: 'easy' | 'normal' | 'hard' | 'extreme'; police: number } {
  const traffic = stage < 1 ? 'easy' : stage < 3 ? 'normal' : stage < 6 ? 'hard' : 'extreme';
  const police = stage < 2 ? 1 : stage < 4 ? 2 : stage < 7 ? 3 : 4;
  return { traffic, police };
}

/** Side-gig pay grows the farther you get: +20% per area, up to triple. */
export const gigPayFactor = (stage: number): number => Math.min(3, 1 + 0.2 * stage);
