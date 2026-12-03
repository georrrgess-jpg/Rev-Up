// 1.29 Apex — dynamic difficulty ("Heat"). Rival stats are fixed per event at load (RIVAL_PACE and friends), while a
// late player keeps getting stronger (T11–T15 parts through Uprates, Tune-ups, signature parts, Build Sheets). Heat is
// a multiplier on top of an event's static pace, worked out when a live race is set up (core/game.startRace →
// RaceSetup.heat → the RaceSim constructor, the one place rival stats are built), from three things:
//   1. Build matching: the build you bring is measured on the event's own course, the way the pace tuners measure a
//      reference build (tests/tune-ladder.test.ts): its time driven clean with Perfect boosts, and driven sloppy
//      (late shifts, no nitro). When the field's deciding rival is slower than a point between the two (HEAT.skill), the
//      field scales up until it is there, so a strong build no longer wins on its own: clean shifts, Perfect boosts and
//      the line decide it. Bounded (HEAT.maxBuild). Cached per event and build (a few short simulations, deterministic).
//   2. Win streak: each live win in a row past the first adds a little (HEAT.streakStep, at most HEAT.streakMax
//      levels); a loss eases it by HEAT.lossEase levels.
//   3. Craft: in a race running hot, the lead rival (two, when hotter) launches clean or great, brakes on time, always
//      defends with a firmer push, and saves one nitro for a fight (core/race.ts heatCraft).
// It never touches the opening game or a first win: Heat is on only in a race you have already won, where the rivals
// shift clean (the Coastal Highway on), in a car whose effective cap is at least HEAT.minCap (a T10 flagship or better).
// Off everywhere else (pace 1, no craft), so the onboarding, the opening ladder, the whole route to the first T10 car and
// every first win (bosses, unlock races, the Tune-up rescue) play exactly as calibrated. Rivals you have beaten come
// back answering the car you bring.
// Pure and deterministic: a function of the save, the event and the car only (no clock, no randomness). A same-seed
// rematch (1.26 Run It Back) reuses the Heat its original race was set up with (HeatSave.last), so it reproduces exactly
// even after the streak moved or the Challenge setting changed.
import { ACTIVE_FAMILIES, CarId, RIVALS, RaceEvent, TUNE_STAGES, carById, eventById } from '../data/tables';
import { LAUNCH_CONTROL } from '../data/circuit';
import { computeLoadout, loadoutWith } from './loadout';
import { rivalShiftFor } from './progression';
import { RaceSim, type RaceSetup, type RacerStats } from './race';
import type { GameState } from './state';
import { carCap } from './uprate';

/** The Challenge setting (Settings): how hard the field answers. Competitive is the default. */
export type Challenge = 'relaxed' | 'competitive' | 'brutal';
export const CHALLENGES: { id: Challenge; label: string; text: string }[] = [
  { id: 'relaxed', label: 'Relaxed', text: 'Rivals race at their usual pace; only a huge build edge is answered' },
  { id: 'competitive', label: 'Competitive', text: 'A fair fight: a good build driven well wins; walkovers get pushed back' },
  { id: 'brutal', label: 'Brutal', text: 'Rivals race like a strong, tuned car: build well and drive clean to win' },
];

/** Saved Heat (optional on the save; core/state migrate cleans it). */
export interface HeatSave {
  /** Live wins in a row in races with Heat on (a loss eases it by HEAT.lossEase). */
  streak: number;
  /** The Challenge setting; absent = 'competitive'. */
  challenge?: Challenge;
  /** 1.34 Live losses in a row per event (cleared by a win there): loss relief. */
  losses?: Record<string, number>;
  /** The Heat the last live race was set up with, keyed by its seed and event: a same-seed rematch reuses it. */
  last?: { id?: number; seed: number; event: string; pace: number; craft: number };
}

/**
 * The tuning (measured with the scripted player: tests/heat.test.ts, and HEATPROBE=1 for the full before/after table):
 * - `skill`: where the field's deciding rival is put, at most, between your build's clean+Perfect time (0) and its
 *   sloppy time (1), plus `slack` seconds (a car at an event's reference build is left as calibrated). At 0.4, a
 *   clean driver with Perfect boosts wins a matched race by a few tenths; late shifts or a wasted boost lose it.
 * - `maxBuild`: the most build matching adds (×). Coastal and Downtown fields against a T13+ car stay beyond reach of
 *   it (they pay the least); the Desert, Summit, Riviera, Neon Skyline and Beyond fields are matched in full.
 * - `target`: the stat edge (buildEdge) the Race hub's Easy / Even label treats as "outclassed" (a cheap hint only).
 * - `streakStep` per streak level (live wins in a row after the first, at most `streakMax`), eased by `lossEase` per loss.
 * - `craftFrom` / `craftFull`: the total pace at which lead-rival craft starts and is full (× `craftScale`).
 */
