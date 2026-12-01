import { EngineVoice, resolveEngine, runScript, showcaseRev, type PartLike, type VoiceExtras } from './audio-engine';
import { soundPill } from './audio-pill';
// Synthesized sound (no audio files to download). The AudioContext is created lazily on the first user gesture so
// the initial load stays focused on the first merge.
//
// Mix:  effects bus ─┐
//       engine bus (ducked under timing cues, notched at the cue pitch) → effects bus
//       music bus ───┴→ master (mute) → limiter (compressor) → speakers
// The context suspends while the page is hidden and resumes when it returns (unless a paused race holds it).
//
// 1.16 Night Shift (iPhone): nothing in Rev Up uses a media element, so iOS never lists it in Now Playing; the
// audio session is "ambient" (mixes with the player's own music, follows the Ring/Silent switch) and any Media
// Session metadata or handlers are cleared. Every tap (pointerdown, pointerup, touchend, click, keys) tries to start
// or resume sound, because iOS only grants audio to some of those events. If the context is suspended or
// interrupted while the game expects sound (a call, Siri, a return from the background), a "Tap to resume sound"
// pill appears until sound runs again.

/** A built mix: used live, and by tests rendering offline. */
export interface Mixer {
  master: GainNode;
  limiter: DynamicsCompressorNode;
  sfx: GainNode;
  music: GainNode;
  engine: GainNode;
  /** Dip the engine (and a little of the music) so a timing cue cuts through. */
  duck(t: number, depth?: number, hold?: number): void;
}

/** Bus gain at 100 % (the sliders scale these). */
export const LEVELS = { sfx: 0.6, music: 0.42 };
/** Perceptual slider law: 0..1 → gain. */
export const volCurve = (v: number) => (v <= 0 ? 0 : Math.min(1, v) ** 1.7);

export function buildMixer(c: BaseAudioContext, dest: AudioNode = c.destination): Mixer {
  const master = c.createGain();
  const limiter = c.createDynamicsCompressor();
  limiter.threshold.value = -10;
  limiter.knee.value = 6;
  limiter.ratio.value = 12;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.15;
  const post = c.createGain();
  post.gain.value = 0.92;
  master.connect(limiter).connect(post).connect(dest);
  const sfx = c.createGain(); sfx.gain.value = LEVELS.sfx; sfx.connect(master);
  const music = c.createGain(); music.gain.value = LEVELS.music * volCurve(0.7);
  const duckMusic = c.createGain(); // music → duck → master (music.gain stays the user's volume)
  music.connect(duckMusic).connect(master);
  const engine = c.createGain();
  // leave a hole where the shift light / boost-zone beeps sit (988–1320 Hz)
  const notch = c.createBiquadFilter(); notch.type = 'peaking'; notch.frequency.value = 1150; notch.Q.value = 1.0; notch.gain.value = -10;
  // and no sub-bass a phone speaker cannot play (it would only make the limiter pump)
  const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 75; hp.Q.value = 0.7;
  engine.connect(hp).connect(notch).connect(sfx);
  const duck = (t: number, depth = 0.45, hold = 0.16) => {
    for (const [g, d] of [[engine.gain, depth], [duckMusic.gain, 0.7]] as const) {
      g.cancelScheduledValues(t);
      g.setTargetAtTime(d, t, 0.008);
      g.setTargetAtTime(1, t + hold, 0.07);
    }
  };
  return { master, limiter, sfx, music, engine, duck };
}

