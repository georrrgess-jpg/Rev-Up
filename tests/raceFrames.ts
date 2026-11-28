// Headless frame driver for the live race (tests/race-camera.test.ts): steps a RaceSim the way the race screen does
// (a fixed-step accumulator under a real frame clock, with frame-time jitter and slow-phone spikes), draws each frame's
// positions the way the screen does (interpolated between the last two sim steps) and runs the race camera on them, so
// the car's on-screen motion and the physics trace can be measured without a browser.
import { RaceSim, type RaceSetup, type ShiftPolicy } from '../src/core/race';
import { makeRng } from '../src/core/rng';
import { RACE } from '../src/data/tables';
import { drivetrainFor } from '../src/data/drivetrain';
import { carLengthM } from '../src/render/car';
import { NitroFx } from '../src/render/nitroFx';
import type { CamInput, CamView } from '../src/ui/raceCamera';

export interface Frame { t: number; dt: number; x: number; v: number; gear: number; braking: boolean; camX: number; ppm: number; sx: number; steps: number }
export interface Step { t: number; v: number; a: number; gear: number; braking: boolean; cut: number; bog: number; down: boolean; up: boolean }
export type Clock = 'steady' | 'phone' | 'slow';

/** Frame times (s): a 60 Hz display with timestamp jitter, a busy phone, or a 4×-throttled phone with spikes. */
export function frameTimes(clock: Clock, seed = 7) {
  const rng = makeRng(seed);
  return () => {
    const u = rng();
    if (clock === 'steady') return 1 / 60 + (u - 0.5) * 0.004;
    if (clock === 'phone') return u < 0.08 ? 1 / 30 : 1 / 60 + (u - 0.5) * 0.006;
    return u < 0.05 ? 0.07 : 0.024 + rng() * 0.018;
  };
}

export type CameraFn = (inp: CamInput) => CamView;

export interface DriveOpts { clock?: Clock; interpolate?: boolean; shift?: ShiftPolicy; nitro?: boolean; W?: number; H?: number }

/** Race one event on a frame clock, with a camera; returns per-frame and per-step traces. */
export function drive(setup: RaceSetup, camera: CameraFn, o: DriveOpts = {}) {
  const sim = new RaceSim({ ...setup, shift: o.shift ?? 'clean', analysis: false });
  const W = o.W ?? 390, H = o.H ?? 844;
  const next = frameTimes(o.clock ?? 'steady');
  const fx = new NitroFx(false, false);
  const frames: Frame[] = [];
  const steps: Step[] = [];
  let acc = 0, t = 0, prev = sim.racers.map((r) => r.x), lastGear = 0;
  let vPrev = 0, dramaT = 0, dramaFoe: string | null = null, lastOrder = '';
  const lane = 3; // the player's lane (raceScreen LANE_OF[0])
  const depth = 0.86 + lane * 0.06;
  while (!sim.done && t < 60) {
    const dt = Math.min(0.1, next());
    t += dt; acc += dt;
    let n = 0;
    while (acc >= RACE.dt && sim.player.finishTime === null) {
      prev = sim.racers.map((r) => r.x);
      if (o.nitro !== false && sim.charges > 0 && sim.player.nitroLeft <= 0) {
        const { active } = sim.windowState();
        if (active && !sim.usedWindows.has(active.segIndex)) sim.tapNitro();
      }
      const g0 = sim.player.gear;
      sim.step(RACE.dt);
      const p = sim.player;
      steps.push({ t: sim.t, v: p.v, a: (p.v - vPrev) / RACE.dt, gear: p.gear, braking: p.braking, cut: p.cut, bog: p.bogT ?? 0, down: p.gear < g0, up: p.gear > g0 });
      vPrev = p.v; acc -= RACE.dt; n++;
    }
    if (sim.player.finishTime !== null) break;
    fx.update(dt, sim, 1);
    const alpha = o.interpolate === false ? 1 : Math.min(1, acc / RACE.dt);
    const rx = sim.racers.map((r, k) => prev[k] + (r.x - prev[k]) * alpha);
    // overtakes trigger the pass close-up, as on the race screen
    if (sim.t > 2) {
      const order = sim.standings().map((r) => r.id).join('|');
      if (lastOrder && order !== lastOrder) {
        const before = lastOrder.split('|'), now = order.split('|');
        const me = now.indexOf('player'), was = before.indexOf('player');
        if (me !== was) { dramaT = 1.4; dramaFoe = me < was ? before[me] : now[me - 1]; }
      }
      lastOrder = order;
    }
    dramaT = Math.max(0, dramaT - dt);
    const racers = sim.racers.map((r, k) => ({ id: r.id, x: rx[k], v: r.v, isPlayer: r.isPlayer }));
    const foe = dramaT > 0 && dramaFoe ? racers.find((r) => r.id === dramaFoe) ?? null : null;
    const { next: zone } = sim.windowState();
    const p = sim.player;
    const view = camera({
      W, H, dt, racers, playerLen: carLengthM(p.car), room: fx.room, playerDepth: depth, length: sim.length, countdown: 0, simT: sim.t,
      finished: false, holding: false, drama: true, reduced: false, foe, zoneEta: zone && p.v > 1 ? (zone.start - p.x) / p.v : Infinity,
      surge: fx.surge, vGauge: drivetrainFor(p.car).gaugeMph / 2.23694,
    });
    frames.push({ t, dt, x: rx[0], v: p.v, gear: p.gear, braking: p.braking, camX: view.camX, ppm: view.ppm, sx: (rx[0] - view.camX) * view.ppm, steps: n });
    lastGear = p.gear;
  }
  void lastGear;
  return { sim, frames, steps };
}

