// Car Mastery — contract between MASTERY (owns this file and implements it) and the Race menu / results (call it).
// Keep these exported signatures stable; MASTERY may add more.
//
// 1.17 rules, kept: every car has a path (src/data/mastery.ts). A committed race in a car advances its steps
// (Game.commitRace / the crew-run settle, in the same transaction as the payout): cumulative steps add up over races
// (crew runs count only for podiums and wins), challenges keep the best single live race.
// 1.18 Mastery Tiers: the path is five ranks (src/data/masteryTiers.ts). Only the current rank's steps track (the
// ranks above are sealed); finishing them ranks the car up and pays the rank's reward once: the car's own pieces
// (kit ids `m-<car>`, fitted at once in a factory slot) plus cash, crates, scrap and, from Gold, a Polished part.
// Each step also pays a small purse. Mastery never gates a car unlock. Nothing here changes performance.
import type { GameEvent } from './events';
import type { GameState, LeanOutcome, MasteryCarRecord, MasteryPathState } from './state';
import type { RaceOutcome, ShiftRecord } from './race';
import { CLOSE_S, LEGACY_FINAL, MASTERY, type Course, type MasteryPath, type MasteryReward, type MasteryStep, type Metric } from '../data/mastery';
import { TIERS, TIER_NAME, TIER_REWARD, masteryItemId, type Tier } from '../data/masteryTiers';
import { ENABLED_CARS, EVENTS, type CarId, type Family, type RaceEvent, TRACKS, carById, eventById, roundCash } from '../data/tables';
import { type KitItem, type KitSlot, kitItem } from '../data/kit';
import { carStyle } from './style';
import { eventUnlocked } from './progression';
import { MPH_PER_MS } from './units';
import type { CarStyle } from '../render/car';

/** The pinned mastery goal (or the active car's next one when nothing is pinned), for the Garage / Race menu. */
export interface MasteryGoalView {
  car: CarId; id: string; title: string; text: string; progress: number; target: number; rewardLabel: string;
  /** 1.18: the step's rank, and where it stands in it ("Gold 2/3": steps done of that rank's steps). */
  tier: Tier; tierLabel: string;
}

// ---------------------------------------------------------------- the paths

export const pathFor = (car: CarId): MasteryPath | undefined => MASTERY[car];
const stepsOf = (p: MasteryPath, t: Tier) => p.steps.filter((st) => st.tier === t);
export const tierIndex = (t: Tier) => TIERS.indexOf(t);

/** Challenges are judged on one live race (the best attempt is kept); the rest add up over races. */
const SKILL = new Set<Metric['k']>(['cleanInRace', 'allClean', 'launchWin', 'topSpeed', 'highShifts', 'boostAtSpeed', 'perfectsInRace', 'winBy', 'win', 'perfectRace']);
export const isSkill = (st: MasteryStep) => SKILL.has(st.metric.k);
/** Cumulative goals a simulated crew run may add to (results, not driving skill). */
const QUICK_OK = new Set<Metric['k']>(['podiums', 'wins', 'eventsPodium']);
export const quickCounts = (st: MasteryStep) => QUICK_OK.has(st.metric.k);
/** Steps that need rivals on the road (a time trial or speed trap has none). */
const NEEDS_RIVALS = new Set<Metric['k']>(['podiums', 'wins', 'close', 'eventsPodium', 'launchWin', 'boostAtSpeed', 'winBy', 'win', 'perfectRace']);
const needsWin = (m: Metric) => m.k === 'wins' || m.k === 'launchWin' || m.k === 'boostAtSpeed' || m.k === 'winBy' || m.k === 'win' || m.k === 'perfectRace'
  || ((m.k === 'allClean' || m.k === 'perfectsInRace') && !!m.win);

// ---------------------------------------------------------------- courses

const trackOf = (e: RaceEvent) => TRACKS[e.track as keyof typeof TRACKS];
/** The kinds of course an event is (from its track): sprint ≤ 700 m, tight-bend (2+ tight bends), long-straight
 *  (500 m+ of highway), long-launch, over 1 km, and stock class. */
export function courseTags(e: RaceEvent): Set<Course> {
  const out = new Set<Course>(['any']);
  const t = trackOf(e);
  if (!t) return out;
  const len = t.segments.reduce((a, g) => a + g.length, 0);
  if (len <= 700) out.add('sprint');
  if (t.segments.filter((g) => g.type === 'bend').length >= 2) out.add('twisty');
  if (t.segments.filter((g) => g.type === 'highway' || g.type === 'hwbend').reduce((a, g) => a + g.length, 0) >= 500) out.add('fast');
  if ((t.segments[0]?.type === 'launch' ? t.segments[0].length : 0) >= 120) out.add('launch');
  if (len >= 1000) out.add('long');
  if (e.partCap ?? (e.heatOf ? eventById(e.heatOf).partCap : undefined)) out.add('stock');
  return out;
}
export const COURSE_NAME: Record<Course, string> = {
  any: 'any race', sprint: 'sprints', twisty: 'tight-bend courses', fast: 'long-straight courses', launch: 'long-launch courses', long: 'courses over 1 km', stock: 'stock-class races',
};

// ---------------------------------------------------------------- one race, as mastery sees it

