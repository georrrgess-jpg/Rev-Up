import { carCap } from './uprate'; // 1.22 Beyond Ten: the effective cap (factory + Uprates)
import { BASE_MAX_TIER } from '../data/tables';
// 1.9 Parts Shelf, shown to players as Parts Storage (1.16): storage off the merge board, and immediate uses for surplus parts.
//
// The shelf (`s.shelf`, a compact list of parts) holds parts you are not merging now: over-cap parts waiting for a
// later car, spares, keepers. Shelf parts never merge and never count as merge ingredients until you move
// them back; fitFromShelf fits one straight to a car (Parts Progression). Capacity comes from the Storage path (data: SHELF_SLOTS; board.shelfCap). A part lives in exactly one
// place (board, rack, shelf or one car's slot); every move here is a single transaction with nothing duplicated.
//
// Surplus uses, each with its payoff and cost shown before you confirm (the preview runs the same rule as the action):
//   tradeParts      selected parts -> one known part (a goal ingredient or an upgrade for the car you drive). The
//                   parts count their recycle value × TRADE_RATE (1, or 1.25 with the Trade counter) against the
//                   scrap-order price (2× the part's recycle value); the remainder is lost and shown first.
//   contributeParts selected parts -> cash credit toward the next rank of a Garage upgrade (CONTRIBUTE_CASH_PER_SCRAP
//                   per scrap of recycle value, at most half the rank's price; the price stays on a cash step).
//   recycleToward   recycle selected parts and, once the scrap covers it, place a chosen scrap order in the same tap.
// Fitted parts are never touched (they are not on the bench or shelf). Starred parts are skipped. Crafted credit
// (`s.crafted`) is never changed. No loop pays: a traded part recycles for at most 0.75× what went in, and a part
// bought for cash credits at most 6/30 of its price toward an upgrade.
import {
  ACTIVE_FAMILIES, CarId, CONTRIBUTE_CASH_PER_SCRAP, CONTRIBUTE_MAX_SHARE, CarClass, ENABLED_CARS, FAMILIES, Family, SCRAP_VALUE,
  SHELF_SORT_RANK, TRADE_RATE, UPGRADES, UpgradeId, carById, cashStep, scrapOrderCost,
} from '../data/tables';
import { allParts, firstFree, getPart, isFavorite, openCrates, orderMaxTier, scrapPart, setPart, shelfCap, shelfFree, shelfParts } from './board';
import type { GameEvent, SlotRef } from './events';
import { fitted, upgradesFor } from './install';
import { partOnCar } from './overbuilt'; // Parts Progression
import { goalStatus, upgradeCost, upgradeCreditOf, upgradeListCost, upgradeLock } from './progression';
import type { GameState, Part } from './state';
import { partLabel } from './partLabel'; // 1.21 one name per part (signature parts named)
import { computeLoadout, fitScore, loadoutWith, type Loadout } from './loadout'; // 1.26 Parts Counter
import { mph } from './units';

export { shelfCap, shelfFree, shelfParts, autoShelfOn } from './board';

const name = (p: Pick<Part, 'f' | 't'>) => partLabel(p);

// ---------------- Moves ----------------

/** Move a bench or rack part onto the shelf. Refused (nothing changes) when the shelf is full or the cell is empty. */
export function storePart(s: GameState, from: SlotRef): GameEvent[] {
  const p = getPart(s, from);
  if (!p) return [{ type: 'invalid', reason: 'Nothing there to store' }];
  if (shelfFree(s) <= 0) return [{ type: 'invalid', reason: `Parts Storage is full (${shelfCap(s)} parts). The part stays where it is: fit or move a stored part out, or add room in the Shop's Garage tab` }];
  setPart(s, from, null);
  (s.shelf ??= []).push(p);
  s.shelf = s.shelf.filter(Boolean);
  return []; // no board event: the shelf is off the board (the UI re-reads the state)
}

/** Store several bench / rack parts by id (as many as fit; the rest stay where they are). */
export function storeParts(s: GameState, ids: number[]): GameEvent[] {
  let n = 0;
  for (const id of ids) {
    const at = refOf(s, id);
    if (!at || shelfFree(s) <= 0) continue;
    storePart(s, at);
    n++;
  }
  return n ? [] : [{ type: 'invalid', reason: shelfFree(s) <= 0 ? `Parts Storage is full (${shelfCap(s)} parts)` : 'Those parts are not on the board' }];
}

