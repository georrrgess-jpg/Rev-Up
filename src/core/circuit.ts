// Rev Up — Circuit competition rules (Racing and competition workstream): personal-best ghosts, the rival ladder,
// the Heritage Cup class series, skill milestones that pay once, the Race menu's competition summary, and the
// evidence-based explanation of a finish. Pure rules over GameState / RaceOutcome (no DOM); every function that
// changes state is meant to run inside Game.transact.
import { rivalCarModel } from '../data/rivalCars';
import { carCap } from './uprate'; // 1.22 Beyond Ten: the effective cap (factory + Uprates)
import {
  BLUEPRINT_FINISHES, CarId, EVENTS, FAMILIES, Family, RIVALS, RaceEvent, TRACKS, TUNE_STAGES, carById, eventById, roundCash,
} from '../data/tables';
import { drivetrainFor } from '../data/drivetrain';
import {
  CIRCUIT_FINISHES, CircuitPrize, HERITAGE, LADDER, LadderRung, MILESTONES, MilestoneId, RIVAL_PROFILES, SERIES_POINTS,
} from '../data/circuit';
import type { GameEvent } from './events';
import { fitted } from './install';
import { GHOST_STEPS, RaceOutcome, Racer, ShiftRecord } from './race';
import { bestOwnedUpgrade, grantPrize } from './rivalRuns';
import type { GameState } from './state';
import { mph } from './units';
import { RACE } from '../data/tables';
import { LAUNCH_CONTROL } from '../data/circuit';

// Rival and series paints join the Showroom's blueprint finishes (additive, like the Rival Runs paint).
for (const f of [...Object.values(CIRCUIT_FINISHES), { name: 'Giant Killer Red', paint: '#b3122e' }]) {
  if (!BLUEPRINT_FINISHES.some((b) => b.name === f.name)) BLUEPRINT_FINISHES.push(f);
}

// ---------------------------------------------------------------- ghosts

/** A personal-best ghost: finish time, the car, and distance (decimetres) every GHOST_DT seconds. */
export interface Ghost { t: number; car: CarId; d: number[] }
/** Seconds between ghost samples. */
export const GHOST_DT = GHOST_STEPS * RACE.dt;
/** Samples kept at most (45 s, the race cutoff). */
const GHOST_MAX = Math.ceil(RACE.safetyCutoffS / GHOST_DT) + 2;

const isGhost = (g: unknown): g is Ghost => {
  if (!g || typeof g !== 'object') return false;
  const x = g as Ghost;
  return typeof x.t === 'number' && Number.isFinite(x.t) && x.t > 0 && x.t < RACE.safetyCutoffS + 1
    && typeof x.car === 'string' && !!drivetrainFor(x.car) && Array.isArray(x.d) && x.d.length >= 2 && x.d.length <= GHOST_MAX
    && x.d.every((v, i) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && (i === 0 || v >= x.d[i - 1]));
};

/** The saved ghost for an event, or null (a malformed one reads as none). */
export function readGhost(s: GameState, eventId: string): Ghost | null {
  const g = s.ghosts?.[eventId];
  return isGhost(g) ? g : null;
}

/** Drop malformed ghosts and ghosts for events that no longer exist (call on load or before writing). */
export function cleanGhosts(s: GameState): void {
  if (!s.ghosts) return;
  if (typeof s.ghosts !== 'object' || Array.isArray(s.ghosts)) { delete s.ghosts; return; }
  for (const [id, g] of Object.entries(s.ghosts)) if (!isGhost(g) || !EVENTS.some((e) => e.id === id)) delete s.ghosts[id];
}

/** Ghost distance (m) at race time t: linear between samples, then on at its finishing pace to the line. */
export function ghostX(g: Ghost, t: number): number {
  const k = t / GHOST_DT - 1; // sample i is at (i + 1) × GHOST_DT
  if (k <= 0) return Math.max(0, (g.d[0] / 10) * Math.max(0, t / GHOST_DT) ** 2); // launch: from rest
  const i = Math.floor(k);
  if (i >= g.d.length - 1) {
    const n = g.d.length;
    const v = (g.d[n - 1] - g.d[n - 2]) / 10 / GHOST_DT;
    return g.d[n - 1] / 10 + v * (t - n * GHOST_DT);
  }
  return (g.d[i] + (g.d[i + 1] - g.d[i]) * (k - i)) / 10;
}

/** Race time at which the ghost passed distance x (m): the inverse of ghostX. */
export function ghostTimeAt(g: Ghost, x: number): number {
  const dm = x * 10;
  if (dm <= g.d[0]) return Math.sqrt(Math.max(0, dm / Math.max(1e-6, g.d[0]))) * GHOST_DT;
  let lo = 0, hi = g.d.length - 1;
  if (dm >= g.d[hi]) {
    const v = (g.d[hi] - g.d[hi - 1]) / GHOST_DT;
    return (hi + 1) * GHOST_DT + (dm - g.d[hi]) / Math.max(1e-6, v);
  }
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (g.d[m] <= dm) lo = m; else hi = m; }
  return (lo + 1 + (dm - g.d[lo]) / Math.max(1e-6, g.d[hi] - g.d[lo])) * GHOST_DT;
}

/** Live delta against the ghost at the player's position: negative = ahead of your best. */
export const ghostDelta = (g: Ghost, x: number, t: number) => t - ghostTimeAt(g, x);

/** Events that keep a personal-best ghost: the time trials (a run with no rivals and medal times). */
export const keepsGhost = (e: RaceEvent) => !!e.timeAttack;

// ---------------------------------------------------------------- milestones & prizes

const MS = (k: string) => `cx:${k}`;
const done = (s: GameState, k: string) => !!s.stats.milestones[MS(k)];
const mark = (s: GameState, k: string) => { s.stats.milestones[MS(k)] = Math.max(1, Math.round(s.activeS)); };

export function prizeText(p: CircuitPrize): string {
  if (p.kind === 'part') return `T${p.tier} ${FAMILIES[p.family].name} part`;
  if (p.kind === 'paint') return `${p.name} paint`;
  if (p.kind === 'badge') return `“${p.name}” badge${p.cash ? ` and $${p.cash.toLocaleString('en-US')}` : ''}`;
  return `$${p.cash.toLocaleString('en-US')}${p.crates ? ` and ${p.crates} crate${p.crates > 1 ? 's' : ''}` : ''}`;
}

