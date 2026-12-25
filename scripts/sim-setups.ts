// Headless checks of Milestone 4's presets and ghost racing.
// Presets: plans only advise; buying goes through the normal shop (no refunds, no copied upgrades, no skipped
// progression), plans save and load, and every job gets a sensible suggestion.
// Ghosts: a recorded run replays where it really was, finishes at its real time, only better runs replace it,
// storage is small, bounded and safe against broken data, and only race-type challenges get one.
import { PLANS, PLAN_CYCLE, SetupPlan, activePlanId, cyclePlan, emptySetups, getPlan, nextInPlan, parseSetups, planCostLeft, planProgress, suggestedPlan } from '../src/economy/Presets';
import { MAX_UPGRADE_LEVEL, UPGRADE_KEYS, noUpgrades, upgradeCost } from '../src/economy/UpgradeData';
import { buyUpgrade, createProfile, deserializeProfile, serializeProfile } from '../src/economy/Profile';
import { getVehicle } from '../src/vehicles/VehicleRoster';
import { CHALLENGES } from '../src/arcade/Challenges';
import { JOBS } from '../src/career/Jobs';
import { GHOST_MAX_RUNS, GHOST_MAX_SAMPLES, GHOST_STEP_S, GhostRecorder, GhostRun, GhostStore, ghostAt, ghostEligible, ghostKey, isBetter, validGhost } from '../src/systems/Ghost';
import { MemoryBackend } from '../src/save/SaveBackend';
import { parseSettings, DEFAULT_SETTINGS } from '../src/save/Settings';

