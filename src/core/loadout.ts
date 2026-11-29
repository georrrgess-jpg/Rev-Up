import {
  ACTIVE_FAMILIES, CarId, Family, QUALITY_BONUS, STAT_SCALE, TIER_STAT, TUNE_STEP, carById,
} from '../data/tables';
import type { GameState, Part } from './state';
import { buildMul } from './projects'; // Scrap & surplus
import { Overbuilt, anyOverbuilt, overSteps, overbuiltOf } from './overbuilt';

export const contribution = (p: Part) => TIER_STAT[p.t] * (p.q === 'std' ? 1 : QUALITY_BONUS);

export interface Loadout {
  car: CarId;
  equipped: Partial<Record<Family, Part>>;
  /** Equipped parts above the car's cap, running restricted at the cap tier. */
  blocked: Partial<Record<Family, Part>>;
  /** `over`: Parts Progression Overbuilt steps of parts above the cap (core/overbuilt.ts; absent when none). The race
   *  sim reads it (top / accel / grip are unchanged by it). */
  stats: { top: number; accel: number; grip: number; over?: Overbuilt };
}


/** A part's contribution on a given car: parts above the car's cap fit but run at the cap tier. */
export const contributionOn = (p: Part, cap: number) => TIER_STAT[Math.min(p.t, cap)] * (p.q === 'std' ? 1 : QUALITY_BONUS);

/** Parts Progression: how good a part is in a car's slot — its contribution at the cap, plus a small tiebreak per
 *  Overbuilt step (core/overbuilt.ts), so a part above the cap beats the same cap-tier part but never a Polished one
 *  (Polished adds ≥ 3.6 at any cap; the tiebreak is at most 0.9). */
export const fitScore = (p: Part, cap: number) => contributionOn(p, cap) + 0.3 * overSteps(p, cap);

/**
 * The car's build: exactly the parts fitted to its slots (core/install.ts); nothing is auto-equipped. Parts above
 * the car's cap fit but run at the cap tier, so earlier cars stay competitive after you craft higher tiers.
 * `blocked` lists families whose fitted part is running restricted to the cap (shown in the Garage).
 * `exclude` leaves one part id out; `partCap` is a stock-class race's tier limit; `untuned` drops the Tune-up stages
 * (a Rival Run whose rules say "no Tune-ups").
 */
export function computeLoadout(s: GameState, car: CarId = s.activeCar, exclude?: number, partCap?: number, untuned = false): Loadout {
  const equipped: Loadout['equipped'] = {};
  for (const [f, p] of Object.entries(s.installed?.[car] ?? {}) as [Family, Part][]) if (p && p.id !== exclude) equipped[f] = p;
  return build(s, car, equipped, partCap, untuned);
}

/** The build with some slots replaced (`null` empties a slot): before/after previews in Fit Parts. */
export function loadoutWith(s: GameState, car: CarId, over: Partial<Record<Family, Part | null>>, partCap?: number, untuned = false): Loadout {
  const equipped: Loadout['equipped'] = { ...(s.installed?.[car] ?? {}) };
  for (const [f, p] of Object.entries(over) as [Family, Part | null][]) {
    if (p) equipped[f] = p; else delete equipped[f];
  }
  return build(s, car, equipped, partCap, untuned);
}

function build(s: GameState, car: CarId, equipped: Loadout['equipped'], partCap?: number, untuned = false): Loadout {
  const cap = Math.min(carById(car).cap, partCap ?? Infinity);
  const blocked: Loadout['blocked'] = {};
  for (const f of ACTIVE_FAMILIES) if (equipped[f] && equipped[f]!.t > cap) blocked[f] = equipped[f];
  // a Tune-up multiplies the car's stats — in a stock-class race too (1.14: the stock rule limits parts; a Tune-up is
  // work on the car itself, so it counts everywhere)
  const st = statsFor(car, equipped, cap);
  const k = 1 + (untuned ? 0 : s.tune?.[car] ?? 0) * TUNE_STEP;
  // ---- Scrap & surplus: a car's Build Sheet (capped, at most +3% / +3% / +2%); not in stock-class races (it is built
  // from donated parts)
  const bm = partCap ? { top: 1, accel: 1, grip: 1 } : buildMul(s, car);
  // ---- Parts Progression: parts above the cap are Overbuilt on this car (not in stock-class races)
  const over = partCap ? undefined : overbuiltOf(equipped, cap);
  const stats: Loadout['stats'] = { top: st.top * k * bm.top, accel: st.accel * k * bm.accel, grip: st.grip * k * bm.grip };
  if (anyOverbuilt(over)) stats.over = over;
  return { car, equipped, blocked, stats };
}

/** 1.14: what a stock-class race limits, in one line (the Race menu, Pit Setup and the result all say the same). */
export const stockRuleLine = (cap: number) => `Stock class: parts capped at T${cap} · Tune-ups count`;
/** The short tag for an event row. */
export const stockRuleTag = (cap: number) => `Stock T${cap}`;

export function statsFor(car: CarId, equipped: Partial<Record<Family, Part>>, cap = carById(car).cap) {
  const cls = carById(car);
  const c = (f: Family) => (equipped[f] ? contributionOn(equipped[f]!, cap) : 0);
  return {
    top: cls.base.top + c('engine') * STAT_SCALE.top,
    accel: cls.base.accel + c('turbo') * STAT_SCALE.accel,
    grip: cls.base.grip + c('tires') * STAT_SCALE.grip,
  };
}

/** If this part is equipped, describe the loss and what equips next. */
export function scrapImpact(s: GameState, partId: number) {
  const now = computeLoadout(s);
  const fam = (Object.keys(now.equipped) as Family[]).find((f) => now.equipped[f]?.id === partId);
  if (!fam) return null;
  const after = computeLoadout(s, s.activeCar, partId);
  return { family: fam, before: now.equipped[fam]!, next: after.equipped[fam] ?? null };
}
