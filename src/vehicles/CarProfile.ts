/**
 * What each car is good at, for the garage: a "best for" label plus its strengths and weaknesses. Each stat is
 * placed between the slowest and best car in the roster (0..1); a stat well above the car's own average is a
 * strength, well below is a weakness, so a cheap car can still be "great at" something and an expensive one can
 * still have a weak spot. Uses the stock cars (upgrades change numbers, not a car's character).
 * Pure TypeScript (no Phaser) so it can be tested headless.
 */
import { VEHICLES } from './VehicleRoster';
import { VehicleSpec } from './VehicleSpec';

type Trait = 'speed' | 'accel' | 'grip' | 'brakes' | 'tank' | 'tough';

const TRAITS: { key: Trait; get: (s: VehicleSpec) => number; word: string; label: string }[] = [
  { key: 'speed', get: (s) => s.topSpeedKph, word: 'TOP SPEED', label: 'TOP SPEED' },
  { key: 'accel', get: (s) => s.acceleration, word: 'PICKUP', label: 'ACCELERATION' },
  { key: 'grip', get: (s) => s.handling, word: 'GRIP', label: 'HANDLING' },
  { key: 'brakes', get: (s) => s.braking, word: 'BRAKES', label: 'BRAKING' },
  { key: 'tank', get: (s) => s.fuelCapacity, word: 'BIG TANK', label: 'LONG HAULS' },
  { key: 'tough', get: (s) => s.damageResistance, word: 'TOUGHNESS', label: 'DURABILITY' },
];

/**
 * Cars whose character is all-round rather than one stand-out stat (the starter is forgiving everywhere; the
 * Silverline is fast and balanced): their label says so even though one number edges ahead of the rest.
 */
const ALL_ROUNDERS = new Set(['vortex_gt', 'silverline_turbo']);

/** How far above or below the car's own average a stat must be to count as a strength or weakness. */
export const STANDOUT = 0.18;

export interface CarProfile {
  /** "BALANCED", "TOP SPEED", "ACCELERATION", "HANDLING", "BRAKING", "LONG HAULS" or "DURABILITY". */
  bestFor: string;
  strengths: string[];
  weaknesses: string[];
}

export function carProfile(id: string, roster: VehicleSpec[] = VEHICLES): CarProfile {
  const car = roster.find((v) => v.id === id) ?? roster[0];
  const place = TRAITS.map((t) => {
    const all = roster.map(t.get);
    const lo = Math.min(...all), hi = Math.max(...all);
    return { t, v: hi > lo ? (t.get(car) - lo) / (hi - lo) : 0.5 };
  });
  const mean = place.reduce((n, p) => n + p.v, 0) / place.length;
  const sorted = [...place].sort((a, b) => b.v - a.v);
  const strengths = sorted.filter((p) => p.v - mean >= STANDOUT).slice(0, 2).map((p) => p.t.word);
  const weaknesses = [...sorted].reverse().filter((p) => mean - p.v >= STANDOUT).slice(0, 2).map((p) => p.t.word);
  const top = sorted[0];
  return { bestFor: top.v - mean >= STANDOUT && !ALL_ROUNDERS.has(car.id) ? top.t.label : 'BALANCED', strengths, weaknesses };
}

/** One line for the garage. */
export function profileLine(id: string): string {
  const c = carProfile(id);
  const parts = [`BEST FOR: ${c.bestFor}`];
  if (c.strengths.length) parts.push(`STRONG: ${c.strengths.join(', ')}`);
  if (c.weaknesses.length) parts.push(`WEAK: ${c.weaknesses.join(', ')}`);
  return parts.join('   ');
}
