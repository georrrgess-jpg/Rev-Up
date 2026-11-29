// Engine synthesizer: one EngineVoice per running engine (race, preview, reveal, ignition).
// Owned by the Audio workstream. Works on any BaseAudioContext, so tests render it offline.
//
// Graph (1.15 Sound & Style):
//   bank osc ×1–2 (each bank's own firing pulse train, audio-profile.ts cycleSpectrum) → stereo spread
//   + sub-order osc → drive → shaper → cam-lope AM → exhaust low-pass (opens with revs and throttle)
//   → exhaust body (a resonant feedback pipe; dual pipes of different lengths on the dearer cars, one per side)
//   → body resonances → warm top shelf → level → shift envelope → out → destination
//   intake noise, pulsed by the firing (induction roar) → level · turbo whistle + spool hiss, motor whine and
//   straight-cut gear whine → out · tyre squeal → destination
//   one-shots on top: the upshift crack and thump, a dog-box clack, overrun crackle (one source per run, however many
//   pops), blow-off whoosh or flutter, the downshift blip.
// Pitch follows the car's real tach (drivetrain idle / redline) and cylinder count. Every parameter is scheduled at
// an explicit time, so a live race calls set() each frame and a preview schedules its whole rev script at once.
import { cycleSpectrum, firingHz, type ResolvedEngine } from './audio-profile';

export { carClass, cycleSpectrum, firingHz, firingPulses, resolveEngine, upgradeLevel, voiceRichness } from './audio-profile';
export type { PartLike, PartQuality, ResolvedEngine, VoiceExtras } from './audio-profile';

export interface EngineInput {
  /** Engine speed as a fraction of the redline. */
  frac: number;
  /** 0 = off the throttle (shift cut, lift, braking), 1 = flat out. */
  throttle: number;
  gear?: number;
  /** Tyre slip 0..1 (launch wheelspin, burnout, scrub). */
  slip?: number;
  nitro?: boolean;
  limiter?: boolean;
  /** Pitch multiplier (a rival's Doppler shift). */
  pitch?: number;
}

export type ShiftGrade = 'clean' | 'early' | 'late' | 'missed' | 'assist' | string;

const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function shaperCurve(k: number): Float32Array<ArrayBuffer> {
  const n = 1024;
  const curve = new Float32Array(n);
  const norm = Math.tanh(k);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    // a touch of asymmetry: even harmonics, the warmth of a real exhaust pulse
    curve[i] = (Math.tanh(k * x) + 0.12 * Math.tanh(k * x * 0.5) ** 2) / (norm * 1.06);
  }
  return curve;
}

type Src = AudioScheduledSourceNode;

export class EngineVoice {
  readonly e: ResolvedEngine;
  /** Context time of the last set() (or the end of a scheduled script): the watchdog stops a voice nobody drives. */
  lastSet = 0;
  /** Live voices (race) are watched; scripted ones stop themselves. */
  watched = false;
  stopped = false;
  onStop: (() => void) | null = null;
  private srcs = new Set<Src>();
  private banks: OscillatorNode[] = [];
  private sub: OscillatorNode | null = null;
  private lfo: OscillatorNode | null = null;
  private turboOsc: OscillatorNode | null = null;
  private whineOsc: OscillatorNode | null = null;
  private gearOsc: OscillatorNode | null = null;
  private squealOsc: OscillatorNode | null = null;
  private subG: GainNode | null = null;
  private am: GainNode;
  private lfoG: GainNode | null = null;
  private pre: GainNode;
  private lp: BiquadFilterNode;
  private intakeBp: BiquadFilterNode;
  private raspG: GainNode;
  private pulseG: GainNode;
  private spoolG: GainNode | null = null;
  private level: GainNode;
  private shiftG: GainNode;
  private out: GainNode;
  private turboG: GainNode | null = null;
  private whineG: GainNode | null = null;
  private gearG: GainNode | null = null;
  private squealG: GainNode | null = null;
  private kf: number;
  private lastGear = -1;
  private lastThr = 1;
  private lastT = -1;
  private lastFr = 0;
  private boost = 0;
  private blipT = -9;
  private blipAmt = 0;
  private endAt = Infinity;

