// 1.22 Beyond Ten: T11–T15 parts and Uprates. Tier limits, merges to T15 (Mint skips and cascades stop at the top),
// crates (higher tiers only once a car is Uprated past T10, never from shop crates), Uprate rules, costs and the save
// round-trip, the effective cap in the loadout, fitting and Overbuilt, the Beyond events, and old saves unchanged.
import { describe, expect, it } from 'vitest';
import * as B from '../src/core/board';
import * as I from '../src/core/install';
import * as P from '../src/core/progression';
import * as UP from '../src/core/uprate';
import { computeLoadout, contribution, tierValue } from '../src/core/loadout';
import { partOnCar } from '../src/core/overbuilt';
import { decodeSave, encodeSave } from '../src/core/save';
import { GameState, Part, migrate, validateState } from '../src/core/state';
import { RaceSim } from '../src/core/race';
import { eligibleSigs } from '../src/core/signature';
import {
  BASE_MAX_TIER, BEYOND_CRATE_LIFT, CARS, DATA_MAX_TIER, EVENTS, MAX_TIER, PART_ORDER_PRICE, RIVALS, SCRAP_VALUE, TIER_STAT,
  carById, eventById, scrapOrderCost,
} from '../src/data/tables';
import { UPRATE_MAX_CAP, UPRATE_STEPS } from '../src/data/uprate';
import { emptyGame, put, at, totalMass } from './helpers';

/** A late save: every car to the Tempest owned, rich enough for any Uprate. */
function late(): GameState {
  const s = emptyGame(3);
  s.owned = ['junker', 'beater', 'hothatch', 'muscle', 'tourer', 'tuner', 'super', 'rally', 'gt', 'ardent', 'proto', 'vireo', 'mako', 'meridian', 'sovereign', 'tempest'];
  s.activeCar = 'tempest';
  s.cash = 50_000_000; s.scrap = 1_000_000; s.rep = 500_000;
  return s;
}
const part = (s: GameState, f: Part['f'], t: number, q: Part['q'] = 'std'): Part => ({ id: s.nextPartId++, f, t, q });

