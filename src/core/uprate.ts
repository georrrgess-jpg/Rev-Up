// Rev Up 1.22 "Beyond Ten" — Uprates: raise a car's part cap one step at a time (cash + scrap, with a Rep gate), up to
// T15. `carCap` is the one place the effective cap comes from: loadout, Overbuilt, fitting, Auto Fit, the crate tier
// odds, signature drops, mastery and every cap chip read it. A stock-class race still uses its own part cap.
import { BASE_MAX_TIER, CarId, carById, roundCash } from '../data/tables';
import { UPRATE_MAX_CAP, UPRATE_MIN_BASE_CAP, UPRATE_OPENS, UPRATE_STEPS, UprateStep, uprateStepTo } from '../data/uprate';
import type { GameEvent } from './events';
import type { GameState } from './state';

/** Uprate steps bought for this car (0 in an older save). */
export const uprateSteps = (s: Pick<GameState, 'uprate'>, car: CarId): number => {
  const n = s.uprate?.[car];
  return typeof n === 'number' && Number.isInteger(n) && n > 0 ? n : 0;
};

/** The car's effective part cap: its factory cap plus its Uprate steps, never above T15. */
export const carCap = (s: Pick<GameState, 'uprate'>, car: CarId): number =>
  Math.min(UPRATE_MAX_CAP, carById(car).cap + uprateSteps(s, car));

/** The highest effective cap among the cars you own. */
export const bestCap = (s: Pick<GameState, 'uprate' | 'owned'>): number =>
  Math.max(0, ...s.owned.map((c) => carCap(s, c)));

/** True once this save has any car above the factory T10 (the Beyond events and T11+ crate odds open). */
export const beyondOpen = (s: Pick<GameState, 'uprate' | 'owned'>) => bestCap(s) > BASE_MAX_TIER;

/** A car of this class can be Uprated at all (factory cap T8 or more). */
export const uprateEligible = (car: CarId) => carById(car).cap >= UPRATE_MIN_BASE_CAP && carById(car).enabled;

/** The garage job is on offer: you own the flagship that starts the chain. */
export const uprateOpen = (s: Pick<GameState, 'owned'>) => s.owned.includes(UPRATE_OPENS);

export interface UprateOffer {
  car: CarId;
  from: number;
  /** The next step, or null at T15. */
  step: UprateStep | null;
  ok: boolean;
  /** Why it cannot be bought now ('' when it can). */
  why: string;
  /** Cash and scrap still missing (0 when covered). */
  shortCash: number;
  shortScrap: number;
  shortRep: number;
}

/** What the next Uprate on this car is, and whether you can buy it now. */
export function uprateOffer(s: GameState, car: CarId): UprateOffer {
  const from = carCap(s, car);
  const base: UprateOffer = { car, from, step: null, ok: false, why: '', shortCash: 0, shortScrap: 0, shortRep: 0 };
  if (!uprateEligible(car)) return { ...base, why: `The ${carById(car).model} can't be Uprated (T${UPRATE_MIN_BASE_CAP} cars and up only)` };
  if (from >= UPRATE_MAX_CAP) return { ...base, why: `Fully Uprated: T${UPRATE_MAX_CAP} is the top` };
  const step = uprateStepTo(from + 1) ?? null;
  if (!step) return { ...base, why: 'No Uprate for this cap' };
  const o: UprateOffer = { ...base, step, shortCash: Math.max(0, step.cash - s.cash), shortScrap: Math.max(0, step.scrap - s.scrap), shortRep: Math.max(0, step.rep - s.rep) };
  if (!s.owned.includes(car)) return { ...o, why: `Own the ${carById(car).model} first` };
  if (!uprateOpen(s)) return { ...o, why: `Uprates open with the ${carById(UPRATE_OPENS).model}` };
  if (o.shortRep) return { ...o, why: `${fmtN(o.shortRep)} more Rep` };
  if (o.shortCash && o.shortScrap) return { ...o, why: `$${fmtN(o.shortCash)} and ${fmtN(o.shortScrap)} scrap more` };
  if (o.shortCash) return { ...o, why: `$${fmtN(o.shortCash)} more` };
  if (o.shortScrap) return { ...o, why: `${fmtN(o.shortScrap)} more scrap` };
  return { ...o, ok: true };
}

const fmtN = (n: number) => Math.round(n).toLocaleString('en-US');

/** Buy the next Uprate step on an owned car: cash and scrap are spent, the cap goes up one tier. */
export function uprateCar(s: GameState, car: CarId): GameEvent[] {
  const o = uprateOffer(s, car);
  if (!o.ok || !o.step) return [{ type: 'invalid', reason: o.why || 'No Uprate available' }];
  const cash = roundCash(o.step.cash);
  s.cash -= cash;
  s.scrap -= o.step.scrap;
  s.stats.spent = (s.stats.spent ?? 0) + cash;
  (s.uprate ??= {})[car] = uprateSteps(s, car) + 1;
  return [{ type: 'uprate', car, from: o.from, cap: o.from + 1, cash, scrap: o.step.scrap }];
}

/** Total cash / scrap from a car's current cap to T15 (the Showroom's "to the top" line). */
export function uprateToTop(s: GameState, car: CarId): { cash: number; scrap: number; steps: number } {
  let cash = 0, scrap = 0, steps = 0;
  for (const u of UPRATE_STEPS) if (u.cap > carCap(s, car)) { cash += u.cash; scrap += u.scrap; steps++; }
  return { cash, scrap, steps };
}

/** Load-time cleaning: whole steps on owned, eligible cars, never past T15. Anything else is dropped (never fatal). */
export function cleanUprate(raw: unknown, owned: unknown): Partial<Record<CarId, number>> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const own = Array.isArray(owned) ? (owned as CarId[]) : [];
  const out: Partial<Record<CarId, number>> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const car = k as CarId;
    if (!own.includes(car) || typeof v !== 'number' || !Number.isInteger(v) || v <= 0) continue;
    let ok = false;
    try { ok = uprateEligible(car); } catch { ok = false; }
    if (!ok) continue;
    out[car] = Math.min(v, UPRATE_MAX_CAP - carById(car).cap);
  }
  return Object.keys(out).length ? out : null;
}

/** The car's class with its effective cap in `cap` (UI text that says "parts up to T…" for a car you own). */
export const carWithCap = (s: Pick<GameState, 'uprate'>, car: CarId) => ({ ...carById(car), cap: carCap(s, car) });