  constructor(readonly c: BaseAudioContext, dest: AudioNode, private noise: AudioBuffer, e: ResolvedEngine) {
    this.e = e;
    const osc = (type: OscillatorType, f: number) => { const o = c.createOscillator(); o.type = type; o.frequency.value = f; return o; };
    const gain = (v: number) => { const g = c.createGain(); g.gain.value = v; return g; };
    const filt = (type: BiquadFilterType, hz: number, q = 0.7, db = 0) => { const f = c.createBiquadFilter(); f.type = type; f.frequency.value = hz; f.Q.value = q; f.gain.value = db; return f; };
    const pan = (x: number): AudioNode | null => {
      if (!x || typeof (c as { createStereoPanner?: unknown }).createStereoPanner !== 'function') return null;
      const p = c.createStereoPanner(); p.pan.value = clamp(x, -1, 1); return p;
    };
    this.kf = e.cyl / 2;
    const f0 = firingHz(e, 0);
    const fc = f0 / this.kf;
    this.pre = gain(0.6);
    // the banks: each its own pulse train, spread left / right on a V or flat engine
    const bankIds: (-1 | 0 | 1)[] = e.banks === 2 ? [0, 1] : [-1];
    for (const b of bankIds) {
      const o = c.createOscillator();
      const { real, imag } = cycleSpectrum(e, b);
      o.setPeriodicWave(c.createPeriodicWave(real, imag));
      o.frequency.value = fc;
      // the Tempest's second axle runs a hair apart: a shimmer, not a beat
      if (e.fire === 'electric' && b === 1) o.detune.value = 7;
      const g = gain(bankIds.length > 1 ? 0.72 : 1);
      const p = pan(b < 0 ? 0 : (b ? 1 : -1) * e.width * 0.75);
      o.connect(g);
      (p ? g.connect(p) : g).connect(this.pre);
      this.banks.push(o);
    }
    const shaper = c.createWaveShaper();
    shaper.curve = shaperCurve(e.drive);
    shaper.oversample = 'none';
    this.am = gain(1 - e.lope);
    if (e.sub > 0) {
      this.sub = osc('triangle', f0 * e.subRatio);
      this.subG = gain(e.sub);
      this.sub.connect(this.subG).connect(this.am); // the burble stays clean (driving it would only muddy the bass)
    }
    if (e.lope > 0) {
      this.lfo = osc('sine', clamp(f0 * e.lopeRatio, 2, 40));
      this.lfoG = gain(e.lope);
      this.lfo.connect(this.lfoG).connect(this.am.gain);
    }
    this.pre.connect(shaper).connect(this.am);
    this.lp = filt('lowpass', e.cut[0], e.q);
    this.am.connect(this.lp);
    // exhaust body: a resonant pipe (feedback delay, damped) — two of different lengths, one per side, on dear cars
    let tail: AudioNode = this.pipeBody(this.lp);
    for (const [hz, db, q] of [...e.formants, [1800, 4 * e.u, 0.8] as [number, number, number]]) {
      const p = filt('peaking', hz, q, db);
      tail.connect(p); tail = p;
    }
    const shelf = filt('highshelf', 3200, 0.7, e.shelfDb);
    tail.connect(shelf);
    this.level = gain(0);
    this.shiftG = gain(1);
    this.out = gain(e.gain * 0.3);
    shelf.connect(this.level);
    this.level.connect(this.shiftG).connect(this.out).connect(dest);
    // intake: noise in a band that follows the revs, pulsed by the firing (the induction roar)
    const ns = c.createBufferSource();
    ns.buffer = noise; ns.loop = true;
    this.intakeBp = filt('bandpass', e.raspHz, 0.9);
    this.raspG = gain(0);
    this.pulseG = gain(0);
    this.banks[0].connect(this.pulseG).connect(this.raspG.gain);
    const ip = pan(e.banks === 2 ? 0 : e.width * 0.8);
    ns.connect(this.intakeBp).connect(this.raspG);
    (ip ? this.raspG.connect(ip) : this.raspG).connect(shelf); // through the warm shelf like the exhaust
    // turbo whistle and spool hiss, motor whine and gear whine sit outside the shift envelope (they spin down, not cut),
    // through one shared low-pass so none of them turns shrill
    const xtra = filt('lowpass', 5200, 0.6);
    xtra.connect(this.out);
    if ((e.turbo ?? 0) > 0) {
      this.turboOsc = osc('sine', e.turboHz![0]);
      this.turboG = gain(0);
      this.turboOsc.connect(this.turboG).connect(xtra);
    }
    if (e.spool > 0) {
      const sb = filt('bandpass', 3200, 1.1);
      const sl = filt('lowpass', 5200, 0.6);
      this.spoolG = gain(0);
      ns.connect(sb).connect(sl).connect(this.spoolG).connect(xtra);
    }
    if (e.whine) {
      this.whineOsc = osc('sine', f0 * (e.whineRatio ?? 6));
      this.whineG = gain(0);
      this.whineOsc.connect(this.whineG).connect(xtra);
    }
    if (e.gearWhine > 0) {
      this.gearOsc = osc('triangle', 600);
      this.gearG = gain(0);
      const gl = filt('lowpass', 3800, 0.7);
      this.gearOsc.connect(gl).connect(this.gearG).connect(xtra);
    }
    const all: Src[] = [...this.banks, ns];
    for (const o of [this.sub, this.lfo, this.turboOsc, this.whineOsc, this.gearOsc]) if (o) all.push(o);
    if (!e.lite) {
      // tyre squeal: a wobbling tone plus filtered hiss, warm (no glassy top)
      this.squealOsc = osc('triangle', 980);
      const vib = osc('sine', 6.5);
      const vibG = gain(40);
      vib.connect(vibG).connect(this.squealOsc.frequency);
      const sq = c.createBufferSource();
      sq.buffer = noise; sq.loop = true; sq.loopStart = 0.31;
      const sqBp = filt('bandpass', 2300, 2.2);
      const sqLp = filt('lowpass', 3400, 0.7);
      const sqToneG = gain(0.55), sqNoiseG = gain(0.8);
      this.squealG = gain(0);
      this.squealOsc.connect(sqToneG).connect(sqLp);
      sq.connect(sqBp).connect(sqNoiseG).connect(sqLp);
      sqLp.connect(this.squealG).connect(dest);
      all.push(this.squealOsc, vib, sq);
    }
    for (const s of all) {
      this.srcs.add(s);
      s.addEventListener('ended', () => this.srcs.delete(s));
    }
  }

