import { WORLD_UNITS_PER_KPH } from '../systems/DrivingModel';
import { Rng } from './Rng';
import {
  DIFFICULTY,
  PLAYER_LENGTH_M,
  PLAYER_WIDTH_M,
  TRAFFIC_TYPES,
  TrafficDifficulty,
  TrafficType,
  UNITS_PER_METRE,
} from './TrafficData';

/** One pooled traffic vehicle. Reused: `active` is false while it sits in the pool. */
export interface TrafficCar {
  id: number;
  active: boolean;
  type: TrafficType;
  /** Distance along the track, world units. */
  z: number;
  /** Lateral position, -1..1 across the paved road. */
  x: number;
  /** Lateral position it is steering toward (lane centre). */
  targetX: number;
  speedKph: number;
  cruiseKph: number;
  /** Relative distance to the player on the previous frame (to detect passing). */
  prevRel: number;
  hitCooldown: number;
  laneCooldown: number;
  /** Opening a gap in a rolling road block: > 0 = seconds left speeding up, < 0 = easing off. */
  hurry?: number;
  /** Turn signal: -1 left, 1 right, 0/undefined off. On before and during a lane change. */
  signal?: -1 | 0 | 1;
  /** Seconds the signal has been on without moving over yet. */
  signalTime?: number;
  /** True once the player has overtaken this car (for the pass counter). */
  passed: boolean;
  /** Optional texture overriding `type.texture` (police cars switch light-bar frames). */
  texture?: string;
}

export interface PlayerSample {
  position: number;
  playerX: number;
  speedKph: number;
}

export interface TrafficHit {
  car: TrafficCar;
  /** Closing speed, km/h (always >= 8 so that even bumps hurt a little). */
  impactKph: number;
  /** True when the player ran into the back of the car. */
  rearEnd: boolean;
  /** Which side of the player the car is on: -1 left, 1 right. */
  side: -1 | 1;
  carSpeedKph: number;
}

export interface NearMiss {
  car: TrafficCar;
  /** Lateral gap in road-half-width units (smaller = closer). */
  clearance: number;
  relSpeedKph: number;
}

export interface TrafficEvents {
  hits: TrafficHit[];
  nearMisses: NearMiss[];
  /** Cars the player overtook this frame. */
  passes: TrafficCar[];
}

export interface TrafficOptions {
  trackLength: number;
  lanes: number;
  segmentLength: number;
  /** How far ahead (in segments) cars are visible; spawning happens near this distance. */
  drawDistance: number;
  poolSize?: number;
  seed?: number;
  difficulty?: TrafficDifficulty;
}

export interface TrafficStats {
  passed: number;
  nearMisses: number;
  hits: number;
}

/**
 * |dx| below this (road-half-width units) is a crash. Two 1.8 m cars touch at 0.34, but from the cockpit view
 * cars you seemed to just miss still counted, so the player's crash box is narrower than the car (about 75%).
 */
/** Traffic notices a closed lane this far ahead (world units, about 150 m) and leaves it. */
const CLOSURE_SEE = 24000;
export const LATERAL_HIT = 0.26;
/** Share of the two cars' combined half-lengths that counts as a crash front to back (tighter than touching). */
export const LENGTH_HIT = 0.72;
/**
 * Same, for a car BEHIND you: much shorter, so you can cut in just ahead of a car you see in the mirror.
 * Its nose has to be well up beside your back seat before it counts (about half of the combined length).
 */
export const REAR_HIT = 0.5;
/** Half-length of the part of a vehicle you can crash into: car-sized (2.4 m), however long it really is. */
export const VISIBLE_HALF_LENGTH = 2.4 * UNITS_PER_METRE;
/** A car hurrying to break up a wall of traffic never goes faster than this (km/h, about 100 mph). */
const HURRY_TOP_KPH = 160;
/** A car behind you brakes for you once you are this far (road half-widths) into its lane, well before it would hit. */
const YIELD_LATERAL = 0.62;
/** The player's back bumper, measured back from the driver (world units). */
export const MIRROR_MIN_NOSE = (PLAYER_LENGTH_M * UNITS_PER_METRE) / 2;

