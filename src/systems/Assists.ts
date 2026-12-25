/**
 * Milestone 5: optional driving assists and tyre choice. All off / stock by default, so the car drives
 * exactly as before unless you choose otherwise.
 *
 * Why these and not ABS or traction control: the driving model never locks the wheels or spins them, so
 * those assists would have nothing to do. Adding lock-ups and wheelspin just so an assist can remove them
 * would make the default car harder (a hidden penalty), which the spec rules out. Instead the assists help
 * with what actually catches players out: running wide in bends that are too fast for the car, and drifting
 * off the road.
 * Pure TypeScript (no Phaser).
 */

export type SteerAssist = 'off' | 'light' | 'strong';
export type TireType = 'allseason' | 'sport' | 'wet';

export interface Assists {
  steer: SteerAssist;
  stability: boolean;
}

export const NO_ASSISTS: Assists = { steer: 'off', stability: false };
export const STEER_ASSIST_CHOICES: SteerAssist[] = ['off', 'light', 'strong'];

/** Share of a bend's turn the steering assist adds for you. */
export const STEER_ASSIST_GAIN: Record<SteerAssist, number> = { off: 0, light: 0.35, strong: 0.65 };
/** Past this share of the road's half-width, steering assist eases you back if you are drifting out. */
export const EDGE_KEEP_FROM = 0.8;
/**
 * Stability assist starts easing the gas when a bend needs this share of all the steering you can give at
 * that speed (at 1 the car can no longer hold the bend and runs wide).
 */
export const STABILITY_FROM = 0.8;
/** ...and brakes gently from this share, firmer the more the bend asks (never more than 60% brake). */
export const STABILITY_BRAKE_FROM = 0.9;

export interface TireInfo {
  name: string;
  /** Grip and braking multiplier on a dry road. */
  dry: number;
  /** Multiplier on how much grip and braking a wet road takes away (1 = the stock loss). */
  wetLoss: number;
  blurb: string;
}

export const TIRES: Record<TireType, TireInfo> = {
  allseason: { name: 'ALL-SEASON', dry: 1, wetLoss: 1, blurb: 'STOCK - GOOD IN ALL WEATHER' },
  sport: { name: 'SPORT', dry: 1.06, wetLoss: 1.6, blurb: 'MORE GRIP DRY, LESS IN RAIN' },
  wet: { name: 'WET WEATHER', dry: 0.96, wetLoss: 0.35, blurb: 'BEST IN RAIN, A BIT LESS DRY' },
};
export const TIRE_CHOICES: TireType[] = ['allseason', 'sport', 'wet'];

export const parseTire = (v: unknown): TireType => (TIRE_CHOICES.includes(v as TireType) ? (v as TireType) : 'allseason');
export const parseSteerAssist = (v: unknown): SteerAssist => (STEER_ASSIST_CHOICES.includes(v as SteerAssist) ? (v as SteerAssist) : 'off');

/** Grip multiplier of a tyre on a road this wet (0 dry .. 1 storm), given the stock wet loss. */
export function tireGrip(tire: TireType, wet: number, stockLoss: number): number {
  const t = TIRES[tire];
  return t.dry * (1 - stockLoss * t.wetLoss * Math.max(0, Math.min(1, wet)));
}
