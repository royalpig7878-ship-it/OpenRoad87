import Phaser from 'phaser';
import { audio } from '../audio/AudioManager';
import { SceneKeys, TextureKeys, Colors, FONT, MIN_TEXT } from '../core/config';
import { getProfile } from '../economy/currentProfile';
import { fuelLevel } from '../economy/Profile';
import { saveManager } from '../save/SaveManager';
import { MAX_START_DAMAGE, MIN_START_FUEL } from '../career/Career';
import { ACHIEVEMENTS, CONTRACTS, MAX_CONTRACTS, checkProgress, contractProgress, dropContract, signContract, unlockedLines } from '../career/Progress';
import { CHAMP_EVENTS, CHAMP_MIN_REP, CHAMP_NAME, FIELD, POINTS, PRIZE, driverName, onTrack, ordinal, standings, startChampionship } from '../career/Championship';
import { getEnvironment } from '../road/environments/Environments';
import { fmtMiles } from '../systems/units';
import { queueToasts, showToasts } from '../UI/Toasts';
import { startDrive } from './startDrive';

type Tab = 'achievements' | 'sponsors' | 'championship';
const TABS: { id: Tab; name: string }[] = [
  { id: 'achievements', name: 'ACHIEVEMENTS' },
  { id: 'sponsors', name: 'SPONSORS' },
  { id: 'championship', name: 'CHAMPIONSHIP' },
];
const money = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;
const DIM = '#a09cc0';

/**
 * Trophy room: achievements earned, sponsor contracts to sign, and the championship.
 * Keyboard: Left/Right tab, Up/Down pick a contract, Enter sign / drop / race, Esc back. Mouse/touch: tap.
 */
export class TrophyScene extends Phaser.Scene {
  private tab = 0;
  private cursor = 0;
  private view!: Phaser.GameObjects.Container;
  private notice = '';
  private starting = false;

  constructor() {
    super(SceneKeys.Trophy);
  }

  init(data?: { tab?: Tab }): void {
    this.notice = '';
    this.starting = false;
    this.cursor = 0;
    if (data?.tab) this.tab = Math.max(0, TABS.findIndex((t) => t.id === data.tab));
  }

  create(): void {
    audio.attach();
    audio.playMusic('menu');
    audio.duckMusic(1);
    this.add.image(480, 270, 'career_bg');
    this.add.rectangle(480, 270, 960, 540, 0x05060f, 0.7);
    this.view = this.add.container(0, 0);
    // Anything already earned (a car bought, say) is paid as you walk in.
    const u = checkProgress(getProfile());
    if (u.cash > 0) {
      queueToasts(unlockedLines(u));
      saveManager.requestSave();
    }
    const kb = this.input.keyboard!;
    for (const k of ['LEFT', 'A', 'Q']) kb.on(`keydown-${k}`, () => this.turnTo(this.tab - 1));
    for (const k of ['RIGHT', 'D', 'E']) kb.on(`keydown-${k}`, () => this.turnTo(this.tab + 1));
    for (const k of ['UP', 'W']) kb.on(`keydown-${k}`, () => this.move(-1));
    for (const k of ['DOWN', 'S']) kb.on(`keydown-${k}`, () => this.move(1));
    kb.on('keydown-ENTER', () => this.enter());
    kb.on('keydown-SPACE', () => this.enter());
    kb.on('keydown-ESC', () => this.back());
    this.redraw();
    showToasts(this);
  }

  private text(x: number, y: number, s: string, size = 14, color: string = Colors.white, bold = true, wrap = 0): Phaser.GameObjects.Text {
    size = Math.max(size, MIN_TEXT);
    const t = this.add.text(x, y, s, { fontFamily: FONT, resolution: 2, fontSize: `${size}px`, fontStyle: bold ? 'bold' : 'normal', color, stroke: '#000000', strokeThickness: size > 16 ? 3 : 2, wordWrap: wrap ? { width: wrap } : undefined });
    this.view.add(t);
    return t;
  }

  private rect(x: number, y: number, w: number, h: number, color: number, alpha = 1, line?: number): Phaser.GameObjects.Rectangle {
    const r = this.add.rectangle(x, y, w, h, color, alpha).setOrigin(0, 0);
    if (line !== undefined) r.setStrokeStyle(2, line);
    this.view.add(r);
    return r;
  }

  private bar(x: number, y: number, w: number, frac: number, color: number): void {
    this.rect(x, y, w, 8, 0x1c1a34, 1, 0x4a4880);
    this.rect(x, y, w * Math.max(0, Math.min(1, frac)), 8, color);
  }