/** Braking zones of the player, as [start, end] sim-step indices (contiguous braking steps, merged across short gaps). */
export function brakingZones(steps: Step[]): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < steps.length; i++) {
    if (!steps[i].braking) continue;
    const last = out[out.length - 1];
    if (last && steps[i].t - steps[last[1]].t < 0.3) last[1] = i; else out.push([i, i]);
  }
  return out;
}

/** On-screen motion of the player's car over a time span: range (px), largest per-frame move (px), largest second
 *  difference (px, the visible jerk) and direction reversals (moves of at least `eps` px that change sign). */
export function screenMotion(frames: Frame[], t0: number, t1: number, eps = 0.25) {
  const f = frames.filter((x) => x.t >= t0 && x.t <= t1);
  let lo = Infinity, hi = -Infinity, maxMove = 0, maxJerk = 0, reversals = 0, lastSign = 0;
  for (let k = 0; k < f.length; k++) {
    lo = Math.min(lo, f[k].sx); hi = Math.max(hi, f[k].sx);
    if (k > 0) {
      const d = f[k].sx - f[k - 1].sx;
      maxMove = Math.max(maxMove, Math.abs(d));
      if (Math.abs(d) >= eps) { const s = Math.sign(d); if (lastSign && s !== lastSign) reversals++; lastSign = s; }
    }
    if (k > 1) maxJerk = Math.max(maxJerk, Math.abs(f[k].sx - 2 * f[k - 1].sx + f[k - 2].sx));
  }
  return { range: f.length ? hi - lo : 0, maxMove, maxJerk, reversals };
}

/** World judder: how far each frame's scroll strays from the car's own speed (share; 0 = perfectly even). */
export function judder(frames: Frame[]) {
  let worst = 0, sum = 0, n = 0;
  for (let k = 1; k < frames.length; k++) {
    const moved = frames[k].x - frames[k - 1].x;
    const expect = frames[k].v * frames[k].dt;
    if (expect < 0.05) continue;
    const e = Math.abs(moved / expect - 1);
    worst = Math.max(worst, e); sum += e; n++;
  }
  return { worst, mean: n ? sum / n : 0 };
}

/** Largest change in the player's acceleration between two sim steps (m/s²) near the given kind of transition. */
export function accelSteps(steps: Step[]) {
  const out = { brakeOn: 0, brakeOff: 0, down: 0, cut: 0, bog: 0, any: 0 };
  for (let i = 2; i < steps.length; i++) {
    const da = Math.abs(steps[i].a - steps[i - 1].a);
    out.any = Math.max(out.any, da);
    if (steps[i].braking !== steps[i - 1].braking) { if (steps[i].braking) out.brakeOn = Math.max(out.brakeOn, da); else out.brakeOff = Math.max(out.brakeOff, da); }
    if (steps[i].down || steps[i - 1].down) out.down = Math.max(out.down, da);
    if ((steps[i].cut > 0) !== (steps[i - 1].cut > 0)) out.cut = Math.max(out.cut, da);
    if ((steps[i].bog > 0) !== (steps[i - 1].bog > 0)) out.bog = Math.max(out.bog, da);
  }
  return out;
}
