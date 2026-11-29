// 1.15 Sound & Style: the body kit (Customize). Catalogue, per-car anchors, purchase / fit rules and save migration.
import { describe, expect, it } from 'vitest';
import { Game } from '../src/core/game';
import { MemoryKV, encodeSave, saveKey } from '../src/core/save';
import { migrate, newGame, validateState } from '../src/core/state';
import * as S from '../src/core/style';
import { EARNED_ONLY_SLOTS, KIT_ITEMS, KIT_SLOT_IDS, SUPER_LOOK_CARS, kitFitBlock, kitItem } from '../src/data/kit';
import { ENABLED_CARS, STYLE_ITEMS, onCashStep } from '../src/data/tables';
import { SLOT_ANCHORS } from '../src/render/carKit';
import { carLengthM, kitAnchors } from '../src/render/car';
import type { CarId } from '../src/data/tables';

const T0 = 1_700_000_000_000;
const PLAYER_CARS = ENABLED_CARS.map((c) => c.id);

/** A state that owns `n` cars (the first n on the ladder) with `cash`. */
function garage(n: number, cash: number) {
  const s = newGame(T0);
  s.owned = PLAYER_CARS.slice(0, n) as CarId[];
  s.cash = cash;
  return s;
}

describe('kit catalogue', () => {
  it('has many parts in every slot, unique ids, prices on the cash steps', () => {
    expect(KIT_ITEMS.length).toBeGreaterThanOrEqual(60);
    // 1.18: every shop slot has a choice; the Mastery badge is earned only (tests/mastery-fx.test.ts)
    for (const slot of KIT_SLOT_IDS) if (!EARNED_ONLY_SLOTS.includes(slot)) expect(KIT_ITEMS.filter((i) => i.slot === slot).length, slot).toBeGreaterThanOrEqual(3);
    expect(new Set(KIT_ITEMS.map((i) => i.id)).size).toBe(KIT_ITEMS.length);
    for (const i of KIT_ITEMS) {
      expect(i.id).toBe(`kit:${i.slot}:${i.value}`);
      expect(onCashStep(i.price)).toBe(true);
      expect(i.price).toBeGreaterThan(0);
    }
    // cheap enough to use early, a few premium pieces late
    expect(KIT_ITEMS.filter((i) => i.opens <= 1 && i.price <= 300).length).toBeGreaterThanOrEqual(10);
    expect(Math.max(...KIT_ITEMS.map((i) => i.price))).toBeGreaterThanOrEqual(3000);
    // eighteen rim designs
    expect(STYLE_ITEMS.filter((i) => i.kind === 'wheel').length).toBe(18);
  });

  it('keeps supercar identity: the active wing and light blades only on supercars, no exhaust on the Tempest', () => {
    const active = kitItem('kit:spoiler:active')!;
    for (const car of PLAYER_CARS) expect(kitFitBlock(active, car) === null).toBe(SUPER_LOOK_CARS.includes(car));
    expect(kitFitBlock(kitItem('kit:exhaust:twin')!, 'tempest')).toMatch(/electric/i);
    expect(kitFitBlock(kitItem('kit:exhaust:twin')!, 'mako')).toBeNull();
  });
});

