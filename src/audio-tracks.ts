// 1.15 soundtrack: three recorded instrumentals (garage, race, showroom/victory) played through the music bus, so the
// mute switch and the music volume apply. Each track has two decks that cross-fade at the loop point (no gap, no dip);
// scenes cross-fade into each other. Tracks are fetched once as blobs (iOS plays media from the offline cache that way)
// and every <audio> element is "blessed" on the player's first tap, so later scene changes can start sound on their own.
// If a track can't be loaded, the caller falls back to the synthesized score (audio-music.ts).
import { live } from './audio';
import type { MusicScene } from './audio-music';

export type TrackId = 'garage' | 'race' | 'show';
const IDS: TrackId[] = ['garage', 'race', 'show'];
/** Level of each track on the music bus (the race track sits under the engines). */
const LEVEL: Record<TrackId, number> = { garage: 0.62, race: 0.5, show: 0.6 };
/** Seconds of cross-fade at the loop point and between scenes. */
const LOOP_XF = 4;
const SCENE_XF = 1.4;
/** A short silent WAV for blessing <audio> elements inside the first tap. */
const SILENT = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';

/** Which track a scene plays (exported for tests). Results: the victory theme on a win, the garage theme on a loss. */
export function trackFor(scene: MusicScene, won = true): TrackId | null {
  if (scene === 'garage') return 'garage';
  if (scene === 'race') return 'race';
  if (scene === 'intro') return 'show';
  if (scene === 'results') return won ? 'show' : 'garage';
  return null;
}

interface Deck { el: HTMLAudioElement; node: MediaElementAudioSourceNode | null; g: GainNode | null }
interface Track { id: TrackId; decks: [Deck, Deck]; cur: 0 | 1; url: string | null; failed: boolean; loading: Promise<boolean> | null; bus: GainNode | null; tone: BiquadFilterNode | null; playing: boolean }

const base = () => (import.meta.env.BASE_URL ?? '/');
const tracks = new Map<TrackId, Track>();
let current: TrackId | null = null;
let intensity = 0.4;
let blessed = false;

function track(id: TrackId): Track {
  let t = tracks.get(id);
  if (!t) {
    const mk = (): Deck => { const el = new Audio(); el.preload = 'auto'; el.crossOrigin = 'anonymous'; return { el, node: null, g: null }; };
    t = { id, decks: [mk(), mk()], cur: 0, url: null, failed: false, loading: null, bus: null, tone: null, playing: false };
    tracks.set(id, t);
  }
  return t;
}

/** Bless every element inside the first user gesture (iOS only lets media start from a tap otherwise). */
function bless() {
  if (blessed || typeof document === 'undefined') return;
  blessed = true;
  for (const id of IDS) for (const d of track(id).decks) {
    if (d.el.src) continue;
    d.el.src = SILENT;
    const p = d.el.play();
    if (p) p.then(() => d.el.pause()).catch(() => {});
  }
  // start fetching the first scene's track straight away; the rest follow when idle
  void load('garage').then(() => { void load('race'); void load('show'); });
}
if (typeof document !== 'undefined') {
  for (const ev of ['touchend', 'click', 'keydown'] as const) document.addEventListener(ev, bless, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => {
    for (const t of tracks.values()) for (const d of t.decks) {
      if (document.hidden) { if (!d.el.paused) { d.el.dataset.resume = '1'; d.el.pause(); } }
      else if (d.el.dataset.resume) { delete d.el.dataset.resume; if (t.playing) void d.el.play().catch(() => {}); }
    }
  });
}

function load(id: TrackId): Promise<boolean> {
  const t = track(id);
  if (t.url) return Promise.resolve(true);
  if (t.failed) return Promise.resolve(false);
  if (!t.loading) {
    t.loading = fetch(`${base()}media/music/${id}.mp3`)
      .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.blob(); })
      .then((b) => { t.url = URL.createObjectURL(b); return true; })
      .catch(() => { t.failed = true; return false; });
  }
  return t.loading;
}

/** Wire a track's decks into the music bus (once a context exists). */
function wire(t: Track): boolean {
  const l = live();
  if (!l) return false;
  if (!t.bus) {
    t.bus = l.ctx.createGain(); t.bus.gain.value = 0;
    t.tone = l.ctx.createBiquadFilter(); t.tone.type = 'lowpass'; t.tone.frequency.value = 20000; t.tone.Q.value = 0.5;
    t.tone.connect(t.bus).connect(l.mix.music);
  }
  for (const d of t.decks) {
    if (d.node) continue;
    try {
      d.node = l.ctx.createMediaElementSource(d.el);
      d.g = l.ctx.createGain(); d.g.gain.value = 0;
      d.node.connect(d.g).connect(t.tone!);
    } catch { return false; }
  }
  return true;
}

function ramp(p: AudioParam, v: number, dur: number) {
  const c = live()?.ctx; if (!c) return;
  const now = c.currentTime;
  p.cancelScheduledValues(now);
  p.setValueAtTime(p.value, now);
  p.linearRampToValueAtTime(v, now + Math.max(0.02, dur));
}