/** Move a shelf part back to the bench (first free cell, or `to` when it is empty). Refused when there is no room. */
export function unstorePart(s: GameState, id: number, to?: SlotRef): GameEvent[] {
  const list = shelfParts(s);
  const p = list.find((x) => x.id === id);
  if (!p) return [{ type: 'invalid', reason: 'That part is not in Parts Storage' }];
  const at = to && !getPart(s, to) && inRange(s, to) ? to : firstFree(s);
  if (!at) return [{ type: 'invalid', reason: NO_ROOM }];
  s.shelf = list.filter((x) => x.id !== id);
  setPart(s, at, p);
  return [{ type: 'place', at, family: p.f, tier: p.t, source: 'shelf' }];
}

/**
 * Parts Progression: fit a shelf part straight to a car. The part leaves the shelf for the car's slot and the part it
 * replaces (if any) takes its place on the shelf, so this never needs a free bench cell. All or nothing.
 */
export function fitFromShelf(s: GameState, id: number, car: CarId): GameEvent[] {
  const list = shelfParts(s);
  const p = list.find((x) => x.id === id);
  if (!p) return [{ type: 'invalid', reason: 'That part is not in Parts Storage' }];
  if (!s.owned.includes(car)) return [{ type: 'invalid', reason: 'Not your car' }];
  if (!ACTIVE_FAMILIES.includes(p.f)) return [{ type: 'invalid', reason: `${FAMILIES[p.f].plural} can't be fitted yet` }];
  s.installed ??= {};
  const slots = (s.installed[car] ??= {});
  const out = slots[p.f] ?? null;
  s.shelf = list.filter((x) => x.id !== id);
  if (out) s.shelf.push(out);
  slots[p.f] = p;
  // one install event (no bench cell is involved: `from` is a placeholder and the outgoing part is on the shelf, so
  // outgoingId stays null for the bench animations)
  return [{ type: 'install', car, family: p.f, partId: p.id, from: { zone: 'tray', i: -1 }, outgoingId: null }];
}

/** Said when a stored part has nowhere to go: what to do, and that nothing moved. */
export const NO_ROOM = 'No room on the board or spare rack. The part stays in Storage: merge a pair or recycle a part, then try again';

export type StorageFit = 'up' | 'fits' | 'down' | 'over' | 'no';
/** 1.16 Parts Storage: whether a part fits the car you drive, in one word and one short line.
 *  'up' beats what is fitted · 'fits' runs at full strength · 'down' fits but is below what is fitted · 'over' fits but
 *  runs capped (and is no better than what is fitted) · 'no' can't be fitted yet. */
export function storageFit(s: GameState, p: Pick<Part, 'f' | 't' | 'q'> & { id?: number }, carId: CarId = s.activeCar): { kind: StorageFit; text: string } {
  const car = carById(carId);
  if (!ACTIVE_FAMILIES.includes(p.f)) return { kind: 'no', text: `${FAMILIES[p.f].plural} can't be fitted yet` };
  const now = fitted(s, carId)[p.f];
  const up = upgradesFor(s, p as Part).includes(carId);
  if (p.t > carCap(s, carId)) {
    const here = partOnCar(s, { f: p.f, t: p.t }, carId);
    return { kind: up ? 'up' : 'over', text: `Over the ${car.model}'s T${carCap(s, carId)} cap: runs as T${here.runsAs}${here.steps ? ` + Overbuilt +${here.steps}` : ''}` };
  }
  if (up) return { kind: 'up', text: now ? `Better than the fitted T${now.t} on your ${car.model}` : `Fills the empty slot on your ${car.model}` };
  if (now && now.t > p.t) return { kind: 'down', text: `Fits your ${car.model}, below its fitted T${now.t}` };
  return { kind: 'fits', text: `Fits your ${car.model}${now ? ` (same as its fitted T${now.t})` : ''}` };
}

const inRange = (s: GameState, r: SlotRef) => r.i >= 0 && r.i < (r.zone === 'board' ? s.board.length : s.tray.length);

function refOf(s: GameState, id: number): SlotRef | null {
  const b = s.board.findIndex((p) => p?.id === id);
  if (b >= 0) return { zone: 'board', i: b };
  const t = s.tray.findIndex((p) => p?.id === id);
  return t >= 0 ? { zone: 'tray', i: t } : null;
}

// ---------------- What a part is for ----------------

