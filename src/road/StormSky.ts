import type Phaser from 'phaser';

const KEY = 'sky_storm_layer_sky';
/** Where the lightning bolt and its glow are painted in the storm sky. */
const BOX = { x: 270, y: 88, w: 96, h: 160 };
const BOLT = new Set([0x8494c4, 0xf2f6ff, 0xb8c6ee, 0x5a616c, 0x68707e]);

/**
 * The storm sky has one lightning bolt painted in, which would hang there frozen under every overcast sky.
 * Paints it out (real storms have animated lightning; see WeatherRenderer).
 */
export function removePaintedBolt(scene: Phaser.Scene): void {
  const img = scene.textures.get(KEY).getSourceImage() as HTMLImageElement;
  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.drawImage(img, 0, 0);
  const px = ctx.getImageData(BOX.x, BOX.y, BOX.w, BOX.h);
  const d = px.data;
  for (let y = 0; y < BOX.h; y++) {
    for (let x = 1; x < BOX.w; x++) {
      const i = (y * BOX.w + x) * 4;
      // Bolt pixels take the sky colour to their left (already cleaned).
      if (BOLT.has((d[i] << 16) | (d[i + 1] << 8) | d[i + 2])) d.copyWithin(i, i - 4, i);
    }
  }
  ctx.putImageData(px, BOX.x, BOX.y);
  scene.textures.remove(KEY);
  scene.textures.addCanvas(KEY, canvas);
}