let failures = 0;
const check = (name: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`);
  if (!ok) failures++;
};

// ------------------------------------------------------------------ presets
{
  const plans = Object.values(PLANS);
  check('4 named setups: street, highway, handling, police escape', plans.map((p) => p.name).join() === 'STREET SETUP,HIGHWAY SETUP,HANDLING SETUP,POLICE ESCAPE SETUP');
  check('every plan aims within the real levels (0 to 3)', plans.every((p) => UPGRADE_KEYS.every((k) => p.target[k] >= 0 && p.target[k] <= MAX_UPGRADE_LEVEL)));
  check('every plan lists all 7 upgrades in its order', plans.every((p) => new Set(p.order).size === 7 && UPGRADE_KEYS.every((k) => p.order.includes(k))));
  check('the plans really differ', new Set(plans.map((p) => JSON.stringify(p.target))).size === 4);
  check('highway leans on engine and tank, handling on tires and steering', PLANS.highway.target.engine === 3 && PLANS.highway.target.fuel === 3 && PLANS.handling.target.tires === 3 && PLANS.handling.target.handling === 3);

  const lv = noUpgrades();
  check('a stock car has the whole plan to go', planProgress(lv, PLANS.street).done === 0 && planProgress(lv, PLANS.street).total === 11);
  check('first suggestion is the plan\'s first upgrade', nextInPlan(lv, PLANS.highway) === 'engine');
  check('first levels come before second levels', (() => {
    const l = noUpgrades();
    l.engine = 1;
    return nextInPlan(l, PLANS.highway) === 'transmission';
  })());
  const over = { ...noUpgrades(), engine: 3, fuel: 3 };
  check('levels above a plan\'s target do not count twice', planProgress(over, PLANS.street).done === 3, `${planProgress(over, PLANS.street).done}`);

  // Follow every plan on every car through the real shop: the price is the shop's, nothing is refunded.
  let allExact = true, allDone = true, noSkips = true;
  for (const car of ['vortex_gt', 'thunder_v8', 'phantom_x']) {
    const spec = getVehicle(car);
    for (const plan of plans) {
      const p = createProfile();
      p.vehicles[car] = { upgrades: noUpgrades(), damage: 0, fuel: 1 } as never;
      p.money = 10_000_000;
      const quoted = planCostLeft(spec.price, p.vehicles[car].upgrades, plan);
      const start = p.money;
      let guard = 0;
      for (let key = nextInPlan(p.vehicles[car].upgrades, plan); key && guard < 30; key = nextInPlan(p.vehicles[car].upgrades, plan), guard++) {
        const before = p.vehicles[car].upgrades[key];
        const cost = upgradeCost(spec.price, key, before)!;
        const m = p.money;
        if (!buyUpgrade(p, car, key).ok) noSkips = false;
        if (p.vehicles[car].upgrades[key] !== before + 1 || m - p.money !== cost) allExact = false;
      }
      if (start - p.money !== quoted) allExact = false;
      if (!planProgress(p.vehicles[car].upgrades, plan).complete) allDone = false;
    }
  }
  check('following a plan buys one level at a time at the shop price, totalling the quote', allExact);
  check('following a plan always reaches it, never skipping a level', allDone && noSkips);

  const poor = createProfile();
  poor.money = 10;
  const pl = poor.vehicles[poor.selectedVehicle].upgrades;
  const r = buyUpgrade(poor, poor.selectedVehicle, nextInPlan(pl, PLANS.street)!);
  check('a plan cannot buy what you cannot afford', !r.ok && poor.money === 10 && planProgress(pl, PLANS.street).done === 0);

  const s = emptySetups();
  check('a car starts with no plan', activePlanId(s, 'vortex_gt') === 'none');
  const cycled: string[] = [];
  let id = activePlanId(s, 'vortex_gt');
  for (let i = 0; i < 6; i++) {
    id = cyclePlan({ ...s, active: { vortex_gt: id } }, 'vortex_gt');
    cycled.push(id);
  }
  check('cycling skips MY SETUP until one is saved', !cycled.includes('mine') && cycled.slice(0, 5).join() === 'street,highway,handling,escape,none');
  s.mine = { ...noUpgrades(), engine: 2, tires: 1 };
  check('with MY SETUP saved, it joins the cycle', cyclePlan({ ...s, active: { vortex_gt: 'escape' } }, 'vortex_gt') === 'mine');
  check('MY SETUP is a plan with your saved levels', getPlan('mine', s)?.target.engine === 2 && getPlan('mine', s)?.name === 'MY SETUP');
  check('6 choices in all (none, 4 setups, mine)', PLAN_CYCLE.length === 6);

  const p = createProfile();
  const money = p.money;
  const levels = JSON.stringify(p.vehicles[p.selectedVehicle].upgrades);
  p.setups.active[p.selectedVehicle] = 'highway';
  p.setups.mine = { ...noUpgrades(), brakes: 3 };
  check('choosing plans changes no money and no upgrades', p.money === money && JSON.stringify(p.vehicles[p.selectedVehicle].upgrades) === levels);
  const back = deserializeProfile(serializeProfile(p));
  check('plans and MY SETUP survive a save and reload', back.setups.active[p.selectedVehicle] === 'highway' && back.setups.mine?.brakes === 3);
  check('a save from before presets loads with none', JSON.stringify(deserializeProfile(JSON.stringify({ money: 3 })).setups) === JSON.stringify(emptySetups()));
  const bad = parseSetups({ active: { a: 'rocket', b: 'street', c: 'mine' }, mine: { engine: 'x' } });
  check('broken entries are dropped (unknown plan, MY SETUP without a saved setup)', JSON.stringify(bad.active) === '{"b":"street"}' && bad.mine === null);
  check('saved levels are kept within 0 to 3', parseSetups({ mine: { engine: 9, transmission: -2, tires: 1.7, brakes: 0, suspension: 0, fuel: 0, handling: 0 } }).mine?.engine === 3);

  const kinds = new Map<string, string>();
  for (const j of JOBS) kinds.set(j.challenge.id, suggestedPlan(j.challenge));
  for (const c of CHALLENGES) kinds.set(c.id, suggestedPlan(c));
  check('every job and challenge gets a suggestion', [...kinds.values()].every((v) => v in PLANS), `${kinds.size} checked`);
  check('police jobs suggest the escape setup, speed jobs the highway setup', JOBS.filter((j) => j.challenge.police).every((j) => suggestedPlan(j.challenge) === 'escape') && JOBS.filter((j) => j.challenge.kind === 'high_speed').every((j) => suggestedPlan(j.challenge) === 'highway'));
  check('all four setups are suggested by some job', new Set(JOBS.map((j) => suggestedPlan(j.challenge))).size === 4);
  const plan: SetupPlan = PLANS.escape;
  check('a plan\'s cost to finish falls to 0 when complete', planCostLeft(50000, { ...plan.target }, plan) === 0);
}

// ------------------------------------------------------------------ ghosts
/** A test run: speeds up, cruises, weaves; returns the samples and the run's real positions over time. */
function driveRun(targetM: number, speedScale = 1): { run: GhostRun; truth: { t: number; d: number; x: number }[] } {
  const rec = new GhostRecorder();
  const truth: { t: number; d: number; x: number }[] = [];
  let t = 0, d = 0, x = 0, v = 0;
  const dt = 1 / 60;
  while (d < targetM) {
    v = Math.min(55 * speedScale, v + 6 * dt);
    x = Math.sin(t * 0.7) * 0.6;
    rec.sample(t, d, x);
    truth.push({ t, d, x });
    t += dt;
    d += v * dt;
  }
  return { run: rec.finish({ key: 'k', car: 'vortex_gt', timeS: t, distanceM: d, timed: true, when: 1 }, x), truth };
}

{
  const { run, truth } = driveRun(3000);
  let worstD = 0, worstX = 0;
  for (const p of truth) {
    const g = ghostAt(run, p.t)!;
    worstD = Math.max(worstD, Math.abs(g.distanceM - p.d));
    worstX = Math.max(worstX, Math.abs(g.x - p.x));
  }
  check('the ghost replays where the run really was (within 1 ft, 3% of the road)', worstD < 0.3 && worstX < 0.03, `${worstD.toFixed(2)} m, ${worstX.toFixed(3)}`);
  const end = ghostAt(run, run.timeS)!;
  check('the ghost reaches the finish at the run\'s real time', Math.abs(end.distanceM - run.distanceM) < 0.11, `${end.distanceM.toFixed(1)} of ${run.distanceM.toFixed(1)} m`);
  check('after its finish time the ghost is gone', ghostAt(run, run.timeS + 0.01) === null);
  check('before the start there is no ghost', ghostAt(run, -0.1) === null);
  let back = false;
  for (let t = 0, last = -1; t <= run.timeS; t += 0.01) {
    const g = ghostAt(run, t)!;
    if (g.distanceM < last - 1e-9) back = true;
    last = g.distanceM;
  }
  check('the ghost never moves backwards', !back);
  const json = JSON.stringify(run).length;
  check('a 3 km run is small to store (one sample every 0.25 s)', json < 6000 && Math.abs(run.d.length - run.timeS / GHOST_STEP_S) < 3, `${(json / 1024).toFixed(1)} KB, ${run.d.length} samples`);

  // Racing the ghost at exactly the same pace shows it right beside you, all the way.
  let gap = 0;
  for (const p of truth) gap = Math.max(gap, Math.abs(ghostAt(run, p.t)!.distanceM - p.d));
  check('drive exactly as before and the ghost stays level with you', gap < 0.3);

  const fast = driveRun(3000, 1.1).run;
  const slow = driveRun(3000, 0.9).run;
  check('a faster time trial replaces the ghost, a slower one does not', isBetter(fast, run) && !isBetter(slow, run));
  const far = { ...run, timed: false, distanceM: 5000 };
  check('for checkpoint runs and long hauls, further is better', isBetter({ ...far, distanceM: 5100 }, far) && !isBetter({ ...far, distanceM: 4900 }, far));

  const store = new GhostStore(new MemoryBackend());
  const k1 = ghostKey('time_trial', 'coastal');
  check('no ghost before the first run', store.get(k1) === null);
  check('the first run is saved', store.offer({ ...run, key: k1 }));
  check('a slower run does not replace it', !store.offer({ ...slow, key: k1 }) && Math.abs(store.get(k1)!.timeS - run.timeS) < 1e-9);
  check('a faster run does', store.offer({ ...fast, key: k1 }) && store.get(k1)!.timeS === fast.timeS);
  check('each road keeps its own ghost', store.get(ghostKey('time_trial', 'desert')) === null);
  for (let i = 0; i < GHOST_MAX_RUNS + 5; i++) store.offer({ ...run, key: `c${i}@r`, when: 100 + i });
  check(`no more than ${GHOST_MAX_RUNS} ghosts are kept (the oldest go)`, store.count() === GHOST_MAX_RUNS && store.get('c0@r') === null && store.get(`c${GHOST_MAX_RUNS + 4}@r`) !== null);
  store.clear();
  check('reset progress clears the ghosts', store.count() === 0);

  const broken = new MemoryBackend();
  broken.write('openroad87.ghosts', '{not json');
  const bs = new GhostStore(broken);
  check('broken ghost storage is ignored, not a crash', bs.get(k1) === null && bs.offer({ ...run, key: k1 }));
  check('a recording that drives backwards is rejected', !validGhost({ ...run, d: [0, 50, 40], x: [0, 0, 0] }));
  check('a recording with a missing part is rejected', !validGhost({ ...run, x: run.x.slice(1) }));
  const full = new MemoryBackend();
  full.failWrites = true;
  check('a full disk never throws: the ghost is just not saved', new GhostStore(full).offer({ ...run, key: k1 }) === false);
  check('with no storage at all there are simply no ghosts', new GhostStore(null).get(k1) === null);

  const long = new GhostRecorder();
  for (let t = 0; t < 30 * 60; t += 0.5) long.sample(t, t * 30, 0);
  check(`recordings stop growing at ${GHOST_MAX_SAMPLES} samples (20 minutes)`, long.samples === GHOST_MAX_SAMPLES);

  const hitch = new GhostRecorder();
  hitch.sample(0, 0, 0);
  hitch.sample(1.0, 50, 0.2); // a one-second hitch: the gap is filled, not left out
  check('a long frame still leaves a sample every step', hitch.samples === 5);

  const ok = CHALLENGES.filter(ghostEligible).map((c) => c.id);
  check('arcade ghosts: time trial, checkpoint rush and long haul', ok.join() === 'time_trial,checkpoint,distance', ok.join());
  check('no ghost in rival races, the championship or daily jobs', !ghostEligible({ id: 'x', kind: 'time_trial', rival: 'r' }) && !ghostEligible({ id: 'champ_1', kind: 'time_trial', field: true }) && !ghostEligible({ id: 'daily_2026-12-24_1_0', kind: 'time_trial' }));
  check('career time trials, checkpoint and distance jobs get ghosts', JOBS.filter((j) => ghostEligible(j.challenge)).length >= 4, `${JOBS.filter((j) => ghostEligible(j.challenge)).length} jobs`);

  check('ghosts are on by default and can be turned off in Settings', DEFAULT_SETTINGS.ghosts === true && parseSettings(JSON.stringify({ ghosts: false })).ghosts === false && parseSettings('{}').ghosts === true);

  const t0 = performance.now();
  let sum = 0;
  for (let i = 0; i < 200000; i++) sum += ghostAt(run, (i % 1000) * 0.07)?.distanceM ?? 0;
  const us = ((performance.now() - t0) / 200000) * 1000;
  check('placing the ghost costs well under a microsecond a frame', us < 2 && sum > 0, `${us.toFixed(3)} µs`);
}

console.log(failures === 0 ? '\nALL SETUP AND GHOST CHECKS PASSED' : `\n${failures} SETUP/GHOST CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
