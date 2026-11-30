// 1.19 Instrument Clusters: every car has its own instrument; the needle is critically damped and frame-rate
// independent (no overshoot, no lag on a steady climb); the shift-light strip never runs ahead of the cue; the extras
// (boost, hybrid battery, live gap) behave.
import { describe, expect, it } from 'vitest';
import { CARS } from '../src/data/tables';
import { DESIGNS, boostStep, buildColour, clusterStyle, ersStep, needleStep, raceDelta, shiftLamps } from '../src/ui/clusterModel';

const SUPER = ['super', 'proto', 'vireo', 'mako', 'meridian', 'sovereign', 'tempest', 'stiletto', 'ardent', 'spectre', 'raijin', 'corsair', 'zephyr', 'nocturne', 'vortex'] as const; // 1.23: + the Supercar Six

/** Run the needle along a target path at a frame rate; returns the needle at the end and the worst overshoot. */
function run(fps: number, path: (t: number) => number, T = 1) {
  let x = path(0), v = 0, prev = path(0), over = 0;
  const dt = 1 / fps;
  for (let t = dt; t <= T + 1e-9; t += dt) {
    const to = path(t);
    [x, v] = needleStep(x, v, prev, to, dt);
    prev = to;
    if (t > 0.2) over = Math.max(over, to - x); // a step down: going below the new value would be overshoot
  }
  return { x, over };
}

describe('instrument clusters (1.19)', () => {
  it('every enabled car has its own design; the supercars all differ', () => {
    const enabled = CARS.filter((c) => c.enabled !== false);
    for (const c of enabled) expect(DESIGNS[c.id], c.id).toBeTruthy();
    const ids = enabled.map((c) => clusterStyle(c.id).design);
    expect(new Set(ids).size).toBe(ids.length);
    const sup = SUPER.map((c) => clusterStyle(c));
    expect(new Set(sup.map((s) => `${s.layout}|${s.tach}|${s.extra}|${s.bezel}`)).size).toBe(SUPER.length);
    // the flagship faces keep their names
    expect(clusterStyle('sovereign')).toMatchObject({ face: 'gold', bezel: 'gold', guilloche: true, extra: 'chrono' });
    expect(clusterStyle('tempest')).toMatchObject({ face: 'volt', extra: 'power', motor: true });
    expect(clusterStyle('junker').cracked).toBe(true);
    for (const c of enabled) { const s = clusterStyle(c.id); for (const col of [s.ink, s.glow, s.needle, ...s.dial]) expect(col, c.id).toMatch(/^#[0-9a-f]{6}$/i); }
  });

  it('the needle settles a jump without overshoot, identically at 30, 60 and 120 fps', () => {
    const step = (t: number) => (t < 0.2 ? 0.9 : 0.55); // a gear change
    const ends = [30, 60, 120].map((fps) => run(fps, step, 0.6));
    for (const e of ends) { expect(e.over).toBeLessThanOrEqual(1e-9); expect(Math.abs(e.x - 0.55)).toBeLessThan(0.002); }
    // exact closed form: the same position at a shared instant whatever the frame rate
    expect(Math.abs(ends[0].x - ends[2].x)).toBeLessThan(1e-3);
  });

  it('a steady climb is tracked with no lag (the target speed is fed forward)', () => {
    for (const fps of [30, 60, 144]) {
      const r = run(fps, (t) => 0.3 + 0.6 * t, 1);
      expect(Math.abs(r.x - 0.9), `${fps}`).toBeLessThan(1e-6);
    }
  });

  it('the shift-light strip is green only on a green cue, builds amber/orange while the window comes, red when late', () => {
    const band: [number, number] = [0.8, 0.95];
    for (const n of [3, 5, 8, 15]) {
      for (let f = 0.5; f < 1.08; f += 0.01) {
        expect(shiftLamps('soon', f, band, n).tone).toBe('build');
        expect(shiftLamps('soon', f, band, n).lit).toBeLessThan(n);
        expect(shiftLamps('off', f, band, n).lit).toBe(0);
      }
      expect(shiftLamps('green', 0.85, band, n)).toEqual({ lit: n, tone: 'green' });
      expect(shiftLamps('green', 0.85, band, n, true).tone).toBe('launch');
      expect(shiftLamps('late', 1.02, band, n)).toEqual({ lit: n, tone: 'late' });
      for (let i = 0; i < n; i++) expect(['#ffd257', '#ffaa3a', '#ff8a2a']).toContain(buildColour(i, n));
    }
    // more lamps as the needle nears the window
    expect(shiftLamps('soon', 0.78, band, 8).lit).toBeGreaterThan(shiftLamps('soon', 0.68, band, 8).lit);
  });

  it('boost builds on throttle and dumps on a lift; the hybrid harvests under braking; the live gap', () => {
    let b = 0;
    for (let i = 0; i < 60; i++) b = boostStep(b, 0.85, 1 / 60, true, false);
    expect(b).toBeGreaterThan(0.6);
    const lifted = boostStep(b, 0.85, 0.2, false, false);
    expect(lifted).toBeLessThan(b * 0.3);
    expect(ersStep(0.5, 1, true, 0, false)).toBeGreaterThan(0.5);
    expect(ersStep(0.5, 1, false, 1, true)).toBeLessThan(0.5);
    expect(raceDelta(100, 40, [90, 80])).toEqual({ s: 0.3, ahead: true });
    expect(raceDelta(100, 40, [120])).toEqual({ s: 0.5, ahead: false });
    expect(raceDelta(100, 40, [])).toBeNull();
  });
});
