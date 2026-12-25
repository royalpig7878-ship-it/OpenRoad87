# OPEN ROAD '87: Milestone 4 report (Customization and replayability)

Date: 2026-12-24. Covers spec sections 6.1 (cosmetics), 6.2 (presets) and 6.3 (ghost racing). All three are
done. Cosmetics are limited to the cockpit, by decision.

## 1. What was implemented

### 6.1 Cockpit customization (limited, by decision)

Exterior paint is skipped. Your own car is only ever seen from inside, so paint would almost never show.
Revisit it if an outside camera or a replay mode is added.

A **COCKPIT** tab in the garage shows a live preview of your car's dash, with three free choices. The look is
the same in every car.

| Row | Choices |
|---|---|
| Gauge needles | Stock (the car's own red), amber, green, ice blue, white. The wheel's marker dot matches |
| Mirror charm | None, fuzzy dice, pine air freshener, lucky horseshoe |
| Dash toy | None, bobble-head dog, hula dancer, little cactus |

- The charm swings out of turns (about 28 degrees in a hard turn at speed, never past 40) and settles on the
  straight.
- The dog's head nods when you speed up or brake. The hula skirt sways. The cactus wobbles.
- All the art is drawn in code. There are no new image files.

### 6.2 Setup presets

Upgrades in this game are permanent purchases. As the spec asks, presets do not make them swappable. Instead
each preset is a **plan** to follow, so nothing can be refunded, copied or skipped.

| Plan | Aims for (engine, transmission, tires, brakes, suspension, tank, handling) | For |
|---|---|---|
| Street setup | 2, 1, 2, 2, 1, 1, 2 | All-round |
| Highway setup | 3, 3, 1, 1, 1, 3, 0 | Top speed and range |
| Handling setup | 1, 1, 3, 3, 2, 0, 3 | Traffic and curves |
| Police escape setup | 3, 2, 2, 1, 3, 1, 2 | Pickup and toughness |
| My setup | The levels you saved from one of your cars | Copying a setup you like to another car |

- **In the workshop:**
  - P (or tap the strip) picks a car's plan.
  - The strip under the stats shows levels done (for example 5/12), the cost to finish and the next upgrade.
  - The next upgrade's row gets a star, and levels the plan still wants have yellow edges.
- **N buys the next upgrade** through the normal shop, at the normal price, with the normal "not enough
  money" check.
- **M saves the car's levels as MY SETUP.**
- **Career job screens** show which plan suits the job ("SUITS: HIGHWAY SETUP").

### 6.3 Ghost racing

- **Which races:** the arcade Time Trial, Checkpoint Rush and Long Haul, plus 21 career jobs of those kinds.
  Rival races, the championship and daily jobs are left out: they already have opponents, or change every day.
- **What the ghost is:** your best run on that challenge and road. For time trials that is the fastest
  finish; for the others, the furthest distance.
- **On the road:** it is a see-through pale-blue car with "GHOST 30.5 S" (or miles) above it.
  - It is placed by how far your best run had got at that same second, so the gap you see is the real
    difference.
  - It has no collision. You can drive through it, and traffic and police do not see it.
- **At the finish** of a time trial: "1.4 S FASTER THAN YOUR GHOST" or "GHOST WINS BY 0.8 S". A better run
  replaces the ghost, and the results screen says NEW GHOST SAVED.
- **Settings:** a new GHOST CAR on/off row. Off still records your best.

## 2. Files changed

**New:**
- `src/vehicles/CockpitStyle.ts`: cockpit choices and the swing spring.
- `src/UI/CockpitTrinkets.ts`: charm and toy art, needle recolouring.
- `src/economy/Presets.ts`: the plans, next upgrade, progress, cost to finish, job suggestions.
- `src/systems/Ghost.ts`: recording, playback, the better-run rule, safe storage.
- `src/save/ghostStore.ts`: the game's ghost storage.
- `scripts/sim-cockpit.ts` (24 checks) and `scripts/sim-setups.ts` (55 checks).

**Changed:**
- `src/UI/CockpitView.ts`: uses the cockpit look.
- `src/scenes/GarageScene.ts`: the COCKPIT tab, the plan strip, stars, keys P, N and M.
- `src/scenes/RoadTestScene.ts`: passes the look to the cockpit; records, draws, compares and saves ghosts.
- `src/scenes/CareerScene.ts`: the SUITS line.
- `src/scenes/SettingsScene.ts`: the GHOST CAR row; reset progress also clears ghosts.
- `src/save/Settings.ts`: the `ghosts` setting.
- `src/economy/Profile.ts`: `cockpit` and `setups` in the save.
- `src/traffic/TrafficRenderer.ts`: an opacity setting, used for the see-through ghost.
- `package.json`: `sim:cockpit` and `sim:setups`, both in `test:sim`.
- **Docs:**
  - `GAME_FULL_REFERENCE.md`: sections 5, 13, 14, 16, 17
  - `GAME_DESCRIPTION.md`
  - `OPEN_ROAD_87_AUDIT.md`: rows 6.1 to 6.3
  - `notes/BUG_LOG.md`: rows 150 and 151

## 3. Systems reused

- **Shop:** the plans buy through the existing `buyUpgrade` and its prices. There is no new money path.
- **Rival car:** its art repainting and drawing make the ghost car (pale blue), with its own renderer so it
  stays out of collision and traffic.
- **Arcade session:** the run clock and distance drive recording and playback.
- **Personal bests:** the results-screen line gets the NEW GHOST SAVED note.
- **Cockpit:** the existing needle art (recoloured), wheel marker and mirror position.
- **Save:** the profile reader and storage backend, with the same "broken values fall back safely" rules.

## 4. New tests

- **`sim-cockpit` (24 checks):**
  - the choices cycle and wrap
  - the look saves, and old saves load with the stock look
  - broken data falls back
  - the swing settles, stays under 40 degrees and survives a long frame
- **`sim-setups` (55 checks), presets:**
  - 4 different plans within the real levels
  - first levels before second levels; levels above a target do not count twice
  - every plan followed to the end on three cars through the real shop: one level at a time, the exact
    shop price, totalling the quote, never skipping
  - a plan cannot buy what you cannot afford
  - choosing plans changes no money or upgrades
  - plans save and load; old and broken saves are safe
  - all 45 jobs and challenges get a suggestion: police jobs escape, speed jobs highway, all four used
- **`sim-setups`, ghosts:**
  - the replay is within 4 inches of where a run really was, and finishes at its real time
  - gone after the finish; never backwards
  - driving the same run again keeps it level with you
  - faster (or further) replaces it, slower does not; each road keeps its own
  - at most 30 kept (oldest go); reset clears them
  - broken storage, backwards or incomplete recordings, a full disk and no storage are all handled
  - recordings stop at 20 minutes; a long frame still leaves every sample
  - only the right races get ghosts; the setting is on by default and can be turned off
  - cost per frame

## 5. Test results

- `npx tsc --noEmit`: clean.
- `npm run test:sim`: exit 0, **1,142 PASS, 0 FAIL** (was 1,062 before Milestone 4).
- `npm run assets:verify`: all assets OK.
- `npm run build:pages`: built.

**Checked in the browser:**
- **Cockpit:**
  - the COCKPIT tab and preview
  - all three charms and toys in a drive
  - the charm swinging to about 28 degrees in a hard turn
- **Presets:**
  - the plan strip (Highway: 0/12, $7,080 to finish, next ENGINE with a star)
  - N bought the engine at exactly its $540 shop price
  - the career job screen shows SUITS: STREET SETUP
- **Ghosts:**
  - a planted ghost showed as a see-through car with its tag
  - driving straight through it did no damage and counted no crash
  - a faster finish showed "119.5 S FASTER THAN YOUR GHOST"
  - the results said NEW GHOST SAVED, and the stored ghost now had the new time
- **Settings:** the GHOST CAR row fits the screen.

Your save was backed up before each test and restored afterwards ($2,500, no test ghosts left behind).

**Found and fixed in testing:**
- **The ghost lagged:** samples were taken at the frame time rather than the exact quarter second, so the
  ghost could trail by up to 3 ft at full speed. Samples are now blended to the exact moment (now within
  4 inches).
- **The plan strip's text ran past its box:** it was shortened, since the key hints are in the footer.
- **The dash toys were too small** to read and were made a third bigger.

## 6. Known bugs and limits

- **No exterior paint,** by decision.
- **One cockpit look for every car.**
- **Presets are plans, not swaps:** upgrades you bought stay on the car. Making them swappable would change
  the economy (refunds or owning parts), so it needs your OK first.
- **Ghosts:**
  - They are not in the save export (they are kept separately to keep the export small), so they do not
    move to another device.
  - On challenges with random weather, your ghost may have been set in different weather.
  - Checkpoint and long-haul runs have traffic, which the ghost ignores.
- **Small view blocks:** the charm and toy cover small parts of the windshield (NONE is a choice).

## 7. Save compatibility

- Two small new fields in the save, `cockpit` and `setups`, and one new setting, `ghosts`. Older saves load
  with the stock look, no plans, and ghosts on.
- Ghosts are kept in their own browser storage (`openroad87.ghosts`), so the main save is unchanged in size.
  Broken ghost data is ignored, not loaded.

## 8. Performance impact

- **Ghost:** one extra sprite and one label. Placing it costs about 0.04 microseconds per frame. Recording
  is one number pair every quarter second.
- **Cockpit:** at most 4 small extra images; the swing maths is well under 1 microsecond per frame.
- **Presets:** only run in the garage.

## 9. Recommended next step

**Milestone 5: optional driving enhancements** (the last one). The spec suggests optional ABS, traction
control and steering help for beginners, and warns against adding every simulation feature. A short check of
which assists would help most, before any building, is the safe start.
