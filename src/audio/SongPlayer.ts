/**
 * Plays the player-made song files (public/assets/audio/music, listed in songs.json).
 *
 * Each name ("menu", "pursuit", "desert"...) has one or more files. When a name starts:
 *   - one of its files is picked at random (not the one heard last time, when there is a choice),
 *   - it starts at a random spot in the song (never right at the end) and fades in,
 *   - near the end of a song it crossfades into the next one from the top, so there is never silence.
 * Switching names (road song -> police chase -> road song) crossfades, and a song you come back to within a minute
 * picks up where it left off instead of jumping somewhere new.
 *
 * Songs are streamed with <audio> elements (fed into the music volume bus), so a 4-minute song is not held in memory.
 */

const FADE_IN = 2.5;
const FADE_OUT = 1.5;
/** Seconds before a song ends that the next one starts fading in. */
const CROSSFADE = 4;
/** Where a song may start, as a share of its length. */
export const START_FROM = 0.08;
export const START_TO = 0.6;
/** Come back to a name within this many seconds and it carries on where it was. */
const RESUME_WITHIN = 60;
/** Song files are full mixes: a little under full level. */
const LEVEL = 0.75;

export type SongList = Record<string, string[]>;

/** Reads songs.json: each name maps to a file or a list of files. */
export function parseSongList(raw: unknown): SongList {
  const out: SongList = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [name, v] of Object.entries(raw as Record<string, unknown>)) {
    const files = (Array.isArray(v) ? v : [v]).filter((f): f is string => typeof f === 'string' && f.length > 0);
    if (files.length) out[name] = files;
  }
  return out;
}

/** A random start point for a song of this length (seconds). */
export function randomStart(duration: number, rand: () => number = Math.random): number {
  if (!isFinite(duration) || duration < CROSSFADE * 4) return 0;
  return duration * (START_FROM + (START_TO - START_FROM) * rand());
}

/** Picks a file for a name, avoiding the one played last when there is another. */
export function pickFile(files: string[], last: string | undefined, rand: () => number = Math.random): string {
  const pool = files.length > 1 ? files.filter((f) => f !== last) : files;
  return pool[Math.floor(rand() * pool.length)];
}

interface Voice {
  name: string;
  file: string;
  el: HTMLAudioElement;
  gain: GainNode;
  node: MediaElementAudioSourceNode;
  /** The next song has already been started over this one. */
  handedOff: boolean;
}

/** "MountainPass1.mp3" -> "MOUNTAIN PASS 1" (for the radio display). */
export function songTitle(file: string): string {
  return file
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Za-z])(\d)/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
}

/** Every song once, in a shuffled order (the radio's playlist). */
export function shuffledAll(list: SongList, rand: () => number = Math.random): string[] {
  const all = [...new Set(Object.values(list).flat())];
  for (let i = all.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [all[i], all[j]] = [all[j], all[i]];
  }
  return all;
}

/** The radio: a name that plays every song, one after another. */
export const RADIO = 'radio';

export class SongPlayer {
  private list: SongList = {};
  private radio: string[] = [];
  private current: Voice | null = null;
  private lastFile: Record<string, string> = {};
  private paused: Record<string, { file: string; time: number; at: number }> = {};

  constructor(private ctx: AudioContext, private dest: AudioNode, private base = 'assets/audio/music/') {}

  setList(list: SongList): void {
    this.list = list;
    this.radio = shuffledAll(list);
  }

  has(name: string): boolean {
    return name === RADIO ? this.radio.length > 0 : (this.list[name]?.length ?? 0) > 0;
  }

  private files(name: string): string[] {
    return name === RADIO ? this.radio : (this.list[name] ?? []);
  }

  /** The next file for a name: the radio goes down its playlist, everything else picks at random. */
  private nextFile(name: string, last: string | undefined): string {
    if (name !== RADIO) return pickFile(this.files(name), last);
    const i = last ? this.radio.indexOf(last) : -1;
    return i < 0 ? this.radio[Math.floor(Math.random() * this.radio.length)] : this.radio[(i + 1) % this.radio.length];
  }

