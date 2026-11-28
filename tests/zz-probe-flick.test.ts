import { it } from 'vitest';
import { RaceSim } from '../src/core/race';
import { statsFor } from '../src/core/loadout';
import { carById, TIER_STAT } from '../src/data/tables';
it.skipIf(!process.env.PROBE)('flick', () => {
  for (const [ev, car] of [['cliff-esses', 'mako'], ['summit-1000', 'mako']] as const) {
    const t = Math.min(carById(car).cap, TIER_STAT.length - 1);
    const sim = new RaceSim({ eventId: ev, seed: 7, player: { name: 'p', car, stats: statsFor(car, { engine: { id: 1, f: 'engine', t, q: 'std' }, tires: { id: 2, f: 'tires', t, q: 'std' }, turbo: { id: 3, f: 'turbo', t, q: 'std' } }), paint: '#fff' }, nitroCharges: 0, shift: 'manual', analysis: false });
    const out: string[] = [];
    let last = '';
    while (!sim.done && sim.player.finishTime === null) { sim.step(); const p = sim.player; const s = `${sim.shiftCue()} ${sim.attempt.cue} br ${p.braking} g ${p.gear} f ${sim.attempt.f.toFixed(3)} band ${sim.attempt.band.map((x) => x.toFixed(3))} v ${p.v.toFixed(2)} acc ${(p.acc ?? 0).toFixed(2)} grace ${sim.attempt.graceUntil.toFixed(2)}`; if (s.split(' ').slice(0, 4).join() !== last) { out.push(`${sim.t.toFixed(3)} ${s}`); last = s.split(' ').slice(0, 4).join(); } }
    console.log(ev, '\n' + out.slice(0, 60).join('\n'));
  }
});
