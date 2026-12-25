/**
 * Free-drive road events and roadside service stations.
 *
 * Events: ROAD WORK (an outer lane closed by cones, with a lower speed limit), ACCIDENT (wrecked cars and a police
 * car blocking an outer lane), FOG BANK (thick fog for a stretch), POLICE CHECKPOINT (cruisers parked on both
 * shoulders; speeding past them starts a chase), ANIMAL CROSSING (a deer or coyote may run across the road well
 * ahead of you) and TOLL PLAZA (slow to 30 mph to pay, or run it). At most one at a time.
 *
 * Fairness rules (tested in sim-events):
 * - Every event is announced at least WARN_M ahead (about 7 seconds at top speed), far beyond what you can see.
 * - Only an outer lane is ever closed, so two lanes always stay open; the middle lane never closes.
 * - Closures are only placed where the road is close to straight (the `fair` check from the scene), so the
 *   cones are in plain view.
 * - Nothing is placed on the road near the player; the closed stretch is a few hundred metres long at most.
 * - Events never start during a police chase, and can be turned off (free-drive setup: ROAD EVENTS).
 *
 * Roadside stops: a gas station, truck stop, auto repair shop, diner, motel or rest area on the right every couple
 * of miles (every other one sells fuel). Stop on the right shoulder beside it to use it (the drive scene shows the
 * menu). Never needed: jobs and races have no events or stops.
 *
 * Pure TypeScript (no Phaser): the scene feeds it each frame and draws what it reports.
 */
import type { TrafficCar } from '../traffic/TrafficManager';
import type { TrafficType } from '../traffic/TrafficData';
import type { SceneryItem } from '../road/environments/EnvironmentTypes';
import { UNITS_PER_METRE_DRIVEN } from '../arcade/ArcadeSession';

export type RoadEventKind = 'roadwork' | 'accident' | 'fog' | 'checkpoint' | 'wildlife' | 'toll';
export type AnimalKind = 'deer' | 'coyote';
export type StopKind = 'gas' | 'truckstop' | 'repair' | 'diner' | 'motel' | 'rest';
export type EventFrequency = 'off' | 'some' | 'lots';

/** World units per metre as distance is counted on the road (the HUD's miles). */
const M = UNITS_PER_METRE_DRIVEN;
/** Announced this far ahead (metres): about 7 s at 190 mph, 15 s at 90 mph. */
export const WARN_M = 600;
/** A second reminder this far before it. */
export const REMIND_M = 250;
/** Lengths of each event's stretch (metres). */
export const LENGTH_M: Record<RoadEventKind, number> = { roadwork: 300, accident: 60, fog: 800, checkpoint: 40, wildlife: 10, toll: 20 };
/**
 * Animal crossing: when you are this many seconds from the crossing point (at your speed, and at least
 * CROSS_MIN_M away), the animal may set off. It crosses the whole road in about 3 seconds, so at a steady speed it
 * is off the road before you get there; slowing down after the warning makes it safer still.
 */
export const CROSS_LEAD_S = 3.5;
export const CROSS_MIN_M = 60;
export const CROSS_CHANCE = 0.65;
/** Road half-widths per second (the road is 2 wide, the shoulders take it to about 2.6). */
export const ANIMAL_SPEED = 1.15;
const ANIMAL_START_X = 2.0;
/** Toll plaza: pass at this speed or below and you pay. */
export const TOLL_MPH = 30;
/** Speed limit through road works (mph). */
export const WORK_ZONE_MPH = 45;
/** Seconds of driving between events, by setting: [first, between]. */
export const EVENT_GAP: Record<Exclude<EventFrequency, 'off'>, { first: [number, number]; gap: [number, number] }> = {
  some: { first: [30, 50], gap: [70, 120] },
  lots: { first: [15, 25], gap: [30, 55] },
};
/** Metres between service stations. */
export const SERVICE_FIRST_M: [number, number] = [1500, 2500];
export const SERVICE_GAP_M: [number, number] = [2500, 4000];
/** The stop beside a station: this many metres either side of it, on the right of the road, nearly stopped. */
export const STOP_HALF_M = 45;
export const STOP_MIN_X = 0.7;
export const STOP_MAX_KPH = 10;
/** Lateral positions (road half-widths: -1/+1 = the edges of the paved road). */
const LANE_OUTER = 2 / 3;
export const SHOULDER_X = 1.28;
/** A closed outer lane: your car's centre must stay inside this (the lane line is at 1/3). */
export const CLOSED_FROM_X = 0.36;
/** Peak fog in a fog bank (0..1, the weather's scale). */
export const FOG_PEAK = 0.85;
const FOG_RAMP_M = 150;