export function makeNoise(c: BaseAudioContext, seconds = 1): AudioBuffer {
  const b = c.createBuffer(1, Math.floor(c.sampleRate * seconds), c.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

let ctx: AudioContext | null = null;
let mix: Mixer | null = null;
let muted = false;
let musicVol = 0.7;
let sfxVol = 1;
let noiseBuf: AudioBuffer | null = null;
/** A paused race holds the context suspended; returning to the page must not resume it. */
let held = false;
const readyHooks: (() => void)[] = [];
const voices = new Set<EngineVoice>();

/** Live context and buses once sound is unlocked (null before the first gesture). */
export function live(): { ctx: AudioContext; mix: Mixer; noise: AudioBuffer } | null {
  return ctx && mix && noiseBuf ? { ctx, mix, noise: noiseBuf } : null;
}
/** Tests and offline renders: route every sound (one-shots, engines, nitro) into this context and mix. */
export function bindContextForTest(c: BaseAudioContext, m: Mixer, n: AudioBuffer) { ctx = c as AudioContext; mix = m; noiseBuf = n; muted = false; }
/** Run fn once the context exists (immediately if it already does). */
export function onAudioReady(fn: () => void) { if (ctx) fn(); else readyHooks.push(fn); }
export const isMuted = () => muted;

function applyBusGains() {
  if (!ctx || !mix) return;
  const t = ctx.currentTime;
  mix.master.gain.setTargetAtTime(muted ? 0 : 1, t, 0.02);
  mix.sfx.gain.setTargetAtTime(LEVELS.sfx * volCurve(sfxVol), t, 0.03);
  mix.music.gain.setTargetAtTime(LEVELS.music * volCurve(musicVol), t, 0.05);
}

export function setMuted(m: boolean) { muted = m; applyBusGains(); if (m) soundPill(false); else if (ctx) checkStuck(); }
export function setBusVolumes(music?: number, effects?: number) {
  if (music !== undefined && Number.isFinite(music)) musicVol = Math.max(0, Math.min(1, music));
  if (effects !== undefined && Number.isFinite(effects)) sfxVol = Math.max(0, Math.min(1, effects));
  applyBusGains();
}
export const busVolumes = () => ({ music: musicVol, effects: sfxVol });

/** Sound is expected now: unlocked, not muted, not held by a paused race, page visible. */
const wantsSound = () => !!ctx && !muted && !held && typeof document !== 'undefined' && !document.hidden;

/** Clear any Now Playing metadata, state and handlers (Rev Up sets none; this also drops anything stale). */
export function clearMediaSession() {
  const ms = typeof navigator !== 'undefined' ? (navigator as Navigator & { mediaSession?: MediaSession }).mediaSession : undefined;
  if (!ms) return;
  try { ms.metadata = null; } catch { /* unsupported */ }
  try { ms.playbackState = 'none'; } catch { /* unsupported */ }
  for (const a of ['play', 'pause', 'stop', 'seekbackward', 'seekforward', 'seekto', 'previoustrack', 'nexttrack'] as MediaSessionAction[]) {
    try { ms.setActionHandler(a, null); } catch { /* unsupported action */ }
  }
}

/** 1.16.1 Playback audio session where supported (Safari 16.4+): the game is heard with the Ring/Silent switch on
 *  silent, like a media app (an 'ambient' session muted everything on silent, which read as "no sound"). Only Web
 *  Audio plays (no media element), so iOS has nothing to put in Now Playing; the session is cleared when hidden. */
function playbackSession() {
  const s = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  try { if (s && s.type !== 'playback') s.type = 'playback'; } catch { /* read-only on some builds */ }
}

/** iOS only opens audio after a sound starts inside a tap: a one-sample silent buffer does it. */
function unlockTone() {
  if (!ctx) return;
  try {
    const b = ctx.createBuffer(1, 1, ctx.sampleRate);
    const src = ctx.createBufferSource();
    src.buffer = b; src.connect(ctx.destination); src.start(0);
  } catch { /* closed */ }
}

const replacedHooks: (() => void)[] = [];
/** Run fn whenever the context is rebuilt (music restarts its scene on the new one; a race recreates its engine). */
export function onContextReplaced(fn: () => void) { replacedHooks.push(fn); }

// ---------------------------------------------------------------- 1.30 recovery (iPhone)
// One tap = at most one recovery step. A suspended or interrupted context is resumed inside the tap (iOS allows that
// once the interruption is over); the context is rebuilt only when that has already failed from an earlier tap, when
// it is closed, or when it is a "zombie" (reports running but its clock has stopped, which is how a dead iOS audio
// session shows up). A rebuild creates the new context before letting go of the old one, so a refused constructor
// never leaves the game with no sound at all, and rebuilds are rate-limited (iOS allows only a few live contexts).
let resumeFails = 0;
let lastRebuildAt = -1e9;
let zombie = false;
let clockSeen = { t: -1, at: 0 };

let pillTimer: ReturnType<typeof setTimeout> | null = null;
/** Re-check soon whether sound is stuck (suspended / interrupted / frozen while expected): show or hide the pill. */
function checkStuck(delay = 700) {
  if (pillTimer) clearTimeout(pillTimer);
  pillTimer = setTimeout(() => {
    pillTimer = null;
    const stuck = wantsSound() && (ctx!.state !== 'running' || zombie);
    soundPill(stuck, pillTap);
  }, delay);
}

/** The pill's tap: resume first; rebuild when a resume has already failed, the context is dead, or iOS refuses again. */
function pillTap() { tryResume(true); }

/** Ask the context to resume inside a tap, counting a resume that never lands as a failure. */
function resumeNow() {
  const c = ctx!;
  unlockTone();
  try {
    void c.resume().then(() => { if (c.state === 'running') { resumeFails = 0; zombie = false; } checkStuck(60); }, () => { resumeFails++; checkStuck(60); });
  } catch { resumeFails++; }
  // a resume iOS ignores never settles: count it after a moment, so the next tap rebuilds
  setTimeout(() => { if (ctx === c && c.state !== 'running' && wantsSound()) { resumeFails++; checkStuck(0); } }, 900);
}

/**
 * Called inside taps. `force` (the pill) may rebuild at once when a resume is not enough.
 */
function tryResume(force = false) {
  if (!ctx) return;
  if (!wantsSound()) { checkStuck(); return; }
  const state = ctx.state as string;
  if (state === 'running' && !zombie) { checkStuck(); return; }
  const dead = state === 'closed' || zombie;
  const tried = resumeFails >= 1;
  const now = performance.now();
  if ((dead || tried || force) && now - lastRebuildAt > 1500) {
    if (replaceContext()) { checkStuck(); return; }
  }
  if (state !== 'closed') resumeNow();
  checkStuck();
}

/** Build a fresh context (inside a tap) and hand it to everything that plays sound. False if the browser refused. */
function replaceContext(): boolean {
  const old = ctx, oldMix = mix, oldNoise = noiseBuf;
  lastRebuildAt = performance.now();
  if (!createContext()) { ctx = old; mix = oldMix; noiseBuf = oldNoise; return false; }
  for (const v of voices) { try { v.stop(undefined, 0.01); } catch { /* old context */ } }
  voices.clear();
  try { void old?.close?.().catch(() => undefined); } catch { /* already closed */ }
  resumeFails = 0; zombie = false; clockSeen = { t: -1, at: 0 };
  for (const fn of replacedHooks) { try { fn(); } catch { /* never blocks sound */ } }
  return true;
}

let lifecycleBound = false;
function createContext(): boolean {
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AC) return false;
  playbackSession();
  let c: AudioContext;
  try {
    c = new AC({ latencyHint: 'interactive' });
  } catch {
    try { c = new AC(); } catch { return false; }
  }
  ctx = c;
  mix = buildMixer(c);
  noiseBuf = makeNoise(c);
  applyBusGains();
  clearMediaSession();
  unlockTone();
  if (c.state !== 'running') void c.resume().catch(() => undefined);
  c.addEventListener?.('statechange', () => {
    if (ctx !== c) return;
    // iOS ends an interruption (a call, Siri, an alarm) by leaving the context suspended: try once without a tap
    if (c.state !== 'running' && c.state !== 'closed' && wantsSound()) void c.resume().catch(() => undefined);
    checkStuck(c.state === 'running' ? 0 : 700);
  });
  return true;
}

export function unlockAudio() {
  if (ctx) { tryResume(); return; }
  if (!createContext()) return;
  if (lifecycleBound) return;
  lifecycleBound = true;
  const back = () => {
    if (ctx && !held && !document.hidden && ctx.state !== 'running') void ctx.resume().catch(() => undefined);
    clockSeen = { t: -1, at: 0 };
    checkStuck();
  };
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) { soundPill(false); clearMediaSession(); void ctx.suspend().catch(() => undefined); }
    else back();
  });
  window.addEventListener('pagehide', () => { stopAllEngines(); clearMediaSession(); void ctx?.suspend().catch(() => undefined); });
  window.addEventListener('pageshow', back);
  window.addEventListener('focus', back);
  setInterval(() => {
    if (!ctx || ctx.state !== 'running') { clockSeen = { t: -1, at: 0 }; return; }
    // zombie: running, but the clock has not moved for over a second while the page is visible
    const now = performance.now();
    if (!document.hidden && !held) {
      if (clockSeen.t === ctx.currentTime && clockSeen.at && now - clockSeen.at > 1200) { if (!zombie) { zombie = true; checkStuck(0); } }
      else if (clockSeen.t !== ctx.currentTime) { clockSeen = { t: ctx.currentTime, at: now }; if (zombie) { zombie = false; checkStuck(0); } }
    }
    // watchdog: an engine nobody drives any more (a screen that crashed or forgot to stop it) fades out
    for (const v of voices) {
      if (v.watched && !v.stopped && ctx.currentTime - v.lastSet > 1.5) v.stop(ctx.currentTime, 0.4);
      if (v.stopped && v.liveSources === 0) voices.delete(v);
    }
  }, 500);
  // 1.32 the music scene starts just after the tap (the context itself must be made inside it, iOS)
  const hooks = readyHooks.splice(0);
  setTimeout(() => { for (const fn of hooks) { try { fn(); } catch { /* a hook failing never blocks sound */ } } }, 0);
  checkStuck(1200);
}

