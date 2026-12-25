# OPEN ROAD '87: Audit (Milestone 0)

**Date:** 2026-12-24
**Commit:** `3ca252b` (main)
**Scope:** Milestone 0 of `OPEN_ROAD_87_RECOMMENDED_CHANGES.md`. This audit only reads the code and runs the tests. No game code was changed.

---

## 1. Baseline test results

| Check | Command | Result |
|---|---|---|
| Type check | `npx tsc --noEmit` | Pass, no errors |
| Simulation suite | `npm run test:sim` | **812 PASS, 0 FAIL**, exit code 0 |
| Gauge and wheel overlap | part of `test:sim` (`check:wheels`) | 0 gauges over their limit |
| Art assets | `npm run assets:verify` | All assets verified OK |

The 812 figure in `GAME_FULL_REFERENCE.md` is confirmed for this commit.

The suite has 14 parts:

- driving
- pickups
- traffic
- world
- police
- economy
- arcade
- career
- full playthrough
- touch
- audio
- save
- render
- scaling

The playthrough part is a bot that drives every job, and then a whole career from a new save, on the real game systems. A benchmark script also exists (`npm run bench`), but it was not run for this audit.

---

## 2. Architecture and important files

| Area | Main files | Notes |
|---|---|---|
| Entry and boot | `src/main.ts`, `src/core/`, `scenes/BootScene.ts`, `scenes/PreloadScene.ts` | Phaser 4, 960 x 540, FIT scaling |
| Menus | `scenes/MainMenuScene.ts`, `ArcadeMenuScene.ts`, `CareerScene.ts`, `GarageScene.ts`, `SettingsScene.ts`, `ResultsScene.ts` | |
| **The drive itself** | `scenes/RoadTestScene.ts` (**1,144 lines**) | One scene runs free drive, arcade runs and career jobs. It ties together every system below |
| Driving physics | `systems/DrivingModel.ts`, `systems/Transmission.ts` | Plain TypeScript, no Phaser, so it can be tested headless |
| Cars and upgrades | `vehicles/VehicleRoster.ts`, `vehicles/Performance.ts`, `economy/UpgradeData.ts`, `economy/VehicleTuning.ts` | `applyUpgrades()` turns purchased levels into the car's stats |
| Traffic | `traffic/TrafficData.ts`, `TrafficManager.ts`, `TrafficRenderer.ts` | Seeded, pooled |
| Police | `police/PoliceData.ts`, `PoliceManager.ts`, `UI/PursuitHud.ts` | State machine: idle, pursuit, busted or escaped, then cooldown |
| Roads and scenery | `road/` (renderer, `TrackBuilder`, `SceneryPlacer`, `SceneryRenderer`, `BackdropRenderer`), `road/environments/Environments.ts`, `EndlessRoad.ts`, `WorldBuilder.ts` | The 7 roads are stored as data |
| Weather and time of day | `systems/DynamicWeather.ts`, `road/WeatherRenderer.ts`, `road/TimeTint.ts` | |
| Career | `career/Jobs.ts`, `Career.ts`, `Daily.ts`, `Rivals.ts`, `RivalCar.ts`, `rivalArt.ts` | Jobs reuse the arcade rules engine |
| Arcade | `arcade/Challenges.ts`, `ArcadeSession.ts`, `Gates.ts`, `UI/ArcadeHud.ts` | `ArcadeSession` handles scoring, medals and how a run ends, for **both** arcade and career |
| Free drive extras | `systems/FreeGigs.ts`, `pickups/PickupManager.ts`, `UI/GigHud.ts` | |
| Garage and economy | `economy/Profile.ts`, `scenes/GarageScene.ts` | Buy, upgrade, repair (with a free emergency patch-up), gas up (with free emergency fuel) |
| Audio | `audio/AudioManager.ts`, `SongPlayer.ts` (the MP3 soundtrack), `MusicPlayer.ts` (synthesised music), `DriveAudio.ts`, `Sfx.ts`, `Voices.ts` | Songs are listed in `public/assets/audio/music/songs.json` |
| Input | `controls/InputManager.ts`, `KeyboardInput.ts`, `GamepadInput.ts`, `TouchControls.ts`, `TouchState.ts`, `Bindings.ts` | All inputs merge into one `InputState` |
| Settings and saving | `save/SaveFile.ts`, `SaveManager.ts`, `SaveBackend.ts`, `Settings.ts`, `ControlPrefs.ts` | Details in section 5 |
| Tests | `scripts/sim-*.ts` | One file per system |

