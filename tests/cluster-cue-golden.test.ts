// 1.19 Instrument Clusters: the new clusters read the same state as before and never change when the shift cue shows.
// This pins the cue (sim.shiftCue()) and the marker the cluster draws (shape + word) at every sim frame of a live race,
// on every car (manual shifting: tap on the first green, nitro inside each zone), against a golden recorded before the
// clusters were redrawn. Rebuild the golden only on purpose: UPDATE_CUE_GOLDEN=1 npx vitest run tests/cluster-cue-golden.test.ts
import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { RaceSetup, RaceSim } from '../src/core/race';
import { statsFor } from '../src/core/loadout';
import { shiftMarker } from '../src/ui/clusterModel';
import { DRIVETRAINS } from '../src/data/drivetrain';
import { CarId, Family, TIER_STAT, carById } from '../src/data/tables';
import type { Part } from '../src/core/state';

const FILE = new URL('./cluster-cue-golden.json', import.meta.url);
const CARS = (Object.keys(DRIVETRAINS) as CarId[]).filter((c) => c !== 'hyper' && carById(c).enabled !== false);
const EVENTS = ['corniche', 'yard-sprint'];

const build = (car: CarId) => {
  const t = Math.min(carById(car).cap, TIER_STAT.length - 1);
  const eq: Partial<Record<Family, Part>> = { engine: { id: 1, f: 'engine', t, q: 'std' }, tires: { id: 2, f: 'tires', t, q: 'std' }, turbo: { id: 3, f: 'turbo', t, q: 'std' } };
  return statsFor(car, eq);
};

/** Run-length cue trace of one live race: "frame:cue/shape/label" at every change. */
function trace(eventId: string, car: CarId): { n: number; changes: number; hash: string; head: string } {
  const setup: RaceSetup = { eventId, seed: 7, player: { name: 'You', car, stats: build(car), paint: '#fff', perfectMul: carById(car).perfectMul }, nitroCharges: 2, shift: 'manual', analysis: false };
  const sim = new RaceSim(setup);
  const out: string[] = [];
  let last = '', n = 0, lastId = -1;
  while (!sim.done && sim.player.finishTime === null && n < 20000) {
    if (sim.charges > 0 && sim.player.nitroLeft <= 0) { const { active } = sim.windowState(); if (active && !sim.usedWindows.has(active.segIndex)) sim.tapNitro(); }
    sim.step(); n++;
    const cue = sim.shiftCue();
    const m = shiftMarker(sim.attempt, cue, { topGear: sim.topGear() });
    const s = `${cue}/${m.shape}/${m.label}/${m.band.map((x) => x.toFixed(4)).join('-')}`;
    if (s !== last) { out.push(`${n}:${s}`); last = s; }
    if (cue === 'green' && sim.attempt.id !== lastId) { lastId = sim.attempt.id; sim.tapShift(); }
  }
  const all = out.join('|');
  return { n, changes: out.length, hash: createHash('sha256').update(all).digest('hex').slice(0, 20), head: out.slice(0, 6).join('|') };
}

describe('shift cue golden (1.19 clusters read the same state)', () => {
  it('cue and marker at every sim frame are identical to the golden', () => {
    const now: Record<string, ReturnType<typeof trace>> = {};
    for (const car of CARS) for (const ev of EVENTS) now[`${car}@${ev}`] = trace(ev, car);
    if (process.env.UPDATE_CUE_GOLDEN) writeFileSync(FILE, JSON.stringify(now, null, 1) + '\n');
    const golden = JSON.parse(readFileSync(FILE, 'utf8')) as typeof now;
    expect(Object.keys(golden).sort()).toEqual(Object.keys(now).sort());
    for (const k of Object.keys(now)) expect(now[k], k).toEqual(golden[k]);
  });
});
