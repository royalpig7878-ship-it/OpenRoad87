import type { PoliceLevel } from '../police/PoliceData';
import type { WeatherKind } from '../systems/DynamicWeather';
import { DifficultyName } from '../traffic/TrafficData';
import type { TimeOfDay } from '../road/environments/EnvironmentTypes';

export type ChallengeKind = 'time_trial' | 'checkpoint' | 'distance' | 'survival' | 'high_speed' | 'police_escape';
export type Medal = 'none' | 'bronze' | 'silver' | 'gold';

/** One arcade challenge: its rules, setting and the scores that earn medals. */
export interface ChallengeDef {
  id: string;
  name: string;
  kind: ChallengeKind;
  blurb: string;
  /** Default environment id (the player can pick another before starting). */
  env: string;
  /** Starting time in seconds (also the hard limit for non-checkpoint challenges). */
  timeLimit: number;
  /** Time trial: distance to the finish line, metres. */
  targetM?: number;
  /** Hard cap on the run's length in seconds (checkpoint time bonuses could otherwise last forever). */
  maxTimeS?: number;
  /** Checkpoint rush: a gate every `everyM` metres adds `bonusS` seconds. */
  checkpoint?: { everyM: number; bonusS: number };
  /** High-speed challenge: stay above `minKph` or the meter (seconds of grace) drains. */
  speed?: { minKph: number; meterS: number };
  trafficLevel: DifficultyName;
  /** Weather for the whole run (otherwise random). */
  weather?: WeatherKind;
  /** Time of day for the whole run (otherwise the road's own). */
  time?: TimeOfDay;
  /** An empty road (time attack: the same conditions every run, so times can be compared fairly). */
  noTraffic?: boolean;
  /** Stunt runs: near misses needed by the finish, or the run fails. */
  minNearMisses?: number;
  /**
   * Championship races: the rival on the road is one car of a field, so them finishing first does not end your
   * race; your place is worked out from everyone's finishing times (see Championship).
   */
  field?: boolean;
  /** A rival (see Rivals) racing you to the finish: they get there first, you lose. */
  rival?: string;
  /**
   * Police: level, and whether a pursuit begins once you are moving. `tune` overrides the level's numbers: in traffic
   * even a fast car averages about 150 km/h, so free-drive cruisers could never be outrun in the time allowed.
   */
  police?: { level: number; startPursuit: boolean; tune?: Partial<PoliceLevel> };
  /** Score needed for each medal. */
  medals: { bronze: number; silver: number; gold: number };
}

export const CHALLENGES: ChallengeDef[] = [
  {
    id: 'time_trial', name: 'Time Trial', kind: 'time_trial',
    blurb: 'Reach the finish line 1.9 miles away before time runs out. The more time you have left, the better the medal.',
    env: 'mountain', timeLimit: 95, targetM: 3000, trafficLevel: 'easy',
    medals: { bronze: 3000, silver: 3900, gold: 5200 },
  },
  {
    id: 'checkpoint', name: 'Checkpoint Rush', kind: 'checkpoint',
    blurb: 'Every checkpoint adds time. Keep it going until the clock hits zero.',
    env: 'desert', timeLimit: 50, maxTimeS: 240, checkpoint: { everyM: 1000, bonusS: 16 }, trafficLevel: 'normal',
    medals: { bronze: 4500, silver: 9000, gold: 16000 },
  },
  {
    id: 'distance', name: 'Long Haul', kind: 'distance',
    blurb: 'Drive as far as you can in 150 seconds.',
    env: 'country', timeLimit: 150, trafficLevel: 'normal',
    medals: { bronze: 3000, silver: 5200, gold: 9000 },
  },
  {
    id: 'survival', name: 'Rush Hour', kind: 'survival',
    blurb: 'Heavy traffic. Survive 90 seconds without wrecking the car. Near misses pay double.',
    env: 'night', timeLimit: 90, trafficLevel: 'extreme',
    medals: { bronze: 1200, silver: 3200, gold: 8500 },
  },
  {
    id: 'high_speed', name: 'Redline', kind: 'high_speed',
    blurb: 'Get above 90 mph and stay there. Slow down and the speed meter drains: run it dry and it is over.',
    env: 'coastal', timeLimit: 120, speed: { minKph: 145, meterS: 12 }, trafficLevel: 'easy',
    medals: { bronze: 2500, silver: 4000, gold: 6300 },
  },
  {
    id: 'police_escape', name: 'Hot Pursuit', kind: 'police_escape',
    blurb: 'The police are right behind you. Lose them within 2 minutes. Get busted and it is over.',
    env: 'forest', timeLimit: 120, trafficLevel: 'normal', police: { level: 2, startPursuit: true, tune: { topKph: 150, accel: 11, bustTime: 7 } },
    medals: { bronze: 4500, silver: 7800, gold: 8700 },
  },
];

/**
 * Cash for an arcade medal. Small on purpose: even gold every run pays less per minute than the worst rookie
 * career job, so arcade is for scores and practice and career stays the way to earn.
 */
export const ARCADE_MEDAL_PAY: Record<Medal, number> = { none: 0, bronze: 75, silver: 125, gold: 200 };

export const getChallenge = (id: string): ChallengeDef => CHALLENGES.find((c) => c.id === id) ?? CHALLENGES[0];
