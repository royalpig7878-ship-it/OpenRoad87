// Headless checks of free-drive road events (road works, accidents, fog banks, police checkpoints), gas stations,
// storm warnings and police roadblocks: how often they come, how far ahead they are announced, that a way through
// always stays open, and that they cost next to nothing per frame.
import { readFileSync } from 'node:fs';
import {
  CLOSED_FROM_X, EVENT_GAP, FOG_PEAK, LENGTH_M, REMIND_M, RoadEvent, RoadEventKind, RoadEvents, STOP_HALF_M, WARN_M, WORK_ZONE_MPH,
  APPROACH_M, APPROACH_MAX_CURVE, STRETCH_MAX_CURVE, fairStretch,
} from '../src/systems/RoadEvents';
import { UNITS_PER_METRE_DRIVEN } from '../src/arcade/ArcadeSession';
import { AnimalKind, ANIMAL_SPEED, CROSS_LEAD_S, STOP_INFO, StopKind, TOLL_MPH } from '../src/systems/RoadEvents';
import { FreeGigs } from '../src/systems/FreeGigs';
import { DEFAULT_FREE_SETUP, EVENT_CHOICES, cycleSetup, parseFreeSetup, setupLabel } from '../src/systems/FreeSetup';
import { parseSettings } from '../src/save/Settings';
import { PoliceManager, ROADBLOCK_AHEAD, ROADBLOCK_MIN_LEVEL } from '../src/police/PoliceManager';
import { TrafficManager } from '../src/traffic/TrafficManager';
import { DIFFICULTY } from '../src/traffic/TrafficData';
import { DEFAULT_ROAD_CONFIG } from '../src/road/TestTrack';
import { ENVIRONMENTS } from '../src/road/environments/Environments';
import { SceneryArt } from '../src/road/environments/EnvironmentTypes';
import { buildWorld } from '../src/road/environments/WorldBuilder';
import { DynamicWeather, FORECAST_S } from '../src/systems/DynamicWeather';
import { DrivingModel } from '../src/systems/DrivingModel';
import { roadEdges } from '../src/road/RoadLayout';
import { getVehicle } from '../src/vehicles/VehicleRoster';

