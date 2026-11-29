// The recorded soundtrack: three instrumentals (garage, race, showroom/victory) streamed through Web Audio only.
//
// 1.16 Night Shift: no <audio> elements any more. A playing media element is what makes iOS list a page in Now
// Playing / the lock screen (and keep it there after the game is idle or closed), so every track is now cut into
// ~10 s MP3 chunks (scripts/split-music.mjs → public/media/music/<id>/NN.mp3) that are fetched and decoded a chunk
// or two ahead, scheduled back to back on the AudioContext clock (sample-accurate, cross-faded inside a short overlap:
// see audio-stream.ts) and released once played, so only a few seconds of decoded audio are held at a time.
// Everything plays through the music bus, so mute, the music volume and the context's suspend on hide all apply.
// Each track loops with a 4 s cross-fade, scenes cross-fade into each other, the Garage theme resumes where it left
// off, and the race theme opens up with race intensity. If a track can't load, the caller falls back to the
// synthesized score (audio-music.ts).
import { live } from './audio';
import type { MusicScene } from './audio-music';
import { chunkAt, due, passPos, planPiece, tableFor, trackSeconds, type PiecePlan } from './audio-stream';

export type TrackId = 'garage' | 'race' | 'show';
/** Level of each track on the music bus (the race track sits under the engines). */
const LEVEL: Record<TrackId, number> = { garage: 1.9, race: 1.6, show: 1.8 };
/** Seconds of cross-fade at the loop point and between scenes. */
const LOOP_XF = 4;
const SCENE_XF = 1.4;
/** Scheduling: chunks are put on the clock this far ahead, and fetched + decoded this far ahead (seconds). */
const HORIZON = 1.5;
const DECODE_AHEAD = 6;

/** Which track a scene plays (exported for tests). Results: the victory theme on a win, the garage theme on a loss. */
export function trackFor(scene: MusicScene, won = true): TrackId | null {
  if (scene === 'garage') return 'garage';
  if (scene === 'race') return 'race';
  if (scene === 'intro') return 'show';
  if (scene === 'results') return won ? 'show' : 'garage';
  return null;
}

interface Piece { plan: PiecePlan; src: AudioBufferSourceNode; g: GainNode }
/** One pass through a track (a loop starts a new pass that cross-fades over the old one). */
interface Pass {
  t0: number;
  out: GainNode;
  next: number;
  first: number;
  pieces: Set<Piece>;
  /** Chunks fetched / decoding / decoded ahead (v: undefined while pending, null when it failed). */
  buffers: Map<number, { v?: AudioBuffer | null }>;
  looped: boolean;
  dead: boolean;
}
interface Track {
  id: TrackId;
  bus: GainNode | null;
  tone: BiquadFilterNode | null;
  passes: Pass[];
  playing: boolean;
  failed: boolean;
  /** Garage resume point (source samples). */
  pos: number;
  /** Increments on every start/stop, so a slow first decode can't start a scene that has moved on. */
  token: number;
  stopTimer: ReturnType<typeof setTimeout> | null;
}

const base = () => (import.meta.env.BASE_URL ?? '/');
const tracks = new Map<TrackId, Track>();
let current: TrackId | null = null;
let intensity = 0.4;
let decodes = 0;

function track(id: TrackId): Track {
  let t = tracks.get(id);
  if (!t) {
    t = { id, bus: null, tone: null, passes: [], playing: false, failed: false, pos: 0, token: 0, stopTimer: null };
    tracks.set(id, t);
  }
  return t;
}

const url = (id: TrackId, k: number) => `${base()}media/music/${id}/${String(k).padStart(2, '0')}.mp3`;

/** Fetch and decode one chunk (null on failure). Old Safari only has the callback form of decodeAudioData. */
function decode(id: TrackId, k: number): Promise<AudioBuffer | null> {
  const l = live();
  if (!l) return Promise.resolve(null);
  decodes++;
  return fetch(url(id, k))
    .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer(); })
    .then((ab) => new Promise<AudioBuffer>((res, rej) => {
      const p = l.ctx.decodeAudioData(ab, res, rej) as Promise<AudioBuffer> | undefined;
      if (p && typeof p.then === 'function') p.then(res, rej);
    }))
    .catch(() => null);
}