// iOS grants audio on touchend / click (and pointerup on some versions), not on pointerdown. Which of a tap's events
// carries the grant differs by version, so each of them tries (a resume is harmless to repeat; a rebuild is
// rate-limited above). The first tap creates the context, later ones resume it.
if (typeof document !== 'undefined') {
  const gesture = () => {
    if (ctx) tryResume(); else unlockAudio();
  };
  for (const ev of ['pointerup', 'touchend', 'click', 'keydown'] as const) document.addEventListener(ev, gesture, { capture: true, passive: true });
}

/** Pause (a paused race): everything stops where it is until resumeAudio(). */
export function suspendAudio() { held = true; soundPill(false); if (ctx && ctx.state === 'running') void ctx.suspend().catch(() => undefined); }
export function resumeAudio() { held = false; if (ctx && ctx.state !== 'running' && !document.hidden) void ctx.resume().catch(() => undefined); if (ctx) checkStuck(); }

/** A new engine voice on the engine bus (null when sound is locked or muted). `extras`: Tune-up stage, gearbox. */
export function newEngine(car: string, engine?: PartLike | null, turbo?: PartLike | null, extras?: VoiceExtras): EngineVoice | null {
  if (!ctx || !mix || !noiseBuf || muted) return null;
  const v = new EngineVoice(ctx, mix.engine, noiseBuf, resolveEngine(car, engine, turbo, undefined, extras));
  voices.add(v);
  v.onStop = () => { /* removed once its sources have ended (see sweep) */ };
  return v;
}
/** The player's race engine (RaceAudio registers it), so a graded shift is voiced by the engine itself. */
let playerVoice: EngineVoice | null = null;
export function setPlayerVoice(v: EngineVoice | null) { playerVoice = v; }
export function stopAllEngines() { if (ctx) for (const v of voices) v.stop(ctx.currentTime, 0.1); }
/** Engines with sources still sounding (a scripted rev counts until its scheduled stop has ended). */
export const liveEngineCount = () => [...voices].filter((v) => v.liveSources > 0).length;
/** Duck the engine under a timing cue. */
export function duckEngine(depth?: number, hold?: number) { if (ctx && mix) mix.duck(ctx.currentTime, depth, hold); }

