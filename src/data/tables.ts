// Rev Up — data tables. All tuning knobs live here so rules stay data-driven.
// Values marked "tunable" are referenced by the playthrough test and README.
import { BEYOND_EVENTS, BEYOND_RIVALS } from './beyond'; // 1.22 Beyond Ten: the endgame ladder (type-only imports back)
import { CIRCUIT_EVENTS, CIRCUIT_RIVALS, CIRCUIT_TRACKS } from './circuit';
import { APEX_EVENTS, APEX_PACE, APEX_RIVALS, APEX_TRACKS } from './apex'; // 1.29 Apex: the Apex Frontier (type-only imports back)
import { MORE_EVENTS, MORE_PACE, MORE_RIVALS, MORE_TRACKS } from './moreRaces'; // 1.23 Supercar Six: more races (type-only imports back) // 1.9 Circuit (Racing workstream; data/circuit.ts imports only types from here)
import { REDLINE_EVENTS, REDLINE_RIVALS } from './redline'; // 1.10 Redline Series fields (type-only imports back)
import { RIVAL_SPECIALITY, SPECIALITY_BIAS, WEEKENDS, WEEKEND_EVENTS, WEEKEND_PACE, WEEKEND_RIVALS } from './weekend'; // 1.16 Race Weekends (type-only imports back)

export type Family = 'engine' | 'tires' | 'turbo' | 'transmission' | 'aero';
export type Quality = 'std' | 'polished' | 'mint';
export type CarId =
  | 'junker' | 'beater' | 'hothatch' | 'muscle' | 'tourer' | 'tuner' | 'super' | 'rally' | 'gt' | 'proto'
  // 1.8 supercars (after the Halcyon X): nimble high-revver, punchy twin-turbo, flagship
  | 'vireo' | 'mako' | 'sovereign'
  // 1.9 Circuit supercars: lightweight technical, fast highway, late-game flagship with a signature launch
  | 'ardent' | 'meridian' | 'tempest'
  // 1.10 Redline: the Kestrel 1600 R, an earned variant (finish the Redline Series; never on the Rep ladder)
  | 'kestrelr'
  // 1.16 Night Shift: a featherweight technical racer and a wide turbo coupe for fast routes (content owns the details)
  | 'wisp' | 'monsoon'
  // 1.17 Car Mastery: a lightweight rally hatch (early), a muscular street coupe (mid), a long-tailed supercar (late)
  | 'scamp' | 'vandal' | 'stiletto'
  // 1.23 Supercar Six: a retro wedge, a hybrid twin-turbo, a scissor-door V12, an electric hypercar, a stealth flagship, a track-only aero car
  | 'spectre' | 'raijin' | 'corsair' | 'zephyr' | 'nocturne' | 'vortex'
  // 1.29 Apex: a land-speed streamliner, a stealth jet car, a hydrogen grand tourer, an active-aero hybrid, a retro V16 coupe
  | 'zenith' | 'obsidian' | 'aurora' | 'tachyon' | 'helion'
  // Legacy placeholder id (never enabled; kept so old data still type-checks):
  | 'hyper';

// ---------------- Cash steps ----------------
/** The step a cash amount lands on: $5 up to $100, $10 up to $1,000, $50 above (docs/CONTRACTS.md). */
export const cashStep = (x: number) => (Math.abs(x) <= 100 ? 5 : Math.abs(x) <= 1000 ? 10 : 50);
/** Round a computed price or payout to its step (nearest). Every rule that makes a cash amount goes through this,
 *  so the preview, the payout and the wallet always agree. */
export const roundCash = (x: number) => {
  if (!Number.isFinite(x) || x <= 0) return 0;
  const r = Math.round(x / cashStep(x)) * cashStep(x);
  return Math.round(r / cashStep(r)) * cashStep(r); // re-check across a boundary (e.g. 1,020 → 1,000)
};
/** Round down to a step (away earnings: never pay more than accrued). */
export const floorCash = (x: number) => {
  if (!Number.isFinite(x) || x <= 0) return 0;
  let r = Math.floor(x / cashStep(x)) * cashStep(x);
  if (r % cashStep(r)) r = Math.floor(r / cashStep(r)) * cashStep(r);
  return r;
};
export const onCashStep = (x: number) => x >= 0 && Number.isInteger(x) && x % cashStep(x) === 0;

export interface FamilyDef {
  id: Family;
  name: string;
  plural: string;
  stat: 'top' | 'accel' | 'grip' | 'shift' | 'downforce';
  statLabel: string;
  active: boolean;
  color: string;
}

export const FAMILIES: Record<Family, FamilyDef> = {
  engine: { id: 'engine', name: 'Engine', plural: 'Engines', stat: 'top', statLabel: 'Top speed', active: true, color: '#e8743b' },
  tires: { id: 'tires', name: 'Tires', plural: 'Tires', stat: 'grip', statLabel: 'Grip', active: true, color: '#5fa8d3' },
  turbo: { id: 'turbo', name: 'Turbo', plural: 'Turbos', stat: 'accel', statLabel: 'Acceleration', active: true, color: '#8bc34a' },
  // Expansion families: modelled, not yet in drops.
  transmission: { id: 'transmission', name: 'Transmission', plural: 'Transmissions', stat: 'shift', statLabel: 'Shift', active: false, color: '#b388eb' },
  aero: { id: 'aero', name: 'Aero', plural: 'Aero kits', stat: 'downforce', statLabel: 'Downforce', active: false, color: '#f2c14e' },
};

export const ACTIVE_FAMILIES: Family[] = (Object.keys(FAMILIES) as Family[]).filter((f) => FAMILIES[f].active);

/** Highest tier reachable in this release. T8 opens with the Corvo Rally and Strata GTR, T9 with the Halcyon X,
 *  and T10 with the Sovereign (the flagship, cap T10): two T9s merge into a T10 once you hold them, and the
 *  Sovereign's keystone is a crafted T10 Engine. T10 is never sold (orders stop one tier below the top). */
export const MAX_TIER = 15; // tunable — 1.22 Beyond Ten: T11–T15 run only on Uprated cars (core/uprate.ts)
export const DATA_MAX_TIER = 15;
/** 1.22: the highest tier any car runs before Uprates (the flagships' factory cap). */
export const BASE_MAX_TIER = 10;

/** Stat contribution of a part by tier (index = tier). */
/** 1.22 Beyond Ten: T11 is +50 over T10 (so it beats a Polished T10), then +25 a tier; a full T15 flagship tops out near
 *  330–350 mph. Past T10 a Polished / Mint part adds a flat BEYOND_QUALITY_ADD instead of 15%, so a higher tier always
 *  beats a lower Polished one (core/loadout.contribution). */
export const TIER_STAT = [0, 10, 24, 42, 64, 90, 120, 155, 195, 240, 290, 340, 365, 390, 415, 440];
export const BEYOND_QUALITY_ADD = 20;
/** 1.22: on an Uprated car, an Engine's contribution past `knee` (a Polished T10) adds `slope` of its top speed
 *  (core/loadout.statsFromContrib). */
export const BEYOND_TOP = { knee: 333.5, slope: 0.6 };
/**
 * Parts Progression: a part above a car's cap keeps its primary stat at the cap tier (the next car keeps its payoff),
 * plus an **Overbuilt** bonus per tier above the cap (at most `maxSteps`) on a different axis than its primary stat.
 * Off in stock-class (part-capped) races (they cap parts; Tune-ups still count there). Read by core/overbuilt.ts and core/race.ts.
 *   Engine  +engineLow engine pull per step low in each gear (below the power band; no top speed)
 *   Tires   +tiresLaunch launch traction per step (off the line only; no bend speed)
 *   Turbo   −turboBog of a poor shift's bog per step (it spools back faster; a clean shift gains nothing)
 * Measured (tests/overbuilt.test.ts): a full T8 set on the Ironhorse is 1–3% quicker than T5s; clean shifting on
 * T5s still beats late shifts on T8s, and the Corvo Rally with the same T8s is far quicker still.
 */
export const OVERBUILT = { maxSteps: 3, engineLow: 0.02, tiresLaunch: 0.025, turboBog: 0.1 };
export const QUALITY_BONUS = 1.15; // Polished (and Mint) add 15% to the part's contribution.
export const QUALITY_ODDS = { mint: 0.02, polished: 0.10 }; // remainder (88%) standard

/** Scrap value per tier. Must stay well under crate cost so crate recycling never profits. */
export const SCRAP_VALUE = [0, 1, 3, 7, 15, 32, 64, 128, 256, 512, 1024, 2048, 4096, 8192, 16384, 32768];
export const CRATE_SCRAP_COST = 10; // tunable
export const TARGETED_CRATE_SCRAP_COST = 15; // tunable
export const TARGETED_CRATE_CASH_COST = 70; // tunable — repeatable cash route

export const MERGE_CASH = (tier: number) => roundCash(tier * 2); // reward per fusion: $5 for T2–T3 … $20 for T9 (T1 never results)
export const COMBO_WINDOW_MS = 2000;
export const COMBO_NITRO_EVERY = 3;
export const NITRO_CAP = 3; // tunable — banked charges
/** Every live race includes this many free crew charges on top of the bank (spent first). */
export const CREW_NITRO = 1;

export const MERGE_ALL_UNLOCK_ACTIVE_S = 600; // fallback if the player hasn't raced yet
export const MERGE_ALL_UNLOCK_RACES = 5;
export const MERGE_ALL_NITRO_MIN_CHAIN = 3; // longest chain needed for its single nitro charge

export const BOARD_BASE = { cols: 5, rows: 6 };
export const BOARD_EXPANDED = { cols: 6, rows: 7 };
export const TRAY_SLOTS = 4;

export type UpgradeId = 'grid' | 'printer' | 'crateTier' | 'nitroTank' | 'crew' | 'lockup' | 'storage' | 'workshop';
export interface UpgradeLevel {
  cost: number;
  label: string;
  /** 1.9: this rank goes on sale once you own this car (later ranks are staggered through the campaign). */
  opens?: CarId;
}
export interface UpgradeDef {
  id: UpgradeId;
  name: string;
  /** One line on what it is for, shown above the next level's exact effect. */
  about: string;
  levels: UpgradeLevel[];
  /** Shown in the Workshop once this is true, so the early catalogue stays short. */
  shows?: 'always' | 'quick' | 'cars3' | 'cars4' | 'cars7';
  /** 1.9 Garage paths: the three multi-rank paths shown first in the Shop's Garage tab. */
  path?: 'bench' | 'storage' | 'workshop';
}

export const PRINTER_INTERVAL_S = [20, 16, 13, 10, 8]; // by printer level
/** Crate tier odds by crate-tier level: weights for T1..T3 */
export const CRATE_TIER_ODDS: number[][] = [
  [1, 0, 0],
  [0.75, 0.25, 0],
  [0.5, 0.45, 0.05],
  [0.25, 0.6, 0.15],
  [0.15, 0.5, 0.35], // late: a third T3 parts
];
/** 1.22 Beyond Ten: tiers added to every randomly rolled printer, race and boss crate, by your best effective cap
 *  (index = cap; nothing until a car is Uprated past T10). The T11–T15 climb merges up from these: at cap 15 a printer
 *  crate is a T6–T8. Shop crates never lift (core/board.crateLift). */
export const BEYOND_CRATE_LIFT = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 3, 4, 5];

// ---- 1.9 Garage paths: the Parts Shelf (storage), the bench and the workshop counter
/** Parts Shelf slots by Storage rank (rank 0 is the free starter shelf). */
export const SHELF_SLOTS = [4, 10, 16, 24, 36];
/** Storage rank from which reward parts that find no room on the bench or rack go onto the shelf. */
export const AUTO_SHELF_RANK = 2;
/** Storage rank from which one tap shelves every over-cap part on the bench. */
export const SHELF_SORT_RANK = 3;
/** Bench rank for Merge All by family, and for Merge All banking up to two nitro from long chains. */
export const BATCH_MERGE_RANK = 2;
export const CHAIN_BENCH_RANK = 3;
/** Cash part orders: discount by Workshop rank (rank 4 replaces rank 1's 10% with 20%). */
export const ORDER_DISCOUNT = [0, 0.1, 0.1, 0.1, 0.2];
/** Workshop rank that sells Polished parts (+15%) for this multiple of the order price. */
export const POLISHED_ORDER_RANK = 2;
export const POLISHED_ORDER_MUL = 1.5;
/** Trade-ins: surplus parts count their recycle value × this toward a chosen part (by Workshop rank). Always < 2
 *  (an ordered part costs 2× its recycle value), so trading a part back can never buy itself again. */
export const TRADE_RATE = [1, 1, 1, 1.25, 1.25];
/** Contributing parts to a Garage upgrade: cash credit per scrap of recycle value, at most half the rank's price.
 *  The cheapest cash part (a $40 T1, recycle 1) credits $6, so buying parts to fund upgrades always loses. */
export const CONTRIBUTE_CASH_PER_SCRAP = 6;
export const CONTRIBUTE_MAX_SHARE = 0.5;

export const UPGRADES: UpgradeDef[] = [
  {
    id: 'grid', name: 'Bench', about: 'More room, and better tools for lining up merges.', path: 'bench', levels: [
      { cost: 600, label: 'Board grows from 5×6 to 6×7 (+12 slots)' },
      { cost: 2800, label: 'Batch merge: Merge All one family at a time (Engines, Tires or Turbos only)', opens: 'muscle' },
      { cost: 12000, label: 'Chain bench: Merge All banks up to 2 nitro from long chains (was 1)', opens: 'rally' },
    ],
  },
  {
    id: 'storage', name: 'Parts Storage', about: 'Storage off the merge board for over-cap and surplus parts.', path: 'storage', levels: [
      { cost: 400, label: 'Storage holds 10 parts (was 4)' },
      { cost: 2500, label: 'Storage holds 16, and reward parts that find no room on the board go into Storage instead of waiting', opens: 'muscle' },
      { cost: 9000, label: 'Storage holds 24, and one tap stores every over-cap part on the board', opens: 'super' },
      { cost: 24000, label: 'Storage holds 36 parts', opens: 'vireo' },
    ],
  },
  {
    id: 'workshop', name: 'Workshop counter', about: 'Targeted part orders: cheaper, better quality, better trade-ins.', path: 'workshop', shows: 'cars3', levels: [
      { cost: 1200, label: 'Order desk: cash part orders 10% off', opens: 'hothatch' },
      { cost: 4500, label: 'Quality orders: order any part Polished (+15%) for 1.5× its price', opens: 'tourer' },
      { cost: 14000, label: 'Trade counter: surplus trade-ins count 1.25× toward a chosen part (was 1×)', opens: 'rally' },
      { cost: 30000, label: 'Specialist desk: cash part orders 20% off', opens: 'vireo' },
    ],
  },
  {
    id: 'printer', name: 'Faster printer', about: 'The free crate printer in your garage.', levels: [
      { cost: 250, label: 'Crate every 16 s' },
      { cost: 750, label: 'Crate every 13 s' },
      { cost: 1600, label: 'Crate every 10 s' },
      { cost: 4000, label: 'Crate every 8 s' },
    ],
  },
  {
    id: 'crateTier', name: 'Better crates', about: 'Higher tiers in every crate you get.', levels: [
      { cost: 450, label: '25% chance of T2 parts' },
      { cost: 1200, label: 'Half T2, a few T3 parts' },
      { cost: 2400, label: 'Mostly T2, 15% T3 parts' },
      { cost: 6000, label: 'Half T2, 35% T3 parts' },
    ],
  },
  {
    id: 'crew', name: 'Pit crew', about: 'Your crew races events you have won while you merge (Crew runs).' /* [raceflow 1.17] */, shows: 'quick', levels: [
      { cost: 900, label: 'Crew runs pay 85% of the purse (was 70%)' }, // [raceflow 1.17]
    ],
  },
  {
    id: 'nitroTank', name: 'Nitro tank', about: 'Bank more charges from merge combos.', shows: 'cars3', levels: [
      { cost: 1500, label: 'Bank up to 4 nitro (was 3)' },
      { cost: 4800, label: 'Bank up to 5 nitro' },
    ],
  },
  {
    id: 'lockup', name: 'Lock-up', about: 'Your cars earn while you are away.', shows: 'cars4', levels: [
      { cost: 2500, label: 'Away earnings: a full claim is 32 race purses over 12 h (was 24 over 8 h)' },
    ],
  },
];

// ---------------- Economy (one table: prices, payouts, rates) ----------------
// Prices are set in runs of play: see README "Economy". Cash buys things; Rep marks progress; scrap buys crates.
/** Order a Part: a known family and tier, by tier. Each tier costs a bit more than two of the tier below,
 *  so merging stays the cheaper route and buying is the reliable one. Keystones (a car's top tier) must be crafted. */
export const PART_ORDER_PRICE = [0, 40, 90, 220, 520, 1200, 2800, 6500, 15000, 32000]; // T2 $90: affordable after the first race; T9 sells once the Sovereign is the goal
/** Quick Race cash, as a share of the live purse for that place, by Pit crew level. */
export const QUICK_PAY_SHARE = [0.7, 0.85]; // live stays worth playing: the crew never earns the full purse
/** Each Perfect boost pays this share of the event's win purse (live, at most two). */
export const PERFECT_BONUS_SHARE = 0.1;
/** Hours of away earnings that can build up, by Lock-up level. */
export const OFFLINE_HOURS = [8, 12];
/** Away earnings: one budget for the whole garage (owning more cars never adds to it). A full claim is worth this
 *  many win purses of your best open ordinary race, by Lock-up level, building evenly over OFFLINE_HOURS.
 *  1.17: was 1.5 / 2 purses — an 8 h night paid about half a minute of active play (tests/probe-balance.test.ts,
 *  PROBE_PART=offline). 24 purses is about 11 minutes of winning your best race back to back (purse + Perfect
 *  bonuses, ~30 s a race), nearer 20 minutes of ordinary play: a welcome boost (a Tune-up stage, a part order) that
 *  never replaces the next goal — Rep, the keystone craft and the unlock race still come from racing, and
 *  OFFLINE_BUY_CAP keeps a night well short of buying the next car. */
