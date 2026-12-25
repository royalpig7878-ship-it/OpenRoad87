/**
 * Driving school: eight short lessons, each a few steps. A step moves on only once you have done what it asks
 * (reach 60 mph, change lanes, get three near misses...). The road scene feeds one SchoolFrame per frame; this
 * file decides what to show and when a step or lesson is done. The lessons use a borrowed stock car, so your
 * own car, money and records are never touched; only which lessons you have passed is saved.
 * Pure TypeScript (no Phaser) so the lessons can be played by a test bot.
 */
import { ENGINE_HOT } from './DrivingModel';

/** What happened this frame, as the lessons need it. */
export interface SchoolFrame {
  dt: number;
  speedMph: number;
  /** Across the road: -1 left edge .. +1 right edge (three lanes: left below -0.45, right above 0.45). */
  playerX: number;
  onRoad: boolean;
  gear: number;
  /** Metres driven this frame. */
  metres: number;
  engineTemp: number;
  /** Totals since the lesson started. */
  nearMisses: number;
  crashes: number;
  escapes: number;
  pursuit: boolean;
  busted: boolean;
  /** Picked up this frame. */
  gotFuel: boolean;
  gotRepair: boolean;
}

/** How the road is set up for a lesson. */
export interface LessonSetup {
  traffic: 'off' | 'easy' | 'normal';
  /** The gearbox for the lesson (your own Settings choice comes back afterwards). */
  gearbox: 'auto' | 'manual';
  police: boolean;
  /** Fuel left (0..1) and damage (0..100) at the start. */
  fuel: number;
  damage: number;
  /** Only these pickups appear (none if empty), closer together than usual. */
  pickups: ('fuel' | 'repair')[];
}

interface StepMemory {
  /** Seconds or metres counted toward the step. */
  n: number;
  /** Totals when the step started (near misses, crashes). */
  base: { nearMisses: number; crashes: number; escapes: number };
  /** Set once a first part is done (e.g. reached 4th gear). */
  flag: boolean;
}

interface Step {
  /** What to do, in plain words (one or two short lines). */
  text: string;
  /** Progress 0..1 (1 = done). May say why it started over. */
  check: (f: SchoolFrame, m: StepMemory) => number;
  /** A live number to aim for, e.g. "34 / 60 MPH". */
  status: (f: SchoolFrame, m: StepMemory) => string;
}

export interface Lesson {
  id: string;
  title: string;
  setup: LessonSetup;
  steps: Step[];
  /** Shown when the lesson is passed. */
  tip: string;
}

const BASE: LessonSetup = { traffic: 'off', gearbox: 'auto', police: false, fuel: 1, damage: 0, pickups: [] };
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const LANE = 0.45;
const MILE_M = 1609.344;
/** Below this the engine counts as cooled again in the heat lesson. */
export const SCHOOL_COOL_TEMP = ENGINE_HOT - 0.06;