export interface RaceFacts {
  mode: 'live' | 'quick';
  car: CarId;
  eventId: string;
  /** the event an "at different events" step counts (a heat or weekend round counts as its event) */
  baseId: string;
  tags: Set<Course>;
  place: number;
  rivals: number;
  /** seconds behind the winner (0 when you won), and the winning margin (0 when you lost); null without times */
  behind: number | null;
  margin: number | null;
  shifts: number;
  clean: number;
  log: ShiftRecord[];
  perfects: number;
  perfectLaunch: boolean;
  launchControl: boolean;
  topMph: number;
  boosts: { v: number; perfect: boolean }[];
}

/** Read a committed race (the sim's full outcome, or a crew run's lean one) for mastery. */
export function raceFacts(mode: 'live' | 'quick', car: CarId, eventId: string, o: RaceOutcome | LeanOutcome): RaceFacts {
  const e = eventById(eventId);
  const full = o as RaceOutcome;
  const times = (o.standings as { isPlayer: boolean; finishTime?: number | null; time?: number | null }[]).map((r) => ({ me: r.isPlayer, t: r.finishTime ?? r.time ?? null }));
  const rivalsT = times.filter((r) => !r.me).map((r) => r.t);
  const best = rivalsT.filter((t): t is number => t !== null).sort((a, b) => a - b);
  const mine = o.playerTime;
  const behind = mine === null || !best.length ? null : Math.max(0, mine - best[0]);
  const margin = mine === null || !best.length || o.place !== 1 ? null : best[0] - mine;
  const live = mode === 'live';
  return {
    mode, car, eventId, baseId: e.heatOf ?? e.roundOf ?? e.id, tags: courseTags(e), place: o.place, rivals: rivalsT.length,
    behind, margin,
    shifts: live ? o.shifts ?? 0 : 0, clean: live ? o.shiftsClean ?? 0 : 0, log: live ? full.shiftLog ?? [] : [],
    perfects: live ? o.perfects : 0, perfectLaunch: live && !!full.perfectLaunch, launchControl: live && !!full.launchControl,
    topMph: live ? Math.round((o.topSpeed ?? 0) * MPH_PER_MS) : 0, boosts: live ? (full.boosts ?? []).map((b) => ({ v: b.v, perfect: b.perfect })) : [],
  };
}

const won = (f: RaceFacts) => f.place === 1 && f.rivals > 0;
const allClean = (f: RaceFacts) => f.shifts >= 1 && f.clean === f.shifts;
/** 1.18 a perfect race: the launch, every shift clean, at least one boost and every boost Perfect, the win. */
const perfectRace = (f: RaceFacts, lc?: boolean) => (lc ? f.launchControl : f.perfectLaunch) && allClean(f) && won(f)
  && f.perfects >= 1 && (f.boosts.length ? f.boosts.every((b) => b.perfect) : true);

/** What this race adds to a cumulative step (0 = nothing). */
function countOf(m: Metric, f: RaceFacts): number {
  switch (m.k) {
    case 'cleanShifts': return f.clean;
    case 'perfects': return f.perfects;
    case 'podiums': case 'eventsPodium': return f.rivals > 0 && f.place <= 3 ? 1 : 0;
    case 'wins': return won(f) ? 1 : 0;
    case 'close': return f.rivals > 0 && (f.place === 1 || (f.behind !== null && f.behind < CLOSE_S)) ? 1 : 0;
    case 'perfectLaunches': return f.perfectLaunch ? 1 : 0;
    case 'launchControl': return f.launchControl ? 1 : 0;
    default: return 0;
  }
}

/** A challenge's score in this race (the step is met at score ≥ target; a miss can still show how close it was). */
function scoreOf(m: Metric, target: number, f: RaceFacts): number {
  const hit = (ok: boolean) => (ok ? target : 0);
  switch (m.k) {
    case 'cleanInRace': return f.clean;
    case 'allClean': return hit(allClean(f) && (!m.win || won(f)) && (!m.podium || (f.rivals > 0 && f.place <= 3)) && f.perfects >= (m.perfects ?? 0));
    case 'launchWin': return hit((m.lc ? f.launchControl : f.perfectLaunch) && won(f) && (!m.clean || allClean(f)));
    case 'topSpeed': return f.topMph;
    case 'highShifts': return f.log.filter((s) => s.grade === 'clean' && s.into >= m.gear - 1 && (s.v ?? 0) * MPH_PER_MS >= m.mph).length;
    case 'boostAtSpeed': return hit(won(f) && f.boosts.some((b) => b.perfect && b.v * MPH_PER_MS >= m.mph));
    case 'perfectsInRace': return m.win && !won(f) ? Math.min(f.perfects, target - 1) : f.perfects;
    case 'winBy': return hit(won(f) && (f.margin ?? 0) >= m.s);
    case 'win': return hit(won(f));
    case 'perfectRace': return hit(perfectRace(f, m.lc));
    default: return 0;
  }
}

/** This race is on the step's course (its kind of course, or its one event). */
const onCourse = (st: MasteryStep, f: RaceFacts) => f.tags.has(st.course ?? 'any') && (!st.at || f.baseId === st.at);

// ---------------------------------------------------------------- state views

