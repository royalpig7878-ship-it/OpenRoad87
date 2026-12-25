# OPEN ROAD '87: Milestone 1 completion report

Date: 2026-12-24. Bug log rows 144, 145 and 146. Nothing is committed yet.

## What was implemented

1. **Overheating review.**
   - **Measured:** holding the gas blew every engine after 29 s on a straight road. In job runs with no lifting
     off, 58% of runs ended with a blown engine and 68% failed.
   - **Fix (approved):** only sitting at the redline while overheated builds toward a blow-up. Holding the gas
     still overheats the engine into limp mode (45% power) until it cools.
   - **Result:** blown engines 0%, failed jobs 28%. Redlining still blows the engine about 4 s after it overheats.
2. **Personal bests**, kept for every job and arcade challenge:
   - best score, best medal and best finishing time (timed runs), plus the last try
   - a worse run never replaces a better one
   - shown on the job board, the arcade menu (best time) and the results screen: "FIRST RUN", "NEW BEST TIME!
     (WAS ...)", "NEW BEST SCORE!", or your best and last score to compare against
3. **Lifetime record for each car:**
   - miles, time driven, jobs done, rival races won, crashes, police escapes, top speed and near misses
   - kept per car and never reset by repairs or upgrades
   - shown in the garage showroom
4. **Garage comparison:**
   - a "best for" label, plus up to two strengths and two weaknesses for each car
   - the upgrade preview shows the exact change, for example "+4 MPH" or "-0.3 SEC"
   - no car or upgrade numbers were changed
5. **Driving school (tutorial):**
   - eight lessons: gas and brakes, steering, traffic, near misses, manual gears, engine heat, fuel and damage,
     police chases
   - a step moves on only when its goal is done
   - optional, opened from the main menu; any lesson can be picked
   - pause menu: skip lesson or quit school
   - uses a loaner car, so your own car, money and records are never touched
   - passed lessons are saved

## Files changed

- **New:**
  - `src/economy/Records.ts`
  - `src/economy/VehicleStats.ts`
  - `src/vehicles/CarProfile.ts`
  - `src/systems/DrivingSchool.ts`
  - `scripts/sim-school.ts`
  - `scripts/heat-report.ts`
- **Changed:**
  - `src/systems/DrivingModel.ts` (one line: the blow-up rule)
  - `src/economy/Profile.ts` (`records`, `school`, and `stats` on each car)
  - `src/scenes/RoadTestScene.ts`
  - `src/scenes/ResultsScene.ts`
  - `src/scenes/CareerScene.ts`
  - `src/scenes/ArcadeMenuScene.ts`
  - `src/scenes/GarageScene.ts`
  - `src/scenes/MainMenuScene.ts`
  - `src/scenes/startDrive.ts`
  - `src/pickups/PickupManager.ts` (`only`: limit pickups to chosen kinds)
  - `src/UI/PursuitHud.ts` (no money shown in school)
  - `scripts/sim-economy.ts`
  - `scripts/sim-driving.ts`
  - `scripts/sim-playthrough.ts` (`MODE=heat`)
  - `package.json`
  - docs, `notes/BUG_LOG.md`, and `docs/` (the web build)

## Systems reused

- **The road scene, driving model, traffic, police and pickups:** the driving school runs inside the normal
  road scene, with nothing separate for lessons.
- **`completeJob` and the arcade results flow:** personal bests are recorded at the same point.
- **The existing save parser:** new fields have safe defaults.
- **The main menu panel:** the lesson list uses the same panel as the free-drive setup.
- **The existing pause menu:** it gained one extra button.

## New tests

- **`sim-economy`:** 30 new checks covering personal bests, car records and car labels.
- **`sim-driving`:** 1 new check. A full extra minute with the gas held overheats the engine but does not blow it.
- **`sim-school`:** 28 new checks. A bot passes every lesson with the real driving model; steps don't advance
  early; the grass, crashes and getting busted start a part over; saving works.

## Test results

- `npx tsc --noEmit`: clean
- `npm run test:sim`: exit 0, 893 PASS, 0 FAIL
- `npm run assets:verify`: OK
- `npm run build:pages`: built
- **Browser:**
  - garage showroom and workshop
  - a finished delivery job: results screen, then the job board
  - driving school: lesson list; lesson 1 passed and saved, and lesson 2 loaded on its own
  - police lesson: chase, bust, restart with no fine
  - fuel lesson: passed by grabbing a gas can, then a wrench
  - pause menu and QUIT SCHOOL
  - the save was restored afterwards

## Known issues

- **Gamepad:** you can quit and skip in the school pause menu with A and B, but other pause menus still have no
  gamepad "quit" (this was already the case).
- **Fuel lesson:** pickups appear in random lanes, so this lesson can take up to about a minute.
- **Driving school polish:** no voice-over or pictures, just the on-screen card.

## Save compatibility

- No version bump.
- Older saves load fine: personal bests start empty, car records start at zero, and no lessons are passed.
- Earlier cleared jobs and arcade high scores still count as bests.

## Performance impact

- Negligible: a few numbers are updated per frame.
- The lesson card redraws only when its text changes.

## Recommended next step

Milestone 2 (career and progression): achievements, sponsorship contracts, new job framework support, extra
career jobs and a championship mode. Start with achievements, which can reuse the per-car records and
personal bests added here.
