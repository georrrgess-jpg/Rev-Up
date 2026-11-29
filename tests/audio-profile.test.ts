// 1.15 Sound & Style: engine profiles per car and per build (pure), firing patterns, the Doppler shift, and the
// layered voice running and stopping cleanly on a stand-in for Web Audio (with stereo, splitter and merger nodes).
import { describe, expect, it } from 'vitest';
import { ENGINES } from '../src/audio-voices';
import { carClass, cycleSpectrum, firingPulses, resolveEngine, voiceRichness, type PartLike } from '../src/audio-profile';
import { EngineVoice, runScript, showcaseRev } from '../src/audio-engine';
import { dopplerShift } from '../src/audio-race';
import { CARS, TUNE_PRICE, TUNE_STAGES, type CarId } from '../src/data/tables';
import { RIVAL_LOOKS } from '../src/data/rivalCars';

const PLAYABLE = CARS.filter((c) => c.enabled !== false).map((c) => c.id);
const capOf = (car: CarId) => CARS.find((c) => c.id === car)!.cap;

/** Each step of a ladder is at least the one before (or at most, for `down`). */
function monotone(xs: number[], down = false) {
  for (let i = 1; i < xs.length; i++) {
    if (down) expect(xs[i]).toBeLessThanOrEqual(xs[i - 1] + 1e-9);
    else expect(xs[i]).toBeGreaterThanOrEqual(xs[i - 1] - 1e-9);
  }
}

