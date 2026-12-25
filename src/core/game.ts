import Phaser from 'phaser';
import { VIRTUAL_WIDTH, VIRTUAL_HEIGHT } from './config';
import { BootScene } from '../scenes/BootScene';
import { PreloadScene } from '../scenes/PreloadScene';
import { MainMenuScene } from '../scenes/MainMenuScene';
import { PlaceholderScene } from '../scenes/PlaceholderScene';
import { RoadTestScene } from '../scenes/RoadTestScene';
import { GarageScene } from '../scenes/GarageScene';
import { ArcadeMenuScene } from '../scenes/ArcadeMenuScene';
import { ResultsScene } from '../scenes/ResultsScene';
import { TrophyScene } from '../scenes/TrophyScene';
import { CareerScene } from '../scenes/CareerScene';
import { SettingsScene } from '../scenes/SettingsScene';
import { installSmoothText } from '../UI/smoothText';
import { SharpScaler } from './SharpScaler';
import { getSettings, onSettingsChange } from '../save/Settings';

/**
 * Creates the Phaser game at a fixed 960x540 virtual resolution.
 * Scale.FIT preserves the aspect ratio (letterboxing) on any screen;
 * pixelArt + CSS image-rendering:pixelated give nearest-neighbour scaling.
 */
export function createGame(parent: string): Phaser.Game {
  installSmoothText();
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    width: VIRTUAL_WIDTH,
    height: VIRTUAL_HEIGHT,
    backgroundColor: '#000000',
    pixelArt: true,
    antialias: false,
    roundPixels: true,
    input: { activePointers: 4, gamepad: true },
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
    scene: [BootScene, PreloadScene, MainMenuScene, PlaceholderScene, RoadTestScene, GarageScene, ArcadeMenuScene, ResultsScene, CareerScene, SettingsScene, TrophyScene],
  });
  // Even-pixel scaling at fractional screen scales (the "pixel scaling" setting turns it off).
  const host = document.getElementById(parent);
  let scaler: SharpScaler | undefined;
  if (host && game.canvas) {
    const sc = new SharpScaler(game, host);
    scaler = sc;
    const apply = () => sc.setEnabled(getSettings().pixelScaling === 'even');
    apply();
    onSettingsChange(apply);
    if (import.meta.env.DEV) (window as unknown as { __scaler: SharpScaler }).__scaler = sc;
  }
  // Phones: the browser toolbars grow and shrink, and a rotation reports its new size late (sometimes a second or
  // more, sometimes in steps), so the picture could stay the old size, cut off or squeezed. Size the host to the real
  // visible area ourselves, and after any change keep checking every frame until the size has held still.
  if (host) {
    let last = '';
    /** Fits the game to the visible area now; true if anything changed. */
    const fit = (): boolean => {
      const vv = window.visualViewport;
      const w = Math.floor(vv?.width ?? window.innerWidth);
      const h = Math.floor(vv?.height ?? window.innerHeight);
      const left = Math.round(vv?.offsetLeft ?? 0);
      const top = Math.round(vv?.offsetTop ?? 0);
      // A rotation can leave the page scrolled (iPhone); the game must sit where the visible area actually is.
      if (window.scrollX || window.scrollY) window.scrollTo(0, 0);
      const key = `${w}x${h}@${left},${top}`;
      // Also check what is actually on screen: the box or the picture can end up the wrong size even when the
      // visible area reads the same (a late, out-of-order resize on a phone).
      const hr = host.getBoundingClientRect();
      const cr = game.canvas?.getBoundingClientRect();
      const boxWrong = Math.abs(hr.width - w) > 1 || Math.abs(hr.height - h) > 1;
      const picWrong = !!cr && (Math.abs(cr.width / Math.max(1, cr.height) - VIRTUAL_WIDTH / VIRTUAL_HEIGHT) > 0.03 || cr.left < hr.left - 1 || cr.top < hr.top - 1 || cr.right > hr.right + 1 || cr.bottom > hr.bottom + 1 || (Math.abs(cr.width - hr.width) > 2 && Math.abs(cr.height - hr.height) > 2));
      if (key === last && !boxWrong && !picWrong) return false;
      last = key;
      host.style.width = `${w}px`;
      host.style.height = `${h}px`;
      host.style.left = `${left}px`;
      host.style.top = `${top}px`;
      game.scale.refresh();
      scaler?.layout();
      return true;
    };
    let settleUntil = 0;
    let watching = false;
    const watch = () => {
      fit();
      if (performance.now() < settleUntil) window.requestAnimationFrame(watch);
      else watching = false;
    };
    /** Something changed: re-fit now, then keep checking for 2.5 s (any late size change restarts the 2.5 s). */
    const refit = () => {
      settleUntil = performance.now() + 2500;
      if (fit()) settleUntil = performance.now() + 2500;
      if (!watching) {
        watching = true;
        window.requestAnimationFrame(watch);
      }
      // Timers too: requestAnimationFrame can pause while a phone is mid-rotation.
      for (const ms of [150, 500, 1000, 2000]) window.setTimeout(fit, ms);
    };
    window.addEventListener('resize', refit);
    window.addEventListener('orientationchange', refit);
    screen.orientation?.addEventListener?.('change', refit);
    window.visualViewport?.addEventListener('resize', refit);
    window.visualViewport?.addEventListener('scroll', refit);
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && refit());
    window.addEventListener('pageshow', refit);
    // A safety net for anything the events miss: a cheap check every 0.3 s.
    window.setInterval(fit, 300);
    refit();
  }
  // Dev-only handle for browser-based testing.
  if (import.meta.env.DEV) (window as unknown as { __game: Phaser.Game }).__game = game;
  return game;
}
