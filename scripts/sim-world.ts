// Headless checks of environments, scenery placement and zone transitions. Run: npm run sim:world
import { readFileSync } from 'node:fs';
import { ENVIRONMENTS, allSceneryTextures } from '../src/road/environments/Environments';
import { SceneryArt } from '../src/road/environments/EnvironmentTypes';
import { TRANSITION_SEGMENTS, applyPalettes, blendAt, buildWorld } from '../src/road/environments/WorldBuilder';
import { APPROACH_OFFSET_M, OVERPASS_ART, approachDrop, isOverpass } from '../src/road/Overpass';
import { OVERPASS_CLEAR_SEGMENTS, hidesOverpass, minLateral } from '../src/road/environments/SceneryPlacer';
import { COVER_EDGE, drawGrass, drawGrid, drawSandDetail, shadeColor } from '../src/road/GroundCover';
import { wetColor } from '../src/road/WetRoad';
import { DEFAULT_ROAD_CONFIG } from '../src/road/TestTrack';
import { Rng } from '../src/traffic/Rng';
import { DrivingModel } from '../src/systems/DrivingModel';
import { VEHICLES } from '../src/vehicles/VehicleRoster';
import { emptyInput } from '../src/controls/InputState';
import { roadEdges } from '../src/road/RoadLayout';
import { sceneryHit, solidHalfWidth, solidShare } from '../src/road/SceneryCollision';
import { TrackBuilder } from '../src/road/TrackBuilder';
import { randomRoad } from '../src/road/RandomRoad';
import { AREA_SEGMENTS, AREA_SLOTS, buildArea, buildEndless, endlessDifficulty, nextEnv, setArea } from '../src/road/environments/EndlessRoad';
import { DynamicWeather, WEATHER_KINDS, WeatherKind } from '../src/systems/DynamicWeather';
import { WiperMotor, wiped, wiperReaches } from '../src/UI/Wipers';
import { lerpWeather, weatherForTime } from '../src/road/WeatherRenderer';

