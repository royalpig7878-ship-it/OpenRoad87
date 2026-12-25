import { ArcadeResult } from '../arcade/ArcadeSession';
import { Medal } from '../arcade/Challenges';
import { getPoliceLevel } from '../police/PoliceData';
import { kphToMph, litresToGallons } from '../systems/units';
import { VehicleSpec } from '../vehicles/VehicleSpec';
import { performanceOf } from '../vehicles/Performance';
import { STAT_MAX } from '../economy/VehicleTuning';

/** A rating as a score out of 10 (matches the garage). */
const outOf10 = (v: number, max: number): string => `${(Math.round((v / max) * 100) / 10).toFixed(1)} / 10`;
import { getRival, RivalDef, RIVALS } from './Rivals';
import { FIRST_CLEAR_BONUS, JOBS, bonusMet, JobDef, JobRequirements, MEDAL_PAY_MULT, REPLAY_PAY_FRACTION } from './Jobs';

/** Reputation ranks (the thresholds are the reputation needed to reach each). */
export const RANKS = [
  { name: 'ROOKIE', rep: 0 },
  { name: 'COURIER', rep: 50 },
  { name: 'DRIVER', rep: 150 },
  { name: 'ACE', rep: 300 },
  { name: 'LEGEND', rep: 500 },
];

/** Reputation needed to unlock each road for career jobs. */
export const ENV_UNLOCK_REP: Record<string, number> = { mountain: 0, country: 0, forest: 50, coastal: 90, desert: 120, night: 150, neon: 200 };

/** The slice of the player profile that career mode reads and changes. */
export interface CareerProfile {
  money: number;
  reputation: number;
  /** Best result per completed job. */
  completedJobs: Record<string, { medal: Medal; score: number; count: number; bonus?: boolean }>;
  /** Jobs won in a row. */
  streak?: number;
}

export function rankFor(rep: number): { index: number; name: string; next: { name: string; rep: number } | null } {
  let index = 0;
  RANKS.forEach((r, i) => {
    if (rep >= r.rep) index = i;
  });
  return { index, name: RANKS[index].name, next: RANKS[index + 1] ?? null };
}

export const isEnvUnlocked = (rep: number, envId: string): boolean => rep >= (ENV_UNLOCK_REP[envId] ?? 0);

/** Roads that open between two reputation values. */
export const newlyUnlockedEnvs = (before: number, after: number): string[] =>
  Object.entries(ENV_UNLOCK_REP).filter(([, need]) => before < need && after >= need).map(([id]) => id);

export interface RequirementCheck {
  label: string;
  need: string;
  have: string;
  ok: boolean;
}

/** Compares a car (with upgrades) to a job's requirements, one line per requirement. */
export function checkRequirements(spec: VehicleSpec, req: JobRequirements): RequirementCheck[] {
  const out: RequirementCheck[] = [];
  if (req.minTopSpeedKph !== undefined) out.push({ label: 'TOP SPEED', need: `${Math.round(kphToMph(req.minTopSpeedKph))} MPH`, have: `${Math.round(kphToMph(spec.topSpeedKph))} MPH`, ok: spec.topSpeedKph >= req.minTopSpeedKph });
  if (req.minAcceleration !== undefined) out.push({ label: '0-60 MPH', need: `${performanceOf({ ...spec, acceleration: req.minAcceleration }).zeroToSixty.toFixed(1)} SEC`, have: `${performanceOf(spec).zeroToSixty.toFixed(1)} SEC`, ok: Math.round(spec.acceleration * 10) / 10 >= req.minAcceleration });
  if (req.minHandling !== undefined) out.push({ label: 'GRIP', need: outOf10(req.minHandling, STAT_MAX.handling), have: outOf10(spec.handling, STAT_MAX.handling), ok: spec.handling >= req.minHandling - 1e-9 });
  if (req.minFuelCapacity !== undefined) out.push({ label: 'FUEL TANK', need: `${Math.ceil(litresToGallons(req.minFuelCapacity))} GAL`, have: `${Math.floor(litresToGallons(spec.fuelCapacity))} GAL`, ok: spec.fuelCapacity >= req.minFuelCapacity });
  if (req.minToughness !== undefined) out.push({ label: 'TOUGHNESS', need: outOf10(req.minToughness, STAT_MAX.damageResistance), have: outOf10(spec.damageResistance, STAT_MAX.damageResistance), ok: spec.damageResistance >= req.minToughness - 1e-9 });
  return out;
}

/** Cars above this damage cannot start a job (repair first). */
export const MAX_START_DAMAGE = 75;
/** Jobs need at least this share of a tank (gas up first). */
export const MIN_START_FUEL = 0.1;