describe('engine profiles', () => {
  it('every car id (and every rival look) has its own engine profile, never the fallback', () => {
    for (const c of CARS) {
      expect(ENGINES[c.id], c.id).toBeTruthy();
      const e = resolveEngine(c.id);
      expect(e.harmonics).toBeGreaterThan(0);
      expect(e.pipe[0]).toBeGreaterThanOrEqual(3); // a feedback delay never shorter than one render quantum
    }
    for (const look of Object.values(RIVAL_LOOKS)) expect(ENGINES[look.voice], look.id).toBeTruthy();
  });

  it('the firing patterns: a cross-plane V8 lopes per bank, a flat-plane V8 and a V10 fire each bank evenly', () => {
    const gaps = (car: string, bank: 0 | 1) => {
      const e = resolveEngine(car);
      const d = firingPulses({ ...e, rough: 0 }).filter((p) => p.bank === bank).map((p) => p.deg).sort((a, b) => a - b);
      return d.map((x, i) => ((d[(i + 1) % d.length] - x) + 720) % 720 || 720);
    };
    expect(new Set(gaps('muscle', 0)).size).toBeGreaterThan(1); // 270 180 90 180
    expect(new Set(gaps('super', 0))).toEqual(new Set([180]));
    expect(new Set(gaps('vireo', 1))).toEqual(new Set([144]));
    expect(new Set(gaps('sovereign', 0))).toEqual(new Set([120]));
    // the lope is in the spectrum: a cross-plane bank has far more energy below its firing harmonic
    const below = (car: string) => {
      const e = resolveEngine(car);
      const { real, imag } = cycleSpectrum(e, 0);
      const kf = e.cyl / 2;
      let lo = 0, at = 0;
      for (let k = 1; k <= 2 * kf; k++) { const m = Math.hypot(real[k], imag[k]); if (k % (kf / 2) === 0 && k >= kf / 2) at += m; else lo += m; }
      return lo / at;
    };
    expect(below('muscle')).toBeGreaterThan(3 * below('super'));
  });

  it('the Tempest is electric: no pulses below its motor orders, no crackle, no crack', () => {
    const e = resolveEngine('tempest', { t: 10, q: 'mint' }, null, undefined, { tune: 3 });
    expect(e.fire).toBe('electric');
    expect(e.crackle).toBe(0);
    expect(e.crack).toBe(0);
    expect(e.bov).toBe('none');
    const { imag } = cycleSpectrum(e, 0);
    expect(imag[1]).toBe(0); // nothing below the first motor order
  });

  it('the dearer the car, the richer the voice (class from the price ladder)', () => {
    const ranked = PLAYABLE.filter((c) => TUNE_PRICE[c]).sort((a, b) => TUNE_PRICE[a]! - TUNE_PRICE[b]!);
    monotone(ranked.map(carClass));
    expect(carClass('junker')).toBe(0);
    expect(carClass('tempest')).toBe(1);
    const cheap = ranked.slice(0, 4).map((c) => resolveEngine(c));
    const dear = ranked.slice(-4).map((c) => resolveEngine(c));
    const minDear = Math.min(...dear.map(voiceRichness)), maxCheap = Math.max(...cheap.map(voiceRichness));
    expect(minDear).toBeGreaterThan(maxCheap);
    for (const e of dear) {
      expect(e.dualPipe, e.car).toBe(true);
      expect(e.width, e.car).toBeGreaterThan(0.45);
      expect(e.harmonics, e.car).toBeGreaterThan(150);
      expect(e.shelfDb, e.car).toBeLessThan(0); // still warm on top
    }
    for (const e of cheap) {
      expect(e.harmonics, e.car).toBeLessThan(130);
      expect(e.dualPipe, e.car).toBe(false);
    }
  });

  it('every engine tier and quality step makes the voice hotter (monotonic), and upgrading a cheap car layers it up', () => {
    for (const car of PLAYABLE) {
      const ladder: (PartLike | null)[] = [null];
      for (let t = 1; t <= capOf(car); t++) ladder.push({ t, q: 'std' });
      ladder.push({ t: capOf(car), q: 'polished' }, { t: capOf(car), q: 'mint' });
      const es = ladder.map((p) => resolveEngine(car, p));
      monotone(es.map((e) => e.drive));
      monotone(es.map((e) => e.tilt), true);
      monotone(es.map((e) => e.cut[1]));
      monotone(es.map((e) => e.revMul));
      monotone(es.map((e) => e.harmonics));
      monotone(es.map((e) => e.pulse), true);
      monotone(es.map((e) => e.crackle ?? 0));
      monotone(es.map(voiceRichness));
      const [stock, top] = [es[0], es[es.length - 1]];
      expect(top.revMul, car).toBeGreaterThan(1.05);
      expect(top.drive / stock.drive, car).toBeGreaterThan(1.8);
      expect(top.harmonics, car).toBeGreaterThanOrEqual(Math.min(200, stock.harmonics + 10)); // up to the ceiling
    }
    expect(resolveEngine('junker', { t: 2, q: 'mint' }).harmonics).toBeGreaterThan(resolveEngine('junker').harmonics + 25);
  });

  it('turbo tiers whistle higher and louder, hiss more and blow off harder; a big turbo flutters', () => {
    for (const car of PLAYABLE) {
      const es = [null, ...Array.from({ length: capOf(car) }, (_, i) => ({ t: i + 1 }))].map((p) => resolveEngine(car, null, p));
      monotone(es.map((e) => e.turbo ?? 0));
      monotone(es.map((e) => e.spool));
      monotone(es.map((e) => e.turboHz![1]));
      expect(es[es.length - 1].turbo!, car).toBeGreaterThan((es[0].turbo ?? 0) + 0.2);
      if (es[0].fire !== 'electric') expect(es[es.length - 1].bov, car).toBe('flutter');
    }
    expect(resolveEngine('muscle').bov).toBe('none'); // a stock V8 has no turbo to dump
    expect(resolveEngine('muscle', null, { t: 1 }).bov).toBe('whoosh');
  });

  it('each Tune-up stage opens the exhaust and intake: a louder, more resonant pipe, more roar and crackle', () => {
    for (const car of PLAYABLE) {
      const es = Array.from({ length: TUNE_STAGES + 1 }, (_, s) => resolveEngine(car, null, null, undefined, { tune: s }));
      monotone(es.map((e) => e.pipe[1]));
      monotone(es.map((e) => e.gain));
      monotone(es.map((e) => e.rasp));
      monotone(es.map((e) => e.induct));
      monotone(es.map((e) => e.crack));
      monotone(es.map((e) => e.crackle ?? 0));
      const [a, b] = [es[0], es[TUNE_STAGES]];
      expect(b.pipe[1] - a.pipe[1], car).toBeGreaterThan(0.1);
      expect(b.rasp / a.rasp, car).toBeGreaterThan(1.5);
      if (a.fire !== 'electric') expect((b.crackle ?? 0) - (a.crackle ?? 0), car).toBeGreaterThan(0.4);
    }
  });

  it('transmission tiers shift quicker and crisper; a race box clacks and whines', () => {
    for (const car of PLAYABLE) {
      const es = [null, ...Array.from({ length: capOf(car) }, (_, i) => ({ t: i + 1 }))].map((p) => resolveEngine(car, null, null, undefined, { trans: p }));
      monotone(es.map((e) => e.shiftHold), true);
      monotone(es.map((e) => e.shiftDepth), true);
      monotone(es.map((e) => e.gearWhine));
      monotone(es.map((e) => e.clack));
      const top = es[es.length - 1];
      expect(top.gearWhine, car).toBeGreaterThan(0.5);
      expect(top.clack, car).toBeGreaterThan(0.5);
      expect(top.shiftHold, car).toBeLessThan(es[0].shiftHold * 0.6);
    }
    expect(resolveEngine('tuner').gearWhine).toBe(0); // a road box is quiet
    expect(resolveEngine('kestrelr').gearWhine).toBeGreaterThan(0); // the R's straight-cut box is not
  });

  it('rival voices are lighter: one bank, no stereo, no gear whine', () => {
    const e = resolveEngine('vireo', { t: 9 }, null, 'vireo', { lite: true, trans: { t: 9 } });
    expect(e.banks).toBe(1);
    expect(e.width).toBe(0);
    expect(e.dualPipe).toBe(false);
    expect(e.gearWhine).toBe(0);
  });
});

