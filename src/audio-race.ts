// Race sound: the player's engine follows the live simulation frame by frame, and the race music follows the race.
// Owned by the Audio workstream; the race screen makes one RaceAudio per race and calls frame() every frame.
//
// What it reads from the sim (src/core/race.ts), per frame — RaceSim.audioState() (the Racing workstream's snapshot):
//   rpmFrac → pitch · throttle (0 in a shift cut, braking, after the line) → load, bark, pops, blow-off
//   gear (a change → upshift cut / downshift blip with crackle) · limiter → stutter · slip → tyre squeal
//   nitro → whine and whistle up · launch → an extra chirp off the line · braking at speed → a little tyre scrub
// and position / progress / nitro → music intensity. If the snapshot is missing (an older sim), the same values are
// derived from the racer (rpmFrac, cut, limiterT, braking, nitroLeft, and the launch traction sums).
import { duckEngine, isMuted, live, newEngine, noise, setPlayerVoice, tone } from './audio';
import { music } from './audio-api';
import type { EngineVoice, PartLike } from './audio-engine';
import { EngineVoice as Voice, carClass, resolveEngine, runScript } from './audio-engine';
import { drivetrainFor } from './data/drivetrain';
import { RACE, trackLength, type CarId } from './data/tables';
import { segmentAt, type RaceSim, type Racer } from './core/race';
import { rivalLook } from './data/rivalCars';
import { nitroEnvelope, nitroStyleOf, type NitroSoundKind } from './ui/nitroSequence';

const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));

/** The audio snapshot of one frame. */
export interface RaceAudioFrame { frac: number; throttle: number; gear: number; slip: number; nitro: boolean; limiter: boolean }

/** The subset of RaceSim.audioState() this file reads (structural, so a renamed extra field never breaks it). */
interface SimAudio { rpmFrac: number; throttle: number; gear: number; limiter: boolean; slip: number; nitro: boolean; launch: boolean; braking: boolean; v: number }

/** Wheelspin 0..1 on the launch segment, from the same traction sums the sim uses (raw turbo pull vs grip). */
export function launchSlip(sim: RaceSim, p: Racer): number {
  const seg = segmentAt(sim.track, p.x).seg;
  if (seg.type !== 'launch') return 0;
  const d = drivetrainFor(p.car);
  let accel = p.stats.accel * d.accelScale;
  if (p.nitroLeft > 0) accel += RACE.nitroAccel * p.nitroMul;
  const raw = accel * RACE.launchTurboMul;
  const traction = p.stats.grip * RACE.tractionG * d.accelScale;
  const spin = raw > traction ? (raw - traction) / raw : 0;
  return clamp(Math.max(launchChirp(p.v), spin * 2.2 * clamp(1 - p.v / 30)));
}
/** Every launch chirps for the first few metres, even without real wheelspin. */
const launchChirp = (v: number) => 0.45 * clamp(1 - v / 9);

export function readFrame(sim: RaceSim, p: Racer = sim.player): RaceAudioFrame {
  const snap = (sim as unknown as { audioState?: () => SimAudio }).audioState?.();
  if (snap) {
    return {
      frac: snap.rpmFrac, throttle: snap.throttle, gear: snap.gear, nitro: snap.nitro, limiter: snap.limiter,
      slip: clamp(Math.max(snap.slip, snap.launch ? launchChirp(snap.v) : 0, snap.braking && snap.v > 22 ? 0.22 : 0)),
    };
  }
  const scrub = p.braking && p.v > 22 ? 0.22 : 0;
  return {
    frac: sim.rpmFrac(p),
    throttle: p.cut > 0 || p.finishTime !== null ? 0 : p.braking ? 0.15 : 1,
    gear: p.gear,
    slip: Math.max(launchSlip(sim, p), scrub),
    nitro: p.nitroLeft > 0,
    limiter: p.limiterT > 0,
  };
}

