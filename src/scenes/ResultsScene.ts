import Phaser from 'phaser';
import { audio } from '../audio/AudioManager';
import { SceneKeys, TextureKeys, Colors, FONT } from '../core/config';
import { ArcadeResult, Outcome } from '../arcade/ArcadeSession';
import { getChallenge } from '../arcade/Challenges';
import { getProfile } from '../economy/currentProfile';
import { startDrive } from './startDrive';
import { CareerOutcome } from '../career/Career';
import { bonusText } from '../career/Jobs';
import { findJob } from '../career/Daily';
import { getEnvironment } from '../road/environments/Environments';

export interface ResultsData {
  result: ArcadeResult;
  envId: string;
  rank: number | null;
  newBest: boolean;
  /** Set when the run was a career job. */
  jobId?: string;
  career?: CareerOutcome;
  /** Arcade (not career): cash paid for the medal. */
  arcadePay?: number;
}

const HEADLINE: Record<Outcome, [string, string]> = {
  complete: ['FINISHED!', '#60ff90'],
  time_up: ['TIME UP', '#ffd23f'],
  wrecked: ['WRECKED', '#ff5a4a'],
  out_of_fuel: ['OUT OF FUEL', '#ff5a4a'],
  engine_blown: ['ENGINE BLOWN', '#ff5a4a'],
  busted: ['BUSTED', '#ff5a4a'],
  speed_lost: ['SPEED LOST', '#ffd23f'],
  escaped: ['ESCAPED!', '#60ff90'],
  beaten: ['BEATEN!', '#ff5a4a'],
};
const MEDAL_COLOR = { none: '#777788', bronze: '#d08850', silver: '#d0d8e8', gold: '#ffd23f' } as const;

/** Arcade results: outcome, score breakdown, medal, high-score rank, and what to do next. */
export class ResultsScene extends Phaser.Scene {
  private data0!: ResultsData;
  private leaving = false;

  constructor() {
    super(SceneKeys.Results);
  }

  init(data: ResultsData): void {
    this.data0 = data;
    this.leaving = false;
  }