describe('Doppler', () => {
  it('a car closing in rises in pitch, one pulling away falls, and it stays within a few semitones', () => {
    expect(dopplerShift(-10, 8)).toBeGreaterThan(1.02); // behind and faster: coming at us
    expect(dopplerShift(10, 8)).toBeLessThan(0.98); // ahead and faster: going away
    expect(dopplerShift(10, -8)).toBeGreaterThan(1.02); // ahead and slower: we are closing on it
    expect(dopplerShift(0, 20)).toBeCloseTo(1); // alongside: no radial speed
    for (const dx of [-30, -3, 3, 30]) for (const dv of [-60, 60]) {
      const k = dopplerShift(dx, dv);
      expect(k).toBeGreaterThanOrEqual(0.86);
      expect(k).toBeLessThanOrEqual(1.16);
    }
  });
});

// ---- a stand-in for Web Audio with the nodes the layered voice uses (records starts and stops)
class Param {
  value: number;
  n = 0;
  constructor(v = 0) { this.value = v; }
  setValueAtTime() { this.n++; return this; }
  linearRampToValueAtTime() { this.n++; return this; }
  exponentialRampToValueAtTime(v: number) { if (v <= 0) throw new Error('exp ramp to 0'); this.n++; return this; }
  setTargetAtTime(v: number) { if (!Number.isFinite(v)) throw new Error(`non-finite target ${v}`); this.n++; return this; }
  cancelScheduledValues() { return this; }
}
class Node { outs: unknown[] = []; connect<T>(n: T): T { this.outs.push(n); return n; } disconnect() { this.outs = []; } }
class Src extends Node {
  startAt: number | null = null;
  stopAt: number | null = null;
  frequency = new Param(440); detune = new Param(0);
  type = 'sine'; buffer: unknown = null; loop = false; loopStart = 0;
  private ls: (() => void)[] = [];
  ended = false;
  constructor(ctx: Fake) { super(); ctx.sources.push(this); }
  start(t = 0) { if (this.startAt !== null) throw new Error('started twice'); this.startAt = t; }
  stop(t = 0) { if (this.startAt === null) throw new Error('stop before start'); this.stopAt = this.stopAt === null ? t : Math.min(this.stopAt, t); }
  setPeriodicWave() {}
  addEventListener(_: string, f: () => void) { this.ls.push(f); }
  fire() { for (const f of this.ls) f(); }
}
class Fake {
  currentTime = 0; sampleRate = 8000; sources: Src[] = []; nodes = 0;
  destination = new Node();
  private n<T>(x: T): T { this.nodes++; return x; }
  createOscillator() { return this.n(new Src(this)); }
  createBufferSource() { return this.n(new Src(this)); }
  createGain() { return this.n(Object.assign(new Node(), { gain: new Param(1) })); }
  createBiquadFilter() { return this.n(Object.assign(new Node(), { type: 'lowpass', frequency: new Param(350), Q: new Param(1), gain: new Param(0) })); }
  createWaveShaper() { return this.n(Object.assign(new Node(), { curve: null, oversample: 'none' })); }
  createDelay() { return this.n(Object.assign(new Node(), { delayTime: new Param(0) })); }
  createStereoPanner() { return this.n(Object.assign(new Node(), { pan: new Param(0) })); }
  createChannelSplitter() { return this.n(new Node()); }
  createChannelMerger() { return this.n(new Node()); }
  createPeriodicWave(real: Float32Array, imag: Float32Array) { if (real.length !== imag.length) throw new Error('wave'); return {}; }
  createBuffer(_c: number, n: number) { const d = new Float32Array(n); return { duration: n / this.sampleRate, getChannelData: () => d }; }
  advance(t: number) { this.currentTime = t; for (const s of this.sources) if (s.stopAt !== null && s.stopAt <= t && !s.ended) { s.ended = true; s.fire(); } }
}
const fake = () => { const c = new Fake(); return { c, ac: c as unknown as BaseAudioContext, dest: c.createGain() as unknown as AudioNode, noise: c.createBuffer(1, 8000) as unknown as AudioBuffer }; };