/** Grant a Circuit prize (cash on the usual steps; crates wait to be opened like any race crate). */
export function grantCircuitPrize(s: GameState, p: CircuitPrize, events: GameEvent[]): number {
  let cash = 0;
  if (p.kind === 'part' || p.kind === 'paint') grantPrize(s, p, events);
  else {
    cash = roundCash(p.cash ?? 0);
    if (p.kind === 'badge' && !s.badges.includes(p.name)) s.badges.push(p.name);
    if (p.kind === 'cash') for (let k = 0; k < (p.crates ?? 0); k++) s.crates.push({ kind: 'std', source: 'race' });
  }
  s.cash += cash;
  s.stats.earned = (s.stats.earned ?? 0) + cash;
  return cash;
}

// ---------------------------------------------------------------- the rival ladder

export const rungEvent = (r: LadderRung) => eventById(r.event);
/** A rung is beaten when its rival is (a boss: on the boss list; otherwise you finished ahead of them in its event). */
export function rungBeaten(s: GameState, r: LadderRung): boolean {
  const e = rungEvent(r);
  if (e.boss?.rival === r.rival) return s.bosses.includes(r.rival);
  return done(s, `beat:${r.rival}`) || (s.events[e.id]?.wins ?? 0) > 0;
}
const rungOpen = (s: GameState, r: LadderRung) => {
  const e = rungEvent(r);
  const req = e.requires;
  return (!req.car || s.owned.includes(req.car)) && (!req.afterWin || (s.events[req.afterWin]?.wins ?? 0) > 0)
    && (!req.beatBoss || s.bosses.includes(req.beatBoss));
};
function rungPrizeText(r: LadderRung): string {
  if (r.prize) return prizeText(r.prize);
  const b = rungEvent(r).boss;
  return b ? `${b.reward.blueprint} paint, “${b.reward.badge}” and $${b.reward.cash.toLocaleString('en-US')}` : 'the win purse';
}

// ---------------------------------------------------------------- Heritage Cup

const seriesRounds = () => HERITAGE.rounds.filter((id) => EVENTS.some((e) => e.id === id)).map(eventById);
function seriesWins(s: GameState) { return seriesRounds().filter((e) => (s.events[e.id]?.wins ?? 0) > 0).length; }

// ---------------------------------------------------------------- commit (inside the race's transaction)

export interface CircuitResult {
  raceId: number;
  eventId: string;
  /** Time trial: the ghost raced (its time), the new time's delta to it (negative = faster), a new ghost saved. */
  ghostT: number | null;
  ghostDelta: number | null;
  newGhost: boolean;
  /** Milestones and prizes earned by this race (each pays once). */
  earned: { name: string; prize: string }[];
  cash: number;
  /** The ladder rung this race beat for the first time. */
  rung: string | null;
  ladder: { position: number; of: number };
}

/**
 * Apply the Circuit side of a finished live race exactly once (keyed by raceId): save a faster ghost, mark beaten
 * ladder rivals, pay first-time ladder and series prizes and skill milestones. Call right after the race's own commit
 * (Progression's commitRace) with the full outcome; a stale or repeated raceId changes nothing and returns null.
 */
export function commitCircuit(s: GameState, raceId: number, car: CarId, o: RaceOutcome, events: GameEvent[]): CircuitResult | null {
  const eventId = o.eventId;
  if (!eventId || !EVENTS.some((e) => e.id === eventId)) return null;
  if (s.stats.milestones[MS('last')] === raceId) return null;
  s.stats.milestones[MS('last')] = raceId;
  const e = eventById(eventId);
  cleanGhosts(s);
  const earned: CircuitResult['earned'] = [];
  let cash = 0;
  const pay = (name: string, p: CircuitPrize) => { cash += grantCircuitPrize(s, p, events); earned.push({ name, prize: prizeText(p) }); };
  const ladderBefore = LADDER.filter((r) => rungBeaten(s, r)).length;
  // ---- time trial ghost
  let ghostT: number | null = null, delta: number | null = null, newGhost = false;
  if (keepsGhost(e) && o.playerTime !== null) {
    const old = readGhost(s, e.id);
    ghostT = old?.t ?? null;
    delta = old ? o.playerTime - old.t : null;
    if ((!old || o.playerTime < old.t - 1e-6) && o.trace && o.trace.length >= 2) {
      (s.ghosts ??= {})[e.id] = { t: +o.playerTime.toFixed(3), car, d: o.trace.slice(0, GHOST_MAX) };
      newGhost = true;
    }
    if (old && delta !== null && delta < 0 && !done(s, 'ghost-beaten')) { mark(s, 'ghost-beaten'); pay('Faster than yourself', msPrize('ghost-beaten')); }
  }
  // ---- ladder: beating a non-boss rung rival is recorded by finishing ahead of them
  const me = o.standings.find((r) => r.isPlayer);
  for (const r of LADDER) {
    if (r.event !== e.id && r.event !== e.heatOf) continue;
    const foe = o.standings.find((x) => x.id === r.rival || x.id.startsWith(`${r.rival}@`));
    if (me?.finishTime != null && foe && (foe.finishTime === null || me.finishTime < foe.finishTime)) {
      if (!done(s, `beat:${r.rival}`)) mark(s, `beat:${r.rival}`);
      if (r.prize && !done(s, `rung:${r.rival}`)) { mark(s, `rung:${r.rival}`); pay(`Beat ${RIVALS[r.rival]?.name ?? r.rival}`, r.prize); }
    }
  }
  const ladderAfter = LADDER.filter((r) => rungBeaten(s, r)).length;
  const rung = ladderAfter > ladderBefore ? LADDER.find((r) => (r.event === e.id || r.event === e.heatOf) && rungBeaten(s, r))?.rival ?? null : null;
  // ---- Heritage Cup prizes by round wins
  if (HERITAGE.rounds.includes(e.id)) {
    const wins = seriesWins(s);
    for (const sp of HERITAGE.prizes) if (wins >= sp.wins && !done(s, `series:${sp.wins}`)) { mark(s, `series:${sp.wins}`); pay(`${HERITAGE.name}: ${sp.wins} round wins`, sp.prize); }
    // a giant killer: won against a car that outguns yours on paper
    if (o.place === 1 && me && !done(s, 'giant-killer')) {
      const pv = (r: Racer) => r.stats.top * drivetrainFor(r.car).topScale;
      if (o.standings.some((r) => !r.isPlayer && pv(r) > pv(me) && r.stats.accel * drivetrainFor(r.car).accelScale > me.stats.accel * drivetrainFor(me.car).accelScale)) {
        mark(s, 'giant-killer'); pay('Giant killer', msPrize('giant-killer'));
      }
    }
  }
  // ---- skill milestones
  const shifts = (o.shiftLog ?? []).filter((x) => x.grade !== 'assist');
  const allClean = shifts.length >= 4 && shifts.every((x) => x.grade === 'clean');
  const field = o.standings.length > 1;
  if (o.perfectLaunch && field && !done(s, 'perfect-launch')) { mark(s, 'perfect-launch'); pay('Perfect launch', msPrize('perfect-launch')); }
  if (o.place === 1 && field && allClean && !done(s, 'clean-sweep')) { mark(s, 'clean-sweep'); pay('Clean sweep', msPrize('clean-sweep')); }
  if (o.place === 1 && field && allClean && o.perfects >= 2 && !done(s, 'flawless')) { mark(s, 'flawless'); pay('Flawless', msPrize('flawless')); }
  if (o.launchControl && !done(s, 'launch-control')) { mark(s, 'launch-control'); pay('Launch control', msPrize('launch-control')); }
  return { raceId, eventId: e.id, ghostT, ghostDelta: delta, newGhost, earned, cash, rung, ladder: { position: ladderAfter, of: LADDER.length } };
}
const msPrize = (id: MilestoneId) => MILESTONES.find((m) => m.id === id)!.prize;