export const OFFLINE_BUDGET_RACES = [24, 32];
/** 1.17: once cars can be bought, a full away claim never pays more than this share of the next car's price. */
export const OFFLINE_BUY_CAP = 0.3;
/** Workshop scrap orders: a part of the family and tier you pick, for scrap. Twice its recycle value, so
 *  buy → recycle always loses and merging stays the cheaper route (two T(n) make a T(n+1)). */
export const scrapOrderCost = (tier: number) => (SCRAP_VALUE[tier] ?? 0) * 2;
/** Workshop polish: a standard part becomes Polished (+15%, the same bonus as a lucky merge) for scrap.
 *  1.5× its recycle value (rounded up); the polish is lost when the part is merged, recycling pays the same. */
export const polishCost = (tier: number) => Math.ceil((SCRAP_VALUE[tier] ?? 0) * 1.5);
export const nitroCapFor = (tankLevel: number) => NITRO_CAP + tankLevel;
/** Tune-up: up to three stages per car, each +2% top speed, acceleration and grip. The cash route to a competitive
 *  car for players who don't land Perfect boosts; skilled players can save the money. Not used in the Stock Cup. */
export const TUNE_STAGES = 3;
export const TUNE_STEP = 0.02;
export const TUNE_PRICE: Partial<Record<CarId, number>> = { junker: 120, beater: 260, hothatch: 600, muscle: 1300, tourer: 2200, tuner: 2200, super: 3600, rally: 4500, gt: 5500, proto: 7000, vireo: 8000, mako: 9000, sovereign: 11000, ardent: 7000, meridian: 9500, tempest: 12000, kestrelr: 8500, wisp: 4000, monsoon: 6000, scamp: 900, vandal: 1800, stiletto: 10000, spectre: 11500, raijin: 12000, corsair: 13000, zephyr: 13500, nocturne: 15000, vortex: 16000, zenith: 17000, obsidian: 17500, aurora: 18000, tachyon: 18500, helion: 19000 }; // 1.29 Apex: above the Six; 1.17: the three Car Mastery cars priced at their tier; 1.23: the Supercar Six above the flagships
/** Stage 0→1, 1→2, 2→3: ×1, ×1.6, ×2.2 of the car's base, on a cash step (Tapeback $120 / $190 / $260). */
export const tunePrice = (car: CarId, stage: number) => roundCash((TUNE_PRICE[car] ?? 1000) * (1 + stage * 0.6));

/** Paint shop: cosmetic only, never performance. Colours and wheel sets are bought once and fit any car;
 *  premium paint is bought per car; the Tapeback restoration is three staged jobs. `opens`: cars owned. */
export type StyleKind = 'paint' | 'wheel' | 'material' | 'restore' | 'livery';
export interface StyleItem { id: string; kind: StyleKind; name: string; price: number; value: string; opens: number; blurb: string }
export const STYLE_ITEMS: StyleItem[] = [
  { id: 'paint:safety', kind: 'paint', name: 'Safety Yellow', price: 250, value: '#f0b92a', opens: 1, blurb: 'Scrapyard crane yellow.' },
  { id: 'paint:cream', kind: 'paint', name: 'Fresh Cream', price: 250, value: '#ece2c6', opens: 1, blurb: 'A clean old-school cream.' },
  { id: 'paint:green', kind: 'paint', name: 'Racing Green', price: 250, value: '#1f5e3b', opens: 2, blurb: 'Deep green, gold-friendly.' },
  { id: 'paint:signal', kind: 'paint', name: 'Signal Red', price: 250, value: '#c8231f', opens: 2, blurb: 'Brake-light red.' },
  { id: 'paint:midnight', kind: 'paint', name: 'Midnight Blue', price: 250, value: '#1b2b57', opens: 3, blurb: 'Nearly black until the light hits it.' },
  { id: 'paint:gunmetal', kind: 'paint', name: 'Gunmetal', price: 250, value: '#4b535b', opens: 3, blurb: 'Dark grey with a blue cast.' },
  { id: 'wheel:steel', kind: 'wheel', name: 'Steelies', price: 300, value: 'steel', opens: 2, blurb: 'Plain steel wheels with lug holes.' },
  { id: 'wheel:turbine', kind: 'wheel', name: 'Turbine covers', price: 450, value: 'turbine', opens: 2, blurb: 'Period aero wheel covers.' },
  { id: 'wheel:fivespoke', kind: 'wheel', name: 'Five-spoke', price: 900, value: 'fivespoke', opens: 3, blurb: 'Sport alloys with red calipers.' },
  { id: 'wheel:dish', kind: 'wheel', name: 'Deep dish', price: 1400, value: 'dish', opens: 4, blurb: 'Polished lips, muscle-car stance.' },
  { id: 'wheel:wire', kind: 'wheel', name: 'Wire wheels', price: 2400, value: 'wire', opens: 5, blurb: 'Centre-lock wire wheels with gold calipers.' },
  { id: 'material:metallic', kind: 'material', name: 'Metallic', price: 1200, value: 'metallic', opens: 3, blurb: 'Fine flake that sparkles in the light. For this car.' },
  { id: 'material:pearl', kind: 'material', name: 'Pearl', price: 3000, value: 'pearl', opens: 4, blurb: 'Colour shifts toward pink and teal at the ends. For this car.' },
  { id: 'material:candy', kind: 'material', name: 'Candy', price: 6000, value: 'candy', opens: 5, blurb: 'Deep, glowing colour over a bright base. For this car.' },
  { id: 'wheel:gravel', kind: 'wheel', name: 'Gravel wheels', price: 1800, value: 'gravel', opens: 7, blurb: 'Tough white rally wheels with chunky tyres.' },
  { id: 'wheel:race', kind: 'wheel', name: 'Race wheels', price: 3000, value: 'race', opens: 8, blurb: 'Centre-lock forged race wheels and big brakes.' },
  // 1.15 Sound & Style: more rim designs (bought once, fit every car; their finish is a Customize choice)
  { id: 'wheel:multi', kind: 'wheel', name: 'Multi-spoke', price: 800, value: 'multi', opens: 2, blurb: 'Twenty fine spokes out to a thin lip.' },
  { id: 'wheel:mesh', kind: 'wheel', name: 'Cross mesh', price: 1100, value: 'mesh', opens: 3, blurb: 'A classic cross-laced mesh with a polished lip.' },
  { id: 'wheel:split', kind: 'wheel', name: 'Split-spoke', price: 1000, value: 'split', opens: 3, blurb: 'Seven split spokes with a pinstriped lip.' },
  { id: 'wheel:forged', kind: 'wheel', name: 'Forged Y-spoke', price: 1200, value: 'forged', opens: 4, blurb: 'Five forked forged spokes, machined edges.' },
  { id: 'wheel:mono', kind: 'wheel', name: 'Monoblock', price: 1300, value: 'mono', opens: 4, blurb: 'A solid one-piece face with six windows.' },
  { id: 'wheel:deep', kind: 'wheel', name: 'Stepped deep-dish', price: 1500, value: 'deep', opens: 4, blurb: 'A huge stepped lip around eight short spokes.' },
  { id: 'wheel:mag', kind: 'wheel', name: 'Mag six', price: 1400, value: 'mag', opens: 5, blurb: 'Six twin spokes and a single centre nut.' },
  { id: 'wheel:blade', kind: 'wheel', name: 'Blade twelve', price: 1600, value: 'blade', opens: 5, blurb: 'Twelve twisted blades and a wide bright lip.' },
  { id: 'wheel:aero', kind: 'wheel', name: 'Aero turbine', price: 2200, value: 'aero', opens: 6, blurb: 'A smoked disc of curved turbine blades with a lit ring.' },
  { id: 'wheel:fan', kind: 'wheel', name: 'Turbofan', price: 2000, value: 'fan', opens: 6, blurb: 'A turbine disc cut by curved fan slots.' },
  { id: 'wheel:disc', kind: 'wheel', name: 'Aero disc', price: 2500, value: 'disc', opens: 7, blurb: 'A smoked near-flush disc with a lit ring.' },
  { id: 'material:matte', kind: 'material', name: 'Matte', price: 1500, value: 'matte', opens: 4, blurb: 'A flat, satin finish with no shine at all. For this car.' },
  { id: 'material:flip', kind: 'material', name: 'Colour flip', price: 7000, value: 'flip', opens: 7, blurb: 'Shifts hue as the light moves over it. For this car.' },
  { id: 'material:chrome', kind: 'material', name: 'Chrome', price: 8000, value: 'chrome', opens: 8, blurb: 'A mirror finish over the paint colour. For this car.' },
  // Liveries: graphics over the paint, bought (or earned) once and fit every car.
  { id: 'livery:stripes', kind: 'livery', name: 'Twin stripes', price: 400, value: 'stripes', opens: 2, blurb: 'Two bold stripes nose to tail.' },
  { id: 'livery:sweep', kind: 'livery', name: 'Side sweep', price: 400, value: 'sweep', opens: 2, blurb: 'One tapered stripe that kicks up over the rear wheel.' },
  { id: 'livery:number', kind: 'livery', name: 'Race number', price: 600, value: 'number', opens: 3, blurb: 'A door roundel with your number and a sun strip.' },
  { id: 'livery:checker', kind: 'livery', name: 'Checker fade', price: 900, value: 'checker', opens: 4, blurb: 'A chequered flag that fades along the flank.' },
  { id: 'livery:twotone', kind: 'livery', name: 'Two-tone', price: 900, value: 'twotone', opens: 4, blurb: 'A contrasting lower body under a fine pinstripe.' },
  { id: 'livery:flames', kind: 'livery', name: 'Flames', price: 1500, value: 'flames', opens: 5, blurb: 'Hot-rod flames licking back from the front wheel.' },
  { id: 'livery:neon', kind: 'livery', name: 'Neon line', price: 2500, value: 'neon', opens: 6, blurb: 'Glowing lines along the shoulder and sill. Earned by winning a Downtown Nights event.' },
  { id: 'livery:rally', kind: 'livery', name: 'Rally slash', price: 2000, value: 'rally', opens: 7, blurb: 'Diagonal slashes and a door number panel. Earned by a podium in the Corvo Rally.' },
  { id: 'restore:1', kind: 'restore', name: 'Rust repair', price: 1500, value: '1', opens: 2, blurb: 'Cut out the rust, lose the duct tape.' },
  { id: 'restore:2', kind: 'restore', name: 'Body and paint', price: 3000, value: '2', opens: 3, blurb: 'Straighten the dents; one colour door to door.' },
  { id: 'restore:3', kind: 'restore', name: 'Brightwork', price: 4500, value: '3', opens: 4, blurb: 'Chrome bumpers, a waist strip, matching headlamps.' },
];
export const styleItem = (id: string) => STYLE_ITEMS.find((i) => i.id === id);

export interface CarClass {
  id: CarId;
  name: string;
  model: string;
  district: DistrictId;
  cap: number;
  base: { top: number; accel: number; grip: number };
  /** Rep + a crafted keystone, and optionally a won event (e.g. a rival series final). */
  unlock: null | { rep: number; family: Family; tier: number; event?: string; stars?: number;
    /** 1.9: the car you must own before chasing this one (default: the car before it in CARS). Two cars with the
     *  same `after` are a branch: both can be chased at once (the Ardent beside the Halcyon, the Meridian beside the
     *  Sovereign). */
    after?: CarId };
  /** Perfect boosts on this car hit harder than the usual 1.5× (the Lumen RS's Surge). */
  perfectMul?: number;
  enabled: boolean;
  paint: string;
  trim: string;
  blurb: string;
  offlineRate: number; // legacy (1.4–1.5 per-car away rate); away earnings now use one garage budget (OFFLINE_BUDGET_RACES)
  rev: { base: number; peak: number }; // reveal sound
  /** One line on how it drives, shown in the Showroom. */
  handling?: string;
  /** 1.10: earned by a challenge chain instead of the Rep ladder (`unlock` is null): the chain's id. 1.16: 'weekend' — a
   *  side car off the main ladder whose unlock race is a Race Weekend (it keeps a normal Rep + keystone `unlock`). */
  earnedBy?: 'redline' | 'weekend';
  /** 1.10: the roster car this one is a variant of (Showroom: "an R version of the Kestrel 1600"). */
  variantOf?: CarId;
  /** 1.17: a side car off the main ladder (opens beside a main-line car through `unlock.after`): chaseable as a goal,
   *  but never the recommended next car while a main-line car is left to chase. */
  side?: true;
}

export type DistrictId = 'scrapyard' | 'suburbs' | 'meets' | 'trials' | 'downtown' | 'coastal' | 'riviera' | 'neon' | 'desert' | 'summit' | 'beyond' | 'apex';

export const DISTRICTS: Record<DistrictId, { name: string; enabled: boolean }> = {
  scrapyard: { name: 'Scrapyard', enabled: true },
  suburbs: { name: 'Suburbs', enabled: true },
  downtown: { name: 'Downtown Nights', enabled: true },
  coastal: { name: 'Coastal Highway', enabled: true },
  meets: { name: 'Class meets', enabled: true },
  trials: { name: 'Time attack', enabled: true },
  riviera: { name: 'Azure Riviera', enabled: true },
  neon: { name: 'Neon Skyline', enabled: true }, // 1.23: the Supercar Six chapter (data/moreRaces.ts)
  desert: { name: 'Desert Proving Ground', enabled: true },
  summit: { name: 'The Summit', enabled: true },
  beyond: { name: 'Beyond Ten', enabled: true }, // 1.22: the Uprated-car endgame (data/beyond.ts)
  apex: { name: 'Apex Frontier', enabled: true }, // 1.29 Apex: the late-game frontier courses (data/apex.ts)
};

