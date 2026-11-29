// 1.16 Workshop Orders: spare parts in, a useful part (or a Workshop paint) out — exactly the parts shown, never a
// fitted or starred one, all or nothing, the reward granted, and no loop that makes value.
import { describe, expect, it } from 'vitest';
import { Game } from '../src/core/game';
import * as OR from '../src/core/orders';
import { MemoryKV } from '../src/core/save';
import type { GameState, Part } from '../src/core/state';
import { SCRAP_VALUE, carById } from '../src/data/tables';
import { WORKSHOP_FINISHES } from '../src/data/orders';
import { emptyGame, put } from './helpers';

const T0 = 1_700_000_000_000;
/** A Vexa GTi save (cap T4; the next car, the Ironhorse, needs a crafted T5 Engine) with spares on the bench and shelf. */
function vexa(): { s: GameState; spare: Part[]; starred: Part; fittedTires: Part } {
  const s = emptyGame();
  s.owned = ['junker', 'beater', 'hothatch'];
  s.revealed = [...s.owned];
  s.activeCar = 'hothatch';
  s.stats.races = 10;
  s.crafted = ['tires:3', 'turbo:4'];
  s.offline.lastSeenAt = T0;
  const spare = [put(s, 0, 0, 'tires', 2), put(s, 0, 1, 'tires', 2, 'polished')];
  const starred = put(s, 0, 2, 'tires', 2);
  s.favorites = [starred.id];
  s.shelf = [{ id: s.nextPartId++, f: 'tires', t: 2, q: 'std' }];
  spare.push(s.shelf[0]!);
  const fittedTires: Part = { id: s.nextPartId++, f: 'tires', t: 2, q: 'std' };
  s.installed.hothatch = { tires: fittedTires, engine: { id: s.nextPartId++, f: 'engine', t: 4, q: 'std' }, turbo: { id: s.nextPartId++, f: 'turbo', t: 2, q: 'std' } };
  put(s, 1, 0, 'engine', 2); put(s, 1, 1, 'engine', 2); put(s, 1, 2, 'engine', 2); // the goal keystone's family: never asked for
  return { s, spare, starred, fittedTires };
}
const everyPart = (s: GameState) => [...s.board, ...s.tray, ...(s.shelf ?? []), ...Object.values(s.installed).flatMap((x) => Object.values(x ?? {}))].filter(Boolean) as Part[];

