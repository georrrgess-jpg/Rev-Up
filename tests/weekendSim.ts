// Shared Race Weekend round sims (tests/weekend.test.ts and the PROBE tuner): a build on a round with a gearing setup,
// raced on fixed seeds against that round's rivals.
import { rivalShiftFor } from '../src/core/progression';
import { RaceSim, ShiftPolicy } from '../src/core/race';
import { CarId, carById, eventById } from '../src/data/tables';
import { SetupId, WEEKENDS, WEEKEND_SETUPS } from '../src/data/weekend';
import { Build, Nitro, buildStats } from './ladder';

const B = (car: CarId, t: number, tune = 0): Build => ({ car, tiers: [t, t, t], label: car, tune });

/** The car a player should bring to each round (the suitable one), the setup that suits it, and a car that does not. */
export const ROUND_REF: Record<string, { good: Build; bad?: Build; cat: 'early' | 'late' }> = {
  'wk-suburbs:1': { good: B('hothatch', 4), bad: B('beater', 3), cat: 'early' },
  'wk-suburbs:2': { good: B('hothatch', 4), bad: B('beater', 3), cat: 'early' },
  'wk-suburbs:3': { good: B('hothatch', 4), bad: B('beater', 3), cat: 'early' },
  'wk-night:1': { good: B('super', 7), bad: B('tuner', 6), cat: 'late' },
  'wk-night:2': { good: B('super', 7), bad: B('tourer', 6), cat: 'late' },
  'wk-night:3': { good: B('super', 7), bad: B('tuner', 6), cat: 'late' },
  'wk-desert:1': { good: B('rally', 8), bad: B('super', 7), cat: 'late' },
  'wk-desert:2': { good: B('rally', 8), bad: B('super', 7), cat: 'late' },
  'wk-desert:3': { good: B('rally', 8), bad: B('super', 7), cat: 'late' },
  'wk-riviera:1': { good: B('mako', 9), bad: B('meridian', 9), cat: 'late' },
  'wk-riviera:2': { good: B('vireo', 9), bad: B('meridian', 9), cat: 'late' },
  'wk-riviera:3': { good: B('meridian', 9), bad: B('vireo', 9), cat: 'late' },
};
/** The setup a round names as the one that suits it. */
export const suits = (roundId: string): SetupId => WEEKENDS.flatMap((w) => w.rounds).find((r) => r.id === roundId)!.setup;

function drive(sim: RaceSim, nitro: Nitro) {
  while (!sim.done) {
    if (nitro !== 'none' && sim.charges > 0 && sim.player.nitroLeft <= 0 && sim.player.finishTime === null) {
      const { active } = sim.windowState();
      if (nitro === 'perfect' && active && !sim.usedWindows.has(active.segIndex)) sim.tapNitro();
      if (nitro === 'late' && !active && sim.windows.some((w) => sim.player.x > w.end && sim.player.x < w.end + 25)) sim.tapNitro();
    }
    sim.step();
  }
  return sim.outcome();
}

export function setupStats(b: Build, setup: SetupId) {
  const st = buildStats(b);
  const g = WEEKEND_SETUPS[setup];
  return { ...st, top: st.top * g.top, accel: st.accel * g.accel, grip: st.grip * g.grip };
}

/** Player finish time on a round (independent of the seed: no drafting). */
export function roundTime(roundId: string, b: Build, setup: SetupId, shift: ShiftPolicy, nitro: Nitro): number {
  const sim = new RaceSim({ eventId: roundId, seed: 101, player: { name: 'p', car: b.car, stats: setupStats(b, setup), paint: '#fff', perfectMul: carById(b.car).perfectMul }, nitroCharges: nitro === 'none' ? 0 : 2, shift, rivalShift: rivalShiftFor(eventById(roundId)), analysis: false });
  return drive(sim, nitro).playerTime ?? 99;
}

/** Fastest rival's finish time on a round, mean over seeds. */
export function roundRivalTime(roundId: string, seeds = 3): number {
  let sum = 0;
  for (let seed = 1; seed <= seeds; seed++) {
    const sim = new RaceSim({ eventId: roundId, seed: seed * 101, player: { name: 'p', car: 'junker', stats: { top: 300, accel: 40, grip: 9 }, paint: '#fff' }, nitroCharges: 0, rivalShift: rivalShiftFor(eventById(roundId)), analysis: false });
    while (!sim.done) sim.step();
    sum += Math.min(...sim.racers.filter((r) => !r.isPlayer).map((r) => r.finishTime ?? 99));
  }
  return sum / seeds;
}

/** Wins on each of `seeds` seeds (the full race against the round's field). */
export function roundWins(roundId: string, b: Build, setup: SetupId, shift: ShiftPolicy, nitro: Nitro, seeds = 3): number {
  let wins = 0;
  for (let seed = 1; seed <= seeds; seed++) {
    const sim = new RaceSim({ eventId: roundId, seed: seed * 101, player: { name: 'p', car: b.car, stats: setupStats(b, setup), paint: '#fff', perfectMul: carById(b.car).perfectMul }, nitroCharges: nitro === 'none' ? 0 : 2, shift, rivalShift: rivalShiftFor(eventById(roundId)), analysis: false });
    if (drive(sim, nitro).place === 1) wins++;
  }
  return wins;
}
