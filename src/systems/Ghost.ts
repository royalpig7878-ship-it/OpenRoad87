/**
 * Ghost racing (Milestone 4, spec 6.3): your best run on a race-type challenge is recorded and replayed as a
 * see-through car. The ghost is only drawn: it never collides, and traffic and police do not see it.
 * Recordings live in their own storage key, so the main save (and its export text) stays small.
 * Pure TypeScript (no Phaser).
 */
import type { ChallengeDef } from '../arcade/Challenges';
import type { SaveBackend } from '../save/SaveBackend';

/** One sample every quarter second; playback blends between them. */
export const GHOST_STEP_S = 0.25;
/** Longest recording kept (20 minutes). */
export const GHOST_MAX_SAMPLES = 4800;
/** Most recordings kept; the oldest go first. */
export const GHOST_MAX_RUNS = 30;
export const GHOST_STORAGE_KEY = 'openroad87.ghosts';

export interface GhostRun {
  v: 1;
  /** Challenge or job id, and the road: a ghost only races you on the same road. */
  key: string;
  car: string;
  /** Finish time (time trials) and the distance reached, metres. */
  timeS: number;
  distanceM: number;
  /** Time trial: lower time is better. Otherwise further is better. */
  timed: boolean;
  /** Distance from the start in decimetres, and the position across the road x100, one of each per step. */
  d: number[];
  x: number[];
  when: number;
}

export const ghostKey = (challengeId: string, envId: string): string => `${challengeId}@${envId}`;

/** Races that get a ghost: time trials, checkpoint runs and long hauls (not rival races, the championship or dailies). */
export function ghostEligible(def: Pick<ChallengeDef, 'id' | 'kind' | 'rival' | 'field'>): boolean {
  return (def.kind === 'time_trial' || def.kind === 'checkpoint' || def.kind === 'distance') && !def.rival && !def.field && !def.id.startsWith('daily_') && !def.id.startsWith('champ_');
}

/** Records a run while it is driven. */
export class GhostRecorder {
  private d: number[] = [];
  private x: number[] = [];
  private last: { t: number; d: number; x: number } | null = null;

  /**
   * Call every frame while the run is going, with the run's clock. Each sample is blended to its exact
   * quarter second from the frames either side, so the replay does not lag by a frame.
   */
  sample(elapsed: number, distanceM: number, playerX: number): void {
    const px = Math.max(-3, Math.min(3, playerX));
    while (this.d.length * GHOST_STEP_S <= elapsed + 1e-9 && this.d.length < GHOST_MAX_SAMPLES) {
      const at = this.d.length * GHOST_STEP_S;
      const l = this.last;
      const a = l && elapsed > l.t ? Math.max(0, Math.min(1, (at - l.t) / (elapsed - l.t))) : 1;
      const dd = l ? l.d + (distanceM - l.d) * a : distanceM;
      const xx = l ? l.x + (px - l.x) * a : px;
      this.d.push(Math.max(0, Math.round(dd * 10)));
      this.x.push(Math.round(xx * 100));
    }
    this.last = { t: elapsed, d: distanceM, x: px };
  }

  get samples(): number {
    return this.d.length;
  }

  finish(meta: { key: string; car: string; timeS: number; distanceM: number; timed: boolean; when?: number }, finalX = 0): GhostRun {
    // The last sample is exactly the finish, so the ghost crosses the line at its real time.
    const d = [...this.d, Math.round(meta.distanceM * 10)];
    const x = [...this.x, Math.round(finalX * 100)];
    return { v: 1, key: meta.key, car: meta.car, timeS: meta.timeS, distanceM: meta.distanceM, timed: meta.timed, d, x, when: meta.when ?? Date.now() };
  }
}

/**
 * Where the ghost is `t` seconds into the run: distance in metres and position across the road. Blends
 * between samples. Past the end of the recording it is null (it has finished and is gone).
 */
export function ghostAt(run: GhostRun, t: number): { distanceM: number; x: number } | null {
  if (t < 0 || run.d.length === 0) return null;
  const endT = run.timed ? run.timeS : (run.d.length - 1) * GHOST_STEP_S;
  if (t > endT) return null;
  const f = t / GHOST_STEP_S;
  const i = Math.min(run.d.length - 1, Math.floor(f));
  const j = Math.min(run.d.length - 1, i + 1);
  // The final sample sits at the finish time, which may be closer than a full step after the one before.
  const span = j === run.d.length - 1 && run.timed ? Math.max(1e-6, (run.timeS - i * GHOST_STEP_S) / GHOST_STEP_S) : 1;
  const a = Math.max(0, Math.min(1, (f - i) / span));
  return { distanceM: (run.d[i] + (run.d[j] - run.d[i]) * a) / 10, x: (run.x[i] + (run.x[j] - run.x[i]) * a) / 100 };
}

/** Is `run` better than the stored one? (Faster for time trials, further otherwise.) */
export function isBetter(run: GhostRun, old: GhostRun | null): boolean {
  if (!old || old.timed !== run.timed) return true;
  return run.timed ? run.timeS < old.timeS - 1e-6 : run.distanceM > old.distanceM + 1e-6;
}

/** Checks a stored recording; anything odd is thrown away rather than played. */
export function validGhost(v: unknown): v is GhostRun {
  const o = v as GhostRun;
  if (typeof o !== 'object' || o === null || o.v !== 1 || typeof o.key !== 'string' || typeof o.car !== 'string') return false;
  if (!Array.isArray(o.d) || !Array.isArray(o.x) || o.d.length !== o.x.length || o.d.length < 2 || o.d.length > GHOST_MAX_SAMPLES + 1) return false;
  if (![o.timeS, o.distanceM, o.when].every((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0) || typeof o.timed !== 'boolean') return false;
  for (let i = 0; i < o.d.length; i++) {
    if (!Number.isInteger(o.d[i]) || !Number.isInteger(o.x[i]) || Math.abs(o.x[i]) > 300) return false;
    if (i > 0 && o.d[i] < o.d[i - 1]) return false; // a ghost never drives backwards
  }
  return true;
}

/** The saved ghosts, one per challenge and road. */
export class GhostStore {
  constructor(private backend: SaveBackend | null, private key = GHOST_STORAGE_KEY) {}

  private readAll(): GhostRun[] {
    if (!this.backend) return [];
    try {
      const raw = JSON.parse(this.backend.read(this.key) ?? '[]');
      return Array.isArray(raw) ? raw.filter(validGhost) : [];
    } catch {
      return [];
    }
  }

  get(key: string): GhostRun | null {
    return this.readAll().find((r) => r.key === key) ?? null;
  }

  /** Keeps the run if it beats the saved one. Returns true when it was saved. A full disk never throws. */
  offer(run: GhostRun): boolean {
    if (!this.backend || !validGhost(run)) return false;
    const all = this.readAll();
    const old = all.find((r) => r.key === run.key) ?? null;
    if (!isBetter(run, old)) return false;
    const rest = all.filter((r) => r.key !== run.key).sort((a, b) => b.when - a.when).slice(0, GHOST_MAX_RUNS - 1);
    try {
      this.backend.write(this.key, JSON.stringify([run, ...rest]));
      return true;
    } catch {
      return false;
    }
  }

  count(): number {
    return this.readAll().length;
  }

  clear(): void {
    try {
      this.backend?.remove(this.key);
    } catch {
      /* nothing to clear */
    }
  }
}