describe('tiers T11–T15', () => {
  it('the top tier is T15 and every per-tier table reaches it', () => {
    expect(MAX_TIER).toBe(15);
    expect(DATA_MAX_TIER).toBe(15);
    expect(BASE_MAX_TIER).toBe(10);
    expect(TIER_STAT).toHaveLength(16);
    expect(SCRAP_VALUE).toHaveLength(16);
    for (let t = 2; t <= 15; t++) {
      expect(TIER_STAT[t]).toBeGreaterThan(TIER_STAT[t - 1]);
      if (t >= 6) expect(SCRAP_VALUE[t]).toBe(SCRAP_VALUE[t - 1] * 2); // recycling keeps a merge's value: 2× a tier
    }
    // a higher tier always beats a lower Polished one (T11 beats a Polished T10, then a flat quality add past T10)
    for (let t = 2; t <= 15; t++) expect(tierValue(t, 'std')).toBeGreaterThan(tierValue(t - 1, 'polished'));
    expect(tierValue(13, 'mint')).toBe(TIER_STAT[13] + 20);
    expect(tierValue(9, 'polished')).toBeCloseTo(TIER_STAT[9] * 1.15, 9); // unchanged up to T10
    // the counter never sells T10 or more
    expect(PART_ORDER_PRICE.length - 1).toBe(9);
  });

  it('two T14s merge into the T15; a T15 is the top and never merges; a Mint never skips past T15', () => {
    const s = emptyGame();
    B.luck.force = 'mint';
    put(s, 0, 0, 'engine', 14); put(s, 0, 1, 'engine', 14);
    B.moveOrFuse(s, at(s, 0, 0), at(s, 0, 1), 0);
    expect(s.board[1]).toMatchObject({ t: 15, q: 'mint' });
    put(s, 0, 0, 'engine', 13); put(s, 1, 0, 'engine', 13);
    B.moveOrFuse(s, at(s, 1, 0), at(s, 0, 0), 0); // a Mint T13 pair skips to T15 at most
    expect(s.board[0]).toMatchObject({ t: 15 });
    B.luck.force = 'std';
    const ev = B.moveOrFuse(s, at(s, 0, 0), at(s, 0, 1), 0);
    expect(ev[0]).toMatchObject({ type: 'invalid' });
    expect(B.mergeBlocker(s.board[0], s.board[1])).toMatch(/T15/);
    B.luck.force = null;
  });

  it('before any Uprate a cascade and Merge All stop at T10 as before; a direct drop still makes a T11', () => {
    const s = emptyGame();
    B.luck.force = 'std';
    put(s, 0, 0, 'engine', 9); put(s, 0, 1, 'engine', 9); put(s, 1, 1, 'engine', 10);
    B.moveOrFuse(s, at(s, 0, 0), at(s, 0, 1), 0);
    expect(s.board[1]).toMatchObject({ t: 10 }); // no cascade into the T10 below it
    expect(B.hasAnyPair(s)).toBe(false);
    B.mergeAll(s);
    expect(B.allParts(s).filter((p) => p.t === 10)).toHaveLength(2);
    B.moveOrFuse(s, at(s, 1, 1), at(s, 0, 1), 0);
    expect(s.board[1]).toMatchObject({ t: 11 });
    B.luck.force = null;
  });

  it('a cascade climbs through T11–T15 and stops at the top (mass is conserved)', () => {
    const s = late();
    UP.uprateCar(s, 'tempest');
    B.luck.force = 'std';
    put(s, 2, 2, 'turbo', 11); put(s, 2, 1, 'turbo', 11); put(s, 1, 2, 'turbo', 12); put(s, 2, 3, 'turbo', 13); put(s, 3, 2, 'turbo', 14);
    const before = totalMass(s);
    B.moveOrFuse(s, at(s, 2, 1), at(s, 2, 2), 0);
    expect(s.board[2 * s.cols + 2]).toMatchObject({ f: 'turbo', t: 15 });
    expect(totalMass(s)).toBe(before);
    expect(B.hasAnyPair(s)).toBe(false);
    // Merge All never pairs two T15s
    put(s, 0, 0, 'turbo', 15);
    B.mergeAll(s);
    expect(B.allParts(s).filter((p) => p.t === 15)).toHaveLength(2);
    B.luck.force = null;
  });

  it('saves keep T11–T15 parts (board, rack, storage, fitted) and drop anything past T15', () => {
    const s = late();
    put(s, 0, 0, 'engine', 15, 'mint');
    s.tray[0] = part(s, 'tires', 12, 'polished');
    s.shelf = [part(s, 'turbo', 14)];
    s.installed = { tempest: { engine: part(s, 'engine', 13), tires: part(s, 'tires', 11), turbo: part(s, 'turbo', 15) } };
    expect(validateState(s)).toEqual([]);
    const back = decodeSave(encodeSave(s))!;
    expect(back.board[0]).toMatchObject({ t: 15, q: 'mint' });
    expect(back.installed.tempest!.turbo!.t).toBe(15);
    expect(back.shelf![0]!.t).toBe(14);
    const bad = structuredClone(s);
    bad.board[1] = { id: bad.nextPartId++, f: 'engine', t: 16, q: 'std' };
    expect(validateState(bad)).toContain('board parts');
  });
});