describe('kit anchors', () => {
  it('every player car has every anchor of every slot, on the car', () => {
    for (const car of PLAYER_CARS) {
      const a = kitAnchors(car);
      const L = carLengthM(car);
      for (const slot of KIT_SLOT_IDS) for (const key of SLOT_ANCHORS[slot]) {
        const v = a[key] as unknown as Record<string, number>;
        expect(v, `${car} ${slot} ${key}`).toBeTruthy();
        for (const n of Object.values(v)) expect(Number.isFinite(n), `${car} ${slot} ${key}`).toBe(true);
      }
      expect(a.deck.x).toBeGreaterThanOrEqual(0); expect(a.deck.x).toBeLessThan(L * 0.3);
      expect(a.deck.y).toBeGreaterThan(0.5); expect(a.deck.y).toBeLessThan(1.6);
      expect(a.roofEnd.y).toBeGreaterThanOrEqual(a.deck.y - 0.05);
      expect(a.nose.x).toBeCloseTo(L, 5); expect(a.nose.y).toBeGreaterThan(0); expect(a.nose.y).toBeLessThan(0.6);
      expect(a.tail.x).toBeLessThan(0.2); expect(a.tail.y).toBeGreaterThan(0); expect(a.tail.y).toBeLessThan(0.6);
      expect(a.sill.x1 - a.sill.x0, car).toBeGreaterThan(0.5);
      expect(a.hood.x1 - a.hood.x0, car).toBeGreaterThan(0.25);
      expect(a.hood.x1).toBeLessThanOrEqual(L);
      expect(a.door.x).toBeGreaterThan(a.arches.r); expect(a.door.x).toBeLessThan(a.arches.f);
      expect(a.door.h).toBeGreaterThan(0.2);
      expect(a.arches.f).toBeGreaterThan(a.arches.r);
    }
  });
});

describe('buying and fitting kit parts', () => {
  it('charges once, fits the part, and fits for free on another car', () => {
    const s = garage(3, 1000);
    expect(S.buyKit(s, 'kit:spoiler:ducktail', 'beater')).toEqual([{ type: 'styleBought', item: 'kit:spoiler:ducktail', car: 'beater' }]);
    expect(s.cash).toBe(550);
    expect(s.style.beater?.kit?.spoiler).toBe('ducktail');
    expect(S.buyKit(s, 'kit:spoiler:ducktail', 'hothatch')).toEqual([]);
    expect(s.cash).toBe(550);
    expect(s.style.hothatch?.kit?.spoiler).toBe('ducktail');
    expect(s.owns.filter((o) => o === 'kit:spoiler:ducktail')).toHaveLength(1);
    expect(S.carStyle(s, 'beater').kit).toEqual({ spoiler: 'ducktail' });
  });

  it('refuses short cash, locked parts, parts that do not fit and cars not owned', () => {
    const s = garage(2, 100);
    expect(S.buyKit(s, 'kit:front:lip', 'junker')[0]).toMatchObject({ type: 'invalid' }); // $250 > $100
    s.cash = 99999;
    expect(S.buyKit(s, 'kit:spoiler:swan', 'junker')[0]).toMatchObject({ type: 'invalid', reason: 'Not available yet' });
    expect(S.buyKit(s, 'kit:leds:cyan', 'junker')[0]).toMatchObject({ type: 'invalid', reason: 'Supercars only' });
    expect(S.buyKit(s, 'kit:front:lip', 'tempest')[0]).toMatchObject({ type: 'invalid' });
    expect(S.applyKit(s, 'junker', 'front', 'lip')[0]).toMatchObject({ type: 'invalid', reason: 'Not owned' });
    expect(s.cash).toBe(99999);
    expect(s.owns.some((o) => o.startsWith('kit:'))).toBe(false);
  });

  it('lets supercars wear the supercar parts, and removes a part or resets the whole look', () => {
    const s = garage(PLAYER_CARS.indexOf('tempest') + 1, 50000);
    expect(S.buyKit(s, 'kit:spoiler:active', 'tempest')[0].type).toBe('styleBought');
    expect(S.buyKit(s, 'kit:leds:gold', 'tempest')[0].type).toBe('styleBought');
    expect(S.buyKit(s, 'kit:spoiler:active', 'muscle')[0]).toMatchObject({ type: 'invalid' });
    expect(S.buyKit(s, 'kit:underglow:cyan', 'tempest')[0].type).toBe('styleBought');
    expect(S.kitCount(s, 'tempest')).toBe(3);
    S.applyKit(s, 'tempest', 'underglow', null);
    expect(s.style.tempest?.kit).toEqual({ spoiler: 'active', leds: 'gold' });
    s.style.tempest!.wheel = 'forged';
    s.paints.tempest = '#ffffff';
    S.resetLook(s, 'tempest');
    expect(s.style.tempest?.kit).toBeUndefined();
    expect(s.style.tempest?.wheel).toBeUndefined();
    expect(s.paints.tempest).toBeUndefined();
    expect(s.owns).toContain('kit:leds:gold'); // still owned: refit for free
    expect(S.buyKit(s, 'kit:leds:gold', 'tempest')).toEqual([]);
  });

  it('lists every part of a slot with owned / on / locked / fit state', () => {
    const s = garage(1, 0);
    const rows = S.kitItems(s, 'junker', 'spoiler');
    expect(rows.length).toBe(KIT_ITEMS.filter((i) => i.slot === 'spoiler').length);
    expect(rows.find((r) => r.item.value === 'gt')!.locked).toMatch(/3rd car/);
    expect(rows.find((r) => r.item.value === 'active')!.block).toBe('Supercars only');
    expect(rows.find((r) => r.item.value === 'lip')!.locked).toBeNull();
  });

  it('goes through the game transaction and survives a reload', () => {
    const kv = new MemoryKV();
    const g = new Game(kv, '/t/', T0);
    g.transact((d) => { d.cash = 2000; return []; }, T0);
    g.transact((d) => S.buyKit(d, 'kit:exhaust:twin', 'junker'), T0 + 1);
    g.transact((d) => S.buyKit(d, 'kit:tint:dark', 'junker'), T0 + 2);
    const g2 = new Game(kv, '/t/', T0 + 10);
    expect(g2.state.style.junker?.kit).toEqual({ exhaust: 'twin', tint: 'dark' });
    expect(g2.state.cash).toBe(2000 - 300 - 250);
  });
});

