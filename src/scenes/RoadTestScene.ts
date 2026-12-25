import Phaser from 'phaser';
import { SceneKeys, Colors, FONT } from '../core/config';
import { RoadRenderer } from '../road/RoadRenderer';
import { roadEdges } from '../road/RoadLayout';
import { BackdropBlender } from '../road/BackdropRenderer';
import { OVERPASS_ART, OVERPASS_BRIDGE, createOverpassTextures } from '../road/Overpass';
import { SceneryRenderer } from '../road/SceneryRenderer';
import { PoliceManager } from '../police/PoliceManager';
import { PursuitHud } from '../UI/PursuitHud';
import { TouchControls, isTouchDevice } from '../controls/TouchControls';
import { getSettings, updateSettings } from '../save/Settings';
import { QualityManager } from '../systems/QualityManager';
import { ArcadeSession, UNITS_PER_METRE_DRIVEN } from '../arcade/ArcadeSession';
import { ARCADE_MEDAL_PAY, ChallengeDef, getChallenge } from '../arcade/Challenges';
import { ArcadeHud } from '../UI/ArcadeHud';
import { GATE_ART, GateKind, clearGates, createGateTextures, placeGate } from '../arcade/Gates';
import { recordScore } from '../economy/Profile';
import { compareLine, recordRun } from '../economy/Records';
import { addDrive, emptyStats } from '../economy/VehicleStats';
import { JobDef } from '../career/Jobs';
import { FreeGigs } from '../systems/FreeGigs';
import { GigHud } from '../UI/GigHud';
import { sceneryHit } from '../road/SceneryCollision';
import { AREA_SLOTS, areaAt, buildArea, buildEndless, endlessDifficulty, gigPayFactor, nextEnv, setArea } from '../road/environments/EndlessRoad';
import { RadioHud } from '../UI/RadioHud';
import { RADIO } from '../audio/SongPlayer';
import { rankFor } from '../career/Career';
import { DEFAULT_FREE_SETUP, FreeSetup, freeRoadPool, freeStartEnv, freeTraffic } from '../systems/FreeSetup';
import { findJob, finishJob } from '../career/Daily';
import { RivalCar } from '../career/RivalCar';
import { RivalDef, getRival } from '../career/Rivals';
import { makeRivalArt } from '../career/rivalArt';
import { payFor, streakBonus, rematchLevel, rematchRival } from '../career/Career';
import { DynamicWeather } from '../systems/DynamicWeather';
import { AnimalKind, RoadEvents, RoadEvent, STOP_INFO, ServiceStop, fairStretch } from '../systems/RoadEvents';
import { EVENT_SCENERY_ART, EVENT_TRAFFIC_ART, createEventTextures } from '../road/EventArt';
import { Windshield } from '../UI/Wipers';
import { WeatherRenderer, lerpWeather, weatherForTime } from '../road/WeatherRenderer';
import { DEFAULT_ROAD_CONFIG } from '../road/TestTrack';
import { ENVIRONMENTS, sceneryTexturesOf } from '../road/environments/Environments';
import { Environment, SceneryArt, TimeOfDay } from '../road/environments/EnvironmentTypes';
import { World, applyPalettes, blendAt, buildWorld } from '../road/environments/WorldBuilder';
import { InputManager } from '../controls/InputManager';
import { DrivingModel, DrivingState, ENGINE_HOT, ENGINE_NORMAL_TEMP, REFERENCE_SPEED_KPH } from '../systems/DrivingModel';
import { LESSONS, LessonRun, passLesson } from '../systems/DrivingSchool';
import { recordDrive, unlockedLines } from '../career/Progress';
import { RACE_PAY, champEventDef, fieldRival, finishRound, livePlace } from '../career/Championship';
import { queueToasts } from '../UI/Toasts';
import { applyUpgrades } from '../economy/VehicleTuning';
import { noUpgrades } from '../economy/UpgradeData';
import { VEHICLES, getVehicle } from '../vehicles/VehicleRoster';
import { getProfile } from '../economy/currentProfile';
import { GhostRecorder, GhostRun, ghostAt, ghostEligible, ghostKey } from '../systems/Ghost';
import { ghostStore } from '../save/ghostStore';
import { FUEL_PRICE_PER_LITRE, addMoney, effectiveSpec, fuelLevel, fullRepairCost, gasUp, gasUpCost, owns, repair, setDamage, setFuel } from '../economy/Profile';
import { PICKUP_VALUE, PickupKind, PickupManager, pickupPlanFor } from '../pickups/PickupManager';
import { PickupRenderer } from '../pickups/PickupRenderer';
import { CockpitView } from '../UI/CockpitView';
import { TrafficCar, TrafficManager, forMirror } from '../traffic/TrafficManager';
import { TrafficRenderer, TrafficArtInfo } from '../traffic/TrafficRenderer';
import { DIFFICULTY, DifficultyName, UNITS_PER_METRE } from '../traffic/TrafficData';
import { audio } from '../audio/AudioManager';
import { saveManager } from '../save/SaveManager';
import { MuteButton } from '../UI/MuteButton';
import { DriveAudio, EngineInit } from '../audio/DriveAudio';
import { buildDriveFrame } from '../audio/driveFrame';
import { kphToMph, mphToKph, litresToGallons, fmtMiles } from '../systems/units';

// Phaser names digit keys with words.
const DIGIT_KEYS = ['ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX'];
const DIFFICULTIES: DifficultyName[] = ['easy', 'normal', 'hard', 'extreme'];
/** Time-of-day override cycle; null lets each environment use its own default (the night expressway is at night). */
const TIME_CYCLE: Array<TimeOfDay | null> = [null, 'day', 'sunset', 'night', 'storm'];

interface WorldChoice {
  id: string;
  label: string;
  envs: Environment[];
}
/** Each environment on its own, plus the whole journey chained together to show the transitions. */
/** Shades between a clear and an overcast road (small enough steps not to be seen). */
const GLOOM_STEPS = 40;

const randomSeed = (): number => Math.floor(Math.random() * 0x100000000);

const WORLDS: WorldChoice[] = [
  ...ENVIRONMENTS.map((e) => ({ id: e.id, label: e.name, envs: [e] })),
  { id: 'journey', label: 'Journey', envs: ENVIRONMENTS },
];

/**
 * Drive test bed (Milestones 3-7): the road renderer, driving model, cockpit, traffic and environments together.
 * B cycles environments (and the chained journey), T the time of day.
 */
export class RoadTestScene extends Phaser.Scene {
  private cfg = DEFAULT_ROAD_CONFIG;
  private road!: RoadRenderer;
  private world!: World;
  private backdrop!: BackdropBlender;
  private scenery!: SceneryRenderer;
  private weather!: WeatherRenderer;
  private sky!: DynamicWeather;
  private windshield!: Windshield;
  private wetWarned = false;
  /** How wet the road looks: soaks quickly, dries slowly. */
  private roadWet = 0;
  /** Overcast step the road colours were last made for. */
  private gloomStep = 0;
  private sceneryArt: Record<string, SceneryArt> = {};
  private gfx!: Phaser.GameObjects.Graphics;
  private hudGfx!: Phaser.GameObjects.Graphics;
  private hud!: Phaser.GameObjects.Text;
  private drive!: InputManager;
  private model!: DrivingModel;
  private worldIndex = 0;
  private timeIndex = 0;
  private lastZone = -1;
  private autoThrottle = false;
  private flash = 0;
  private cockpit!: CockpitView;
  private debugHud = false;
  private hint!: Phaser.GameObjects.Text;
  private shake = 0;
  private signal: -1 | 0 | 1 = 0;
  private signalTurned = false;
  private rearDemo = false;
  private rearDist = 600;
  private traffic!: TrafficManager;
  private trafficView!: TrafficRenderer;
  private pickups!: PickupManager;
  private pickupView?: PickupRenderer;
  private trafficOn = true;
  private police!: PoliceManager;
  private policeView!: TrafficRenderer;
  private pursuitHud!: PursuitHud;
  private lawOn = true;
  private fromGarage = false;
  /** Arcade state (undefined in free drive / developer mode). */
  private challengeDef?: ChallengeDef;
  private startEnvId?: string;
  /** Endless free drive: the options it was started with, and where it has got to. */
  private freeOpts?: { cops: boolean };
  /** Free drive: the road, weather, time and traffic picked on the menu. */
  private freeSetup: FreeSetup = DEFAULT_FREE_SETUP;
  private endless = false;
  /** Areas driven through before this one (0 = the first area). */
  private stage = 0;
  private areaSlot = 0;
  /** The area slot whose next area has already been built. */
  private areaPreparedFor = -1;
  private earnedBefore = 0;
  private startDistanceM = 0;
  private job?: JobDef;
  private arcade?: ArcadeSession;
  private rival?: RivalCar;
  private rivalView?: TrafficRenderer;
  private rivalTag?: Phaser.GameObjects.Text;
  private arcadeHud?: ArcadeHud;
  private escapeCount = 0;
  /** This drive's time at the wheel and top speed, for the car's lifetime stats; saved once per drive. */
  private driveSeconds = 0;
  /** This drive's metres at night and nitro grabbed (achievements and contracts). */
  private driveNightM = 0;
  private driveBoosts = 0;
  /** A championship race (the event comes from the saved championship). */
  private champ = false;
  private driveTopKph = 0;
  private statsSaved = false;
  /** Cash picked up off the road this drive. */
  private runCash = 0;
  /** Free drive side gigs, and metres driven (for them). */
  private gigs?: FreeGigs;
  private gigHud?: GigHud;
  private radioHud?: RadioHud;
  private freeM = 0;
  private paused = false;
  /** Driving school: the lesson being driven (undefined otherwise). */
  private school?: LessonRun;
  private schoolIndex = -1;
  private schoolCard?: Phaser.GameObjects.Text;
  private schoolBar?: Phaser.GameObjects.Graphics;
  /** Seconds on the current step; seconds until the next lesson loads; seconds until the police reset after a bust. */
  private schoolT = 0;
  private schoolNext = 0;
  private schoolRetry = 0;
  private schoolGot = { fuel: false, repair: false };
  private schoolPad = { a: false, b: false };
  private pauseText?: Phaser.GameObjects.Text;
  private finishTimer = 0;
  private touch?: TouchControls;
  private quality = new QualityManager('high', false);
  private pauseButtons: Phaser.GameObjects.Text[] = [];
  private vehicleId = VEHICLES[0].id;
  private driveAudio!: DriveAudio;
  private engineInit!: EngineInit;
  private lastCountInt = -1;
  /** Scenery textures the current road uses (their smoothed close-up versions are built in the background). */
  private worldSceneryKeys: string[] = [];
  private policeLevel = 2;
  private diffIndex = 1;
  private popup!: Phaser.GameObjects.Text;
  private popupTime = 0;
  /** Free drive: road events and gas stations (see RoadEvents), and what they put beside the road. */
  private roadEvents?: RoadEvents;
  private eventView?: TrafficRenderer;
  /** Ghost racing: this run's recorder, your best run (if any) and the see-through car that replays it. */
  private ghostRec?: GhostRecorder;
  private ghostRun: GhostRun | null = null;
  private ghostKey = '';
  private ghostCar?: TrafficCar;
  private ghostView?: TrafficRenderer;
  private ghostTag?: Phaser.GameObjects.Text;
  private eventScenery: { index: number; item: { texture: string; x: number; scale: number; flip?: boolean } }[] = [];
  private eventCooldown = 0;
  /** Roadside scenery moved out of the way of a stop, put back once it is behind you. */
  private stationCleared: { seg: { scenery: { texture: string; x: number; scale: number; flip?: boolean }[] }; items: { texture: string; x: number; scale: number; flip?: boolean }[] }[] = [];
  private stormWarned = false;
  /** The gas-station menu (open while stopped beside a station). */
  private stationPanel: Phaser.GameObjects.GameObject[] = [];
  private stationOpen = false;
  /** Steam/smoke puffs from under the hood (overheating, blown engine). */
  private steamGfx!: Phaser.GameObjects.Graphics;
  private puffs: { x: number; y: number; r: number; vx: number; vy: number; life: number; max: number; dark: boolean }[] = [];
  private puffClock = 0;
  /** Seconds before another crash into roadside things counts (scraping along one is one crash). */
  private sceneryCooldown = 0;
  /** Crashes into roadside things this drive (count as crashes in arcade scoring). */
  private sceneryCrashes = 0;
  /** Seconds stopped with an empty tank (free drive tows the car and adds a little gas). */
  private dryStill = 0;
  /** Seconds stopped with a blown engine (free drive tows the car after a moment). */
  private blownStill = 0;
  private zoneBanner!: Phaser.GameObjects.Text;
  private zoneBannerTime = 0;

  constructor() {
    super(SceneKeys.RoadTest);
  }