/** The earliest car on the ladder that runs this part at full strength (its cap reaches the part's tier). */
export function earliestCarFor(part: Pick<Part, 't'>): CarClass {
  return ENABLED_CARS.find((c) => c.cap >= Math.min(part.t, BASE_MAX_TIER)) ?? ENABLED_CARS[ENABLED_CARS.length - 1]; // 1.22: past T10, the first flagship (Uprated)
}
/** One line: who can use it, e.g. "Runs at full strength from the Corvo Rally (yours)". Parts Progression: on the car
 *  you drive, a part above its cap runs as the cap tier plus an Overbuilt bonus (core/overbuilt.ts), said here too. */
export function earliestCarText(s: GameState, part: Pick<Part, 't'> & Partial<Pick<Part, 'f'>>, carId: CarId = s.activeCar): string {
  const c = earliestCarFor(part);
  const best = Math.max(...s.owned.map((id) => carCap(s, id)));
  const here = part.f && part.t > carCap(s, carId) ? partOnCar(s, { f: part.f, t: part.t }, carId) : null;
  const onActive = here ? ` — on your ${carById(carId).model} it runs as T${here.runsAs}${here.steps ? ` + Overbuilt +${here.steps}` : ''}` : '';
  if (best >= part.t) {
    const mine = ENABLED_CARS.find((x) => carCap(s, x.id) >= part.t && s.owned.includes(x.id));
    return `Runs at full strength on your ${mine?.model ?? c.model}${mine && mine.id !== c.id && part.t <= BASE_MAX_TIER ? ` (from the ${c.model})` : ''}${onActive}`;
  }
  // 1.22 Beyond Ten: T11–T15 run in full only on a car Uprated that far
  if (part.t > BASE_MAX_TIER) return `Runs at full strength on a car Uprated to T${part.t} (Showroom → Uprate)${onActive || ` — on your cars it runs at T${best}`}`;
  // (1.17: a stored part is fitted to a new car the moment it arrives, when it beats what that car would get)
  return `Runs at full strength from the ${c.model} (not yours yet; kept in Storage, it arrives fitted)${onActive || ` — on your cars it runs at T${best}`}`;
}

/** Parts Progression: the next car up the ladder that raises the best cap you own (the goal that opens an over-cap
 *  part's full potential), with what is still missing for it, e.g. "Next: the Altamar GT fits T6 — Craft T6 Engine ·
 *  400 more Rep". Null when no higher-cap car is left to earn on the Rep ladder. */
export function capGoal(s: GameState): { car: CarClass; text: string } | null {
  const best = Math.max(...s.owned.map((o) => carCap(s, o)));
  const next = ENABLED_CARS.find((c) => !c.earnedBy && c.unlock && !s.owned.includes(c.id) && c.cap > best);
  if (!next) return null;
  const g = goalStatus(s, next);
  const missing = g ? g.line.replace(/ to unlock the .*$/, '') : '';
  const ready = !!g && / is ready$/.test(g.line);
  return { car: next, text: `Next: the ${next.model} fits T${next.cap}${ready ? ' — ready to unlock' : missing ? ` — ${missing}` : ''}` };
}

/** Over the cap of the car you drive, and not an ingredient for the goal keystone: a part worth shelving. */
export function isOverCap(s: GameState, part: Pick<Part, 'f' | 't'>): boolean {
  if (part.t <= carCap(s, s.activeCar)) return false;
  const g = goalStatus(s);
  if (g && !g.keystoneDone && part.f === g.family && part.t < g.tier) return false;
  return true;
}
/** Bench / rack parts that are over the active car's cap (see isOverCap), unstarred ones first. */
export const overCapParts = (s: GameState): Part[] => allParts(s).filter((p) => isOverCap(s, p));

/** One tap (Storage rank 3): every over-cap bench part onto the shelf, as many as fit. */
export function storeOverCap(s: GameState): GameEvent[] {
  if ((s.upgrades.storage ?? 0) < SHELF_SORT_RANK) return [{ type: 'invalid', reason: 'One-tap storing opens with Parts Storage rank 3' }];
  const ids = overCapParts(s).map((p) => p.id);
  if (!ids.length) return [{ type: 'invalid', reason: 'No over-cap parts on the board' }];
  return storeParts(s, ids);
}

export interface ShelfItem {
  part: Part;
  starred: boolean;
  scrap: number;
  earliest: { car: string; model: string; owned: boolean; text: string };
  overCap: boolean;
  /** room on the bench to move it back */
  canMoveBack: boolean;
}
/** The shelf as the UI lists it: each part with who can use it and its recycle value. */
export function shelfView(s: GameState): { cap: number; used: number; free: number; items: ShelfItem[] } {
  const items = shelfParts(s).map((p) => {
    const c = earliestCarFor(p);
    return {
      part: p, starred: isFavorite(s, p.id), scrap: SCRAP_VALUE[p.t] ?? 0, overCap: isOverCap(s, p), canMoveBack: !!firstFree(s),
      earliest: { car: c.id, model: c.model, owned: s.owned.includes(c.id), text: earliestCarText(s, p) },
    };
  });
  return { cap: shelfCap(s), used: items.length, free: shelfFree(s), items };
}

