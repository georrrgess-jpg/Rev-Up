// Smooth racing (1.14, the "car jolts forwards and backwards in the Stock Cup" report). Measured headless on bend-heavy
// events with the race screen's own frame loop (tests/raceFrames.ts: a fixed-step sim under a jittery or slow frame
// clock, frames drawn between the last two sim steps, the real race camera):
// (a) the player's car moves on screen smoothly through every braking zone — bounded speed and acceleration in screen
//     pixels, no back-and-forth rocking — and the world scrolls evenly at any frame rate;
// (b) the physics never steps the car's acceleration at a braking zone, a downshift, a shift's torque cut or a bog;
// (c) the lever in a stock-class race: Tune-ups count there, and a car 0.6 s behind gains a real, measurable amount;
// (d) the finish explanation never suggests a lever that can't help in that race.
import { describe, expect, it } from 'vitest';
import { LADDER_BUILDS, buildStats, probeEvent } from './ladder';
import { accelSteps, brakingZones, drive, judder, screenMotion, type Clock } from './raceFrames';
import { RaceCamera, type CamInput } from '../src/ui/raceCamera';
import { RaceSim, SMOOTH, runRace, type RaceSetup, type ShiftPolicy } from '../src/core/race';
import { explainFinish } from '../src/core/circuit';
import { computeLoadout } from '../src/core/loadout';
import { newGame, type GameState, type Part } from '../src/core/state';
import { RACE, TUNE_STAGES, carById, eventById, type CarId } from '../src/data/tables';

const COURSES: [string, number][] = [['stock-cup', 0], ['stock-cup', 1], ['cliff-esses', 1], ['canyon-stage', 1], ['corniche', 0]];
const setupFor = (id: string, bi: number, tune = 0): RaceSetup => {
  const b = { ...LADDER_BUILDS[id][bi], tune };
  const e = eventById(id);
  return { eventId: id, seed: 707, player: { name: 'p', car: b.car, stats: buildStats(b, e.partCap), paint: '#fff', perfectMul: carById(b.car).perfectMul }, nitroCharges: 2 };
};
const camera = () => { const c = new RaceCamera(); return (i: CamInput) => c.update(i); };

describe('smooth racing: the car on screen', () => {
  it('moves smoothly through every braking zone and downshift (no snap, no rocking), at 60 fps, on a busy phone and at 4× slowdown', () => {
    const rows: string[] = [];
    for (const [id, bi] of COURSES) for (const clock of ['steady', 'phone', 'slow'] as Clock[]) {
      const { frames, steps } = drive(setupFor(id, bi), camera(), { clock });
      const end = frames[frames.length - 1].t - 1; // (the finish-line camera stops on purpose: the car blasts through)
      const zones = brakingZones(steps);
      expect(zones.length, id).toBeGreaterThan(0);
      for (const [s0, s1] of zones) {
        const m = screenMotion(frames, steps[s0].t - 0.3, Math.min(end, steps[s1].t + 1.2));
        const at = `${id} ${clock} zone at ${steps[s0].t.toFixed(1)} s`;
        // before 1.14: up to 2,850 px/s and 189,000 px/s² (a one-frame snap of 35 px), 2–10 rocks per zone
        expect(m.maxSpeed, at).toBeLessThan(150);
        expect(m.maxAccel, at).toBeLessThan(1500);
        expect(m.rocks, at).toBe(0);
        rows.push(`${at}: range ${m.range.toFixed(0)} px, ≤${m.maxSpeed.toFixed(0)} px/s, ≤${m.maxAccel.toFixed(0)} px/s²`);
      }
      const race = screenMotion(frames, 1.2, end);
      expect(race.rocks, `${id} ${clock}`).toBe(0);
      expect(race.maxAccel, `${id} ${clock}`).toBeLessThan(2500); // (nitro surges and pass close-ups included)
      // the world scrolls with the car's own speed every frame (before: frames with 0 or 2 sim steps, up to 100% off)
      expect(judder(frames.filter((f) => f.t > 1)).worst, `${id} ${clock}`).toBeLessThan(0.06);
    }
    console.log(rows.slice(0, 12).join('\n'));
  });

  it('the camera follows a step in its target without overshoot, the same at any frame rate', () => {
    const run = (dt: number) => {
      const c = new RaceCamera();
      const base: CamInput = { W: 390, H: 844, dt, racers: [{ id: 'player', x: 100, v: 30, isPlayer: true }, { id: 'r', x: 100, v: 30, isPlayer: false }], playerLen: 4.3, playerDepth: 1.04, room: 0, length: 2000, countdown: 0, simT: 5, finished: false, holding: false, drama: false, reduced: false, foe: null, zoneEta: Infinity, surge: 0, vGauge: 80 };
      const us: number[] = [];
      for (let t = 0; t < 4; t += dt) {
        const x = 100 + 30 * t;
        // the rival jumps 12 m ahead at 1 s: the framing target steps
        const v = c.update({ ...base, racers: [{ id: 'player', x, v: 30, isPlayer: true }, { id: 'r', x: x + (t > 1 ? 12 : 0), v: 30, isPlayer: false }] });
        us.push(v.u);
      }
      return us;
    };
    for (const dt of [1 / 60, 1 / 30, 1 / 12]) {
      const us = run(dt);
      const final = us[us.length - 1];
      const start = us[Math.floor(0.9 / dt)];
      const dir = Math.sign(final - start);
      // monotonic toward the new framing, never past it
      for (let k = Math.floor(1 / dt) + 1; k < us.length; k++) {
        expect(Math.sign(us[k] - us[k - 1]) * dir, `dt ${dt}`).toBeGreaterThanOrEqual(-1e-9);
        expect((us[k] - final) * dir, `dt ${dt}`).toBeLessThanOrEqual(1e-6);
      }
    }
  });
});

