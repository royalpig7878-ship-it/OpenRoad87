/**
 * Lifetime records for each car you own: miles, time at the wheel, jobs done, races won, crashes, police
 * escapes, top speed and near misses. Kept per car (not just in total), never reset by repairs or upgrades.
 * Pure TypeScript (no Phaser) so it can be tested headless.
 */
export interface VehicleStats {
  miles: number;
  /** Seconds driven. */
  seconds: number;
  jobs: number;
  racesWon: number;
  crashes: number;
  escapes: number;
  topMph: number;
  nearMisses: number;
}

export const emptyStats = (): VehicleStats => ({ miles: 0, seconds: 0, jobs: 0, racesWon: 0, crashes: 0, escapes: 0, topMph: 0, nearMisses: 0 });

/** What one drive adds. */
export interface DriveTally {
  distanceM: number;
  seconds: number;
  topKph: number;
  crashes: number;
  nearMisses: number;
  escapes: number;
  /** A career job finished with a medal. */
  jobDone: boolean;
  /** A rival race won. */
  raceWon: boolean;
}

const MILE_M = 1609.344;

export function addDrive(s: VehicleStats, d: DriveTally): VehicleStats {
  const ok = (v: number) => (Number.isFinite(v) && v > 0 ? v : 0);
  return {
    miles: s.miles + ok(d.distanceM) / MILE_M,
    seconds: s.seconds + ok(d.seconds),
    jobs: s.jobs + (d.jobDone ? 1 : 0),
    racesWon: s.racesWon + (d.raceWon ? 1 : 0),
    crashes: s.crashes + Math.floor(ok(d.crashes)),
    escapes: s.escapes + Math.floor(ok(d.escapes)),
    topMph: Math.max(s.topMph, Math.round(ok(d.topKph) / 1.609344)),
    nearMisses: s.nearMisses + Math.floor(ok(d.nearMisses)),
  };
}

/** Reads saved stats defensively: a missing or broken value starts at zero (older saves have none). */
export function parseStats(raw: unknown): VehicleStats {
  const out = emptyStats();
  if (typeof raw !== 'object' || raw === null) return out;
  const r = raw as Record<string, unknown>;
  for (const k of Object.keys(out) as (keyof VehicleStats)[]) {
    const v = r[k];
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) out[k] = Math.min(v, 1e9);
  }
  return out;
}

/** "12h 05m" / "45m" / "30s". */
export function fmtDuration(seconds: number): string {
  const s = Math.floor(seconds);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
}