// ---------------- Surplus uses ----------------

/** Parts the surplus actions may use: on the shelf, bench or rack, not starred (fitted parts are never there). */
function takeable(s: GameState, ids: number[]): Part[] {
  const want = new Set(ids);
  const seen = new Set<number>();
  return [...shelfParts(s), ...allParts(s)].filter((p) => want.has(p.id) && !isFavorite(s, p.id) && !seen.has(p.id) && (seen.add(p.id), true));
}
/** Take parts out of the shelf, bench or rack (they are gone). */
function remove(s: GameState, parts: Part[]) {
  const ids = new Set(parts.map((p) => p.id));
  s.shelf = shelfParts(s).filter((p) => !ids.has(p.id));
  s.board = s.board.map((p) => (p && ids.has(p.id) ? null : p));
  s.tray = s.tray.map((p) => (p && ids.has(p.id) ? null : p));
}

export const tradeRate = (s: GameState) => TRADE_RATE[Math.min(s.upgrades.workshop ?? 0, TRADE_RATE.length - 1)];
/** A part's trade-in value in scrap terms (its recycle value × the trade rate). */
export const tradeValue = (s: GameState, p: Pick<Part, 't'>) => (SCRAP_VALUE[p.t] ?? 0) * tradeRate(s);

export interface TradeTarget { family: Family; tier: number; cost: number; why: string }
/** Parts worth trading toward: the goal keystone's ingredient (the highest tier sold below it), and a part that
 *  upgrades a slot on the car you drive. Never the keystone itself (it is always a merge). */
export function tradeTargets(s: GameState): TradeTarget[] {
  const out: TradeTarget[] = [];
  const max = orderMaxTier(s);
  const g = goalStatus(s);
  if (g && !g.keystoneDone) {
    const t = Math.max(1, Math.min(max, g.tier - 1));
    out.push({ family: g.family, tier: t, cost: scrapOrderCost(t), why: `Ingredient for the ${g.car.model}'s T${g.tier} ${FAMILIES[g.family].name} (merge two)` });
  }
  const car = carById(s.activeCar);
  for (const f of ACTIVE_FAMILIES) {
    const have = fitted(s, s.activeCar)[f]?.t ?? 0;
    const t = Math.min(carCap(s, s.activeCar), max);
    if (t > have && !out.some((o) => o.family === f && o.tier === t)) out.push({ family: f, tier: t, cost: scrapOrderCost(t), why: `Upgrades your ${car.model}'s ${FAMILIES[f].name} (T${have || 0} → T${t})` });
  }
  return out;
}

export interface TradePreview { ok: boolean; why: string; cost: number; value: number; lost: number; used: number[]; family: Family; tier: number }
/** What trading these parts for a T`tier` `family` would do: the exact value counted, the price, what is lost. */
export function tradePreview(s: GameState, ids: number[], family: Family, tier: number): TradePreview {
  const parts = takeable(s, ids);
  const cost = scrapOrderCost(tier);
  const value = Math.floor(parts.reduce((a, p) => a + tradeValue(s, p), 0));
  const base = { cost, value, lost: Math.max(0, value - cost), used: parts.map((p) => p.id), family, tier };
  if (!ACTIVE_FAMILIES.includes(family) || !Number.isInteger(tier) || tier < 1 || tier > orderMaxTier(s)) return { ...base, ok: false, why: `T${tier} parts can't be traded for yet (up to T${orderMaxTier(s)})` };
  if (!parts.length) return { ...base, ok: false, why: 'Pick unstarred parts from Storage or the board' };
  if (parts.some((p) => p.f === family && p.t >= tier)) return { ...base, ok: false, why: `Trading a ${name({ f: family, t: tier })} or better for a ${name({ f: family, t: tier })} gains nothing` };
  if (value < cost) return { ...base, ok: false, why: `${value} of ${cost} — add ${cost - value} more trade value` };
  return { ...base, ok: true, why: '' };
}

