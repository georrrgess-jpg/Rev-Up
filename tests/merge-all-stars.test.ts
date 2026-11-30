// 1.26 QA: Merge All honours starred (keep) parts the same way recycling does: a starred part is never picked as a pair
// and never swallowed by a cascade; hasAnyPair (the Merge All button's state) agrees with what Merge All would do.
import { describe, expect, it } from 'vitest';
import * as B from '../src/core/board';
import type { GameState, Part } from '../src/core/state';
import { emptyGame } from './helpers';

function withParts(list: [number, Part['f'], number][]): GameState {
  const s = emptyGame();
  s.board = s.board.map(() => null);
  s.tray = s.tray.map(() => null);
  for (const [i, f, t] of list) s.board[i] = { id: s.nextPartId++, f, t, q: 'std' };
  return s;
}
const ids = (s: GameState) => new Set(B.allParts(s).map((p) => p.id));

describe('Merge All skips starred parts', () => {
  it('a starred part is not merged and leaves no pair behind', () => {
    // two T2 Engines far apart (no cascade), one starred
    const s = withParts([[0, 'engine', 2], [20, 'engine', 2]]);
    const star = s.board[20]!.id;
    B.toggleFavorite(s, star);
    expect(B.hasAnyPair(s)).toBe(false);
    const ev = B.mergeAll(s);
    expect(ev.filter((e) => e.type === 'fuse')).toHaveLength(0);
    expect(ids(s).has(star)).toBe(true);
  });

  it('unstarred pairs still merge while the starred part stays', () => {
    const s = withParts([[0, 'tires', 1], [20, 'tires', 1], [10, 'tires', 1]]);
    const star = s.board[10]!.id;
    B.toggleFavorite(s, star);
    expect(B.hasAnyPair(s)).toBe(true);
    B.mergeAll(s);
    expect(ids(s).has(star)).toBe(true);
    expect(B.allParts(s).filter((p) => p.f === 'tires' && p.t === 2)).toHaveLength(1);
    expect(B.hasAnyPair(s)).toBe(false);
  });

  it('a cascade does not swallow a starred neighbour', () => {
    // a T1 pair merges into cell 0; its neighbour (cell 1) is a starred T2 that the cascade would otherwise take
    const s = withParts([[0, 'turbo', 1], [20, 'turbo', 1], [1, 'turbo', 2]]);
    const star = s.board[1]!.id;
    B.toggleFavorite(s, star);
    B.mergeAll(s);
    expect(ids(s).has(star)).toBe(true);
    expect(B.allParts(s).filter((p) => p.f === 'turbo' && p.t === 2)).toHaveLength(2);
  });
});