/** Steps whose progress is a list of events (one entry per counted race; distinct for "at different events"). */
const usesEvents = (st: MasteryStep) => st.metric.k === 'eventsPodium' || !!st.perEvent;
/** Races already counted at this event for a step with a per-event cap. */
const atEvent = (s: GameState, car: CarId, st: MasteryStep, id: string) => (recOf(s, car)?.ev?.[st.id] ?? []).filter((x) => x === id).length;

const readPath = (s: GameState): MasteryPathState => (s.masteryPath ??= { cars: {} });
const recOf = (s: GameState, car: CarId): MasteryCarRecord | undefined => s.masteryPath?.cars?.[car];

/** The ranks this car has reached (their rewards paid), in order. */
export const tiersReached = (s: GameState, car: CarId): Tier[] => (recOf(s, car)?.tiers ?? []).filter((t): t is Tier => (TIERS as readonly string[]).includes(t));
/** The car's highest rank, or null before Bronze. */
export function carTier(s: GameState, car: CarId): Tier | null {
  const t = tiersReached(s, car);
  return t.length ? t[t.length - 1] : null;
}
/** The rank the car is working on now (null when Legend is reached). */
export function currentTier(s: GameState, car: CarId): Tier | null {
  return TIERS[tiersReached(s, car).length] ?? null;
}

export interface StepView {
  step: MasteryStep;
  /** progress toward the target (a count, or the best single race) */
  p: number;
  target: number;
  done: boolean;
  /** 1.18: a rank above the current one: sealed until the rank below it is complete */
  locked: boolean;
  skill: boolean;
  tier: Tier;
}

export function stepViews(s: GameState, car: CarId): StepView[] {
  const path = pathFor(car);
  if (!path) return [];
  const rec = recOf(s, car);
  const done = new Set(rec?.done ?? []);
  const cur = currentTier(s, car);
  const curI = cur ? tierIndex(cur) : TIERS.length;
  return path.steps.map((st) => {
    const d = done.has(st.id);
    const raw = usesEvents(st) ? (rec?.ev?.[st.id]?.length ?? 0) : (rec?.p?.[st.id] ?? 0);
    return { step: st, p: d ? st.target : Math.min(raw, st.target), target: st.target, done: d, locked: !d && tierIndex(st.tier) > curI, skill: isSkill(st), tier: st.tier };
  });
}

/** Steps done / total for a car (Showroom badge), plus its rank and the rank being worked on. */
export function carProgress(s: GameState, car: CarId): { done: number; total: number; tier: Tier | null; next: Tier | null } {
  const v = stepViews(s, car);
  return { done: v.filter((x) => x.done).length, total: v.length, tier: carTier(s, car), next: currentTier(s, car) };
}

/** Steps done / total in one rank. */
export function tierProgress(s: GameState, car: CarId, t: Tier): { done: number; total: number } {
  const v = stepViews(s, car).filter((x) => x.tier === t);
  return { done: v.filter((x) => x.done).length, total: v.length };
}
/** "Gold 2/3". */
export const tierLabel = (s: GameState, car: CarId, t: Tier) => { const p = tierProgress(s, car, t); return `${TIER_NAME[t]} ${p.done}/${p.total}`; };

/** The car's next step to chase: the first open step of its current rank; null when Legend is reached. */
export function nextStep(s: GameState, car: CarId): StepView | null {
  const v = stepViews(s, car);
  return v.find((x) => !x.done && !x.locked) ?? v.find((x) => !x.done) ?? null;
}

/** Player-facing progress ("7/12", "Best 124 of 130 mph"). */
export function progressText(v: StepView): string {
  if (v.done) return 'Done';
  if (v.locked) return `Sealed · opens after ${TIER_NAME[TIERS[tierIndex(v.tier) - 1]]}`;
  if (v.step.metric.k === 'topSpeed') return v.p ? `Best ${v.p} of ${v.target} mph` : `${v.target} mph to reach`;
  if (v.skill && v.target === 1) return 'Not yet';
  return `${v.p}/${v.target}`;
}

// ---------------------------------------------------------------- rewards

const CASH_BY_CAP: Record<number, number> = { 2: 40, 3: 80, 4: 130, 5: 150, 6: 250, 7: 420, 8: 500, 9: 800, 10: 1200 };
/** The cash a reward pays: 60% of the car's home win purse (the first event made for it), times `k`. */
export function rewardCash(car: CarId, k = 1): number {
  const home = EVENTS.find((e) => !e.heatOf && !e.roundOf && (e.carOnly === car || e.requires.car === car));
  const base = car === 'junker' ? EVENTS[0].payout.cash[0] : home ? home.payout.cash[0] : CASH_BY_CAP[carById(car).cap] / 0.6;
  return roundCash(base * 0.6 * k);
}

/** Each step's small purse (a share of the car's home purse, more in the higher ranks). */
const STEP_CASH: Record<Tier, number> = { bronze: 0.5, silver: 0.75, gold: 1, platinum: 1.25, legend: 1.5 };
export const stepReward = (st: MasteryStep): MasteryReward => ({ cash: STEP_CASH[st.tier] });

/** What a rank pays besides its pieces: cash (× the home-purse share), scrap, crates and a Polished part at the car's
 *  own tier from Gold up. */
