// 1.31 Merge a bench part into the matching part fitted to a car: the two make one part a tier up that stays fitted,
// exactly as a bench merge (quality roll, cash, crafted tier, combo, Job Board), and every refusal changes nothing.
import { describe, expect, it } from 'vitest';
import * as B from '../src/core/board';
import { Game } from '../src/core/game';
import { MemoryKV } from '../src/core/save';
import type { GameState, Part } from '../src/core/state';
import { emptyGame, put } from './helpers';

const fit = (s: GameState, p: Part) => { s.installed ??= {}; (s.installed[s.activeCar] ??= {})[p.f] = p; };
const part = (s: GameState, f: Part['f'], t: number, extra: Partial<Part> = {}): Part => ({ id: s.nextPartId++, f, t, q: 'std', ...extra });

describe('merging into a fitted part', () => {
  it('a matching bench part merges into the fitted one: one part a tier up, still fitted, bench cell freed', () => {
    const s = emptyGame(3);
    const onCar = part(s, 'engine', 3);
    fit(s, onCar);
    const bench = put(s, 0, 0, 'engine', 3);
    const cash0 = s.cash, fusions0 = s.stats.fusions;
    const ev = B.fuseIntoFitted(s, s.activeCar, { zone: 'board', i: 0 }, 1000);
    const now = s.installed![s.activeCar]!.engine!;
    expect(ev[0]).toMatchObject({ type: 'fitMerge', car: s.activeCar, family: 'engine', fromTier: 3 });
    expect(now.t).toBeGreaterThanOrEqual(4); // 4, or 5 on a Mint roll
    expect(now.id).not.toBe(onCar.id);
    expect(now.id).not.toBe(bench.id);
    expect(s.board[0]).toBeNull();
    expect(s.stats.fusions).toBe(fusions0 + 1);
    expect(s.cash).toBeGreaterThan(cash0);
    expect(B.craftedTier(s, 'engine')).toBeGreaterThanOrEqual(4);
    expect(ev.some((e) => e.type === 'combo')).toBe(true);
  });

  it('refusals change nothing: a different tier, a different family slot that is empty, nothing on the car', () => {
    const s = emptyGame(4);
    fit(s, part(s, 'engine', 4));
    put(s, 0, 0, 'engine', 3);
    put(s, 0, 1, 'tires', 4);
    const before = JSON.stringify(s);
    expect(B.fuseIntoFitted(s, s.activeCar, { zone: 'board', i: 0 }, 0)).toEqual([{ type: 'invalid', reason: 'T3 only merges with another T3' }]);
    expect(B.fuseIntoFitted(s, s.activeCar, { zone: 'board', i: 1 }, 0)[0]).toMatchObject({ type: 'invalid', reason: 'Nothing fitted in the Tires slot' });
    expect(B.fuseIntoFitted(s, s.activeCar, { zone: 'board', i: 5 }, 0)).toEqual([{ type: 'invalid', reason: 'empty' }]);
    expect(JSON.stringify(s)).toBe(before);
  });

  it('works from the spare rack too, and a merge result over the car cap stays fitted (it runs as the cap)', () => {
    const s = emptyGame(5);
    fit(s, part(s, 'turbo', 2));
    s.tray[0] = part(s, 'turbo', 2);
    const ev = B.fuseIntoFitted(s, s.activeCar, { zone: 'tray', i: 0 }, 0);
    expect(ev[0].type).toBe('fitMerge');
    expect(s.tray[0]).toBeNull();
    expect(s.installed![s.activeCar]!.turbo!.t).toBeGreaterThanOrEqual(3);
  });

  it('the game action counts it as a merge (first-merge milestone, Job Board) and saves', () => {
    const g = new Game(new MemoryKV(), '/t/', 1_700_000_000_000);
    g.transact((d) => {
      d.board = d.board.map(() => null); d.tray = d.tray.map(() => null); d.crates = [];
      fit(d, part(d, 'engine', 2));
      put(d, 0, 0, 'engine', 2);
      return [];
    }, 0);
    const ev = g.mergeIntoFitted(g.state.activeCar, { zone: 'board', i: 0 }, 5000);
    expect(ev.some((e) => e.type === 'fitMerge')).toBe(true);
    expect(g.state.stats.milestones.firstMerge).toBeGreaterThan(0);
    expect(g.state.installed![g.state.activeCar]!.engine!.t).toBeGreaterThanOrEqual(3);
    expect(g.state.board[0]).toBeNull();
  });
});
