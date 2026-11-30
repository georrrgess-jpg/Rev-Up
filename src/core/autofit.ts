// 1.18 Auto Fit: one tap fits the best part for every slot of a car from the bench, the spare rack and Parts Storage.
// It never takes a part off another car you own (building one car never strips another), keeps the next car's crafting
// ingredients and merge pairs on the bench (the same rules as the Mechanic's recommended fit), and is all-or-nothing:
// the plan is worked out again inside the transaction. Opens at Garage Level AUTO_FIT_LEVEL.
import { ACTIVE_FAMILIES, CarId, Family } from '../data/tables';
import { carCap } from './uprate'; // 1.22 Beyond Ten: the effective cap (factory + Uprates)
import { AUTO_FIT_LEVEL } from '../data/jobs';
import type { GameEvent } from './events';
import { fitFrom, fitted, overWanted, recommendedFit } from './install';
import { levelInfo } from './jobs';
import { computeLoadout, contributionOn, fitScore, loadoutWith } from './loadout';
import { fitFromShelf } from './shelf';
import type { GameState, Part } from './state';

export { AUTO_FIT_LEVEL };

export const autoFitUnlocked = (s: GameState) => levelInfo(s).level >= AUTO_FIT_LEVEL;

export interface AutoFitPick { f: Family; part: Part; from: 'bench' | 'storage'; replaces: Part | null }

/** What Auto Fit would fit on this car, and the stats before and after. */
export function autoFitPlan(s: GameState, car: CarId = s.activeCar) {
  const cap = carCap(s, car);
  const cur = fitted(s, car);
  const score = (p: Part) => (overWanted(s, car, p) ? contributionOn(p, cap) : fitScore(p, cap));
  const bench = recommendedFit(s, car, true);
  const picks: AutoFitPick[] = [];
  for (const f of ACTIVE_FAMILIES) {
    const have = cur[f] ?? null;
    let best: AutoFitPick | null = null;
    const b = bench[f];
    if (b && 'at' in b) best = { f, part: b.part, from: 'bench', replaces: have };
    for (const p of (s.shelf ?? []) as (Part | null)[]) {
      if (!p || p.f !== f) continue;
      if (have && score(p) <= score(have) + 1e-9) continue; // must beat what is fitted
      if (!best || score(p) > score(best.part) + 1e-9) best = { f, part: p, from: 'storage', replaces: have };
    }
    if (best) picks.push(best);
  }
  const over: Partial<Record<Family, Part>> = {};
  for (const p of picks) over[p.f] = p.part;
  return { picks, before: computeLoadout(s, car).stats, after: loadoutWith(s, car, over).stats };
}

/** Fit the whole plan (inside Game.transact). */
export function autoFit(s: GameState, car: CarId = s.activeCar): GameEvent[] {
  if (!autoFitUnlocked(s)) return [{ type: 'invalid', reason: `Auto Fit opens at Garage Level ${AUTO_FIT_LEVEL}` }];
  if (!s.owned.includes(car)) return [{ type: 'invalid', reason: 'Not your car' }];
  const { picks } = autoFitPlan(s, car);
  if (!picks.length) return [{ type: 'invalid', reason: 'Your best parts are already fitted' }];
  const events: GameEvent[] = [];
  for (const pk of picks) {
    if (pk.from === 'storage') events.push(...fitFromShelf(s, pk.part.id, car));
    else {
      const src = recommendedFit(s, car, true)[pk.f];
      if (src && 'at' in src && src.part.id === pk.part.id) events.push(...fitFrom(s, car, src));
    }
  }
  return events;
}