const TIER_PAY: Record<Tier, MasteryReward & { part?: Family }> = {
  bronze: { cash: 1, crates: 1 },
  silver: { cash: 2, scrap: 20, crates: 1 },
  gold: { cash: 3, crates: 2, part: 'tires' },
  platinum: { cash: 4, scrap: 40, crates: 2, part: 'turbo' },
  legend: { cash: 6, scrap: 60, crates: 3, part: 'engine' },
};
/** The kit slots each rank's reward fills (contract: src/data/masteryTiers.ts TIER_REWARD). */
export const TIER_SLOTS: Record<Tier, KitSlot[]> = {
  bronze: ['badge'], silver: ['underglow', 'caliper'], gold: ['rimfin'], platinum: ['decal', 'flame'], legend: ['leds'],
};
const sigKit = (car: CarId, slot: KitSlot): KitItem | undefined => kitItem(`kit:${slot}:${masteryItemId(car)}`);

export interface TierRewardView {
  tier: Tier;
  kind: typeof TIER_REWARD[Tier];
  /** the car's own pieces (owned and, in a factory slot, fitted when the rank is reached) */
  items: KitItem[];
  /** Legend: the signature paint in the Legend material */
  paint: boolean;
  cash: number;
  scrap: number;
  crates: number;
  part: { family: Family; tier: number } | null;
}

export function tierReward(car: CarId, t: Tier): TierRewardView {
  const pay = TIER_PAY[t];
  return {
    tier: t, kind: TIER_REWARD[t],
    items: TIER_SLOTS[t].map((slot) => sigKit(car, slot)).filter((i): i is KitItem => !!i),
    paint: t === 'legend',
    cash: pay.cash ? rewardCash(car, pay.cash) : 0, scrap: pay.scrap ?? 0, crates: pay.crates ?? 0,
    part: pay.part ? { family: pay.part, tier: carById(car).cap } : null,
  };
}

const FAMILY_NAME: Record<Family, string> = { engine: 'Engine', tires: 'Tires', turbo: 'Turbo', transmission: 'Transmission', aero: 'Aero' };
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
/** The rank's headline ("Patchwork badge", "Patchwork glow + callipers", "Patchwork Legend paint + blades"). */
export function tierItemLabel(car: CarId, t: Tier): string {
  const p = pathFor(car);
  const name = p?.sig.name ?? carById(car).model;
  switch (TIER_REWARD[t]) {
    case 'plate': return `${name} Mastery badge`;
    case 'glow': return `${name} glow + callipers`;
    case 'rims': return `${name} forged rims`;
    case 'livery': return `${name} livery + nitro flame`;
    default: return `${name} Legend paint + light blades`;
  }
}
/** Everything a rank pays, in one line. */
export function tierRewardLabel(car: CarId, t: Tier): string {
  const r = tierReward(car, t);
  const out = [tierItemLabel(car, t)];
  if (r.cash) out.push(`$${r.cash.toLocaleString('en-US')}`);
  if (r.part) out.push(`Polished T${r.part.tier} ${FAMILY_NAME[r.part.family]}`);
  if (r.crates) out.push(plural(r.crates, 'crate'));
  if (r.scrap) out.push(`${r.scrap} scrap`);
  return out.join(' · ');
}
/** The rank reward as ceremony rows (src/ui/masteryCeremony.ts). */
export function ceremonyRewards(car: CarId, t: Tier): { label: string; kind: 'plate' | 'glow' | 'rims' | 'livery' | 'legend' | 'cash' | 'crates' | 'scrap' | 'part' | 'other' }[] {
  const r = tierReward(car, t);
  const rows: ReturnType<typeof ceremonyRewards> = [{ label: tierItemLabel(car, t), kind: r.kind }];
  if (r.cash) rows.push({ label: `$${r.cash.toLocaleString('en-US')}`, kind: 'cash' });
  if (r.part) rows.push({ label: `Polished T${r.part.tier} ${FAMILY_NAME[r.part.family]}`, kind: 'part' });
  if (r.crates) rows.push({ label: plural(r.crates, 'crate'), kind: 'crates' });
  if (r.scrap) rows.push({ label: `${r.scrap} scrap`, kind: 'scrap' });
  if (t === 'legend') rows.push({ label: `“${pathFor(car)?.sig.name ?? ''} Legend” title and showroom aura`, kind: 'other' });
  return rows;
}

/** "$40" (a step's purse; 1.17 signature labels are gone with the per-step pieces). */
export function rewardLabel(car: CarId, r: MasteryReward): string {
  const parts: string[] = [];
  if (r.cash) parts.push(`$${rewardCash(car, r.cash).toLocaleString('en-US')}`);
  if (r.scrap) parts.push(`${r.scrap} scrap`);
  if (r.crates) parts.push(plural(r.crates, 'crate'));
  return parts.join(' · ');
}
/** What finishing this step pays: its purse, and the rank's reward when it is the rank's last open step. */
export function stepRewardLabel(s: GameState, car: CarId, st: MasteryStep): string {
  const base = rewardLabel(car, stepReward(st));
  const left = stepViews(s, car).filter((v) => v.tier === st.tier && !v.done && v.step.id !== st.id).length;
  return left === 0 ? `${base} + ${TIER_NAME[st.tier]}: ${tierItemLabel(car, st.tier)}` : base;
}

function pay(s: GameState, car: CarId, r: MasteryReward) {
  if (r.cash) { const c = rewardCash(car, r.cash); s.cash += c; s.stats.earned = (s.stats.earned ?? 0) + c; }
  if (r.scrap) s.scrap += r.scrap;
  for (let k = 0; k < (r.crates ?? 0); k++) s.crates.push({ kind: 'std', source: 'race' });
}