export const CARS: CarClass[] = [
  {
    id: 'junker', name: 'Junker', model: 'Tapeback 1.1', district: 'scrapyard', cap: 2,
    base: { top: 29, accel: 3.6, grip: 0.68 }, unlock: null, enabled: true,
    paint: '#9a8f7a', trim: '#5b5346', blurb: 'A taped-up scrapyard hatchback. One door is a different color. It runs.',
    offlineRate: 1, rev: { base: 55, peak: 140 },
  },
  {
    id: 'beater', name: 'Beater', model: 'Corsa Rojo', district: 'scrapyard', cap: 3,
    base: { top: 32, accel: 4.2, grip: 0.75 }, unlock: { rep: 70, family: 'tires', tier: 3 }, enabled: true,
    paint: '#b5452f', trim: '#3c2a24', blurb: 'A compact sedan with honest bones and a sunburnt roof.',
    offlineRate: 2, rev: { base: 65, peak: 180 },
  },
  {
    id: 'hothatch', name: 'Hot hatch', model: 'Vexa GTi', district: 'suburbs', cap: 4,
    base: { top: 36, accel: 5.0, grip: 0.84 }, unlock: { rep: 520, family: 'turbo', tier: 4 }, enabled: true,
    paint: '#e9e4d8', trim: '#d7262e', blurb: 'Short, sharp, and loud. A red pinstripe and a roof spoiler that means it.',
    offlineRate: 3, rev: { base: 80, peak: 260 },
  },
  {
    id: 'muscle', name: 'Muscle', model: 'Ironhorse 455', district: 'suburbs', cap: 5,
    base: { top: 41, accel: 5.6, grip: 0.88 }, unlock: { rep: 1500, family: 'engine', tier: 5 }, enabled: true,
    paint: '#1f3a5f', trim: '#f2b33d', blurb: 'A restored long-hood coupe with twin stripes and a V8 you can feel in your chest.',
    offlineRate: 4, rev: { base: 45, peak: 160 },
  },
  {
    id: 'tourer', name: 'Grand tourer', model: 'Altamar GT', district: 'coastal', cap: 6,
    base: { top: 46, accel: 5.7, grip: 0.97 }, unlock: { rep: 2300, family: 'engine', tier: 6, event: 'coast-crown' }, enabled: true,
    paint: '#0f6b6b', trim: '#e9d8b4', blurb: 'A long-tailed coastal grand tourer with covered lamps and a cream-leather cabin. Built for the open road.',
    offlineRate: 6, rev: { base: 70, peak: 230 }, handling: 'Fastest on long straights and fast sweepers; heavier off the line.',
  },
  {
    id: 'tuner', name: 'Lightweight', model: 'Kestrel 1600', district: 'downtown', cap: 6,
    base: { top: 40, accel: 7.0, grip: 1.25 }, unlock: { rep: 2700, family: 'tires', tier: 6, stars: 2 }, enabled: true,
    paint: '#efc12c', trim: '#1b1d21', blurb: 'A stripped, high-revving coupe built for the city. Thin glass, no carpet, all corner.',
    offlineRate: 7, rev: { base: 95, peak: 320 }, handling: 'Best off the line and through tight corners; runs out of top end on highways.',
  },
  {
    id: 'super', name: 'Hypercar', model: 'Lumen RS', district: 'downtown', cap: 7,
    base: { top: 50, accel: 6.8, grip: 0.95 }, unlock: { rep: 2800, family: 'turbo', tier: 7, event: 'main-event' }, enabled: true, perfectMul: 1.7,
    paint: '#1a1430', trim: '#b9a6ff', blurb: 'A low, hybrid hypercar with a light-bar face and a violet Surge trail. Won, not bought.',
    offlineRate: 9, rev: { base: 85, peak: 300 }, handling: 'Fastest car on any highway; its Surge makes Perfect boosts 1.7× instead of 1.5×. Heavier in tight corners than the Kestrel.',
  },
  // ---- Endgame: the Desert Proving Ground and the Summit (Rep + a crafted keystone + a won series or event each)
  {
    id: 'rally', name: 'Rally', model: 'Corvo Rally', district: 'desert', cap: 8,
    base: { top: 41, accel: 8.4, grip: 1.25 }, unlock: { rep: 5400, family: 'tires', tier: 8, event: 'canyon-qualifier' }, enabled: true,
    paint: '#1f62c9', trim: '#f5c518', blurb: 'A short, tough AWD rally coupe: roof scoop, a four-lamp light pod, mud flaps. Built to be thrown at gravel.',
    offlineRate: 11, rev: { base: 75, peak: 270 }, handling: 'All-wheel drive: the hardest launches and the best grip on loose, tight bends. Quick to its top speed, then it tops out (~150 mph).',
  },
  {
    id: 'gt', name: 'Endurance GT', model: 'Strata GTR', district: 'summit', cap: 8,
    base: { top: 50, accel: 6.6, grip: 1.45 }, unlock: { rep: 8400, family: 'engine', tier: 8, event: 'rally-final' }, enabled: true,
    paint: '#d5dade', trim: '#d6202a', blurb: 'A wide endurance racer with a splitter, a swan-neck wing and race numbers. Built to run flat out for hours.',
    offlineRate: 13, rev: { base: 70, peak: 260 }, handling: 'Aero grip: the fastest car through fast sweepers, strong at speed (~200 mph on a long straight, fully built). Softer off the line than the Corvo.',
  },
  // ---- 1.9 Circuit: the Ardent Spyder is a branch beside the Halcyon X (both open with the Strata GTR)
  {
    id: 'ardent', name: 'Track car', model: 'Ardent Spyder', district: 'summit', cap: 8,
    base: { top: 47, accel: 7.6, grip: 1.66 }, unlock: { rep: 10500, family: 'turbo', tier: 8, event: 'glacier-pass', after: 'gt' }, enabled: true,
    paint: '#f26a1b', trim: '#20242b', blurb: 'A featherweight open-top track car: carbon tub, roll hoops, no roof, no carpet. Every corner is a chance.',
    offlineRate: 14, rev: { base: 100, peak: 360 }, handling: 'The lightest car in the game: unbeatable through tight, technical bends; gives up top speed on long straights.',
  },
  {
    id: 'proto', name: 'Prototype', model: 'Halcyon X', district: 'summit', cap: 9,
    base: { top: 54, accel: 7.4, grip: 1.36 }, unlock: { rep: 13500, family: 'turbo', tier: 9, event: 'summit-1000', after: 'gt' }, enabled: true,
    paint: '#1d4e6b', trim: '#36f0d0', blurb: 'A closed-cockpit prototype with a shark fin and a light blade. The fastest thing in the game, and the hardest to drive well.',
    offlineRate: 16, rev: { base: 90, peak: 340 }, handling: 'The highest top speed (~225 mph on a long straight, fully built) and strong everywhere, with the narrowest shift light in the game: missed shifts cost it the most.',
  },
  // ---- Azure Riviera (after the Summit Gala): three supercars, each won on the course that suits the one before
  // it. Rep + a crafted keystone + a won event, like the rest. The Vireo is the Summit Gala's prize; the Mako is won
  // in the Vireo on the Corniche Hairpins; the Sovereign in the Mako on the Port Sprint, then the Grand Riviera.
  {
    id: 'vireo', name: 'Supercar', model: 'Vireo 9R', district: 'riviera', cap: 9,
    base: { top: 50, accel: 7.0, grip: 1.72 }, unlock: { rep: 15000, family: 'tires', tier: 9, event: 'summit-gala' }, enabled: true,
    paint: '#e23c2e', trim: '#f4f1ea', blurb: 'A short, light mid-engine coupe with a screaming V10 and a glass engine cover. It wants the limiter.',
    offlineRate: 16, rev: { base: 110, peak: 380 }, handling: 'Nimble and high-revving: the quickest change of direction in the game; wins the tight, technical courses. Short of the Halcyon on a long straight.',
  },
  {
    id: 'mako', name: 'Supercar', model: 'Mako TT', district: 'riviera', cap: 9,
    base: { top: 51, accel: 8.6, grip: 1.24 }, unlock: { rep: 18000, family: 'engine', tier: 9, event: 'corniche' }, enabled: true,
    paint: '#1c2a24', trim: '#c7f23a', blurb: 'A wide, angry twin-turbo coupe with side gills and quad exits. All shove, all the time.',
    offlineRate: 17, rev: { base: 70, peak: 280 }, handling: 'Twin-turbo punch: the hardest launch and pull out of slow corners and short straights; heavier through long sweepers.',
  },
  // ---- 1.9 Circuit: the Meridian LT is a branch beside the Sovereign (both open with the Mako TT)
  {
    id: 'meridian', name: 'Highway supercar', model: 'Meridian LT', district: 'riviera', cap: 9,
    base: { top: 57, accel: 7.2, grip: 1.28 }, unlock: { rep: 20000, family: 'engine', tier: 9, event: 'port-sprint', after: 'mako' }, enabled: true,
    paint: '#2f6fe0', trim: '#e8edf3', blurb: 'A long-tail highway supercar with a glass canopy and a light bar the width of the car. Built for the longest straight you can find.',
    offlineRate: 17, rev: { base: 75, peak: 300 }, handling: 'The fastest car of its tier on long, open roads; calm and stable at speed, slower to change direction.',
  },
  {
    id: 'sovereign', name: 'Flagship', model: 'Sovereign', district: 'riviera', cap: 10,
    base: { top: 58, accel: 8.4, grip: 1.36 }, unlock: { rep: 22500, family: 'engine', tier: 10, event: 'port-sprint', after: 'mako' }, enabled: true,
    paint: '#f1ece2', trim: '#c9a24a', blurb: 'The flagship: a long, low V12 hybrid with a blade of light front and rear. The car the whole garage builds toward.',
    offlineRate: 18, rev: { base: 80, peak: 320 }, handling: 'The only car that runs T10 parts: the fastest in the game and calm at any speed; its long wheelbase gives up a little in the tightest hairpins.',
  },
  // ---- 1.9 Circuit: the Tempest E4, the last car (after the Sovereign beats Caroline Stern)
  {
    id: 'tempest', name: 'Electric flagship', model: 'Tempest E4', district: 'riviera', cap: 10,
    base: { top: 59, accel: 9.0, grip: 1.42 }, unlock: { rep: 27000, family: 'turbo', tier: 10, event: 'grand-riviera', after: 'sovereign' }, enabled: true,
    paint: '#101418', trim: '#5ef2ff', blurb: 'A four-motor electric flagship with a light-blade face and a launch that pins you to the seat. The last word in the garage.',
    offlineRate: 19, rev: { base: 120, peak: 420 }, handling: 'The hardest launch in the game and a silent, endless pull; heavy, so it needs grip parts for tight bends.',
  },
  // ---- 1.10 Redline: the Kestrel 1600 R. Not on the Rep ladder: finishing the five-step Redline Series (data/rivalRuns.ts)
  // hands it over. A stripped, caged, winged Kestrel on a T9 cap: the most grip and the sharpest launch of any car,
  // the lowest top speed of the late cars. Its build role: hairpins, street circuits and capped (stock-class) races,
  // where its base car beats everything; on a long straight a Halcyon or a Meridian walks away from it.
  {
    id: 'kestrelr', name: 'Lightweight R', model: 'Kestrel 1600 R', district: 'summit', cap: 9,
    base: { top: 45, accel: 7.8, grip: 1.84 }, unlock: null, earnedBy: 'redline', variantOf: 'tuner', enabled: true,
    paint: '#f2efe6', trim: '#e0202e', blurb: 'The Kestrel, rebuilt for the Redline Series: seam-welded shell, a cage, a carbon bonnet, a swan wing and a 10,500 rpm four. Earned, never sold.',
    offlineRate: 15, rev: { base: 105, peak: 390 },
    handling: 'The most grip of any T9 car and a razor launch; the lowest top speed of the late cars. Wins hairpins, street circuits and stock-class races; loses long straights.',
  },
  // ---- 1.16 Night Shift: two side cars, each earned through a Race Weekend (data/weekend.ts)
  // The Wisp S: a side car beside the Corvo Rally (opens with the Lumen RS). Earned by winning the Night Shift Weekend
  // (with 4,200 Rep and a crafted T7 Tires). Measured at T7, clean shifts and Perfect boosts (tests/new-cars.test.ts):
  // ~2 s quicker than a T7 Lumen RS or a T6 Kestrel on every tight course; slower than the Lumen on the Harbor Bridge
  // and the Causeway. It gives the long Lumen stretch a second car to chase and a reason to race the corner events.
  {
    id: 'wisp', name: 'Featherweight', model: 'Wisp S', district: 'downtown', cap: 7,
    base: { top: 39, accel: 6.2, grip: 1.5 }, unlock: { rep: 4200, family: 'tires', tier: 7, event: 'wk-night', after: 'super' }, earnedBy: 'weekend', enabled: true,
    paint: '#e8e4d8', trim: '#1f8a5b', blurb: 'A tiny open-wheel-arched featherweight: a bubble canopy, a short tail and almost nothing to slow it down in a bend.',
    offlineRate: 12, rev: { base: 120, peak: 400 }, handling: 'A featherweight: far quicker than a Lumen RS or a Kestrel through tight corners; the lowest top speed of its tier (~130 mph), so long straights are not its place.',
  },
  // The Monsoon GT-T: a side car beside the Strata GTR (opens with the Corvo Rally). Earned by winning the Desert Weekend
  // (with 7,200 Rep and a crafted T8 Turbo). At T8 it is the fastest car of its tier on the Harbor Bridge and the Causeway
  // (beats the Corvo, the Strata and the Ardent) and the slowest of them through hairpins.
  {
    id: 'monsoon', name: 'Turbo coupe', model: 'Monsoon GT-T', district: 'desert', cap: 8,
    base: { top: 50, accel: 7.0, grip: 1.12 }, unlock: { rep: 7200, family: 'turbo', tier: 8, event: 'wk-desert', after: 'rally' }, earnedBy: 'weekend', enabled: true,
    paint: '#2a3b5c', trim: '#f2b134', blurb: 'A wide, long-hooded turbo coupe with box flares, a big intercooler grin and a fat single exit.',
    offlineRate: 14, rev: { base: 75, peak: 300 }, handling: 'A wide turbo coupe: huge pull from mid-revs and the fastest car of its tier down a long straight (the Harbor Bridge, the Causeway); heavy and slow through hairpins.',
  },
  // ---- 1.17 Car Mastery: three new side cars, one in each stage of the game. Each is off the main ladder (its `after`
  // opens it beside a main-line car, so the next main car never waits on it) and has a Rep + keystone + unlock-race
  // requirement the bot meets on its own (tests/new-cars-mastery.test.ts). Measured with the race sim, full builds:
  //   Scamp R (T4, beside the Ironhorse): 0-60 2.4 s (Vexa 3.3) on six short gears, ~1.4 s quicker than the Vexa
  //     through the Cliffside Esses, slower on the Maple Highway (~100 mph flat out); a beat-late shift costs it the most.
  //   Vandal SS (T6, beside the Altamar): 0-60 1.3 s, the hardest launch of its tier (Kestrel 1.5, Altamar 2.2) and the
  //     quickest of them across the Harbor Bridge; the slowest of them through the Cliffside Esses and the Neon Mile.
  //   Stiletto LT (T9, beside the Sovereign): the quickest T9 car over the Lagoon Causeway when shifted clean (beats the
  //     Meridian LT); a beat late and the Meridian beats it; slower than the Vireo and the Mako in the hairpins.
  {
    id: 'scamp', name: 'Rally hatch', model: 'Scamp R', district: 'suburbs', cap: 4,
    base: { top: 33, accel: 5.4, grip: 1.12 }, unlock: { rep: 1000, family: 'tires', tier: 4, event: 'hatch-trial', after: 'hothatch' }, side: true, enabled: true,
    paint: '#f2f0e6', trim: '#d6402b', blurb: 'A tiny, stubby rally hatch on mud flaps and spotlights: short gears, a light tail and a buzzing four that begs for quick shifts.',
    offlineRate: 4, rev: { base: 120, peak: 380 }, handling: 'Six short gears and a light tail: darts through bends and loves quick, clean shifts. Runs out of top end on highways.',
  },
  {
    id: 'vandal', name: 'Street coupe', model: 'Vandal SS', district: 'downtown', cap: 6,
    base: { top: 43, accel: 5.0, grip: 0.82 }, unlock: { rep: 2000, family: 'turbo', tier: 6, event: 'stoplight-drag', after: 'muscle' }, side: true, enabled: true,
    paint: '#1d1d22', trim: '#e8b23a', blurb: 'A broad-shouldered street coupe with a shaker scoop and fat rear tyres. It squats, it shoves, it leaves a cloud.',
    offlineRate: 7, rev: { base: 65, peak: 260 }, handling: 'The hardest launch of its tier, on four long gears. Heavy and slow through tight bends.',
  },
  {
    id: 'stiletto', name: 'Long-tail supercar', model: 'Stiletto LT', district: 'riviera', cap: 9,
    base: { top: 56, accel: 7.0, grip: 1.3 }, unlock: { rep: 24000, family: 'engine', tier: 9, event: 'boulevard-run', after: 'meridian' }, side: true, enabled: true,
    paint: '#e7e9ee', trim: '#7a3cf0', blurb: 'A low, needle-nosed long-tail supercar with a narrow canopy and a tail that runs on forever. Built for precision at speed.',
    offlineRate: 17, rev: { base: 100, peak: 360 }, handling: 'Five tall, close gears: shifted clean, the fastest T9 car on a long road. Late shifts cost it dearly.',
  },
  // ---- 1.23 Supercar Six (the Neon Skyline): six late supercars after the Tempest, each a side car off the main ladder (its `after` chains
  // it to the one before, so the Tempest stays the last main-line car) won in its own event (data/moreRaces.ts
  // sx-<id>) with Rep and a crafted keystone at its cap. Each is the best car in the game somewhere and loses most
  // other courses. Measured with the race sim (clean shifts, Perfect boosts) at factory builds and Uprated to T15 against
  // every late car (tests/supercar-six.test.ts):
  //   Spectre 88 (T9): turbo lag (almost no pull below the boost), then a long surge: the fastest T9 car down a drag strip
  //     (the Harbor Bridge, the Mesa trap); Uprated, the fastest of all there. A short shift falls off the boost.
  //   Raijin RZ (T9): hybrid all-wheel drive: the hardest launch of the T9 cars (the Harbor Launch, the Port Sprint, the
  //     Airfield Drag); Uprated, the fastest car of all off the line. Runs out of top end on a long straight.
  //   Corsair SV12 (T10): a screaming V12 on seven close gears: the fastest on fast, flowing roads (the Grand Riviera;
  //     Uprated, the Summit Circuit and the Skyline Run too). Peaky: short-shift it and it bogs.
  //   Zephyr E-One (T10): instant torque and a two-speed box: on its factory build the quickest off the line and out of slow
  //     corners (the launches, the Docklands, the Dune Wash); its pull fades near the top, so it loses the long roads.
  //   Nocturne GT (T10): quad-turbo W16 on seven tall gears: the highest top speed in the game (the Causeway, the Neon
  //     Overpass); heavy on low grip, so it is among the slowest of the late cars in hairpins.
  //   Vortex RS (T10): the most grip and downforce of the late cars on six short gears: unbeatable through tight bends
  //     (the Corniche, the Esplanade, Glacier Pass, the Red Canyon, the Cliffside Esses, the Neon Mile); the lowest top speed.
  {
    id: 'spectre', name: 'Wedge supercar', model: 'Spectre 88', district: 'neon', cap: 9,
    base: { top: 50.5, accel: 6.1, grip: 1.13 }, unlock: { rep: 28000, family: 'engine', tier: 9, event: 'sx-spectre', after: 'tempest' }, side: true, enabled: true,
    paint: '#d2232a', trim: '#141414', blurb: 'A 1980s mid-engine wedge: pop-up lamps, slatted side strakes, rear louvres and a wing on stilts. Loud, square and proud of it.',
    offlineRate: 18, rev: { base: 60, peak: 260 }, handling: 'Twin-turbo V8 with real lag: nothing below the boost, then a huge surge. Shifted in the boost, the fastest T9 car down a drag strip; a short shift drops it.',
  },
  {
    id: 'raijin', name: 'Hybrid coupe', model: 'Raijin RZ', district: 'neon', cap: 9,
    base: { top: 49, accel: 6.3, grip: 1.16 }, unlock: { rep: 31000, family: 'turbo', tier: 9, event: 'sx-raijin', after: 'spectre' }, side: true, enabled: true,
    paint: '#f3f4f6', trim: '#e0202e', blurb: 'A sharp, angular hybrid coupe from the far east of the map: ducktail, canards, white paint and a red lightning strike down each flank.',
    offlineRate: 18, rev: { base: 85, peak: 330 }, handling: 'Hybrid all-wheel drive: the hardest launch of its tier, and Uprated the hardest in the game. Runs out of top end on long straights.',
  },
  {
    id: 'corsair', name: 'V12 supercar', model: 'Corsair SV12', district: 'neon', cap: 10,
    base: { top: 56.25, accel: 9, grip: 1.57 }, unlock: { rep: 35000, family: 'engine', tier: 10, event: 'sx-corsair', after: 'raijin' }, side: true, enabled: true,
    paint: '#7ed321', trim: '#111214', blurb: 'A scissor-door V12 wedge with hexagonal intakes, Y-shaped lamps and a glass engine cover. Acid green over black, all drama.',
    offlineRate: 19, rev: { base: 110, peak: 400 }, handling: 'A screaming V12 on seven close gears: the fastest car on fast, flowing roads. Peaky: short-shift it and it bogs.',
  },
  {
    id: 'zephyr', name: 'Electric hypercar', model: 'Zephyr E-One', district: 'neon', cap: 10,
    base: { top: 62, accel: 12.8, grip: 1.61 }, unlock: { rep: 40000, family: 'turbo', tier: 10, event: 'sx-zephyr', after: 'corsair' }, side: true, enabled: true,
    paint: '#eef6fb', trim: '#16c8e0', blurb: 'An electric hypercar under a teardrop canopy, with a light bar the full width of the car. Ice white and cyan, and almost silent.',
    offlineRate: 19, rev: { base: 130, peak: 440 }, handling: 'Instant torque and a two-speed box: the quickest car off the line and out of slow corners. One shift a race, and it fades at the very top.',
  },
  {
    id: 'nocturne', name: 'Hyper-GT', model: 'Nocturne GT', district: 'neon', cap: 10,
    base: { top: 70, accel: 11.5, grip: 1.23 }, unlock: { rep: 46000, family: 'engine', tier: 10, event: 'sx-nocturne', after: 'zephyr' }, side: true, enabled: true,
    paint: '#101115', trim: '#c9a24a', blurb: 'A stealth front-engined hyper-GT: a bonnet that goes on forever, a long fastback, black paint and fine gold lines.',
    offlineRate: 20, rev: { base: 55, peak: 240 }, handling: 'Quad-turbo W16 on seven tall gears: the highest top speed in the game. Heavy: one of the slowest late cars in hairpins.',
  },
  {
    id: 'vortex', name: 'Track hypercar', model: 'Vortex RS', district: 'neon', cap: 10,
    base: { top: 56.75, accel: 7.6, grip: 1.82 }, unlock: { rep: 54000, family: 'tires', tier: 10, event: 'sx-vortex', after: 'nocturne' }, side: true, enabled: true,
    paint: '#ff6a13', trim: '#1a1b1e', blurb: 'A track-only aero hypercar: a giant swan-neck wing, a shark fin, open arches and bare carbon. Not road legal, not sorry.',
    offlineRate: 20, rev: { base: 120, peak: 420 }, handling: 'The most grip and downforce of any late car, on six short gears: unbeatable through tight bends. The lowest top speed of its tier.',
  },
  // ---- 1.29 Apex: five tier-10 side cars after the Vortex RS, a chain (each `after` the one before) won in its own Apex
  // race (data/apex.ts ax-<id>) with Rep and a crafted T10 keystone. Each has its own drive and is the best car somewhere;
  // none of them owns everything (tests/apex-cars.test.ts measures them against every late car, at T10 and Uprated to T15).
  //   Zenith LS-1: a land-speed streamliner: the highest top speed in the game, but long and slow to build it and the least
  //     grip of the late cars. It needs room: the longest straights are its, any bend is not.
  //   Obsidian F-7: a stealth jet car with an afterburner: the strongest Perfect boost in the game. A missed boost is a race lost.
  //   Aurora H2: a hydrogen fuel-cell grand tourer: smooth, full torque and a wide, forgiving band, calm through fast sweepers.
  //   Tachyon AX-1: an active-aero hybrid on a carbon lattice: grip in the bends, the flaps flat on the straights.
  //   Helion Sixteen: a retro-futurist V16 coupe: the hardest roll-on of any combustion car, heavy in the tight stuff.
  {
    id: 'zenith', name: 'Streamliner', model: 'Zenith LS-1', district: 'apex', cap: 10,
    base: { top: 72.5, accel: 10.8, grip: 1.07 }, unlock: { rep: 60000, family: 'engine', tier: 10, event: 'ax-zenith', after: 'vortex' }, side: true, enabled: true,
    paint: '#dfe3e7', trim: '#2349ff', blurb: 'A salt-flat streamliner: a needle nose, a bubble canopy set far back, spatted rear wheels and twin tail fins. Polished aluminium and cobalt.',
    offlineRate: 21, rev: { base: 60, peak: 250 }, handling: 'Built for one thing: the highest top speed in the game, on six gears with a towering sixth. Long and slow to build speed, and the least grip of the late cars; it needs a long road.',
  },
  {
    id: 'obsidian', name: 'Stealth hypercar', model: 'Obsidian F-7', district: 'apex', cap: 10,
    base: { top: 56.5, accel: 11.1, grip: 1.58 }, unlock: { rep: 66000, family: 'turbo', tier: 10, event: 'ax-obsidian', after: 'zenith' }, perfectMul: 1.8, side: true, enabled: true,
    paint: '#1a1c21', trim: '#ff4d2e', blurb: 'A faceted, jet-inspired stealth hypercar: flat black panels, fighter intakes, canted twin fins and a glowing afterburner ring.',
    offlineRate: 21, rev: { base: 70, peak: 300 }, handling: 'An afterburner: a Perfect boost hits harder than on any other car. Land them and it flies; miss one and it is an ordinary car.',
  },
  {
    id: 'aurora', name: 'Hydrogen GT', model: 'Aurora H2', district: 'apex', cap: 10,
    base: { top: 63.5, accel: 9, grip: 1.63 }, unlock: { rep: 73000, family: 'tires', tier: 10, event: 'ax-aurora', after: 'obsidian' }, side: true, enabled: true,
    paint: '#f4f1ea', trim: '#3fe0b0', blurb: 'A hydrogen fuel-cell grand tourer under an open-cell glass canopy, with a light ribbon from nose to tail. Pearl white and polar mint.',
    offlineRate: 21, rev: { base: 125, peak: 430 }, handling: 'Fuel-cell motors: full torque, four smooth speeds and a wide, forgiving band. Calm and quick through fast sweepers; no launch weapon.',
  },
  {
    id: 'tachyon', name: 'Active-aero hybrid', model: 'Tachyon AX-1', district: 'apex', cap: 10,
    base: { top: 60, accel: 8.9, grip: 1.74 }, unlock: { rep: 81000, family: 'tires', tier: 10, event: 'ax-tachyon', after: 'aurora' }, side: true, enabled: true,
    paint: '#ffd21a', trim: '#16171a', blurb: 'An active-aero hybrid built round an exposed carbon lattice: moving flaps front and rear, a split tail and a light bar through the lattice.',
    offlineRate: 22, rev: { base: 100, peak: 380 }, handling: 'Active aero: the flaps stand up in the bends and lie flat on the straights, so it carries speed through mid-speed corners and still pulls hard after them.',
  },
  {
    id: 'helion', name: 'V16 grand coupe', model: 'Helion Sixteen', district: 'apex', cap: 10,
    base: { top: 61, accel: 11.6, grip: 1.26 }, unlock: { rep: 90000, family: 'engine', tier: 10, event: 'ax-helion', after: 'tachyon' }, side: true, enabled: true,
    paint: '#24385a', trim: '#e9e4d6', blurb: 'A retro-futurist V16 coupe: a long bonnet with chrome speed lines, teardrop wings, porthole lamps and a boat tail. Midnight blue and ivory.',
    offlineRate: 22, rev: { base: 50, peak: 230 }, handling: 'Sixteen cylinders on five long gears: the hardest roll-on of any combustion car, from any speed. Heavy: the tight bends are not its place.',
  },
  { id: 'hyper', name: 'Hypercar', model: 'One-of-one', district: 'summit', cap: 10, base: { top: 64, accel: 8.5, grip: 1.15 }, unlock: { rep: 99999, family: 'engine', tier: 10 }, enabled: false, paint: '#555', trim: '#999', blurb: 'Legacy placeholder (never enabled).', offlineRate: 10, rev: { base: 60, peak: 200 } },
];

