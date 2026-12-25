import { TIRES, TIRE_CHOICES } from '../systems/Assists';
import Phaser from 'phaser';
import { audio } from '../audio/AudioManager';
import { saveManager } from '../save/SaveManager';
import { SceneKeys, TextureKeys, Colors, FONT, MIN_TEXT } from '../core/config';
import { VEHICLES, getVehicle } from '../vehicles/VehicleRoster';
import { VehicleSpec } from '../vehicles/VehicleSpec';
import { getProfile } from '../economy/currentProfile';
import { addMoney, buyUpgrade, buyVehicle, effectiveSpec, fuelLevel, fullRepairCost, gasUp, gasUpCost, nextUpgradeCost, owns, repair, selectVehicle } from '../economy/Profile';
import { MAX_UPGRADE_LEVEL, UPGRADES, UPGRADE_KEYS, UpgradeKey } from '../economy/UpgradeData';
import { STAT_MAX, applyUpgrades } from '../economy/VehicleTuning';
import { kphToMph, litresToGallons } from '../systems/units';
import { performanceOf } from '../vehicles/Performance';
import { startDrive } from './startDrive';
import { profileLine } from '../vehicles/CarProfile';
import { emptyStats, fmtDuration } from '../economy/VehicleStats';
import { COCKPIT_TEXTURES, ensureCockpitAssets, trinketPlace } from '../UI/CockpitView';
import { CockpitTrinkets, needleTexture } from '../UI/CockpitTrinkets';
import { STYLE_ROWS, cycleStyle, styleLabel } from '../vehicles/CockpitStyle';
import { activePlanId, cyclePlan, getPlan, nextInPlan, planCostLeft, planProgress } from '../economy/Presets';

type Mode = 'showroom' | 'workshop' | 'cockpit';
const MODES: Mode[] = ['showroom', 'workshop', 'cockpit'];
/** The cockpit preview: the dash drawn at 60% size on the left. */
const PREVIEW = { x: 12, y: 128, scale: 0.6 };

const PANEL = { x: 600, y: 56, w: 344, h: 440 };
/** Workshop row spacing (7 upgrades, repair, gas). */
const ROW = 36;
const SHIFT_X = -180; // scenes are shifted left so the car sits on the left 60% and the panel covers the rest

/** Car stats in plain numbers: real figures where there is one (measured by driving the car), otherwise a score out of 10. */
const outOf10 = (v: number, max: number) => `${(Math.round((v / max) * 100) / 10).toFixed(1)} / 10`;
/** `shown`: the number as displayed, with `unit` and `dp` decimals, so an upgrade can show its exact change. */
const STATS: { label: string; get: (s: VehicleSpec) => number; max: number; fmt: (s: VehicleSpec) => string; shown: (s: VehicleSpec) => number; unit: string; dp: number }[] = [
  { label: 'TOP SPEED', get: (s) => s.topSpeedKph, max: STAT_MAX.topSpeedKph, fmt: (s) => `${Math.round(kphToMph(s.topSpeedKph))} MPH`, shown: (s) => Math.round(kphToMph(s.topSpeedKph)), unit: ' MPH', dp: 0 },
  { label: '0-60 MPH', get: (s) => s.acceleration, max: STAT_MAX.acceleration, fmt: (s) => `${performanceOf(s).zeroToSixty.toFixed(1)} SEC`, shown: (s) => Math.round(performanceOf(s).zeroToSixty * 10) / 10, unit: ' SEC', dp: 1 },
  { label: 'GRIP', get: (s) => s.handling, max: STAT_MAX.handling, fmt: (s) => outOf10(s.handling, STAT_MAX.handling), shown: (s) => Math.round((s.handling / STAT_MAX.handling) * 100) / 10, unit: '', dp: 1 },
  { label: 'STOPS IN', get: (s) => s.braking, max: STAT_MAX.braking, fmt: (s) => `${Math.round(performanceOf(s).stopFeet)} FT`, shown: (s) => Math.round(performanceOf(s).stopFeet), unit: ' FT', dp: 0 },
  { label: 'FUEL TANK', get: (s) => s.fuelCapacity, max: STAT_MAX.fuelCapacity, fmt: (s) => `${Math.round(litresToGallons(s.fuelCapacity))} GAL`, shown: (s) => Math.round(litresToGallons(s.fuelCapacity)), unit: ' GAL', dp: 0 },
  { label: 'TOUGHNESS', get: (s) => s.damageResistance, max: STAT_MAX.damageResistance, fmt: (s) => outOf10(s.damageResistance, STAT_MAX.damageResistance), shown: (s) => Math.round((s.damageResistance / STAT_MAX.damageResistance) * 100) / 10, unit: '', dp: 1 },
];

/** The exact change an upgrade makes, as shown ("+5 MPH", "-0.3 SEC"); empty when the shown number does not move. */
export function statChange(st: (typeof STATS)[number], from: VehicleSpec, to: VehicleSpec): string {
  const d = Math.round((st.shown(to) - st.shown(from)) * 10 ** st.dp) / 10 ** st.dp;
  return d === 0 ? '' : `${d > 0 ? '+' : ''}${d.toFixed(st.dp)}${st.unit}`;
}