export interface RoadEvent {
  kind: RoadEventKind;
  /** Animal crossing: which animal, whether it was decided yet and whether it runs. */
  animal?: AnimalKind;
  decided?: boolean;
  crossing?: boolean;
  /** Where it starts and ends (world units, can be beyond the track length: compare with `ahead`). */
  startZ: number;
  endZ: number;
  /** Road works and accidents: the closed side (-1 left lane, 1 right lane). Animal crossing: the side it comes from. */
  side?: -1 | 1;
  title: string;
  /** Said when it is announced. */
  warning: string;
  reminded: boolean;
  entered: boolean;
}

export interface ServiceStop {
  kind: StopKind;
  z: number;
  reminded: boolean;
  used: boolean;
}

export interface EventFrame {
  /** Player position (world units, as the driving model counts it). */
  position: number;
  playerX: number;
  speedKph: number;
  /** Police are on in this drive (checkpoints only then). */
  copsOn: boolean;
  /** A police chase is on (no new events then). */
  chased: boolean;
  /** The animal that lives here (null on city roads: no animal crossings there). */
  animal?: AnimalKind | null;
}

export interface EventNews {
  /** Something to say on screen. */
  say?: { text: string; color: string };
  /** A new event (the scene adds its signs, closures and police). */
  started?: RoadEvent;
  /** An event was left behind (the scene removes its signs). */
  ended?: RoadEvent;
  stationAdded?: ServiceStop;
  stationGone?: ServiceStop;
  /**
   * You drove into a closed lane: put the car back at `pushX`. `crash`: you were still in the closed lane at the
   * barrier or the wreck (a real crash); otherwise you brushed the cones (a small knock).
   */
  hit?: { pushX: number; side: -1 | 1; crash: boolean };
  /** You ran into the crossing animal (it runs off); `side` is the side of the car it hit. */
  animalHit?: { animal: AnimalKind; side: -1 | 1 };
  /** The animal set off across the road. */
  animalRuns?: AnimalKind;
  /** You passed the toll plaza: slowly enough to pay, or not. */
  toll?: { paid: boolean };
}

/** The art used for event objects on the road (drawn like traffic, standing still). */
export const CONE_TYPE: TrafficType = { id: 'cone', name: 'Cone', texture: 'event_cone', widthM: 0.5, lengthM: 0.5, minKph: 0, maxKph: 0, weight: 0, mirrorColor: 0xff7a1a };
export const BARRIER_TYPE: TrafficType = { id: 'barrier', name: 'Lane Closed Barrier', texture: 'event_barrier_left', widthM: 2.6, lengthM: 0.8, minKph: 0, maxKph: 0, weight: 0, mirrorColor: 0xff7a1a };
export const WRECK_TYPE: TrafficType = { id: 'wreck', name: 'Wrecked Car', texture: 'traffic_sedan_back', widthM: 1.76, lengthM: 4.8, minKph: 0, maxKph: 0, weight: 0, mirrorColor: 0x3a58a0 };
export const WRECK2_TYPE: TrafficType = { ...WRECK_TYPE, id: 'wreck2', texture: 'traffic_station_wagon_back', widthM: 1.82, lengthM: 5 };
export const RESCUE_TYPE: TrafficType = { id: 'rescue', name: 'Police Car', texture: 'police_cruiser_back_red', widthM: 1.9, lengthM: 5.3, minKph: 0, maxKph: 0, weight: 0, mirrorColor: 0x15171f };