  /** The exhaust: one resonant pipe, or (dual pipes) two of different lengths, left and right. */
  private pipeBody(input: AudioNode): AudioNode {
    const c = this.c, e = this.e;
    const comb = (ms: number, fb: number): [AudioNode, AudioNode] => {
      const sum = c.createGain();
      const dl = c.createDelay(0.05); dl.delayTime.value = Math.max(0.003, ms / 1000);
      const damp = c.createBiquadFilter(); damp.type = 'lowpass'; damp.frequency.value = lerp(1600, 3200, e.layer); damp.Q.value = 0.5;
      const g = c.createGain(); g.gain.value = fb;
      sum.connect(dl).connect(damp).connect(g).connect(sum);
      const o = c.createGain(); o.gain.value = 1 - 0.55 * fb;
      sum.connect(o);
      return [sum, o];
    };
    const [ms, fb] = e.pipe;
    const C = c as { createChannelSplitter?: unknown; createChannelMerger?: unknown };
    if (e.dualPipe && typeof C.createChannelSplitter === 'function' && typeof C.createChannelMerger === 'function') {
      const merge = c.createChannelMerger(2);
      const [la, lo] = comb(ms, fb), [ra, ro] = comb(ms * 1.17, fb * 0.92);
      if (e.banks === 2) {
        const split = c.createChannelSplitter(2);
        input.connect(split);
        split.connect(la, 0); split.connect(ra, 1);
      } else { input.connect(la); input.connect(ra); }
      lo.connect(merge, 0, 0); ro.connect(merge, 0, 1);
      return merge;
    }
    const [a, o] = comb(ms, fb);
    input.connect(a);
    return o;
  }

  start(t = this.c.currentTime) {
    for (const s of this.srcs) s.start(t);
    this.lastSet = t;
    this.level.gain.setValueAtTime(0, t);
    this.level.gain.setTargetAtTime(0.6, t, 0.05);
    return this;
  }

