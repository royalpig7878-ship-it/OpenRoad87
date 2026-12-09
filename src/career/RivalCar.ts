import { TRAFFIC_TYPES, UNITS_PER_METRE } from '../traffic/TrafficData';
import { TrafficCar, TrafficHit } from '../traffic/TrafficManager';
import { UNITS_PER_METRE_DRIVEN } from '../arcade/ArcadeSession';
import { RivalDef } from './Rivals';

const SPORTS = TRAFFIC_TYPES.find((t) => t.id === 'sports_car')!;
/** They line up this far ahead of you on the grid, in the next lane. */
export const GRID_LEAD_M = 10;
/** Easing off when well ahead keeps the race close. */
const EASE = 0.12;
const CAR_HALF = (4.4 * UNITS_PER_METRE) / 2;
/** How far ahead (world units) they look for traffic. */
const LOOK = 7000;

export interface RivalFrame {
  running: boolean;
  /** Player: metres driven in the race, lane position, speed and place on the track. */
  playerM: number;
  playerX: number;
  playerKph: number;
  playerPosition: number;
  trackLength: number;
  traffic: TrafficCar[];
}

/**
 * A rival in a race: drives to the same finish, weaves through traffic and stays in touch with the player (pushes
 * harder when behind, eases off when far ahead). Pure logic; the scene draws `car` like any other car.
 */
export class RivalCar {
  distanceM = GRID_LEAD_M;
  readonly car: TrafficCar;
  private mps = 0;
  private think = 0;
  private hitCooldown = 0;
  private started = false;

  constructor(readonly def: RivalDef, private lanes: number) {
    const x = this.laneX(lanes - 1);
    this.car = { id: 90001, active: true, type: { ...SPORTS, id: `rival_${def.id}`, name: def.name, texture: `rival_${def.id}_back`, mirrorColor: def.color }, z: 0, x, targetX: x, speedKph: 0, cruiseKph: 0, prevRel: 0, hitCooldown: 0, laneCooldown: 0, passed: false };
  }

  private laneX(i: number): number {
    return -1 + (2 * i + 1) / this.lanes;
  }

  /** Signed distance ahead of the rival (world units), wrapping round the track. */
  private ahead(z: number, trackLength: number): number {
    const d = (((z - this.car.z) % trackLength) + trackLength) % trackLength;
    return d > trackLength / 2 ? d - trackLength : d;
  }

  /** The nearest thing ahead in a lane: the gap between bumpers and its speed; and whether the lane is occupied alongside. */
  private lane(x: number, f: RivalFrame): { gap: number; mps: number; beside: boolean } {
    let gap = LOOK, mps = 999, beside = false;
    const see = (z: number, ox: number, kph: number, half: number): void => {
      if (Math.abs(ox - x) > 0.42) return;
      const d = this.ahead(z, f.trackLength);
      const touch = CAR_HALF + half;
      if (Math.abs(d) < touch + 350) beside = true;
      if (d > 0 && d - touch < gap) { gap = d - touch; mps = kph / 3.6; }
    };
    for (const c of f.traffic) if (c.active) see(c.z, c.x, c.speedKph, (c.type.lengthM * UNITS_PER_METRE) / 2);
    see(f.playerPosition, f.playerX, f.playerKph, CAR_HALF);
    return { gap, mps, beside };
  }

  /** Advances one frame. Returns a collision when the player has run into the car. */
  update(dt: number, f: RivalFrame): TrafficHit | null {
    const c = this.car;
    if (!f.running && this.started) {
      // The race is over: roll on down the road.
      this.mps = Math.max(12, this.mps - 4 * dt);
      c.z = (c.z + this.mps * UNITS_PER_METRE_DRIVEN * dt) % f.trackLength;
      c.speedKph = this.mps * 3.6;
      return null;
    }
    this.started = f.running;
    c.z = (((f.playerPosition + (this.distanceM - f.playerM) * UNITS_PER_METRE_DRIVEN) % f.trackLength) + f.trackLength) % f.trackLength;
    this.hitCooldown = Math.max(0, this.hitCooldown - dt);
    if (!f.running) {
      this.mps = 0;
      c.speedKph = 0;
      return null;
    }

    // Race pace.
    const lead = this.distanceM - f.playerM;
    const band = lead > 0 ? -EASE * Math.min(1, Math.max(0, lead - 40) / 120) : this.def.push * Math.min(1, -lead / 80);
    let target = this.def.pace * (1 + band);

    // Pick a lane: move over when held up, if the next lane is clear.
    this.think -= dt;
    const own = this.lane(c.targetX, f);
    if (this.think <= 0) {
      this.think = 0.25;
      if (own.gap < 4500) {
        const i = Math.round(((c.targetX + 1) * this.lanes - 1) / 2);
        let best = i, bestGap = own.gap + 700;
        for (const j of [i - 1, i + 1]) {
          if (j < 0 || j >= this.lanes) continue;
          const l = this.lane(this.laneX(j), f);
          if (!l.beside && l.gap > bestGap) { best = j; bestGap = l.gap; }
        }
        if (best !== i) {
          c.targetX = this.laneX(best);
          this.think = 1;
        }
      }
    }
    const here = this.lane(c.x, f);
    const block = here.gap < own.gap ? here : own;
    // Start braking sooner the faster they are closing.
    const braking = block.gap < 1500 + Math.max(0, this.mps - block.mps) * UNITS_PER_METRE_DRIVEN * 0.7;
    if (braking) target = Math.min(target, block.mps * (block.gap < 500 ? 0.94 : 1.02));
    const accel = target > this.mps ? 8 * Math.max(0.25, 1 - this.mps / 60) : braking ? 18 : 4;
    this.mps += Math.max(-accel * dt, Math.min(accel * dt, target - this.mps));
    this.mps = Math.max(0, this.mps);
    this.distanceM += this.mps * dt;
    c.speedKph = this.mps * 3.6;
    const step = 0.75 * dt * Math.min(1, this.mps / 12);
    c.x += Math.max(-step, Math.min(step, c.targetX - c.x));

    // Contact with the player.
    const d = this.ahead(f.playerPosition, f.trackLength);
    if (this.hitCooldown <= 0 && Math.abs(d) < CAR_HALF * 1.85 && Math.abs(f.playerX - c.x) < 0.33) {
      this.hitCooldown = 1.2;
      const closing = Math.abs(f.playerKph - c.speedKph);
      const rearEnd = d < -CAR_HALF && f.playerKph > c.speedKph;
      // They bounce clear so the two cars never stay stuck together.
      if (rearEnd) this.mps += 3;
      else this.mps = Math.max(0, this.mps - 3);
      c.x = Math.max(-0.9, Math.min(0.9, c.x + (c.x >= f.playerX ? 0.12 : -0.12)));
      return { car: c, impactKph: Math.max(8, closing * 0.6), rearEnd, side: c.x >= f.playerX ? 1 : -1, carSpeedKph: c.speedKph };
    }
    return null;
  }
}
