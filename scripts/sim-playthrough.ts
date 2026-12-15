// Can the game be won? A driving bot plays every career job on the real road, with real traffic, police and
// rivals, and then plays the whole career from a brand-new save: earning, buying cars and upgrades, repairing
// and refuelling, until it has beaten every rival (King of the Road).
import { readFileSync } from 'node:fs';
import { ArcadeResult, ArcadeSession } from '../src/arcade/ArcadeSession';
import { GATE_ART } from '../src/arcade/Gates';
import { RivalCar } from '../src/career/RivalCar';
import { getRival } from '../src/career/Rivals';
import { JOBS, JobDef } from '../src/career/Jobs';
import { completeJob, isChampion, jobStatus, rematchLevel, rematchRival } from '../src/career/Career';
import { emptyInput } from '../src/controls/InputState';
import { PlayerProfile, buyUpgrade, buyVehicle, createProfile, effectiveSpec, gasUp, repair, setDamage, setFuel } from '../src/economy/Profile';
import { UPGRADE_KEYS, UpgradeKey, upgradeCost } from '../src/economy/UpgradeData';
import { applyUpgrades } from '../src/economy/VehicleTuning';
import { PoliceManager } from '../src/police/PoliceManager';
import { roadEdges } from '../src/road/RoadLayout';
import { sceneryHit } from '../src/road/SceneryCollision';
import { DEFAULT_ROAD_CONFIG } from '../src/road/TestTrack';
import { ENVIRONMENTS } from '../src/road/environments/Environments';
import { SceneryArt } from '../src/road/environments/EnvironmentTypes';
import { buildWorld } from '../src/road/environments/WorldBuilder';
import { OVERPASS_ART } from '../src/road/Overpass';
import { DrivingModel } from '../src/systems/DrivingModel';
import { DIFFICULTY, TrafficCar } from '../src/traffic/TrafficData';
import { TrafficManager } from '../src/traffic/TrafficManager';
import { VEHICLES, getVehicle } from '../src/vehicles/VehicleRoster';
import type { VehicleSpec } from '../src/vehicles/VehicleSpec';