// ---------------------------------------------------------------- the Race menu's summary

export interface LadderRungView {
  rival: string; name: string; car: CarId; carModel: string; paint: string;
  /** The rival's personality line and where they are fast (and why). */
  line: string; strength: string; home: string;
  event: string; eventName: string;
  beaten: boolean; open: boolean;
  /** What the open event still needs, when closed. */
  why: string;
  prize: string;
}
export interface SeriesRoundView { event: string; name: string; car: CarId; carModel: string; owned: boolean; bestPlace: number | null; points: number; won: boolean; open: boolean }
export interface TrialView {
  event: string; name: string; track: string; open: boolean;
  best: number | null;
  ghost: { t: number; car: CarId; carModel: string } | null;
  medal: number; // 0 none · 1 bronze · 2 silver · 3 gold
  nextMedal: { name: string; target: number; gap: number | null } | null;
}
export interface CompetitionSummary {
  ladder: { position: number; of: number; rungs: LadderRungView[]; next: LadderRungView | null };
  series: {
    id: string; name: string; rounds: SeriesRoundView[]; points: number; max: number; wins: number;
    next: SeriesRoundView | null;
    nextPrize: { wins: number; text: string; left: number } | null;
  };
  trials: TrialView[];
  milestones: { id: MilestoneId; name: string; text: string; prize: string; done: boolean }[];
}

/** Everything the Race menu needs to show the competition side (see docs in README: Circuit). */
export function competitionSummary(s: GameState): CompetitionSummary {
  const rungs: LadderRungView[] = LADDER.filter((r) => EVENTS.some((e) => e.id === r.event) && RIVALS[r.rival]).map((r) => {
    const rv = RIVALS[r.rival];
    const e = rungEvent(r);
    const prof = RIVAL_PROFILES[r.rival];
    const open = rungOpen(s, r);
    const req = e.requires;
    const why = open ? '' : req.car && !s.owned.includes(req.car) ? `Unlock the ${carById(req.car).model}` : req.afterWin ? `Win ${eventById(req.afterWin).name} first` : req.beatBoss ? `Beat ${RIVALS[req.beatBoss]?.name}` : '';
    return {
      rival: r.rival, name: rv.name, car: rv.car, carModel: rivalCarModel(rv), paint: rv.paint, line: rv.line,
      strength: prof?.strength ?? '', home: prof?.home ?? TRACKS[e.track].name,
      event: e.id, eventName: e.name, beaten: rungBeaten(s, r), open, why, prize: rungPrizeText(r),
    };
  });
  const position = rungs.filter((r) => r.beaten).length;
  const next = rungs.find((r) => !r.beaten && r.open) ?? rungs.find((r) => !r.beaten) ?? null;
  const rounds: SeriesRoundView[] = seriesRounds().map((e) => {
    const rec = s.events[e.id];
    const best = rec && rec.starts > 0 ? rec.bestPlace : null;
    const car = e.carOnly!;
    const owned = s.owned.includes(car);
    const req = e.requires;
    const open = owned && (!req.car || s.owned.includes(req.car)) && (!req.afterWin || (s.events[req.afterWin]?.wins ?? 0) > 0);
    return { event: e.id, name: e.name, car, carModel: carById(car).model, owned, bestPlace: best, points: best ? SERIES_POINTS[best - 1] ?? 0 : 0, won: (rec?.wins ?? 0) > 0, open };
  });
  const wins = rounds.filter((r) => r.won).length;
  const np = HERITAGE.prizes.find((p) => wins < p.wins) ?? null;
  const trials: TrialView[] = EVENTS.filter((e) => keepsGhost(e)).map((e) => {
    const g = readGhost(s, e.id);
    const rec = s.events[e.id];
    const medal = s.medals?.[e.id] ?? 0;
    const ta = e.timeAttack!;
    const req = e.requires;
    const open = (!req.car || s.owned.includes(req.car)) && (!req.afterWin || (s.events[req.afterWin]?.wins ?? 0) > 0) && (!req.beatBoss || s.bosses.includes(req.beatBoss));
    const target = [ta.bronze, ta.silver, ta.gold][medal];
    return {
      event: e.id, name: e.name, track: TRACKS[e.track].name, open, best: rec?.bestTime ?? null,
      ghost: g ? { t: g.t, car: g.car, carModel: carById(g.car).model } : null, medal,
      nextMedal: medal < 3 ? { name: ['Bronze', 'Silver', 'Gold'][medal], target, gap: rec?.bestTime != null ? +(rec.bestTime - target).toFixed(2) : null } : null,
    };
  });
  return {
    ladder: { position, of: rungs.length, rungs, next },
    series: {
      id: HERITAGE.id, name: HERITAGE.name, rounds, wins,
      points: rounds.reduce((a, r) => a + r.points, 0), max: rounds.length * SERIES_POINTS[0],
      next: rounds.find((r) => r.open && !r.won) ?? rounds.find((r) => !r.won) ?? null,
      nextPrize: np ? { wins: np.wins, text: np.text, left: np.wins - wins } : null,
    },
    trials,
    milestones: MILESTONES.map((m) => ({ id: m.id, name: m.name, text: m.text, prize: m.prizeText, done: done(s, m.id) })),
  };
}