export const ENABLED_CARS = CARS.filter((c) => c.enabled);
/** 1.9 Unlock stages beyond the standard three (halfway Rep, keystone, a top 3 in the unlock race; see
 *  progression.carStages): a win elsewhere that hands over a big ingredient for this car. */
export const STAGE_LINKS: Partial<Record<CarId, { id: string; label: string; win: string; reward: { part?: { family: Family; tier: number }; cash?: number; scrap?: number; tune?: true } }[]>> = {
  // 1.10: the two longest Rep stretches get a milestone in the middle: a race of their own that pays something usable
  muscle: [{ id: 'sprint', label: 'Win the Foundry Sprint (Vexa GTi)', win: 'foundry-sprint', reward: { part: { family: 'engine', tier: 4 } } }],
  rally: [{ id: 'midnight', label: 'Win the Midnight Run (Lumen RS)', win: 'midnight-run', reward: { tune: true } }],
  gt: [{ id: 'revival', label: 'Win the Ironhorse Revival', win: 'ironhorse-revival', reward: { part: { family: 'engine', tier: 7 } } }],
  // the Ardent's and the Meridian's own races (data/circuit.ts) hand over an ingredient for the car beside them
  proto: [{ id: 'esplanade', label: 'Win the Esplanade Grand Prix (Ardent Spyder)', win: 'esplanade-gp', reward: { part: { family: 'turbo', tier: 8 } } }],
  sovereign: [{ id: 'causeway', label: 'Win the Causeway Run (Meridian LT)', win: 'causeway-run', reward: { part: { family: 'engine', tier: 9 } } }],
  tempest: [{ id: 'causeway', label: 'Win the Causeway Run (Meridian LT)', win: 'causeway-run', reward: { part: { family: 'turbo', tier: 9 } } }],
};
/** 1.16 Night Shift: the longest stretches between two car unlocks (measured on the clean bot's playthrough:
 *  3.4–5.6 minutes with nothing paid) get one more Rep milestone at this share of the stretch, paying a visible
 *  cosmetic for every car: a rim set from the shop (its cash price if you already bought it). */
export const STAGE_REP_EXTRA: Partial<Record<CarId, { at: number; style?: string; tune?: true }[]>> = {
  rally: [{ at: 0.8, style: 'wheel:gravel' }],
  gt: [{ at: 0.8, style: 'wheel:race' }],
  proto: [{ at: 0.8, style: 'wheel:disc' }],
  // 1.17 (tests/probe-gaps.test.ts, clean and mixed bots): the longest waits left between two usable rewards were the
  // Mako's stretch right after the Vireo (4.0 min), the Tempest's last Rep (3.3), the Ironhorse's last Rep after the
  // Scamp (3.3) and the Ardent's start (3.8, mixed player): one more milestone in each
  mako: [{ at: 0.18, tune: true }, { at: 0.25, style: 'wheel:aero' }],
  sovereign: [{ at: 0.8, style: 'wheel:wire' }],
  muscle: [{ at: 0.8, style: 'wheel:dish' }],
  ardent: [{ at: 0.25, style: 'wheel:fan' }],
  tempest: [{ at: 0.8, tune: true }],
};
export const SIGNATURE_FINISHES: Partial<Record<CarId, { name: string; paint: string; stripe: string }>> = {
  junker: { name: 'Petrol Blue', paint: '#237481', stripe: '#e6b366' },
  beater: { name: 'Creamline', paint: '#d2b58b', stripe: '#394252' },
  hothatch: { name: 'Apex Violet', paint: '#6247a4', stripe: '#9ee3c9' },
  muscle: { name: 'Midnight Bronze', paint: '#70442d', stripe: '#f3c975' },
  tourer: { name: 'Riviera Pearl', paint: '#e8e2d2', stripe: '#b0862f' },
  tuner: { name: 'Street Orange', paint: '#e8641c', stripe: '#1b1d21' },
  super: { name: 'Afterglow', paint: '#3a1d6e', stripe: '#ff5fb8' },
  rally: { name: 'Sandstorm', paint: '#d9a441', stripe: '#1f62c9' },
  gt: { name: 'Le Mans Night', paint: '#14181f', stripe: '#f2c94c' },
  proto: { name: 'Aurora', paint: '#0c1a2a', stripe: '#9b7bff' },
  vireo: { name: 'Rosso Lacets', paint: '#9e1b22', stripe: '#f4f1ea' },
  mako: { name: 'Deep Reef', paint: '#0f4a52', stripe: '#c7f23a' },
  sovereign: { name: 'Royal Ink', paint: '#141a3a', stripe: '#d8b45a' },
  ardent: { name: 'Graphite Flare', paint: '#2b2f36', stripe: '#f26a1b' },
  meridian: { name: 'Midnight Meridian', paint: '#13254a', stripe: '#e8edf3' },
  tempest: { name: 'Glacier Volt', paint: '#e9eef2', stripe: '#5ef2ff' },
  kestrelr: { name: 'Redline Graphite', paint: '#2a2d33', stripe: '#e0202e' },
  wisp: { name: 'Mint Racer', paint: '#9fe0c0', stripe: '#1b1d21' }, // 1.16
  monsoon: { name: 'Typhoon Amber', paint: '#e0901f', stripe: '#16233a' }, // 1.16
  scamp: { name: 'Stage Blue', paint: '#1f4fa8', stripe: '#f2f0e6' }, vandal: { name: 'Burnout Red', paint: '#8e1616', stripe: '#e8b23a' }, stiletto: { name: 'Violet Needle', paint: '#3a1f7a', stripe: '#e7e9ee' }, // 1.17
  // 1.23 Supercar Six
  spectre: { name: 'Poster White', paint: '#f1efe8', stripe: '#d2232a' }, raijin: { name: 'Storm Black', paint: '#16181d', stripe: '#ffd23f' },
  corsair: { name: 'Molten Orange', paint: '#ff7a00', stripe: '#111214' }, zephyr: { name: 'Aurora Violet', paint: '#3b2a78', stripe: '#16c8e0' },
  nocturne: { name: 'Midnight Burgundy', paint: '#4a0f1c', stripe: '#c9a24a' }, vortex: { name: 'Track White', paint: '#f2f2ee', stripe: '#ff6a13' },
  // 1.29 Apex
  zenith: { name: 'Salt Flat Orange', paint: '#f2641f', stripe: '#f4f6f8' }, obsidian: { name: 'Radar Grey', paint: '#5b6068', stripe: '#ff4d2e' },
  aurora: { name: 'Polar Night', paint: '#121a2e', stripe: '#3fe0b0' }, tachyon: { name: 'Lattice Black', paint: '#141518', stripe: '#ffd21a' },
  helion: { name: 'Champagne Deco', paint: '#e6d6b0', stripe: '#24385a' },
};

export const RAY_FINISH = { name: 'Ray’s Rust-Red', paint: '#a8432a' };
/** Won from Etienne Moreau in the Coastal Crown; usable on any car. */
export const CROWN_FINISH = { name: 'Crown Teal', paint: '#127c8a' };
/** Won from Victor Sandoval in The Main Event; usable on any car. */
export const MAIN_EVENT_FINISH = { name: 'Main Event Neon', paint: '#e2337a' };
/** Won from Lorraine Dunn in the Canyon Rally final; usable on any car. */
export const RALLY_FINISH = { name: 'Canyon Ochre', paint: '#c2652a' };
/** Won from Anders Kvale in the Summit Gala, the grand finale; usable on any car. */
export const SUMMIT_FINISH = { name: 'Summit Ice', paint: '#bfe6f2' };
/** Won from Caroline Stern in the Grand Riviera, the flagship final; usable on any car. */
export const RIVIERA_FINISH = { name: 'Riviera Gold', paint: '#c9a24a' };
/** Won from Marta Kade in Launch Control, the Tempest final; usable on any car. */
export const LAUNCH_FINISH = { name: 'Storm Cyan', paint: '#38d6e8' };
/** Blueprint finishes that any owned car can wear, by blueprint name. */
export const BLUEPRINT_FINISHES = [RAY_FINISH, CROWN_FINISH, MAIN_EVENT_FINISH, RALLY_FINISH, SUMMIT_FINISH, RIVIERA_FINISH, LAUNCH_FINISH];

export function finishStripe(car: CarId, paint: string | undefined): string | undefined {
  const finish = SIGNATURE_FINISHES[car];
  return finish && finish.paint === paint ? finish.stripe : undefined;
}

export const carById = (id: CarId): CarClass => {
  const c = CARS.find((x) => x.id === id);
  if (!c) throw new Error(`Unknown car ${id}`);
  return c;
};

/** Effective stat mapping from summed part contribution to physics. */
export const STAT_SCALE = { top: 0.12, accel: 0.034, grip: 0.0055 };
/** 1.17 Car Mastery balance: how far one part tier below the cap moves each stat, as a multiple of STAT_SCALE.
 *  Anchored at the cap (the car's, or a stock-class race's part cap), so a car built to it — and every rival — is
 *  exactly as before. Before 1.17 one Tires tier below the cap cost 0.6–1.0 s a race against 0.03–0.2 s for an Engine
 *  tier and 0.13–0.37 s for a Turbo tier (tests/probe-balance.test.ts PROBE_PART=families), so a tyre deficit decided
 *  races that clean driving should; at 0.75 it costs ~0.5–0.8 s and stays the biggest single part. Engine and Turbo
 *  steps are unchanged: raising them made a one-tier-lower Engine + Turbo lose to the same car shifting late
 *  (tests/skill-first.test.ts), the opposite of skill first. `engineAccel` (an Engine's extra pull) is kept at 0 for
 *  the same reason. The first cars ease in (`fromCap` → `fullCap`), so the opening races are unchanged. */
export const FAMILY_SLOPE = { top: 1, engineAccel: 0, accel: 1, grip: 0.75, fromCap: 2, fullCap: 4 };

