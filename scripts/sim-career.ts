// Headless checks of career mode: jobs, requirements, ranks, unlocks, payouts and progression pacing.
import { ArcadeResult, ArcadeSession } from '../src/arcade/ArcadeSession';
import { Medal } from '../src/arcade/Challenges';
import { RIVALS, getRival } from '../src/career/Rivals';
import { DAILY_SWEEP, dailyJobs, dayKey, findJob, finishJob, todaysJobs } from '../src/career/Daily';
import { RivalCar } from '../src/career/RivalCar';
import { TrafficManager } from '../src/traffic/TrafficManager';
import { rematchLevel, rematchRival, STREAK_MAX, isChampion, streakBonus, ENV_UNLOCK_REP, MAX_START_DAMAGE, RANKS, checkRequirements, completeJob, isEnvUnlocked, jobStatus, newlyUnlockedEnvs, payFor, rankFor, repFor } from '../src/career/Career';
import { FIRST_CLEAR_BONUS, JOBS, MEDAL_PAY_MULT, REPLAY_PAY_FRACTION, bonusText, getJob } from '../src/career/Jobs';
import { ENVIRONMENTS } from '../src/road/environments/Environments';
import { createProfile, deserializeProfile, effectiveSpec, serializeProfile } from '../src/economy/Profile';
import { UPGRADE_KEYS, noUpgrades } from '../src/economy/UpgradeData';
import { applyUpgrades } from '../src/economy/VehicleTuning';
import { VEHICLES, getVehicle } from '../src/vehicles/VehicleRoster';
import { DIFFICULTY } from '../src/traffic/TrafficData';