export const HEAT = {
  /** (1.29, kept for the UI's general line) */
  minCap: 10,
  /** The first races of a new save race as calibrated (1.35: 6, was 3), so a fresh garage finds its feet first. */
  graceRaces: 6,
  /** 1.36 Every field's speed on each level (× rival stats) before anything else: Relaxed and Competitive fields race a
   *  little slower than calibrated, so a strong car wins without perfect shifting (late shifts cost a lot). */
  base: { relaxed: 0.92, competitive: 0.95, brutal: 1 } as Record<Challenge, number>,
  /** Player-build matching: where the deciding rival sits between your own build's clean (0) and sloppy (1) time.
   *  1.35 (much easier): Relaxed only answers a build that would win by miles; Competitive a clear walkover. */
  skill: { relaxed: 2.2, competitive: 1.4, brutal: 0.5 } as Record<Challenge, number>,
  slack: 0.1,
  /**
   * Maxed-build matching (1.33): the same, measured against the car you race as if it were fully built (every slot at
   * the car's tier cap, every Tune-up), driven clean with Perfect boosts. 1.35 (much easier): Relaxed effectively
   * never uses it; Competitive puts the field near a maxed car driven loosely, so a decent build driven well wins;
   * Brutal near a maxed car driven well (no overbuilt parts needed any more, just a strong build and clean driving).
   */
  ideal: { relaxed: 3, competitive: 1.8, brutal: 0.7 } as Record<Challenge, number>,
  /** A race only one car may enter (a one-make race, a single-car Rival Run): the marks move this far toward sloppy. */
  singleCar: { relaxed: 0.3, competitive: 0.35, brutal: 0.2 } as Record<Challenge, number>,
  /** Loss relief: after `reliefAfter` live losses in a row in one race, each further loss moves its marks
   *  `reliefStep` toward sloppy, up to `reliefMax` (a win resets it). 1.35: starts after the first loss, faster. */
  reliefAfter: 1,
  reliefStep: { relaxed: 0.3, competitive: 0.25, brutal: 0.15 } as Record<Challenge, number>,
  reliefMax: { relaxed: 1.5, competitive: 1.4, brutal: 1.0 } as Record<Challenge, number>,
  /** Tiers above the car's cap in the reference build (1.35: none on any level). */
  overTiers: { relaxed: 0, competitive: 0, brutal: 0 } as Record<Challenge, number>,
  /** Nitro charges the reference build boosts with. */
  refCharges: 3,
  maxBuild: { relaxed: 1.1, competitive: 1.35, brutal: 1.8 } as Record<Challenge, number>,
  target: { relaxed: 1.3, competitive: 1.15, brutal: 1.05 } as Record<Challenge, number>,
  streakStep: { relaxed: 0, competitive: 0.003, brutal: 0.008 } as Record<Challenge, number>,
  streakMax: 5,
  lossEase: 3,
  craftFrom: 1.05,
  craftFull: 1.3,
  craftScale: { relaxed: 0, competitive: 0.5, brutal: 1 } as Record<Challenge, number>,
  /** The whole multiplier is never above this. */
  maxPace: 2.0,
};

export const challengeOf = (s: Pick<GameState, 'heat'>): Challenge => s.heat?.challenge ?? 'competitive';
export const streakOf = (s: Pick<GameState, 'heat'>): number => Math.max(0, Math.floor(s.heat?.streak ?? 0));

/** The event a race actually runs (a knockout's next heat; a weekend round is already its own event). */
const racedOf = (s: GameState, e: RaceEvent): RaceEvent => (e.knockout ? eventById(e.knockout.heats[s.knockout?.heat ?? 0]) : e);
/** 1.34 The race actually run now (a knockout's current heat), whose losses loss relief counts. */
export const racedNow = racedOf;

/** 1.33 Heat applies to every race with rivals, first wins included, in every district and car, once the guided first
 *  races of a new save are over (HEAT.graceRaces). */
