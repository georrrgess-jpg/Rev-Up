// Master update audio contract (owned by the Audio workstream; other screens import only from here).
// Effects and engines are synthesized at runtime; the soundtrack streams from short chunks through Web Audio (no media
// elements, so iOS never shows Rev Up in Now Playing). Sound starts only after a user gesture
// (unlockAudio in app.ts); calls made before that are remembered (the music scene) or ignored (one-shots).
import type { CarId } from './data/tables';
import { onContextReplaced, busVolumes, isMuted, live, newEngine, noise, onAudioReady, setBusVolumes, setMuted, tone, unlockAudio } from './audio';
import { runScript, showcaseRev, type EngineVoice, type PartLike, type PartQuality } from './audio-engine';
import { MusicPlayer, type MusicScene } from './audio-music';
import { resetTracks, playTracks, setTrackIntensity, stopTracks, trackStats, tracksActive } from './audio-tracks';

export type { MusicScene } from './audio-music';

let player: MusicPlayer | null = null;
let pending: { scene: MusicScene; won?: boolean } | null = null;
let intensity = 0.4;
let lastScene: MusicScene = 'off';
const sceneLog: string[] = [];

function ensurePlayer(): MusicPlayer | null {
  if (player) return player;
  const l = live();
  if (!l) return null;
  player = new MusicPlayer(l.ctx, l.mix.music, l.noise);
  // lookahead scheduler: ~50 ms ticks, 0.3 s ahead (a hidden tab's context is suspended, so nothing piles up)
  window.setInterval(() => {
    const p = player;
    const c = live()?.ctx;
    if (!p || !c || c.state !== 'running') return;
    p.enabled = !isMuted();
    p.scheduleUntil(c.currentTime + 0.3);
  }, 50);
  return player;
}

// 1.16.1 iOS recovery rebuilt the context: restart the current scene on the new one (the old player's nodes are gone)
onContextReplaced(() => {
  resetTracks();
  player = null;
  const scene = lastScene;
  if (scene !== 'off') { lastScene = 'off'; music.play(scene); }
});

onAudioReady(() => {
  if (!pending) return;
  const { scene, won } = pending;
  pending = null;
  music.play(scene, { won });
});

/** Original soundtrack: one hook shared by every arrangement; scenes cross-fade on the same tempo grid. */
export const music = {
  /** Switch arrangement (cross-fades; calling with the current scene is a no-op). `won` picks the results sting. */
  play(scene: MusicScene, opts: { won?: boolean } = {}) {
    if (import.meta.env.DEV) sceneLog.push(scene);
    if (!live()) { pending = { scene, won: opts.won }; return; }
    // the recorded soundtrack first; the synthesized score only if a track can't play
    const synth = () => { const p = ensurePlayer(); if (p) { p.setIntensity(intensity); p.play(scene, undefined, opts); } };
    lastScene = scene;
    if (playTracks(scene, opts, synth)) { if (player && player.scene !== 'off') player.play('off'); return; }
    synth();
  },
  /** Race layer intensity 0..1 (e.g. from position / final lap / nitro). */
  setIntensity(x: number) {
    if (!Number.isFinite(x)) return;
    intensity = Math.max(0, Math.min(1, x));
    player?.setIntensity(intensity);
    setTrackIntensity(intensity);
  },
  stop() { pending = null; lastScene = 'off'; player?.stop(); stopTracks(); },
  /** The current scene ('off' before sound is unlocked). */
  get scene(): MusicScene { return tracksActive() || (player && player.scene !== 'off') ? lastScene : pending?.scene ?? 'off'; },
};

/** 0..1 bus volumes, persisted by the caller in settings (musicVol / sfxVol). */
export function setMusicVolume(v: number) { setBusVolumes(v, undefined); }
export function setSfxVolume(v: number) { setBusVolumes(undefined, v); }
export const getVolumes = busVolumes;

/** Apply saved settings at start-up (mute, music and effects volume). */
export function applyAudioSettings(s: { muted: boolean; musicVol?: number; sfxVol?: number }) {
  setBusVolumes(s.musicVol ?? 0.7, s.sfxVol ?? 1);
  setMuted(s.muted);
}

let preview: EngineVoice | null = null;

