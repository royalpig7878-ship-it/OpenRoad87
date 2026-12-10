import { ChallengeDef, ChallengeKind } from '../arcade/Challenges';
import { kphToMph } from '../systems/units';
import type { ArcadeResult } from '../arcade/ArcadeSession';
import { getRival } from './Rivals';
import { DifficultyName } from '../traffic/TrafficData';

/** What a car must be able to do to take a job (checked against the car with its upgrades). */
export interface JobRequirements {
  minTopSpeedKph?: number;
  minAcceleration?: number;
  minHandling?: number;
  minFuelCapacity?: number;
  minToughness?: number;
}

export type Chapter = 'rookie' | 'courier' | 'driver' | 'ace' | 'legend' | 'neon' | 'rivals' | 'daily';
export const CHAPTERS: { id: Chapter; name: string; blurb: string }[] = [
  { id: 'rookie', name: 'ROOKIE', blurb: 'Everybody starts somewhere.' },
  { id: 'courier', name: 'COURIER', blurb: 'Word gets around. Busier roads, better pay.' },
  { id: 'driver', name: 'DRIVER', blurb: 'Longer hauls. Your car starts to matter.' },
  { id: 'ace', name: 'ACE', blurb: 'Heavy traffic and serious police.' },
  { id: 'legend', name: 'LEGEND', blurb: 'Only the very best get these calls.' },
  { id: 'neon', name: 'NEON CITY', blurb: 'The city that never sleeps pays best after dark.' },
  { id: 'rivals', name: 'RIVALS', blurb: 'Five racers stand between you and the crown.' },
  { id: 'daily', name: 'DAILY', blurb: 'Three new jobs every day, with bonus pay.' },
];
const TIER_CHAPTER: Chapter[] = ['rookie', 'rookie', 'courier', 'driver', 'ace', 'legend'];

/** Bonus goals: no crashes, enough near misses, or touching a top speed. */
export type BonusGoal = { kind: 'clean' } | { kind: 'near'; count: number } | { kind: 'speed'; kph: number };

export const bonusText = (b: BonusGoal): string =>
  b.kind === 'clean' ? 'HIT NO CARS' : b.kind === 'near' ? `${b.count} NEAR MISSES` : `REACH ${Math.round(kphToMph(b.kph))} MPH`;

export const bonusMet = (b: BonusGoal, r: ArcadeResult): boolean =>
  r.success && (b.kind === 'clean' ? r.crashes === 0 : b.kind === 'near' ? r.nearMisses >= b.count : (r.topKph ?? 0) >= b.kph);

/** A career job: a client, an arcade-style event with its own rules, requirements and pay. */
export interface JobDef {
  id: string;
  name: string;
  client: string;
  blurb: string;
  /** 1 (easy) .. 5 (elite). Higher tiers need more reputation. */
  tier: number;
  /** Reputation needed before the job appears as available. */
  minRep: number;
  requirements: JobRequirements;
  /** Cash for a bronze result; silver and gold pay more. */
  pay: number;
  /** Which page of the job board it is on. */
  chapter: Chapter;
  /** An extra goal that pays a bonus the first time you manage it. */
  bonus: BonusGoal;
  /** The rules the event runs under (the same engine as arcade challenges). */
  challenge: ChallengeDef;
}

export const MEDAL_PAY_MULT = { none: 0, bronze: 1, silver: 1.3, gold: 1.7 } as const;
/** Replaying a job you have already cleared pays this fraction. */
export const REPLAY_PAY_FRACTION = 0.6;
/** First-time clears pay a bonus. */
export const FIRST_CLEAR_BONUS = 1.25;

const TIER_REP = [0, 0, 50, 150, 300, 500];

/** Average speed (m/s) a delivery's clock allows for, by traffic: busier roads are slower, so they get more time. */
const TRIAL_PACE: Record<DifficultyName, number> = { easy: 32, normal: 32, hard: 31, extreme: 30 };

interface TrialOpts { id: string; name: string; client: string; blurb: string; tier: number; env: string; km: number; traffic: DifficultyName; pay: number; req?: JobRequirements; bonus?: BonusGoal; chapter?: Chapter; minRep?: number }

