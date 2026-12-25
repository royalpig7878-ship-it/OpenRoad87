import { ArcadeResult } from '../arcade/ArcadeSession';
import { ChallengeKind } from '../arcade/Challenges';
import { ENVIRONMENTS } from '../road/environments/Environments';
import type { WeatherKind } from '../systems/DynamicWeather';
import { DifficultyName } from '../traffic/TrafficData';
import { Rng } from '../traffic/Rng';
import { CareerOutcome, CareerProfile, ENV_UNLOCK_REP, RANKS, completeJob, rankFor } from './Career';
import { JOBS, JobDef, getJob, trial } from './Jobs';

/** Today's jobs belong to a day and to the rank the player had when they first saw them. */
export interface DailyState {
  date: string;
  tier: number;
}

export const DAILY_COUNT = 3;
/** Daily jobs pay this much more than the same job on the board. */
export const DAILY_PAY = 1.25;
/** Finishing all three pays this, times your rank (1..5). */
export const DAILY_SWEEP = 500;

interface Twist {
  name: string;
  text: string;
  weather?: WeatherKind;
  /** One step busier. */
  busy?: boolean;
}
const TWISTS: Twist[] = [
  { name: 'Stormy', text: 'A storm is blowing the whole way.', weather: 'storm' },
  { name: 'Rainy', text: 'The road is soaked today.', weather: 'rain' },
  { name: 'Foggy', text: 'You can barely see the road for fog.', weather: 'fog' },
  { name: 'Rush-Hour', text: 'The traffic is worse than usual.', busy: true },
  { name: 'Sunny', text: 'Perfect weather, so no excuses.', weather: 'clear' },
];
const NOUN: Record<ChallengeKind, [string, string]> = {
  time_trial: ['Delivery', 'Get the package to the finish line in time.'],
  checkpoint: ['Checkpoint Run', 'Hit the gates to keep the clock alive.'],
  distance: ['Road Trip', 'Go as far as you can.'],
  survival: ['Gauntlet', 'Get through it in one piece.'],
  high_speed: ['Speed Run', 'Do not let your speed drop.'],
  police_escape: ['Getaway', 'Lose the police.'],
};
const CLIENTS = ['LUCKY\'S DINER', 'RADIO 87', 'HARBOR FREIGHT CO.', 'THE MAYOR', 'A MAN IN A HAT', 'BIG AL\'S AUTOS', 'CITY HOSPITAL', 'SUNSET FILMS', 'MAMA ROSA', 'ACE COURIERS'];
const BUSIER: Record<DifficultyName, DifficultyName> = { easy: 'normal', normal: 'hard', hard: 'extreme', extreme: 'extreme' };
/** Roads too twisty for jobs about staying fast. */
const TWISTY = ['mountain', 'forest'];

/** The player's own calendar day, e.g. 2026-12-08. */
export function dayKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Whole hours until the next set of jobs (at least 1). */
export function hoursLeft(d = new Date()): number {
  const end = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
  return Math.max(1, Math.ceil((end.getTime() - d.getTime()) / 3600000));
}