describe('smooth racing: the physics', () => {
  it('never steps the acceleration at a braking zone, a downshift, a torque cut or a bog (any shifting)', () => {
    const limit = Math.max(4, SMOOTH.jerk * RACE.dt * 1.1); // m/s² per sim step (before 1.14: 18–39 at a brake, 10–25 off it, 10–18 at a cut)
    for (const [id, bi] of COURSES) for (const shift of ['clean', 'ordinary', 'missed'] as ShiftPolicy[]) {
      const { steps } = drive(setupFor(id, bi), camera(), { shift });
      const a = accelSteps(steps.filter((s) => s.t > 1));
      const at = `${id} ${shift} ${JSON.stringify(a)}`;
      expect(a.brakeOn, at).toBeLessThanOrEqual(limit);
      expect(a.brakeOff, at).toBeLessThanOrEqual(limit);
      expect(a.down, at).toBeLessThanOrEqual(limit);
      expect(a.cut, at).toBeLessThanOrEqual(limit);
      expect(a.bog, at).toBeLessThanOrEqual(limit);
      expect(a.other, at).toBeLessThanOrEqual(limit); // (only the nitro's ignition kick is left as a step, on purpose)
    }
  });

  it('downshifts: only for a real slow-down, spaced out, and never straight into an automatic upshift', () => {
    for (const [id, bi] of COURSES) for (const shift of ['clean', 'ordinary', 'missed'] as ShiftPolicy[]) {
      const sim = new RaceSim({ ...setupFor(id, bi), shift, analysis: false });
      const p = sim.player;
      let g = 0, lastDown = -9, zoneV0 = 0, zone = false;
      while (!sim.done && p.finishTime === null) {
        const v = p.v;
        sim.step();
        if (p.braking && !zone) { zone = true; zoneV0 = v; }
        if (!p.braking && zone && sim.t - p.brakeT > 0.3) zone = false;
        const at = `${id} ${shift} t=${sim.t.toFixed(2)}`;
        if (p.gear < g) {
          expect(sim.t - lastDown, at).toBeGreaterThan(2.4);
          expect(1 - p.brakeTo / zoneV0, at).toBeGreaterThan(0.2);
          lastDown = sim.t;
        }
        if (p.gear > g && shift !== 'clean') expect(sim.t - lastDown, `${at}: upshift right after a downshift`).toBeGreaterThan(1);
        g = p.gear;
      }
    }
  });
});

// ---------------------------------------------------------------- the stock-class lever

const part = (id: number, f: Part['f'], t: number): Part => ({ id, f, t, q: 'std' });
function stockState(car: CarId, tune: number, tier = 6): GameState {
  const s = newGame(0);
  s.owned = [...new Set([...s.owned, car])];
  s.activeCar = car;
  (s.installed ??= {})[car] = { engine: part(901, 'engine', tier), tires: part(902, 'tires', tier), turbo: part(903, 'turbo', tier) };
  (s.tune ??= {})[car] = tune;
  return s;
}

