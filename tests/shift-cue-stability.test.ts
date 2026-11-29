// 1.17 Car Mastery balance: the shift cue through braking zones and downshifts, at 30 and 60 fps, on every car.
// - stable: what the gauge shows (the marker shape: none / outline / SHIFT / LATE / BRAKING) never flickers — no state
//   that shows for under STABLE_S and then returns to the one before it;
// - fair on a phone: a tap made for a green the player saw lands clean when it arrives up to SHIFT.latencyS later
//   (touch latency + a slow frame), even if the window closed or braking began in between; and the cue does not change
//   from green to anything a tap is judged worse on inside the last ~150 ms before such a tap, unless the tap is
//   still judged on the green.
import { describe, expect, it } from 'vitest';
import { RaceSetup, RaceSim, SHIFT, ShiftPolicy } from '../src/core/race';
import { statsFor } from '../src/core/loadout';
import { shiftMarker } from '../src/ui/clusterModel';
import { DRIVETRAINS } from '../src/data/drivetrain';
import { CarId, Family, RACE, TIER_STAT, carById } from '../src/data/tables';
import type { Part } from '../src/core/state';

const STABLE_S = 0.15;
const CARS = (Object.keys(DRIVETRAINS) as CarId[]).filter((c) => c !== 'hyper' && carById(c).enabled !== false);
/** Bend-heavy courses with braking zones and downshifts (and one sprint). */
const EVENTS = ['cliff-esses', 'canyon-stage', 'corniche', 'foundry-final', 'yard-sprint'];

const build = (car: CarId) => {
  const t = Math.min(carById(car).cap, TIER_STAT.length - 1);
  const eq: Partial<Record<Family, Part>> = { engine: { id: 1, f: 'engine', t, q: 'std' }, tires: { id: 2, f: 'tires', t, q: 'std' }, turbo: { id: 3, f: 'turbo', t, q: 'std' } };
  return statsFor(car, eq);
};
const setup = (eventId: string, car: CarId, shift: ShiftPolicy = 'manual', nitroCharges = 2): RaceSetup =>
  ({ eventId, seed: 7, player: { name: 'You', car, stats: build(car), paint: '#fff', perfectMul: carById(car).perfectMul }, nitroCharges, shift, analysis: false });

interface Seen { t: number; shape: string; id: number; braking: boolean; cue: string }

/**
 * A live race on a frame clock: each frame steps the sim, then the HUD reads the shift marker (exactly as the gauge
 * does). The player taps `react` s after first seeing green (or `tapLateInGreen`: just before the green they see ends),
 * and the tap arrives `latency` s later (touch + frame). Perfect nitro inside each zone.
 */
export function liveRace(eventId: string, car: CarId, fps: number, react: number, latency: number) {
  const sim = new RaceSim(setup(eventId, car));
  const seen: Seen[] = [];
  const taps: { at: number; sawAt: number; grade: string; id: number }[] = [];
  let acc = 0, now = 0, pending: { at: number; sawAt: number; id: number } | null = null, lastId = -1;
  while (!sim.done && sim.player.finishTime === null && now < 80) {
    const dt = 1 / fps;
    now += dt; acc += dt;
    while (acc >= RACE.dt - 1e-9) {
      if (sim.charges > 0 && sim.player.nitroLeft <= 0) { const { active } = sim.windowState(); if (active && !sim.usedWindows.has(active.segIndex)) sim.tapNitro(); }
      sim.step(); acc -= RACE.dt;
      // a tap arrives between frames, on the sim as it stands
      if (pending && sim.t >= pending.at) {
        const g = sim.tapShift();
        if (sim.player.finishTime === null) taps.push({ at: sim.t, sawAt: pending.sawAt, grade: String(g), id: pending.id });
        pending = null;
      }
    }
    const a = sim.attempt;
    const m = shiftMarker(a, sim.shiftCue(), { topGear: sim.topGear() });
    // (after the line the cue is off for good: not a flicker)
    if (sim.player.finishTime === null) seen.push({ t: sim.t, shape: m.shape, id: a.id, braking: sim.player.braking, cue: a.cue });
    if (!pending && m.shape === 'bracket' && a.id !== lastId) { lastId = a.id; pending = { at: sim.t + react + latency, sawAt: sim.t, id: a.id }; }
  }
  return { sim, seen, taps };
}

