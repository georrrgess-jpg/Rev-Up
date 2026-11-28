// Buy the next car outright. Once you own the Lumen RS (your first hypercar), the next car on the ladder can always be
// bought for cash as an alternative to its normal unlock (Rep, keystone craft, unlock race). One car at a time, in
// ladder order; earned-only cars (the Kestrel 1600 R) are never for sale. Prices sit at roughly 1.5–2× the cash a
// player earns over that car's normal stretch, so buying is a goal to save for, not a shortcut, and it competes with
// Tune-ups and parts for the same cash. Before the Lumen RS the price stays hidden.
import { CarClass, CarId, ENABLED_CARS, carById } from '../data/tables';
import type { GameEvent } from './events';
import type { GameState } from './state';
import { grantCar } from './rivalRuns';

/** Owning this car opens car purchases. */
export const BUY_OPENS_WITH: CarId = 'super';

/** Cash price of each car that can be bought (ladder order). */
export const CAR_PRICE: Partial<Record<CarId, number>> = {
  rally: 30_000, gt: 35_000, ardent: 40_000, proto: 45_000, vireo: 50_000, mako: 60_000, meridian: 65_000, sovereign: 80_000, tempest: 100_000,
};

export const buyOpen = (s: GameState) => s.owned.includes(BUY_OPENS_WITH);

/** The one car you could buy next: the first car on the ladder with a price that you don't own yet. */
export function nextBuyable(s: GameState): CarClass | null {
  return ENABLED_CARS.find((c) => CAR_PRICE[c.id] != null && !c.earnedBy && !s.owned.includes(c.id)) ?? null;
}

export interface BuyView { car: CarClass; open: boolean; price: number | null; short: number; can: boolean; text: string }

/** What the UI shows for a car's purchase. The price is null (hidden) until purchases open. */
export function buyView(s: GameState, car: CarId): BuyView | null {
  const c = carById(car);
  const price = CAR_PRICE[car];
  if (price == null || c.earnedBy || s.owned.includes(car)) return null;
  const open = buyOpen(s);
  const isNext = nextBuyable(s)?.id === car;
  if (!open) return { car: c, open, price: null, short: 0, can: false, text: `Buy: $??? · opens with the ${carById(BUY_OPENS_WITH).model}` };
  const short = Math.max(0, price - s.cash);
  return {
    car: c, open, price, short, can: isNext && short === 0,
    text: !isNext ? `Buy for $${price.toLocaleString('en-US')} after the ${nextBuyable(s)?.model ?? 'previous car'}`
      : short ? `Buy for $${price.toLocaleString('en-US')} · $${short.toLocaleString('en-US')} to go` : `Buy now for $${price.toLocaleString('en-US')}`,
  };
}

/** Buy the next car. Returns an `invalid` event (nothing changes) unless it is the next buyable car and you can pay. */
export function buyCar(s: GameState, car: CarId): GameEvent[] {
  const v = buyView(s, car);
  if (!v || !v.open) return [{ type: 'invalid', reason: 'Not for sale yet' }];
  if (nextBuyable(s)?.id !== car) return [{ type: 'invalid', reason: `Buy the ${nextBuyable(s)?.model ?? 'previous car'} first` }];
  if (v.short > 0) return [{ type: 'invalid', reason: `You need $${v.short.toLocaleString('en-US')} more` }];
  s.cash -= v.price!;
  const events: GameEvent[] = [];
  grantCar(s, car, events);
  return events;
}