export const DEER_TYPE: TrafficType = { id: 'deer', name: 'Deer', texture: 'event_deer_r_0', widthM: 1.7, lengthM: 0.5, minKph: 0, maxKph: 0, weight: 0, mirrorColor: 0x8a5a30 };
export const COYOTE_TYPE: TrafficType = { id: 'coyote', name: 'Coyote', texture: 'event_coyote_r_0', widthM: 1.2, lengthM: 0.4, minKph: 0, maxKph: 0, weight: 0, mirrorColor: 0xa08a60 };

/** Sign art put beside the road ahead of each event. */
export const EVENT_SIGN: Record<RoadEventKind, string> = {
  roadwork: 'event_sign_roadwork',
  accident: 'event_sign_accident',
  fog: 'event_sign_fog',
  checkpoint: 'event_sign_police',
  wildlife: 'event_sign_deer',
  toll: 'event_sign_toll',
};

/** Roadside stops: name, sign, building and what is said 300 m before. Every other stop sells fuel. */
export const STOP_INFO: Record<StopKind, { name: string; sign: string; building: string; say: string }> = {
  gas: { name: 'GAS STATION', sign: 'event_sign_service', building: 'desert_gas_station', say: 'GAS STATION AHEAD - STOP ON THE RIGHT SHOULDER FOR FUEL OR REPAIRS' },
  truckstop: { name: 'TRUCK STOP', sign: 'event_sign_truckstop', building: 'event_bldg_truckstop', say: 'TRUCK STOP AHEAD - STOP ON THE RIGHT SHOULDER FOR FUEL OR REPAIRS' },
  repair: { name: 'AUTO REPAIR', sign: 'event_sign_repair', building: 'event_bldg_repair', say: 'AUTO REPAIR AHEAD - STOP ON THE RIGHT SHOULDER' },
  diner: { name: 'DINER', sign: 'event_sign_diner', building: 'event_bldg_diner', say: 'DINER AHEAD - STOP ON THE RIGHT SHOULDER FOR A BREAK' },
  motel: { name: 'MOTEL', sign: 'event_sign_motel', building: 'event_bldg_motel', say: 'MOTEL AHEAD - STOP ON THE RIGHT SHOULDER TO WAIT OUT THE WEATHER' },
  rest: { name: 'REST AREA', sign: 'event_sign_rest', building: 'event_bldg_rest', say: 'REST AREA AHEAD - STOP ON THE RIGHT SHOULDER TO COOL THE ENGINE' },
};
const FUEL_STOPS: StopKind[] = ['gas', 'gas', 'truckstop'];
const OTHER_STOPS: StopKind[] = ['repair', 'diner', 'motel', 'rest'];

/**
 * Is the road from `fromZ` to `toZ` fair for a lane closure or a roadblock? The first APPROACH_M (where you see it
 * coming) must be nearly straight and flat (no blind bend or hill crest); after that, no hairpins.
 */
export const APPROACH_M = 180;
export const APPROACH_MAX_CURVE = 4;
export const APPROACH_MAX_CREST = 1.5;
export const STRETCH_MAX_CURVE = 6;
export function fairStretch(segments: { curve: number; p1: { world: { y: number } } }[], segmentLength: number, fromZ: number, toZ: number): boolean {
  const n = segments.length;
  const seg = (i: number) => segments[((i % n) + n) % n];
  const first = Math.floor(fromZ / segmentLength);
  const last = Math.ceil(toZ / segmentLength);
  const approach = first + Math.round((APPROACH_M * M) / segmentLength);
  for (let i = first; i <= last; i++) {
    const c = Math.abs(seg(i).curve);
    if (i < approach) {
      if (c > APPROACH_MAX_CURVE) return false;
      const crest = Math.abs(seg(i + 1).p1.world.y - 2 * seg(i).p1.world.y + seg(i - 1).p1.world.y);
      if (crest > APPROACH_MAX_CREST) return false;
    } else if (c > STRETCH_MAX_CURVE) return false;
  }
  return true;
}