/** The smallest set of surplus parts (shelf first, then unused bench parts) that covers a trade, or null. */
export function autoTradePick(s: GameState, family: Family, tier: number, surplusBench: number[] = []): number[] | null {
  const cost = scrapOrderCost(tier);
  const g = goalStatus(s);
  // never offered: starred parts, parts as good as the target, and the goal keystone's own ingredients
  const keep = (p: Part) => isFavorite(s, p.id) || !!p.x || (p.f === family && p.t >= tier) || (!!g && !g.keystoneDone && p.f === g.family && p.t < g.tier);
  const benchSet = new Set(surplusBench);
  const pool = [...shelfParts(s), ...allParts(s).filter((p) => benchSet.has(p.id))].filter((p) => !keep(p));
  // largest first while it fits under the cost, then the smallest that tops it up
  pool.sort((a, b) => tradeValue(s, b) - tradeValue(s, a));
  const pick: Part[] = [];
  let v = 0;
  for (const p of pool) { if (v >= cost) break; if (v + tradeValue(s, p) <= cost) { pick.push(p); v += tradeValue(s, p); } }
  if (v < cost) {
    const rest = pool.filter((p) => !pick.includes(p)).sort((a, b) => tradeValue(s, a) - tradeValue(s, b));
    const top = rest.find((p) => v + tradeValue(s, p) >= cost);
    if (top) { pick.push(top); v += tradeValue(s, top); }
  }
  return v >= cost ? pick.map((p) => p.id) : null;
}

/** Trade parts for one known part. The new part goes to the bench (or the shelf, or first in the crate queue). */
export function tradeParts(s: GameState, ids: number[], family: Family, tier: number): GameEvent[] {
  const pv = tradePreview(s, ids, family, tier);
  if (!pv.ok) return [{ type: 'invalid', reason: pv.why }];
  remove(s, takeable(s, pv.used));
  s.stats.scrapped += pv.used.length;
  s.crates.unshift({ kind: 'targeted', family, tier, source: 'shop' });
  const ev = openCrates(s, 1);
  if (!ev.some((e) => e.type === 'place') && s.crates[0]?.source === 'shop' && shelfFree(s) > 0 && !firstFree(s)) {
    // no bench room and no auto-shelving: the traded part goes straight to the shelf (it never waits behind crates)
    const c = s.crates.shift()!;
    (s.shelf ??= []).push({ id: s.nextPartId++, f: c.family!, t: c.tier!, q: 'std' });
  }
  return ev.filter((e) => e.type !== 'crateBlocked');
}

// ---- contribute to a Garage upgrade

const ceilStep = (x: number) => {
  if (x <= 0) return 0;
  let r = Math.ceil(x / cashStep(x)) * cashStep(x);
  if (r % cashStep(r)) r = Math.ceil(r / cashStep(r)) * cashStep(r);
  return r;
};

export interface ContributePreview { ok: boolean; why: string; upgrade: UpgradeId; used: number[]; raw: number; priceBefore: number; priceAfter: number; credit: number; capped: boolean }
/** What contributing these parts to `id`'s next rank would do: the price before and after, exactly. */
export function contributePreview(s: GameState, ids: number[], id: UpgradeId): ContributePreview {
  const parts = takeable(s, ids);
  const list = upgradeListCost(s, id);
  const before = upgradeCost(s, id) ?? 0;
  const raw = parts.reduce((a, p) => a + (SCRAP_VALUE[p.t] ?? 0), 0) * CONTRIBUTE_CASH_PER_SCRAP;
  const base = { upgrade: id, used: parts.map((p) => p.id), raw, priceBefore: before, priceAfter: before, credit: upgradeCreditOf(s, id), capped: false };
  if (!UPGRADES.some((u) => u.id === id)) return { ...base, ok: false, why: 'Unknown upgrade' };
  if (list === null) return { ...base, ok: false, why: 'That upgrade is maxed' };
  const lock = upgradeLock(s, id);
  if (lock) return { ...base, ok: false, why: lock };
  if (!parts.length) return { ...base, ok: false, why: 'Pick unstarred parts from Storage or the board' };
  const floor = ceilStep(list * (1 - CONTRIBUTE_MAX_SHARE)); // the lowest the price can go
  const after = Math.max(floor, ceilStep(before - raw));
  const capped = before - raw < floor;
  if (after >= before) return { ...base, capped, ok: false, why: capped ? `Parts can cover at most half the price ($${(list - floor).toLocaleString('en-US')})` : `Worth $${Math.floor(raw)} — too little to lower the $${before.toLocaleString('en-US')} price a step` };
  return { ...base, priceAfter: after, credit: list - after, capped, ok: true, why: '' };
}