/** A point-to-point run to a finish gate. */
export function trial(o: TrialOpts): JobDef {
  const D = o.km * 1000;
  return {
    id: o.id, name: o.name, client: o.client, blurb: o.blurb, tier: o.tier, minRep: o.minRep ?? TIER_REP[o.tier], requirements: o.req ?? {}, pay: o.pay, chapter: o.chapter ?? TIER_CHAPTER[o.tier], bonus: o.bonus ?? BONUS[o.id] ?? { kind: 'clean' },
    challenge: {
      id: `job_${o.id}`, name: o.name, kind: 'time_trial', blurb: o.blurb, env: o.env, timeLimit: Math.round(D / (TRIAL_PACE[o.traffic] + o.tier * 0.6)) + 8, targetM: D, trafficLevel: o.traffic,
      medals: { bronze: D, silver: Math.round(D * (1.3 + 0.04 * o.tier)), gold: Math.round(D * (1.7 + 0.06 * o.tier)) },
    },
  };
}

interface SimpleOpts { id: string; name: string; client: string; blurb: string; tier: number; kind: Exclude<ChallengeKind, 'time_trial'>; env: string; time: number; traffic: DifficultyName; pay: number; medals: [number, number, number]; req?: JobRequirements; extra?: Partial<ChallengeDef>; bonus?: BonusGoal; chapter?: Chapter; minRep?: number }

function simple(o: SimpleOpts): JobDef {
  return {
    id: o.id, name: o.name, client: o.client, blurb: o.blurb, tier: o.tier, minRep: o.minRep ?? TIER_REP[o.tier], requirements: o.req ?? {}, pay: o.pay, chapter: o.chapter ?? TIER_CHAPTER[o.tier], bonus: o.bonus ?? BONUS[o.id] ?? { kind: 'clean' },
    challenge: { id: `job_${o.id}`, name: o.name, kind: o.kind, blurb: o.blurb, env: o.env, timeLimit: o.time, trafficLevel: o.traffic, medals: { bronze: o.medals[0], silver: o.medals[1], gold: o.medals[2] }, ...o.extra },
  };
}

/** Bonus goals that are not simply "hit no cars". */
const BONUS: Record<string, BonusGoal> = {
  pizza: { kind: 'near', count: 3 }, cruise: { kind: 'speed', kph: 185 }, rushhour: { kind: 'near', count: 8 }, parts: { kind: 'speed', kph: 190 },
  express: { kind: 'near', count: 5 }, freight: { kind: 'near', count: 8 }, marathon: { kind: 'near', count: 15 }, passrace: { kind: 'near', count: 8 },
  royale: { kind: 'speed', kph: 250 }, grandtour: { kind: 'near', count: 12 },
  synthwave: { kind: 'near', count: 8 }, midnight: { kind: 'near', count: 12 }, gridrunner: { kind: 'speed', kph: 250 },
};

/** A head-to-head race against a rival, to a finish gate. */
function race(rivalId: string, tier: number, env: string, km: number, traffic: DifficultyName, pay: number): JobDef {
  const r = getRival(rivalId);
  const job = trial({ id: `rival_${rivalId}`, name: `Race: ${r.name}`, client: r.name, blurb: `"${r.intro}"`, tier, chapter: 'rivals', env, km, traffic, pay, bonus: { kind: 'clean' } });
  job.challenge.rival = rivalId;
  return job;
}

