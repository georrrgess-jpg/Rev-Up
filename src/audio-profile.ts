// Engine sound profiles (pure: no Web Audio). Owned by the Audio workstream; tests read it directly.
//
// A profile is a car's engine voice (audio-voices.ts) resolved for one build:
//   class (richness)  from the car's price class: cheap cars get one simple, modest layer; expensive cars get two
//                     stereo exhaust banks, more harmonics, dual pipes and a longer, smoother body.
//   engine part       hotter cam and freer flow: more harmonics, sharper pulses, more drive and lope, a higher rev
//                     ceiling, a brighter top end, more crackle.
//   Tune-up stages    exhaust and intake work: a louder, more resonant pipe, a bigger intake roar, more overrun crackle.
//   turbo part        a whistle that climbs with the tier, spool hiss, a bigger blow-off (a flutter on the lift).
//   transmission part quicker, crisper shifts, a dog-box clack, and straight-cut gear whine on a race box.
// The firing pulses and their harmonic spectrum (one engine cycle = two crank turns) are computed here too, so the
// synth only has to load them into an oscillator.
import { carById, TUNE_PRICE, TUNE_STAGES, type CarId } from './data/tables';
import { drivetrainFor } from './data/drivetrain';
import { engineFor, type EngineSpec, type FirePattern } from './audio-voices';

export type PartQuality = 'std' | 'polished' | 'mint';
export interface PartLike { t: number; q?: PartQuality }

/** The rest of a build that changes the sound (beyond the engine and turbo parts). */
export interface VoiceExtras {
  /** Tune-up stage 0..TUNE_STAGES (exhaust and intake work). */
  tune?: number;
  /** The fitted transmission. */
  trans?: PartLike | null;
  /** A lighter voice (rival engines): one merged bank, no stereo split, no gear whine or tyre squeal. */
  lite?: boolean;
  /** Class override 0..1 (a rival's look voices a cheaper or dearer car than its pace class). */
  rich?: number;
}

export type BlowOff = 'none' | 'whoosh' | 'flutter';

export interface ResolvedEngine extends EngineSpec {
  car: string;
  idle: number;
  redline: number;
  /** Engine upgrade 0..1.2 (fitted engine tier against the car's cap, plus quality). */
  u: number;
  /** Turbo upgrade 0..1.2. */
  ut: number;
  /** Tune-up 0..1 (stage / TUNE_STAGES). */
  tn: number;
  /** Transmission upgrade 0..1.2. */
  ug: number;
  /** Price class 0 (Tapeback) … 1 (Tempest). */
  rich: number;
  /** Layering after upgrades (class plus build): drives harmonics, width and body. */
  layer: number;
  fire: FirePattern;
  banks: 1 | 2;
  pulse: number;
  rough: number;
  pipe: [number, number];
  induct: number;
  /** Pitch at the redline relative to stock (a hotter engine revs out further). */
  revMul: number;
  /** Harmonics in the firing wave (per engine cycle). */
  harmonics: number;
  /** Stereo spread of the two banks 0..1. */
  width: number;
  /** Dual exhaust pipes of different lengths (stereo body). */
  dualPipe: boolean;
  /** Top-end shelf (dB above 3.2 kHz, always a cut: warm, never shrill). */
  shelfDb: number;
  /** Turbo spool hiss level. */
  spool: number;
  bov: BlowOff;
  /** Straight-cut gear whine level (0 = a road box). */
  gearWhine: number;
  /** Shift cut: how far the engine drops and for how long (a quick box cuts shorter and cleaner). */
  shiftDepth: number;
  shiftHold: number;
  /** Ignition-cut crack on an upshift (0 soft thunk … 1 a hard bang). */
  crack: number;
  /** A dog-box clack on every shift. */
  clack: number;
  lite: boolean;
}

const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const hash = (s: string, k: number) => {
  let h = 2166136261 ^ k;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return ((h >>> 0) % 10000) / 10000;
};

/** How upgraded a part is for this car: 0 stock (nothing fitted) … 1 at the car's cap, a little more for Polished / Mint. */
export function upgradeLevel(car: string, part?: PartLike | null): number {
  if (!part || part.t <= 0) return 0;
  let cap = 10;
  try { cap = carById(car as CarId)?.cap ?? 10; } catch { /* unknown id */ }
  const base = clamp(part.t / Math.max(1, cap));
  const bonus = part.q === 'mint' ? 0.16 : part.q === 'polished' ? 0.08 : 0;
  return Math.min(1.2, base + bonus);
}

/** A car's price class 0..1 from its Tune-up price (the game's own price ladder: $120 Tapeback … $12,000 Tempest). */
export function carClass(car: string): number {
  const p = TUNE_PRICE[car as CarId];
  if (!p) return 0.5;
  return clamp(Math.log(p / 120) / Math.log(12000 / 120));
}