describe('stock-class races: Tune-ups are the lever', () => {
  it('Tune-ups count in a stock-class race (parts stay capped; Build Sheets and Overbuilt stay off)', () => {
    const cap = eventById('stock-cup').partCap!;
    const a = computeLoadout(stockState('tourer', 0), 'tourer', undefined, cap).stats;
    const b = computeLoadout(stockState('tourer', TUNE_STAGES), 'tourer', undefined, cap).stats;
    expect(b.top / a.top).toBeCloseTo(1.06, 5);
    expect(b.grip / a.grip).toBeCloseTo(1.06, 5);
    expect(b.over).toBeUndefined();
    // a T6 part still runs as T4
    expect(computeLoadout(stockState('tourer', 0, 6), 'tourer', undefined, cap).stats.top).toBeCloseTo(computeLoadout(stockState('tourer', 0, 4), 'tourer', undefined, cap).stats.top, 6);
  });

  it('a Stock Cup Altamar 0.6–0.8 s behind gains a real amount from three Tune-ups — and wins only if it also drives clean', () => {
    const [alt] = LADDER_BUILDS['stock-cup'];
    const before = probeEvent('stock-cup', alt, 'clean', 'perfect', 6);
    const after = probeEvent('stock-cup', { ...alt, tune: 3 }, 'clean', 'perfect', 6);
    console.log(`Stock Cup, Altamar, clean + Perfect: untuned ${before.time.toFixed(2)} s (${before.gap.toFixed(2)} s behind, ${before.wins}/6 wins) → 3 Tune-ups ${after.time.toFixed(2)} s (${after.gap.toFixed(2)} s, ${after.wins}/6 wins)`);
    expect(before.gap).toBeGreaterThan(0.5);
    expect(before.wins).toBe(0);
    expect(before.time - after.time).toBeGreaterThan(0.5);
    expect(after.wins).toBeGreaterThanOrEqual(5);
    // Tune-ups alone don't buy the win: a tuned car driven poorly still loses
    expect(probeEvent('stock-cup', { ...alt, tune: 3 }, 'ordinary', 'late', 6).wins).toBe(0);
  });
});

// ---------------------------------------------------------------- explaining a stock-class finish

describe('explainFinish never suggests a lever that cannot help', () => {
  const outcome = (s: GameState, car: CarId, shift: ShiftPolicy, eventId = 'stock-cup') => {
    const e = eventById(eventId);
    const st = computeLoadout(s, car, undefined, e.partCap).stats;
    return runRace({ eventId, seed: 101, player: { name: 'You', car, stats: st, paint: '#fff', perfectMul: carById(car).perfectMul }, nitroCharges: 2 }, 'perfect', shift);
  };

  it('a stock race: parts at the cap and Tune-ups left → a Tune-up, never a better part', () => {
    const s = stockState('tourer', 0, 6);
    const o = outcome(s, 'tourer', 'clean');
    expect(o.place).toBeGreaterThan(1);
    const x = explainFinish(o, s);
    const a = x.suggestion.action;
    expect(a?.kind === 'fit' || a?.kind === 'upgrade', x.suggestion.text).toBe(false);
    if (a?.kind !== 'shift' && a?.kind !== 'boost') expect(a?.kind, x.suggestion.text).toBe('tune');
    expect(x.suggestion.text).not.toMatch(/stronger build|better (Engine|Tires|Turbo)|merge or order/);
  });

  it('a stock race, fully tuned with every part at the cap → no part and no Tune-up: driving or another car', () => {
    for (const shift of ['clean', 'ordinary', 'missed'] as ShiftPolicy[]) {
      const s = stockState('tourer', TUNE_STAGES, 6);
      const o = outcome(s, 'tourer', shift);
      const x = explainFinish(o, s);
      const a = x.suggestion.action;
      expect(['fit', 'upgrade', 'tune'].includes(a?.kind ?? ''), `${shift}: ${x.suggestion.text}`).toBe(false);
      expect(x.suggestion.text, shift).not.toMatch(/stronger build|Tune-up stage|better (Engine|Tires|Turbo)|merge or order/);
    }
  });

  it('a stock race with a part below the cap may suggest that part, at the cap tier', () => {
    const s = stockState('tourer', TUNE_STAGES, 6);
    s.installed!.tourer!.tires = part(904, 'tires', 2);
    const o = outcome(s, 'tourer', 'clean');
    const x = explainFinish(o, s);
    const a = x.suggestion.action;
    if (a?.kind === 'upgrade') expect(a.tier).toBeLessThanOrEqual(eventById('stock-cup').partCap!);
  });
});
