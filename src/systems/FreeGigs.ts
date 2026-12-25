/**
 * Side gigs for free drive: every so often a small job turns up (a speed trap to beat, a quick delivery, some near
 * misses, a clean stretch), pays a little cash if you manage it, and then the road is quiet for a while.
 * Pure logic (no Phaser): the drive scene feeds it each frame and shows what it reports.
 */
export type GigKind = 'speed_trap' | 'delivery' | 'near_miss' | 'clean';

export interface Gig {
  kind: GigKind;
  title: string;
  reward: number;
  timeLeft: number;
  /** Distance driven (metres) when it began. */
  startM: number;
  /** Speed trap and delivery: the gate, as distance driven (metres). */
  gateM?: number;
  /** Speed trap: the speed to pass the gate at (km/h). */
  needKph?: number;
  /** Near misses: how many, and how many so far. */
  count?: number;
  got?: number;
  /** Clean stretch: how far to drive without hitting anything (metres). */
  lengthM?: number;
}

export interface GigFrame {
  distanceM: number;
  speedKph: number;
  nearMisses: number;
  hits: number;
  /** Police chasing you (no new gigs then). */
  busy: boolean;
}

export interface GigEvents {
  offered?: Gig;
  won?: Gig;
  /** Why it failed. */
  failed?: { gig: Gig; why: string };
}

const BASE_PAY: Record<GigKind, number> = { speed_trap: 150, delivery: 250, near_miss: 150, clean: 120 };
const KINDS: GigKind[] = ['speed_trap', 'delivery', 'near_miss', 'clean'];
/** Seconds of quiet road before the first gig, and between gigs. */
export const FIRST_WAIT: [number, number] = [12, 22];
export const GAP: [number, number] = [20, 40];
const MILE = 1609.344;

export class FreeGigs {
  gig: Gig | null = null;
  private wait: number;
  private last: GigKind | null = null;

  /** `rank`: 0 (rookie) .. 4 (legend): better drivers get faster traps and bigger pay. */
  /** Pay multiplier (endless free drive pays more the farther you get). */
  payFactor = 1;
  /** A one-off bonus on the next gig offered (a break at a diner: 1.5). */
  nextBonus = 1;

  constructor(private rand: () => number = Math.random, private rank = 0) {
    this.wait = this.between(FIRST_WAIT);
  }

  private between([a, b]: [number, number]): number {
    return a + (b - a) * this.rand();
  }

  private pay(kind: GigKind): number {
    return Math.round((BASE_PAY[kind] * (1 + 0.5 * this.rank) * this.payFactor) / 10) * 10;
  }

  private offer(f: GigFrame): Gig {
    const kinds = KINDS.filter((k) => k !== this.last);
    const kind = kinds[Math.floor(this.rand() * kinds.length)];
    this.last = kind;
    const base = { kind, reward: Math.round((this.pay(kind) * this.nextBonus) / 10) * 10, startM: f.distanceM };
    this.nextBonus = 1;
    if (kind === 'speed_trap') {
      const mph = 70 + 5 * Math.round(this.rand() * 2 + this.rank);
      return { ...base, title: 'SPEED TRAP', gateM: f.distanceM + 700, needKph: mph * 1.609344, timeLeft: 45 };
    }
    if (kind === 'delivery') {
      const m = Math.round((0.9 + this.rand() * 0.6) * MILE);
      return { ...base, title: 'QUICK DELIVERY', gateM: f.distanceM + m, timeLeft: Math.round(m / 28 + 12) };
    }
    if (kind === 'near_miss') {
      const count = 3 + Math.floor(this.rand() * 3);
      return { ...base, title: 'DAREDEVIL', count, got: 0, timeLeft: 40 };
    }
    return { ...base, title: 'CLEAN DRIVING', lengthM: MILE, timeLeft: 100 };
  }

  /**
   * A diner's special job: a delivery 1 to 1.5 miles down the road at double pay, starting now. Only when no gig is
   * running (the scene checks).
   */
  offerSpecial(f: { distanceM: number }): Gig {
    const m = Math.round((1 + this.rand() * 0.5) * MILE);
    const reward = Math.round((this.pay('delivery') * 2 * this.nextBonus) / 10) * 10;
    this.nextBonus = 1;
    this.gig = { kind: 'delivery', title: 'DINER DELIVERY', reward, startM: f.distanceM, gateM: f.distanceM + m, timeLeft: Math.round(m / 28 + 15) };
    return this.gig;
  }

  update(dt: number, f: GigFrame): GigEvents {
    const ev: GigEvents = {};
    const g = this.gig;
    if (!g) {
      if (!f.busy) this.wait -= dt;
      if (this.wait <= 0) this.gig = ev.offered = this.offer(f);
      return ev;
    }
    g.timeLeft -= dt;
    const end = (won: boolean, why = ''): GigEvents => {
      this.gig = null;
      this.wait = this.between(GAP);
      if (won) ev.won = g;
      else ev.failed = { gig: g, why };
      return ev;
    };
    if (g.kind === 'speed_trap' && f.distanceM >= g.gateM!) {
      const mph = Math.round(f.speedKph / 1.609344);
      return f.speedKph >= g.needKph! ? end(true) : end(false, `TOO SLOW: ${mph} MPH`);
    }
    if (g.kind === 'delivery' && f.distanceM >= g.gateM!) return end(true);
    if (g.kind === 'near_miss') {
      g.got = (g.got ?? 0) + f.nearMisses;
      if (g.got >= g.count!) return end(true);
    }
    if (g.kind === 'clean') {
      if (f.hits > 0) return end(false, 'YOU HIT A CAR');
      if (f.distanceM - g.startM >= g.lengthM!) return end(true);
    }
    if (g.timeLeft <= 0) return end(false, 'OUT OF TIME');
    return ev;
  }

  /** What the player still has to do, in a few words. */
  static goal(g: Gig, distanceM: number): string {
    const left = (m: number) => `${(Math.max(0, m) / MILE).toFixed(2)} MI`;
    if (g.kind === 'speed_trap') return `PASS THE GATE AT ${Math.round(g.needKph! / 1.609344)}+ MPH  ${Math.round((Math.max(0, g.gateM! - distanceM) * 3.28084) / 10) * 10} FT`;
    if (g.kind === 'delivery') return `REACH THE GATE  ${left(g.gateM! - distanceM)}`;
    if (g.kind === 'near_miss') return `NEAR MISSES  ${g.got ?? 0} OF ${g.count}`;
    return `NO CRASHES FOR  ${left(g.startM + g.lengthM! - distanceM)}`;
  }
}