export function heatOn(s: GameState, e: RaceEvent, _car: CarId = s.activeCar): boolean {
  const r = racedOf(s, e);
  if (!r.rivals.length) return false;
  return (s.stats?.races ?? 0) >= HEAT.graceRaces;
}

/** 1.33 The car you race as if fully built: every active slot at its tier cap (the car's, or the event's part cap),
 *  standard quality, and every Tune-up stage. Overbuilt parts, quality and signature parts are the edge beyond it. */
export function maxedStats(s: GameState, car: CarId, partCap?: number, overTiers = 0, untuned = false): RacerStats {
  const tier = Math.max(1, Math.min(carCap(s, car) + overTiers, partCap ?? 99));
  const over: Partial<Record<(typeof ACTIVE_FAMILIES)[number], { id: number; f: (typeof ACTIVE_FAMILIES)[number]; t: number; q: 'std' }>> = {};
  ACTIVE_FAMILIES.forEach((f, i) => { over[f] = { id: -1 - i, f, t: tier, q: 'std' }; });
  const tuned = untuned ? s : { ...s, tune: { ...(s.tune ?? {}), [car]: TUNE_STAGES } } as GameState;
  return loadoutWith(tuned, car, over as never, partCap, untuned).stats;
}

/** Your build's edge on this field: your top / accel / grip against the best of the field's in each, a geometric
 *  mean (1 = level; 1.3 = 30% ahead). Tune-ups, Build Sheets and signature trade-offs count (core/loadout). */
export function buildEdge(s: GameState, e: RaceEvent, car: CarId = s.activeCar): number {
  const r = racedOf(s, e);
  const rivals = r.rivals.map((id) => RIVALS[id]).filter(Boolean);
  if (!rivals.length) return 1;
  const cap = r.partCap ?? (r.heatOf ? eventById(r.heatOf).partCap : undefined);
  const me = computeLoadout(s, car, undefined, cap).stats;
  const best = (k: 'top' | 'accel' | 'grip') => Math.max(...rivals.map((x) => x.stats[k]));
  return Math.cbrt((me.top / best('top')) * (me.accel / best('accel')) * (me.grip / best('grip')));
}

// ---------------- measuring (cached; deterministic) ----------------

/** The field's scale probe: the deciding rival's time at pace 1 and at PROBE_PACE (no craft), one fixed seed. */
const PROBE_PACE = 1.25;
const PROBE_SEED = 101;
const fieldCache = new Map<string, { t1: number; beta: number }>();
const buildCache = new Map<string, { clean: number; soft: number }>();
/** Cached measurements; the caches only ever hold pure results (cleared by tests that edit the data). */
export function clearHeatCache() { fieldCache.clear(); buildCache.clear(); }

const finishOf = (sim: RaceSim) => { let n = 0; while (!sim.done && n++ < 6000) sim.step(); return sim; };

/** The deciding rival (the winner, or the last one through a heat) of `e` at its static pace, and how its time scales with
 *  a pace multiplier m (time ∝ m^-beta). Independent of the save. */
export function fieldScale(e: RaceEvent): { t1: number; beta: number } {
  const hit = fieldCache.get(e.id);
  if (hit) return hit;
  const at = (pace: number) => {
    const sim = finishOf(new RaceSim({ eventId: e.id, seed: PROBE_SEED, player: { name: 'p', car: 'junker', stats: { top: 300, accel: 40, grip: 9 }, paint: '#fff' },
      nitroCharges: 0, rivalShift: rivalShiftFor(e), analysis: false, practice: false, ...(pace !== 1 ? { heat: { pace, craft: 0 } } : {}) }));
    const ts = sim.racers.filter((r) => !r.isPlayer).map((r) => r.finishTime ?? 99).sort((a, b) => a - b);
    return ts[Math.min(ts.length - 1, (e.advance ?? 1) - 1)];
  };
  const t1 = at(1), t2 = at(PROBE_PACE);
  const out = { t1, beta: Math.max(0.2, Math.log(t1 / t2) / Math.log(PROBE_PACE)) };
  fieldCache.set(e.id, out);
  return out;
}

/** Your build's time on `e`'s course alone: clean shifts with Perfect boosts (two charges), and sloppy (late shifts, no
 *  nitro). A rival never changes the player's own run (no drafting), so a solo run is the race's player time. */