**Reusable building blocks** for the new features, so nothing has to be duplicated:

- **`ArcadeSession`** already supports seven run types:
  - time trial
  - checkpoint
  - distance
  - survival
  - high speed
  - police escape
  - rival race

  New job types should be new `kind` values added here, not a second rules engine.
- **`ChallengeDef` and `JobDef`** are plain data. New jobs mean new data entries with new IDs.
- **`RivalCar` and `rivalArt`** draw an opponent car in any paint colour, which can be reused for:
  - street races
  - championships
  - possibly ghost cars, since its art can be re-coloured
- **`PoliceManager`** already supports:
  - starting a chase on demand (`startPursuit`)
  - per-job tuning (`tune`)
  - the free-drive fair-play limits (`fairEscape`)
- **`Gates.ts`** places gate scenery on the road. It can be reused for escape points, checkpoints and event markers.
- **The scenery system** already has the art for:
  - a gas station
  - a toll booth
  - fuel, exit and rest-area signs

  That is a head start for roadside locations.
- **The garage** already shows a green before-and-after preview of the next upgrade on its stat bars.

---

## 3. Feature-by-feature status

### 3a. Features described in `GAME_FULL_REFERENCE.md`

All of these exist and are covered by tests unless noted otherwise.

| Feature | Status |
|---|---|
| Cockpit view, gauges, mirror, blind-spot lamp, wipers | Exists |
| Driving model: 6 gears, auto and manual, surfaces, wet grip, engine heat, limp mode, blow-up, damage, fuel, nitro | Exists, tested |
| Traffic: 6 vehicle types, lane changes, near misses, gap-breaking | Exists, tested |
| Police: 4 levels, heat, chases, blocking, bust and escape, fair-play rules | Exists, tested |
| Weather (6 kinds) and time of day | Exists |
| 7 roads, built fresh every drive | Exists, tested |
| Free drive: harder areas, gigs, pickups, tow truck, save and continue | Exists, tested |
| Career: 25 jobs, ranks, reputation, medals, bonus goals, streaks, daily jobs | Exists, tested |
| 5 rivals, rematches, King of the Road | Exists, tested |
| Arcade: 6 challenges, top-5 high scores | Exists, tested |
| Garage: buying, upgrades, repairs, fuel, emergency help | Exists, tested |
| Settings, key rebinding, save export and import | Exists, tested |
| Touch controls | Exists, tested |
| **Gamepad** | **Partial.** The code exists (46 lines), but it has never been tested with a real controller |

### 3b. Features proposed in the recommended-changes document