function dest(): AudioNode | null { return mix ? mix.sfx : null; }

export function tone(freq: number, dur: number, type: OscillatorType = 'square', vol = 0.2, when = 0, slideTo?: number) {
  const d = dest();
  if (!ctx || !d || muted) return;
  const t = ctx.currentTime + when;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(d);
  o.start(t);
  o.stop(t + dur + 0.02);
}

export function noise(dur: number, vol = 0.2, when = 0, filterFreq = 2000, type: BiquadFilterType = 'bandpass') {
  const d = dest();
  if (!ctx || !d || !noiseBuf || muted) return;
  const t = ctx.currentTime + when;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = filterFreq;
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(d);
  src.start(t);
  src.stop(t + dur + 0.02);
}

export const sfx = {
  /** Ordinary merge: quick snap and mechanical click. */
  merge(chain = 1, tier = 2) {
    const step = Math.min(chain - 1, 8);
    noise(0.04, 0.25, 0, 3500, 'highpass');
    tone(220 * 2 ** (step / 6), 0.07, 'square', 0.12, 0.01);
    if (chain > 1) tone(330 * 2 ** (step / 6), 0.09, 'triangle', 0.14, 0.04); // rising cascade rhythm
    // heavier metal for high tiers: a low thud and a ringing overtone that grows with the tier
    if (tier >= 4) { tone(70 + tier * 6, 0.22, 'sine', 0.16, 0.0, 45); tone(660 + tier * 110, 0.35 + tier * 0.04, 'sine', 0.05 + tier * 0.01, 0.03); }
  },
  /** A keystone (a car's part) is crafted: a rising chord and an air-wrench burst. */
  keystone() {
    noise(0.18, 0.3, 0, 2600, 'bandpass');
    [392, 523, 659, 784, 1046].forEach((f, i) => tone(f, 0.4, 'triangle', 0.11, 0.05 + i * 0.07));
  },
  /** A headline result (a rival beaten, a knockout won): a longer brass-like fanfare. */
  fanfare() {
    [[392, 0], [523, 0.12], [659, 0.24], [784, 0.36], [1046, 0.5], [1318, 0.62]].forEach(([f, d]) => { tone(f, 0.45, 'sawtooth', 0.06, d); tone(f / 2, 0.5, 'triangle', 0.08, d); });
  },
  mint() {
    [880, 1175, 1568, 2093].forEach((f, i) => tone(f, 0.35, 'sine', 0.12, i * 0.06));
  },
  polished() { tone(1320, 0.18, 'sine', 0.1); tone(1760, 0.2, 'sine', 0.06, 0.05); },
  place() { tone(520, 0.05, 'triangle', 0.08); },
  invalid() { tone(140, 0.12, 'square', 0.08, 0, 110); },
  scrap() { noise(0.25, 0.3, 0, 600, 'lowpass'); tone(90, 0.2, 'sawtooth', 0.1, 0, 50); },
  nitroBank() { tone(440, 0.08, 'triangle', 0.12); tone(660, 0.12, 'triangle', 0.12, 0.07); },
  /** Kept for old callers: the race's nitro sound now comes from RaceAudio (audio-race.ts NitroSound), tied to the
   *  sim's boost state, so a boost is never voiced twice or out of step with the picture. */
  nitro(_perfect: boolean) { /* see NitroSound */ },
  /** An upshift, by grade: the lever and the drivetrain taking up (a tight, low snick when clean, a duller thunk
   *  early, a heavy clunk late, a grind when the box had to shift itself), all warm and low. The engine voices the
   *  rest (its cut, crack, blow-off and crackle; a clean shift snaps, a late one bounces off the limiter first). */
  shift(grade: string) {
    if (playerVoice && !playerVoice.stopped) { try { playerVoice.shiftGrade(grade); } catch { /* optional */ } }
    if (grade === 'clean' || grade === 'assist') {
      noise(0.03, 0.1, 0, 1500, 'bandpass'); tone(190, 0.05, 'triangle', 0.06, 0.004, 95);
    } else if (grade === 'missed') {
      noise(0.16, 0.12, 0, 900, 'bandpass'); tone(130, 0.16, 'triangle', 0.07, 0, 70); noise(0.1, 0.12, 0.05, 420, 'lowpass');
    } else if (grade === 'late') {
      noise(0.07, 0.15, 0, 700, 'lowpass'); tone(150, 0.1, 'triangle', 0.08, 0, 70);
    } else { // early: a bog
      noise(0.06, 0.12, 0, 600, 'lowpass'); tone(150, 0.12, 'sine', 0.09, 0, 80);
    }
  },
  /** The shift light reaches the green band (cue for players who listen rather than look): the engine ducks under it. */
  shiftCue() { duckEngine(0.3, 0.1); tone(1320, 0.07, 'sine', 0.14); },
  windowCue() { duckEngine(0.35, 0.2); tone(988, 0.06, 'sine', 0.12); tone(988, 0.06, 'sine', 0.12, 0.1); },
  countdown(go: boolean) { duckEngine(0.5, go ? 0.3 : 0.14); tone(go ? 880 : 440, go ? 0.3 : 0.12, 'square', 0.1); },
  cash() { tone(1400, 0.05, 'triangle', 0.08); tone(1800, 0.08, 'triangle', 0.08, 0.05); },
  win() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.22, 'triangle', 0.13, i * 0.09)); },
  lose() { tone(392, 0.2, 'triangle', 0.1); tone(330, 0.3, 'triangle', 0.1, 0.15); },
  cloth() { noise(0.5, 0.25, 0, 900, 'lowpass'); },
  /** Focused light cue for the reveal: a relay clunk and a short warm hum. */
  spot() { noise(0.06, 0.35, 0, 1800, 'bandpass'); tone(110, 0.5, 'sine', 0.08, 0.02); tone(220, 0.35, 'sine', 0.04, 0.03); },
  /** The car's own engine on reveal (stock voice): a blip, a long pull, a lift with crackle. */
  rev(_base: number, _peak: number, id = 'muscle') {
    const v = newEngine(id);
    if (!v || !ctx) return;
    const t = ctx.currentTime + 0.02;
    v.start(t);
    const end = runScript(v, t, showcaseRev(2.2));
    v.stop(end, 0.35);
  },
};

/**
 * Continuous engine for the race (kept for callers of the old API; RaceAudio in audio-race.ts is the full version).
 * `rpmFrac` is engine speed as a fraction of the redline. A shift (`cut`) lifts the throttle; the limiter stutters.
 */
export class EngineHum {
  private v: EngineVoice | null = null;
  constructor(_idle = 50, _redline = 190, private voice = 'muscle', private engine?: PartLike | null, private turbo?: PartLike | null) {}
  start() {
    if (this.v) return;
    this.v = newEngine(this.voice, this.engine, this.turbo);
    if (!this.v) return;
    this.v.watched = true;
    this.v.start();
  }
  set(rpmFrac: number, boost: boolean, cut = false, limiter = false, gear?: number, slip = 0) {
    if (!this.v || this.v.stopped) return;
    this.v.set({ frac: rpmFrac, throttle: cut ? 0 : 1, nitro: boost, limiter, gear, slip });
  }
  stop() { this.v?.stop(undefined, 0.25); this.v = null; }
}