export function buildTimes(e: RaceEvent, car: CarId, stats: RacerStats, charges = 2): { clean: number; soft: number } {
  const key = `${e.id}|${car}|${charges}|${stats.top.toFixed(4)}|${stats.accel.toFixed(4)}|${stats.grip.toFixed(4)}|${JSON.stringify(stats.over ?? null)}|${JSON.stringify(stats.sig ?? null)}`;
  const hit = buildCache.get(key);
  if (hit) return hit;
  const base: RaceSetup = { eventId: e.id, seed: PROBE_SEED, player: { name: 'p', car, stats, paint: '#fff', perfectMul: carById(car).perfectMul }, nitroCharges: charges,
    rivalShift: rivalShiftFor(e), analysis: false, practice: false, solo: true, launch: LAUNCH_CONTROL.cars.includes(car) ? 'perfect' : 'none' };
  const clean = new RaceSim({ ...base, shift: 'clean' });
  let n = 0;
  while (!clean.done && n++ < 6000) {
    if (clean.charges > 0 && clean.player.nitroLeft <= 0) { const { active } = clean.windowState(); if (active && !clean.usedWindows.has(active.segIndex)) clean.tapNitro(); }
    clean.step();
  }
  const soft = finishOf(new RaceSim({ ...base, shift: 'ordinary', nitroCharges: 0, launch: 'none' }));
  const out = { clean: clean.player.finishTime ?? 99, soft: soft.player.finishTime ?? 99 };
  if (buildCache.size > 400) buildCache.clear();
  buildCache.set(key, out);
  return out;
}

/** 1.34 A race's own rules where they differ from its event's (a Rival Run reuses an event under its own rules). */
export interface HeatRules {
  /** Every part runs at most this tier. */
  partCap?: number;
  /** Tune-ups are off (a Rival Run with a part cap). */
  untuned?: boolean;
  /** Only one car may enter. */
  singleCar?: boolean;
}

/** Live losses in a row in this race (loss relief). */
export const lossesIn = (s: Pick<GameState, 'heat'>, eventId: string) => Math.max(0, Math.floor(s.heat?.losses?.[eventId] ?? 0));

export interface Heat {
  on: boolean;
  /** Build matching (×, ≥ 1). */
  build: number;
  /** Win-streak heat (×, ≥ 1). */
  streak: number;
  /** The whole multiplier on the field's stats (≥ 1). */
  pace: number;
  /** Lead-rival race craft, 0..1 (0 = as before). */
  craft: number;
  /** Seconds your build would win by, driven clean with Perfect boosts, before matching (< 0: it would lose). */
  margin: number;
  /** 1.34 Live losses in a row that are easing this race now (0 = none). */
  relief: number;
}

const OFF: Heat = { on: false, build: 1, streak: 1, pace: 1, craft: 0, margin: 0, relief: 0 };

/** The Heat a race would be set up with now. Pure: the save, the event and the car only. */
export function heatFor(s: GameState, e: RaceEvent, car: CarId = s.activeCar, rules: HeatRules = {}): Heat {
  if (!heatOn(s, e, car)) return OFF;
  const ch = challengeOf(s);
  const r = racedOf(s, e);
  const cap = rules.partCap ?? r.partCap ?? (r.heatOf ? eventById(r.heatOf).partCap : undefined);
  const untuned = !!rules.untuned;
  const me = buildTimes(r, car, computeLoadout(s, car, undefined, cap, untuned).stats);
  const mx = buildTimes(r, car, maxedStats(s, car, cap, HEAT.overTiers[ch], untuned), HEAT.refCharges);
  const f = fieldScale(r);
  // 1.34 easing: a one-car race, and loss relief after repeated losses in this race
  const single = rules.singleCar || !!r.carOnly || !!(r.heatOf && eventById(r.heatOf).carOnly) ? HEAT.singleCar[ch] : 0;
  const parentId = r.id; // 1.34 per race run: each knockout heat and weekend round counts its own losses
  const relief = Math.min(HEAT.reliefMax[ch], HEAT.reliefStep[ch] * Math.max(0, lossesIn(s, parentId) - HEAT.reliefAfter));
  const ease = single + relief;
  // the field is put at the harder of two marks: your own build driven well, and a maxed build of this car
  const mine = me.clean + (HEAT.skill[ch] + ease) * Math.max(0, me.soft - me.clean) + HEAT.slack;
  const maxed = mx.clean + (HEAT.ideal[ch] + ease) * Math.max(0, mx.soft - mx.clean);
  const target = Math.min(mine, maxed);
  const build = Math.min(HEAT.maxBuild[ch], Math.max(1, f.t1 > target ? (f.t1 / target) ** (1 / f.beta) : 1));
  const lv = Math.min(HEAT.streakMax, Math.max(0, streakOf(s) - 1));
  const streak = 1 + HEAT.streakStep[ch] * lv;
  const pace = round4(Math.min(HEAT.maxPace, HEAT.base[ch] * build * streak));
  const craft = round4(Math.min(1, Math.max(0, (pace - HEAT.craftFrom) / (HEAT.craftFull - HEAT.craftFrom)) * HEAT.craftScale[ch]));
  return { on: true, build: round4(build), streak: round4(streak), pace, craft, margin: Math.round((f.t1 - me.clean) * 100) / 100, relief: relief > 0 ? lossesIn(s, parentId) : 0 };
}