/** A noise burst whose filter sweeps f0 → f1 (whoomph, whoosh, hiss), optionally panning across, on the effects bus. */
function sweep(dur: number, vol: number, type: BiquadFilterType, f0: number, f1: number, q = 0.8, when = 0, pan?: [number, number], attack = 0.04) {
  const L = live();
  if (!L || isMuted()) return;
  const { ctx: c, mix, noise: buf } = L;
  const t = c.currentTime + when;
  const src = c.createBufferSource(); src.buffer = buf; src.loop = true;
  const f = c.createBiquadFilter(); f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + Math.min(attack, dur * 0.6));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let tail: AudioNode = src.connect(f).connect(g);
  if (pan && typeof c.createStereoPanner === 'function') {
    const p = c.createStereoPanner();
    p.pan.setValueAtTime(pan[0], t); p.pan.linearRampToValueAtTime(pan[1], t + dur);
    tail = tail.connect(p);
  }
  tail.connect(mix.sfx);
  src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.03);
}

/**
 * The nitro sequence's sound (Redline): an ignition per car type the moment the sim accepts a boost, then a sustained
 * layer whose level follows the same envelope as the picture (nitroEnvelope of the sim's nitroLeft), so it swells,
 * holds and dies away exactly with the boost. Combustion cars roar (a whoomph, then a low rush that opens up and a
 * rumble pitched to the engine, with a gas hiss on top), the light-trail hybrids jet (a rising band-passed whoosh and
 * a glassy tone), the Tempest whines (rising motor tone and a crackle of current). Dearer cars get a second, wider
 * layer. A Perfect boost brightens the sustain and adds its own sting: a fast gold triad (C6 E6 G6 C7), pitched clear
 * of the shift light (1320 Hz) and the boost-zone beep (988 Hz). The tail-off closes the filter as the level dies.
 */
export class NitroSound {
  private n: { srcs: AudioScheduledSourceNode[]; f: BiquadFilterNode; hiss: GainNode; g: GainNode; base: number; kind: NitroSoundKind } | null = null;
  /** The level last set (tests read it). */
  level = 0;

  /** Ignition + sustain for a boost the sim just accepted. */
  start(car: string, perfect: boolean) {
    this.stop(0.03);
    const L = live();
    if (!L || isMuted()) return;
    const st = nitroStyleOf(car);
    const rich = carClass(car);
    try {
      ignition(st.sound, st.pitch, perfect, rich);
      const { ctx: c, mix, noise: buf } = L;
      const t = c.currentTime;
      const src = c.createBufferSource(); src.buffer = buf; src.loop = true;
      const f = c.createBiquadFilter();
      const osc = c.createOscillator();
      const og = c.createGain();
      const g = c.createGain();
      const bright = perfect ? 1.35 : 1;
      const srcs: AudioScheduledSourceNode[] = [src, osc];
      let base = 0.11;
      if (st.sound === 'roar') {
        // the rush opens up over the first second: a rising roar under the engine
        const lo = Math.max(0.85, st.pitch); // the rumble never sinks below what a phone can play
        f.type = 'lowpass'; f.Q.value = 0.9;
        f.frequency.setValueAtTime(280 * lo, t); f.frequency.exponentialRampToValueAtTime(1000 * lo * bright, t + 1.1);
        osc.type = 'sawtooth'; osc.frequency.setValueAtTime(72 * lo, t); osc.frequency.linearRampToValueAtTime(104 * lo * bright, t + 1.2); og.gain.value = 0.5;
        base = 0.14;
      } else if (st.sound === 'jet') {
        f.type = 'bandpass'; f.frequency.setValueAtTime(800 * st.pitch, t); f.frequency.exponentialRampToValueAtTime(2200 * st.pitch * bright, t + 1.2); f.Q.value = 1.2;
        osc.type = 'triangle'; osc.frequency.setValueAtTime(500 * st.pitch, t); osc.frequency.exponentialRampToValueAtTime(840 * st.pitch * bright, t + 1.2); og.gain.value = 0.16;
        base = 0.09;
      } else {
        f.type = 'bandpass'; f.frequency.value = 1700; f.Q.value = 0.9;
        osc.type = 'sine'; osc.frequency.setValueAtTime(700 * st.pitch, t); osc.frequency.exponentialRampToValueAtTime(1800 * st.pitch * bright, t + 1.4); og.gain.value = 0.55;
        base = 0.07;
      }
      g.gain.setValueAtTime(0.0001, t);
      src.connect(f); osc.connect(og).connect(f); f.connect(g);
      // gas hiss: a soft band of air on top, strongest at the opening of the valve
      const hb = c.createBiquadFilter(); hb.type = 'bandpass'; hb.frequency.value = 2400; hb.Q.value = 0.7;
      const hl = c.createBiquadFilter(); hl.type = 'lowpass'; hl.frequency.value = st.sound === 'roar' ? 4800 : 3800; hl.Q.value = 0.5;
      const hiss = c.createGain(); hiss.gain.setValueAtTime(st.sound === 'whine' ? 0.12 : 0.32, t); hiss.gain.setTargetAtTime(st.sound === 'whine' ? 0.06 : 0.14, t + 0.25, 0.4);
      src.connect(hb).connect(hl).connect(hiss).connect(g);
      // dearer cars: a second layer a fifth below, spread wide
      if (rich >= 0.6 && typeof c.createStereoPanner === 'function') {
        const o2 = c.createOscillator(); o2.type = osc.type === 'sawtooth' ? 'triangle' : osc.type;
        o2.frequency.setValueAtTime(osc.frequency.value * 0.667, t); o2.detune.value = 6;
        if (st.sound === 'roar') o2.frequency.linearRampToValueAtTime(104 * Math.max(0.85, st.pitch) * bright * 0.667, t + 1.2);
        else o2.frequency.exponentialRampToValueAtTime((st.sound === 'jet' ? 840 : 1800) * st.pitch * bright * 0.667, t + 1.3);
        const g2 = c.createGain(); g2.gain.value = og.gain.value * 0.6 * rich;
        const p1 = c.createStereoPanner(); p1.pan.value = -0.35 * rich;
        const p2 = c.createStereoPanner(); p2.pan.value = 0.35 * rich;
        o2.connect(g2).connect(p2).connect(f);
        og.disconnect(); osc.connect(og).connect(p1).connect(f);
        srcs.push(o2);
      }
      // keep it in the band a phone plays and off the shrill top: no sub-rumble eating headroom, no fizz
      const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 110; hp.Q.value = 0.6;
      const top = c.createBiquadFilter(); top.type = 'lowpass'; top.frequency.value = 5000; top.Q.value = 0.6;
      g.connect(hp).connect(top).connect(mix.sfx);
      for (const x of srcs) x.start(t);
      this.n = { srcs, f, hiss, g, base: base * (perfect ? 1.25 : 1), kind: st.sound };
    } catch { this.stop(); }
  }

