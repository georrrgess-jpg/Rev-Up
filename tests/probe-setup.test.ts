import { describe, it } from 'vitest';
import { RaceSim } from '../src/core/race';
import { carById, eventById } from '../src/data/tables';
import { rivalShiftFor } from '../src/core/progression';
import { buildStats } from './ladder';
import { ROUND_REF } from './weekendSim';
describe.skipIf(!process.env.PROBE)('setup probe', () => {
  it('variants', { timeout: 300000 }, () => {
    const V: [string, number, number, number, string?][] = [['base', 1, 1, 1], ['df8/-8', 1, 0.92, 1.08], ['ld-a', 0.97, 1.08, 1]];
    const rows: string[] = [];
    const EXTRA: Record<string, { good: { car: import('../src/data/tables').CarId; tiers: [number, number, number]; label: string } }> = { 'foundry-final|hothatch': { good: { car: 'hothatch', tiers: [4, 4, 4], label: '' } }, 'ta-strip|hothatch': { good: { car: 'hothatch', tiers: [4, 4, 4], label: '' } }, 'maple-mile|hothatch': { good: { car: 'hothatch', tiers: [4, 4, 4], label: '' } }, 'cliff-esses|hothatch': { good: { car: 'hothatch', tiers: [4, 4, 4], label: '' } }, 'harbor-launch|hothatch': { good: { car: 'hothatch', tiers: [4, 4, 4], label: '' } }, 'coast-crown|super': { good: { car: 'super', tiers: [7, 7, 7], label: '' } }, 'ironhorse-revival|super': { good: { car: 'super', tiers: [7, 7, 7], label: '' } }, 'harbor-launch|super': { good: { car: 'super', tiers: [7, 7, 7], label: '' } }, 'grand-riviera|meridian': { good: { car: 'meridian', tiers: [9, 9, 9], label: '' } }, 'esplanade-gp|vireo': { good: { car: 'vireo', tiers: [9, 9, 9], label: '' } }, 'glacier-pass|mako': { good: { car: 'mako', tiers: [9, 9, 9], label: '' } }, 'harbor-launch|mako': { good: { car: 'mako', tiers: [9, 9, 9], label: '' } } };
    for (const [rid0, ref] of Object.entries(process.env.EXTRA ? EXTRA : ROUND_REF)) {
      const rid = rid0.split('|')[0];
      const st = buildStats(ref.good);
      const cells = V.map(([n, a, t, g, gb]) => {
        const r = (shift: 'clean' | 'ordinary') => { const sim = new RaceSim({ eventId: rid, seed: 101, player: { name: 'p', car: ref.good.car, stats: { ...st, accel: st.accel * a, top: st.top * t, grip: st.grip * g }, paint: '#fff', perfectMul: carById(ref.good.car).perfectMul, gearbox: gb as never }, nitroCharges: 2, shift, rivalShift: rivalShiftFor(eventById(rid)), analysis: false });
          while (!sim.done) { const { active } = sim.windowState(); if (sim.charges > 0 && sim.player.nitroLeft <= 0 && active && !sim.usedWindows.has(active.segIndex)) sim.tapNitro(); sim.step(); }
          return sim.outcome().playerTime ?? 99; };
        return `${n} ${r('clean').toFixed(2)}/${r('ordinary').toFixed(2)}`;
      });
      rows.push(`${rid0.padEnd(24)} ${cells.join('  ')}`);
    }
    console.log(rows.join('\n'));
  });
});