/**
 * The side lamp fills the gap between the windshield and the mirror. A car in the next lane slides out of the windshield
 * when its middle is 2 to 3 m ahead of you (whatever its length: its picture stands at its middle), so the lamp lights there.
 */
export const LAMP_AHEAD = 3.2 * UNITS_PER_METRE;
/** It goes out once the car's nose is this far behind your back bumper, just as the mirror has picked it up. */
export const LAMP_BEHIND = 0.6 * UNITS_PER_METRE;

/**
 * Turns the cars behind (distance = driver to their nose) into what the rear-view mirror shows. A car whose nose is
 * still beside you is left out (the blind-spot lamp shows it), so a car in the mirror is really behind you and safe to
 * pull in front of. Distances are re-measured from your back bumper, so a car right on your tail still fills the mirror.
 */
export function forMirror<T extends { distance: number }>(cars: T[]): T[] {
  const out: T[] = [];
  for (const c of cars) if (c.distance >= MIRROR_MIN_NOSE) out.push({ ...c, distance: c.distance - MIRROR_MIN_NOSE });
  return out;
}
const NEAR_MISS_LATERAL = 0.56; // passing closer than this without touching counts as a near miss
const LANE_SPEED = 0.45; // lateral road-widths per second during a lane change
/** Cars signal for this long before they start to move over, and give up if the gap has not opened by SIGNAL_GIVE_UP. */
export const SIGNAL_LEAD = 1;
const SIGNAL_GIVE_UP = 2.5;
const DESPAWN_BEHIND = 9000;
/** Cars in the visible stretch of road at density 1.0. */
const CARS_PER_DENSITY = 14;
/** Rolling road blocks: how far ahead they are looked for, how tightly bunched they are, and how cars open a gap. */
const WALL_RANGE = 16000;
const WALL_SPREAD = 6000;
const WALL_HURRY_KPH = 45;
const WALL_EASE = 0.8;
const WALL_ACT_S = 4;
/** Lane discipline: the left lane is the fast lane, the right lane the slow one. */
const LANE_SPEED_BIAS = [1.12, 1.0, 0.88];

/**
 * Pooled, rule-driven traffic: spawns cars in the distance, cruises them at their own speeds,
 * keeps spacing, changes lanes when blocked (only into clear gaps), recycles passed cars,
 * and reports collisions and near misses against the player. No Phaser dependency.
 */
export class TrafficManager {
  readonly cars: TrafficCar[] = [];
  /** Other road users (e.g. police) that traffic should avoid and keep clear of. */
  extras: TrafficCar[] = [];
  /**
   * Closed lanes (road works, accidents, police roadblocks): [lane, from z, to z]. Cars never appear in one, slow to a
   * stop before it if they cannot get out, and merge out of it as soon as there is a gap.
   */
  closures: { lane: number; fromZ: number; toZ: number }[] = [];
  readonly stats: TrafficStats = { passed: 0, nearMisses: 0, hits: 0 };
  private readonly events: TrafficEvents = { hits: [], nearMisses: [], passes: [] };
  difficulty: TrafficDifficulty;
  private wallTime = 0;
  private wallNear: (TrafficCar | null)[] = [];
  private rng: Rng;
  private spawnTimer = 0;
  private spawnReach: number;
  private needsPopulate = true;

  constructor(private opts: TrafficOptions) {
    this.rng = new Rng(opts.seed ?? 1987);
    this.difficulty = opts.difficulty ?? DIFFICULTY.normal;
    this.wallNear = new Array(opts.lanes).fill(null);
    this.spawnReach = opts.drawDistance * opts.segmentLength * 0.95;
    const n = opts.poolSize ?? 40;
    for (let i = 0; i < n; i++) {
      this.cars.push({
        id: i, active: false, type: TRAFFIC_TYPES[0], z: 0, x: 0, targetX: 0, speedKph: 0, cruiseKph: 0,
        prevRel: 0, hitCooldown: 0, laneCooldown: 0, passed: false,
      });
    }
  }

  setDifficulty(d: TrafficDifficulty): void {
    this.difficulty = d;
  }

  reset(): void {
    this.cars.forEach((c) => (c.active = false));
    this.stats.passed = this.stats.nearMisses = this.stats.hits = 0;
    this.spawnTimer = 0;
    this.needsPopulate = true;
  }

