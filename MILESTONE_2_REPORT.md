# Milestone 2 report: career and progression

Date: 2026-12-24. Bug log row 147. Nothing is committed yet (everything since commit `3ca252b` is still in the
working tree, Milestone 1 included).

## 1. What was implemented

### New job framework and 14 new career jobs
- **New job types**, all built on the existing arcade rules (no new game mode):
  - **Stunt:** a delivery that also needs a number of near misses on the way. Reaching the finish with too few
    is a fail: "NOT ENOUGH NEAR MISSES". The HUD counts them (NEAR MISSES 2/4).
  - **Getaway:** a delivery with the police already chasing. Busted = fail.
  - **Time attack:** an empty road (no traffic), tight clock.
  - **Endurance:** long runs (4.3 to 6.2 miles) in storm or fog.
  - **Street race (new UNDERGROUND tab):** a rival race with an entry fee, paid at the start and not given back.
    Each race opens once you have beaten that rival in the Rivals tab. Optional: not needed for the ending.
- **14 new jobs:** 3 stunt runs, 3 getaways, 2 time attacks, 2 endurance runs and 4 underground races, spread over
  every rank. The job board shows each one's type, near misses needed, NO TRAFFIC, the entry fee, and the
  weather and time of day on the road line.
- **Jobs can now set the time of day** (sunset, night).
- **Daily jobs are unchanged:** the new jobs are kept out of the daily pool, so every date's daily jobs are the
  same as before.

### Achievements (13)
- First Gear, Graduate, Speed Demon (150 mph), Untouchable (10 escapes), Clean Machine (10 clean jobs), Highway
  Legend (100 miles), Collector (all 6 cars), Fully Loaded, King of the Road, Night Rider (50 night miles),
  Daredevil (100 near misses), Street King (all underground races) and Champion.
- One-time cash rewards ($250 to $10,000), shown as a pop-up on the results screen or the next menu.

### Sponsor contracts (8)
- Longroad Oil, Close Call Cola, Nitro Works, Road King Tires, Night Owl Radio, Outlaw Wheels, V8 Performance and
  TurboTech. Sign up to 2 at once. Progress counts from the moment you sign. Each pays once ($1,000 to $3,000).

### Championship: the American Highway Championship
- Opens at reputation 150. Five races on five roads, four opponents (Vinny Volt, Roxy Redline, The Duke, Nova).
- **How it works without new racing code:** the points leader races you on the road (the existing rival car);
  the other three set times from their pace on that road. Your place comes from everyone's times, and the HUD
  shows it live (for example 2ND PLACE).
- Points 25 / 18 / 15 / 12 / 10 per race, race cash $1,500 down to $150. Crash out and you score nothing; quit
  and you run the race again.
- Overall prizes $15,000 / $6,000 / $2,500, in full only when you beat your best finish so far (a quarter
  otherwise), so replaying is not a money farm.
- Saved between races. START OVER resets it.

### Trophy Room
- New main-menu item with three tabs: ACHIEVEMENTS, SPONSORS, CHAMPIONSHIP. Works by keyboard, mouse and touch.

## 2. Files changed

**New:**
- `src/career/Progress.ts`: achievements and sponsor contracts.
- `src/career/Championship.ts`: events, field, points, standings, save parsing.
- `src/scenes/TrophyScene.ts`: the Trophy Room.
- `src/UI/Toasts.ts`: reward pop-ups.
- `scripts/sim-progress.ts`: tests.
- `MILESTONE_2_REPORT.md`.

**Changed:**
- `src/career/Jobs.ts`: the new jobs, the UNDERGROUND chapter, and new job fields (special, entryFee,
  needsRival, label).