// ---------------- Tracks ----------------
export type SegmentType = 'launch' | 'straight' | 'bend' | 'highway' | 'hwbend';
export interface Segment {
  type: SegmentType;
  length: number; // meters
  radius?: number; // bends
  window?: [number, number]; // nitro window as fraction of segment
}
export interface Track {
  id: 'scrapyard' | 'maple' | 'foundry' | 'harbor' | 'cliffs' | 'coast' | 'downtown' | 'bridge' | 'skyline' | 'dunes' | 'canyon' | 'mesa' | 'pass' | 'summit'
    | 'corniche' | 'port' | 'grand';
  name: string;
  district: DistrictId;
  segments: Segment[];
  theme: 'scrap' | 'suburb' | 'foundry' | 'coast' | 'night' | 'desert' | 'summit'; // desert/summit: Overhaul endgame (docs/CONTRACTS.md)
  /** Short player-facing course type and the part family it rewards. */
  course: string;
  favours: string;
}

export const TRACKS: Record<Track['id'], Track> = {
  scrapyard: {
    id: 'scrapyard', name: 'Scrapyard Strip', district: 'scrapyard', theme: 'scrap', course: 'Drag launch · one bend', favours: 'Turbo off the line',
    segments: [
      { type: 'launch', length: 80 },
      { type: 'straight', length: 150, window: [0.15, 0.5] },
      { type: 'bend', length: 90, radius: 75 },
      { type: 'straight', length: 170, window: [0.1, 0.45] },
    ],
  },
  maple: {
    id: 'maple', name: 'Maple Highway', district: 'suburbs', theme: 'suburb', course: 'Highway · long straights', favours: 'Engine top speed',
    segments: [
      { type: 'launch', length: 70 },
      { type: 'highway', length: 230, window: [0.15, 0.45] },
      { type: 'hwbend', length: 130, radius: 85 },
      { type: 'highway', length: 260, window: [0.1, 0.4] },
    ],
  },
  foundry: {
    id: 'foundry', name: 'Foundry Circuit', district: 'suburbs', theme: 'foundry', course: 'Tight bends', favours: 'Tires through the bends',
    segments: [
      { type: 'launch', length: 85 },
      { type: 'bend', length: 100, radius: 49 },
      { type: 'straight', length: 210, window: [0.12, 0.43] },
      { type: 'bend', length: 130, radius: 60 },
      { type: 'straight', length: 235, window: [0.17, 0.52] },
    ],
  },
  harbor: {
    id: 'harbor', name: 'Harbor Launch', district: 'coastal', theme: 'coast', course: 'Long launch · short sprint', favours: 'Turbo and traction off the line',
    segments: [
      { type: 'launch', length: 165 },
      { type: 'straight', length: 150, window: [0.08, 0.48] },
      { type: 'bend', length: 70, radius: 95 },
      { type: 'straight', length: 160, window: [0.12, 0.5] },
    ],
  },
  cliffs: {
    id: 'cliffs', name: 'Cliffside Esses', district: 'coastal', theme: 'coast', course: 'Esses · three tight bends', favours: 'Grip, and nitro out of each bend',
    segments: [
      { type: 'launch', length: 60 },
      { type: 'bend', length: 70, radius: 44 },
      { type: 'straight', length: 105, window: [0.04, 0.45] },
      { type: 'bend', length: 70, radius: 40 },
      { type: 'straight', length: 100, window: [0.04, 0.45] },
      { type: 'bend', length: 60, radius: 48 },
      { type: 'straight', length: 135, window: [0.04, 0.42] },
    ],
  },
  coast: {
    id: 'coast', name: 'Coast Road', district: 'coastal', theme: 'coast', course: 'Open highway · one fast sweeper', favours: 'Engine top speed',
    segments: [
      { type: 'launch', length: 75 },
      { type: 'highway', length: 330, window: [0.2, 0.45] },
      { type: 'hwbend', length: 150, radius: 150 },
      { type: 'highway', length: 340, window: [0.15, 0.4] },
    ],
  },
  downtown: {
    id: 'downtown', name: 'Neon Mile', district: 'downtown', theme: 'night', course: 'Street circuit · four tight corners', favours: 'Grip and acceleration out of each corner',
    segments: [
      { type: 'launch', length: 70 },
      { type: 'bend', length: 60, radius: 30 },
      { type: 'straight', length: 120, window: [0.06, 0.42] },
      { type: 'bend', length: 55, radius: 26 },
      { type: 'straight', length: 110, window: [0.06, 0.42] },
      { type: 'bend', length: 60, radius: 34 },
      { type: 'straight', length: 140, window: [0.06, 0.4] },
    ],
  },
  bridge: {
    id: 'bridge', name: 'Harbor Bridge', district: 'downtown', theme: 'night', course: 'Bridge drag · speed trap at the far end', favours: 'Engine top speed and a well-timed boost',
    segments: [
      { type: 'launch', length: 90 },
      { type: 'highway', length: 420, window: [0.1, 0.42] },
      { type: 'highway', length: 120 },
    ],
  },
  skyline: {
    id: 'skyline', name: 'Skyline Run', district: 'downtown', theme: 'night', course: 'Expressway · sweepers, then a tight exit', favours: 'Top speed, then grip at the end',
    segments: [
      { type: 'launch', length: 80 },
      { type: 'highway', length: 300, window: [0.15, 0.45] },
      { type: 'hwbend', length: 120, radius: 120 },
      { type: 'straight', length: 160, window: [0.1, 0.45] },
      { type: 'bend', length: 60, radius: 40 },
      { type: 'highway', length: 240, window: [0.1, 0.4] },
    ],
  },
  // ---- Desert Proving Ground (theme desert): loose gravel launches and tight canyon bends
  dunes: {
    id: 'dunes', name: 'Dune Wash', district: 'desert', theme: 'desert', course: 'Rally sprint · loose launch, two gravel bends', favours: 'Traction off the line and grip in the bends',
    segments: [
      { type: 'launch', length: 120 },
      { type: 'straight', length: 170, window: [0.1, 0.45] },
      { type: 'bend', length: 70, radius: 36 },
      { type: 'straight', length: 160, window: [0.06, 0.42] },
      { type: 'bend', length: 60, radius: 30 },
      { type: 'straight', length: 140, window: [0.06, 0.42] },
    ],
  },
  canyon: {
    id: 'canyon', name: 'Red Canyon Stage', district: 'desert', theme: 'desert', course: 'Rally stage · four hairpins on loose rock', favours: 'Grip, and acceleration out of every hairpin',
    segments: [
      { type: 'launch', length: 90 },
      { type: 'bend', length: 60, radius: 26 },
      { type: 'straight', length: 130, window: [0.05, 0.42] },
      { type: 'bend', length: 55, radius: 22 },
      { type: 'straight', length: 120, window: [0.05, 0.42] },
      { type: 'bend', length: 60, radius: 30 },
      { type: 'straight', length: 110 },
      { type: 'bend', length: 50, radius: 25 },
      { type: 'straight', length: 150, window: [0.05, 0.4] },
    ],
  },
  mesa: {
    id: 'mesa', name: 'Mesa Flats', district: 'desert', theme: 'desert', course: 'Salt-flat highway · one long sweeper', favours: 'Engine top speed and a late boost',
    segments: [
      { type: 'launch', length: 80 },
      { type: 'highway', length: 380, window: [0.12, 0.4] },
      { type: 'hwbend', length: 150, radius: 170 },
      { type: 'highway', length: 320, window: [0.1, 0.38] },
    ],
  },
  // ---- The Summit (theme summit): fast mountain sweepers and the grand-finale circuit
  pass: {
    id: 'pass', name: 'Glacier Pass', district: 'summit', theme: 'summit', course: 'Mountain pass · three fast sweepers', favours: 'Grip at speed: aero through the sweepers',
    segments: [
      { type: 'launch', length: 80 },
      { type: 'highway', length: 220, window: [0.12, 0.45] },
      { type: 'hwbend', length: 140, radius: 110 },
      { type: 'highway', length: 160 },
      { type: 'hwbend', length: 130, radius: 95 },
      { type: 'straight', length: 140, window: [0.05, 0.45] },
      { type: 'hwbend', length: 120, radius: 130 },
      { type: 'highway', length: 200 },
    ],
  },
  summit: {
    id: 'summit', name: 'Summit Circuit', district: 'summit', theme: 'summit', course: 'Full mountain circuit · sweepers, hairpins and three straights', favours: 'Everything: top speed, grip and clean shifts',
    segments: [
      { type: 'launch', length: 80 },
      { type: 'highway', length: 300, window: [0.12, 0.42] },
      { type: 'hwbend', length: 140, radius: 120 },
      { type: 'straight', length: 150 },
      { type: 'bend', length: 70, radius: 45 },
      { type: 'highway', length: 260, window: [0.08, 0.4] },
      { type: 'hwbend', length: 130, radius: 100 },
      { type: 'straight', length: 160 },
      { type: 'bend', length: 60, radius: 38 },
      { type: 'highway', length: 280, window: [0.08, 0.38] },
    ],
  },
  // ---- Azure Riviera (drawn with the coast scene until it has its own): one course per supercar's strength
  corniche: {
    id: 'corniche', name: 'Corniche Hairpins', district: 'riviera', theme: 'coast', course: 'Cliff road · five tight hairpins, short straights', favours: 'Grip and quick direction changes',
    segments: [
      { type: 'launch', length: 70 },
      { type: 'bend', length: 55, radius: 24 },
      { type: 'straight', length: 95, window: [0.05, 0.45] },
      { type: 'bend', length: 50, radius: 20 },
      { type: 'straight', length: 85, window: [0.05, 0.45] },
      { type: 'bend', length: 55, radius: 26 },
      { type: 'straight', length: 80 },
      { type: 'bend', length: 50, radius: 22 },
      { type: 'straight', length: 75 },
      { type: 'bend', length: 45, radius: 21 },
      { type: 'straight', length: 120, window: [0.05, 0.4] },
    ],
  },
  port: {
    id: 'port', name: 'Port Sprint', district: 'riviera', theme: 'coast', course: 'Harbour streets · a long launch, slow corners, short straights', favours: 'Acceleration: the launch and every corner exit',
    segments: [
      { type: 'launch', length: 185 },
      { type: 'straight', length: 110, window: [0.05, 0.5] },
      { type: 'bend', length: 50, radius: 44 },
      { type: 'straight', length: 115, window: [0.04, 0.48] },
      { type: 'bend', length: 50, radius: 42 },
      { type: 'straight', length: 100 },
      { type: 'bend', length: 45, radius: 46 },
      { type: 'straight', length: 130, window: [0.04, 0.45] },
    ],
  },
  grand: {
    id: 'grand', name: 'Grand Riviera', district: 'riviera', theme: 'coast', course: 'Coast boulevard · three long straights, two fast sweepers', favours: 'Top speed, and nerve through the fast sweepers',
    segments: [
      { type: 'launch', length: 80 },
      { type: 'highway', length: 380, window: [0.12, 0.4] },
      { type: 'hwbend', length: 160, radius: 170 },
      { type: 'highway', length: 340, window: [0.1, 0.38] },
      { type: 'hwbend', length: 150, radius: 150 },
      { type: 'highway', length: 400, window: [0.08, 0.36] },
    ],
  },
  ...CIRCUIT_TRACKS, // 1.9 Circuit courses (src/data/circuit.ts)
  ...MORE_TRACKS, // 1.23 Neon Skyline courses (src/data/moreRaces.ts)
  ...APEX_TRACKS, // 1.29 Apex Frontier courses (src/data/apex.ts)
};

export const trackLength = (t: Track) => t.segments.reduce((a, s) => a + s.length, 0);

// ---------------- Rivals & events ----------------
export interface Rival {
  id: string;
  name: string;
  /** Performance class: physics, drivetrain, full top speed and launch control all read it. */
  car: CarId;
  /** What the car looks like (cosmetic): an id in RIVAL_LOOKS (src/data/rivalCars.ts) of the same class; none = the roster car. */
  look?: string;
  paint: string;
  line: string; // personality
  stats: { top: number; accel: number; grip: number }; // physics values
  boss?: boolean;
}

