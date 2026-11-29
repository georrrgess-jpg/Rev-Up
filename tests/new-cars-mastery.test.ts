// 1.17 Car Mastery: the three new cars — the Scamp R (early), the Vandal SS (midgame) and the Stiletto LT (late).
// Enabled side cars with a clear unlock (Rep, a crafted keystone and a won race), every per-car table filled, distinct
// on the road by the race sim against their tier peers, a one-make race each, unlocked by the playthrough bot on its
// own at a sensible point of the ladder, and a reveal room and Showroom stage each.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as P from '../src/core/progression';
import { CAR_PRICE } from '../src/core/buyCar';
import { RaceSim, ShiftPolicy } from '../src/core/race';
import { mph } from '../src/core/units';
import { ENGINES } from '../src/audio-voices';
import { BENCHMARK_MPH, DRIVETRAINS } from '../src/data/drivetrain';
import { CarId, ENABLED_CARS, EVENTS, SIGNATURE_FINISHES, TUNE_PRICE, carById, eventById } from '../src/data/tables';
import { NITRO_STYLE } from '../src/ui/nitroSequence';
import { clusterStyle } from '../src/ui/clusterModel';
import { Build, buildStats, decidingRivalTime, playerTime } from './ladder';
import { PLAYERS, runBot } from './bot';
import { emptyGame } from './helpers';

const NEW: CarId[] = ['scamp', 'vandal', 'stiletto'];
const B = (car: CarId, t: number): Build => ({ car, tiers: [t, t, t], label: car });
const time = (ev: string, car: CarId, t: number, shift: ShiftPolicy = 'clean') => playerTime(ev, B(car, t), [shift, 'perfect']);
/** Standing start on the Harbor Bridge, no nitro, clean shifts: seconds to 60 mph and to the end of the launch zone,
 *  and how many upshifts it takes to cross the bridge. */
function launch(car: CarId, t: number) {
  const sim = new RaceSim({ eventId: 'midnight-run', seed: 7, player: { name: 'p', car, stats: buildStats(B(car, t)), paint: '#fff' }, nitroCharges: 0, shift: 'clean', analysis: false });
  let t60 = 0, t80m = 0;
  while (!sim.done && sim.player.finishTime === null) {
    sim.step();
    if (!t60 && mph(sim.player.v) >= 60) t60 = sim.t;
    if (!t80m && sim.player.x >= 80) t80m = sim.t;
  }
  return { t60, t80m };
}