/** Contribute parts toward an upgrade's next rank (they are gone; the credit stays until that rank is bought). */
export function contributeParts(s: GameState, ids: number[], id: UpgradeId): GameEvent[] {
  const pv = contributePreview(s, ids, id);
  if (!pv.ok) return [{ type: 'invalid', reason: pv.why }];
  remove(s, takeable(s, pv.used));
  s.stats.scrapped += pv.used.length;
  (s.upgradeCredit ??= {})[id] = pv.credit;
  return [];
}

// ---- recycle toward a priced scrap order

export interface RecycleTowardPreview { ok: boolean; why: string; used: number[]; scrap: number; total: number; cost: number; orders: boolean; family: Family; tier: number }
export function recycleTowardPreview(s: GameState, ids: number[], family: Family, tier: number): RecycleTowardPreview {
  const parts = takeable(s, ids);
  const scrap = parts.reduce((a, p) => a + (SCRAP_VALUE[p.t] ?? 0), 0);
  const cost = scrapOrderCost(tier);
  const total = s.scrap + scrap;
  const base = { used: parts.map((p) => p.id), scrap, total, cost, orders: total >= cost, family, tier };
  if (!ACTIVE_FAMILIES.includes(family) || !Number.isInteger(tier) || tier < 1 || tier > orderMaxTier(s)) return { ...base, orders: false, ok: false, why: `T${tier} isn't sold yet (up to T${orderMaxTier(s)})` };
  if (!parts.length) return { ...base, ok: false, why: 'Pick unstarred parts from Storage or the board' };
  return { ...base, ok: true, why: '' };
}
/** Recycle the parts; if the scrap then covers the order, place it in the same transaction. */
export function recycleToward(s: GameState, ids: number[], family: Family, tier: number): GameEvent[] {
  const pv = recycleTowardPreview(s, ids, family, tier);
  if (!pv.ok) return [{ type: 'invalid', reason: pv.why }];
  const parts = takeable(s, pv.used);
  const ev: GameEvent[] = [];
  // bench parts go through the scrap press (its events); shelf parts are pressed directly
  for (const p of parts) {
    const at = refOf(s, p.id);
    if (at) ev.push(...scrapPart(s, at));
    else { s.shelf = shelfParts(s).filter((x) => x.id !== p.id); s.scrap += SCRAP_VALUE[p.t] ?? 0; s.stats.scrapped++; }
  }
  if (s.scrap >= pv.cost) {
    s.scrap -= pv.cost;
    s.crates.unshift({ kind: 'targeted', family, tier, source: 'shop' });
    ev.push(...openCrates(s, 1).filter((e) => e.type !== 'crateBlocked'));
  }
  return ev;
}

// ---------------- 1.26 Parts Counter ----------------
// Storage seen from a car: filters (fits this car / surplus / higher tier), the stat change a stored part would make
// against what is fitted, why a part is locked and what opens it, and an exact 1-for-1 exchange.
//
// Exchange rule (no free tier-ups, no new scrap): one unstarred, non-signature part in; one standard part out, of any
// family, at the highest tier the chosen car runs in full (its cap), at most one tier below the part going in and no
// higher than the order counter sells (orderMaxTier). The part in counts its recycle value (SCRAP_VALUE[t]); the part
// out costs its scrap-order price (2 × SCRAP_VALUE[t]); the difference comes back as scrap. That is exactly what
// recycling the part and placing a scrap order would give, in one confirmed step: e.g. a T8 Engine (256) → a T6 Turbo
// (128) + 128 scrap. SCRAP_VALUE at least doubles per tier, so the change is never negative, and the output always
// recycles for a quarter of what went in or less, so no loop pays.

export type StorageFilter = 'all' | 'fits' | 'surplus' | 'higher';
export const STORAGE_FILTERS: StorageFilter[] = ['all', 'fits', 'surplus', 'higher'];

/** Nothing you own gains from it, it is not starred or signature and no goal craft needs it: safe to trade or recycle. */
export function isSurplus(s: GameState, p: Part): boolean {
  if (isFavorite(s, p.id) || p.x) return false;
  if (upgradesFor(s, p).length) return false;
  const g = goalStatus(s);
  if (g && !g.keystoneDone && p.f === g.family && p.t < g.tier && p.t >= g.tier - 1) return false; // the keystone's ingredient
  return true;
}
/** Whether a stored part shows under a filter, seen from `car`. */
export function inFilter(s: GameState, p: Part, f: StorageFilter, car: CarId = s.activeCar): boolean {
  if (f === 'all') return true;
  if (f === 'fits') return ACTIVE_FAMILIES.includes(p.f) && p.t <= carCap(s, car);
  if (f === 'higher') return p.t > carCap(s, car);
  return isSurplus(s, p);
}
export function filterCounts(s: GameState, car: CarId = s.activeCar): Record<StorageFilter, number> {
  const list = shelfParts(s);
  return Object.fromEntries(STORAGE_FILTERS.map((f) => [f, list.filter((p) => inFilter(s, p, f, car)).length])) as Record<StorageFilter, number>;
}