function startDeck(t: Track, d: Deck, from: number, fade: number) {
  if (!t.url) return;
  if (d.el.src !== t.url) d.el.src = t.url;
  try { d.el.currentTime = from; } catch { /* metadata not ready: starts at 0 */ }
  void d.el.play().catch(() => {});
  if (d.g) { d.g.gain.value = 0; ramp(d.g.gain, 1, fade); }
}

function raceTone(t: Track) {
  if (!t.tone || t.id !== 'race') return;
  // the race track opens up with the race: muffled at the line, full width on the final push
  const f = 2600 * Math.pow(18000 / 2600, Math.min(1, Math.max(0, (intensity - 0.15) / 0.75)));
  t.tone.frequency.setTargetAtTime(f, live()!.ctx.currentTime, 0.4);
  if (t.bus) t.bus.gain.setTargetAtTime(LEVEL.race * (0.82 + 0.18 * intensity), live()!.ctx.currentTime, 0.4);
}

/** Loop watcher: cross-fade into the other deck a few seconds before the end. */
let watching = false;
function watch() {
  if (watching) return;
  watching = true;
  const tick = () => {
    for (const t of tracks.values()) {
      if (!t.playing) continue;
      const a = t.decks[t.cur];
      const dur = a.el.duration;
      if (Number.isFinite(dur) && dur > LOOP_XF * 3 && a.el.currentTime >= dur - LOOP_XF && !a.el.paused) {
        const b = t.decks[t.cur ? 0 : 1];
        t.cur = t.cur ? 0 : 1;
        startDeck(t, b, 0, LOOP_XF);
        if (a.g) ramp(a.g.gain, 0, LOOP_XF);
        const old = a;
        setTimeout(() => { if (t.decks[t.cur] !== old) old.el.pause(); }, LOOP_XF * 1000 + 200);
      }
    }
    setTimeout(tick, 250);
  };
  tick();
}

/** Garage resumes where it left off; the race and victory themes start from the top. */
const RESUME: Record<TrackId, boolean> = { garage: true, race: false, show: false };

/**
 * Play the scene's track (cross-fading from the current one). Returns false when the recorded soundtrack can't play
 * this scene (not loaded, failed, no context): the caller then uses the synthesized score.
 */
export function playTracks(scene: MusicScene, opts: { won?: boolean } = {}, onFail?: () => void): boolean {
  const id = trackFor(scene, opts.won ?? true);
  const l = live();
  if (!l) return false;
  if (!id) { stopTracks(); return true; }
  const t = track(id);
  if (t.failed) return false;
  if (!t.url) {
    // not fetched yet: fetch, then start if this is still the wanted scene; the synth covers the gap only on failure
    current = id;
    void load(id).then((ok) => {
      if (current !== id || t.playing) return;
      if (ok) startTrack(t, scene === 'results' || scene === 'intro');
      else { current = null; onFail?.(); }
    });
    return true;
  }
  const restart = scene === 'results' || scene === 'intro';
  if (current === id && t.playing && !restart) return true;
  startTrack(t, restart);
  return true;
}

function startTrack(t: Track, restart: boolean) {
  if (!wire(t)) return;
  watch();
  // fade the others out
  for (const o of tracks.values()) if (o !== t && o.playing) {
    o.playing = false;
    if (o.bus) ramp(o.bus.gain, 0, SCENE_XF);
    const decks = o.decks;
    setTimeout(() => { if (!o.playing) for (const d of decks) d.el.pause(); }, SCENE_XF * 1000 + 200);
  }
  current = t.id;
  const d = t.decks[t.cur];
  const resumeAt = RESUME[t.id] && !restart && d.el.src === t.url ? d.el.currentTime : 0;
  if (!t.playing || restart) {
    for (const o of t.decks) if (o !== d) { o.el.pause(); if (o.g) o.g.gain.value = 0; }
    startDeck(t, d, resumeAt, 0.05);
  }
  t.playing = true;
  if (t.bus) ramp(t.bus.gain, t.id === 'race' ? LEVEL.race * (0.82 + 0.18 * intensity) : LEVEL[t.id], SCENE_XF);
  raceTone(t);
}

export function stopTracks() {
  current = null;
  for (const t of tracks.values()) if (t.playing) {
    t.playing = false;
    if (t.bus) ramp(t.bus.gain, 0, 0.8);
    const decks = t.decks;
    setTimeout(() => { if (!t.playing) for (const d of decks) d.el.pause(); }, 1000);
  }
}

export function setTrackIntensity(x: number) {
  intensity = Math.max(0, Math.min(1, x));
  const t = tracks.get('race');
  if (t?.playing) raceTone(t);
}

/** True while a recorded track is the active music (dev probe and tests). */
export function tracksActive(): TrackId | null { return current && tracks.get(current)?.playing ? current : null; }