/** One exhaust pulse over the engine cycle: where it falls (crank degrees, 0..720), which bank, how strong. */
export interface Pulse { deg: number; bank: 0 | 1; amp: number }

/** Where each cylinder's exhaust pulse falls over one cycle, by firing pattern. Deterministic per car. */
export function firingPulses(e: Pick<ResolvedEngine, 'cyl' | 'fire' | 'banks' | 'rough' | 'car'>): Pulse[] {
  const n = e.cyl;
  const jit = (k: number) => (hash(e.car, 101 + k) - 0.5) * 2;
  let base: { deg: number; bank: 0 | 1 }[];
  switch (e.fire) {
    case 'crossplane': // V8 1-8-4-3-6-5-7-2 at 90°: odd cylinders on the left bank — each bank fires unevenly
      base = [1, 8, 4, 3, 6, 5, 7, 2].map((cyl, i) => ({ deg: i * 90, bank: (cyl % 2 ? 0 : 1) as 0 | 1 }));
      break;
    case 'boxer': // flat four, even firing but unequal headers: every other pulse arrives late
      base = Array.from({ length: n }, (_, i) => ({ deg: (720 * i) / n + (i % 2 ? 22 : 0), bank: (i % 2) as 0 | 1 }));
      break;
    default: // even firing (inline, flat-plane V8, V10, V12, rotary): banks alternate
      base = Array.from({ length: n }, (_, i) => ({ deg: (720 * i) / n, bank: (e.banks === 2 ? i % 2 : 0) as 0 | 1 }));
  }
  return base.map((p, i) => ({ deg: p.deg + e.rough * 9 * jit(i), bank: p.bank, amp: 1 + e.rough * jit(40 + i) }));
}

/**
 * Harmonic amplitudes of one bank's pulse train (bank -1 = the whole engine), per engine cycle: [real, imag] for
 * createPeriodicWave. Each pulse is a sharp onset with a decay of `pulse` crank degrees; the whole is tilted by `tilt`
 * above the firing harmonic and odd firing orders get `odd` extra. Unevenness puts energy below and between the firing
 * harmonics: that is the burble.
 */
export function cycleSpectrum(e: ResolvedEngine, bank: -1 | 0 | 1 = -1): { real: Float32Array<ArrayBuffer>; imag: Float32Array<ArrayBuffer> } {
  const N = e.harmonics;
  const real = new Float32Array(N + 1);
  const imag = new Float32Array(N + 1);
  const kf = e.cyl / 2; // the firing harmonic (per cycle)
  if (e.fire === 'electric') {
    // motor orders: a clean fundamental, a few weak orders and slot harmonics; the second "bank" is the other axle
    // a stronger motor (engine part) adds orders: more of the inverter's song comes through
    const orders: [number, number][] = [[1, 1], [2, 0.28], [3, 0.12], [6, 0.2], [12, 0.06], [4, 0.12 * e.u], [9, 0.07 * e.u], [18, 0.04 * e.layer]];
    for (const [m, a] of orders) { const k = Math.round(kf * m); if (k <= N) imag[k] = a * (bank === 1 ? 0.9 : 1); }
    return { real, imag };
  }
  const pulses = firingPulses(e).filter((p) => bank < 0 || p.bank === bank);
  const tau = (e.pulse / 720) * 2 * Math.PI; // pulse decay in cycle radians
  for (let k = 1; k <= N; k++) {
    let re = 0, im = 0;
    for (const p of pulses) { const ph = (-k * p.deg * Math.PI) / 360; re += p.amp * Math.cos(ph); im += p.amp * Math.sin(ph); }
    // one-pole pulse shape 1 / (1 + i k tau)
    const d = 1 + (k * tau) ** 2;
    const pr = 1 / d, pi = -(k * tau) / d;
    let r = re * pr - im * pi, i = re * pi + im * pr;
    const m = k / kf;
    let w = m > 1 ? m ** -(e.tilt * 0.78) : 1;
    if (Math.abs(m - Math.round(m)) < 1e-6 && Math.round(m) % 2 === 1) w *= 1 + e.odd;
    r *= w; i *= w;
    // above the second firing order the pipe smears the phases (the spectrum stays, the spikes go): a rounder,
    // less peaky wave that drives the shaper evenly instead of clipping on every pulse
    if (m > 2) {
      const mag = Math.hypot(r, i);
      const ph = Math.atan2(i, r) + (hash(e.car, 500 + k + 1000 * (bank + 1)) - 0.5) * 2 * Math.PI * clamp((m - 2) / 3);
      r = mag * Math.cos(ph); i = mag * Math.sin(ph);
    }
    real[k] = r; imag[k] = i;
  }
  return { real, imag };
}

/** The voice of this car with this build. `voice` (a rival's look) swaps the timbre for another ENGINES entry; pitch
 *  still follows this car's tach. Upgrades add harmonics, cam lope, crackle, whistle, gear whine and body. */