| Proposal | Status now | What can be reused |
|---|---|---|
| 3.1 Driving tutorial | **Missing** | Driving scene, `ArcadeSession` rules, HUD pop-ups |
| 3.2 Per-car lifetime stats | **Missing.** Saved car data holds only upgrades, damage and fuel | `OwnedVehicle` in `Profile.ts`; the drive scene already counts distance, top speed, near misses, crashes and escapes during a run |
| 3.3 Personal bests | **Partial.** Arcade keeps the top 5 scores and shows "YOUR BEST RUN YET". Career keeps the best medal, best score and clear count, but the board shows only the medal and count. **Completion times and the previous result are not stored** | `JobRecord`, `ScoreEntry`, `ResultsScene` |
| 3.4 Garage comparisons | **Partial.** Green stat-bar preview with the next value (`> 3.9 SEC`) and the next cost already exist. Missing: strengths and weaknesses, a "best for" label, and side-by-side car comparison | `GarageScene.drawStats` |
| 3.5 Overheating review | **Not yet measured.** Timings match the reference: hot after about 15 s floored, overheated after about 25 s, blows after 4 more seconds on the redline. **Concern:** many jobs last 60 to 200 seconds, so a player who never lifts off will hit limp mode. The test bot avoids it only because it is programmed to lift at 93% temperature | `DrivingModel` constants and the playthrough bot (can measure each car, gearbox and upgrade level) |
| 4.1 New job types | **Done (Milestone 2):** stunt, getaway, time attack, endurance and underground street races; 14 new jobs | `ArcadeSession` kinds, `JobDef` |
| 4.3 Achievements | **Done (Milestone 2):** 13, in the Trophy Room | Lifetime counters from 3.2, plus `completedJobs` and rival data for counting existing progress |
| 4.4 Sponsorships | **Done (Milestone 2):** 8 contracts, 2 at once | Same counters as achievements |
| 4.5 Championship | **Done (Milestone 2):** 5 races, simulated field, saved between races | Rival race engine, `ResultsScene` |
| 5.1 Roadside locations | **Done (Milestone 3):** gas stations, truck stops, auto repair, diners (break or special job), motels (wait out weather) and rest areas in free drive, never forced. Small towns not done | Scenery, `gasUp` / `repair`, `FreeGigs`, `DynamicWeather` |
| 5.2 Random road events | **Done (Milestone 3):** road works (with a work-zone limit), crash scenes, fog banks, police checkpoints, animal crossings, toll plazas and storm warnings: all 8 from the list; free drive only, set to now and then / lots / off | Traffic manager (closed lanes), weather (forecast), police (parked units) |
| 5.3 Police roadblocks | **Done (Milestone 3):** free-drive chases at levels 3 and 4; always a gap; tested on all 7 roads (bends and hills) | `PoliceManager` |
| 6.1 Cosmetics | **Done, limited (Milestone 4):** cockpit look only: needle colour, mirror charm, dash toy, free, one look for every car. Exterior paint skipped by decision; revisit if an outside camera or replay is added | Cockpit drawing, the needle art (recoloured), save |
| 6.2 Presets | **Done (Milestone 4):** setup plans (Street, Highway, Handling, Police Escape, and MY SETUP saved from a car), with the next upgrade, progress and cost to finish; jobs show the plan that suits them. Upgrades stay permanent purchases: no refunds, copies or skipped progression | `buyUpgrade`, upgrade prices |
| 6.3 Ghost racing | **Done (Milestone 4):** best run replayed as a see-through car on time trials, checkpoint runs and long hauls (arcade and career); drawing only, no collision; settings toggle; stored apart from the save | Rival car art and drawing, arcade session clock |
| 7 Wanted-level display | **Partial.** The 4 levels exist. Free drive raises the level as you reach new areas, and chases add cruisers every 25 seconds. There is no named "wanted" display | `PursuitHud` |
| 8 Driving assists | **Done (Milestone 5):** optional steering assist (light, strong) and stability assist, off by default, with an ASSIST lamp; tyre choice (all-season stock, sport, wet weather), free. ABS and traction control not added: the model has no wheel lock or wheelspin for them to act on. No tyre wear | `DrivingModel`, Settings, workshop |
| 9 Economy measurement | **Partial.** `scripts/economy-report.ts` exists, and the playthrough measures the time to finish the career. Earnings per hour by rank and repair and fuel cost per hour are not reported yet | |

**Notes on the proposed job types:**

- **Getaway:** the same as `police_escape`, plus a finish point.
- **Time attack:** close to `time_trial`, but it needs a fixed road layout.
- **Endurance:** close to `distance` or `survival`.
- **Street race:** an existing rival race, plus an entry fee.

---

## 4. Differences between the code and `GAME_FULL_REFERENCE.md`

**Rule followed:** in every case below, current behaviour is kept until you decide.

| # | Reference says | Code actually does | Effect |
|---|---|---|---|
| D1 | Free drive moves you into "a different road type" every area, implying all 7 roads | Free drive only uses roads **you have unlocked in career** (`freeRoads()` in `RoadTestScene.ts`). A new player sees only Mountain Pass and Countryside | Is this intended? It makes career unlocks matter, but new players see little variety |
| D2 | Pickups are listed under Free Drive | Pickups (repair, fuel, cash, nitro) appear **in career jobs and arcade runs too** | Not a bug, but it affects balance: nitro can help in timed jobs |
| D3 | Speed trap gig: "70 to 90+ mph" | Rookie: 70 to 80 mph. Each rank adds 5 mph. Legend: 90 to 100 mph | Small mistake in the reference. Fix the reference only |
| D4 | "Installable as a web page" | There is no web app manifest, so it runs in the browser but cannot be installed like an app | Small mistake in the reference |
| D5 | (n/a) | `README.md` and `notes/SYSTEM_ARCHITECTURE.md` still say **15 jobs** and **"all sound is synthesised, no audio files"**. The game has 25 jobs and an MP3 soundtrack | The project docs are out of date. Fix the docs |
| D6 | Gamepad listed as a control method | Coded but never tested with real hardware | Phase work that needs gamepad support (the tutorial) cannot be fully checked without a controller |

Everything else in the reference was checked against the code and matches. That includes:

- every table, which was generated from the code
- police numbers, heat, escape and bust rules
- scoring, pay, reputation, streak, daily and rematch rules
- garage emergency rules
- engine heat timings

---

## 5. Save system (important for every later phase)

