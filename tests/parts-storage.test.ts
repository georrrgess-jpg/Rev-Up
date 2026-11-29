// 1.16 Parts Storage: store one part, retrieve it, refuse with nothing moved when there is no room, survive a reload,
// and never lose an equipped or stored part (fitting from Storage swaps the old part in).
import { describe, expect, it } from 'vitest';
import * as B from '../src/core/board';
import { Game } from '../src/core/game';
import * as SH from '../src/core/shelf';
import { fitted } from '../src/core/install';
import { MemoryKV, encodeSave, saveKey } from '../src/core/save';
import type { GameState, Part } from '../src/core/state';
import { carById } from '../src/data/tables';
import { at, emptyGame, put } from './helpers';

const T0 = 1_700_000_000_000;

/** A game on a fresh in-memory save, plus a way to reload it from what was written. */
function boot(s: GameState, scope = '/st/') {
  const kv = new MemoryKV();
  s.stats.milestones.firstMerge = true;
  kv.setItem(saveKey(scope), encodeSave(s));
  const game = new Game(kv, scope, T0);
  return { game, reload: () => new Game(kv, scope, T0 + 60_000) };
}

/** Every part the save holds, wherever it is (board, rack, Storage, any car's slots), by id. */
function everyPart(s: GameState): Map<number, Part> {
  const out = new Map<number, Part>();
  for (const p of [...s.board, ...s.tray, ...(s.shelf ?? [])]) if (p) out.set(p.id, p);
  for (const slots of Object.values(s.installed ?? {})) for (const p of Object.values(slots ?? {})) if (p) out.set(p.id, p);
  return out;
}

describe('Parts Storage', () => {
  it('stores one board part, lists it with family, tier and fit, and moves it back', () => {
    const s = emptyGame();
    const p = put(s, 0, 0, 'engine', 3);
    put(s, 0, 1, 'tires', 1);
    const { game } = boot(s);
    const before = everyPart(game.state).size;

    game.storePart(at(game.state, 0, 0));
    expect(game.state.board[0]).toBeNull();
    expect(B.shelfParts(game.state).map((x) => x.id)).toEqual([p.id]);
    const item = SH.shelfView(game.state).items[0];
    expect(item.part).toMatchObject({ f: 'engine', t: 3 });
    expect(SH.storageFit(game.state, item.part).kind).not.toBe('no');
    expect(everyPart(game.state).size).toBe(before); // nothing duplicated, nothing lost

    const ev = game.unstorePart(p.id);
    expect(ev.some((e) => e.type === 'place')).toBe(true);
    expect(B.shelfParts(game.state)).toHaveLength(0);
    expect(B.allParts(game.state).some((x) => x.id === p.id)).toBe(true);
    expect(everyPart(game.state).size).toBe(before);
  });

  it('says what to do and leaves the part in Storage when the board and rack are full', () => {
    const s = emptyGame();
    const stored = { id: s.nextPartId++, f: 'turbo' as const, t: 4, q: 'std' as const };
    s.shelf = [stored];
    s.board = s.board.map((_, i) => ({ id: s.nextPartId++, f: 'engine' as const, t: 1 + (i % 2), q: 'std' as const }));
    s.tray = s.tray.map(() => ({ id: s.nextPartId++, f: 'tires' as const, t: 1, q: 'std' as const }));
    const { game } = boot(s);
    const snap = JSON.stringify({ b: game.state.board, t: game.state.tray, sh: game.state.shelf });

    const ev = game.unstorePart(stored.id);
    expect(ev).toHaveLength(1);
    expect(ev[0].type).toBe('invalid');
    expect((ev[0] as { reason: string }).reason).toMatch(/stays in Storage/);
    expect((ev[0] as { reason: string }).reason).toMatch(/merge a pair or recycle/);
    expect(JSON.stringify({ b: game.state.board, t: game.state.tray, sh: game.state.shelf })).toBe(snap);
  });

  it('refuses to store when Storage is full and keeps the part where it was', () => {
    const s = emptyGame();
    const cap = B.shelfCap(s);
    s.shelf = Array.from({ length: cap }, () => ({ id: s.nextPartId++, f: 'engine' as const, t: 2, q: 'std' as const }));
    const p = put(s, 1, 1, 'tires', 5);
    const { game } = boot(s);

    const ev = game.storePart(at(game.state, 1, 1));
    expect(ev[0].type).toBe('invalid');
    expect((ev[0] as { reason: string }).reason).toMatch(/Parts Storage is full/);
    expect(game.state.board[at(game.state, 1, 1).i]?.id).toBe(p.id);
    expect(B.shelfParts(game.state)).toHaveLength(cap);
  });

  it('keeps stored and fitted parts across a reload, and fitting from Storage never loses the old part', () => {
    const s = emptyGame();
    const onCar = { id: s.nextPartId++, f: 'engine' as const, t: 1, q: 'std' as const };
    s.installed = { ...(s.installed ?? {}), [s.activeCar]: { ...(s.installed?.[s.activeCar] ?? {}), engine: onCar } };
    const better = put(s, 0, 0, 'engine', carById(s.activeCar).cap); // the starter's cap is above T1
    const { game, reload } = boot(s);
    game.storePart(at(game.state, 0, 0));
    const ids = [...everyPart(game.state).keys()].sort();

    // reload: the stored part and the fitted part are still there
    const g2 = reload();
    expect(B.shelfParts(g2.state).map((x) => x.id)).toEqual([better.id]);
    expect(fitted(g2.state, g2.state.activeCar).engine?.id).toBe(onCar.id);
    expect([...everyPart(g2.state).keys()].sort()).toEqual(ids);

    // fit it from Storage: the old engine takes its place in Storage
    expect(SH.storageFit(g2.state, better).kind).toBe('up');
    g2.fitFromShelf(better.id, g2.state.activeCar);
    expect(fitted(g2.state, g2.state.activeCar).engine?.id).toBe(better.id);
    expect(B.shelfParts(g2.state).map((x) => x.id)).toEqual([onCar.id]);
    expect([...everyPart(g2.state).keys()].sort()).toEqual(ids);

    // and that survives another reload
    const g3 = new Game((g2 as unknown as { kv: MemoryKV }).kv, '/st/', T0 + 120_000);
    expect(fitted(g3.state, g3.state.activeCar).engine?.id).toBe(better.id);
    expect(B.shelfParts(g3.state).map((x) => x.id)).toEqual([onCar.id]);
  });

  it('says whether a stored part fits the car you drive', () => {
    const s = emptyGame();
    const cap = carById(s.activeCar).cap;
    s.installed = { ...(s.installed ?? {}), [s.activeCar]: { engine: { id: s.nextPartId++, f: 'engine', t: cap, q: 'std' } } };
    expect(SH.storageFit(s, { f: 'tires', t: 1, q: 'std' }).kind).toBe('up'); // empty slot
    expect(SH.storageFit(s, { f: 'engine', t: cap + 2, q: 'std' }).text).toMatch(/cap/);
    if (cap > 1) expect(SH.storageFit(s, { f: 'engine', t: cap - 1, q: 'std' }).kind).toBe('down');
  });
});
