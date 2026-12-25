import Phaser from 'phaser';
import { checkProgress, unlockedLines } from '../career/Progress';
import { queueToasts, showToasts } from '../UI/Toasts';
import { audio } from '../audio/AudioManager';
import { MuteButton } from '../UI/MuteButton';
import { startDrive } from './startDrive';
import { getProfile } from '../economy/currentProfile';
import { saveManager } from '../save/SaveManager';
import { getSettings, updateSettings } from '../save/Settings';
import { fmtMiles } from '../systems/units';
import { rankFor } from '../career/Career';
import { FreeSetup, cycleSetup, freeStartEnv, setupLabel } from '../systems/FreeSetup';
import { ENVIRONMENTS } from '../road/environments/Environments';
import { LESSONS, nextLesson } from '../systems/DrivingSchool';
import { SceneKeys, TextureKeys, VIRTUAL_WIDTH, VIRTUAL_HEIGHT, Colors, FONT, GAME_TITLE, GAME_VERSION } from '../core/config';

interface MenuItem {
  label: string;
  milestone: string;
  /** If set, opens this scene instead of the placeholder. */
  scene?: string;
}

const ALL_ITEMS: MenuItem[] = [
  { label: 'ARCADE', milestone: '', scene: SceneKeys.ArcadeMenu },
  { label: 'CAREER', milestone: '', scene: SceneKeys.Career },
  { label: 'FREE DRIVE', milestone: '', scene: 'free' },
  { label: 'GARAGE', milestone: '', scene: SceneKeys.Garage },
  { label: 'DRIVING SCHOOL', milestone: '', scene: 'school' },
  { label: 'TROPHY ROOM', milestone: '', scene: SceneKeys.Trophy },
  { label: 'SETTINGS', milestone: '', scene: SceneKeys.Settings },
  { label: 'ROAD TEST (DEV)', milestone: '', scene: SceneKeys.RoadTest },
];

/** The developer road test is only offered in development builds. */
const ITEMS: MenuItem[] = ALL_ITEMS.filter((i) => import.meta.env.DEV || i.scene !== SceneKeys.RoadTest);

/** Title screen. Navigable by keyboard, gamepad, mouse and touch. */
export class MainMenuScene extends Phaser.Scene {
  private selected = 0;
  private buttons: Phaser.GameObjects.Image[] = [];
  private lastPadDir = 0;
  private lastPadSide = 0;
  private padAHeld = false;
  private ready = false;
  /** The free-drive choices (new or continue, then cops on or off), drawn over the menu; null when closed. */
  private panel: { objects: Phaser.GameObjects.GameObject[]; buttons: Phaser.GameObjects.Image[]; actions: (() => void)[]; adjust: (((dir: 1 | -1) => void) | undefined)[]; selected: number } | null = null;

  /** Back from a lesson: open the lesson list again. */
  private openSchool = false;

  constructor() {
    super(SceneKeys.MainMenu);
  }

  init(data?: { school?: boolean }): void {
    this.openSchool = !!data?.school;
  }