  /** Follow the engine at context time t (call each frame, or ahead of time for a scripted rev). */
  set(s: EngineInput, t = this.c.currentTime) {
    if (this.stopped || t >= this.endAt) return;
    const e = this.e;
    const dt = this.lastT < 0 ? 0.016 : clamp(t - this.lastT, 0, 0.5);
    this.lastT = t;
    this.lastSet = Math.max(this.lastSet, t);
    const thr = clamp(s.throttle);
    const nitro = !!s.nitro;
    if (s.gear !== undefined) {
      if (this.lastGear >= 0 && s.gear > this.lastGear) this.upshift(t);
      else if (this.lastGear >= 0 && s.gear < this.lastGear) this.downshift(t);
      this.lastGear = s.gear;
    }
    const sinceBlip = t - this.blipT;
    const blip = sinceBlip >= 0 && sinceBlip < 0.6 ? this.blipAmt * Math.min(1, sinceBlip / 0.05) * Math.exp(-Math.max(0, sinceBlip - 0.05) / 0.1) : 0;
    const fr = clamp(s.frac + blip, 0, 1.05);
    const f0 = firingHz(e, fr) * (s.pitch ?? 1);
    const tc = 0.022;
    for (const o of this.banks) o.frequency.setTargetAtTime(f0 / this.kf, t, tc);
    if (this.sub && this.subG) {
      this.sub.frequency.setTargetAtTime(f0 * e.subRatio, t, tc);
      this.subG.gain.setTargetAtTime(e.sub * (1 - 0.6 * clamp(fr)) * (nitro ? 1.3 : 1), t, 0.05);
    }
    const depth = Math.min(0.85, e.lope * (1 - clamp(fr)) ** 1.5 * (1 - 0.4 * thr));
    if (this.lfo && this.lfoG) {
      this.lfo.frequency.setTargetAtTime(clamp(f0 * e.lopeRatio, 2, 40), t, 0.05);
      this.lfoG.gain.setTargetAtTime(depth, t, 0.05);
    }
    this.am.gain.setTargetAtTime(1 - (this.lfo ? depth : 0), t, 0.05);
    // boost fills the engine out (more charge, more bark) as well as whistling
    this.pre.gain.setTargetAtTime((0.45 + 0.9 * thr) * (nitro ? 1.3 : 1) * (1 + 0.35 * (e.turbo ?? 0) * this.boost), t, 0.03);
    const cam = e.vtec && fr > e.vtec ? 1.45 : 1;
    this.lp.frequency.setTargetAtTime(Math.min(5600, lerp(e.cut[0], e.cut[1], clamp(fr)) * (0.5 + 0.5 * thr) * cam * (nitro ? 1.15 : 1)), t, 0.03);
    // the exhaust's resonance relaxes as it opens up: a honk at low revs, never a whistle at the top
    this.lp.Q.setTargetAtTime(lerp(e.q, Math.min(e.q, 0.8), clamp(fr) ** 1.5), t, 0.05);
    const rasp = e.rasp * (0.15 + 0.85 * thr) * (0.3 + 0.7 * clamp(fr)) * cam * 0.5;
    this.raspG.gain.setTargetAtTime(rasp, t, 0.03);
    this.pulseG.gain.setTargetAtTime(rasp * clamp(e.induct * 1.4, 0, 0.95), t, 0.03);
    this.intakeBp.frequency.setTargetAtTime(e.raspHz * (0.65 + 0.6 * clamp(fr)), t, 0.04);
    const stutter = s.limiter ? (Math.floor(t * 30) % 2 ? 0.5 : 1) : 1;
    const body = e.fire === 'electric' ? (0.12 + 0.88 * clamp(fr)) * (0.5 + 0.5 * thr) : (0.55 + 0.45 * thr) * (0.75 + 0.35 * clamp(fr));
    this.level.gain.setTargetAtTime(body * stutter * (nitro ? 1.12 : 1), t, s.limiter ? 0.006 : 0.03);
    if (e.misfire && thr < 0.5 && Math.random() < e.misfire * 0.12 * (1 - clamp(fr)) * (dt / 0.016)) this.dip(t, 0.15, 0.045);
    // turbo: spools with load, whistles and hisses, and dumps on the lift
    const spool = thr * clamp(fr);
    this.boost += (spool - this.boost) * (1 - Math.exp(-dt / (spool > this.boost ? 0.32 : 0.12)));
    const tb = e.turbo ?? 0;
    if (this.turboOsc && this.turboG) {
      this.turboOsc.frequency.setTargetAtTime(lerp(e.turboHz![0], e.turboHz![1], this.boost), t, 0.08);
      this.turboG.gain.setTargetAtTime(Math.min(1.2, tb) ** 0.8 * this.boost ** 1.6 * 0.5 * (nitro ? 1.25 : 1), t, 0.06);
    }
    if (this.spoolG) this.spoolG.gain.setTargetAtTime(Math.min(1.2, e.spool) * this.boost ** 1.6 * 0.4 * (0.4 + 0.6 * thr), t, 0.06);
    const lifted = this.lastThr > 0.6 && thr < 0.3;
    if (lifted && tb > 0 && this.boost > 0.3) this.blowOff(t);
    if (lifted && (e.crackle ?? 0) > 0 && fr > 0.4) this.crackle(t + 0.05, 2 + Math.round(4 * (e.crackle ?? 0) * fr), 0.3 + 0.35 * (e.crackle ?? 0));
    this.lastThr = thr;
    this.lastFr = fr;
    if (this.whineOsc && this.whineG && e.whine) {
      this.whineOsc.frequency.setTargetAtTime(Math.min(7000, f0 * (e.whineRatio ?? 6)), t, tc);
      this.whineG.gain.setTargetAtTime(e.whine * 0.028 * (0.3 + 0.7 * clamp(fr)) * (0.4 + 0.6 * thr) * (nitro ? 1.7 : 1), t, 0.05);
    }
    if (this.gearOsc && this.gearG) {
      const rpm = Math.max(e.idle, fr * e.redline);
      this.gearOsc.frequency.setTargetAtTime(Math.min(4200, (rpm / 60) * (26 + 3 * Math.max(0, this.lastGear))), t, tc);
      this.gearG.gain.setTargetAtTime(e.gearWhine * 0.14 * (0.25 + 0.75 * clamp(fr)) * (0.35 + 0.65 * thr), t, 0.05);
    }
    if (this.squealG && this.squealOsc) {
      const slip = clamp(s.slip ?? 0);
      this.squealG.gain.setTargetAtTime(0.085 * slip ** 1.2, t, slip > 0.05 ? 0.03 : 0.08);
      this.squealOsc.frequency.setTargetAtTime(900 + 320 * slip, t, 0.1);
    }
  }