const money = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;

/**
 * The garage: a showroom to look at and buy cars, and a workshop to upgrade and repair them.
 * Keyboard: Up/Down select, Left/Right change car (workshop), Tab switches tab, Enter acts, D drives, Esc backs out.
 * Mouse/touch: tap a row to select it, tap the big button to act.
 */
export class GarageScene extends Phaser.Scene {
  private mode: Mode = 'showroom';
  private cursor = 0; // showroom: vehicle index; workshop: 0..6 upgrades, 7 repair, 8 gas
  private view!: Phaser.GameObjects.Container;
  private bgShowroom!: Phaser.GameObjects.Image;
  private bgWorkshop!: Phaser.GameObjects.Image;
  /** Mirrored copies that continue the art over the strip on the right that the left shift would otherwise leave empty. */
  private bgShowroomMirror!: Phaser.GameObjects.Image;
  private bgWorkshopMirror!: Phaser.GameObjects.Image;
  private messageTime = 0;
  private msgText!: Phaser.GameObjects.Text;
  private driving = false;
  private preview?: CockpitTrinkets;
  private previewTime = 0;

  constructor() {
    super(SceneKeys.Garage);
  }

  create(): void {
    audio.attach();
    audio.playMusic('menu');
    audio.duckMusic(1);
    this.mode = 'showroom';
    this.driving = false;
    this.preview = undefined;
    const p = getProfile();
    this.cursor = Math.max(0, VEHICLES.findIndex((v) => v.id === p.selectedVehicle));
    this.bgShowroom = this.add.image(SHIFT_X, 0, 'garage_showroom_bg').setOrigin(0, 0);
    this.bgWorkshop = this.add.image(SHIFT_X, 0, 'garage_workshop_bg').setOrigin(0, 0);
    // A flipped copy starting where the art ends continues it seamlessly (the left edge of the copy equals the right edge of the art).
    this.bgShowroomMirror = this.add.image(960 + SHIFT_X, 0, 'garage_showroom_bg').setOrigin(0, 0).setFlipX(true);
    this.bgWorkshopMirror = this.add.image(960 + SHIFT_X, 0, 'garage_workshop_bg').setOrigin(0, 0).setFlipX(true);
    this.view = this.add.container(0, 0);
    this.msgText = this.add.text(300, 508, '', { fontFamily: FONT, resolution: 2, fontSize: '16px', fontStyle: 'bold', color: Colors.yellow, stroke: '#000000', strokeThickness: 3 }).setOrigin(0.5, 0).setDepth(50);

    const kb = this.input.keyboard!;
    kb.on('keydown-UP', () => this.moveCursor(-1));
    kb.on('keydown-DOWN', () => this.moveCursor(1));
    kb.on('keydown-W', () => this.moveCursor(-1));
    kb.on('keydown-S', () => this.moveCursor(1));
    kb.on('keydown-LEFT', () => this.changeCar(-1));
    kb.on('keydown-RIGHT', () => this.changeCar(1));
    kb.on('keydown-A', () => this.changeCar(-1));
    kb.on('keydown-D', () => this.drive());
    kb.on('keydown-TAB', (e: KeyboardEvent) => {
      e.preventDefault();
      this.setMode(MODES[(MODES.indexOf(this.mode) + 1) % MODES.length]);
    });
    kb.on('keydown-ENTER', () => this.act());
    kb.on('keydown-SPACE', () => this.act());
    kb.on('keydown-ESC', () => this.back());
    kb.on('keydown-P', () => this.changePlan());
    kb.on('keydown-M', () => this.saveMySetup());
    kb.on('keydown-N', () => this.buyNextInPlan());
    kb.on('keydown-T', () => this.changeTire(1));
    if (import.meta.env.DEV) kb.on('keydown-C', () => this.cheat()); // developer shortcut: not in release builds
    this.redraw();
  }

  // ------------------------------------------------------------------ actions

  private flashMessage(text: string): void {
    this.messageTime = 2.2;
    this.msgText.setText(text);
  }

  update(_t: number, deltaMs: number): void {
    if (this.messageTime > 0) {
      this.messageTime -= deltaMs / 1000;
      if (this.messageTime <= 0) this.msgText.setText('');
    }
    if (this.preview) {
      // The preview car "drives" a gentle slalom so the charm and toy show how they move.
      this.previewTime += deltaMs / 1000;
      this.preview.update(deltaMs / 1000, Math.sin(this.previewTime * 1.3) * 0.8, 90);
    }
  }

  private viewedVehicle(): VehicleSpec {
    const p = getProfile();
    return this.mode === 'showroom' ? VEHICLES[this.cursor] : getVehicle(p.selectedVehicle);
  }

  private setMode(m: Mode): void {
    this.mode = m;
    this.cursor = m === 'showroom' ? Math.max(0, VEHICLES.findIndex((v) => v.id === getProfile().selectedVehicle)) : 0;
    if (m === 'cockpit') audio.sfx('uiMove');
    this.redraw();
  }

