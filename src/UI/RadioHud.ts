import Phaser from 'phaser';
import { Colors, FONT } from '../core/config';
import { setTextCached } from './textUtil';

/**
 * Free-drive car radio: a small box in the top-left corner. Tap it (or press O) to switch the radio on/off,
 * tap NEXT (or press I) to skip to the next song. Shows the song that is playing.
 */
export class RadioHud {
  private box: Phaser.GameObjects.Rectangle;
  private label: Phaser.GameObjects.Text;
  private next: Phaser.GameObjects.Text;

  constructor(scene: Phaser.Scene, onToggle: () => void, onNext: () => void) {
    this.box = scene.add.rectangle(6, 4, 262, 24, 0x000000, 0.62).setOrigin(0, 0).setStrokeStyle(1, 0x4a4880).setDepth(31);
    this.box.setInteractive({ useHandCursor: true }).on('pointerdown', onToggle);
    this.label = scene.add.text(12, 9, '', { fontFamily: FONT, resolution: 2, fontSize: '12px', fontStyle: 'bold', color: Colors.cyan }).setDepth(32);
    this.next = scene.add
      .text(274, 4, 'NEXT >>', { fontFamily: FONT, resolution: 2, fontSize: '12px', fontStyle: 'bold', color: Colors.yellow, backgroundColor: '#2a2550', padding: { x: 8, y: 5 } })
      .setDepth(32)
      .setInteractive({ useHandCursor: true });
    this.next.on('pointerdown', onNext);
  }

  update(on: boolean, song: string | null): void {
    setTextCached(this.label, on ? `RADIO [O]  ${song ?? 'TUNING...'}` : 'RADIO OFF  [O] TO TURN ON', on ? Colors.cyan : '#c8c4d8');
    this.next.setVisible(on && !!song);
  }

  destroy(): void {
    [this.box, this.label, this.next].forEach((o) => o.destroy());
  }
}