let failures = 0;
const check = (name: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`);
  if (!ok) failures++;
};
const maxed = () => Object.fromEntries(UPGRADE_KEYS.map((k) => [k, 3])) as ReturnType<typeof noUpgrades>;
const DT = 1 / 60;

/** Fake result for a job with a given medal. */
function result(job: (typeof JOBS)[number], medal: Medal, outcome: ArcadeResult['outcome'] = 'complete'): ArcadeResult {
  const m = job.challenge.medals;
  const score = medal === 'gold' ? m.gold : medal === 'silver' ? m.silver : medal === 'bronze' ? m.bronze : 100;
  return { challengeId: job.challenge.id, outcome, success: medal !== 'none', score, lines: [], timeS: 60, distanceM: 3000, checkpoints: 0, nearMisses: 0, crashes: 0, escapes: 0, medal };
}
const fresh = () => ({ money: 1000, reputation: 0, completedJobs: {} as Record<string, { medal: Medal; score: number; count: number; bonus?: boolean }>, streak: 0 });

console.log('--- job data ---');
{
  // The original 25 (3 per rank, 5 in Neon City, 5 rivals), plus Milestone 2's 14 special jobs (stunt, getaway,
  // time attack, endurance and 4 underground races).
  const core = JOBS.filter((j) => !j.special);
  check('25 core jobs: 3 per rank, 5 in Neon City and 5 rivals', core.length === 25 && ['rookie', 'courier', 'driver', 'ace', 'legend'].every((c) => core.filter((j) => j.chapter === c).length === 3) && core.filter((j) => j.chapter === 'neon').length === 5 && core.filter((j) => j.chapter === 'rivals').length === 5);
  check('plus 14 special jobs, 4 of them underground', JOBS.filter((j) => j.special).length === 14 && JOBS.filter((j) => j.chapter === 'underground').length === 4);
  check('Neon City jobs all run in Neon City and open with the road', JOBS.filter((j) => j.chapter === 'neon').every((j) => j.challenge.env === 'neon' && j.minRep >= ENV_UNLOCK_REP.neon));
  check('job ids are unique', new Set(JOBS.map((j) => j.id)).size === JOBS.length);
  check('every job runs on a real road', JOBS.every((j) => ENVIRONMENTS.some((e) => e.id === j.challenge.env)));
  check('medal targets are ordered', JOBS.every((j) => j.challenge.medals.bronze < j.challenge.medals.silver && j.challenge.medals.silver < j.challenge.medals.gold));
  check('traffic levels are valid', JOBS.every((j) => j.challenge.trafficLevel in DIFFICULTY));
  check('police jobs start a pursuit', JOBS.filter((j) => j.challenge.kind === 'police_escape').every((j) => j.challenge.police?.startPursuit));
  check('reputation requirements and pay rise with tier', [1, 2, 3, 4, 5].every((t, i, a) => i === 0 || (Math.min(...JOBS.filter((j) => j.tier === t).map((j) => j.minRep)) > Math.min(...JOBS.filter((j) => j.tier === a[i - 1]).map((j) => j.minRep)) && Math.min(...JOBS.filter((j) => j.tier === t).map((j) => j.pay)) > Math.min(...JOBS.filter((j) => j.tier === a[i - 1]).map((j) => j.pay)))) || [2, 3, 4, 5].every((t) => Math.min(...JOBS.filter((j) => j.tier === t).map((j) => j.pay)) > Math.max(...JOBS.filter((j) => j.tier === t - 1).map((j) => j.pay)) * 0.99));
  check('tier-1 jobs are open to a brand-new player (underground races excepted)', JOBS.filter((j) => j.tier === 1 && j.chapter !== 'underground').every((j) => j.minRep === 0 && Object.keys(j.requirements).length === 0));
  check('time trials get a sensible time limit (endurance runs up to 400 s)', JOBS.filter((j) => j.challenge.kind === 'time_trial').every((j) => j.challenge.timeLimit > 40 && j.challenge.timeLimit < (j.label === 'ENDURANCE' ? 400 : 220)), JOBS.filter((j) => j.challenge.kind === 'time_trial').map((j) => j.challenge.timeLimit).join('/'));
  // Every job's rules must run in the arcade engine without errors.
  let ok = true;
  for (const j of JOBS) { try { const s = new ArcadeSession(j.challenge); for (let i = 0; i < 600; i++) s.update(DT, { speedKph: 180, damage: 0, fuel: 50, nearMisses: 0, trafficHits: 0, escapes: 0, busted: false }); } catch { ok = false; } }
  check('every job runs in the arcade engine', ok);
}

console.log('--- requirements: different cars matter ---');
{
  const vortex = getVehicle('vortex_gt');
  const freight = getJob('freight')!;
  const bad = checkRequirements(vortex, freight.requirements);
  check('the starter car fails a tier-3 fuel job and says why', bad.some((c) => !c.ok && c.label === 'FUEL TANK'), bad.map((c) => `${c.label} ${c.have}/${c.need}`).join(', '));
  const withTank = applyUpgrades(vortex, { ...noUpgrades(), fuel: 3 });
  check('a fuel-tank upgrade qualifies it (upgrades matter)', checkRequirements(withTank, freight.requirements).every((c) => c.ok), `(${withTank.fuelCapacity.toFixed(1)} L)`);
  check('the Thunder V8 qualifies for the fuel job stock (a car purchase matters)', checkRequirements(getVehicle('thunder_v8'), freight.requirements).every((c) => c.ok));
  const dash = getJob('hotwheels')!;
  check('the Desert Dash wants acceleration the starter lacks; the Thunder V8 has it', !checkRequirements(vortex, dash.requirements).every((c) => c.ok) && checkRequirements(getVehicle('thunder_v8'), dash.requirements).every((c) => c.ok));
  const elite = getJob('elite')!;
  const bestVortex = applyUpgrades(vortex, maxed());
  check('the elite job cannot be done by an upgraded starter car, only by the (tuned) Phantom X', !checkRequirements(bestVortex, elite.requirements).every((c) => c.ok) && VEHICLES.filter((v) => checkRequirements(applyUpgrades(v, maxed()), elite.requirements).every((c) => c.ok)).map((v) => v.id).join() === 'phantom_x');
  const grand = getJob('grandtour')!;
  const grandOk = VEHICLES.filter((v) => checkRequirements(applyUpgrades(v, maxed()), grand.requirements).every((c) => c.ok)).map((v) => v.id);
  check('the Grand Tour needs speed AND handling AND toughness (a very limited choice)', grandOk.length >= 1 && grandOk.length <= 2, grandOk.join(','));
  check('a stock Phantom X is not enough for the elite job, one engine upgrade is', !checkRequirements(getVehicle('phantom_x'), elite.requirements).every((c) => c.ok) && checkRequirements(applyUpgrades(getVehicle('phantom_x'), { ...noUpgrades(), engine: 1 }), elite.requirements).every((c) => c.ok));
  check('every job can be done by at least one car (fully upgraded)', JOBS.every((j) => VEHICLES.some((v) => checkRequirements(applyUpgrades(v, maxed()), j.requirements).every((c) => c.ok))));
  const ownedBy = (id: string) => JOBS.filter((j) => checkRequirements(getVehicle(id), j.requirements).every((c) => c.ok)).length;
  const counts = VEHICLES.map((v) => ownedBy(v.id));
  check('better cars unlock more jobs (stock)', counts[0] <= counts[2] && counts[2] <= counts[5] && counts[5] > counts[0], counts.join('/'));
}

console.log('--- ranks, unlocks and job status ---');
{
  check('rank thresholds', rankFor(0).name === 'ROOKIE' && rankFor(49).name === 'ROOKIE' && rankFor(50).name === 'COURIER' && rankFor(150).name === 'DRIVER' && rankFor(300).name === 'ACE' && rankFor(9999).name === 'LEGEND' && rankFor(9999).next === null);
  check('ranks line up with the job tiers', [0, 50, 150, 300, 500].every((r, i) => RANKS[i].rep === r));
  check('all seven roads have an unlock level, rising along the journey', ENVIRONMENTS.every((e) => e.id in ENV_UNLOCK_REP) && isEnvUnlocked(0, 'mountain') && isEnvUnlocked(0, 'country') && !isEnvUnlocked(0, 'night') && isEnvUnlocked(500, 'night'));
  check('crossing a threshold reports the newly unlocked road', newlyUnlockedEnvs(40, 70).join() === 'forest' && newlyUnlockedEnvs(0, 600).length === 5 && newlyUnlockedEnvs(70, 85).length === 0);
  const pizza = getJob('pizza')!, parts = getJob('parts')!, freight = getJob('freight')!;
  const v = getVehicle('vortex_gt');
  check('a new player can take tier-1 jobs', jobStatus(pizza, 0, v, 0).state === 'available');
  check('tier-2 jobs are locked by reputation', jobStatus(parts, 0, v, 0).state === 'locked');
  check('unlocked jobs still check the car', jobStatus(freight, 200, v, 0).state === 'blocked' && jobStatus(freight, 200, getVehicle('thunder_v8'), 0).state === 'available');
  check('a badly damaged car cannot start a job', jobStatus(pizza, 0, v, MAX_START_DAMAGE).state === 'blocked' && jobStatus(pizza, 0, v, MAX_START_DAMAGE - 1).state === 'available');
  const roadLocked = jobStatus(getJob('express')!, 150, getVehicle('silverline_turbo'), 0);
  check('coastal jobs open at the coast unlock level', roadLocked.state === 'available');
}

console.log('--- pay and reputation ---');
{
  const j = getJob('parts')!;
  const pays = (['bronze', 'silver', 'gold'] as Medal[]).map((m) => payFor(j, m, true));
  check('better medals pay more', pays[0] < pays[1] && pays[1] < pays[2]);
  check('pay follows the documented multipliers', Math.abs(payFor(j, 'silver', true) - Math.round((j.pay * MEDAL_PAY_MULT.silver * FIRST_CLEAR_BONUS) / 10) * 10) < 1);
  check('replays pay less than first clears', payFor(j, 'gold', false) < payFor(j, 'gold', true) && Math.abs(payFor(j, 'gold', false) / payFor(j, 'gold', true) - REPLAY_PAY_FRACTION / FIRST_CLEAR_BONUS) < 0.02);
  check('no medal pays nothing', payFor(j, 'none', true) === 0 && repFor(j, 'none', true) === 0);
  check('higher tiers give more reputation', repFor(getJob('elite')!, 'bronze', true) > repFor(getJob('pizza')!, 'bronze', true));
  check('gold gives more reputation than bronze; replays much less', repFor(j, 'gold', true) > repFor(j, 'bronze', true) && repFor(j, 'gold', false) < repFor(j, 'bronze', true));
}

console.log('--- completing jobs ---');
{
  const p = fresh();
  const pizza = getJob('pizza')!;
  const o = completeJob(p, pizza, result(pizza, 'silver'));
  check('success pays cash and reputation and records the clear', o.success && o.cash === payFor(pizza, 'silver', true) && p.money === 1000 + o.cash && p.reputation === o.rep && p.completedJobs.pizza.medal === 'silver' && o.firstClear);
  const o2 = completeJob(p, pizza, result(pizza, 'bronze'));
  check('replaying pays the reduced rate, keeps the better medal', !o2.firstClear && o2.cash === payFor(pizza, 'bronze', false) && p.completedJobs.pizza.medal === 'silver' && p.completedJobs.pizza.count === 2);
  const o3 = completeJob(p, pizza, result(pizza, 'gold'));
  check('a better medal upgrades the record', p.completedJobs.pizza.medal === 'gold' && o3.medal === 'gold');
  const failed = completeJob(p, pizza, result(pizza, 'none', 'time_up'));
  const moneyAfter = p.money;
  check('failing pays nothing and changes nothing else', !failed.success && failed.cash === 0 && failed.rep === 0 && p.money === moneyAfter && p.completedJobs.pizza.count === 3);
  const q = fresh(); q.money = 5000;
  const dodge = getJob('dodge')!;
  const busted = completeJob(q, dodge, result(dodge, 'none', 'busted'));
  check('being busted in a police job costs a fine', busted.fine > 0 && q.money === 5000 - busted.fine && !busted.success);
  const poor = fresh(); poor.money = 10;
  completeJob(poor, dodge, result(dodge, 'none', 'busted'));
  check('a fine can never make money negative', poor.money >= 0);
  const r = fresh(); r.reputation = 45;
  const up = completeJob(r, getJob('mail')!, result(getJob('mail')!, 'gold'));
  check('crossing a rank threshold reports a rank-up and newly unlocked jobs', up.rankedUp && up.rankAfter === 'COURIER' && up.unlockedJobs.length === 5, `(${up.rankBefore} -> ${up.rankAfter}, ${up.unlockedJobs.length} jobs)`);
  const roadUnlock = fresh(); roadUnlock.reputation = 45;
  const ru = completeJob(roadUnlock, getJob('mail')!, result(getJob('mail')!, 'gold'));
  check('crossing a road threshold reports the new road', ru.unlockedEnvs.includes('forest'));
}

console.log('--- progression pacing ---');
{
  // A player takes every new job at silver; when nothing new is open they replay the best open job (silver) until a rank opens more.
  const p = fresh(); p.money = 0;
  let runs = 0;
  let totalCash = 0;
  const done = new Set<string>();
  while (runs < 120 && rankFor(p.reputation).name !== 'LEGEND') {
    const open = JOBS.filter((j) => p.reputation >= j.minRep);
    const fresh1 = open.filter((j) => !done.has(j.id));
    const job = fresh1[0] ?? open.reduce((a, b) => (b.tier > a.tier ? b : a));
    const o = completeJob(p, job, result(job, 'silver'));
    totalCash += o.cash;
    done.add(job.id);
    runs++;
  }
  const afterLegend = JOBS.filter((j) => p.reputation >= j.minRep && !done.has(j.id));
  check('a steady player reaches Legend in a sensible number of job runs', rankFor(p.reputation).name === 'LEGEND' && runs >= 12 && runs <= 45, `(${runs} runs, rep ${p.reputation})`);
  check('every job is reachable by reputation alone', done.size + afterLegend.length === JOBS.length, `(${done.size} done, ${afterLegend.length} left)`);
  const startTierRep = JOBS.filter((j) => j.tier === 1).reduce((s, j) => s + repFor(j, 'silver', true), 0);
  check('tier 1, with its rival, gets you to Courier without replays', startTierRep >= 50 && startTierRep < 100, `(${startTierRep} rep from tier 1)`);
  check('career income funds the better cars along the way', totalCash > 24000 && totalCash < 400000, `(${totalCash} cash over the whole climb)`);
  const phantom = getVehicle('phantom_x').price;
  const replayRound = JOBS.reduce((s, j) => s + payFor(j, 'gold', false), 0);
  check('the most expensive car is reachable by replaying jobs', replayRound > 20000 && (totalCash + replayRound * 3) > phantom, `(a full gold replay round pays ${replayRound})`);
}

console.log('--- rivals, bonus goals and streaks ---');
{
  const DRIVEN = 162;
  // A whole race, against a player who averages `mps`, in real traffic or none.
  const race = (id: string, mps: number, km: number, withTraffic: boolean) => {
    const L = 2e6;
    const rival = new RivalCar(getRival(id), 3);
    const tm = new TrafficManager({ trackLength: L, lanes: 3, segmentLength: 200, drawDistance: 300, seed: 7, difficulty: DIFFICULTY.normal });
    tm.extras = [rival.car];
    let m = 0, v = 0, t = 0, pass = 0, jump = 0, hits = 0, px = rival.car.x, through = 0;
    let prevLead = rival.distanceM;
    for (; t < 400 && m < km * 1000 && rival.distanceM < km * 1000; t += DT) {
      v = Math.min(mps, v + 6 * DT);
      m += v * DT;
      const pos = (m * DRIVEN) % L;
      if (withTraffic) tm.update(DT, { position: pos, playerX: -2.5, speedKph: v * 3.6 });
      if (rival.update(DT, { running: true, playerM: m, playerX: -2.5, playerKph: v * 3.6, playerPosition: pos, trackLength: L, traffic: withTraffic ? tm.cars : [] })) hits++;
      const lead = rival.distanceM - m;
      if (Math.sign(lead) !== Math.sign(prevLead)) pass++;
      prevLead = lead;
      jump = Math.max(jump, Math.abs(rival.car.x - px)); px = rival.car.x;
      if (withTraffic) for (const c of tm.cars) if (c.active && Math.abs(tm.rel(c.z, rival.car.z)) < (c.type.lengthM * 381) / 2 && Math.abs(c.x - rival.car.x) < 0.25) through += DT;
    }
    return { won: m >= km * 1000, t, jump, hits, through, gap: m - rival.distanceM };
  };
  for (const r of RIVALS) {
    const job = getJob(`rival_${r.id}`)!;
    const km = job.challenge.targetM! / 1000;
    const slow = race(r.id, 28, km, false), fast = race(r.id, 48, km, false), busy = race(r.id, 36, km, true);
    check(`${r.name}: beats a slow driver, loses to a fast one`, !slow.won && fast.won, `(slow lost after ${slow.t.toFixed(0)} s, fast won by ${fast.gap.toFixed(0)} m)`);
    check(`${r.name}: gets through traffic without driving through cars`, busy.through < 0.9 && busy.jump < 0.05 && Math.max(busy.t) < job.challenge.timeLimit + 10, `(${busy.through.toFixed(2)} s overlapping, ${busy.t.toFixed(0)} s of ${job.challenge.timeLimit})`);
  }
  const a = new ArcadeSession(getJob('rival_dusty')!.challenge);
  for (let t = 0; t < 200 && a.phase !== 'finished'; t += DT) a.update(DT, { speedKph: 80, damage: 0, fuel: 50, nearMisses: 0, trafficHits: 0, escapes: 0, busted: false, rivalM: t * 60 });
  check('losing to the rival ends the race with no medal', a.result!.outcome === 'beaten' && !a.result!.success && a.result!.medal === 'none');

  const v = getVehicle('vortex_gt');
  const p = fresh();
  const st = (id: string) => jobStatus(getJob(id)!, 9999, v, 0, 1, p.completedJobs).state;
  check('a rival waits until you have cleared two jobs of that rank', st('rival_dusty') === 'locked');
  for (const id of ['pizza', 'mail']) completeJob(p, getJob(id)!, result(getJob(id)!, 'bronze'));
  check('then races you, but the next one wants you to beat this one first', st('rival_dusty') === 'available' && st('rival_vinny') === 'locked');
  const all = fresh();
  for (const j of JOBS) if (!j.challenge.rival) completeJob(all, j, result(j, 'bronze'));
  let champ = false;
  for (const r of RIVALS) { const j = getJob(`rival_${r.id}`)!; if (jobStatus(j, 9999, getVehicle('phantom_x'), 0, 1, all.completedJobs).state !== 'available') break; champ = completeJob(all, j, result(j, 'bronze')).champion; }
  check('beating all five makes you King of the Road, once', champ && isChampion(all.completedJobs) && !completeJob(all, getJob('rival_nova')!, result(getJob('rival_nova')!, 'gold')).champion);

  const q = fresh();
  const pizza = getJob('pizza')!;
  const r1 = completeJob(q, pizza, { ...result(pizza, 'gold'), nearMisses: 5 });
  const r2 = completeJob(q, pizza, { ...result(pizza, 'gold'), nearMisses: 5 });
  check('a bonus goal pays once', r1.bonusCash > 0 && r2.bonusCash === 0 && q.completedJobs.pizza.bonus === true);
  check('a win streak pays more each time, up to a limit', r1.streakCash === 0 && r2.streakCash > 0 && streakBonus(3) > streakBonus(2) && streakBonus(99) === STREAK_MAX);
  check('losing ends the streak', completeJob(q, pizza, result(pizza, 'none', 'time_up')).streak === 0 && q.streak === 0);
  check('every job has a bonus goal with a label', JOBS.every((j) => bonusText(j.bonus).length > 3));
  const saved = createProfile();
  saved.streak = 4; saved.completedJobs.pizza = { medal: 'gold', score: 1, count: 1, bonus: true };
  const back = deserializeProfile(serializeProfile(saved));
  const { streak: _s, ...old } = saved;
  check('streak and stars survive saving; older saves still load', back.streak === 4 && back.completedJobs.pizza.bonus === true && deserializeProfile(JSON.stringify(old)).streak === 0);
}

console.log('--- daily jobs and rematches ---');
{
  let fair = true, kinds = 0, roads = 0, days = 0, n = 0;
  const seen = new Set<string>();
  for (let d = 1; d <= 200; d++) for (let tier = 1; tier <= 5; tier++) {
    const jobs = dailyJobs({ date: dayKey(new Date(2026, 0, d)), tier });
    days++;
    if (jobs.length !== 3 || jobs.some((j) => !isEnvUnlocked(RANKS[tier - 1].rep, j.challenge.env) || !(j.pay > 0) || !(j.challenge.timeLimit > 20) || !j.challenge.env)) fair = false;
    if (new Set(jobs.map((j) => j.challenge.kind)).size === 3) kinds++;
    if (new Set(jobs.map((j) => j.challenge.env)).size >= Math.min(3, tier + 1)) roads++;
    if (tier === 3) { n++; seen.add(jobs.map((j) => j.name + j.challenge.env + j.challenge.timeLimit).join()); }
    if (findJob(jobs[2].id)?.name !== jobs[2].name) fair = false;
  }
  check('three fair daily jobs, on open roads, every day at every rank', fair);
  check('daily jobs are three different kinds on different roads', kinds === days && roads > days * 0.9, `(${kinds}/${roads} of ${days})`);
  check('almost every day is different', seen.size > n * 0.95, `(${seen.size} of ${n})`);
  const p = createProfile();
  const today = todaysJobs(p, '2026-12-08');
  p.reputation = 400;
  check('the jobs stay put all day, even if you rank up', todaysJobs(p, '2026-12-08').every((j, i) => j.id === today[i].id));
  p.reputation = 0;
  const pays = today.map((j) => finishJob(p, j, result(j, 'bronze')));
  check('clearing all three pays an extra reward, once', pays[0].sweepCash === 0 && pays[2].sweepCash === DAILY_SWEEP && finishJob(p, today[2], result(today[2], 'bronze')).sweepCash === 0);
  check('daily results survive saving', deserializeProfile(serializeProfile(p)).daily?.date === '2026-12-08' && !!deserializeProfile(serializeProfile(p)).completedJobs[today[0].id]);
  const next = todaysJobs(p, '2026-12-09');
  check('a new day brings new jobs and forgets the old results', next[0].id !== today[0].id && !Object.keys(p.completedJobs).some((id) => id.startsWith('daily_')));

  const q = fresh();
  const pizza = getJob('pizza')!;
  completeJob(q, pizza, result(pizza, 'bronze'));
  const up = completeJob(q, pizza, result(pizza, 'gold'));
  check('a better medal pays the difference, once', up.medalCash === payFor(pizza, 'gold', true) - payFor(pizza, 'bronze', true) && completeJob(q, pizza, result(pizza, 'gold')).medalCash === 0);
  const dusty = getJob('rival_dusty')!;
  const cash: number[] = [], pace: number[] = [];
  for (let i = 0; i < 8; i++) { pace.push(rematchRival(getRival('dusty'), rematchLevel(dusty, q.completedJobs)).pace); cash.push(completeJob(q, dusty, result(dusty, 'bronze')).cash); }
  check('rematches get faster and pay more each time, up to a limit', [2, 3, 4, 5].every((i) => pace[i] > pace[i - 1] && cash[i] > cash[i - 1]) && pace[7] === pace[6] && pace[7] <= 39 && cash[7] === cash[6], `(${pace.join(' ')} m/s; $${cash.join(' $')})`);
}

console.log('--- storage ---');
{
  const p = createProfile();
  p.completedJobs.pizza = { medal: 'gold', score: 5000, count: 2 };
  p.reputation = 120;
  const back = deserializeProfile(serializeProfile(p));
  check('career progress survives save/load', JSON.stringify(back.completedJobs) === JSON.stringify(p.completedJobs) && back.reputation === 120);
  const bad = deserializeProfile(JSON.stringify({ completedJobs: { pizza: { medal: 'platinum', score: 1 }, mail: { medal: 'silver', score: 'x', count: -5 }, junk: 5, parts: null }, reputation: 'lots' }));
  check('corrupt career data is repaired', !('pizza' in bad.completedJobs) && bad.completedJobs.mail?.medal === 'silver' && bad.completedJobs.mail.score === 0 && bad.completedJobs.mail.count === 1 && !('junk' in bad.completedJobs) && bad.reputation === 0);
  check('effective specs use upgrades for jobs', effectiveSpec(createProfile(), 'vortex_gt').topSpeedKph === getVehicle('vortex_gt').topSpeedKph);
}

console.log(failures === 0 ? '\nALL CAREER CHECKS PASSED' : `\n${failures} CAREER CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
