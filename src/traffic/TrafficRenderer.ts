import Phaser from 'phaser';
import { RoadRenderer } from '../road/RoadRenderer';
import { RoadConfig } from '../road/RoadTypes';
import { TrafficCar } from './TrafficManager';
import { UNITS_PER_METRE } from './TrafficData';
import { BLINKER_AMBER, BLINKER_CORE, REAR_BLINKERS, blinkerLit } from './Blinkers';
import { TIME_TINT, skyTint } from '../road/TimeTint';

/** One entry of traffic/traffic.json (the art's scale and anchor). */
export interface TrafficArtInfo {
  pxPerMetre: number;
  bottomCentre: { x: number; y: number };
  /** Sprite canvas size in art pixels (varies per vehicle). */
  size: { w: number; h: number };
}

/** Per-time-of-day tint applied to traffic sprites (multiplies the art). */
export const TRAFFIC_TINT = TIME_TINT;

/**
 * Draws traffic as scaled sprites standing on the projected road. Pooled: sprites are created once and
 * reassigned each frame. The art is a straight-on rear view (symmetric, so no flipping); sprites are hidden by
 * nearer hill crests and faded by fog.
 */
export class TrafficRenderer {
  private sprites: Phaser.GameObjects.Image[] = [];
  private tint = 0xffffff;
  /** One per car sprite, drawn just in front of it. */
  private blinkers: Phaser.GameObjects.Graphics[] = [];
  /** Multiplies every car's opacity (the ghost car is drawn see-through). */
  alphaScale = 1;

  constructor(
    private scene: Phaser.Scene,
    private road: RoadRenderer,
    private cfg: RoadConfig,
    private art: Record<string, TrafficArtInfo>,
    poolSize: number,
    private baseDepth = 2,
  ) {
    for (let i = 0; i < poolSize; i++) {
      this.sprites.push(scene.add.image(0, 0, 'traffic_sedan_back').setVisible(false).setDepth(baseDepth));
      this.blinkers.push(scene.add.graphics().setVisible(false));
    }
  }

  setTimeOfDay(t: string, gloom = 0): void {
    this.tint = skyTint(t, gloom);
  }

  /** Call after road.render() each frame. `jolt` is the road-rumble offset so cars shake with the road. */
  update(cars: TrafficCar[], cameraPosition: number, trackLength: number, jolt: number): void {
    let used = 0;
    for (const b of this.blinkers) b.setVisible(false);
    const now = this.scene.time.now / 1000;
    for (const c of cars) {
      if (!c.active || used >= this.sprites.length) continue;
      const ahead = (((c.z - cameraPosition) % trackLength) + trackLength) % trackLength;
      if (ahead <= 0 || ahead > trackLength / 2) continue;
      const proj = this.road.projectSprite(cameraPosition, ahead, c.x);
      if (!proj) continue;
      const texture = c.texture ?? c.type.texture;
      const info = this.art[texture];
      if (!info) continue;

      // Screen pixels per metre / art pixels per metre.
      const pxPerMetre = ((proj.scale * this.cfg.width) / 2) * UNITS_PER_METRE;
      // Continuous scale: snapping it to 1/16 steps made far cars grow in visible jumps (25-33% at a time) as
      // you closed in, which looked like glitchy car movement.
      const k = pxPerMetre / info.pxPerMetre;
      if (k < 0.06) continue;

      const spr = this.sprites[used++];
      const { w: tw, h: th } = info.size;
      const gy = info.bottomCentre.y + 1;
      spr.setTexture(texture);
      spr.setOrigin((info.bottomCentre.x + 0.5) / tw, gy / th);
      spr.setScale(k);
      spr.setPosition(Math.round(proj.x), Math.round(proj.y) + jolt);
      spr.setAlpha((1 - 0.9 * proj.fog * proj.fog) * this.alphaScale);
      spr.setTint(this.tint);
      spr.setDepth(this.baseDepth + 1 - proj.segmentsAhead / this.road.drawDistance);

      // Hide the part below a nearer hill crest.
      const visibleRows = gy + (proj.clipY - proj.y) / k;
      if (visibleRows >= th) spr.setCrop();
      else if (visibleRows <= 0) {
        spr.setVisible(false);
        continue;
      } else spr.setCrop(0, 0, tw, Math.ceil(visibleRows));
      spr.setVisible(true);
      if (c.signal && blinkerLit(now, c.id)) this.drawBlinker(this.blinkers[used - 1], spr, texture, c.signal, k, tw, visibleRows);
    }
    for (let i = used; i < this.sprites.length; i++) this.sprites[i].setVisible(false);
  }

  /** Lights the lamp(s) on one side of a car: a bright amber lamp with a glow, never too small to notice. */
  private drawBlinker(g: Phaser.GameObjects.Graphics, spr: Phaser.GameObjects.Image, texture: string, side: -1 | 1, k: number, tw: number, visibleRows: number): void {
    const lamps = REAR_BLINKERS[texture];
    if (!lamps) return;
    g.clear();
    const left = spr.x - spr.displayOriginX * k, top = spr.y - spr.displayOriginY * k;
    for (const [lx, ly, lw, lh] of lamps) {
      if (ly + lh / 2 > visibleRows) continue; // behind a hill crest
      const cx = left + (side < 0 ? lx + lw / 2 : tw - lx - lw / 2) * k;
      const cy = top + (ly + lh / 2) * k;
      const w = Math.max(3, Math.round(lw * k)), h = Math.max(3, Math.round(lh * k));
      g.fillStyle(BLINKER_AMBER, 0.22).fillCircle(cx, cy, Math.max(w, h) * 1.15);
      g.fillStyle(BLINKER_AMBER, 0.3).fillCircle(cx, cy, Math.max(w, h) * 0.8);
      g.fillStyle(BLINKER_AMBER, 1).fillRect(Math.round(cx - w / 2), Math.round(cy - h / 2), w, h);
      const iw = Math.max(1, Math.round(w * 0.5)), ih = Math.max(1, Math.round(h * 0.5));
      g.fillStyle(BLINKER_CORE, 1).fillRect(Math.round(cx - iw / 2), Math.round(cy - ih / 2), iw, ih);
    }
    g.setAlpha(spr.alpha).setDepth(spr.depth + 1e-5).setVisible(true);
  }

  destroy(): void {
    this.blinkers.forEach((b) => b.destroy());
    this.blinkers = [];
    this.sprites.forEach((s) => s.destroy());
    this.sprites = [];
  }
}
