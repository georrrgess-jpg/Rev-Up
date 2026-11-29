import { describe, expect, it } from 'vitest';
import { newGame } from '../src/core/state';
import { boardSorted, sortBoard } from '../src/core/board';
import type { Family } from '../src/data/tables';

describe('Auto sort', () => {
  it('packs the board from the top-left: family, best tier, quality', () => {
    const s = newGame(1);
    s.board = s.board.map(() => null);
    const put = (i: number, f: Family, t: number, q: 'std' | 'polished' | 'mint' = 'std') => { s.board[i] = { id: s.nextPartId++, f, t, q }; };
    put(20, 'turbo', 2); put(3, 'engine', 1); put(11, 'tires', 4); put(7, 'engine', 3); put(29, 'engine', 3, 'mint'); put(0, 'tires', 4, 'polished');
    const ids = new Set(s.board.filter(Boolean).map((p) => p!.id));
    const ev = sortBoard(s);
    expect(ev[0]).toMatchObject({ type: 'sorted' });
    const got = s.board.slice(0, 6).map((p) => `${p!.f}${p!.t}${p!.q[0]}`);
    expect(got).toEqual(['engine3m', 'engine3s', 'engine1s', 'tires4p', 'tires4s', 'turbo2s']);
    expect(s.board.slice(6).every((p) => p === null)).toBe(true);
    expect(new Set(s.board.filter(Boolean).map((p) => p!.id))).toEqual(ids); // nothing lost or duplicated
    expect(boardSorted(s)).toBe(true);
    expect(sortBoard(s)[0]).toMatchObject({ moved: 0 });
  });
  it('leaves the spare rack alone', () => {
    const s = newGame(2);
    const tray = JSON.stringify(s.tray);
    sortBoard(s);
    expect(JSON.stringify(s.tray)).toBe(tray);
  });
});