/** Own a rank's pieces (fitted at once when that slot is still the factory part: a part the player chose stays).
 *  Idempotent: also used to repair a migrated save. */
function grantItems(s: GameState, car: CarId, t: Tier, fit: boolean) {
  for (const it of tierReward(car, t).items) {
    if (!(s.owns ??= []).includes(it.id)) s.owns.push(it.id);
    if (!fit || !s.owned.includes(car)) continue;
    const st = (s.style[car] ??= {});
    if (!st.kit?.[it.slot]) st.kit = { ...(st.kit ?? {}), [it.slot]: it.value };
  }
}

/** Pay a rank's reward (once: the caller records the rank in the same transaction). */
function grantTier(s: GameState, car: CarId, t: Tier) {
  const r = tierReward(car, t);
  grantItems(s, car, t, true);
  if (r.cash) { s.cash += r.cash; s.stats.earned = (s.stats.earned ?? 0) + r.cash; }
  s.scrap += r.scrap;
  for (let k = 0; k < r.crates; k++) s.crates.push({ kind: 'std', source: 'race' });
  if (r.part) s.crates.push({ kind: 'targeted', family: r.part.family, tier: r.part.tier, source: 'race', q: 'polished' });
}

/** The car's Legend look (or a 1.17 Signature look) is earned: its signature paint can be worn. */
export function signatureEarned(s: GameState, car: CarId): boolean {
  return !!pathFor(car) && (tiersReached(s, car).includes('legend') || !!recOf(s, car)?.legacy);
}
/** The car is wearing its signature paint. */
export const signatureWorn = (s: GameState, car: CarId) => !!pathFor(car) && s.paints[car] === pathFor(car)!.sig.paint;

/** The car drawn wearing a rank's reward (for the preview): its current style plus every piece up to that rank
 *  (default: the rank it is working on, or Legend once reached), the Legend paint and material at Legend. */
export function previewLook(s: GameState, car: CarId, t?: Tier): { paint: string; style: CarStyle; tier: Tier } {
  const p = pathFor(car)!;
  const tier = t ?? currentTier(s, car) ?? 'legend';
  const style: CarStyle = { ...carStyle(s, car) };
  const kit = { ...(style.kit ?? {}) };
  for (const tt of TIERS.slice(0, tierIndex(tier) + 1)) for (const it of tierReward(car, tt).items) kit[it.slot] = it.value;
  style.kit = kit;
  style.tier = tier; // the badge in the metal it would be at that rank
  const legend = tier === 'legend';
  if (legend) style.material = 'legend';
  return { paint: legend || signatureEarned(s, car) ? p.sig.paint : s.paints[car] ?? carById(car).paint, style, tier };
}
/** 1.17 name: the full look (Legend). */
export const signatureLook = (s: GameState, car: CarId) => previewLook(s, car, 'legend');

/** Put every earned mastery piece on the car: the rank pieces it owns, and at Legend (or a 1.17 Signature) the
 *  signature paint; the Legend material at Legend. */
export function wearSignature(s: GameState, car: CarId): GameEvent[] {
  const p = pathFor(car);
  if (!p || !s.owned.includes(car)) return [{ type: 'invalid', reason: 'Not available' }];
  const reached = tiersReached(s, car);
  if (!reached.length && !recOf(s, car)?.legacy) return [{ type: 'invalid', reason: `Reach Bronze on the ${carById(car).model} first` }];
  const st = (s.style[car] ??= {});
  for (const t of TIERS) for (const it of tierReward(car, t).items) {
    if ((s.owns ?? []).includes(it.id)) st.kit = { ...(st.kit ?? {}), [it.slot]: it.value };
  }
  if (signatureEarned(s, car)) s.paints[car] = p.sig.paint;
  if (reached.includes('legend')) st.material = 'legend';
  return [];
}

// ---------------------------------------------------------------- applying a race

/** Result lines from the last applied race (read by the results screen through masteryResultLines). */
let lastLines: { o: object | null; eventId: string; lines: { text: string; done?: boolean }[] } = { o: null, eventId: '', lines: [] };
const linesByOutcome = new WeakMap<object, { text: string; done?: boolean }[]>();

const newRec = (): MasteryCarRecord => ({ p: {}, done: [], tiers: [] });

/** Apply one committed race to its car's path. Called inside the race's single-use commit (Game.commitRace and the
 *  crew-run settle), so a repeated commit never counts twice. Returns 'mastery' events for completed steps (with
 *  `rankUp` when the step finished its rank). */