export const RIVALS: Record<string, Rival> = {
  nell: { id: 'nell', name: 'Nell Pruitt', car: 'junker', look: 'tb-nell', paint: '#5e7d4a', line: 'Built her Tapeback from three others. Knows every bolt.', stats: { top: 32.0, accel: 4.45, grip: 0.8 } },
  oz: { id: 'oz', name: 'Oz Kowalski', car: 'junker', look: 'tb-oz', paint: '#8c5a7a', line: 'Runs a tow truck by day and this by night.', stats: { top: 31.6, accel: 4.3, grip: 0.82 } },
  pip: { id: 'pip', name: 'Tilly Brennan', car: 'junker', look: 'tb-pip', paint: '#c48a3a', line: 'Seventeen, fearless, and still on her learner plates.', stats: { top: 31.3, accel: 4.5, grip: 0.77 } },
  gus: { id: 'gus', name: 'Gus Halloran', car: 'junker', look: 'rv-kvan', paint: '#7d8c8f', line: 'Learned to drive in a forklift. Still brakes like one.', stats: { top: 29.6, accel: 3.75, grip: 0.7 } },
  dex: { id: 'dex', name: 'Dex', car: 'junker', look: 'rv-mote', paint: '#6f7f5a', line: 'Drives everything like it’s stolen. It usually is.', stats: { top: 30.5, accel: 3.9, grip: 0.72 } },
  mo: { id: 'mo', name: 'Mo Haddad', car: 'junker', look: 'rv-brava', paint: '#8a6d9e', line: 'Fixes cars with chewing gum and optimism.', stats: { top: 31.2, accel: 4.0, grip: 0.73 } },
  lina: { id: 'lina', name: 'Lina Szabo', car: 'beater', look: 'rv-dray', paint: '#3f7f8c', line: 'Welder by day. Faster by night.', stats: { top: 32.4, accel: 4.4, grip: 0.76 } },
  tug: { id: 'tug', name: 'Tug', car: 'beater', look: 'rv-haulmark', paint: '#7a5c3a', line: 'Tows cars for a living. Doesn’t like being towed.', stats: { top: 33.6, accel: 4.6, grip: 0.8 } },
  bolt: { id: 'bolt', name: 'Chidi Okafor', car: 'beater', look: 'cr-bolt', paint: '#4a6b3a', line: 'Never loses a launch. Sometimes loses the bend.', stats: { top: 33.2, accel: 5.2, grip: 0.78 } },
  ray: { id: 'ray', name: 'Rusty Ray', car: 'beater', look: 'rv-ostler', paint: '#a0522d', line: 'Runs the Scrapyard. His car is mostly rust and grudges.', stats: { top: 35.0, accel: 5.3, grip: 0.86 }, boss: true },
  june: { id: 'june', name: 'June Hale', car: 'hothatch', look: 'rv-lark', paint: '#2d6a4f', line: 'Commutes at race pace. Waves as she passes.', stats: { top: 37.2, accel: 5.4, grip: 0.9 } },
  priya: { id: 'priya', name: 'Priya Nair', car: 'hothatch', look: 'rv-vanta', paint: '#c9a227', line: 'Spreadsheet tuner. Knows your gear ratios.', stats: { top: 39.0, accel: 5.9, grip: 0.95 } },
  hank: { id: 'hank', name: 'Hank “Two-Tone”', car: 'muscle', look: 'ih-hank', paint: '#6b2737', line: 'His coupe has two colors and zero patience.', stats: { top: 42.0, accel: 6.2, grip: 0.96 } },
  ines: { id: 'ines', name: 'Inês Faro', car: 'beater', look: 'cr-ines', paint: '#4f6d8c', line: 'Keeps a logbook of every fuel stop since 1998.', stats: { top: 38.4, accel: 5.5, grip: 0.95 } },
  bram: { id: 'bram', name: 'Bram Verhoeven', car: 'beater', look: 'cr-bram', paint: '#8b7d5a', line: 'Taxi driver. Takes the racing line out of habit.', stats: { top: 38.0, accel: 5.8, grip: 0.93 } },
  otto: { id: 'otto', name: 'Otto Brandt', car: 'beater', look: 'cr-otto', paint: '#5d2f3a', line: 'Restores sedans nobody else wants. Then races them.', stats: { top: 38.8, accel: 5.4, grip: 0.92 } },
  zoe: { id: 'zoe', name: 'Zoe Parkhurst', car: 'hothatch', look: 'vx-zoe', paint: '#d1d63f', line: 'Hatch purist. Calls every other car "a bit much".', stats: { top: 42.2, accel: 6.9, grip: 1.2 } },
  rafa: { id: 'rafa', name: 'Rafa Soler', car: 'hothatch', look: 'vx-rafa', paint: '#2b8a5a', line: 'Left-foot braker. Never seems to lift.', stats: { top: 41.8, accel: 7.2, grip: 1.16 } },
  kit: { id: 'kit', name: 'Kit Navarro', car: 'hothatch', look: 'vx-kit', paint: '#c2462e', line: 'Grew up on these roads. Knows every apex.', stats: { top: 42.5, accel: 6.8, grip: 1.24 } },
  mara: { id: 'mara', name: 'Mags Dunleavy', car: 'muscle', look: 'rv-prism', paint: '#3d3a6b', line: 'Drag-strip veteran. Wins most races in the first 100 m.', stats: { top: 50.0, accel: 8.75, grip: 1.22 } },
  dane: { id: 'dane', name: 'Dane Okoro', car: 'muscle', look: 'rv-cordell', paint: '#7c2d2d', line: 'Hill-climb champion. Brakes later than anyone.', stats: { top: 50.6, accel: 8.2, grip: 1.42 } },
  lux: { id: 'lux', name: 'Gordon Ashby', car: 'tourer', look: 'rv-regent', paint: '#9a9fa8', line: 'Collects grand tourers. Races them on weekends.', stats: { top: 52.0, accel: 8.1, grip: 1.3 } },
  kai: { id: 'kai', name: 'Hiro Matsuda', car: 'tuner', look: 'rv-tessera', paint: '#20c4c4', line: 'Lives on the Neon Mile. Brakes later than anyone.', stats: { top: 50.5, accel: 9.6, grip: 1.75 } },
  rhea: { id: 'rhea', name: 'Carmen Baptiste', car: 'tourer', paint: '#c0185b', line: 'Drives a black-cherry Altamar like it owes her money.', stats: { top: 55.0, accel: 9.0, grip: 1.55 } },
  jules: { id: 'jules', name: 'Jules Ferreira', car: 'hothatch', look: 'rv-vanta', paint: '#ffb000', line: 'Night courier. Knows every shortcut and takes none of them.', stats: { top: 49.5, accel: 9.8, grip: 1.6 } },
  mina: { id: 'mina', name: 'Minh Tran', car: 'muscle', paint: '#3b5bff', line: 'Electric-blue Ironhorse, rebuilt twice.', stats: { top: 56.5, accel: 9.2, grip: 1.5 } },
  ozzy: { id: 'ozzy', name: 'Reggie Ballard', car: 'tuner', paint: '#8cff3a', line: 'Lime-green Kestrel and a laugh you hear over the engine.', stats: { top: 52.0, accel: 10.2, grip: 1.82 } },
  stock1: { id: 'stock1', name: 'Dex', car: 'beater', paint: '#5b6f8c', line: 'Back from the Scrapyard for the Stock Cup.', stats: { top: 47.0, accel: 8.6, grip: 1.5 } },
  stock2: { id: 'stock2', name: 'June', car: 'hothatch', paint: '#3e8e5a', line: 'Her Vexa on stock parts is still a Vexa.', stats: { top: 47.5, accel: 8.9, grip: 1.56 } },
  stock3: { id: 'stock3', name: 'Mags', car: 'muscle', paint: '#8c2f2f', line: 'Stock Ironhorse; all torque, no manners.', stats: { top: 49.0, accel: 8.4, grip: 1.45 } },
  nova: { id: 'nova', name: 'Victor Sandoval', car: 'super', paint: '#e2337a', line: 'Runs The Main Event. Drives the only other Lumen in the city.', stats: { top: 61.8, accel: 11.0, grip: 1.78 }, boss: true },
  nova2: { id: 'nova2', name: 'Victor Sandoval', car: 'super', paint: '#e2337a', line: 'Back for a rematch on the bridge, Lumen against Lumen.', stats: { top: 68.0, accel: 11.4, grip: 1.75 } },
  vale: { id: 'vale', name: 'Etienne Moreau', car: 'tourer', paint: '#16233a', line: 'Owns the coast road. Drives the only Altamar anyone has seen.', stats: { top: 53.6, accel: 8.6, grip: 1.38 }, boss: true },
  sol: { id: 'sol', name: 'Sol Ortega', car: 'muscle', look: 'rv-cordell', paint: '#264653', line: 'Quiet, precise, already in fifth gear.', stats: { top: 44.0, accel: 6.6, grip: 1.0 } },
  // ---- Desert Proving Ground
  tomas: { id: 'tomas', name: 'Tomás Reyes', car: 'rally', look: 'rv-dunerunner', paint: '#c23b22', line: 'Three-time desert champion. Reads gravel like a newspaper.', stats: { top: 56.0, accel: 12.0, grip: 2.2 } },
  yara: { id: 'yara', name: 'Yara Nasser', car: 'rally', paint: '#e0d4b8', line: 'Co-drove for ten years, then bought the car.', stats: { top: 55.0, accel: 12.4, grip: 2.25 } },
  odin: { id: 'odin', name: 'Gareth Pike', car: 'tuner', paint: '#ff7a1a', line: 'Brought a city Kestrel to the desert. It mostly works.', stats: { top: 54.0, accel: 11.4, grip: 1.95 } },
  wren: { id: 'wren', name: 'Dub Calloway', car: 'rally', look: 'rv-sandpiper', paint: '#3c7d4f', line: 'Never lifts on a crest. Has the dents to prove it.', stats: { top: 58.0, accel: 12.8, grip: 2.35 } },
  sable: { id: 'sable', name: 'Lorraine Dunn', car: 'rally', paint: '#2b2b2b', line: 'Runs the Canyon Rally. Her Corvo is older than you and faster than anything.', stats: { top: 60.0, accel: 13.6, grip: 2.45 }, boss: true },
  // class meets for older cars
  hank2: { id: 'hank2', name: 'Hank “Two-Tone”', car: 'muscle', look: 'ih-hank', paint: '#6b2737', line: 'Rebuilt his Ironhorse for the salt flats. Still no patience.', stats: { top: 56.0, accel: 10.6, grip: 1.5 } },
  mara2: { id: 'mara2', name: 'Mags Dunleavy', car: 'muscle', look: 'ih-mara', paint: '#3d3a6b', line: 'Brought the drag-strip Ironhorse out of retirement.', stats: { top: 55.0, accel: 11.0, grip: 1.45 } },
  sol2: { id: 'sol2', name: 'Sol Ortega', car: 'muscle', look: 'ih-sol', paint: '#264653', line: 'Already in fifth gear. Always.', stats: { top: 56.5, accel: 10.4, grip: 1.5 } },
  lux2: { id: 'lux2', name: 'Gordon Ashby', car: 'tourer', look: 'al-lux', paint: '#9a9fa8', line: 'Drove his Altamar up the mountain for the view. And the trophy.', stats: { top: 60.0, accel: 10.8, grip: 1.75 } },
  vale2: { id: 'vale2', name: 'Etienne Moreau', car: 'tourer', paint: '#16233a', line: 'Wants her coast road back. Settles for the pass.', stats: { top: 61.0, accel: 10.6, grip: 1.8 } },
  rhea2: { id: 'rhea2', name: 'Carmen Baptiste', car: 'tourer', look: 'al-rhea', paint: '#c0185b', line: 'Black-cherry Altamar, new tyres, same grudge.', stats: { top: 60.5, accel: 11.0, grip: 1.72 } },
  // ---- The Summit
  mirelle: { id: 'mirelle', name: 'Claudine Aubert', car: 'gt', look: 'rv-aster', paint: '#1c4fa0', line: 'Endurance pro. Does her fastest lap in the last hour.', stats: { top: 68.0, accel: 12.2, grip: 2.2 } },
  kenji: { id: 'kenji', name: 'Kenji Mori', car: 'gt', look: 'rv-halden', paint: '#f2f2f2', line: 'Aero engineer. Talks about downforce at dinner.', stats: { top: 69.0, accel: 11.8, grip: 2.25 } },
  nova3: { id: 'nova3', name: 'Victor Sandoval', car: 'super', paint: '#e2337a', line: 'Came up the mountain for one more race against you.', stats: { top: 70.0, accel: 12.4, grip: 1.85 } },
  bex: { id: 'bex', name: 'Bex Hargreaves', car: 'gt', paint: '#ff9e1b', line: 'Team orange. Never pits, never smiles.', stats: { top: 70.5, accel: 12.6, grip: 2.3 } },
  // 1.9 Circuit rivals
  sorin: { id: 'sorin', name: 'Sorin Dragomir', car: 'proto', paint: '#20304a', line: 'Drives the autoroute at night with the lights off. Says it helps him think.', stats: { top: 84.0, accel: 15.2, grip: 2.5 } },
  vesna: { id: 'vesna', name: 'Marta Kade', car: 'sovereign', look: 'rv-kade', paint: '#e6f6f8', line: 'Builds four-motor launch cars in a harbour shed. Has never lost a start.', stats: { top: 92.0, accel: 18.5, grip: 2.9 }, boss: true },
  iver: { id: 'iver', name: 'Anders Kvale', car: 'proto', paint: '#f4f4f4', line: 'Built the Halcyon’s twin. Hosts the Summit Gala and has never lost it.', stats: { top: 78.0, accel: 14.6, grip: 2.5 }, boss: true },
  // ---- Azure Riviera
  ilse: { id: 'ilse', name: 'Ilse Verbeek', car: 'proto', paint: '#2f8fd6', line: 'Brought her Halcyon down from the Summit. Hates hairpins, wins them anyway.', stats: { top: 80.0, accel: 15.0, grip: 2.55 } },
  anouk: { id: 'anouk', name: 'Anouk Vidal', car: 'vireo', paint: '#f2f0e6', line: 'Grew up above the Corniche. Brakes where everyone else lifts.', stats: { top: 79.0, accel: 15.5, grip: 2.65 } },
  ravi: { id: 'ravi', name: 'Ravi Menon', car: 'vireo', look: 'rv-corsair', paint: '#1d6b4a', line: 'A test driver who never got the memo that testing is over.', stats: { top: 78.5, accel: 15.2, grip: 2.6 } },
  dario: { id: 'dario', name: 'Dario Esposito', car: 'mako', paint: '#e8c547', line: 'Runs the port at night. His Mako launches like a dropped anchor in reverse.', stats: { top: 82.0, accel: 15.8, grip: 2.5 } },
  teo: { id: 'teo', name: 'Mateo Ibarra', car: 'mako', look: 'rv-varga', paint: '#3a3f47', line: 'Twin turbos, twin exhausts, one speed: all of it.', stats: { top: 82.5, accel: 16.0, grip: 2.55 } },
  iver2: { id: 'iver2', name: 'Anders Kvale', car: 'proto', paint: '#f4f4f4', line: 'Lost the Gala to you. Followed you down to the sea for a rematch.', stats: { top: 82.0, accel: 15.3, grip: 2.6 } },
  aurelia: { id: 'aurelia', name: 'Caroline Stern', car: 'sovereign', paint: '#0d0d12', line: 'Hosts the Grand Riviera from the only other Sovereign. Has never seen anyone’s tail lights.', stats: { top: 90.0, accel: 17.0, grip: 2.85 }, boss: true },
  ...CIRCUIT_RIVALS, // 1.9 Circuit rivals (src/data/circuit.ts)
  ...BEYOND_RIVALS, // 1.22 Beyond Ten fields (src/data/beyond.ts)
  ...MORE_RIVALS, // 1.23 more races' fields (src/data/moreRaces.ts)
  ...APEX_RIVALS, // 1.29 Apex Frontier fields (src/data/apex.ts)
};

export interface RaceEvent {
  id: string;
  name: string;
  district: DistrictId;
  track: Track['id'];
  rivals: string[]; // three rivals; a time attack has none
  payout: { cash: number[]; rep: number[]; crates: number[] }; // by placement 1..4
  firstClear: { cash: number; crates: number };
  requires: { rep?: number; car?: CarId; beatBoss?: string; afterWin?: string; stars?: number;
    /** 1.22 Beyond Ten: a car you own Uprated to at least this cap (core/uprate.bestCap). */
    cap?: number };
  /** Class-limited invitational: only this car may enter. */
  carOnly?: CarId;
  boss?: { rival: string; reward: { cash: number; crates: number; blueprint: string; badge: string } };
  /** Staged rival series: rounds open one at a time as each is won. */
  series?: { id: string; name: string; round: number; of: number };
  /** Replayable time target: no rivals, medals at these finish times (seconds). */
  timeAttack?: { bronze: number; silver: number; gold: number };
  /** Class meet trophy badge, awarded on the first win. */
  trophy?: string;
  /** Event goals (Downtown Nights): a star each for a win, a live time under par, and a Perfect boost. Each pays once. */
  goals?: { par: number };
  /** Rival shift quality: 'ordinary' (a beat late, the default) early on, 'clean' from the Coastal Crown onward. */
  rivalShift?: 'ordinary' | 'clean';
  /** Speed trap: scored on mph through the gate at the end of the course; medals at these speeds. */
  speedTrap?: { bronze: number; silver: number; gold: number };
  /** Stock class: every part runs at most this tier, on any car. */
  partCap?: number;
  /** Knockout: these heat events in order; the top `advance` places of each heat go through. */
  knockout?: { heats: string[] };
  /** A heat of a knockout (not listed on its own). */
  heatOf?: string;
  /** 1.16 Race Weekend parent (data/weekend.ts): its rounds in order (raced one at a time; points carry). */
  weekend?: { rounds: string[] };
  /** 1.16 A round of a Race Weekend (not listed on its own; started through the weekend). */
  roundOf?: string;
  advance?: number;
  blurb: string;
}