// ---------------------------------------------------------------- explaining a finish

/** What a suggestion asks the player to do (the Garage / Race menu can route each kind to its screen). */
export interface FinishAction {
  kind: 'fit' | 'upgrade' | 'tune' | 'shift' | 'boost' | 'launch';
  family?: Family;
  tier?: number;
  car?: CarId;
}
export interface FinishExplanation {
  headline: string;
  reasons: string[];
  suggestion: { text: string; action?: FinishAction };
  /** The rival the finish is measured against (the car ahead, or the one behind after a win), and the margin
   *  (seconds, positive = behind them). Null alone on the road. */
  foe: string | null;
  margin: number | null;
  close: boolean;
  /** 1.17: the single biggest real cause of the finish (what lost it, or what won it), named with its gear or part
   *  of the course. Null when nothing measured stands out. */
  cause: FinishCause | null;
  /** 1.17: "0.12 s": the margin to the car ahead (or behind, after a win), null alone on the road. */
  marginText: string | null;
}

/** 1.17 What decided a finish. `lost` is in seconds (for a win, the seconds it gained). */
export interface FinishCause {
  kind: 'shift' | 'shifts' | 'boost' | 'launch' | 'build' | 'pace' | 'clean';
  /** Short, for the headline: "Late shift into 4th", "Perfect launch". */
  label: string;
  /** One sentence with the numbers and where it happened. */
  detail: string;
  lost: number;
  /** Shifts: the gear shifted into (0 = 1st). */
  gear?: number;
  /** Where on the course (segment index), when known. */
  seg?: number;
}

/** 1.17 Optional per-boost telemetry (the race may report it): where each boost fired and whether it was Perfect. */
interface BoostRecord { t: number; seg?: number; perfect: boolean; late?: boolean }

/** A finish margin: 3 decimals under 0.01 s, 2 under 0.3 s (a close finish), else 1 ("0.12 s", "0.4 s"). */
export function marginText(x: number): string {
  const a = Math.abs(x);
  return `${a.toFixed(a < 0.01 ? 3 : a < 0.3 ? 2 : 1)} s`;
}

const SEG_KIND = (sg: { type: string; radius?: number }) => (sg.radius ? (sg.radius <= 30 ? 'hairpin' : sg.type === 'hwbend' ? 'sweeper' : 'bend') : sg.type === 'launch' ? 'launch' : sg.type === 'highway' ? 'highway' : 'straight');
/** A segment in words: "off the line", "the highway", "the 2nd straight", "the last hairpin". */
export function segmentName(segments: { type: string; radius?: number }[], i: number): string {
  const sg = segments[i];
  if (!sg) return '';
  const kind = SEG_KIND(sg);
  if (kind === 'launch') return 'off the line';
  const same = segments.map((x, j) => (SEG_KIND(x) === kind ? j : -1)).filter((j) => j >= 0);
  const k = same.indexOf(i);
  if (same.length === 1) return `the ${kind}`;
  if (k === same.length - 1) return `the last ${kind}`;
  if (k === 0) return `the first ${kind}`;
  return `the ${ordinal(k + 1)} ${kind}`;
}

/** The segment the player was on at race time t (from the distance trace), or undefined without one. */
function segmentAtTime(o: RaceOutcome, segments: { length: number }[], t: number): number | undefined {
  const tr = o.trace;
  if (!tr?.length) return undefined;
  const x = tr[Math.max(0, Math.min(tr.length - 1, Math.round(t / (GHOST_STEPS * RACE.dt))))] / 10;
  let start = 0;
  for (let i = 0; i < segments.length; i++) {
    if (x < start + segments[i].length || i === segments.length - 1) return i;
    start += segments[i].length;
  }
  return undefined;
}

const GRADE_WORD: Record<string, string> = { late: 'Late', early: 'Early', missed: 'Missed' };

type Zone = 'launch' | 'bends' | 'straights';
const ZONE_FAMILY: Record<Zone, Family> = { launch: 'turbo', bends: 'tires', straights: 'engine' };
const GEARS = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];
const first = (name: string) => name.split(' ')[0];
const sec = (x: number) => `${Math.abs(x).toFixed(Math.abs(x) < 0.01 ? 3 : Math.abs(x) < 0.1 ? 2 : 1)} s`;

/**
 * Why a race ended the way it did, from the race's own data: the time lost or gained against the deciding rival on
 * each kind of segment (launch, bends, straights) next to the stat that governs it, the measured cost of the shifts
 * and the boost timing, and one useful change. Pass the game state for exact part suggestions from what you own.
 */
