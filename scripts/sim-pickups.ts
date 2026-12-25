// Headless checks of road pickups. Run: npm run test:sim
import { HELPFUL_BY_TRAFFIC, LIMITED_RATE, PickupKind, PickupManager, PickupPlan, pickupPlanFor } from '../src/pickups/PickupManager';
import { UNITS_PER_METRE } from '../src/traffic/TrafficData';
import { CHALLENGES } from '../src/arcade/Challenges';
import { JOBS } from '../src/career/Jobs';
import { ChallengeKind } from '../src/arcade/Challenges';
import { DEFAULT_FREE_SETUP, ROAD_CHOICES, TRAFFIC_CHOICES, WEATHER_CHOICES, cycleSetup, freeRoadPool, freeStartEnv, freeTraffic, parseFreeSetup } from '../src/systems/FreeSetup';
import { ENVIRONMENTS } from '../src/road/environments/Environments';
import { DEFAULT_SETTINGS, parseSettings } from '../src/save/Settings';

let failures = 0;
const check = (name: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`);
  if (!ok) failures++;
};
const DT = 1 / 60;
const mps = 30; // ~108 km/h
/** Seeded random numbers so the checks give the same result every run. */
const seeded = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };

console.log('--- pickups: spawning ---');
{
  const L = 20000 * UNITS_PER_METRE; // 20 km loop
  const pm = new PickupManager(3, L, 0, seeded(7));
  let pos = 0, spawned = 0, prev = 0, maxActive = 0, minAhead = Infinity;
  const kinds = new Set<PickupKind>();
  const lanes = new Set<number>();
  for (let t = 0; t < 600; t += DT) {
    pos = (pos + mps * UNITS_PER_METRE * DT) % L;
    pm.update(DT, { position: pos, playerX: 5 /* off to the side: never collects */ }, { fuelFrac: 0.8, damage: 0 });
    if (pm.items.length > prev) {
      spawned++;
      const n = pm.items[pm.items.length - 1];
      kinds.add(n.kind);
      lanes.add(Math.round(n.x * 100));
      minAhead = Math.min(minAhead, ((((n.z - pos) % L) + L) % L) / UNITS_PER_METRE);
    }
    prev = pm.items.length;
    maxActive = Math.max(maxActive, pm.items.length);
  }
  const km = (600 * mps) / 1000;
  check('pickups keep appearing as you drive (one every 350-800 m), across the track wrap', spawned >= km * 1000 / 800 - 2 && spawned <= km * 1000 / 350 + 2, `(${spawned} in ${km.toFixed(0)} km)`);
  check('all four kinds turn up', kinds.size === 4, `(${[...kinds].join(', ')})`);
  check('they use every lane', lanes.size === 3);
  check('never more than 4 on the road', maxActive <= 4);
  check('new pickups appear well ahead, out in the fog (every one of them)', minAhead > 300, `(closest ${minAhead.toFixed(0)} m)`);
}

console.log('--- pickups: collecting ---');
{
  const L = 5000 * UNITS_PER_METRE;
  const pm = new PickupManager(3, L, 0, seeded(7));
  pm.items.push({ kind: 'money', z: 100 * UNITS_PER_METRE, x: 0, age: 0 });
  pm.items.push({ kind: 'fuel', z: 100 * UNITS_PER_METRE, x: 2 / 3, age: 0 });
  const got: string[] = [];
  let pos = 0;
  for (let t = 0; t < 6; t += DT) {
    pos += mps * UNITS_PER_METRE * DT;
    for (const p of pm.update(DT, { position: pos, playerX: 0.05 }, { fuelFrac: 1, damage: 0 })) got.push(p.kind);
  }
  check('driving through a pickup collects it', got.includes('money'));
  check('one in the next lane is not collected', !got.includes('fuel'), `(${got.join(', ')})`);
  check('missed pickups are cleared once well behind', !pm.items.some((p) => p.z === 100 * UNITS_PER_METRE));
}

console.log('--- pickups: what spawns ---');
{
  const count = (needs: { fuelFrac: number; damage: number }) => {
    const pm = new PickupManager(3, 1e9, 0, seeded(11));
    const c: Record<string, number> = { money: 0, boost: 0, fuel: 0, repair: 0 };
    for (let i = 0; i < 4000; i++) c[pm.pickKind(needs)]++;
    return c;
  };
  const fine = count({ fuelFrac: 0.9, damage: 0 });
  const thirsty = count({ fuelFrac: 0.1, damage: 0 });
  const hurt = count({ fuelFrac: 0.9, damage: 70 });
  check('gas cans become common when the tank is low', thirsty.fuel > fine.fuel * 3, `(${fine.fuel} -> ${thirsty.fuel} of 4000)`);
  check('repair kits become common when damaged', hurt.repair > fine.repair * 4, `(${fine.repair} -> ${hurt.repair} of 4000)`);
  check('cash is the usual pickup on a healthy car', fine.money > fine.boost && fine.money > fine.fuel && fine.money > fine.repair);
}

console.log('--- pickups on the real game roads (short looping track) ---');
{
  // The game's roads loop every ~200,400 world units and the car covers 45 units per second per km/h. A spawn
  // point further ahead than half the loop used to count as behind the player, so no pickup ever appeared.
  const L = 200400, spawnAhead = 300 * 200 * 0.85, speed = 150 * 45;
  const onGameRoad = (ahead: number | undefined, name: string) => {
    const pm = new PickupManager(3, L, 0, seeded(5), ahead);
    let pos = 0, seen = 0, prev = 0, okAhead = true;
    for (let t = 0; t < 120; t += DT) {
      pos = (pos + speed * DT) % L;
      pm.update(DT, { position: pos, playerX: 5 }, { fuelFrac: 0.8, damage: 0 });
      if (pm.items.length > prev) {
        seen++;
        const n = pm.items[pm.items.length - 1];
        const a = (((n.z - pos) % L) + L) % L;
        if (a <= 0 || a > L / 2) okAhead = false;
      }
      prev = pm.items.length;
    }
    check(name, seen >= 3 && okAhead, `(${seen} in 2 minutes at 150 km/h)`);
  };
  onGameRoad(spawnAhead, 'pickups show up on a game-sized road, ahead of the car (spawned at the draw distance)');
  onGameRoad(undefined, 'even the default spawn distance is kept inside the loop on a short road');
}

console.log('--- pickups: by job type ---');
{
  /** Drives 10 minutes at 108 km/h and counts spawns and kinds. */
  const drive = (plan: PickupPlan, seed: number, busy?: (z: number, x: number) => boolean) => {
    const L = 20000 * UNITS_PER_METRE;
    const pm = new PickupManager(3, L, 0, seeded(seed));
    pm.plan = plan;
    let pos = 0, spawned = 0, prev = 0, helpful = 0;
    const xs: number[] = [];
    for (let t = 0; t < 600; t += DT) {
      pos = (pos + mps * UNITS_PER_METRE * DT) % L;
      // Collect everything well behind, so the 4-on-the-road limit never hides a spawn.
      pm.items = pm.items.filter((p) => ((((p.z - pos) % L) + L) % L) < L / 2);
      pm.update(DT, { position: pos, playerX: 5 }, { fuelFrac: 0.8, damage: 0 }, busy);
      if (pm.items.length > prev) {
        spawned++;
        const n = pm.items[pm.items.length - 1];
        if (n.kind !== 'money') helpful++;
        xs.push(n.x);
      }
      prev = pm.items.length;
    }
    return { spawned, helpful, xs };
  };
  const kinds: ChallengeKind[] = ['time_trial', 'checkpoint', 'distance', 'survival', 'high_speed', 'police_escape'];
  const plan = (kind: ChallengeKind, rival?: string, trafficLevel: 'easy' | 'normal' | 'hard' | 'extreme' = 'easy') => pickupPlanFor({ kind, rival, trafficLevel });
  check('free drive keeps the full set of pickups', pickupPlanFor(undefined).rate === 1 && pickupPlanFor(undefined).helpful === 1);
  check('rival races: no pickups at all (no nitro in a race)', JOBS.filter((j) => j.challenge.rival).every((j) => pickupPlanFor(j.challenge).rate === 0) && drive(plan('time_trial', 'dusty'), 3).spawned === 0);
  check('deliveries, high speed and police escapes: limited (half as many)', ['time_trial', 'high_speed', 'police_escape'].every((k) => plan(k as ChallengeKind).rate === LIMITED_RATE));
  check('checkpoint, distance and survival: the full rate', ['checkpoint', 'distance', 'survival'].every((k) => plan(k as ChallengeKind).rate === 1));
  check('every arcade challenge and career job gets a plan', [...CHALLENGES, ...JOBS.map((j) => j.challenge)].every((c) => kinds.includes(c.kind) && pickupPlanFor(c).rate >= 0));
  const full = drive(plan('distance'), 11), half = drive(plan('time_trial'), 11);
  check('a limited job really gets about half as many pickups', half.spawned > full.spawned * 0.35 && half.spawned < full.spawned * 0.7, `(${half.spawned} vs ${full.spawned})`);
  const order = (['easy', 'normal', 'hard', 'extreme'] as const).map((l) => HELPFUL_BY_TRAFFIC[l]);
  check('heavier traffic: fewer helpful pickups (repair, gas, nitro)', order.every((v, i) => i === 0 || v < order[i - 1]));
  const calm = drive(plan('distance', undefined, 'easy'), 21), packed = drive(plan('distance', undefined, 'extreme'), 21);
  check('  ...and it shows on the road', packed.helpful / packed.spawned < calm.helpful / calm.spawned, `(${Math.round((100 * calm.helpful) / calm.spawned)}% helpful in easy traffic, ${Math.round((100 * packed.helpful) / packed.spawned)}% in extreme)`);
  // Never on top of a car: the left and middle lanes are blocked, so every pickup goes in the right lane.
  const right = drive(plan('distance'), 5, (_z, x) => x < 0.5);
  check('a pickup is never dropped in a lane with a car at that spot', right.spawned > 5 && right.xs.every((x) => x > 0.5), `(${right.spawned} spawned)`);
  const blocked = drive(plan('distance'), 5, () => true);
  check('every lane blocked: no pickup (it tries again further on)', blocked.spawned === 0);
}

console.log('--- free drive setup ---');
{
  check('all 7 roads are open in free drive from the start (mixed)', freeRoadPool(DEFAULT_FREE_SETUP).length === 7);
  check('picking one road keeps you on that road', freeRoadPool({ ...DEFAULT_FREE_SETUP, road: 'neon' }).map((e) => e.id).join() === 'neon');
  check('a picked road is where the drive starts (new or continued)', freeStartEnv({ ...DEFAULT_FREE_SETUP, road: 'desert' }, 'forest') === 'desert' && freeStartEnv({ ...DEFAULT_FREE_SETUP, road: 'desert' }, null) === 'desert');
  check('mixed roads: continuing starts in the saved area', freeStartEnv(DEFAULT_FREE_SETUP, 'coastal') === 'coastal');
  const starts = new Set<string>();
  const r = seeded(9);
  for (let i = 0; i < 300; i++) starts.add(freeStartEnv(DEFAULT_FREE_SETUP, null, r));
  check('mixed roads: a new drive can start on any of the 7 (even Neon City for a new player)', starts.size === 7);
  check('traffic BUILDS UP follows the area; a picked level stays put', freeTraffic(DEFAULT_FREE_SETUP, 'hard') === 'hard' && freeTraffic({ ...DEFAULT_FREE_SETUP, traffic: 'easy' }, 'extreme') === 'easy');
  check('the menu choices cover every road, weather and traffic level', ROAD_CHOICES.length === ENVIRONMENTS.length + 1 && WEATHER_CHOICES.length === 7 && TRAFFIC_CHOICES.length === 5);
  let s = DEFAULT_FREE_SETUP;
  for (let i = 0; i < ROAD_CHOICES.length; i++) s = cycleSetup(s, 'road', 1);
  check('stepping through choices wraps round (both ways)', s.road === 'mixed' && cycleSetup(DEFAULT_FREE_SETUP, 'road', -1).road === ROAD_CHOICES[ROAD_CHOICES.length - 1]);
  check('a damaged setup falls back to defaults, value by value', JSON.stringify(parseFreeSetup({ road: 'moon', weather: 'storm', time: 7, traffic: 'hard' })) === JSON.stringify({ ...DEFAULT_FREE_SETUP, weather: 'storm', traffic: 'hard' }));
  const old = parseSettings(JSON.stringify({ ...DEFAULT_SETTINGS, freeSetup: undefined }));
  check('settings saved before this update load with the default setup', JSON.stringify(old.freeSetup) === JSON.stringify(DEFAULT_FREE_SETUP));
  const kept = parseSettings(JSON.stringify({ ...DEFAULT_SETTINGS, freeSetup: { road: 'night', weather: 'fog', time: 'sunset', traffic: 'extreme' } }));
  check('the last setup is remembered through a save', kept.freeSetup.road === 'night' && kept.freeSetup.weather === 'fog' && kept.freeSetup.time === 'sunset' && kept.freeSetup.traffic === 'extreme');
}

console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
