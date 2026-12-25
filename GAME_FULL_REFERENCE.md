# OPEN ROAD '87: Complete Game Reference

This file lists everything in the game: every mode, screen, rule, car, job, rival, road and number. It is
written so another person or an AI (for example ChatGPT) can review the features, gameplay and balance without
playing. The tables in Part 2 are generated straight from the game's code, so the numbers are exact.
Distances are in miles and feet, and speeds in mph.

---

# PART 1: HOW THE GAME WORKS

## 1. What it is

- **Genre:** a retro 1980s-style arcade driving game with a career mode.
- **View:** first person, from the driver's seat, looking through the windshield. You see the dashboard,
  gauges and steering wheel.
- **Road:** a pseudo-3D road in the style of 80s arcade racers, with hills, bends, bridges, overpasses and
  guardrails.
- **Look:** original pixel art at 960 x 540 pixels, scaled to fit any screen.
- **Platforms:** runs in a web browser on desktop, laptop, phone or tablet, with no download needed.
- **Sound:** a soundtrack of 80s-style songs, plus engine sounds and effects that the game makes itself.
- **Progress:** saved automatically in the browser.
- **Starting state:** you begin with the Vortex GT and $2,500.

## 2. Main menu

| Option | What it does |
|---|---|
| **ARCADE** | Six short scored challenges, with high scores and medals |
| **CAREER** | The job board: jobs, rivals, daily jobs, reputation and ranks |
| **FREE DRIVE** | The endless road. Choose CONTINUE (your saved drive) or NEW DRIVE, then the setup: road, weather, time of day, traffic and cops |
| **GARAGE** | Buy cars, upgrade them, repair them and fill the tank |
| **DRIVING SCHOOL** | Eight short lessons for new players (see Driving school below). Optional |
| **TROPHY ROOM** | Achievements, sponsor contracts and the championship (see section 12b) |
| **SETTINGS** | Sound, controls, graphics and save backup |

Menu music plays your songs (menu themes). A SOUND ON/OFF button is in the top right.

## 3. Controls

| Action | Keyboard | Touch screen | Gamepad |
|---|---|---|---|
| Gas | W or Up | Tall pedal, bottom right (press lower for more gas) | RT or A |
| Brake | S or Down | Pedal left of the gas | LT, B or X |
| Steer | A/D or Left/Right | Two arrow buttons, or an on-screen wheel that springs back | Left stick or D-pad |
| Shift up / down (manual) | Shift / Z | SHIFT + / - buttons | RB / LB |
| Auto / manual switch | (in Settings) | AUTO/MANUAL button | |
| Turn signals | Q / E | (automatic when you steer hard) | |
| Pause | Esc | II button | Start |
| Mute | X | SOUND button | |

- Up to 4 fingers work at once. Sliding off a button keeps it held until you lift your finger.
- Phones held upright show a "rotate to landscape" screen. The screen refits itself when the device turns.
- Keys can be changed in Settings.

## 4. Driving model

- **Optional assists (Milestone 5; Settings > DRIVING AND ASSISTS; all off by default):**
  - **Steering assist (OFF, LIGHT, STRONG):** adds part of the steering a bend needs (35% on light, 65% on
    strong), and near the road edge (past 80% of the way out) stops a drift outward. Steering toward the
    shoulder on purpose is never blocked, so you can still pull over. It does not drive for you: hands off,
    even strong runs out of a long bend.
  - **Stability assist (OFF, ON):** when a bend asks for most of the steering the car has at that speed,
    it lifts off the gas (from 80%), then brakes gently (from 90%, at most 60% brake) until the car can hold
    the bend. Your own braking always wins. It never changes acceleration or top speed on a straight.
  - A small green ASSIST lamp under the gear display lights while either one helps.
  - Why not ABS or traction control: the car never locks its wheels or spins them, so those would have
    nothing to do. Adding lock-ups just so an assist could remove them would make the default car harder.
- **Tyres (Milestone 5; workshop, T key or tap; free to change, per car):**

  | Tyres | Dry road | Wet road | Stopping from 62 mph (Vortex GT) |
  |---|---|---|---|
  | ALL-SEASON (stock) | as before | as before | 123 ft dry, 143 ft storm |
  | SPORT | 6% more grip and braking | loses 60% more grip to rain | 117 ft dry, 152 ft storm |
  | WET WEATHER | 4% less | loses about a third as much to rain | 127 ft dry, 134 ft storm |

  No tyre is best in all weather. There is no tyre wear (no maintenance busywork).

- **Speed and power:** each car has its own top speed, acceleration, braking, handling, fuel tank and toughness.
  See the car tables.
- **Gearbox:** 6 gears, automatic or manual.
  - In manual, you shift yourself.
  - Holding the engine on the redline heats it fast. Over-revving with a downshift damages the engine.
  - Better transmissions shift faster.
- **Steering:** quicker at low speed and calmer at high speed.
  - Bends push the car toward the outside, so you must steer into them.
  - Handling sets how well you hold a bend.
- **Surfaces:**
  - **Road:** full grip.
  - **Paved shoulder:** a bit less grip (88%) and a little drag. Useful for squeezing past traffic.
  - **Grass and dirt:** heavy drag at speed.
  - The gas always gets you moving off the grass (up to about 15 mph), so the car can never get stuck.
- **Wet roads:** in rain the car has about 12% less grip and brakes about 18% weaker. The road dries slowly
  after rain stops.
- **Engine heat:** the temperature gauge rises when you hold the gas floored.
  - "Engine hot" warning after about 15 seconds floored, or about 5 seconds on the redline.
  - Overheated after about 25 seconds floored, or 8.5 seconds on the redline. The car then goes into limp
    mode at 45% power until it cools down.
  - Keep redlining an overheated engine for 4 more seconds and it **blows up**: 25% damage is added.
    Only the redline does this. Holding the gas in a normal gear overheats the engine (limp mode) but
    never blows it.
    - In a job, the run ends.
    - In free drive, a tow truck comes, the engine is rebuilt, and you keep driving. The damage stays.
  - Lifting off the gas now and then keeps the engine cool. Faster driving brings more airflow, which cools
    better.
- **Brakes** fade if you use them hard for a long time.
- **Damage (0 to 100%):** caused by hitting cars, guardrails and roadside objects.
  - At full damage the car has 40% less power and 25% lower top speed.
  - Above 40% damage, the car pulls to one side.
  - At 100% the car is **wrecked**: the job fails.
  - Damage carries over between drives until you repair it.
- **Crashes:**
  - **Traffic:** damage depends on how hard you hit. A rear-end crash slows you, and a side swipe shoves you.
  - **Guardrails:** you scrape along them, which causes small damage.
  - **Roadside objects:** trees, rocks, poles, signs and buildings are solid. They cause bigger damage and
    bounce you back toward the road.
- **Fuel:** every car burns fuel, faster at high revs.
  - In free drive, running dry brings a tow truck with about 20% of a tank. You pay the pump price if you
    have the money.
  - In a job, running out of fuel fails the run.
- **Nitro boost** (pickup): 4 seconds of 80% extra power, and up to 15% over your normal top speed.

## 5. Cockpit and screen (HUD)