let failures = 0;
const check = (name: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`);
  if (!ok) failures++;
};

const meta = JSON.parse(readFileSync('public/assets/scenery/scenery.json', 'utf8')) as { assets: Record<string, { w: number; h: number; pxPerMetre: number | null }> };
const art: Record<string, SceneryArt> = {};
for (const [k, a] of Object.entries(meta.assets)) if (a.pxPerMetre) art[k] = { w: a.w, h: a.h, pxPerMetre: a.pxPerMetre };
Object.assign(art, GATE_ART, OVERPASS_ART);
const cfg = DEFAULT_ROAD_CONFIG;
const DT = 1 / 60;
const LANES = cfg.lanes;
const laneX = (i: number) => -1 + (2 * i + 1) / LANES;
/** The middle of the paved shoulder, where a driver can pass a row of cars. */
const SHOULDER_X = 1.28;

export interface Run { result: ArcadeResult; damage: number; fuel: number; barrierHits: number; brakeS: number; slowS: number; grassS: number }

/**
 * Plays one job like the game's drive scene does (see RoadTestScene.update), with a bot at the wheel.
 * `fuel` is the share of a tank at the start.
 */
export function playJob(job: JobDef, spec: VehicleSpec, seed: number, opts: { fuel?: number; damage?: number; rematch?: number } = {}): Run {
  const def = job.challenge;
  const env = ENVIRONMENTS.find((e) => e.id === def.env)!;
  const world = buildWorld(cfg, [env], art, seed);
  const segs = world.segments;
  const model = new DrivingModel(spec, roadEdges(LANES), world.trackLength, spec.fuelCapacity * (opts.fuel ?? 1), opts.damage ?? 0);
  model.transmission.mode = 'auto';
  const traffic = new TrafficManager({ trackLength: world.trackLength, lanes: LANES, segmentLength: cfg.segmentLength, drawDistance: cfg.drawDistance, seed: seed * 3 + 1, difficulty: DIFFICULTY[def.trafficLevel] });
  const police = new PoliceManager({ trackLength: world.trackLength, lanes: LANES, segmentLength: cfg.segmentLength, drawDistance: cfg.drawDistance, seed: seed * 5 + 2, level: def.police?.level ?? 1, obstacles: () => traffic.cars });
  police.enabled = !!def.police;
  if (def.police) police.setLevel(def.police.level, def.police.tune);
  const rival = def.rival ? new RivalCar(rematchRival(getRival(def.rival), opts.rematch ?? 0), LANES) : null;
  traffic.extras = rival ? [...police.units, rival.car] : police.units;
  const a = new ArcadeSession(def);
  let escapes = 0, sceneryCrashes = 0, sceneryCool = 0, barrierHits = 0, brakeS = 0, slowS = 0, grassS = 0;
  let targetLane = 2, laneHold = 0, wasBrake = false, cooling = false;
  const input = emptyInput();

  // Everything the bot must not drive into: traffic, police cruisers, the rival.
  const others = (): TrafficCar[] => {
    const list: TrafficCar[] = traffic.cars.filter((c) => c.active);
    for (const u of police.units) if (u.active) list.push(u as unknown as TrafficCar);
    if (rival) list.push(rival.car);
    return list;
  };

  for (let t = 0; t < def.timeLimit + 400 && a.phase !== 'finished'; t += DT) {
    const s = model.state;
    const seg = segs[Math.floor(s.position / cfg.segmentLength) % segs.length];
    // ---- the bot
    // Where it can drive: the paved shoulders (slightly slower, no traffic) and the lanes.
    const P = [-SHOULDER_X, ...Array.from({ length: LANES }, (_, i) => laneX(i)), SHOULDER_X];
    const cars = others();
    // Per position: the car beside us (if any), the open road ahead (world units), and the seconds until we would
    // reach the nearest car ahead at our speed (capped at 5).
    const look = (lx: number): { beside: TrafficCar | null; gap: number; secs: number } => {
      let gap = Infinity, secs = 5, beside: TrafficCar | null = null;
      for (const c of cars) {
        if (Math.abs(c.x - lx) > 0.45 && Math.abs(c.targetX - lx) > 0.45) continue;
        const rel = traffic.rel(c.z, s.position);
        if (rel > -2600 && rel < 2600) { if (Math.abs(lx - s.playerX) > 0.3) { beside = c; continue; } }
        if (rel <= -2600) continue;
        gap = Math.min(gap, Math.max(0, rel));
        secs = Math.min(secs, Math.max(0, rel - 2400) / (Math.max(8, s.speedKph - c.speedKph) * 45));
      }
      return { beside, gap, secs };
    };
    let bendAhead = 0;
    for (let k = 0; k < 40; k++) bendAhead = Math.max(bendAhead, Math.abs(segs[(seg.index + k) % segs.length].curve));
    // The shoulder needs a clear advantage (it is a little slower) and is skipped near sharp bends.
    const worth = (i: number, secs: number) => (i !== 0 && i !== P.length - 1 ? secs : bendAhead > 2.5 ? -1 : secs - 1.2);
    let myIdx = 0;
    P.forEach((x, i) => { if (Math.abs(x - s.playerX) < Math.abs(P[myIdx] - s.playerX)) myIdx = i; });
    const here = look(P[targetLane]);
    const hereWorth = worth(targetLane, here.secs);
    let waitFor: TrafficCar | null = null;
    laneHold -= DT;
    {
      // Best open position next to us; failing that, a much better one we have to wait for (a car is beside us there).
      let open = targetLane, openW = hereWorth, blocked: TrafficCar | null = null, blockedW = hereWorth;
      for (const i of [myIdx - 1, myIdx + 1]) {
        if (i < 0 || i >= P.length || i === targetLane) continue;
        const o = look(P[i]);
        const w = worth(i, o.secs);
        if (!o.beside && w > openW + 0.6 && o.secs > 0.8) { open = i; openW = w; }
        if (o.beside && w > blockedW + 0.6) { blocked = o.beside; blockedW = w; }
      }
      // Back off the shoulder as soon as the lane beside it is fine.
      if (open === targetLane && (targetLane === 0 || targetLane === P.length - 1)) {
        const inner = targetLane === 0 ? 1 : P.length - 2;
        const o = look(P[inner]);
        if (!o.beside && (o.secs >= 4 || bendAhead > 2.5)) open = inner;
      }
      if (open !== targetLane) { if (laneHold <= 0) { targetLane = open; laneHold = 0.5; } }
      else waitFor = blocked;
    }
    const tx = P[targetLane];
    // Steering: hold the line, lean into the bend, damp the heading.
    input.steer = Math.max(-1, Math.min(1, (tx - s.playerX) * 2.2 - s.heading * 25 + seg.curve * 0.08 * Math.min(1, s.speedKph / 120)));
    // Speed: flat out; brake for a slower car close ahead in our path, or ease off to drop in behind a car beside us.
    let ahead = Infinity, aheadKph = Infinity;
    for (const c of cars) {
      if (Math.abs(c.x - s.playerX) > 0.4) continue;
      const rel = traffic.rel(c.z, s.position);
      if (rel > 0 && rel < ahead) { ahead = rel; aheadKph = c.speedKph; }
    }
    const closing = s.speedKph - aheadKph;
    // Distance to shed the closing speed at about 40 km/h per second, plus 6 m.
    const stopDist = closing > 0 ? (closing / 40) * (closing / 2) * 45 + 2300 : 0;
    let brake = ahead < stopDist;
    // Boxed in: ease off to drop in behind the car beside us, then change lanes.
    if (!brake && waitFor && aheadKph < s.speedKph + 5 && here.gap < 9000 && s.speedKph > waitFor.speedKph - 15) brake = true;
    // Engine hot warning: lift off for a moment, as a player with a keyboard (on/off gas) would.
    if (s.engineTemp >= 0.93) cooling = true;
    else if (s.engineTemp <= 0.85) cooling = false;
    input.throttle = brake || cooling ? 0 : 1;
    input.brake = brake ? Math.min(1, 0.4 + Math.max(0, stopDist - ahead) / 3000) : 0;
    if (a.inputLocked || a.phase === 'finished' || police.state === 'busted') { input.throttle = 0; input.brake = 1; input.steer = 0; }
    const gapsText = () => P.map((x) => { const o = look(x); return (o.beside ? 'B' : '') + (o.gap === Infinity ? '-' : (o.gap / 381).toFixed(0)); }).join('/');
    if (process.env.TRACE && brake && !wasBrake && a.phase === 'running') console.log(`t=${a.elapsed.toFixed(1)} kph ${s.speedKph.toFixed(0)} x ${s.playerX.toFixed(2)} pos ${myIdx}->${targetLane} ahead ${(ahead / 381).toFixed(0)}m @${aheadKph.toFixed(0)} gaps ${gapsText()}`);
    wasBrake = brake;
    if (process.env.SPEEDLOG && a.phase === 'running' && Math.floor(a.elapsed) !== Math.floor(a.elapsed - DT)) console.log(`t=${a.elapsed.toFixed(0)} ${s.speedKph.toFixed(0)}kph x ${s.playerX.toFixed(2)} pos ${targetLane} meter ${a.speedMeter.toFixed(1)} curve ${seg.curve.toFixed(1)} gaps ${gapsText()} brake ${brake} temp ${s.engineTemp.toFixed(2)} cool ${cooling} gear ${s.gear} surf ${s.surface} dmg ${s.damage.toFixed(0)}`);
    if (a.phase === 'running') { if (brake) brakeS += DT; if (s.speedKph < 160) slowS += DT; if (Math.abs(s.playerX) > 1.65) grassS += DT; }

    // ---- the world, as in the drive scene
    const st = model.update(DT, input, { curve: seg.curve, barrier: seg.barrier, barrierSide: seg.barrierSide });
    if (st.events.includes('barrier_hit')) barrierHits++;
    const thing = sceneryHit(segs, seg.index, st.playerX, art, cfg);
    if (thing) {
      const first = sceneryCool <= 0;
      if (first) { sceneryCrashes++; if (process.env.HITLOG) console.log(`  HIT scenery t=${a.elapsed.toFixed(1)} you ${st.speedKph.toFixed(0)} x ${st.playerX.toFixed(2)} ${thing.item.texture} curve ${seg.curve}`); }
      model.applySceneryHit(thing.pushX, thing.side, first);
      sceneryCool = 0.6;
    }
    sceneryCool = Math.max(0, sceneryCool - DT);
    const player = { position: st.position, playerX: st.playerX, speedKph: st.speedKph };
    const ev = traffic.update(DT, player);
    for (const h of ev.hits) {
      if (process.env.HITLOG) console.log(`  HIT traffic t=${a.elapsed.toFixed(1)} you ${st.speedKph.toFixed(0)} x ${st.playerX.toFixed(2)} aim ${P[targetLane].toFixed(2)} | ${h.car.type.id} ${h.car.speedKph.toFixed(0)} x ${h.car.x.toFixed(2)} -> ${h.car.targetX.toFixed(2)} sig ${h.car.signal} rearEnd ${h.rearEnd} rel ${(traffic.rel(h.car.z, st.position) / 381).toFixed(1)}m brake ${brake}`);
      model.applyTrafficHit(h);
    }
    police.setSpeedLimit(env.speedLimitMph * 1.609);
    police.playerTopKph = model.topSpeedKph;
    const pev = police.update(DT, player, { trafficHits: ev.hits.length, barrierHits: st.events.includes('barrier_hit') || st.events.includes('scenery_hit') ? 1 : 0, nearMisses: ev.nearMisses.length });
    for (const h of pev.hits) model.applyTrafficHit(h);
    if (pev.escaped) escapes++;
    if (rival) {
      const hit = rival.update(DT, { running: a.phase === 'running', playerM: a.distanceM, playerX: st.playerX, playerKph: st.speedKph, playerPosition: st.position, trackLength: world.trackLength, traffic: traffic.cars });
      if (hit) model.applyTrafficHit(hit);
    }
    const aev = a.update(DT, { speedKph: st.speedKph, damage: st.damage, fuel: st.fuel, engineBlown: st.engineBlown, nearMisses: traffic.stats.nearMisses, trafficHits: traffic.stats.hits + sceneryCrashes, escapes, busted: police.state === 'busted', rivalM: rival?.distanceM });
    if (aev.pursuit) { police.enabled = true; police.startPursuit(player); }
  }
  return { result: a.result!, damage: model.state.damage, fuel: model.state.fuel / spec.fuelCapacity, barrierHits, brakeS, slowS, grassS };
}

// ------------------------------------------------------------------ every job, with the best car allowed
const maxed = { engine: 3, transmission: 3, tires: 3, brakes: 3, suspension: 3, fuel: 3, handling: 3 };
const only = process.argv[2];
const mode = process.env.MODE ?? 'all'; // 'jobs', 'career' or 'all'
if (mode !== 'career') {
  console.log('--- every job can be driven to a medal (bot, cheapest car allowed, fully upgraded) ---');
  for (const job of JOBS) {
    if (only && job.id !== only) continue;
    const car = VEHICLES.map((v) => applyUpgrades(v, maxed)).find((v) => jobStatus(job, 9999, v, 0).state === 'available')!;
    const runs = [1, 2, 3].map((seed) => playJob(job, car, seed * 101));
    const wins = runs.filter((r) => r.result.success && r.result.medal !== 'none');
    const desc = runs.map((r) => `${r.result.outcome}/${r.result.medal}${r.result.crashes ? ` ${r.result.crashes}x` : ''}` + (process.env.DEBUG ? ` [${r.result.timeS.toFixed(0)}s ${r.result.distanceM.toFixed(0)}m top ${(r.result.topKph ?? 0).toFixed(0)} score ${r.result.score}]` : '')).join(', ');
    // The hardest police jobs are meant to be hard: one win in three is enough for them.
    const need = job.challenge.kind === 'police_escape' && job.tier >= 4 ? 1 : 2;
    check(`${job.name} (${job.challenge.kind}) in a ${car.name}: wins at least ${need} of 3`, wins.length >= need, desc);
  }
}

// ------------------------------------------------------------------ the whole career from a new save
type Plan = { car: string; buy: boolean; ups: Record<UpgradeKey, number>; cost: number };
/** Cheapest way (a car you own or buy, plus upgrades) to meet a job's requirements. */
function cheapestPlan(p: PlayerProfile, job: JobDef): Plan | null {
  let best: Plan | null = null;
  const keys: UpgradeKey[] = ['engine', 'transmission', 'tires', 'suspension', 'fuel', 'handling'];
  for (const v of VEHICLES) {
    const owned = p.vehicles[v.id];
    const base = owned ? { ...owned.upgrades } : { engine: 0, transmission: 0, tires: 0, brakes: 0, suspension: 0, fuel: 0, handling: 0 };
    const total = 4 ** keys.length;
    for (let n = 0; n < total; n++) {
      const ups = { ...base };
      let m = n, cost = owned ? 0 : v.price, ok = true;
      for (const k of keys) {
        const lv = m % 4; m = Math.floor(m / 4);
        if (lv < base[k]) { ok = false; break; }
        for (let l = base[k]; l < lv; l++) cost += upgradeCost(v.price, k, l)!;
        ups[k] = lv;
      }
      if (!ok || (best && cost >= best.cost)) continue;
      if (jobStatus(job, p.reputation, applyUpgrades(v, ups), 0, 1, p.completedJobs).state !== 'available') continue;
      best = { car: v.id, buy: !owned, ups, cost };
    }
  }
  return best;
}
function applyPlan(p: PlayerProfile, plan: Plan): void {
  if (plan.buy) buyVehicle(p, plan.car);
  for (const k of UPGRADE_KEYS) while (p.vehicles[plan.car].upgrades[k] < plan.ups[k]) buyUpgrade(p, plan.car, k);
  p.selectedVehicle = plan.car;
}
/** The best car you own for a job (fastest one that may take it). */
function carFor(p: PlayerProfile, job: JobDef): string | null {
  const ok = Object.keys(p.vehicles).filter((id) => jobStatus(job, p.reputation, effectiveSpec(p, id), p.vehicles[id].damage, p.vehicles[id].fuel, p.completedJobs).state === 'available');
  ok.sort((a, b) => effectiveSpec(p, b).topSpeedKph - effectiveSpec(p, a).topSpeedKph);
  return ok[0] ?? null;
}

if (mode !== 'jobs' && !only) {
  console.log('--- a whole career, from a brand-new save, to King of the Road ---');
  for (const careerSeed of (process.env.SEEDS ?? '1,2').split(',').map(Number)) {
    const p = createProfile();
    let runs = 0, fails = 0, seconds = 0, stuck = '', grind = 0, freebies = 0;
    const replayFails: Record<string, number> = {};
    const log: string[] = [];
    const attempts: Record<string, number> = {};
    let seed = careerSeed * 7919;
    while (!isChampion(p.completedJobs) && runs < 300) {
      // Uncleared jobs, easiest first (rivals as soon as they will race you); skip daily jobs.
      const open = JOBS.filter((j) => !p.completedJobs[j.id] && p.reputation >= j.minRep).sort((a, b) => a.tier - b.tier || (a.challenge.rival ? -1 : 1));
      let job = open.find((j) => carFor(p, j) && (attempts[j.id] ?? 0) < 8) ?? null;
      if (!job) {
        // Nothing open with the cars you have: buy what the cheapest locked job needs, if you can.
        const plans = open.map((j) => ({ j, plan: cheapestPlan(p, j) })).filter((x) => x.plan && (attempts[x.j.id] ?? 0) < 8).sort((a, b) => a.plan!.cost - b.plan!.cost);
        const next = plans[0];
        if (next && next.plan!.cost <= p.money) {
          applyPlan(p, next.plan!);
          log.push(`run ${runs}: bought ${next.plan!.buy ? getVehicle(next.plan!.car).name + ' + ' : ''}upgrades for ${next.j.name} ($${next.plan!.cost})`);
          continue;
        }
        // A job keeps going wrong: buy the best car you can afford, or upgrade the best one you have, then try again.
        const hard = open.filter((j) => (attempts[j.id] ?? 0) >= 8);
        if (hard.length) {
          const better = VEHICLES.filter((v) => !p.vehicles[v.id] && v.price <= p.money).sort((a, b) => b.price - a.price)[0];
          const top = Object.keys(p.vehicles).sort((a, b) => getVehicle(b).price - getVehicle(a).price)[0];
          const upKey = UPGRADE_KEYS.find((k) => p.vehicles[top].upgrades[k] < 3 && (upgradeCost(getVehicle(top).price, k, p.vehicles[top].upgrades[k]) ?? Infinity) <= p.money);
          if (better || upKey) {
            if (better) { buyVehicle(p, better.id); log.push(`run ${runs}: bought ${better.name} for the hard jobs`); }
            else { buyUpgrade(p, top, upKey!); log.push(`run ${runs}: upgraded ${getVehicle(top).name} ${upKey}`); }
            for (const j of hard) attempts[j.id] = 4; // four more tries with the better car
            continue;
          }
        }
        // Not enough money: replay the best-paying job you have cleared (skipping ones that keep going wrong).
        const cleared = JOBS.filter((j) => p.completedJobs[j.id] && carFor(p, j) && (replayFails[j.id] ?? 0) < 3).sort((a, b) => b.pay - a.pay);
        if (!cleared.length) { stuck = `no job to play (money $${p.money}, rep ${p.reputation}, wants ${next ? next.j.name + ' $' + next.plan!.cost : open.map((j) => j.name).join(',') || 'nothing'})`; break; }
        job = cleared[0];
        grind++;
      }
      const carId = carFor(p, job)!;
      p.selectedVehicle = carId;
      const spec = effectiveSpec(p, carId);
      const owned = p.vehicles[carId];
      const before = { m: p.money };
      const r = playJob(job, spec, ++seed, { fuel: Math.max(owned.fuel, 0.99), damage: owned.damage, rematch: rematchLevel(job, p.completedJobs) });
      runs++;
      seconds += r.result.timeS;
      const out = completeJob(p, job, r.result);
      const lost = !out.success || r.result.medal === 'none';
      if (lost) { fails++; attempts[job.id] = (attempts[job.id] ?? 0) + 1; replayFails[job.id] = (replayFails[job.id] ?? 0) + 1; }
      else { replayFails[job.id] = 0; for (const k of Object.keys(replayFails)) replayFails[k] = Math.max(0, replayFails[k] - 1); }
      // Repair and fill up at the garage after every run, as far as the money goes (as the game does).
      setDamage(p, carId, r.damage);
      setFuel(p, carId, r.fuel);
      if (owned.damage > 0) { const rr = repair(p, carId); if (rr.free) freebies++; }
      if (owned.fuel < 0.999) { const g = gasUp(p, carId); if (g.free) freebies++; }
      if (process.env.CAREERLOG) console.log(`  ${String(runs).padStart(3)} ${job.name.padEnd(22)} ${getVehicle(carId).name.padEnd(16)} ${r.result.outcome}/${r.result.medal}  $${before.m} -> $${p.money}  rep ${p.reputation}`);
      if (out.champion) log.push(`run ${runs}: KING OF THE ROAD`);
    }
    const owned = Object.keys(p.vehicles).map((id) => getVehicle(id).name).join(', ');
    if (!isChampion(p.completedJobs)) stuck ||= `not finished after ${runs} runs; still to clear: ${JOBS.filter((j) => !p.completedJobs[j.id]).map((j) => `${j.name} (${attempts[j.id] ?? 0} tries)`).join(', ')}`;
    check(`career ${careerSeed}: a new player becomes King of the Road`, isChampion(p.completedJobs), stuck || `${runs} runs (${fails} lost, ${grind} replays for money, ${freebies} free patch-ups/fuel), about ${Math.round(seconds / 60)} min of driving; cars: ${owned}; rep ${p.reputation}`);
    if (process.env.CAREERLOG) log.forEach((l) => console.log('   ' + l));
  }
}

console.log(failures === 0 ? '\nALL PLAYTHROUGH CHECKS PASSED' : `\n${failures} PLAYTHROUGH CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