  /** The song playing now, as a title (or null). */
  get title(): string | null {
    return this.current ? songTitle(this.current.file) : null;
  }

  /** Skips to the next song (quick crossfade, from the top). */
  skip(): void {
    const c = this.current;
    if (!c) return;
    c.handedOff = true;
    this.fadeOut(c, 0.8);
    this.current = null;
    this.start(c.name, this.nextFile(c.name, c.file), 0);
  }

  get playing(): string | null {
    return this.current?.name ?? null;
  }

  /** Starts the songs for a name (crossfading from whatever was playing), or fades out with null. */
  play(name: string | null): void {
    if (name === (this.current?.name ?? null)) return;
    if (this.current) {
      const c = this.current;
      this.paused[c.name] = { file: c.file, time: c.el.currentTime, at: this.ctx.currentTime };
      this.fadeOut(c);
      this.current = null;
    }
    if (!name || !this.has(name)) return;
    const back = this.paused[name];
    if (back && this.ctx.currentTime - back.at < RESUME_WITHIN && this.files(name).includes(back.file)) this.start(name, back.file, back.time);
    else this.start(name, this.nextFile(name, this.lastFile[name]), 'random');
  }

  /** Pause/resume all song playback (page hidden, game paused). */
  setPaused(p: boolean): void {
    const el = this.current?.el;
    if (!el) return;
    if (p) el.pause();
    else void el.play().catch(() => undefined);
  }

  private start(name: string, file: string, from: number | 'random'): void {
    const el = new Audio();
    el.preload = 'auto';
    el.src = this.base + encodeURIComponent(file);
    const node = this.ctx.createMediaElementSource(el);
    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    node.connect(gain).connect(this.dest);
    const v: Voice = { name, file, el, gain, node, handedOff: false };
    this.current = v;
    this.lastFile[name] = file;
    delete this.paused[name];
    el.addEventListener('loadedmetadata', () => {
      el.currentTime = from === 'random' ? randomStart(el.duration) : Math.min(from, Math.max(0, el.duration - CROSSFADE * 2));
      if (this.current !== v) return;
      void el.play().then(() => {
        const t = this.ctx.currentTime;
        gain.gain.cancelScheduledValues(t);
        gain.gain.setValueAtTime(0, t);
        gain.gain.linearRampToValueAtTime(LEVEL, t + FADE_IN);
      }).catch(() => undefined);
    }, { once: true });
    // Near the end: start the next song from the top and let this one fade away under it.
    el.addEventListener('timeupdate', () => {
      if (v.handedOff || this.current !== v || !isFinite(el.duration)) return;
      if (el.duration - el.currentTime <= CROSSFADE) {
        v.handedOff = true;
        this.fadeOut(v, CROSSFADE);
        this.current = null;
        this.start(name, this.nextFile(name, file), 0);
      }
    });
    el.addEventListener('error', () => {
      // A missing or unreadable file: drop it and try another (or go quiet).
      for (const k of Object.keys(this.list)) this.list[k] = this.list[k].filter((f) => f !== file);
      this.radio = this.radio.filter((f) => f !== file);
      this.fadeOut(v, 0.05);
      if (this.current === v) {
        this.current = null;
        if (this.has(name)) this.start(name, this.nextFile(name, undefined), 'random');
        else this.onMissing?.(name);
      }
    }, { once: true });
  }

  /** Called when a name turns out to have no playable files (so the built-in tune can take over). */
  onMissing?: (name: string) => void;

  private fadeOut(v: Voice, seconds = FADE_OUT): void {
    const t = this.ctx.currentTime;
    v.gain.gain.cancelScheduledValues(t);
    v.gain.gain.setValueAtTime(v.gain.gain.value, t);
    v.gain.gain.linearRampToValueAtTime(0, t + seconds);
    setTimeout(() => {
      v.el.pause();
      v.el.removeAttribute('src');
      v.el.load();
      v.node.disconnect();
      v.gain.disconnect();
    }, (seconds + 0.3) * 1000);
  }
}