- **Gauges:** speedometer (mph), rev counter, fuel gauge, temperature gauge, gear display and damage.
- **Steering wheel** that turns as you steer, and turn-signal lamps.
- **Rear-view mirror** showing traffic and police behind you.
- **Your own touches** (set in the garage's COCKPIT tab): needle colour, a charm hanging under the mirror,
  and a toy on the dash. The charm swings out of turns and the toy wobbles (see section 14).
- **Blind-spot lamp** that lights when a car is right beside you.
- **Windshield:** rain streaks and wipers in wet weather.
- **Pop-up messages:** near misses, crashes, warnings, gigs and cash earned.
- **Radio display:** shows the song name. You can tap it to skip.
- **Job and arcade screen:** timer, score, distance, and the gate or finish marker.
  - High-speed jobs also show a speed meter.
  - Police jobs show a pursuit meter: a bust meter and an escape meter.
  - Rival races show the rival's gap to you.

## 6. Traffic

- **Six vehicle types:** sedan, sports car, station wagon, delivery van, bus and semi truck. See the table
  for sizes and speeds.
- **Lanes:** cars use three lanes and change lanes with their turn signals on.
- **Reactions:** cars slow down behind slower cars, and brake when you cut in front of them.
- **No blocked roads:** if cars bunch up into a wall across the road, some hurry ahead to open a gap.
- **Busyness:** traffic has four levels: easy, normal, hard and extreme.
- **Near miss:** passing very close to a car without touching it. Near misses score points and count toward
  bonus goals and gigs.
- **Crash point:** a crash happens exactly where a vehicle's visible back is, so long trucks are fair.

## 7. Police

- **Patrol cars** drive in traffic or park on the shoulder. **Speed traps** sit at the roadside.
- **Each road has a speed limit** (55, 65 or 75 mph).
  - Going more than about 12 mph over the limit where a cop can see you builds **heat**.
  - Crashing into cars, scraping rails and near misses in front of a cop also build heat.
  - Heat fades when no cop can see you.
- **A chase starts** when:
  - heat fills up, or
  - you blow past a patrol car or speed trap well over the limit.
- **During a chase:**
  - Cruisers follow you, and more arrive every 25 seconds, up to the level's limit.
  - From level 2 up, cruisers try to get in front of you and block you.
- **Busted:** if a cruiser stays close for the level's bust time (3 to 4.5 seconds), you are busted. You pay
  a fine and lose reputation.
- **Escaped:** if you stay out of reach (more than about 325 feet away) for 7 seconds, you escape. You earn
  a cash reward and reputation.
  - Escaping quickly earns extra score.
  - After an escape, the police leave you alone for 12 seconds.
- **Fair-play rules:**
  - Cops tail you instead of ramming you.
  - A cruiser that runs into you from behind, or that was going faster than you, does **not** damage your car
    or cost you money.
  - Blocking cruisers wait instead of hitting you.
- **Free drive only:** cruisers are kept at 86 to 92% of your car's top speed, depending on the police level,
  so a fast enough car can always escape.
- **Four police levels:** see the table in Part 2.
- **Music:** the soundtrack switches to chase music during a pursuit.

## 8. Weather and time of day

- **Weather changes as you drive:** clear, cloudy, drizzle, rain, storm and fog.
  - Each road has its own chances. The desert is mostly clear; Neon City is often rainy.
  - Storms have lightning and thunder.
  - Fog thins out how far you can see.
- **Time of day:** day, sunset and night.
  - The Night Expressway and Neon City are always at night.
  - At night you see lit windows, street lamps and neon signs.
- **Wet roads** reduce grip (see Driving model).

## 9. Roads and scenery

- **Seven areas:** Mountain Pass, Countryside, Forest Highway, Coastal Highway, Desert Highway, Night
  Expressway and Neon City. See the table in Part 2.
- **Fresh layout:** every drive builds a brand-new road, with its own bends, hills, bridges, overpasses,
  toll booths and signs.
- **Signs and markers:** curve warning signs, speed limit signs and mile markers.
- **Roadside scenery (all solid):**
  - **Mountain:** pines, large and small rocks, logs and wildflowers
  - **Countryside:** barns, farmhouses, windmills, hay bales, corn, wheat, mailboxes, telephone poles and fences
  - **Forest:** pine clusters, broadleaf trees, ferns, bushes and stumps
  - **Coast:** palms, beach rocks, umbrellas, dune grass, cliffs and a lighthouse
  - **Desert:** cacti, Joshua trees, mesas, rocks, tumbleweeds, billboards and a gas station
  - **Night:** buildings, warehouses, billboards and street lamps
  - **Neon City:** synthwave towers, pylons, neon palms, crystals, billboards and a glowing skyline
  - **Signs:** speed limit, curve and grade warnings, exit, fuel and rest-area signs, and mile markers
- **Guardrails:** some roads have guardrails on one side, for example the sea side of the coast road.
- **Backdrops:** distant mountains, ocean, city skylines and sky layers move as you drive.

## 10. Free Drive (endless)

- **The road never ends.** About every **2.3 miles** you enter a new area, a different road type from the
  one before.
- **All 7 roads are open in free drive from the start.** Free drive is the sandbox; career keeps its own
  reputation unlocks.
- **Setup screen** (the last choices are remembered):

  | Setting | Choices |
  |---|---|
  | Road | All roads (mixed, a different one every area), or any one road the whole way |
  | Weather | Changes as you go, or clear, cloudy, drizzle, rain, storm or fog all the time |
  | Time | Each road's own, or day, sunset or night (Neon City always keeps its own look) |
  | Traffic | Builds up (the table below), or easy, normal, hard or extreme all the time |
  | Road events | Now and then (default), lots, or off |
  | Cops | On or off |

- **It gets harder as you go:**

  | Area number | Traffic | Police level |
  |---|---|---|
  | 1st | easy | 1 |
  | 2nd | normal | 1 |
  | 3rd | normal | 2 |
  | 4th to 5th | hard | 2 to 3 |
  | 6th | hard | 3 |
  | 7th | extreme | 3 |
  | 8th and later | extreme | 4 |

- **Side gigs** appear about 12 to 22 seconds after you start, then every 20 to 40 seconds. There are none
  during a chase.

  | Gig | Goal | Time | Base pay |
  |---|---|---|---|
  | SPEED TRAP | Pass a gate 2,300 ft ahead at 70 to 80 mph as a rookie, up to 90 to 100 mph as a legend | 45 s | $150 |
  | QUICK DELIVERY | Reach a drop-off point down the road in time | about distance / 63 mph + 12 s | $250 |
  | DAREDEVIL | Make 3 to 5 near misses | 40 s | $150 |
  | CLEAN DRIVING | Drive 1 mile without hitting anything | 100 s | $120 |

  - Gig pay goes up 50% per career rank.
  - It also goes up 20% for each area you reach, up to 3 times the base pay.
- **Pickups on the road:** one every 1,150 to 2,600 ft, with at most 4 waiting.
  - **Repair kit:** removes 25% damage and cools the engine.
  - **Fuel can:** adds 35% of a tank.
  - **Cash:** $20 to $80.
  - **Nitro boost:** see Driving model.
  - Pickups lean toward what you need, such as fuel when you are low.
  - A pickup is never dropped in a lane where a car is at that spot.
  - Pickups also appear in arcade runs and career jobs, set by the type of job:

    | Job type | Pickups |
    |---|---|
    | Rival race | None (no nitro in a race) |
    | Delivery, high speed, police escape | Limited (half as many) |
    | Checkpoint, distance, survival | Full rate |

    On busier roads fewer of them are helpful (repair, fuel, nitro) and more are cash: easy traffic 100%,
    normal 85%, hard 70%, extreme 55% of the usual chance.
- **Police:** escapes pay the level's reward, and busts cost its fine.
- **On screen:** the distance you have driven and an **EARNED** total for this drive.
- **Pause menu:** RESUME, SAVE & QUIT, and sound. CONTINUE on the menu picks up the saved drive.
- **Out of gas, or engine blown:** the car is towed and you keep going. See Driving model.
- **Road events (Milestone 3, free drive only).** At most one at a time. None start during a police chase.
  Jobs, races, arcade, the championship and the driving school never have them.

  | Event | What happens |
  |---|---|
  | ROAD WORK | The left or right lane is closed for 1,000 ft by a striped barrier with a flashing arrow and a line of cones. The speed limit is 45 mph through the work zone, so speed traps and cops use that |
  | ACCIDENT | Two wrecked cars with hazard lights and a police car with its lights on block the left or right lane for 200 ft |
  | FOG BANK | Thick fog for about half a mile. It thickens over 500 ft and thins out the same way |
  | POLICE CHECKPOINT | Only with cops on. A cruiser with lights on parked on each shoulder. They watch like speed traps: pass over the limit and they come after you |
  | ANIMAL CROSSING | A deer (a coyote in the desert; none on the two city roads) may run across the road. It sets off when you are 3.5 seconds away and crosses the whole road in about 3 seconds, so at a steady speed it is gone before you arrive. About 2 crossings in 3 have an animal. Hitting it is a crash (it runs off) |
  | TOLL PLAZA | A toll booth on each side of the road. Pass at 30 mph or slower to pay the toll ($10 in the first area, $5 more per area, up to $40). Faster: with cops on, a police chase starts; with cops off, a toll camera fines you 3 times the toll. No lane is closed |

  - Tolls and toll-camera fines come off your cash and the drive's EARNED total, like police fines.
  - **How often:** NOW AND THEN, the first after 30 to 50 s of driving and then every 70 to 120 s.
    LOTS, the first after 15 to 25 s and then every 30 to 55 s. Never the same kind twice in a row.
  - **Warning:** a message about 2,000 ft ahead (about 7 seconds at 190 mph), out of sight. A reminder
    and a roadside sign (ROAD WORK AHEAD, CRASH AHEAD, FOG AHEAD, POLICE CHECKPOINT, WILDLIFE AHEAD, TOLL
    AHEAD 30 MPH) come at about 800 ft.
  - **Always a way through:** only the left or right lane ever closes. The middle lane and the other outer
    lane stay open. Lane closures are only placed where the road is fair: nearly straight and with no hill
    crest for 600 ft before them, and no hairpin inside.
  - **Hitting it:** still in the closed lane at the barrier or the wrecks is a crash, like hitting a
    roadside object. Brushing the cones further along is only a knock (a few percent damage, 20% speed
    lost) and puts you back in the open lane.
  - **Traffic** sees a closed lane about 500 ft ahead and moves out of it. It never appears inside one.
- **Storm warning:** when the weather is about to turn to rain or storm, a message comes about 12 seconds
  before (RAIN COMING or STORM COMING). Weather picked on the setup screen never changes.
- **Roadside stops:** the first after about 0.9 to 1.6 miles, then every 1.6 to 2.5 miles, on every
  setting (even with road events off). Every other stop sells fuel. A NEXT RIGHT sign stands about 800 ft
  before, and the road's own scenery on the right steps aside for the building.

  | Stop | What you can do |
  |---|---|
  | GAS STATION, TRUCK STOP | FILL UP and REPAIR at garage prices |
  | AUTO REPAIR | REPAIR at garage prices |
  | DINER | TAKE A BREAK ($15: engine cooled, your next side gig pays 50% more), or ASK FOR WORK (a delivery 1 to 1.5 miles down the road at double pay; not while a gig is running). One or the other |
  | MOTEL | WAIT OUT THE WEATHER ($40: the sky clears; not when the weather is set on the setup screen, or when it is already fine) |
  | REST AREA | STRETCH YOUR LEGS (free: engine cooled) |

  - Stop on the right shoulder within about 150 ft of the stop (under 6 mph) to open its menu. Keys 1, 2,
    3, or tap; DRIVE ON (or Esc) leaves. The drive waits while it is open.
  - Fuel and repairs: short on cash, it does what your money covers, like the garage. A stop opens once
    and never during a chase. You never have to stop.
- **Police roadblocks (free drive only, Interceptors and Elite Pursuit Unit):** during a chase, every 40 to
  65 seconds (the first sooner), two cruisers with lights on park across two lanes about 2,000 ft ahead,
  on a fair stretch only. The message ROADBLOCK AHEAD - GAP ON THE LEFT/RIGHT says which outer lane is open.
  - The open lane and its shoulder are always clear. Roadblock cruisers never arrest you and are never
    pushed aside; hitting one is a crash.
  - Getting past shows THROUGH THE ROADBLOCK! They are removed once well behind you and when the chase ends.
- **Pay:** free drive pays less per minute than career jobs on purpose. Pickups are about $70 a minute,
  compared with $140 to $230 a minute for rookie jobs.

## 11. Career

- **The job board** has pages: ROOKIE, COURIER, DRIVER, ACE, LEGEND, NEON CITY, RIVALS and DAILY.
- **25 fixed jobs.** See the full list in Part 2.
- **Job types:**

  | Type | How it works |
  |---|---|
  | Delivery (time trial) | Reach the finish before the clock runs out. Time left adds to the score |
  | Checkpoint | Each gate adds time. Keep going until the clock hits zero |
  | Distance | Drive as far as possible in the time limit |
  | Survival | Last the full time in heavy traffic without wrecking. Near misses count double |
  | High speed | Stay above a speed. Below it, a meter drains (it refills as fast when you are back above). Empty meter = run over |
  | Police escape | A chase starts at about 75 mph or after 10 seconds. Escape before time runs out, or get busted |
  | Rival race | A delivery against a rival car. They reach the finish first, you lose |

- **Starting a job:** a 3-second countdown, then the run.
- **How a run ends:** complete, time up, wrecked, out of fuel, engine blown, busted, speed lost, escaped or
  beaten by the rival.
- **Score:** each run adds up points:

  | Part | Points |
  |---|---|
  | Distance | 0.5 per metre (about 800 per mile) |
  | Speed | 0.2 per km/h above 62 mph, each second |
  | Near miss | 100 each (200 in survival) |
  | Checkpoint | 1,500 each |
  | Time left | 80 per second (delivery), 40 per second in a survival win, 40 per second (police escape) |
  | Police escape | 4,000 |
  | Crash | -400 each |

- **Medals:** bronze, silver or gold, depending on the score.
  - Bronze pays the job's base pay. Silver pays 1.3 times as much, and gold 1.7 times.
  - The first time you clear a job, the pay is 1.25 times higher.
  - Replaying a cleared job pays 60%.
- **Reputation:** tier x 12, plus 4 for silver or 8 for gold, the first time you clear a job. Replays give
  about a quarter of that.
- **Ranks:** ROOKIE (0 reputation), COURIER (50), DRIVER (150), ACE (300) and LEGEND (500). Higher ranks open
  higher-tier jobs and make gigs pay more.
- **Roads unlock by reputation:**
  - Mountain and Countryside: 0
  - Forest: 50
  - Coastal: 90
  - Desert: 120
  - Night: 150
  - Neon City: 200
- **Car requirements:** some jobs need a minimum top speed, acceleration, handling, tank size or toughness.
  The board shows what is missing.
- **Blocked jobs:** you can't start a job with 75% damage or more, or with less than 10% fuel.
- **Bonus goal:** every job has one: hit no cars, make a set number of near misses, or reach a set speed.
  - The first time you manage it, you earn 25% extra pay and 4 extra reputation.
- **Win streak:** each job cleared in a row adds 10% pay, up to +50%. Failing a job resets the streak.
- **Daily jobs:** three each day.
  - Each is a different type of job on a different road, matched to your rank.
  - They pay 1.25 times as much.
  - Finishing all three in a day pays an extra $500.
  - A countdown shows the time until new ones appear.
- **Results screen:** shows the score breakdown, medal, pay, reputation, new unlocks, and any new high score.
  Options are RETRY, the job board, or the main menu.

### Personal bests

- **Kept for every job and arcade challenge:** best score, best medal, best finishing time (deliveries,
  races and the time trial; only finished runs with a medal count) and your last try.
- **A worse run never replaces a better one.** The last try is always updated.
- **Job board:** shows the best medal, best score, best time, how many times you've driven it, and the
  last try.
- **Results screen:** "FIRST RUN", "NEW BEST TIME! (WAS ...)", "NEW BEST SCORE! (WAS ...)", or your best
  and last score to compare against.

### Driving school

- **Optional**, from the main menu. Nobody is forced to take it, and any lesson can be picked from the list.
- **A loaner car:** every lesson uses a stock Vortex GT. Your own car, money, records and free drive are never
  touched. No fines, no tow charges.
- **Road:** Mountain Pass, clear daytime weather.
- **A step moves on only when you have done it.** A card at the top left says what to do, shows a live
  number (for example "34 / 60 MPH") and a progress bar. In the police lesson the card sits under the chase panel.
- **The lessons:**

| # | Lesson | What you do |
|---|---|---|
| 1 | Gas and brakes | Get up to 60 mph, then brake below 15 mph |
| 2 | Steering | Left lane, right lane, then 10 seconds on the road above 55 mph (the grass starts it over) |
| 3 | Traffic | Half a mile in light traffic without a crash (a crash starts the distance over) |
| 4 | Near misses | Three near misses in normal traffic |
| 5 | Manual gears | Manual gearbox: up to 3rd, 4th above 50 mph, back down to 3rd |
| 6 | Engine heat | Sit on the red until "engine hot", shift up and lift to cool it, then slow down and shift to 2nd |
| 7 | Fuel and damage | Start low on fuel and damaged; drive through a gas can, then a wrench |
| 8 | Police chases | A chase starts; get away. Busted starts the lesson over |

- **Passing a lesson** saves it, and the next one starts after a few seconds. The list marks passed lessons
  and opens on the first one not passed yet.
- **Pause (ESC, the pause button or START):** resume, SKIP LESSON (ENTER, or A on a gamepad) or QUIT SCHOOL
  (back to the lesson list; B on a gamepad).
- Your gearbox setting comes back after the manual lessons.

## 12. Rivals and the ending

- **Five rivals,** one per rank: DUSTY, VINNY VOLT, ROXY REDLINE, THE DUKE and NOVA.
  - Each has their own painted car, speech lines and road.
  - Rival races have their own music.
- **To race a rival you need two things:**
  - two jobs of that rival's tier already cleared
  - the previous rival beaten
- **How rivals drive:** they weave through traffic like you do. They slow down a little when far ahead, and
  push harder when you lead.
- **The ending:** beat all five to be crowned **KING OF THE ROAD**.
- **Rematches:** you can race each rival again, up to 5 times.
  - Each rematch makes them faster and pays 15% more.

## 12b. Milestone 2: more jobs, achievements, sponsors and the championship

### New job types (14 new jobs)

New kinds of job on the board. Each shows its type at the start of the rules line on the job board.

| Type | What you do |
|---|---|
| **STUNT** | Reach the finish, but you also need a number of near misses on the way. Too few at the line = NOT ENOUGH NEAR MISSES (no pay). The HUD counts them (NEAR MISSES 2/4). |
| **GETAWAY** | Reach the finish line with the police already chasing you. Busted = no pay. |
| **TIME ATTACK** | An empty road (no traffic at all), a tight clock. |
| **ENDURANCE** | A long run (4.3 to 6.2 miles) in bad weather. Watch fuel and heat. |
| **STREET RACE** (Underground tab) | Race a rival for money. You pay an entry fee at the start (not given back if you lose). Each one opens once you have beaten that rival in the Rivals tab. |

| Job | Tab | Type | Road | Notes |
|---|---|---|---|---|
| Show-Off Run | Rookie | Stunt | Countryside, sunset | 4 near misses, 1.2 mi |
| Bank Run Getaway | Courier | Getaway | Countryside | police level 1, 1.9 mi |
| Hill Climb | Courier | Time attack | Mountain Pass, sunset | 1.9 mi, no traffic |
| Daredevil Delivery | Driver | Stunt | Coastal Highway | 8 near misses |
| Storm Haul | Driver | Endurance | storm | 4.3 mi |
| Desert Getaway | Ace | Getaway | Desert Highway, night | police level 3, 3.1 mi |
| Coastal Time Attack | Ace | Time attack | Coastal Highway, night | no traffic |
| Iron Man | Legend | Endurance | fog | 6.2 mi |
| Thread the Needle | Legend | Stunt | | 15 near misses |
| Neon Getaway | Neon City | Getaway | Neon City, rain | rep 260 |
| Back-Road Bet | Underground | Street race vs DUSTY | Mountain Pass, night | entry $200 |
| Foggy Forest Duel | Underground | Street race vs VINNY VOLT | Forest Highway, fog | entry $450 |
| Rainy Coast Sprint | Underground | Street race vs ROXY REDLINE | Coastal Highway, rain | entry $900 |
| Desert Midnight | Underground | Street race vs THE DUKE | Desert Highway, night | entry $1,800 |

- The new jobs never appear as daily jobs, so the daily jobs for any date are the same as before.
- Underground races are optional: they are not needed to become King of the Road.

### Trophy Room (main menu)

Three tabs: ACHIEVEMENTS, SPONSORS and CHAMPIONSHIP. LEFT/RIGHT changes tab, ESC goes back.

**Achievements** (13). Each pays a one-time cash reward the moment you earn it, with a pop-up (on the results
screen, or on the next menu screen). Old saves get credit for what they already did (escapes, top speed,
rivals beaten, cars owned); the counters for clean jobs, night miles and nitro start at zero.

| Achievement | Goal | Reward |
|---|---|---|
| FIRST GEAR | Complete your first career job | $250 |
| GRADUATE | Pass all eight driving-school lessons | $500 |
| SPEED DEMON | Reach 150 mph | $2,000 |
| UNTOUCHABLE | Escape 10 police pursuits | $3,000 |
| CLEAN MACHINE | Complete 10 jobs without crashing | $2,000 |
| HIGHWAY LEGEND | Drive 100 miles | $2,500 |
| COLLECTOR | Own all six cars | $10,000 |
| FULLY LOADED | Max out every upgrade on one car | $3,000 |
| KING OF THE ROAD | Beat all five rivals | $10,000 |
| NIGHT RIDER | Drive 50 miles at night | $2,500 |
| DAREDEVIL | Get 100 near misses | $1,500 |
| STREET KING | Win every underground race | $4,000 |
| CHAMPION | Win the American Highway Championship | $5,000 |

**Sponsor contracts** (8). Sign up to 2 at once (ENTER or tap to sign; again to drop). Progress counts from
the moment you sign. Each pays once.

| Sponsor | Goal | Pays |
|---|---|---|
| LONGROAD OIL | Drive 50 miles | $1,500 |
| CLOSE CALL COLA | Get 40 near misses | $1,000 |
| NITRO WORKS | Grab 20 nitro pickups | $1,000 |
| ROAD KING TIRES | Complete 5 jobs without crashing | $1,500 |
| NIGHT OWL RADIO | Drive 20 miles at night | $1,200 |
| OUTLAW WHEELS | Escape the police 5 times | $2,500 |
| V8 PERFORMANCE | Win 3 races (rival, underground or championship) | $3,000 |
| TURBOTECH | Reach 160 mph (your best speed after signing) | $2,000 |

**Championship: the American Highway Championship.** Opens at reputation 150.

- Five races on five roads: Mountain Pass Sprint (1.9 mi), Countryside Grand Prix (2.5 mi, sunset), Coastal
  Highway Challenge (2.5 mi, rain), Desert Speed Run (3.1 mi), Neon City Final (3.1 mi).
- Four opponents: VINNY VOLT, ROXY REDLINE, THE DUKE and NOVA. The points leader races you on the road; the
  other three set times on the same road at their own pace (a little different each race). Your place comes
  from everyone's finishing times. The HUD shows your place live (for example 2ND PLACE).
- Points for each race: 25 / 18 / 15 / 12 / 10. Race cash: $1,500 / $900 / $600 / $300 / $150.
- Crash out, run out of fuel or time: no points for that race. Quitting a race does not count: you run it again.
- After race 5 the most points wins. Prizes: 1st $15,000, 2nd $6,000, 3rd $2,500. The prize is paid in full
  only when you beat your best finish so far; otherwise a quarter (so replaying is not a money farm).
- Progress is saved between races. START OVER resets the points.

## 13. Arcade mode

- **Six challenges,** each on its own road. See the table in Part 2.
- **Choosing a road:** each challenge's road can be changed on the menu.
- **High scores:** the top 5 scores are kept for each challenge.
- **Personal bests:** see "Personal bests" under Career; the time trial also shows its best finishing time.
- **Medal cash** is kept small on purpose: bronze $75, silver $125, gold $200.

### Ghost racing (Milestone 4)

- **Which races:** the arcade Time Trial, Checkpoint Rush and Long Haul, and career jobs of those three
  kinds (21 jobs). Not rival races, the championship or daily jobs.
- **Your ghost** is your best run on that challenge and road: the fastest finish for time trials, the
  furthest distance for checkpoint runs and long hauls. Each road keeps its own ghost.
- **On the road** it is a see-through pale-blue car with GHOST and its best (time or miles) above it. It
  is placed by how far your best run had got at that moment, so the gap you see is the real difference.
  It is only drawn: you can drive through it, and traffic and police ignore it.
- **At the finish** of a time trial: "1.4 S FASTER THAN YOUR GHOST" or "GHOST WINS BY ...". When a run
  beats the ghost, the results screen adds NEW GHOST SAVED.
- **Settings:** GHOST CAR on or off (on by default). Off still records, so your best is there when you
  turn it back on.
- **Storage:** one sample every quarter second (about 2 KB for a 2-mile run), at most 30 ghosts (the oldest
  go), in their own browser storage, not in the main save. They are not in the save export. RESET
  PROGRESS clears them.
- **Fair comparison:** the ghost belongs to one challenge on one road. Time trials have an empty road. Weather
  is the challenge's own, which may be random on some.

## 14. Garage

- **Showroom:** buy any of the six cars. You can own several and switch between them.
- **Workshop:** seven upgrades with 3 levels each:
  - engine: more speed and pickup
  - transmission: quicker shifts
  - tires: grip and braking
  - brakes: stops shorter
  - suspension: tougher, more grip
  - fuel tank: bigger tank
  - handling: sharper steering
- **Upgrade prices** depend on the car's price. Maxing every upgrade costs about the car's own price.
- **Stat bars and figures:** top speed, 0 to 60 mph time, stopping distance, handling, tank and toughness.
- **Upgrade preview:** with an upgrade selected, each bar shows the gain in green and the exact change
  (for example "+4 MPH", "-0.3 SEC", "-6 FT"). Upgrades themselves were not changed.
- **Best for / strong / weak:** one line under the bars says what the car is best for, plus up to two
  strengths and two weaknesses, worked out from the stock stats against the other five cars:
  - Vortex GT: balanced; strong toughness, grip
  - Night Hawk: handling; strong grip
  - Apex XR: handling; strong grip; weak tank, toughness
  - Thunder V8: acceleration; strong pickup, big tank; weak brakes, grip
  - Silverline Turbo: balanced; strong pickup; weak toughness
  - Phantom X: top speed; strong top speed, grip; weak toughness
- **Lifetime record per car** (showroom, for cars you own): miles, time driven, top speed, jobs done, rival
  races won, police escapes, crashes and near misses. Every drive counts (free drive, arcade, jobs). Repairs
  and upgrades never reset it.
- **Repair:** costs depend on the car's price and its damage.
  - Partial repair: if you can't afford all of it, you fix as much as your money allows.
  - **Free emergency patch-up:** if you can't even afford to get under the 75% job limit, the car is patched
    to 60% for free.
- **Gas up:** fuel costs $2 a litre (about $7.60 a gallon). Partial fills are allowed.
  - **Free emergency fuel:** if you are broke, you get 15% of a tank for free.
- **The result:** you can never get permanently stuck without money.
- Fuel level and damage stay on each car between drives.
- **Setup plans (Milestone 4):** upgrades are permanent purchases, so a preset is a plan to follow, not a
  swap. Each car can follow one plan (P in the workshop, or tap the plan strip):

  | Plan | Levels aimed for (engine, transmission, tires, brakes, suspension, tank, handling) | For |
  |---|---|---|
  | STREET SETUP | 2, 1, 2, 2, 1, 1, 2 (11 levels) | all-round |
  | HIGHWAY SETUP | 3, 3, 1, 1, 1, 3, 0 (12) | top speed and range |
  | HANDLING SETUP | 1, 1, 3, 3, 2, 0, 3 (13) | traffic and curves |
  | POLICE ESCAPE SETUP | 3, 2, 2, 1, 3, 1, 2 (14) | pickup and toughness |
  | MY SETUP | the levels you saved from a car with M | copying a setup you like to another car |

  - The strip under the stats shows the plan, levels done (for example 5/12), what the rest costs, and the
    next upgrade. That row gets a star, and the levels the plan still wants have yellow edges.
  - N buys the next upgrade through the normal shop at the normal price. Plans never refund, copy or skip
    anything, and choosing one costs nothing.
  - The next upgrade fills every first level the plan wants before any second level, in the plan's order.
  - Career job screens show which plan suits the job (SUITS: ...): police jobs the escape setup; speed jobs,
    long hauls and long deliveries the highway setup; rush hour and checkpoint jobs the handling setup;
    the rest the street setup.
- **Cockpit tab (Milestone 4):** a free cockpit look, the same in every car, with a live preview of your
  car's dash. Left and Right (or tap) change the selected row; it saves at once.

  | Row | Choices |
  |---|---|
  | GAUGE NEEDLES | STOCK (the car's own red), AMBER, GREEN, ICE BLUE, WHITE. The wheel's marker dot matches |
  | MIRROR CHARM | NONE, FUZZY DICE, PINE AIR FRESHENER, LUCKY HORSESHOE. Hangs under the left of the mirror |
  | DASH TOY | NONE, BOBBLE-HEAD DOG, HULA DANCER, LITTLE CACTUS. Stands on the left of the dash |

  - The charm leans out of a turn (up to about 28 degrees in a hard turn at speed, never past 40) with a
    springy overshoot, and settles on the straight. The dog's head nods when you speed up or brake, the
    hula dancer's skirt sways, the cactus wobbles.
  - There is no exterior paint: your own car is only ever seen from inside. It may come later if an
    outside camera or a replay is added.

## 15. Sound and music

- **Songs:** your own songs, set in `songs.json`:
  - 2 menu themes
  - a song for each road
  - chase music
  - rival-race music
  - They change with the situation and fade into each other.
- **Engine sounds** for each car type (V6, inline 6, flat 6, V8, turbo 4, V12) that follow the revs and
  gear changes.
- **Effects:**
  - tyre squeal, crashes, guardrail scrapes, and passing cars that whoosh by on the correct side
  - sirens, rain, thunder and wipers
  - countdown beeps, fanfares and menu sounds

## 16. Settings

- **Sound:** master, music and effects volume; sound on or off.
- **Driving and assists** (its own page): automatic or manual transmission, steering assist (off, light,
  strong), stability assist (off, on), ghost car on or off. The selected row's explanation shows below.
- **Touch controls:** auto, on or off; buttons or wheel steering; how see-through the buttons are.
- **Graphics:** quality (auto, high, medium or low), sharp-pixel mode, and fullscreen.
- **Keys:** change your key bindings, or reset them to default.
- **Save:** export it (copy), import it (paste), or reset progress (you must tap twice).

## 17. Saving

- **What is saved:** money, cars owned, upgrades, each car's fuel, damage and lifetime record, reputation,
  cleared jobs and medals, personal bests (best score, medal, time and last try), driving-school lessons passed, rival rematch levels, win
  streak, daily jobs, high scores, the saved free drive, the cockpit look, setup plans, each car's tyres,
  and settings (including the assists).
  Ghost recordings are kept separately (see Ghost racing).
- **Older saves** load fine: new records start empty or at zero, and earlier cleared jobs and high scores
  still count as your bests.
- **When:** automatically, in the browser.
- **Moving devices:** export your save as text and import it on another device.

## 18. Balance and testing facts

- **Automated tests:** the game has 812 of them. They cover driving, traffic, police, the economy, arcade,
  career, touch controls, audio and saving.
- **Playthrough test:** a computer driver plays every job on the real road, with traffic, police and rivals.
  - It wins every job at least 2 times in 3.
  - Two hard police jobs are designed to be won about 1 time in 3 by the bot: Elite Pursuit and Hologram
    Heist.
- **Full career:** the bot plays a whole career from a brand-new save. It reaches King of the Road in about
  37 job runs, or about 50 minutes of driving. It uses the Vortex GT, Night Hawk and Apex XR.

---

# PART 2: EXACT DATA TABLES (from the game's code)

Notes on the tables:
- **Toughness:** a multiplier that divides crash damage, so higher means tougher.
- **Handling:** 0 to 1.2, where higher is grippier.
- **Medal columns:** show the score needed for each medal.
- **Rival pace:** their steady cruise. They speed up by the "push" amount when you are ahead.

## CARS (stock)
| Car | Price | Top speed | 0-60 mph | Stop from 60 | Handling | Tank | Toughness | Engine | Redline |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Vortex GT | $12,000 | 134 mph | 4.7 s | 102 ft | 0.75 | 13 gal | 1.00x | V6 | 7000 rpm |
| Night Hawk | $24,000 | 146 mph | 4.2 s | 98 ft | 0.85 | 14 gal | 1.00x | I6 | 7500 rpm |
| Apex XR | $38,000 | 158 mph | 3.7 s | 93 ft | 0.95 | 13 gal | 0.90x | FLAT6 | 8200 rpm |
| Thunder V8 | $45,000 | 165 mph | 3.2 s | 103 ft | 0.62 | 20 gal | 1.30x | V8 | 6200 rpm |
| Silverline Turbo | $62,000 | 177 mph | 3.4 s | 89 ft | 0.85 | 16 gal | 1.00x | TURBO4 | 7800 rpm |
| Phantom X | $95,000 | 193 mph | 3.0 s | 82 ft | 1.00 | 17 gal | 0.80x | V12 | 9000 rpm |

## CARS fully upgraded (all 7 upgrades at level 3)
| Car | Top speed | 0-60 mph | Stop from 60 | Handling | Tank | Toughness | Cost of all upgrades |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Vortex GT | 148 mph | 3.2 s | 83 ft | 1.06 | 18 gal | 1.21x | $13,060 |
| Night Hawk | 161 mph | 2.9 s | 80 ft | 1.17 | 19 gal | 1.21x | $26,120 |
| Apex XR | 175 mph | 2.5 s | 75 ft | 1.20 | 17 gal | 1.09x | $41,340 |
| Thunder V8 | 182 mph | 2.1 s | 84 ft | 0.94 | 27 gal | 1.57x | $48,980 |
| Silverline Turbo | 196 mph | 2.2 s | 72 ft | 1.17 | 22 gal | 1.21x | $67,460 |
| Phantom X | 213 mph | 2.1 s | 66 ft | 1.20 | 23 gal | 0.97x | $103,380 |

## UPGRADE prices (level 1 / level 2 / level 3)
| Upgrade | Shop text | Vortex GT | Night Hawk | Apex XR | Thunder V8 | Silverline Turbo | Phantom X |
| --- | --- | --- | --- | --- | --- | --- | --- |
| ENGINE | MORE SPEED + PICKUP | $540 / $900 / $1,440 | $1,080 / $1,800 / $2,880 | $1,710 / $2,850 / $4,560 | $2,030 / $3,380 / $5,400 | $2,790 / $4,650 / $7,440 | $4,280 / $7,130 / $11,400 |
| TRANSMISSION | QUICKER SHIFTS | $430 / $720 / $1,150 | $860 / $1,440 / $2,300 | $1,370 / $2,280 / $3,650 | $1,620 / $2,700 / $4,320 | $2,230 / $3,720 / $5,950 | $3,420 / $5,700 / $9,120 |
| TIRES | GRIP + BRAKING | $290 / $480 / $770 | $580 / $960 / $1,540 | $910 / $1,520 / $2,430 | $1,080 / $1,800 / $2,880 | $1,490 / $2,480 / $3,970 | $2,280 / $3,800 / $6,080 |
| BRAKES | STOPS SHORTER | $290 / $480 / $770 | $580 / $960 / $1,540 | $910 / $1,520 / $2,430 | $1,080 / $1,800 / $2,880 | $1,490 / $2,480 / $3,970 | $2,280 / $3,800 / $6,080 |
| SUSPENSION | TOUGHER + GRIP | $360 / $600 / $960 | $720 / $1,200 / $1,920 | $1,140 / $1,900 / $3,040 | $1,350 / $2,250 / $3,600 | $1,860 / $3,100 / $4,960 | $2,850 / $4,750 / $7,600 |
| FUEL TANK | BIGGER TANK | $180 / $300 / $480 | $360 / $600 / $960 | $570 / $950 / $1,520 | $680 / $1,130 / $1,800 | $930 / $1,550 / $2,480 | $1,430 / $2,380 / $3,800 |
| HANDLING | SHARPER STEERING | $360 / $600 / $960 | $720 / $1,200 / $1,920 | $1,140 / $1,900 / $3,040 | $1,350 / $2,250 / $3,600 | $1,860 / $3,100 / $4,960 | $2,850 / $4,750 / $7,600 |

Full repair (0 to 100% damage) costs: Vortex GT $1,440, Night Hawk $2,880, Apex XR $4,560, Thunder V8 $5,400, Silverline Turbo $7,440, Phantom X $11,400.

## ROADS
| Road | Speed limit | Default time of day | Career unlock (reputation) | Weather chances (clear/cloudy/drizzle/rain/storm/fog) |
| --- | --- | --- | --- | --- |
| Mountain Pass | 65 mph | day | 0 | 36/18/12/12/8/14 |
| Desert Highway | 75 mph | day | 120 | 62/18/6/4/8/2 |
| Coastal Highway | 55 mph | day | 90 | 40/16/16/12/4/12 |
| Forest Highway | 65 mph | day | 50 | 32/18/18/16/6/10 |
| Countryside | 55 mph | day | 0 | 40/18/14/14/6/8 |
| Night Expressway | 75 mph | night | 150 | 40/18/14/14/6/8 |
| Neon City | 55 mph | night | 200 | 34/16/20/22/6/2 |

## TRAFFIC vehicles
| Vehicle | Size (L x W) | Speed range | How common (weight) |
| --- | --- | --- | --- |
| Sedan | 16 ft x 6 ft | 50-78 mph | 30 |
| Sports Car | 14 ft x 6 ft | 75-109 mph | 14 |
| Station Wagon | 16 ft x 6 ft | 47-71 mph | 18 |
| Delivery Van | 18 ft x 7 ft | 43-65 mph | 16 |
| Bus | 39 ft x 8 ft | 37-56 mph | 8 |
| Semi Truck | 49 ft x 8 ft | 37-59 mph | 14 |

## POLICE levels
| Level | Name | Cruiser top speed | Max cruisers | Seconds close to bust you | Blocking chance /s | Heat gain | Escape reward | Bust fine |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Highway Patrol | 121 mph | 1 | 4.5 | 0 | 0.8x | $500 | $300 |
| 2 | State Troopers | 142 mph | 2 | 4 | 0.12 | 1x | $1,200 | $700 |
| 3 | Interceptors | 160 mph | 3 | 3.4 | 0.25 | 1.2x | $2,500 | $1,500 |
| 4 | Elite Pursuit Unit | 180 mph | 4 | 3 | 0.4 | 1.5x | $5,000 | $3,000 |

## ARCADE challenges
| Challenge | Road | Time | Rules | Traffic | Bronze / Silver / Gold score |
| --- | --- | --- | --- | --- | --- |
| Time Trial | Mountain Pass | 95 s | Reach the finish line 1.9 miles away before time runs out. The more time you have left, the better the medal. Finish 1.9 mi. | easy | 3000 / 3900 / 5200 |
| Checkpoint Rush | Desert Highway | 50 s | Every checkpoint adds time. Keep it going until the clock hits zero. Gate every 3280 ft adds 16 s. | normal | 4500 / 9000 / 16000 |
| Long Haul | Countryside | 150 s | Drive as far as you can in 150 seconds. | normal | 3000 / 5200 / 9000 |
| Rush Hour | Night Expressway | 90 s | Heavy traffic. Survive 90 seconds without wrecking the car. Near misses pay double. | extreme | 1200 / 3200 / 8500 |
| Redline | Coastal Highway | 120 s | Get above 90 mph and stay there. Slow down and the speed meter drains: run it dry and it is over. Stay above 90 mph; meter 12 s. | easy | 2500 / 4000 / 6300 |
| Hot Pursuit | Forest Highway | 120 s | The police are right behind you. Lose them within 2 minutes. Get busted and it is over. Police level 2, cruisers 93 mph. | normal | 4500 / 7800 / 8700 |

## CAREER ranks
| Rank | Reputation needed |
| --- | --- |
| ROOKIE | 0 |
| COURIER | 50 |
| DRIVER | 150 |
| ACE | 300 |
| LEGEND | 500 |

## CAREER jobs (all of them)
| # | Chapter | Job | Client | Type | Road | Tier / rep needed | Time | Traffic | Car needs | Bronze pay | Medals (score) | Bonus goal | Description |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | ROOKIE | Pizza Express | LUIGI'S PIZZERIA | time_trial (1.2 mi) | Mountain Pass | 1 / 0 | 69 s | easy | - | $400 | 2000/2680/3520 | 3 NEAR MISSES | A hot order needs to cross the mountain before it goes cold. 1.2 miles, no excuses. |
| 2 | ROOKIE | Mail Run | POSTAL SERVICE | checkpoint (gate every 2624 ft +11s) | Countryside | 1 / 0 | 45 s | easy | - | $450 | 6000/10500/15000 | HIT NO CARS | Hit every checkpoint to keep the sorting office on schedule. |
| 3 | ROOKIE | Weekend Cruise | RICH TOURIST | distance | Countryside | 1 / 0 | 90 s | easy | - | $350 | 2000/3300/4800 | REACH 115 MPH | Show a visitor the countryside. Cover as much road as you can in 90 seconds. |
| 4 | COURIER | Parts Delivery | GARAGE 9 | time_trial (1.9 mi) | Forest Highway | 2 / 50 | 98 s | normal | top speed 124 mph | $900 | 3000/4140/5460 | REACH 118 MPH | A race team needs a gearbox at the finish of the forest road. 1.9 miles. |
| 5 | COURIER | Rush Hour Courier | DOWNTOWN LEGAL | survival | Mountain Pass | 2 / 50 | 60 s | hard | - | $950 | 1000/1700/3900 | 8 NEAR MISSES | Weave through heavy traffic with documents on the seat. Survive 60 seconds. |
| 6 | COURIER | Patrol Dodge | NO QUESTIONS ASKED | police_escape (police L1 (90 mph cruisers)) | Forest Highway | 2 / 50 | 120 s | normal | - | $1,000 | 4500/7700/8700 | HIT NO CARS | Highway Patrol is already behind you. Lose them in the forest. |
| 7 | DRIVER | Overnight Freight | NIGHTHAULER INC | time_trial (2.5 mi) | Night Expressway | 3 / 150 | 126 s | normal | tank 15 gal | $1,800 | 4000/5680/7520 | 8 NEAR MISSES | A long night run on the expressway. You will want a big tank. 2.5 miles. |
| 8 | DRIVER | Coastal Express | SEASIDE HOTEL | high_speed (stay above 99 mph, meter 20s) | Coastal Highway | 3 / 150 | 110 s | easy | top speed 143 mph | $1,900 | 2500/4200/6000 | 5 NEAR MISSES | Keep above 100 mph along the coast to make the dinner reservation. |
| 9 | DRIVER | Desert Dash | DUSTY'S PARTS | checkpoint (gate every 3280 ft +16s) | Desert Highway | 3 / 150 | 50 s | normal | acceleration 24 | $1,700 | 4500/10000/17000 | HIT NO CARS | Gate to gate across the desert. You need a car that jumps off the line. |
| 10 | ACE | Mountain Pass Race | ALPINE RACING CLUB | time_trial (2.5 mi) | Mountain Pass | 4 / 300 | 128 s | hard | handling 0.85 | $3,200 | 4000/5840/7760 | 8 NEAR MISSES | Twisty and tight. 2.5 miles against a hard clock, in heavy traffic. Handling matters. |
| 11 | ACE | Interceptor Evasion | ANONYMOUS CLIENT | police_escape (police L3 (99 mph cruisers)) | Forest Highway | 4 / 300 | 120 s | normal | top speed 152 mph | $3,400 | 4500/7800/9200 | HIT NO CARS | Interceptors are on you. Run for the forest and lose them. |
| 12 | ACE | Desert Marathon | EXPEDITION CO. | distance | Desert Highway | 4 / 300 | 200 s | normal | tank 17 gal | $3,000 | 4000/6000/12000 | 15 NEAR MISSES | The longest haul: 200 seconds across the desert with only one tank. |
| 13 | LEGEND | Redline Royale | THE SYNDICATE | high_speed (stay above 103 mph, meter 22s) | Coastal Highway | 5 / 500 | 120 s | easy | top speed 168 mph | $6,000 | 3000/4800/7000 | REACH 155 MPH | Stay above 103 mph on the coast. Only the fastest cars survive this. |
| 14 | LEGEND | Elite Pursuit | FEDERAL TASK FORCE | police_escape (police L4 (111 mph cruisers)) | Mountain Pass | 5 / 500 | 120 s | normal | top speed 199 mph | $6,500 | 4500/8000/9500 | HIT NO CARS | The Elite Pursuit Unit wants you. Only a tuned supercar can outrun them. |
| 15 | LEGEND | Grand Tour | MAGAZINE TEST DRIVE | time_trial (3.7 mi) | Night Expressway | 5 / 500 | 184 s | hard | top speed 171 mph, handling 0.95, toughness 1.15 | $5,800 | 6000/9000/12000 | 12 NEAR MISSES | Nearly four hard miles at night. Fast, tough and grippy: the ultimate road test. |
| 16 | NEON CITY | Synthwave Special | FM 87.5 NEON | time_trial (2.2 mi) | Neon City | 3 / 200 | 112 s | normal | - | $2,200 | 3500/4970/6580 | 8 NEAR MISSES | The midnight DJ left the master tape at home. 2.2 miles to the station before the song ends. |
| 17 | NEON CITY | Token Run | PIXEL PALACE ARCADE | checkpoint (gate every 3280 ft +16s) | Neon City | 3 / 220 | 50 s | normal | - | $2,100 | 4500/10000/17000 | HIT NO CARS | Every arcade in the city is out of tokens. Hit the gates and keep the machines humming. |
| 18 | NEON CITY | Midnight Rush | CLUB LASER | survival | Neon City | 4 / 300 | 75 s | extreme | - | $3,800 | 1000/2700/7000 | 12 NEAR MISSES | The band is stuck across town and the streets are packed. Survive 75 seconds of the worst traffic in the city. |
| 19 | NEON CITY | Hologram Heist | A VOICE ON THE PHONE | police_escape (police L3 (101 mph cruisers)) | Neon City | 4 / 300 | 120 s | normal | top speed 152 mph | $4,000 | 4500/7800/9200 | HIT NO CARS | Do not ask what is in the case. Interceptors already know. Lose them under the lights. |
| 20 | NEON CITY | Grid Runner | MEGACORP | high_speed (stay above 103 mph, meter 22s) | Neon City | 5 / 500 | 120 s | easy | top speed 168 mph | $7,000 | 3000/4800/7000 | REACH 155 MPH | A data chip that melts if you drop below 103 mph. Light up the grid. |
| 21 | RIVALS | Race: DUSTY | DUSTY | time_trial (1.2 mi; vs rival) | Countryside | 1 / 0 | 69 s | easy | - | $700 | 2000/2680/3520 | HIT NO CARS | "You call that thing a car, rookie?" |
| 22 | RIVALS | Race: VINNY VOLT | VINNY VOLT | time_trial (1.6 mi; vs rival) | Forest Highway | 2 / 50 | 83 s | normal | - | $1,500 | 2500/3450/4550 | HIT NO CARS | "Nobody out-runs me in these woods." |
| 23 | RIVALS | Race: ROXY REDLINE | ROXY REDLINE | time_trial (1.9 mi; vs rival) | Coastal Highway | 3 / 150 | 97 s | normal | - | $2,800 | 3000/4260/5640 | HIT NO CARS | "Try to keep me in sight, sweetheart." |
| 24 | RIVALS | Race: THE DUKE | THE DUKE | time_trial (2.5 mi; vs rival) | Desert Highway | 4 / 300 | 124 s | normal | - | $5,000 | 4000/5840/7760 | HIT NO CARS | "This desert belongs to me." |
| 25 | RIVALS | Race: NOVA | NOVA | time_trial (3.1 mi; vs rival) | Neon City | 5 / 500 | 155 s | hard | - | $12,000 | 5000/7500/10000 | HIT NO CARS | "Neon City has one queen. Prove me wrong." |

## RIVALS
| Rival | Cruising pace | Push when you lead | Intro line | When you win | When you lose |
| --- | --- | --- | --- | --- | --- |
| DUSTY | 74 mph | 16% | You call that thing a car, rookie? | Beginner's luck. Had to be. | Go back to delivering pizza! |
| VINNY VOLT | 75 mph | 20% | Nobody out-runs me in these woods. | You have got some spark, kid. | Shocking, isn't it? |
| ROXY REDLINE | 76 mph | 24% | Try to keep me in sight, sweetheart. | Okay. That was actually fast. | Wave goodbye to my tail lights! |
| THE DUKE | 77 mph | 28% | This desert belongs to me. | The crown of the desert is yours. | Bow to the Duke. |
| NOVA | 78 mph | 32% | Neon City has one queen. Prove me wrong. | Long live the new king of the road. | The city lights shine for me alone. |

