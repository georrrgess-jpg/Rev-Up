// 1.17 Car Mastery balance (BALANCE): upgrades you can see, skill against build, Storage parts that arrive fitted,
// the main use of scrap, the new milestones and a night away. Measurements behind these: tests/probe-balance.test.ts.
import { describe, expect, it } from 'vitest';
import { fitStoredOnArrival } from '../src/core/install';
import { computeLoadout, statsFromContrib } from '../src/core/loadout';
import * as P from '../src/core/progression';
import { scrapUse } from '../src/core/scrapUse';
import type { Part } from '../src/core/state';
import { CarId, FAMILY_SLOPE, STAT_SCALE, TIER_STAT, carById, scrapOrderCost } from '../src/data/tables';
import { buildStats } from './ladder';
import { cell, metrics, DRAG, scaled } from './probe-balance.test';
import { courseEvent, courseFor, courseTrack } from '../src/core/testDrive';
import { emptyGame } from './helpers';

const part = (s: ReturnType<typeof emptyGame>, f: Part['f'], t: number, q: Part['q'] = 'std'): Part => ({ id: s.nextPartId++, f, t, q });

describe('1.17 balance: upgrades change the car in ways you can see', () => {
  it('a car built to its cap is exactly as before (rivals and every full-build tuning unchanged)', () => {
    for (const car of ['hothatch', 'muscle', 'rally', 'vireo', 'sovereign'] as CarId[]) {
      const c = carById(car);
      const A = TIER_STAT[c.cap];
      const st = statsFromContrib(car, A, A, A);
      expect(st.top).toBeCloseTo(c.base.top + A * STAT_SCALE.top, 9);
      expect(st.accel).toBeCloseTo(c.base.accel + A * STAT_SCALE.accel, 9);
      expect(st.grip).toBeCloseTo(c.base.grip + A * STAT_SCALE.grip, 9);
    }
    // the first car keeps the old steps (the opening races are unchanged)
    const j = carById('junker');
    expect(statsFromContrib('junker', TIER_STAT[1], TIER_STAT[1], TIER_STAT[1]).top).toBeCloseTo(j.base.top + TIER_STAT[1] * STAT_SCALE.top, 9);
    // below the cap a Tires tier is worth less than before (it was 2–5× an Engine or Turbo tier in a race)
    expect(FAMILY_SLOPE.grip).toBeLessThan(1);
  });

  it('one tier up moves the number a player reads: Engine → top speed, Tires → bend exit, Turbo → launch (Test & Compare)', () => {
    for (const [car, t] of [['hothatch', 3], ['muscle', 4], ['tourer', 5], ['rally', 7], ['gt', 7], ['proto', 8]] as [CarId, number][]) {
      const course = courseFor(car);
      const ev = courseEvent(course);
      const m = (tiers: [number, number, number]) => {
        const st = buildStats({ car, tiers, label: '' });
        return { c: metrics(car, st, courseTrack(course), course.bend, ev), d: metrics(car, st, DRAG, 0, ev) };
      };
      const b = m([t, t, t]), e = m([t + 1, t, t]), ti = m([t, t + 1, t]), u = m([t, t, t + 1]);
      expect(e.d.top - b.d.top, `${car} engine top mph`).toBeGreaterThanOrEqual(8);
      expect(ti.c.exit - b.c.exit, `${car} tires exit mph`).toBeGreaterThanOrEqual(1);
      expect(b.c.launch - u.c.launch, `${car} turbo launch s`).toBeGreaterThan(0.005);
      expect(b.c.t60 - u.c.t60, `${car} turbo 0–60 s`).toBeGreaterThan(0.01);
      // and each is worth time over the test course
      for (const [n, x] of [['engine', e], ['tires', ti], ['turbo', u]] as const) expect(b.c.time - x.c.time, `${car} ${n} time`).toBeGreaterThan(0.01);
    }
  });
});

describe('1.17 balance: skill against build', () => {
  // the same rivals and seeds: a clean driver with Perfect boosts in a ~5% weaker car wins a close race; late shifts
  // and late boosts in the stronger car lose it (Neon Mile, Red Canyon, Glacier Pass: mid and late game)
  it('a skilled driver in a ~5% weaker build beats the field; a sloppy one in the stronger build does not', () => {
    for (const [ev, car, t] of [['neon-mile', 'tourer', 6], ['canyon-stage', 'rally', 8], ['glacier-pass', 'gt', 8]] as [string, CarId, number][]) {
      const strong = buildStats({ car, tiers: [t, t, t], label: '' });
      const weak = cell(ev, car, scaled(strong, 0.95), 'clean', 'perfect', 6);
      const sloppy = cell(ev, car, strong, 'ordinary', 'late', 6);
      expect(weak.wins, `${ev} weaker + clean`).toBeGreaterThanOrEqual(4);
      expect(weak.margin, `${ev} close`).toBeGreaterThan(-0.4);
      expect(sloppy.wins, `${ev} stronger + sloppy`).toBeLessThanOrEqual(2);
      expect(weak.time).toBeLessThan(sloppy.time);
    }
  });
});