- `src/arcade/Challenges.ts`: time of day, no traffic, near misses needed, field race.
- `src/arcade/ArcadeSession.ts`: the near-miss fail, field races (the rival finishing doesn't end the race),
  busted ends any police job.
- `src/career/Career.ts`: entry fee check and `payEntryFee`, underground lock; the rival lock now applies to the
  Rivals tab only.
- `src/career/Daily.ts`: the new jobs are kept out of the daily pool.
- `src/economy/Profile.ts`: new saved fields: achievements, counters, sponsors, championship.
- `src/scenes/RoadTestScene.ts`: counts night miles and nitro, pays rewards, runs championship races, applies
  time of day and no traffic.
- `src/UI/ArcadeHud.ts`: near-miss counter, live championship place.
- `src/scenes/ResultsScene.ts`: championship results, rewards, entry fee line.
- `src/scenes/CareerScene.ts`: new job info and the entry fee; rows shrink so longer tabs fit.
- `src/scenes/MainMenuScene.ts`: TROPHY ROOM item, reward pop-ups.
- `src/scenes/startDrive.ts`, `src/core/config.ts`, `src/core/game.ts`: scene registration.
- **Tests:** `scripts/sim-playthrough.ts`, `scripts/sim-career.ts`, `scripts/sim-arcade.ts`, `package.json`.
- **Docs:** `GAME_FULL_REFERENCE.md` (new section 12b), `GAME_DESCRIPTION.md`, `OPEN_ROAD_87_AUDIT.md`,
  `notes/BUG_LOG.md`.

## 3. Systems reused
- **New job types:** the arcade rules engine (`ArcadeSession`) and job definitions; the existing police chase
  for getaways.
- **Street races and championship races:** the rival car and rival race.
- **Achievements and contracts:** the per-car records added in Milestone 1.
- **Results:** the existing results screen.
- **Trophy Room:** the career board's look and controls.
- **Saving:** the existing save, through defensive parsers.

## 4. New tests
- **`sim-progress` (52 checks):**
  - achievements pay once, older saves are credited, bad numbers are ignored
  - contracts: 2 at once, progress counts from signing, pay once, dropping, speed contracts, broken saves
  - the underground lock and entry fee
  - the stunt near-miss fail and pass
  - daily jobs never use the new jobs
  - championship points, crashes, the leader on the road, the final prize and the repeat prize
  - live place
  - save and reload of everything, and loading saves from before Milestone 2
- **`sim-playthrough`:**
  - every new job is played by the driving bot and must be winnable
  - a whole championship is played with a stock, a partly upgraded and a fully upgraded car
  - the bot now brushes past cars on stunt runs, as a player would
  - the whole career (to King of the Road) leaves out the optional underground races
- **`sim-career` and `sim-arcade`:** updated for the new jobs (39 jobs, endurance time limits, stunt near misses).

## 5. Test results
- `npx tsc --noEmit`: clean.
- `npm run test:sim`: exit 0, **964 PASS** (893 before this milestone), no failures. The bot still finishes the whole career from a new save (25 to 27 runs, about 45 minutes of driving).
  The 10 new non-underground jobs are extra ways to earn money and reputation along the way.
- `npm run assets:verify`: OK. `npm run build:pages`: built.
- **Browser check:** Trophy Room (all tabs), signing a contract, an achievement pop-up, championship race 1 on the
  road (rival car, live place), the results screen and the standings afterwards, and the new jobs on the job
  board. Your save was backed up first and put back afterwards.

## 6. Known issues and things to watch
- **Older saves get a one-time payout:** the first time they open the menu, they are credited for achievements
  already met (for example King of the Road $10,000, Speed Demon $2,000). This is on purpose ("credit where the
  data supports it"), but it is a one-off money boost for long-time players.
- **Championship difficulty is tuned against the test bot, not a person.** The bot wins the title even in a stock
  car, so it should be fair for players. If it feels too easy, the opponents' speeds per road are one list
  (`CHAMP_EVENTS` pace and `FIELD_PACE`).
- **Opponents not on the road are timed, not driven.** Only one opponent is visible on the road at a time; this
  avoids a major change to the racing code (the rule was to stop and ask before one).
- **Up/Down in the Sponsors tab moves through the cards one at a time**, left to right and then down.

## 7. Save compatibility
- No save version change. Older saves load with no achievements, no contracts, zero counters and no championship,
  then get credited for achievements they already meet.
- Broken or doubled entries are cleaned up when loading (tested).

## 8. Performance impact
- During a drive, one number per frame (night distance) and one counter per nitro pickup. Rewards are worked out
  once at the end of a drive and on menu screens. No new art or sound. Build size grows by about 30 KB.

## 9. Recommended next step
Milestone 3, "the world" from the recommended-changes document:
- random road events (lane closures, fog banks)
- police roadblocks in higher levels
- roadside stops you can use (the gas station and toll booth scenery)

Before that, play a championship and a couple of the new jobs yourself to check they feel right to a person.
