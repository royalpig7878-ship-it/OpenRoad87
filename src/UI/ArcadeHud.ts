import { setTextCached } from './textUtil';
import Phaser from 'phaser';
import { ArcadeSession } from '../arcade/ArcadeSession';
import { Colors, FONT, VIRTUAL_WIDTH } from '../core/config';
import { getRival } from '../career/Rivals';
import { fmtMiles, kphToMph, metresToFeet } from '../systems/units';
import type { Medal } from '../arcade/Challenges';

const MEDAL_COLOR: Record<Medal, string> = { none: '#aaaabb', bronze: '#e09a60', silver: '#e0e8f4', gold: '#ffd23f' };

const fmtTime = (s: number) => {
  const t = Math.max(0, s);
  const m = Math.floor(t / 60);
  return `${m}:${(t % 60).toFixed(1).padStart(4, '0')}`;
};

/** Arcade heads-up display: clock, the cash you are on course to earn, the challenge's objective, speed meter, and the start countdown. */
export class ArcadeHud {
  private gfx: Phaser.GameObjects.Graphics;
  private time: Phaser.GameObjects.Text;
  private score: Phaser.GameObjects.Text;
  private goal: Phaser.GameObjects.Text;
  private big: Phaser.GameObjects.Text;

  /** `pay`: the cash a medal is worth in this run. */
  /** `fieldPlace`: championship races, your place right now among the five drivers. */
  constructor(scene: Phaser.Scene, private pay: (m: Medal) => number, private fieldPlace?: (s: ArcadeSession) => number) {
    this.gfx = scene.add.graphics().setDepth(31);
    const style = { fontFamily: FONT, resolution: 2, fontSize: '20px', fontStyle: 'bold', color: Colors.white, stroke: '#000000', strokeThickness: 3 };
    this.time = scene.add.text(392, 40, '', style).setDepth(32);
    this.score = scene.add.text(392, 64, '', { ...style, fontSize: '15px', color: Colors.yellow }).setDepth(32);
    this.goal = scene.add.text(392, 84, '', { ...style, fontSize: '15px', fontStyle: 'bold', color: Colors.cyan }).setDepth(32);
    this.big = scene.add.text(VIRTUAL_WIDTH / 2, 150, '', { ...style, fontSize: '64px', strokeThickness: 6 }).setOrigin(0.5).setDepth(35);
  }

  update(s: ArcadeSession, speedKph: number): void {
    const g = this.gfx;
    g.clear();
    g.fillStyle(0x000000, 0.62).fillRect(384, 36, 276, 76);
    const low = s.timeLeft < 10 && s.phase === 'running';
    setTextCached(this.time, `TIME ${fmtTime(s.timeLeft)}`, low && Math.floor(s.elapsed * 3) % 2 === 0 ? '#ff5a4a' : Colors.white);
    const m = s.projectedMedal;
    const k = s.def.kind;
    const verb = s.phase === 'finished' ? 'EARNED' : s.def.rival ? 'WIN TO EARN' : k === 'time_trial' ? 'FINISH TO EARN' : k === 'police_escape' ? 'ESCAPE TO EARN' : k === 'survival' || k === 'high_speed' ? 'LAST TO 0:00 FOR' : 'EARNING';
    if (this.fieldPlace) setTextCached(this.score, `1ST PLACE PAYS $${this.pay('gold').toLocaleString('en-US')} + 25 POINTS`, Colors.yellow);
    else setTextCached(this.score, m === 'none' ? 'KEEP GOING TO EARN A MEDAL' : `${verb} $${this.pay(m).toLocaleString('en-US')} ${m.toUpperCase()}`, MEDAL_COLOR[m]);

    const d = s.def;
    let goal = '';
    if (this.fieldPlace) {
      const n = this.fieldPlace(s);
      goal = `${n === 1 ? '1ST' : n === 2 ? '2ND' : n === 3 ? '3RD' : `${n}TH`} PLACE   FINISH ${fmtMiles(d.targetM! - s.distanceM)}`;
    } else if (d.rival) {
      const gap = Math.round(s.distanceM - s.rivalM);
      goal = `${gap >= 0 ? '1ST' : '2ND'}  ${gap >= 0 ? '+' : '-'}${Math.round(metresToFeet(Math.abs(gap)))} FT   FINISH ${fmtMiles(d.targetM! - s.distanceM)}`;
    } else if (d.kind === 'time_trial' && d.minNearMisses) goal = `NEAR MISSES ${Math.min(s.nearMisses, d.minNearMisses)}/${d.minNearMisses}   FINISH ${fmtMiles(d.targetM! - s.distanceM)}`;
    else if (d.kind === 'time_trial') goal = `${d.police ? 'GET AWAY!  ' : ''}FINISH ${fmtMiles(d.targetM! - s.distanceM)}`;
    else if (d.kind === 'checkpoint') goal = `GATES ${s.checkpoints}   NEXT ${Math.max(0, Math.round(metresToFeet((s.nextGateM ?? 0) - s.distanceM) / 10) * 10)} FT`;
    else if (d.kind === 'distance') goal = `DISTANCE ${fmtMiles(s.distanceM)}`;
    else if (d.kind === 'survival') goal = `SURVIVE   DRIVEN ${fmtMiles(s.distanceM, 1)}`;
    else if (d.kind === 'high_speed') goal = `KEEP ABOVE ${Math.round(kphToMph(d.speed!.minKph))} MPH`;
    else goal = 'LOSE THE POLICE';
    setTextCached(this.goal, goal);

    if (d.speed) {
      const frac = s.speedMeter / d.speed.meterS;
      const slow = speedKph < d.speed.minKph;
      g.fillStyle(0x2a2a34, 1).fillRect(392, 102, 244, 6);
      g.fillStyle(slow ? 0xff3030 : 0x40e070, 1).fillRect(392, 102, 244 * frac, 6);
    }

    if (d.rival) {
      // Race track strip: the rival's marker in their colour, yours in white.
      const at = (m: number) => 392 + 244 * Math.min(1, Math.max(0, m / d.targetM!));
      g.fillStyle(0x2a2a34, 1).fillRect(392, 103, 244, 4);
      g.fillStyle(getRival(d.rival).color, 1).fillRect(at(s.rivalM) - 4, 100, 8, 10);
      g.fillStyle(0xffffff, 1).fillRect(at(s.distanceM) - 3, 100, 6, 10);
    }

    if (s.phase === 'countdown') {
      const n = Math.ceil(s.countdown);
      setTextCached(this.big, n > 0 ? `${n}` : 'GO!', n > 1 ? Colors.white : Colors.yellow);
      this.big.setVisible(true);
    } else if (s.phase === 'running' && s.elapsed < 0.8) {
      setTextCached(this.big, 'GO!', '#60ff90');
      this.big.setVisible(true);
    }
    else this.big.setVisible(false);
  }

  destroy(): void {
    [this.gfx, this.time, this.score, this.goal, this.big].forEach((o) => o.destroy());
  }
}
