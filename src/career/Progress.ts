/**
 * Achievements and sponsor contracts: long-term goals that pay a one-time reward.
 *
 * Achievements are always on. Most are worked out from what the save already records (each car's lifetime record,
 * cleared jobs, rivals beaten, cars owned), so progress made before they existed still counts. A few need their own
 * counters (clean jobs, miles at night, nitro grabbed), which start at zero.
 *
 * Sponsor contracts are optional: sign up to two at a time; progress counts from the moment you sign. Each contract
 * pays once. Rewards are paid automatically the moment a goal is met, and never twice (the ids are saved).
 * Pure TypeScript (no Phaser) so it can be tested headless.
 */
import { VEHICLES } from '../vehicles/VehicleRoster';
import { MAX_UPGRADE_LEVEL, UPGRADE_KEYS, UpgradeLevels } from '../economy/UpgradeData';
import type { VehicleStats } from '../economy/VehicleStats';
import type { Medal } from '../arcade/Challenges';
import { JOBS } from './Jobs';
import { RIVALS } from './Rivals';
import { LESSONS } from '../systems/DrivingSchool';

/** Counters kept only for achievements and contracts. */
export interface ProgressCounters {
  /** Jobs finished with a medal and no crashes. */
  cleanJobs: number;
  nightMiles: number;
  /** Nitro pickups grabbed. */
  boosts: number;
}

export interface SponsorState {
  /** Signed contracts: what the counter read when you signed (sum goals), or your best since (reach goals). */
  active: { id: string; base: number; best: number }[];
  /** Contracts finished and paid. */
  done: string[];
}

/** The slice of the profile this file reads and changes. */
export interface ProgressProfile {
  money: number;
  vehicles: Record<string, { upgrades: UpgradeLevels; stats?: VehicleStats }>;
  completedJobs: Record<string, { medal: Medal; score: number; count: number; bonus?: boolean }>;
  school: string[];
  achievements: string[];
  counters: ProgressCounters;
  sponsors: SponsorState;
  championship: { wins: number };
}

const statsOf = (p: ProgressProfile): VehicleStats[] => Object.values(p.vehicles).map((v) => v.stats).filter((s): s is VehicleStats => !!s);
const sum = (p: ProgressProfile, k: keyof VehicleStats) => statsOf(p).reduce((n, s) => n + s[k], 0);
const best = (p: ProgressProfile, k: keyof VehicleStats) => statsOf(p).reduce((n, s) => Math.max(n, s[k]), 0);

/** Jobs cleared with no crashes: the counter, or (for older saves) cleared jobs whose "hit no cars" bonus was won. */
const cleanJobs = (p: ProgressProfile) => Math.max(p.counters.cleanJobs, JOBS.filter((j) => j.bonus.kind === 'clean' && p.completedJobs[j.id]?.bonus).length);
const maxedUpgrades = (p: ProgressProfile) => Object.values(p.vehicles).reduce((n, v) => Math.max(n, UPGRADE_KEYS.filter((k) => v.upgrades[k] >= MAX_UPGRADE_LEVEL).length), 0);
const undergroundWins = (p: ProgressProfile) => JOBS.filter((j) => j.chapter === 'underground' && p.completedJobs[j.id]).length;
const UNDERGROUND = JOBS.filter((j) => j.chapter === 'underground').length;

export interface Achievement {
  id: string;
  name: string;
  text: string;
  reward: number;
  /** [have, need]. */
  progress: (p: ProgressProfile) => [number, number];
}