  /** Follow the boost envelope (0..1). */
  set(level: number) {
    this.level = level;
    const n = this.n;
    if (!n) return;
    try { n.g.gain.setTargetAtTime(Math.max(0.0001, n.base * level), n.g.context.currentTime, 0.03); } catch { /* optional */ }
  }

  /** Fade out and release (the boost ended, the line, pause-and-leave, retry, close): the filter closes as it dies. */
  stop(fade = 0.08) {
    this.level = 0;
    const n = this.n;
    this.n = null;
    if (!n) return;
    try {
      const t = n.g.context.currentTime;
      n.g.gain.cancelScheduledValues(t);
      n.g.gain.setTargetAtTime(0.0001, t, fade / 3);
      n.f.frequency.cancelScheduledValues(t);
      n.f.frequency.setTargetAtTime(n.kind === 'whine' ? 900 : 160, t, fade / 2);
      for (const s of n.srcs) s.stop(t + fade + 0.05);
    } catch { /* already stopped */ }
  }

  get playing() { return !!this.n; }
}

/** The ignition: a whoomph per car type (a deep thump and a rush whose filter flares open, the solenoid's click);
 *  dearer cars get a second, wider layer; a Perfect boost adds its sting. */
function ignition(kind: NitroSoundKind, pitch: number, perfect: boolean, rich = 0.5) {
  const hot = perfect ? 1.25 : 1;
  if (kind === 'roar') {
    noise(0.015, 0.05, 0, 1200, 'bandpass'); // the solenoid
    sweep(0.5, 0.3 * hot, 'lowpass', 180 * pitch, 1300 * pitch, 0.9, 0.01, undefined, 0.06);
    const lo = Math.max(0.85, pitch);
    tone(150 * lo, 0.34, 'sine', 0.2 * hot, 0.01, 70 * lo);
    tone(100 * lo, 0.5, 'triangle', 0.08, 0.03, 170 * lo);
    if (rich >= 0.6) sweep(0.55, 0.12 * rich, 'lowpass', 140 * pitch, 900 * pitch, 0.7, 0.05, [-0.5, 0.5]);
  } else if (kind === 'jet') {
    sweep(0.6, 0.24 * hot, 'bandpass', 600 * pitch, 2400 * pitch, 1.2, 0, rich >= 0.6 ? [-0.4, 0.4] : undefined, 0.08);
    tone(330 * pitch, 0.5, 'triangle', 0.07, 0, 990 * pitch);
    tone(150, 0.28, 'sine', 0.14, 0, 70);
  } else {
    tone(240, 0.6, 'triangle', 0.06, 0, 1800);
    tone(480, 0.5, 'sine', 0.07, 0.01, 2200);
    for (let i = 0; i < 4; i++) noise(0.03, 0.1, 0.04 + i * 0.07, 2200, 'bandpass'); // crackle of current
    tone(150, 0.24, 'sine', 0.13, 0, 75);
  }
  if (perfect) [1046, 1318, 1568, 2093].forEach((f, i) => tone(f, 0.26 - i * 0.03, 'sine', 0.07, 0.03 + i * 0.045));
}