const sideWord = (s: -1 | 1) => (s < 0 ? 'LEFT' : 'RIGHT');

export class RoadEvents {
  event: RoadEvent | null = null;
  station: ServiceStop | null = null;
  /** Objects standing on the road for the current event (cones, barriers, wrecks); drawn and avoided like traffic. */
  readonly obstacles: TrafficCar[] = [];
  private wait: number;
  private nextStationM: number;
  private last: RoadEventKind | null = null;
  private id = 5000;
  private clock = 0;
  private stops = 0;
  private lastOther: StopKind | null = null;

  /**
   * `fair(fromZ, toZ)`: the road over that stretch is straight enough for a lane closure (the scene checks the
   * bends; tests pass their own). `frequency` 'off' = no events (service stations still come).
   */
  constructor(
    private frequency: EventFrequency,
    private trackLength: number,
    private fair: (fromZ: number, toZ: number) => boolean,
    private rand: () => number = Math.random,
    startPosition = 0,
  ) {
    this.wait = frequency === 'off' ? Infinity : this.between(EVENT_GAP[frequency].first);
    this.nextStationM = startPosition / M + this.between(SERVICE_FIRST_M);
  }

  private between([a, b]: [number, number]): number {
    return a + (b - a) * this.rand();
  }

  /** Distance from the player to `z` along the road (world units; negative = behind). */
  private ahead(z: number, position: number): number {
    const L = this.trackLength;
    let d = (((z - position) % L) + L) % L;
    if (d > L / 2) d -= L;
    return d;
  }

  /** The fog a fog bank adds where the player is (0..1). */
  fogAt(position: number): number {
    const e = this.event;
    if (!e || e.kind !== 'fog') return 0;
    const into = -this.ahead(e.startZ, position) / M;
    const left = this.ahead(e.endZ, position) / M;
    if (into <= -FOG_RAMP_M || left <= -FOG_RAMP_M) return 0;
    return FOG_PEAK * Math.max(0, Math.min(1, (into + FOG_RAMP_M) / FOG_RAMP_M, (left + FOG_RAMP_M) / FOG_RAMP_M));
  }

  /** The speed limit (mph) here if an event lowers it, else null. */
  limitAt(position: number): number | null {
    const e = this.event;
    if (!e || e.kind !== 'roadwork') return null;
    return this.ahead(e.startZ, position) < 100 * M && this.ahead(e.endZ, position) > 0 ? WORK_ZONE_MPH : null;
  }

  /** Closed lanes for traffic: [lane index, from z, to z]. */
  closures(lanes: number): { lane: number; fromZ: number; toZ: number }[] {
    const e = this.event;
    if (!e || !e.side || (e.kind !== 'roadwork' && e.kind !== 'accident')) return [];
    return [{ lane: e.side < 0 ? 0 : lanes - 1, fromZ: e.startZ - (e.kind === 'accident' ? 30 * M : 0), toZ: e.endZ }];
  }

  /** True when the car is stopped beside the station, on the right of the road. */
  atStation(f: { position: number; playerX: number; speedKph: number }): boolean {
    const s = this.station;
    if (!s) return false;
    return Math.abs(this.ahead(s.z, f.position)) < STOP_HALF_M * M && f.playerX > STOP_MIN_X && f.speedKph < STOP_MAX_KPH;
  }