describe('the layered voice', () => {
  it('a full build (two banks, dual pipes, turbo, gear whine) races, shifts, crackles and stops with nothing left sounding', () => {
    const { c, ac, dest, noise } = fake();
    const e = resolveEngine('mako', { t: 9, q: 'mint' }, { t: 9 }, undefined, { tune: 3, trans: { t: 9 } });
    const v = new EngineVoice(ac, dest, noise, e);
    v.start(0);
    let gear = 0;
    for (let t = 0; t < 6; t += 1 / 60) {
      if (t > 1 && Math.floor(t) > gear) gear++;
      v.set({ frac: 0.5 + (t % 1) * 0.5, throttle: t % 1 < 0.05 ? 0 : 1, gear: t > 5 ? gear - 1 : gear, slip: t < 0.6 ? 0.9 : 0, nitro: t > 3 && t < 4, limiter: t > 4.5 && t < 4.8 }, t);
    }
    for (const g of ['clean', 'early', 'late', 'missed']) v.shiftGrade(g, 5.5);
    v.stop(6, 0.2);
    const n = c.sources.length;
    v.shiftGrade('clean', 6.1); v.upshift(6.1); v.crackle(6.1, 5, 0.3);
    expect(c.sources.length).toBe(n); // nothing after stop
    for (const s of c.sources) {
      expect(s.startAt).not.toBeNull();
      expect(s.stopAt!).toBeLessThanOrEqual(6 + 0.25 + 1e-9);
    }
    c.advance(7);
    expect(v.liveSources).toBe(0);
  });

  it('a crackle run costs two sources however many pops it has', () => {
    const { c, ac, dest, noise } = fake();
    const v = new EngineVoice(ac, dest, noise, resolveEngine('gt', null, null, undefined, { tune: 3 }));
    v.start(0);
    const before = c.sources.length;
    v.crackle(0.5, 12, 0.6);
    expect(c.sources.length - before).toBe(2);
    v.stop(2, 0.1);
  });

  it('the player voice stays modest in nodes; a rival voice is lighter still', () => {
    const count = (car: string, lite: boolean) => {
      const { c, ac, dest, noise } = fake();
      new EngineVoice(ac, dest, noise, resolveEngine(car, { t: 10, q: 'mint' }, { t: 10 }, undefined, { tune: 3, trans: { t: 10 }, lite }));
      return { nodes: c.nodes, sources: c.sources.length };
    };
    const full = count('sovereign', false), lite = count('sovereign', true);
    expect(full.sources).toBeLessThanOrEqual(12);
    expect(full.nodes).toBeLessThanOrEqual(60);
    expect(lite.sources).toBeLessThanOrEqual(6);
    expect(lite.nodes).toBeLessThan(full.nodes * 0.6);
  });

  it('the Mechanic Shop rev pulls through an upshift, so the shift and blow-off of a build are heard', () => {
    const keys = showcaseRev(2.6);
    expect(keys.some((k) => k[4] === 1)).toBe(true);
    const { c, ac, dest, noise } = fake();
    const v = new EngineVoice(ac, dest, noise, resolveEngine('hothatch', { t: 4 }, { t: 4 }, undefined, { trans: { t: 4 } }));
    v.start(0);
    const before = c.sources.length;
    const end = runScript(v, 0, keys);
    expect(end).toBeCloseTo(2.6);
    expect(c.sources.length).toBeGreaterThan(before + 3); // the shift's thump, crack, clack, blow-off and pops
    v.stop(end, 0.3);
  });
});