export const EVENTS: RaceEvent[] = [
  {
    id: 'yard-sprint', name: 'Yard Sprint', district: 'scrapyard', track: 'scrapyard', rivals: ['gus', 'dex', 'mo'],
    payout: { cash: [55, 40, 30, 20], rep: [10, 7, 5, 4], crates: [1, 1, 0, 0] }, firstClear: { cash: 40, crates: 2 },
    requires: {}, blurb: 'Loose gravel, short straights. A good first race.',
  },
  {
    id: 'crusher-run', name: 'Crusher Run', district: 'scrapyard', track: 'scrapyard', rivals: ['lina', 'tug', 'bolt'],
    payout: { cash: [90, 65, 50, 35], rep: [15, 10, 8, 6], crates: [1, 1, 1, 0] }, firstClear: { cash: 70, crates: 2 },
    requires: { rep: 20 }, blurb: 'Past the car crusher. Launches decide it.',
  },
  {
    id: 'rusty-ray', name: 'Rusty Ray', district: 'scrapyard', track: 'scrapyard', rivals: ['tug', 'bolt', 'ray'],
    payout: { cash: [130, 90, 65, 50], rep: [22, 15, 11, 8], crates: [2, 1, 1, 0] }, firstClear: { cash: 0, crates: 0 },
    requires: { car: 'beater' },
    boss: { rival: 'ray', reward: { cash: 200, crates: 4, blueprint: 'Ray’s Rust-Red', badge: 'Scrapyard King' } },
    blurb: 'Beat the king of the Scrapyard to open the Suburbs.',
  },
  {
    id: 'cul-de-sac', name: 'Cul-de-sac Dash', district: 'suburbs', track: 'maple', rivals: ['bolt', 'june', 'priya'],
    payout: { cash: [140, 100, 75, 55], rep: [24, 16, 12, 9], crates: [1, 1, 0, 0] }, firstClear: { cash: 120, crates: 3 },
    requires: { beatBoss: 'ray' }, blurb: 'Sprinklers, speed bumps, and a long on-ramp.',
  },
  {
    id: 'maple-mile', name: 'Maple Mile', district: 'suburbs', track: 'maple', rivals: ['priya', 'hank', 'sol'],
    payout: { cash: [200, 140, 100, 80], rep: [32, 22, 16, 12], crates: [1, 1, 1, 0] }, firstClear: { cash: 180, crates: 3 },
    requires: { beatBoss: 'ray', rep: 330 }, blurb: 'Top-speed country. Engines rule the highway.',
  },
  // 1.10: the long Vexa GTi stretch (to the Ironhorse's 1,650 Rep) had only the Cul-de-sac and the Maple Mile to
  // repeat. The Foundry Sprint opens with the Vexa on the tight Foundry Circuit (grip, not top speed), pays a little
  // more, and its first win is an Ironhorse unlock stage (a T4 Engine: two of them make the T5 keystone).
  {
    id: 'foundry-sprint', name: 'Foundry Sprint', district: 'suburbs', track: 'foundry', rivals: ['june', 'priya', 'sol'],
    payout: { cash: [220, 160, 120, 90], rep: [40, 28, 20, 15], crates: [2, 1, 1, 0] }, firstClear: { cash: 220, crates: 3 },
    requires: { car: 'hothatch' }, blurb: 'The Foundry’s tight bends at night shift. A hot hatch’s grip beats a big engine here.',
  },
  {
    id: 'tapeback-trophy', name: 'Tapeback Trophy', district: 'scrapyard', track: 'scrapyard', rivals: ['nell', 'oz', 'pip'], carOnly: 'junker',
    payout: { cash: [120, 85, 60, 45], rep: [14, 10, 8, 6], crates: [2, 1, 1, 0] }, firstClear: { cash: 150, crates: 3 },
    requires: { car: 'beater' }, blurb: 'Tapebacks only. Bring your first car back for a grudge match.',
  },
  {
    id: 'foundry-final', name: 'Foundry Invitational', district: 'suburbs', track: 'foundry', rivals: ['hank', 'sol', 'priya'],
    payout: { cash: [240, 180, 130, 95], rep: [36, 26, 19, 15], crates: [3, 2, 1, 1] },
    firstClear: { cash: 280, crates: 4 },
    requires: { beatBoss: 'ray', car: 'muscle' }, blurb: 'Tight bends test your grip. Save nitro for the exits.',
  },
  // ---- Open Road chapter: the Coastal Crown rival series (opens after the Foundry Invitational)
  {
    id: 'harbor-launch', name: 'Harbor Launch', district: 'coastal', track: 'harbor', rivals: ['mara', 'dane', 'lux'],
    series: { id: 'crown', name: 'Coastal Crown', round: 1, of: 3 },
    payout: { cash: [300, 210, 160, 120], rep: [44, 32, 24, 18], crates: [2, 1, 1, 1] }, firstClear: { cash: 350, crates: 4 },
    requires: { afterWin: 'foundry-final' }, blurb: 'Round 1 of the Coastal Crown. A long launch off the harbor wall rewards turbo and traction.',
  },
  {
    id: 'cliff-esses', name: 'Cliffside Esses', district: 'coastal', track: 'cliffs', rivals: ['dane', 'lux', 'mara'],
    series: { id: 'crown', name: 'Coastal Crown', round: 2, of: 3 },
    payout: { cash: [330, 230, 170, 130], rep: [48, 34, 26, 20], crates: [2, 1, 1, 1] }, firstClear: { cash: 400, crates: 4 },
    requires: { afterWin: 'harbor-launch' }, blurb: 'Round 2. Three tight bends above the sea: grip, then nitro out of each exit.',
  },
  {
    id: 'coast-crown', name: 'Coastal Crown', district: 'coastal', track: 'coast', rivals: ['lux', 'dane', 'vale'],
    series: { id: 'crown', name: 'Coastal Crown', round: 3, of: 3 },
    payout: { cash: [360, 250, 180, 140], rep: [52, 36, 28, 22], crates: [3, 2, 1, 1] }, firstClear: { cash: 0, crates: 0 },
    requires: { afterWin: 'cliff-esses' },
    boss: { rival: 'vale', reward: { cash: 600, crates: 5, blueprint: 'Crown Teal', badge: 'Coastal Crown' } },
    blurb: 'Final round on the open Coast Road. Beat Etienne Moreau to earn the right to an Altamar GT.',
  },
  // ---- Class meets: earlier cars come back off the shelf
  {
    id: 'corsa-club', name: 'Corsa Club Run', district: 'meets', track: 'maple', rivals: ['ines', 'bram', 'otto'], carOnly: 'beater', trophy: 'Sedan Club',
    payout: { cash: [190, 140, 100, 75], rep: [26, 18, 14, 10], crates: [2, 1, 1, 0] }, firstClear: { cash: 260, crates: 3 },
    requires: { car: 'hothatch' }, blurb: 'Corsa Rojos only, on the highway. A tuned sedan needs a strong engine here.',
  },
  {
    id: 'hatch-attack', name: 'Hatch Attack', district: 'meets', track: 'cliffs', rivals: ['zoe', 'rafa', 'kit'], carOnly: 'hothatch', trophy: 'Hatch Hero',
    payout: { cash: [260, 180, 140, 100], rep: [34, 24, 18, 14], crates: [2, 1, 1, 0] }, firstClear: { cash: 340, crates: 3 },
    requires: { afterWin: 'harbor-launch' }, blurb: 'Vexa GTis only, through the cliff esses. Nimble beats powerful here.',
  },
  // ---- Time attack: beat the clock on courses you know (no rivals, medals pay once)
  {
    id: 'ta-strip', name: 'Strip Time Attack', district: 'trials', track: 'scrapyard', rivals: [], timeAttack: { bronze: 16.7, silver: 15.9, gold: 15.6 },
    payout: { cash: [40, 40, 40, 40], rep: [6, 6, 6, 6], crates: [0, 0, 0, 0] }, firstClear: { cash: 0, crates: 0 },
    requires: { beatBoss: 'ray' }, blurb: 'Solo run on Scrapyard Strip. Launch hard and hit both windows.',
  },
  {
    id: 'ta-maple', name: 'Highway Time Attack', district: 'trials', track: 'maple', rivals: [], timeAttack: { bronze: 19.3, silver: 18.4, gold: 18.0 },
    payout: { cash: [50, 50, 50, 50], rep: [8, 8, 8, 8], crates: [0, 0, 0, 0] }, firstClear: { cash: 0, crates: 0 },
    requires: { car: 'hothatch' }, blurb: 'Solo run on Maple Highway. Top speed and two clean boosts.',
  },
  {
    id: 'ta-cliffs', name: 'Esses Time Attack', district: 'trials', track: 'cliffs', rivals: [], timeAttack: { bronze: 20.7, silver: 20.4, gold: 20.1 },
    payout: { cash: [60, 60, 60, 60], rep: [10, 10, 10, 10], crates: [0, 0, 0, 0] }, firstClear: { cash: 0, crates: 0 },
    requires: { afterWin: 'harbor-launch' }, blurb: 'Solo run through Cliffside Esses. Every bend exit counts.',
  },
  // ---------------- Downtown Nights (after the Altamar GT) ----------------
  {
    id: 'neon-mile', name: 'Neon Mile', district: 'downtown', track: 'downtown', rivals: ['jules', 'kai', 'rhea'],
    payout: { cash: [420, 300, 220, 160], rep: [60, 42, 30, 22], crates: [3, 2, 1, 1] }, firstClear: { cash: 500, crates: 3 },
    requires: { car: 'tourer' }, goals: { par: 23.4 },
    blurb: 'A night street circuit under shop signs. Four corners; the Altamar is wide for them.',
  },
  {
    id: 'bridge-trap', name: 'Bridge Speed Trap', district: 'downtown', track: 'bridge', rivals: [],
    payout: { cash: [90, 90, 90, 90], rep: [12, 12, 12, 12], crates: [0, 0, 0, 0] }, firstClear: { cash: 0, crates: 0 },
    requires: { car: 'tourer' }, speedTrap: { bronze: 149, silver: 189, gold: 208 },
    blurb: 'One run across the harbor bridge. Scored on your speed through the gate, not your time.',
  },
  {
    id: 'stock-cup', name: 'Stock Cup', district: 'downtown', track: 'downtown', rivals: ['stock1', 'stock2', 'stock3'],
    payout: { cash: [380, 270, 200, 150], rep: [40, 28, 20, 15], crates: [2, 1, 1, 0] }, firstClear: { cash: 450, crates: 2 },
    requires: { afterWin: 'neon-mile' }, partCap: 4, trophy: 'Stock Cup', goals: { par: 23.7 },
    blurb: 'Every part runs as T4 at most, on any car. The base car decides it: light and grippy wins the corners.',
  },
  {
    id: 'skyline-run', name: 'Skyline Run', district: 'downtown', track: 'skyline', rivals: ['mina', 'rhea', 'ozzy'],
    payout: { cash: [480, 340, 250, 190], rep: [66, 46, 33, 25], crates: [3, 2, 1, 1] }, firstClear: { cash: 600, crates: 3 },
    requires: { afterWin: 'neon-mile' }, goals: { par: 24.4 },
    blurb: 'Expressway sweepers into one tight exit ramp. Top speed first, then grip.',
  },
  {
    id: 'main-event', name: 'The Main Event', district: 'downtown', track: 'skyline', rivals: ['nova'],
    payout: { cash: [900, 0, 0, 0], rep: [120, 0, 0, 0], crates: [4, 0, 0, 0] }, firstClear: { cash: 0, crates: 0 },
    requires: { car: 'tuner', stars: 3 }, knockout: { heats: ['main-event:1', 'main-event:2', 'main-event:3'] },
    boss: { rival: 'nova', reward: { cash: 1500, crates: 6, blueprint: 'Main Event Neon', badge: 'Main Event Champion' } },
    blurb: 'Three heats, one night. Top 3 go through the street heat, top 2 through the bridge, then a final against Victor Sandoval. Change cars between heats.',
  },
  {
    id: 'main-event:1', name: 'Heat 1 · Street', district: 'downtown', track: 'downtown', rivals: ['kai', 'ozzy', 'jules'], heatOf: 'main-event', advance: 3,
    payout: { cash: [260, 200, 150, 90], rep: [24, 18, 14, 8], crates: [1, 1, 0, 0] }, firstClear: { cash: 0, crates: 0 }, requires: {},
    blurb: 'Neon Mile. Top 3 go through.',
  },
  {
    id: 'main-event:2', name: 'Heat 2 · Bridge', district: 'downtown', track: 'bridge', rivals: ['rhea', 'mina'], heatOf: 'main-event', advance: 2,
    payout: { cash: [300, 220, 120, 0], rep: [28, 20, 10, 0], crates: [1, 1, 0, 0] }, firstClear: { cash: 0, crates: 0 }, requires: {},
    blurb: 'Harbor Bridge drag. Top 2 go through.',
  },
  {
    id: 'main-event:3', name: 'Final · Skyline', district: 'downtown', track: 'skyline', rivals: ['nova'], heatOf: 'main-event', advance: 1,
    payout: { cash: [900, 300, 0, 0], rep: [120, 30, 0, 0], crates: [4, 1, 0, 0] }, firstClear: { cash: 0, crates: 0 }, requires: {},
    boss: { rival: 'nova', reward: { cash: 1500, crates: 6, blueprint: 'Main Event Neon', badge: 'Main Event Champion' } },
    blurb: 'Skyline Run, one on one with Victor Sandoval.',
  },
  {
    id: 'midnight-run', name: 'Midnight Run', district: 'downtown', track: 'bridge', rivals: ['nova2', 'rhea', 'mina'],
    payout: { cash: [700, 500, 360, 260], rep: [80, 56, 40, 30], crates: [4, 3, 2, 1] }, firstClear: { cash: 1000, crates: 4 },
    requires: { car: 'super' }, goals: { par: 12.2 },
    blurb: 'Bridge drag at 2 a.m. against the fastest cars in the city. Where a Surge-boosted Lumen belongs.',
  },
  // ---------------- Desert Proving Ground (after the Lumen RS): the Corvo Rally and the Canyon Rally ----------------
  {
    id: 'canyon-qualifier', name: 'Canyon Qualifier', district: 'desert', track: 'dunes', rivals: ['odin', 'yara', 'tomas'],
    payout: { cash: [600, 430, 320, 240], rep: [70, 50, 36, 26], crates: [3, 2, 1, 1] }, firstClear: { cash: 800, crates: 4 },
    requires: { car: 'super' }, goals: { par: 22.0 },
    blurb: 'Gravel, two loose bends, and rally cars that launch like catapults. Win it to earn a Corvo Rally.',
  },
  {
    id: 'mesa-trap', name: 'Mesa Speed Trap', district: 'desert', track: 'mesa', rivals: [],
    payout: { cash: [150, 150, 150, 150], rep: [16, 16, 16, 16], crates: [0, 0, 0, 0] }, firstClear: { cash: 0, crates: 0 },
    requires: { car: 'super' }, speedTrap: { bronze: 183, silver: 200, gold: 215 },
    blurb: 'Salt flats and a gate at the far end. Scored on your speed through it — bring your fastest car.',
  },
  {
    id: 'dust-stage', name: 'Stage 1 · Dune Wash', district: 'desert', track: 'dunes', rivals: ['tomas', 'yara', 'wren'],
    series: { id: 'rally', name: 'Canyon Rally', round: 1, of: 3 },
    payout: { cash: [700, 500, 370, 280], rep: [80, 56, 40, 30], crates: [3, 2, 1, 1] }, firstClear: { cash: 900, crates: 4 },
    requires: { car: 'rally' }, blurb: 'Round 1 of the Canyon Rally. A loose launch and two gravel bends: all-wheel drive pays here.',
  },
  {
    id: 'canyon-stage', name: 'Stage 2 · Red Canyon', district: 'desert', track: 'canyon', rivals: ['wren', 'tomas', 'yara'],
    series: { id: 'rally', name: 'Canyon Rally', round: 2, of: 3 },
    payout: { cash: [760, 540, 400, 300], rep: [86, 60, 44, 32], crates: [3, 2, 1, 1] }, firstClear: { cash: 1000, crates: 4 },
    requires: { afterWin: 'dust-stage' }, blurb: 'Round 2. Four hairpins on loose rock: grip in, acceleration out, nitro on the exits.',
  },
  {
    id: 'rally-final', name: 'Canyon Rally Final', district: 'desert', track: 'canyon', rivals: ['wren', 'tomas', 'sable'],
    series: { id: 'rally', name: 'Canyon Rally', round: 3, of: 3 },
    payout: { cash: [820, 580, 430, 320], rep: [92, 64, 46, 34], crates: [4, 2, 1, 1] }, firstClear: { cash: 0, crates: 0 },
    requires: { afterWin: 'canyon-stage' },
    boss: { rival: 'sable', reward: { cash: 2500, crates: 6, blueprint: 'Canyon Ochre', badge: 'Canyon Rally Champion' } },
    blurb: 'The final stage against Lorraine Dunn. Win it to be offered a seat in a Strata GTR.',
  },
  {
    id: 'ironhorse-revival', name: 'Ironhorse Revival', district: 'meets', track: 'mesa', rivals: ['hank2', 'mara2', 'sol2'], carOnly: 'muscle', trophy: 'Salt Flat Legend',
    payout: { cash: [520, 370, 280, 210], rep: [46, 32, 24, 18], crates: [3, 2, 1, 0] }, firstClear: { cash: 900, crates: 3 },
    requires: { car: 'rally' }, blurb: 'Ironhorse 455s only, flat out across the salt. A T5 V8 with every boost still has a chance.',
  },
  {
    id: 'ta-canyon', name: 'Canyon Time Attack', district: 'trials', track: 'canyon', rivals: [], timeAttack: { bronze: 26.9, silver: 26.3, gold: 26.0 },
    payout: { cash: [120, 120, 120, 120], rep: [14, 14, 14, 14], crates: [0, 0, 0, 0] }, firstClear: { cash: 0, crates: 0 },
    requires: { car: 'rally' }, blurb: 'Solo run through Red Canyon. Four hairpins, four clean exits.',
  },
  // ---------------- The Summit (after the Strata GTR): endurance racing and the grand finale ----------------
  {
    id: 'glacier-pass', name: 'Glacier Pass', district: 'summit', track: 'pass', rivals: ['mirelle', 'kenji', 'nova3'],
    payout: { cash: [900, 640, 480, 360], rep: [96, 68, 48, 36], crates: [4, 2, 1, 1] }, firstClear: { cash: 1200, crates: 4 },
    requires: { car: 'gt' }, goals: { par: 23.2 },
    blurb: 'Three fast sweepers above the snow line. Aero grip is worth more than horsepower here.',
  },
  {
    id: 'summit-1000', name: 'Summit 1000', district: 'summit', track: 'summit', rivals: ['bex', 'kenji', 'mirelle'],
    payout: { cash: [1000, 720, 540, 400], rep: [104, 72, 52, 40], crates: [4, 3, 2, 1] }, firstClear: { cash: 1500, crates: 5 },
    requires: { afterWin: 'glacier-pass' }, goals: { par: 34.7 },
    blurb: 'The endurance classic: the full Summit Circuit against the GT teams. Win it and the Halcyon X is yours to build.',
  },
  {
    id: 'altamar-tour', name: 'Altamar Grand Tour', district: 'meets', track: 'pass', rivals: ['lux2', 'vale2', 'rhea2'], carOnly: 'tourer', trophy: 'Grand Tourer',
    payout: { cash: [600, 430, 320, 240], rep: [50, 36, 26, 20], crates: [3, 2, 1, 0] }, firstClear: { cash: 1000, crates: 3 },
    requires: { car: 'gt' }, blurb: 'Altamar GTs only, over Glacier Pass. The coastal tourer was made for roads like this.',
  },
  {
    id: 'ta-summit', name: 'Summit Time Attack', district: 'trials', track: 'summit', rivals: [], timeAttack: { bronze: 32.7, silver: 31.7, gold: 31.4 },
    payout: { cash: [150, 150, 150, 150], rep: [16, 16, 16, 16], crates: [0, 0, 0, 0] }, firstClear: { cash: 0, crates: 0 },
    requires: { car: 'gt' }, blurb: 'One lap of the Summit Circuit, alone. The record board every car can chase.',
  },
  {
    id: 'summit-gala', name: 'Summit Gala', district: 'summit', track: 'summit', rivals: ['sable', 'nova3', 'iver'],
    payout: { cash: [1500, 1000, 750, 550], rep: [150, 100, 70, 50], crates: [5, 3, 2, 1] }, firstClear: { cash: 0, crates: 0 },
    requires: { car: 'proto' }, goals: { par: 32.6 },
    boss: { rival: 'iver', reward: { cash: 6000, crates: 8, blueprint: 'Summit Ice', badge: 'Summit Champion' } },
    blurb: 'The grand finale. Every champion you have beaten, and Anders Kvale in the other Halcyon. Clean shifts or nothing. Win it for an invitation to the Riviera — and a Vireo 9R.',
  },
  // ---------------- Azure Riviera (after the Summit Gala): the supercars, one course for each ----------------
  {
    id: 'corniche', name: 'Corniche Hairpins', district: 'riviera', track: 'corniche', rivals: ['ilse', 'anouk', 'ravi'],
    payout: { cash: [1300, 920, 690, 520], rep: [120, 84, 60, 46], crates: [4, 3, 2, 1] }, firstClear: { cash: 1600, crates: 5 },
    requires: { car: 'vireo' }, goals: { par: 25.5 },
    blurb: 'Five hairpins on the cliff road. The Vireo changes direction quicker than anything; a Halcyon is too long for it. Win it to be offered a Mako TT.',
  },
  {
    id: 'ta-corniche', name: 'Corniche Time Attack', district: 'trials', track: 'corniche', rivals: [], timeAttack: { bronze: 25.9, silver: 25.2, gold: 24.9 },
    payout: { cash: [160, 160, 160, 160], rep: [18, 18, 18, 18], crates: [0, 0, 0, 0] }, firstClear: { cash: 0, crates: 0 },
    requires: { car: 'vireo' }, blurb: 'Solo run down the Corniche. Five hairpins, five clean exits.',
  },
  {
    id: 'riviera-night', name: 'Lumen Riviera Night', district: 'meets', track: 'grand', rivals: ['nova3', 'lux2', 'mina'], carOnly: 'super', trophy: 'Riviera Surge',
    payout: { cash: [900, 640, 480, 360], rep: [70, 50, 36, 26], crates: [3, 2, 1, 0] }, firstClear: { cash: 1400, crates: 3 },
    requires: { car: 'vireo' }, blurb: 'Lumen RSs only, flat out down the coast boulevard at night. A Surge boost on a long straight is still the fastest thing here.',
  },
  {
    id: 'port-sprint', name: 'Port Sprint', district: 'riviera', track: 'port', rivals: ['dario', 'teo', 'iver2'],
    payout: { cash: [1400, 1000, 750, 560], rep: [128, 90, 64, 48], crates: [4, 3, 2, 1] }, firstClear: { cash: 1800, crates: 5 },
    requires: { car: 'mako' }, goals: { par: 18.2 },
    blurb: 'A long launch off the quay and three slow corners between the yachts. Twin-turbo shove wins it. Win it to be offered the Sovereign.',
  },
  {
    id: 'grand-riviera', name: 'Grand Riviera', district: 'riviera', track: 'grand', rivals: ['anouk', 'teo', 'aurelia'],
    payout: { cash: [1800, 1250, 900, 680], rep: [170, 115, 80, 60], crates: [5, 3, 2, 1] }, firstClear: { cash: 0, crates: 0 },
    requires: { car: 'sovereign' }, goals: { par: 20.7 },
    boss: { rival: 'aurelia', reward: { cash: 8000, crates: 8, blueprint: 'Riviera Gold', badge: 'Riviera Champion' } },
    blurb: 'The flagship final: three long straights and two fast sweepers along the sea, against Caroline Stern in the other Sovereign. Bring the T10 engine and clean shifts.',
  },
  {
    id: 'launch-final', name: 'Launch Control', district: 'riviera', track: 'harbor', rivals: ['dario', 'sorin', 'vesna'],
    payout: { cash: [2000, 1400, 1000, 760], rep: [180, 120, 86, 64], crates: [5, 3, 2, 1] }, firstClear: { cash: 0, crates: 0 },
    requires: { car: 'tempest' },
    boss: { rival: 'vesna', reward: { cash: 10000, crates: 8, blueprint: 'Storm Cyan', badge: 'Launch Control Champion' } },
    blurb: 'The last race: a long launch off the quay, one bend, one sprint, against Marta Kade. Four electric motors and a perfect start beat everything else here.',
  },
  // ---- 1.16 Night Shift: one race for each new car, on the kind of course it was built for
  {
    id: 'featherweight-esses', name: 'Featherweight Esses', district: 'coastal', track: 'cliffs', rivals: ['kai', 'jules', 'ozzy'],
    payout: { cash: [760, 540, 400, 300], rep: [76, 54, 38, 28], crates: [3, 2, 1, 1] }, firstClear: { cash: 1100, crates: 4 },
    requires: { car: 'wisp' },
    blurb: 'Three tight bends above the sea against the city’s quickest Kestrels. A Lumen is too heavy for it; the Wisp S carries its speed through every one.',
  },
  {
    id: 'bridge-boost', name: 'Bridge Boost Run', district: 'downtown', track: 'bridge', rivals: ['mirelle', 'kenji', 'bex'],
    payout: { cash: [900, 640, 480, 360], rep: [90, 63, 45, 34], crates: [4, 2, 1, 1] }, firstClear: { cash: 1300, crates: 4 },
    requires: { car: 'monsoon' },
    blurb: 'Half a kilometre of harbour bridge against the Summit GT teams. Their aero is no use here: the Monsoon’s turbo pulls all the way to the gate.',
  },
  // ---- 1.17 Car Mastery: each new car's unlock race (any car; opens with the main-line car it sits beside). New races,
  // so a save from before 1.17 has not won them already: the new cars are earned, never granted (and never switch a
  // returning player's car) on load.
  {
    id: 'hatch-trial', name: 'Hatch Trial', district: 'suburbs', track: 'foundry', rivals: ['zoe', 'rafa', 'kit'],
    payout: { cash: [230, 160, 120, 90], rep: [40, 28, 20, 15], crates: [2, 1, 1, 0] }, firstClear: { cash: 260, crates: 3 },
    requires: { car: 'hothatch' },
    blurb: 'Three rally-school hatches on the Foundry’s two tight bends. Win it for the road to the Scamp R.',
  },
  {
    id: 'stoplight-drag', name: 'Stoplight Drag', district: 'coastal', track: 'harbor', rivals: ['mara', 'dane', 'lux'],
    payout: { cash: [320, 220, 170, 130], rep: [46, 32, 24, 18], crates: [2, 1, 1, 0] }, firstClear: { cash: 360, crates: 3 },
    requires: { car: 'muscle' },
    blurb: 'Midnight on the harbour front: a long standing start, one bend, one sprint. Win it for the road to the Vandal SS.',
  },
  {
    id: 'boulevard-run', name: 'Boulevard Run', district: 'riviera', track: 'grand', rivals: ['teo2', 'aurelia2', 'lorne'],
    payout: { cash: [1850, 1300, 930, 700], rep: [152, 106, 76, 57], crates: [5, 3, 2, 1] }, firstClear: { cash: 2200, crates: 5 },
    requires: { car: 'meridian' },
    blurb: 'Three long straights along the sea against a Mako, a Sovereign and a Meridian. Win it for the road to the Stiletto LT.',
  },
  // ---- 1.17 Car Mastery: one race for each new car, on the kind of course it was built for (tests/new-cars-mastery.test.ts)
  {
    id: 'cliffside-flick', name: 'Cliffside Flick', district: 'meets', track: 'cliffs', rivals: ['zoe', 'rafa', 'kit'], carOnly: 'scamp',
    payout: { cash: [280, 200, 150, 110], rep: [36, 26, 19, 14], crates: [2, 1, 1, 0] }, firstClear: { cash: 360, crates: 3 },
    requires: { car: 'scamp' }, partCap: 4,
    blurb: 'Scamp R only: three tight bends above the sea, every part capped at T4. Short gears and quick, clean shifts flick it from one bend to the next.',
  },
  {
    id: 'smoke-show', name: 'Smoke Show', district: 'meets', track: 'bridge', rivals: ['rhea', 'mina', 'kai'], carOnly: 'vandal',
    payout: { cash: [440, 310, 230, 170], rep: [60, 42, 30, 22], crates: [2, 2, 1, 0] }, firstClear: { cash: 520, crates: 3 },
    requires: { car: 'vandal' },
    blurb: 'Vandal SS only: a standing start across the harbour bridge at midnight. The first hundred metres decide it, so leave on a cloud.',
  },
  {
    id: 'long-tail-run', name: 'Long Tail Run', district: 'meets', track: 'causeway' as Track['id'], rivals: ['teo2', 'aurelia2', 'lorne'], carOnly: 'stiletto',
    payout: { cash: [1900, 1300, 950, 710], rep: [155, 108, 77, 58], crates: [5, 3, 2, 1] }, firstClear: { cash: 2300, crates: 5 },
    requires: { car: 'stiletto' },
    blurb: 'Stiletto LT only: a kilometre over the lagoon in tall gears. Every shift lands past 150 mph; hit each one on the green and it runs away.',
  },
  ...MORE_EVENTS, // 1.23 more races (src/data/moreRaces.ts; before the Circuit so a Beyond / Circuit boss stays the finale)
  ...APEX_EVENTS, // 1.29 Apex Frontier (src/data/apex.ts)
  ...CIRCUIT_EVENTS, // 1.9 Circuit events (src/data/circuit.ts)
  ...BEYOND_EVENTS, // 1.22 Beyond Ten events (src/data/beyond.ts)
];