  update(dt: number, f: EventFrame): EventNews {
    const news: EventNews = {};
    this.clock += dt;
    const metres = f.position / M;

    // Hazard lights on the wrecks blink.
    for (const o of this.obstacles) if (o.type.id === 'wreck' || o.type.id === 'wreck2') o.signal = Math.floor(this.clock * 2.5) % 2 === 0 ? -1 : 1;
    // The arrow board blinks, pointing to the open side (away from the closed lane).
    const lit = Math.floor(this.clock * 2) % 2 === 0 ? '_lit' : '';
    for (const o of this.obstacles) if (o.type.id === 'barrier') o.texture = `event_barrier_${o.x > 0 ? 'left' : 'right'}${lit}`;
    for (const o of this.obstacles) if (o.type.id === 'rescue') o.texture = Math.floor(this.clock * 4) % 2 ? 'police_cruiser_back_red' : 'police_cruiser_back_blue';
    this.moveAnimals(dt, f, news);

    const e = this.event;
    if (e) {
      const toStart = this.ahead(e.startZ, f.position);
      const toEnd = this.ahead(e.endZ, f.position);
      if (!e.reminded && toStart < REMIND_M * M) {
        e.reminded = true;
        news.say = { text: this.reminder(e), color: '#ff9a4a' };
      }
      if (!e.entered && toStart < 0) {
        e.entered = true;
        if (e.kind === 'toll') news.toll = { paid: f.speedKph <= TOLL_MPH * 1.609344 + 0.5 };
      }
      // Animal crossing: decided once, CROSS_LEAD_S before you reach it; it only runs if you are far enough away.
      if (e.kind === 'wildlife' && !e.decided && toStart > 0) {
        const secs = toStart / M / Math.max(1, f.speedKph / 3.6);
        if (secs <= CROSS_LEAD_S) {
          e.decided = true;
          if (toStart >= CROSS_MIN_M * M && this.rand() < CROSS_CHANCE) {
            e.crossing = true;
            const type = e.animal === 'coyote' ? COYOTE_TYPE : DEER_TYPE;
            this.obstacle(type, e.startZ, e.side! * ANIMAL_START_X);
            const a = this.obstacles[this.obstacles.length - 1];
            a.targetX = -e.side! * (ANIMAL_START_X + 0.3);
            news.animalRuns = e.animal;
          }
        }
      }
      // Driving into the closed lane: the car is pushed back out (a crash, like hitting a barrier).
      if (e.side && (e.kind === 'roadwork' || e.kind === 'accident')) {
        // The crash scene starts at the police car parked behind it (its back is about 7 m before the wreck).
        const from = e.kind === 'accident' ? 7 * M : 0;
        if (toStart < from && toEnd > -2 * M && e.side * f.playerX > CLOSED_FROM_X) {
          // Within the first few metres: you ran into the barrier (or the wreck) itself.
          const crash = toStart > from - (e.kind === 'accident' ? 30 : 12) * M;
          news.hit = { pushX: e.side * (CLOSED_FROM_X - 0.05), side: (-e.side) as -1 | 1, crash };
        }
      }
      if (toEnd < -200 * M) {
        news.ended = e;
        this.event = null;
        this.obstacles.length = 0;
        this.wait = this.frequency === 'off' ? Infinity : this.between(EVENT_GAP[this.frequency].gap);
      }
    } else if (!f.chased && f.speedKph > 20) {
      this.wait -= dt;
      if (this.wait <= 0) {
        const started = this.start(f);
        if (started) {
          news.started = started;
          news.say = { text: started.warning, color: '#ff9a4a' };
        } else this.wait = 3; // nowhere fair just now: try again in a moment
      }
    }

    // Service stations.
    const st = this.station;
    if (st) {
      const d = this.ahead(st.z, f.position) / M;
      if (!st.reminded && d < 300) {
        st.reminded = true;
        if (!news.say) news.say = { text: STOP_INFO[st.kind].say, color: '#4de1ff' };
      }
      if (d < -150) {
        news.stationGone = st;
        this.station = null;
        this.nextStationM = metres + this.between(SERVICE_GAP_M);
      }
    } else if (metres >= this.nextStationM) {
      const z = f.position + WARN_M * M;
      // Keep it clear of an event's stretch.
      const clash = this.event && this.ahead(this.event.startZ, z) < (LENGTH_M[this.event.kind] + 200) * M && this.ahead(this.event.endZ, z) > -200 * M;
      if (!clash) {
        this.station = { kind: this.nextStopKind(), z, reminded: false, used: false };
        news.stationAdded = this.station;
      } else this.nextStationM = metres + 200;
    }
    return news;
  }