export function applyRace(s: GameState, input: { mode: 'live' | 'quick'; car: CarId; eventId: string; outcome: RaceOutcome | LeanOutcome }): GameEvent[] {
  const path = pathFor(input.car);
  const out: GameEvent[] = [];
  const lines: { text: string; done?: boolean }[] = [];
  const remember = () => {
    lastLines = { o: input.outcome, eventId: input.eventId, lines };
    linesByOutcome.set(input.outcome, lines);
  };
  if (!path) { remember(); return out; }
  const tier = currentTier(s, input.car);
  if (!tier) { remember(); return out; } // Legend: the path is complete
  const f = raceFacts(input.mode, input.car, input.eventId, input.outcome);
  const mp = readPath(s);
  const rec = (mp.cars[input.car] ??= newRec());
  rec.p ??= {};
  rec.tiers ??= [];
  const pinned = mp.pin?.car === input.car ? mp.pin.step : null;
  const progressLines: { text: string; pin: boolean }[] = [];
  const tn = TIER_NAME[tier];
  for (const st of stepsOf(path, tier)) {
    if (rec.done.includes(st.id)) continue;
    if (!onCourse(st, f)) continue;
    if (NEEDS_RIVALS.has(st.metric.k) && f.rivals === 0) continue;
    const skill = isSkill(st);
    if (input.mode === 'quick' && (skill || !quickCounts(st))) continue;
    let now: number;
    let moved = false;
    if (st.metric.k === 'eventsPodium') {
      const list = ((rec.ev ??= {})[st.id] ??= []);
      if (countOf(st.metric, f) && !list.includes(f.baseId)) { list.push(f.baseId); moved = true; }
      now = list.length;
    } else if (st.perEvent) {
      // a long count: at most perEvent races at any one event, so it takes varied racing
      const list = ((rec.ev ??= {})[st.id] ??= []);
      const add = Math.min(countOf(st.metric, f), st.perEvent - list.filter((x) => x === f.baseId).length);
      for (let k = 0; k < add; k++) list.push(f.baseId);
      moved = add > 0;
      now = list.length;
      if (!moved && countOf(st.metric, f) > 0) progressLines.push({ text: `${st.title}: ${eventById(f.baseId).name} has counted ${st.perEvent} times · try another race`, pin: st.id === pinned });
    } else if (skill) {
      const sc = scoreOf(st.metric, st.target, f);
      const was = rec.p[st.id] ?? 0;
      if (sc > was) { rec.p[st.id] = sc; moved = true; }
      now = Math.max(sc, was);
      // a challenge you tried in this race: say how close it was (even without a new best)
      if (!moved && sc > 0 && sc < st.target) progressLines.push({ text: `${st.title}: ${shortProgress(st, sc)} this race · best ${shortProgress(st, was)}`, pin: st.id === pinned });
    } else {
      const inc = countOf(st.metric, f);
      if (inc > 0) { rec.p[st.id] = (rec.p[st.id] ?? 0) + inc; moved = true; }
      now = rec.p[st.id] ?? 0;
    }
    if (now >= st.target) {
      rec.done.push(st.id);
      if (!usesEvents(st)) delete rec.p[st.id];
      if (rec.ev?.[st.id]) delete rec.ev[st.id];
      const r = stepReward(st);
      pay(s, input.car, r);
      const tp = tierProgress(s, input.car, tier);
      const complete = tp.done >= tp.total;
      let reward = rewardLabel(input.car, r);
      if (complete && !rec.tiers.includes(tier)) {
        rec.tiers.push(tier);
        grantTier(s, input.car, tier);
        reward = `${reward} · ${tierRewardLabel(input.car, tier)}`;
      }
      out.push({ type: 'mastery', car: input.car, step: st.id, title: st.title, reward, signature: complete && tier === 'legend', tier, ...(complete ? { rankUp: tier } : {}) });
      lines.push({ text: `${tn} ${tp.done}/${tp.total} · ${st.title} · ${rewardLabel(input.car, r)}`, done: true });
      if (complete) lines.push({ text: `Rank up: ${tn} ${carById(input.car).model} · ${tierRewardLabel(input.car, tier)}`, done: true });
      continue;
    }
    if (moved) progressLines.push({ text: `${tn} · ${st.title} ${shortProgress(st, now)}${st.metric.k === 'cleanShifts' && f.clean ? ` (+${f.clean} clean)` : ''}`, pin: st.id === pinned });
  }
  // the pinned goal moves on to the car's next step once it is done (into the next rank after a rank-up)
  if (mp.pin && mp.pin.car === input.car && rec.done.includes(mp.pin.step)) {
    const nx = nextStep(s, input.car);
    mp.pin = nx ? { car: input.car, step: nx.step.id } : null;
  }
  // 1.17 lead: the pinned goal always gets a line when this race could count for it, even without progress, so a
  // returning player sees what they are chasing and what it asks for ("Gold · Hole Shot · not yet: a perfect launch …")
  if (pinned && !rec.done.includes(pinned) && !progressLines.some((l) => l.pin) && !lines.length) {
    const st = path.steps.find((x) => x.id === pinned);
    if (st && st.tier === tier && onCourse(st, f) && !(input.mode === 'quick' && isSkill(st))) {
      const have = usesEvents(st) ? (rec.ev?.[st.id]?.length ?? 0) : rec.p[st.id] ?? 0;
      progressLines.push({ text: `${tn} · ${st.title} ${shortProgress(st, have)} · ${st.text}`, pin: true });
    }
  }
  progressLines.sort((a, b) => Number(b.pin) - Number(a.pin));
  for (const l of progressLines) if (lines.length < 3) lines.push({ text: l.text });
  remember();
  return out;
}

const shortProgress = (st: MasteryStep, n: number) =>
  st.metric.k === 'topSpeed' ? `${n} of ${st.target} mph` : st.target === 1 && isSkill(st) ? (n >= 1 ? 'done' : 'not yet') : `${Math.min(n, st.target)}/${st.target}`;