let failures = 0;
const check = (name: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`);
  if (!ok) failures++;
};

// Same scale metadata the game loads at runtime.
const meta = JSON.parse(readFileSync('public/assets/scenery/scenery.json', 'utf8')) as { assets: Record<string, { w: number; h: number; pxPerMetre: number | null }> };
const art: Record<string, SceneryArt> = {};
for (const [k, a] of Object.entries(meta.assets)) if (a.pxPerMetre) art[k] = { w: a.w, h: a.h, pxPerMetre: a.pxPerMetre };
Object.assign(art, OVERPASS_ART);
const cfg = DEFAULT_ROAD_CONFIG;

console.log('--- assets referenced by environments exist ---');
{
  const missingMeta = allSceneryTextures().filter((k) => !art[k]);
  check('every scenery texture has scale metadata', missingMeta.length === 0, missingMeta.join(','));
  const missingFiles: string[] = [];
  for (const k of allSceneryTextures()) {
    const folder = k.startsWith('road_') || k.startsWith('sign_') ? 'roads' : 'scenery';
    try { readFileSync(`public/assets/${folder}/${k}.png`); } catch { missingFiles.push(k); }
  }
  check('every scenery texture file exists', missingFiles.length === 0, missingFiles.join(','));
  const bd: string[] = [];
  for (const e of ENVIRONMENTS) for (const l of e.backdrop.layers) {
    for (const t of l.key.includes('{t}') ? ['day', 'sunset', 'night', 'storm'] : ['']) {
      const key = l.key.replace('{t}', t);
      try { readFileSync(`public/assets/scenery/${key}.png`); } catch { bd.push(key); }
    }
  }
  check('every backdrop layer file exists', bd.length === 0, bd.join(','));
}

console.log('--- each environment on its own ---');
for (const env of ENVIRONMENTS) {
  const w = buildWorld(cfg, [env], art);
  const last = w.segments[w.segments.length - 1];
  const items = w.segments.reduce((n, s) => n + s.scenery.length, 0);
  check(`${env.name}: builds a road`, w.segments.length > 300, `(${w.segments.length} segments)`);
  check(`${env.name}: road ends at height 0 (chains cleanly)`, Math.abs(last.p2.world.y) < 1, `(y=${last.p2.world.y.toFixed(1)})`);
  check(`${env.name}: has scenery`, items > w.segments.length * 0.15, `(${items} objects, ${(items / w.segments.length).toFixed(2)} per segment)`);
  const onRoad = w.segments.flatMap((s) => s.scenery).filter((it) => !isOverpass(it.texture) && Math.abs(it.x) < 1.7); // overpasses span the road on purpose
  check(`${env.name}: nothing placed on the road`, onRoad.length === 0, `(${onRoad.length} too close)`);
  const wide = w.segments.flatMap((s) => s.scenery).filter((it) => !isOverpass(it.texture) && Math.abs(it.x) < minLateral(art[it.texture], it.scale, cfg) - 1e-6);
  check(`${env.name}: wide objects kept clear of the road`, wide.length === 0);
}

console.log('--- random roads ---');
{
  const shape = (w: ReturnType<typeof buildWorld>) => w.segments.slice(0, 1200).map((s) => `${s.curve.toFixed(1)}/${s.p2.world.y.toFixed(0)}`).join();
  for (const env of ENVIRONMENTS) {
    const seen = new Set<string>();
    let ok = true, steep = 0, high = 0, bend = 0, flip = 0, shortest = 1e9, build = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const t0 = performance.now();
      const w = buildWorld(cfg, [env], art, seed * 7919);
      build = Math.max(build, performance.now() - t0);
      seen.add(shape(w));
      shortest = Math.min(shortest, w.segments.length);
      const n = w.segments.length;
      w.segments.forEach((s, i) => {
        steep = Math.max(steep, Math.abs(s.p2.world.y - s.p1.world.y) / 200);
        high = Math.max(high, Math.abs(s.p2.world.y) / 200);
        bend = Math.max(bend, Math.abs(s.curve));
        flip = Math.max(flip, Math.abs(s.curve - w.segments[(i + 1) % n].curve));
        if (Math.abs(s.p2.world.y - w.segments[(i + 1) % n].p1.world.y) > 0.01) ok = false;
      });
    }
    check(`${env.name}: 30 drives give 30 different roads`, seen.size === 30, `(slowest build ${build.toFixed(0)} ms)`);
    check(`${env.name}: every one is sound (joined up, not too steep or sharp, longer than any race)`, ok && steep < 0.45 && high < 40 && bend <= 9 && flip < 1.5 && shortest * 200 > 6000 * 162, `(steepest ${steep.toFixed(2)}, highest ${high.toFixed(0)}, bend ${bend}, jump ${flip.toFixed(2)}, ${shortest} segments)`);
  }
}

console.log('--- scenery determinism and limits ---');
{
  const a = buildWorld(cfg, ENVIRONMENTS, art, 5);
  const b = buildWorld(cfg, ENVIRONMENTS, art, 5);
  const c = buildWorld(cfg, ENVIRONMENTS, art, 6);
  const sig = (w: typeof a) => w.segments.map((s) => s.scenery.map((i) => `${i.texture}@${i.x.toFixed(2)}`).join(',')).join('|');
  check('same seed gives identical scenery', sig(a) === sig(b));
  check('different seed gives different scenery', sig(a) !== sig(c));
  const maxPer = Math.max(...a.segments.map((s) => s.scenery.length));
  check('no segment is overcrowded', maxPer <= 8, `(max ${maxPer} per segment)`);
}

console.log('--- journey: zones and transitions ---');
{
  const w = buildWorld(cfg, ENVIRONMENTS, art);
  check('one zone per environment, contiguous', w.zones.length === ENVIRONMENTS.length && w.zones.every((z, i) => z.start === (i === 0 ? 0 : w.zones[i - 1].end)) && w.zones[w.zones.length - 1].end === w.segments.length);
  check('every segment knows its zone', w.segments.every((s, i) => i >= w.zones[s.zone].start && i < w.zones[s.zone].end));
  // Height continuity across the whole journey (no cliffs at boundaries).
  let maxJump = 0;
  for (let i = 1; i < w.segments.length; i++) maxJump = Math.max(maxJump, Math.abs(w.segments[i].p1.world.y - w.segments[i - 1].p2.world.y));
  check('road height is continuous across boundaries', maxJump < 1, `(max jump ${maxJump.toFixed(2)})`);

  const b1 = w.zones[1].start; // boundary between zone 0 and 1
  const before = blendAt(w, b1 - 1);
  const after = blendAt(w, b1);
  check('blend is ~50/50 at the boundary from both sides', Math.abs(before.t - 0.5) < 0.02 && Math.abs(after.t - 0.5) < 0.02 && before.neighbour === 1 && after.neighbour === 0, `(${before.t.toFixed(2)} / ${after.t.toFixed(2)})`);
  const mid = blendAt(w, Math.floor((w.zones[1].start + w.zones[1].end) / 2));
  check('no blending in the middle of a zone', mid.t === 0);
  const edge = blendAt(w, b1 + TRANSITION_SEGMENTS);
  check('blend fades to zero away from the boundary', edge.t === 0 && blendAt(w, b1 + Math.floor(TRANSITION_SEGMENTS / 2)).t > 0.1);

  applyPalettes(w, (e) => e.defaultTime);
  check('every segment gets a palette', w.segments.every((s) => !!s.palette));
  const distinct = new Set(w.segments.map((s) => s.palette)).size;
  check('palette objects are shared (not one per segment)', distinct < 200, `(${distinct} distinct)`);
  const pa = w.segments[b1 - 1].palette!.road[0], pb = w.segments[b1].palette!.road[0];
  check('colours at the boundary match across it (smooth)', Math.abs(((pa >> 16) & 255) - ((pb >> 16) & 255)) < 20);
  const mountainRoad = w.segments[w.zones[0].start + 100].palette!.road[0];
  const desertRoad = w.segments[w.zones[1].start + 150].palette!.road[0];
  check('different zones have different colours', mountainRoad !== desertRoad);

  // Scenery density fades near boundaries and recovers inside zones.
  const density = (from: number, to: number) => w.segments.slice(from, to).reduce((n, s) => n + s.scenery.length, 0) / (to - from);
  const nearBoundary = (density(b1 - 12, b1 + 12));
  const inside = density(w.zones[1].start + 150, w.zones[1].start + 250);
  check('scenery thins out at a boundary', nearBoundary < inside, `(${nearBoundary.toFixed(2)} at boundary vs ${inside.toFixed(2)} inside)`);

  // Night expressway keeps its own time unless overridden.
  const night = ENVIRONMENTS.find((e) => e.id === 'night')!;
  check('night levels (expressway, neon city) default to night, the rest to day', night.defaultTime === 'night' && ENVIRONMENTS.filter((e) => e.id !== 'night' && e.id !== 'neon').every((e) => e.defaultTime === 'day') && ENVIRONMENTS.find((e) => e.id === 'neon')!.defaultTime === 'night');
  applyPalettes(w, () => 'night');
  const dayRoad = mountainRoad;
  const nightRoad = w.segments[w.zones[0].start + 100].palette!.road[0];
  check('time of day override recolours the road', dayRoad !== nightRoad);
}

console.log('--- polish: bridges, one-sided barriers, weather ---');
{
  const w = buildWorld(cfg, ENVIRONMENTS, art);
  const bridges = w.segments.map((s, i) => ({ s, i })).filter(({ s }) => s.scenery.some((it) => it.texture === 'road_bridge'));
  // Street lights: matching pairs facing the road, and not packed in. The sea side of the coast has no land plants.
  const itemsOf = (id: string) => { const i = ENVIRONMENTS.findIndex((e) => e.id === id); const z = w.zones[i]; return { n: z.end - z.start, segs: w.segments.slice(z.start, z.end) }; };
  for (const [id, re] of [['neon', /^synth_pylon/], ['night', /^road_lamppost/]] as const) {
    const { n, segs } = itemsOf(id);
    const rows = segs.map((s) => s.scenery.filter((it) => re.test(it.texture))).filter((r) => r.length > 0);
    check(`${id}: street lights stand in pairs facing the road`, rows.length > 5 && rows.every((r) => r.length === 2 && r[0].texture === r[1].texture && r.every((it) => !!it.flip === it.x > 0)));
    check(`${id}: street lights are not packed in`, rows.length <= n / 20, `(${rows.length} pairs in ${n} segments)`);
  }
  const neonSpikes = itemsOf('neon').segs.flatMap((s) => s.scenery).filter((it) => it.texture === 'synth_crystals').length;
  check('neon: cone-like crystals are rare', neonSpikes <= itemsOf('neon').n / 30, `(${neonSpikes})`);
  check('coast: no land plants or umbrellas in the sea', itemsOf('coastal').segs.flatMap((s) => s.scenery).every((it) => it.x > 0 || !/dune|umbrella|palm|cliff/.test(it.texture)));
  check('every overpass has a bank and a joining road on both sides, meeting the bridge', bridges.every(({ s }) => ['overpass_bank', 'overpass_road'].every((k) => {
    const parts = s.scenery.filter((it) => it.texture === k);
    const inner = parts.map((it) => (Math.abs(it.x) * cfg.roadWidth) / 381 - art[k].w / art[k].pxPerMetre / 2);
    return parts.length === 2 && parts[0].x === -parts[1].x && parts.every((it) => !!it.flip === it.x < 0) && inner.every((m) => Math.abs(m - art.road_bridge.w / art.road_bridge.pxPerMetre / 2) < 0.3);
  })));
  check('nothing tall hides an overpass from the road', bridges.every(({ i }) => w.segments.slice(Math.max(0, i - OVERPASS_CLEAR_SEGMENTS), i + 1).every((s) => s.scenery.every((it) => !hidesOverpass(it, art)))));
  check('the joining road starts level and runs down to the ground', approachDrop(0) === 0 && approachDrop(767) >= 110 && APPROACH_OFFSET_M > 30);
  // Ground cover: grass levels get blades, and none of it is drawn on the road.
  const coverOf = (id: string) => new Set(w.segments.filter((s) => w.zones[s.zone].env.id === id).map((s) => s.cover));
  check('every level has its own ground: grass, desert, beach or neon grid', ['mountain', 'forest', 'country', 'night'].every((id) => [...coverOf(id)].join() === 'grass') && [...coverOf('desert')].join() === 'desert' && [...coverOf('coastal')].join() === 'beach' && [...coverOf('neon')].join() === 'grid');
  {
    let tris = 0, onRoad = 0;
    const g = { fillStyle: () => g, fillTriangle: (x1: number, _y1: number, x2: number) => { tris++; if (Math.abs((x1 + x2) / 2 - 480) < 60 * COVER_EDGE * 0.98) onRoad++; return g; } };
    const pt = (y: number, sw: number) => ({ screen: { x: 480, y, w: sw, scale: 0 } });
    for (let i = 0; i < 64; i++) drawGrass(g as never, { index: i, band: 0, fog: 0, cover: 'grass', p1: pt(250, 62), p2: pt(248, 60) } as never, ENVIRONMENTS[0].palette, 30, 1, 960, 310);
    check('blades are drawn beside the road, never on it', tris > 500 && onRoad === 0, `(${tris} triangles, ${onRoad} on the road)`);
    for (const id of ['desert', 'coastal', 'neon']) {
      const env = ENVIRONMENTS.find((e) => e.id === id)!;
      let shapes = 0, over = 0;
      const inside = (x: number) => Math.abs(x - 480) < 60 * COVER_EDGE * 0.93;
      const fg = {
        fillStyle: () => fg,
        fillRect: (x: number, _y: number, wd: number) => { shapes++; if (inside(x + wd / 2) && wd < 400) over++; return fg; },
        fillTriangle: (a: number, _b: number, c: number, _d: number, e: number) => { shapes++; if (inside((a + c + e) / 3)) over++; return fg; },
      };
      for (let i = 0; i < 64; i++) {
        const seg = { index: i, band: 0, fog: 0, cover: env.cover, p1: pt(250, 62), p2: pt(248, 60) } as never;
        drawSandDetail(fg as never, seg, env.palette, 30, 1, 960, 310);
        drawGrid(fg as never, seg, env.palette, 30, 1, 960);
      }
      check(`${id}: ground detail is drawn, all of it off the road`, shapes > 300 && over === 0, `(${shapes} shapes, ${over} on the road)`);
    }
    const lum = (c: number) => ((c >> 16) & 255) + ((c >> 8) & 255) + (c & 255);
    check('a wet road is darker near you and shinier far away; a dry one is unchanged', lum(wetColor(0x5a5d66, 0xd0e0f0, 1, 0)) < lum(0x5a5d66) && lum(wetColor(0x5a5d66, 0xd0e0f0, 1, 90)) > lum(wetColor(0x5a5d66, 0xd0e0f0, 1, 0)) && wetColor(0x5a5d66, 0xd0e0f0, 0, 50) === 0x5a5d66);
    check('shading never overflows a colour channel', shadeColor(0xf0f0f0, 1.5) === 0xffffff && shadeColor(0x808080, 0.5) === 0x404040);
  }
  check('overpasses exist', bridges.length >= 5, `(${bridges.length})`);
  check('overpasses stand on the centre line', bridges.every(({ s }) => s.scenery.filter((it) => it.texture === 'road_bridge').every((it) => it.x === 0)));
  const envsWithBridges = new Set(bridges.map(({ s }) => w.zones[s.zone].env.id));
  check('overpasses only in mountain, forest, countryside, night and neon', [...envsWithBridges].every((id) => ['mountain', 'forest', 'country', 'night', 'neon'].includes(id)) && envsWithBridges.size >= 3, [...envsWithBridges].join(','));

  const coastal = w.zones.find((z) => z.env.id === 'coastal')!;
  const coastSegs = w.segments.slice(coastal.start, coastal.end);
  check('coastal barriers are sea side (left) only', coastSegs.every((s) => s.barrierSide === -1));
  const other = w.segments.filter((s) => w.zones[s.zone].env.id !== 'coastal');
  check('other environments keep barriers on both sides', other.every((s) => s.barrierSide === 0));

  const storm = weatherForTime('storm'), day = weatherForTime('day');
  check('storms bring rain and fog, other times none', storm.rain === 1 && storm.fog > 0 && day.rain === 0 && day.fog === 0);
  const mid = lerpWeather(day, storm, 0.5);
  check('weather blends across a boundary', Math.abs(mid.rain - 0.5) < 1e-9);
}

console.log('--- dynamic weather and wipers ---');
{
  const DT = 1 / 60;
  let wet = 0, total = 0, jump = 0, sunny = 0, changes = 0, drives = 0, twice = 0;
  const seen = new Set<WeatherKind>();
  for (let seed = 1; seed <= 40; seed++) {
    const rng = new Rng(seed);
    const w = new DynamicWeather('forest', () => rng.next());
    let kind = w.kind, rain = w.rain, gloom = w.gloom, changed = false, spells = rain > 0.05 ? 1 : 0, raining = rain > 0.05;
    for (let t = 0; t < 180; t += DT) {
      w.update(DT, 'forest');
      seen.add(w.kind);
      if (w.kind !== kind) { changes++; changed = true; kind = w.kind; }
      jump = Math.max(jump, Math.abs(w.rain - rain), Math.abs(w.gloom - gloom));
      rain = w.rain; gloom = w.gloom;
      total++;
      if (rain > 0.05) wet++;
      if (rain > 0.05 && !raining) spells++;
      raining = rain > 0.05;
      if (rain > 0.05 && gloom < 0.25) sunny++;
    }
    if (changed) drives++;
    if (spells > 1) twice++;
  }
  check('every kind of weather turns up', seen.size === Object.keys(WEATHER_KINDS).length, `(${[...seen].join(', ')})`);
  check('most drives stay clear; some get weather', drives >= 6 && drives <= 22, `(${drives} of 40 drives have weather)`);
  check('it never rains twice in one drive', twice === 0, `(${twice} drives)`);
  check('it rains some of the time, not most of it', wet / total > 0.03 && wet / total < 0.3, `(${Math.round((wet / total) * 100)}% wet in the forest)`);
  check('weather ramps instead of jumping', jump < 0.005, `(largest step ${jump.toFixed(4)})`);
  check('it never rains from a clear sky', sunny === 0);
  const wetIn = (id: string) => { let n = 0; for (let s = 1; s <= 60; s++) { const r = new Rng(s); const w = new DynamicWeather(id, () => r.next()); for (let t = 0; t < 180; t += 0.1) { w.update(0.1, id); if (w.rain > 0.05) n++; } } return n; };
  check('the desert is drier than the forest', wetIn('desert') < wetIn('forest'));

  const sweeps = (rain: number, drops: number) => { const m = new WiperMotor(); let n = 0; for (let t = 0; t < 20; t += DT) if (m.update(DT, rain, drops)) n++; return n; };
  check('wipers stay parked when dry', sweeps(0, 0) === 0);
  check('wipers run by themselves, faster in heavier rain', sweeps(0.3, 20) > 3 && sweeps(0.65, 20) > sweeps(0.3, 20) && sweeps(1, 20) > sweeps(0.65, 20), `(in 20 s: drizzle ${sweeps(0.3, 20)}, rain ${sweeps(0.65, 20)}, storm ${sweeps(1, 20)})`);
  const m = new WiperMotor();
  for (let t = 0; t < 1.5; t += DT) m.update(DT, 1, 20);
  for (let t = 0; t < 3; t += DT) m.update(DT, 0, 0);
  check('wipers finish the sweep and park when the rain stops', !m.running && m.position === 0);
  let missed = 0;
  for (let x = 20; x < 940; x += 20) for (let y = 40; y < 300; y += 20) if (wiperReaches(x, y) && !Array.from({ length: 40 }, (_, i) => wiped(x, y, i / 40, (i + 1) / 40)).some(Boolean)) missed++;
  check('a sweep clears everything in reach, including the road ahead', missed === 0 && wiperReaches(480, 250));
}

console.log('--- curve signs ---');
{
  // Every curve warning sign must point the way the road actually bends (the art points right; left bends mirror it).
  let signs = 0, wrong = 0;
  for (const env of ENVIRONMENTS) {
    if (!env.signs) continue;
    for (let seed = 1; seed <= 6; seed++) {
      const w = buildWorld(cfg, [env], art, seed * 131);
      const n = w.segments.length;
      w.segments.forEach((seg, i) => {
        for (const it of seg.scenery) {
          if (it.texture !== env.signs!.curve) continue;
          signs++;
          const bend = w.segments[(i + 22) % n].curve;
          if (!!it.flip !== bend < 0) wrong++;
        }
      });
    }
  }
  check('curve signs point the way the road bends', signs > 50 && wrong === 0, `${signs} signs, ${wrong} wrong`);
}

console.log('--- endless free-drive road ---');
{
  // Every area is exactly the same length and starts and ends level, so any area can follow any other.
  let wrongLength = 0, notLevel = 0, overshoot = 0, worst = 0;
  for (const env of ENVIRONMENTS) {
    for (let seed = 1; seed <= 12; seed++) {
      const raw = new TrackBuilder(cfg);
      randomRoad(raw, env.road, new Rng(seed * 31), AREA_SEGMENTS - 700);
      if (raw.segments.length > AREA_SEGMENTS) overshoot++;
      const t0 = performance.now();
      const area = buildArea(cfg, env, art, seed * 31);
      worst = Math.max(worst, performance.now() - t0);
      if (area.length !== AREA_SEGMENTS) wrongLength++;
      if (area[0].p1.world.y !== 0 || area[area.length - 1].p2.world.y !== 0) notLevel++;
    }
  }
  check('endless: every area is exactly one area long', wrongLength === 0 && overshoot === 0, `${wrongLength} wrong, ${overshoot} too long before padding`);
  check('endless: every area starts and ends level', notLevel === 0);
  check('endless: building an area is quick (no long stutter)', worst < 120, `${worst.toFixed(0)} ms worst`);

  // Swapping areas: the road stays continuous (heights join, numbering and distances line up).
  const pool = ENVIRONMENTS.slice(0, 4);
  const w = buildEndless(cfg, pool, art, 5);
  setArea(w, cfg, 1, pool[3], buildArea(cfg, pool[3], art, 99));
  let joins = true;
  for (let i = 0; i < w.segments.length; i++) {
    const s = w.segments[i], next = w.segments[(i + 1) % w.segments.length];
    if (s.index !== i || s.p1.world.z !== i * cfg.segmentLength || Math.abs(s.p2.world.y - next.p1.world.y) > 1e-6) { joins = false; break; }
  }
  check('endless: a rebuilt area joins the road seamlessly', joins && w.zones[1].env === pool[3] && w.trackLength === AREA_SEGMENTS * AREA_SLOTS * cfg.segmentLength);
  check('endless: blending works across rebuilt areas', blendAt(w, AREA_SEGMENTS + 5).neighbour === 0 && blendAt(w, 2 * AREA_SEGMENTS - 3).neighbour === 2);

  const seen = new Set<string>();
  let env = pool[0], repeats = 0;
  for (let i = 0; i < 200; i++) { const n = nextEnv(pool, env); if (n.id === env.id) repeats++; seen.add(n.id); env = n; }
  check('endless: the next area is never the same as this one, and all areas come up', repeats === 0 && seen.size === pool.length);
  const d = [0, 1, 3, 6, 20].map(endlessDifficulty);
  check('endless: it gets harder the farther you go', d[0].traffic === 'easy' && d[4].traffic === 'extreme' && d[0].police === 1 && d[4].police === 4 && d.every((x, i) => i === 0 || x.police >= d[i - 1].police));
}

console.log('--- crashing into roadside things ---');
{
  const shoulder = roadEdges(cfg.lanes).shoulder;
  let solidKinds = new Set<string>(), softKinds = new Set<string>(), intoShoulder: string[] = [], tooWide: string[] = [];
  for (const env of ENVIRONMENTS) {
    const w = buildWorld(cfg, [env], art, 11);
    for (const seg of w.segments) for (const it of seg.scenery) {
      const half = solidHalfWidth(it, art, cfg);
      (half > 0 ? solidKinds : softKinds).add(it.texture);
      if (half > 0 && Math.abs(it.x) - half < shoulder && !intoShoulder.includes(it.texture)) intoShoulder.push(it.texture);
      if (half > 0 && solidShare(it.texture) < 0.3 && half * 2 * (cfg.roadWidth / 381) > 2.5 && !tooWide.includes(it.texture)) tooWide.push(it.texture);
    }
  }
  check('scenery: trees, rocks, poles and buildings are solid', ['scenery_pine_tree', 'scenery_rock_large', 'country_telephone_pole', 'desert_rock'].every((k) => solidKinds.has(k)), `${solidKinds.size} solid kinds`);
  check('scenery: grass, flowers and crops are soft (drive through)', ['scenery_grass_tuft', 'scenery_wildflowers', 'country_wheat'].every((k) => softKinds.has(k) && !solidKinds.has(k)));
  check('scenery: nothing solid pokes onto the shoulder', intoShoulder.length === 0, intoShoulder.join(', '));
  check('scenery: poles and trunks are thin (under 2.5 m)', tooWide.length === 0, tooWide.join(', '));

  // A rock beside the road: driving into it hits, and the push leaves the car clear of it.
  const segs = buildWorld(cfg, [ENVIRONMENTS[0]], art, 3).segments.slice(0, 20);
  for (const s of segs) s.scenery = [];
  const rock = { texture: 'scenery_rock_large', x: 2.4, scale: 1 };
  segs[5].scenery.push(rock);
  const half = solidHalfWidth(rock, art, cfg);
  const hit = sceneryHit(segs, 4, 2.4 - half, art, cfg);
  check('scenery: driving into a rock is a crash', !!hit && hit.item === rock && hit.side === -1);
  check('scenery: the crash pushes the car clear, back toward the road', !!hit && hit.pushX < 2.4 - half && !sceneryHit(segs, 4, hit.pushX, art, cfg));
  // Dead center into a tree near the edge: shoved toward the road, never out past the edge (that would pin you).
  const tree = { texture: 'forest_deciduous_tree', x: 2.84, scale: 1.3 };
  segs[5].scenery = [tree];
  const head = sceneryHit(segs, 4, 2.84, art, cfg);
  check('scenery: hitting a tree dead center pushes you toward the road', !!head && head.side === -1 && Math.abs(head.pushX) < 3);
  // Driving on with the gas down after a crash: the car always gets past (never pinned against it).
  {
    const m = new DrivingModel(VEHICLES[0], roadEdges(cfg.lanes), segs.length * cfg.segmentLength);
    m.state.playerX = 2.84; m.state.speedKph = 40;
    let pos = 0, crashes = 0, cool = 0;
    for (let tt = 0; tt < 10 && pos < 12 * cfg.segmentLength; tt += 1 / 60) {
      const st = m.update(1 / 60, { ...emptyInput(), throttle: 1 }, { curve: 0, barrier: false });
      pos = st.position;
      const h = sceneryHit(segs, Math.floor(pos / cfg.segmentLength), st.playerX, art, cfg);
      if (h) { m.applySceneryHit(h.pushX, h.side, cool <= 0); if (cool <= 0) crashes++; cool = 0.6; }
      cool -= 1 / 60;
    }
    check('scenery: after a crash you can drive on past it', pos >= 12 * cfg.segmentLength && crashes === 1, `${crashes} crash(es), got ${(pos / cfg.segmentLength).toFixed(0)} segments`);
  }
  check('scenery: on the road nothing is hit', !sceneryHit(segs, 4, 0.9, art, cfg) && !sceneryHit(segs, 4, -2.4, art, cfg));
  check('scenery: a rock behind you is not hit', !sceneryHit(segs, 6, 2.4, art, cfg));
}

console.log(failures === 0 ? '\nALL WORLD CHECKS PASSED' : `\n${failures} WORLD CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
