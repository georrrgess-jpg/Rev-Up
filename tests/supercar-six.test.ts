// 1.23 Supercar Six: the Spectre 88, Raijin RZ, Corsair SV12, Zephyr E-One, Nocturne GT and Vortex RS. Enabled late side
// cars after the Tempest, each won in its own Neon Skyline race (data/moreRaces.ts sx-<id>) with Rep and a keystone at its
// cap; every per-car table filled (drivetrain, voice, cluster, nitro, mastery, reveal room, Showroom stage, finish, Tune-up
// price); sane drivetrains with the feel the brief asks for; and a niche each — measured with the race sim at factory
// builds and Uprated to T15 against every late car — without owning everything.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as P from '../src/core/progression';
import { CAR_PRICE } from '../src/core/buyCar';
import { statsFromContrib } from '../src/core/loadout';
import { courseFor } from '../src/core/testDrive';
import { RaceSim, ShiftPolicy } from '../src/core/race';
import { mph } from '../src/core/units';
import { ENGINES } from '../src/audio-voices';
import { BENCHMARK_MPH, DRIVETRAINS } from '../src/data/drivetrain';
import { MASTERY } from '../src/data/mastery';
import { UPRATE_MIN_BASE_CAP } from '../src/data/uprate';
import { CARS, CarId, ENABLED_CARS, EVENTS, SIGNATURE_FINISHES, TIER_STAT, TUNE_PRICE, carById, eventById } from '../src/data/tables';
import { NITRO_STYLE } from '../src/ui/nitroSequence';
import { DESIGNS, clusterStyle } from '../src/ui/clusterModel';
import { emptyGame } from './helpers';

const SIX = ['spectre', 'raijin', 'corsair', 'zephyr', 'nocturne', 'vortex'] as const satisfies readonly CarId[];
/** Every late car that can be Uprated (factory cap ≥ 8), the field a niche is measured against. 1.29: the five Apex cars
 *  come after the Six and take some of their courses by design; tests/apex-cars.test.ts measures the Six with them in
 *  the field (each keeps a course). Here the Six are measured against the field they were tuned in. */
const APEX: readonly string[] = ['zenith', 'obsidian', 'aurora', 'tachyon', 'helion'];
const LATE = ENABLED_CARS.filter((c) => c.cap >= UPRATE_MIN_BASE_CAP && !APEX.includes(c.id)).map((c) => c.id);
const T9 = ENABLED_CARS.filter((c) => c.cap === 9).map((c) => c.id);

/** One live race on fixed seed: clean (or another policy) shifts, Perfect boosts, at the car's cap or Uprated to `t`. */
const cache = new Map<string, number>();
function time(ev: string, car: CarId, t?: number, shift: ShiftPolicy = 'clean'): number {
  const key = `${ev}|${car}|${t}|${shift}`;
  if (cache.has(key)) return cache.get(key)!;
  const tier = t ?? carById(car).cap;
  const stats = statsFromContrib(car, TIER_STAT[tier], TIER_STAT[tier], TIER_STAT[tier], tier);
  const sim = new RaceSim({ eventId: ev, seed: 101, player: { name: 'p', car, stats, paint: '#fff', perfectMul: carById(car).perfectMul }, nitroCharges: 2, shift, analysis: false });
  while (!sim.done && sim.player.finishTime === null) {
    if (sim.charges > 0 && sim.player.nitroLeft <= 0) { const { active } = sim.windowState(); if (active && !sim.usedWindows.has(active.segIndex)) sim.tapNitro(); }
    sim.step();
  }
  const r = sim.player.finishTime ?? 99;
  cache.set(key, r);
  return r;
}
/** The car fastest on an event among `field` (at their caps, or all Uprated to `t`). */
const fastest = (ev: string, field: CarId[], t?: number) => field.reduce((a, c) => (time(ev, c, t) < time(ev, a, t) ? c : a), field[0]);
/** Standing start on the Harbor Bridge at the cap, clean shifts, no nitro: seconds to 60 mph. */
function t60(car: CarId) {
  const c = carById(car);
  const sim = new RaceSim({ eventId: 'midnight-run', seed: 7, player: { name: 'p', car, stats: statsFromContrib(car, TIER_STAT[c.cap], TIER_STAT[c.cap], TIER_STAT[c.cap], c.cap), paint: '#fff' }, nitroCharges: 0, shift: 'clean', analysis: false });
  while (!sim.done && sim.player.finishTime === null) { sim.step(); if (mph(sim.player.v) >= 60) return sim.t; }
  return 99;
}

