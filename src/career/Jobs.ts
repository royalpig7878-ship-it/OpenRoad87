import { ChallengeDef, ChallengeKind } from '../arcade/Challenges';
import { kphToMph } from '../systems/units';
import type { ArcadeResult } from '../arcade/ArcadeSession';
import { getRival } from './Rivals';
import { DifficultyName } from '../traffic/TrafficData';
import type { WeatherKind } from '../systems/DynamicWeather';
import type { TimeOfDay } from '../road/environments/EnvironmentTypes';
import type { PoliceLevel } from '../police/PoliceData';

/** What a car must be able to do to take a job (checked against the car with its upgrades). */
export interface JobRequirements {
  minTopSpeedKph?: number;
  minAcceleration?: number;
  minHandling?: number;
  minFuelCapacity?: number;
  minToughness?: number;
}

export type Chapter = 'rookie' | 'courier' | 'driver' | 'ace' | 'legend' | 'neon' | 'rivals' | 'underground' | 'daily';
export const CHAPTERS: { id: Chapter; name: string; blurb: string }[] = [
  { id: 'rookie', name: 'ROOKIE', blurb: 'Everybody starts somewhere.' },
  { id: 'courier', name: 'COURIER', blurb: 'Word gets around. Busier roads, better pay.' },
  { id: 'driver', name: 'DRIVER', blurb: 'Longer hauls. Your car starts to matter.' },
  { id: 'ace', name: 'ACE', blurb: 'Heavy traffic and serious police.' },
  { id: 'legend', name: 'LEGEND', blurb: 'Only the very best get these calls.' },
  { id: 'neon', name: 'NEON CITY', blurb: 'The city that never sleeps pays best after dark.' },
  { id: 'rivals', name: 'RIVALS', blurb: 'Five racers stand between you and the crown.' },
  { id: 'underground', name: 'UNDERGROUND', blurb: 'Back-road races for a cash prize. You pay to enter.' },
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
  /** Added with the second wave of jobs: kept out of the daily-job pool, so each day's jobs stay as they were. */
  special?: boolean;
  /** Underground races: paid when the race starts (never if you cannot start), and not given back. */
  entryFee?: number;
  /** Underground races: beat this rival in their main race first. */
  needsRival?: string;
  /** A short label for the job type on the board (getaway, stunt...). */
  label?: string;
}

export const MEDAL_PAY_MULT = { none: 0, bronze: 1, silver: 1.3, gold: 1.7 } as const;
/** Replaying a job you have already cleared pays this fraction. */
export const REPLAY_PAY_FRACTION = 0.6;
/** First-time clears pay a bonus. */
export const FIRST_CLEAR_BONUS = 1.25;

const TIER_REP = [0, 0, 50, 150, 300, 500];

/** Average speed (m/s) a delivery's clock allows for, by traffic: busier roads are slower, so they get more time. */
const TRIAL_PACE: Record<DifficultyName, number> = { easy: 32, normal: 32, hard: 31, extreme: 30 };

interface TrialOpts { id: string; name: string; client: string; blurb: string; tier: number; env: string; km: number; traffic: DifficultyName; pay: number; req?: JobRequirements; bonus?: BonusGoal; chapter?: Chapter; minRep?: number; pace?: number }