  /** Ignition cut, the crack and thump, a dog-box clack, a blow-off on turbo cars and a crackle on hot engines. */
  upshift(t: number) {
    const e = this.e;
    this.dip(t, e.shiftDepth, e.shiftHold);
    if (e.fire === 'electric') { this.thump(t, 150, 80, 0.07, 0.1); return; } // the motor gearbox: a soft clunk
    this.thump(t, 190 + 60 * e.crack, 85, 0.065, 0.14 + 0.2 * e.crack);
    this.burst(t, 0.045 + 0.02 * e.crack, 0.12 + 0.2 * e.crack, 480 + 900 * e.crack, 'lowpass');
    if (e.clack > 0) this.burst(t + 0.004, 0.018, 0.05 + 0.08 * e.clack, 1500, 'bandpass', 3);
    if ((e.turbo ?? 0) > 0.25 && this.boost > 0.3) this.blowOff(t + 0.01);
    if ((e.crackle ?? 0) > 0.2) this.crackle(t + 0.03, 1 + Math.round(3 * (e.crackle ?? 0)), 0.18);
  }

  /** Throttle blip on a downshift: a rev-matched flare and an overrun crackle. */
  downshift(t: number) {
    const e = this.e;
    this.blipT = t;
    this.blipAmt = 0.2 + 0.12 * e.u + 0.05 * e.ug;
    if (e.clack > 0) this.burst(t, 0.018, 0.05 + 0.06 * e.clack, 1300, 'bandpass', 3);
    this.burst(t, 0.04, 0.08, 800, 'lowpass');
    if ((e.crackle ?? 0) > 0) this.crackle(t + 0.14, 2 + Math.round(3 * (e.crackle ?? 0)), 0.35);
  }

  /**
   * How the player's shift was judged (sfx.shift forwards it): a clean shift snaps (a crisp crack, a bang on a
   * tuned car), an early one bogs, a late one bounces off the limiter first, a missed one grinds.
   */
  shiftGrade(grade: ShiftGrade, t = this.c.currentTime) {
    if (this.stopped || t >= this.endAt) return;
    const e = this.e;
    if (grade === 'clean') {
      if (e.fire !== 'electric' && e.crack > 0.35) this.thump(t + 0.025, 170, 80, 0.05, 0.12 * e.crack);
    } else if (grade === 'early') {
      this.dip(t + 0.02, 0.5, 0.13);
      this.thump(t + 0.02, 140, 70, 0.12, 0.12);
    } else if (grade === 'late') {
      for (let k = 0; k < 3; k++) this.dip(t + k * 0.035, 0.35, 0.012);
      this.thump(t + 0.1, 160, 75, 0.1, 0.15);
    } else if (grade === 'missed') {
      this.dip(t, 0.4, 0.16);
      this.burst(t, 0.16, 0.1, 1100, 'bandpass', 4);
    }
  }

