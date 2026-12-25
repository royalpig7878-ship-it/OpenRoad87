/**
 * Car setup presets (Milestone 4, spec 6.2). Upgrades are permanent purchases, so a preset is a PLAN: the
 * upgrade levels to aim for, and which one to buy next. Nothing here moves money or changes a car: buying
 * still goes through the garage's normal `buyUpgrade`, so nothing can be refunded, copied or skipped.
 * Pure TypeScript (no Phaser).
 */
import { MAX_UPGRADE_LEVEL, UPGRADE_KEYS, UpgradeKey, UpgradeLevels, upgradeCost } from './UpgradeData';
import type { ChallengeDef } from '../arcade/Challenges';

export type PlanId = 'none' | 'street' | 'highway' | 'handling' | 'escape' | 'mine';

export interface SetupPlan {
  id: PlanId;
  name: string;
  /** What it is for, in plain words. */
  blurb: string;
  /** The level to aim for in each upgrade. */
  target: UpgradeLevels;
  /** Which upgrades come first when several are still short. */
  order: UpgradeKey[];
}

const L = (engine: number, transmission: number, tires: number, brakes: number, suspension: number, fuel: number, handling: number): UpgradeLevels => ({ engine, transmission, tires, brakes, suspension, fuel, handling });

export const PLANS: Record<Exclude<PlanId, 'none' | 'mine'>, SetupPlan> = {
  street: { id: 'street', name: 'STREET SETUP', blurb: 'ALL-ROUND: GRIP, BRAKES AND SOME SPEED', target: L(2, 1, 2, 2, 1, 1, 2), order: ['tires', 'brakes', 'engine', 'handling', 'transmission', 'suspension', 'fuel'] },
  highway: { id: 'highway', name: 'HIGHWAY SETUP', blurb: 'TOP SPEED AND RANGE FOR LONG, FAST RUNS', target: L(3, 3, 1, 1, 1, 3, 0), order: ['engine', 'transmission', 'fuel', 'tires', 'brakes', 'suspension', 'handling'] },
  handling: { id: 'handling', name: 'HANDLING SETUP', blurb: 'GRIP AND STEERING FOR TRAFFIC AND CURVES', target: L(1, 1, 3, 3, 2, 0, 3), order: ['tires', 'handling', 'brakes', 'suspension', 'engine', 'transmission', 'fuel'] },
  escape: { id: 'escape', name: 'POLICE ESCAPE SETUP', blurb: 'PICKUP AND TOUGHNESS TO SHAKE THE COPS', target: L(3, 2, 2, 1, 3, 1, 2), order: ['engine', 'suspension', 'transmission', 'tires', 'handling', 'brakes', 'fuel'] },
};

/** Order of the plans when you cycle through them in the workshop. */
export const PLAN_CYCLE: PlanId[] = ['none', 'street', 'highway', 'handling', 'escape', 'mine'];

/** Which plans each car follows, and your own saved setup (a car's levels, saved by name as MY SETUP). */
export interface SetupState {
  active: Record<string, PlanId>;
  mine: UpgradeLevels | null;
}

export const emptySetups = (): SetupState => ({ active: {}, mine: null });

/** The plan as a full description (MY SETUP is built from your saved levels; none when unset). */
export function getPlan(id: PlanId, state: SetupState): SetupPlan | null {
  if (id === 'none') return null;
  if (id === 'mine') return state.mine ? { id: 'mine', name: 'MY SETUP', blurb: 'THE LEVELS YOU SAVED FROM A CAR', target: { ...state.mine }, order: [...UPGRADE_KEYS] } : null;
  return PLANS[id];
}

export function activePlanId(state: SetupState, carId: string): PlanId {
  return state.active[carId] ?? 'none';
}

/** Next plan for a car (MY SETUP is skipped until you have saved one). */
export function cyclePlan(state: SetupState, carId: string, dir: 1 | -1 = 1): PlanId {
  const list = PLAN_CYCLE.filter((id) => id !== 'mine' || state.mine);
  const i = Math.max(0, list.indexOf(activePlanId(state, carId)));
  return list[(i + dir + list.length) % list.length];
}

/** Levels bought towards the plan, out of the levels it asks for (levels above the target do not count twice). */
export function planProgress(levels: UpgradeLevels, plan: SetupPlan): { done: number; total: number; complete: boolean } {
  let done = 0, total = 0;
  for (const k of UPGRADE_KEYS) {
    total += plan.target[k];
    done += Math.min(levels[k], plan.target[k]);
  }
  return { done, total, complete: done >= total };
}

/**
 * The upgrade to buy next: levels are filled a tier at a time (every first level before second levels), and
 * within a tier in the plan's order. Null when the plan is complete.
 */
export function nextInPlan(levels: UpgradeLevels, plan: SetupPlan): UpgradeKey | null {
  for (let tier = 1; tier <= MAX_UPGRADE_LEVEL; tier++) {
    for (const k of plan.order) if (plan.target[k] >= tier && levels[k] < tier) return k;
  }
  return null;
}

/** What finishing the plan would cost at the garage's normal prices. */
export function planCostLeft(price: number, levels: UpgradeLevels, plan: SetupPlan): number {
  let sum = 0;
  for (const k of UPGRADE_KEYS) for (let l = levels[k]; l < plan.target[k]; l++) sum += upgradeCost(price, k, l) ?? 0;
  return sum;
}

/** The plan that suits a job or challenge best (shown on the job screen). */
export function suggestedPlan(def: Pick<ChallengeDef, 'kind' | 'police' | 'speed' | 'targetM'>): Exclude<PlanId, 'none' | 'mine'> {
  if (def.police || def.kind === 'police_escape') return 'escape';
  if (def.kind === 'high_speed' || def.speed || def.kind === 'distance' || (def.kind === 'time_trial' && (def.targetM ?? 0) >= 4000)) return 'highway';
  if (def.kind === 'survival' || def.kind === 'checkpoint') return 'handling';
  return 'street';
}

/** Reads the saved setups; anything broken is dropped (older saves have none). */
export function parseSetups(v: unknown): SetupState {
  const out = emptySetups();
  if (typeof v !== 'object' || v === null) return out;
  const o = v as Record<string, unknown>;
  if (typeof o.active === 'object' && o.active !== null) {
    for (const [car, id] of Object.entries(o.active as Record<string, unknown>)) {
      if (typeof id === 'string' && PLAN_CYCLE.includes(id as PlanId) && id !== 'none') out.active[car] = id as PlanId;
    }
  }
  if (typeof o.mine === 'object' && o.mine !== null) {
    const m = o.mine as Record<string, unknown>;
    const lv = {} as UpgradeLevels;
    let ok = true;
    for (const k of UPGRADE_KEYS) {
      const n = m[k];
      if (typeof n !== 'number' || !Number.isFinite(n)) ok = false;
      lv[k] = Math.max(0, Math.min(MAX_UPGRADE_LEVEL, Math.floor(typeof n === 'number' && Number.isFinite(n) ? n : 0)));
    }
    if (ok) out.mine = lv;
  }
  if (!out.mine) for (const car of Object.keys(out.active)) if (out.active[car] === 'mine') delete out.active[car];
  return out;
}