  private moveCursor(d: number): void {
    const n = this.mode === 'showroom' ? VEHICLES.length : this.mode === 'cockpit' ? STYLE_ROWS.length : UPGRADE_KEYS.length + 2;
    this.cursor = (this.cursor + d + n) % n;
    audio.sfx('uiMove');
    this.redraw();
  }

  /** Cycle the active car among the cars you own (workshop) or just move the cursor (showroom). */
  private changeCar(d: number): void {
    const p = getProfile();
    if (this.mode === 'showroom') return this.moveCursor(d);
    if (this.mode === 'cockpit') return this.changeStyle(d < 0 ? -1 : 1);
    const owned = VEHICLES.filter((v) => owns(p, v.id));
    const i = owned.findIndex((v) => v.id === p.selectedVehicle);
    selectVehicle(p, owned[(i + d + owned.length) % owned.length].id);
    this.redraw();
  }

  /** Workshop: the selected car follows the next setup plan (a plan never moves money). */
  private changePlan(): void {
    if (this.mode !== 'workshop') return;
    const p = getProfile();
    if (!owns(p, p.selectedVehicle)) return;
    const id = cyclePlan(p.setups, p.selectedVehicle);
    if (id === 'none') delete p.setups.active[p.selectedVehicle];
    else p.setups.active[p.selectedVehicle] = id;
    saveManager.requestSave();
    audio.sfx('uiMove');
    const plan = getPlan(id, p.setups);
    this.flashMessage(plan ? `PLAN: ${plan.name}` : 'NO PLAN');
    this.redraw();
  }

  /** Workshop: fits the next kind of tyre (free, any time; all-season is the stock tyre). */
  private changeTire(dir: 1 | -1): void {
    if (this.mode !== 'workshop') return;
    const p = getProfile();
    const car = p.vehicles[p.selectedVehicle];
    if (!car) return;
    const list = TIRE_CHOICES;
    const next = list[(list.indexOf(car.tire ?? 'allseason') + dir + list.length) % list.length];
    if (next === 'allseason') delete car.tire;
    else car.tire = next;
    saveManager.requestSave();
    audio.sfx('uiSelect');
    this.flashMessage(`${TIRES[next].name} TYRES FITTED`);
    this.redraw();
  }

  /** Workshop: saves this car's upgrade levels as MY SETUP, a plan any of your cars can follow. */
  private saveMySetup(): void {
    if (this.mode !== 'workshop') return;
    const p = getProfile();
    const car = p.vehicles[p.selectedVehicle];
    if (!car) return;
    p.setups.mine = { ...car.upgrades };
    saveManager.requestSave();
    audio.sfx('uiSelect');
    this.flashMessage('SAVED AS MY SETUP');
    this.redraw();
  }

  /** Workshop: buys the plan's next upgrade through the normal shop (same price, same checks). */
  private buyNextInPlan(): void {
    if (this.mode !== 'workshop') return;
    const p = getProfile();
    const plan = getPlan(activePlanId(p.setups, p.selectedVehicle), p.setups);
    const car = p.vehicles[p.selectedVehicle];
    if (!plan || !car) return this.flashMessage('PICK A PLAN FIRST (P)');
    const key = nextInPlan(car.upgrades, plan);
    if (!key) return this.flashMessage('PLAN COMPLETE');
    this.cursor = UPGRADE_KEYS.indexOf(key);
    this.act();
  }

  /** Next or previous choice on the selected cockpit row (free; one look for every car). */
  private changeStyle(dir: 1 | -1): void {
    const p = getProfile();
    const row = STYLE_ROWS[this.cursor];
    p.cockpit = cycleStyle(p.cockpit, row.key, dir);
    saveManager.requestSave();
    audio.sfx('uiSelect');
    this.redraw();
  }

  private act(): void {
    if (this.mode === 'cockpit') return this.changeStyle(1);
    saveManager.requestSave();
    const p = getProfile();
    if (this.mode === 'showroom') {
      const v = VEHICLES[this.cursor];
      if (!owns(p, v.id)) {
        const r = buyVehicle(p, v.id);
        if (r.ok) {
          selectVehicle(p, v.id);
          audio.sfx('cash');
          this.flashMessage(`BOUGHT ${v.name.toUpperCase()}!`);
        } else {
          audio.sfx('uiError');
          this.flashMessage(r.reason);
        }
      } else {
        selectVehicle(p, v.id);
        audio.sfx('uiSelect');
        this.flashMessage(`${v.name.toUpperCase()} SELECTED`);
      }
    } else {
      const id = p.selectedVehicle;
      if (this.cursor < UPGRADE_KEYS.length) {
        const key = UPGRADE_KEYS[this.cursor];
        const r = buyUpgrade(p, id, key);
        audio.sfx(r.ok ? 'cash' : 'uiError');
        this.flashMessage(r.ok ? `${UPGRADES[key].name} UPGRADED` : r.reason);
      } else if (this.cursor === UPGRADE_KEYS.length + 1) {
        const before = p.money;
        const r = gasUp(p, id);
        audio.sfx(r.ok ? 'cash' : 'uiError');
        this.flashMessage(!r.ok ? r.reason : r.free ? 'EMERGENCY FUEL - ON THE HOUSE' : fuelLevel(p, id) >= 0.999 ? `TANK FULL (-${money(before - p.money)})` : `PART FILL (-${money(before - p.money)})`);
      } else {
        const before = p.money;
        const r = repair(p, id);
        audio.sfx(r.ok ? 'cash' : 'uiError');
        this.flashMessage(!r.ok ? r.reason : r.free ? 'EMERGENCY PATCH-UP - ON THE HOUSE' : `REPAIRED (-${money(before - p.money)})`);
      }
    }
    this.redraw();
  }