/** Each win in a row adds this much pay to the next job, up to the maximum. */
export const STREAK_STEP = 0.1;
export const STREAK_MAX = 0.5;
export const streakBonus = (streak: number): number => Math.min(STREAK_MAX, Math.max(0, streak) * STREAK_STEP);
/** Managing a job's bonus goal for the first time pays this share of its pay, and some reputation. */
export const BONUS_PAY = 0.25;
export const BONUS_REP = 4;
/** Jobs of the same rank to clear before its rival will race you. */
export const RIVAL_NEEDS = 2;

type Cleared = CareerProfile['completedJobs'];

/** Why a rival will not race yet, or null if they will. */
export function rivalLock(job: JobDef, cleared: Cleared): string | null {
  const id = job.challenge.rival;
  if (!id || job.chapter !== 'rivals') return null; // underground races have their own lock (needsRival)
  const i = RIVALS.findIndex((r) => r.id === id);
  if (i > 0 && !cleared[`rival_${RIVALS[i - 1].id}`]) return `BEAT ${RIVALS[i - 1].name} FIRST`;
  const done = JOBS.filter((j) => j.tier === job.tier && !j.challenge.rival && cleared[j.id]).length;
  return done >= RIVAL_NEEDS ? null : `CLEAR ${RIVAL_NEEDS} ${RANKS[job.tier - 1].name}-LEVEL JOBS FIRST`;
}

/** Rivals get faster each time you beat them, up to this many rematches, and up to this pace (metres per second). */
export const REMATCH_MAX = 5;
const REMATCH_STEP = 1;
const REMATCH_TOP = 39;
/** Each rematch level adds this share of the job's pay. */
const REMATCH_PAY = 0.15;

/** How tough a rival is now: 0 the first time, then one more for each time you have beaten them. */
export const rematchLevel = (job: JobDef | undefined, cleared: Cleared): number => (job?.challenge.rival ? Math.min(REMATCH_MAX, cleared[job.id]?.count ?? 0) : 0);

export const rematchRival = (r: RivalDef, level: number): RivalDef => ({ ...r, pace: Math.max(r.pace, Math.min(REMATCH_TOP, r.pace + level * REMATCH_STEP)) });

export const rivalsBeaten = (cleared: Cleared): number => RIVALS.filter((r) => cleared[`rival_${r.id}`]).length;
/** Beaten every rival. */
export const isChampion = (cleared: Cleared): boolean => rivalsBeaten(cleared) === RIVALS.length;

export type JobStatus = { state: 'available' } | { state: 'locked'; reason: string } | { state: 'blocked'; reason: string };

/** Can the player start this job right now with this car? Gives the reason if not. */
export function jobStatus(job: JobDef, rep: number, spec: VehicleSpec, damage: number, fuel = 1, cleared?: Cleared, money = Infinity): JobStatus {
  if (job.needsRival && cleared && !cleared[`rival_${job.needsRival}`]) return { state: 'locked', reason: `BEAT ${getRival(job.needsRival).name} FIRST` };
  if (rep < job.minRep) return { state: 'locked', reason: `NEED REPUTATION ${job.minRep}` };
  if (!isEnvUnlocked(rep, job.challenge.env)) return { state: 'locked', reason: `ROAD LOCKED (REP ${ENV_UNLOCK_REP[job.challenge.env]})` };
  const rival = cleared ? rivalLock(job, cleared) : null;
  if (rival) return { state: 'locked', reason: rival };
  const failed = checkRequirements(spec, job.requirements).find((c) => !c.ok);
  if (failed) return { state: 'blocked', reason: `CAR NEEDS ${failed.label} ${failed.need}` };
  if (damage >= MAX_START_DAMAGE) return { state: 'blocked', reason: 'CAR TOO DAMAGED - REPAIR FIRST' };
  if (fuel < MIN_START_FUEL) return { state: 'blocked', reason: 'TANK NEARLY EMPTY - GAS UP FIRST' };
  if (job.entryFee && money < job.entryFee) return { state: 'blocked', reason: `ENTRY FEE $${job.entryFee.toLocaleString('en-US')} - NOT ENOUGH CASH` };
  return { state: 'available' };
}

/**
 * Underground races: takes the entry fee as the race starts. Only call it once jobStatus says the job can start, so
 * the fee is never taken for a race you could not run. Returns the fee paid.
 */
export function payEntryFee(profile: { money: number }, job: JobDef): number {
  const fee = job.entryFee ?? 0;
  if (fee <= 0 || profile.money < fee) return 0;
  profile.money -= fee;
  return fee;
}

/** Cash for a result: bronze pay x medal multiplier, with a first-clear bonus and a reduced replay rate (better for rival rematches). */
export function payFor(job: JobDef, medal: Medal, firstClear: boolean, rematch = 0): number {
  const base = job.pay * MEDAL_PAY_MULT[medal];
  return Math.round((firstClear ? base * FIRST_CLEAR_BONUS : base * (REPLAY_PAY_FRACTION + REMATCH_PAY * rematch)) / 10) * 10;
}