let failures = 0;
const check = (name: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`);
  if (!ok) failures++;
};
const M = UNITS_PER_METRE_DRIVEN;
const DT = 1 / 60;
const cfg = DEFAULT_ROAD_CONFIG;
const LANES = cfg.lanes;
const rng = (seed: number) => {
  let s = (seed * 2654435761) >>> 0;
  const next = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  next();
  next();
  return next;
};
const LONG = 1e12; // a road long enough never to loop in these checks

/** Drives a straight line at `kph` for `seconds` and reports everything the events did. */
function drive(freq: 'off' | 'some' | 'lots', seconds: number, o: { kph?: number; x?: number; seed?: number; fair?: (a: number, b: number) => boolean; copsOn?: boolean; chased?: (t: number) => boolean; animal?: AnimalKind | null } = {}) {
  const ev = new RoadEvents(freq, LONG, o.fair ?? (() => true), rng(o.seed ?? 1));
  let position = 0;
  const started: { e: RoadEvent; at: number; t: number }[] = [];
  const says: string[] = [];
  let overlap = false, chasedStart = false, stations = 0, reminders = 0, live: RoadEvent | null = null, animalHits = 0;
  const tolls: boolean[] = [];
  const stopKinds: StopKind[] = [];
  const kph = o.kph ?? 150;
  for (let t = 0; t < seconds; t += DT) {
    position += (kph / 3.6) * M * DT;
    const chased = o.chased?.(t) ?? false;
    const n = ev.update(DT, { position, playerX: o.x ?? 0, speedKph: kph, copsOn: o.copsOn ?? true, chased, animal: o.animal === undefined ? 'deer' : o.animal });
    if (n.animalHit) animalHits++;
    if (n.toll) tolls.push(n.toll.paid);
    if (n.stationAdded) stopKinds.push(n.stationAdded.kind);
    if (n.started) {
      if (live) overlap = true;
      if (chased) chasedStart = true;
      live = n.started;
      started.push({ e: n.started, at: position, t });
    }
    if (n.ended) live = null;
    if (n.say) says.push(n.say.text);
    if (n.say && /CLOSED - MOVE|BLOCKED$|SLOW DOWN|KEEP TO|ON THE ROAD|TO PAY$/.test(n.say.text)) reminders++;
    if (n.stationAdded) stations++;
  }
  return { started, says, overlap, chasedStart, stations, reminders, animalHits, tolls, stopKinds };
}

// ------------------------------------------------------------------ the setting
{
  check('events default to NOW AND THEN in a new free-drive setup', DEFAULT_FREE_SETUP.events === 'some' && setupLabel('events', 'some') === 'NOW AND THEN');
  check('the setup menu cycles SOME -> LOTS -> OFF -> SOME', cycleSetup({ ...DEFAULT_FREE_SETUP }, 'events', 1).events === 'lots' && cycleSetup({ ...DEFAULT_FREE_SETUP, events: 'lots' }, 'events', 1).events === 'off' && cycleSetup({ ...DEFAULT_FREE_SETUP, events: 'off' }, 'events', 1).events === 'some');
  check('an old save without the setting gets the default', parseFreeSetup({ road: 'desert', weather: 'rain', time: 'night', traffic: 'hard' }).events === 'some');
  check('a broken value falls back to the default', parseFreeSetup({ events: 'always' }).events === 'some');
  check('the setting survives a settings save and reload', parseSettings(JSON.stringify({ freeSetup: { ...DEFAULT_FREE_SETUP, events: 'off' } })).freeSetup.events === 'off');
  check('every choice has a label', EVENT_CHOICES.every((c) => setupLabel('events', c).length > 0));
}

// ------------------------------------------------------------------ how often
{
  const off = drive('off', 3600);
  check('OFF: no road events in an hour of driving', off.started.length === 0);
  check('OFF: gas stations still come', off.stations >= 10, `${off.stations} stations`);
  const some = drive('some', 3600, { seed: 3 });
  const lots = drive('lots', 3600, { seed: 3 });
  check('NOW AND THEN: an event every couple of minutes (15-40 an hour)', some.started.length >= 15 && some.started.length <= 40, `${some.started.length}`);
  check('LOTS: more often than NOW AND THEN (40-90 an hour)', lots.started.length > some.started.length && lots.started.length >= 40 && lots.started.length <= 90, `${lots.started.length}`);
  const first = drive('some', 120, { seed: 5 }).started[0];
  check('the first event waits at least half a minute', !!first && first.t >= EVENT_GAP.some.first[0] - 0.1, first ? `${first.t.toFixed(0)} s` : 'none');
  check('never two events at once', !some.overlap && !lots.overlap);
  const kinds = new Set(lots.started.map((s) => s.e.kind));
  check('all six kinds of event happen', kinds.size === 6, [...kinds].join(','));
  let repeats = 0;
  for (let i = 1; i < lots.started.length; i++) if (lots.started[i].e.kind === lots.started[i - 1].e.kind) repeats++;
  check('never the same kind twice in a row', repeats === 0);
  const noCops = drive('lots', 3600, { copsOn: false });
  check('no police checkpoints when the cops are off', noCops.started.every((s) => s.e.kind !== 'checkpoint') && noCops.started.length > 20);
  const chase = drive('lots', 3600, { chased: (t) => Math.floor(t / 60) % 2 === 0 });
  check('no event starts during a police chase', !chase.chasedStart && chase.started.length > 10, `${chase.started.length}`);
  const unfair = drive('lots', 3600, { fair: () => false });
  check('no lane closures where the road is not fair (the other events still come)', unfair.started.every((s) => s.e.kind !== 'roadwork' && s.e.kind !== 'accident') && unfair.started.length > 10);
  const city = drive('lots', 3600, { animal: null });
  check('no animal crossings on the city roads', city.started.every((s) => s.e.kind !== 'wildlife') && city.started.length > 20);
}

// ------------------------------------------------------------------ warning and fairness
{
  const runs = [1, 2, 3, 4].map((seed) => drive('lots', 1800, { seed, kph: 300 }));
  const all = runs.flatMap((r) => r.started);
  const minWarn = Math.min(...all.map((s) => (s.e.startZ - s.at) / M));
  check(`every event is announced at least ${WARN_M} m ahead (7 s at 190 mph)`, minWarn >= WARN_M - 1, `${minWarn.toFixed(0)} m`);
  check('a reminder comes for every event', runs.every((r) => r.reminders >= r.started.length - 1));
  const closes = all.filter((s) => s.e.kind === 'roadwork' || s.e.kind === 'accident');
  check('lane closures only ever close an outer lane (the middle lane never)', closes.length > 10 && closes.every((s) => s.e.side === 1 || s.e.side === -1));
  const ev = new RoadEvents('lots', LONG, () => true, rng(9));
  let pos = 0, lanesOk = true, closuresSeen = 0;
  for (let t = 0; t < 1800; t += DT) {
    pos += (150 / 3.6) * M * DT;
    ev.update(DT, { position: pos, playerX: 0, speedKph: 150, copsOn: true, chased: false });
    const c = ev.closures(LANES);
    if (c.length) closuresSeen++;
    if (c.length > 1 || c.some((x) => x.lane === 1)) lanesOk = false;
  }
  check('traffic sees at most one closed lane, never the middle one', lanesOk && closuresSeen > 0);
  check('the lengths are as described (road works 300 m, crash 60 m, fog 800 m)', LENGTH_M.roadwork === 300 && LENGTH_M.accident === 60 && LENGTH_M.fog === 800);
  check('the reminder comes well after the first warning', REMIND_M < WARN_M - 200);
}

// ------------------------------------------------------------------ driving through
{
  // Drive at 120 km/h in a given lane through one road-works event and see what happens.
  const through = (x: number | ((d: number) => number), kind: RoadEventKind) => {
    const r = rng(1);
    let ev: RoadEvents;
    let tries = 0;
    do {
      ev = new RoadEvents('lots', LONG, () => true, rng(++tries));
      let p = 0;
      for (let t = 0; t < 60 && !ev.event; t += DT) { p += 33 * M * DT; ev.update(DT, { position: p, playerX: 0, speedKph: 120, copsOn: true, chased: false }); }
    } while (ev.event?.kind !== kind && tries < 200);
    void r;
    const e = ev.event!;
    let p = e.startZ - WARN_M * M;
    let crash = 0, cones = 0, limit = 0;
    let fogMax = 0, fogBefore = 0;
    for (let t = 0; t < 60 && ev.event; t += DT) {
      p += 33 * M * DT;
      const toStart = (e.startZ - p) / M;
      const px = typeof x === 'number' ? x * (e.side ?? 1) : x(toStart) * (e.side ?? 1);
      const n = ev.update(DT, { position: p, playerX: px, speedKph: 120, copsOn: true, chased: false });
      if (n.hit) n.hit.crash ? crash++ : cones++;
      if (ev.limitAt(p) === WORK_ZONE_MPH) limit++;
      fogMax = Math.max(fogMax, ev.fogAt(p));
      if (toStart > 200) fogBefore = Math.max(fogBefore, ev.fogAt(p));
    }
    return { crash, cones, limit, fogMax, fogBefore, side: e.side };
  };
  const mid = through(0, 'roadwork');
  check('road works: driving the middle lane goes through with no hit', mid.crash === 0 && mid.cones === 0);
  check(`road works: a ${WORK_ZONE_MPH} mph limit through the work zone`, mid.limit > 0);
  const open = through(-2 / 3, 'roadwork');
  check('road works: the far outer lane is open too', open.crash === 0 && open.cones === 0);
  const stay = through(2 / 3, 'roadwork');
  check('road works: staying in the closed lane hits the barrier (a crash)', stay.crash > 0);
  const drift = through((d) => (d < -100 ? 0.5 : 0), 'roadwork');
  check('road works: drifting into the cones later on is only a knock, not a crash', drift.crash === 0 && drift.cones > 0);
  const crashLane = through(2 / 3, 'accident');
  const crashMid = through(0, 'accident');
  check('crash scene: the blocked lane is a crash, the middle lane is clear', crashLane.crash > 0 && crashMid.crash === 0 && crashMid.cones === 0);
  const fog = through(0, 'fog');
  check(`fog bank: thick fog (${FOG_PEAK}) inside it, none well before it`, Math.abs(fog.fogMax - FOG_PEAK) < 0.01 && fog.fogBefore === 0);
  check('fog bank: no lane is closed and there is no hit', fog.crash === 0 && fog.cones === 0);
  check('a closed lane starts past the lane line (the car must be over it to count)', CLOSED_FROM_X > 1 / 3);
}

// ------------------------------------------------------------------ gas stations
{
  const ev = new RoadEvents('off', LONG, () => true, rng(4));
  let p = 0, stopOk = false, wrongSide = false, moving = false, far = false;
  for (let t = 0; t < 400 && !ev.station; t += DT) { p += 33 * M * DT; ev.update(DT, { position: p, playerX: 0, speedKph: 120, copsOn: true, chased: false }); }
  const st = ev.station!;
  check('a fuel stop (gas station or truck stop) comes within the first 2.5 km', !!st && (st.kind === 'gas' || st.kind === 'truckstop'));
  if (st) {
    stopOk = ev.atStation({ position: st.z, playerX: 1.1, speedKph: 3 });
    wrongSide = ev.atStation({ position: st.z, playerX: -1.1, speedKph: 3 });
    moving = ev.atStation({ position: st.z, playerX: 1.1, speedKph: 60 });
    far = ev.atStation({ position: st.z - (STOP_HALF_M + 20) * M, playerX: 1.1, speedKph: 0 });
  }
  check('stopping on the right shoulder beside it opens the station', stopOk);
  check('not on the left, not while moving, not far from it', !wrongSide && !moving && !far);
  // Stations never in the middle of an event.
  const busy = new RoadEvents('lots', LONG, () => true, rng(8));
  let q = 0, clash = 0, n = 0;
  for (let t = 0; t < 3600; t += DT) {
    q += 40 * M * DT;
    const news = busy.update(DT, { position: q, playerX: 0, speedKph: 144, copsOn: true, chased: false });
    if (news.stationAdded) {
      n++;
      const e = busy.event;
      if (e && news.stationAdded.z > e.startZ - 100 * M && news.stationAdded.z < e.endZ + 100 * M) clash++;
    }
    if (news.started && busy.station && busy.station.z > news.started.startZ - 100 * M && busy.station.z < news.started.endZ + 100 * M) clash++;
  }
  check('a gas station is never inside an event', n > 5 && clash === 0, `${n} stations`);
}

// ------------------------------------------------------------------ fair stretches on the real roads
{
  const meta = JSON.parse(readFileSync('public/assets/scenery/scenery.json', 'utf8')) as { assets: Record<string, { w: number; h: number; pxPerMetre: number | null }> };
  const art: Record<string, SceneryArt> = {};
  for (const [k, a] of Object.entries(meta.assets)) if (a.pxPerMetre) art[k] = { w: a.w, h: a.h, pxPerMetre: a.pxPerMetre };
  const lines: string[] = [];
  let allFound = true, allFair = true;
  for (const env of ENVIRONMENTS) {
    const world = buildWorld(cfg, [env], art, 11);
    const segs = world.segments;
    const fair = (a: number, b: number) => fairStretch(segs, cfg.segmentLength, a, b);
    const ev = new RoadEvents('lots', world.trackLength, fair, rng(2));
    let p = 0, closures = 0;
    for (let t = 0; t < 3600; t += DT) {
      p = (p + 40 * M * DT) % world.trackLength;
      const news = ev.update(DT, { position: p, playerX: 0, speedKph: 144, copsOn: true, chased: false });
      const e = news.started;
      if (e && (e.kind === 'roadwork' || e.kind === 'accident')) {
        closures++;
        // Check the bends ourselves: nearly straight while you see it coming, no hairpin inside.
        const n = segs.length;
        const first = Math.floor((e.startZ - APPROACH_M * M) / cfg.segmentLength);
        const app = first + Math.round((APPROACH_M * M) / cfg.segmentLength);
        for (let i = first; i <= Math.ceil(e.endZ / cfg.segmentLength); i++) {
          const c = Math.abs(segs[((i % n) + n) % n].curve);
          if (c > (i < app ? APPROACH_MAX_CURVE : STRETCH_MAX_CURVE)) allFair = false;
        }
      }
    }
    if (closures === 0) allFound = false;
    lines.push(`${env.id} ${closures}`);
  }
  check('every road gets lane closures in an hour (none is too twisty for them all)', allFound, lines.join('  '));
  check('every lane closure on the real roads is on a fair stretch (no blind bend or crest)', allFair);
}

// ------------------------------------------------------------------ traffic and closed lanes
{
  const world = { trackLength: LONG };
  const traffic = new TrafficManager({ trackLength: world.trackLength, lanes: LANES, segmentLength: cfg.segmentLength, drawDistance: cfg.drawDistance, seed: 7, difficulty: DIFFICULTY.hard });
  let pos = 0, inside = 0, spawnedInside = 0, stuck = 0, frames = 0;
  const closureZ = () => Math.floor(pos / (2000 * M)) * 2000 * M + 1000 * M; // a new closure every 2 km
  for (let t = 0; t < 600; t += DT) {
    pos += (130 / 3.6) * M * DT;
    const z0 = closureZ();
    traffic.closures = [{ lane: 2, fromZ: z0, toZ: z0 + 300 * M }];
    traffic.update(DT, { position: pos, playerX: -2 / 3, speedKph: 130 });
    frames++;
    for (const c of traffic.cars) {
      if (!c.active) continue;
      const into = c.z - z0;
      if (into > 10 * M && into < 300 * M && c.x > 0.45) inside++;
      if (into > -5 * M && into < 0 && c.x > 0.45 && c.speedKph < 5) stuck++;
    }
    void spawnedInside;
  }
  check('traffic never drives along a closed lane (it merges out before the barrier)', inside === 0, `${inside} car-frames inside`);
  check('traffic rarely has to stop at a closure', stuck < frames * 0.05, `${stuck} car-frames stopped at it`);
}

// ------------------------------------------------------------------ police roadblocks
{
  const make = (level: number, roadblocks = true) => {
    const traffic = new TrafficManager({ trackLength: LONG, lanes: LANES, segmentLength: cfg.segmentLength, drawDistance: cfg.drawDistance, seed: 3, difficulty: DIFFICULTY.easy });
    const police = new PoliceManager({ trackLength: LONG, lanes: LANES, segmentLength: cfg.segmentLength, drawDistance: cfg.drawDistance, seed: 5, level, obstacles: () => traffic.cars });
    police.enabled = true;
    police.roadblocks = roadblocks;
    traffic.extras = police.units;
    return { traffic, police };
  };
  const chase = (level: number, seconds: number, roadblocks = true, fair: (a: number, b: number) => boolean = () => true) => {
    const { police } = make(level, roadblocks);
    police.fair = fair;
    let pos = 0, minAhead = Infinity, blocks = 0, gapClear = true, busted = false, sameLanes = true;
    const laneX = (i: number) => -1 + (2 * i + 1) / LANES;
    police.startPursuit({ position: pos, playerX: 0, speedKph: 200 });
    for (let t = 0; t < seconds && police.state === 'pursuit'; t += DT) {
      pos += (200 / 3.6) * M * DT;
      // Drive the open lane of any roadblock, else the middle.
      const rb = police.roadblockAt;
      const x = rb ? laneX(rb.gap < 0 ? 0 : 2) : 0;
      // The chasers stay a little way behind (a chase that goes on, with no arrest and no escape).
      for (const u of police.units) if (u.active && u.mode !== 'roadblock') { u.z = pos - 5000; u.x = x; u.speedKph = 200; }
      const ev = police.update(DT, { position: pos, playerX: x, speedKph: 200 });
      if (ev.roadblock) {
        blocks++;
        minAhead = Math.min(minAhead, ev.roadblock.z - pos);
        const units = police.units.filter((u) => u.active && u.mode === 'roadblock');
        const gapX = laneX(ev.roadblock.gap < 0 ? 0 : 2);
        if (units.length !== 2 || units.some((u) => Math.abs(u.x - gapX) < 0.5)) gapClear = false;
        const lanes = units.map((u) => Math.round((u.x + 1) * 1.5 - 0.5)).sort().join();
        if (lanes !== (ev.roadblock.gap < 0 ? '1,2' : '0,1')) sameLanes = false;
      }
      if (ev.busted) busted = true;
    }
    return { blocks, minAhead, gapClear, sameLanes, busted, police };
  };
  const hi = chase(4, 600);
  check('Elite Pursuit: roadblocks are set up during a long chase', hi.blocks >= 3, `${hi.blocks} in up to 10 minutes`);
  check(`roadblocks are set up at least ${Math.round(ROADBLOCK_AHEAD / M)} m ahead`, hi.minAhead >= ROADBLOCK_AHEAD - 1, `${(hi.minAhead / M).toFixed(0)} m`);
  check('a roadblock always leaves an outer lane (and its shoulder) open', hi.gapClear && hi.sameLanes);
  check('roadblock cruisers never make an arrest when you drive the gap', !hi.busted || hi.police.state !== 'busted');
  check(`no roadblocks below level ${ROADBLOCK_MIN_LEVEL}`, chase(2, 300).blocks === 0);
  check('no roadblocks unless free drive turns them on (jobs keep their old chases)', chase(4, 300, false).blocks === 0);
  check('no roadblocks where the road is not fair', chase(4, 300, true, () => false).blocks === 0);
  // Stopped right next to a roadblock: its cruisers do not count toward an arrest.
  const { police, traffic } = make(4);
  police.startPursuit({ position: 0, playerX: 0, speedKph: 100 });
  let pos = 0;
  for (let t = 0; t < 120 && !police.roadblockAt; t += DT) {
    pos += 30 * M * DT;
    for (const u of police.units) if (u.active && u.mode !== 'roadblock') { u.z = pos - 5000; u.speedKph = 108; }
    police.update(DT, { position: pos, playerX: 0, speedKph: 108 });
  }
  const rb = police.roadblockAt;
  check('a roadblock comes in a chase at Elite level', !!rb);
  if (rb) {
    // Get rid of the chasing cars and sit beside the roadblock.
    for (const u of police.units) if (u.mode !== 'roadblock') u.active = false;
    let busted = false;
    const gx = rb.gap < 0 ? -2 / 3 : 2 / 3;
    for (let t = 0; t < 8; t += DT) if (police.update(DT, { position: rb.z - 600, playerX: gx, speedKph: 0 }).busted) busted = true;
    check('sitting beside a roadblock is not an arrest by itself', !busted);
    const cl = police.roadblockClosures();
    check('traffic is told the two blocked lanes are closed', cl.length === 2 && cl.every((c) => c.lane !== (rb.gap < 0 ? 0 : 2)));
    void traffic;
  }
}

// ------------------------------------------------------------------ police checkpoint
{
  const traffic = new TrafficManager({ trackLength: LONG, lanes: LANES, segmentLength: cfg.segmentLength, drawDistance: cfg.drawDistance, seed: 3, difficulty: DIFFICULTY.easy });
  const police = new PoliceManager({ trackLength: LONG, lanes: LANES, segmentLength: cfg.segmentLength, drawDistance: cfg.drawDistance, seed: 5, level: 2, obstacles: () => traffic.cars });
  police.enabled = true;
  for (const u of police.units) u.active = false;
  const ok = police.parkCheckpoint(120000);
  const parked = police.units.filter((u) => u.active && u.mode === 'parked');
  check('a checkpoint parks a cruiser on each shoulder, lights on', ok && parked.length === 2 && parked.some((u) => u.x > 1) && parked.some((u) => u.x < -1) && parked.every((u) => u.sirens));
  police.setSpeedLimit(100);
  let pos = 0, chased = false;
  for (let t = 0; t < 30; t += DT) { pos += (95 / 3.6) * M * DT; if (police.update(DT, { position: pos, playerX: 0, speedKph: 95 }).started) chased = true; }
  check('driving past a checkpoint under the limit is fine', !chased);
}

// ------------------------------------------------------------------ storm warning
{
  let warned = 0, changes = 0, matched = 0, early = Infinity;
  for (let seed = 1; seed <= 40; seed++) {
    const w = new DynamicWeather('forest', rng(seed));
    let prev = w.kind, forecast: string | null = null, since = 0;
    for (let t = 0; t < 1800; t += 0.1) {
      w.update(0.1, 'forest');
      if (w.next && !forecast) { forecast = w.next; since = 0; warned++; }
      since += 0.1;
      if (w.kind !== prev) {
        changes++;
        if (forecast === w.kind) matched++;
        if (forecast) early = Math.min(early, since);
        prev = w.kind;
        forecast = null;
      }
    }
  }
  check('the weather change is known ahead every time', changes > 20 && matched === changes, `${matched}/${changes}`);
  check(`... at least ${FORECAST_S - 1} seconds ahead (time to warn of a storm)`, early >= FORECAST_S - 1, `${early.toFixed(1)} s`);
  const fixed = new DynamicWeather('forest', rng(1), 'rain');
  for (let t = 0; t < 600; t += 0.5) fixed.update(0.5, 'forest');
  check('weather picked on the menu never changes (no false warning)', fixed.kind === 'rain' && fixed.next === null);
}

// ------------------------------------------------------------------ the knock from cones
{
  const m = new DrivingModel(getVehicle('vortex_gt'), roadEdges(LANES), LONG, 50, 0);
  m.state.speedKph = 150;
  m.applyConeHit(0.31);
  check('brushing the cones: a small knock (under 15% damage, 80% of the speed kept)', m.state.damage > 0 && m.state.damage < 15 && Math.abs(m.state.speedKph - 120) < 0.01 && m.state.playerX === 0.31);
}

// ------------------------------------------------------------------ animal crossings
{
  // One animal crossing, driven at a steady speed in a given lane; or steering at the animal.
  const cross = (kph: number, x: number | 'chase', seed: number) => {
    let ev: RoadEvents;
    let tries = 0;
    do {
      ev = new RoadEvents('lots', LONG, () => true, rng(seed * 100 + ++tries));
      let p = 0;
      for (let t = 0; t < 60 && !ev.event; t += DT) { p += 30 * M * DT; ev.update(DT, { position: p, playerX: 0, speedKph: 108, copsOn: false, chased: false, animal: 'deer' }); }
    } while (ev.event?.kind !== 'wildlife' && tries < 300);
    const e = ev.event!;
    let p = e.startZ - 500 * M, ran = false, hit = false, leadS = 0;
    for (let t = 0; t < 120 && ev.event; t += DT) {
      // 'chase': floor it once the animal runs and steer at it (a driver who ignores the warning).
      const v = x === 'chase' && ran ? 300 : kph;
      p += (v / 3.6) * M * DT;
      const animal = ev.obstacles.find((o) => o.type.id === 'deer');
      const px = x === 'chase' ? (animal ? animal.x : 0) : x;
      const n = ev.update(DT, { position: p, playerX: px, speedKph: v, copsOn: false, chased: false, animal: 'deer' });
      if (n.animalRuns) { ran = true; leadS = (e.startZ - p) / M / (kph / 3.6); }
      if (n.animalHit) hit = true;
    }
    return { ran, hit, leadS };
  };
  let runs = 0, hits = 0, minLead = Infinity;
  for (const kph of [50, 100, 160, 220, 300]) {
    for (const x of [-1.28, -2 / 3, 0, 2 / 3, 1.28]) {
      for (const seed of [1, 2, 3]) {
        const r = cross(kph, x, seed);
        if (r.ran) { runs++; minLead = Math.min(minLead, r.leadS); }
        if (r.hit) hits++;
      }
    }
  }
  check('a steady driver in any lane at any speed never hits a crossing animal (it is off the road first)', hits === 0 && runs > 20, `${runs} crossings, ${hits} hits`);
  check(`the animal sets off about ${CROSS_LEAD_S} s before you reach it`, minLead >= CROSS_LEAD_S - 0.1, `${minLead.toFixed(2)} s`);
  check('it crosses the whole road (2.6 wide) in about 3 s or less', 3.3 / ANIMAL_SPEED <= 3.0);
  let chaseHit = false;
  for (const seed of [1, 2, 3, 4, 5]) if (cross(120, 'chase', seed).hit) chaseHit = true;
  check('speeding up and steering at the animal does hit it (it is solid)', chaseHit);
  // Not every warning brings an animal.
  let decided = 0, crossed = 0;
  for (let seed = 1; seed <= 60; seed++) { const r = cross(120, 0, seed + 10); decided++; if (r.ran) crossed++; }
  check('an animal runs out on most crossings, not all (the warning says "may")', crossed > decided * 0.4 && crossed < decided, `${crossed} of ${decided}`);
}

// ------------------------------------------------------------------ toll plazas
{
  const tollRun = (kph: number) => {
    let ev: RoadEvents;
    let tries = 0;
    do {
      ev = new RoadEvents('lots', LONG, () => true, rng(++tries));
      let p = 0;
      for (let t = 0; t < 60 && !ev.event; t += DT) { p += 30 * M * DT; ev.update(DT, { position: p, playerX: 0, speedKph: 108, copsOn: true, chased: false, animal: null }); }
    } while (ev.event?.kind !== 'toll' && tries < 300);
    const e = ev.event!;
    let p = e.startZ - 300 * M;
    const out: boolean[] = [];
    for (let t = 0; t < 200 && ev.event; t += DT) {
      p += (kph / 3.6) * M * DT;
      const n = ev.update(DT, { position: p, playerX: 0, speedKph: kph, copsOn: true, chased: false, animal: null });
      if (n.toll) out.push(n.toll.paid);
    }
    return out;
  };
  const slow = tollRun(TOLL_MPH * 1.609344 - 2);
  const fast = tollRun(150);
  check(`toll plaza: at ${TOLL_MPH} mph or slower you pay (once)`, slow.length === 1 && slow[0] === true);
  check('toll plaza: faster than that you run it (once)', fast.length === 1 && fast[0] === false);
  check('toll plazas never close a lane', new RoadEvents('lots', LONG, () => true).closures(3).length === 0);
}

// ------------------------------------------------------------------ roadside stops
{
  const long = drive('off', 3 * 3600, { kph: 150 });
  const kinds = long.stopKinds;
  const fuel = (k: StopKind) => k === 'gas' || k === 'truckstop';
  let alternates = true;
  for (let i = 0; i < kinds.length; i++) if (fuel(kinds[i]) !== (i % 2 === 0)) alternates = false;
  check('every other roadside stop sells fuel', kinds.length > 20 && alternates, `${kinds.length} stops`);
  check('all six kinds of stop come up', new Set(kinds).size === 6, [...new Set(kinds)].join(','));
  check('every stop has a sign and a building', (Object.keys(STOP_INFO) as StopKind[]).every((k) => RoadEvents.signsFor(k, 1e6).length > 0 && STOP_INFO[k].building.length > 0));
  const g = new FreeGigs(rng(3));
  g.nextBonus = 1.5;
  let first = 0, second = 0, d = 0;
  for (let t = 0; t < 200 && !second; t += 0.1) {
    d += 3;
    const ev = g.update(0.1, { distanceM: d, speedKph: 100, nearMisses: 0, hits: 0, busy: false });
    if (ev.offered) { if (!first) { first = ev.offered.reward; g.gig = null; } else second = ev.offered.reward; }
  }
  const plain = new FreeGigs(rng(3));
  let base = 0;
  d = 0;
  for (let t = 0; t < 200 && !base; t += 0.1) { d += 3; const ev = plain.update(0.1, { distanceM: d, speedKph: 100, nearMisses: 0, hits: 0, busy: false }); if (ev.offered) base = ev.offered.reward; }
  check('a diner break: the next side gig pays 50% more (just the next one)', first === Math.round((base * 1.5) / 10) * 10 && g.nextBonus === 1, `${base} -> ${first}`);
  const sp = new FreeGigs(rng(4)).offerSpecial({ distanceM: 1000 });
  check('a diner job: a delivery 1 to 1.5 miles away at double pay', sp.kind === 'delivery' && sp.reward === 500 && sp.gateM! - 1000 >= 1609 && sp.gateM! - 1000 <= 2414, `$${sp.reward}`);
}

// ------------------------------------------------------------------ cost per frame
{
  const ev = new RoadEvents('lots', LONG, () => true, rng(6));
  let pos = 0;
  const frames = 60 * 1800;
  const t0 = performance.now();
  for (let i = 0; i < frames; i++) {
    pos += 50 * M * DT;
    ev.update(DT, { position: pos, playerX: 0, speedKph: 180, copsOn: true, chased: false });
    ev.fogAt(pos);
    ev.limitAt(pos);
    ev.closures(LANES);
  }
  const perFrame = (performance.now() - t0) / frames;
  check('road events cost almost nothing per frame (under 0.02 ms)', perFrame < 0.02, `${(perFrame * 1000).toFixed(2)} microseconds`);
  check('at most 50 road objects (cones, barriers) at a time', ev.obstacles.length <= 50);
}

console.log(failures === 0 ? '\nALL EVENT CHECKS PASSED' : `\n${failures} EVENT CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
