# OPEN ROAD '87: Milestone 3 report (World variety)

Date: 2026-12-24. Covers spec sections 5.1 (roadside locations), 5.2 (random road events) and 5.3 (police
roadblocks), plus the event fairness and performance tests.

## 1. What was implemented

**Road events (free drive only).** One at a time. None start during a police chase.

| Event | What the player sees |
|---|---|
| Road work | The left or right lane closed for 1,000 ft by a striped barrier with a flashing arrow and a line of cones. 45 mph limit through it (cops and speed traps use it) |
| Accident | Two wrecked cars with hazard lights and a police car with lights on, blocking the left or right lane |
| Fog bank | Thick fog for about half a mile, thickening and thinning gradually |
| Police checkpoint | Only with cops on. A cruiser on each shoulder, lights on. Pass over the limit and they chase you |
| Animal crossing | A deer (a coyote in the desert, none in the cities) may run across. It sets off 3.5 s before you arrive and is across in about 3 s, so a steady driver never hits it |
| Toll plaza | Slow to 30 mph to pay ($10, rising $5 per area to $40), or run it: a police chase with cops on, a 3x camera fine with cops off |
| Storm warning | "RAIN COMING" or "STORM COMING" about 12 seconds before the weather turns |

- **New setting** on the free-drive setup screen: ROAD EVENTS, with NOW AND THEN (default), LOTS or OFF.
- **Fairness:**
  - Every event is announced about 2,000 ft ahead (7 seconds at 190 mph), beyond sight. A reminder and a
    roadside sign come at about 800 ft.
  - Only an outer lane ever closes. Two lanes always stay open.
  - Lane closures only go where the road is nearly straight, with no hill crest, for 600 ft before, and
    with no hairpin inside.
- **Hitting it:**
  - Staying in the closed lane into the barrier or the wrecks is a crash.
  - Brushing the cones along the closed stretch is only a small knock, which puts you back in the open lane.
- **Traffic:** cars move out of a closed lane before it and never appear inside one.

**Roadside stops (5.1).** One every 1.6 to 2.5 miles in free drive, on every setting. Every other one sells
fuel. A NEXT RIGHT sign comes first. Stop on the right shoulder beside it to open its menu. The drive waits
while the menu is open.

| Stop | What it offers |
|---|---|
| Gas station, truck stop | Fill up and repair at garage prices |
| Auto repair | Repair at garage prices |
| Diner | A $15 break (engine cooled, next side gig pays 50% more) or a special delivery job at double pay |
| Motel | Wait out the weather ($40, the sky clears) |
| Rest area | Free: engine cooled |

You never have to stop. Stops never appear in jobs or races, and never inside a road event.

**Police roadblocks (5.3).**
- Free-drive chases with Interceptors or the Elite Pursuit Unit (levels 3 and 4) only.
- Two cruisers park across two lanes about 2,000 ft ahead, on a fair stretch only. The message says which
  side the gap is on.
- The gap lane and its shoulder are always open. Roadblock cruisers never arrest you.
- They are cleared once you are past and when the chase ends.

## 2. Files changed

**New:**
- `src/systems/RoadEvents.ts`: events, gas stations and the fair-stretch check. No Phaser.
- `src/road/EventArt.ts`: cones, arrow barriers, a running deer and coyote, 5 buildings and 12 signs, all
  drawn in code. No new image files.
- `scripts/sim-events.ts`: 73 checks.
- `MILESTONE_3_REPORT.md`

**Changed:**
- `src/systems/FreeSetup.ts`: the events setting
- `src/scenes/MainMenuScene.ts`: the ROAD EVENTS row
- `src/scenes/RoadTestScene.ts`: runs events and stations, warnings, fog, the work-zone limit, collisions,
  the gas-station menu and roadblock messages
- `src/traffic/TrafficManager.ts`: closed lanes
- `src/police/PoliceManager.ts`: roadblock mode and checkpoints
- `src/systems/DynamicWeather.ts`: forecast of the next weather
- `src/systems/DrivingModel.ts`: the cone knock
- `src/systems/FreeGigs.ts`: the diner's pay bonus and special job
- `src/road/SceneryCollision.ts`: event signs are solid like other signs
- `scripts/sim-playthrough.ts`: free-drive events run
- `package.json`: `sim:events` added to `test:sim`
- `GAME_FULL_REFERENCE.md`, `GAME_DESCRIPTION.md`, `OPEN_ROAD_87_AUDIT.md`, `notes/BUG_LOG.md` (row 148)
- `docs/`: rebuilt

## 3. Systems reused

- **Traffic renderer:** draws the cones, barriers and wrecks, which are stored as standing-still traffic
  cars.
- **Scenery system:** signs and the gas station, using the same method as the checkpoint gates.
- **Police:** the existing parked speed-trap behaviour and cruisers (checkpoints, roadblocks).
- **Police speed limit:** used for the work zone.
- **Weather:** the existing fog mixing, and DynamicWeather for the forecast.
- **Crash response:** the existing roadside-object crash for the barrier.
- **Garage:** the same fill-up and repair functions and prices.
- **Side gigs:** the diner's special delivery job.
- **Painted art:** the existing toll booth picture, used on both sides of the road.
- **Police chase:** running a toll uses the existing chase start.
- **Test bot:** the existing playthrough bot drives through the events.

