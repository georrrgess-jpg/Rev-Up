// Probe (PROBE=1): grid search over the Race Weekend setups (Downforce / Low drag trade-offs) on corner and speed courses
// with the car a player brings there; this is how WEEKEND_SETUPS in src/data/weekend.ts was chosen.
import { describe, it } from 'vitest';
import { RaceSim } from '../src/core/race';
import { CarId, carById, eventById } from '../src/data/tables';
import { rivalShiftFor } from '../src/core/progression';
import { buildStats } from './ladder';
const T = (car: CarId, t: number) => ({ car, tiers: [t, t, t] as [number, number, number], label: '' });
const CORNER: [string, CarId, number][] = [['foundry-final', 'hothatch', 4], ['cliff-esses', 'hothatch', 4], ['neon-mile', 'super', 7], ['neon-mile', 'tuner', 6], ['canyon-stage', 'rally', 8], ['corniche', 'vireo', 9], ['esplanade-gp', 'vireo', 9], ['neon-mile', 'wisp', 7]];
const SPEED: [string, CarId, number][] = [['maple-mile', 'hothatch', 4], ['ta-strip', 'hothatch', 4], ['midnight-run', 'super', 7], ['coast-crown', 'super', 7], ['ironhorse-revival', 'rally', 8], ['corvo-airfield', 'rally', 8], ['causeway-run', 'meridian', 9], ['grand-riviera', 'meridian', 9], ['ironhorse-revival', 'monsoon', 8]];
function time(ev: string, car: CarId, t: number, m: [number, number, number]) {
  const st = buildStats(T(car, t));
  const sim = new RaceSim({ eventId: ev, seed: 101, player: { name: 'p', car, stats: { ...st, accel: st.accel * m[0], top: st.top * m[1], grip: st.grip * m[2] }, paint: '#fff', perfectMul: carById(car).perfectMul }, nitroCharges: 2, shift: 'clean', rivalShift: rivalShiftFor(eventById(ev)), analysis: false });
  while (!sim.done) { const { active } = sim.windowState(); if (sim.charges > 0 && sim.player.nitroLeft <= 0 && active && !sim.usedWindows.has(active.segIndex)) sim.tapNitro(); sim.step(); }
  return sim.outcome().playerTime ?? 99;
}
describe.skipIf(!process.env.PROBE)('setup grid', () => {
  it('grid', { timeout: 600000 }, () => {
    const all = [...CORNER.map((x) => [...x, 'c'] as const), ...SPEED.map((x) => [...x, 's'] as const)];
    const base = all.map(([e, c, t]) => time(e, c, t, [1, 1, 1]));
    const dfs: [number, number, number][] = []; for (const g of [1.05, 1.08]) for (const a of [0.92, 0.95, 0.98]) for (const tp of [0.92, 0.96, 1]) dfs.push([a, tp, g]);
    const lds: [number, number, number][] = []; for (const tp of [1.04, 1.08]) for (const a of [1, 1.04, 1.08]) for (const g of [0.9, 0.94, 0.97]) lds.push([a, tp, g]);
    const dT = dfs.map((m) => all.map(([e, c, t]) => time(e, c, t, m)));
    const lT = lds.map((m) => all.map(([e, c, t]) => time(e, c, t, m)));
    const res: { s: number; df: string; ld: string; detail: string }[] = [];
    dfs.forEach((dm, i) => lds.forEach((lm, j) => {
      let s = 0; const det: string[] = [];
      all.forEach(([e, c, , k], n) => {
        const d = dT[i][n], l = lT[j][n], b = base[n];
        const ok = k === 'c' ? d < Math.min(l, b) - 0.08 : l < Math.min(d, b) - 0.08;
        if (ok) s++; else det.push(`${e}/${c}`);
      });
      res.push({ s, df: dm.join(','), ld: lm.join(','), detail: det.join(' ') });
    }));
    res.sort((a, b) => b.s - a.s);
    console.log(res.slice(0, 8).map((r) => `${r.s}/${all.length} df[a,t,g]=${r.df} ld=${r.ld} miss: ${r.detail}`).join('\n'));
  });
});
