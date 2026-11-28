// Buying the next car for cash (core/buyCar.ts): hidden until the Lumen RS, one car at a time in ladder order, never
// the earned-only Kestrel 1600 R, nothing changes on a refused buy, and prices are a goal to save for (checked against
// what the simulated players actually earn over each car's normal stretch).
import { describe, expect, it } from 'vitest';
import { CAR_PRICE, buyCar, buyView, nextBuyable } from '../src/core/buyCar';
import { newGame } from '../src/core/state';
import type { GameState } from '../src/core/state';
import { CarId, ENABLED_CARS } from '../src/data/tables';
import { PLAYERS, runBot } from './bot';

const LADDER = ENABLED_CARS.filter((c) => !c.earnedBy).map((c) => c.id as CarId);
const ownUpTo = (s: GameState, car: CarId) => { s.owned = LADDER.slice(0, LADDER.indexOf(car) + 1); s.activeCar = car; };

describe('buying cars', () => {
  it('hides the price until the Lumen RS, then sells only the next car', () => {
    const s = newGame(0, 1);
    ownUpTo(s, 'tuner'); s.cash = 1_000_000;
    const v = buyView(s, 'rally')!;
    expect(v.open).toBe(false);
    expect(v.price).toBeNull();
    expect(v.text).toContain('$???');
    expect(buyCar(s, 'rally')[0]).toMatchObject({ type: 'invalid' });
    expect(s.owned).not.toContain('rally');

    ownUpTo(s, 'super');
    expect(nextBuyable(s)?.id).toBe('rally');
    expect(buyView(s, 'gt')!.can).toBe(false); // not the next car
    expect(buyCar(s, 'gt')[0]).toMatchObject({ type: 'invalid' });
    const cash = s.cash;
    const ev = buyCar(s, 'rally');
    expect(ev.some((e) => e.type === 'unlock')).toBe(true);
    expect(s.owned).toContain('rally');
    expect(s.cash).toBe(cash - CAR_PRICE.rally!);
    expect(nextBuyable(s)?.id).toBe('gt');
  });

  it('refuses without enough cash and changes nothing; never sells an earned-only car', () => {
    const s = newGame(0, 1);
    ownUpTo(s, 'super'); s.cash = CAR_PRICE.rally! - 10;
    const before = JSON.stringify(s);
    expect(buyCar(s, 'rally')[0]).toMatchObject({ type: 'invalid' });
    expect(JSON.stringify(s)).toBe(before);
    expect(buyView(s, 'kestrelr' as CarId)).toBeNull();
    for (const c of ENABLED_CARS) if (c.earnedBy) expect(CAR_PRICE[c.id as CarId]).toBeUndefined();
  });

  it('prices rise along the ladder and cost more than a normal stretch earns (a goal, not a shortcut)', () => {
    const priced = LADDER.filter((c) => CAR_PRICE[c] != null);
    for (let i = 1; i < priced.length; i++) expect(CAR_PRICE[priced[i]]!).toBeGreaterThan(CAR_PRICE[priced[i - 1]]!);
    // cash earned between consecutive car unlocks by the clean bot (the fastest earner)
    const earnedAt: Record<string, number> = {};
    runBot({ ...PLAYERS.clean, seed: 1, untilCar: 'tempest', maxS: 3 * 3600, onStep: (g) => { for (const c of g.state.owned) if (earnedAt[c] == null) earnedAt[c] = g.state.stats.earned ?? 0; } });
    const rows: string[] = [];
    for (const car of priced) {
      const i = LADDER.indexOf(car);
      const prev = LADDER[i - 1];
      const stretch = (earnedAt[car] ?? NaN) - (earnedAt[prev] ?? NaN);
      rows.push(`${car.padEnd(10)} price $${CAR_PRICE[car]!.toLocaleString('en-US').padStart(7)} · earned over its normal stretch $${Math.round(stretch).toLocaleString('en-US')} · ×${(CAR_PRICE[car]! / stretch).toFixed(1)}`);
      if (Number.isFinite(stretch) && stretch > 0) expect(CAR_PRICE[car]!, car).toBeGreaterThan(stretch);
    }
    console.log(rows.join('\n'));
  }, 300_000);
});
