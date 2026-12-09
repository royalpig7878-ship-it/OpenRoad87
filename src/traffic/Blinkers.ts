/** Turn signals on traffic: when they flash, and where the lamps are in the art. */

/** Seconds each flash is lit, and dark. */
const FLASH_S = 0.32;

/** Is a car's blinker lit right now? Cars flash out of step with each other. */
export const blinkerLit = (timeS: number, id: number): boolean => Math.floor(timeS / FLASH_S + id * 0.37) % 2 === 0;

/** Rear view: the left lamp(s) in art pixels, [x, y, w, h]. The art is symmetric, so the right lamp is its mirror image. */
export const REAR_BLINKERS: Record<string, [number, number, number, number][]> = {
  traffic_sedan_back: [[14, 47, 23, 12]],
  traffic_sports_car_back: [[13, 40, 15, 12]],
  traffic_station_wagon_back: [[8, 54, 14, 12]],
  traffic_delivery_van_back: [[10, 130, 11, 18]],
  traffic_bus_back: [[8, 136, 15, 16]],
  traffic_semi_truck_back: [[14, 188, 18, 18], [13, 39, 10, 12]],
};

/** Front view (three-quarter, 192 px wide), for the mirror: centres of the lamps at the left and right of the picture. */
export const FRONT_BLINKERS: Record<string, { left: [number, number]; right: [number, number] }> = {
  traffic_sedan_front: { left: [20, 88], right: [109, 88] },
  traffic_sports_car_front: { left: [16, 84], right: [115, 84] },
  traffic_station_wagon_front: { left: [18, 96], right: [112, 96] },
  traffic_delivery_van_front: { left: [46, 98], right: [104, 98] },
  traffic_bus_front: { left: [38, 101], right: [95, 101] },
  traffic_semi_truck_front: { left: [40, 97], right: [88, 97] },
};

export const BLINKER_AMBER = 0xffa818;
export const BLINKER_CORE = 0xffe890;