  init(data?: { fromGarage?: boolean; challengeId?: string; jobId?: string; envId?: string; free?: { cops: boolean }; school?: number; champ?: boolean }): void {
    this.fromGarage = !!data?.fromGarage;
    const champRun = data?.champ ? getProfile().championship.run : null;
    this.champ = !!champRun;
    // Driving school: a lesson on the quiet mountain road, nothing else (no job, challenge or free drive).
    this.schoolIndex = data?.school !== undefined && LESSONS[data.school] ? data.school : -1;
    if (this.schoolIndex >= 0) data = { envId: 'mountain' };
    this.freeOpts = data?.challengeId || data?.jobId || champRun ? undefined : data?.free;
    this.job = data?.jobId ? findJob(data.jobId) : undefined;
    this.challengeDef = champRun ? champEventDef(champRun) : this.job ? this.job.challenge : data?.challengeId ? getChallenge(data.challengeId) : undefined;
    this.startEnvId = data?.envId ?? this.challengeDef?.env;
    // Endless free drive: carries on from the saved drive (the free-drive menu sets up a new one).
    const fd = this.freeOpts ? getProfile().freeDrive : null;
    this.endless = !!fd;
    this.freeSetup = fd ? getSettings().freeSetup : DEFAULT_FREE_SETUP;
    if (fd) {
      this.stage = fd.stage;
      this.startEnvId = freeStartEnv(this.freeSetup, fd.envId);
      this.earnedBefore = fd.earned;
      this.startDistanceM = fd.distanceM;
    }
  }

  /** The car as the player has it: upgrades applied, and the damage it has carried over from earlier drives. */
  /** The car as saved: upgrades, damage and the fuel left from the last drive (cars you do not own: full tank). */
  private playerCar(id: string): { spec: ReturnType<typeof effectiveSpec>; damage: number; fuel: number } {
    const p = getProfile();
    const spec = effectiveSpec(p, id);
    return { spec, damage: owns(p, id) ? p.vehicles[id].damage : 0, fuel: (owns(p, id) ? fuelLevel(p, id) : 1) * spec.fuelCapacity };
  }

  /** Writes the car's damage and fuel back to the save. */
  private saveCarState(): void {
    const p = getProfile();
    const s = this.model.state;
    setDamage(p, this.vehicleId, s.damage);
    setFuel(p, this.vehicleId, s.fuel / this.model.vehicle.fuelCapacity);
  }

