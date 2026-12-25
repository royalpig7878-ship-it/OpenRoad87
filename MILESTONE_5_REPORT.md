# OPEN ROAD '87: Milestone 5 report (Optional driving enhancements)

Date: 2026-12-24. Covers spec section 8 (driving assists and carefully selected mechanics). This is the last
milestone in the plan.

## 1. What was looked at first (as the spec asks)

The spec lists possible additions: ABS, traction control, steering help, tyre wear, tyre choice, and more
suspension and engine tuning. It also says not to add every feature just because it is possible. What the
driving model showed:

- **ABS and traction control: not added.** The car never locks its wheels when braking or spins them
  when accelerating, so these assists would have nothing to do. Adding lock-ups and wheelspin just so an
  assist could remove them would make the default car harder, which breaks the spec's rule to keep the
  default driving the same.
- **What really catches players out:**
  - **Bends taken too fast:** the car runs wide when a bend needs more steering than the wheel gives at
    that speed.
  - **Drifting off the edge:** in long bends, the car slowly slides out off the road.
  - These are what the two new assists help with.
- **Tyre choice: added.** It is a real choice, tied to the weather that already exists, and it is visible,
  free and never needs maintenance.
- **Tyre wear: not added.** It would be the repetitive maintenance the spec warns against.
- **More suspension and engine tuning: not added.** The seven upgrades and the setup plans from
  Milestone 4 already cover this.

## 2. What was implemented

**Settings > DRIVING AND ASSISTS,** a new page that holds:
- the transmission choice
- the two assists
- the ghost car switch

The selected row's plain explanation shows under the list. **Both assists are off by default.**

| Assist | What it does |
|---|---|
| Steering assist: OFF, LIGHT, STRONG | Adds part of the steering a bend needs (light 35%, strong 65%). Near the road edge it stops a drift outward. Steering onto the shoulder on purpose (for a stop) is never blocked. It does not drive for you |
| Stability assist: OFF, ON | When a bend asks for most of the steering the car has at that speed, it lifts off the gas, then brakes gently (at most 60%) until the car can hold the bend. Your own braking always wins. It never touches the gas on a straight |

A small green **ASSIST** lamp under the gear display lights while either one helps.

**Tyres**, in the workshop: press T or tap the tyre line. They are free, can be changed any time, and are
kept per car.

| Tyres | Dry | Wet | Stopping from 62 mph, Vortex GT (dry / storm) |
|---|---|---|---|
| All-season (stock) | As before | As before | 123 ft / 143 ft |
| Sport | 6% more grip and braking | Rain costs 60% more grip | 117 ft / 152 ft |
| Wet weather | 4% less | Rain costs about a third as much | 127 ft / 134 ft |

No tyre is best in every weather.

## 3. Files changed

**New:**
- `src/systems/Assists.ts`: the assist settings, the tyre table and its grip formula.
- `scripts/sim-assists.ts`: 26 checks.

**Changed:**
- `src/systems/DrivingModel.ts`: the two assists, the tyres, and the "assisting" signal.
- `src/save/Settings.ts`: `steerAssist` and `stabilityAssist`.
- `src/scenes/SettingsScene.ts`: the DRIVING AND ASSISTS page and the explanations. The main settings
  page is one row shorter.
- `src/UI/CockpitView.ts`: the ASSIST lamp.
- `src/scenes/GarageScene.ts`: the tyre line and the T key.
- `src/scenes/RoadTestScene.ts`: gives the car your assists and its tyres.
- `src/economy/Profile.ts`: tyres per car in the save.
- `package.json`: `sim:assists`, included in `test:sim`.
- **Docs:**
  - `GAME_FULL_REFERENCE.md`: sections 4, 16, 17
  - `GAME_DESCRIPTION.md`
  - `OPEN_ROAD_87_AUDIT.md`: row 8
  - `notes/BUG_LOG.md`: row 152

## 4. Systems reused

- **Driving model:** its existing measures of how hard a bend turns and how much steering the car can give.
  The assists act on those; there is no second physics.