  private reminder(e: RoadEvent): string {
    if (e.kind === 'roadwork') return `${sideWord(e.side!)} LANE CLOSED - MOVE ${sideWord((-e.side!) as -1 | 1)}`;
    if (e.kind === 'accident') return `ACCIDENT - ${sideWord(e.side!)} LANE BLOCKED`;
    if (e.kind === 'fog') return 'FOG BANK - SLOW DOWN';
    if (e.kind === 'wildlife') return `WATCH FOR ${e.animal === 'coyote' ? 'COYOTES' : 'DEER'} ON THE ROAD`;
    if (e.kind === 'toll') return `TOLL PLAZA - ${TOLL_MPH} MPH OR SLOWER TO PAY`;
    return `POLICE CHECKPOINT - KEEP TO THE LIMIT`;
  }

  /** Picks and places the next event ahead, or returns null if no fair spot is free right now. */
  private start(f: EventFrame): RoadEvent | null {
    const kinds: RoadEventKind[] = (['roadwork', 'accident', 'fog', 'checkpoint', 'wildlife', 'toll'] as RoadEventKind[]).filter(
      (k) => k !== this.last && (k !== 'checkpoint' || f.copsOn) && (k !== 'wildlife' || !!f.animal),
    );
    const kind = kinds[Math.floor(this.rand() * kinds.length)];
    const startZ = f.position + WARN_M * M;
    const endZ = startZ + LENGTH_M[kind] * M;
    const closes = kind === 'roadwork' || kind === 'accident';
    // Lane closures only where the road is fair (see fairStretch): from APPROACH_M before the barrier to the end.
    if (closes && !this.fair(startZ - APPROACH_M * M, endZ)) return null;
    // And never across the service station.
    if (this.station && this.ahead(this.station.z, startZ) > -200 * M && this.ahead(this.station.z, endZ) < 200 * M) return null;
    this.last = kind;
    const side: -1 | 1 = this.rand() < 0.6 ? 1 : -1;
    const e: RoadEvent = { kind, startZ, endZ, title: '', warning: '', reminded: false, entered: false };
    if (closes || kind === 'wildlife') e.side = side;
    if (kind === 'roadwork') {
      e.title = 'ROAD WORK';
      e.warning = `ROAD WORK AHEAD - ${sideWord(side)} LANE CLOSED - ${WORK_ZONE_MPH} MPH`;
    } else if (kind === 'accident') {
      e.title = 'ACCIDENT';
      e.warning = `ACCIDENT AHEAD - ${sideWord(side)} LANE BLOCKED`;
    } else if (kind === 'fog') {
      e.title = 'FOG BANK';
      e.warning = 'FOG BANK AHEAD';
    } else if (kind === 'wildlife') {
      e.animal = f.animal!;
      e.title = e.animal === 'coyote' ? 'COYOTE CROSSING' : 'DEER CROSSING';
      e.warning = `${e.title} AHEAD - ANIMALS MAY RUN ACROSS`;
    } else if (kind === 'toll') {
      e.title = 'TOLL PLAZA';
      e.warning = `TOLL PLAZA AHEAD - SLOW TO ${TOLL_MPH} MPH TO PAY`;
    } else {
      e.title = 'POLICE CHECKPOINT';
      e.warning = 'POLICE CHECKPOINT AHEAD - WATCH YOUR SPEED';
    }
    this.event = e;
    this.placeObstacles(e);
    return e;
  }

  private obstacle(type: TrafficType, z: number, x: number): void {
    const L = this.trackLength;
    this.obstacles.push({ id: this.id++, active: true, type, z: ((z % L) + L) % L, x, targetX: x, speedKph: 0, cruiseKph: 0, prevRel: 0, hitCooldown: 0, laneCooldown: 0, passed: false });
  }