/** Medal rewards for time attack, each paid once per event. */
export const MEDALS = ['bronze', 'silver', 'gold'] as const;
export type Medal = (typeof MEDALS)[number];
export const MEDAL_REWARDS: Record<Medal, { cash: number; crates: number }> = {
  bronze: { cash: 120, crates: 1 },
  silver: { cash: 240, crates: 2 },
  gold: { cash: 450, crates: 3 },
};

/**
 * Rival pace per event (difficulty knob): every non-boss rival in an event races a copy of its personality with these
 * stats × pace, so one character can return in a later event at a different pace without touching earlier ones.
 * A boss is scaled in place (it races only its own event). Tuned with `tests/tune-ladder.test.ts` against the
 * shift × nitro targets in `tests/ladder.ts` (missed / ordinary / clean inputs at the build a player brings).
 */
// Skill-first (Racing workstream): every value × the tuner's change after poor shifts were made to cost more (late and
// missed shifts bog the next gear); goal pars and bronze / speed-trap medals moved by the same re-measurement.
export const RIVAL_PACE: Record<string, number> = {
  'yard-sprint': 0.995,
  'crusher-run': 0.979,
  'tapeback-trophy': 1.011,
  'corsa-club': 1.013,
  'rusty-ray': 1.041,
  'cul-de-sac': 0.957,
  'maple-mile': 1.030,
  'foundry-sprint': 1.139, // 1.10: a real test in a T4 Vexa (clean shifts and the right tyres), not a farm
  'foundry-final': 1.350,
  'hatch-attack': 0.988,
  'harbor-launch': 0.919,
  'cliff-esses': 0.976,
  'coast-crown': 0.949,
  'neon-mile': 0.942,
  'stock-cup': 0.985, // 1.14: Tune-ups now count in stock-class races; a fully tuned Altamar driven clean with Perfect boosts wins, an untuned one (or a tuned one driven poorly) still doesn't
  'skyline-run': 0.950,
  'main-event:1': 1.100, // 1.10: was 1.200 — a weak driver (missed shifts, no nitro) lost the top-3 street heat 15 times in a row
  'main-event:2': 0.928, // 1.10: was 0.980 (with the 1.10 star routes a weak driver reaches the Main Event earlier, on a lighter build)
  'main-event:3': 0.937, // 1.10: was 0.972
  'midnight-run': 0.905,
  'canyon-qualifier': 0.831,
  'dust-stage': 0.974,
  'canyon-stage': 0.994,
  'rally-final': 0.961,
  'ironhorse-revival': 0.920,
  'glacier-pass': 1.074,
  'summit-1000': 1.041,
  'altamar-tour': 0.931,
  'summit-gala': 1.031,
  corniche: 1.065,
  'riviera-night': 0.989,
  'port-sprint': 0.903, // 1.14: re-probed after the smooth braking and shift physics
  'grand-riviera': 0.932,
  'launch-final': 1.03,
  'featherweight-esses': 1.179, // 1.16 (tests/new-cars.test.ts): a clean Wisp S wins, a Lumen RS or a Kestrel does not
  'bridge-boost': 1.21, // 1.16: a Monsoon GT-T shifting clean wins; a sloppy one, or a Corvo, Strata or Ardent, does not
  // 1.17 one-make races (tests/new-cars-mastery.test.ts): the car shifted on time wins, missed shifts lose, three Tune-ups rescue a missed-shift driver
  'hatch-trial': 1.005, 'stoplight-drag': 0.92, 'boulevard-run': 1.043, // 1.17 unlock races: tuned like the opening races of their stretch
  'cliffside-flick': 1.094, 'smoke-show': 1.123, 'long-tail-run': 0.99,
  ...MORE_PACE, // 1.23 more races (tests/more-races.test.ts)
  // 1.36 the Beyond Ten rungs 4% slower (their fields' stats are written out in data/beyond.ts)
  'beyond-1': 0.96, 'beyond-2': 0.96, 'beyond-3': 0.96, 'beyond-4': 0.96, 'beyond-5': 0.96,
  ...APEX_PACE, // 1.29 Apex Frontier (tests/apex-races.test.ts, heat neutral)
};
const scaleStats = (st: Rival['stats'], k: number) => ({ top: +(st.top * k).toFixed(3), accel: +(st.accel * k).toFixed(3), grip: +(st.grip * k).toFixed(4) });
for (const e of EVENTS) {
  if (e.knockout) continue; // the knockout's heats race; the parent only names its boss
  const k = RIVAL_PACE[e.id] ?? 1;
  e.rivals = e.rivals.map((id) => {
    const r = RIVALS[id];
    if (e.boss?.rival === id) { if (k !== 1) r.stats = scaleStats(r.stats, k); return id; }
    const nid = `${id}@${e.id}`;
    RIVALS[nid] = { ...r, id: nid, stats: scaleStats(r.stats, k), boss: undefined };
    return nid;
  });
}

// ---- 1.10 Redline Series fields (src/data/redline.ts): not in EVENTS (never listed, recommended or paid as races),
// reachable only through eventById; rivals scaled per step like the events above.
/** Rival pace per Redline step (tunable; measured in tests/redline.test.ts). */
export const REDLINE_PACE: Record<string, number> = { 'rl-shakedown': 1.08, 'rl-holeshot': 1.04, 'rl-stock': 1.08, 'rl-apex': 1.16, 'rl-final': 1.03 };
Object.assign(RIVALS, REDLINE_RIVALS);
export const SERIES_EVENTS: RaceEvent[] = REDLINE_EVENTS;
for (const e of SERIES_EVENTS) {
  const k = REDLINE_PACE[e.id] ?? 1;
  e.rivals = e.rivals.map((id) => {
    const r = RIVALS[id];
    const nid = `${id}@${e.id}`;
    RIVALS[nid] = { ...r, id: nid, stats: scaleStats(r.stats, k) }; // the base rival keeps its own pace elsewhere
    return nid;
  });
}
// ---- end 1.10 Redline

// ---- 1.16 Race Weekends (src/data/weekend.ts): like the Redline fields, outside EVENTS. Each round races the weekend's
// three rivals at that round's pace, a rival on the round that suits their speciality a little quicker.
Object.assign(RIVALS, WEEKEND_RIVALS);
for (const w of WEEKENDS) for (const r of w.rounds) {
  const e = WEEKEND_EVENTS.find((x) => x.id === r.id)!;
  const k = WEEKEND_PACE[r.id] ?? 1;
  e.rivals = e.rivals.map((id) => {
    const nid = `${id}@${r.id}`;
    RIVALS[nid] = { ...RIVALS[id], id: nid, stats: scaleStats(RIVALS[id].stats, k * (RIVAL_SPECIALITY[id] === r.demand ? SPECIALITY_BIAS : 1)) };
    return nid;
  });
}
// ---- end 1.16 Race Weekends

// 1.32 a lookup by id (it was a scan of ~150 events, run thousands of times a second by goals, the HUD and the menus).
// Other modules add events at load (Spec, chapters): a miss rebuilds the index once before giving up. Same precedence
// as before: race events, then Redline/series fields, then Race Weekends.
let eventIndex: Map<string, RaceEvent> | null = null;
let eventIndexSize = -1;
function indexEvents() {
  const m = new Map<string, RaceEvent>();
  for (const list of [WEEKEND_EVENTS, SERIES_EVENTS, EVENTS]) for (const e of list) m.set(e.id, e); // later lists win
  eventIndex = m;
  eventIndexSize = EVENTS.length + SERIES_EVENTS.length + WEEKEND_EVENTS.length;
}
export const eventById = (id: string): RaceEvent => {
  if (!eventIndex || eventIndexSize !== EVENTS.length + SERIES_EVENTS.length + WEEKEND_EVENTS.length) indexEvents();
  let e = eventIndex!.get(id);
  if (!e) { indexEvents(); e = eventIndex!.get(id); }
  if (!e) throw new Error(`Unknown event ${id}`);
  return e;
};

/** Rep bonus for racing an event that wasn't one of your last two (nudges variety instead of one-race grinding). */
export const FRESH_ROUTE_BONUS = 0.75;
export const FRESH_ROUTE_AFTER_RACES = 3;
export const PRECISION_BONUS_PER_PERFECT = 8; // cash per perfect nitro (live only)
export const PRECISION_BONUS_CAP = 16; // two windows per track

// ---------------- Nitro & race sim ----------------
export const RACE = {
  dt: 1 / 60,
  safetyCutoffS: 45,
  nitroDurationS: 1.6,
  nitroAccel: 3.6, // m/s² added during ordinary nitro
  nitroTopMul: 0.14, // +14% top speed during ordinary nitro
  perfectMul: 1.5,
  rivalVariance: 0.012, // ±1.2% seeded variance
  launchTurboMul: 1.45,
  tractionG: 9.81 * 0.82,
  wheelspinKeep: 0.1,
  highwayTopMul: 1.06,
};

// ---------------- Progression safeguards ----------------
export const CATCHUP_EFFORT_THRESHOLD = 150; // active seconds + race completions × RACE_EFFORT
export const RACE_EFFORT = 15;
export const ACTIVE_IDLE_CUTOFF_MS = 45_000; // no input for this long → time no longer counts as active

export const OFFLINE_MAX_S = 8 * 3600;
export const OFFLINE_MIN_S = 120;

export const STARTER_CRATES = 3;

// ---------------- 1.21 Signature parts (src/data/signature.ts; rules in src/core/signature.ts) ----------------
/**
 * Drops: each crate part whose tier was rolled (not a fixed reward: orders, mastery, catch-up, stage parts) has a
 * `chance` of arriving as a signature part of its family, once you own a car whose cap reaches that signature's entry
 * tier. A pity counter makes the `pity`-th eligible crate part in a row a certain one (`firstPity` until the first is
 * found, so the first comes within the first stretch of play). The part keeps its rolled tier
 * (at least `minTier`). Unfound signatures are always picked first. `fitEdge`: the small tiebreak a signature adds to
 * a slot's fit score (core/loadout.fitScore) so the Mechanic never prefers a plain twin of the same tier and quality.
 * Pacing (the scripted player, tests/bot.ts with normal luck, about 10 eligible crate parts a minute once the printer
 * is upgraded): the first one within about 15 minutes of owning the Corsa Rojo; the full fifteen is a long-term goal well past the
 * Sovereign.
 */
export const SIG_DROP = { chance: 0.005, pity: 300, firstPity: 120, minTier: 2, fitEdge: 0.2 };
