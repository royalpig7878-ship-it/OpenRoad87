// Headless checks of career progression: achievements, sponsor contracts, the championship, and the new job rules
// (entry fees, underground races, stunt near misses, field races, daily-job pool).
import { ACHIEVEMENTS, CONTRACTS, MAX_CONTRACTS, checkProgress, contractProgress, dropContract, parseSponsors, recordDrive, signContract } from '../src/career/Progress';
import { CHAMP_EVENTS, FIELD, POINTS, PRIZE, REPEAT_PRIZE_FRACTION, champEventDef, emptyChamp, finishRound, livePlace, onTrack, parseChamp, racePaces, standings, startChampionship } from '../src/career/Championship';
import { JOBS, getJob } from '../src/career/Jobs';
import { jobStatus, payEntryFee, completeJob } from '../src/career/Career';
import { dailyJobs } from '../src/career/Daily';
import { ArcadeResult, ArcadeSession } from '../src/arcade/ArcadeSession';
import { createProfile, deserializeProfile, serializeProfile } from '../src/economy/Profile';
import { addDrive, emptyStats } from '../src/economy/VehicleStats';
import { getVehicle } from '../src/vehicles/VehicleRoster';
import type { Medal } from '../src/arcade/Challenges';

let failures = 0;
const check = (name: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`);
  if (!ok) failures++;
};
const result = (o: Partial<ArcadeResult> = {}): ArcadeResult => ({ challengeId: 'x', outcome: 'complete', success: true, score: 1000, lines: [], timeS: 90, distanceM: 3000, checkpoints: 0, nearMisses: 0, crashes: 0, escapes: 0, medal: 'gold' as Medal, ...o });
const drive = (o: Partial<Parameters<typeof addDrive>[1]> = {}) => ({ distanceM: 0, seconds: 60, topKph: 0, crashes: 0, nearMisses: 0, escapes: 0, jobDone: false, raceWon: false, ...o });
const extras = (o: Partial<Parameters<typeof recordDrive>[1]> = {}) => ({ nightM: 0, boosts: 0, cleanJob: false, topMph: 0, ...o });

// ------------------------------------------------------------------ achievements
{
  const p = createProfile();
  const car = p.vehicles[p.selectedVehicle];
  check('a new save has no achievements and nothing is paid on the first look', checkProgress(p).cash === 0 && p.achievements.length === 0);
  const money0 = p.money;
  car.stats = addDrive(car.stats!, drive({ distanceM: 50 * 1609.344, nearMisses: 100, topKph: 245 }));
  const u = recordDrive(p, extras({ topMph: 152 }));
  const ids = u.achievements.map((a) => a.id).sort().join();
  check('Speed Demon (150 mph) and Daredevil (100 near misses) pay once they are met', ids === 'daredevil,speed_demon' && p.money === money0 + u.cash && u.cash === 3500, ids + ' $' + u.cash);
  check('the same achievement is never paid twice', recordDrive(p, extras({ topMph: 160 })).cash === 0 && p.achievements.length === 2);
  car.stats = addDrive(car.stats!, drive({ distanceM: 50 * 1609.344 }));
  check('Highway Legend at 100 miles, summed over every drive', recordDrive(p, extras()).achievements.some((a) => a.id === 'highway_legend'));
  recordDrive(p, extras({ nightM: 49.5 * 1609.344 }));
  check('Night Rider waits for 50 night miles', !p.achievements.includes('night_rider'));
  check('...and pays at 50', recordDrive(p, extras({ nightM: 0.6 * 1609.344 })).achievements.some((a) => a.id === 'night_rider'));
  for (let i = 0; i < 9; i++) recordDrive(p, extras({ cleanJob: true }));
  check('Clean Machine waits for 10 clean jobs', !p.achievements.includes('clean_machine') && p.counters.cleanJobs === 9);
  check('...and pays on the 10th', recordDrive(p, extras({ cleanJob: true })).achievements.some((a) => a.id === 'clean_machine'));
  check('First Gear pays after the first job', (() => { completeJob(p, getJob('pizza')!, result()); return checkProgress(p).achievements.some((a) => a.id === 'first_gear'); })());
  check('bad numbers from a drive are ignored', (() => { const n = p.counters.nightMiles; recordDrive(p, extras({ nightM: NaN, boosts: -5 })); return p.counters.nightMiles === n && p.counters.boosts >= 0; })());
  check('every achievement has a reward and a reachable goal', ACHIEVEMENTS.every((a) => a.reward > 0 && a.progress(createProfile())[1] > 0));
}
{
  // An old save gets credit for what it already did, the first time it is checked.
  const p = createProfile();
  p.vehicles.vortex_gt.stats = { ...emptyStats(), escapes: 12, topMph: 155 };
  for (const id of ['rival_dusty', 'rival_vinny', 'rival_roxy', 'rival_duke', 'rival_nova']) p.completedJobs[id] = { medal: 'gold', score: 1, count: 1 };
  const got = checkProgress(p).achievements.map((a) => a.id);
  check('an older save is credited for escapes, top speed and rivals it already has', ['untouchable', 'speed_demon', 'king_of_the_road', 'first_gear'].every((id) => got.includes(id)), got.join());
  check('Collector needs all six cars', !got.includes('collector'));
}

// ------------------------------------------------------------------ sponsor contracts
{
  const p = createProfile();
  const car = p.vehicles[p.selectedVehicle];
  car.stats = addDrive(car.stats!, drive({ distanceM: 30 * 1609.344, nearMisses: 25 }));
  check('signing a contract works', signContract(p, 'longroad').ok && signContract(p, 'cola').ok);
  check(`only ${MAX_CONTRACTS} contracts at once`, !signContract(p, 'nitro').ok);
  check('the same contract cannot be signed twice', !signContract(p, 'cola').ok);
  check('progress counts from the moment you sign (earlier miles do not count)', contractProgress(p, 'longroad')[0] === 0);
  car.stats = addDrive(car.stats!, drive({ distanceM: 20 * 1609.344, nearMisses: 39 }));
  check('progress builds as you drive', contractProgress(p, 'longroad')[0] === 20 && contractProgress(p, 'cola')[0] === 39);
  const m = p.money;
  car.stats = addDrive(car.stats!, drive({ nearMisses: 1 }));
  const u = recordDrive(p, extras());
  check('a finished contract pays its sponsor once and frees the slot', u.contracts.length === 1 && u.contracts[0].id === 'cola' && p.money === m + 1000 + u.achievements.reduce((n, a) => n + a.reward, 0) && p.sponsors.active.length === 1);
  check('a paid contract cannot be signed again', !signContract(p, 'cola').ok && p.sponsors.done.includes('cola'));
  dropContract(p, 'longroad');
  check('dropping a contract frees the slot and pays nothing', p.sponsors.active.length === 0 && !p.sponsors.done.includes('longroad'));
  // "Reach" contracts: your best single drive after signing.
  p.vehicles.vortex_gt.stats!.topMph = 170;
  signContract(p, 'turbotech');
  check('a speed contract does not count speed from before you signed', contractProgress(p, 'turbotech')[0] === 0);
  check('...and pays when you reach it after signing', recordDrive(p, extras({ topMph: 161 })).contracts.some((c) => c.id === 'turbotech'));
  check('every contract has a sponsor, a reward and a goal', CONTRACTS.every((c) => c.sponsor && c.reward > 0 && c.need > 0));
  const back = parseSponsors({ active: [{ id: 'nitro', base: 3, best: 0 }, { id: 'nitro' }, { id: 'fake' }, { id: 'cola' }, { id: 'v8' }], done: ['cola', 7] });
  check('broken or doubled sponsor saves are cleaned up', back.active.map((a) => a.id).join() === 'nitro,v8' && back.done.join() === 'cola');
}

// ------------------------------------------------------------------ new jobs: rules
{
  const ug = getJob('ug_dusty')!;
  const v = getVehicle('vortex_gt');
  check('underground races stay locked until you beat that rival', jobStatus(ug, 999, v, 0, 1, {}, 9999).state === 'locked' && jobStatus(ug, 999, v, 0, 1, { rival_dusty: { medal: 'gold', score: 1, count: 1 } }, 9999).state === 'available');
  check('you need the entry fee in cash to start', jobStatus(ug, 999, v, 0, 1, { rival_dusty: { medal: 'gold', score: 1, count: 1 } }, ug.entryFee! - 1).state === 'blocked');
  const p = { money: 1000 };
  check('the fee is taken once, at the start', payEntryFee(p, ug) === ug.entryFee && p.money === 1000 - ug.entryFee!);
  check('ordinary jobs have no fee', payEntryFee(p, getJob('pizza')!) === 0);
  check('a lost underground race pays nothing (the fee is not given back)', (() => { const q = createProfile(); const o = completeJob(q, ug, result({ success: false, outcome: 'beaten', medal: 'none' })); return o.cash === 0 && o.entryFee === ug.entryFee; })());
  check('the board shows each new job type', ['showoff', 'bankrun', 'hillclimb', 'stormhaul', 'ug_duke'].every((id) => !!getJob(id)?.label));
  check('fourteen new jobs, all with a fair time limit', JOBS.filter((j) => j.special).length === 14 && JOBS.filter((j) => j.special).every((j) => j.challenge.timeLimit > 0));
  check('time attacks are on an empty road', getJob('hillclimb')!.challenge.noTraffic === true);
  let daily = true;
  for (let d = 1; d <= 28; d++) for (let tier = 1; tier <= 5; tier++) {
    for (const j of dailyJobs({ date: `2027-02-${String(d).padStart(2, '0')}`, tier })) {
      const c = j.challenge;
      if (j.entryFee || c.minNearMisses || c.noTraffic || (c.police && c.kind === 'time_trial') || c.env === undefined) daily = false;
    }
  }
  check('the daily jobs never draw from the new special jobs (each day stays the same as before)', daily);
}
{
  // Stunt runs: reach the finish with too few near misses and it is a fail.
  const def = getJob('showoff')!.challenge;
  const run = (near: number) => {
    const a = new ArcadeSession(def);
    let t = 0;
    while (a.phase !== 'finished' && t < 20000) {
      const nm = Math.max(0, Math.min(near, t - 100));
      a.update(0.05, { speedKph: 180, damage: 0, fuel: 50, nearMisses: nm, trafficHits: 0, escapes: 0, busted: false });
      t++;
    }
    return a.result!;
  };
  const short = run(def.minNearMisses! - 1);
  const enough = run(def.minNearMisses!);
  check('a stunt run with too few near misses fails at the finish', short.outcome === 'short_near' && !short.success, `${short.outcome} near ${short.nearMisses}`);
  check('...and passes with enough', enough.outcome === 'complete' && enough.success, `${enough.outcome} near ${enough.nearMisses}`);
}

// ------------------------------------------------------------------ the championship
{
  const s = emptyChamp();
  const run = startChampionship(s, 1234);
  check('a new championship starts at race 1 with no points', run.round === 0 && run.points.every((n) => n === 0));
  check('race paces are the same every time they are asked (a re-run race is the same race)', racePaces(run).join() === racePaces(run).join());
  check('before any points the fastest driver is on the road with you', onTrack(run) === FIELD.length - 1 && champEventDef(run).rival === 'nova' && champEventDef(run).field === true);
  const prof = { money: 0 };
  const e0 = CHAMP_EVENTS[0];
  const fast = finishRound(s, prof, result({ timeS: 1 }), e0.km * 1000 * 0.5);
  check('winning a race: 1st place, 25 points and the race prize', fast.place === 1 && s.run!.points[0] === POINTS[0] && prof.money === 1500);
  check('points go to the whole field each race', s.run!.points.reduce((a, b) => a + b, 0) === POINTS.reduce((a, b) => a + b, 0));
  const crash = finishRound(s, prof, result({ success: false, outcome: 'crashed', medal: 'none', timeS: 30 }));
  check('a crash scores no points and no cash', crash.place === 0 && s.run!.points[0] === POINTS[0] && prof.money === 1500);
  check('the points leader races you next', onTrack(s.run!) === standings(s.run!.points).filter((i) => i > 0)[0] - 1);
  for (let i = 2; i < 5; i++) finishRound(s, prof, result({ timeS: 1 }), 0);
  check('after race 5 the championship ends and the result is saved', s.run === null && s.last !== null && s.best === 1 && s.wins === 1);
  check('a first title pays the full prize', prof.money === 1500 + 1500 * 3 + PRIZE[0], '$' + prof.money);
  startChampionship(s, 99);
  const before = prof.money;
  let last = null as ReturnType<typeof finishRound> | null;
  for (let i = 0; i < 5; i++) last = finishRound(s, prof, result({ timeS: 1 }), 0);
  check('winning again pays a quarter of the prize (no money farm)', last!.final!.repeat && prof.money - before === 1500 * 5 + PRIZE[0] * REPEAT_PRIZE_FRACTION && s.wins === 2);
  const live = startChampionship(emptyChamp(), 5);
  check('live place: far ahead is 1st, standing still is 5th', livePlace(live, 60, 9999, 0) === 1 && livePlace(live, 60, 0, 10) === 5);
  // Saving.
  const p = createProfile();
  startChampionship(p.championship, 42);
  finishRound(p.championship, p, result({ timeS: 1 }), 0);
  const back = deserializeProfile(serializeProfile(p));
  check('a championship in progress survives a save and reload', back.championship.run?.round === 1 && back.championship.run.points.join() === p.championship.run!.points.join() && back.championship.run.seed === 42);
  check('broken championship saves load as none', parseChamp({ run: { round: 9, points: [1] } }).run === null && parseChamp('x').wins === 0);
  check('a save from before Milestone 2 loads with empty progress', (() => { const q = deserializeProfile(JSON.stringify({ money: 5 })); return q.achievements.length === 0 && q.sponsors.active.length === 0 && q.counters.boosts === 0 && q.championship.run === null; })());
  const q = createProfile();
  q.achievements = ['speed_demon'];
  signContract(q, 'nitro');
  q.counters.boosts = 4;
  const r = deserializeProfile(serializeProfile(q));
  check('achievements, counters and contracts survive a save and reload', r.achievements.join() === 'speed_demon' && r.sponsors.active[0]?.id === 'nitro' && r.counters.boosts === 4);
}

console.log(failures === 0 ? '\nALL PROGRESS CHECKS PASSED' : `\n${failures} PROGRESS CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