// ---------------------------------------------------------------- pin and the one-tap race

/** Pin one goal (one at a time; pinning the pinned goal again unpins it). Saved with the game. */
export function setPin(s: GameState, car: CarId, stepId: string | null): GameEvent[] {
  const mp = readPath(s);
  if (stepId === null) { mp.pin = null; return []; }
  const v = stepViews(s, car).find((x) => x.step.id === stepId);
  if (!v || v.done) return [{ type: 'invalid', reason: 'That step is done' }];
  if (v.locked) return [{ type: 'invalid', reason: `Sealed until ${TIER_NAME[TIERS[tierIndex(v.tier) - 1]]} is complete` }];
  mp.pin = { car, step: stepId };
  return [];
}

const isListedRace = (e: RaceEvent) => !e.heatOf && !e.roundOf && !e.knockout && !e.weekend;
/** The car's level in the event list: the first event made for it (or its district's first). */
function homeIndex(car: CarId): number {
  if (car === 'junker') return 0;
  const i = EVENTS.findIndex((e) => isListedRace(e) && (e.carOnly === car || e.requires.car === car));
  if (i >= 0) return i;
  const d = EVENTS.findIndex((e) => e.district === carById(car).district);
  return Math.max(0, d);
}

/** This event can advance this step when raced in this car (open to the car, the right course, rivals if needed). */
export function eventAdvances(s: GameState, car: CarId, st: MasteryStep, e: RaceEvent): boolean {
  if (!isListedRace(e)) return false;
  if (st.at && e.id !== st.at) return false;
  if (!eventUnlocked({ ...s, activeCar: car }, e).ok) return false;
  if (!courseTags(e).has(st.course ?? 'any')) return false;
  if (NEEDS_RIVALS.has(st.metric.k) && !e.rivals.length) return false;
  if (st.perEvent && atEvent(s, car, st, e.id) >= st.perEvent) return false; // this event has counted its share
  // a Perfect-boost challenge needs that many boost zones on the course
  const m = st.metric;
  const zones = m.k === 'perfectsInRace' ? st.target : m.k === 'allClean' ? m.perfects ?? 0 : m.k === 'boostAtSpeed' || m.k === 'perfectRace' ? 1 : 0;
  if (zones && (trackOf(e)?.segments.filter((g) => g.window).length ?? 0) < zones) return false;
  return true;
}

/** The best race for a step in this car: an open event of the right kind near the car's own level (its class meet
 *  first), one not yet counted for an "at different events" step, a fresh route over a repeat; null when none is open. */
export function raceFor(s: GameState, car: CarId, stepId: string): string | null {
  return rankedRaces(s, car, stepId)[0] ?? null;
}

/** Every open event that can advance this step in this car, best first (raceFor's order). */
export function rankedRaces(s: GameState, car: CarId, stepId: string): string[] {
  const st = pathFor(car)?.steps.find((x) => x.id === stepId);
  if (!st || !s.owned.includes(car)) return [];
  const home = homeIndex(car);
  const counted = new Set(recOf(s, car)?.ev?.[st.id] ?? []);
  const recent = s.recentEvents ?? [];
  const busy = s.pendingQuick?.eventId;
  const cands = EVENTS.map((e, i) => ({ e, i })).filter(({ e }) => e.id !== busy && eventAdvances(s, car, st, e));
  if (!cands.length) return [];
  const winNeeded = needsWin(st.metric);
  const score = ({ e, i }: { e: RaceEvent; i: number }) => {
    let v = Math.abs(i - home) + (i < home ? 0.5 : 0); // the car's own level first; an easier race just below it
    if (e.carOnly === car) v -= 6; // its class meet is made for it
    if (!e.rivals.length) v += 12; // a time trial or speed trap only when nothing else counts
    if (counted.has(e.id)) v += 20;
    if (recent.includes(e.id)) v += 1.5;
    if (winNeeded && s.events[e.id]?.wins) v -= 1; // somewhere it has won before
    return v;
  };
  cands.sort((a, b) => score(a) - score(b));
  return cands.map((c) => c.e.id);
}

/** The pinned goal as a view (null when nothing is pinned or it is no longer open). */
export function pinnedStep(s: GameState): { car: CarId; v: StepView } | null {
  const pin = s.masteryPath?.pin;
  if (!pin || !pathFor(pin.car)) return null;
  const v = stepViews(s, pin.car).find((x) => x.step.id === pin.step);
  if (!v || v.done || v.locked) return null;
  return { car: pin.car, v };
}

const goalView = (s: GameState, car: CarId, v: StepView): MasteryGoalView => ({
  car, id: v.step.id, title: v.step.title, text: v.step.text, progress: v.p, target: v.target, rewardLabel: stepRewardLabel(s, car, v.step),
  tier: v.tier, tierLabel: tierLabel(s, car, v.tier),
});

export function pinnedGoal(s: GameState): MasteryGoalView | null {
  const pin = pinnedStep(s);
  if (pin) return goalView(s, pin.car, pin.v);
  if (!ENABLED_CARS.some((c) => c.id === s.activeCar)) return null;
  const nx = nextStep(s, s.activeCar);
  return nx && !nx.locked ? goalView(s, s.activeCar, nx) : null;
}

/** A short tag when racing this event in the pinned goal's car can advance the pinned goal
 *  ("Advances: Gold 2/3 · Hole Shot"). */