export const JOBS: JobDef[] = [
  // ---- Tier 1: Rookie ----
  trial({ id: 'pizza', name: 'Pizza Express', client: 'LUIGI\'S PIZZERIA', blurb: 'A hot order needs to cross the mountain before it goes cold. 1.2 miles, no excuses.', tier: 1, env: 'mountain', km: 2, traffic: 'easy', pay: 400 }),
  simple({ id: 'mail', name: 'Mail Run', client: 'POSTAL SERVICE', blurb: 'Hit every checkpoint to keep the sorting office on schedule.', tier: 1, kind: 'checkpoint', env: 'country', time: 45, traffic: 'easy', pay: 450, medals: [6000, 10500, 15000], extra: { maxTimeS: 150, checkpoint: { everyM: 800, bonusS: 11 } } }),
  simple({ id: 'cruise', name: 'Weekend Cruise', client: 'RICH TOURIST', blurb: 'Show a visitor the countryside. Cover as much road as you can in 90 seconds.', tier: 1, kind: 'distance', env: 'country', time: 90, traffic: 'easy', pay: 350, medals: [2500, 3300, 4800] }),
  // ---- Tier 2: Courier (rep 50) ----
  trial({ id: 'parts', name: 'Parts Delivery', client: 'GARAGE 9', blurb: 'A race team needs a gearbox at the finish of the forest road. 1.9 miles.', tier: 2, env: 'forest', km: 3, traffic: 'normal', pay: 900, req: { minTopSpeedKph: 200 } }),
  simple({ id: 'rushhour', name: 'Rush Hour Courier', client: 'DOWNTOWN LEGAL', blurb: 'Weave through heavy traffic with documents on the seat. Survive 60 seconds.', tier: 2, kind: 'survival', env: 'mountain', time: 60, traffic: 'hard', pay: 950, medals: [1000, 1700, 3900] }),
  simple({ id: 'dodge', name: 'Patrol Dodge', client: 'NO QUESTIONS ASKED', blurb: 'Highway Patrol is already behind you. Lose them in the forest.', tier: 2, kind: 'police_escape', env: 'forest', time: 120, traffic: 'normal', pay: 1000, medals: [4500, 7700, 8700], extra: { police: { level: 1, startPursuit: true, tune: { topKph: 145, accel: 10, bustTime: 7 } } } }),
  // ---- Tier 3: Driver (rep 150) ----
  trial({ id: 'freight', name: 'Overnight Freight', client: 'NIGHTHAULER INC', blurb: 'A long night run on the expressway. You will want a big tank. 2.5 miles.', tier: 3, env: 'night', km: 4, traffic: 'normal', pay: 1800, req: { minFuelCapacity: 55 } }),
  simple({ id: 'express', name: 'Coastal Express', client: 'SEASIDE HOTEL', blurb: 'Keep above 100 mph along the coast to make the dinner reservation.', tier: 3, kind: 'high_speed', env: 'coastal', time: 110, traffic: 'easy', pay: 1900, medals: [2500, 4200, 6000], req: { minTopSpeedKph: 230 }, extra: { speed: { minKph: 160, meterS: 12 } } }),
  simple({ id: 'hotwheels', name: 'Desert Dash', client: 'DUSTY\'S PARTS', blurb: 'Gate to gate across the desert. You need a car that jumps off the line.', tier: 3, kind: 'checkpoint', env: 'desert', time: 50, traffic: 'normal', pay: 1700, medals: [4500, 10000, 17000], req: { minAcceleration: 24 }, extra: { maxTimeS: 200, checkpoint: { everyM: 1000, bonusS: 16 } } }),
  // ---- Tier 4: Ace (rep 300) ----
  trial({ id: 'passrace', name: 'Mountain Pass Race', client: 'ALPINE RACING CLUB', blurb: 'Twisty and tight. 2.5 miles against a hard clock, in heavy traffic. Handling matters.', tier: 4, env: 'mountain', km: 4, traffic: 'hard', pay: 3200, req: { minHandling: 0.85 } }),
  simple({ id: 'intercept', name: 'Interceptor Evasion', client: 'ANONYMOUS CLIENT', blurb: 'Interceptors are on you. Run for the forest and lose them.', tier: 4, kind: 'police_escape', env: 'forest', time: 120, traffic: 'normal', pay: 3400, medals: [4500, 7800, 9200], req: { minTopSpeedKph: 245 }, extra: { police: { level: 3, startPursuit: true, tune: { topKph: 160, accel: 12, bustTime: 7 } } } }),
  simple({ id: 'marathon', name: 'Desert Marathon', client: 'EXPEDITION CO.', blurb: 'The longest haul: 200 seconds across the desert with only one tank.', tier: 4, kind: 'distance', env: 'desert', time: 200, traffic: 'normal', pay: 3000, medals: [4000, 6000, 12000], req: { minFuelCapacity: 65 } }),
  // ---- Tier 5: Legend (rep 500) ----
  simple({ id: 'royale', name: 'Redline Royale', client: 'THE SYNDICATE', blurb: 'Stay above 103 mph on the coast. Only the fastest cars survive this.', tier: 5, kind: 'high_speed', env: 'coastal', time: 120, traffic: 'easy', pay: 6000, medals: [3000, 4800, 7000], req: { minTopSpeedKph: 270 }, extra: { speed: { minKph: 165, meterS: 14 } } }),
  simple({ id: 'elite', name: 'Elite Pursuit', client: 'FEDERAL TASK FORCE', blurb: 'The Elite Pursuit Unit wants you. Only a tuned supercar can outrun them.', tier: 5, kind: 'police_escape', env: 'mountain', time: 120, traffic: 'normal', pay: 6500, medals: [4500, 8000, 9500], req: { minTopSpeedKph: 320 }, extra: { police: { level: 4, startPursuit: true, tune: { topKph: 178, accel: 14, bustTime: 6.5 } } } }),
  trial({ id: 'grandtour', name: 'Grand Tour', client: 'MAGAZINE TEST DRIVE', blurb: 'Nearly four hard miles at night. Fast, tough and grippy: the ultimate road test.', tier: 5, env: 'night', km: 6, traffic: 'hard', pay: 5800, req: { minTopSpeedKph: 275, minHandling: 0.95, minToughness: 1.15 } }),
  // ---- Neon City (opens at rep 200) ----
  trial({ id: 'synthwave', name: 'Synthwave Special', client: 'FM 87.5 NEON', blurb: 'The midnight DJ left the master tape at home. 2.2 miles to the station before the song ends.', tier: 3, chapter: 'neon', minRep: 200, env: 'neon', km: 3.5, traffic: 'normal', pay: 2200 }),
  simple({ id: 'tokens', name: 'Token Run', client: 'PIXEL PALACE ARCADE', blurb: 'Every arcade in the city is out of tokens. Hit the gates and keep the machines humming.', tier: 3, chapter: 'neon', minRep: 220, kind: 'checkpoint', env: 'neon', time: 50, traffic: 'normal', pay: 2100, medals: [4500, 10000, 17000], extra: { maxTimeS: 200, checkpoint: { everyM: 1000, bonusS: 16 } } }),
  simple({ id: 'midnight', name: 'Midnight Rush', client: 'CLUB LASER', blurb: 'The band is stuck across town and the streets are packed. Survive 75 seconds of the worst traffic in the city.', tier: 4, chapter: 'neon', kind: 'survival', env: 'neon', time: 75, traffic: 'extreme', pay: 3800, medals: [1000, 2700, 7000] }),
  simple({ id: 'hologram', name: 'Hologram Heist', client: 'A VOICE ON THE PHONE', blurb: 'Do not ask what is in the case. Interceptors already know. Lose them under the lights.', tier: 4, chapter: 'neon', kind: 'police_escape', env: 'neon', time: 120, traffic: 'normal', pay: 4000, medals: [4500, 7800, 9200], req: { minTopSpeedKph: 245 }, extra: { police: { level: 3, startPursuit: true, tune: { topKph: 162, accel: 12, bustTime: 7 } } } }),
  simple({ id: 'gridrunner', name: 'Grid Runner', client: 'MEGACORP', blurb: 'A data chip that melts if you drop below 103 mph. Light up the grid.', tier: 5, chapter: 'neon', kind: 'high_speed', env: 'neon', time: 120, traffic: 'easy', pay: 7000, medals: [3000, 4800, 7000], req: { minTopSpeedKph: 270 }, extra: { speed: { minKph: 165, meterS: 14 } } }),
  // ---- Rivals: one for each rank ----
  race('dusty', 1, 'country', 2, 'easy', 700),
  race('vinny', 2, 'forest', 2.5, 'normal', 1500),
  race('roxy', 3, 'coastal', 3, 'normal', 2800),
  race('duke', 4, 'desert', 4, 'normal', 5000),
  race('nova', 5, 'neon', 5, 'hard', 12000),
];
export const getJob = (id: string): JobDef | undefined => JOBS.find((j) => j.id === id);
