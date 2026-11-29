import { describe, expect, it } from 'vitest';
import { AUTO_FIT_LEVEL, autoFit, autoFitPlan, autoFitUnlocked } from '../src/core/autofit';
import { readJobs } from '../src/core/jobs';
import { fitted } from '../src/core/install';
import { xpFor } from '../src/data/jobs';
import type { GameState, Part } from '../src/core/state';
import { emptyGame, put } from './helpers';

const atLevel = (s: GameState, level: number) => { const j = readJobs(s); j.level = level; j.xp = xpFor(level); s.jobs = j; };
const idsOnCar = (s: GameState, car = s.activeCar) => Object.values(fitted(s, car)).map((p) => p!.id).sort();

describe('Auto Fit', () => {
  it('opens at the Garage Level it says, early on', () => {
    expect(AUTO_FIT_LEVEL).toBeLessThanOrEqual(5);
    const s = emptyGame();
    atLevel(s, AUTO_FIT_LEVEL - 1);
    expect(autoFitUnlocked(s)).toBe(false);
    expect(autoFit(s)[0]).toMatchObject({ type: 'invalid' });
    atLevel(s, AUTO_FIT_LEVEL);
    expect(autoFitUnlocked(s)).toBe(true);
  });

  it('fits the best part per slot from the bench and from Parts Storage, and keeps every part', () => {
    const s = emptyGame();
    atLevel(s, AUTO_FIT_LEVEL);
    s.owned = ['beater']; s.activeCar = 'beater'; // a T3 car
    s.installed = {};
    const e1 = put(s, 0, 0, 'engine', 2);
    const e2 = put(s, 0, 1, 'engine', 3);
    const t1 = put(s, 1, 0, 'tires', 1);
    const stored: Part = { id: s.nextPartId++, f: 'tires', t: 3, q: 'std' };
    s.shelf = [stored];
    const all = new Set([e1.id, e2.id, t1.id, stored.id]);
    const plan = autoFitPlan(s);
    expect(plan.picks.map((p) => `${p.f}${p.part.t}${p.from[0]}`).sort()).toEqual(['engine3b', 'tires3s']);
    autoFit(s);
    const car = fitted(s, 'beater');
    expect(car.engine?.id).toBe(e2.id);
    expect(car.tires?.id).toBe(stored.id);
    // nothing lost: every part is still somewhere
    const where = new Set([...s.board, ...s.tray, ...(s.shelf ?? []), ...Object.values(car)].filter(Boolean).map((p) => (p as Part).id));
    for (const id of all) expect(where.has(id)).toBe(true);
    // a second tap has nothing to do
    expect(autoFitPlan(s).picks.length).toBe(0);
    expect(autoFit(s)[0]).toMatchObject({ type: 'invalid' });
  });

  it('never takes a part off another car you own', () => {
    const s = emptyGame();
    atLevel(s, AUTO_FIT_LEVEL);
    s.owned = ['junker', 'beater']; s.activeCar = 'beater';
    const other: Part = { id: s.nextPartId++, f: 'engine', t: 3, q: 'std' };
    s.installed = { junker: { engine: other } };
    const before = idsOnCar(s, 'junker');
    autoFit(s);
    expect(idsOnCar(s, 'junker')).toEqual(before);
    expect(fitted(s, 'beater').engine).toBeUndefined();
  });
});
