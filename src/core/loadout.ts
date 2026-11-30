import {
  ACTIVE_FAMILIES, CarId, FAMILY_SLOPE, Family, QUALITY_BONUS, STAT_SCALE, TIER_STAT, TUNE_STEP, carById,
} from '../data/tables';
import type { GameState, Part } from './state';
import { buildMul } from './projects'; // Scrap & surplus
import { Overbuilt, anyOverbuilt, overSteps, overbuiltOf } from './overbuilt';
import { SigRace, sigMul, sigRaceOf, sigSideMul } from './signature'; // 1.21 Signature parts
import { BASE_MAX_TIER, BEYOND_QUALITY_ADD, BEYOND_TOP, SIG_DROP } from '../data/tables';
import { carCap } from './uprate'; // 1.22 Beyond Ten: the effective cap (factory + Uprates)

/** A part's contribution to its family's stat: tier × quality × a signature part's `mul` (1.21). */
export const contribution = (p: Part) => tierValue(p.t, p.q) * sigMul(p);

/** A tier's stat with quality: Polished / Mint add 15% up to T10, and a flat BEYOND_QUALITY_ADD on T11–T15 (1.22), so
 *  a higher tier always beats a lower Polished one. */
export const tierValue = (t: number, q: Part['q']) =>
  q === 'std' ? TIER_STAT[t] : t <= BASE_MAX_TIER ? TIER_STAT[t] * QUALITY_BONUS : TIER_STAT[t] + BEYOND_QUALITY_ADD;

export interface Loadout {
  car: CarId;
  equipped: Partial<Record<Family, Part>>;
  /** Equipped parts above the car's cap, running restricted at the cap tier. */
  blocked: Partial<Record<Family, Part>>;
  /** `over`: Parts Progression Overbuilt steps of parts above the cap (core/overbuilt.ts; absent when none). The race
   *  sim reads it (top / accel / grip are unchanged by it). */
  stats: { top: number; accel: number; grip: number; over?: Overbuilt; sig?: SigRace };
}


/** A part's contribution on a given car: parts above the car's cap fit but run at the cap tier (a signature part keeps
 *  its `mul` there, as a Polished part keeps its quality). */
export const contributionOn = (p: Part, cap: number) => tierValue(Math.min(p.t, cap), p.q) * sigMul(p);

/** Parts Progression: how good a part is in a car's slot — its contribution at the cap, plus a small tiebreak per
 *  Overbuilt step (core/overbuilt.ts), so a part above the cap beats the same cap-tier part but never a Polished one
 *  (Polished adds ≥ 3.6 at any cap; the tiebreak is at most 0.9). */
export const fitScore = (p: Part, cap: number) => contributionOn(p, cap) + 0.3 * overSteps(p, cap) + (p.x ? SIG_DROP.fitEdge : 0);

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
  const cap = Math.min(carCap(s, car), partCap ?? Infinity);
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
  // ---- 1.21 Signature parts: each fitted one's trade-off or bonus on the final stats, and its race hooks (in stock-class
  // races too: the part runs at the race's tier limit but keeps its character, like a Polished part's quality)
  const sm = sigSideMul(equipped);
  const stats: Loadout['stats'] = { top: st.top * k * bm.top * sm.top, accel: st.accel * k * bm.accel * sm.accel, grip: st.grip * k * bm.grip * sm.grip };
  if (anyOverbuilt(over)) stats.over = over;
  const sr = sigRaceOf(equipped);
  if (sr) stats.sig = sr;
  return { car, equipped, blocked, stats };
}

/** 1.14: what a stock-class race limits, in one line (the Race menu, Pit Setup and the result all say the same). */
export const stockRuleLine = (cap: number) => `Stock class: parts capped at T${cap} · Tune-ups count`;
/** The short tag for an event row. */
export const stockRuleTag = (cap: number) => `Stock T${cap}`;

export function statsFor(car: CarId, equipped: Partial<Record<Family, Part>>, cap = carById(car).cap) {
  const c = (f: Family) => (equipped[f] ? contributionOn(equipped[f]!, cap) : 0);
  return statsFromContrib(car, c('engine'), c('tires'), c('turbo'), cap);
}

/** 1.17: a car's stats from its Engine / Tires / Turbo contributions (TIER_STAT units, quality included). Each step
 *  below the cap (the car's own, or a stock-class race's) moves its stat FAMILY_SLOPE × STAT_SCALE (anchored at the cap, so a car built to its cap is
 *  unchanged), and an Engine below the cap also pulls a little less (FAMILY_SLOPE.engineAccel). Never below 60% of the
 *  car's base line (an empty slot on a big car). */
export function statsFromContrib(car: CarId, engine: number, tires: number, turbo: number, cap = carById(car).cap) {
  const cls = carById(car);
  // anchored at the cap this race allows (a stock-class race's part cap, else the car's own): a car built to it, in a
  // stock race too, is exactly as before
  // 1.22: the anchor is the cap passed in (the car's, or a stock-class race's part cap), never above T10: an Uprate
  // alone changes nothing, and T11–T15 parts move each stat by its family slope past T10 (grip a little softer)
  const A = TIER_STAT[Math.min(cap, BASE_MAX_TIER)];
  const S = FAMILY_SLOPE;
  const ease = Math.max(0, Math.min(1, (cls.cap - S.fromCap) / (S.fullCap - S.fromCap)));
  const at = (c: number, k: number) => A + (1 + (k - 1) * ease) * (c - A);
  // 1.22 Beyond Ten: on an Uprated car (cap past T10) an Engine's top speed past a Polished T10's value counts
  // BEYOND_TOP.slope of it, so a full T15 flagship tops out in the 330–350 mph range rather than near 400 (acceleration
  // and grip keep their full gain). A car at T10 or below never reaches the knee, so it is exactly as before.
  const eTop = cap > BASE_MAX_TIER && engine > BEYOND_TOP.knee ? BEYOND_TOP.knee + (engine - BEYOND_TOP.knee) * BEYOND_TOP.slope : engine;
  return {
    top: Math.max(cls.base.top * 0.6, cls.base.top + at(eTop, S.top) * STAT_SCALE.top),
    accel: Math.max(cls.base.accel * 0.6, cls.base.accel + (at(turbo, S.accel) + S.engineAccel * ease * (engine - A)) * STAT_SCALE.accel),
    grip: Math.max(cls.base.grip * 0.6, cls.base.grip + at(tires, S.grip) * STAT_SCALE.grip),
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
