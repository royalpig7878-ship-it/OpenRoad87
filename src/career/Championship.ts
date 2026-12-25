/**
 * The American Highway Championship: five races on five roads against four rivals, with points for each place.
 *
 * The game's races are one-on-one (one rival car on the road), so a championship race is run that way too: the
 * points leader is the car on the road with you, and the other three drivers set times from their own pace
 * (slightly different every race). Your place is worked out from everyone's finishing times. No new racing AI.
 *
 * Progress is saved between races. Quitting in the middle of a race does not count; you simply run that race again.
 * After the fifth race the overall standings pay a prize, and a new championship can be started at any time.
 * Pure TypeScript (no Phaser) so it can be tested headless.
 */
import type { ChallengeDef } from '../arcade/Challenges';
import type { ArcadeResult } from '../arcade/ArcadeSession';
import type { TimeOfDay } from '../road/environments/EnvironmentTypes';
import type { WeatherKind } from '../systems/DynamicWeather';
import type { DifficultyName } from '../traffic/TrafficData';
import { Rng } from '../traffic/Rng';
import { RivalDef, getRival } from './Rivals';

export interface ChampEvent {
  name: string;
  env: string;
  km: number;
  traffic: DifficultyName;
  time?: TimeOfDay;
  weather?: WeatherKind;
  /** The fastest driver's average speed on this road, metres per second (twisty roads are slower). */
  pace: number;
}

export const CHAMP_NAME = 'AMERICAN HIGHWAY CHAMPIONSHIP';

export const CHAMP_EVENTS: ChampEvent[] = [
  { name: 'Mountain Pass Sprint', env: 'mountain', km: 3, traffic: 'easy', pace: 38 },
  { name: 'Countryside Grand Prix', env: 'country', km: 4, traffic: 'normal', time: 'sunset', pace: 45 },
  { name: 'Coastal Highway Challenge', env: 'coastal', km: 4, traffic: 'normal', weather: 'rain', pace: 36 },
  { name: 'Desert Speed Run', env: 'desert', km: 5, traffic: 'easy', pace: 45 },
  { name: 'Neon City Final', env: 'neon', km: 5, traffic: 'normal', pace: 37 },
];

/** The other four drivers (you are driver 0), and how fast each is against the road's pace (see ChampEvent.pace). */
export const FIELD = ['vinny', 'roxy', 'duke', 'nova'];
export const FIELD_PACE = [0.86, 0.9, 0.94, 0.98];
/** Each driver's pace changes by up to this share from race to race. */
const PACE_SPREAD = 0.03;

export const POINTS = [25, 18, 15, 12, 10];
/** Cash for each place in a race, and the prize for the overall standings. */
export const RACE_PAY = [1500, 900, 600, 300, 150];
export const PRIZE = [15000, 6000, 2500, 0, 0];
/**
 * The overall prize is paid in full only when you beat your best finish so far; finishing the same or lower again
 * pays this share of it (so replaying the championship is not a money farm: about what top replay jobs pay).
 */
export const REPEAT_PRIZE_FRACTION = 0.25;
/** Reputation needed to enter. */
export const CHAMP_MIN_REP = 150;

export interface ChampRun {
  /** Races run so far (0..5). */
  round: number;
  /** Points: you first, then the four drivers in FIELD order. */
  points: number[];
  /** Your place in each race run so far (0 = did not finish). */
  places: number[];
  seed: number;
}

export interface ChampState {
  run: ChampRun | null;
  /** Championships won, and your best overall place (null: never finished one). */
  wins: number;
  best: number | null;
  /** The last finished championship's final points, for the standings screen. */
  last: number[] | null;
}

export const emptyChamp = (): ChampState => ({ run: null, wins: 0, best: null, last: null });

export function startChampionship(s: ChampState, seed = Math.floor(Math.random() * 1e9)): ChampRun {
  s.run = { round: 0, points: [0, 0, 0, 0, 0], places: [], seed };
  return s.run;
}

/** Each driver's pace for this race (the same every time it is asked, so a re-run race is the same race). */
export function racePaces(run: ChampRun): number[] {
  const rng = new Rng((run.seed ^ Math.imul(run.round + 1, 2654435761)) >>> 0);
  const road = CHAMP_EVENTS[Math.min(run.round, CHAMP_EVENTS.length - 1)].pace;
  return FIELD_PACE.map((p) => road * p * (1 - PACE_SPREAD + rng.next() * 2 * PACE_SPREAD));
}

/** The driver on the road with you: the points leader among the four (the fastest one before any points). */
export function onTrack(run: ChampRun): number {
  let best = FIELD.length - 1;
  for (let i = 0; i < FIELD.length; i++) if (run.points[i + 1] > run.points[best + 1]) best = i;
  return best;
}

/** The rival on the road, at the pace they race at today (they push a little, much less than in a rival race). */
export function fieldRival(run: ChampRun): RivalDef {
  const i = onTrack(run);
  return { ...getRival(FIELD[i]), pace: racePaces(run)[i], push: 0.06 };
}

/** The race as an event for the drive scene: to a finish line, with the rival on the road and the field timed. */
export function champEventDef(run: ChampRun): ChallengeDef {
  const e = CHAMP_EVENTS[run.round];
  const D = e.km * 1000;
  return {
    id: `champ_${run.round}`, name: e.name, kind: 'time_trial', blurb: `${CHAMP_NAME} - RACE ${run.round + 1} OF ${CHAMP_EVENTS.length}`,
    env: e.env, timeLimit: Math.round(D / 22) + 20, targetM: D, trafficLevel: e.traffic, weather: e.weather, time: e.time,
    rival: FIELD[onTrack(run)], field: true,
    medals: { bronze: D, silver: Math.round(D * 1.4), gold: Math.round(D * 1.9) },
  };
}