/** Marker flickers: a shape shown for under STABLE_S between two frames of the same other shape. */
export function flickers(seen: Seen[]) {
  const runs: { shape: string; t0: number; t1: number; id: number }[] = [];
  for (const s of seen) {
    const r = runs[runs.length - 1];
    if (r && r.shape === s.shape && r.id === s.id) r.t1 = s.t; else runs.push({ shape: s.shape, t0: s.t, t1: s.t, id: s.id });
  }
  const out: string[] = [];
  for (let i = 1; i + 1 < runs.length; i++) {
    const r = runs[i];
    const next = runs[i + 1].t0;
    // within one shift attempt (a gear change opens a new one: the next gear's light is a new cue, not a flicker)
    if (runs[i - 1].id !== r.id || runs[i + 1].id !== r.id) continue;
    if (runs[i - 1].shape === runs[i + 1].shape && next - r.t0 < STABLE_S) out.push(`${runs[i - 1].shape}→${r.shape}→${runs[i + 1].shape} @${r.t0.toFixed(2)}s (${((next - r.t0) * 1000).toFixed(0)} ms)`);
  }
  return out;
}

describe('1.17 shift cue: stable through braking, fair on a phone', () => {
  it('the gauge never flickers inside a shift attempt — through braking zones and downshifts, every car, 30 and 60 fps', () => {
    const bad: string[] = [];
    let zones = 0;
    for (const fps of [30, 60]) for (const car of CARS) for (const ev of EVENTS) {
      const r = liveRace(ev, car, fps, 0.25, 0.06);
      const f = flickers(r.seen);
      if (f.length) bad.push(`${fps}fps ${car} ${ev}: ${f.join(', ')}`);
      // inside one braking zone the marker changes at most twice (e.g. SHIFT → BRAKING, or BRAKING → the next window)
      let inZone = false, changes = 0, prev = '';
      for (const s of r.seen) {
        if (s.braking && !inZone) { inZone = true; changes = 0; zones++; }
        else if (!s.braking && inZone) { inZone = false; if (changes > 2) bad.push(`${fps}fps ${car} ${ev}: ${changes} cue changes in one braking zone @${s.t.toFixed(2)}`); }
        if (inZone && prev && s.shape !== prev) changes++;
        prev = s.shape;
      }
    }
    expect(zones).toBeGreaterThan(200);
    expect(bad).toEqual([]);
  });

  it('a tap for a green the player saw lands clean with 60–90 ms of touch latency, late in the window or as braking begins', () => {
    const bad: string[] = [];
    let n = 0;
    for (const fps of [30, 60]) for (const lat of [0.06, 0.09]) for (const car of CARS) for (const ev of EVENTS) {
      // decided 0.25 s after the green appeared (or, for the late-in-the-window player, just before it closes)
      for (const react of [0.25, 0.32]) {
        const r = liveRace(ev, car, fps, react, lat);
        for (const t of r.taps) {
          n++;
          // the decision was made on a green: the cue the player saw at (arrival − latency) was green
          const sawGreen = r.seen.some((x) => x.id === t.id && x.cue === 'green' && x.t >= t.at - lat - 1 / fps - 1e-9 && x.t <= t.at + 1e-9);
          if (sawGreen && t.grade !== 'clean') bad.push(`${fps}fps +${lat * 1000}ms react ${react}s ${car} ${ev}: ${t.grade} @${t.at.toFixed(2)}`);
        }
      }
    }
    expect(n).toBeGreaterThan(1000);
    expect(bad).toEqual([]);
  });

  it('the allowance is only latency: a tap well after the green closed is still late, and a tap while braking (past it) is a hold', () => {
    const sim = new RaceSim(setup('yard-sprint', 'hothatch', 'manual', 0));
    while (sim.shiftCue() !== 'green') sim.step();
    while (sim.shiftCue() === 'green') sim.step();
    const closed = sim.t;
    while (sim.t - closed < SHIFT.latencyS + 0.05) sim.step();
    expect(sim.shiftCue()).toBe('late');
    expect(sim.tapShift()).toBe('late');
    // just inside the allowance: judged on the green
    const s2 = new RaceSim(setup('yard-sprint', 'hothatch', 'manual', 0));
    while (s2.shiftCue() !== 'green') s2.step();
    while (s2.shiftCue() === 'green') s2.step();
    expect(s2.shiftCue()).toBe('late');
    expect(s2.tapShift()).toBe('clean');
  });
});
