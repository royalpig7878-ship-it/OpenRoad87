import { RoadConfig } from './RoadTypes';

/** Default road geometry (960x540, horizon matches the sky art). */
export const DEFAULT_ROAD_CONFIG: RoadConfig = {
  width: 960,
  height: 540,
  // Raised from the sky art's baked 262 so more road shows through the windshield (sky layers are shifted to match).
  horizonY: 215,
  roadWidth: 2000,
  segmentLength: 200,
  rumbleLength: 3,
  lanes: 3,
  fieldOfView: 100,
  cameraHeight: 1000,
  drawDistance: 300,
  fogDensity: 5,
};
