import { lerpColor } from './RoadPalettes';

/** Multiplicative tint applied to sprites and strips for each time of day. */
export const TIME_TINT: Record<string, number> = { day: 0xffffff, sunset: 0xffd8c0, night: 0x7080b0, storm: 0xa8b0bc };

/** The sprite tint for a time of day under an overcast sky (`gloom` 0..1). */
export function skyTint(time: string, gloom: number): number {
  const base = TIME_TINT[time] ?? 0xffffff;
  return gloom <= 0 || time === 'storm' ? base : lerpColor(base, time === 'night' ? 0x586488 : TIME_TINT.storm, gloom);
}