- **Weather:** the wetness the model already uses. Tyres only change how much it costs.
- **Settings:** the existing sub-page pattern (like KEY BINDINGS) and the save.
- **Workshop:** the strip pattern from Milestone 4's setup plans.

## 5. New tests

`sim-assists` has 26 checks, all driving the real car physics:

- **Defaults:**
  - off by default
  - stock tyres give exactly the old numbers in every weather
  - with assists off, nothing ever assists
- **Steering assist:**
  - hands off in a bend you stay on the road longer: 1.1 s with none, 1.4 s light, 3.5 s strong (strong
    still runs out eventually)
  - a driver needs much less steering through a bend (0.86 down to 0.30)
  - drifting out of a gentle bend takes 3.0 s instead of 1.9 s
  - pulling onto the shoulder on purpose still works
  - lane changes are just as quick
- **Stability assist:**
  - flat out into a bend just too fast for the car: 3.2 s off the road with none, never off with it
  - in tighter bends you leave the road later, never sooner
  - in a bend the car can take flat out, it never touches the gas
  - no change at all to 0-60 or top speed
  - the lamp is told when it helps
- **Tyres:**
  - sport stops shortest in the dry; wet-weather stops shortest in a storm
  - no tyre is best everywhere; the differences stay under 12%
  - wet-weather tyres hold a wet bend at least as well as stock
- **Save:** tyres and settings save and load; old saves get stock tyres and assists off.
- **Performance:** cost per frame.

The existing **79 driving checks still all pass**, which confirms the default car is unchanged.

## 6. Test results

- `npx tsc --noEmit`: clean.
- `npm run test:sim`: exit 0, **1,169 PASS, 0 FAIL** (was 1,142 before Milestone 5).
- `npm run assets:verify`: all assets OK.
- `npm run build:pages`: built.

**Checked in the browser:**
- the DRIVING AND ASSISTS page and its explanations
- the tyre line in the workshop (fitting wet-weather tyres)
- a drive with both assists on and wet-weather tyres: the car got all three, the green ASSIST lamp lit in a
  bend, and the car took the bend at 104 mph with nobody steering and stayed in its lane

Your save was backed up first and restored afterwards ($2,500, assists off, stock tyres).

**Found and fixed in testing:**
- **A part of stability assist that could never act:** it was meant to stop hard steering at speed from
  scrubbing the tyres. The game already softens steering at speed enough that this cannot happen, so that
  part was removed.
- **Stability assist was too weak at first:** it only eased the gas, which barely slows a car at 125 mph.
  It now lifts off fully and brakes gently when needed.
- **The tyre line ran off its box:** the descriptions were shortened.

## 7. Known bugs and limits

- **No ABS or traction control,** for the reason in section 1.
- **Bends far too fast for the car** (for example 125 mph into the tightest bends) are still lost with
  stability assist. It only buys a little time there. Braking yourself is still needed.
- **The assists work in every mode,** including career, arcade, the driving school and high scores. They
  are a choice, and nothing is marked or scored differently.
- **The garage's STOPS IN figure is for the car,** not the tyres. Tyre effects are described on the tyre line.

## 8. Save compatibility

- Two new settings (`steerAssist`, `stabilityAssist`) and an optional `tire` on each car. Stock tyres are
  not written, so most saves do not change at all.
- Older saves load with assists off and stock tyres. Unknown values fall back to off and stock.

## 9. Performance impact

- The assists add about 0.3 microseconds per car update.
- The ASSIST lamp is one small text.

## 10. Recommended next step

This finishes every milestone in the plan (0 to 5).

- **Commit and push.** Milestones 1 to 5 are all uncommitted.
- **Then play it for a while yourself.** Every feature passed its tests, but how it feels to play is
  something only you can judge. Note anything that feels off, and it can be tuned.
- **Possible later ideas from the spec,** which would each need your decision first: the police
  wanted-level display (spec section 7), economy and reward balance (section 9), and exterior paint if a
  replay camera is ever added.