export const LESSONS: Lesson[] = [
  {
    id: 'gas_brakes',
    title: 'GAS AND BRAKES',
    setup: BASE,
    steps: [
      { text: 'HOLD THE GAS: W, UP ARROW, RIGHT TRIGGER OR THE GAS PEDAL\nGET UP TO 60 MPH', check: (f) => clamp01(f.speedMph / 60), status: (f) => `${Math.round(f.speedMph)} / 60 MPH` },
      { text: 'NOW BRAKE: S, DOWN ARROW, LEFT TRIGGER OR THE BRAKE PEDAL\nSLOW DOWN BELOW 15 MPH', check: (f) => (f.speedMph < 15 ? 1 : clamp01((60 - f.speedMph) / 45) * 0.99), status: (f) => `${Math.round(f.speedMph)} MPH` },
    ],
    tip: 'BRAKE BEFORE A BEND, NOT IN IT.',
  },
  {
    id: 'steering',
    title: 'STEERING',
    setup: BASE,
    steps: [
      { text: 'STEER INTO THE LEFT LANE: A, LEFT ARROW, STICK OR THE < BUTTON\n(THE CAR HAS TO BE MOVING TO TURN)', check: (f) => (f.playerX < -LANE && f.speedMph > 10 ? 1 : 0), status: (f) => laneName(f.playerX) },
      { text: 'NOW INTO THE RIGHT LANE: D, RIGHT ARROW, STICK OR THE > BUTTON', check: (f) => (f.playerX > LANE && f.speedMph > 10 ? 1 : 0), status: (f) => laneName(f.playerX) },
      {
        text: 'AT SPEED, SMALL MOVES ARE ENOUGH. STAY ON THE ROAD\nABOVE 55 MPH FOR 10 SECONDS (THE GRASS STARTS IT OVER)',
        check: (f, m) => {
          if (!f.onRoad) m.n = 0;
          else if (f.speedMph >= 55) m.n += f.dt;
          return clamp01(m.n / 10 + 1e-9);
        },
        status: (f, m) => (f.onRoad ? `${m.n.toFixed(1)} / 10 S` : 'OFF THE ROAD - STARTING OVER'),
      },
    ],
    tip: 'ON THE GRASS YOU SLOW DOWN. STEER BACK GENTLY.',
  },
  {
    id: 'traffic',
    title: 'TRAFFIC',
    setup: { ...BASE, traffic: 'easy' },
    steps: [
      {
        text: 'PASS SLOWER CARS: LOOK AHEAD AND CHANGE LANES EARLY\nDRIVE HALF A MILE WITHOUT HITTING ANYONE',
        check: (f, m) => {
          if (f.crashes > m.base.crashes) { m.n = 0; m.base.crashes = f.crashes; }
          m.n += f.metres;
          return clamp01(m.n / (MILE_M / 2));
        },
        status: (_f, m) => `${(m.n / MILE_M).toFixed(2)} / 0.50 MI`,
      },
    ],
    tip: 'A CRASH COSTS SPEED AND REPAIR MONEY. LEAVE ROOM.',
  },
  {
    id: 'near_miss',
    title: 'NEAR MISSES',
    setup: { ...BASE, traffic: 'normal' },
    steps: [
      { text: 'PASS CLOSE TO A CAR WITHOUT TOUCHING IT: A NEAR MISS\nGET 3 NEAR MISSES', check: (f, m) => clamp01((f.nearMisses - m.base.nearMisses) / 3), status: (f, m) => `${Math.min(3, f.nearMisses - m.base.nearMisses)} / 3 NEAR MISSES` },
    ],
    tip: 'NEAR MISSES SCORE POINTS AND BONUS GOALS IN JOBS.',
  },
  {
    id: 'gears',
    title: 'MANUAL GEARS',
    setup: { ...BASE, gearbox: 'manual' },
    steps: [
      { text: 'MANUAL GEARBOX FOR THIS LESSON. SHIFT UP: SHIFT KEY,\nRIGHT BUMPER OR SHIFT +. GET INTO 3RD GEAR', check: (f) => (f.gear >= 3 ? 1 : clamp01((f.gear - 1) / 2) * 0.99), status: (f) => `GEAR ${f.gear}` },
      { text: 'SHIFT UP WHEN THE REVS GET HIGH\nGET INTO 4TH GEAR ABOVE 50 MPH', check: (f) => (f.gear >= 4 && f.speedMph >= 50 ? 1 : 0), status: (f) => `GEAR ${f.gear}   ${Math.round(f.speedMph)} MPH` },
      { text: 'SHIFT DOWN: Z KEY, LEFT BUMPER OR SHIFT -\nBACK DOWN TO 3RD GEAR', check: (f) => (f.gear <= 3 ? 1 : 0), status: (f) => `GEAR ${f.gear}` },
    ],
    tip: 'AUTOMATIC SHIFTS FOR YOU. PICK AUTO OR MANUAL IN SETTINGS.',
  },
  {
    id: 'engine',
    title: 'ENGINE HEAT',
    setup: { ...BASE, gearbox: 'manual' },
    steps: [
      { text: 'STAY IN A LOW GEAR WITH THE GAS DOWN: THE REVS HIT THE RED\nWATCH THE TEMPERATURE GAUGE CLIMB UNTIL "ENGINE HOT"', check: (f) => (f.engineTemp >= ENGINE_HOT ? 1 : clamp01((f.engineTemp - 0.45) / (ENGINE_HOT - 0.45)) * 0.99), status: (f) => `TEMP ${Math.round(clamp01(f.engineTemp) * 100)}%  (HOT AT ${Math.round(ENGINE_HOT * 100)}%)` },
      { text: 'TOO HOT! SHIFT UP AND EASE OFF THE GAS TO COOL IT\n(STAY ON THE RED TOO LONG AND THE ENGINE BLOWS)', check: (f) => (f.engineTemp < SCHOOL_COOL_TEMP ? 1 : clamp01((1 - f.engineTemp) / (1 - SCHOOL_COOL_TEMP)) * 0.99), status: (f) => `TEMP ${Math.round(clamp01(f.engineTemp) * 100)}%  (COOL BELOW ${Math.round(SCHOOL_COOL_TEMP * 100)}%)` },
      { text: 'SHIFT DOWN ONLY AT LOW REVS, OR YOU OVER-REV THE ENGINE\nSLOW BELOW 40 MPH, THEN SHIFT DOWN TO 2ND', check: (f) => (f.gear <= 2 ? 1 : 0), status: (f) => `GEAR ${f.gear}   ${Math.round(f.speedMph)} MPH` },
    ],
    tip: 'HOLDING THE GAS IS FINE. SITTING ON THE RED IS NOT.',
  },
  {
    id: 'fuel_damage',
    title: 'FUEL AND DAMAGE',
    setup: { ...BASE, fuel: 0.15, damage: 35, pickups: ['fuel', 'repair'] },
    steps: [
      { text: 'LOW FUEL! SEE THE FUEL GAUGE NEAR EMPTY\nDRIVE THROUGH A GAS CAN ON THE ROAD', check: (f) => (f.gotFuel ? 1 : 0), status: () => 'LOOK FOR THE GAS CAN' },
      { text: 'THE CAR IS DAMAGED: IT HAS LESS POWER AND TOP SPEED\nDRIVE THROUGH A WRENCH TO PATCH IT UP', check: (f) => (f.gotRepair ? 1 : 0), status: () => 'LOOK FOR THE WRENCH' },
    ],
    tip: 'IN THE GARAGE YOU CAN GAS UP AND REPAIR FOR CASH.',
  },
  {
    id: 'police',
    title: 'POLICE CHASES',
    setup: { ...BASE, traffic: 'easy', police: true },
    steps: [
      { text: 'SPEEDING OR CRASHING WHERE A COP SEES YOU STARTS A CHASE\nHERE THEY COME...', check: (f) => (f.pursuit ? 1 : 0), status: () => 'GET READY' },
      {
        text: 'GET AWAY: STAY FAST, DODGE THE TRAFFIC, KEEP YOUR DISTANCE\nIF THEY STAY CLOSE THE BUST METER FILLS',
        check: (f, m) => (f.escapes > m.base.escapes ? 1 : 0),
        status: (f) => (f.pursuit ? 'ESCAPE THE POLICE' : 'GET READY'),
      },
    ],
    tip: 'IN FREE DRIVE ESCAPING PAYS CASH; GETTING BUSTED COSTS A FINE.',
  },
];