/**
 * Mechanic Shop: a short rev of this car with an engine of the given tier/quality (upgraded engines sound different:
 * more harmonics, a lumpier cam, a higher rev ceiling, crackle; a fitted turbo whistles, hisses and blows off; a race
 * gearbox whines and snaps through its shift; Tune-up stages open the exhaust and intake). Tier 0 = stock. The rev
 * pulls through one upshift so the shift is heard too. Returns the rev's length in seconds.
 */
export function previewEngine(car: CarId, engineTier: number, opts: { seconds?: number; quality?: PartQuality; turboTier?: number; turboQuality?: PartQuality; transTier?: number; transQuality?: PartQuality; tune?: number } = {}): number {
  unlockAudio(); // called from a tap: this is a user gesture
  stopPreview();
  const engine: PartLike | null = engineTier > 0 ? { t: engineTier, q: opts.quality ?? 'std' } : null;
  const turbo: PartLike | null = opts.turboTier && opts.turboTier > 0 ? { t: opts.turboTier, q: opts.turboQuality ?? 'std' } : null;
  const trans: PartLike | null = opts.transTier && opts.transTier > 0 ? { t: opts.transTier, q: opts.transQuality ?? 'std' } : null;
  const v = newEngine(car, engine, turbo, { tune: opts.tune ?? 0, trans });
  if (!v) return 0;
  const seconds = Math.max(1.2, Math.min(6, opts.seconds ?? 2.6));
  const t = v.c.currentTime + 0.03;
  v.start(t);
  const end = runScript(v, t, showcaseRev(seconds));
  v.stop(end, 0.3);
  preview = v;
  return seconds;
}

/** The preview rev with everything fitted to this car now (its engine, turbo and gearbox, and its Tune-up stage):
 *  e.g. right after a Tune-up is bought. */
export function previewFitted(s: { installed?: Partial<Record<string, Partial<Record<string, PartLike | undefined>>>>; tune?: Partial<Record<string, number>> }, car: CarId, seconds?: number): number {
  const fit = s.installed?.[car] ?? {};
  return previewEngine(car, fit.engine?.t ?? 0, {
    seconds, quality: fit.engine?.q, turboTier: fit.turbo?.t ?? 0, turboQuality: fit.turbo?.q,
    transTier: fit.transmission?.t ?? 0, transQuality: fit.transmission?.q, tune: s.tune?.[car] ?? 0,
  });
}
export function stopPreview() { preview?.stop(undefined, 0.12); preview = null; }

/** Title intro: key, starter, catch, a short blip of revs, then settle and switch off (~3.4 s). */
export function ignitionCue(car: CarId, engine?: PartLike | null) {
  unlockAudio(); // the title's tap is the gesture
  const v = newEngine(car, engine);
  if (!v) return;
  // key click and the starter cranking (each crank a chug: a low pulse and a whirr)
  tone(2400, 0.02, 'square', 0.05); noise(0.03, 0.12, 0.01, 3000, 'highpass');
  for (let k = 0; k < 6; k++) { noise(0.07, 0.16, 0.18 + k * 0.095, 380, 'lowpass'); tone(85, 0.07, 'sawtooth', 0.05, 0.18 + k * 0.095, 70); }
  tone(320, 0.6, 'square', 0.015, 0.16, 360);
  const t = v.c.currentTime + 0.78; // the catch
  v.start(t);
  const end = runScript(v, t, [[0, 0.32, 1], [0.12, 0.38, 0.6], [0.5, 0.05, 0.1], [1.0, 0.0, 0.1], [1.1, 0.48, 1], [1.28, 0.2, 0], [1.6, 0.02, 0.1], [2.5, 0, 0.1]]);
  v.stop(end, 0.4);
}

/** A tone that swells in and dies away (a rising whine, a passing whoosh), on the effects bus. */
function swell(freq: number, slideTo: number, dur: number, peak: number, type: OscillatorType, when = 0, peakAt = 0.7) {
  const l = live();
  if (!l) return;
  const t = l.ctx.currentTime + when;
  const o = l.ctx.createOscillator(), g = l.ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + dur * peakAt);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(l.mix.sfx);
  o.start(t); o.stop(t + dur + 0.02);
}

/**
 * Title intro sound design, cued by its shots: the electric whine of the cold open, the pass (whoosh and a falling
 * Doppler pitch), the braking spray and the title's impact. Plays only while sound is already running (a replay from
 * Settings); a first launch stays silent until the tap on Play. Never unlocks or waits for audio.
 */