export function advancesPinned(s: GameState, eventId: string): string | null {
  const g = pinnedGoal(s);
  if (!g) return null;
  const st = pathFor(g.car)?.steps.find((x) => x.id === g.id);
  let e: RaceEvent;
  try { e = eventById(eventId); } catch { return null; }
  if (!st || stepViews(s, g.car).find((x) => x.step.id === st.id)?.locked) return null;
  if (!eventAdvances(s, g.car, st, e)) return null;
  // only where the step really fits: a course-specific step on its course kind (its 3 best fits); an "any race" step
  // on its 2 best-fitting events, so the tag points somewhere instead of at every open race
  const top = rankedRaces(s, g.car, st.id).slice(0, (st.course ?? 'any') === 'any' && !st.at ? 2 : 3);
  return top.includes(e.id) ? `Advances: ${g.tierLabel} · ${st.title}` : null;
}

/** Lines for the results screen describing mastery progress made by this race (already applied to the state). */
export function masteryResultLines(_s: GameState, o: RaceOutcome): { text: string; done?: boolean }[] {
  const byO = linesByOutcome.get(o);
  if (byO) return byO;
  if (lastLines.o && (!o?.eventId || o.eventId === lastLines.eventId)) return lastLines.lines;
  return [];
}

// ---------------------------------------------------------------- save migration

const isCount = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && x >= 0;
/** Keep only well-formed mastery records: known cars and steps, finite counts, short event lists, a valid pin, ranks
 *  as a run from Bronze. A 1.17 record (no `tiers`) is moved onto the ranks: its finished steps stay finished, its
 *  counters carry over, the ranks its steps complete are reached without paying their purse again, and a car whose
 *  1.17 Signature look was earned is ranked to Silver and keeps the signature paint (`legacy`). With `state`, every
 *  reached rank's pieces are owned (idempotent repair; nothing is fitted or paid). */
export function cleanMastery(x: unknown, state?: GameState): MasteryPathState | undefined {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return undefined;
  const src = x as { cars?: unknown; pin?: unknown };
  const out: MasteryPathState = { cars: {} };
  if (src.cars && typeof src.cars === 'object' && !Array.isArray(src.cars)) {
    for (const [car, v] of Object.entries(src.cars as Record<string, unknown>)) {
      const path = MASTERY[car as CarId];
      if (!path || !v || typeof v !== 'object' || Array.isArray(v)) continue;
      const ids = new Set(path.steps.map((st) => st.id));
      const r = v as { p?: unknown; ev?: unknown; done?: unknown; tiers?: unknown; legacy?: unknown };
      const rec: MasteryCarRecord = { p: {}, done: [], tiers: [] };
      if (r.p && typeof r.p === 'object') for (const [k, n] of Object.entries(r.p as Record<string, unknown>)) if (ids.has(k) && isCount(n)) rec.p[k] = Math.min(1e6, n);
      if (r.ev && typeof r.ev === 'object') {
        for (const [k, list] of Object.entries(r.ev as Record<string, unknown>)) {
          if (!ids.has(k) || !Array.isArray(list)) continue;
          const ok = list.filter((e): e is string => typeof e === 'string' && e.length > 0 && e.length <= 48);
          const st = path.steps.find((x) => x.id === k)!;
          const l = (st.metric.k === 'eventsPodium' ? [...new Set(ok)] : ok).slice(0, 200);
          if (l.length) (rec.ev ??= {})[k] = l;
        }
      }
      if (Array.isArray(r.done)) rec.done = [...new Set(r.done.filter((d): d is string => typeof d === 'string' && ids.has(d)))];
      if (r.legacy === true) rec.legacy = true;
      const markDone = (t: Tier) => { for (const st of stepsOf(path, t)) if (!rec.done.includes(st.id)) rec.done.push(st.id); };
      if (Array.isArray(r.tiers)) {
        // 1.18 record: the ranks reached, as a run from Bronze (their steps are done: their rewards were paid)
        for (const t of TIERS) { if (!r.tiers.includes(t)) break; rec.tiers!.push(t); markDone(t); }
      } else {
        // 1.17 record: a finished Signature look ranks the car to Silver and keeps its paint
        const fin = LEGACY_FINAL[car as CarId];
        if (fin && rec.done.includes(fin)) { rec.legacy = true; markDone('bronze'); markDone('silver'); }
        for (const t of TIERS) { if (!stepsOf(path, t).every((st) => rec.done.includes(st.id))) break; rec.tiers!.push(t); }
      }
      // a reached rank's progress is finished
      for (const st of path.steps) if (rec.done.includes(st.id)) { delete rec.p[st.id]; if (rec.ev?.[st.id]) delete rec.ev[st.id]; }
      if (rec.ev && !Object.keys(rec.ev).length) delete rec.ev;
      out.cars[car as CarId] = rec;
      if (state) for (const t of rec.tiers!) grantItems(state, car as CarId, t, false);
    }
  }
  const pin = src.pin as { car?: unknown; step?: unknown } | null | undefined;
  if (pin && typeof pin === 'object' && typeof pin.car === 'string' && typeof pin.step === 'string'
    && MASTERY[pin.car as CarId]?.steps.some((st) => st.id === pin.step)) out.pin = { car: pin.car as CarId, step: pin.step };
  return out;
}