  /** A rev flare at time t (for scripted revs and the pre-launch). */
  blip(t: number, amt = 0.25) { this.blipT = t; this.blipAmt = amt; }

  private dip(t: number, to: number, hold: number) {
    const g = this.shiftG.gain;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(to, t, 0.006);
    g.setTargetAtTime(1, t + hold, 0.03);
  }

  private track(s: Src, end: number) {
    this.srcs.add(s);
    s.addEventListener('ended', () => this.srcs.delete(s));
    s.stop(Math.min(end, this.endAt));
  }

  private burst(t: number, dur: number, vol: number, hz: number, type: BiquadFilterType, q = 0.8) {
    if (this.stopped || t >= this.endAt) return;
    const c = this.c;
    const src = c.createBufferSource();
    src.buffer = this.noise;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = hz; f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.out);
    src.start(t, Math.random() * 0.5);
    this.track(src, t + dur + 0.02);
  }

  /** A low, falling sine thump (the drivetrain taking up, the body of a bang). */
  private thump(t: number, f0: number, f1: number, dur: number, vol: number) {
    if (this.stopped || t >= this.endAt || vol <= 0) return;
    const c = this.c;
    const o = c.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.out);
    o.start(t);
    this.track(o, t + dur + 0.02);
  }

  /**
   * Overrun crackle: n pops over `span` seconds, densest at the start — one noise source and one thump oscillator
   * for the whole run (each pop is a gain spike), so a long burble costs no more than one pop.
   */
  crackle(t: number, n: number, span: number) {
    if (this.stopped || t >= this.endAt || n <= 0) return;
    const c = this.c, e = this.e;
    const lvl = (0.22 + 0.22 * clamp(e.crackle ?? 0, 0, 1.4) + 0.12 * e.u + 0.12 * e.tn) * (0.75 + 0.5 * clamp(this.lastFr));
    const src = c.createBufferSource(); src.buffer = this.noise; src.loop = true;
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 650 + 650 * e.crack + 300 * Math.random(); f.Q.value = 0.7;
    const g = c.createGain(); g.gain.value = 0;
    const th = c.createOscillator(); th.type = 'sine'; th.frequency.value = 90;
    const tg = c.createGain(); tg.gain.value = 0;
    const p = !e.lite && typeof (c as { createStereoPanner?: unknown }).createStereoPanner === 'function' ? c.createStereoPanner() : null;
    let at = t;
    for (let i = 0; i < n; i++) {
      at = Math.max(at + 0.012, t + span * (i / Math.max(1, n)) ** 1.25 + Math.random() * 0.03);
      const a = lvl * (0.5 + 0.5 * Math.random());
      g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(a, at + 0.0015); g.gain.setTargetAtTime(0, at + 0.0015, 0.005 + 0.008 * Math.random());
      th.frequency.setValueAtTime(170 + 90 * Math.random(), at); th.frequency.exponentialRampToValueAtTime(80, at + 0.035);
      tg.gain.setValueAtTime(0, at); tg.gain.linearRampToValueAtTime(a * 0.8, at + 0.002); tg.gain.setTargetAtTime(0, at + 0.002, 0.012);
      if (p) p.pan.setValueAtTime((Math.random() - 0.5) * (0.3 + e.width), at);
    }
    const end = at + 0.09;
    src.connect(f).connect(g);
    th.connect(tg);
    if (p) { g.connect(p); tg.connect(p); p.connect(this.out); } else { g.connect(this.out); tg.connect(this.out); }
    src.start(t, Math.random() * 0.5); th.start(t);
    this.track(src, end); this.track(th, end);
  }

  /** Overrun pops (kept for callers): n short, low bangs spread over a third of a second. */
  pops(t: number, n: number) { this.crackle(t, n, 0.32); }

  /** Turbo blow-off: a falling whoosh (Mako) or a chattering flutter (Vexa, or any big turbo). */
  blowOff(t: number) {
    if (this.stopped || t >= this.endAt) return;
    const c = this.c, e = this.e;
    const lvl = (0.1 + 0.14 * clamp(e.turbo ?? 0, 0, 1.2) + 0.06 * e.ut) * this.boost;
    this.boost *= 0.3;
    if (lvl <= 0.005) return;
    const src = c.createBufferSource(); src.buffer = this.noise; src.loop = true;
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.3;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3600; lp.Q.value = 0.5;
    const g = c.createGain();
    let end: number;
    if (e.bov === 'flutter') {
      // compressor surge: the air chatters back through the turbo, slowing as it goes
      f.frequency.setValueAtTime(2300, t); f.frequency.exponentialRampToValueAtTime(1100, t + 0.3);
      g.gain.setValueAtTime(0, t);
      let at = t;
      for (let k = 0; k < 7; k++) {
        const a = lvl * (1 - k * 0.11);
        g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(a, at + 0.006); g.gain.setTargetAtTime(0, at + 0.008, 0.008);
        at += 0.032 + k * 0.006;
      }
      end = at + 0.05;
    } else {
      f.frequency.setValueAtTime(2800, t); f.frequency.exponentialRampToValueAtTime(650, t + 0.32);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(lvl, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.36);
      end = t + 0.38;
    }
    src.connect(f).connect(lp).connect(g).connect(this.out);
    src.start(t, Math.random() * 0.4);
    this.track(src, end);
  }

  /** Fade out and stop every source (nothing keeps sounding). */
  stop(t = this.c.currentTime, release = 0.2) {
    const end = t + release + 0.05;
    if (this.stopped && end >= this.endAt) return; // an earlier stop (e.g. stopPreview cutting a scripted rev) wins
    const again = this.stopped;
    this.stopped = true;
    this.endAt = end;
    for (const g of [this.out.gain, this.squealG?.gain]) { if (!g) continue; g.cancelScheduledValues(t); g.setTargetAtTime(0, t, Math.max(0.01, release / 4)); }
    for (const s of this.srcs) { try { s.stop(end); } catch { /* not started or already stopped */ } }
    if (again) return;
    this.banks[0].addEventListener('ended', () => { try { this.out.disconnect(); this.squealG?.disconnect(); } catch { /* gone */ } });
    this.onStop?.();
  }

  /** Sources not yet ended (for tests). */
  get liveSources() { return this.srcs.size; }
}