  private button(cx: number, cy: number, label: string, onClick: () => void, enabled = true, scale = 0.7): void {
    const img = this.add.image(cx, cy, enabled ? TextureKeys.ButtonSelected : 'ui_button_disabled').setScale(scale).setInteractive({ useHandCursor: enabled });
    img.on('pointerdown', () => {
      if (!enabled) return;
      audio.sfx('uiSelect');
      onClick();
    });
    const t = this.add.text(cx, cy, label, { fontFamily: FONT, resolution: 2, fontSize: `${Math.max(16, Math.round(18 * scale))}px`, fontStyle: 'bold', color: enabled ? Colors.white : Colors.grey, stroke: '#000000', strokeThickness: 3 }).setOrigin(0.5);
    this.view.add([img, t]);
  }

  private turnTo(i: number): void {
    const n = (i + TABS.length) % TABS.length;
    if (n === this.tab) return;
    audio.sfx('uiMove');
    this.tab = n;
    this.cursor = 0;
    this.notice = '';
    this.redraw();
  }

  private move(d: number): void {
    if (TABS[this.tab].id !== 'sponsors') return;
    audio.sfx('uiMove');
    this.cursor = (this.cursor + d + CONTRACTS.length) % CONTRACTS.length;
    this.notice = '';
    this.redraw();
  }

  private enter(): void {
    const id = TABS[this.tab].id;
    if (id === 'sponsors') this.toggleContract(CONTRACTS[this.cursor].id);
    else if (id === 'championship') void this.race();
  }

  private back(): void {
    if (this.starting) return;
    audio.sfx('uiBack');
    this.scene.start(SceneKeys.MainMenu);
  }

  private redraw(): void {
    this.view.removeAll(true);
    const p = getProfile();
    this.text(24, 8, 'TROPHY ROOM', 30, Colors.yellow);
    this.text(24, 46, `ACHIEVEMENTS ${p.achievements.length}/${ACHIEVEMENTS.length}   CONTRACTS DONE ${p.sponsors.done.length}/${CONTRACTS.length}   CHAMPIONSHIPS WON ${p.championship.wins}`, 13, Colors.cyan);
    this.view.add(this.add.image(776, 22, 'ui_coin'));
    this.text(796, 10, money(p.money), 22, Colors.yellow);

    const tabW = 928 / TABS.length;
    TABS.forEach((t, i) => {
      const sel = i === this.tab;
      const tab = this.rect(16 + i * tabW, 70, tabW - 4, 34, sel ? 0x2a2550 : 0x14122a, 0.97, sel ? 0xffd23f : 0x2a2850);
      tab.setInteractive({ useHandCursor: true }).on('pointerdown', () => this.turnTo(i));
      this.text(16 + i * tabW + (tabW - 4) / 2, 87, t.name, 14, sel ? Colors.yellow : Colors.white).setOrigin(0.5);
    });

    const id = TABS[this.tab].id;
    if (id === 'achievements') this.drawAchievements();
    else if (id === 'sponsors') this.drawSponsors();
    else this.drawChampionship();

    if (this.notice) this.text(480, 470, this.notice, 14, '#ff9a4a').setOrigin(0.5);
    this.button(870, 490, 'BACK', () => this.back(), true, 0.6);
    this.rect(0, 512, 960, 28, 0x000000, 0.6);
    const help = id === 'sponsors' ? 'LEFT/RIGHT tab   UP/DOWN contract   ENTER sign or drop   ESC back' : id === 'championship' ? 'LEFT/RIGHT tab   ENTER race   ESC back' : 'LEFT/RIGHT tab   ESC back';
    this.text(16, 516, help, 12, '#c8c4d8', false);
  }

  private drawAchievements(): void {
    const p = getProfile();
    // Two columns of cards: name, what to do, progress and the reward.
    const rows = Math.ceil(ACHIEVEMENTS.length / 2);
    const h = Math.floor(360 / rows);
    ACHIEVEMENTS.forEach((a, i) => {
      const x = 16 + (i % 2) * 466;
      const y = 112 + Math.floor(i / 2) * h;
      const got = p.achievements.includes(a.id);
      const [have, need] = a.progress(p);
      this.rect(x, y, 460, h - 4, got ? 0x24301c : 0x14122a, 0.95, got ? 0xffd23f : 0x2a2850);
      this.view.add(this.add.star(x + 18, y + (h - 4) / 2, 5, 5, 11, got ? 0xffd23f : 0x1c1a2c).setStrokeStyle(1, got ? 0xffffff : 0x555566));
      this.text(x + 38, y + 4, a.name, 14, got ? Colors.yellow : Colors.white);
      this.text(x + 38, y + 23, a.text, 12, got ? '#d8e8c8' : DIM, false);
      this.text(x + 452, y + 4, got ? `EARNED ${money(a.reward)}` : money(a.reward), 13, got ? '#60ff90' : Colors.yellow).setOrigin(1, 0);
      if (!got) {
        this.bar(x + 350, y + 28, 60, have / need, 0x4de1ff);
        this.text(x + 452, y + 22, `${Math.min(have, need)}/${need}`, 12, Colors.white).setOrigin(1, 0);
      }
    });
  }

