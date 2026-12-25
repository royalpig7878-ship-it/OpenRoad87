/**
 * Random weather that changes during a drive. Picks a kind of weather (each place has its own climate), keeps it for a
 * while, then moves to another. Everything ramps: clouds gather before the rain, and the rain stops before they clear.
 * Looks only: it does not change how the car grips. Pure logic (no Phaser).
 */
export type WeatherKind = 'clear' | 'cloudy' | 'drizzle' | 'rain' | 'storm' | 'fog';

interface KindSpec {
  rain: number;
  fog: number;
  /** How grey the sky and the colours get. */
  gloom: number;
  /** How long it lasts, in seconds. */
  lasts: [number, number];
}

export const WEATHER_KINDS: Record<WeatherKind, KindSpec> = {
  clear: { rain: 0, fog: 0, gloom: 0, lasts: [80, 160] },
  cloudy: { rain: 0, fog: 0.05, gloom: 0.55, lasts: [30, 60] },
  drizzle: { rain: 0.3, fog: 0.1, gloom: 0.65, lasts: [35, 60] },
  rain: { rain: 0.65, fog: 0.2, gloom: 0.85, lasts: [40, 70] },
  storm: { rain: 1, fog: 0.35, gloom: 1, lasts: [35, 60] },
  fog: { rain: 0, fog: 0.5, gloom: 0.45, lasts: [35, 60] },
};

export type Climate = Record<WeatherKind, number>;
const TEMPERATE: Climate = { clear: 40, cloudy: 18, drizzle: 14, rain: 14, storm: 6, fog: 8 };
/** Relative chance of each kind of weather, by environment. */
export const CLIMATES: Record<string, Climate> = {
  mountain: { clear: 36, cloudy: 18, drizzle: 12, rain: 12, storm: 8, fog: 14 },
  desert: { clear: 62, cloudy: 18, drizzle: 6, rain: 4, storm: 8, fog: 2 },
  coastal: { clear: 40, cloudy: 16, drizzle: 16, rain: 12, storm: 4, fog: 12 },
  forest: { clear: 32, cloudy: 18, drizzle: 18, rain: 16, storm: 6, fog: 10 },
  country: TEMPERATE,
  night: TEMPERATE,
  neon: { clear: 34, cloudy: 16, drizzle: 20, rain: 22, storm: 6, fog: 2 },
};

/** Change per second while ramping (a full swing takes 8 to 10 s). */
const RAMP = { rain: 0.12, fog: 0.08, gloom: 0.1 };

/** Chance a drive stays clear the whole way: this, plus this share of how sunny the place is (60-70% in all). */
const CALM_BASE = 0.42;
const CALM_PER_SUN = 0.45;

/** Rain, storms and fog: at most one of these per drive. */
const isSpell = (k: WeatherKind): boolean => k !== 'clear' && k !== 'cloudy';

/** The next weather is known this many seconds ahead (the drive scene warns of storms). */
export const FORECAST_S = 12;

const toward = (v: number, target: number, step: number): number => v + Math.max(-step, Math.min(step, target - v));

export class DynamicWeather {
  kind: WeatherKind;
  rain: number;
  fog: number;
  gloom: number;
  private left: number;
  /** The weather coming next, chosen FORECAST_S before the change (so a storm can be announced), else null. */
  next: WeatherKind | null = null;
  /** Rain (or fog) has had its turn this drive: from now on it stays dry and clear-ish. */
  private hadSpell = false;

  constructor(envId: string, private rand: () => number = Math.random, fixed?: WeatherKind) {
    // Most drives have no weather at all: a sunny place more often than a rainy one.
    const climate = CLIMATES[envId] ?? TEMPERATE;
    const sunny = climate.clear / Object.values(climate).reduce((a, b) => a + b, 0);
    const calm = !fixed && this.rand() < CALM_BASE + CALM_PER_SUN * sunny;
    this.kind = fixed ?? (calm ? 'clear' : this.pick(envId));
    this.hadSpell = isSpell(this.kind);
    const k = WEATHER_KINDS[this.kind];
    this.rain = k.rain;
    this.fog = k.fog;
    this.gloom = k.gloom;
    this.left = fixed || calm ? Infinity : this.duration() * (0.4 + 0.6 * this.rand()); // joined part way through
  }

  private duration(): number {
    const [a, b] = WEATHER_KINDS[this.kind].lasts;
    return a + (b - a) * this.rand();
  }

  private pick(envId: string, not?: WeatherKind): WeatherKind {
    const climate = CLIMATES[envId] ?? TEMPERATE;
    const kinds = (Object.keys(climate) as WeatherKind[]).filter((k) => k !== not && !(this.hadSpell && isSpell(k)));
    let r = this.rand() * kinds.reduce((n, k) => n + climate[k], 0);
    for (const k of kinds) if ((r -= climate[k]) < 0) return k;
    return 'clear';
  }

  /** Switches to a kind of weather now (it still ramps in). */
  set(kind: WeatherKind): void {
    this.kind = kind;
    this.next = null;
    this.left = this.duration();
  }

  /** Seconds until the weather changes (Infinity when it is set to stay). */
  get secondsToChange(): number {
    return this.left;
  }

  update(dt: number, envId: string): void {
    this.left -= dt;
    if (this.left <= FORECAST_S && this.left > 0 && this.next === null) this.next = this.pick(envId, this.kind);
    if (this.left <= 0) {
      this.set(this.next ?? this.pick(envId, this.kind));
      this.next = null;
      if (isSpell(this.kind)) this.hadSpell = true;
    }
    const k = WEATHER_KINDS[this.kind];
    // Clouds first: it only rains as hard as the sky is dark. They stay until the rain has stopped.
    const canRain = Math.max(0, (this.gloom - 0.3) / 0.6);
    this.rain = toward(this.rain, Math.min(k.rain, Math.max(canRain, k.rain === 0 ? 0 : Math.min(this.rain, k.rain))), RAMP.rain * dt);
    if (k.gloom >= this.gloom || this.rain <= k.rain + 0.02) this.gloom = toward(this.gloom, k.gloom, RAMP.gloom * dt);
    this.fog = toward(this.fog, k.fog, RAMP.fog * dt);
  }
}
