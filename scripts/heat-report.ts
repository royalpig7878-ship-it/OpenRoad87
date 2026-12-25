// Overheating report, part 1: every car on a straight, flat road with the gas held down, automatic and manual,
// stock and fully upgraded. Measures when the warning, the overheat (limp mode) and a blown engine come.
// Run: npm run report:heat   (part 2, real jobs with a driver who never lifts off: MODE=heat npm run sim:playthrough)
import { DrivingModel } from '../src/systems/DrivingModel';
import { VEHICLES } from '../src/vehicles/VehicleRoster';
import { applyUpgrades } from '../src/economy/VehicleTuning';
import { roadEdges } from '../src/road/RoadLayout';
import { emptyInput } from '../src/controls/InputState';
import { VehicleSpec } from '../src/vehicles/VehicleSpec';

const DT = 1 / 60;
const LIMIT = 240; // seconds
const maxed = { engine: 3, transmission: 3, tires: 3, brakes: 3, suspension: 3, fuel: 3, handling: 3 };

type Style = 'auto' | 'manual, shifts near the redline' | 'manual, sits on the limiter in 4th';
function run(spec: VehicleSpec, style: Style) {
  const m = new DrivingModel(spec, roadEdges(3), 1, spec.fuelCapacity, 0);
  m.setTrackLength(1e12);
  m.transmission.mode = style === 'auto' ? 'auto' : 'manual';
  const out = { hot: NaN, over: NaN, blown: NaN, limp: 0, topMph: 0 };
  for (let t = 0; t < LIMIT; t += DT) {
    const s = m.state;
    const input = { ...emptyInput(), throttle: 1 };
    if (style !== 'auto') {
      const norm = s.rpm / spec.redlineRpm;
      const cap = style === 'manual, sits on the limiter in 4th' ? 4 : 6;
      if (norm > 0.92 && s.gear < cap && !s.shifting) input.gearUp = true;
    }
    const st = m.update(DT, input, { curve: 0, barrier: false });
    if (st.events.includes('engine_hot') && isNaN(out.hot)) out.hot = t;
    if (st.events.includes('overheat') && isNaN(out.over)) out.over = t;
    if (st.engineBlown && isNaN(out.blown)) out.blown = t;
    if (st.overheated) out.limp += DT;
    out.topMph = Math.max(out.topMph, st.speedKph / 1.609344);
  }
  return out;
}

const f = (n: number) => (isNaN(n) ? 'never' : `${n.toFixed(0)} s`);
console.log(`Gas held down for ${LIMIT} s on a straight road (no traffic, no lifting off).`);
console.log('car | setup | gearbox | "engine hot" at | overheated at | blown at | limp time | top speed');
for (const v of VEHICLES) {
  for (const [label, spec] of [['stock', v], ['maxed', applyUpgrades(v, maxed)]] as const) {
    for (const style of ['auto', 'manual, shifts near the redline', 'manual, sits on the limiter in 4th'] as Style[]) {
      const r = run(spec, style);
      console.log(`${v.name} | ${label} | ${style} | ${f(r.hot)} | ${f(r.over)} | ${f(r.blown)} | ${r.limp.toFixed(0)} s | ${r.topMph.toFixed(0)} mph`);
    }
  }
}