function shuffle<T>(list: T[], rng: Rng): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** The three jobs for a day and rank: the same every time it is asked. Different kinds of job, on different roads. */
export function dailyJobs(s: DailyState): JobDef[] {
  let h = s.tier;
  for (const ch of s.date) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  const rng = new Rng(h);
  const roads = shuffle(ENVIRONMENTS.map((e) => e.id).filter((id) => (ENV_UNLOCK_REP[id] ?? 0) <= RANKS[s.tier - 1].rep), rng);
  const twists = shuffle(TWISTS, rng);
  const clients = shuffle(CLIENTS, rng);
  // Jobs are variations on the board's, so their goals are known to be fair. The first is an easier one.
  const pool = shuffle(JOBS.filter((j) => !j.challenge.rival && !j.special && j.tier <= s.tier), rng);
  const top = pool.filter((j) => j.tier === s.tier);
  const rest = pool.filter((j) => j.tier < s.tier).sort((a, b) => b.tier - a.tier);
  const picked: JobDef[] = [];
  const take = (from: JobDef[]): void => {
    const j = from.find((x) => !picked.some((p) => p.challenge.kind === x.challenge.kind));
    if (j) picked.push(j);
  };
  take(rest.length ? rest : top);
  while (picked.length < DAILY_COUNT) {
    const before = picked.length;
    take([...top, ...rest]);
    if (picked.length === before) break;
  }

  const used: string[] = [];
  return picked.map((base, i) => {
    const kind = base.challenge.kind;
    const allowed = kind === 'high_speed' ? roads.filter((r) => !TWISTY.includes(r)) : roads;
    const road = allowed.find((r) => !used.includes(r)) ?? allowed[i % allowed.length];
    used.push(road);
    // Staying above a speed in thick traffic, or past gridlocked police, would not be fair.
    const fair = (t: Twist): boolean => !(t.busy && (kind === 'high_speed' || kind === 'police_escape' || kind === 'survival'));
    const twist = twists.find((t, k) => k >= i && fair(t)) ?? TWISTS[4];
    twists.splice(twists.indexOf(twist), 1, twists[i]); // each twist once a day
    const id = `daily_${s.date}_${s.tier}_${i}`;
    const name = `${twist.name} ${NOUN[kind][0]}`;
    const blurb = `${NOUN[kind][1]} ${twist.text}`;
    const traffic = twist.busy ? BUSIER[base.challenge.trafficLevel] : base.challenge.trafficLevel;
    const pay = Math.round((base.pay * DAILY_PAY) / 50) * 50;
    const km = 2 + rng.int(5 + s.tier) * 0.5;
    const job = kind === 'time_trial' ? trial({ id, name, client: clients[i], blurb, tier: base.tier, env: road, km, traffic, pay, req: base.requirements }) : base;
    const bonuses: JobDef['bonus'][] = [{ kind: 'clean' }, { kind: 'near', count: 3 + s.tier }, base.bonus];
    return {
      ...job, id, name, client: clients[i], blurb, pay, minRep: 0, chapter: 'daily', bonus: bonuses[rng.int(bonuses.length)],
      challenge: {
        ...job.challenge, id: `job_${id}`, name, blurb, env: road, trafficLevel: traffic, weather: twist.weather,
        // A little more time to make up for the weather.
        timeLimit: kind === 'time_trial' && twist.weather && twist.weather !== 'clear' ? Math.round(job.challenge.timeLimit * 1.08) : job.challenge.timeLimit,
      },
    };
  });
}

type DailyProfile = CareerProfile & { daily?: DailyState | null };

/** Today's jobs for a player. On a new day this deals new ones and forgets yesterday's results. */
export function todaysJobs(p: DailyProfile, today = dayKey()): JobDef[] {
  if (p.daily?.date !== today) {
    p.daily = { date: today, tier: rankFor(p.reputation).index + 1 };
    for (const id of Object.keys(p.completedJobs)) if (id.startsWith('daily_') && !id.startsWith(`daily_${today}_`)) delete p.completedJobs[id];
  }
  return dailyJobs(p.daily!);
}

/** A job by id: from the board, or one of any day's daily jobs. */
export function findJob(id: string): JobDef | undefined {
  const m = /^daily_(\d{4}-\d\d-\d\d)_([1-5])_([0-9])$/.exec(id);
  return m ? dailyJobs({ date: m[1], tier: Number(m[2]) })[Number(m[3])] : getJob(id);
}

/** Pays out a job (see completeJob), plus the reward for clearing all of the day's jobs. */
export function finishJob(p: DailyProfile, job: JobDef, result: ArcadeResult): CareerOutcome {
  const out = completeJob(p, job, result);
  const m = /^(daily_.*_([1-5])_)[0-9]$/.exec(job.id);
  if (m && out.firstClear && Array.from({ length: DAILY_COUNT }, (_, i) => p.completedJobs[m[1] + i]).every(Boolean)) {
    out.sweepCash = DAILY_SWEEP * Number(m[2]);
    p.money += out.sweepCash;
  }
  return out;
}