  /** Moves a crossing animal across the road (legs running) and checks whether you hit it. */
  private moveAnimals(dt: number, f: EventFrame, news: EventNews): void {
    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const o = this.obstacles[i];
      if (o.type.id !== 'deer' && o.type.id !== 'coyote') continue;
      const dir = Math.sign(o.targetX - o.x);
      o.x += dir * ANIMAL_SPEED * dt;
      o.texture = `event_${o.type.id}_${dir > 0 ? 'r' : 'l'}_${Math.floor(this.clock * 8) % 2}`;
      const gone = dir === 0 || (dir > 0 ? o.x >= o.targetX : o.x <= o.targetX);
      const rel = this.ahead(o.z, f.position);
      const hit = Math.abs(o.x) < 1.45 && Math.abs(rel) < 2.5 * M && Math.abs(o.x - f.playerX) < 0.26;
      if (hit) news.animalHit = { animal: o.type.id as AnimalKind, side: (Math.sign(o.x - f.playerX) || 1) as -1 | 1 };
      if (gone || hit) this.obstacles.splice(i, 1);
    }
  }

  /** Every other stop sells fuel (mostly gas stations, sometimes a truck stop); the others take turns. */
  private nextStopKind(): StopKind {
    const fuel = this.stops++ % 2 === 0;
    if (fuel) return FUEL_STOPS[Math.floor(this.rand() * FUEL_STOPS.length)];
    const pool = OTHER_STOPS.filter((k) => k !== this.lastOther);
    const kind = pool[Math.floor(this.rand() * pool.length)];
    this.lastOther = kind;
    return kind;
  }

  private placeObstacles(e: RoadEvent): void {
    this.obstacles.length = 0;
    if (!e.side || e.kind === 'wildlife') return;
    const s = e.side;
    if (e.kind === 'roadwork') {
      // A barrier with a flashing arrow across the lane and the shoulder, then cones down both.
      this.obstacle(BARRIER_TYPE, e.startZ, s * LANE_OUTER);
      this.obstacle(BARRIER_TYPE, e.startZ, s * SHOULDER_X);
      // A taper of cones leading in.
      for (let k = 1; k <= 4; k++) this.obstacle(CONE_TYPE, e.startZ - k * 8 * M, s * (0.42 + 0.06 * (4 - k)));
      for (let m = 15; m <= LENGTH_M.roadwork; m += 15) {
        this.obstacle(CONE_TYPE, e.startZ + m * M, s * 0.42);
        this.obstacle(CONE_TYPE, e.startZ + m * M, s * SHOULDER_X);
      }
    } else if (e.kind === 'accident') {
      for (let k = 1; k <= 3; k++) this.obstacle(CONE_TYPE, e.startZ - k * 10 * M, s * (0.42 + 0.08 * (3 - k)));
      this.obstacle(RESCUE_TYPE, e.startZ - 4 * M, s * SHOULDER_X);
      this.obstacle(WRECK_TYPE, e.startZ + 6 * M, s * (LANE_OUTER + 0.05));
      this.obstacle(WRECK2_TYPE, e.startZ + 20 * M, s * (LANE_OUTER + 0.35));
      this.obstacle(CONE_TYPE, e.startZ + 40 * M, s * 0.42);
    }
  }

  /** The signs (scenery) to stand beside the road for an event or roadside stop: [z, item]. */
  static signsFor(kind: RoadEventKind | StopKind, startZ: number, side: -1 | 1 = 1): { z: number; item: SceneryItem }[] {
    const texture = kind in EVENT_SIGN ? EVENT_SIGN[kind as RoadEventKind] : STOP_INFO[kind as StopKind].sign;
    // The sign stands on the side that stays open (on the right unless the right lane is the one closed).
    const x = side > 0 && (kind === 'roadwork' || kind === 'accident') ? -1.9 : 1.9;
    const out = [{ z: startZ - REMIND_M * M, item: { texture, x, scale: 1 } as SceneryItem }];
    if (kind === 'roadwork' || kind === 'fog' || kind === 'wildlife' || kind === 'toll') out.push({ z: startZ - (WARN_M - 150) * M, item: { texture, x, scale: 1 } });
    return out;
  }
}