export function introCue(kind: 'whine' | 'pass' | 'brake' | 'slam') {
  const l = live();
  if (!l || l.ctx.state !== 'running' || isMuted()) return;
  if (kind === 'whine') {
    swell(120, 520, 2.0, 0.035, 'sawtooth', 0, 0.9);
    swell(240, 1040, 2.0, 0.05, 'sine', 0, 0.9);
    noise(2.0, 0.05, 0, 500, 'lowpass');
    tone(2600, 0.3, 'sine', 0.025, 0.42); // the light blade catches
  } else if (kind === 'pass') {
    swell(700, 1500, 0.85, 0.05, 'sawtooth', 0, 0.95);
    swell(1500, 480, 0.7, 0.06, 'sawtooth', 0.85, 0.08); // Doppler: the pitch falls as it passes the camera
    noise(0.45, 0.3, 0.7, 1400, 'bandpass');
    noise(0.8, 0.22, 0.85, 450, 'bandpass');
    const v = newEngine('tempest');
    if (v) { const t = v.c.currentTime + 0.02; v.start(t); const end = runScript(v, t, [[0, 0.55, 1], [0.8, 0.97, 1], [0.95, 0.6, 0.2], [1.5, 0.25, 0]]); v.stop(end, 0.3); }
  } else if (kind === 'brake') {
    noise(0.9, 0.25, 0, 3200, 'highpass'); // the spray off the wet road
    swell(1300, 380, 0.85, 0.04, 'sawtooth', 0, 0.1);
    tone(95, 0.3, 'sine', 0.12, 0.8);
  } else {
    tone(72, 1.0, 'sine', 0.4, 0, 30); // the title lands: a deep hit, a crack and a shimmer
    noise(0.5, 0.32, 0, 320, 'lowpass');
    noise(0.12, 0.18, 0, 4000, 'highpass');
    tone(2200, 0.8, 'triangle', 0.03, 0.03, 1700);
  }
}

/**
 * 1.18 Mastery Tiers rank-up: the spotlight's clunk, then (at `land` s) the medal's metallic hit — a deep thump, a
 * ringing strike in the tier's own pitch — and a short warm brass-and-bell arpeggio that grows a note per tier
 * (Legend adds a shimmer). About 1.8 s; quiet enough to sit over the music.
 */
export function masteryFanfare(tier: 'bronze' | 'silver' | 'gold' | 'platinum' | 'legend', land = 0.95) {
  const l = live();
  if (!l || isMuted()) return;
  const r = ['bronze', 'silver', 'gold', 'platinum', 'legend'].indexOf(tier);
  noise(0.05, 0.2, 0.25, 900, 'lowpass'); tone(120, 0.08, 'square', 0.05, 0.25, 70); // the spotlight snaps on
  tone(68, 0.75, 'sine', 0.34, land, 36); noise(0.16, 0.22, land, 520, 'lowpass'); // the medal lands
  const strike = [523, 880, 740, 1046, 659][r];
  for (const [p, v] of [[1, 0.09], [2.76, 0.04], [5.4, 0.018]] as const) tone(strike * p, 1.3 / p, 'sine', v, land, strike * p * 0.995);
  const notes = [392, 523, 659, 784, 1046, 1318, 1568];
  for (let i = 0; i < 3 + r; i++) {
    const t = land + 0.12 + i * 0.085;
    tone(notes[i], 0.55, 'triangle', 0.06, t); tone(notes[i] / 2, 0.6, 'sine', 0.05, t); tone(notes[i] * 2, 0.35, 'sine', 0.015, t);
  }
  if (r === 4) { tone(2093, 1.2, 'sine', 0.025, land + 0.6, 2637); tone(3136, 1.0, 'sine', 0.012, land + 0.75, 3520); }
}

// dev-only probe for the browser checks (stripped from production builds)
if (import.meta.env.DEV && typeof window !== 'undefined') {
  void import('./audio').then((A) => {
    (window as unknown as { __revAudio?: unknown }).__revAudio = () => {
      const l = A.live();
      return { ctx: l ? l.ctx.state : 'none', scene: music.scene, engines: A.liveEngineCount(), vols: A.busVolumes(), muted: A.isMuted(), musicNotes: player?.liveSources ?? 0, track: tracksActive(), stream: trackStats(), log: sceneLog.slice(-6), pscene: player?.scene };
    };
  });
}