/** Where you are right now: 1 + drivers ahead of you (the rival on the road by their real distance, the others by pace). */
export function livePlace(run: ChampRun, elapsedS: number, youM: number, rivalM: number): number {
  const paces = racePaces(run);
  const track = onTrack(run);
  return 1 + paces.filter((p, i) => (i === track ? rivalM : p * elapsedS) > youM).length;
}

export interface RaceRow {
  /** -1 = you, else index into FIELD. */
  who: number;
  timeS: number | null;
  place: number;
  points: number;
}

export interface RoundOutcome {
  round: number;
  /** Your place (1..5), or 0 if you did not finish. */
  place: number;
  rows: RaceRow[];
  cash: number;
  /** Points after the race: you first, then the field. */
  points: number[];
  /** Set after the last race: your overall place and the prize. */
  final: { place: number; prize: number; repeat: boolean } | null;
}

/** Overall order by points: indexes into the points array (0 = you), best first. Ties go to the better last race. */
export function standings(points: number[]): number[] {
  return points.map((_, i) => i).sort((a, b) => points[b] - points[a] || a - b);
}

/**
 * Scores a finished race: your time against the field's, points and cash for each place. A run that did not
 * reach the finish (crash, out of fuel, busted, time up) scores no points. `rivalM`: how far the rival on the road
 * had got when the race ended. Moves on to the next race.
 */
export function finishRound(s: ChampState, profile: { money: number }, result: ArcadeResult, rivalM?: number): RoundOutcome {
  const run = s.run!;
  const e = CHAMP_EVENTS[run.round];
  const D = e.km * 1000;
  const paces = racePaces(run);
  const track = onTrack(run);
  const finished = result.success && result.outcome === 'complete';
  // The rival on the road: their real finishing time, or (if you finished first) the rest of the way at their pace.
  const roadTime = result.rivalTimeS ?? (rivalM !== undefined ? result.timeS + Math.max(0, D - rivalM) / paces[track] : D / paces[track]);
  const field = FIELD.map((_, i) => ({ who: i, timeS: i === track ? roadTime : D / paces[i] }));
  const all = [...field, { who: -1, timeS: finished ? result.timeS : Infinity }].sort((a, b) => a.timeS - b.timeS || a.who - b.who);
  const rows: RaceRow[] = all.map((r, k) => ({ who: r.who, timeS: Number.isFinite(r.timeS) ? Math.round(r.timeS * 10) / 10 : null, place: k + 1, points: r.who === -1 && !finished ? 0 : POINTS[k] }));
  for (const r of rows) run.points[r.who + 1] += r.points;
  const mine = rows.find((r) => r.who === -1)!;
  const place = finished ? mine.place : 0;
  run.places.push(place);
  const cash = finished ? RACE_PAY[mine.place - 1] : 0;
  profile.money += cash;
  run.round++;
  let final: RoundOutcome['final'] = null;
  if (run.round >= CHAMP_EVENTS.length) {
    const overall = standings(run.points).indexOf(0) + 1;
    const better = s.best === null || overall < s.best;
    const prize = better ? PRIZE[overall - 1] : Math.round((PRIZE[overall - 1] * REPEAT_PRIZE_FRACTION) / 50) * 50;
    profile.money += prize;
    if (overall === 1) s.wins++;
    s.best = s.best === null ? overall : Math.min(s.best, overall);
    s.last = [...run.points];
    s.run = null;
    final = { place: overall, prize, repeat: !better };
  }
  return { round: run.round - 1, place, rows, cash, points: [...(s.run?.points ?? s.last!)], final };
}

export const driverName = (who: number): string => (who < 0 ? 'YOU' : getRival(FIELD[who]).name);
export const ordinal = (n: number): string => (n === 1 ? '1ST' : n === 2 ? '2ND' : n === 3 ? '3RD' : `${n}TH`);

/** Reads saved championship progress defensively. */
export function parseChamp(raw: unknown): ChampState {
  const out = emptyChamp();
  if (typeof raw !== 'object' || raw === null) return out;
  const r = raw as Record<string, unknown>;
  const nat = (v: unknown, hi: number) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.min(hi, Math.floor(v)) : 0);
  out.wins = nat(r.wins, 1e6);
  out.best = typeof r.best === 'number' && r.best >= 1 && r.best <= 5 ? Math.floor(r.best) : null;
  const pts = (v: unknown) => (Array.isArray(v) && v.length === 5 ? v.map((x) => nat(x, 1000)) : null);
  out.last = pts(r.last);
  const run = r.run as Record<string, unknown> | null | undefined;
  if (run && typeof run === 'object') {
    const points = pts(run.points);
    const round = nat(run.round, CHAMP_EVENTS.length);
    if (points && round < CHAMP_EVENTS.length) {
      const places = Array.isArray(run.places) ? run.places.slice(0, round).map((x) => nat(x, 5)) : [];
      while (places.length < round) places.push(0);
      out.run = { round, points, places, seed: nat(run.seed, 2 ** 31) };
    }
  }
  return out;
}
