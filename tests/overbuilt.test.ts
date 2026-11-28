// Parts Progression: a part above a car's cap is Overbuilt on that car (core/overbuilt.ts). Its primary stat runs at
// the cap tier; a modest bonus on another axis scales with how far above the cap it is. These races compare the same
// event, seed, nitro and shift policy with and without it, and check that the proper higher-tier car still wins.
import { describe, expect, it } from 'vitest';
import { computeLoadout } from '../src/core/loadout';
import { capLadder, overbuiltOf, partOnCar } from '../src/core/overbuilt';
import { rivalShiftFor } from '../src/core/progression';
import { RaceSim, ShiftPolicy } from '../src/core/race';
import type { GameState, Part } from '../src/core/state';
import { CarId, Family, OVERBUILT, carById, eventById } from '../src/data/tables';
import { emptyGame } from './helpers';

const SEED = 101;
type Tiers = { engine: number; tires: number; turbo: number };

function garage(car: CarId, tiers: Tiers): GameState {
  const s = emptyGame();
  s.owned = ['junker', 'beater', 'hothatch', 'muscle', 'tourer', 'tuner', 'super', 'rally', 'gt', 'proto'];
  s.activeCar = car;
  s.installed = { [car]: Object.fromEntries((Object.entries(tiers) as [Family, number][]).map(([f, t]) => [f, { id: s.nextPartId++, f, t, q: 'std' } as Part])) };
  return s;
}

export function raceBuild(eventId: string, car: CarId, tiers: Tiers, shift: ShiftPolicy, nitro = true) {
  const s = garage(car, tiers);
  const e = eventById(eventId);
  const lo = computeLoadout(s, car, undefined, e.partCap);
  const sim = new RaceSim({
    eventId, seed: SEED, player: { name: 'p', car, stats: lo.stats, paint: '#fff', perfectMul: carById(car).perfectMul },
    nitroCharges: nitro ? 2 : 0, shift, rivalShift: rivalShiftFor(e), analysis: false, launch: 'perfect',
  });
  while (!sim.done) {
    if (sim.charges > 0 && sim.player.nitroLeft <= 0 && sim.player.finishTime === null) {
      const { active } = sim.windowState();
      if (active && !sim.usedWindows.has(active.segIndex)) sim.tapNitro();
    }
    sim.step();
  }
  const o = sim.outcome();
  return { time: o.playerTime!, place: o.place, stats: lo.stats };
}

const T = (engine: number, tires: number, turbo: number): Tiers => ({ engine, tires, turbo });