/** A keyframe of a scripted rev: [seconds, rpm fraction, throttle, slip?, gear?]. Linear in between (gear steps). */
export type RevKey = [number, number, number, number?, number?];

/** Schedule a whole rev script at 60 Hz starting at t0; returns its end time. */
export function runScript(v: EngineVoice, t0: number, keys: RevKey[], step = 1 / 60): number {
  const end = keys[keys.length - 1][0];
  let k = 0;
  for (let s = 0; s <= end + 1e-6; s += step) {
    while (k < keys.length - 2 && s > keys[k + 1][0]) k++;
    const a = keys[k], b = keys[Math.min(k + 1, keys.length - 1)];
    const w = b[0] > a[0] ? clamp((s - a[0]) / (b[0] - a[0])) : 1;
    const gear = (w >= 1 ? b[4] : a[4]) ?? a[4];
    v.set({ frac: lerp(a[1], b[1], w), throttle: lerp(a[2], b[2], w), slip: lerp(a[3] ?? 0, b[3] ?? 0, w), gear }, t0 + s);
  }
  v.lastSet = t0 + end;
  return t0 + end;
}

/** The Mechanic Shop / reveal rev: idle, a quick blip, a pull through one upshift (so the shift crack, blow-off and
 *  gear whine of a build are heard), lift with crackle, settle. */
export function showcaseRev(seconds = 2.6): RevKey[] {
  const s = seconds / 2.6;
  return [
    [0, 0.0, 0.1, 0, 0], [0.3 * s, 0.0, 0.1, 0, 0], [0.4 * s, 0.42, 1, 0, 0], [0.55 * s, 0.12, 0, 0, 0], [0.68 * s, 0.1, 0.2, 0, 0],
    [1.12 * s, 0.9, 1, 0, 0], [1.16 * s, 0.66, 1, 0, 1], [1.62 * s, 0.95, 1, 0, 1], [1.72 * s, 0.96, 1, 0, 1], [1.82 * s, 0.6, 0, 0, 1],
    [2.3 * s, 0.08, 0.05, 0, 1], [2.6 * s, 0.02, 0.05, 0, 1],
  ];
}