  /** Development helper: free money for testing the shop (clearly labelled on screen). */
  private cheat(): void {
    addMoney(getProfile(), 10000);
    this.flashMessage('DEV: +$10,000');
    this.redraw();
  }

  private back(): void {
    if (!this.driving) {
      audio.sfx('uiBack');
      this.scene.start(SceneKeys.MainMenu);
    }
  }

  private async drive(): Promise<void> {
    const p = getProfile();
    if (this.driving) return;
    if (!owns(p, p.selectedVehicle)) return this.flashMessage('SELECT A CAR YOU OWN');
    this.driving = true;
    this.flashMessage('LOADING...');
    await startDrive(this, p.selectedVehicle, true);
  }

  // ------------------------------------------------------------------ drawing

  private text(x: number, y: number, s: string, size = 14, color: string = Colors.white, bold = true): Phaser.GameObjects.Text {
    size = Math.max(size, MIN_TEXT); // readable on a phone (the whole game is scaled down to fit)
    const t = this.add.text(x, y, s, { fontFamily: FONT, resolution: 2, fontSize: `${size}px`, fontStyle: bold ? 'bold' : 'normal', color, stroke: '#000000', strokeThickness: size > 16 ? 3 : 2 });
    this.view.add(t);
    return t;
  }

  private rect(x: number, y: number, w: number, h: number, color: number, alpha = 1, line?: number): Phaser.GameObjects.Rectangle {
    const r = this.add.rectangle(x, y, w, h, color, alpha).setOrigin(0, 0);
    if (line !== undefined) r.setStrokeStyle(2, line);
    this.view.add(r);
    return r;
  }

  private button(cx: number, cy: number, label: string, onClick: () => void, enabled = true, scale = 1, highlight = false): void {
    const img = this.add.image(cx, cy, highlight ? TextureKeys.ButtonSelected : enabled ? TextureKeys.ButtonNormal : 'ui_button_disabled').setScale(scale);
    img.setInteractive({ useHandCursor: enabled }).on('pointerdown', () => {
      if (!enabled) return;
      audio.sfx('uiSelect');
      onClick();
    });
    const t = this.add.text(cx, cy, label, { fontFamily: FONT, resolution: 2, fontSize: `${Math.max(16, Math.round(18 * scale))}px`, fontStyle: 'bold', color: enabled ? Colors.white : Colors.grey, stroke: '#000000', strokeThickness: 3 }).setOrigin(0.5);
    this.view.add([img, t]);
  }

  private redraw(): void {
    this.view.removeAll(true);
    this.preview?.destroy();
    this.preview = undefined;
    const p = getProfile();
    if (this.mode === 'cockpit') return this.drawCockpitMode(p);
    this.bgShowroom.setVisible(this.mode === 'showroom');
    this.bgWorkshop.setVisible(this.mode === 'workshop');
    this.bgShowroomMirror.setVisible(this.mode === 'showroom');
    this.bgWorkshopMirror.setVisible(this.mode === 'workshop');
    const spec = this.viewedVehicle();
    const owned = owns(p, spec.id);
    const tuned = owned ? effectiveSpec(p, spec.id) : spec;

    // Header: money, reputation, tabs.
    // Dark backing so the money, name and stats stay readable over the busy workshop wall.
    this.rect(10, 6, 566, 236, 0x0c0a1a, 0.78);
    const coin = this.add.image(30, 26, 'ui_coin');
    this.view.add(coin);
    this.text(52, 14, money(p.money), 22, Colors.yellow);
    this.text(24, 42, `REPUTATION ${p.reputation}`, 13, '#c8c4d8');
    this.drawTabs();

    // Car.
    const bottom = this.mode === 'showroom' ? 496 : 538;
    const car = this.add.image(300, bottom, spec.artwork).setOrigin(0.5, 1).setScale(2);
    if (!owned) car.setTint(0x9aa0b8); // unowned cars are shown slightly dimmed
    this.view.add(car);
    this.text(24, 66, spec.name.toUpperCase(), 28, Colors.white);
    this.text(24, 98, owned ? (p.selectedVehicle === spec.id ? 'OWNED - ACTIVE' : 'OWNED') : `FOR SALE  ${money(spec.price)}`, 14, owned ? '#60ff90' : Colors.cyan);
    this.drawStats(spec, tuned, owned);
    if (this.mode === 'workshop' && owned) {
      this.drawPlanStrip(p, spec);
      this.drawTireStrip(p, spec);
    }
    // What the car is good at (its character, from the stock car).
    this.text(24, 226, profileLine(spec.id), 12, '#ffd23f');

    // Right panel.
    this.rect(PANEL.x, PANEL.y, PANEL.w, PANEL.h, 0x0c0a1a, 0.92, 0xffd23f);
    if (this.mode === 'showroom') this.drawShowroomPanel(p);
    else this.drawWorkshopPanel(p, spec, owned);

    this.drawFooter();
  }