export function explainFinish(o: RaceOutcome, s?: GameState): FinishExplanation {
  const me = o.standings.find((r) => r.isPlayer);
  const shift = o.shiftLoss ?? 0;
  const boost = o.boostLoss ?? 0;
  const worst = (o.shiftLog ?? []).filter((x) => x.grade !== 'clean' && x.grade !== 'assist').sort((a, b) => b.cost - a.cost)[0] as ShiftRecord | undefined;
  const shiftWhy = worst ? ` — the shift into ${GEARS[worst.into] ?? `gear ${worst.into + 1}`} was ${worst.grade === 'missed' ? 'missed (the box shifted on the limiter)' : worst.grade}` : '';
  const boostWhy = o.nitroUsed === 0 && (o.nitroLeft ?? 0) > 0 ? ` (${o.nitroLeft} nitro unused)` : o.perfects < o.nitroUsed ? ` (${o.perfects} of ${o.nitroUsed} boosts Perfect)` : '';
  const ev = o.eventId ? EVENTS.find((e) => e.id === o.eventId) : undefined;
  const track = ev ? TRACKS[ev.track] : null;
  const car = me?.car;
  const partCap = ev?.partCap ?? (ev?.heatOf ? eventById(ev.heatOf).partCap : undefined);
  const skillReasons: [number, string][] = [];
  if (shift >= 0.05) skillReasons.push([shift, `Shifting cost ${sec(shift)}${shiftWhy}`]);
  if (boost >= 0.05) skillReasons.push([boost, `Boost timing cost ${sec(boost)}${boostWhy}`]);
  // a launch-control car that started without it (measured on the Tempest: about 0.3 s off the line)
  const lcMissed = !!me && LAUNCH_CONTROL.cars.includes(me.car) && !o.launchControl;
  if (lcMissed) skillReasons.push([0.3, 'Launch control wasn’t engaged — about 0.3 s lost off the line']);
  if (!me || me.finishTime === null || !track) {
    return { headline: me?.finishTime == null ? 'Did not finish' : `${me.finishTime.toFixed(2)} s`, reasons: skillReasons.map((r) => r[1]), suggestion: { text: 'Shift on the green and fire nitro inside each boost zone.' }, foe: null, margin: null, close: false, cause: null, marginText: null };
  }
  // 1.17: the skill causes, each named with its gear or place on the course (the headline's "what decided it")
  const skillCauses = skillCausesFor(o, track.segments, shift, boost, lcMissed);
  const st = o.standings;
  const idx = st.indexOf(me);
  const foe = idx > 0 ? st[idx - 1] : st[idx + 1] ?? null;
  // alone on the road (a time trial): the skill losses are the whole story
  if (!foe || foe.finishTime === null) {
    const best = skillReasons.sort((a, b) => b[0] - a[0])[0];
    const cause = skillCauses.sort((a, b) => b.lost - a.lost)[0] ?? null;
    return {
      headline: `${me.finishTime.toFixed(2)} s${cause ? ` · ${cause.label}` : ''}`, reasons: [...(cause ? [cause.detail] : []), ...skillReasons.filter((r) => !dupOfCause(cause, r[1])).map((r) => r[1])].slice(0, 4),
      suggestion: best ? (best[1].startsWith('Shift') ? { text: `Clean shifts are worth ${sec(shift)} on this course: tap SHIFT the moment the light turns green.`, action: { kind: 'shift' } } : { text: `Perfect boosts are worth ${sec(boost)} here: fire nitro inside each boost zone.`, action: { kind: 'boost' } })
        : cleanRunTip(s, car, partCap),
      foe: null, margin: null, close: false, cause, marginText: null,
    };
  }
  const margin = me.finishTime - foe.finishTime; // > 0: behind the foe
  // time lost to the foe on each kind of segment
  const zones: Record<Zone, number> = { launch: 0, bends: 0, straights: 0 };
  let pm = 0, pf = 0;
  track.segments.forEach((sg, i) => {
    const tm = me.splits[i], tf = foe.splits[i];
    if (tm === undefined || tf === undefined) return;
    const z: Zone = sg.type === 'launch' ? 'launch' : sg.radius ? 'bends' : 'straights';
    zones[z] += (tm - pm) - (tf - pf);
    pm = tm; pf = tf;
  });
  const dt = (r: Racer) => drivetrainFor(r.car);
  const statLine = (z: Zone): { mine: string; theirs: string; better: boolean } => {
    if (z === 'bends') return { mine: me.stats.grip.toFixed(2), theirs: foe.stats.grip.toFixed(2), better: foe.stats.grip > me.stats.grip * 1.005 };
    if (z === 'straights') {
      const a = mph(me.stats.top * dt(me).topScale), b = mph(foe.stats.top * dt(foe).topScale);
      return { mine: `${a} mph`, theirs: `${b} mph`, better: b > a };
    }
    const a = me.stats.accel * dt(me).accelScale, b = foe.stats.accel * dt(foe).accelScale;
    return { mine: a.toFixed(1), theirs: b.toFixed(1), better: b > a * 1.005 };
  };
  const label: Record<Zone, string> = {
    launch: 'off the line',
    bends: track.segments.some((x) => x.radius && x.radius <= 30) ? 'the hairpins' : track.segments.some((x) => x.type === 'hwbend') && !track.segments.some((x) => x.type === 'bend') ? 'the sweepers' : 'the bends',
    straights: track.segments.some((x) => x.type === 'highway') ? 'the straights' : 'the straights',
  };
  const statName: Record<Zone, string> = { launch: 'acceleration', bends: 'grip', straights: 'top speed' };
  const fn = first(foe.name);
  const zoneReasons: [number, string, Zone][] = [];
  for (const z of ['launch', 'bends', 'straights'] as Zone[]) {
    const lost = zones[z];
    if (Math.abs(lost) < 0.05) continue;
    const sl = statLine(z);
    const stat = z === 'straights' ? `${sl.mine} vs ${sl.theirs}` : `${statName[z]} ${sl.mine} vs ${fn}’s ${sl.theirs}`;
    zoneReasons.push([lost, lost > 0
      ? `Lost ${sec(lost)} ${z === 'launch' ? '' : 'in '}${label[z]}${sl.better ? `: ${stat}` : ''}`
      : `Gained ${sec(lost)} ${z === 'launch' ? '' : 'in '}${label[z]}${!sl.better ? `: ${stat}` : ''}`, z]);
  }
  // the one bend that cost the most against the foe, with both cars' exit speeds (1.10: names the bend, and only
  // blames grip when the exit speeds and the grip stats both say so)
  const bendIdx = track.segments.map((sg, i) => (sg.radius ? i : -1)).filter((i) => i >= 0);
  let worstBend: { i: number; lost: number; me: number; foe: number } | null = null;
  for (const i of bendIdx) {
    const tm = me.splits[i], tf = foe.splits[i], tm0 = i ? me.splits[i - 1] : 0, tf0 = i ? foe.splits[i - 1] : 0;
    if (tm === undefined || tf === undefined || tm0 === undefined || tf0 === undefined) continue;
    const lost = (tm - tm0) - (tf - tf0);
    const vm = me.splitV?.[i], vf = foe.splitV?.[i];
    if (vm === undefined || vf === undefined) continue;
    if (!worstBend || lost > worstBend.lost) worstBend = { i, lost, me: mph(vm), foe: mph(vf) };
  }
  const bendName = (i: number) => {
    const sg = track.segments[i];
    const k = bendIdx.indexOf(i);
    const kind = sg.radius! <= 30 ? 'hairpin' : sg.type === 'hwbend' ? 'sweeper' : 'bend';
    const same = bendIdx.filter((j) => (track.segments[j].radius! <= 30 ? 'hairpin' : track.segments[j].type === 'hwbend' ? 'sweeper' : 'bend') === kind);
    if (same.length === 1) return `the ${kind}`;
    if (k === bendIdx.length - 1) return `the last ${kind}`;
    if (k === 0) return `the first ${kind}`;
    return `the ${ordinal(same.indexOf(i) + 1)} ${kind}`;
  };
  const gripShort = foe.stats.grip > me.stats.grip * 1.005;
  const bendCase = worstBend && worstBend.lost >= 0.06 && worstBend.foe - worstBend.me >= 1 && gripShort ? worstBend : null;
  let bendLine: [number, string] | null = null;
  if (bendCase) {
    const nm = bendName(bendCase.i);
    // the bend that cost most, right under the bends line (the zone total stays: it carries the grip numbers)
    bendLine = [bendCase.lost * 0.999, `Worst was ${nm}: out at ${bendCase.me} mph vs ${fn}’s ${bendCase.foe}`];
  }
  const close = Math.abs(margin) < 0.3;
  // 1.17: the single biggest real cause, by measured seconds. A loss: the worst shift (named by gear and place), the
  // boost timing, a missed launch control, or the build where the foe really has the better stat (the bend named when
  // its exit speeds say so); with none of those, the foe's pace. A win: where the most time was gained.
  // (a zone's time counts against the build only after the driving losses, which also land in some zone, are taken
  // out: a missed shift on a straight is not a top-speed problem)
  const skillTotal = shift + boost + (lcMissed ? 0.3 : 0);
  const buildZones = zoneReasons.map(([lost, t, z]) => [lost - skillTotal, t, z] as [number, string, Zone])
    .filter(([lost, , z]) => lost >= 0.05 && statLine(z).better && (z !== 'bends' || !!bendCase)).sort((a, b) => b[0] - a[0]);
  const cause = margin > 0
    ? lossCause(skillCauses, buildZones[0], margin, fn)
    : winCause(o, zones, shift, boost, statLine, label);
  function lossCause(sk: FinishCause[], bz: [number, string, Zone] | undefined, m: number, who: string): FinishCause {
    const c: FinishCause[] = [...sk];
    if (bz) {
      const z = bz[2], sl = statLine(z);
      c.push(z === 'bends' && bendCase
        ? { kind: 'build', label: `Slower out of ${bendName(bendCase.i)}`, detail: `${who} took ${sec(bz[0])} out of you in ${label.bends}: out of ${bendName(bendCase.i)} at ${bendCase.me} mph vs ${bendCase.foe} (grip ${sl.mine} vs ${sl.theirs}).`, lost: bz[0], seg: bendCase.i }
        : z === 'bends' ? { kind: 'build', label: `Out-gripped in ${label.bends}`, detail: `${who} took ${sec(bz[0])} out of you in ${label.bends}: grip ${sl.mine} vs ${sl.theirs}.`, lost: bz[0] }
        : z === 'straights' ? { kind: 'build', label: `Down on top speed (${sl.mine} vs ${sl.theirs})`, detail: `${who} took ${sec(bz[0])} out of you on ${label.straights}: ${sl.mine} vs ${sl.theirs} flat out.`, lost: bz[0] }
        : { kind: 'build', label: 'Out-accelerated off the line', detail: `${who} took ${sec(bz[0])} out of you off the line: acceleration ${sl.mine} vs ${sl.theirs}.`, lost: bz[0] });
    }
    const top = c.sort((a, b) => b.lost - a.lost)[0];
    return top ?? { kind: 'pace', label: `${who} quicker here`, detail: `No single mistake: ${who} was ${sec(m)} quicker on this course.`, lost: m };
  }
  const mt = marginText(margin);
  const headline = margin > 0
    ? `${o.place === 2 ? `Lost by ${mt}` : `${mt} behind ${ordinal(o.place - 1)}`} · ${cause.label}`
    : `Won by ${mt} · ${cause.label}`;
  const reasons = [cause.detail, ...[...zoneReasons.map((r) => [Math.abs(r[0]), r[1]] as [number, string]), ...(bendLine ? [bendLine] : []), ...skillReasons.filter((r) => !dupOfCause(cause, r[1]))].sort((a, b) => b[0] - a[0]).map((r) => r[1])].slice(0, 4);
  // the suggestion: the biggest leak the player can fix — a technique, or the part for the zone that lost most where
  // the foe really has the better stat
  // (a grip suggestion needs the corner data too: a bend lost at a lower exit speed, not just a lower grip stat)
  const buildZone = zoneReasons.filter(([lost, , z]) => lost > 0.05 && statLine(z).better && (z !== 'bends' || !!bendCase)).sort((a, b) => b[0] - a[0])[0];
  const buildLost = buildZone?.[0] ?? 0;
  let suggestion: FinishExplanation['suggestion'];
  if (lcMissed && margin > 0 && shift < 0.3 && boost < 0.3) {
    suggestion = { text: `Tap ⚡LAUNCH right on GO: launch control is worth about 0.3 s off the line${margin < 0.3 ? ` — enough to beat ${fn}` : ''}.`, action: { kind: 'launch' } };
  } else if (shift >= 0.1 && shift >= boost && shift >= buildLost * 0.8) {
    suggestion = { text: `Clean shifts alone are worth ${sec(shift)} here${margin > 0 && shift > margin ? ` — enough to beat ${fn}` : ''}: tap SHIFT the moment the light turns green${worst ? `, especially into ${GEARS[worst.into] ?? 'the next gear'}` : ''}.`, action: { kind: 'shift' } };
  } else if (boost >= 0.1 && boost >= buildLost * 0.8) {
    suggestion = { text: `Perfect boosts are worth ${sec(boost)} here${margin > 0 && boost > margin ? ` — enough to beat ${fn}` : ''}: fire nitro inside each boost zone.`, action: { kind: 'boost' } };
  } else if (buildZone && car) {
    const z = buildZone[2];
    const fam: Family = z === 'launch' ? (foe.stats.accel * dt(foe).accelScale > me.stats.accel * dt(me).accelScale ? 'turbo' : 'tires') : ZONE_FAMILY[z];
    const act = buildAction(s, car, fam, partCap);
    const where = `${fn} takes ${sec(buildZone[0])} out of you ${z === 'launch' ? 'off the line' : `in ${label[z]}`}`;
    // a bend backed by its exit speeds leads with it: "Try more grip for the last hairpin (49 mph out, Anouk 51): …"
    const bend = z === 'bends' && bendCase ? `Try more grip for ${bendName(bendCase.i)} (out at ${bendCase.me} mph, ${fn} at ${bendCase.foe})` : null;
    if (act?.kind === 'fit' && s) {
      const up = bestOwnedUpgrade(s, car, fam, partCap);
      const part = `${up?.text ?? `better ${FAMILIES[fam].name}`}${up ? ` (${up.gain})` : ''}`;
      suggestion = { text: bend ? `${bend}: fit the ${part}.` : `Fit the ${part} — ${where}.`, action: act };
    } else if (act?.kind === 'upgrade') suggestion = { text: bend ? `${bend}: a T${act.tier} ${FAMILIES[fam].name} is the most this car runs here — merge or order one.` : `A T${act.tier} ${FAMILIES[fam].name} is the most this car runs here — merge or order one: ${where}.`, action: act };
    else if (act?.kind === 'tune') suggestion = { text: partCap
      ? `${bend ? `${bend}. ` : ''}Your ${FAMILIES[fam].name} is at the T${partCap} stock cap, but Tune-ups count here: each stage is +2% speed, acceleration and grip${bend ? '' : ` — ${where}`}.`
      : `${bend ? `${bend}. ` : ''}Your ${FAMILIES[fam].name} is maxed; a Tune-up stage adds a little everywhere${bend ? '' : ` — ${where}`}.`, action: act };
    else suggestion = { text: partCap
      ? `${bend ?? where}; your car is fully tuned with every part at the T${partCap} stock cap, so clean shifts and Perfect boosts are what's left — or a lighter, grippier car (the base car decides a stock race).`
      : `${bend ?? where}; your build is maxed for this course, so a car that suits it (or Perfect boosts on the exits) is the way through.` };
  } else if (margin <= 0) suggestion = { text: close ? `Defend it next time: ${skillReasons.length ? 'clean shifts and Perfect boosts' : 'the same clean run'} keep ${fn} behind.` : 'A clean, quick run — try a harder event.' };
  else {
    // (only a lever that can still help: a part or a Tune-up when one is left, else the driving or another car)
    const act = car ? buildAction(s, car, 'engine', partCap) : undefined;
    suggestion = act
      ? { text: `${fn} is simply quicker on this course right now; ${act.kind === 'tune' ? `a Tune-up stage${partCap ? ' (they count in stock races)' : ''}` : 'a stronger build'} or a car that suits it closes the gap.`, action: act }
      : { text: `${fn} is simply quicker on this course right now${partCap ? `: your car is fully tuned with every part at the T${partCap} stock cap, so` : '; your build is maxed, so'} clean shifts, Perfect boosts or a car that suits it close the gap.` };
  }
  return { headline, reasons, suggestion, foe: foe.name, margin, close, cause, marginText: mt };
}