describe('1.17 Parts Storage: a part kept for the next car arrives fitted', () => {
  it('the best stored part per slot is fitted on arrival, the replaced part goes to Storage, nothing is lost', () => {
    const s = emptyGame();
    s.owned = ['junker', 'beater', 'hothatch', 'muscle', 'tourer'];
    s.activeCar = 'tourer';
    const benchTires = part(s, 'tires', 5);
    (s.installed ??= {}).tourer = { tires: benchTires };
    const t6 = part(s, 'tires', 6), t8 = part(s, 'engine', 8), t2 = part(s, 'turbo', 2);
    s.shelf = [t6, t8, t2];
    const before = [...s.shelf.map((p) => p!.id), benchTires.id].sort();
    const ev = fitStoredOnArrival(s, 'tourer');
    expect(s.installed.tourer!.tires!.id).toBe(t6.id);
    expect(s.installed.tourer!.engine!.id).toBe(t8.id); // over the cap: runs as T6 + Overbuilt
    expect(s.installed.tourer!.turbo!.id).toBe(t2.id); // an empty slot takes what there is
    expect(ev.filter((e) => e.type === 'install')).toHaveLength(3);
    const after = [...(s.shelf ?? []).map((p) => p!.id), ...Object.values(s.installed.tourer!).map((p) => p!.id)].sort();
    expect(after).toEqual(before);
    expect(computeLoadout(s, 'tourer').stats.over?.engine).toBe(2);
    // a stored part no better than what is fitted stays in Storage
    const s2 = emptyGame();
    s2.owned = ['junker', 'beater', 'hothatch', 'muscle'];
    const best = part(s2, 'engine', 5);
    (s2.installed ??= {}).muscle = { engine: best };
    s2.shelf = [part(s2, 'engine', 4)];
    expect(fitStoredOnArrival(s2, 'muscle')).toEqual([]);
    expect(s2.installed.muscle!.engine!.id).toBe(best.id);
  });
});

describe('1.17 scrap: one clear use first', () => {
  it('toward the next car when the scrap covers the keystone ingredient; else a polish for the car you drive; else what it saves for', () => {
    const s = emptyGame();
    s.owned = ['junker', 'beater', 'hothatch'];
    s.activeCar = 'hothatch';
    s.rep = 1200;
    const g = P.goalStatus(s)!;
    const u = scrapUse(s);
    expect(u.kind).toBe('order');
    if (u.kind !== 'order') return;
    expect(u.family).toBe(g.family);
    expect(u.tier).toBeLessThan(g.tier);
    expect(u.afford).toBe(false);
    s.scrap = scrapOrderCost(u.tier);
    const v = scrapUse(s);
    expect(v.kind === 'order' && v.afford).toBe(true);
    // two of that tier held: the order is not the best use; a polish of a fitted part is
    s.scrap = 2000;
    s.board[0] = part(s, g.family, u.tier); s.board[1] = part(s, g.family, u.tier);
    (s.installed ??= {}).hothatch = { tires: part(s, 'tires', 4) };
    const w = scrapUse(s);
    expect(w.kind).toBe('polish');
    expect(w.text).toMatch(/Polish/);
  });
});

describe('1.17 milestones in the dull stretches', () => {
  it('the Mako, Ironhorse, Ardent and Tempest stretches each get one more milestone that pays something usable', () => {
    for (const [car, id] of [['mako', 'rep18'], ['muscle', 'rep80'], ['ardent', 'rep25'], ['tempest', 'rep80']] as [CarId, string][]) {
      const d = P.carStages(carById(car)).find((x) => x.id === id);
      expect(d, `${car}:${id}`).toBeTruthy();
      expect(P.stageRewardText(emptyGame(), d!.reward).length).toBeGreaterThan(3);
    }
    const tune = P.carStages(carById('mako')).find((x) => x.id === 'rep18')!;
    expect(tune.reward.tune).toBe(true);
  });
});

describe('1.17 away earnings: a welcome boost that leaves the goals', () => {
  it('a full night pays many race purses, but never a third of the next car', () => {
    const s = emptyGame();
    s.owned = ['junker', 'beater', 'hothatch', 'muscle', 'tourer', 'tuner', 'super'];
    s.activeCar = 'super';
    const purse = P.stagePurse(s).cash;
    const night = P.offlinePayout(s, 8 * 3600).cash;
    expect(night).toBeGreaterThanOrEqual(10 * purse);
    expect(night).toBeLessThanOrEqual((P.offlineBuyCap(s) ?? Infinity));
    expect(P.offlineBuyCap(s)).toBeLessThanOrEqual(30_000 * 0.31);
  });
});
