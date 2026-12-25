import { RoadConfig, RoadSegment } from './RoadTypes';
import { SceneryArt, SceneryItem } from './environments/EnvironmentTypes';
import { isOverpass } from './Overpass';
import { UNITS_PER_METRE } from '../traffic/TrafficData';

/**
 * Crashing into things beside the road. Each solid kind of object has a share of its picture's width that you can
 * hit: a tree only at its trunk, a rock across most of it, a sign at its post, a building across all of it.
 * Grass, flowers, crops, ferns and bushes are soft: you drive through them. Pure TypeScript (no Phaser).
 */
const SOLID: [RegExp, number][] = [
  // Trees: the trunk.
  [/^(scenery_pine_tree|desert_joshua_tree)$/, 0.18],
  [/^scenery_pine_tree_small$/, 0.2],
  [/^forest_pine_cluster$/, 0.45],
  [/^forest_deciduous_tree$/, 0.15],
  [/^(coastal_palm_tree|synth_palm)$/, 0.1],
  // Rocks, cliffs, logs, stumps, hay.
  [/^(scenery_rock_large|desert_rock|coastal_beach_rocks)$/, 0.8],
  [/^(scenery_rock_small|desert_rock_small)$/, 0.7],
  [/^coastal_cliff$/, 0.9],
  [/^(scenery_log|country_haybale)$/, 0.85],
  [/^forest_stump$/, 0.8],
  [/^desert_cactus_large$/, 0.3],
  [/^desert_cactus_small$/, 0.5],
  [/^synth_crystals$/, 0.6],
  // Poles, posts and signs.
  [/^(country_telephone_pole|road_lamppost)$/, 0.12],
  [/^synth_pylon_/, 0.15],
  [/^country_windmill$/, 0.15],
  [/^country_mailbox$/, 0.3],
  [/^coastal_beach_umbrella$/, 0.06],
  [/^(sign_|scenery_road_sign|coastal_road_sign|event_sign_)/, 0.15],
  [/_billboard$/, 0.7],
  // Buildings.
  [/^(country_barn|country_farmhouse|desert_gas_station|night_building|night_warehouse|road_toll_booth|event_bldg_[a-z]+)$/, 0.95],
  [/^synth_tower_/, 0.6],
  [/^coastal_lighthouse$/, 0.5],
];

/** Half the width of the player's car, in road half-widths (about 0.9 m). */
export const CAR_HALF_WIDTH = 0.17;
/** How far off the road the car can go (DrivingModel stops it here). */
export const WORLD_EDGE = 3;
/** Segments ahead of the camera that the car's body covers. */
const CAR_SEGMENTS = 3;

/** Share of the object's picture you can hit (0 = soft, drive through it). */
export function solidShare(texture: string): number {
  if (isOverpass(texture)) return 0;
  for (const [re, share] of SOLID) if (re.test(texture)) return share;
  return 0;
}

/** Half the hittable width of an object, in road half-widths (the units of `item.x` and the car's playerX). */
export function solidHalfWidth(item: SceneryItem, art: Record<string, SceneryArt>, cfg: RoadConfig): number {
  const share = solidShare(item.texture);
  const a = art[item.texture];
  if (!share || !a || !a.pxPerMetre) return 0;
  const widthM = (a.w / a.pxPerMetre) * item.scale * share;
  const roadHalfM = cfg.roadWidth / UNITS_PER_METRE;
  return widthM / 2 / roadHalfM;
}

export interface SceneryHit {
  item: SceneryItem;
  /** Where the car ends up: just clear of the object, on the side it came from. */
  pushX: number;
  /** Which way the car is pushed: -1 left, 1 right. */
  side: -1 | 1;
}

/** The solid object the car is touching on the segments it covers (starting at `index`), if any. */
export function sceneryHit(segments: RoadSegment[], index: number, playerX: number, art: Record<string, SceneryArt>, cfg: RoadConfig): SceneryHit | null {
  // Nothing stands on the road itself; skip the work while you are on it.
  if (Math.abs(playerX) < 1.2) return null;
  const n = segments.length;
  for (let k = 0; k < CAR_SEGMENTS; k++) {
    for (const item of segments[(index + k) % n].scenery) {
      if (Math.sign(item.x) !== Math.sign(playerX)) continue;
      const half = solidHalfWidth(item, art, cfg);
      if (!half) continue;
      const gap = Math.abs(playerX - item.x) - half - CAR_HALF_WIDTH;
      if (gap >= 0) continue;
      // Shove the car toward the road, unless it is clearly on the far side of the object and there is room out there
      // (the car can go no further out than WORLD_EDGE, and being shoved past it would pin it against the object).
      const roadSide = -Math.sign(item.x) as -1 | 1;
      const clear = half + CAR_HALF_WIDTH + 0.02;
      const outward = item.x - roadSide * clear;
      const farSide = Math.abs(playerX) > Math.abs(item.x) + half * 0.5 && Math.abs(outward) <= WORLD_EDGE;
      const side: -1 | 1 = farSide ? (-roadSide as -1 | 1) : roadSide;
      return { item, side, pushX: item.x + side * clear };
    }
  }
  return null;
}