/** Wire a track's tone filter and bus into the music bus (once a context exists). */
function wire(t: Track): boolean {
  const l = live();
  if (!l) return false;
  if (!t.bus) {
    t.bus = l.ctx.createGain(); t.bus.gain.value = 0;
    t.tone = l.ctx.createBiquadFilter(); t.tone.type = 'lowpass'; t.tone.frequency.value = 20000; t.tone.Q.value = 0.5;
    t.tone.connect(t.bus).connect(l.mix.music);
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

function raceTone(t: Track) {
  const c = live()?.ctx;
  if (!c || !t.tone || t.id !== 'race') return;
  // the race track opens up with the race: muffled at the line, full width on the final push
  const f = 2600 * Math.pow(18000 / 2600, Math.min(1, Math.max(0, (intensity - 0.15) / 0.75)));
  t.tone.frequency.setTargetAtTime(f, c.currentTime, 0.4);
  if (t.bus && t.playing) t.bus.gain.setTargetAtTime(LEVEL.race * (0.82 + 0.18 * intensity), c.currentTime, 0.4);
}

function newPass(t: Track, t0: number, first: number, fadeAt: number, fade: number): Pass {
  const c = live()!.ctx;
  const out = c.createGain();
  out.gain.value = 0;
  out.gain.setValueAtTime(0, Math.max(c.currentTime, fadeAt - 0.001));
  out.gain.linearRampToValueAtTime(1, fadeAt + Math.max(0.02, fade));
  out.connect(t.tone!);
  const p: Pass = { t0, out, next: first, first, pieces: new Set(), buffers: new Map(), looped: false, dead: false };
  t.passes.push(p);
  return p;
}

function killPass(t: Track, p: Pass) {
  p.dead = true;
  for (const pc of p.pieces) { try { pc.src.onended = null; pc.src.stop(); } catch { /* not started */ } try { pc.src.disconnect(); pc.g.disconnect(); } catch { /* gone */ } }
  p.pieces.clear();
  p.buffers.clear();
  try { p.out.disconnect(); } catch { /* gone */ }
  t.passes = t.passes.filter((x) => x !== p);
}

function killAll(t: Track) { for (const p of [...t.passes]) killPass(t, p); }

function schedulePiece(t: Track, p: Pass, k: number, buf: AudioBuffer) {
  const c = live()!.ctx;
  const plan = planPiece(k, p.t0, tableFor(t.id), k === p.first, c.currentTime + 0.01);
  if (plan.offset >= buf.duration - 0.05 || plan.start >= plan.stop) return; // too late for this chunk: skip it
  const src = c.createBufferSource();
  src.buffer = buf;
  const g = c.createGain();
  if (plan.fadeIn) { g.gain.setValueAtTime(0, Math.max(plan.start, 0)); g.gain.setValueAtTime(0, Math.max(plan.start, plan.fadeIn[0])); g.gain.linearRampToValueAtTime(1, plan.fadeIn[1]); }
  if (plan.fadeOut) { g.gain.setValueAtTime(1, Math.max(plan.start, plan.fadeOut[0])); g.gain.linearRampToValueAtTime(0, plan.fadeOut[1]); }
  src.connect(g).connect(p.out);
  const pc: Piece = { plan, src, g };
  p.pieces.add(pc);
  src.onended = () => {
    p.pieces.delete(pc);
    try { src.disconnect(); g.disconnect(); } catch { /* gone */ }
    if (!p.dead && p.next >= tableFor(t.id).count && p.pieces.size === 0) killPass(t, p);
  };
  src.start(plan.start, Math.max(0, plan.offset));
  if (Number.isFinite(plan.stop)) src.stop(plan.stop);
}

/** The scheduler: decode ahead, put due chunks on the clock, start the next loop pass, release finished passes. */
function pump() {
  const l = live();
  if (!l || l.ctx.state !== 'running') return;
  const now = l.ctx.currentTime;
  for (const t of tracks.values()) {
    const tab = tableFor(t.id);
    // loop: a new pass starts LOOP_XF before the end of the newest one, cross-fading over it
    const last = t.passes[t.passes.length - 1];
    if (t.playing && last && !last.looped) {
      const loopAt = last.t0 + trackSeconds(tab) - LOOP_XF;
      if (now >= loopAt - DECODE_AHEAD) {
        last.looped = true;
        last.out.gain.setValueAtTime(1, Math.max(now, loopAt));
        last.out.gain.linearRampToValueAtTime(0, loopAt + LOOP_XF);
        newPass(t, loopAt, 0, loopAt, LOOP_XF);
      }
    }
    for (const p of [...t.passes]) {
      if (p.dead) continue;
      const { schedule, decode: want } = due(p.next, p.t0, tab, now + HORIZON, now + DECODE_AHEAD);
      for (const k of want) if (!p.buffers.has(k)) {
        const slot: { v?: AudioBuffer | null } = {};
        p.buffers.set(k, slot);
        void decode(t.id, k).then((b) => { slot.v = b; if (!p.dead) pump(); });
      }
      for (const k of schedule) {
        const slot = p.buffers.get(k);
        if (k !== p.next || !slot || slot.v === undefined) break;
        p.buffers.delete(k);
        p.next = k + 1;
        if (slot.v) schedulePiece(t, p, k, slot.v);
      }
      if (p.next >= tab.count && p.pieces.size === 0 && p.buffers.size === 0) killPass(t, p);
    }
  }
}

let ticking = false;
function tick() {
  if (ticking) return;
  ticking = true;
  setInterval(pump, 200);
}

/** Garage resumes where it left off; the race and victory themes start from the top. */
const RESUME: Record<TrackId, boolean> = { garage: true, race: false, show: false };

function remember(t: Track) {
  const c = live()?.ctx;
  const p = c && [...t.passes].reverse().find((x) => x.t0 <= c.currentTime); // a loop pass that hasn't begun doesn't count
  if (c && p) t.pos = passPos(c.currentTime, p.t0, tableFor(t.id));
}

/** Fade a track out and release its passes once the fade is done. */
function fadeOut(t: Track, dur: number) {
  if (!t.playing) return;
  t.playing = false;
  t.token++;
  remember(t);
  if (t.bus) ramp(t.bus.gain, 0, dur);
  if (t.stopTimer) clearTimeout(t.stopTimer);
  t.stopTimer = setTimeout(() => { t.stopTimer = null; if (!t.playing) killAll(t); }, dur * 1000 + 250);
}

/**
 * Play the scene's track (cross-fading from the current one). Returns false when the recorded soundtrack can't play
 * this scene (failed, no context): the caller then uses the synthesized score.
 */
export function playTracks(scene: MusicScene, opts: { won?: boolean } = {}, onFail?: () => void): boolean {
  const id = trackFor(scene, opts.won ?? true);
  const l = live();
  if (!l) return false;
  if (!id) { stopTracks(); return true; }
  const t = track(id);
  if (t.failed) return false;
  const restart = scene === 'results' || scene === 'intro';
  if (current === id && t.playing && !restart) return true;
  if (!wire(t)) return false;
  tick();
  for (const o of tracks.values()) if (o !== t) fadeOut(o, SCENE_XF);
  current = id;
  const level = () => (id === 'race' ? LEVEL.race * (0.82 + 0.18 * intensity) : LEVEL[id]);
  // still sounding (fading out, or a scene change came back within the fade): keep it going
  if (!restart && t.passes.length) {
    if (t.stopTimer) { clearTimeout(t.stopTimer); t.stopTimer = null; }
    t.playing = true;
    t.token++;
    ramp(t.bus!.gain, level(), SCENE_XF);
    raceTone(t);
    return true;
  }
  killAll(t);
  if (t.stopTimer) { clearTimeout(t.stopTimer); t.stopTimer = null; }
  t.playing = true;
  const token = ++t.token;
  const tab = tableFor(id);
  const from = RESUME[id] && !restart ? t.pos : 0;
  const k = chunkAt(from, tab);
  const first = decode(id, k);
  void first.then((buf) => {
    const c = live()?.ctx;
    if (t.token !== token || !t.playing || !c) return;
    if (!buf) { t.failed = true; t.playing = false; if (current === id) { current = null; onFail?.(); } return; }
    const start = c.currentTime + 0.05;
    const p = newPass(t, start - from / tab.sr, k, start, 0.05);
    p.buffers.set(k, { v: buf });
    ramp(t.bus!.gain, level(), SCENE_XF);
    raceTone(t);
    pump();
  });
  return true;
}

/** 1.16.1 The audio context was rebuilt (iOS recovery): drop every node and buffer tied to the old one, so the next
 *  play() starts clean on the new context. Garage keeps its resume point. */
export function resetTracks() {
  for (const t of tracks.values()) {
    try { killAll(t); } catch { /* old context */ }
    if (t.stopTimer) { clearTimeout(t.stopTimer); t.stopTimer = null; }
    t.bus = null; t.tone = null; t.passes = []; t.playing = false; t.failed = false; t.token++;
  }
  current = null;
}

export function stopTracks() {
  current = null;
  for (const t of tracks.values()) fadeOut(t, 0.8);
}

export function setTrackIntensity(x: number) {
  intensity = Math.max(0, Math.min(1, x));
  const t = tracks.get('race');
  if (t?.playing) raceTone(t);
}

/** True while a recorded track is the active music (dev probe and tests). */
export function tracksActive(): TrackId | null { return current && tracks.get(current)?.playing ? current : null; }

/** Live streaming state (dev probe and browser checks): passes, scheduled chunk sources, chunks decoded so far. */
export function trackStats() {
  let passes = 0, pieces = 0, held = 0;
  for (const t of tracks.values()) for (const p of t.passes) { passes++; pieces += p.pieces.size; held += p.buffers.size; }
  return { passes, pieces, held, decodes };
}