describe('the Scamp R, the Vandal SS and the Stiletto LT', () => {
  it('are enabled side cars with a clear unlock (Rep, a crafted keystone, a won race), never for sale, with every table filled', () => {
    expect(carById('scamp').unlock).toMatchObject({ rep: 1000, family: 'tires', tier: 4, event: 'hatch-trial', after: 'hothatch' });
    expect(carById('vandal').unlock).toMatchObject({ rep: 2000, family: 'turbo', tier: 6, event: 'stoplight-drag', after: 'muscle' });
    expect(carById('stiletto').unlock).toMatchObject({ rep: 24000, family: 'engine', tier: 9, event: 'boulevard-run', after: 'meridian' });
    for (const id of NEW) {
      const c = carById(id);
      expect(c.enabled, id).toBe(true);
      expect(ENABLED_CARS).toContain(c);
      expect(c.unlock!.tier, id).toBe(c.cap); // the keystone is the car's own top tier, like every ladder car
      expect(CAR_PRICE[id], id).toBeUndefined();
      expect(TUNE_PRICE[id], id).toBeGreaterThan(0);
      expect(SIGNATURE_FINISHES[id], id).toBeTruthy();
      expect(DRIVETRAINS[id].gaugeMph, id).toBeGreaterThanOrEqual(BENCHMARK_MPH[id]!);
      expect(NITRO_STYLE[id], id).toBeTruthy();
      expect(ENGINES[id], id).toBeTruthy();
      expect(clusterStyle(id).accent, id).toBeTruthy();
      expect(c.handling, id).toBeTruthy();
      // unlock stages pay on the way: half Rep, the keystone, a top 3 in the unlock race
      expect(P.carStages(c).map((d) => d.id), id).toEqual(['half', 'key', 'podium']);
    }
    // tune prices sit inside their tier (the audio class and the economy read them)
    expect(TUNE_PRICE.scamp!).toBeGreaterThan(TUNE_PRICE.hothatch!);
    expect(TUNE_PRICE.scamp!).toBeLessThan(TUNE_PRICE.muscle!);
    expect(TUNE_PRICE.vandal!).toBeGreaterThan(TUNE_PRICE.muscle!);
    expect(TUNE_PRICE.vandal!).toBeLessThan(TUNE_PRICE.tourer!);
    expect(TUNE_PRICE.stiletto!).toBeGreaterThan(TUNE_PRICE.meridian!);
    expect(TUNE_PRICE.stiletto!).toBeLessThan(TUNE_PRICE.sovereign!);
  });

  it('never hold up the main ladder: the next main car is still chaseable beside each, and is recommended first', () => {
    const s = emptyGame();
    s.owned = ['junker', 'beater', 'hothatch'];
    s.activeCar = 'hothatch';
    expect(P.chaseableCars(s).map((c) => c.id)).toEqual(['muscle', 'scamp']);
    expect(P.nextCar(s)!.id).toBe('muscle');
    s.owned.push('muscle'); s.activeCar = 'muscle';
    expect(P.chaseableCars(s).map((c) => c.id)).toEqual(['tourer', 'scamp', 'vandal']);
    expect(P.nextCar(s)!.id).toBe('tourer');
  });

  it('unlock (and queue the reveal) when the Rep, the keystone and the unlock race are all done', () => {
    const cases: { car: CarId; owned: CarId[]; rep: number; key: string; event: string }[] = [
      { car: 'scamp', owned: ['junker', 'beater', 'hothatch'], rep: 1000, key: 'tires:4', event: 'hatch-trial' },
      { car: 'vandal', owned: ['junker', 'beater', 'hothatch', 'muscle'], rep: 2000, key: 'turbo:6', event: 'stoplight-drag' },
      { car: 'stiletto', owned: ['junker', 'beater', 'hothatch', 'muscle', 'tourer', 'tuner', 'super', 'rally', 'gt', 'ardent', 'proto', 'vireo', 'mako', 'meridian'], rep: 24000, key: 'engine:9', event: 'boulevard-run' },
    ];
    for (const k of cases) {
      const s = emptyGame();
      s.owned = [...k.owned];
      s.activeCar = k.owned[k.owned.length - 1];
      s.rep = k.rep;
      s.crafted = [k.key];
      P.checkUnlocks(s, []);
      expect(s.owned, k.car).not.toContain(k.car);
      expect(P.goalStatus(s, carById(k.car))!.line, k.car).toContain(`Win ${eventById(k.event).name.startsWith('The ') ? '' : 'the '}${eventById(k.event).name}`);
      s.events[k.event] = { wins: 1, starts: 1, bestPlace: 1, bestTime: null };
      const events: { type: string }[] = [];
      P.checkUnlocks(s, events as never);
      expect(s.owned, k.car).toContain(k.car);
      expect(s.pendingReveal, k.car).toBe(k.car);
      expect(events.some((e) => e.type === 'unlock'), k.car).toBe(true);
    }
  });

  it('each unlock race is new in 1.17 (an older save has not won it, so nothing is granted on load) and is won by the car it opens with', () => {
    const races: [string, CarId, number, 'early' | 'late'][] = [['hatch-trial', 'hothatch', 4, 'early'], ['stoplight-drag', 'muscle', 5, 'early'], ['boulevard-run', 'meridian', 9, 'late']];
    for (const [ev, car, t, cat] of races) {
      const e = eventById(ev);
      expect(EVENTS).toContain(e);
      expect(e.requires.car, ev).toBe(car);
      expect(e.carOnly, ev).toBeUndefined();
      const rival = decidingRivalTime(ev, 3);
      const win = cat === 'early' ? [['ordinary', 'perfect'], ['clean', 'late']] as const : [['clean', 'perfect'], ['ordinary', 'perfect'], ['clean', 'late']] as const;
      const lose = cat === 'early' ? [['missed', 'none']] as const : [['missed', 'none'], ['missed', 'late']] as const;
      for (const input of win) expect(playerTime(ev, B(car, t), [...input]), `${ev} ${input}`).toBeLessThan(rival);
      for (const input of lose) expect(playerTime(ev, B(car, t), [...input]), `${ev} ${input}`).toBeGreaterThan(rival);
      expect(playerTime(ev, B(car, t), ['missed', 'none'], 3), `${ev} tuned`).toBeLessThan(rival);
    }
    // a late save from before 1.17 (every older race won, the Rep and the keystones long done) keeps its car on load
    const s = emptyGame();
    s.owned = ['junker', 'beater', 'hothatch', 'muscle', 'tourer', 'tuner', 'super', 'rally', 'gt', 'ardent', 'proto', 'vireo', 'mako', 'meridian', 'sovereign'];
    s.activeCar = 'sovereign'; s.rep = 26000; s.crafted = ['tires:4', 'turbo:6', 'engine:9'];
    for (const ev of EVENTS) if (!['hatch-trial', 'stoplight-drag', 'boulevard-run'].includes(ev.id)) s.events[ev.id] = { wins: 1, starts: 1, bestPlace: 1, bestTime: null };
    P.checkUnlocks(s, [], false);
    expect(s.activeCar).toBe('sovereign');
    for (const id of NEW) expect(s.owned, id).not.toContain(id);
  });

  it('the Scamp R: quick off the line on six short gears, darts through bends, runs out of top end; a late shift costs it most', () => {
    expect(DRIVETRAINS.scamp.gears.length).toBeGreaterThan(DRIVETRAINS.hothatch.gears.length);
    expect(DRIVETRAINS.scamp.gears.length).toBeGreaterThan(DRIVETRAINS.beater.gears.length);
    expect(launch('scamp', 4).t60).toBeLessThan(launch('hothatch', 4).t60 - 0.5);
    expect(launch('scamp', 4).t60).toBeLessThan(launch('beater', 3).t60 - 0.5);
    // technical courses: well ahead of the Vexa GTi (and the Corsa)
    for (const ev of ['cliff-esses', 'foundry-sprint']) {
      expect(time(ev, 'scamp', 4), ev).toBeLessThan(time(ev, 'hothatch', 4) - 0.3);
      expect(time(ev, 'scamp', 4), ev).toBeLessThan(time(ev, 'beater', 3) - 1);
    }
    expect(time('cliff-esses', 'scamp', 4)).toBeLessThan(time('cliff-esses', 'hothatch', 4) - 1);
    // a highway: the Vexa's longer gears and higher top end win
    expect(time('maple-mile', 'scamp', 4)).toBeGreaterThan(time('maple-mile', 'hothatch', 4) + 0.3);
    expect(BENCHMARK_MPH.scamp!).toBeLessThan(BENCHMARK_MPH.hothatch!);
    // a beat late on every shift costs the Scamp more than the Vexa
    const cost = (car: CarId) => time('cliff-esses', car, 4, 'ordinary') - time('cliff-esses', car, 4);
    expect(cost('scamp')).toBeGreaterThan(cost('hothatch') + 0.2);
  });

  it('the Vandal SS: the most forceful launch of its tier, quickest across the bridge, heavy in tight bends', () => {
    for (const other of ['tourer', 'tuner'] as const) {
      expect(launch('vandal', 6).t60, other).toBeLessThan(launch(other, 6).t60 - 0.1);
      expect(launch('vandal', 6).t80m, other).toBeLessThan(launch(other, 6).t80m - 0.1);
      expect(time('midnight-run', 'vandal', 6), other).toBeLessThan(time('midnight-run', other, 6));
    }
    expect(launch('vandal', 6).t60).toBeLessThan(launch('muscle', 5).t60 - 1);
    for (const ev of ['cliff-esses', 'neon-mile']) for (const other of ['tourer', 'tuner'] as const) {
      expect(time(ev, 'vandal', 6), `${ev} vs ${other}`).toBeGreaterThan(time(ev, other, 6));
    }
    expect(DRIVETRAINS.vandal.gears.length).toBeLessThan(DRIVETRAINS.tourer.gears.length); // few, long gears
  });

  it('the Stiletto LT: shifted clean, the fastest T9 car on a long road; a beat late and the Meridian beats it; heavy in hairpins', () => {
    for (const other of ['meridian', 'mako', 'vireo'] as const) expect(time('causeway-run', 'stiletto', 9), other).toBeLessThan(time('causeway-run', other, 9) - 0.2);
    expect(time('causeway-run', 'stiletto', 9, 'ordinary')).toBeGreaterThan(time('causeway-run', 'meridian', 9, 'ordinary'));
    for (const other of ['meridian', 'vireo'] as const) expect(time('grand-riviera', 'stiletto', 9), other).toBeLessThan(time('grand-riviera', other, 9));
    for (const other of ['vireo', 'mako'] as const) expect(time('corniche', 'stiletto', 9), other).toBeGreaterThan(time('corniche', other, 9));
    // tall, close gears: a taller first gear than the Vireo's or the Mako's and the closest ratios of the T9 cars (first
    // to the last gear below the overdrive); the costliest late shift of them
    const spread = (car: CarId) => { const g = DRIVETRAINS[car].gears; return g[g.length - 2] / g[0]; };
    expect(DRIVETRAINS.stiletto.gears[0]).toBeGreaterThan(Math.max(DRIVETRAINS.vireo.gears[0], DRIVETRAINS.mako.gears[0]));
    for (const other of ['meridian', 'mako', 'vireo'] as const) expect(spread('stiletto'), other).toBeLessThan(spread(other));
    const cost = (car: CarId) => time('causeway-run', car, 9, 'ordinary') - time('causeway-run', car, 9);
    for (const other of ['meridian', 'mako'] as const) expect(cost('stiletto'), other).toBeGreaterThan(cost(other));
  });

  it('each has a one-make race of its own: clean or a beat late (with Perfect boosts) wins, missed shifts lose, three Tune-ups rescue them', () => {
    const races: [string, CarId, number][] = [['cliffside-flick', 'scamp', 4], ['smoke-show', 'vandal', 6], ['long-tail-run', 'stiletto', 9]];
    for (const [ev, car, t] of races) {
      const e = eventById(ev);
      expect(EVENTS).toContain(e);
      expect(e.carOnly, ev).toBe(car);
      expect(e.requires.car, ev).toBe(car);
      const rival = decidingRivalTime(ev, 3);
      for (const input of [['clean', 'perfect'], ['ordinary', 'perfect'], ['clean', 'late']] as const) expect(playerTime(ev, B(car, t), [...input]), `${ev} ${input}`).toBeLessThan(rival);
      for (const input of [['missed', 'none'], ['missed', 'late']] as const) expect(playerTime(ev, B(car, t), [...input]), `${ev} ${input}`).toBeGreaterThan(rival);
      expect(playerTime(ev, B(car, t), ['missed', 'none'], 3), `${ev} tuned`).toBeLessThan(rival);
    }
    expect(eventById('cliffside-flick').partCap).toBe(4);
  });

  it('have a reveal room and a Showroom stage of their own', () => {
    const reveal = readFileSync(new URL('../src/ui/reveal.ts', import.meta.url), 'utf8');
    const showroom = readFileSync(new URL('../src/ui/showroom.ts', import.meta.url), 'utf8');
    for (const id of NEW) {
      expect(reveal, id).toMatch(new RegExp(`^\\s+${id}: \\{ wall: \\[`, 'm'));
      expect(showroom, id).toMatch(new RegExp(`^\\s+${id}: \\{ wall: \\[`, 'm'));
    }
  });

  it('the playthrough bot earns each one on its own, beside the main-line car it opens with', () => {
    for (const kind of ['clean', 'weak'] as const) {
      const m = runBot({ ...PLAYERS[kind], seed: 1, untilCar: 'tempest', maxS: 4 * 3600 }).milestones;
      // the Scamp after the Vexa GTi and before the Altamar; the Vandal after the Ironhorse and before the Kestrel;
      // the Stiletto after the Meridian and before the Tempest (the last car)
      for (const [car, after, before] of [['scamp', 'hothatch', 'tourer'], ['vandal', 'muscle', 'tuner'], ['stiletto', 'meridian', 'tempest']] as const) {
        expect(m[car], `${kind} ${car}`).toBeGreaterThan(m[after]);
        expect(m[car], `${kind} ${car}`).toBeLessThan(m[before]);
      }
    }
  }, 120_000);
});
