// 1.16 Workshop Orders: a constructive use for spare parts. One order per part family (not the family your next car's
// keystone needs while it is uncrafted: those parts are ingredients, not spares). An order takes exactly ORDER_NEED
// spare parts of that family at one tier and gives back, by your choice, one part a tier higher in another family
// (an upgrade or an ingredient for the car you drive) or a Workshop paint.
//
//   - Spares are parts on the shelf, the spare rack or the bench. Fitted parts are never offered (they are not there);
//     starred parts are never offered (they are counted and named as protected).
//   - The tier asked is the highest tier under your car's cap where you hold enough spares (shown at ORDER_TIER_GAP
//     under the cap while you hold none). The part given back is at most your car's cap and never the next car's
//     keystone (a keystone is always merged by you), so an order never skips an unlock or beats the parts ladder.
//   - No loop pays: ORDER_NEED parts of tier t carry 1.5× the merge value of what comes back and at least its recycle
//     value (tests/orders.test.ts: recycle and merge values never grow).
//   - fillOrder re-reads the order from the state and accepts only the exact parts it shows and one of its rewards;
//     then removes the parts and grants the reward in the same transaction (Game.transact: all or nothing).
import { ORDERS_MIN_CAP, ORDER_FAMILIES, ORDER_NEED, ORDER_TIER_GAP, WORKSHOP_FINISHES } from '../data/orders';
import { ACTIVE_FAMILIES, BLUEPRINT_FINISHES, FAMILIES, Family, carById } from '../data/tables';
import { firstFree, isFavorite, openCrates, shelfFree, shelfParts } from './board';
import type { GameEvent } from './events';
import { fitted } from './install';
import { jobsUnlocked } from './jobs';
import { goalStatus } from './progression';
import type { GameState, Part } from './state';

for (const f of WORKSHOP_FINISHES) if (!BLUEPRINT_FINISHES.some((b) => b.name === f.name)) BLUEPRINT_FINISHES.push(f);

export type PartWhere = 'shelf' | 'rack' | 'bench';
export interface SparePart { part: Part; where: PartWhere }
export interface OrderReward { id: string; kind: 'part' | 'finish'; family?: Family; tier?: number; paint?: string; name: string; why: string }
export interface OrderView {
  id: string;
  family: Family;
  tier: number;
  need: number;
  /** the exact parts that would be used, in order (empty until you hold enough) */
  picks: SparePart[];
  /** matching spares held (unstarred), and starred matches left alone */
  have: number;
  starred: number;
  ready: boolean;
  rewards: OrderReward[];
  title: string;
}

const name = (f: Family, t: number) => `T${t} ${FAMILIES[f].name}`;

/** Every unstarred spare part (shelf, rack, bench), with where it is. */
export function spares(s: GameState): SparePart[] {
  const out: SparePart[] = [];
  for (const p of shelfParts(s)) out.push({ part: p, where: 'shelf' });
  for (const p of s.tray) if (p) out.push({ part: p, where: 'rack' });
  for (const p of s.board) if (p) out.push({ part: p, where: 'bench' });
  return out;
}

export const ordersOpen = (s: GameState) => jobsUnlocked(s) && carById(s.activeCar).cap >= ORDERS_MIN_CAP;
export const ordersLock = (s: GameState) => (!jobsUnlocked(s) ? 'Opens with the Job Board, after a few races' : carById(s.activeCar).cap < ORDERS_MIN_CAP ? `Opens with a car that runs T${ORDERS_MIN_CAP} parts` : '');

const qRank = (p: Part) => (p.q === 'std' ? 0 : p.q === 'polished' ? 1 : 2);
const whereRank: Record<PartWhere, number> = { shelf: 0, rack: 1, bench: 2 };