describe('Uprates', () => {
  it('cost a steeply rising amount of cash and scrap per step, with a Rep gate', () => {
    expect(UPRATE_STEPS.map((u) => u.cap)).toEqual([9, 10, 11, 12, 13, 14, 15]);
    for (let i = 1; i < UPRATE_STEPS.length; i++) {
      expect(UPRATE_STEPS[i].cash).toBeGreaterThan(UPRATE_STEPS[i - 1].cash * 1.4);
      expect(UPRATE_STEPS[i].scrap).toBeGreaterThan(UPRATE_STEPS[i - 1].scrap);
      expect(UPRATE_STEPS[i].rep).toBeGreaterThanOrEqual(UPRATE_STEPS[i - 1].rep);
    }
    // the five steps past T10 are the biggest sink in the game: more than every car price and Garage upgrade together
    const beyond = UPRATE_STEPS.filter((u) => u.cap > 10).reduce((a, u) => a + u.cash, 0);
    expect(beyond).toBeGreaterThan(3_000_000);
  });

  it('one step at a time, on owned cars from a factory T8 up, once the Sovereign is owned, to T15', () => {
    const s = late();
    s.owned = s.owned.filter((c) => c !== 'sovereign' && c !== 'tempest');
    expect(UP.uprateOffer(s, 'proto').ok).toBe(false); // Uprates open with the Sovereign
    expect(UP.uprateOffer(s, 'proto').why).toMatch(/Sovereign/);
    s.owned.push('sovereign');
    expect(UP.uprateOffer(s, 'muscle').ok).toBe(false); // a T5 car can't be Uprated
    expect(UP.uprateOffer(s, 'tempest').why).toMatch(/Own the Tempest/);
    // the Halcyon X (T9) catches up to T10, then goes on
    expect(UP.uprateCar(s, 'proto')[0]).toMatchObject({ type: 'uprate', from: 9, cap: 10 });
    expect(UP.carCap(s, 'proto')).toBe(10);
    const cash0 = s.cash, scrap0 = s.scrap;
    expect(UP.uprateCar(s, 'sovereign')[0]).toMatchObject({ type: 'uprate', from: 10, cap: 11, cash: 240000, scrap: 2000 });
    expect(cash0 - s.cash).toBe(240000);
    expect(scrap0 - s.scrap).toBe(2000);
    for (let k = 0; k < 4; k++) UP.uprateCar(s, 'sovereign');
    expect(UP.carCap(s, 'sovereign')).toBe(15);
    expect(UP.uprateCar(s, 'sovereign')[0]).toMatchObject({ type: 'invalid' });
    expect(UP.uprateOffer(s, 'sovereign').why).toMatch(/T15/);
    expect(UP.bestCap(s)).toBe(15);
  });

  it('refuses without the cash, the scrap or the Rep, and changes nothing', () => {
    const s = late();
    s.cash = 1000;
    const snap = JSON.stringify(s);
    expect(UP.uprateCar(s, 'sovereign')[0]).toMatchObject({ type: 'invalid' });
    expect(JSON.stringify(s)).toBe(snap);
    s.cash = 1e7; s.scrap = 10;
    expect(UP.uprateOffer(s, 'sovereign').why).toMatch(/scrap/);
    s.scrap = 1e6; s.rep = 100;
    expect(UP.uprateOffer(s, 'sovereign').why).toMatch(/Rep/);
  });

  it('round-trips through a save; a damaged or old save keeps every car at its factory cap', () => {
    const s = late();
    UP.uprateCar(s, 'tempest'); UP.uprateCar(s, 'tempest');
    const back = decodeSave(encodeSave(s))!;
    expect(back.uprate).toEqual({ tempest: 2 });
    expect(UP.carCap(back, 'tempest')).toBe(12);
    const raw = JSON.parse(JSON.stringify(s));
    raw.uprate = { tempest: 99, junker: 3, nope: 2, sovereign: 1.5, mako: -1 };
    const m = migrate(raw)!;
    expect(m.uprate).toEqual({ tempest: 5 }); // capped at T15, unknown / unowned / small cars / bad numbers dropped
    const old = JSON.parse(JSON.stringify(s));
    delete old.uprate;
    const o = migrate(old)!;
    expect(o.uprate).toBeUndefined();
    for (const c of CARS) expect(UP.carCap(o, c.id)).toBe(c.cap);
  });
});