function laneName(x: number): string {
  return `LANE: ${x < -LANE ? 'LEFT' : x > LANE ? 'RIGHT' : 'MIDDLE'}`;
}

export interface SchoolEvents {
  stepDone: boolean;
  lessonDone: boolean;
  /** The lesson went back to its first step (busted in the police lesson). */
  restarted: boolean;
}

/** One lesson being driven. */
export class LessonRun {
  readonly lesson: Lesson;
  step = 0;
  progress = 0;
  done = false;
  private mem: StepMemory;

  constructor(readonly index: number) {
    this.lesson = LESSONS[index];
    this.mem = { n: 0, base: { nearMisses: 0, crashes: 0, escapes: 0 }, flag: false };
  }

  get text(): string {
    return this.done ? `LESSON PASSED!  ${this.lesson.tip}` : this.lesson.steps[this.step].text;
  }

  status(f: SchoolFrame): string {
    return this.done ? '' : this.lesson.steps[this.step].status(f, this.mem);
  }

  update(f: SchoolFrame): SchoolEvents {
    const ev: SchoolEvents = { stepDone: false, lessonDone: false, restarted: false };
    if (this.done) return ev;
    if (this.lesson.setup.police && f.busted) {
      this.step = 0;
      this.progress = 0;
      this.mem = { n: 0, base: { nearMisses: f.nearMisses, crashes: f.crashes, escapes: f.escapes }, flag: false };
      ev.restarted = true;
      return ev;
    }
    this.progress = this.lesson.steps[this.step].check(f, this.mem);
    if (this.progress >= 1) {
      ev.stepDone = true;
      this.step++;
      this.progress = 0;
      this.mem = { n: 0, base: { nearMisses: f.nearMisses, crashes: f.crashes, escapes: f.escapes }, flag: false };
      if (this.step >= this.lesson.steps.length) {
        this.step = this.lesson.steps.length - 1;
        this.done = true;
        ev.lessonDone = true;
      }
    }
    return ev;
  }
}

/** Marks a lesson passed in the save (kept in lesson order, no repeats). */
export function passLesson(done: string[], id: string): string[] {
  if (done.includes(id)) return done;
  return LESSONS.map((l) => l.id).filter((x) => x === id || done.includes(x));
}

/** Reads the passed lessons from a save: known lesson ids only. */
export function parseSchool(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return LESSONS.map((l) => l.id).filter((id) => raw.includes(id));
}

/** The first lesson not passed yet (0 if all are passed). */
export function nextLesson(done: string[]): number {
  const i = LESSONS.findIndex((l) => !done.includes(l.id));
  return i < 0 ? 0 : i;
}