/** A skill reason line that says the same as the cause (the cause's own line already carries its numbers). */
const dupOfCause = (c: FinishCause | null, line: string) => !!c && ((c.kind.startsWith('shift') && line.startsWith('Shifting cost')) || (c.kind === 'boost' && line.startsWith('Boost timing cost')) || (c.kind === 'launch' && line.startsWith('Launch control')));

/** "off the line" / "on the 2nd straight" / "in the last hairpin". */
function atSeg(segments: { type: string; radius?: number }[], i: number): string {
  const sg = segments[i];
  if (!sg) return '';
  const nm = segmentName(segments, i);
  return sg.type === 'launch' ? nm : `${sg.radius ? 'in' : 'on'} ${nm}`;
}

const GRADE_HOW: Record<string, string> = { late: 'came late, on the limiter', early: 'came early and bogged', missed: 'was missed (the box shifted on the limiter)' };

/** 1.17 The driving causes of a finish, each with its measured seconds: the worst shift (gear and place on the course),
 *  the boost timing (where, when the race reports its boosts) and a missed launch control. */
function skillCausesFor(o: RaceOutcome, segments: { type: string; length: number; radius?: number; window?: [number, number] }[], shift: number, boost: number, lcMissed: boolean): FinishCause[] {
  const out: FinishCause[] = [];
  const bad = (o.shiftLog ?? []).filter((x) => x.grade === 'late' || x.grade === 'early' || x.grade === 'missed');
  if (shift >= 0.03 && bad.length) {
    const worst = [...bad].sort((a, b) => b.cost - a.cost)[0];
    const gear = GEARS[worst.into] ?? `gear ${worst.into + 1}`;
    const seg = segmentAtTime(o, segments, worst.t);
    const where = seg !== undefined ? ` ${atSeg(segments, seg)}` : '';
    const total = bad.reduce((a, x) => a + Math.max(0, x.cost), 0);
    if (bad.length === 1 || (total > 0 && worst.cost >= total * 0.5)) {
      out.push({ kind: 'shift', label: `${GRADE_WORD[worst.grade]} shift into ${gear}`, gear: worst.into, seg,
        detail: `The shift into ${gear}${where} ${GRADE_HOW[worst.grade]}${bad.length > 1 ? ` — the worst of ${bad.length}; shifting cost ${sec(shift)} in all` : `: ${sec(shift)} lost`}.`, lost: shift });
    } else {
      const grades = new Set(bad.map((x) => x.grade));
      const word = grades.size === 1 ? GRADE_WORD[worst.grade].toLowerCase() : 'off-green';
      out.push({ kind: 'shifts', label: `${bad.length} ${word} shifts`, gear: worst.into, seg,
        detail: `${bad.length} shifts off the green cost ${sec(shift)} — the worst into ${gear}${where}.`, lost: shift });
    }
  }
  if (boost >= 0.03) {
    const log = (o as RaceOutcome & { boostLog?: BoostRecord[] }).boostLog;
    const zones = segments.filter((x) => x.window).length;
    const miss = log?.find((b) => !b.perfect);
    if (o.nitroUsed === 0 && (o.nitroLeft ?? 0) > 0) out.push({ kind: 'boost', label: 'Nitro left unused', detail: `${o.nitroLeft} nitro unused: Perfect boosts were worth ${sec(boost)} here.`, lost: boost });
    else if (miss) {
      const seg = miss.seg ?? segmentAtTime(o, segments, miss.t);
      const when = miss.late === true ? 'late' : miss.late === false ? 'early' : 'outside the zone';
      out.push({ kind: 'boost', label: `Boost fired ${when}${seg !== undefined ? ` ${atSeg(segments, seg)}` : ''}`, seg,
        detail: `A boost fired ${when}${seg !== undefined ? ` ${atSeg(segments, seg)}` : ''}: Perfect boosts were worth ${sec(boost)}.`, lost: boost });
    } else if (o.perfects < o.nitroUsed) out.push({ kind: 'boost', label: 'Boost outside the zone', detail: `${o.perfects} of ${o.nitroUsed} boosts were Perfect: firing each inside its zone was worth ${sec(boost)}.`, lost: boost });
    else out.push({ kind: 'boost', label: o.perfects < zones ? 'A boost zone skipped' : 'Boost timing', detail: `${o.perfects} of ${zones} boost zones used: Perfect boosts in each were worth ${sec(boost)}.`, lost: boost });
  }
  if (lcMissed) out.push({ kind: 'launch', label: 'Launch control missed', detail: 'Launch control wasn’t engaged — about 0.3 s lost off the line.', lost: 0.3, seg: 0 });
  return out;
}

