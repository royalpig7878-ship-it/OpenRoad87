import type Phaser from 'phaser';
import { SceneryArt } from './environments/EnvironmentTypes';

/**
 * The approaches to an overpass. The bridge art ends at its legs, so on its own it looks like a bridge to nowhere:
 * on each side an earth bank (tinted with the ground colour) carries the crossing road, with its railing, down to
 * ground level. Both textures are drawn for the right side and mirrored on the left.
 */
export const OVERPASS_BRIDGE = 'road_bridge';
export const OVERPASS_BANK = 'overpass_bank';
export const OVERPASS_ROAD = 'overpass_road';
const W = 768;
const H = 160;
const BRIDGE_W = 512;
const PX_PER_METRE = 16;
export const OVERPASS_ART: Record<string, SceneryArt> = {
  [OVERPASS_BANK]: { w: W, h: H, pxPerMetre: PX_PER_METRE },
  [OVERPASS_ROAD]: { w: W, h: H, pxPerMetre: PX_PER_METRE },
};

export const isOverpass = (key: string): boolean => key === OVERPASS_BRIDGE || key === OVERPASS_BANK || key === OVERPASS_ROAD;

/** Distance from the road's centre to the middle of an approach, in metres (2 px overlap hides the joint). */
export const APPROACH_OFFSET_M = (BRIDGE_W / 2 + W / 2 - 2) / PX_PER_METRE;

/** Rows of the bridge art holding its railing and the pale edge of the deck; the bank starts below them. */
const RAIL_TOP = 26;
const DECK_EDGE = 50;
/** Art columns over which the approach stays level, and where it has sunk out of sight. */
const LEVEL = 150;
const END = W - 8;
/** Concrete wing wall beside the bridge's leg. */
const WING = 80;

/** How far (art rows) the crossing road has dropped at column x. */
export function approachDrop(x: number): number {
  const t = Math.min(1, Math.max(0, (x - LEVEL) / (END - LEVEL)));
  return Math.round(t * t * (3 - 2 * t) * (H - RAIL_TOP));
}

/** Builds the approach textures from the bridge art. Safe to call twice. */
export function createOverpassTextures(scene: Phaser.Scene): void {
  const tm = scene.textures;
  if (!tm.exists(OVERPASS_BRIDGE)) return;
  if (!tm.exists(OVERPASS_BANK)) {
    const tex = tm.createCanvas(OVERPASS_BANK, W, H)!;
    const ctx = tex.getContext();
    const grey = (v: number) => `rgb(${v},${v},${v})`;
    for (let x = 0; x < END; x++) {
      const top = approachDrop(x) + DECK_EDGE - 2;
      for (let y = top; y < H; y++) {
        // Lit along the crest, darker towards the foot, with scattered tufts and a ragged bottom edge.
        const noise = (Math.imul(x * 73856093 ^ y * 19349663, 2654435761) >>> 0) / 4294967296;
        const depth = (y - top) / (H - DECK_EDGE);
        let v = 232 - Math.floor(depth * 6 + noise * 0.8) * 17;
        if (y - top < 5) v = 250;
        if (noise > 0.93) v += 22;
        else if (noise < 0.07) v -= 30;
        if (y > H - 4 && noise < 0.3) continue;
        ctx.fillStyle = grey(Math.min(255, v));
        ctx.fillRect(x, y, 1, 1);
      }
    }
    tex.refresh();
  }
  if (!tm.exists(OVERPASS_ROAD)) {
    const tex = tm.createCanvas(OVERPASS_ROAD, W, H)!;
    const ctx = tex.getContext();
    ctx.imageSmoothingEnabled = false;
    const src = tm.get(OVERPASS_BRIDGE).getSourceImage() as CanvasImageSource;
    for (let x = 0; x < END; x++) {
      const drop = approachDrop(x);
      ctx.drawImage(src, x % BRIDGE_W, RAIL_TOP, 1, DECK_EDGE - RAIL_TOP, x, RAIL_TOP + drop, 1, DECK_EDGE - RAIL_TOP);
      // Shadow line under the road's edge.
      ctx.fillStyle = '#3c3e44';
      ctx.fillRect(x, DECK_EDGE + drop, 1, 2);
      // The leg's own concrete, stepping down the bank.
      if (x < WING) {
        const wallTop = DECK_EDGE + 2 + Math.round((x / WING) * (H - DECK_EDGE - 2));
        ctx.drawImage(src, BRIDGE_W - 30, 84, 1, 72, x, wallTop, 1, H - wallTop);
        ctx.fillStyle = '#c4c6c2';
        ctx.fillRect(x, wallTop, 1, 3);
      }
    }
    tex.refresh();
  }
}
