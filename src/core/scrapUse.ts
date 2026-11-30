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
import { ACTIVE_FAMILIES, FAMILIES, Family, carById, polishCost, scrapOrderCost, type CarId } from '../data/tables';
import { computeLoadout, loadoutWith } from './loadout';
import { allParts, craftedTier, firstFree, orderMaxTier, orderPrice, shelfFree, shelfParts } from './board';
import { goalStatus } from './progression';
import type { GameState, Part } from './state';
import type { GameEvent } from './events';
import { partLabel } from './partLabel'; // 1.21 one name per part (signature parts named)
import { carCap } from './uprate';
import { fitted } from './install';
import { compareOnCar } from './shelf'; // 1.26 Parts Counter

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

// ---------------- 1.26 Parts Counter: the scrap catalog and the pinned part ----------------
// Scrap's second dependable use: a small fixed catalog per car — one standard part per family at the tier the car runs
// in full (its cap, as far as the order counter sells: orderMaxTier), at the Shop's own prices (scrapOrderCost, or the
// cash counter's orderPrice), delivered straight onto the car. Only upgrades can be bought. The part it replaces goes
// to Parts Storage (or the bench); nothing is charged when it has nowhere to go. Same prices as the Shop, so no new
// source or discount: a catalog part recycles for half its scrap price.
// One catalog part can be pinned (s.partPin): Storage, the Mechanic and the result card show how far scrap and cash
// are from it, so the next race has a purpose.

export const catalogTier = (s: GameState, car: CarId) => Math.max(0, Math.min(carCap(s, car), orderMaxTier(s)));

export interface CatalogItem {
  car: CarId; family: Family; tier: number;
  scrap: number; cash: number;
  /** beats the part fitted now (only these can be bought or pinned) */
  better: boolean;
  /** "Accel +0.4 vs the fitted T5 Turbo" */
  gain: string;
  pinned: boolean;
}
/** The catalog for `car`: one entry per family, upgrades first. */
export function scrapCatalog(s: GameState, car: CarId = s.activeCar): CatalogItem[] {
  if (!s.owned.includes(car)) return [];
  const t = catalogTier(s, car);
  if (!t) return [];
  const pin = s.partPin;
  return ACTIVE_FAMILIES.map((f): CatalogItem => {
    const cmp = compareOnCar(s, { id: -1, f, t, q: 'std' }, car);
    return { car, family: f, tier: t, scrap: scrapOrderCost(t), cash: orderPrice(s, t), better: cmp.verdict > 0, gain: cmp.text, pinned: !!pin && pin.car === car && pin.family === f && pin.tier === t };
  }).sort((a, b) => Number(b.better) - Number(a.better));
}

/** Buy a catalog part for `car` and fit it (scrap or cash). All or nothing. */
export function buyCatalogPart(s: GameState, car: CarId, family: Family, pay: 'scrap' | 'cash' = 'scrap'): GameEvent[] {
  const it = scrapCatalog(s, car).find((x) => x.family === family);
  if (!it) return [{ type: 'invalid', reason: s.owned.includes(car) ? 'Nothing in the catalog for that slot' : 'Not your car' }];
  if (!it.better) return [{ type: 'invalid', reason: `Your ${carById(car).model} already runs a T${it.tier} ${FAMILIES[family].name} or better` }];
  const price = pay === 'cash' ? it.cash : it.scrap;
  const have = pay === 'cash' ? s.cash : s.scrap;
  if (have < price) return [{ type: 'invalid', reason: pay === 'cash' ? `Need $${(price - have).toLocaleString('en-US')} more` : `Need ${(price - have).toLocaleString('en-US')} more scrap` }];
  const old = fitted(s, car)[family] ?? null;
  const cell = old && shelfFree(s) <= 0 ? firstFree(s) : null;
  if (old && shelfFree(s) <= 0 && !cell) return [{ type: 'invalid', reason: `Parts Storage, the bench and the rack are full, so your ${partLabel(old)} has nowhere to go. Nothing was charged` }];
  if (pay === 'cash') { s.cash -= price; s.stats.spent = (s.stats.spent ?? 0) + price; } else s.scrap -= price;
  const made: Part = { id: s.nextPartId++, f: family, t: it.tier, q: 'std' };
  s.installed ??= {};
  (s.installed[car] ??= {})[family] = made;
  const ev: GameEvent[] = [{ type: 'install', car, family, partId: made.id, from: { zone: 'tray', i: -1 }, outgoingId: null }];
  if (old) {
    if (cell) { (cell.zone === 'board' ? s.board : s.tray)[cell.i] = old; ev.push({ type: 'place', at: cell, family, tier: old.t, source: 'shelf' }); }
    else (s.shelf = shelfParts(s)).push(old);
  }
  if (s.partPin && s.partPin.car === car && s.partPin.family === family && s.partPin.tier <= it.tier) s.partPin = null;
  return ev;
}