/** 1.17 What won a race: where the most time was gained on the car behind (a Perfect launch, Perfect boosts, top
 *  speed, the bends), else a clean run. */
function winCause(o: RaceOutcome, zones: Record<Zone, number>, shift: number, boost: number,
  statLine: (z: Zone) => { mine: string; theirs: string; better: boolean }, label: Record<Zone, string>): FinishCause {
  const out: FinishCause[] = [];
  const g = (z: Zone) => -zones[z];
  if (g('launch') >= 0.02) out.push({ kind: o.perfectLaunch ? 'launch' : 'build', seg: 0, lost: g('launch'),
    label: o.perfectLaunch ? 'Perfect launch' : o.launchControl ? 'Launch control' : 'Quicker off the line',
    detail: `Gained ${sec(g('launch'))} off the line${o.perfectLaunch ? ': a clean shift into 2nd and first out of the launch' : ''}.` });
  if (g('straights') >= 0.02) {
    const sl = statLine('straights');
    const boosts = o.perfects > 0 && boost < 0.05;
    out.push({ kind: boosts ? 'boost' : 'build', lost: g('straights'),
      label: boosts ? 'Perfect boosts' : !sl.better && sl.mine !== sl.theirs ? `Top speed (${sl.mine} vs ${sl.theirs})` : `Quicker on ${label.straights}`,
      detail: `Gained ${sec(g('straights'))} on ${label.straights}${boosts ? ` with ${o.perfects} Perfect boost${o.perfects > 1 ? 's' : ''}` : ''}.` });
  }
  if (g('bends') >= 0.02) out.push({ kind: 'build', lost: g('bends'), label: `Faster through ${label.bends}`, detail: `Gained ${sec(g('bends'))} in ${label.bends}.` });
  const top = out.sort((a, b) => b.lost - a.lost)[0];
  if (top) return top;
  const clean = (o.shifts ?? 0) >= 3 && o.shiftsClean === o.shifts && shift < 0.05;
  return clean ? { kind: 'clean', label: 'Every shift clean', detail: 'Every shift on the green: nothing given away.', lost: 0 }
    : { kind: 'pace', label: 'Steady run', detail: 'Ahead all the way to the line.', lost: 0 };
}