/** The launch: the drivetrain takes up (a thump) and the tyres bite (a short chirp); bigger on a dearer car. */
export function launchBite(rich = 0.5) {
  try {
    tone(150, 0.18, 'sine', 0.12 + 0.06 * rich, 0, 70);
    sweep(0.22, 0.07, 'bandpass', 2400, 1600, 2.2, 0.01, undefined, 0.015);
  } catch { /* sound is optional */ }
}

/** The finish line: the gantry rushes past overhead (a whoosh across). */
export function finishWhoosh() {
  try { sweep(0.7, 0.12, 'bandpass', 1700, 420, 0.9, 0, [-0.3, 0.3], 0.12); } catch { /* optional */ }
}

export class RaceAudio {
  private v: EngineVoice | null = null;
  /** The nitro layer (ignition + sustain), driven from frame(). */
  readonly nitro = new NitroSound();
  private nitroSeen = 0;
  private lastIntensity = -1;
  private lastIntensityT = 0;
  private done = false;
  private launched = false;

  /** `fitted`: the car's fitted parts (state.installed[car]; engine, turbo and transmission are voiced) and its
   *  Tune-up stage (`tune`). */
  constructor(private sim: RaceSim, private fitted?: { engine?: PartLike | null; turbo?: PartLike | null; transmission?: PartLike | null; tune?: number }) {}

  /** Engine on, staged for the countdown (pre-launch revs), and the race arrangement. */
  start(countdownS = 2.4) {
    music.play('race');
    music.setIntensity(0.3);
    try {
      this.v = newEngine(this.sim.player.car as CarId, this.fitted?.engine, this.fitted?.turbo, { tune: this.fitted?.tune ?? 0, trans: this.fitted?.transmission });
      if (!this.v) return;
      setPlayerVoice(this.v);
      const c = this.v.c;
      const t = c.currentTime + 0.02;
      this.v.start(t);
      // staging: idle, two blips on the count, then hold the launch revs for GO
      const s = countdownS / 2.4;
      runScript(this.v, t, [[0, 0, 0.1], [0.5 * s, 0, 0.1], [0.62 * s, 0.45, 1], [0.8 * s, 0.1, 0], [1.3 * s, 0.1, 0.2], [1.42 * s, 0.5, 1], [1.6 * s, 0.25, 0.4],
        [2.0 * s, 0.58, 1], [countdownS, 0.62, 1]]);
      this.v.watched = true;
    } catch { this.stop(); }
  }

  /** Every frame while the race runs (the sim stepped this frame). */
  frame() {
    if (this.done) return;
    this.nitroFrame();
    // 1.30: the sound system was rebuilt mid-race (iPhone recovery): bring the engine back on the new context
    const L = live();
    if (this.v && L && this.v.c !== L.ctx) this.revive();
    if (!this.v || this.v.stopped) return;
    try {
      const f = readFrame(this.sim);
      this.v.set(f);
      const p = this.sim.player;
      if (!this.launched && p.v > 0.3) { this.launched = true; launchBite(this.v.e.rich); }
      const now = performance.now();
      if (now - this.lastIntensityT > 250) {
        this.lastIntensityT = now;
        const prog = clamp(p.x / Math.max(1, trackLength(this.sim.track)));
        const place = this.sim.standings().indexOf(p);
        const x = clamp(0.3 + 0.35 * prog + (prog > 0.85 ? 0.15 : 0) + (f.nitro ? 0.2 : 0) + (place === 0 ? 0.08 : 0));
        if (Math.abs(x - this.lastIntensity) > 0.04) { this.lastIntensity = x; music.setIntensity(x); }
      }
    } catch { this.stop(); }
  }