type St = Loadout['stats'];
/** "+8 mph · Accel +0.3 · Grip +0.04" for the stats that move (the Mechanic's display units), else "". */
export function statDeltaText(a: St, b: St): string {
  const out: string[] = [];
  const top = mph(b.top) - mph(a.top);
  const acc = Math.round((b.accel - a.accel) * 10) / 10;
  const grip = Math.round((b.grip - a.grip) * 100) / 100;
  const sign = (d: number) => (d > 0 ? '+' : '−');
  if (top) out.push(`${sign(top)}${Math.abs(top)} mph`);
  if (acc) out.push(`Accel ${sign(acc)}${Math.abs(acc).toFixed(1)}`);
  if (grip) out.push(`Grip ${sign(grip)}${Math.abs(grip).toFixed(2)}`);
  return out.join(' · ');
}

export interface PartCompare {
  car: CarId; fitted: Part | null; before: St; after: St;
  /** -1 worse, 0 same, 1 better on this car (the same rule Fit uses, Overbuilt counted) */
  verdict: -1 | 0 | 1;
  /** Overbuilt steps the part brings on this car (0 at or below the cap) */
  steps: number;
  capped: boolean;
  /** "+8 mph vs the fitted T5 Engine", "Overbuilt +2 vs the fitted T6 Engine", "No change: same as the fitted T6" */
  text: string;
}
/** What fitting `p` to `car` would change, in numbers, against the part fitted there now. */
export function compareOnCar(s: GameState, p: Part, car: CarId = s.activeCar): PartCompare {
  const cap = carCap(s, car);
  const now = fitted(s, car)[p.f] ?? null;
  const before = computeLoadout(s, car).stats;
  const after = loadoutWith(s, car, { [p.f]: p }).stats;
  const d = fitScore(p, cap) - (now ? fitScore(now, cap) : 0);
  const verdict: -1 | 0 | 1 = Math.abs(d) < 1e-9 ? 0 : d > 0 ? 1 : -1;
  const here = partOnCar(s, p, car);
  const steps = here.steps;
  const obNow = now ? partOnCar(s, now, car).steps : 0;
  const vs = now ? ` vs the fitted ${name(now)}` : ' in the empty slot';
  let delta = statDeltaText(before, after);
  if (!delta && steps !== obNow && p.f !== 'transmission' && p.f !== 'aero') delta = `Overbuilt ${steps > obNow ? '+' : '−'}${Math.abs(steps - obNow)}`;
  const text = !ACTIVE_FAMILIES.includes(p.f) ? `${FAMILIES[p.f].plural} can't be fitted yet`
    : delta ? `${delta}${vs}${here.full ? '' : ` (runs as T${here.runsAs})`}`
    : `No change${now ? `: same as the fitted ${name(now)}` : ''}${here.full ? '' : ` (runs as T${here.runsAs})`}`;
  return { car, fitted: now, before, after, verdict, steps, capped: !here.full, text };
}

/** Why a part can't run in full on `car`, and what opens it (null when it runs in full there). */
export function lockInfo(s: GameState, p: Pick<Part, 'f' | 't'>, car: CarId = s.activeCar): { why: string; opens: string } | null {
  if (!ACTIVE_FAMILIES.includes(p.f)) return { why: `${FAMILIES[p.f].plural} can't be fitted yet`, opens: 'A later update opens this slot' };
  const cap = carCap(s, car);
  if (p.t <= cap) return null;
  const here = partOnCar(s, p, car);
  const goal = capGoal(s);
  const opens = goal && goal.car.cap >= p.t ? goal.text : earliestCarText(s, p, car).replace(/ — on your .*$/, '');
  return { why: `${carById(car).model} fits up to T${cap}: this runs as T${here.runsAs}${here.steps ? ` + Overbuilt +${here.steps}` : ''}`, opens };
}

/** The tier an exchange gives for `car` from a part of tier `inT` (0 when none: a T1 part, or nothing sold). */
export const exchangeTier = (s: GameState, car: CarId, inT: number) => Math.max(0, Math.min(carCap(s, car), inT - 1, orderMaxTier(s)));

