import { PLANS, suggestedPlan } from '../economy/Presets';
import Phaser from 'phaser';
import { personalBest } from '../economy/Records';
import { audio } from '../audio/AudioManager';
import { SceneKeys, TextureKeys, Colors, FONT, MIN_TEXT } from '../core/config';
import { CHAPTERS, Chapter, JOBS, JobDef, bonusText } from '../career/Jobs';
import { DAILY_SWEEP, findJob, hoursLeft, todaysJobs } from '../career/Daily';
import { RIVALS } from '../career/Rivals';
import { makeRivalArt } from '../career/rivalArt';
import { BONUS_PAY, ENV_UNLOCK_REP, RANKS, checkRequirements, isChampion, isEnvUnlocked, jobStatus, payEntryFee, payFor, rankFor, rematchLevel, repFor, rivalsBeaten, streakBonus } from '../career/Career';
import { saveManager } from '../save/SaveManager';
import { getEnvironment } from '../road/environments/Environments';
import { getProfile } from '../economy/currentProfile';
import { effectiveSpec, fuelLevel } from '../economy/Profile';
import { getVehicle } from '../vehicles/VehicleRoster';
import { startDrive } from './startDrive';
import { kphToMph, fmtMiles } from '../systems/units';

const ROW_H = 60;
/** Locked jobs: quiet but still readable. */
const DIM = '#a09cc0';
const accentOf = (c: Chapter): number => (c === 'neon' ? 0xff2fa8 : c === 'rivals' ? 0xff5a4a : c === 'daily' ? 0x60ff90 : 0xffd23f);
const hex = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;
const jobsIn = (c: Chapter): JobDef[] => (c === 'daily' ? todaysJobs(getProfile()) : JOBS.filter((j) => j.chapter === c));
const MEDAL_COLOR = { none: 0x1c1a2c, bronze: 0xd08850, silver: 0xd0d8e8, gold: 0xffd23f } as const;
const money = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;

/**
 * The career job board: take jobs for cash and reputation, see what each job needs from your car,
 * and watch roads and jobs unlock as your reputation grows.
 * Jobs are grouped in chapters. Keyboard: Left/Right chapter, Up/Down select, Enter start, G garage, Esc back. Mouse/touch: tap a job, then the buttons.
 */
export class CareerScene extends Phaser.Scene {
  private cursor = 0;
  private chapter = 0;

  private get jobs(): JobDef[] {
    return jobsIn(CHAPTERS[this.chapter].id);
  }
  private view!: Phaser.GameObjects.Container;
  private starting = false;
  private notice = '';

  constructor() {
    super(SceneKeys.Career);
  }

  init(data?: { jobId?: string }): void {
    this.starting = false;
    this.notice = '';
    const job = data?.jobId ? findJob(data.jobId) : undefined;
    if (job) {
      this.chapter = CHAPTERS.findIndex((c) => c.id === job.chapter);
      this.cursor = Math.max(0, this.jobs.findIndex((j) => j.id === job.id));
    }
  }

  create(): void {
    audio.attach();
    audio.playMusic('menu');
    audio.duckMusic(1);
    this.add.image(480, 270, 'career_bg');
    this.add.rectangle(480, 270, 960, 540, 0x05060f, 0.6);
    this.view = this.add.container(0, 0);
    for (const r of RIVALS) makeRivalArt(this, r);
    const kb = this.input.keyboard!;
    for (const k of ['LEFT', 'A', 'Q']) kb.on(`keydown-${k}`, () => this.turnTo(this.chapter - 1));
    for (const k of ['RIGHT', 'D', 'E']) kb.on(`keydown-${k}`, () => this.turnTo(this.chapter + 1));
    kb.on('keydown-UP', () => this.move(-1));
    kb.on('keydown-DOWN', () => this.move(1));
    kb.on('keydown-W', () => this.move(-1));
    kb.on('keydown-S', () => this.move(1));
    kb.on('keydown-ENTER', () => {
      audio.sfx('uiSelect');
      void this.start();
    });
    kb.on('keydown-SPACE', () => void this.start());
    kb.on('keydown-G', () => this.scene.start(SceneKeys.Garage));
    kb.on('keydown-ESC', () => this.back());
    this.redraw();
  }

  private turnTo(i: number): void {
    this.chapter = (i + CHAPTERS.length) % CHAPTERS.length;
    this.cursor = 0;
    this.notice = '';
    audio.sfx('uiMove');
    this.redraw();
  }

  private move(d: number): void {
    this.cursor = (this.cursor + d + this.jobs.length) % this.jobs.length;
    audio.sfx('uiMove');
    this.notice = '';
    this.redraw();
  }