  private drawTabs(): void {
    this.tab(PANEL.x + 2, 'SHOWROOM', 'showroom');
    this.tab(PANEL.x + 118, 'WORKSHOP', 'workshop');
    this.tab(PANEL.x + 234, 'COCKPIT', 'cockpit');
  }

  private drawFooter(): void {
    const p = getProfile();
    this.button(PANEL.x + 90, 468, 'DRIVE', () => void this.drive(), owns(p, p.selectedVehicle), 0.62);
    this.button(PANEL.x + 254, 468, 'BACK', () => this.back(), true, 0.62);
    this.rect(0, 514, 960, 26, 0x000000, 0.6);
    this.text(16, 520, (this.mode === 'workshop' ? 'ARROWS select   TAB tabs   ENTER buy   P plan   N buy next   M save mine   D drive   ESC back' : 'ARROWS select   TAB showroom/workshop/cockpit   ENTER act   D drive   ESC back') + (import.meta.env.DEV ? '   C dev cash' : ''), 12, '#c8c4d8', false);
  }

  private tab(x: number, label: string, mode: Mode): void {
    const active = this.mode === mode;
    const r = this.rect(x, 22, 110, 26, active ? 0xffd23f : 0x1c1a2c, 1, 0xffd23f);
    r.setInteractive({ useHandCursor: true }).on('pointerdown', () => this.setMode(mode));
    this.text(x + 55, 35, label, 13, active ? '#000000' : Colors.white).setOrigin(0.5);
  }

  /** Workshop: which tyres the car has (free to change). */
  private drawTireStrip(p: ReturnType<typeof getProfile>, spec: VehicleSpec): void {
    const t = p.vehicles[spec.id].tire ?? 'allseason';
    const box = this.rect(10, 300, 566, 26, 0x0c0a1a, 0.85, 0x2a2850);
    box.setInteractive({ useHandCursor: true }).on('pointerdown', () => this.changeTire(1));
    this.text(22, 305, `TYRES: ${TIRES[t].name}`, 13, t === 'allseason' ? Colors.white : Colors.cyan);
    this.text(210, 307, `${TIRES[t].blurb}   T: CHANGE (FREE)`, 11, '#c8c4d8', false);
  }

  /** Workshop: the car's setup plan, how far along it is, what to buy next and what the rest costs. */
  private drawPlanStrip(p: ReturnType<typeof getProfile>, spec: VehicleSpec): void {
    const plan = getPlan(activePlanId(p.setups, spec.id), p.setups);
    const lv = p.vehicles[spec.id].upgrades;
    const box = this.rect(10, 248, 566, 46, 0x0c0a1a, 0.85, 0x2a2850);
    box.setInteractive({ useHandCursor: true }).on('pointerdown', () => this.changePlan());
    if (!plan) {
      this.text(22, 254, 'SETUP PLAN: NONE', 14, Colors.white);
      this.text(22, 274, 'P OR TAP: PICK A PLAN - STREET, HIGHWAY, HANDLING, POLICE ESCAPE', 11, '#c8c4d8', false);
      return;
    }
    const pr = planProgress(lv, plan);
    const next = nextInPlan(lv, plan);
    const left = planCostLeft(spec.price, lv, plan);
    this.text(22, 254, `PLAN: ${plan.name}  ${pr.done}/${pr.total} LEVELS${pr.complete ? '  - COMPLETE' : `  -  ${money(left)} TO FINISH`}`, 14, pr.complete ? '#60ff90' : Colors.yellow);
    this.text(22, 274, `${pr.complete ? 'ALL DONE' : `NEXT: ${UPGRADES[next!].name} (*)`}  -  ${plan.blurb}`, 11, Colors.white, false);
  }