/** A clean solo run: the next build step if there is one, else say the build is done (never a lever that can't help). */
function cleanRunTip(s: GameState | undefined, car: CarId | undefined, partCap?: number): FinishExplanation['suggestion'] {
  const act = car ? buildAction(s, car, 'engine', partCap) : undefined;
  if (!act) return { text: `A clean run on a ${partCap ? `fully tuned car at the T${partCap} stock cap` : 'maxed build'}: this is the pace of this car here.` };
  return { text: act.kind === 'tune' ? `A clean run: a Tune-up stage is the next step${partCap ? ' (Tune-ups count in stock races)' : ''}.` : 'A clean run: only a stronger build goes faster now.', action: act };
}

/** The build step for a family: fit a better owned part, else reach the car's (or the stock race's) cap, else a Tune-up
 *  stage (1.14: they count in stock-class races too). Undefined when the build is done: nothing left to suggest. */
function buildAction(s: GameState | undefined, car: CarId, family: Family, partCap?: number): FinishAction | undefined {
  if (!s) return { kind: 'upgrade', family, tier: Math.min(carById(car).cap, partCap ?? 99), car };
  if (bestOwnedUpgrade(s, car, family, partCap)) return { kind: 'fit', family, car };
  const cap = Math.min(carCap(s, car), partCap ?? 99);
  const have = fitted(s, car)[family];
  if (!have || have.t < cap) return { kind: 'upgrade', family, tier: cap, car };
  if ((s.tune?.[car] ?? 0) < TUNE_STAGES) return { kind: 'tune', car };
  return undefined;
}

const ordinal = (n: number) => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;