  private back(): void {
    if (!this.starting) {
      audio.sfx('uiBack');
      this.scene.start(SceneKeys.MainMenu);
    }
  }

  private async start(): Promise<void> {
    if (this.starting) return;
    const p = getProfile();
    const job = this.jobs[this.cursor];
    const spec = effectiveSpec(p, p.selectedVehicle);
    const status = jobStatus(job, p.reputation, spec, p.vehicles[p.selectedVehicle]?.damage ?? 0, fuelLevel(p, p.selectedVehicle), p.completedJobs, p.money);
    if (status.state !== 'available') {
      this.notice = status.reason;
      this.redraw();
      return;
    }
    this.starting = true;
    // Underground: the entry fee is paid now, as the race starts (it is not given back).
    if (payEntryFee(p, job) > 0) saveManager.requestSave();
    await startDrive(this, p.selectedVehicle, false, { jobId: job.id, envId: job.challenge.env });
  }

  private text(x: number, y: number, s: string, size = 14, color: string = Colors.white, bold = true, wrap = 0): Phaser.GameObjects.Text {
    size = Math.max(size, MIN_TEXT); // readable on a phone (the whole game is scaled down to fit)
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

  private redraw(): void {
    this.view.removeAll(true);
    const p = getProfile();
    const car = getVehicle(p.selectedVehicle);
    const spec = effectiveSpec(p, car.id);
    const damage = p.vehicles[car.id]?.damage ?? 0;
    const fuel = fuelLevel(p, car.id);
    const rank = rankFor(p.reputation);
    const statusOf = (j: JobDef) => jobStatus(j, p.reputation, spec, damage, fuel, p.completedJobs, p.money);
    const isOpen = (j: JobDef) => statusOf(j).state !== 'locked';

    // Header: who you are and how far you have come.
    this.text(24, 8, 'CAREER', 30, Colors.yellow);
    const champion = isChampion(p.completedJobs);
    this.text(24, 46, `${champion ? 'KING OF THE ROAD' : rank.name}   REP ${p.reputation}`, 13, champion ? Colors.yellow : Colors.cyan);
    if (rank.next && !champion) {
      const from = RANKS[rank.index].rep;
      // How far to the next rank.
      this.rect(190, 49, 130, 10, 0x1c1a34, 1, 0x4a4880);
      this.rect(191, 50, 128 * Math.max(0, Math.min(1, (p.reputation - from) / (rank.next.rep - from))), 8, 0x4de1ff);
      this.text(190, 34, `${rank.next.rep - p.reputation} REP TO ${rank.next.name}`, 14, '#c8c4d8', false);
    }
    const recs = JOBS.map((j) => p.completedJobs[j.id]).filter(Boolean);
    this.text(346, 14, `JOBS ${recs.length}/${JOBS.length}   GOLD ${recs.filter((r) => r.medal === 'gold').length}   STARS ${recs.filter((r) => r.bonus).length}   RIVALS ${rivalsBeaten(p.completedJobs)}/${RIVALS.length}`, 13, Colors.white);
    this.text(346, 36, p.streak > 0 ? `WIN STREAK ${p.streak}   NEXT JOB PAYS +${Math.round(streakBonus(p.streak) * 100)}%` : 'WIN JOBS IN A ROW FOR EXTRA PAY', 12, p.streak > 0 ? '#ff9a4a' : Colors.grey);
    this.view.add(this.add.image(776, 22, 'ui_coin'));
    this.text(796, 10, money(p.money), 22, Colors.yellow);
    this.text(764, 42, `${car.name.toUpperCase()}  DMG ${Math.round(damage)}%`, 12, damage >= 50 ? '#ff6050' : Colors.white);

    // Chapter tabs.
    const tabW = 928 / CHAPTERS.length;
    CHAPTERS.forEach((c, i) => {
      const jobs = jobsIn(c.id);
      const sel = i === this.chapter;
      const open = jobs.some(isOpen);
      const fresh = jobs.some((j) => isOpen(j) && !p.completedJobs[j.id]);
      const done = jobs.every((j) => p.completedJobs[j.id]);
      const tab = this.rect(16 + i * tabW, 70, tabW - 4, 34, sel ? 0x2a2550 : 0x14122a, 0.97, sel ? accentOf(c.id) : 0x2a2850);
      tab.setInteractive({ useHandCursor: true }).on('pointerdown', () => this.turnTo(i));
      this.text(16 + i * tabW + (tabW - 4) / 2, 87, c.name, 13, sel ? hex(accentOf(c.id)) : open ? Colors.white : DIM).setOrigin(0.5);
      if (done || fresh) this.rect(16 + i * tabW + tabW - 16, 74, 8, 8, done ? 0xffd23f : 0x60ff90); // gold = all cleared, green = something new to do
    });

    // Jobs in this chapter.
    const chapter = CHAPTERS[this.chapter];
    const accent = accentOf(chapter.id);
    const jobs = this.jobs;
    // Longer lists get slightly shorter rows so the chapter notes still fit underneath.
    const rowH = jobs.length > 5 ? 48 : jobs.length > 4 ? 54 : ROW_H;
    jobs.forEach((job, i) => {
      const y = 112 + i * rowH;
      const sel = i === this.cursor;
      const st = statusOf(job);
      const rec = p.completedJobs[job.id];
      const row = this.rect(16, y, 316, rowH - 5, sel ? 0x2a2550 : 0x14122a, 0.95, sel ? accent : 0x2a2850);
      row.setInteractive({ useHandCursor: true }).on('pointerdown', () => {
        if (this.cursor === i) void this.start();
        else {
          this.cursor = i;
          this.notice = '';
          audio.sfx('uiMove');
          this.redraw();
        }
      });
      const dim = st.state === 'locked';
      this.text(28, y + 8, job.name.toUpperCase(), 15, dim ? DIM : Colors.white);
      this.text(28, y + 30, st.state !== 'available' ? st.reason : rec ? (job.challenge.rival ? `BEATEN ${rec.count}X - REMATCH IS FASTER` : `CLEARED - ${rec.medal.toUpperCase()}`) : job.challenge.rival ? 'READY TO RACE' : 'AVAILABLE', 10, st.state === 'available' ? (rec ? '#60ff90' : Colors.cyan) : st.state === 'blocked' ? '#ff9a4a' : DIM, false);
      this.text(242, y + 30, money(job.pay), 11, dim ? DIM : Colors.yellow, false);
      this.rect(304, y + 8, 16, 16, rec ? MEDAL_COLOR[rec.medal] : 0x1c1a2c, 1, 0x555566);
      this.star(312, y + 38, !!rec?.bonus);
    });
    const cleared = jobs.filter((j) => p.completedJobs[j.id]).length;
    // Chapter notes sit right under the list (they used to float at the bottom, leaving a gap under short lists).
    const by = 112 + jobs.length * rowH + 8;
    this.text(24, by, chapter.blurb, 12, Colors.white, false, 300);
    this.text(24, by + 42, `${cleared} OF ${jobs.length} ${chapter.id === 'rivals' ? 'BEATEN' : 'CLEARED'}`, 12, cleared === jobs.length ? Colors.yellow : Colors.grey);
    if (chapter.id === 'daily') this.text(24, by + 64, `ALL 3: +${money(DAILY_SWEEP * (p.daily?.tier ?? 1))}   NEW JOBS IN ${hoursLeft()} H`, 12, '#60ff90');
    this.rect(170, by + 46, 156, 8, 0x1c1a34, 1, 0x4a4880);
    this.rect(170, by + 46, (156 * cleared) / jobs.length, 8, accent);

    // Details.
    const job = jobs[this.cursor];
    const st = statusOf(job);
    const rec = p.completedJobs[job.id];
    const env = getEnvironment(job.challenge.env);
    const c = job.challenge;
    const X = 346;
    this.rect(X, 112, 598, 376, 0x0c0a1a, 0.92, accent);
    this.text(X + 16, 120, job.name.toUpperCase(), 24, hex(accent));
    this.text(X + 16, 150, c.rival ? 'FIRST TO THE FINISH LINE WINS' : `CLIENT: ${job.client}`, 12, Colors.cyan);
    this.text(X + 16, 170, job.blurb, 13, Colors.white, false, c.rival ? 400 : 560);
    if (c.rival && this.textures.exists(`rival_${c.rival}_back`)) this.view.add(this.add.image(X + 506, 166, `rival_${c.rival}_back`));

    const rules = [job.label ?? '', `TIME ${c.timeLimit} S`, c.targetM ? fmtMiles(c.targetM, 1) : '', c.minNearMisses ? `${c.minNearMisses} NEAR MISSES NEEDED` : '', c.speed ? `KEEP ABOVE ${Math.round(kphToMph(c.speed.minKph))} MPH` : '', c.police ? `POLICE LEVEL ${c.police.level}` : '', c.noTraffic ? 'NO TRAFFIC' : `TRAFFIC ${c.trafficLevel.toUpperCase()}`, `SUITS: ${PLANS[suggestedPlan(c)].name}`, job.entryFee ? `ENTRY $${job.entryFee.toLocaleString('en-US')}` : ''].filter(Boolean).join('   ');
    this.text(X + 16, 214, rules, 11, Colors.white, true, 566);
    const unlocked = isEnvUnlocked(p.reputation, env.id);
    // The road, with the weather and time of day when a job sets them.
    const sky = [c.weather?.toUpperCase(), c.time?.toUpperCase()].filter(Boolean).join(', ');
    this.text(X + 16, 234, `ROAD: ${env.name.toUpperCase()}${sky ? `   (${sky})` : ''}${unlocked ? '' : `  (LOCKED - REP ${ENV_UNLOCK_REP[env.id]})`}`, 12, unlocked ? Colors.white : '#ff9a4a');

    // Requirements vs the current car.
    this.text(X + 16, 262, 'YOUR CAR MUST HAVE', 12, Colors.grey);
    const checks = checkRequirements(spec, job.requirements);
    if (checks.length === 0) this.text(X + 16, 280, 'NOTHING SPECIAL - ANY CAR WILL DO', 12, '#60ff90', false);
    checks.forEach((ch, i) => this.text(X + 16, 280 + i * 36, `${ch.ok ? 'OK' : 'NO'}  ${ch.label}\n    NEED ${ch.need}   HAVE ${ch.have}`, 12, ch.ok ? '#60ff90' : '#ff6050'));

    // Pay: what you would earn now.
    const first = !rec;
    const rematch = rematchLevel(job, p.completedJobs);
    this.text(X + 310, 262, first ? 'PAY (FIRST CLEAR)' : rematch ? `PAY (REMATCH ${rematch})` : 'PAY (REPLAY)', 12, Colors.grey);
    (['bronze', 'silver', 'gold'] as const).forEach((m, i) => {
      this.rect(X + 310, 283 + i * 20, 12, 12, MEDAL_COLOR[m], 1, 0x555566);
      this.text(X + 330, 281 + i * 20, `${m.toUpperCase()}  ${money(payFor(job, m, first, rematch))}  +${repFor(job, m, first)} REP`, 11, Colors.white, false);
    });
    this.star(X + 316, 353, !!rec?.bonus);
    this.text(X + 330, 346, `BONUS: ${bonusText(job.bonus)}${rec?.bonus ? '  DONE' : `  +${money(Math.round((job.pay * BONUS_PAY) / 10) * 10)}`}`, 11, rec?.bonus ? '#60ff90' : Colors.yellow);

    const pb = personalBest(p, job.id);
    if (pb) {
      const parts = [rec ? `BEST: ${pb.bestMedal.toUpperCase()} MEDAL` : 'NOT CLEARED YET', `${pb.bestScore.toLocaleString('en-US')} PTS`];
      if (pb.bestTimeS != null) parts.push(`${pb.bestTimeS.toFixed(1)} S`);
      this.text(X + 16, 376, `${parts.join('  -  ')}  (DRIVEN ${pb.runs}X)`, 12, rec ? '#60ff90' : Colors.grey);
      if (pb.last) this.text(X + 16, 394, `LAST TRY: ${pb.last.success && pb.last.medal !== 'none' ? pb.last.medal.toUpperCase() : 'FAILED'}  ${pb.last.score.toLocaleString('en-US')} PTS  ${pb.last.timeS.toFixed(1)} S`, 11, '#c8c4d8', false);
    }
    const msg = this.notice || (st.state === 'available' ? 'READY' : st.reason);
    this.text(X + 16, 412, msg, 14, st.state === 'available' && !this.notice ? '#60ff90' : '#ff9a4a');

    this.button(X + 110, 456, c.rival ? 'RACE!' : 'START JOB', () => void this.start(), st.state === 'available', 0.75);
    this.button(X + 300, 456, 'GARAGE', () => this.scene.start(SceneKeys.Garage), true, 0.75);
    this.button(X + 490, 456, 'BACK', () => this.back(), true, 0.75);
    this.rect(0, 512, 960, 28, 0x000000, 0.6);
    this.text(16, 516, 'LEFT/RIGHT chapter   UP/DOWN job   ENTER start   G garage   ESC back', 12, '#c8c4d8', false);
  }

  /** The bonus-goal star: gold once earned. */
  private star(x: number, y: number, earned: boolean): void {
    this.view.add(this.add.star(x, y, 5, 4, 8, earned ? 0xffd23f : 0x1c1a2c).setStrokeStyle(1, earned ? 0xffffff : 0x555566));
  }
}