  create(): void {
    audio.attach();
    audio.playMusic('menu');
    audio.duckMusic(1);
    this.selected = 0;
    this.buttons = [];
    this.panel = null;
    const cx = VIRTUAL_WIDTH / 2;

    this.add.image(cx, VIRTUAL_HEIGHT / 2, TextureKeys.TitleBackground);
    this.add.rectangle(cx, VIRTUAL_HEIGHT / 2, VIRTUAL_WIDTH, VIRTUAL_HEIGHT, 0x000000, 0.35);

    this.add.text(cx + 3, 63, GAME_TITLE, { fontFamily: FONT, resolution: 2, fontSize: '56px', fontStyle: 'bold', color: '#000000' }).setOrigin(0.5);
    this.add.text(cx, 60, GAME_TITLE, { fontFamily: FONT, resolution: 2, fontSize: '56px', fontStyle: 'bold', color: Colors.yellow }).setOrigin(0.5);

    ITEMS.forEach((item, i) => {
      // Seven or more items: a little closer together (and slightly slimmer buttons) so they all fit.
      const gap = ITEMS.length > 7 ? 44 : ITEMS.length > 6 ? 46 : ITEMS.length > 5 ? 50 : 56;
      const y = (ITEMS.length > 6 ? 160 : 175) + i * gap;
      const btn = this.add.image(cx, y, TextureKeys.ButtonNormal).setInteractive({ useHandCursor: true });
      if (gap < 48) btn.setDisplaySize(240, gap - 4);
      this.add.text(cx, y, item.label, { fontFamily: FONT, resolution: 2, fontSize: '24px', fontStyle: 'bold', color: Colors.white }).setOrigin(0.5);
      btn.on('pointerover', () => this.select(i));
      btn.on('pointerdown', () => {
        this.select(i);
        this.activate();
      });
      this.buttons.push(btn);
    });

    const prof = getProfile();
    // Rewards earned somewhere with no results screen (free drive, buying a car) are shown here.
    const earned = checkProgress(prof);
    if (earned.cash > 0) {
      queueToasts(unlockedLines(earned));
      saveManager.requestSave();
    }
    this.time.delayedCall(300, () => showToasts(this));
    const summary = '$' + prof.money.toLocaleString('en-US') + '   REP ' + prof.reputation + '   ' + rankFor(prof.reputation).name.toUpperCase();
    this.add.text(12, 12, summary, { fontFamily: FONT, resolution: 2, fontSize: '16px', fontStyle: 'bold', color: Colors.cyan, stroke: '#000000', strokeThickness: 3 });
    const notice = saveManager.lastReport.notice;
    if (notice) {
      const n = this.add.text(cx, VIRTUAL_HEIGHT - 40, notice, { fontFamily: FONT, resolution: 2, fontSize: '15px', fontStyle: 'bold', color: '#ff9a4a', backgroundColor: '#000000cc', padding: { x: 8, y: 4 }, align: 'center' }).setOrigin(0.5, 1);
      this.time.delayedCall(9000, () => n.destroy());
    }
    this.add.text(12, VIRTUAL_HEIGHT - 12, `v${GAME_VERSION}`, { fontFamily: FONT, resolution: 2, fontSize: '14px', color: '#c8c4d8', stroke: '#000000', strokeThickness: 3 }).setOrigin(0, 1);
    this.add.text(cx, VIRTUAL_HEIGHT - 14, 'W/S OR ARROWS + ENTER   |   TAP TO SELECT', { fontFamily: FONT, resolution: 2, fontSize: '15px', color: '#c8c4d8', stroke: '#000000', strokeThickness: 3 }).setOrigin(0.5, 1);

    const kb = this.input.keyboard;
    kb?.on('keydown-UP', () => this.move(-1));
    kb?.on('keydown-W', () => this.move(-1));
    kb?.on('keydown-DOWN', () => this.move(1));
    kb?.on('keydown-S', () => this.move(1));
    kb?.on('keydown-ENTER', () => this.activate());
    kb?.on('keydown-SPACE', () => this.activate());
    kb?.on('keydown-ESC', () => this.panel && this.closePanel());
    // Setting rows on a panel (free-drive setup): left / right step through the choices.
    kb?.on('keydown-LEFT', () => this.adjustPanel(-1));
    kb?.on('keydown-RIGHT', () => this.adjustPanel(1));

    this.select(0);
    this.ready = true;
    if (this.openSchool) {
      this.select(ITEMS.findIndex((i) => i.scene === 'school'));
      this.schoolMenu();
    }
    new MuteButton(this, VIRTUAL_WIDTH - 12, 22, 20, 13, 1);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => (this.ready = false));
  }

  update(): void {
    // Gamepad: D-pad / left stick to move, A to confirm.
    const pad = this.input.gamepad?.getPad(0);
    if (!pad) return;
    const dir = pad.up || pad.leftStick.y < -0.5 ? -1 : pad.down || pad.leftStick.y > 0.5 ? 1 : 0;
    if (dir !== 0 && dir !== this.lastPadDir) this.move(dir);
    this.lastPadDir = dir;
    const side = pad.left || pad.leftStick.x < -0.5 ? -1 : pad.right || pad.leftStick.x > 0.5 ? 1 : 0;
    if (side !== 0 && side !== this.lastPadSide) this.adjustPanel(side);
    this.lastPadSide = side;
    if (pad.A && !this.padAHeld) this.activate();
    this.padAHeld = pad.A;
  }

  private select(index: number): void {
    const next = (index + ITEMS.length) % ITEMS.length;
    if (this.ready && next !== this.selected) audio.sfx('uiMove');
    this.selected = next;
    this.buttons.forEach((b, i) => b.setTexture(i === this.selected ? TextureKeys.ButtonSelected : TextureKeys.ButtonNormal));
  }

  private move(dir: number): void {
    if (!this.panel) return this.select(this.selected + dir);
    const p = this.panel;
    p.selected = (p.selected + dir + p.buttons.length) % p.buttons.length;
    audio.sfx('uiMove');
    this.paintPanel();
  }

  private adjustPanel(dir: 1 | -1): void {
    const fn = this.panel?.adjust[this.panel.selected];
    if (!fn) return;
    audio.sfx('uiMove');
    fn(dir);
  }

  private paintPanel(): void {
    this.panel?.buttons.forEach((b, i) => b.setTexture(i === this.panel!.selected ? TextureKeys.ButtonSelected : TextureKeys.ButtonNormal));
  }

  private closePanel(): void {
    this.panel?.objects.forEach((o) => o.destroy());
    this.panel = null;
  }

  /** Opens a choice box over the menu: a title, a line of detail, and buttons (the last one is BACK). */
  private openPanel(title: string, detail: string, choices: { label: string; act: () => void; adjust?: (dir: 1 | -1) => void }[], selected = 0, gap = 56): void {
    this.closePanel();
    const cx = VIRTUAL_WIDTH / 2;
    const compact = gap < 56;
    const h = 130 + choices.length * gap;
    const top = VIRTUAL_HEIGHT / 2 - h / 2;
    const objects: Phaser.GameObjects.GameObject[] = [
      this.add.rectangle(cx, VIRTUAL_HEIGHT / 2, VIRTUAL_WIDTH, VIRTUAL_HEIGHT, 0x000000, 0.6).setInteractive(), // blocks taps on the menu behind
      this.add.rectangle(cx, VIRTUAL_HEIGHT / 2, 470, h, 0x14122a, 0.96).setStrokeStyle(2, 0x4a4880),
      this.add.text(cx, top + 30, title, { fontFamily: FONT, resolution: 2, fontSize: '28px', fontStyle: 'bold', color: Colors.yellow, stroke: '#000000', strokeThickness: 4 }).setOrigin(0.5),
      this.add.text(cx, top + 66, detail, { fontFamily: FONT, resolution: 2, fontSize: '16px', fontStyle: 'bold', color: Colors.cyan, align: 'center' }).setOrigin(0.5),
    ];
    const buttons: Phaser.GameObjects.Image[] = [];
    const still = { x: this.input.activePointer.x, y: this.input.activePointer.y };
    choices.forEach((c, i) => {
      const y = top + 120 + i * gap;
      const b = this.add.image(cx, y, TextureKeys.ButtonNormal).setInteractive({ useHandCursor: true });
      if (compact) b.setDisplaySize(430, gap - 6);
      const t = this.add.text(cx, y, c.label, { fontFamily: FONT, resolution: 2, fontSize: compact ? '17px' : '22px', fontStyle: 'bold', color: Colors.white }).setOrigin(0.5);
      b.on('pointerover', (ptr: Phaser.Input.Pointer) => {
        // A panel redrawn under a resting mouse must not steal the keyboard's row: only a real move selects.
        if (ptr.x === still.x && ptr.y === still.y) return;
        if (this.panel && this.panel.selected !== i) { this.panel.selected = i; this.paintPanel(); }
      });
      b.on('pointerdown', () => {
        if (!this.panel) return;
        this.panel.selected = i;
        this.activate();
      });
      buttons.push(b);
      objects.push(b, t);
    });
    this.panel = { objects, buttons, actions: choices.map((c) => c.act), adjust: choices.map((c) => c.adjust), selected };
    this.paintPanel();
  }

  /** Free drive, step 1: carry on with the saved drive, or start a new one. */
  private freeDriveMenu(): void {
    const saved = getProfile().freeDrive;
    if (!saved) return this.setupMenu(true);
    const env = ENVIRONMENTS.find((e) => e.id === saved.envId);
    this.openPanel('FREE DRIVE', `SAVED DRIVE: AREA ${saved.stage + 1}${env ? ' - ' + env.name.toUpperCase() : ''}\n${fmtMiles(saved.distanceM, 1)} DRIVEN`, [
      { label: 'CONTINUE', act: () => this.setupMenu(false) },
      { label: 'NEW DRIVE', act: () => this.setupMenu(true) },
      { label: 'BACK', act: () => this.closePanel() },
    ]);
  }

  /**
   * Free drive, step 2: the sandbox setup (road, weather, time of day, traffic, police). Every road is open in
   * free drive; the last choices are remembered. Tap a row (or ENTER) for the next choice, LEFT / RIGHT to step.
   */
  private setupMenu(fresh: boolean, selected = 0): void {
    const s = getSettings();
    const setup = s.freeSetup;
    const set = (next: FreeSetup, row: number) => {
      updateSettings({ freeSetup: next });
      this.setupMenu(fresh, row);
    };
    const row = (i: number, kind: keyof FreeSetup, name: string) => ({
      label: `${name}: ${setupLabel(kind, setup[kind])}`,
      act: () => set(cycleSetup(setup, kind, 1), i),
      adjust: (dir: 1 | -1) => set(cycleSetup(setup, kind, dir), i),
    });
    const cops = () => {
      updateSettings({ freeCops: !getSettings().freeCops });
      this.setupMenu(fresh, 5);
    };
    const go = () => {
      const profile = getProfile();
      if (fresh || !profile.freeDrive) {
        profile.freeDrive = { stage: 0, distanceM: 0, envId: freeStartEnv(getSettings().freeSetup, null), earned: 0 };
        saveManager.requestSave();
      }
      this.closePanel();
      void startDrive(this, profile.selectedVehicle, false, { free: { cops: getSettings().freeCops } });
    };
    this.openPanel(fresh ? 'NEW DRIVE' : 'CONTINUE DRIVE', fresh ? 'ALL 7 ROADS OPEN - IT GETS HARDER AS YOU GO' : 'CONTINUING YOUR DRIVE', [
      row(0, 'road', 'ROAD'),
      row(1, 'weather', 'WEATHER'),
      row(2, 'time', 'TIME'),
      row(3, 'traffic', 'TRAFFIC'),
      row(4, 'events', 'ROAD EVENTS'),
      { label: `COPS: ${s.freeCops ? 'ON' : 'OFF'}`, act: cops, adjust: () => cops() },
      { label: 'START DRIVING', act: go },
      { label: 'BACK', act: () => (getProfile().freeDrive ? this.freeDriveMenu() : this.closePanel()) },
    ], selected, 44);
  }

  /** Driving school: the eight lessons (passed ones marked), starting on the first one not passed yet. */
  private schoolMenu(): void {
    const done = getProfile().school;
    const start = (i: number) => {
      this.closePanel();
      void startDrive(this, 'vortex_gt', false, { school: i });
    };
    this.openPanel('DRIVING SCHOOL', `${done.length} OF ${LESSONS.length} PASSED - A LOANER CAR, NOTHING TO LOSE`, [
      ...LESSONS.map((l, i) => ({ label: `${i + 1}. ${l.title}${done.includes(l.id) ? '   - PASSED' : ''}`, act: () => start(i) })),
      { label: 'BACK', act: () => this.closePanel() },
    ], nextLesson(done), 42);
  }

  private activate(): void {
    audio.sfx('uiSelect');
    if (this.panel) {
      this.panel.actions[this.panel.selected]();
      return;
    }
    const item = ITEMS[this.selected];
    if (item.scene === 'free') {
      this.freeDriveMenu();
      return;
    }
    if (item.scene === 'school') {
      this.schoolMenu();
      return;
    }
    if (item.scene === SceneKeys.RoadTest) {
      void startDrive(this, getProfile().selectedVehicle, false);
      return;
    }
    if (item.scene) {
      this.scene.start(item.scene);
      return;
    }
    this.scene.start(SceneKeys.Placeholder, { title: item.label, milestone: item.milestone });
  }
}
