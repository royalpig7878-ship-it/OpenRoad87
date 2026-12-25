/**
 * Cockpit customization (Milestone 4, limited by design): needle colour, a charm hanging from the mirror,
 * and a toy on the dash. One look for every car, free to change in the garage. Exterior paint is not
 * offered: your own car is only ever seen from inside.
 * Pure TypeScript (no Phaser) so it can be tested headless.
 */

export type NeedleColor = 'stock' | 'amber' | 'green' | 'ice' | 'white';
export type CharmKind = 'none' | 'dice' | 'pine' | 'horseshoe';
export type ToyKind = 'none' | 'dog' | 'hula' | 'cactus';

export interface CockpitStyle {
  needle: NeedleColor;
  charm: CharmKind;
  toy: ToyKind;
}

export type StyleKey = keyof CockpitStyle;

export const NEEDLE_CHOICES: NeedleColor[] = ['stock', 'amber', 'green', 'ice', 'white'];
export const CHARM_CHOICES: CharmKind[] = ['none', 'dice', 'pine', 'horseshoe'];
export const TOY_CHOICES: ToyKind[] = ['none', 'dog', 'hula', 'cactus'];

const CHOICES: { [K in StyleKey]: CockpitStyle[K][] } = { needle: NEEDLE_CHOICES, charm: CHARM_CHOICES, toy: TOY_CHOICES };

/** Rows in the garage's COCKPIT tab, in order. */
export const STYLE_ROWS: { key: StyleKey; title: string }[] = [
  { key: 'needle', title: 'GAUGE NEEDLES' },
  { key: 'charm', title: 'MIRROR CHARM' },
  { key: 'toy', title: 'DASH TOY' },
];

const LABELS: Record<string, string> = {
  stock: 'STOCK', amber: 'AMBER', green: 'GREEN', ice: 'ICE BLUE', white: 'WHITE',
  none: 'NONE', dice: 'FUZZY DICE', pine: 'PINE AIR FRESHENER', horseshoe: 'LUCKY HORSESHOE',
  dog: 'BOBBLE-HEAD DOG', hula: 'HULA DANCER', cactus: 'LITTLE CACTUS',
};

/** Needle colours (null = the car's own red needle). */
export const NEEDLE_RGB: Record<NeedleColor, number | null> = { stock: null, amber: 0xffb020, green: 0x4cff7a, ice: 0x5ad8ff, white: 0xf4f4f4 };

export const defaultStyle = (): CockpitStyle => ({ needle: 'stock', charm: 'none', toy: 'none' });

export function styleLabel(style: CockpitStyle, key: StyleKey): string {
  return LABELS[style[key]] ?? String(style[key]);
}

/** Next (dir 1) or previous (dir -1) choice for one row. */
export function cycleStyle(style: CockpitStyle, key: StyleKey, dir: 1 | -1): CockpitStyle {
  const list = CHOICES[key] as string[];
  const i = Math.max(0, list.indexOf(style[key] as string));
  return { ...style, [key]: list[(i + dir + list.length) % list.length] } as CockpitStyle;
}

/** Reads a saved look; anything missing or unknown falls back to stock (older saves have none). */
export function parseStyle(v: unknown): CockpitStyle {
  const o = (typeof v === 'object' && v !== null ? v : {}) as Record<string, unknown>;
  const pick = <T extends string>(x: unknown, list: T[]): T => (list.includes(x as T) ? (x as T) : list[0]);
  return { needle: pick(o.needle, NEEDLE_CHOICES), charm: pick(o.charm, CHARM_CHOICES), toy: pick(o.toy, TOY_CHOICES) };
}

// ------------------------------------------------------------------ swinging

/** A damped spring for the charm and toy (angle in degrees). */
export interface Swing {
  angle: number;
  vel: number;
}

export const SWING_MAX_DEG = 40;

/**
 * Moves a swing toward `lean` degrees (where the car's motion pushes it) with a springy overshoot.
 * Steps in small slices so a long frame cannot blow it up; the angle never passes SWING_MAX_DEG.
 */
export function stepSwing(sw: Swing, lean: number, dt: number, stiffness = 22, damping = 2.6): void {
  let left = Math.min(dt, 0.25);
  while (left > 1e-6) {
    const h = Math.min(left, 1 / 120);
    sw.vel += (-stiffness * (sw.angle - lean) - damping * sw.vel) * h;
    sw.angle += sw.vel * h;
    if (Math.abs(sw.angle) > SWING_MAX_DEG) {
      sw.angle = Math.sign(sw.angle) * SWING_MAX_DEG;
      sw.vel *= -0.3;
    }
    left -= h;
  }
}

/**
 * How far the car's motion leans a hanging charm, in degrees: steering at speed pushes it out of the
 * turn (positive = bottom swings left, as when turning right).
 */
export function leanFor(steer: number, speedKph: number): number {
  const s = Math.max(-1, Math.min(1, steer));
  return s * Math.min(1, speedKph / 120) * 28;
}