describe('Overbuilt parts (capped fitting with a real use)', () => {
  it('runs the primary stat at the cap and reports the bonus steps', () => {
    const base = computeLoadout(garage('muscle', T(5, 5, 5)), 'muscle').stats;
    const over = computeLoadout(garage('muscle', T(8, 8, 8)), 'muscle').stats;
    expect(over.grip).toBeCloseTo(base.grip, 9);
    expect(over.accel).toBeCloseTo(base.accel, 9);
    expect(over.top).toBeCloseTo(base.top, 9);
    expect(over.over).toEqual({ engine: 3, tires: 3, turbo: 3 });
    expect(base.over).toBeUndefined();
    // the bonus stops at maxSteps
    expect(overbuiltOf({ engine: { id: 1, f: 'engine', t: 10, q: 'std' } }, 2).engine).toBe(OVERBUILT.maxSteps);
    // stock-class races run every part at the race's limit with no bonus
    expect(computeLoadout(garage('muscle', T(8, 8, 8)), 'muscle', undefined, 3).stats.over).toBeUndefined();
  });

  it('says what the part does here and where it runs in full', () => {
    const s = garage('muscle', T(5, 5, 5));
    const v = partOnCar(s, { f: 'engine', t: 8 }, 'muscle');
    expect(v.runsAs).toBe(5);
    expect(v.steps).toBe(3);
    expect(v.line).toMatch(/^T8 Engine · on the Ironhorse 455: runs as T5 \+ Overbuilt \+3 \(.*\) · full T8 on your Corvo Rally$/);
    expect(capLadder('muscle', 8)).toBe('Ironhorse 455 fits up to T5 — the Altamar GT fits T6, the Lumen RS T7, the Corvo Rally T8');
    const s2 = garage('muscle', T(5, 5, 5)); s2.owned = ['junker', 'beater', 'hothatch', 'muscle'];
    expect(partOnCar(s2, { f: 'engine', t: 8 }, 'muscle').line).toMatch(/full T8 on the Corvo Rally$/);
    expect(partOnCar(s2, { f: 'engine', t: 5 }, 'muscle').full).toBe(true);
  });

  it('a T8 part on the Ironhorse is measurably better than a T5, modest, and clean shifting still decides', () => {
    const lines = ['event           shift     T5/T5/T5   T8 Eng   T8 Tires  T8 Turbo  all T8   (Ironhorse 455, Perfect nitro, seed 101)'];
    const rows: Record<string, Record<string, number>> = {};
    for (const ev of ['harbor-launch', 'cliff-esses', 'coast-crown', 'foundry-final']) {
      for (const sh of ['clean', 'ordinary', 'missed'] as ShiftPolicy[]) {
        const r = {
          base: raceBuild(ev, 'muscle', T(5, 5, 5), sh).time, eng: raceBuild(ev, 'muscle', T(8, 5, 5), sh).time,
          tir: raceBuild(ev, 'muscle', T(5, 8, 5), sh).time, tur: raceBuild(ev, 'muscle', T(5, 5, 8), sh).time, all: raceBuild(ev, 'muscle', T(8, 8, 8), sh).time,
        };
        rows[`${ev}|${sh}`] = r;
        lines.push(`${ev.padEnd(15)} ${sh.padEnd(9)} ${Object.values(r).map((x) => x.toFixed(2).padStart(8)).join(' ')}`);
      }
    }
    console.log(lines.join('\n'));
    for (const [k, r] of Object.entries(rows)) {
      // a real use: the whole overbuilt build is quicker than the in-tier one at every shift policy...
      expect(r.all, k).toBeLessThan(r.base - 0.02);
      // ...but modest: at most ~3.5% of the race (most on the launch course, where launch grip counts most)
      expect(r.all / r.base, k).toBeGreaterThan(0.965);
    }
    for (const ev of ['harbor-launch', 'cliff-esses', 'coast-crown', 'foundry-final']) {
      const c = rows[`${ev}|clean`], o = rows[`${ev}|ordinary`];
      // shifting pays as much as before: on the overbuilt build, clean vs late is still ≥ 75% of the in-tier gap
      expect(o.all - c.all, ev).toBeGreaterThan(0.75 * (o.base - c.base));
      // a set one tier over the cap (the usual case: the next keystone in hand) driven late loses to clean T5s
      const one = raceBuild(ev, 'muscle', T(6, 6, 6), 'ordinary').time;
      expect(c.base, ev).toBeLessThan(one - 0.05);
      // and a whole T8 set driven late never beats clean T5s
      expect(c.base, ev).toBeLessThanOrEqual(o.all + 0.005);
    }
  });

  it('the proper higher-tier car still has a worthwhile advantage with the same parts fully used', () => {
    const lines = ['pairing                                   event          lower car in-tier → capped+Overbuilt   proper car (full)'];
    const pairs: [CarId, Tiers, CarId, string][] = [
      ['muscle', T(8, 8, 8), 'rally', 'canyon-stage'],
      ['muscle', T(6, 6, 6), 'tourer', 'coast-crown'],
      ['beater', T(5, 5, 5), 'muscle', 'harbor-launch'],
      ['beater', T(4, 4, 4), 'hothatch', 'cul-de-sac'],
      ['beater', T(5, 5, 5), 'beater', 'crusher-run'],
      ['gt', T(9, 9, 9), 'proto', 'summit-gala'],
    ];
    for (const [lowCar, tiers, hiCar, ev] of pairs) {
      const c = carById(lowCar).cap;
      const a0 = raceBuild(ev, lowCar, T(c, c, c), 'clean'), a = raceBuild(ev, lowCar, tiers, 'clean'), b = raceBuild(ev, hiCar, tiers, 'clean');
      lines.push(`${`${carById(lowCar).model} vs ${carById(hiCar).model}, E${tiers.engine}/G${tiers.tires}/T${tiers.turbo}`.padEnd(42)} ${ev.padEnd(14)} ${a0.time.toFixed(2).padStart(8)} P${a0.place} → ${a.time.toFixed(2)} P${a.place}             ${b.time.toFixed(2).padStart(8)} P${b.place}`);
      expect(a.time, `${lowCar} overbuilt vs in-tier on ${ev}`).toBeLessThan(a0.time);
      if (hiCar !== lowCar) expect(b.time, `${hiCar} vs ${lowCar} on ${ev}`).toBeLessThan(a.time - 0.3);
    }
    console.log(lines.join('\n'));
  });
});
