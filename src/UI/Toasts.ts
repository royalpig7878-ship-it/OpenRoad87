import Phaser from 'phaser';
import { Colors, FONT, VIRTUAL_WIDTH } from '../core/config';
import { audio } from '../audio/AudioManager';

/** Reward messages waiting to be shown (achievements and contracts earned when no results screen follows). */
const queue: string[] = [];

export function queueToasts(lines: string[]): void {
  queue.push(...lines);
}

/**
 * Shows the waiting messages at the top of a menu screen, one box with every line, fading out after a few seconds.
 * Call from a menu scene's create (and again after anything that can earn one, such as buying a car).
 */
export function showToasts(scene: Phaser.Scene): void {
  if (!queue.length) return;
  const lines = queue.splice(0, queue.length);
  audio.sfx('rankUp');
  const t = scene.add
    .text(VIRTUAL_WIDTH / 2, 40, lines.join('\n'), { fontFamily: FONT, resolution: 2, fontSize: '16px', fontStyle: 'bold', color: Colors.yellow, align: 'center', backgroundColor: '#0c0a1aee', padding: { x: 14, y: 8 }, stroke: '#000000', strokeThickness: 3, lineSpacing: 4 })
    .setOrigin(0.5, 0)
    .setDepth(200);
  scene.tweens.add({ targets: t, alpha: 0, delay: 4500, duration: 800, onComplete: () => t.destroy() });
}
