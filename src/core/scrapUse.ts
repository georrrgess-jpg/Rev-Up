// 1.17 Car Mastery balance: the one clear use for scrap right now.
//
// Scrap has many sinks (scrap orders, polish, race-day kits, Build Sheets, Concours restoration, crates), measured per
// scrap in tests/probe-balance.test.ts. The main one is the scrap order: the exact part you pick, which is how scrap
// moves you toward the next car (its keystone is merged from two parts a tier below it). So the Shop leads with:
//   1. toward the next car: a scrap order of the next keystone's family, at the highest tier the counter sells below
//      the keystone, when you hold fewer than two of that tier — "Order a T7 Turbo toward the Strata GTR";
//   2. else, the best polish for the car you drive (a fitted standard part: +15% on its stat, the same as a lucky merge);
//   3. else what the scrap is saving toward (the next order's cost and how much more it needs).
// Pure: reads the same price rules the actions charge (scrapOrderCost, polishCost).
import { ACTIVE_FAMILIES, FAMILIES, Family, polishCost, scrapOrderCost } from '../data/tables';
import { computeLoadout, loadoutWith } from './loadout';
import { allParts, craftedTier, orderMaxTier } from './board';
import { goalStatus } from './progression';
import type { GameState } from './state';
import { partLabel } from './partLabel'; // 1.21 one name per part (signature parts named)

export type ScrapUse =
  | { kind: 'order'; family: Family; tier: number; cost: number; afford: boolean; short: number; text: string; why: string }
  | { kind: 'polish'; partId: number; family: Family; tier: number; cost: number; afford: true; short: 0; text: string; why: string }
  | { kind: 'none'; afford: false; short: 0; text: string; why: string };

/** The single best use of scrap now (see the file comment). */
export function scrapUse(s: GameState): ScrapUse {
  const g = goalStatus(s);
  let save: ScrapUse | null = null;
  if (g && !g.keystoneDone && craftedTier(s, g.family) < g.tier) {
    const t = Math.max(1, Math.min(orderMaxTier(s), g.tier - 1));
    const held = allParts(s).filter((p) => p.f === g.family && p.t === t).length + (s.shelf ?? []).filter((p) => p && p.f === g.family && p.t === t).length;
    if (held < 2) {
      const cost = scrapOrderCost(t);
      const name = `T${t} ${FAMILIES[g.family].name}`;
      const use: ScrapUse = {
        kind: 'order', family: g.family, tier: t, cost, afford: s.scrap >= cost, short: Math.max(0, cost - s.scrap),
        text: `Order a ${name}`,
        why: `Toward the ${g.car.model}: two ${name}s merge into the T${t + 1}${t + 1 === g.tier ? ' it needs' : ''}. ${cost.toLocaleString('en-US')} scrap.`,
      };
      if (use.afford) return use;
      save = use;
    }
  }
  // the best polish for the car you drive: the fitted standard part whose polish adds the most to its stat
  let best: { id: number; f: Family; t: number; gain: number; x?: import('../data/signature').SigId } | null = null;
  const before = computeLoadout(s, s.activeCar).stats;
  for (const f of ACTIVE_FAMILIES) {
    const p = s.installed?.[s.activeCar]?.[f];
    if (!p || p.q !== 'std' || s.scrap < polishCost(p.t)) continue;
    const st = FAMILIES[f].stat as 'top' | 'accel' | 'grip';
    const after = loadoutWith(s, s.activeCar, { [f]: { ...p, q: 'polished' } }).stats;
    const gain = (after[st] - before[st]) / Math.max(1e-6, before[st]);
    if (gain > 0 && (!best || gain > best.gain)) best = { id: p.id, f, t: p.t, gain, x: p.x };
  }
  if (best) {
    const cost = polishCost(best.t);
    return {
      kind: 'polish', partId: best.id, family: best.f, tier: best.t, cost, afford: true, short: 0,
      text: `Polish your ${partLabel(best)}`,
      why: `+${Math.max(1, Math.round(best.gain * 100))}% ${FAMILIES[best.f].statLabel.toLowerCase()} on the car you drive. ${cost.toLocaleString('en-US')} scrap.`,
    };
  }
  if (save) return { ...save, why: `${save.why} ${save.short.toLocaleString('en-US')} more to go — recycle spares you won't use.` };
  return { kind: 'none', afford: false, short: 0, text: 'Save scrap for the next keystone', why: 'Scrap orders the exact part you pick; recycle spares you won’t use.' };
}
