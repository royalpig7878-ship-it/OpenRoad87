// Headless checks of the driving school: a bot passes every lesson with the real driving model, steps only move on
// once their goal is met, a bust restarts the police lesson, and passed lessons are saved.
import { DrivingModel, DrivingState } from '../src/systems/DrivingModel';
import { LESSONS, LessonRun, SchoolFrame, nextLesson, parseSchool, passLesson } from '../src/systems/DrivingSchool';
import { roadEdges } from '../src/road/RoadLayout';
import { emptyInput, InputState } from '../src/controls/InputState';
import { getVehicle } from '../src/vehicles/VehicleRoster';
import { applyUpgrades } from '../src/economy/VehicleTuning';
import { noUpgrades } from '../src/economy/UpgradeData';
import { createProfile, deserializeProfile, serializeProfile } from '../src/economy/Profile';
import { kphToMph } from '../src/systems/units';

let failures = 0;
const check = (name: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`);
  if (!ok) failures++;
};

const DT = 1 / 60;
const straight = { curve: 0, barrier: false };
const inp = (o: Partial<InputState>): InputState => ({ ...emptyInput(), ...o });

/** What the world adds to a frame that the driving model does not know (traffic, police, pickups). */
interface World { nearMisses: number; crashes: number; escapes: number; pursuit: boolean; busted: boolean; gotFuel: boolean; gotRepair: boolean }
const calm = (): World => ({ nearMisses: 0, crashes: 0, escapes: 0, pursuit: false, busted: false, gotFuel: false, gotRepair: false });

function frame(s: DrivingState, w: World): SchoolFrame {
  return { dt: DT, speedMph: kphToMph(s.speedKph), playerX: s.playerX, onRoad: s.surface === 'road', gear: s.gear, metres: (s.speedKph / 3.6) * DT, engineTemp: s.engineTemp, ...w };
}

/**
 * Plays one lesson with a simple driver: `drive` gives the controls for the step it is on. Returns the seconds
 * taken (NaN if not passed within the time limit) and the seconds spent on each step.
 */
function play(index: number, drive: (step: number, s: DrivingState, t: number) => Partial<InputState>, world: (step: number, s: DrivingState, t: number) => Partial<World> = () => ({}), limit = 240) {
  const setup = LESSONS[index].setup;
  const spec = applyUpgrades(getVehicle('vortex_gt'), noUpgrades());
  const m = new DrivingModel(spec, roadEdges(3), 1e9, setup.fuel * spec.fuelCapacity, setup.damage);
  m.transmission.mode = setup.gearbox === 'manual' ? 'manual' : 'auto';
  const run = new LessonRun(index);
  const w = calm();
  const stepTimes: number[] = [];
  let stepStart = 0;
  let t = 0;
  for (; t < limit && !run.done; t += DT) {
    const step = run.step;
    const s = m.update(DT, inp(drive(step, m.state, t - stepStart)), straight);
    Object.assign(w, { gotFuel: false, gotRepair: false, busted: false }, world(step, s, t - stepStart));
    const ev = run.update(frame(s, w));
    if (ev.stepDone) { stepTimes.push(t - stepStart); stepStart = t; }
  }
  return { secs: run.done ? t : NaN, stepTimes, run, model: m };
}

const fmt = (r: { secs: number; stepTimes: number[] }) => `(${r.secs.toFixed(1)} s; steps ${r.stepTimes.map((x) => x.toFixed(1)).join(' / ')})`;

console.log('--- lessons ---');
check('eight lessons, in the order asked for', LESSONS.map((l) => l.id).join(',') === 'gas_brakes,steering,traffic,near_miss,gears,engine,fuel_damage,police');
check('every step says what to do and the texts fit the card (2 lines, 64 characters each)', LESSONS.every((l) => l.steps.every((s) => { const lines = s.text.split('\n'); return lines.length <= 2 && lines.every((x) => x.length <= 64); })));

{
  // 1. Gas and brakes: gas until 60, then brake.
  const r = play(0, (step) => (step === 0 ? { throttle: 1 } : { brake: 1 }));
  check('gas and brakes: a driver passes it', !isNaN(r.secs) && r.secs < 30, fmt(r));
  // Braking first does nothing: the brake step only comes after 60 mph.
  const lazy = play(0, () => ({ brake: 1 }), undefined, 20);
  check('  ...it does not pass without reaching 60 mph', isNaN(lazy.secs) && lazy.run.step === 0);
}
{
  // 2. Steering: left lane, right lane, then 10 s on the road above 55.
  let target = 0;
  const steerTo = (s: DrivingState, x: number) => Math.max(-1, Math.min(1, (x - s.playerX) * 3 - s.heading * 2));
  const r = play(1, (step, s) => {
    target = step === 0 ? -0.7 : step === 1 ? 0.7 : 0;
    return { throttle: 1, steer: steerTo(s, target) };
  });
  check('steering: a driver passes it', !isNaN(r.secs) && r.secs < 60, fmt(r));
  // Driving onto the grass starts the 10-second part over.
  const run = new LessonRun(1);
  const f = (o: Partial<SchoolFrame>): SchoolFrame => ({ dt: 0.1, speedMph: 60, playerX: 0, onRoad: true, gear: 4, metres: 2.7, engineTemp: 0.5, ...calm(), ...o });
  run.update(f({ playerX: -0.8 }));
  run.update(f({ playerX: 0.8 }));
  for (let i = 0; i < 80; i++) run.update(f({}));
  run.update(f({ onRoad: false }));
  const afterGrass = run.progress;
  for (let i = 0; i < 99; i++) run.update(f({}));
  check('  ...the grass starts the 10-second part over', afterGrass < 0.01 && !run.done && run.step === 2);
  run.update(f({}));
  check('  ...and 10 clean seconds pass it', run.done);
}
{
  // 3. Traffic: half a mile; a crash starts the distance over.
  let crashes = 0;
  const r = play(2, () => ({ throttle: 0.8 }), (_st, _s, t) => { if (t > 5 && t < 5 + DT) crashes++; return { crashes }; });
  check('traffic: half a mile passes it, after starting over once for a crash', !isNaN(r.secs) && r.secs > 15 && r.secs < 60, fmt(r));
}
{
  // 4. Near misses: three.
  let nm = 0;
  const r = play(3, () => ({ throttle: 0.8 }), (_st, _s, t) => { if (Math.floor(t / 4) > nm && nm < 5) nm++; return { nearMisses: nm }; });
  check('near misses: the third near miss passes it', !isNaN(r.secs), fmt(r));
}
{
  // 5. Gears: manual; up to 3rd, 4th above 50 mph, back down to 3rd.
  const r = play(4, (step, s) => {
    const shiftAt = 0.9 * 6500;
    if (step < 2) return { throttle: 1, gearUp: s.rpm > shiftAt && !s.shifting && s.gear < 4 };
    return { throttle: 0.3, gearDown: !s.shifting };
  });
  check('manual gears: a driver passes it', !isNaN(r.secs) && r.secs < 60, fmt(r));
  check('  ...the lesson uses the manual gearbox', r.model.transmission.mode === 'manual');
}
{
  // 6. Engine heat: sit on the red in 2nd until hot, shift up and lift to cool, then slow and shift down to 2nd.
  const r = play(5, (step, s, t) => {
    if (step === 0) return { throttle: 1, gearUp: s.gear < 2 && s.rpm > 5000 && !s.shifting };
    if (step === 1) return { throttle: 0.35, gearUp: s.gear < 4 && !s.shifting && t > 0.3 };
    return s.speedKph > 55 ? { brake: 0.6 } : { throttle: 0.2, gearDown: s.gear > 2 && !s.shifting };
  }, undefined, 300);
  check('engine heat: a driver passes it without blowing the engine', !isNaN(r.secs) && !r.model.state.engineBlown, fmt(r));
  check('  ...it takes under two minutes', r.secs < 120, `(${r.secs.toFixed(0)} s)`);
}
{
  // 7. Fuel and damage: grab a gas can, then a wrench (in that order).
  const r = play(6, () => ({ throttle: 0.6 }), (st, _s, t) => (t > 3 && t < 3 + DT ? (st === 0 ? { gotFuel: true } : { gotRepair: true }) : {}));
  check('fuel and damage: a gas can then a wrench pass it', !isNaN(r.secs), fmt(r));
  const run = new LessonRun(6);
  const f = (o: Partial<SchoolFrame>): SchoolFrame => ({ dt: 0.1, speedMph: 40, playerX: 0, onRoad: true, gear: 3, metres: 1.8, engineTemp: 0.5, ...calm(), ...o });
  run.update(f({ gotRepair: true }));
  check('  ...a wrench first does not count for the gas can', run.step === 0);
  check('  ...the lesson starts low on fuel and damaged', LESSONS[6].setup.fuel < 0.2 && LESSONS[6].setup.damage > 0 && LESSONS[6].setup.pickups.join() === 'fuel,repair');
}
{
  // 8. Police: a chase starts, escape it. Busted sends the lesson back to the start.
  const run = new LessonRun(7);
  const f = (o: Partial<SchoolFrame>): SchoolFrame => ({ dt: 0.1, speedMph: 90, playerX: 0, onRoad: true, gear: 5, metres: 4, engineTemp: 0.5, ...calm(), ...o });
  run.update(f({ pursuit: true }));
  check('police: the chase starting moves to "get away"', run.step === 1);
  run.update(f({ pursuit: true, busted: true }));
  check('  ...busted starts the lesson over (no fine, try again)', run.step === 0 && !run.done);
  run.update(f({ pursuit: true }));
  run.update(f({ escapes: 1 }));
  check('  ...escaping passes it', run.done);
  check('  ...the lesson has police and traffic on', LESSONS[7].setup.police && LESSONS[7].setup.traffic !== 'off');
  check('  ...only the police lesson has police', LESSONS.filter((l) => l.setup.police).length === 1);
}

console.log('--- saving ---');
{
  let done: string[] = [];
  check('a new save has no lessons passed, so the list starts at lesson 1', createProfile().school.length === 0 && nextLesson([]) === 0);
  done = passLesson(done, 'traffic');
  done = passLesson(done, 'gas_brakes');
  done = passLesson(done, 'traffic');
  check('passing lessons keeps them in order, no repeats', done.join() === 'gas_brakes,traffic');
  check('the list starts on the first lesson not passed', nextLesson(done) === 1);
  check('with all passed, the list starts at lesson 1 again', nextLesson(LESSONS.map((l) => l.id)) === 0);
  const p = createProfile();
  p.school = done;
  check('passed lessons survive a save and reload', deserializeProfile(serializeProfile(p)).school.join() === 'gas_brakes,traffic');
  check('a save from before the school loads with none passed', deserializeProfile(JSON.stringify({ money: 5 })).school.length === 0);
  check('unknown or broken entries are dropped', parseSchool(['steering', 'flying', 7, null]).join() === 'steering' && parseSchool('x').length === 0);
}

console.log(failures === 0 ? '\nALL SCHOOL CHECKS PASSED' : `\n${failures} SCHOOL CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
