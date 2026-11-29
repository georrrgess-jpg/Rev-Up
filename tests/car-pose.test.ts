// 1.17 Car Mastery (art): the race body pose — launch squat, upshift settle, nitro surge — read from a real race sim.
import { describe, expect, it } from 'vitest';
import { RaceSim } from '../src/core/race';
import { PoseRig, type CarPose } from '../src/render/carPose';
import { RACE, carById, eventById } from '../src/data/tables';
import { buildStats } from './ladder';

const nitroOf = (r: { nitroLeft: number; finishTime: number | null }) => (r.nitroLeft > 0 && r.finishTime === null ? 1 : 0);

/** Drive one race at a render rate of `fps`, recording the player's pose with the sim time and events. */
function run(fps: number, nitroAt = 3) {
  const e = eventById('maple-mile');
  const sim = new RaceSim({ eventId: e.id, seed: 7, player: { name: 'p', car: 'muscle', stats: buildStats({ car: 'muscle', tiers: [4, 4, 4], tune: 0, label: '' }, e.partCap), paint: '#fff', perfectMul: carById('muscle').perfectMul }, nitroCharges: 2, shift: 'clean' });
  const rig = new PoseRig();
  const out: { t: number; gear: number; nitro: boolean; p: CarPose }[] = [];
  const dt = 1 / fps;
  let acc = 0, fired = false;
  while (sim.t < 6) {
    acc += dt;
    while (acc >= RACE.dt) { sim.step(RACE.dt); acc -= RACE.dt; }
    if (!fired && sim.t >= nitroAt) { fired = true; sim.tapNitro(); }
    rig.update(dt, sim, nitroOf);
    out.push({ t: sim.t, gear: sim.player.gear, nitro: sim.player.nitroLeft > 0, p: rig.of(sim.player)! });
  }
  return out;
}

describe('race body pose', () => {
  it('squats at launch: nose up, rear tyres loaded', () => {
    const tr = run(60);
    const launch = tr.filter((f) => f.t < 0.6);
    expect(Math.max(...launch.map((f) => f.p.pitch))).toBeGreaterThan(0.025);
    expect(Math.max(...launch.map((f) => f.p.load))).toBeGreaterThan(0.6);
  });

  it('dips the nose on an upshift, then rebounds and settles', () => {
    const tr = run(60);
    const i = tr.findIndex((f, k) => k > 0 && f.gear > tr[k - 1].gear);
    expect(i).toBeGreaterThan(0);
    const before = tr[i - 1].p.pitch;
    const after = tr.slice(i, i + 12).map((f) => f.p.pitch); // 0.2 s
    expect(Math.min(...after)).toBeLessThan(before - 0.01);
    // settled again within ~0.6 s
    const late = tr.slice(i + 30, i + 40).map((f) => f.p.pitch);
    expect(Math.max(...late) - Math.min(...late)).toBeLessThan(0.01);
  });

  it('surges on nitro: nose lift and a little stretch', () => {
    const tr = run(60, 3);
    const i = tr.findIndex((f) => f.nitro);
    const win = tr.slice(i, i + 20);
    expect(Math.max(...win.map((f) => f.p.stretch))).toBeGreaterThan(0.01);
    expect(Math.max(...win.map((f) => f.p.pitch))).toBeGreaterThan(tr[i - 1].p.pitch + 0.008);
  });

  it('sits level between the moments (the race then draws the plain, cheapest sprite)', () => {
    const tr = run(60);
    expect(tr.filter((f) => f.t > 1 && f.p.pitch === 0 && f.p.stretch === 0).length).toBeGreaterThan(60);
  });

  it('is frame-rate independent and bounded', () => {
    const a = run(30), b = run(120);
    for (const t of [0.3, 1.5, 3.2, 4.5]) {
      const pa = a.find((f) => f.t >= t)!.p, pb = b.find((f) => f.t >= t)!.p;
      expect(Math.abs(pa.pitch - pb.pitch), `t=${t}`).toBeLessThan(0.008);
    }
    for (const f of b) { expect(Math.abs(f.p.pitch)).toBeLessThanOrEqual(0.07); expect(f.p.stretch).toBeLessThanOrEqual(0.05); }
  });
});
