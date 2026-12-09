import type Phaser from 'phaser';
import type { TrafficArtInfo } from '../traffic/TrafficRenderer';
import { RivalDef } from './Rivals';

/** Paints the sports car's bodywork (teal in the art) in the rival's colour. Returns the drawing info for the rear view. */
export function makeRivalArt(scene: Phaser.Scene, rival: RivalDef): TrafficArtInfo {
  for (const view of ['back', 'front']) {
    const key = `rival_${rival.id}_${view}`;
    const source = `traffic_sports_car_${view}`;
    if (scene.textures.exists(key) || !scene.textures.exists(source)) continue;
    const img = scene.textures.get(source).getSourceImage() as HTMLImageElement;
    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(img, 0, 0);
    const px = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const d = px.data;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], g = d[i + 1], b = d[i + 2];
      if (d[i + 3] === 0 || g < 40 || g < r * 1.5 || b < r * 1.2) continue; // not bodywork
      const light = Math.min(1.25, Math.max(g, b) / 150);
      d[i] = Math.min(255, ((rival.color >> 16) & 255) * light);
      d[i + 1] = Math.min(255, ((rival.color >> 8) & 255) * light);
      d[i + 2] = Math.min(255, (rival.color & 255) * light);
    }
    ctx.putImageData(px, 0, 0);
    scene.textures.addCanvas(key, canvas);
  }
  return (scene.cache.json.get('traffic_meta') as Record<string, TrafficArtInfo>).traffic_sports_car_back;
}