export function resolveEngine(car: string, engine?: PartLike | null, turbo?: PartLike | null, voice?: string, extras: VoiceExtras = {}): ResolvedEngine {
  const base = engineFor(voice ?? car);
  const d = drivetrainFor(car as CarId);
  const u = upgradeLevel(car, engine);
  const ut = upgradeLevel(car, turbo);
  const ug = upgradeLevel(car, extras.trans);
  const tn = clamp((extras.tune ?? 0) / TUNE_STAGES);
  const rich = extras.rich ?? carClass(car);
  const lite = !!extras.lite;
  const layer = clamp(rich + 0.18 * u + 0.08 * tn);
  const fire = base.fire ?? 'even';
  const electric = fire === 'electric';
  const turboLevel = (base.turbo ?? 0) * (1 + 0.4 * u) + 0.45 * ut * (base.turbo ? 0.5 : 1);
  const crackle = electric ? 0 : Math.min(1.5, (base.crackle ?? 0) + 0.55 * u + 0.6 * tn);
  const banks: 1 | 2 = lite ? 1 : (base.banks ?? 1);
  return {
    ...base,
    car: voice ?? car, idle: d.idle, redline: d.redline, u, ut, tn, ug, rich, layer, lite,
    fire, banks,
    tilt: base.tilt - 0.4 * u - 0.1 * tn,
    drive: base.drive * (1 + 1.0 * u + 0.25 * tn),
    lope: Math.min(0.75, base.lope + (electric ? 0 : 0.2 * u * (base.cyl >= 6 ? 1 : 0.6))),
    crackle,
    rasp: base.rasp * (1 + 0.5 * u + 0.9 * tn),
    cut: [base.cut[0] * (1 + 0.3 * u), Math.min(5400, base.cut[1] * (1 + 0.45 * u + 0.25 * tn))],
    turbo: turboLevel,
    whine: base.whine ? base.whine * (1 + 0.35 * u) : base.whine,
    turboHz: base.turboHz ? [base.turboHz[0] * (1 + 0.2 * ut), Math.min(4800, base.turboHz[1] * (1 + 0.2 * ut))] : [2000 + 700 * ut, Math.min(4800, 3600 + 1200 * ut)],
    gain: base.gain * (1 + 0.1 * u + 0.16 * tn),
    // firing pattern and body
    pulse: Math.max(2.5, (base.pulse ?? 10) * (1 - 0.3 * clamp(u))),
    rough: (base.rough ?? 0.08) * lerp(1.3, 0.6, rich) * (base.cyl >= 8 && !electric ? 1 + 0.5 * u : 1),
    pipe: [Math.max(3, (base.pipe?.[0] ?? 5)), Math.min(0.64, (base.pipe?.[1] ?? 0.3) + 0.16 * tn + 0.04 * u)],
    induct: electric ? 0 : (base.induct ?? 0.2) * (1 + 0.5 * u + 1.2 * tn),
    revMul: 1 + 0.07 * clamp(u),
    harmonics: Math.round(lerp(48, 200, layer)),
    width: lite ? 0 : clamp((banks === 2 ? 0.22 : 0.08) + 0.5 * layer, 0, 0.8),
    dualPipe: !lite && layer >= 0.55,
    shelfDb: -lerp(9, 6, layer) + 1.5 * tn, // a freer exhaust barks a little brighter (still a cut)
    spool: (base.turbo ?? 0) > 0 || ut > 0 ? 0.25 + 0.6 * ut + 0.3 * (base.turbo ?? 0) : 0,
    bov: turboLevel <= 0 || electric ? 'none' : base.flutter || ut >= 0.75 ? 'flutter' : 'whoosh',
    gearWhine: lite ? 0 : clamp((base.gearWhine ?? 0) + Math.max(0, ug - 0.45) * 1.6, 0, 1),
    shiftDepth: lerp(0.3, 0.14, clamp(ug)),
    shiftHold: lerp(0.075, 0.035, clamp(ug)),
    crack: electric ? 0 : clamp(0.15 + 0.35 * tn + 0.25 * u + 0.25 * crackle),
    clack: clamp((ug - 0.3) * 1.4),
  };
}

/** A single number for how layered a voice is (tests: expensive cars and upgraded builds are richer). */
export function voiceRichness(e: ResolvedEngine): number {
  return e.harmonics / 200 + e.width + (e.dualPipe ? 0.5 : 0) + (e.banks === 2 ? 0.3 : 0) + e.formants.length * 0.1 + e.shelfDb / 20 + e.pipe[1];
}

/** Firing frequency (Hz) at a fraction of the redline (with the build's rev ceiling). */
export const firingHz = (e: { idle: number; redline: number; cyl: number; revMul?: number }, frac: number) =>
  (Math.max(e.idle, frac * e.redline * (1 + ((e.revMul ?? 1) - 1) * frac * frac)) / 60) * (e.cyl / 2);