/** Pin a catalog part (pinning the pinned one again unpins it; null clears). One pin at a time. */
export function setPartPin(s: GameState, pin: { car: CarId; family: Family } | null): GameEvent[] {
  if (!pin) { s.partPin = null; return []; }
  const it = scrapCatalog(s, pin.car).find((x) => x.family === pin.family);
  if (!it) return [{ type: 'invalid', reason: 'Nothing in the catalog for that slot' }];
  if (it.pinned) { s.partPin = null; return []; }
  if (!it.better) return [{ type: 'invalid', reason: `Your ${carById(pin.car).model} already runs a T${it.tier} ${FAMILIES[pin.family].name} or better` }];
  s.partPin = { car: pin.car, family: pin.family, tier: it.tier };
  return [];
}

export interface PinView {
  car: CarId; family: Family; tier: number; model: string; name: string;
  scrap: number; cash: number;
  /** what pays for it now ('scrap' first), or null */
  ready: 'scrap' | 'cash' | null;
  /** the car already runs it (or better): the pin has done its job */
  done: boolean;
  /** "T6 Turbo for the Altamar GT" */
  title: string;
  /** "96 of 128 scrap · or $2,450 of $2,800" / "Ready: 128 scrap (you have 140)" */
  progress: string;
}
/** The pinned part as a view (null when nothing is pinned or the car is gone). */
export function partPinView(s: GameState): PinView | null {
  const pin = s.partPin;
  if (!pin || !s.owned.includes(pin.car) || !ACTIVE_FAMILIES.includes(pin.family)) return null;
  const model = carById(pin.car).model;
  const part: Part = { id: -1, f: pin.family, t: pin.tier, q: 'std' };
  const done = compareOnCar(s, part, pin.car).verdict <= 0;
  const scrap = scrapOrderCost(pin.tier);
  const cash = orderPrice(s, pin.tier);
  const ready = s.scrap >= scrap ? 'scrap' : s.cash >= cash ? 'cash' : null;
  const n = (x: number) => x.toLocaleString('en-US');
  const progress = done ? `On your ${model} now`
    : ready === 'scrap' ? `Ready: ${n(scrap)} scrap (you have ${n(s.scrap)})`
    : ready === 'cash' ? `Ready: $${n(cash)} (you have $${n(s.cash)})`
    : `${n(Math.min(s.scrap, scrap))} of ${n(scrap)} scrap · or $${n(Math.min(s.cash, cash))} of $${n(cash)}`;
  return { car: pin.car, family: pin.family, tier: pin.tier, model, name: partLabel(part), scrap, cash, ready, done, title: `${partLabel(part)} for the ${model}`, progress };
}

/** Save cleaner: a well-formed pin on an owned car, or none. */
export function cleanPartPin(raw: unknown, owned: readonly string[]): GameState['partPin'] {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as { car?: unknown; family?: unknown; tier?: unknown };
  if (typeof r.car !== 'string' || !owned.includes(r.car)) return undefined;
  if (typeof r.family !== 'string' || !(ACTIVE_FAMILIES as string[]).includes(r.family)) return undefined;
  if (typeof r.tier !== 'number' || !Number.isInteger(r.tier) || r.tier < 1 || r.tier > 15) return undefined;
  return { car: r.car as CarId, family: r.family as Family, tier: r.tier };
}