## 4. New tests

`sim-events` has 73 checks:

- **The setting:** default, cycling, old saves, broken values, save and reload.
- **Frequency:**
  - OFF gives none in an hour.
  - NOW AND THEN gives 30 an hour, LOTS gives 50.
  - The first event waits.
- **One at a time:**
  - never two at once
  - never the same kind twice in a row
  - none during a chase
  - no checkpoints with cops off
  - no closures on unfair road
- **Warning distance:** at least 600 m, checked at 190 mph.
- **Closures:** outer lanes only.
- **Driving through:**
  - middle and far lanes: no hit
  - barrier: crash
  - cones: knock only
  - fog: peaks inside, absent before
  - work-zone limit
- **Gas stations:**
  - the stop rules (right side, slow, close)
  - never inside an event
- **Real roads:** all 7 get closures, and every closure is on a fair stretch.
- **Traffic:** never drives along a closed lane.
- **Roadblocks:**
  - they appear at Elite level, 600 m ahead
  - the gap is always open
  - no arrest from roadblock cruisers
  - none below level 3, none in jobs, none on unfair road
- **Checkpoint:** placement, and no chase if under the limit.
- **Storm warning:** known at least 11 seconds ahead every time (381 of 381 weather changes), and never for
  fixed weather.
- **Animal crossings:**
  - A steady driver in any lane at any speed never hits one (40 crossings, 0 hits).
  - It sets off 3.5 s ahead.
  - Speeding up and steering at it does hit it.
  - About 2 in 3 crossings have an animal.
  - None on city roads.
- **Toll plazas:** pay once when slow, run once when fast, no lane closed.
- **Roadside stops:**
  - every other one sells fuel
  - all 6 kinds come up
  - each has a sign and a building
  - the diner's bonus applies once
  - the diner's job pays double
- **Performance:** cost per frame.

`sim-playthrough` has a new section. The bot drives free-drive-style on all 7 roads, with events on LOTS,
and in Elite chases with roadblocks. Results: no crash into a closed lane, no crash into a roadblock, and no
traffic inside a closure, and no animal hit. All 6 kinds of event came up, along with 2 animals running
across, 4 tolls and 6 roadblocks.

## 5. Test results

- `npx tsc --noEmit`: clean.
- `npm run test:sim`: exit 0, **1,062 PASS, 0 FAIL** (was 964).
- `npm run assets:verify`: all 286 OK.
- `npm run build:pages`: built.
- **Browser check:**
  - the setup screen shows the new row
  - road works: barriers, arrows, cones and the ROAD WORK AHEAD sign
  - crash scene: wrecks, police car and the reminder message
  - gas station: the menu opened, FILL UP charged $62 and filled the tank, DRIVE ON closed it and it did
    not reopen
  - a roadblock: two cruisers across the middle and right lanes, left lane open
  - a deer running across the road
  - toll booths on both sides; passing at 25 mph paid $15 (area 2)
  - the diner beside the coast road
  - the motel menu: waiting out the rain charged $40 and cleared the sky
  - the diner menu: ASK FOR WORK gave a $500 delivery
  - your save was put back afterwards ($2,500)

**Fixes that came out of testing.**
- The roadside buildings were hidden behind the city's own buildings, so scenery on the right now steps
  aside beside a stop.
- Two signs were clipped (WILDLIFE AHEAD, MOTEL) and were redrawn.
- The crash scene's no-go zone started 26 m before the police car, so stopping just behind it counted as a
  crash. It now starts at the car.

## 6. Known bugs and limits

- **Not done:** small towns. They are on the spec's list of possible roadside places, but would need a lot
  of new art. Every road event on the spec's list is done.
- **Twisty roads get fewer lane closures.** The Mountain and Forest roads have few fair stretches. Fog
  banks and checkpoints still come there.
- **Barriers and arrows** are simple pixel art drawn in code. They look right but are plainer than the
  painted art.
- **Accident hazard lights** flash one side at a time rather than both together.
- **The work-zone limit** (45 mph) applies to cops only from 300 ft before the barrier.

## 7. Save compatibility

- One new saved setting, `freeSetup.events`. Old saves get NOW AND THEN.
- Nothing about events, stations or roadblocks is saved. They start fresh each drive.
- No profile format change.

## 8. Performance impact

- The event logic costs well under 1 microsecond per frame.
- At most one event, about 46 objects (road works) plus 2 signs. They are drawn by one extra sprite pool of
  64, and only the ones in view are drawn.
- Roadblocks use 2 cruisers from the existing pool of 6.
- Art is drawn once at start-up (small canvases).
- Main game file: 334 kB.

## 9. Recommended next step

1. Play a few free drives with ROAD EVENTS on LOTS and tell me if any event feels unfair or too frequent.
2. Then **commit**. Milestones 1, 2 and 3 are all uncommitted.
3. Then Milestone 4 (cosmetics and presets, spec section 6). Section 6.1 needs your decision first: your own
   car is only seen from inside, so paint would rarely show.
