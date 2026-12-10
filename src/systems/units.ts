/** The game shows speed in mph (the dial and the road signs are mph); physics and police run in km/h. */
export const KPH_PER_MPH = 1.609344;
export const kphToMph = (kph: number): number => kph / KPH_PER_MPH;
export const mphToKph = (mph: number): number => mph * KPH_PER_MPH;
/** Metres to feet, and a distance in metres as miles for display (e.g. "1.24 MI"). */
export const metresToFeet = (m: number): number => m * 3.28084;
export const fmtMiles = (m: number, digits = 2): string => `${(Math.max(0, m) / 1609.344).toFixed(digits)} MI`;
export const litresToGallons = (l: number): number => l / 3.78541;
export const kmToMiles = (km: number): number => km / KPH_PER_MPH;