- **What exists:**
  - a version number (`SAVE_VERSION = 1`) and an empty `MIGRATIONS` table, ready for use
  - a checksum
  - a backup copy (`.bak`)
  - quarantine of damaged saves (`.corrupt`) and of saves from a newer game version (`.future`)
  - salvage of readable data
  - loading never crashes
- **New fields:** each part of the save is read by a defensive parser. A new field (lifetime stats, achievements, tutorial done) can be added with a default, and old saves simply get that default.
  - This covers most of the planned features **without** a version bump.
  - A migration is needed only if an existing field changes meaning.
- **Plan:** every new feature will add save tests to `sim-save.ts` for:
  - an old save without the field
  - a damaged value
  - a round trip through export and import

---

## 6. Risks and dependencies

1. **`RoadTestScene.ts` is a 1,144-line hub.** The tutorial, vehicle stats, road events, roadblocks, championships and ghosts would all touch it. Adding everything there makes bugs more likely.
   - **Recommendation:** put each new feature in its own small file, for example `career/Achievements.ts`, `systems/VehicleStats.ts` and `systems/RoadEvents.ts`, with plain logic and tests.
   - The scene then only passes data in and out, which is the pattern police, gigs and pickups already follow.
2. **Counting rewards exactly once.** Job results go through `completeJob()` in one place. Achievements, sponsorships and stats should hook in there, and in the free-drive and arcade end points, and nowhere else, so nothing is counted twice.
3. **Fairness of new obstacles.** Road events and roadblocks must leave a way through. The existing playthrough bot is the right tool to prove every job stays winnable after each change.
4. **Phone performance.** Road events add sprites. The quality manager already lowers draw distance and scenery on slow devices, so new sprites should use the same pools. `npm run bench` should be run before and after Milestone 3.
5. **Cosmetics are mostly invisible from the cockpit** (see 3b). Decide what players would actually see before any art is made.
6. **Gamepad is untested** (D6).
7. **Overheating** may punish new players in long jobs (3b, 3.5). It must be measured before any change, as the document requires.

---

## 7. Recommended order (smallest safe steps first)

**Milestone 1: quality of life.** Each step is small, separate and tested.

1. **Overheating measurement** (no gameplay change).
   - A test script drives every car, auto and manual, stock and fully upgraded, through each job's time limit with the pedal held down.
   - It reports when "hot", limp mode and blow-up happen.
   - A small adjustment is proposed for your approval only if the numbers show a real problem.
2. **Personal bests.**
   - Add best time and last result to the saved career record.
   - Show best score, best time, best medal and the previous result on the job board and results screen.
   - A worse result never overwrites a better one.
3. **Per-car lifetime stats.**
   - A new `stats` part of each owned car: miles, jobs, races won, crashes, escapes, top speed, near misses, time.
   - Recorded at the end of every drive, and shown in the garage.
4. **Garage improvements.**
   - Strengths and weaknesses, plus a "best for" label (for example: balanced, acceleration, handling, toughness, top speed).
   - Exact plus or minus numbers on the upgrade preview.
   - No changes to car stats.
5. **Driving school.** This is the largest step, so it comes last.
   - Eight short lessons as a new menu entry, each with one clear goal on screen.
   - Uses the existing driving scene and run rules.
   - Skippable, and saves when finished.

**Milestones 2 to 5:** follow the order in the recommendations document. Per-car stats (step 3) come first because achievements and sponsorships depend on them.

---

## 8. Decisions needed from you

1. **D1:** should free drive keep using only the roads you've unlocked in career, or offer all 7 roads?
   **Decided (2026-12-24): all 7 roads in free drive; career keeps its unlocks. Done**, plus a free-drive setup
   screen (road, weather, time of day, traffic, cops). Bug log 143.
2. **D2:** should pickups such as nitro keep appearing in career jobs and arcade runs?
   **Decided: yes, selectively. Done:** none in rival races; half as many in deliveries, high-speed and police
   jobs; full rate in checkpoint, distance and survival; fewer helpful ones on busier roads; never dropped on a
   car. Bug log 143.
3. **Cosmetics:** since you never see your own car from outside, should cosmetics wait, or change what you see (for example, the dashboard and wheel colour)?
   **Decided: wait.** Revisit if an outside view of the car is ever added (garage inspection, replays, victory screen).
4. **Go-ahead for Milestone 1**, starting with the overheating measurement. (Given. Overheating measured,
   with a fix proposed and waiting for approval; personal bests, per-car records and the garage changes are done;
   the driving school is done too. Bug log rows 144 to 146.)

Also fixed in the reference after the audit: D3 (speed-trap speeds) and D4 (no "installable" claim).
