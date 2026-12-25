/**
 * Personal bests for every arcade challenge and career job: best score, best medal, best finishing time (races
 * against the clock) and the previous result, so the results screen can compare this run with your best.
 * A worse run never overwrites a better record. Older saves had only the arcade high-score tables and the
 * career's cleared-job records; those still count (see personalBest), so nothing earned before is lost.
 * Pure TypeScript (no Phaser) so it can be tested headless.
 */
import type { Medal } from '../arcade/Challenges';

export interface RunRecord {
  score: number;
  medal: Medal;
  /** Seconds the run lasted. */
  timeS: number;
  success: boolean;
  /** Milliseconds since 1970. */
  when: number;
}

export interface PersonalBest {
  bestScore: number;
  /** Best medal won (only successful runs win medals). */
  bestMedal: Medal;
  /** Fastest finish, for runs against the clock (deliveries and races); null until one is finished. */
  bestTimeS: number | null;
  runs: number;
  /** The most recent run. */
  last: RunRecord | null;
}

/** What a profile needs for records (the old tables count too). */
export interface RecordsProfile {
  records: Record<string, PersonalBest>;
  highScores?: Record<string, { score: number }[]>;
  completedJobs?: Record<string, { medal: Medal; score: number; count: number }>;
}

export interface RunResultLike {
  score: number;
  medal: Medal;
  timeS: number;
  success: boolean;
}

const MEDAL_ORDER: Record<Medal, number> = { none: 0, bronze: 1, silver: 2, gold: 3 };
const MEDALS: Medal[] = ['none', 'bronze', 'silver', 'gold'];
export const betterMedal = (a: Medal, b: Medal): Medal => (MEDAL_ORDER[a] >= MEDAL_ORDER[b] ? a : b);

/** The record for one challenge or job, counting what older saves already stored. Null if never driven. */
export function personalBest(p: RecordsProfile, id: string): PersonalBest | null {
  const rec = p.records[id];
  const job = p.completedJobs?.[id];
  const table = p.highScores?.[id]?.[0]?.score;
  if (!rec && !job && table === undefined) return null;
  return {
    bestScore: Math.max(rec?.bestScore ?? 0, job?.score ?? 0, table ?? 0),
    bestMedal: betterMedal(rec?.bestMedal ?? 'none', job?.medal ?? 'none'),
    bestTimeS: rec?.bestTimeS ?? null,
    runs: Math.max(rec?.runs ?? 0, job?.count ?? 0),
    last: rec?.last ?? null,
  };
}

export interface RunComparison {
  /** The record as it was before this run (null: first time). */
  before: PersonalBest | null;
  newBestScore: boolean;
  newBestTime: boolean;
  newBestMedal: boolean;
}

/**
 * Records a finished run. `timed`: a race against the clock, where a successful run's time counts (lower is
 * better). Returns how it compares with the record before it.
 */
export function recordRun(p: RecordsProfile, id: string, r: RunResultLike, timed: boolean, when = Date.now()): RunComparison {
  const before = personalBest(p, id);
  const medal: Medal = r.success ? r.medal : 'none';
  const score = Math.max(0, Math.round(r.score));
  const time = timed && r.success && r.medal !== 'none' ? Math.round(r.timeS * 10) / 10 : null;
  const newBestScore = !before || score > before.bestScore;
  const newBestTime = time !== null && (before?.bestTimeS == null || time < before.bestTimeS);
  const newBestMedal = MEDAL_ORDER[medal] > MEDAL_ORDER[before?.bestMedal ?? 'none'];
  p.records[id] = {
    bestScore: Math.max(score, before?.bestScore ?? 0),
    bestMedal: betterMedal(medal, before?.bestMedal ?? 'none'),
    bestTimeS: newBestTime ? time : (before?.bestTimeS ?? null),
    runs: (before?.runs ?? 0) + 1,
    last: { score, medal, timeS: Math.round(r.timeS * 10) / 10, success: r.success, when },
  };
  return { before, newBestScore, newBestTime, newBestMedal };
}

const n = (v: number) => Math.round(v).toLocaleString('en-US');

/** One line for the results screen: how this run compares with your best and your last try. */
export function compareLine(c: RunComparison, r: RunResultLike, timed: boolean): { text: string; good: boolean } {
  const b = c.before;
  if (!b) return { text: 'FIRST RUN - THAT IS YOUR SCORE TO BEAT', good: true };
  const time = timed && r.success && r.medal !== 'none' ? Math.round(r.timeS * 10) / 10 : null;
  if (c.newBestTime && b.bestTimeS != null) return { text: `NEW BEST TIME! ${time!.toFixed(1)} S  (WAS ${b.bestTimeS.toFixed(1)} S)`, good: true };
  if (c.newBestScore) return { text: `NEW BEST SCORE!  (WAS ${n(b.bestScore)})`, good: true };
  const parts = [`BEST ${n(b.bestScore)}`];
  if (timed && b.bestTimeS != null) parts.push(`BEST TIME ${b.bestTimeS.toFixed(1)} S`);
  if (b.last) parts.push(`LAST TIME ${n(b.last.score)}`);
  return { text: parts.join('  -  '), good: false };
}

/** Reads saved records defensively (unknown or broken entries are dropped). */
export function parseRecords(raw: unknown): Record<string, PersonalBest> {
  const out: Record<string, PersonalBest> = {};
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return out;
  const num = (v: unknown, lo: number, hi: number): number | null => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : null);
  const medal = (v: unknown): Medal => (MEDALS.includes(v as Medal) ? (v as Medal) : 'none');
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v !== 'object' || v === null) continue;
    const o = v as Record<string, unknown>;
    let last: RunRecord | null = null;
    if (typeof o.last === 'object' && o.last !== null) {
      const l = o.last as Record<string, unknown>;
      last = { score: Math.round(num(l.score, 0, 1e9) ?? 0), medal: medal(l.medal), timeS: num(l.timeS, 0, 1e5) ?? 0, success: l.success === true, when: num(l.when, 0, 8.64e15) ?? 0 };
    }
    out[id] = {
      bestScore: Math.round(num(o.bestScore, 0, 1e9) ?? 0),
      bestMedal: medal(o.bestMedal),
      bestTimeS: num(o.bestTimeS, 0.1, 1e5),
      runs: Math.floor(num(o.runs, 0, 1e7) ?? 0),
      last,
    };
  }
  return out;
}
