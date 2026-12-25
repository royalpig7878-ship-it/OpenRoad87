/**
 * Free drive setup: the sandbox choices made on the free-drive menu (which road, weather, time of day and how
 * busy the traffic is). Free drive is the playground, so every road is open here from the start; career keeps
 * its own reputation unlocks. Pure TypeScript (no Phaser) so it can be tested headless.
 */
import { ENVIRONMENTS } from '../road/environments/Environments';
import { Environment } from '../road/environments/EnvironmentTypes';
import { DifficultyName } from '../traffic/TrafficData';
import { WEATHER_KINDS, WeatherKind } from './DynamicWeather';

export type FreeTime = 'auto' | 'day' | 'sunset' | 'night';
export type FreeTraffic = 'auto' | DifficultyName;
/** Road events (road works, accidents, fog banks, police checkpoints): how often. */
export type FreeEvents = 'off' | 'some' | 'lots';

export interface FreeSetup {
  /** 'mixed' = a different road every area; otherwise one road (an environment id) the whole way. */
  road: string;
  /** 'random' = the weather changes as you drive; otherwise that weather all the time. */
  weather: 'random' | WeatherKind;
  /** 'auto' = each road's own time of day. */
  time: FreeTime;
  /** 'auto' = gets busier the farther you go; otherwise that level all the time. */
  traffic: FreeTraffic;
  /** Road events (see RoadEvents.ts). */
  events: FreeEvents;
}

export const DEFAULT_FREE_SETUP: FreeSetup = { road: 'mixed', weather: 'random', time: 'auto', traffic: 'auto', events: 'some' };

export const ROAD_CHOICES: string[] = ['mixed', ...ENVIRONMENTS.map((e) => e.id)];
export const WEATHER_CHOICES: FreeSetup['weather'][] = ['random', ...(Object.keys(WEATHER_KINDS) as WeatherKind[])];
export const TIME_CHOICES: FreeTime[] = ['auto', 'day', 'sunset', 'night'];
export const TRAFFIC_CHOICES: FreeTraffic[] = ['auto', 'easy', 'normal', 'hard', 'extreme'];
export const EVENT_CHOICES: FreeEvents[] = ['some', 'lots', 'off'];

/** Reads a saved setup defensively: anything missing or unknown falls back to its default. */
export function parseFreeSetup(raw: unknown): FreeSetup {
  const out = { ...DEFAULT_FREE_SETUP };
  if (typeof raw !== 'object' || raw === null) return out;
  const r = raw as Record<string, unknown>;
  if (typeof r.road === 'string' && ROAD_CHOICES.includes(r.road)) out.road = r.road;
  if (typeof r.weather === 'string' && (WEATHER_CHOICES as string[]).includes(r.weather)) out.weather = r.weather as FreeSetup['weather'];
  if (typeof r.time === 'string' && (TIME_CHOICES as string[]).includes(r.time)) out.time = r.time as FreeTime;
  if (typeof r.traffic === 'string' && (TRAFFIC_CHOICES as string[]).includes(r.traffic)) out.traffic = r.traffic as FreeTraffic;
  if (typeof r.events === 'string' && (EVENT_CHOICES as string[]).includes(r.events)) out.events = r.events as FreeEvents;
  return out;
}

/** The roads free drive can take you to: all seven, or just the one you picked. */
export function freeRoadPool(setup: FreeSetup): Environment[] {
  if (setup.road === 'mixed') return ENVIRONMENTS;
  const env = ENVIRONMENTS.find((e) => e.id === setup.road);
  return env ? [env] : ENVIRONMENTS;
}

/** Where a drive starts: the picked road, else the saved area when continuing, else any road. */
export function freeStartEnv(setup: FreeSetup, savedEnvId: string | null, rand: () => number = Math.random): string {
  if (setup.road !== 'mixed' && ENVIRONMENTS.some((e) => e.id === setup.road)) return setup.road;
  if (savedEnvId && ENVIRONMENTS.some((e) => e.id === savedEnvId)) return savedEnvId;
  return ENVIRONMENTS[Math.floor(rand() * ENVIRONMENTS.length) % ENVIRONMENTS.length].id;
}

/** Traffic for an area: the picked level, or the usual build-up (`auto`, from `endlessDifficulty`). */
export const freeTraffic = (setup: FreeSetup, autoLevel: DifficultyName): DifficultyName => (setup.traffic === 'auto' ? autoLevel : setup.traffic);

/** Words for the menu. */
export function setupLabel(kind: keyof FreeSetup, value: string): string {
  if (kind === 'road') return value === 'mixed' ? 'ALL ROADS (MIXED)' : (ENVIRONMENTS.find((e) => e.id === value)?.name ?? value).toUpperCase();
  if (kind === 'weather') return value === 'random' ? 'CHANGES AS YOU GO' : value.toUpperCase();
  if (kind === 'time') return value === 'auto' ? "ROAD'S OWN" : value.toUpperCase();
  if (kind === 'events') return value === 'off' ? 'OFF' : value === 'lots' ? 'LOTS' : 'NOW AND THEN';
  return value === 'auto' ? 'BUILDS UP' : value.toUpperCase();
}

/** The next (or previous) choice for one setting. */
export function cycleSetup(setup: FreeSetup, kind: keyof FreeSetup, dir: 1 | -1 = 1): FreeSetup {
  const list: string[] = kind === 'road' ? ROAD_CHOICES : kind === 'weather' ? WEATHER_CHOICES : kind === 'time' ? TIME_CHOICES : kind === 'events' ? EVENT_CHOICES : TRAFFIC_CHOICES;
  const i = list.indexOf(setup[kind]);
  return { ...setup, [kind]: list[(i + dir + list.length) % list.length] } as FreeSetup;
}