export const ACHIEVEMENTS: Achievement[] = [
  { id: 'first_gear', name: 'FIRST GEAR', text: 'Complete your first career job', reward: 250, progress: (p) => [Object.keys(p.completedJobs).length ? 1 : 0, 1] },
  { id: 'graduate', name: 'GRADUATE', text: 'Pass all eight driving-school lessons', reward: 500, progress: (p) => [p.school.length, LESSONS.length] },
  { id: 'speed_demon', name: 'SPEED DEMON', text: 'Reach 150 mph', reward: 2000, progress: (p) => [best(p, 'topMph'), 150] },
  { id: 'untouchable', name: 'UNTOUCHABLE', text: 'Escape 10 police pursuits', reward: 3000, progress: (p) => [sum(p, 'escapes'), 10] },
  { id: 'clean_machine', name: 'CLEAN MACHINE', text: 'Complete 10 jobs without crashing', reward: 2000, progress: (p) => [cleanJobs(p), 10] },
  { id: 'highway_legend', name: 'HIGHWAY LEGEND', text: 'Drive 100 miles', reward: 2500, progress: (p) => [Math.floor(sum(p, 'miles')), 100] },
  { id: 'collector', name: 'COLLECTOR', text: 'Own all six cars', reward: 10000, progress: (p) => [VEHICLES.filter((v) => v.id in p.vehicles).length, VEHICLES.length] },
  { id: 'fully_loaded', name: 'FULLY LOADED', text: 'Max out every upgrade on one car', reward: 3000, progress: (p) => [maxedUpgrades(p), UPGRADE_KEYS.length] },
  { id: 'king_of_the_road', name: 'KING OF THE ROAD', text: 'Beat all five rivals', reward: 10000, progress: (p) => [RIVALS.filter((r) => p.completedJobs[`rival_${r.id}`]).length, RIVALS.length] },
  { id: 'night_rider', name: 'NIGHT RIDER', text: 'Drive 50 miles at night', reward: 2500, progress: (p) => [Math.floor(p.counters.nightMiles), 50] },
  { id: 'daredevil', name: 'DAREDEVIL', text: 'Get 100 near misses', reward: 1500, progress: (p) => [sum(p, 'nearMisses'), 100] },
  { id: 'street_king', name: 'STREET KING', text: 'Win every underground race', reward: 4000, progress: (p) => [undergroundWins(p), UNDERGROUND] },
  { id: 'champion', name: 'CHAMPION', text: 'Win the American Highway Championship', reward: 5000, progress: (p) => [p.championship.wins ? 1 : 0, 1] },
];

export interface Contract {
  id: string;
  sponsor: string;
  text: string;
  reward: number;
  need: number;
  /** "sum": a running total since you signed; "reach": your best single drive since you signed. */
  mode: 'sum' | 'reach';
  /** What a car must manage, said up front (so nobody signs one they cannot finish yet). */
  note?: string;
  read: (p: ProgressProfile) => number;
}

export const CONTRACTS: Contract[] = [
  { id: 'longroad', sponsor: 'LONGROAD OIL', text: 'Drive 50 miles', reward: 1500, need: 50, mode: 'sum', read: (p) => sum(p, 'miles') },
  { id: 'cola', sponsor: 'CLOSE CALL COLA', text: 'Get 40 near misses', reward: 1000, need: 40, mode: 'sum', read: (p) => sum(p, 'nearMisses') },
  { id: 'nitro', sponsor: 'NITRO WORKS', text: 'Grab 20 nitro pickups', reward: 1000, need: 20, mode: 'sum', read: (p) => p.counters.boosts },
  { id: 'roadking', sponsor: 'ROAD KING TIRES', text: 'Complete 5 jobs without crashing', reward: 1500, need: 5, mode: 'sum', read: (p) => p.counters.cleanJobs },
  { id: 'nightowl', sponsor: 'NIGHT OWL RADIO', text: 'Drive 20 miles at night', reward: 1200, need: 20, mode: 'sum', read: (p) => p.counters.nightMiles },
  { id: 'outlaw', sponsor: 'OUTLAW WHEELS', text: 'Escape the police 5 times', reward: 2500, need: 5, mode: 'sum', read: (p) => sum(p, 'escapes') },
  { id: 'v8', sponsor: 'V8 PERFORMANCE', text: 'Win 3 races', reward: 3000, need: 3, mode: 'sum', note: 'RIVAL, UNDERGROUND OR CHAMPIONSHIP RACES', read: (p) => sum(p, 'racesWon') },
  { id: 'turbotech', sponsor: 'TURBOTECH', text: 'Reach 160 mph', reward: 2000, need: 160, mode: 'reach', note: 'NEEDS A CAR THAT CAN DO 160 MPH', read: (p) => best(p, 'topMph') },
];

/** Contracts you can have signed at once. */
export const MAX_CONTRACTS = 2;

export const getContract = (id: string): Contract | undefined => CONTRACTS.find((c) => c.id === id);

/** How far a signed contract has got: [have, need]. */
export function contractProgress(p: ProgressProfile, id: string): [number, number] {
  const c = getContract(id)!;
  const a = p.sponsors.active.find((x) => x.id === id);
  if (p.sponsors.done.includes(id)) return [c.need, c.need];
  if (!a) return [0, c.need];
  const have = c.mode === 'sum' ? c.read(p) - a.base : a.best;
  return [Math.max(0, Math.min(c.need, Math.floor(have))), c.need];
}

export type SignResult = { ok: true } | { ok: false; reason: string };