  private drawSponsors(): void {
    const p = getProfile();
    this.text(24, 112, `SIGN UP TO ${MAX_CONTRACTS} CONTRACTS AT ONCE. PROGRESS COUNTS FROM THE MOMENT YOU SIGN, AND EACH ONE PAYS ONCE.`, 12, Colors.white, false);
    const h = 84;
    CONTRACTS.forEach((c, i) => {
      const x = 16 + (i % 2) * 466;
      const y = 134 + Math.floor(i / 2) * h;
      const sel = i === this.cursor;
      const done = p.sponsors.done.includes(c.id);
      const active = p.sponsors.active.some((a) => a.id === c.id);
      const [have, need] = contractProgress(p, c.id);
      const card = this.rect(x, y, 460, h - 6, sel ? 0x2a2550 : done ? 0x24301c : 0x14122a, 0.95, sel ? 0xffd23f : active ? 0x4de1ff : 0x2a2850);
      card.setInteractive({ useHandCursor: true }).on('pointerdown', () => {
        if (this.cursor === i) this.toggleContract(c.id);
        else {
          this.cursor = i;
          this.notice = '';
          this.redraw();
        }
      });
      this.text(x + 12, y + 6, c.sponsor, 15, done ? Colors.yellow : active ? Colors.cyan : Colors.white);
      this.text(x + 448, y + 6, done ? 'PAID' : money(c.reward), 14, done ? '#60ff90' : Colors.yellow).setOrigin(1, 0);
      this.text(x + 12, y + 28, c.text.toUpperCase() + (c.note ? `  (${c.note})` : ''), 12, Colors.white, false, 430);
      if (done) this.text(x + 12, y + 54, 'CONTRACT COMPLETE', 12, '#60ff90');
      else if (active) {
        this.bar(x + 12, y + 58, 300, have / need, 0x4de1ff);
        this.text(x + 320, y + 52, `${have}/${need}`, 12, Colors.white);
        this.text(x + 448, y + 52, sel ? 'ENTER: DROP' : 'SIGNED', 12, Colors.cyan).setOrigin(1, 0);
      } else this.text(x + 448, y + 52, sel ? 'ENTER: SIGN' : 'NOT SIGNED', 12, sel ? Colors.yellow : DIM).setOrigin(1, 0);
    });
  }

  private toggleContract(id: string): void {
    const p = getProfile();
    if (p.sponsors.done.includes(id)) {
      this.notice = 'ALREADY COMPLETE';
    } else if (p.sponsors.active.some((a) => a.id === id)) {
      dropContract(p, id);
      this.notice = 'CONTRACT DROPPED (SIGN AGAIN TO START OVER)';
      saveManager.requestSave();
    } else {
      const r = signContract(p, id);
      this.notice = r.ok ? 'CONTRACT SIGNED - GO DRIVE!' : r.reason;
      if (r.ok) saveManager.requestSave();
    }
    audio.sfx(this.notice.startsWith('CONTRACT SIGNED') ? 'uiSelect' : 'uiBack');
    this.redraw();
  }