  /** COCKPIT tab: the selected car's dash at 60% on the left (with the chosen look), three choices on the right. */
  private drawCockpitMode(p: ReturnType<typeof getProfile>): void {
    this.bgShowroom.setVisible(false);
    this.bgShowroomMirror.setVisible(false);
    this.bgWorkshop.setVisible(true);
    this.bgWorkshopMirror.setVisible(true);
    const spec = getVehicle(p.selectedVehicle);
    this.rect(10, 6, 566, 112, 0x0c0a1a, 0.78);
    this.view.add(this.add.image(30, 26, 'ui_coin'));
    this.text(52, 14, money(p.money), 22, Colors.yellow);
    this.text(24, 46, 'COCKPIT LOOK', 26, Colors.white);
    this.text(24, 80, `SHOWN IN YOUR ${spec.name.toUpperCase()} - THE SAME IN EVERY CAR`, 12, '#c8c4d8');
    this.drawTabs();
    this.drawPreview(spec, p);

    this.rect(PANEL.x, PANEL.y, PANEL.w, PANEL.h, 0x0c0a1a, 0.92, 0xffd23f);
    this.text(PANEL.x + 16, PANEL.y + 10, 'MAKE IT YOURS - FREE', 16, Colors.yellow);
    STYLE_ROWS.forEach((row, i) => {
      const y = PANEL.y + 40 + i * 74;
      const sel = i === this.cursor;
      const box = this.rect(PANEL.x + 10, y, PANEL.w - 20, 66, sel ? 0x2a2550 : 0x14122a, 1, sel ? 0xffd23f : 0x2a2850);
      box.setInteractive({ useHandCursor: true }).on('pointerdown', () => {
        if (this.cursor === i) this.changeStyle(1);
        else {
          this.cursor = i;
          this.redraw();
        }
      });
      this.text(PANEL.x + 22, y + 6, row.title, 14, '#c8c4d8');
      this.text(PANEL.x + PANEL.w / 2, y + 42, styleLabel(p.cockpit, row.key), 16, Colors.white).setOrigin(0.5);
      for (const dir of [-1, 1] as const) {
        const ax = dir < 0 ? PANEL.x + 30 : PANEL.x + PANEL.w - 30;
        const arrow = this.text(ax, y + 42, dir < 0 ? '<' : '>', 22, sel ? Colors.yellow : '#8a86a8').setOrigin(0.5);
        arrow.setInteractive({ useHandCursor: true }).on('pointerdown', () => {
          this.cursor = i;
          this.changeStyle(dir);
        });
      }
    });
    this.text(PANEL.x + 16, PANEL.y + 40 + 3 * 74 + 6, 'LEFT / RIGHT or tap to change.\nThe charm and toy swing as you drive.\nPaint is not offered: you only ever\nsee your car from inside.', 12, '#c8c4d8', false);
    this.drawFooter();
  }

  private drawPreview(spec: VehicleSpec, p: ReturnType<typeof getProfile>): void {
    const { x: ox, y: oy, scale: k } = PREVIEW;
    const at = (x: number, y: number) => [ox + x * k, oy + y * k] as const;
    const P = this.cache.json.get(COCKPIT_TEXTURES.placements);
    const layout = P?.cockpits?.[spec.cockpitAsset];
    const dashKey = COCKPIT_TEXTURES.dash(spec);
    if (!layout || !this.textures.exists(dashKey) || !layout.gauges.every((g: { sprite: string }) => this.textures.exists(g.sprite)) || !this.textures.exists(COCKPIT_TEXTURES.rim(spec))) {
      this.text(ox + 288, oy + 160, 'LOADING...', 16, Colors.grey).setOrigin(0.5);
      void ensureCockpitAssets(this, spec).then(() => {
        if (this.sys.isActive() && this.mode === 'cockpit') this.redraw();
      });
      return;
    }
    // A simple road scene behind the windshield.
    this.rect(ox, oy, 960 * k, 200 * k, 0x5a96e0);
    this.rect(ox, oy + 200 * k, 960 * k, 120 * k, 0x5aa04a);
    const road = this.add.polygon(0, 0, [ox + 450 * k, oy + 200 * k, ox + 510 * k, oy + 200 * k, ox + 900 * k, oy + 320 * k, ox + 60 * k, oy + 320 * k], 0x55555f).setOrigin(0, 0);
    this.view.add(road);
    const add = (x: number, y: number, key: string, frame?: number) => {
      const [sx, sy] = at(x, y);
      const img = this.add.image(sx, sy, key, frame).setScale(k);
      this.view.add(img);
      return img;
    };
    add(480, 270, dashKey);
    const needleKey = needleTexture(this, COCKPIT_TEXTURES.needle, p.cockpit.needle);
    for (const g of layout.gauges as { kind: string; sprite: string; x: number; y: number; radius: number }[]) {
      add(g.x, g.y, g.sprite);
      const sweep: [number, number] = P.gauge_sweep_degrees?.[g.kind] ?? [-225, 45];
      const n = add(g.x, g.y, needleKey).setOrigin(2.5 / 52, 2.5 / 6).setCrop(0, 0, Math.min(52, Math.round(g.radius * 0.9)), 6);
      n.setAngle(g.kind === 'clock' ? -60 : sweep[0] + (sweep[1] - sweep[0]) * 0.4);
    }
    const wheel = layout.wheel ?? P.wheel;
    const spokes = add(wheel.spokes.x, wheel.spokes.y, COCKPIT_TEXTURES.spokes(spec), 0);
    spokes.setOrigin(0, 0);
    spokes.setPosition(...at(wheel.spokes.x, wheel.spokes.y));
    add(wheel.x, wheel.y, COCKPIT_TEXTURES.rim(spec));
    const place = trinketPlace(this, spec, P.mirror, 5);
    this.preview = new CockpitTrinkets(this, p.cockpit, {
      charm: { x: ox + place.charm.x * k, y: oy + place.charm.y * k },
      toy: { x: ox + place.toy.x * k, y: oy + place.toy.y * k },
      depth: 5,
      scale: k,
    });
  }