describe('Workshop Orders', () => {
  it('show exactly the parts they take: unstarred spares only, never fitted, never the next keystone’s family', () => {
    const { s, starred, fittedTires } = vexa();
    const list = OR.orderViews(s);
    expect(list.map((o) => o.family)).not.toContain('engine'); // the Ironhorse's T5 Engine is still to craft
    const tires = list.find((o) => o.family === 'tires')!;
    expect(tires).toMatchObject({ tier: 2, need: 3, have: 3, starred: 1, ready: true });
    const ids = tires.picks.map((x) => x.part.id);
    expect(ids).not.toContain(starred.id);
    expect(ids).not.toContain(fittedTires.id);
    expect(tires.picks.map((x) => x.where)).toEqual(['shelf', 'bench', 'bench']); // plain parts first, shelf first
    // rewards: a part a tier up in another family for the car you drive (never above the cap), or a Workshop paint
    for (const r of tires.rewards.filter((x) => x.kind === 'part')) {
      expect(r.family).not.toBe('tires');
      expect(r.tier).toBe(3);
      expect(r.tier!).toBeLessThan(carById('hothatch').cap);
    }
    expect(tires.rewards.find((r) => r.family === 'turbo')!.why).toMatch(/Upgrades your Vexa GTi's Turbo \(T2 → T3\)/);
    expect(tires.rewards.some((r) => r.kind === 'finish')).toBe(true);
    const turbo = list.find((o) => o.family === 'turbo')!;
    expect(turbo.ready).toBe(false);
    expect(turbo.picks).toEqual([]);
  });

  it('consume exactly what they show and grant the reward, in one transaction', () => {
    const { s, starred, fittedTires } = vexa();
    const g = new Game(new MemoryKV(), '/wo/', T0, s);
    const o = OR.orderViews(g.state).find((x) => x.family === 'tires')!;
    const used = o.picks.map((x) => x.part.id);
    const before = everyPart(g.state).map((p) => p.id);
    const ev = g.fillOrder(o.id, used, 'part:turbo', T0);
    expect(ev.some((e) => e.type === 'invalid')).toBe(false);
    const after = everyPart(g.state);
    expect(after.length).toBe(before.length - 3 + 1);
    for (const id of used) expect(after.map((p) => p.id)).not.toContain(id);
    expect(after.map((p) => p.id)).toContain(starred.id);
    expect(g.state.installed.hothatch!.tires!.id).toBe(fittedTires.id);
    const gained = after.filter((p) => !before.includes(p.id));
    expect(gained).toEqual([expect.objectContaining({ f: 'turbo', t: 3 })]);
    expect(g.state.orders?.done).toBe(1);
    expect(ev.find((e) => e.type === 'order')).toMatchObject({ id: 'tires:2', used: [...used].sort((a, b) => a - b) });
  });

  it('are all or nothing: changed parts, a wrong part, a starred part or an unknown reward change nothing', () => {
    const { s, starred } = vexa();
    const g = new Game(new MemoryKV(), '/wo/', T0, s);
    const snap = JSON.stringify(g.state);
    const o = OR.orderViews(g.state).find((x) => x.family === 'tires')!;
    const ids = o.picks.map((x) => x.part.id);
    const tries: [number[], string][] = [
      [[ids[0], ids[1], starred.id], 'part:turbo'], // a starred part swapped in
      [ids.slice(0, 2), 'part:turbo'], // too few
      [[...ids, 999], 'part:turbo'], // an extra id
      [ids, 'part:tires'], // not one of its rewards
      [ids, 'cash:9999'],
    ];
    for (const [pick, reward] of tries) {
      const ev = g.fillOrder(o.id, pick, reward, T0);
      expect(ev[0].type, `${pick} ${reward}`).toBe('invalid');
      expect(JSON.stringify(g.state)).toBe(snap);
    }
    expect(g.fillOrder('turbo:2', [], 'part:engine', T0)[0].type).toBe('invalid'); // not enough spares
    expect(g.fillOrder('engine:2', ids, 'part:turbo', T0)[0].type).toBe('invalid'); // not offered
    expect(JSON.stringify(g.state)).toBe(snap);
  });

  it('a paint reward is a Workshop finish for any car, each one once', () => {
    const { s } = vexa();
    put(s, 2, 0, 'tires', 2); put(s, 2, 1, 'tires', 2); put(s, 2, 2, 'tires', 2);
    const g = new Game(new MemoryKV(), '/wo/', T0, s);
    for (let k = 0; k < 2; k++) {
      const o = OR.orderViews(g.state).find((x) => x.family === 'tires')!;
      const paint = o.rewards.find((r) => r.kind === 'finish')!;
      expect(paint.name).toBe(`${WORKSHOP_FINISHES[k].name} paint`);
      g.fillOrder(o.id, o.picks.map((x) => x.part.id), paint.id, T0);
      expect(g.state.blueprints).toContain(WORKSHOP_FINISHES[k].name);
    }
  });

  it('never make value: what comes back is worth less to merge and no more to recycle than what goes in', () => {
    for (let t = 1; t <= 8; t++) {
      expect(2 ** t).toBeLessThan(3 * 2 ** (t - 1)); // merge value (T1 equivalents)
      expect(SCRAP_VALUE[t + 1]).toBeLessThanOrEqual(3 * SCRAP_VALUE[t]); // recycle value
    }
  });

  it('stay closed before the Job Board and on the Tapeback; useful to the current car on every car from the Corsa on', () => {
    const s = emptyGame();
    expect(OR.ordersOpen(s)).toBe(false);
    s.stats.races = 5;
    expect(OR.ordersOpen(s)).toBe(false); // the Tapeback runs T2 parts
    for (const car of ['beater', 'muscle', 'super', 'rally', 'proto', 'sovereign'] as const) {
      const t = emptyGame();
      t.owned = ['junker', car]; t.activeCar = car; t.stats.races = 5;
      const cap = carById(car).cap;
      const list = OR.orderViews(t);
      expect(list.length, car).toBeGreaterThanOrEqual(2);
      for (const o of list) for (const r of o.rewards) if (r.kind === 'part') expect(r.tier!, car).toBe(cap - 1);
      // with three spares a tier under the cap, the order brings a part at the car's cap: a real upgrade, never above it
      for (let k = 0; k < 3; k++) t.board[k] = { id: t.nextPartId++, f: 'engine', t: cap - 1, q: 'std' };
      const eng = OR.orderViews(t).find((o) => o.family === 'engine');
      if (eng) { expect(eng.ready, car).toBe(true); for (const r of eng.rewards) if (r.kind === 'part') expect(r.tier!, car).toBe(cap); }
    }
  });
});