describe('the effective cap everywhere', () => {
  it('the loadout, Overbuilt and fit read carCap; a stock-class race still uses its own part cap', () => {
    const s = late();
    s.installed = { tempest: { engine: part(s, 'engine', 13), tires: part(s, 'tires', 13), turbo: part(s, 'turbo', 13) } };
    const factory = structuredClone(s);
    const stock = computeLoadout(s, 'tempest');
    expect(stock.blocked.engine?.t).toBe(13); // runs at T10 on a factory Tempest, Overbuilt +3
    expect(stock.stats.over).toMatchObject({ engine: 3, tires: 3, turbo: 3 });
    UP.uprateCar(s, 'tempest'); UP.uprateCar(s, 'tempest');
    const up12 = computeLoadout(s, 'tempest');
    expect(up12.stats.over).toMatchObject({ engine: 1, tires: 1, turbo: 1 });
    expect(up12.stats.top).toBeGreaterThan(stock.stats.top);
    expect(up12.stats.accel).toBeGreaterThan(stock.stats.accel);
    UP.uprateCar(s, 'tempest');
    const full = computeLoadout(s, 'tempest');
    expect(full.blocked).toEqual({});
    expect(full.stats.over).toBeUndefined();
    // a stock-class race (part cap T7) still runs every part at T7, with no Overbuilt
    const capped = computeLoadout(s, 'tempest', undefined, 7);
    expect(capped.stats.over).toBeUndefined();
    expect(capped.stats.top).toBeCloseTo(computeLoadout(factory, 'tempest', undefined, 7).stats.top, 9);
    expect(partOnCar(s, { f: 'engine', t: 14 }, 'tempest')).toMatchObject({ runsAs: 13, steps: 1 });
    expect(partOnCar(s, { f: 'engine', t: 13 }, 'tempest').full).toBe(true);
  });

  it('an Uprate alone changes nothing, and a car at T10 or below is exactly as before', () => {
    const s = late();
    s.installed = { tempest: { engine: part(s, 'engine', 10, 'polished'), tires: part(s, 'tires', 10, 'mint'), turbo: part(s, 'turbo', 10) } };
    const a = computeLoadout(s, 'tempest').stats;
    UP.uprateCar(s, 'tempest');
    const b = computeLoadout(s, 'tempest').stats;
    expect(b.top).toBeCloseTo(a.top, 9);
    expect(b.accel).toBeCloseTo(a.accel, 9);
    expect(b.grip).toBeCloseTo(a.grip, 9);
  });

  it('recommended fit and Auto Fit take T11–T15 parts once the cap allows; another car never loses its part', () => {
    const s = late();
    s.installed = { tempest: { engine: part(s, 'engine', 10) }, sovereign: { engine: part(s, 'engine', 12) } };
    put(s, 0, 0, 'engine', 11);
    put(s, 0, 2, 'tires', 14);
    // factory Tempest: the T14 Tires is Overbuilt (+3, the most) and fits; the T11 Engine adds Overbuilt +1
    expect(I.recommendedFit(s, 'tempest').tires?.part.t).toBe(14);
    UP.uprateCar(s, 'tempest');
    UP.uprateCar(s, 'tempest');
    const rec = I.recommendedFit(s, 'tempest');
    expect(rec.engine?.part.t).toBe(12); // the Sovereign's T12, strictly better than the bench T11
    I.fitRecommended(s, 'tempest');
    expect(s.installed.tempest!.engine!.t).toBe(12);
    expect(s.installed.tempest!.tires!.t).toBe(14);
  });

  it('signature drops and crates read the best effective cap; shop crates never lift', () => {
    const s = late();
    expect(eligibleSigs(s, 'engine').length).toBeGreaterThan(0);
    s.upgrades.crateTier = 4;
    const roll = (src: 'printer' | 'shop' | 'race') => { const c = { kind: 'std' as const, source: src }; return B.crateContents(s, c).t; };
    const tiers = (src: 'printer' | 'shop' | 'race') => Array.from({ length: 200 }, () => roll(src));
    expect(Math.max(...tiers('printer'))).toBeLessThanOrEqual(3); // no Uprate: T1–T3 as before
    for (let k = 0; k < 5; k++) UP.uprateCar(s, 'tempest');
    expect(UP.bestCap(s)).toBe(15);
    const pr = tiers('printer');
    expect(Math.min(...pr)).toBe(1 + BEYOND_CRATE_LIFT[15]);
    expect(Math.max(...pr)).toBe(3 + BEYOND_CRATE_LIFT[15]);
    expect(Math.max(...tiers('race'))).toBe(3 + BEYOND_CRATE_LIFT[15]);
    expect(Math.max(...tiers('shop'))).toBeLessThanOrEqual(3);
    // buying a scrap crate and recycling its part still never pays
    expect(SCRAP_VALUE[3]).toBeLessThan(10);
    // orders stay at T9 at most, even on a T15 car; a scrap order stays at twice its recycle value
    expect(B.orderMaxTier(s)).toBe(9);
    expect(B.orderPart(s, 'engine', 10)[0]).toMatchObject({ type: 'invalid' });
    expect(scrapOrderCost(9)).toBe(SCRAP_VALUE[9] * 2);
    // a Polished T11 is worth a flat +20 over the T11 (contribution)
    expect(contribution({ id: 1, f: 'engine', t: 11, q: 'polished' })).toBe(TIER_STAT[11] + 20);
  });
});

