import Phaser from 'phaser';
import { Colors, FONT } from '../core/config';
import { FreeGigs, Gig } from '../systems/FreeGigs';
import { setTextCached } from './textUtil';

/** Free-drive side gig panel: what to do, how long is left and what it pays. Hidden when there is no gig. */
export class GigHud {
  private gfx: Phaser.GameObjects.Graphics;
  private title: Phaser.GameObjects.Text;
  private goal: Phaser.GameObjects.Text;

  constructor(scene: Phaser.Scene) {
    const style = { fontFamily: FONT, resolution: 2, fontSize: '15px', fontStyle: 'bold', color: Colors.yellow, stroke: '#000000', strokeThickness: 3 };
    this.gfx = scene.add.graphics().setDepth(31);
    this.title = scene.add.text(392, 42, '', style).setDepth(32);
    this.goal = scene.add.text(392, 64, '', { ...style, fontSize: '13px', fontStyle: 'normal', color: Colors.cyan }).setDepth(32);
  }

  update(gig: Gig | null, distanceM: number): void {
    this.gfx.clear();
    const on = !!gig;
    this.title.setVisible(on);
    this.goal.setVisible(on);
    if (!gig) return;
    this.gfx.fillStyle(0x000000, 0.62).fillRect(384, 36, 276, 50);
    const t = Math.max(0, Math.ceil(gig.timeLeft));
    setTextCached(this.title, `${gig.title}  $${gig.reward}   ${t}S`, t <= 5 ? '#ff5a4a' : Colors.yellow);
    setTextCached(this.goal, FreeGigs.goal(gig, distanceM));
  }

  destroy(): void {
    [this.gfx, this.title, this.goal].forEach((o) => o.destroy());
  }
}
