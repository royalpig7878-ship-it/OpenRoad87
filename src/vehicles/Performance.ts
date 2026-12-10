import { emptyInput } from '../controls/InputState';
import { roadEdges } from '../road/RoadLayout';
import { DrivingModel } from '../systems/DrivingModel';
import { VehicleSpec } from './VehicleSpec';

/** Real-world figures for a car, measured by driving it in the driving model on a straight, dry road. */
export interface Performance {
  /** Seconds from a standstill to 60 mph. */
  zeroToSixty: number;
  /** Feet to stop from 60 mph. */
  stopFeet: number;
}

const SIXTY_KPH = 96.56;
const DT = 1 / 120;
const cache = new Map<string, Performance>();

export function performanceOf(spec: VehicleSpec): Performance {
  const key = JSON.stringify(spec);
  const hit = cache.get(key);
  if (hit) return hit;
  const road = { curve: 0, barrier: false };
  const go = new DrivingModel(spec, roadEdges(3), 1e9);
  let t = 0;
  for (; t < 30 && go.state.speedKph < SIXTY_KPH; t += DT) {
    go.state.engineTemp = 0.45;
    go.update(DT, { ...emptyInput(), throttle: 1 }, road);
  }
  const stop = new DrivingModel(spec, roadEdges(3), 1e9);
  stop.state.speedKph = SIXTY_KPH;
  let metres = 0;
  for (let i = 0; i < 3000 && stop.state.speedKph > 0.5; i++) {
    stop.update(DT, { ...emptyInput(), brake: 1 }, road);
    metres += (stop.state.speedKph / 3.6) * DT;
  }
  const p = { zeroToSixty: t, stopFeet: metres * 3.28084 };
  cache.set(key, p);
  return p;
}