  /** The nitro layer from the sim's boost state: ignition on the step a boost is accepted, sustain on its envelope. */
  private nitroFrame() {
    const p = this.sim.player;
    if (this.sim.nitroUsed !== this.nitroSeen) {
      this.nitroSeen = this.sim.nitroUsed;
      if (p.nitroLeft > 0) this.nitro.start(p.car, p.nitroMul > 1);
    }
    const lvl = p.finishTime === null ? nitroEnvelope(p.nitroLeft) : 0;
    if (lvl > 0) this.nitro.set(lvl);
    else if (this.nitro.playing) this.nitro.stop();
  }

  /** A fresh engine voice on the current context, picking up where the race is (no staging, no launch bite). */
  private revive() {
    try {
      const v = newEngine(this.sim.player.car as CarId, this.fitted?.engine, this.fitted?.turbo, { tune: this.fitted?.tune ?? 0, trans: this.fitted?.transmission });
      this.v = v;
      setPlayerVoice(v);
      if (!v) return;
      v.start(v.c.currentTime + 0.01);
      v.watched = true;
      this.launched = true;
    } catch { this.v = null; }
  }

  /** The player crossed the line: lift, coast down to idle and switch off. */
  finish() {
    this.nitro.stop(0.2);
    if (!this.v || this.v.stopped || this.done) return;
    this.done = true;
    try {
      const c = this.v.c;
      const t = c.currentTime + 0.01;
      const f = clamp(this.sim.rpmFrac(this.sim.player));
      finishWhoosh();
      const end = runScript(this.v, t, [[0, f, 1], [0.05, f, 0], [1.4, 0.25, 0.05], [2.6, 0.02, 0.05]]);
      // a tuned car burbles and crackles all the way down the overrun
      if ((this.v.e.crackle ?? 0) > 0.3) this.v.crackle(t + 0.5, 3 + Math.round(5 * (this.v.e.crackle ?? 0)), 0.9);
      this.v.stop(end, 0.6);
    } catch { this.stop(); }
  }

  /** Cue-duck helper for screens that play their own timing beep. */
  duck() { duckEngine(); }

  /** Race over, left or paused for good: nothing keeps sounding. */
  stop() {
    this.nitro.stop(0.05);
    this.v?.stop(undefined, 0.3);
    this.v = null;
    setPlayerVoice(null);
  }
}

/** The Tempest E4's launch-control signature: a rising four-motor whine and a crackle of current on GO. */
export function launchControlSound() {
  try {
    tone(220, 0.75, 'triangle', 0.08, 0, 2400);
    tone(330, 0.7, 'sine', 0.09, 0.02, 3000);
    tone(1760, 0.12, 'triangle', 0.04, 0.05, 880);
    tone(70, 0.3, 'sine', 0.16, 0.02, 38);
  } catch { /* sound is optional */ }
}

/**
 * Rival engines: the rivals nearest the player (up to three) each get their own engine voice (the same synth as the
 * player's in its lighter form, voiced for their car), panned by where they are on screen (ahead: right), darker and
 * quieter with distance, and Doppler-shifted by how fast they close or pull away — a car coming past rises in pitch,
 * whooshes by and drops as it goes. Always well under the player's engine (at most RIVAL_LEVEL of it) on the same
 * engine bus, so the mix, the cue ducking and the limiter stay as they are.
 */