  /** Six stat bars (2 columns x 3 rows). `tuned` has upgrades; a green preview shows the next upgrade when one is selected. */
  private drawStats(base: VehicleSpec, tuned: VehicleSpec, owned: boolean): void {
    let preview: VehicleSpec | null = null;
    const p = getProfile();
    if (this.mode === 'workshop' && owned && this.cursor < UPGRADE_KEYS.length) {
      const key = UPGRADE_KEYS[this.cursor];
      const lv = { ...p.vehicles[base.id].upgrades };
      if (lv[key] < MAX_UPGRADE_LEVEL) {
        lv[key]++;
        preview = applyUpgrades(getVehicle(base.id), lv);
      }
    }
    STATS.forEach((st, i) => {
      const x = 24 + (i % 2) * 280;
      const y = 126 + Math.floor(i / 2) * 36;
      const cur = st.get(tuned) / st.max;
      this.text(x, y, st.label, 13, '#c8c4d8');
      this.text(x + 100, y, st.fmt(tuned), 13, Colors.white);
      this.rect(x, y + 16, 250, 8, 0x000000, 0.7);
      this.rect(x, y + 16, 250 * Math.min(1, cur), 8, 0x4de1ff);
      if (preview) {
        const next = Math.min(1, st.get(preview) / st.max);
        if (next > cur + 0.001) {
          this.rect(x + 250 * Math.min(1, cur), y + 16, 250 * (next - Math.min(1, cur)), 8, 0x60ff90);
          const change = statChange(st, tuned, preview);
          if (change) this.text(x + 250, y, change, 13, '#60ff90').setOrigin(1, 0);
        }
      }
    });
  }

  private drawShowroomPanel(p: ReturnType<typeof getProfile>): void {
    this.text(PANEL.x + 16, PANEL.y + 10, 'VEHICLES', 16, Colors.yellow);
    VEHICLES.forEach((v, i) => {
      const y = PANEL.y + 36 + i * 42;
      const sel = i === this.cursor;
      const row = this.rect(PANEL.x + 10, y, PANEL.w - 20, 38, sel ? 0x2a2550 : 0x14122a, 1, sel ? 0xffd23f : 0x2a2850);
      row.setInteractive({ useHandCursor: true }).on('pointerdown', () => {
        if (this.cursor === i) this.act();
        else {
          this.cursor = i;
          this.redraw();
        }
      });
      this.text(PANEL.x + 20, y + 4, v.name.toUpperCase(), 15, Colors.white);
      const o = owns(p, v.id);
      this.text(PANEL.x + 20, y + 21, o ? (p.selectedVehicle === v.id ? 'ACTIVE' : 'OWNED') : `${Math.round(kphToMph(v.topSpeedKph))} MPH TOP`, 11, o ? '#60ff90' : Colors.grey);
      this.text(PANEL.x + PANEL.w - 24 - (o ? 0 : 76), y + 10, o ? '' : money(v.price), 14, p.money >= v.price ? Colors.yellow : '#ff6050');
    });
    const v = VEHICLES[this.cursor];
    const o = owns(p, v.id);
    const label = o ? (p.selectedVehicle === v.id ? 'ACTIVE' : 'SELECT') : `BUY ${money(v.price)}`;
    this.button(PANEL.x + PANEL.w / 2, PANEL.y + 36 + 6 * 42 + 34, label, () => this.act(), o ? p.selectedVehicle !== v.id : p.money >= v.price, 0.95, true);
    // The car's lifetime record (kept per car; repairs and upgrades never reset it).
    if (o) {
      const s = p.vehicles[v.id].stats ?? emptyStats();
      const y = PANEL.y + 36 + 6 * 42 + 62;
      this.text(PANEL.x + 16, y, `RECORD: ${s.miles.toFixed(1)} MI  ${fmtDuration(s.seconds)}  TOP ${s.topMph} MPH`, 11, '#c8c4d8', false);
      this.text(PANEL.x + 16, y + 16, `${s.jobs} JOBS  ${s.racesWon} RACES WON  ${s.escapes} ESCAPES`, 11, '#c8c4d8', false);
      this.text(PANEL.x + 16, y + 32, `${s.crashes} CRASHES  ${s.nearMisses} NEAR MISSES`, 11, '#c8c4d8', false);
    }
  }