describe('the Beyond events', () => {
  const beyond = EVENTS.filter((e) => e.requires.cap && e.district === 'beyond'); // (1.29: the Apex Frontier's races are cap-gated too, data/apex.ts)
  it('five rungs T11–T15 and a speed trap, each opened by an Uprate to its cap', () => {
    expect(beyond.map((e) => e.id)).toEqual(['beyond-1', 'beyond-2', 'beyond-3', 'beyond-4', 'beyond-5', 'beyond-trap']);
    expect(beyond.filter((e) => !e.speedTrap).map((e) => e.requires.cap)).toEqual([11, 12, 13, 14, 15]);
    const s = late();
    for (const e of beyond) expect(P.eventUnlocked(s, e).ok).toBe(false);
    expect(P.eventUnlocked(s, eventById('beyond-1')).why).toMatch(/Uprate a car to T11/);
    UP.uprateCar(s, 'sovereign');
    expect(P.eventUnlocked(s, eventById('beyond-1')).ok).toBe(true);
    expect(P.eventUnlocked(s, eventById('beyond-2')).ok).toBe(false);
    // purses rise rung by rung, and every rival exists
    for (let i = 1; i < 5; i++) expect(beyond[i].payout.cash[0]).toBeGreaterThan(beyond[i - 1].payout.cash[0]);
    for (const e of beyond) for (const r of e.rivals) expect(RIVALS[r]).toBeDefined();
    // away earnings and jobs stay at the T10 rate (the Beyond purses are earned by racing)
    for (let k = 0; k < 4; k++) UP.uprateCar(s, 'sovereign');
    for (const e of beyond) s.events[e.id] = { wins: 1, starts: 1, bestPlace: 1, bestTime: 20 } as never;
    expect(P.stagePurse(s).event.requires.cap).toBeUndefined();
  });

  it('race sane at T15: a full T15 Tempest beats the Apex Crown clean, under 400 mph and with finite numbers', () => {
    const s = late();
    for (let k = 0; k < 5; k++) UP.uprateCar(s, 'tempest');
    s.tune = { tempest: 3 };
    s.installed = { tempest: { engine: part(s, 'engine', 15), tires: part(s, 'tires', 15), turbo: part(s, 'turbo', 15) } };
    const lo = computeLoadout(s, 'tempest');
    const sim = new RaceSim({ eventId: 'beyond-5', seed: 5, player: { name: 'p', car: 'tempest', stats: lo.stats, paint: '#fff' }, nitroCharges: 2, shift: 'clean', launch: 'perfect', rivalShift: 'clean', analysis: false });
    let vmax = 0;
    while (!sim.done) {
      if (sim.charges > 0 && sim.player.nitroLeft <= 0) { const { active } = sim.windowState(); if (active && !sim.usedWindows.has(active.segIndex)) sim.tapNitro(); }
      sim.step();
      vmax = Math.max(vmax, sim.player.v);
      expect(Number.isFinite(sim.player.v)).toBe(true);
    }
    const out = sim.outcome();
    expect(out.place).toBe(1);
    expect(vmax * 2.23694).toBeLessThan(400);
    expect(sim.rpm()).toBeLessThan(20000);
    // the same car on its T10 build (an Uprate alone does nothing) loses
    s.installed.tempest = { engine: part(s, 'engine', 10), tires: part(s, 'tires', 10), turbo: part(s, 'turbo', 10) };
    const sim2 = new RaceSim({ eventId: 'beyond-5', seed: 5, player: { name: 'p', car: 'tempest', stats: computeLoadout(s, 'tempest').stats, paint: '#fff' }, nitroCharges: 2, shift: 'clean', launch: 'perfect', rivalShift: 'clean', analysis: false });
    while (!sim2.done) sim2.step();
    expect(sim2.outcome().place).toBeGreaterThan(1);
  });

  it('the cap past T10 is reachable only by Uprate: no car is built past T10', () => {
    for (const c of CARS) expect(c.cap).toBeLessThanOrEqual(10);
    expect(UPRATE_MAX_CAP).toBe(MAX_TIER);
    expect(carById('sovereign').cap).toBe(10);
  });
});