/** A point-to-point run to a finish gate. */
export function trial(o: TrialOpts): JobDef {
  const D = o.km * 1000;
  return {
    id: o.id, name: o.name, client: o.client, blurb: o.blurb, tier: o.tier, minRep: o.minRep ?? TIER_REP[o.tier], requirements: o.req ?? {}, pay: o.pay, chapter: o.chapter ?? TIER_CHAPTER[o.tier], bonus: o.bonus ?? BONUS[o.id] ?? { kind: 'clean' },
    challenge: {
      id: `job_${o.id}`, name: o.name, kind: 'time_trial', blurb: o.blurb, env: o.env, timeLimit: Math.round(D / (o.pace ?? TRIAL_PACE[o.traffic] + o.tier * 0.6)) + 8, targetM: D, trafficLevel: o.traffic,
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

/** Extra rules for the second wave of jobs. */
interface SpecialOpts { weather?: WeatherKind; time?: TimeOfDay; noTraffic?: boolean; minNearMisses?: number; police?: { level: number; tune?: Partial<PoliceLevel> }; label: string }

/** Marks a job as one of the second wave and adds its conditions. */
function special(job: JobDef, o: SpecialOpts): JobDef {
  const c = job.challenge;
  if (o.weather) c.weather = o.weather;
  if (o.time) c.time = o.time;
  if (o.noTraffic) c.noTraffic = true;
  if (o.minNearMisses !== undefined) c.minNearMisses = o.minNearMisses;
  if (o.police) c.police = { level: o.police.level, startPursuit: true, tune: o.police.tune };
  return { ...job, special: true, label: o.label };
}

/** Getaway: the police are on you from the start; reach the drop-off before the clock runs out. Busted = failed. */
const getaway = (o: TrialOpts & { level: number; tune: Partial<PoliceLevel>; time?: TimeOfDay; weather?: WeatherKind }) =>
  special(trial({ ...o, pace: (o.pace ?? 30) }), { label: 'GETAWAY', police: { level: o.level, tune: o.tune }, time: o.time, weather: o.weather });

/** Stunt run: reach the finish with enough near misses. */
const stunt = (o: TrialOpts & { near: number; time?: TimeOfDay; weather?: WeatherKind }) =>
  special(trial({ ...o, bonus: o.bonus ?? { kind: 'speed', kph: 200 } }), { label: 'STUNT', minNearMisses: o.near, time: o.time, weather: o.weather });

/** Endurance: a long haul in hard conditions. */
const endurance = (o: TrialOpts & { time?: TimeOfDay; weather?: WeatherKind }) =>
  special(trial({ ...o, pace: o.pace ?? 28 }), { label: 'ENDURANCE', time: o.time, weather: o.weather });

/** Time attack: an empty road in fixed conditions, so every run is comparable. Medals are for time. */
const timeAttack = (o: TrialOpts & { time: TimeOfDay; weather: WeatherKind }) =>
  special(trial({ ...o, pace: o.pace ?? 37 }), { label: 'TIME ATTACK', noTraffic: true, time: o.time, weather: o.weather });

/** Underground: a race against a rival you have already beaten, on a different road and in different conditions, for a prize. */
function underground(rivalId: string, o: { id: string; name: string; tier: number; env: string; km: number; traffic: DifficultyName; prize: number; fee: number; time?: TimeOfDay; weather?: WeatherKind; minRep: number }): JobDef {
  const r = getRival(rivalId);
  const job = trial({ id: o.id, name: o.name, client: r.name, blurb: `${r.name} races for money. Pay $${o.fee.toLocaleString('en-US')} to enter (not given back); beat ${r.name} to the line to win the prize.`, tier: o.tier, chapter: 'underground', env: o.env, km: o.km, traffic: o.traffic, pay: o.prize, bonus: { kind: 'clean' }, minRep: o.minRep });
  job.challenge.rival = rivalId;
  return { ...special(job, { label: 'STREET RACE', time: o.time, weather: o.weather }), entryFee: o.fee, needsRival: rivalId };
}

export const JOBS: JobDef[] = [
  // ---- Tier 1: Rookie ----
  trial({ id: 'pizza', name: 'Pizza Express', client: 'LUIGI\'S PIZZERIA', blurb: 'A hot order needs to cross the mountain before it goes cold. 1.2 miles, no excuses.', tier: 1, env: 'mountain', km: 2, traffic: 'easy', pay: 400 }),
  simple({ id: 'mail', name: 'Mail Run', client: 'POSTAL SERVICE', blurb: 'Hit every checkpoint to keep the sorting office on schedule.', tier: 1, kind: 'checkpoint', env: 'country', time: 45, traffic: 'easy', pay: 450, medals: [6000, 10500, 15000], extra: { maxTimeS: 150, checkpoint: { everyM: 800, bonusS: 11 } } }),
  simple({ id: 'cruise', name: 'Weekend Cruise', client: 'RICH TOURIST', blurb: 'Show a visitor the countryside. Cover as much road as you can in 90 seconds.', tier: 1, kind: 'distance', env: 'country', time: 90, traffic: 'easy', pay: 350, medals: [2000, 3300, 4800] }),
  // ---- Tier 2: Courier (rep 50) ----
  trial({ id: 'parts', name: 'Parts Delivery', client: 'GARAGE 9', blurb: 'A race team needs a gearbox at the finish of the forest road. 1.9 miles.', tier: 2, env: 'forest', km: 3, traffic: 'normal', pay: 900, req: { minTopSpeedKph: 200 } }),
  simple({ id: 'rushhour', name: 'Rush Hour Courier', client: 'DOWNTOWN LEGAL', blurb: 'Weave through heavy traffic with documents on the seat. Survive 60 seconds.', tier: 2, kind: 'survival', env: 'mountain', time: 60, traffic: 'hard', pay: 950, medals: [1000, 1700, 3900] }),
  simple({ id: 'dodge', name: 'Patrol Dodge', client: 'NO QUESTIONS ASKED', blurb: 'Highway Patrol is already behind you. Lose them in the forest.', tier: 2, kind: 'police_escape', env: 'forest', time: 120, traffic: 'normal', pay: 1000, medals: [4500, 7700, 8700], extra: { police: { level: 1, startPursuit: true, tune: { topKph: 145, accel: 10, bustTime: 7 } } } }),
  // ---- Tier 3: Driver (rep 150) ----
  trial({ id: 'freight', name: 'Overnight Freight', client: 'NIGHTHAULER INC', blurb: 'A long night run on the expressway. You will want a big tank. 2.5 miles.', tier: 3, env: 'night', km: 4, traffic: 'normal', pay: 1800, req: { minFuelCapacity: 55 } }),
  simple({ id: 'express', name: 'Coastal Express', client: 'SEASIDE HOTEL', blurb: 'Keep above 100 mph along the coast to make the dinner reservation.', tier: 3, kind: 'high_speed', env: 'coastal', time: 110, traffic: 'easy', pay: 1900, medals: [2500, 4200, 6000], req: { minTopSpeedKph: 230 }, extra: { speed: { minKph: 160, meterS: 20 } } }),
  simple({ id: 'hotwheels', name: 'Desert Dash', client: 'DUSTY\'S PARTS', blurb: 'Gate to gate across the desert. You need a car that jumps off the line.', tier: 3, kind: 'checkpoint', env: 'desert', time: 50, traffic: 'normal', pay: 1700, medals: [4500, 10000, 17000], req: { minAcceleration: 24 }, extra: { maxTimeS: 200, checkpoint: { everyM: 1000, bonusS: 16 } } }),
  // ---- Tier 4: Ace (rep 300) ----
  trial({ id: 'passrace', name: 'Mountain Pass Race', client: 'ALPINE RACING CLUB', blurb: 'Twisty and tight. 2.5 miles against a hard clock, in heavy traffic. Handling matters.', tier: 4, env: 'mountain', km: 4, traffic: 'hard', pay: 3200, req: { minHandling: 0.85 } }),
  simple({ id: 'intercept', name: 'Interceptor Evasion', client: 'ANONYMOUS CLIENT', blurb: 'Interceptors are on you. Run for the forest and lose them.', tier: 4, kind: 'police_escape', env: 'forest', time: 120, traffic: 'normal', pay: 3400, medals: [4500, 7800, 9200], req: { minTopSpeedKph: 245 }, extra: { police: { level: 3, startPursuit: true, tune: { topKph: 160, accel: 12, bustTime: 7 } } } }),
  simple({ id: 'marathon', name: 'Desert Marathon', client: 'EXPEDITION CO.', blurb: 'The longest haul: 200 seconds across the desert with only one tank.', tier: 4, kind: 'distance', env: 'desert', time: 200, traffic: 'normal', pay: 3000, medals: [4000, 6000, 12000], req: { minFuelCapacity: 65 } }),
  // ---- Tier 5: Legend (rep 500) ----
  simple({ id: 'royale', name: 'Redline Royale', client: 'THE SYNDICATE', blurb: 'Stay above 103 mph on the coast. Only the fastest cars survive this.', tier: 5, kind: 'high_speed', env: 'coastal', time: 120, traffic: 'easy', pay: 6000, medals: [3000, 4800, 7000], req: { minTopSpeedKph: 270 }, extra: { speed: { minKph: 165, meterS: 22 } } }),
  simple({ id: 'elite', name: 'Elite Pursuit', client: 'FEDERAL TASK FORCE', blurb: 'The Elite Pursuit Unit wants you. Only a tuned supercar can outrun them.', tier: 5, kind: 'police_escape', env: 'mountain', time: 120, traffic: 'normal', pay: 6500, medals: [4500, 8000, 9500], req: { minTopSpeedKph: 320 }, extra: { police: { level: 4, startPursuit: true, tune: { topKph: 178, accel: 14, bustTime: 6.5 } } } }),
  trial({ id: 'grandtour', name: 'Grand Tour', client: 'MAGAZINE TEST DRIVE', blurb: 'Nearly four hard miles at night. Fast, tough and grippy: the ultimate road test.', tier: 5, env: 'night', km: 6, traffic: 'hard', pay: 5800, req: { minTopSpeedKph: 275, minHandling: 0.95, minToughness: 1.15 } }),
  // ---- Neon City (opens at rep 200) ----
  trial({ id: 'synthwave', name: 'Synthwave Special', client: 'FM 87.5 NEON', blurb: 'The midnight DJ left the master tape at home. 2.2 miles to the station before the song ends.', tier: 3, chapter: 'neon', minRep: 200, env: 'neon', km: 3.5, traffic: 'normal', pay: 2200 }),
  simple({ id: 'tokens', name: 'Token Run', client: 'PIXEL PALACE ARCADE', blurb: 'Every arcade in the city is out of tokens. Hit the gates and keep the machines humming.', tier: 3, chapter: 'neon', minRep: 220, kind: 'checkpoint', env: 'neon', time: 50, traffic: 'normal', pay: 2100, medals: [4500, 10000, 17000], extra: { maxTimeS: 200, checkpoint: { everyM: 1000, bonusS: 16 } } }),
  simple({ id: 'midnight', name: 'Midnight Rush', client: 'CLUB LASER', blurb: 'The band is stuck across town and the streets are packed. Survive 75 seconds of the worst traffic in the city.', tier: 4, chapter: 'neon', kind: 'survival', env: 'neon', time: 75, traffic: 'extreme', pay: 3800, medals: [1000, 2700, 7000] }),
  simple({ id: 'hologram', name: 'Hologram Heist', client: 'A VOICE ON THE PHONE', blurb: 'Do not ask what is in the case. Interceptors already know. Lose them under the lights.', tier: 4, chapter: 'neon', kind: 'police_escape', env: 'neon', time: 120, traffic: 'normal', pay: 4000, medals: [4500, 7800, 9200], req: { minTopSpeedKph: 245 }, extra: { police: { level: 3, startPursuit: true, tune: { topKph: 162, accel: 12, bustTime: 7 } } } }),
  simple({ id: 'gridrunner', name: 'Grid Runner', client: 'MEGACORP', blurb: 'A data chip that melts if you drop below 103 mph. Light up the grid.', tier: 5, chapter: 'neon', kind: 'high_speed', env: 'neon', time: 120, traffic: 'easy', pay: 7000, medals: [3000, 4800, 7000], req: { minTopSpeedKph: 270 }, extra: { speed: { minKph: 165, meterS: 22 } } }),
  // ---- Second wave: new kinds of job, each changing at least two things (goal, road, traffic, weather, time, police, car) ----
  stunt({ id: 'showoff', name: 'Show-Off Run', client: 'COUNTY FAIR', blurb: 'The fair wants a thrill: weave close past 4 cars on the way to the gate. 1.2 miles.', tier: 1, env: 'country', km: 2, traffic: 'normal', pay: 450, near: 4, time: 'sunset' }),
  getaway({ id: 'bankrun', name: 'Bank Run Getaway', client: 'A NERVOUS MAN', blurb: 'Highway Patrol is already on you. Reach the drop-off 1.9 miles down the road. Busted = no pay.', tier: 2, env: 'country', km: 3, traffic: 'normal', pay: 1050, level: 1, tune: { topKph: 145, accel: 10, bustTime: 7 } }),
  timeAttack({ id: 'hillclimb', name: 'Hill Climb', client: 'ALPINE RACING CLUB', blurb: 'An empty mountain road at sunset and a stopwatch. 1.9 miles. Every run is the same, so beat your best time.', tier: 2, env: 'mountain', km: 3, traffic: 'easy', pay: 950, time: 'sunset', weather: 'clear' }),
  stunt({ id: 'daredevil', name: 'Daredevil Delivery', client: 'STUNT TV', blurb: 'The cameras want close calls on the coast road: 8 near misses before the finish. 2.5 miles.', tier: 3, env: 'coastal', km: 4, traffic: 'hard', pay: 1950, near: 8 }),
  endurance({ id: 'stormhaul', name: 'Storm Haul', client: 'FARM SUPPLY CO.', blurb: 'Feed for the farms, through a storm. 4.3 slippery miles. A big tank and a tough car help.', tier: 3, env: 'country', km: 7, traffic: 'normal', pay: 2100, weather: 'storm', req: { minFuelCapacity: 55 } }),
  getaway({ id: 'desertgetaway', name: 'Desert Getaway', client: 'THE BROKER', blurb: 'Interceptors at night across the desert. 3.1 miles to the border. Busted = no pay.', tier: 4, env: 'desert', km: 5, traffic: 'normal', pay: 3500, level: 3, tune: { topKph: 165, accel: 12, bustTime: 7 }, time: 'night', req: { minTopSpeedKph: 240 } }),
  timeAttack({ id: 'coastattack', name: 'Coastal Time Attack', client: 'SPEED WEEKLY', blurb: 'An empty coast road at night. 3.1 miles flat out. Medals are for time.', tier: 4, env: 'coastal', km: 5, traffic: 'easy', pay: 3300, time: 'night', weather: 'clear', req: { minTopSpeedKph: 240 } }),
  endurance({ id: 'ironman', name: 'Iron Man', client: 'EXPEDITION CO.', blurb: 'Six miles across the desert in fog and heavy traffic. Not fast: steady and tough.', tier: 5, env: 'desert', km: 10, traffic: 'hard', pay: 6200, weather: 'fog', req: { minFuelCapacity: 65, minToughness: 1.1 } }),
  stunt({ id: 'needle', name: 'Thread the Needle', client: 'STUNT TV', blurb: 'Night expressway, gridlock traffic, 15 near misses by the finish. 3.1 miles. The big finale.', tier: 5, env: 'night', km: 5, traffic: 'extreme', pay: 6000, near: 15, req: { minHandling: 0.95 } }),
  getaway({ id: 'neongetaway', name: 'Neon Getaway', client: 'A VOICE ON THE PHONE', blurb: 'Interceptors through the city in the rain. 2.8 miles to the safe house. Busted = no pay.', tier: 4, chapter: 'neon', minRep: 260, env: 'neon', km: 4.5, traffic: 'normal', pay: 4100, level: 3, tune: { topKph: 162, accel: 12, bustTime: 7 }, weather: 'rain', req: { minTopSpeedKph: 245 } }),
  // ---- Underground: optional races for a prize, after beating that rival in the main race ----
  underground('dusty', { id: 'ug_dusty', name: 'Back-Road Bet', tier: 1, env: 'mountain', km: 2.5, traffic: 'easy', prize: 900, fee: 200, time: 'night', minRep: 30 }),
  underground('vinny', { id: 'ug_vinny', name: 'Foggy Forest Duel', tier: 2, env: 'forest', km: 3, traffic: 'normal', prize: 1900, fee: 450, weather: 'fog', minRep: 80 }),
  underground('roxy', { id: 'ug_roxy', name: 'Rainy Coast Sprint', tier: 3, env: 'coastal', km: 3.5, traffic: 'normal', prize: 3500, fee: 900, weather: 'rain', minRep: 180 }),
  underground('duke', { id: 'ug_duke', name: 'Desert Midnight', tier: 4, env: 'desert', km: 4.5, traffic: 'normal', prize: 6500, fee: 1800, time: 'night', minRep: 330 }),
  // ---- Rivals: one for each rank ----
  race('dusty', 1, 'country', 2, 'easy', 700),
  race('vinny', 2, 'forest', 2.5, 'normal', 1500),
  race('roxy', 3, 'coastal', 3, 'normal', 2800),
  race('duke', 4, 'desert', 4, 'normal', 5000),
  race('nova', 5, 'neon', 5, 'hard', 12000),
];
export const getJob = (id: string): JobDef | undefined => JOBS.find((j) => j.id === id);
