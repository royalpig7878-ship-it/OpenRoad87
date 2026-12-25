// Headless checks of the cockpit look (Milestone 4): the choices cycle and wrap, the look is saved and old
// saves load with the stock look, broken saves fall back safely, and the charm's swing is steady and bounded.
import {
  CHARM_CHOICES, NEEDLE_CHOICES, NEEDLE_RGB, STYLE_ROWS, SWING_MAX_DEG, Swing, TOY_CHOICES,
  cycleStyle, defaultStyle, leanFor, parseStyle, stepSwing, styleLabel,
} from '../src/vehicles/CockpitStyle';
import { createProfile, deserializeProfile, serializeProfile } from '../src/economy/Profile';

let failures = 0;
const check = (name: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`);
  if (!ok) failures++;
};

// ------------------------------------------------------------------ choices
{
  const d = defaultStyle();
  check('the stock look: red needles, no charm, no toy', d.needle === 'stock' && d.charm === 'none' && d.toy === 'none');
  check('3 rows: needles, charm, toy', STYLE_ROWS.map((r) => r.key).join() === 'needle,charm,toy');
  check('5 needle colours, 3 charms and 3 toys (plus none)', NEEDLE_CHOICES.length === 5 && CHARM_CHOICES.length === 4 && TOY_CHOICES.length === 4);
  let s = d;
  const seen: string[] = [];
  for (let i = 0; i < NEEDLE_CHOICES.length; i++) {
    seen.push(s.needle);
    s = cycleStyle(s, 'needle', 1);
  }
  check('stepping forward visits every needle colour once and wraps', new Set(seen).size === 5 && s.needle === 'stock');
  check('stepping back from the first wraps to the last', cycleStyle(d, 'toy', -1).toy === 'cactus');
  const t = cycleStyle(d, 'charm', 1);
  check('changing one row leaves the others alone', t.charm === 'dice' && t.needle === 'stock' && t.toy === 'none');
  check('changing returns a new look (the old one is untouched)', d.charm === 'none');
  check('every choice has a readable name', [...NEEDLE_CHOICES.map((n) => styleLabel({ ...d, needle: n }, 'needle')), ...CHARM_CHOICES.map((c) => styleLabel({ ...d, charm: c }, 'charm')), ...TOY_CHOICES.map((c) => styleLabel({ ...d, toy: c }, 'toy'))].every((l) => /^[A-Z -]+$/.test(l)));
  check('only the stock needle keeps the car\'s own colour', NEEDLE_CHOICES.filter((n) => NEEDLE_RGB[n] === null).join() === 'stock');
}

// ------------------------------------------------------------------ saving
{
  const p = createProfile();
  check('a new profile has the stock look', JSON.stringify(p.cockpit) === JSON.stringify(defaultStyle()));
  p.cockpit = { needle: 'ice', charm: 'pine', toy: 'hula' };
  const back = deserializeProfile(serializeProfile(p));
  check('the look survives a save and reload', back.cockpit.needle === 'ice' && back.cockpit.charm === 'pine' && back.cockpit.toy === 'hula');
  const old = deserializeProfile(JSON.stringify({ money: 1234 }));
  check('a save from before Milestone 4 loads with the stock look', JSON.stringify(old.cockpit) === JSON.stringify(defaultStyle()) && old.money === 1234);
  check('unknown values fall back to stock, good ones are kept', JSON.stringify(parseStyle({ needle: 'purple', charm: 'dice', toy: 42 })) === JSON.stringify({ needle: 'stock', charm: 'dice', toy: 'none' }));
  check('a broken entry falls back to the stock look', JSON.stringify(parseStyle('junk')) === JSON.stringify(defaultStyle()) && JSON.stringify(parseStyle(null)) === JSON.stringify(defaultStyle()));
  check('the look adds only a few bytes to the save', JSON.stringify(p.cockpit).length < 60);
}

// ------------------------------------------------------------------ swinging
{
  check('no lean when driving straight', leanFor(0, 150) === 0);
  check('no lean when stopped, even with the wheel turned', leanFor(1, 0) === 0);
  check('turning right swings the charm one way, left the other', leanFor(0.5, 100) > 0 && leanFor(-0.5, 100) < 0);
  check('more speed leans it more (up to a cap)', leanFor(0.5, 100) > leanFor(0.5, 40) && leanFor(1, 300) === leanFor(1, 120));

  const sw: Swing = { angle: 0, vel: 0 };
  let peak = 0;
  for (let i = 0; i < 120; i++) {
    stepSwing(sw, 20, 1 / 60);
    peak = Math.max(peak, sw.angle);
  }
  check('a steady turn swings it out past the lean, then it settles', peak > 20 && Math.abs(sw.angle - 20) < 3, `peak ${peak.toFixed(1)}°, after 2 s ${sw.angle.toFixed(1)}°`);
  for (let i = 0; i < 360; i++) stepSwing(sw, 0, 1 / 60);
  check('back on the straight it comes to rest', Math.abs(sw.angle) < 0.5 && Math.abs(sw.vel) < 1, `${sw.angle.toFixed(2)}°`);

  const wild: Swing = { angle: 0, vel: 0 };
  let max = 0;
  for (let i = 0; i < 600; i++) {
    stepSwing(wild, i % 20 < 10 ? 28 : -28, 1 / 60);
    max = Math.max(max, Math.abs(wild.angle));
  }
  check(`hard slaloms never swing it past ${SWING_MAX_DEG}°`, max <= SWING_MAX_DEG, `max ${max.toFixed(1)}°`);

  const slow: Swing = { angle: 0, vel: 0 };
  const fast: Swing = { angle: 0, vel: 0 };
  for (let i = 0; i < 4; i++) stepSwing(slow, 15, 0.5);
  for (let i = 0; i < 120; i++) stepSwing(fast, 15, 1 / 60);
  check('a long frame (a hitch) cannot blow it up', Number.isFinite(slow.angle) && Math.abs(slow.angle) <= SWING_MAX_DEG && Math.abs(slow.angle - fast.angle) < 8, `${slow.angle.toFixed(1)}° vs ${fast.angle.toFixed(1)}°`);

  const t0 = performance.now();
  const s: Swing = { angle: 0, vel: 0 };
  for (let i = 0; i < 100000; i++) stepSwing(s, Math.sin(i / 50) * 20, 1 / 60);
  const us = ((performance.now() - t0) / 100000) * 1000 * 3;
  check('cost per frame (three swings) is tiny', us < 20, `${us.toFixed(2)} µs`);
}

console.log(failures === 0 ? '\nALL COCKPIT CHECKS PASSED' : `\n${failures} COCKPIT CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