describe('save migration of the kit', () => {
  it('loads an old save with no kit unchanged', () => {
    const old = newGame(T0) as unknown as Record<string, unknown>;
    old.style = { junker: { wheel: 'steel', livery: 'stripes' } };
    const m = migrate(JSON.parse(JSON.stringify(old)))!;
    expect(m).not.toBeNull();
    expect(m.style.junker).toEqual({ wheel: 'steel', livery: 'stripes' });
    expect(validateState(m)).toEqual([]);
  });

  it('keeps well-formed parts and drops unknown slots, values and malformed entries', () => {
    const raw = newGame(T0) as unknown as Record<string, unknown>;
    raw.style = {
      junker: { wheel: 'forged', kit: { spoiler: 'gt', underglow: 'plaid', bogus: 'x', tint: 7 } },
      beater: { kit: 'nope' },
      hothatch: 'broken',
      muscle: { kit: { decal: 'number' } },
    };
    const m = migrate(JSON.parse(JSON.stringify(raw)))!;
    expect(m.style.junker).toEqual({ wheel: 'forged', kit: { spoiler: 'gt' } });
    expect(m.style.beater).toEqual({});
    expect(m.style.hothatch).toBeUndefined();
    expect(m.style.muscle).toEqual({ kit: { decal: 'number' } });
    expect(m.v).toBe(2);
  });

  it('survives a style field that is not an object', () => {
    const raw = newGame(T0) as unknown as Record<string, unknown>;
    raw.style = null;
    const m = migrate(JSON.parse(JSON.stringify(raw)))!;
    expect(m.style).toEqual({});
  });

  it('loads through the real save path with a kit', () => {
    const s = newGame(T0);
    s.owns = ['kit:hood:carbon'];
    s.style = { junker: { kit: { hood: 'carbon' } } };
    const kv = new MemoryKV();
    kv.setItem(saveKey('/t/'), encodeSave(s));
    const g = new Game(kv, '/t/', T0);
    expect(g.state.style.junker?.kit).toEqual({ hood: 'carbon' });
  });
});