  get activeCount(): number {
    let n = 0;
    for (const c of this.cars) if (c.active) n++;
    return n;
  }

  /** Lane centre in road-half-width units. */
  laneX(i: number): number {
    return -1 + (2 * i + 1) / this.opts.lanes;
  }

  /** Signed distance from `from` to `to` along the looping track, in (-L/2, L/2]. */
  rel(to: number, from: number): number {
    const L = this.opts.trackLength;
    const d = (((to - from) % L) + L) % L;
    return d > L / 2 ? d - L : d;
  }

  private halfLengthUnits(c: TrafficCar): number {
    return (c.type.lengthM * UNITS_PER_METRE) / 2;
  }

  // ------------------------------------------------------------------ update

  update(dtRaw: number, player: PlayerSample): TrafficEvents {
    const dt = Math.min(0.05, Math.max(0, dtRaw));
    // One events object is reused every frame (callers read it immediately), so no garbage is created here.
    const events = this.events;
    events.hits.length = 0;
    events.nearMisses.length = 0;
    events.passes.length = 0;
    const L = this.opts.trackLength;

    this.openWall(dt, player);

    // Think + move.
    for (const c of this.cars) {
      if (!c.active) continue;
      this.think(c, dt, player);
      c.z = (c.z + c.speedKph * WORLD_UNITS_PER_KPH * dt) % L;
      c.hitCooldown = Math.max(0, c.hitCooldown - dt);
    }

    // Player interaction and recycling.
    for (const c of this.cars) {
      if (!c.active) continue;
      const rel = this.rel(c.z, player.position);
      this.interact(c, rel, player, events);
      c.prevRel = rel;
      if (rel > this.spawnReach * 1.15 || rel < -DESPAWN_BEHIND) c.active = false;
    }

    // Fill the road ahead on the first frame so the player doesn't start on an empty highway.
    if (this.needsPopulate) {
      this.needsPopulate = false;
      this.populate(player);
    }

    // Spawn.
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      const desired = Math.round(this.difficulty.density * CARS_PER_DENSITY);
      let ahead = 0;
      for (const c of this.cars) if (c.active && this.rel(c.z, player.position) > 0) ahead++;
      for (let tries = 0; tries < 4 && ahead < desired; tries++) if (this.spawnAhead(player)) ahead++;
      if (player.speedKph < 60 && this.rng.next() < 0.15) this.spawnBehind(player);
      else if (player.speedKph >= 60 && this.behindCount(player) < 2 && this.rng.next() < 0.12 * this.difficulty.density) this.spawnOvertaker(player);
      this.spawnTimer = (0.25 + this.rng.next() * 0.6) / Math.max(0.4, this.difficulty.density);
    }
    return events;
  }

  // ---------------------------------------------------------------------- AI

  /**
   * Cars that catch each other up end up side by side at the same speed, and three abreast block the whole road.
   * When that lasts (wallSeconds), the car with the clearest road pulls ahead and the last one eases off, so a gap opens.
   */
  private openWall(dt: number, player: PlayerSample): void {
    const near: (TrafficCar | null)[] = this.wallNear;
    near.fill(null);
    for (const c of this.cars) {
      if (!c.active) continue;
      const r = this.rel(c.z, player.position);
      if (r <= 0 || r > WALL_RANGE) continue;
      const l = this.laneIndex(c.targetX);
      const n = near[l];
      if (!n || r < this.rel(n.z, player.position)) near[l] = c;
    }
    let lo = Infinity, hi = -Infinity, last: TrafficCar | null = null, lead: TrafficCar | null = null, clearest = -1;
    for (const c of near) {
      if (!c) {
        this.wallTime = 0;
        return;
      }
      const r = this.rel(c.z, player.position);
      lo = Math.min(lo, r);
      hi = Math.max(hi, r);
      if (r === lo) last = c;
      let clear = 60000;
      for (const o of this.cars) if (o.active && o !== c && Math.abs(o.x - c.x) < 0.5) {
        const d = this.rel(o.z, c.z);
        if (d > 0) clear = Math.min(clear, d);
      }
      // Being further ahead already counts too: that car has less ground to make up.
      if (clear + r > clearest) {
        clearest = clear + r;
        lead = c;
      }
    }
    if (hi - lo > WALL_SPREAD) {
      this.wallTime = 0;
      return;
    }
    this.wallTime += dt;
    if (this.wallTime < this.difficulty.wallSeconds || !lead || !last) return;
    this.wallTime = 0;
    lead.hurry = WALL_ACT_S;
    lead.laneCooldown = Math.max(lead.laneCooldown, WALL_ACT_S);
    if (last !== lead) {
      last.hurry = -WALL_ACT_S;
      last.laneCooldown = Math.max(last.laneCooldown, WALL_ACT_S);
    }
  }

  private think(c: TrafficCar, dt: number, player: PlayerSample): void {
    const followDist = 1600 + c.speedKph * 30;
    let aheadSpeed = Infinity;
    let aheadDist = Infinity;
    const myHalf = this.halfLengthUnits(c);
    const consider = (z: number, x: number, speed: number, half: number) => {
      if (Math.abs(x - c.x) >= 0.5) return;
      const dz = this.rel(z, c.z); // distance from my centre to theirs
      // Bumper-to-bumper gap: centre distances let a long semi run into a bus before it ever "saw" it.
      const gap = dz - myHalf - half;
      if (dz > 0 && gap < followDist + 800 && gap < aheadDist) {
        aheadDist = gap;
        aheadSpeed = speed;
      }
    };
    for (const o of this.cars) if (o.active && o !== c) consider(o.z, o.x, o.speedKph, this.halfLengthUnits(o));
    for (const o of this.extras) if (o.active) consider(o.z, o.x, o.speedKph, this.halfLengthUnits(o));
    consider(player.position, player.playerX, player.speedKph, (PLAYER_LENGTH_M * UNITS_PER_METRE) / 2);
    let mustLeave = false;
    for (const cl of this.closures) {
      if (this.laneIndex(c.x) !== cl.lane && this.laneIndex(c.targetX) !== cl.lane) continue;
      const toStart = this.rel(cl.fromZ, c.z);
      if (toStart > 0 && toStart < CLOSURE_SEE) {
        consider(cl.fromZ, this.laneX(cl.lane), 0, 0);
        mustLeave = true;
      }
    }

    const hurry = c.hurry ?? 0;
    let target = hurry > 0 ? Math.min(c.cruiseKph + WALL_HURRY_KPH, HURRY_TOP_KPH) : hurry < 0 ? c.cruiseKph * WALL_EASE : c.cruiseKph;
    if (hurry !== 0) c.hurry = Math.sign(hurry) * Math.max(0, Math.abs(hurry) - dt);
    const blocked = aheadDist < followDist;
    if (blocked) {
      target = Math.min(target, aheadSpeed);
      if (aheadDist < followDist * 0.5) target = Math.min(target, aheadSpeed - 8);
      if (aheadDist < 900) target = Math.min(target, aheadSpeed - 20);
    }
    target = Math.max(0, target);
    // Emergency braking when very close; and traffic never drives through the car in front.
    const close = aheadDist < 1500;
    const rate = target < c.speedKph ? (close ? 90 : 45) : hurry > 0 ? 36 : 18;
    c.speedKph += Math.max(-rate * dt, Math.min(rate * dt, target - c.speedKph));
    if (aheadDist < 400) c.speedKph = Math.min(c.speedKph, aheadSpeed);

    // Lane changes: only into gaps that are clear ahead and behind (including the player).
    c.laneCooldown -= dt;
    const settled = Math.abs(c.x - c.targetX) < 0.02;
    if (c.signal && (c.signalTime ?? 0) < 0) {
      if (c.x === c.targetX) c.signal = 0; // arrived in its new lane
    } else if (c.signal) {
      const lane = this.laneIndex(c.targetX) + c.signal;
      c.signalTime = (c.signalTime ?? 0) + dt;
      if (c.signalTime >= SIGNAL_LEAD && this.laneClear(c, lane, player)) {
        c.targetX = this.laneX(lane);
        c.signalTime = -1; // under way: the signal stays on until it gets there
        c.laneCooldown = Math.max(c.laneCooldown, 1.2);
      } else if (c.signalTime > SIGNAL_GIVE_UP) c.signal = 0;
    } else if (c.laneCooldown <= 0 && settled) {
      const wantPass = (blocked && c.cruiseKph > aheadSpeed + 10) || mustLeave;
      if (wantPass || this.rng.next() < this.difficulty.laneChangeChance * 0.5) {
        const lane = this.laneIndex(c.x);
        const options = [lane - 1, lane + 1].filter((l) => l >= 0 && l < this.opts.lanes);
        // Prefer a random free lane.
        for (let i = options.length - 1; i > 0; i--) {
          const j = this.rng.int(i + 1);
          [options[i], options[j]] = [options[j], options[i]];
        }
        for (const l of options) {
          if (this.laneClear(c, l, player)) {
            // Signal first; it moves over once the signal has been on for a moment.
            c.signal = l < lane ? -1 : 1;
            c.signalTime = 0;
            break;
          }
        }
        c.laneCooldown = wantPass ? 1.2 : 2.5 + this.rng.next() * 3;
      } else c.laneCooldown = 0.5;
    }
    const dx = c.targetX - c.x;
    c.x += Math.max(-LANE_SPEED * dt, Math.min(LANE_SPEED * dt, dx));
  }

  laneIndex(x: number): number {
    return Math.min(this.opts.lanes - 1, Math.max(0, Math.round(((x + 1) * this.opts.lanes - 1) / 2)));
  }

  /** True if moving car `c` into lane `lane` would not cut anyone up. */
  laneClear(c: TrafficCar, lane: number, player: PlayerSample): boolean {
    if (this.closedNear(lane, c.z, CLOSURE_SEE)) return false;
    const xl = this.laneX(lane);
    const check = (z: number, x: number, tx: number, speed: number, halfLen: number): boolean => {
      if (Math.abs(x - xl) >= 0.5 && Math.abs(tx - xl) >= 0.5) return true;
      const dz = this.rel(z, c.z);
      const need = this.halfLengthUnits(c) + halfLen;
      if (dz >= 0) return dz > need + 1200 + Math.max(0, c.speedKph - speed) * 40;
      return -dz > need + 1200 + Math.max(0, speed - c.speedKph) * 60;
    };
    for (const o of this.cars) {
      if (!o.active || o === c) continue;
      if (!check(o.z, o.x, o.targetX, o.speedKph, this.halfLengthUnits(o))) return false;
    }
    for (const o of this.extras) {
      if (o.active && !check(o.z, o.x, o.targetX, o.speedKph, this.halfLengthUnits(o))) return false;
    }
    return check(player.position, player.playerX, player.playerX, player.speedKph, (PLAYER_LENGTH_M * UNITS_PER_METRE) / 2);
  }

  // ------------------------------------------------------------ interactions

  private interact(c: TrafficCar, rel: number, player: PlayerSample, events: TrafficEvents): void {
    const dx = c.x - player.playerX;
    const adx = Math.abs(dx);
    // Where bumpers touch. A vehicle is drawn as its back, standing at its middle, so a long one (a 15 m semi) has most
    // of its length out of sight in front of the back you see. Measured from that back, long vehicles counted as hit
    // about 7 m before you reached it; the crash box now uses a car-sized length around the back you see.
    const reach = Math.min(this.halfLengthUnits(c), VISIBLE_HALF_LENGTH) + (PLAYER_LENGTH_M * UNITS_PER_METRE) / 2;
    const half = reach * (rel > 0 ? LENGTH_HIT : REAR_HIT);
    const closing = player.speedKph - c.speedKph;

    // A faster car behind you yields when you pull in front of it: it brakes to your speed instead of ramming you.
    // (Behind you, out of sight, so the instant slow-down is not noticeable; it then follows at a distance.)
    if (rel < 0 && -rel < reach + 6 * UNITS_PER_METRE && adx < YIELD_LATERAL && c.speedKph > player.speedKph) {
      c.speedKph = Math.max(0, player.speedKph - 3);
    }

    // Collision.
    if (c.hitCooldown <= 0 && Math.abs(rel) < half && adx < LATERAL_HIT + Math.max(0, (c.type.widthM - 1.8) * 0.09)) {
      const rearEnd = rel > 0;
      const side: -1 | 1 = dx < 0 ? -1 : 1;
      const impactKph = Math.max(8, Math.abs(closing) + (rearEnd ? 0 : 5));
      events.hits.push({ car: c, impactKph, rearEnd, side, carSpeedKph: c.speedKph });
      this.stats.hits++;
      c.hitCooldown = 1.5;
      // The car is shoved along and sideways, and brakes if it was hit from behind.
      if (rearEnd) c.speedKph = Math.min(c.speedKph + Math.min(25, Math.max(0, closing) * 0.25), Math.max(c.speedKph, player.speedKph)); // never pushed faster than you
      else c.speedKph = Math.max(0, Math.min(c.speedKph, player.speedKph * 0.9));
      // It keeps its own lane and drifts back into it (re-picking a lane here could shove it into an occupied one).
      const ownLane = this.laneX(this.laneIndex(c.targetX));
      c.x += side * 0.1;
      c.targetX = ownLane;
      c.signal = 0;
      return;
    }

    // Passing / near miss: evaluated at the moment the car and player draw level.
    const crossed = (c.prevRel > 0 && rel <= 0) || (c.prevRel < 0 && rel >= 0);
    if (crossed && Math.abs(c.prevRel) < 4000) {
      if (c.prevRel > 0 && !c.passed) {
        c.passed = true;
        this.stats.passed++;
        events.passes.push(c);
      }
      if (c.hitCooldown <= 0 && adx >= LATERAL_HIT && adx < NEAR_MISS_LATERAL && Math.abs(closing) > 25 && player.speedKph > 60) {
        events.nearMisses.push({ car: c, clearance: adx, relSpeedKph: Math.abs(closing) });
        this.stats.nearMisses++;
      }
    }
  }

  // ------------------------------------------------------------------ spawn

  /** Cruising speed for a new car of `type` in `lane` (left lane faster, right lane slower). */
  private cruiseFor(type: TrafficType, lane: number): number {
    const bias = this.opts.lanes === 3 ? LANE_SPEED_BIAS[lane] : 1;
    return this.rng.range(type.minKph, type.maxKph) * this.difficulty.speedMult * bias;
  }

  private pickType(): TrafficType {
    let total = 0;
    for (const t of TRAFFIC_TYPES) total += t.weight;
    let r = this.rng.next() * total;
    for (const t of TRAFFIC_TYPES) {
      r -= t.weight;
      if (r <= 0) return t;
    }
    return TRAFFIC_TYPES[0];
  }

  /** Lane `lane` is closed at `z`, or within `before` world units ahead of it. */
  closedNear(lane: number, z: number, before: number): boolean {
    for (const cl of this.closures) {
      if (cl.lane !== lane) continue;
      const toStart = this.rel(cl.fromZ, z);
      const toEnd = this.rel(cl.toZ, z);
      if ((toStart > -1 && toStart < before) || (toStart <= 0 && toEnd > -1200)) return true;
    }
    return false;
  }

  private free(): TrafficCar | undefined {
    return this.cars.find((c) => !c.active);
  }

  /** True if a car of `type` fits at distance `z` in `lane` without crowding another car. */
  private spawnClear(z: number, lane: number, type: TrafficType): boolean {
    if (this.closedNear(lane, z, CLOSURE_SEE * 1.5)) return false;
    const x = this.laneX(lane);
    const clear = (o: TrafficCar): boolean => !o.active || (Math.abs(o.x - x) > 0.5 && Math.abs(o.targetX - x) > 0.5) || Math.abs(this.rel(o.z, z)) >= 3600 + (type.lengthM * UNITS_PER_METRE) / 2 + this.halfLengthUnits(o);
    return this.cars.every((o) => clear(o)) && this.extras.every((o) => clear(o)); // extras: police and rivals
  }

  private place(car: TrafficCar, type: TrafficType, z: number, lane: number, speed: number): void {
    car.active = true;
    car.type = type;
    car.z = ((z % this.opts.trackLength) + this.opts.trackLength) % this.opts.trackLength;
    car.x = car.targetX = this.laneX(lane);
    car.cruiseKph = speed;
    car.speedKph = speed;
    car.prevRel = 0;
    car.hitCooldown = 0;
    car.hurry = 0;
    car.signal = 0;
    car.laneCooldown = 1 + this.rng.next() * 3;
    car.passed = false;
  }

  private spawnAhead(player: PlayerSample): boolean {
    const car = this.free();
    if (!car) return false;
    const type = this.pickType();
    const lane = this.rng.int(this.opts.lanes);
    const z = player.position + this.spawnReach * (0.7 + 0.3 * this.rng.next());
    if (!this.spawnClear(z, lane, type)) return false;
    this.place(car, type, z, lane, this.cruiseFor(type, lane));
    return true;
  }

  /** Scatter the initial traffic across the visible road (never right on top of the player). */
  private populate(player: PlayerSample): void {
    const desired = Math.round(this.difficulty.density * CARS_PER_DENSITY);
    let placed = 0;
    for (let tries = 0; tries < desired * 6 && placed < desired; tries++) {
      const car = this.free();
      if (!car) return;
      const type = this.pickType();
      const lane = this.rng.int(this.opts.lanes);
      const z = player.position + this.rng.range(5000, this.spawnReach * 0.9);
      if (!this.spawnClear(z, lane, type)) continue;
      this.place(car, type, z, lane, this.cruiseFor(type, lane));
      placed++;
    }
  }

  /** Occasionally a fast car appears behind a slow player so the mirror has something to show. */
  private spawnBehind(player: PlayerSample): void {
    const car = this.free();
    if (!car) return;
    const type = this.pickType();
    const lane = this.rng.int(this.opts.lanes);
    const z = player.position - this.rng.range(5500, 8000);
    if (!this.spawnClear(z, lane, type)) return;
    this.place(car, type, z, lane, Math.max(type.minKph, player.speedKph + 40));
  }

  private behindCount(player: PlayerSample): number {
    let n = 0;
    for (const c of this.cars) if (c.active && this.rel(c.z, player.position) < 0) n++;
    return n;
  }

  /** A faster car appears behind a moving player, closes up, and overtakes (or sits in the mirror). */
  private spawnOvertaker(player: PlayerSample): void {
    const car = this.free();
    if (!car) return;
    const type = this.pickType();
    const lane = this.rng.int(this.opts.lanes);
    const z = player.position - this.rng.range(6000, 8500);
    if (!this.spawnClear(z, lane, type)) return;
    const speed = Math.max(type.minKph, player.speedKph + this.rng.range(20, 50)) * Math.min(1.1, this.difficulty.speedMult);
    this.place(car, type, z, lane, speed);
  }

  /** Cars behind the player within mirror range, for the rear-view mirror. The distance is from the driver to the car's front. */
  rearCars(player: PlayerSample, range = 8800): { distance: number; x: number; color: number; texture: string; widthM: number; signal: -1 | 0 | 1; id: number }[] {
    const out: { distance: number; x: number; color: number; texture: string; widthM: number; signal: -1 | 0 | 1; id: number }[] = [];
    for (const c of this.cars) {
      if (!c.active) continue;
      const rel = this.rel(c.z, player.position);
      // Distance to the car's FRONT (what you see in the mirror), not its middle: a 15 m semi whose middle is 5 m
      // behind you is still alongside your car.
      if (rel < 0 && rel > -range) out.push({ distance: Math.max(0, -rel - this.halfLengthUnits(c)), x: c.x, color: c.type.mirrorColor, texture: c.type.texture.replace('_back', '_front'), widthM: c.type.widthM, signal: c.signal ?? 0, id: c.id });
    }
    return out;
  }

  /** Is a car beside the player in the next lane (side -1 = left, 1 = right)? From when it leaves the windshield until it shows in the mirror. */
  carBeside(player: PlayerSample, side: -1 | 1): boolean {
    const laneW = 2 / this.opts.lanes;
    const tx = player.playerX + side * laneW;
    const test = (c: TrafficCar): boolean => {
      if (!c.active) return false;
      if (Math.abs(c.x - tx) > laneW * 0.7) return false;
      const rel = this.rel(c.z, player.position); // positive = ahead
      return rel < LAMP_AHEAD && rel > -(this.halfLengthUnits(c) + MIRROR_MIN_NOSE + LAMP_BEHIND);
    };
    return this.cars.some(test) || this.extras.some(test);
  }

  /** Width in world units used for lateral overlap tests (exposed for tests/debug). */
  static readonly PLAYER_WIDTH_UNITS = PLAYER_WIDTH_M * UNITS_PER_METRE;
}