/** The orders open now (one per family that is not the goal keystone's), each with its exact picks and rewards. */
export function orderViews(s: GameState): OrderView[] {
  if (!ordersOpen(s)) return [];
  const car = carById(s.activeCar);
  const cap = car.cap;
  const top = Math.max(1, cap - ORDER_TIER_GAP);
  const g = goalStatus(s);
  const keyFam = g && !g.keystoneDone ? g.family : null;
  const pool = spares(s);
  const fit = fitted(s, s.activeCar);
  const out: OrderView[] = [];
  for (const family of ACTIVE_FAMILIES) {
    if (family === keyFam) continue;
    const mine = pool.filter((x) => x.part.f === family && !isFavorite(s, x.part.id) && !x.part.x); // 1.21 never takes a signature part
    // the highest tier under the cap where you hold enough (so what comes back can reach the cap); else `top`, shown
    // with how many you have
    let tier = top;
    for (let t = cap - 1; t >= 1; t--) if (mine.filter((x) => x.part.t === t).length >= ORDER_NEED) { tier = t; break; }
    const at = mine.filter((x) => x.part.t === tier).sort((a, b) => qRank(a.part) - qRank(b.part) || whereRank[a.where] - whereRank[b.where] || a.part.id - b.part.id);
    const starred = pool.filter((x) => x.part.f === family && x.part.t === tier && isFavorite(s, x.part.id)).length;
    const picks = at.length >= ORDER_NEED ? at.slice(0, ORDER_NEED) : [];
    const give = tier + 1;
    const rewards: OrderReward[] = [];
    // parts for the car you drive first: the slots it would upgrade, then the other family as an ingredient
    const others = ORDER_FAMILIES.filter((f) => f !== family && !(f === keyFam && give >= (g?.tier ?? Infinity))).sort((a, b) => (fit[a]?.t ?? 0) - (fit[b]?.t ?? 0));
    for (const f of others) {
      const have = fit[f]?.t ?? 0;
      const why = have < give ? `Upgrades your ${car.model}'s ${FAMILIES[f].name} (T${have} → T${give})` : `An ingredient: merge two into a ${name(f, give + 1)}`;
      rewards.push({ id: `part:${f}`, kind: 'part', family: f, tier: give, name: `A ${name(f, give)}`, why });
    }
    const paint = WORKSHOP_FINISHES.find((w) => !s.blueprints.includes(w.name));
    if (paint) rewards.push({ id: `finish:${paint.name}`, kind: 'finish', paint: paint.paint, name: `${paint.name} paint`, why: 'A Workshop finish any car can wear' });
    out.push({ id: `${family}:${tier}`, family, tier, need: ORDER_NEED, picks, have: at.length, starred, ready: picks.length === ORDER_NEED, rewards, title: `${ORDER_NEED} spare T${tier} ${FAMILIES[family].plural}` });
  }
  return out;
}

/** Orders you can fill right now. */
export const readyOrders = (s: GameState) => orderViews(s).filter((o) => o.ready).length;

function takePart(s: GameState, id: number): boolean {
  const bi = s.board.findIndex((p) => p?.id === id);
  if (bi >= 0) { s.board[bi] = null; return true; }
  const ti = s.tray.findIndex((p) => p?.id === id);
  if (ti >= 0) { s.tray[ti] = null; return true; }
  if (s.shelf?.some((p) => p?.id === id)) { s.shelf = s.shelf.filter((p) => p?.id !== id); return true; }
  return false;
}

/** Fill an order: exactly the parts it shows out, the chosen reward in (refused, changing nothing, if anything moved). */
export function fillOrder(s: GameState, orderId: string, partIds: number[], rewardId: string): GameEvent[] {
  if (!ordersOpen(s)) return [{ type: 'invalid', reason: `Workshop Orders: ${ordersLock(s).toLowerCase()}` }];
  const o = orderViews(s).find((x) => x.id === orderId);
  if (!o) return [{ type: 'invalid', reason: 'That order is not open for this car' }];
  if (!o.ready) return [{ type: 'invalid', reason: `Needs ${o.need} spare ${name(o.family, o.tier)} parts (you have ${o.have}${o.starred ? `; ${o.starred} starred are kept` : ''})` }];
  const want = o.picks.map((x) => x.part.id).sort((a, b) => a - b);
  const got = [...partIds].sort((a, b) => a - b);
  if (want.length !== got.length || want.some((id, i) => id !== got[i])) return [{ type: 'invalid', reason: 'Your parts changed — check the order again' }];
  const r = o.rewards.find((x) => x.id === rewardId);
  if (!r) return [{ type: 'invalid', reason: 'Pick one of the order’s rewards' }];
  for (const id of want) if (isFavorite(s, id) || !takePart(s, id)) return [{ type: 'invalid', reason: 'A part in this order is starred or gone' }];
  const events: GameEvent[] = [];
  if (r.kind === 'part') {
    s.crates.unshift({ kind: 'targeted', family: r.family!, tier: r.tier!, source: 'shop' });
    const ev = openCrates(s, 1);
    if (!ev.some((e) => e.type === 'place') && s.crates[0]?.source === 'shop' && shelfFree(s) > 0 && !firstFree(s)) {
      const c = s.crates.shift()!;
      (s.shelf ??= []).push({ id: s.nextPartId++, f: c.family!, t: c.tier!, q: 'std' });
    }
    events.push(...ev.filter((e) => e.type !== 'crateBlocked'));
  } else if (!s.blueprints.includes(r.name.replace(/ paint$/, ''))) s.blueprints.push(r.name.replace(/ paint$/, ''));
  s.orders = { done: (s.orders?.done ?? 0) + 1 };
  events.push({ type: 'order', id: o.id, used: want, reward: r.name });
  return events;
}
