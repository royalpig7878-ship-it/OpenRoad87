import type Phaser from 'phaser';

/** Runs the wipers on their own: intermittent in drizzle, continuous in rain, quick in a storm, then a last pass to dry the glass. */
export class WiperMotor {
  /** 0 = parked out of sight, 1 = far end of the sweep. */
  position = 0;
  running = false;
  private phase = 0;
  private wait = 0;

  /** `dropsLeft`: drops still on the part of the glass the wipers reach. Returns true on the frame a sweep starts. */
  update(dt: number, rain: number, dropsLeft: number): boolean {
    let started = false;
    if (!this.running) {
      this.wait -= dt;
      if (this.wait <= 0 && (dropsLeft > (rain > 0.05 ? 6 : 2))) {
        this.running = started = true;
        this.phase = 0;
      }
    }
    if (this.running) {
      this.phase += dt / (1.35 - 0.6 * Math.min(1, rain));
      if (this.phase >= 1) {
        this.running = false;
        this.phase = 0;
        this.wait = rain >= 0.5 ? 0 : 0.6 + 2 * (1 - rain / 0.5);
      }
    }
    this.position = (1 - Math.cos(this.phase * Math.PI * 2)) / 2;
    return started;
  }
}

/** Two arms that sweep together. The dash hides them (and their pivots) when parked. Screen units, y down. */
export const ARMS = [{ x: 322, y: 318 }, { x: 648, y: 318 }];
export const ARM_LENGTH = 262;
const BLADE_FROM = 0.24;
/** Arm angle in degrees (0 = pointing right, 90 = up): parked lying left, sweeping over to the right. */
const PARKED_DEG = 182;
const FULL_DEG = 38;
export const wiperAngle = (position: number): number => PARKED_DEG + (FULL_DEG - PARKED_DEG) * position;

/** The visible glass. */
const GLASS = { x0: 8, x1: 952, y0: 34, y1: 300 };
const MAX_DROPS = 170;

interface Drop { x: number; y: number; r: number; age: number; run: number; life: number }

/** Does a wiper reach this point? (Within some arm's length and arc.) */
export function wiperReaches(x: number, y: number): boolean {
  return ARMS.some((a) => {
    const d = Math.hypot(x - a.x, y - a.y);
    const deg = (Math.atan2(a.y - y, x - a.x) * 180) / Math.PI;
    return d > ARM_LENGTH * BLADE_FROM && d < ARM_LENGTH && deg > FULL_DEG && deg < PARKED_DEG;
  });
}

/** Is a point wiped when the arms move from position `a` to `b`? */
export function wiped(x: number, y: number, a: number, b: number): boolean {
  const lo = Math.min(wiperAngle(a), wiperAngle(b)) - 1.5, hi = Math.max(wiperAngle(a), wiperAngle(b)) + 1.5;
  return ARMS.some((arm) => {
    const d = Math.hypot(x - arm.x, y - arm.y);
    const deg = (Math.atan2(arm.y - y, x - arm.x) * 180) / Math.PI;
    return d > ARM_LENGTH * BLADE_FROM && d < ARM_LENGTH && deg >= lo && deg <= hi;
  });
}

/** Raindrops on the windshield and the wipers that clear them. Drawn between the world and the cockpit frame. */
export class Windshield {
  readonly motor = new WiperMotor();
  private g: Phaser.GameObjects.Graphics;
  private drops: Drop[] = [];
  private spawn = 0;

  constructor(scene: Phaser.Scene, depth = 18) {
    this.g = scene.add.graphics().setDepth(depth);
  }