  create(): void {
    audio.attach();
    audio.playMusic('menu');
    audio.duckMusic(1);
    const { result: r, rank, newBest } = this.data0;
    const job = this.data0.jobId ? findJob(this.data0.jobId) : undefined;
    const career = this.data0.career;
    const def = getChallenge(r.challengeId);
    this.add.image(480, 270, 'results_bg');
    this.add.rectangle(480, 270, 960, 540, 0x000000, 0.35);
    this.add.rectangle(480, 238, 520, 434, 0x0c0a1a, 0.9).setStrokeStyle(3, 0xffd23f);

    const style = (size: number, color: string = Colors.white, bold = true) => ({ fontFamily: FONT, resolution: 2, fontSize: `${size}px`, fontStyle: bold ? 'bold' : 'normal', color, stroke: '#000000', strokeThickness: size > 16 ? 4 : 2 });
    this.add.text(480, 56, (job ? (job.challenge.rival ? job.name : `JOB: ${job.name}`) : def.name).toUpperCase(), style(16, Colors.cyan)).setOrigin(0.5);
    const [head, headColor] = job?.challenge.rival && r.success ? ['YOU WIN!', '#60ff90'] : HEADLINE[r.outcome];
    this.add.text(480, 92, head, style(40, headColor)).setOrigin(0.5);
    this.add.text(480, 140, `SCORE  ${r.score.toLocaleString('en-US')}`, style(30, Colors.yellow)).setOrigin(0.5);
    if (newBest) this.add.text(480, 174, 'NEW HIGH SCORE!', style(18, '#60ff90')).setOrigin(0.5);
    else if (rank) this.add.text(480, 174, `HIGH SCORE RANK ${rank}`, style(16, Colors.white)).setOrigin(0.5);

    // Breakdown.
    const tight = !!career; // career results have more to say
    let y = tight ? 180 : 204;
    for (const line of r.lines) {
      this.add.text(260, y, line.label, style(14, Colors.grey, false));
      this.add.text(700, y, `${line.value < 0 ? '-' : ''}${Math.abs(line.value).toLocaleString('en-US')}`, style(14, line.value < 0 ? '#ff6050' : Colors.white)).setOrigin(1, 0);
      y += tight ? 18 : 22;
    }
    this.add.text(260, y + 4, `TIME ${r.timeS.toFixed(1)} S   DISTANCE ${(r.distanceM / 1000).toFixed(2)} KM`, style(12, Colors.grey, false));

    if (career) {
      let cy = y + 26;
      const line = (text: string, color: string = Colors.white) => {
        this.add.text(480, cy, text, style(13, color)).setOrigin(0.5, 0);
        cy += 19;
      };
      if (career.success) {
        line(`PAID  $${career.cash.toLocaleString('en-US')}${career.firstClear ? '  (FIRST CLEAR BONUS)' : job?.challenge.rival ? '  (REMATCH)' : '  (REPLAY RATE)'}`, '#60ff90');
        if (career.streakCash > 0) line(`WIN STREAK BONUS  +$${career.streakCash.toLocaleString('en-US')}`, '#ff9a4a');
        if (career.bonusCash > 0 && job) line(`BONUS GOAL: ${bonusText(job.bonus)}  +$${career.bonusCash.toLocaleString('en-US')}`, '#ffd23f');
        if (career.medalCash > 0) line(`BETTER MEDAL  +$${career.medalCash.toLocaleString('en-US')}`, '#ffd23f');
        if (career.sweepCash > 0) line(`ALL DAILY JOBS DONE!  +$${career.sweepCash.toLocaleString('en-US')}`, '#60ff90');
        line(`REPUTATION  +${career.rep}     WIN STREAK  ${career.streak}`, Colors.cyan);
      } else {
        line(career.fine > 0 ? `FINED  $${career.fine.toLocaleString('en-US')}` : 'JOB FAILED - NO PAY', '#ff6050');
      }
      if (career.quote && job) line(`${job.client}: "${career.quote}"`, Colors.white);
      if (career.champion) line('YOU ARE THE KING OF THE ROAD!', '#ffd23f');
      if (career.rankedUp) line(`RANK UP!  ${career.rankBefore} -> ${career.rankAfter}`, '#ffd23f');
      for (const id of career.unlockedEnvs) line(`NEW ROAD UNLOCKED: ${getEnvironment(id).name.toUpperCase()}`, '#ffd23f');
      if (career.unlockedJobs.length) line(`${career.unlockedJobs.length} NEW JOB${career.unlockedJobs.length > 1 ? 'S' : ''} AVAILABLE`, '#ffd23f');
    }

    if (!career && this.data0.arcadePay !== undefined) {
      const pay = this.data0.arcadePay;
      this.add.text(480, y + 34, pay > 0 ? `MEDAL PAY  $${pay.toLocaleString('en-US')}` : 'NO MEDAL - NO PAY', style(15, pay > 0 ? '#60ff90' : Colors.grey)).setOrigin(0.5, 0);
    }

    // Medal.
    const medal = this.add.image(640, 100, 'career_medal').setScale(0.9);
    medal.setTint(r.success && r.medal !== 'none' ? parseInt(MEDAL_COLOR[r.medal].slice(1), 16) : 0x444455);
    this.add.text(640, 150, r.medal === 'none' ? (r.success ? 'NO MEDAL' : 'FAILED') : r.medal.toUpperCase(), style(14, MEDAL_COLOR[r.medal])).setOrigin(0.5);

    const menuKey = job ? SceneKeys.Career : SceneKeys.ArcadeMenu;
    if (career && (career.rankedUp || career.champion)) audio.sfx('rankUp');
    this.button(340, 494, 'RETRY', () => void this.retry());
    this.button(620, 494, job ? 'JOB BOARD' : 'ARCADE MENU', () => this.go(menuKey));
    const kb = this.input.keyboard!;
    kb.on('keydown-ENTER', () => void this.retry());
    kb.on('keydown-ESC', () => this.go(menuKey));
    kb.on('keydown-M', () => this.go(SceneKeys.MainMenu));
  }

  private button(cx: number, cy: number, label: string, onClick: () => void): void {
    this.add.image(cx, cy, TextureKeys.ButtonSelected).setInteractive({ useHandCursor: true }).on('pointerdown', () => {
      audio.sfx('uiSelect');
      onClick();
    });
    this.add.text(cx, cy, label, { fontFamily: FONT, resolution: 2, fontSize: '18px', fontStyle: 'bold', color: Colors.white, stroke: '#000000', strokeThickness: 3 }).setOrigin(0.5);
  }

  private go(key: string): void {
    if (this.leaving) return;
    this.leaving = true;
    this.scene.start(key);
  }

  private async retry(): Promise<void> {
    if (this.leaving) return;
    this.leaving = true;
    await startDrive(this, getProfile().selectedVehicle, false, this.data0.jobId ? { jobId: this.data0.jobId, envId: this.data0.envId } : { challengeId: this.data0.result.challengeId, envId: this.data0.envId });
  }
}