  private drawWorkshopPanel(p: ReturnType<typeof getProfile>, spec: VehicleSpec, owned: boolean): void {
    this.text(PANEL.x + 16, PANEL.y + 10, `UPGRADES - ${spec.name.toUpperCase()}`, 16, Colors.yellow);
    if (!owned) {
      this.text(PANEL.x + 16, PANEL.y + 60, 'YOU DO NOT OWN THIS CAR.\nBUY IT IN THE SHOWROOM.', 14, '#ff6050');
      return;
    }
    const lv = p.vehicles[spec.id].upgrades;
    const workshopPlan = getPlan(activePlanId(p.setups, spec.id), p.setups);
    const nextKey = workshopPlan ? nextInPlan(lv, workshopPlan) : null;
    UPGRADE_KEYS.forEach((key: UpgradeKey, i) => {
      const y = PANEL.y + 34 + i * ROW;
      const sel = i === this.cursor;
      const row = this.rect(PANEL.x + 10, y, PANEL.w - 20, ROW - 4, sel ? 0x2a2550 : 0x14122a, 1, sel ? 0xffd23f : 0x2a2850);
      row.setInteractive({ useHandCursor: true }).on('pointerdown', () => {
        if (this.cursor === i) this.act();
        else {
          this.cursor = i;
          this.redraw();
        }
      });
      this.view.add(this.add.image(PANEL.x + 30, y + 18, UPGRADES[key].icon).setScale(0.75));
      const planned = workshopPlan ? workshopPlan.target[key] : 0;
      this.text(PANEL.x + 54, y + 1, UPGRADES[key].name + (key === nextKey ? ' *' : ''), 15, key === nextKey ? Colors.yellow : Colors.white);
      this.text(PANEL.x + 54, y + 18, UPGRADES[key].effect, 12, '#c8c4d8');
      // Bought levels are filled; levels the plan still wants have a yellow edge.
      for (let l = 0; l < MAX_UPGRADE_LEVEL; l++) this.rect(PANEL.x + 214 + l * 16, y + 12, 12, 12, l < lv[key] ? 0x4de1ff : 0x000000, 1, l >= lv[key] && l < planned ? 0xffd23f : 0x4de1ff);
      const cost = nextUpgradeCost(p, spec.id, key);
      this.text(PANEL.x + 270, y + 8, cost === null ? 'MAX' : money(cost), 15, cost === null ? '#60ff90' : p.money >= cost ? Colors.yellow : '#ff6050');
    });
    // Repair row.
    const i = UPGRADE_KEYS.length;
    const y = PANEL.y + 34 + i * ROW;
    const sel = this.cursor === i;
    const dmg = p.vehicles[spec.id].damage;
    const row = this.rect(PANEL.x + 10, y, PANEL.w - 20, ROW - 4, sel ? 0x2a2550 : 0x14122a, 1, sel ? 0xffd23f : 0x2a2850);
    row.setInteractive({ useHandCursor: true }).on('pointerdown', () => {
      if (this.cursor === i) this.act();
      else {
        this.cursor = i;
        this.redraw();
      }
    });
    this.view.add(this.add.image(PANEL.x + 30, y + 16, 'ui_repair').setScale(0.75));
    this.text(PANEL.x + 54, y + 1, 'REPAIR', 15, Colors.white);
    this.rect(PANEL.x + 54, y + 20, 100, 8, 0x000000, 0.8);
    this.rect(PANEL.x + 54, y + 20, 100 * (dmg / 100), 8, dmg > 50 ? 0xe8344a : 0xffb020);
    this.text(PANEL.x + 162, y + 15, `${Math.round(dmg)}% DAMAGE`, 12, Colors.white);
    const cost = fullRepairCost(p, spec.id);
    this.text(PANEL.x + 270, y + 8, dmg > 0 ? money(cost) : 'OK', 15, dmg > 0 ? (p.money >= cost ? Colors.yellow : '#ff9a4a') : '#60ff90');

    // Gas row: the tank carries over between drives, so fill up here.
    const gi = UPGRADE_KEYS.length + 1;
    const gy = PANEL.y + 34 + gi * ROW;
    const gsel = this.cursor === gi;
    const fuel = fuelLevel(p, spec.id);
    const grow = this.rect(PANEL.x + 10, gy, PANEL.w - 20, ROW - 4, gsel ? 0x2a2550 : 0x14122a, 1, gsel ? 0xffd23f : 0x2a2850);
    grow.setInteractive({ useHandCursor: true }).on('pointerdown', () => {
      if (this.cursor === gi) this.act();
      else {
        this.cursor = gi;
        this.redraw();
      }
    });
    this.view.add(this.add.image(PANEL.x + 30, gy + 16, 'ui_fuel').setScale(0.75));
    this.text(PANEL.x + 54, gy + 1, 'GAS UP', 15, Colors.white);
    this.rect(PANEL.x + 54, gy + 20, 100, 8, 0x000000, 0.8);
    this.rect(PANEL.x + 54, gy + 20, 100 * fuel, 8, fuel < 0.2 ? 0xe8344a : 0x4de1ff);
    this.text(PANEL.x + 162, gy + 15, `${Math.round(fuel * 100)}% FULL`, 12, Colors.white);
    const gasCost = gasUpCost(p, spec.id);
    this.text(PANEL.x + 270, gy + 8, fuel < 0.999 ? money(gasCost) : 'FULL', 15, fuel < 0.999 ? (p.money >= gasCost ? Colors.yellow : '#ff9a4a') : '#60ff90');

    const label = this.cursor < UPGRADE_KEYS.length ? 'UPGRADE' : this.cursor === gi ? (fuel < 0.999 ? 'GAS UP' : 'TANK FULL') : dmg > 0 ? 'REPAIR' : 'NO DAMAGE';
    this.button(PANEL.x + PANEL.w / 2, PANEL.y + 34 + 9 * ROW + 18, label, () => this.act(), true, 0.95, true);
  }
}
