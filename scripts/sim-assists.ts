// Headless checks of Milestone 5 with the real driving model: the assists are off by default and change
// nothing until chosen; steering assist helps through bends and away from the road edge without stopping you
// pulling over; stability assist holds the line in a too-fast bend; nothing makes the car faster; tyre
// choice trades dry grip for wet grip as described; choices save and load.
import { DrivingModel } from '../src/systems/DrivingModel';
import { Assists, NO_ASSISTS, TIRES, TireType, parseSteerAssist, parseTire, tireGrip } from '../src/systems/Assists';
import { roadEdges } from '../src/road/RoadLayout';
import { emptyInput, InputState } from '../src/controls/InputState';
import { getVehicle } from '../src/vehicles/VehicleRoster';
import { createProfile, deserializeProfile, serializeProfile } from '../src/economy/Profile';
import { DEFAULT_SETTINGS, parseSettings } from '../src/save/Settings';

let failures = 0;
const check = (name: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`);
  if (!ok) failures++;
};

const DT = 1 / 60;
const inp = (o: Partial<InputState>): InputState => ({ ...emptyInput(), ...o });
const straight = { curve: 0, barrier: false };
const car = getVehicle('vortex_gt');

function model(assists: Assists = NO_ASSISTS, tire: TireType = 'allseason', wet = 0): DrivingModel {
  const m = new DrivingModel(car, roadEdges(3), 1e12);
  m.assists = { ...assists };
  m.tire = tire;
  m.wet = wet;
  return m;
}

function cruise(m: DrivingModel, kph: number): void {
  for (let t = 0; t < 60 && m.state.speedKph < kph; t += DT) m.update(DT, inp({ throttle: 1 }), straight);
}

/** Seconds a hands-off car stays on the road in a steady bend. */
function handsOff(a: Assists, curve: number, kph: number): number {
  const m = model(a);
  cruise(m, kph);
  let t = 0;
  for (; t < 20 && Math.abs(m.state.playerX) < 1; t += DT) m.update(DT, inp({ throttle: kph > 150 ? 0.7 : 0.5 }), { curve, barrier: false });
  return t;
}

/** A simple driver who steers back toward the middle lane through a bend; returns how hard they had to steer (average). */
function steerEffort(a: Assists, curve: number): { effort: number; worstX: number } {
  const m = model(a);
  cruise(m, 140);
  let sum = 0, n = 0, worst = 0;
  for (let t = 0; t < 12; t += DT) {
    const s = m.state;
    const steer = Math.max(-1, Math.min(1, -s.playerX * 2.5 - s.heading * 40 + curve * 0.25));
    m.update(DT, inp({ throttle: 0.6, steer }), { curve, barrier: false });
    sum += Math.abs(steer);
    n++;
    worst = Math.max(worst, Math.abs(s.playerX));
  }
  return { effort: sum / n, worstX: worst };
}

// ------------------------------------------------------------------ defaults
{
  check('assists are off by default in Settings', DEFAULT_SETTINGS.steerAssist === 'off' && DEFAULT_SETTINGS.stabilityAssist === false);
  check('a new car model has no assists and stock tyres', (() => {
    const m = new DrivingModel(car, roadEdges(3), 1e12);
    return m.assists.steer === 'off' && !m.assists.stability && m.tire === 'allseason';
  })());
  let same = true;
  for (const w of [0, 0.3, 0.7, 1]) for (const k of [0.12, 0.18]) if (tireGrip('allseason', w, k) !== 1 - k * w) same = false;
  check('stock tyres give exactly the old grip and braking numbers in every weather', same);
  const m = model();
  let assisted = false;
  for (let t = 0; t < 20; t += DT) if (m.update(DT, inp({ throttle: 1, steer: Math.sin(t) }), { curve: 4, barrier: false }).assisting) assisted = true;
  check('with assists off nothing ever assists', !assisted);
}

// ------------------------------------------------------------------ steering assist
{
  const off = handsOff(NO_ASSISTS, 3, 140), light = handsOff({ steer: 'light', stability: false }, 3, 140), strong = handsOff({ steer: 'strong', stability: false }, 3, 140);
  check('hands off in a bend: steering assist keeps you on the road longer', light > off * 1.2 && strong > light, `off ${off.toFixed(1)} s, light ${light.toFixed(1)} s, strong ${strong.toFixed(1)} s`);
  check('...but it does not drive for you (strong still drifts out of a long bend)', strong < 20, `${strong.toFixed(1)} s`);
  const e0 = steerEffort(NO_ASSISTS, 4), e2 = steerEffort({ steer: 'strong', stability: false }, 4);
  check('through a bend a driver needs less steering with the assist', e2.effort < e0.effort * 0.8, `${e0.effort.toFixed(2)} -> ${e2.effort.toFixed(2)}`);

  // Drifting out of a gentle bend with no steering: the edge-keeping part slows the drift near the edge.
  const drift = (a: Assists) => {
    const m = model(a);
    cruise(m, 120);
    let t = 0;
    for (; t < 20 && Math.abs(m.state.playerX) < 1; t += DT) m.update(DT, inp({ throttle: 0.45 }), { curve: 1.2, barrier: false });
    return t;
  };
  const d0 = drift(NO_ASSISTS), d1 = drift({ steer: 'light', stability: false });
  check('drifting out of a gentle bend: much longer before you leave the road', d1 > d0 * 1.5, `${d0.toFixed(1)} s -> ${d1.toFixed(1)} s`);

  // Pulling over on purpose (for a stop) still works.
  const m = model({ steer: 'strong', stability: false });
  cruise(m, 60);
  for (let t = 0; t < 4 && m.state.playerX < 1.1; t += DT) m.update(DT, inp({ throttle: 0.3, steer: 0.6 }), straight);
  check('steering onto the shoulder on purpose is never blocked', m.state.playerX >= 1.1, `reached ${m.state.playerX.toFixed(2)}`);

  const lc = (a: Assists) => {
    const mm = model(a);
    cruise(mm, 120);
    let t = 0;
    for (; t < 5 && mm.state.playerX > -0.6; t += DT) mm.update(DT, inp({ throttle: 0.5, steer: -0.8 }), straight);
    return t;
  };
  check('lane changes on a straight are just as quick', Math.abs(lc({ steer: 'strong', stability: false }) - lc(NO_ASSISTS)) < 0.05);
}

// ------------------------------------------------------------------ stability assist
{
  // Flat out into bends of different tightness, with a driver steering as hard as needed.
  const bend = (a: Assists, curve: number) => {
    const m = model(a);
    cruise(m, 200);
    let off = 0, eased = 0, firstOff = 10;
    for (let t = 0; t < 10; t += DT) {
      const s = m.state;
      const steer = Math.max(-1, Math.min(1, -s.playerX * 2.5 - s.heading * 40 + curve * 0.15));
      m.update(DT, inp({ throttle: 1, steer }), { curve, barrier: false });
      if (Math.abs(s.playerX) > 1) {
        off += DT;
        firstOff = Math.min(firstOff, t);
      }
      if (s.throttle < 0.9) eased += DT;
    }
    return { off, eased, firstOff, end: m.state.speedKph };
  };
  let better = 0, worse = 0;
  const rows: string[] = [];
  for (const c of [3, 4, 5, 6]) {
    const b0 = bend(NO_ASSISTS, c), b1 = bend({ steer: 'off', stability: true }, c);
    if (b1.firstOff > b0.firstOff + 0.05) better++;
    if (b1.firstOff < b0.firstOff - 0.05) worse++;
    rows.push(`curve ${c}: ${b0.firstOff >= 10 ? 'never' : b0.firstOff.toFixed(1) + ' s'} -> ${b1.firstOff >= 10 ? 'never' : b1.firstOff.toFixed(1) + ' s'}`);
    if (c === 4) check('a bend just too fast for the car: with stability assist you never leave the road', b0.firstOff < 10 && b1.firstOff >= 10, `off road ${b0.off.toFixed(1)} s -> ${b1.off.toFixed(1)} s`);
  }
  check('flat out into bends too fast for the car: stability assist keeps you on the road longer, never shorter', better >= 3 && worse === 0, `first off the road: ${rows.join(', ')}`);
  const easy = bend({ steer: 'off', stability: true }, 1);
  check('in a bend the car can take flat out, it never touches the gas', easy.eased === 0);

  const acc = (a: Assists) => {
    const m = model(a);
    let t = 0;
    for (; t < 30 && m.state.speedKph < 96.6; t += DT) m.update(DT, inp({ throttle: 1 }), straight);
    let top = 0;
    for (let u = 0; u < 60; u += DT) top = Math.max(top, m.update(DT, inp({ throttle: 1 }), straight).speedKph);
    return { t, top };
  };
  const a0 = acc(NO_ASSISTS), a1 = acc({ steer: 'strong', stability: true });
  check('assists never make the car faster or slower on a straight (0-60 and top speed)', Math.abs(a0.t - a1.t) < 1e-9 && Math.abs(a0.top - a1.top) < 1e-9, `${a0.t.toFixed(2)} s, ${a0.top.toFixed(1)} km/h both ways`);
  const flag = model({ steer: 'off', stability: true });
  cruise(flag, 200);
  let lit = false;
  for (let t = 0; t < 3; t += DT) if (flag.update(DT, inp({ throttle: 1, steer: 0.9 }), { curve: 6, barrier: false }).assisting) lit = true;
  check('the cockpit ASSIST lamp is told when an assist helps', lit);
}

// ------------------------------------------------------------------ tyres
{
  const stop = (tire: TireType, wet: number) => {
    const m = model(NO_ASSISTS, tire, wet);
    cruise(m, 100);
    let d = 0;
    for (let t = 0; t < 30 && m.state.speedKph > 0.5; t += DT) {
      m.update(DT, inp({ brake: 1 }), straight);
      d += (m.state.speedKph / 3.6) * DT;
    }
    return d * 3.281;
  };
  const dry = { a: stop('allseason', 0), s: stop('sport', 0), w: stop('wet', 0) };
  const rain = { a: stop('allseason', 1), s: stop('sport', 1), w: stop('wet', 1) };
  check('dry road: sport tyres stop shortest, wet-weather tyres a little longer', dry.s < dry.a && dry.w > dry.a && dry.w < dry.a * 1.06, `sport ${dry.s.toFixed(0)} ft, stock ${dry.a.toFixed(0)} ft, wet ${dry.w.toFixed(0)} ft`);
  check('storm: wet-weather tyres stop shortest, sport tyres longest', rain.w < rain.a && rain.s > rain.a, `wet ${rain.w.toFixed(0)} ft, stock ${rain.a.toFixed(0)} ft, sport ${rain.s.toFixed(0)} ft`);
  check('no tyre is best in all weather', !(dry.s <= dry.w && rain.s <= rain.w) && !(dry.w <= dry.s && rain.w <= rain.s));
  check('the differences are noticeable but small (under 12%)', [dry.s, dry.w].every((v) => Math.abs(v / dry.a - 1) < 0.12) && [rain.s, rain.w].every((v) => Math.abs(v / rain.a - 1) < 0.12));
  const grip = (tire: TireType, wet: number) => handsOff(NO_ASSISTS, 3, 140) && (() => {
    const m = model(NO_ASSISTS, tire, wet);
    cruise(m, 140);
    let t = 0;
    for (; t < 20 && Math.abs(m.state.playerX) < 1; t += DT) {
      const s = m.state;
      m.update(DT, inp({ throttle: 0.6, steer: Math.max(-1, Math.min(1, -s.playerX * 2.5 - s.heading * 40 + 0.75)) }), { curve: 5, barrier: false });
    }
    return t;
  })();
  check('wet-weather tyres hold a wet bend at least as well as stock', grip('wet', 1) >= grip('allseason', 1));
  check('all three tyres have a name and a plain description', Object.values(TIRES).every((t) => /^[A-Z -]+$/.test(t.name) && t.blurb.length > 10));

  const p = createProfile();
  p.vehicles[p.selectedVehicle].tire = 'wet';
  check('fitted tyres survive a save and reload', deserializeProfile(serializeProfile(p)).vehicles[p.selectedVehicle].tire === 'wet');
  check('a save from before Milestone 5 loads with stock tyres', deserializeProfile(serializeProfile(createProfile())).vehicles[p.selectedVehicle].tire === undefined);
  check('unknown tyre or assist values fall back to stock / off', parseTire('slicks') === 'allseason' && parseSteerAssist(5) === 'off');
  const st = parseSettings(JSON.stringify({ steerAssist: 'strong', stabilityAssist: true }));
  check('assist settings save and load', st.steerAssist === 'strong' && st.stabilityAssist === true && parseSettings('{}').steerAssist === 'off');
}

{
  const m = model({ steer: 'strong', stability: true }, 'sport', 0.5);
  cruise(m, 100);
  const t0 = performance.now();
  for (let i = 0; i < 100000; i++) m.update(DT, inp({ throttle: 0.7, steer: Math.sin(i / 90) }), { curve: 3, barrier: false });
  const withA = (performance.now() - t0) / 100000;
  const m2 = model();
  cruise(m2, 100);
  const t1 = performance.now();
  for (let i = 0; i < 100000; i++) m2.update(DT, inp({ throttle: 0.7, steer: Math.sin(i / 90) }), { curve: 3, barrier: false });
  const without = (performance.now() - t1) / 100000;
  check('assists add almost nothing to the cost per frame', withA - without < 0.002, `${(without * 1000).toFixed(2)} -> ${(withA * 1000).toFixed(2)} µs`);
}

console.log(failures === 0 ? '\nALL ASSIST CHECKS PASSED' : `\n${failures} ASSIST CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
