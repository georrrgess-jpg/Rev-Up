import type { CarId, Family, Quality } from '../data/tables';
import type { SigId } from '../data/signature';

export interface SlotRef {
  zone: 'board' | 'tray';
  i: number;
}

/** Resolved gameplay events. Animations and sounds follow these, never the other way round. */
export type GameEvent =
  | { type: 'move'; from: SlotRef; to: SlotRef }
  /** 1.15.1 Auto sort: the board was packed from the top-left, grouped by family, best first. */
  | { type: 'sorted'; moved: number }
  /** A car-unlock stage was paid (once): `reward` is the player-facing text. */
  | { type: 'stage'; car: CarId; key: string; label: string; reward: string }
  | { type: 'fuse'; at: SlotRef; consumed: SlotRef; family: Family; fromTier: number; tier: number; q: Quality; chain: number; skipped: boolean; x?: SigId }
  /** 1.31 A bench part was merged into the matching part fitted to a car; the result (partId) stays fitted. */
  | { type: 'fitMerge'; car: CarId; family: Family; from: SlotRef; fromTier: number; tier: number; q: Quality; skipped: boolean; partId: number; x?: SigId }
  | { type: 'combo'; count: number }
  | { type: 'nitro'; total: number; source: 'combo' | 'mergeAll' }
  | { type: 'nitroFull' }
  | { type: 'cash'; amount: number; reason: string }
  | { type: 'keystone'; family: Family; tier: number }
  | { type: 'place'; at: SlotRef; family: Family; tier: number; source: string; x?: SigId }
  /** 1.21 A crate part arrived as a signature part: `first` the first one ever, `fresh` new to the collection. */
  | { type: 'sigDrop'; x: SigId; tier: number; q: Quality; first: boolean; fresh: boolean }
  | { type: 'crateBlocked' }
  | { type: 'scrap'; at: SlotRef; value: number }
  | { type: 'favorite'; id: number; on: boolean }
  | { type: 'polish'; id: number; family: Family; tier: number; cost: number }
  /** 1.22 Beyond Ten: a car was Uprated one cap step (core/uprate.ts). */
  | { type: 'uprate'; car: CarId; from: number; cap: number; cash: number; scrap: number }
  | { type: 'offline'; amount: number }
  | { type: 'unlock'; car: CarId }
  | { type: 'catchup'; family: Family; tier: number }
  | { type: 'printer' }
  | { type: 'quickDone' }
  | { type: 'invalid'; reason: string }
  | { type: 'mergeAll'; fusions: number; longest: number }
  | { type: 'styleBought'; item: string; car: CarId }
  | { type: 'install'; car: CarId; family: Family; partId: number; from: SlotRef; outgoingId: number | null }
  | { type: 'uninstall'; car: CarId; family: Family; partId: number; to: SlotRef }
  | { type: 'move-fit'; fromCar: CarId; toCar: CarId; family: Family; partId: number; outgoingId: number | null }
  // ---- Job Board (New mechanic; core/jobs.ts)
  | { type: 'job'; id: number; title: string; cash: number; xp: number; streak: number }
  | { type: 'jobNew'; count: number; first: boolean }
  | { type: 'jobDeliver'; id: number; at: SlotRef; family: Family; tier: number }
  | { type: 'jobSkip'; id: number }
  | { type: 'jobStreak'; streak: number }
  | { type: 'garageLevel'; level: number; reward: string }
  // ---- end Job Board
  // ---- Scrap & surplus: Build Sheet donations and Fab bench kits (core/projects.ts, core/fabrication.ts)
  | { type: 'donate'; id: number; car: CarId; family: Family; tier: number; q: Quality; pts: number; stage: number; stageUp: boolean }
  | { type: 'fabricate'; kit: string; cost: number }
  | { type: 'armKit'; kit: string; on: boolean }
  | { type: 'kitsUsed'; kits: string[] }
  // ---- end Scrap & surplus
  // ---- 1.16 Race Weekends (core/weekend.ts) and Workshop Orders (core/orders.ts)
  | { type: 'weekend'; id: string; round: number; points: number; counted: boolean; done: boolean; champion: boolean; reward?: string }
  | { type: 'order'; id: string; used: number[]; reward: string }
  // ---- 1.17 Car Mastery (core/mastery.ts): a step done and its reward paid; `signature`: the car's Signature look is complete
  // 1.18 Mastery Tiers: `tier` the step's rank; `rankUp` when the step completed that rank (its reward is in `reward`)
  | { type: 'mastery'; car: CarId; step: string; title: string; reward: string; signature: boolean; tier?: import('../data/masteryTiers').Tier; rankUp?: import('../data/masteryTiers').Tier };

export const sameRef = (a: SlotRef, b: SlotRef) => a.zone === b.zone && a.i === b.i;