  create(): void {
    // The school lends you a stock starter car, so your own car's fuel, damage and record are never touched.
    this.vehicleId = this.schoolIndex >= 0 ? 'vortex_gt' : getProfile().selectedVehicle;
    this.school = this.schoolIndex >= 0 ? new LessonRun(this.schoolIndex) : undefined;
    this.schoolT = 0;
    this.schoolNext = 0;
    this.schoolRetry = 0;
    this.worldIndex = Math.max(0, WORLDS.findIndex((w) => w.id === this.startEnvId));
    this.arcade = undefined;
    this.rival = undefined;
    this.rivalView = undefined;
    this.rivalTag = undefined;
    this.ghostRec = undefined;
    this.ghostRun = null;
    this.ghostCar = undefined;
    this.ghostView = undefined;
    this.ghostTag = undefined;
    this.escapeCount = 0;
    this.driveSeconds = 0;
    this.driveTopKph = 0;
    this.driveNightM = 0;
    this.driveBoosts = 0;
    this.statsSaved = false;
    this.runCash = 0;
    this.gigs = undefined;
    this.gigHud = undefined;
    this.radioHud = undefined;
    this.paused = false;
    this.pauseButtons = [];
    this.areaSlot = 0;
    this.areaPreparedFor = -1;
    this.finishTimer = 0;
    this.timeIndex = 0;
    this.diffIndex = 1;
    this.trafficOn = true;
    this.autoThrottle = false;
    this.flash = 0;
    this.lastZone = -1;
    this.lawOn = true;
    this.policeLevel = 2;

    // Scenery scale metadata (only entries with a real-world scale are objects).
    const meta = this.cache.json.get('scenery_meta') as { assets: Record<string, { w: number; h: number; pxPerMetre: number | null }> };
    this.sceneryArt = {};
    for (const [key, a] of Object.entries(meta.assets)) if (a.pxPerMetre) this.sceneryArt[key] = { w: a.w, h: a.h, pxPerMetre: a.pxPerMetre };
    Object.assign(this.sceneryArt, GATE_ART);
    createGateTextures(this);
    Object.assign(this.sceneryArt, OVERPASS_ART);
    createOverpassTextures(this);
    Object.assign(this.sceneryArt, EVENT_SCENERY_ART);
    createEventTextures(this);

    this.backdrop = new BackdropBlender(this, this.cfg.horizonY);
    this.gfx = this.add.graphics().setDepth(1);
    // Under the cockpit (depth 20) so puffs only show through the windshield, as if rising off the hood.
    this.steamGfx = this.add.graphics().setDepth(17.6);
    this.puffs = [];
    this.blownStill = 0;
    this.dryStill = 0;
    this.sceneryCooldown = 0;
    this.sceneryCrashes = 0;
    this.weather = new WeatherRenderer(this, this.cfg.horizonY);
    // Free drive time of day and weather: as picked on the menu (or each road's own, and changing weather).
    if (this.endless && this.freeSetup.time !== 'auto') this.timeIndex = Math.max(0, TIME_CYCLE.indexOf(this.freeSetup.time));
    if (this.school) this.timeIndex = TIME_CYCLE.indexOf('day');
    const freeWeather = this.school ? 'clear' : this.endless && this.freeSetup.weather !== 'random' ? this.freeSetup.weather : undefined;
    this.sky = new DynamicWeather(WORLDS[this.worldIndex].envs[0].id, Math.random, this.challengeDef?.weather ?? freeWeather);
    this.windshield = new Windshield(this);
    this.wetWarned = false;
    this.roadWet = this.sky.rain;
    this.pursuitHud = new PursuitHud(this);
    const lessonSetup = this.school?.lesson.setup;
    const car = lessonSetup
      ? (() => { const spec = applyUpgrades(getVehicle(this.vehicleId), noUpgrades()); return { spec, damage: lessonSetup.damage, fuel: lessonSetup.fuel * spec.fuelCapacity }; })()
      : this.playerCar(this.vehicleId);
    this.model = new DrivingModel(car.spec, roadEdges(this.cfg.lanes), 1, car.fuel, car.damage);
    // Optional assists from Settings (off unless chosen) and the car's fitted tyres (stock unless changed).
    this.model.assists = { steer: getSettings().steerAssist, stability: getSettings().stabilityAssist };
    this.model.tire = this.schoolIndex >= 0 ? 'allseason' : getProfile().vehicles[this.vehicleId]?.tire ?? 'allseason';
    // Automatic or manual is a Settings choice (there is no switch while driving).
    this.model.transmission.mode = lessonSetup ? lessonSetup.gearbox === 'manual' ? 'manual' : 'auto' : getSettings().transmission;
    // The tank carries over from the last drive: warn when it is low.
    const startFuel = car.fuel / car.spec.fuelCapacity;
    if (startFuel < 0.2 && !this.school) this.time.delayedCall(1800, () => this.showPopup(startFuel < 0.01 ? 'TANK EMPTY - GAS UP IN THE GARAGE' : 'LOW FUEL - GAS UP IN THE GARAGE', '#ff9a4a'));
    audio.attach();
    this.engineInit = this.makeEngineInit(car.spec, this.vehicleId);
    this.driveAudio = new DriveAudio(this.engineInit);
    this.lastCountInt = -1;
    audio.playMusic(null);
    audio.duckMusic(0.5);

    this.popup = this.add.text(480, 104, '', { fontFamily: FONT, resolution: 2, fontSize: '28px', fontStyle: 'bold', color: Colors.yellow, stroke: '#000000', strokeThickness: 4 }).setOrigin(0.5).setDepth(30).setVisible(false);
    this.zoneBanner = this.add.text(480, 140, '', { fontFamily: FONT, resolution: 2, fontSize: '22px', fontStyle: 'bold', color: Colors.white, stroke: '#000000', strokeThickness: 4 }).setOrigin(0.5).setDepth(30).setVisible(false);
    this.popupTime = 0;
    this.cockpit = new CockpitView(this, getVehicle(this.vehicleId), 20, getProfile().cockpit);
    this.hudGfx = this.add.graphics().setDepth(39);
    this.hud = this.add.text(8, 6, '', { fontFamily: FONT, resolution: 2, fontSize: '14px', color: Colors.white, backgroundColor: '#000000aa', lineSpacing: 2 }).setDepth(40);
    this.hint = this.add
      .text(8, 520, 'W/UP gas  S/DOWN brake  A/D steer  SHIFT/Z gears  M auto/manual  1-6 car  R repair  Q/E signals  K traffic level  N traffic  L police  Y police level  F force pursuit  B environment  T time  P rear car  H debug  SPACE cruise  ESC menu', {
        fontFamily: FONT, resolution: 2, fontSize: '11px', color: Colors.grey, backgroundColor: '#000000aa',
      })
      .setDepth(40);
    this.hud.setVisible(false);

    this.loadWorld(this.worldIndex);

    this.drive = new InputManager();
    // Touch controls: shown automatically on touch devices (or always/never by setting); multitouch.
    const settings = getSettings();
    const onTouchDevice = isTouchDevice();
    this.touch = new TouchControls(this, settings.steerMode, settings.touchOpacity, (m) => updateSettings({ steerMode: m }));
    this.drive.addSource(this.touch);
    this.touch.setVisible(settings.touchControls === 'on' || (settings.touchControls === 'auto' && onTouchDevice));
    // A first real touch on a device that did not look touch-capable also reveals the controls.
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (p.wasTouch && this.touch && !this.touch.isVisible && getSettings().touchControls !== 'off') this.touch.setVisible(true);
    });
    // Adaptive quality: phones start one step down and adapt from there.
    this.quality = new QualityManager(settings.quality === 'auto' ? (onTouchDevice ? 'medium' : 'high') : settings.quality, settings.quality === 'auto');
    this.applyQuality();
    const kb = this.input.keyboard!;
    kb.on('keydown-T', () => this.cycleTime());
    kb.on('keydown-B', () => this.loadWorld((this.worldIndex + 1) % WORLDS.length));
    kb.on('keydown-M', () => this.model.transmission.toggleMode());
    kb.on('keydown-R', () => {
      this.model.refuel();
      this.model.state.damage = 0;
    });
    kb.on('keydown-Q', () => this.toggleSignal(-1));
    kb.on('keydown-E', () => this.toggleSignal(1));
    kb.on('keydown-K', () => {
      this.diffIndex = (this.diffIndex + 1) % DIFFICULTIES.length;
      this.traffic.setDifficulty(DIFFICULTY[DIFFICULTIES[this.diffIndex]]);
      this.showPopup(`TRAFFIC: ${DIFFICULTIES[this.diffIndex].toUpperCase()}`, Colors.cyan);
    });
    kb.on('keydown-N', () => {
      this.trafficOn = !this.trafficOn;
      this.traffic.reset();
      this.showPopup(this.trafficOn ? 'TRAFFIC ON' : 'TRAFFIC OFF', Colors.cyan);
    });
    kb.on('keydown-L', () => {
      this.lawOn = !this.lawOn;
      this.police.enabled = this.lawOn;
      this.showPopup(this.lawOn ? 'POLICE ON' : 'POLICE OFF', Colors.cyan);
    });
    kb.on('keydown-Y', () => {
      this.policeLevel = this.police.cycleLevel();
      this.showPopup(`POLICE: ${this.police.level.name.toUpperCase()}`, Colors.cyan);
    });
    kb.on('keydown-F', () => {
      const st = this.model.state;
      this.police.enabled = this.lawOn = true;
      this.police.reset();
      this.police.startPursuit({ position: st.position, playerX: st.playerX, speedKph: st.speedKph });
      this.showPopup('POLICE PURSUIT!', '#ff5a4a');
    });
    kb.on('keydown-P', () => (this.rearDemo = !this.rearDemo));
    kb.on('keydown-H', () => (this.debugHud = !this.debugHud));
    kb.on('keydown-SPACE', () => (this.autoThrottle = !this.autoThrottle));
    for (let i = 0; i < VEHICLES.length; i++) kb.on(`keydown-${DIGIT_KEYS[i]}`, () => {
        // Developer shortcut: try any car (owned cars keep their upgrades and damage).
        this.vehicleId = VEHICLES[i].id;
        const c = this.playerCar(VEHICLES[i].id);
        this.model.setVehicle(c.spec, c.damage, c.fuel);
        this.model.tire = getProfile().vehicles[this.vehicleId]?.tire ?? 'allseason';
        this.engineInit = this.makeEngineInit(c.spec, VEHICLES[i].id);
        this.driveAudio.setEngine(this.engineInit);
        void this.cockpit.setVehicle(VEHICLES[i]);
      });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.drive.destroy();
      this.driveAudio.destroy();
      this.trafficView.destroy();
      this.scenery.destroy();
      this.backdrop.destroy();
      this.weather.destroy();
      this.windshield.destroy();
      this.policeView.destroy();
      this.rivalView?.destroy();
      this.rivalTag?.destroy();
      this.ghostView?.destroy();
      this.ghostTag?.destroy();
      this.pursuitHud.destroy();
      this.arcadeHud?.destroy();
      this.gigHud?.destroy();
      this.radioHud?.destroy();
      this.touch?.destroy();
    });
    // Developer shortcuts (other roads, free repairs, police toggles...) only in development builds.
    if (!import.meta.env.DEV) for (const k of ['T', 'B', 'K', 'N', 'L', 'Y', 'F', 'P', 'R', 'H', ...DIGIT_KEYS]) kb.removeAllListeners(`keydown-${k}`);
    if (this.challengeDef) this.setupArcade(this.challengeDef);
    else if (this.school) this.setupSchool();
    else {
      this.gigs = new FreeGigs(Math.random, rankFor(getProfile().reputation).index);
      this.gigHud = new GigHud(this);
      this.freeM = 0;
      // The car radio: every song, shuffled, one after another. O switches it on/off, I skips a song.
      const toggleRadio = () => {
        updateSettings({ radio: !getSettings().radio });
        audio.sfx('uiSelect');
      };
      const nextSong = () => {
        if (!getSettings().radio) return;
        audio.skipSong();
        audio.sfx('uiMove');
      };
      // Police: chosen on the free-drive menu before the drive starts.
      this.lawOn = this.police.enabled = this.freeOpts?.cops ?? true;
      this.radioHud = new RadioHud(this, toggleRadio, nextSong);
      kb.on('keydown-O', toggleRadio);
      kb.on('keydown-I', nextSong);
      if (this.endless) {
        this.freeM = this.startDistanceM;
        this.applyStage(false);
        this.makePauseMenu('SAVE & QUIT');
        this.zoneBanner.setText(`AREA ${this.stage + 1}: ${this.world.zones[0].env.name.toUpperCase()}`).setVisible(true);
        this.zoneBannerTime = 3;
      }
    }
  }

  /**
   * Driving school: sets the road up for the lesson and draws the lesson card: top left, clear of the gauges and the
   * rear-view mirror (in the police lesson it sits under the chase panel, which takes the top left).
   */
  private setupSchool(): void {
    const setup = this.school!.lesson.setup;
    this.trafficOn = setup.traffic !== 'off';
    this.traffic.reset();
    if (setup.traffic !== 'off') {
      this.diffIndex = DIFFICULTIES.indexOf(setup.traffic);
      this.traffic.setDifficulty(DIFFICULTY[setup.traffic]);
    }
    this.lawOn = this.police.enabled = setup.police;
    this.police.setLevel(1);
    this.pursuitHud.school = true;
    this.pickups.plan = setup.pickups.length ? { rate: 3, helpful: 1 } : { rate: 0, helpful: 0 };
    this.pickups.only = [...setup.pickups];
    this.schoolGot = { fuel: false, repair: false };
    this.schoolPad = { a: true, b: true }; // a button still held from the menu does not count
    this.makePauseMenu('QUIT SCHOOL', { label: 'SKIP LESSON', fn: () => this.nextLesson() });
    this.schoolCard = this.add
      .text(8, setup.police ? 130 : 6, '', { fontFamily: FONT, resolution: 2, fontSize: '13px', fontStyle: 'bold', color: Colors.white, backgroundColor: '#000000c0', padding: { x: 10, y: 6 }, lineSpacing: 3, wordWrap: { width: 466 } })
      .setDepth(41);
    this.schoolBar = this.add.graphics().setDepth(42);
    const kb = this.input.keyboard!;
    kb.on('keydown-ENTER', () => this.paused && this.nextLesson());
    this.showPopup(`LESSON ${this.schoolIndex + 1}: ${this.school!.lesson.title}`, Colors.yellow);
  }

  /** Pause screen with a gamepad: A skips the lesson, B quits the school (START resumes). */
  private schoolPausePad(): void {
    const pad = this.input.gamepad?.getPad(0);
    if (!pad) return;
    if (pad.A && !this.schoolPad.a) this.nextLesson();
    else if (pad.B && !this.schoolPad.b) this.leave();
    this.schoolPad = { a: pad.A, b: pad.B };
  }

  /** On to the next lesson (or back to the menu after the last one). */
  private nextLesson(): void {
    const next = this.schoolIndex + 1;
    if (next < LESSONS.length) this.scene.restart({ school: next });
    else this.scene.start(SceneKeys.MainMenu, { school: true });
  }

  /** Driving school: feeds the lesson this frame and reacts (next step, passed, busted). */
  private stepSchool(dt: number, s: DrivingState, busted: boolean): void {
    const run = this.school!;
    if (this.schoolNext > 0) {
      this.schoolNext -= dt;
      if (this.schoolNext <= 0) this.nextLesson();
    }
    // The police lesson: a chase starts a few seconds in; after a bust the cops reset and it starts again.
    if (run.lesson.setup.police) {
      if (this.schoolRetry > 0) {
        this.schoolRetry -= dt;
        if (this.schoolRetry <= 0) this.police.reset();
      } else if (!run.done && run.step === 0 && this.schoolT > 3 && this.police.state === 'idle') {
        this.police.startPursuit({ position: s.position, playerX: s.playerX, speedKph: s.speedKph });
        this.showPopup('POLICE PURSUIT!', '#ff5a4a');
      }
    }
    const pad = this.input.gamepad?.getPad(0);
    if (pad) this.schoolPad = { a: pad.A, b: pad.B };
    const ev = run.update({
      dt, speedMph: kphToMph(s.speedKph), playerX: s.playerX, onRoad: s.surface === 'road', gear: s.gear, metres: (s.speedKph / 3.6) * dt,
      engineTemp: s.engineTemp, nearMisses: this.traffic.stats.nearMisses, crashes: this.traffic.stats.hits + this.sceneryCrashes,
      escapes: this.escapeCount, pursuit: this.police.state === 'pursuit', busted, gotFuel: this.schoolGot.fuel, gotRepair: this.schoolGot.repair,
    });
    this.schoolGot = { fuel: false, repair: false };
    this.schoolT += dt;
    if (ev.restarted) {
      this.schoolT = 0;
      this.schoolRetry = 3;
      this.time.delayedCall(1300, () => this.showPopup('NO FINE IN SCHOOL - TRY AGAIN', Colors.cyan));
    }
    if (ev.stepDone) {
      this.schoolT = 0;
      if (!ev.lessonDone) {
        this.driveAudio.sfx('checkpoint');
        this.showPopup('GOOD!', '#60ff90');
      }
    }
    if (ev.lessonDone) {
      this.driveAudio.sfx('fanfare');
      const p = getProfile();
      p.school = passLesson(p.school, run.lesson.id);
      saveManager.requestSave();
      const last = this.schoolIndex === LESSONS.length - 1;
      this.showPopup(last ? 'DRIVING SCHOOL COMPLETE!' : 'LESSON PASSED!', '#60ff90');
      this.popupTime = 3;
      this.schoolNext = 5;
    }
    // The card: lesson, what to do, a live number and a progress bar.
    const head = `LESSON ${this.schoolIndex + 1}/${LESSONS.length}: ${run.lesson.title}${run.done ? '' : `   STEP ${run.step + 1}/${run.lesson.steps.length}`}`;
    const status = run.done ? (this.schoolIndex < LESSONS.length - 1 ? 'NEXT LESSON COMING UP...' : 'BACK TO THE MENU...') : run.status({ dt, speedMph: kphToMph(s.speedKph), playerX: s.playerX, onRoad: s.surface === 'road', gear: s.gear, metres: 0, engineTemp: s.engineTemp, nearMisses: this.traffic.stats.nearMisses, crashes: this.traffic.stats.hits + this.sceneryCrashes, escapes: this.escapeCount, pursuit: this.police.state === 'pursuit', busted: false, gotFuel: false, gotRepair: false });
    const text = `${head}\n${run.text}\n${status}    ESC: PAUSE / SKIP`;
    if (this.schoolCard!.text !== text) this.schoolCard!.setText(text);
    const b = this.schoolCard!.getBounds();
    const g = this.schoolBar!;
    g.clear();
    g.fillStyle(0x2a2a34, 1).fillRect(b.x, b.bottom, b.width, 5);
    g.fillStyle(run.done ? 0x60ff90 : 0xffd23f, 1).fillRect(b.x, b.bottom, b.width * (run.done ? 1 : run.progress), 5);
  }

  /** The pause screen (ESC or the pause button): resume, quit, and the sound switch. */
  private makePauseMenu(quitLabel: string, extra?: { label: string; fn: () => void }): void {
    this.pauseText = this.add.text(480, 190, 'PAUSED', { fontFamily: FONT, resolution: 2, fontSize: '28px', fontStyle: 'bold', color: Colors.white, align: 'center', backgroundColor: '#000000cc', padding: { x: 24, y: 16 }, stroke: '#000000', strokeThickness: 4 }).setOrigin(0.5).setDepth(60).setVisible(false);
    const tap = (y: number, label: string, fn: () => void) => {
      const t = this.add.text(480, y, label, { fontFamily: FONT, resolution: 2, fontSize: '26px', fontStyle: 'bold', color: '#ffd23f', backgroundColor: '#2a2550', padding: { x: 28, y: 10 }, stroke: '#000000', strokeThickness: 3 }).setOrigin(0.5).setDepth(61).setVisible(false).setInteractive({ useHandCursor: true });
      t.on('pointerdown', fn);
      this.pauseButtons.push(t);
    };
    tap(318, 'RESUME', () => this.paused && this.togglePause());
    if (extra) tap(372, extra.label, () => this.paused && extra.fn());
    tap(extra ? 426 : 372, quitLabel, () => this.paused && this.leave());
    const mute = new MuteButton(this, 480, extra ? 488 : 438, 61, 20);
    mute.text.setVisible(false);
    this.pauseButtons.push(mute.text);
  }

  /** A car in that lane near a new pickup's spot (just past it, or coming up behind it): do not drop one there. */
  private laneBusy = (z: number, x: number): boolean =>
    this.traffic.cars.some((c) => {
      if (!c.active || Math.abs(c.x - x) > 0.4) return false;
      const rel = this.traffic.rel(c.z, z);
      return rel > -60 * UNITS_PER_METRE && rel < 15 * UNITS_PER_METRE;
    });

  /** Roads free drive can take you to: all seven (free drive is the sandbox), or the one road picked. */
  private freeRoads(): Environment[] {
    return freeRoadPool(this.freeSetup);
  }

  /** Endless free drive: traffic, police and gig pay for how far in you are. */
  private applyStage(announce: boolean): void {
    const d = endlessDifficulty(this.stage);
    const before = { traffic: DIFFICULTIES[this.diffIndex], police: this.police.level.id };
    const level = freeTraffic(this.freeSetup, d.traffic);
    this.diffIndex = DIFFICULTIES.indexOf(level);
    this.traffic.setDifficulty(DIFFICULTY[level]);
    if (this.police.state === 'idle') this.police.setLevel(d.police); // never mid-chase
    if (this.gigs) this.gigs.payFactor = gigPayFactor(this.stage);
    if (!announce) return;
    const news: string[] = [];
    if (level !== before.traffic) news.push('MORE TRAFFIC');
    if (this.lawOn && this.police.level.id !== before.police) news.push(`TOUGHER COPS: ${this.police.level.name.toUpperCase()}`);
    news.push('BIGGER GIG PAY');
    this.showPopup(news.join('  -  '), '#ff9a4a');
  }

  /** Free drive: road events, gas stations, storm warnings and roadblock lanes for traffic. */
  private stepEvents(dt: number, s: DrivingState): void {
    const ev = this.roadEvents!;
    const news = ev.update(dt, { position: s.position, playerX: s.playerX, speedKph: s.speedKph, copsOn: this.lawOn, chased: this.police.state !== 'idle', animal: this.animalHere(s.position) });
    // A crossing animal is something traffic slows for too.
    const animals = ev.obstacles.filter((o) => o.type.id === 'deer' || o.type.id === 'coyote');
    this.traffic.extras = animals.length ? [...this.police.units, ...animals] : this.police.units;
    if (news.animalHit) {
      const a = news.animalHit;
      this.model.applyTrafficHit({ impactKph: Math.min(70, s.speedKph * 0.45), rearEnd: false, side: a.side, carSpeedKph: 0 });
      this.flash = 0.3;
      this.shake = 8;
      this.showPopup(`CRASH! THE ${a.animal.toUpperCase()} RAN OFF`, '#ff5a4a', 2);
      this.driveAudio.sfx('crash', { level: Math.min(1, 0.3 + s.speedKph / 120), pan: a.side * 0.7 });
    }
    if (news.toll) {
      const fee = this.tollFee();
      if (news.toll.paid) {
        const paid = this.payRoadCost(fee);
        this.showPopup(`TOLL PAID  -$${paid}`, Colors.cyan, 2);
      } else if (this.lawOn && this.police.state === 'idle') {
        this.police.startPursuit({ position: s.position, playerX: s.playerX, speedKph: s.speedKph });
        this.showPopup('TOLL RUNNER! POLICE PURSUIT!', '#ff5a4a', 2.5);
      } else if (!this.lawOn) {
        const paid = this.payRoadCost(fee * 3);
        this.showPopup(`TOLL CAMERA - FINE $${paid}`, '#ff9a4a', 2.5);
      }
    }
    if (news.say) this.showPopup(news.say.text, news.say.color, 3);
    if (news.started) this.startEvent(news.started);
    if (news.ended) this.clearEventScenery('event');
    if (news.stationAdded) this.addStation(news.stationAdded);
    if (news.stationGone) this.clearEventScenery('station');
    this.eventCooldown = Math.max(0, this.eventCooldown - dt);
    if (news.hit && this.eventCooldown <= 0) {
      this.eventCooldown = 0.6;
      if (news.hit.crash) {
        this.sceneryCrashes++;
        this.flash = 0.35;
        this.shake = 10;
        this.showPopup('CRASH!', '#ff5a4a');
        this.driveAudio.sfx('crash', { level: Math.min(1, 0.3 + s.speedKph / 90), pan: -news.hit.side * 0.7 });
        this.model.applySceneryHit(news.hit.pushX, news.hit.side, true);
      } else {
        this.shake = 4;
        this.showPopup('CONES!', '#ff9a4a');
        this.driveAudio.sfx('scrape', { level: Math.min(1, 0.3 + s.speedKph / 200) });
        this.model.applyConeHit(news.hit.pushX);
      }
    }
    // Lanes closed for traffic: road works, crashes and police roadblocks.
    this.traffic.closures = [...ev.closures(this.cfg.lanes), ...this.police.roadblockClosures()];
    // Storm warning: the changing weather is known a few seconds ahead.
    const next = this.sky.next;
    if ((next === 'storm' || next === 'rain') && !this.stormWarned && !this.sky.rain) {
      this.stormWarned = true;
      this.showPopup(next === 'storm' ? 'STORM COMING - SLOW DOWN' : 'RAIN COMING - ROADS WILL BE SLIPPERY', Colors.cyan, 3);
    }
    if (next === null) this.stormWarned = false;
    // Stopped beside a gas station on the right shoulder: open its menu.
    if (ev.station && !ev.station.used && this.police.state === 'idle' && ev.atStation(s)) this.openStation(ev.station);
  }

  private putScenery(z: number, item: { texture: string; x: number; scale: number; flip?: boolean }, tag: 'event' | 'station'): void {
    const n = this.world.segments.length;
    const index = ((Math.floor(z / this.cfg.segmentLength) % n) + n) % n;
    const placed = { ...item, tag };
    this.world.segments[index].scenery.push(placed);
    this.eventScenery.push({ index, item: placed });
  }

  private clearEventScenery(tag: 'event' | 'station'): void {
    if (tag === 'station') {
      for (const c of this.stationCleared) c.seg.scenery.push(...c.items);
      this.stationCleared = [];
    }
    const keep: typeof this.eventScenery = [];
    for (const e of this.eventScenery) {
      if ((e.item as { tag?: string }).tag !== tag) {
        keep.push(e);
        continue;
      }
      const seg = this.world.segments[e.index];
      seg.scenery = seg.scenery.filter((it) => it !== e.item);
    }
    this.eventScenery = keep;
  }

  private startEvent(e: RoadEvent): void {
    for (const sgn of RoadEvents.signsFor(e.kind, e.startZ, e.side ?? 1)) this.putScenery(sgn.z, sgn.item, 'event');
    // A toll booth on each side of the road, barrier arms toward the road.
    if (e.kind === 'toll') {
      this.putScenery(e.startZ, { texture: 'road_toll_booth', x: 3.0, scale: 1, flip: true }, 'event');
      this.putScenery(e.startZ, { texture: 'road_toll_booth', x: -3.0, scale: 1 }, 'event');
    }
    if (e.kind === 'checkpoint') this.police.parkCheckpoint(e.startZ);
    this.driveAudio.sfx('checkpoint');
  }

  private addStation(st: ServiceStop): void {
    // Make room: the road's own buildings and trees on the right beside the stop step aside until it is gone.
    const n = this.world.segments.length;
    const from = Math.floor((st.z - 45 * UNITS_PER_METRE_DRIVEN) / this.cfg.segmentLength);
    const to = Math.ceil((st.z + 45 * UNITS_PER_METRE_DRIVEN) / this.cfg.segmentLength);
    for (let i = from; i <= to; i++) {
      const seg = this.world.segments[((i % n) + n) % n];
      const moved = seg.scenery.filter((it) => it.x > 2.2);
      if (!moved.length) continue;
      seg.scenery = seg.scenery.filter((it) => it.x <= 2.2);
      this.stationCleared.push({ seg, items: moved });
    }
    for (const sgn of RoadEvents.signsFor(st.kind, st.z)) this.putScenery(sgn.z, sgn.item, 'station');
    this.putScenery(st.z, { texture: STOP_INFO[st.kind].building, x: 4.8, scale: 1 }, 'station');
  }

  /** Free drive: the animal that lives beside this road (none in the cities). */
  private animalHere(position: number): AnimalKind | null {
    const seg = this.road.findSegment(position);
    const id = this.world.zones[blendAt(this.world, seg.index).zone].env.id;
    if (id === 'desert') return 'coyote';
    if (id === 'night' || id === 'neon') return null;
    return 'deer';
  }

  /** Tolls cost more the farther you go: $10 in the first area, up to $40. */
  private tollFee(): number {
    return Math.min(40, 10 + 5 * this.stage);
  }

  /** Free drive: a road cost (toll or camera fine), taken from your cash and the drive's EARNED total. */
  private payRoadCost(amount: number): number {
    const p = getProfile();
    const paid = Math.min(p.money, amount);
    addMoney(p, -paid);
    this.runCash -= paid;
    saveManager.requestSave();
    return paid;
  }

  /**
   * A roadside stop's menu (gas station, truck stop, auto repair, diner, motel, rest area). Garage prices for fuel
   * and repairs. The drive waits while it is open.
   */
  private openStation(st: ServiceStop): void {
    this.stationOpen = true;
    st.used = true;
    this.model.state.speedKph = 0;
    this.driveAudio.setPaused(true);
    // Clear the messages so nothing peeks out from behind the menu.
    this.popup.setVisible(false);
    this.popupTime = 0;
    this.zoneBanner.setVisible(false);
    this.zoneBannerTime = 0;
    this.saveCarState();
    const p = getProfile();
    const id = this.vehicleId;
    let note = '';
    let usedOnce = false;
    const close = () => {
      this.stationPanel.forEach((o) => o.destroy());
      this.stationPanel = [];
      this.stationOpen = false;
      this.driveAudio.setPaused(false);
      this.input.keyboard?.off('keydown', onKey);
    };
    const reload = (message: string) => {
      // Put the new fuel, damage and engine heat back into the car.
      const v = this.model.vehicle;
      this.model.state.fuel = fuelLevel(p, id) * v.fuelCapacity;
      this.model.state.damage = p.vehicles[id]?.damage ?? 0;
      saveManager.requestSave();
      audio.sfx('uiSelect');
      note = message;
      refresh();
    };
    const cool = () => {
      const s = this.model.state;
      s.engineTemp = ENGINE_NORMAL_TEMP;
      s.overheated = false;
    };
    const fillUp = () => gasUp(p, id).ok && reload('TANK FILLED');
    const fixUp = () => repair(p, id).ok && reload('CAR REPAIRED');
    const BREAK_COST = 15;
    const MOTEL_COST = 40;
    const breakTime = () => {
      if (p.money < BREAK_COST) return;
      addMoney(p, -BREAK_COST);
      cool();
      if (this.gigs) this.gigs.nextBonus = 1.5;
      usedOnce = true;
      reload('ENGINE COOLED - YOUR NEXT SIDE GIG PAYS 50% MORE');
    };
    const askWork = () => {
      if (!this.gigs || this.gigs.gig) return;
      const g = this.gigs.offerSpecial({ distanceM: this.freeM });
      placeGate(this.world.segments, this.model.state.position, this.cfg.segmentLength, g.gateM! - this.freeM, 'gate_checkpoint');
      usedOnce = true;
      reload(`${g.title}: $${g.reward} - REACH THE GATE IN ${g.timeLeft} S`);
    };
    const waitWeather = () => {
      if (p.money < MOTEL_COST) return;
      addMoney(p, -MOTEL_COST);
      this.sky.set('clear');
      cool();
      usedOnce = true;
      reload('YOU WAITED IT OUT - THE SKY IS CLEARING');
    };
    const stretch = () => {
      cool();
      usedOnce = true;
      reload('ENGINE COOLED - FEELING FRESH');
    };
    type Option = { label: string; fn: () => void; enabled: boolean };
    const options = (): Option[] => {
      const gas = gasUpCost(p, id);
      const fix = fullRepairCost(p, id);
      const fuelOpt: Option = { label: gas > 0 ? `FILL UP  $${gas.toLocaleString('en-US')}` : 'TANK IS FULL', fn: fillUp, enabled: gas > 0 && p.money > 0 };
      const fixOpt: Option = { label: fix > 0 ? `REPAIR  $${fix.toLocaleString('en-US')}` : 'NO DAMAGE', fn: fixUp, enabled: fix > 0 && p.money > 0 };
      const k = st.kind;
      if (k === 'gas' || k === 'truckstop') return [fuelOpt, fixOpt];
      if (k === 'repair') return [fixOpt];
      if (k === 'diner') {
        const busy = !this.gigs || !!this.gigs.gig;
        return [
          { label: `TAKE A BREAK  $${BREAK_COST}`, fn: breakTime, enabled: !usedOnce && p.money >= BREAK_COST },
          { label: busy ? 'ASK FOR WORK (FINISH YOUR GIG FIRST)' : 'ASK FOR WORK (A DELIVERY)', fn: askWork, enabled: !usedOnce && !busy },
        ];
      }
      if (k === 'motel') {
        const fixed = this.freeSetup.weather !== 'random';
        const fine = !this.sky.rain && this.sky.fog < 0.2;
        const label = fixed ? 'WEATHER IS SET ON THE SETUP SCREEN' : fine ? 'NO BAD WEATHER TO WAIT OUT' : `WAIT OUT THE WEATHER  $${MOTEL_COST}`;
        return [{ label, fn: waitWeather, enabled: !fixed && !fine && !usedOnce && p.money >= MOTEL_COST }];
      }
      return [{ label: 'STRETCH YOUR LEGS (FREE)', fn: stretch, enabled: !usedOnce }];
    };
    let current: Option[] = [];
    const refresh = () => {
      this.stationPanel.forEach((o) => o.destroy());
      this.stationPanel = [];
      current = [...options(), { label: 'DRIVE ON', fn: close, enabled: true }];
      const fuelPct = Math.round(fuelLevel(p, id) * 100);
      const dmg = Math.round(p.vehicles[id]?.damage ?? 0);
      const heat = this.model.state.engineTemp >= ENGINE_HOT ? 'HOT' : 'OK';
      const box = this.add.rectangle(480, 270, 560, 320, 0x000000, 0.88).setDepth(60).setStrokeStyle(2, 0x4de1ff);
      const title = this.add.text(480, 140, `${STOP_INFO[st.kind].name}\nFUEL ${fuelPct}%   DAMAGE ${dmg}%   ENGINE ${heat}   CASH $${p.money.toLocaleString('en-US')}`, { fontFamily: FONT, resolution: 2, fontSize: '18px', fontStyle: 'bold', color: Colors.cyan, align: 'center' }).setOrigin(0.5).setDepth(61);
      this.stationPanel.push(box, title);
      current.forEach((o, n) => {
        const b = this.add.text(480, 206 + n * 52, `${n + 1}  ${o.label}`, { fontFamily: FONT, resolution: 2, fontSize: '19px', fontStyle: 'bold', color: o.enabled ? '#ffd23f' : '#777777', backgroundColor: '#2a2550', padding: { x: 20, y: 8 } }).setOrigin(0.5).setDepth(61).setInteractive({ useHandCursor: true });
        b.on('pointerdown', () => o.enabled && o.fn());
        this.stationPanel.push(b);
      });
      const footer = note || (st.kind === 'gas' || st.kind === 'truckstop' || st.kind === 'repair' ? 'GARAGE PRICES - SHORT ON CASH? IT DOES WHAT YOUR MONEY COVERS' : '');
      if (footer) this.stationPanel.push(this.add.text(480, 412, footer, { fontFamily: FONT, resolution: 2, fontSize: '13px', color: note ? '#60ff90' : '#aaaaaa' }).setOrigin(0.5).setDepth(61));
    };
    const onKey = (k: KeyboardEvent) => {
      const n = Number(k.key);
      if (n >= 1 && n <= current.length) {
        const o = current[n - 1];
        if (o.enabled) o.fn();
      } else if (k.key === 'Escape' || k.key === 'Enter') close();
    };
    this.input.keyboard?.on('keydown', onKey);
    refresh();
  }

  /** Endless free drive: builds the next area once you are halfway through this one, and steps up when you reach it. */
  private stepEndless(position: number): void {
    const idx = this.road.findSegment(position).index;
    const { slot, t } = areaAt(idx);
    if (slot !== this.areaSlot) {
      this.areaSlot = slot;
      this.stage++;
      this.applyStage(true);
      this.saveFree();
    }
    if (t >= 0.5 && this.areaPreparedFor !== slot) {
      this.areaPreparedFor = slot;
      const next = (slot + 1) % AREA_SLOTS;
      const env = nextEnv(this.freeRoads(), this.world.zones[slot].env);
      setArea(this.world, this.cfg, next, env, buildArea(this.cfg, env, this.sceneryArt, randomSeed()));
      this.recolour();
      // A side-gig gate further on may have been in the rebuilt stretch: put it back.
      const g = this.gigs?.gig;
      if (g?.gateM !== undefined) {
        clearGates(this.world.segments);
        placeGate(this.world.segments, position, this.cfg.segmentLength, g.gateM - this.freeM, 'gate_checkpoint');
      }
    }
  }

  /** Saves where the endless drive has got to, so it can be continued from the menu. */
  private saveFree(): void {
    if (!this.endless) return;
    getProfile().freeDrive = { stage: this.stage, distanceM: this.freeM, envId: this.world.zones[this.areaSlot].env.id, earned: this.earnedBefore + this.runCash };
    saveManager.requestSave();
  }

  /** Free drive: runs the side gigs and pays for the ones you manage. */
  private stepGigs(dt: number, s: { speedKph: number; position: number }, nearMisses: number, hits: number): void {
    this.freeM += (s.speedKph / 3.6) * dt;
    const ev = this.gigs!.update(dt, { distanceM: this.freeM, speedKph: s.speedKph, nearMisses, hits, busy: this.police.state === 'pursuit' || this.police.state === 'busted' });
    if (ev.offered) {
      const g = ev.offered;
      this.showPopup(`SIDE GIG: ${g.title}  $${g.reward}`, Colors.cyan);
      this.driveAudio.sfx('checkpoint');
      if (g.gateM !== undefined) placeGate(this.world.segments, s.position, this.cfg.segmentLength, g.gateM - this.freeM, 'gate_checkpoint');
    }
    if (ev.won) {
      addMoney(getProfile(), ev.won.reward);
      saveManager.requestSave();
      this.runCash += ev.won.reward;
      this.showPopup(`${ev.won.title} DONE!  +$${ev.won.reward}`, '#60ff90');
      this.driveAudio.sfx('cash');
      clearGates(this.world.segments);
    }
    if (ev.failed) {
      this.showPopup(ev.failed.why, '#ff9a4a');
      this.driveAudio.sfx('uiError');
      clearGates(this.world.segments);
    }
    this.gigHud?.update(this.gigs!.gig, this.freeM);
  }

  /** Turns the drive scene into an arcade run: rules, HUD, gates, fixed traffic/police, no developer shortcuts. */
  private setupArcade(def: ChallengeDef): void {
    this.arcade = new ArcadeSession(def);
    const p = getProfile();
    const job = this.job;
    const rematch = rematchLevel(job, p.completedJobs);
    const first = !!job && !p.completedJobs[job.id];
    const streak = 1 + streakBonus(p.streak);
    const run = this.champ ? p.championship.run : null;
    this.arcadeHud = new ArcadeHud(this, (m) => (run ? RACE_PAY[0] : job ? payFor(job, m, first, rematch) + Math.round((payFor(job, m, first, rematch) * (streak - 1)) / 10) * 10 : ARCADE_MEDAL_PAY[m]), run ? (s) => livePlace(run, s.elapsed, s.distanceM, s.rivalM) : undefined);
    this.diffIndex = Math.max(0, DIFFICULTIES.indexOf(def.trafficLevel));
    this.traffic.setDifficulty(DIFFICULTY[def.trafficLevel]);
    // Time attack: an empty road, so every run is the same.
    this.trafficOn = !def.noTraffic;
    if (def.noTraffic) this.traffic.reset();
    this.lawOn = !!def.police;
    this.police.enabled = this.lawOn;
    if (def.police) this.police.setLevel(def.police.level, def.police.tune);
    // A job can set the time of day (otherwise the road's own).
    this.timeIndex = def.time ? Math.max(0, TIME_CYCLE.indexOf(def.time)) : 0;
    if (def.time) this.recolour();
    this.popup.setY(196);
    this.hint.setVisible(false);
    this.debugHud = false;
    this.makePauseMenu(this.champ ? 'QUIT (RACE AGAIN LATER)' : 'QUIT');
    // Developer shortcuts are off in arcade runs.
    const kb = this.input.keyboard!;
    for (const k of ['T', 'B', 'K', 'N', 'L', 'Y', 'F', 'P', 'R', 'SPACE', ...DIGIT_KEYS]) kb.removeAllListeners(`keydown-${k}`);
    this.placeNextGate();
    if (def.rival) this.setupRival(def.rival);
    if (!this.champ && ghostEligible(def)) this.setupGhost(def);
    audio.playMusic('arcade', [def.rival ? 'rival' : WORLDS[this.worldIndex].envs[0].id]);
  }

  /** Puts the rival on the grid. */
  private setupRival(id: string): void {
    const level = rematchLevel(this.job, getProfile().completedJobs);
    const run = this.champ ? getProfile().championship.run : null;
    const rival = run ? fieldRival(run) : rematchRival(getRival(id), level);
    const info = makeRivalArt(this, rival);
    this.rival = new RivalCar(rival, this.cfg.lanes);
    this.rivalView = new TrafficRenderer(this, this.road, this.cfg, { [this.rival.car.type.texture]: info }, 1);
    this.rivalTag = this.add.text(0, 0, rival.name, { fontFamily: FONT, resolution: 2, fontSize: '15px', fontStyle: 'bold', color: '#ffffff', stroke: '#000000', strokeThickness: 4 }).setOrigin(0.5, 1).setDepth(12).setVisible(false);
    this.traffic.extras = [...this.police.units, this.rival.car]; // traffic gives the rival room too
    this.showPopup(level > 0 ? `${rival.name}: "Rematch! I am faster this time."` : `${rival.name}: "${rival.intro}"`, '#ffd23f');
    this.popup.setFontSize(18).setY(230);
    this.popupTime = 2.8; // long enough to read before GO
  }

  /** Ghost racing: starts recording, and puts your best run on this road on the grid as a see-through car. */
  private setupGhost(def: ChallengeDef): void {
    this.ghostKey = ghostKey(this.job ? this.job.id : def.id, this.startEnvId ?? def.env);
    this.ghostRec = new GhostRecorder();
    this.ghostRun = getSettings().ghosts ? ghostStore.get(this.ghostKey) : null;
    if (!this.ghostRun) return;
    const ghost: RivalDef = { id: 'ghost', name: 'GHOST', color: 0x8adcff, pace: 0, push: 0, intro: '', win: '', lose: '' };
    const info = makeRivalArt(this, ghost);
    const sports = new RivalCar(ghost, this.cfg.lanes).car;
    this.ghostCar = { ...sports, id: 90002, x: this.ghostRun.x[0] / 100, targetX: this.ghostRun.x[0] / 100 };
    // Its own renderer, drawn see-through. It is never added to the traffic's extras, so nothing can hit it.
    this.ghostView = new TrafficRenderer(this, this.road, this.cfg, { [this.ghostCar.type.texture]: info }, 1);
    this.ghostView.alphaScale = 0.5;
    const best = this.ghostRun.timed ? `${this.ghostRun.timeS.toFixed(1)} S` : `${(this.ghostRun.distanceM / 1609.34).toFixed(2)} MI`;
    this.ghostTag = this.add.text(0, 0, `GHOST ${best}`, { fontFamily: FONT, resolution: 2, fontSize: '13px', fontStyle: 'bold', color: '#8adcff', stroke: '#000000', strokeThickness: 3 }).setOrigin(0.5, 1).setDepth(12).setVisible(false).setAlpha(0.85);
  }

  /** Records this run, and moves the ghost to where your best run was at this moment. */
  private stepGhost(s: { position: number; playerX: number }): void {
    const a = this.arcade!;
    if (a.phase !== 'running') return;
    this.ghostRec?.sample(a.elapsed, a.distanceM, s.playerX);
    if (!this.ghostCar || !this.ghostRun) return;
    const g = ghostAt(this.ghostRun, a.elapsed);
    this.ghostCar.active = !!g;
    if (!g) return;
    // Placed by distance compared with you, so the gap you see is the real difference between the runs.
    const L = this.road.trackLength;
    this.ghostCar.z = (((s.position + (g.distanceM - a.distanceM) * UNITS_PER_METRE_DRIVEN) % L) + L) % L;
    this.ghostCar.x = this.ghostCar.targetX = g.x;
  }

  private drawGhost(s: { position: number }, jolt: number, time: string, gloom: number): void {
    const car = this.ghostCar!;
    this.ghostView!.setTimeOfDay(time, gloom);
    this.ghostView!.update([car], s.position, this.road.trackLength, jolt);
    const ahead = (((car.z - s.position) % this.road.trackLength) + this.road.trackLength) % this.road.trackLength;
    const p = car.active && ahead < this.road.trackLength / 2 ? this.road.projectSprite(s.position, ahead, car.x) : null;
    this.ghostTag!.setVisible(!!p);
    if (p) this.ghostTag!.setPosition(Math.round(p.x), Math.round(Math.max(60, Math.min(p.y, p.clipY) - ((p.scale * this.cfg.width) / 2) * UNITS_PER_METRE * 1.5 - 6)));
  }

  /** At the finish: how this run compared with the ghost (time trials). */
  private ghostVerdict(r: { success: boolean; timeS: number }): string {
    const g = this.ghostRun;
    if (!g || !g.timed || !r.success) return '';
    const d = Math.round((g.timeS - r.timeS) * 10) / 10;
    return d > 0 ? `  ${d.toFixed(1)} S FASTER THAN YOUR GHOST` : d < 0 ? `  GHOST WINS BY ${(-d).toFixed(1)} S` : '  DEAD HEAT WITH YOUR GHOST';
  }

  /** Keeps this run as the new ghost if it beats the saved one. Returns the note for the results screen. */
  private saveGhost(r: { success: boolean; timeS: number; distanceM: number }, def: ChallengeDef): string {
    if (!this.ghostRec || this.ghostRec.samples < 2) return '';
    const timed = def.kind === 'time_trial';
    if (timed ? !r.success : r.distanceM < 50) return '';
    const run = this.ghostRec.finish({ key: this.ghostKey, car: this.vehicleId, timeS: r.timeS, distanceM: r.distanceM, timed }, this.model.state.playerX);
    return ghostStore.offer(run) ? '  -  NEW GHOST SAVED' : '';
  }

  /** Moves the rival and handles bumping into them. */
  private stepRival(dt: number, s: { position: number; playerX: number; speedKph: number }): void {
    const a = this.arcade!;
    const hit = this.rival!.update(dt, {
      running: a.phase === 'running', playerM: a.distanceM, playerX: s.playerX, playerKph: s.speedKph, playerPosition: s.position,
      trackLength: this.road.trackLength, traffic: this.traffic.cars,
    });
    if (!hit) return;
    this.model.applyTrafficHit(hit);
    this.flash = 0.3;
    this.shake = 6;
    this.driveAudio.sfx('crash', { level: hit.impactKph / 90, pan: hit.side * 0.7 });
  }

  /** The rival in the mirror when they are behind you. */
  private rivalBehind(position: number): ReturnType<TrafficManager['rearCars']> {
    const c = this.rival?.car;
    if (!c) return [];
    const rel = this.traffic.rel(c.z, position);
    if (rel >= 0 || rel < -8800) return [];
    return [{ distance: Math.max(0, -rel - (c.type.lengthM * UNITS_PER_METRE) / 2), x: c.x, color: c.type.mirrorColor, texture: c.type.texture.replace('_back', '_front'), widthM: c.type.widthM, signal: 0, id: c.id }];
  }

  /** The rival's name floats over their car. */
  private drawRival(s: { position: number }, jolt: number, time: string, gloom: number): void {
    const car = this.rival!.car;
    this.rivalView!.setTimeOfDay(time, gloom);
    this.rivalView!.update([car], s.position, this.road.trackLength, jolt);
    const ahead = (((car.z - s.position) % this.road.trackLength) + this.road.trackLength) % this.road.trackLength;
    const p = this.road.projectSprite(s.position, ahead, car.x);
    this.rivalTag!.setVisible(!!p);
    if (p) this.rivalTag!.setPosition(Math.round(p.x), Math.round(Math.max(60, Math.min(p.y, p.clipY) - ((p.scale * this.cfg.width) / 2) * UNITS_PER_METRE * 1.5 - 6)));
  }

  /** What the engine sound needs to know about the current car. */
  private makeEngineInit(spec: { topSpeedKph: number; idleRpm: number; redlineRpm: number }, vehicleId: string): EngineInit {
    return { engineSound: getVehicle(vehicleId).engineSound, idleRpm: spec.idleRpm, redlineRpm: spec.redlineRpm, topSpeedKph: spec.topSpeedKph };
  }

  private placeNextGate(): void {
    const a = this.arcade;
    if (!a || a.nextGateM === null) return;
    const kind: GateKind = a.def.kind === 'time_trial' ? 'gate_finish' : 'gate_checkpoint';
    placeGate(this.world.segments, 0, this.cfg.segmentLength, a.nextGateM, kind);
  }

  private togglePause(): void {
    this.paused = !this.paused;
    if (this.paused && this.endless) {
      const area = this.world.zones[this.areaSlot].env.name.toUpperCase();
      this.pauseText?.setText(`PAUSED\n\nAREA ${this.stage + 1}: ${area}\n${fmtMiles(this.freeM, 1)} DRIVEN   $${(this.earnedBefore + this.runCash).toLocaleString('en-US')} EARNED`).setFontSize(22);
    }
    this.driveAudio.setPaused(this.paused);
    this.pauseText?.setVisible(this.paused);
    this.pauseButtons.forEach((b) => b.setVisible(this.paused));
  }

  /** Runs the arcade rules for this frame and reacts to what happened. */
  private stepArcade(dt: number, s: { speedKph: number; damage: number; fuel: number; position: number; playerX: number }): void {
    const a = this.arcade!;
    const ev = a.update(dt, {
      speedKph: s.speedKph, damage: s.damage, fuel: s.fuel, engineBlown: this.model.state.engineBlown,
      nearMisses: this.traffic.stats.nearMisses, trafficHits: this.traffic.stats.hits + this.sceneryCrashes,
      escapes: this.escapeCount, busted: this.police.state === 'busted', rivalM: this.rival?.distanceM,
    });
    if (a.phase === 'countdown') {
      const ci = Math.ceil(a.countdown);
      if (ci !== this.lastCountInt && ci >= 1) this.driveAudio.sfx('countBeep');
      this.lastCountInt = ci;
    }
    if (ev.go) {
      this.driveAudio.sfx('go');
      this.showPopup('GO!', '#60ff90');
    }
    if (ev.pursuit) {
      this.police.enabled = true;
      this.police.startPursuit({ position: s.position, playerX: s.playerX, speedKph: s.speedKph });
      this.showPopup('POLICE PURSUIT!', '#ff5a4a');
    }
    if (ev.checkpoint) {
      this.driveAudio.sfx('checkpoint');
      this.showPopup(`CHECKPOINT  +${a.def.checkpoint!.bonusS} S`, Colors.yellow);
      this.placeNextGate();
    }
    if (ev.warning && !ev.finished) this.showPopup(a.def.speed ? 'SPEED UP!' : 'HURRY!', '#ff9a4a');
    if (ev.finished && a.result) {
      this.driveAudio.sfx(a.result.success ? 'fanfare' : 'uiError');
      clearGates(this.world.segments);
      const r = a.result;
      this.showPopup((r.outcome === 'complete' || r.outcome === 'escaped' ? 'FINISH!' : r.outcome === 'time_up' ? 'TIME UP!' : r.outcome.replace('_', ' ').toUpperCase() + '!') + this.ghostVerdict(r), r.success ? '#60ff90' : '#ff5a4a');
      this.finishTimer = 2;
    }
  }

  private finishArcade(): void {
    const a = this.arcade!;
    const r = a.result!;
    const profile = getProfile();
    this.saveCarState();
    saveManager.requestSave();
    // Personal best: compared with the record before this run (deliveries and races also keep a best time).
    const won = r.success && r.medal !== 'none';
    if (this.champ) {
      // Championship: place, points and cash for this race (and the prize after the last one).
      const champ = finishRound(profile.championship, profile, r, a.rivalM);
      const unlocks = this.recordCarStats(false, champ.place === 1);
      saveManager.requestSave();
      this.scene.start(SceneKeys.Results, { result: r, envId: a.def.env, rank: null, newBest: false, champ, pickupCash: this.runCash, unlocks });
      return;
    }
    const timed = a.def.kind === 'time_trial';
    const cmp = recordRun(profile, this.job ? this.job.id : a.def.id, r, timed);
    const best = compareLine(cmp, r, timed);
    const ghostNote = this.saveGhost(r, a.def);
    if (ghostNote) best.text += ghostNote;
    if (this.job) {
      // Career: pay out (or fine) and record progress; jobs have no arcade high-score table.
      const career = finishJob(profile, this.job, r);
      const unlocks = this.recordCarStats(won && !a.def.rival, !!a.def.rival && won, won && r.crashes === 0);
      saveManager.requestSave();
      this.scene.start(SceneKeys.Results, { result: r, envId: this.startEnvId ?? a.def.env, rank: null, newBest: false, jobId: this.job.id, career, pickupCash: this.runCash, best, unlocks });
      return;
    }
    const rank = recordScore(profile, a.def.id, r.score, this.vehicleId);
    const arcadePay = r.success ? ARCADE_MEDAL_PAY[r.medal] : 0;
    if (arcadePay > 0) {
      addMoney(profile, arcadePay);
      saveManager.requestSave();
    }
    const unlocks = this.recordCarStats(false, false);
    saveManager.requestSave();
    this.scene.start(SceneKeys.Results, { result: r, envId: this.startEnvId ?? a.def.env, rank: rank.rank, newBest: rank.newBest, arcadePay, pickupCash: this.runCash, best, unlocks });
  }

  /** Time of day used for an environment: the player's override, or the environment's own default. */
  private timeFor = (env: Environment): TimeOfDay => TIME_CYCLE[this.timeIndex] ?? env.defaultTime;

  /** Colours the road for the time of day and how overcast it is. */
  private recolour(): void {
    this.gloomStep = Math.round(this.sky.gloom * GLOOM_STEPS);
    applyPalettes(this.world, this.timeFor, this.gloomStep / GLOOM_STEPS);
  }

  private timeLabel(): string {
    return TIME_CYCLE[this.timeIndex] ?? 'auto';
  }

  /** (Re)builds the road, scenery, traffic and renderers for a world choice and puts the player at the start. */
  private loadWorld(index: number): void {
    this.worldIndex = index;
    const choice = WORLDS[index];
    this.trafficView?.destroy();
    this.policeView?.destroy();
    this.eventView?.destroy();
    this.eventView = undefined;
    this.pickupView?.destroy();
    this.scenery?.destroy();

    let firstEnv = choice.envs[0];
    if (this.endless) {
      // Endless free drive: this area, then two more waiting; new areas are built as you go (see stepEndless).
      firstEnv = choice.envs[0];
      const pool = this.freeRoads();
      const second = nextEnv(pool, firstEnv);
      this.world = buildEndless(this.cfg, [firstEnv, second, nextEnv(pool, second)], this.sceneryArt, randomSeed());
      this.areaSlot = 0;
      this.areaPreparedFor = -1;
    } else this.world = buildWorld(this.cfg, choice.envs, this.sceneryArt, randomSeed()); // a new road every drive
    this.recolour();
    this.road = new RoadRenderer(this.gfx, this.world.segments, this.cfg, firstEnv.palette);
    this.model.setTrackLength(this.world.trackLength);
    this.model.state.speedKph = 0;

    this.traffic = new TrafficManager({
      trackLength: this.world.trackLength,
      lanes: this.cfg.lanes,
      segmentLength: this.cfg.segmentLength,
      drawDistance: this.cfg.drawDistance,
      seed: randomSeed(),
      difficulty: DIFFICULTY[DIFFICULTIES[this.diffIndex]],
    });
    this.trafficView = new TrafficRenderer(this, this.road, this.cfg, this.cache.json.get('traffic_meta') as Record<string, TrafficArtInfo>, this.traffic.cars.length);
    this.police = new PoliceManager({
      trackLength: this.world.trackLength,
      lanes: this.cfg.lanes,
      segmentLength: this.cfg.segmentLength,
      drawDistance: this.cfg.drawDistance,
      seed: randomSeed(),
      level: this.policeLevel,
      obstacles: () => this.traffic.cars,
    });
    this.police.enabled = this.lawOn;
    this.police.fairEscape = !this.challengeDef; // free drive: an easier chase to get away from
    this.traffic.extras = this.police.units;
    this.policeView = new TrafficRenderer(this, this.road, this.cfg, this.cache.json.get('traffic_meta') as Record<string, TrafficArtInfo>, this.police.units.length);
    // Free drive: road events, gas stations and (in a chase with the tougher cops) roadblocks.
    this.roadEvents = undefined;
    this.eventScenery = [];
    this.stationCleared = [];
    this.traffic.closures = [];
    if (this.endless) {
      const fair = (a: number, b: number) => fairStretch(this.world.segments, this.cfg.segmentLength, a, b);
      this.roadEvents = new RoadEvents(this.freeSetup.events, this.world.trackLength, fair, Math.random, this.model.state.position);
      this.eventView = new TrafficRenderer(this, this.road, this.cfg, { ...(this.cache.json.get('traffic_meta') as Record<string, TrafficArtInfo>), ...EVENT_TRAFFIC_ART }, 64);
      this.police.roadblocks = true;
      this.police.fair = fair;
    }
    this.scenery = new SceneryRenderer(this, this.road, this.cfg, this.sceneryArt);
    // New pickups appear just inside the draw distance, where the road fades in.
    this.pickups = new PickupManager(this.cfg.lanes, this.world.trackLength, this.model.state.position, Math.random, this.cfg.drawDistance * this.cfg.segmentLength * 0.85);
    // How many pickups and how helpful: none in rival races, fewer in timed jobs and on busy roads (free drive: all).
    this.pickups.plan = pickupPlanFor(this.challengeDef);
    this.pickupView = new PickupRenderer(this, this.road, this.cfg);
    this.worldSceneryKeys = sceneryTexturesOf(choice.envs);
    if (this.worldSceneryKeys.includes(OVERPASS_BRIDGE)) this.worldSceneryKeys.push(...Object.keys(OVERPASS_ART));
    this.lastZone = -1;
    this.showPopup(choice.label.toUpperCase(), Colors.cyan);
    this.applyQuality();
  }

  /** Applies the current graphics quality: draw distance, scenery budget and weather detail. */
  private applyQuality(): void {
    const q = this.quality.profile;
    this.road?.setDrawDistance(q.drawDistance);
    if (this.road) this.road.lod = q.roadLod;
    if (this.scenery) {
      this.scenery.poolLimit = q.sceneryPool;
      this.scenery.hd = q.hdScenery;
      if (q.hdScenery) this.scenery.prepareHd(this.worldSceneryKeys);
    }
    if (this.weather) this.weather.lite = !q.fullWeather;
  }

  /** Adds this drive to the car's lifetime stats (once per drive; only for a car you own). */
  private recordCarStats(jobDone: boolean, raceWon: boolean, cleanJob = false): string[] {
    if (this.statsSaved) return [];
    this.statsSaved = true;
    const p = getProfile();
    const car = p.vehicles[this.vehicleId];
    if (!car) return [];
    car.stats = addDrive(car.stats ?? emptyStats(), {
      distanceM: this.model.state.distanceKm * 1000, seconds: this.driveSeconds, topKph: this.driveTopKph,
      crashes: this.traffic.stats.hits + this.sceneryCrashes, nearMisses: this.traffic.stats.nearMisses, escapes: this.escapeCount,
      jobDone, raceWon,
    });
    // Achievements and sponsor contracts (paid the moment they are met).
    return unlockedLines(recordDrive(p, { nightM: this.driveNightM, boosts: this.driveBoosts, cleanJob, topMph: kphToMph(this.driveTopKph) }));
  }

  /** Leaves the drive: the car's damage is kept, so crashes cost money at the garage. */
  private leave(): void {
    if (this.school) {
      this.scene.start(SceneKeys.MainMenu, { school: true });
      return;
    }
    queueToasts(this.recordCarStats(false, false));
    this.saveFree();
    if (this.champ) {
      // Quitting a championship race does not count: it is run again next time.
      this.saveCarState();
      saveManager.requestSave();
      this.scene.start(SceneKeys.Trophy, { tab: 'championship' });
      return;
    }
    this.saveCarState();
    saveManager.requestSave();
    this.scene.start(this.job ? SceneKeys.Career : this.arcade ? SceneKeys.ArcadeMenu : this.fromGarage ? SceneKeys.Garage : SceneKeys.MainMenu);
  }

  /**
   * Breakdowns: warnings and sounds for engine heat, over-revs and brake fade, steam (or smoke) off the hood,
   * and in free drive a tow once a blown engine has rolled to a stop.
   */
  private reactToEngine(dt: number, s: DrivingState): void {
    const ev = s.events;
    if (ev.includes('engine_hot')) { this.showPopup('ENGINE HOT - SHIFT UP!', '#ff9a4a'); this.driveAudio.sfx('uiError'); }
    if (ev.includes('overheat')) { this.showPopup('OVERHEATING! EASE OFF', '#ff5a4a'); this.driveAudio.sfx('steam'); }
    if (ev.includes('engine_cooled')) this.showPopup('ENGINE COOLED', '#60ff90');
    if (ev.includes('over_rev')) { this.showPopup('OVER-REV!', '#ff9a4a'); this.driveAudio.sfx('uiError'); this.shake = 3; }
    if (ev.includes('brakes_fading')) this.showPopup('BRAKES FADING', '#ff9a4a');
    if (ev.includes('engine_blown')) {
      this.showPopup('ENGINE BLOWN!', '#ff5a4a');
      this.driveAudio.sfx('blowup');
      this.flash = 0.35;
      this.shake = 9;
    }

    // Puffs: wisps when hot, steady steam when overheated, thick dark smoke once blown.
    const rate = s.engineBlown ? 14 : s.overheated ? 9 : s.engineTemp >= ENGINE_HOT ? 2 : 0;
    this.puffClock += dt * rate;
    while (this.puffClock >= 1) {
      this.puffClock -= 1;
      const max = 1.2 + Math.random() * 0.8;
      this.puffs.push({
        x: 480 + (Math.random() - 0.5) * 240, y: 335 + Math.random() * 20, r: 12 + Math.random() * 14,
        vx: (Math.random() - 0.5) * 30 - s.steerAngle * 40, vy: -(70 + Math.random() * 60 + s.speedKph * 0.4),
        life: max, max, dark: s.engineBlown,
      });
    }
    const g = this.steamGfx;
    g.clear();
    this.puffs = this.puffs.filter((p) => (p.life -= dt) > 0);
    for (const p of this.puffs) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.r += 26 * dt;
      const age = p.max - p.life;
      const a = Math.min(1, age / 0.15) * Math.sqrt(p.life / p.max) * (p.dark ? 0.75 : 0.6);
      g.fillStyle(p.dark ? 0x2a2a2a : 0xe8eef0, a).fillCircle(p.x, p.y, p.r);
    }

    // Free drive has no run to end: once the dead car has stopped, it is towed and the engine fixed.
    // (The blow-up damage stays on the car; repair it in the garage.)
    if (s.engineBlown && !this.arcade) {
      this.blownStill = s.speedKph < 3 ? this.blownStill + dt : 0;
      if (this.blownStill > 1.5) {
        this.model.resetEngine();
        // Dropped back on the road, pointing straight.
        this.model.state.playerX = 0;
        this.model.state.heading = 0;
        this.model.state.lateralVel = 0;
        this.blownStill = 0;
        this.showPopup('TOWED - ENGINE REBUILT', Colors.cyan);
      }
    }
    // Out of gas in free drive: once stopped, a tow truck brings a few gallons (paid at the pump price, if you have it).
    if (!s.engineBlown && !this.arcade && s.fuel <= 0) {
      this.dryStill = s.speedKph < 3 ? this.dryStill + dt : 0;
      if (this.dryStill > 2) {
        const m = this.model;
        const litres = m.vehicle.fuelCapacity * 0.2;
        const profile = getProfile();
        const cost = this.school ? 0 : Math.min(profile.money, Math.ceil(litres * FUEL_PRICE_PER_LITRE));
        addMoney(profile, -cost);
        this.runCash -= cost;
        saveManager.requestSave();
        m.addFuel(litres);
        m.state.playerX = 0;
        m.state.heading = 0;
        m.state.lateralVel = 0;
        this.dryStill = 0;
        this.showPopup(`OUT OF GAS - TOWED  +${litresToGallons(litres).toFixed(1)} GAL  -$${cost}`, Colors.cyan);
      }
    } else this.dryStill = 0;
  }

  /** Applies a pickup: repair kit, gas can, cash or nitro. */
  private collect(kind: PickupKind): void {
    const m = this.model;
    switch (kind) {
      case 'repair':
        m.repairBy(PICKUP_VALUE.repair);
        this.showPopup(`REPAIR  -${PICKUP_VALUE.repair}% DAMAGE`, '#60ff90');
        this.driveAudio.sfx('checkpoint');
        break;
      case 'fuel': {
        const litres = m.vehicle.fuelCapacity * PICKUP_VALUE.fuelFrac;
        m.addFuel(litres);
        this.showPopup(`GAS  +${litresToGallons(litres).toFixed(1)} GAL`, '#ff9a4a');
        this.driveAudio.sfx('checkpoint');
        break;
      }
      case 'money': {
        const cash = Math.round((PICKUP_VALUE.moneyMin + Math.random() * (PICKUP_VALUE.moneyMax - PICKUP_VALUE.moneyMin)) / 10) * 10;
        addMoney(getProfile(), cash);
        this.runCash += cash;
        saveManager.requestSave();
        this.showPopup(`+$${cash}`, Colors.yellow);
        this.driveAudio.sfx('cash');
        break;
      }
      case 'boost':
        m.startBoost();
        this.showPopup('NITRO BOOST!', Colors.cyan);
        this.driveAudio.sfx('turboBlow');
        this.shake = Math.max(this.shake, 3);
        break;
    }
  }

  private showPopup(text: string, color: string, seconds = 1.2): void {
    // Long warnings in a smaller size so they fit across the screen.
    this.popup.setText(text).setColor(color).setFontSize(text.length > 40 ? 20 : text.length > 30 ? 24 : 28).setY(this.arcade ? 196 : 104).setVisible(true);
    this.popupTime = seconds;
  }

  private toggleSignal(dir: -1 | 1): void {
    if (this.paused) {
      this.leave();
      return;
    }
    this.signal = this.signal === dir ? 0 : dir;
    this.signalTurned = false;
  }

  /** Real indicators self-cancel once the wheel has turned that way and then straightened. */
  private updateSignal(steerAngle: number): void {
    if (this.signal === 0) return;
    if (steerAngle * this.signal > 0.35) this.signalTurned = true;
    else if (this.signalTurned && Math.abs(steerAngle) < 0.1) this.signal = 0;
  }

  private cycleTime(): void {
    this.timeIndex = (this.timeIndex + 1) % TIME_CYCLE.length;
    this.recolour();
    this.showPopup(`TIME: ${this.timeLabel().toUpperCase()}`, Colors.cyan);
  }

  update(_t: number, deltaMs: number): void {
    const dt = Math.min(deltaMs / 1000, 0.05);
    this.touch?.update(dt, this.model.transmission.mode === 'manual');
    if (this.quality.update(dt, this.game.loop.actualFps)) this.applyQuality();
    const input = this.drive.poll();
    if (this.stationOpen) return; // the gas-station menu is open: the drive waits
    if (this.autoThrottle) input.throttle = 1;
    if (input.pause) {
      if (this.arcade || this.endless || this.school) this.togglePause();
      else {
        this.leave();
        return;
      }
    }
    if (this.paused) {
      if (this.school) this.schoolPausePad();
      return;
    }
    if (this.finishTimer > 0) {
      this.finishTimer -= dt;
      if (this.finishTimer <= 0) {
        this.finishArcade();
        return;
      }
    }
    // Arcade: hold the car on the grid during the countdown and brake to a stop after the run ends.
    if (this.arcade && (this.arcade.inputLocked || this.arcade.phase === 'finished')) {
      input.throttle = 0;
      input.brake = 1;
      input.steer = 0;
    }

    // Pulled over: when busted the car brakes to a stop.
    if (this.police.state === 'busted') {
      input.throttle = 0;
      input.brake = 1;
      input.steer = 0;
    }
    const seg = this.road.findSegment(this.model.state.position);
    this.model.wet = this.weather.level.rain;
    // One warning per spell of rain.
    if (!this.wetWarned && this.model.wet > 0.25) { this.wetWarned = true; this.showPopup('WET ROAD - SLIPPERY', Colors.cyan); }
    else if (this.model.wet < 0.05) this.wetWarned = false;
    const s = this.model.update(dt, input, { curve: seg.curve, barrier: seg.barrier, barrierSide: seg.barrierSide });
    if (!this.arcade || this.arcade.phase === 'running') {
      this.driveSeconds += dt;
      this.driveTopKph = Math.max(this.driveTopKph, s.speedKph);
    }
    if (s.events.includes('barrier_hit')) this.flash = 0.25;
    if (s.events.includes('shift')) this.driveAudio.shift();
    if (s.events.includes('barrier_hit')) this.driveAudio.sfx('scrape', { level: Math.min(1, 0.4 + s.speedKph / 200) });
    if (s.events.includes('out_of_fuel')) this.driveAudio.sfx('sputter');
    this.reactToEngine(dt, s);
    this.flash = Math.max(0, this.flash - dt);
    if (s.events.includes('barrier_hit')) this.shake = 6;
    // Trees, rocks, poles and buildings beside the road are solid.
    const thing = sceneryHit(this.world.segments, seg.index, s.playerX, this.sceneryArt, this.cfg);
    if (thing) {
      const first = this.sceneryCooldown <= 0;
      if (first) {
        const impact = s.speedKph;
        this.sceneryCrashes++;
        this.flash = 0.35;
        this.shake = 10;
        this.showPopup('CRASH!', '#ff5a4a');
        this.driveAudio.sfx('crash', { level: Math.min(1, 0.3 + impact / 90), pan: Math.sign(thing.item.x) * 0.7 });
      }
      this.model.applySceneryHit(thing.pushX, thing.side, first);
      this.sceneryCooldown = 0.6;
    }
    this.sceneryCooldown = Math.max(0, this.sceneryCooldown - dt);
    this.shake = Math.max(0, this.shake - dt * 14);

    // Pickups lying on the road.
    for (const p of this.pickups.update(dt, { position: s.position, playerX: s.playerX }, { fuelFrac: s.fuel / this.model.vehicle.fuelCapacity, damage: s.damage }, this.laneBusy)) {
      this.collect(p.kind);
      if (p.kind === 'fuel') this.schoolGot.fuel = true;
      if (p.kind === 'boost') this.driveBoosts++;
      if (p.kind === 'repair') this.schoolGot.repair = true;
    }

    // Traffic: simulate, resolve collisions and near misses.
    const player = { position: s.position, playerX: s.playerX, speedKph: s.speedKph };
    let trafficHitsNow = 0;
    let nearMissesNow = 0;
    if (this.trafficOn) {
      const ev = this.traffic.update(dt, player);
      trafficHitsNow = ev.hits.length;
      nearMissesNow = ev.nearMisses.length;
      for (const hit of ev.hits) {
        this.model.applyTrafficHit(hit);
        this.flash = 0.3;
        this.shake = 7;
        this.showPopup('CRASH!', '#ff5a4a');
        this.driveAudio.sfx('crash', { level: hit.impactKph / 90, pan: hit.side * 0.7 });
      }
      for (const nm of ev.nearMisses) this.driveAudio.sfx('nearMiss', { pan: Phaser.Math.Clamp((nm.car.x - s.playerX) * 0.9, -1, 1), speedKph: nm.relSpeedKph });
      if (ev.nearMisses.length === 0 && s.speedKph > 60) {
        for (const car of ev.passes) this.driveAudio.sfx('passBy', { pan: Phaser.Math.Clamp((car.x - s.playerX) * 0.9, -1, 1), speedKph: s.speedKph });
      }
      if (ev.hits.length === 0 && ev.nearMisses.length > 0) this.showPopup(`NEAR MISS  ${this.traffic.stats.nearMisses}`, Colors.yellow);
    }
    // Police: speeding or crashing where a cop can see you builds heat; patrols, speed traps and pursuits run here.
    const here0 = blendAt(this.world, seg.index);
    this.police.setSpeedLimit(mphToKph(this.roadEvents?.limitAt(s.position) ?? this.world.zones[here0.zone].env.speedLimitMph));
    this.police.playerTopKph = this.model.topSpeedKph;
    const pev = this.police.update(dt, player, { trafficHits: trafficHitsNow, barrierHits: s.events.includes('barrier_hit') || s.events.includes('scenery_hit') ? 1 : 0, nearMisses: nearMissesNow });
    for (const hit of pev.hits) {
      this.model.applyTrafficHit(hit);
      this.flash = 0.3;
      this.shake = 7;
      this.showPopup('CRASH!', '#ff5a4a');
      this.driveAudio.sfx('crash', { level: hit.impactKph / 90, pan: hit.side * 0.7 });
    }
    if (pev.started) this.showPopup('POLICE PURSUIT!', '#ff5a4a');
    if (pev.roadblock) {
      this.showPopup(`ROADBLOCK AHEAD - GAP ON THE ${pev.roadblock.gap < 0 ? 'LEFT' : 'RIGHT'}`, '#ff5a4a', 3);
      this.driveAudio.sfx('checkpoint');
    }
    if (pev.roadblockPassed) this.showPopup('THROUGH THE ROADBLOCK!', '#60ff90');
    if (this.roadEvents) this.stepEvents(dt, s);
    if (pev.reinforcement) this.showPopup('REINFORCEMENTS!', '#ff9a4a');
    if (pev.busted) {
      this.showPopup('BUSTED!', '#ff5a4a');
      this.driveAudio.sfx('busted');
    }
    // Free drive: the pursuit card's reward or fine is real money (jobs settle police results themselves).
    if (pev.result && !this.arcade && !this.school) {
      const profile = getProfile();
      const r = pev.result;
      const change = r.cash - Math.min(profile.money, r.fine);
      addMoney(profile, change);
      this.runCash += change; // counts toward the drive's EARNED total (a fine takes it down)
      profile.reputation = Math.max(0, profile.reputation + r.reputation);
      saveManager.requestSave();
    }
    if (pev.escaped) {
      this.escapeCount++;
      this.driveAudio.sfx('escaped');
      this.showPopup('ESCAPED!', '#60ff90');
    }
    this.popupTime = Math.max(0, this.popupTime - dt);
    if (this.popupTime === 0) this.popup.setVisible(false);

    if (this.school) this.stepSchool(dt, s, pev.busted);
    if (this.arcade && this.rival) this.stepRival(dt, s);
    if (this.arcade) this.stepArcade(dt, s);
    if (this.arcade && this.ghostRec) this.stepGhost(s);
    else if (this.gigs) this.stepGigs(dt, s, nearMissesNow, trafficHitsNow + pev.hits.length + (s.events.includes('scenery_hit') ? 1 : 0));
    if (this.endless) this.stepEndless(s.position);

    // Where are we in the world? Near a zone boundary two environments blend.
    const here = blendAt(this.world, seg.index);
    const envHere = this.world.zones[here.zone].env;
    const envNext = this.world.zones[here.neighbour].env;
    const timeHere = this.timeFor(envHere);
    if (timeHere === 'night' && (!this.arcade || this.arcade.phase === 'running')) this.driveNightM += (s.speedKph / 3.6) * dt;
    if (here.zone !== this.lastZone) {
      if (this.lastZone >= 0) {
        this.zoneBanner.setText(this.endless ? `AREA ${this.stage + 1}: ${envHere.name.toUpperCase()}` : envHere.name.toUpperCase()).setVisible(true);
        this.zoneBannerTime = 2.5;
      }
      this.lastZone = here.zone;
    }
    this.zoneBannerTime = Math.max(0, this.zoneBannerTime - dt);
    if (this.zoneBannerTime === 0) this.zoneBanner.setVisible(false);

    // Road-surface rumble and impact kick move only the outside world; the cockpit stays put.
    const rumble = s.speedKph < 20 ? 0 : s.surface === 'grass' ? 2 : s.surface === 'shoulder' ? 1 : 0;
    const kick = Math.round(Math.max(rumble, this.shake));
    const jolt = kick === 0 ? 0 : (this.game.getFrame() % 2 === 0 ? kick : -kick);
    this.gfx.setY(jolt);
    this.sky.update(dt, envHere.id);
    if (Math.round(this.sky.gloom * GLOOM_STEPS) !== this.gloomStep) this.recolour();
    const gloom = this.sky.gloom;
    this.backdrop.update({ env: envHere, time: timeHere }, { env: envNext, time: this.timeFor(envNext) }, here.t, seg.curve * Math.min(1, s.speedKph / REFERENCE_SPEED_KPH) * dt, jolt, this.road.yawPixels(s.heading), envHere.fixedLook || timeHere === 'night' ? 0 : gloom);

    // Weather follows the time of day (storms), blended across zone boundaries; it thickens the road fog too.
    const wTarget = lerpWeather(weatherForTime(timeHere), weatherForTime(this.timeFor(envNext)), here.t);
    wTarget.rain = Math.max(wTarget.rain, this.sky.rain);
    wTarget.fog = Math.max(wTarget.fog, this.sky.fog, this.roadEvents?.fogAt(s.position) ?? 0);
    this.weather.update(dt, wTarget, timeHere === 'night' ? 0.55 : 1, (seg.palette ?? envHere.palette).fog);
    if (this.windshield.update(dt, this.weather.level.rain, s.speedKph, timeHere === 'night')) this.driveAudio.sfx('wiper');
    const rainNow = this.weather.level.rain;
    this.roadWet += Math.max(-0.04 * dt, Math.min(0.15 * dt, rainNow - this.roadWet));
    this.road.wet = Math.min(1, this.roadWet * 1.5);
    this.road.rain = rainNow;
    this.road.time += dt;
    this.road.setFogScale(1 + 2.6 * this.weather.level.fog); // thick fog: things loom out of it as you drive
    const chased = this.police.state === 'pursuit';
    if (this.arcade) audio.playMusic(chased ? 'pursuit' : 'arcade', chased ? [] : [this.rival ? 'rival' : envHere.id]);
    else {
      // Free drive: the radio, or quiet.
      const radio = getSettings().radio;
      audio.playMusic(null, radio ? [RADIO] : []);
      this.radioHud?.update(radio, audio.songTitle, this.endless ? `AREA ${this.stage + 1}   ${fmtMiles(this.freeM, 1)}` : null);
    }
    this.driveAudio.update(dt, buildDriveFrame({
      speedKph: s.speedKph, position: s.position, playerX: s.playerX, rpm: s.rpm, throttle: s.throttle, brake: s.brake,
      skidding: s.skidding, surface: s.surface, shifting: s.shifting, damage: s.damage, fuel: s.engineBlown ? 0 : s.fuel, // a dead engine is silent
      topSpeedKph: this.engineInit.topSpeedKph, idleRpm: this.engineInit.idleRpm, redlineRpm: this.engineInit.redlineRpm,
      trackLength: this.road.trackLength, unitsPerMetre: UNITS_PER_METRE, rain: this.weather.level.rain,
      traffic: this.trafficOn ? this.traffic.cars : [], police: this.police.units,
    }));
    this.road.render({ position: s.position, playerX: s.playerX, heading: s.heading });
    this.scenery.setTimeOfDay(envHere.fixedLook ? 'day' : timeHere, !!envHere.fixedLook, gloom);
    this.scenery.update(jolt);
    this.trafficView.setTimeOfDay(envHere.fixedLook ? 'day' : timeHere, gloom);
    this.trafficView.update(this.trafficOn ? this.traffic.cars : [], s.position, this.road.trackLength, jolt);
    this.pickupView?.update(this.pickups.items, s.position, this.road.trackLength, jolt);
    this.policeView.setTimeOfDay(envHere.fixedLook ? 'day' : timeHere, gloom);
    this.policeView.update(this.police.units, s.position, this.road.trackLength, jolt);
    if (this.eventView && this.roadEvents) {
      this.eventView.setTimeOfDay(envHere.fixedLook ? 'day' : timeHere, gloom);
      this.eventView.update(this.roadEvents.obstacles, s.position, this.road.trackLength, jolt);
    }
    if (this.rival) this.drawRival(s, jolt, envHere.fixedLook ? 'day' : timeHere, gloom);
    if (this.ghostView) this.drawGhost(s, jolt, envHere.fixedLook ? 'day' : timeHere, gloom);
    let nearestBehind = 1e9;
    for (const c of this.police.rearView(player, 1e9)) if (c.distance < nearestBehind) nearestBehind = c.distance;
    this.pursuitHud.update(dt, this.police, s.speedKph, nearestBehind);
    if (this.arcade) this.arcadeHud?.update(this.arcade, s.speedKph);
    // Demo car in the mirror (toggle P): a police car trailing the player, closing and falling back.
    this.rearDist += (this.rearDemo ? Math.sin(this.time.now / 1500) * 80 * dt * 10 : 0);
    this.rearDist = Phaser.Math.Clamp(this.rearDist, 150, 1800);
    const behind = this.road.findSegment(Math.max(0, s.position - 6 * this.cfg.segmentLength));
    this.updateSignal(s.steerAngle);
    this.cockpit.update(s, dt, {
      signal: this.signal,
      headlights: timeHere === 'night' || timeHere === 'storm' || this.weather.level.rain > 0.2,
      manual: this.model.transmission.mode === 'manual',
      palette: seg.palette ?? envHere.palette,
      timeOfDay: timeHere,
      gloom,
      position: s.position,
      curveBehind: behind.curve,
      side: this.trafficOn ? { left: this.traffic.carBeside(player, -1), right: this.traffic.carBeside(player, 1) } : { left: false, right: false },
      rearCars: [
        ...forMirror([...(this.trafficOn ? this.traffic.rearCars(player) : []), ...this.police.rearView(player), ...this.rivalBehind(s.position)]),
        ...(this.rearDemo ? [{ distance: this.rearDist, x: 0.1, color: 0x2a3a8a, lights: true }] : []),
      ],
    });
    this.drawHud();
  }

  private drawHud(): void {
    this.hud.setVisible(this.debugHud);
    this.hint.setVisible(this.debugHud);
    if (!this.debugHud) {
      this.hudGfx.clear();
      if (this.flash > 0) this.hudGfx.fillStyle(0xff3030, this.flash * 2).fillRect(0, 0, 960, 540);
      return;
    }
    const s = this.model.state;
    const v = this.model.vehicle;
    const tr = this.model.transmission;
    this.hud.setText([
      `${v.name.toUpperCase()}   ${tr.mode.toUpperCase()}`,
      `${Math.round(kphToMph(s.speedKph))} MPH   GEAR ${s.gear}${s.shifting ? ' *' : ''}   ${Math.round(s.rpm)} RPM`,
      `FUEL ${s.fuel.toFixed(1)}/${v.fuelCapacity} L   DAMAGE ${Math.round(s.damage)}%`,
      `${s.surface.toUpperCase()}${s.skidding ? '  SKID' : ''}   FPS ${Math.round(this.game.loop.actualFps)}   ${this.timeLabel()}`,
      `WORLD ${WORLDS[this.worldIndex].label}  SCENERY ${this.scenery.drawn}`,
      `TRAFFIC ${this.trafficOn ? DIFFICULTIES[this.diffIndex] : 'off'}  CARS ${this.traffic.activeCount}  PASSED ${this.traffic.stats.passed}  NEAR ${this.traffic.stats.nearMisses}  HITS ${this.traffic.stats.hits}`,
    ]);

    // RPM bar with redline zone, and a fuel bar.
    const g = this.hudGfx;
    g.clear();
    const x = 8, y = 86, w = 220, h = 10;
    const frac = Phaser.Math.Clamp((s.rpm - v.idleRpm) / (v.redlineRpm - v.idleRpm), 0, 1);
    g.fillStyle(0x000000, 0.7).fillRect(x - 2, y - 2, w + 4, h + 4);
    g.fillStyle(frac > 0.88 ? 0xe8344a : 0xffd23f, 1).fillRect(x, y, w * frac, h);
    g.fillStyle(0xe8344a, 0.5).fillRect(x + w * 0.88, y, w * 0.12, h);
    g.fillStyle(0x000000, 0.7).fillRect(x - 2, y + 14, w + 4, 8);
    g.fillStyle(0x4de1ff, 1).fillRect(x, y + 16, w * (s.fuel / v.fuelCapacity), 4);
    if (this.flash > 0) g.fillStyle(0xff3030, this.flash * 2).fillRect(0, 0, 960, 540);
  }
}
