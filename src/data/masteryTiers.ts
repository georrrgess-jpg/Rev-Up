// 1.18 Mastery tiers — the shared contract between MASTERY (levels, data, UI, granting) and REWARDFX (drawing the
// rewards on the car, medals, the rank-up ceremony). Both build against these ids; keep them stable.
import type { CarId } from './tables';

/** Five ranks per car. Each tier is a group of steps; finishing a tier's steps ranks the car up and pays its reward. */
export const TIERS = ['bronze', 'silver', 'gold', 'platinum', 'legend'] as const;
export type Tier = typeof TIERS[number];
export const TIER_NAME: Record<Tier, string> = { bronze: 'Bronze', silver: 'Silver', gold: 'Gold', platinum: 'Platinum', legend: 'Legend' };
/** The medal colours (base, light, dark) the UI and the art share. */
export const TIER_METAL: Record<Tier, [string, string, string]> = {
  bronze: ['#b4733f', '#f0b27a', '#5e3517'],
  silver: ['#b9c2cc', '#f4f8fc', '#5d6670'],
  gold: ['#d9a92f', '#ffe7a0', '#7a5410'],
  platinum: ['#cfe3ea', '#ffffff', '#5f7f8c'],
  legend: ['#8b5cff', '#ffd36e', '#2a145e'],
};

/**
 * What each tier hands over, the same pattern for every car (the look of each item is the car's own):
 *  - bronze:   `plate`    a Mastery badge on the car's flank, drawn in the car's highest tier metal (kit slot 'badge', id `m-<car>`)
 *  - silver:   `glow`     the car's signature underglow + callipers (kit 'underglow' / 'caliper', id `m-<car>`)
 *  - gold:     `rims`     an exclusive forged rim design in the car's signature finish (kit 'rimfin' style id `m-<car>`, rim design `m-<car>`)
 *  - platinum: `livery`   the car's signature livery graphic (kit 'decal', id `m-<car>`) + its own nitro flame (kit 'flame', id `m-<car>`)
 *  - legend:   `legend`   the signature paint in a premium Legend material (pearl / colour-shift), light blades on any car
 *                         (kit 'leds', id `m-<car>`), and a showroom aura + "Legend" title
 * New kit slots `badge` and `flame` are added by REWARDFX (src/data/kit.ts KitSlot + drawing); MASTERY grants the items.
 */
export type TierRewardKind = 'plate' | 'glow' | 'rims' | 'livery' | 'legend';
export const TIER_REWARD: Record<Tier, TierRewardKind> = { bronze: 'plate', silver: 'glow', gold: 'rims', platinum: 'livery', legend: 'legend' };
export const masteryItemId = (car: CarId) => `m-${car}`;