const round4 = (x: number) => Math.round(x * 1e4) / 1e4;

/** The contract: the multiplier (≥ 1 ⇒ faster rivals) on the event's static pace for a race set up now. */
export function rivalPaceFor(s: GameState, e: RaceEvent, car: CarId = s.activeCar, rules?: HeatRules): number {
  return heatFor(s, e, car, rules).pace;
}

/** What a race setup carries (RaceSetup.heat), or undefined when Heat is off (the setup is then exactly as before). */
export function heatSetup(s: GameState, e: RaceEvent, car: CarId = s.activeCar, rules?: HeatRules): { pace: number; craft: number } | undefined {
  const h = heatFor(s, e, car, rules);
  return Math.abs(h.pace - 1) > 1e-4 || h.craft > 0 ? { pace: h.pace, craft: h.craft } : undefined;
}

// ---------------- the view ----------------

export const HEAT_LABELS = ['Cool', 'Warm', 'Pushing', 'Hot', 'Fierce', 'Flat out'] as const;

export interface HeatView {
  on: boolean;
  /** 0..5 */
  level: number;
  /** "Pushing" */
  label: string;
  /** Compact line for captions: "Rivals: pushing +18%" ('' when cool). */
  short: string;
  /** One line on why this race is hard, e.g. "Your Vortex RS outclasses this field: rivals +18% pace · 3 wins in a row +1%". */
  why: string;
  pace: number;
  streak: number;
}

export const levelOf = (pace: number) => (pace <= 1.0001 ? 0 : pace < 1.06 ? 1 : pace < 1.16 ? 2 : pace < 1.3 ? 3 : pace < 1.5 ? 4 : 5);
const pct = (x: number) => `${Math.round((x - 1) * 100)}%`;

/** What the UI shows. With an event: that race's Heat (and why). Without: the streak and Challenge in general. */
export function heatView(s: GameState, e?: RaceEvent, car: CarId = s.activeCar): HeatView {
  const st = streakOf(s);
  const ch = challengeOf(s);
  if (!e) {
    const lv = Math.min(HEAT.streakMax, Math.max(0, st - 1));
    const pace = 1 + HEAT.streakStep[ch] * lv;
    const on = (s.stats?.races ?? 0) >= HEAT.graceRaces;
    const level = on ? levelOf(pace) : 0;
    return { on, level, label: HEAT_LABELS[level], pace, streak: st,
      short: on && level ? `Heat ${HEAT_LABELS[level].toLowerCase()} · ${st} wins in a row` : '',
      why: on ? `${CHALLENGES.find((c) => c.id === ch)!.label}: ${CHALLENGES.find((c) => c.id === ch)!.text.toLowerCase()}${st > 1 ? ` · ${st} wins in a row: +${pct(pace)}` : ''}` : '' };
  }
  const h = heatFor(s, e, car);
  const level = h.on ? levelOf(h.pace) : 0;
  const bits: string[] = [];
  if (h.build > 1.0001) bits.push(h.margin > 0.05
    ? `your ${carById(car).model} would win by ${h.margin.toFixed(1)}\u00a0s: rivals +${pct(h.build)} pace`
    : `rivals race like a ${ch === 'brutal' ? 'strong, tuned' : ch === 'competitive' ? 'well-built' : 'well-built'} ${carById(car).model}: +${pct(h.build)} pace`);
  if (h.streak > 1.0001) bits.push(`${st} wins in a row: +${pct(h.streak)}`);
  if (h.craft >= 0.5) bits.push('the leaders launch hard and save nitro for you');
  if (h.relief) bits.push(`eased after ${h.relief} losses in a row`);
  const why = bits.length ? cap1(bits.join(' · ')) : h.on ? 'An even field: rivals race at their usual pace' : '';
  return { on: h.on, level, label: HEAT_LABELS[level], pace: h.pace, streak: st,
    short: level ? `Rivals: ${HEAT_LABELS[level].toLowerCase()} +${pct(h.pace)}` : '', why };
}