export interface ExchangePreview {
  ok: boolean; why: string;
  input: Part | null; car: CarId; family: Family; tier: number;
  /** recycle value of the part in, price of the part out, scrap back */
  value: number; cost: number; change: number;
  /** the new part goes straight onto the car (it beats the fitted one); the fitted one takes the old part's place */
  fit: boolean;
  /** the part on the car that comes off when `fit` */
  replaced: Part | null;
  /** "T8 Engine → T6 Turbo for the Altamar GT" */
  line: string;
  /** the stat change on `car` if the new part were fitted ("Accel +0.4 vs the fitted T5 Turbo") */
  gain: string;
  better: boolean;
}

function locate(s: GameState, id: number): { where: 'shelf' } | { where: 'cell'; at: SlotRef } | null {
  if (shelfParts(s).some((p) => p.id === id)) return { where: 'shelf' };
  const at = refOf(s, id);
  return at ? { where: 'cell', at } : null;
}
const findStored = (s: GameState, id: number): Part | null => shelfParts(s).find((p) => p.id === id) ?? allParts(s).find((p) => p.id === id) ?? null;

/** Exactly what exchanging part `id` for a `family` part for `car` would do (the action runs this same rule). */
export function exchangePreview(s: GameState, id: number, car: CarId, family: Family, fit = true): ExchangePreview {
  const input = findStored(s, id);
  const tier = input ? exchangeTier(s, car, input.t) : 0;
  const value = input ? SCRAP_VALUE[input.t] ?? 0 : 0;
  const cost = tier ? scrapOrderCost(tier) : 0;
  const model = s.owned.includes(car) ? carById(car).model : 'car';
  const out: Part = { id: -1, f: family, t: tier, q: 'std' };
  const now = s.owned.includes(car) ? fitted(s, car)[family] ?? null : null;
  const cmp = tier && s.owned.includes(car) ? compareOnCar(s, out, car) : null;
  const better = !!cmp && cmp.verdict > 0;
  const base: ExchangePreview = {
    ok: false, why: '', input, car, family, tier, value, cost, change: Math.max(0, value - cost), fit: fit && better, replaced: fit && better ? now : null,
    line: input && tier ? `${name(input)} → ${name(out)} for the ${model}` : '', gain: cmp?.text ?? '', better,
  };
  const no = (why: string): ExchangePreview => ({ ...base, ok: false, why });
  if (!input) return no('That part is gone');
  if (!s.owned.includes(car)) return no('Not your car');
  if (isFavorite(s, input.id)) return no(`Your ${name(input)} is starred to keep — unstar it to exchange it`);
  if (input.x) return no(`Your ${name(input)} is one of a kind: keep it or fit it`);
  if (!ACTIVE_FAMILIES.includes(family)) return no(`${FAMILIES[family].plural} can't be fitted yet`);
  if (!tier) return no(`A ${name(input)} is too small to exchange: recycle it for ${value} scrap instead`);
  if (value < cost) return no(`Worth ${value} scrap; a ${name(out)} costs ${cost}`); // never with today's table (kept as a guard)
  return { ...base, ok: true };
}

/** Exchange one part for one part (see the rule above). All or nothing; never needs a free cell. */
export function exchangePart(s: GameState, id: number, car: CarId, family: Family, fit = true): GameEvent[] {
  const pv = exchangePreview(s, id, car, family, fit);
  if (!pv.ok || !pv.input) return [{ type: 'invalid', reason: pv.why }];
  const where = locate(s, id)!;
  const made: Part = { id: s.nextPartId++, f: family, t: pv.tier, q: 'std' };
  // what takes the old part's place: the part coming off the car, or the new part itself
  let landing: Part | null = made;
  const ev: GameEvent[] = [];
  if (pv.fit) {
    s.installed ??= {};
    const slots = (s.installed[car] ??= {});
    landing = slots[family] ?? null;
    slots[family] = made;
    ev.push({ type: 'install', car, family, partId: made.id, from: { zone: 'tray', i: -1 }, outgoingId: null });
  }
  if (where.where === 'shelf') {
    s.shelf = shelfParts(s).filter((p) => p.id !== id);
    if (landing) s.shelf.push(landing);
  } else {
    setPart(s, where.at, landing);
    if (landing === made) ev.push({ type: 'place', at: where.at, family, tier: pv.tier, source: 'shop' });
  }
  s.scrap += pv.change;
  return ev;
}
