import Phaser from 'phaser';
import { audio } from '../audio/AudioManager';
import { SceneKeys, TextureKeys, Colors, FONT, MIN_TEXT } from '../core/config';
import { ArcadeResult, Outcome } from '../arcade/ArcadeSession';
import { getChallenge } from '../arcade/Challenges';
import { getProfile } from '../economy/currentProfile';
import { startDrive } from './startDrive';
import { CareerOutcome } from '../career/Career';
import { bonusText } from '../career/Jobs';
import { findJob } from '../career/Daily';
import { getEnvironment } from '../road/environments/Environments';
import { kmToMiles, kphToMph } from '../systems/units';
import { CHAMP_EVENTS, RoundOutcome, driverName, ordinal, standings } from '../career/Championship';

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
  /** Cash picked up off the road during the run. */
  pickupCash?: number;
  /** This run against your personal best and your last try (see Records.compareLine). */
  best?: { text: string; good: boolean };
  /** A championship race: places, points and cash (see Championship.finishRound). */
  champ?: RoundOutcome;
  /** Achievements and sponsor contracts earned on this drive. */
  unlocks?: string[];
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
  short_near: ['NOT ENOUGH NEAR MISSES', '#ffd23f'],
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

    const style = (size: number, color: string = Colors.white, bold = true) => ({ fontFamily: FONT, resolution: 2, fontSize: `${Math.max(size, MIN_TEXT)}px`, fontStyle: bold ? 'bold' : 'normal', color, stroke: '#000000', strokeThickness: size > 16 ? 4 : 2 });
    const usd = (n: number) => `$${n.toLocaleString('en-US')}`;
    const champ = this.data0.champ;
    const title = champ ? `CHAMPIONSHIP RACE ${champ.round + 1} OF ${CHAMP_EVENTS.length}` : (job ? (job.challenge.rival ? job.name : `JOB: ${job.name}`) : def.name).toUpperCase();
    this.add.text(480, 56, title, style(champ ? 13 : 16, Colors.cyan)).setOrigin(0.5);
    const [head, headColor] = champ ? (champ.place ? [`${ordinal(champ.place)} PLACE`, champ.place === 1 ? '#60ff90' : '#ffd23f'] : ['DID NOT FINISH', '#ff5a4a']) : job?.challenge.rival && r.success ? ['YOU WIN!', '#60ff90'] : HEADLINE[r.outcome];
    this.add.text(480, 92, head, style(40, headColor)).setOrigin(0.5);

    // Everything you earned this run, in one number.
    const pickups = this.data0.pickupCash ?? 0;
    const earned = (champ ? champ.cash + (champ.final?.prize ?? 0) : 0) + (career ? career.cash + career.streakCash + career.bonusCash + career.medalCash + career.sweepCash : this.data0.arcadePay ?? 0) + pickups - (career?.fine ?? 0) - (career?.entryFee ?? 0);
    this.add.text(480, 140, earned < 0 ? `LOST ${usd(-earned)}` : `EARNED ${usd(earned)}`, style(30, earned > 0 ? '#60ff90' : earned < 0 ? '#ff6050' : Colors.grey)).setOrigin(0.5);
    const best = this.data0.best;
    const place = !newBest && rank && rank > 1 ? `  (YOUR ${['', '', '2ND', '3RD', '4TH', '5TH'][rank]} BEST)` : '';
    if (champ) { /* no personal-best line in championship races */ }
    else if (best) this.add.text(480, 174, best.text + place, style(best.good ? 15 : 13, best.good ? '#60ff90' : Colors.white)).setOrigin(0.5);
    else if (newBest) this.add.text(480, 174, 'YOUR BEST RUN YET!', style(16, '#60ff90')).setOrigin(0.5);
    else if (rank) this.add.text(480, 174, `YOUR ${['', '', '2ND', '3RD', '4TH', '5TH'][rank]} BEST RUN`, style(14, Colors.white)).setOrigin(0.5);

    // What you did (in plain numbers, not points).
    const facts: [string, string][] = [['DISTANCE', `${kmToMiles(r.distanceM / 1000).toFixed(2)} MI`], ['TIME', `${r.timeS.toFixed(1)} S`], ['TOP SPEED', `${Math.round(kphToMph(r.topKph ?? 0))} MPH`], ['NEAR MISSES', `${r.nearMisses}`], ['CRASHES', `${r.crashes}`]];
    if (r.checkpoints) facts.push(['CHECKPOINTS', `${r.checkpoints}`]);
    if (r.escapes) facts.push(['POLICE ESCAPES', `${r.escapes}`]);
    let y = 196;
    facts.forEach(([label, value], i) => {
      const x = i % 2 ? 500 : 260;
      this.add.text(x, y, label, style(13, Colors.grey, false));
      this.add.text(x + 200, y, value, style(13, Colors.white)).setOrigin(1, 0);
      if (i % 2) y += 18;
    });
    if (facts.length % 2) y += 18;

    // Where the money came from.
    let cy = y + 10;
    const line = (text: string, color: string = Colors.white) => {
      this.add.text(480, cy, text, style(13, color)).setOrigin(0.5, 0);
      cy += 19;
    };
    if (champ) {
      // The race order, then where you stand overall.
      for (const row of champ.rows) line(`${row.place}. ${driverName(row.who).padEnd(13)} ${row.timeS === null ? 'DID NOT FINISH' : `${row.timeS.toFixed(1)} S`}   +${row.points} PTS`, row.who < 0 ? '#60ff90' : Colors.white);
      if (champ.cash > 0) line(`PRIZE FOR ${ordinal(champ.place)} PLACE  ${usd(champ.cash)}`, '#60ff90');
      const order = standings(champ.points);
      const mine = order.indexOf(0) + 1;
      if (champ.final) line(champ.final.place === 1 ? `CHAMPION!  FIRST OVERALL  +${usd(champ.final.prize)}` : `CHAMPIONSHIP OVER: ${ordinal(champ.final.place)} OVERALL${champ.final.prize ? `  +${usd(champ.final.prize)}` : ''}`, '#ffd23f');
      else line(`STANDINGS: ${ordinal(mine)} WITH ${champ.points[0]} PTS  ${mine === 1 ? '(YOU LEAD)' : `(LEADER ${driverName(order[0] - 1)} ${champ.points[order[0]]})`}`, Colors.cyan);
    } else if (career) {
      if (career.success) {
        line(`${(career.medal === 'none' ? '' : career.medal.toUpperCase() + ' ')}PAY  ${usd(career.cash)}${career.firstClear ? '  (FIRST TIME BONUS)' : job?.challenge.rival ? '  (REMATCH)' : '  (REPLAY RATE)'}`, '#60ff90');
        if (career.streakCash > 0) line(`WIN STREAK x${career.streak - 1}  +${usd(career.streakCash)}`, '#ff9a4a');
        if (career.bonusCash > 0 && job) line(`BONUS GOAL: ${bonusText(job.bonus)}  +${usd(career.bonusCash)}`, '#ffd23f');
        if (career.medalCash > 0) line(`BETTER MEDAL THAN LAST TIME  +${usd(career.medalCash)}`, '#ffd23f');
        if (career.sweepCash > 0) line(`ALL DAILY JOBS DONE!  +${usd(career.sweepCash)}`, '#60ff90');
      } else {
        line(career.fine > 0 ? `FINED  -${usd(career.fine)}` : 'JOB FAILED - NO PAY', '#ff6050');
      }
    } else if (this.data0.arcadePay !== undefined) {
      line(this.data0.arcadePay > 0 ? `${r.medal.toUpperCase()} MEDAL  ${usd(this.data0.arcadePay)}` : 'NO MEDAL - NO PAY', this.data0.arcadePay > 0 ? '#60ff90' : Colors.grey);
    }
    if (career?.entryFee) line(`ENTRY FEE  -${usd(career.entryFee)}  (PAID AT THE START)`, '#ff9a4a');
    if (pickups > 0) line(`CASH PICKED UP ON THE ROAD  +${usd(pickups)}`, '#ffd23f');
    for (const u of this.data0.unlocks ?? []) line(u, '#ffd23f');
    line(`YOUR CASH NOW  ${usd(getProfile().money)}`, Colors.yellow);
    if (career) {
      if (career.rep > 0) line(`REPUTATION +${career.rep}  (UNLOCKS NEW JOBS)`, Colors.cyan);
      if (career.quote && job) line(`${job.client}: "${career.quote}"`, Colors.white);
      if (career.champion) line('YOU ARE THE KING OF THE ROAD!', '#ffd23f');
      if (career.rankedUp) line(`RANK UP!  ${career.rankBefore} -> ${career.rankAfter}`, '#ffd23f');
      for (const id of career.unlockedEnvs) line(`NEW ROAD UNLOCKED: ${getEnvironment(id).name.toUpperCase()}`, '#ffd23f');
      if (career.unlockedJobs.length) line(`${career.unlockedJobs.length} NEW JOB${career.unlockedJobs.length > 1 ? 'S' : ''} AVAILABLE`, '#ffd23f');
    }

    // Medal.
    const medal = this.add.image(640, 100, 'career_medal').setScale(0.9);
    if (champ) {
      // Championship: the medal shows your place (gold, silver, bronze for the top three).
      const m = (['none', 'gold', 'silver', 'bronze', 'none', 'none'] as const)[champ.place];
      medal.setTint(m !== 'none' ? parseInt(MEDAL_COLOR[m].slice(1), 16) : 0x444455);
      this.add.text(640, 150, champ.place ? ordinal(champ.place) : 'DNF', style(14, MEDAL_COLOR[m])).setOrigin(0.5);
    } else {
      medal.setTint(r.success && r.medal !== 'none' ? parseInt(MEDAL_COLOR[r.medal].slice(1), 16) : 0x444455);
      this.add.text(640, 150, r.medal === 'none' ? (r.success ? 'NO MEDAL' : 'FAILED') : r.medal.toUpperCase(), style(14, MEDAL_COLOR[r.medal])).setOrigin(0.5);
    }

    if (champ) {
      // Championship: on to the next race, or back to the standings (no retries: every race counts).
      const more = !!getProfile().championship.run;
      if (more) this.button(340, 494, 'NEXT RACE', () => void this.nextRace());
      this.button(more ? 620 : 480, 494, 'STANDINGS', () => this.go(SceneKeys.Trophy, { tab: 'championship' }));
      const kb = this.input.keyboard!;
      kb.on('keydown-ENTER', () => (more ? void this.nextRace() : this.go(SceneKeys.Trophy, { tab: 'championship' })));
      kb.on('keydown-ESC', () => this.go(SceneKeys.Trophy, { tab: 'championship' }));
      kb.on('keydown-M', () => this.go(SceneKeys.MainMenu));
      return;
    }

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

  private go(key: string, data?: object): void {
    if (this.leaving) return;
    this.leaving = true;
    this.scene.start(key, data);
  }

  private async nextRace(): Promise<void> {
    if (this.leaving) return;
    this.leaving = true;
    await startDrive(this, getProfile().selectedVehicle, false, { champ: true });
  }

  private async retry(): Promise<void> {
    if (this.leaving) return;
    this.leaving = true;
    await startDrive(this, getProfile().selectedVehicle, false, this.data0.jobId ? { jobId: this.data0.jobId, envId: this.data0.envId } : { challengeId: this.data0.result.challengeId, envId: this.data0.envId });
  }
}
