// Rev Up — 1.16 Night Shift: Workshop Orders (data). An order takes spare parts of one family at one tier and gives
// back one part a tier higher in another family (for the car you drive) or a Workshop paint. Rules: src/core/orders.ts.
import type { Family } from './tables';

/** Parts an order takes (all one family, one tier). Three parts of tier t hold 1.5× the merge value of one part of
 *  tier t+1, so an order never makes value from nothing: it trades a little value for a family you can use. */
export const ORDER_NEED = 3;
/** Orders open once your car runs T3 parts (the Corsa Rojo on). */
export const ORDERS_MIN_CAP = 3;
/** Orders ask for parts this many tiers under your car's cap (or lower, when that is where your spares are). */
export const ORDER_TIER_GAP = 2;

/** Paints made only in the Workshop (one per filled order that picks paint, in this order); any car can wear them. */
export const WORKSHOP_FINISHES = [
  { name: 'Shop Primer', paint: '#8a8f94' },
  { name: 'Copper Leaf', paint: '#b5713c' },
  { name: 'Machinist Blue', paint: '#2f5d8c' },
  { name: 'Workshop Olive', paint: '#5f6b3a' },
];

/** The family each order's parts become, best first, when your car has nothing to gain (ingredients for later). */
export const ORDER_FAMILIES: Family[] = ['engine', 'tires', 'turbo'];