const cap1 = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

// ---------------- the save ----------------

/** Record a race's Heat at setup (for a same-seed rematch) — called from core/game.startRace. */
export function noteSetup(s: GameState, id: number, seed: number, event: string, h: { pace: number; craft: number } | undefined) {
  s.heat = { ...(s.heat ?? { streak: 0 }), last: { id, seed: seed >>> 0, event, pace: h?.pace ?? 1, craft: h?.craft ?? 0 } };
}

/** The Heat a same-seed rematch reuses, when the last race set up was this seed and event. */
export function rematchHeat(s: GameState, seed: number, event: string): { pace: number; craft: number } | null | undefined {
  const l = s.heat?.last;
  if (!l || l.seed !== seed >>> 0 || l.event !== event) return null; // not a rematch of the last race
  return Math.abs(l.pace - 1) > 1e-4 || l.craft > 0 ? { pace: l.pace, craft: l.craft } : undefined;
}

/** After a committed live race with Heat on: a win builds the streak, a loss (not through) eases it. */
export function onLiveResult(s: GameState, e: RaceEvent, place: number, raced: RaceEvent = e) {
  const hs = s.heat ?? { streak: 0 };
  let n = streakOf(s);
  if (place === 1) n = Math.min(n + 1, HEAT.streakMax + 1 + 4); // (a few wins of headroom above the cap: one loss doesn't drop it all)
  else if (place > (e.advance ?? 1)) n = Math.max(0, n - HEAT.lossEase);
  s.heat = { ...hs, streak: n };
  noteLoss(s, raced.id, place > (raced.advance ?? 1));
}

/** 1.34 Loss relief bookkeeping: a loss in this race adds one, a win (or getting through) clears it. */
export function noteLoss(s: GameState, eventId: string, lost: boolean) {
  const hs = s.heat ?? { streak: 0 };
  const losses = { ...(hs.losses ?? {}) };
  if (lost) losses[eventId] = Math.min(99, (losses[eventId] ?? 0) + 1); else delete losses[eventId];
  s.heat = { ...hs, losses };
  if (!Object.keys(losses).length) delete s.heat.losses;
}

export function setChallenge(s: GameState, c: Challenge) {
  const hs = s.heat ?? { streak: 0 };
  s.heat = { ...hs, challenge: c };
  if (c === 'competitive') delete s.heat.challenge;
}

/** migrate: a well-formed HeatSave, or undefined (an older save simply has none). */
export function cleanHeat(raw: unknown): HeatSave | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  const fin = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
  const out: HeatSave = { streak: fin(r.streak) ? Math.max(0, Math.min(99, Math.floor(r.streak))) : 0 };
  if (r.challenge === 'relaxed' || r.challenge === 'brutal') out.challenge = r.challenge;
  if (r.losses && typeof r.losses === 'object' && !Array.isArray(r.losses)) {
    const ls: Record<string, number> = {};
    for (const [k, v] of Object.entries(r.losses as Record<string, unknown>).slice(0, 400)) if (k.length <= 48 && fin(v) && v > 0) ls[k] = Math.min(99, Math.floor(v));
    if (Object.keys(ls).length) out.losses = ls;
  }
  const l = r.last as Record<string, unknown> | undefined;
  if (l && typeof l === 'object' && fin(l.seed) && typeof l.event === 'string' && l.event.length <= 48 && fin(l.pace) && fin(l.craft)
    && l.pace >= 0.5 && l.pace <= HEAT.maxPace && l.craft >= 0 && l.craft <= 1) {
    out.last = { seed: l.seed >>> 0, event: l.event, pace: l.pace, craft: l.craft };
    if (fin(l.id)) out.last.id = l.id;
  }
  return out;
}