/** The courses the niches are read on (one event each; the Neon Skyline's two courses through their unlock races). */
const PROBE = ['sx-spectre', 'sx-raijin', 'corniche', 'port-sprint', 'grand-riviera', 'causeway-run', 'sx-airfield-drag', 'glacier-pass', 'summit-1000',
  'bridge-trap', 'mesa-trap', 'canyon-stage', 'canyon-qualifier', 'harbor-launch', 'skyline-run', 'cliff-esses', 'neon-mile'];

describe('the Supercar Six (1.23)', () => {
  it('are enabled late side cars on the Neon Skyline, each won in its own race after the one before (from the Tempest)', () => {
    let after: CarId = 'tempest';
    let rep = carById('tempest').unlock!.rep;
    for (const id of SIX) {
      const c = carById(id);
      expect(c.enabled, id).toBe(true);
      expect(ENABLED_CARS).toContain(c);
      expect(c.side, id).toBe(true);
      expect(c.district, id).toBe('neon');
      expect(c.cap, id).toBe(id === 'spectre' || id === 'raijin' ? 9 : 10);
      expect(c.cap, id).toBeGreaterThanOrEqual(UPRATE_MIN_BASE_CAP); // Uprate-eligible: on to T15
      expect(c.unlock, id).toMatchObject({ tier: c.cap, event: `sx-${id}`, after });
      expect(c.unlock!.rep, id).toBeGreaterThan(rep);
      expect(EVENTS.map((e) => e.id), id).toContain(`sx-${id}`);
      expect(CAR_PRICE[id], id).toBeUndefined(); // won, never bought
      expect(P.carStages(c).map((d) => d.id), id).toEqual(['half', 'key', 'podium']);
      after = id; rep = c.unlock!.rep;
    }
    // listed after every older car (dev presets and the reveal read CARS order)
    const order = CARS.map((c) => c.id);
    for (const id of SIX) expect(order.indexOf(id)).toBeGreaterThan(order.indexOf('stiletto'));
  });

  it('every per-car table is filled, and the copy reads like the game', () => {
    for (const id of SIX) {
      const c = carById(id);
      expect(c.model.length, id).toBeGreaterThan(5);
      expect(c.blurb.length, id).toBeGreaterThan(60);
      expect(c.handling?.length ?? 0, id).toBeGreaterThan(40);
      expect(c.blurb + c.handling, id).not.toMatch(/placeholder/i);
      expect(TUNE_PRICE[id], id).toBeGreaterThan(TUNE_PRICE.sovereign!); // flagship-priced Tune-ups
      expect(SIGNATURE_FINISHES[id]?.paint, id).toMatch(/^#[0-9a-f]{6}$/i);
      expect(DRIVETRAINS[id].gaugeMph, id).toBeGreaterThanOrEqual(BENCHMARK_MPH[id]!);
      expect(NITRO_STYLE[id], id).toBeTruthy();
      expect(MASTERY[id], id).toBeTruthy();
      expect(EVENTS.map((e) => e.id), `${id} mastery home`).toContain(MASTERY[id]!.home!.id);
      expect(MASTERY[id]!.home!.name, id).toBe(eventById(MASTERY[id]!.home!.id).name);
    }
    const reveal = readFileSync(new URL('../src/ui/reveal.ts', import.meta.url), 'utf8');
    const showroom = readFileSync(new URL('../src/ui/showroom.ts', import.meta.url), 'utf8');
    const dev = readFileSync(new URL('../src/dev.ts', import.meta.url), 'utf8');
    for (const id of SIX) {
      expect(reveal, id).toMatch(new RegExp(`^\\s+${id}: \\{ wall: \\[`, 'm'));
      expect(showroom, id).toMatch(new RegExp(`^\\s+${id}: \\{ wall: \\[`, 'm'));
    }
    expect(dev).toContain("case 'sx':");
    // Test & Compare runs on a Neon Skyline course of their own (not the Scrapyard fallback)
    for (const id of SIX) expect(courseFor(id).id, id).toBe('docklands');
  });

  it('unlock (and queue the reveal) when the Rep, the keystone and the unlock race are done; the chain goes in order', () => {
    const main: CarId[] = ['junker', 'beater', 'hothatch', 'muscle', 'tourer', 'tuner', 'super', 'rally', 'gt', 'ardent', 'proto', 'vireo', 'mako', 'meridian', 'sovereign', 'tempest'];
    const s = emptyGame();
    s.owned = [...main, 'kestrelr', 'wisp', 'monsoon', 'scamp', 'vandal', 'stiletto'];
    s.activeCar = 'tempest';
    // the Spectre is the only one open to chase, and the recommended car once every older car is owned
    expect(P.chaseableCars(s).map((c) => c.id)).toEqual(['spectre']);
    expect(P.nextCar(s)?.id).toBe('spectre');
    for (const id of SIX) {
      const c = carById(id);
      s.rep = c.unlock!.rep; s.crafted = [`${c.unlock!.family}:${c.unlock!.tier}`];
      P.checkUnlocks(s, []);
      expect(s.owned, id).not.toContain(id);
      s.events[`sx-${id}`] = { wins: 1, starts: 1, bestPlace: 1, bestTime: null };
      const events: { type: string }[] = [];
      P.checkUnlocks(s, events as never);
      expect(s.owned, id).toContain(id);
      expect(s.pendingReveal, id).toBe(id);
      expect(events.some((e) => e.type === 'unlock'), id).toBe(true);
      s.pendingReveal = null;
    }
    expect(P.nextCar(s)?.id).toBe('zenith'); // 1.29: the Apex cars follow the Vortex
  });

  it('drivetrains are sane and feel like the brief: lag and surge, AWD launch, a screaming V12, a two-speed EV, the W16, short gears', () => {
    for (const id of SIX) {
      const d = DRIVETRAINS[id];
      for (let i = 1; i < d.gears.length; i++) expect(d.gears[i], id).toBeGreaterThan(d.gears[i - 1]);
      expect(d.gears[d.gears.length - 1], id).toBeGreaterThanOrEqual(1.2);
      expect(d.band[0], id).toBeLessThan(d.band[1]);
      expect(d.band[1], id).toBeLessThanOrEqual(1);
      expect(d.idle, id).toBeLessThan(d.redline * 0.2);
      expect(d.lowPull ?? 0.72, id).toBeLessThanOrEqual(1);
    }
    const late = LATE.map((c) => DRIVETRAINS[c]);
    // Spectre: the most turbo lag of any car (the least pull below its band), and a short shift costs it more than the Mako
    expect(DRIVETRAINS.spectre.lowPull).toBeLessThan(Math.min(...ENABLED_CARS.filter((c) => c.id !== 'spectre').map((c) => DRIVETRAINS[c.id].lowPull ?? 0.72)));
    const early = (car: CarId) => time('bridge-trap', car, undefined, 'early') - time('bridge-trap', car);
    for (const c of ['mako', 'meridian', 'sovereign'] as const) expect(early('spectre'), c).toBeGreaterThan(early(c));
    // Raijin: the quickest 0-60 of the T9 cars
    for (const c of T9.filter((c) => c !== 'raijin')) expect(t60('raijin'), c).toBeLessThan(t60(c));
    // Corsair: the most gears of the late cars and a high, narrow band
    expect(DRIVETRAINS.corsair.gears.length).toBe(Math.max(...late.map((d) => d.gears.length)));
    expect(DRIVETRAINS.corsair.band[0]).toBeGreaterThanOrEqual(0.85);
    // Zephyr: two speeds, full torque from zero
    expect(DRIVETRAINS.zephyr.gears).toHaveLength(2);
    expect(DRIVETRAINS.zephyr.lowPull).toBe(1);
    // Nocturne: the top-speed king (the highest benchmark of every car before 1.29; the Zenith streamliner tops it)
    expect(BENCHMARK_MPH.nocturne).toBe(Math.max(...Object.entries(BENCHMARK_MPH).filter(([id]) => !APEX.includes(id)).map(([, x]) => x ?? 0)));
    // Vortex: the most grip of the late cars built to their caps, short gears and the lowest top end of the T10 cars
    const grip = (c: CarId) => statsFromContrib(c, TIER_STAT[carById(c).cap], TIER_STAT[carById(c).cap], TIER_STAT[carById(c).cap]).grip;
    for (const c of LATE.filter((c) => c !== 'vortex')) expect(grip('vortex'), c).toBeGreaterThan(grip(c));
    expect(DRIVETRAINS.vortex.gears[0]).toBeLessThan(DRIVETRAINS.raijin.gears[0]);
    for (const c of ENABLED_CARS.filter((c) => c.cap === 10 && c.id !== 'vortex')) expect(BENCHMARK_MPH.vortex!, c.id).toBeLessThan(BENCHMARK_MPH[c.id]!);
  });

  it('each owns a niche at its factory build (against every late car; the T9 pair against the T9 cars)', () => {
    const F: [CarId, string[], CarId[]][] = [
      ['nocturne', ['causeway-run', 'sx-spectre'], LATE],
      ['vortex', ['corniche', 'glacier-pass', 'cliff-esses', 'neon-mile'], LATE],
      ['zephyr', ['harbor-launch', 'canyon-qualifier'], LATE],
      ['corsair', ['grand-riviera'], LATE],
      ['spectre', ['bridge-trap', 'mesa-trap'], T9],
      ['raijin', ['harbor-launch', 'port-sprint'], T9],
    ];
    for (const [car, evs, field] of F) for (const ev of evs) expect(fastest(ev, field), `${car} ${ev}`).toBe(car);
  }, 60_000);

  it('Uprated to T15 beside every other late car, each still owns a niche', () => {
    const U: [CarId, string[]][] = [
      ['spectre', ['bridge-trap', 'mesa-trap']], ['raijin', ['harbor-launch', 'port-sprint']], ['corsair', ['summit-1000', 'skyline-run']],
      ['zephyr', ['canyon-qualifier']], ['nocturne', ['causeway-run']], ['vortex', ['corniche', 'cliff-esses']],
    ];
    for (const [car, evs] of U) for (const ev of evs) expect(fastest(ev, LATE, 15), `${car} ${ev}`).toBe(car);
  }, 60_000);

  it('none of them owns everything: each loses most courses, and the flagships stay as quick on average', () => {
    for (const t of [undefined, 15]) {
      for (const id of SIX) {
        const field = t === undefined && carById(id).cap === 9 ? T9 : LATE;
        const wins = PROBE.filter((ev) => fastest(ev, field, t) === id).length;
        expect(wins, `${id} T${t ?? 'cap'}`).toBeLessThanOrEqual(7);
        // and no better than the flagships on average (within 2.5%)
        const mean = PROBE.reduce((a, ev) => a + time(ev, id, t) / time(ev, 'sovereign', t), 0) / PROBE.length;
        expect(mean, `${id} T${t ?? 'cap'}`).toBeGreaterThan(0.975);
      }
    }
    // weaknesses: the Nocturne is heavy in hairpins, the Vortex and the Raijin run out of road on the Causeway
    expect(time('corniche', 'nocturne')).toBeGreaterThan(time('corniche', 'vortex') * 1.02);
    expect(time('causeway-run', 'vortex')).toBeGreaterThan(time('causeway-run', 'nocturne') * 1.1);
    expect(time('causeway-run', 'raijin')).toBeGreaterThan(time('causeway-run', 'spectre'));
  }, 120_000);

  it('have their own engine voice and a bespoke instrument cluster', () => {
    for (const id of SIX) expect(ENGINES[id], id).toBeTruthy();
    expect(new Set(SIX.map((id) => ENGINES[id].layout)).size).toBe(6);
    expect(ENGINES.spectre).toMatchObject({ cyl: 8, fire: 'flatplane', flutter: true });
    expect(ENGINES.spectre.turbo).toBeGreaterThan(0.8);
    expect(ENGINES.raijin.cyl).toBe(6);
    expect(ENGINES.raijin.whine).toBeGreaterThan(0);
    expect(ENGINES.corsair).toMatchObject({ cyl: 12 });
    expect(ENGINES.corsair.turbo ?? 0).toBe(0);
    expect(ENGINES.zephyr.fire).toBe('electric');
    expect(ENGINES.nocturne.cyl).toBe(16);
    expect(ENGINES.nocturne.turbo).toBeGreaterThan(1);
    expect(ENGINES.vortex).toMatchObject({ cyl: 10 });
    expect(ENGINES.vortex.gearWhine).toBeGreaterThan(0);
    const designs = SIX.map((id) => clusterStyle(id));
    expect(new Set(designs.map((d) => d.design)).size).toBe(6);
    for (const id of SIX) expect(DESIGNS[id]?.design, id).toBe(id);
    expect(clusterStyle('spectre')).toMatchObject({ layout: 'bar', digits: 'lcd', extra: 'boost' });
    expect(clusterStyle('raijin')).toMatchObject({ layout: 'dial', extra: 'hybrid' });
    expect(clusterStyle('corsair')).toMatchObject({ layout: 'screen' });
    expect(clusterStyle('zephyr')).toMatchObject({ extra: 'power', motor: true, light: true });
    expect(clusterStyle('nocturne')).toMatchObject({ extra: 'chrono' });
    expect(clusterStyle('vortex')).toMatchObject({ layout: 'screen' });
    expect(clusterStyle('vortex').lamps).toBeGreaterThanOrEqual(10);
  });
});