/** Reputation for a result: tier-based, plus a bonus for a better medal. Replays pay a little. */
export function repFor(job: JobDef, medal: Medal, firstClear: boolean): number {
  if (medal === 'none') return 0;
  const bonus = medal === 'gold' ? 8 : medal === 'silver' ? 4 : 0;
  const full = job.tier * 12 + bonus;
  return firstClear ? full : Math.max(1, Math.round(full * 0.25));
}

export interface CareerOutcome {
  success: boolean;
  medal: Medal;
  cash: number;
  fine: number;
  /** Extra cash for winning several jobs in a row, and the length of the streak now. */
  streakCash: number;
  streak: number;
  /** Extra cash for managing the bonus goal for the first time (0 if not). */
  bonusCash: number;
  /** Extra cash for a better medal than your last. */
  medalCash: number;
  /** Extra cash for finishing all of today's daily jobs (see Daily). */
  sweepCash: number;
  /** What the rival had to say, after a race. */
  quote: string | null;
  /** True when this win beat the last rival. */
  champion: boolean;
  rep: number;
  firstClear: boolean;
  rankBefore: string;
  rankAfter: string;
  rankedUp: boolean;
  unlockedEnvs: string[];
  /** Jobs that became available because reputation rose. */
  unlockedJobs: string[];
  /** Underground races: the entry fee that was paid at the start (already taken; shown in the results). */
  entryFee: number;
}

/**
 * Applies the result of a job to the profile: pays cash and reputation for success, charges a fine if the
 * police busted you, records the best result, and reports what changed (rank, unlocked roads and jobs).
 */
export function completeJob(profile: CareerProfile, job: JobDef, result: ArcadeResult): CareerOutcome {
  const repBefore = profile.reputation;
  const prior = profile.completedJobs[job.id];
  const success = result.success && result.medal !== 'none';
  const firstClear = success && !prior;
  const cash = success ? payFor(job, result.medal, firstClear, rematchLevel(job, profile.completedJobs)) : 0;
  // A better medal than before pays the difference, as if you had won it the first time.
  const better = success && !!prior && MEDAL_ORDER[result.medal] > MEDAL_ORDER[prior.medal];
  const medalCash = better ? payFor(job, result.medal, true) - payFor(job, prior.medal, true) : 0;
  const medalRep = better ? repFor(job, result.medal, true) - repFor(job, prior.medal, true) : 0;
  const bonus = success && bonusMet(job.bonus, result);
  const newBonus = bonus && !prior?.bonus;
  const streakCash = Math.round((cash * streakBonus(profile.streak ?? 0)) / 10) * 10;
  const bonusCash = newBonus ? Math.round((job.pay * BONUS_PAY) / 10) * 10 : 0;
  const rep = success ? repFor(job, result.medal, firstClear) + medalRep + (newBonus ? BONUS_REP : 0) : 0;
  const wasChampion = isChampion(profile.completedJobs);
  profile.streak = success ? (profile.streak ?? 0) + 1 : 0;
  let fine = 0;
  if (result.outcome === 'busted' && job.challenge.police) fine = Math.min(profile.money, Math.round(getPoliceLevel(job.challenge.police.level).fine / 2));

  profile.money = profile.money - fine + cash + streakCash + bonusCash + medalCash;
  profile.reputation += rep;
  if (success) {
    const higher = !prior || result.score > prior.score;
    profile.completedJobs[job.id] = {
      medal: !prior || MEDAL_ORDER[result.medal] > MEDAL_ORDER[prior.medal] ? result.medal : prior.medal,
      score: higher ? result.score : prior!.score,
      count: (prior?.count ?? 0) + 1,
      ...(bonus || prior?.bonus ? { bonus: true } : {}),
    };
  }
  const before = rankFor(repBefore);
  const after = rankFor(profile.reputation);
  const jobsNow = new Set(JOBS.filter((j) => !j.challenge.rival && profile.reputation >= j.minRep).map((j) => j.id));
  const jobsBefore = new Set(JOBS.filter((j) => repBefore >= j.minRep).map((j) => j.id));
  return {
    success, medal: success ? result.medal : 'none', cash, fine, streakCash, bonusCash, medalCash, sweepCash: 0, streak: profile.streak, rep,
    quote: job.challenge.rival ? (success ? getRival(job.challenge.rival).win : getRival(job.challenge.rival).lose) : null,
    champion: !wasChampion && isChampion(profile.completedJobs), firstClear,
    rankBefore: before.name, rankAfter: after.name, rankedUp: after.index > before.index,
    unlockedEnvs: newlyUnlockedEnvs(repBefore, profile.reputation),
    unlockedJobs: [...jobsNow].filter((id) => !jobsBefore.has(id)),
    entryFee: job.entryFee ?? 0,
  };
}

const MEDAL_ORDER: Record<Medal, number> = { none: 0, bronze: 1, silver: 2, gold: 3 };