export const RIVAL_LEVEL = 0.34;
/** Speed of sound for the Doppler shift (m/s): slower than air, so a pass is heard at game speeds. */
const DOPPLER_C = 140;
/** Pitch multiplier for a rival dx metres ahead closing at dv m/s (positive dv: the rival is faster). */
export function dopplerShift(dx: number, dv: number, lateral = 3.5): number {
  const dist = Math.hypot(dx, lateral);
  const approach = -(dx * dv) / dist; // > 0 when the gap is shrinking
  return clamp(DOPPLER_C / (DOPPLER_C - clamp(approach, -40, 40)), 0.86, 1.16);
}
export class RivalAudio {
  private voices = new Map<string, { v: Voice; g: GainNode; lp: BiquadFilterNode; pan: StereoPannerNode; quiet: number; dx: number }>();
  private stopped = false;
  constructor(private sim: RaceSim, private max = 3, private reach = 55) {}

  /** Every frame while racing (after the sim stepped). */
  frame() {
    if (this.stopped) return;
    const L = live();
    if (!L || isMuted() || L.ctx.state !== 'running') return;
    try {
      const c = L.ctx;
      const t = c.currentTime;
      const p = this.sim.player;
      const near = this.sim.racers.filter((r) => !r.isPlayer && Math.abs(r.x - p.x) < this.reach)
        .sort((a, b) => Math.abs(a.x - p.x) - Math.abs(b.x - p.x)).slice(0, this.max);
      const want = new Set(near.map((r) => r.id));
      for (const r of near) {
        let e = this.voices.get(r.id);
        const dx = r.x - p.x;
        if (!e) {
          const g = c.createGain(); g.gain.value = 0;
          const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2000; lp.Q.value = 0.5;
          const pan = c.createStereoPanner();
          g.connect(lp).connect(pan).connect(L.mix.engine);
          // a rival's look has its own voice; the lighter voice keeps three rivals cheap
          const v = new Voice(c, g, L.noise, resolveEngine(r.car, null, null, rivalLook(r.look)?.voice, { lite: true }));
          v.start(t);
          e = { v, g, lp, pan, quiet: 0, dx };
          this.voices.set(r.id, e);
        }
        e.quiet = 0;
        const dv = r.v - p.v;
        // a pass: the gap changes sign close by with real closing speed — a whoosh across from the side it came from
        if (Math.sign(dx) !== Math.sign(e.dx) && Math.abs(dx) < 8 && Math.abs(e.dx) < 8 && Math.abs(dv) > 1.5) passBy(e.dx < 0 ? -1 : 1, Math.abs(dv)); // behind is left on screen
        e.dx = dx;
        const k = clamp(1 - Math.abs(dx) / this.reach);
        e.g.gain.setTargetAtTime(RIVAL_LEVEL * k ** 1.6, t, 0.06);
        e.lp.frequency.setTargetAtTime(900 + 6500 * k * k, t, 0.08); // air takes the top off a distant car
        e.pan.pan.setTargetAtTime(clamp(dx / 28, -0.85, 0.85), t, 0.08);
        e.v.set({
          frac: clamp(this.sim.rpmFrac(r), 0, 1.02),
          throttle: r.finishTime !== null || r.cut > 0 || r.braking ? 0 : r.limiterT > 0 ? 0.6 : 1,
          gear: r.gear, slip: r.slip, nitro: r.nitroLeft > 0, limiter: r.limiterT > 0,
          pitch: dopplerShift(dx, dv),
        }, t);
      }
      for (const [id, e] of this.voices) {
        if (want.has(id)) continue;
        e.g.gain.setTargetAtTime(0, t, 0.08);
        if (++e.quiet > 30) { e.v.stop(t, 0.1); this.voices.delete(id); }
        else e.v.set({ frac: 0.5, throttle: 0.5 }, t);
      }
    } catch { this.stop(); }
  }

  /** Race over or left: every rival voice fades out. */
  stop() {
    this.stopped = true;
    const L = live();
    for (const e of this.voices.values()) { try { e.g.gain.setTargetAtTime(0, L?.ctx.currentTime ?? 0, 0.1); e.v.stop(undefined, 0.3); } catch { /* gone */ } }
    this.voices.clear();
  }
  /** Rival voices sounding now (tests and the perf check). */
  get count() { return this.voices.size; }
}

/** A rival going past: air rushing by, panned from the side it came from to the other. */
function passBy(from: number, dv: number) {
  sweep(0.5, Math.min(0.13, 0.04 + 0.008 * dv), 'bandpass', 1500, 450, 0.8, 0, [0.7 * from, -0.7 * from], 0.12);
}