  private drawChampionship(): void {
    const p = getProfile();
    const c = p.championship;
    const run = c.run;
    this.text(24, 112, CHAMP_NAME, 18, Colors.yellow);
    this.text(24, 136, `FIVE RACES, FIVE ROADS, FOUR RIVALS. POINTS FOR EVERY PLACE: ${POINTS.join(' / ')}. MOST POINTS AFTER RACE 5 WINS ${money(PRIZE[0])}.`, 12, Colors.white, false, 560);

    // The races.
    CHAMP_EVENTS.forEach((e, i) => {
      const y = 180 + i * 46;
      const doneHere = run ? i < run.round : false;
      const next = run ? i === run.round : i === 0;
      this.rect(16, y, 560, 40, next ? 0x2a2550 : 0x14122a, 0.95, next ? 0xffd23f : 0x2a2850);
      this.text(28, y + 4, `${i + 1}. ${e.name.toUpperCase()}`, 14, next ? Colors.yellow : Colors.white);
      const extra = [e.time?.toUpperCase(), e.weather?.toUpperCase()].filter(Boolean).join(' ');
      this.text(28, y + 22, `${getEnvironment(e.env).name.toUpperCase()}   ${fmtMiles(e.km * 1000, 1)}   TRAFFIC ${e.traffic.toUpperCase()}${extra ? '   ' + extra : ''}`, 12, DIM, false);
      if (doneHere) {
        const pl = run!.places[i];
        this.text(564, y + 12, pl ? ordinal(pl) : 'DNF', 16, pl === 1 ? '#60ff90' : pl ? Colors.yellow : '#ff6050').setOrigin(1, 0);
      } else if (next && run) this.text(564, y + 12, 'NEXT', 14, Colors.yellow).setOrigin(1, 0);
    });

    // Standings (this championship, or the last one you finished).
    const pts = run ? run.points : c.last;
    this.rect(592, 112, 352, 266, 0x0c0a1a, 0.92, 0x4a4880);
    this.text(608, 120, run ? `STANDINGS AFTER RACE ${run.round}` : c.last ? 'LAST CHAMPIONSHIP' : 'THE FIELD', 14, Colors.cyan);
    const order = pts ? standings(pts) : [0, 4, 3, 2, 1];
    order.forEach((who, k) => {
      const y = 148 + k * 30;
      const you = who === 0;
      this.text(608, y, `${k + 1}. ${driverName(who - 1)}`, 15, you ? '#60ff90' : Colors.white);
      if (pts) this.text(928, y, `${pts[who]} PTS`, 15, you ? '#60ff90' : Colors.white).setOrigin(1, 0);
    });
    if (run) this.text(608, 306, `ON THE ROAD WITH YOU NEXT: ${driverName(onTrack(run))}`, 12, Colors.yellow, false, 320);
    this.text(608, 330, `PRIZES: 1ST ${money(PRIZE[0])}   2ND ${money(PRIZE[1])}   3RD ${money(PRIZE[2])}  (A QUARTER IF NOT A NEW BEST)`, 12, Colors.white, false, 330);
    if (c.best) this.text(608, 352, `BEST FINISH: ${ordinal(c.best)}${c.wins ? `   TITLES: ${c.wins}` : ''}`, 12, Colors.yellow);

    // Start or carry on.
    const open = p.reputation >= CHAMP_MIN_REP;
    if (!open) this.text(760, 400, `NEED REPUTATION ${CHAMP_MIN_REP}  (YOU HAVE ${p.reputation})`, 13, '#ff9a4a').setOrigin(0.5, 0);
    this.button(680, 438, run ? `RACE ${run.round + 1}` : 'START', () => void this.race(), open, 0.6);
    if (run) this.button(860, 438, 'START OVER', () => this.restart(), true, 0.6);
    this.text(24, 418, `THE POINTS LEADER RACES YOU ON THE ROAD; THE OTHER ${FIELD.length - 1} SET TIMES ON THE SAME ROAD. QUITTING A RACE DOES NOT COUNT - YOU RUN IT AGAIN. CRASH OUT AND YOU SCORE NO POINTS.`, 12, DIM, false, 560);
  }

  private restart(): void {
    startChampionship(getProfile().championship);
    saveManager.requestSave();
    this.notice = 'NEW CHAMPIONSHIP - POINTS BACK TO ZERO';
    this.redraw();
  }

  private async race(): Promise<void> {
    if (this.starting) return;
    const p = getProfile();
    if (p.reputation < CHAMP_MIN_REP) {
      this.notice = `NEED REPUTATION ${CHAMP_MIN_REP}`;
      this.redraw();
      return;
    }
    const car = p.vehicles[p.selectedVehicle];
    const why = (car?.damage ?? 0) >= MAX_START_DAMAGE ? 'CAR TOO DAMAGED - REPAIR IT IN THE GARAGE' : fuelLevel(p, p.selectedVehicle) < MIN_START_FUEL ? 'TANK NEARLY EMPTY - GAS UP FIRST' : '';
    if (why) {
      this.notice = why;
      this.redraw();
      return;
    }
    this.starting = true;
    if (!p.championship.run) {
      startChampionship(p.championship);
      saveManager.requestSave();
    }
    await startDrive(this, p.selectedVehicle, false, { champ: true, envId: CHAMP_EVENTS[p.championship.run!.round].env });
  }
}