  /** Returns true on the frame the wipers start a sweep (for the sound). */
  update(dt: number, rain: number, speedKph: number, night: boolean): boolean {
    // New drops: more in heavier rain, and more as you drive into it.
    this.spawn += dt * rain * (55 + speedKph * 0.45);
    if (rain < 0.03) this.spawn = 0;
    for (; this.spawn >= 1; this.spawn--) {
      if (this.drops.length >= MAX_DROPS) this.drops.shift();
      this.drops.push({
        x: GLASS.x0 + Math.random() * (GLASS.x1 - GLASS.x0), y: GLASS.y0 + Math.random() * (GLASS.y1 - GLASS.y0),
        r: Math.random() < 0.2 ? 3 : Math.random() < 0.5 ? 2 : 1, age: 0, run: Math.random(), life: 3 + Math.random() * 5,
      });
    }

    const before = this.motor.position;
    let inReach = 0;
    for (const d of this.drops) if (wiperReaches(d.x, d.y)) inReach++;
    const started = this.motor.update(dt, rain, inReach);
    const after = this.motor.position;

    // Slow: drops run down the glass. Fast: the wind pushes them up and outwards.
    const wind = Math.min(1, speedKph / 160);
    let kept = 0;
    for (const d of this.drops) {
      d.age += dt;
      if (d.r > 1 && d.run > 0.55) {
        d.y += (26 - 70 * wind) * d.r * 0.5 * dt;
        d.x += ((d.x - 480) / 480) * 46 * wind * dt;
      }
      const gone = d.age > d.life || d.y > GLASS.y1 || d.y < GLASS.y0 || d.x < GLASS.x0 || d.x > GLASS.x1;
      if (!gone && !(before !== after && wiped(d.x, d.y, before, after))) this.drops[kept++] = d;
    }
    this.drops.length = kept;

    this.draw(after, night, wind);
    return started;
  }

  private draw(position: number, night: boolean, wind: number): void {
    const g = this.g;
    g.clear();
    const body = night ? 0x6f86a8 : 0xb8d4ea, light = night ? 0xb8cce8 : 0xffffff, dark = night ? 0x10182c : 0x46607a;
    for (const d of this.drops) {
      const a = Math.min(1, d.age * 8) * Math.min(1, (d.life - d.age) * 1.5);
      const x = Math.round(d.x), y = Math.round(d.y);
      if (d.r === 1) {
        g.fillStyle(body, 0.55 * a).fillRect(x, y, 2, 2);
        continue;
      }
      const s = d.r * 2;
      // A little trail behind a drop that is moving.
      if (d.run > 0.55) g.fillStyle(body, 0.22 * a).fillRect(x + s / 2 - 1, wind > 0.37 ? y + s : y - s * 2, 2, s * 2);
      g.fillStyle(dark, 0.4 * a).fillRect(x, y + s - 1, s, 2).fillRect(x + s - 1, y + 1, 2, s - 1);
      g.fillStyle(body, 0.5 * a).fillRect(x, y + 1, s, s - 1).fillRect(x + 1, y, s - 2, 1);
      g.fillStyle(light, 0.85 * a).fillRect(x + 1, y + 1, d.r - 1, d.r - 1);
    }
    if (position < 0.004) return;
    const rad = (wiperAngle(position) * Math.PI) / 180;
    const cx = Math.cos(rad), cy = -Math.sin(rad);
    for (const arm of ARMS) {
      const at = (t: number, off = 0): [number, number] => [arm.x + cx * ARM_LENGTH * t - cy * off, arm.y + cy * ARM_LENGTH * t + cx * off];
      const [ax, ay] = at(0), [bx, by] = at(0.62), [c0, c1] = at(BLADE_FROM), [d0, d1] = at(1);
      const [h0, h1] = at(BLADE_FROM, 3), [k0, k1] = at(0.98, 3);
      g.lineStyle(5, 0x101116, 1).lineBetween(ax, ay, bx, by); // arm
      g.lineStyle(2, 0x3c3f48, 1).lineBetween(h0, h1, k0, k1); // frame
      g.lineStyle(4, 0x08090c, 1).lineBetween(c0, c1, d0, d1); // rubber blade
    }
  }

  destroy(): void {
    this.g.destroy();
  }
}
