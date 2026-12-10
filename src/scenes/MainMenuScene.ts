import Phaser from 'phaser';
import { audio } from '../audio/AudioManager';
import { MuteButton } from '../UI/MuteButton';
import { startDrive } from './startDrive';
import { getProfile } from '../economy/currentProfile';
import { saveManager } from '../save/SaveManager';
import { getSettings, updateSettings } from '../save/Settings';
import { fmtMiles } from '../systems/units';
import { isEnvUnlocked, rankFor } from '../career/Career';
import { ENVIRONMENTS } from '../road/environments/Environments';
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
  private padAHeld = false;
  private ready = false;
  /** The free-drive choices (new or continue, then cops on or off), drawn over the menu; null when closed. */
  private panel: { objects: Phaser.GameObjects.GameObject[]; buttons: Phaser.GameObjects.Image[]; actions: (() => void)[]; selected: number } | null = null;

  constructor() {
    super(SceneKeys.MainMenu);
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
      const y = 175 + i * (ITEMS.length > 5 ? 50 : 56);
      const btn = this.add.image(cx, y, TextureKeys.ButtonNormal).setInteractive({ useHandCursor: true });
      this.add.text(cx, y, item.label, { fontFamily: FONT, resolution: 2, fontSize: '24px', fontStyle: 'bold', color: Colors.white }).setOrigin(0.5);
      btn.on('pointerover', () => this.select(i));
      btn.on('pointerdown', () => {
        this.select(i);
        this.activate();
      });
      this.buttons.push(btn);
    });

    const prof = getProfile();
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

    this.select(0);
    this.ready = true;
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

  private paintPanel(): void {
    this.panel?.buttons.forEach((b, i) => b.setTexture(i === this.panel!.selected ? TextureKeys.ButtonSelected : TextureKeys.ButtonNormal));
  }

  private closePanel(): void {
    this.panel?.objects.forEach((o) => o.destroy());
    this.panel = null;
  }

  /** Opens a choice box over the menu: a title, a line of detail, and buttons (the last one is BACK). */
  private openPanel(title: string, detail: string, choices: { label: string; act: () => void }[], selected = 0): void {
    this.closePanel();
    const cx = VIRTUAL_WIDTH / 2;
    const h = 130 + choices.length * 56;
    const top = VIRTUAL_HEIGHT / 2 - h / 2;
    const objects: Phaser.GameObjects.GameObject[] = [
      this.add.rectangle(cx, VIRTUAL_HEIGHT / 2, VIRTUAL_WIDTH, VIRTUAL_HEIGHT, 0x000000, 0.6).setInteractive(), // blocks taps on the menu behind
      this.add.rectangle(cx, VIRTUAL_HEIGHT / 2, 470, h, 0x14122a, 0.96).setStrokeStyle(2, 0x4a4880),
      this.add.text(cx, top + 30, title, { fontFamily: FONT, resolution: 2, fontSize: '28px', fontStyle: 'bold', color: Colors.yellow, stroke: '#000000', strokeThickness: 4 }).setOrigin(0.5),
      this.add.text(cx, top + 66, detail, { fontFamily: FONT, resolution: 2, fontSize: '16px', fontStyle: 'bold', color: Colors.cyan, align: 'center' }).setOrigin(0.5),
    ];
    const buttons: Phaser.GameObjects.Image[] = [];
    choices.forEach((c, i) => {
      const y = top + 120 + i * 56;
      const b = this.add.image(cx, y, TextureKeys.ButtonNormal).setInteractive({ useHandCursor: true });
      const t = this.add.text(cx, y, c.label, { fontFamily: FONT, resolution: 2, fontSize: '22px', fontStyle: 'bold', color: Colors.white }).setOrigin(0.5);
      b.on('pointerover', () => {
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
    this.panel = { objects, buttons, actions: choices.map((c) => c.act), selected };
    this.paintPanel();
  }

  /** Free drive, step 1: carry on with the saved drive, or start a new one. */
  private freeDriveMenu(): void {
    const saved = getProfile().freeDrive;
    if (!saved) return this.copsMenu(true);
    const env = ENVIRONMENTS.find((e) => e.id === saved.envId);
    this.openPanel('FREE DRIVE', `SAVED DRIVE: AREA ${saved.stage + 1}${env ? ' - ' + env.name.toUpperCase() : ''}\n${fmtMiles(saved.distanceM, 1)} DRIVEN`, [
      { label: 'CONTINUE', act: () => this.copsMenu(false) },
      { label: 'NEW DRIVE', act: () => this.copsMenu(true) },
      { label: 'BACK', act: () => this.closePanel() },
    ]);
  }

  /** Free drive, step 2: police on or off (the last choice is remembered), then go. */
  private copsMenu(fresh: boolean): void {
    const go = (cops: boolean) => {
      updateSettings({ freeCops: cops });
      const profile = getProfile();
      if (fresh || !profile.freeDrive) {
        // A new endless drive starts in any road you have opened up.
        const rep = profile.reputation;
        const roads = ENVIRONMENTS.filter((e) => isEnvUnlocked(rep, e.id));
        profile.freeDrive = { stage: 0, distanceM: 0, envId: roads[Math.floor(Math.random() * roads.length)].id, earned: 0 };
        saveManager.requestSave();
      }
      this.closePanel();
      void startDrive(this, profile.selectedVehicle, false, { free: { cops } });
    };
    this.openPanel('POLICE?', fresh ? 'NEW DRIVE: IT GETS HARDER THE FARTHER YOU GO' : 'CONTINUING YOUR DRIVE', [
      { label: 'COPS ON', act: () => go(true) },
      { label: 'COPS OFF', act: () => go(false) },
      { label: 'BACK', act: () => (getProfile().freeDrive ? this.freeDriveMenu() : this.closePanel()) },
    ], getSettings().freeCops ? 0 : 1);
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