/** Signs a contract (up to MAX_CONTRACTS at once; each one only once). */
export function signContract(p: ProgressProfile, id: string): SignResult {
  const c = getContract(id);
  if (!c) return { ok: false, reason: 'UNKNOWN CONTRACT' };
  if (p.sponsors.done.includes(id)) return { ok: false, reason: 'ALREADY DONE' };
  if (p.sponsors.active.some((a) => a.id === id)) return { ok: false, reason: 'ALREADY SIGNED' };
  if (p.sponsors.active.length >= MAX_CONTRACTS) return { ok: false, reason: `ONLY ${MAX_CONTRACTS} CONTRACTS AT ONCE` };
  p.sponsors.active.push({ id, base: c.read(p), best: 0 });
  return { ok: true };
}

/** Drops a signed contract (no reward; you can sign it again later, starting from zero). */
export function dropContract(p: ProgressProfile, id: string): void {
  p.sponsors.active = p.sponsors.active.filter((a) => a.id !== id);
}

/** What one drive adds, beyond the car's own record (see VehicleStats). */
export interface DriveExtras {
  nightM: number;
  boosts: number;
  /** A job finished with a medal and no crashes. */
  cleanJob: boolean;
  topMph: number;
}

export interface Unlocked {
  achievements: Achievement[];
  contracts: Contract[];
  /** Total paid for them. */
  cash: number;
}

/** Adds a drive's extras to the counters and to "reach" contracts, then pays anything now complete. */
export function recordDrive(p: ProgressProfile, d: DriveExtras): Unlocked {
  const ok = (v: number) => (Number.isFinite(v) && v > 0 ? v : 0);
  p.counters.nightMiles += ok(d.nightM) / 1609.344;
  p.counters.boosts += Math.floor(ok(d.boosts));
  if (d.cleanJob) p.counters.cleanJobs++;
  for (const a of p.sponsors.active) a.best = Math.max(a.best, Math.round(ok(d.topMph)));
  return checkProgress(p);
}

/** Pays every achievement and signed contract whose goal is now met (each only once). */
export function checkProgress(p: ProgressProfile): Unlocked {
  const out: Unlocked = { achievements: [], contracts: [], cash: 0 };
  for (const a of ACHIEVEMENTS) {
    if (p.achievements.includes(a.id)) continue;
    const [have, need] = a.progress(p);
    if (have >= need) {
      p.achievements.push(a.id);
      p.money += a.reward;
      out.cash += a.reward;
      out.achievements.push(a);
    }
  }
  for (const s of [...p.sponsors.active]) {
    const [have, need] = contractProgress(p, s.id);
    if (have >= need) {
      const c = getContract(s.id)!;
      dropContract(p, s.id);
      p.sponsors.done.push(s.id);
      p.money += c.reward;
      out.cash += c.reward;
      out.contracts.push(c);
    }
  }
  return out;
}

/** One short line per reward, for popups and the results screen. */
export function unlockedLines(u: Unlocked): string[] {
  return [
    ...u.achievements.map((a) => `ACHIEVEMENT: ${a.name}  +$${a.reward.toLocaleString('en-US')}`),
    ...u.contracts.map((c) => `CONTRACT DONE: ${c.sponsor}  +$${c.reward.toLocaleString('en-US')}`),
  ];
}

// ------------------------------------------------------------------ saving

export const emptyCounters = (): ProgressCounters => ({ cleanJobs: 0, nightMiles: 0, boosts: 0 });
export const emptySponsors = (): SponsorState => ({ active: [], done: [] });

const num = (v: unknown, hi = 1e9): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.min(v, hi) : 0);

export function parseAchievements(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const known = new Set(ACHIEVEMENTS.map((a) => a.id));
  return [...new Set(raw.filter((x): x is string => typeof x === 'string' && known.has(x)))];
}

export function parseCounters(raw: unknown): ProgressCounters {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  return { cleanJobs: Math.floor(num(r.cleanJobs)), nightMiles: num(r.nightMiles), boosts: Math.floor(num(r.boosts)) };
}

export function parseSponsors(raw: unknown): SponsorState {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const known = new Set(CONTRACTS.map((c) => c.id));
  const done = Array.isArray(r.done) ? [...new Set(r.done.filter((x): x is string => typeof x === 'string' && known.has(x)))] : [];
  const active: SponsorState['active'] = [];
  if (Array.isArray(r.active)) {
    for (const a of r.active) {
      const o = (typeof a === 'object' && a !== null ? a : {}) as Record<string, unknown>;
      if (typeof o.id !== 'string' || !known.has(o.id) || done.includes(o.id) || active.some((x) => x.id === o.id) || active.length >= MAX_CONTRACTS) continue;
      active.push({ id: o.id, base: num(o.base), best: num(o.best) });
    }
  }
  return { active, done };
}
