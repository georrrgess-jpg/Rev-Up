// 1.16 Race Weekends: rules. A weekend (data/weekend.ts) is three rounds raced in order against the same three rivals.
// Each round's points (by place, + a clean-round bonus) are recorded once per round; points add up over the rounds.
//
//   - A round counts when its live race is committed (inside P.commitRace, which is single-use per race id, so one
//     race can never score twice). The round to race is the first one without a result.
//   - Quick retry: the latest round raced can be raced again until the next round is started. The better of the two
//     results counts (by points, then place); the two are never added. Rivals' points come from the counted race.
//   - After the last round the weekend is settled: the overall place is recorded on the weekend's own event record
//     (`s.events[weekendId]`: a start, a podium for a top 3, a win for first on points) once per run, so a car whose
//     unlock race is the weekend opens as for any unlock race. The weekend's reward pays once, ever (`champion`).
//   - A won weekend can be run again from scratch (`restartWeekend`): the rounds pay their purses again, the reward does not.
//   - Leaving between rounds keeps everything: the state is saved; a race in flight at reload is simply not counted.
//   - Between rounds the player picks a gearing setup (applied to the car's stats for that round only) and may change
//     car and parts in Pit Setup.
import {
  CLEAN_ROUND_POINTS, SetupId, SETUP_ORDER, WEEKENDS, WEEKEND_POINTS, WEEKEND_SETUPS, WeekendDef, WeekendReward, weekendDef,
} from '../data/weekend';
import { BLUEPRINT_FINISHES, CarId, FAMILIES, RIVALS, RaceEvent, carById, eventById, roundCash } from '../data/tables';
import type { GameEvent } from './events';
import type { GameState, LeanOutcome } from './state';

// weekend paints join the Showroom's blueprint finishes (additive; read wherever blueprints are shown)
for (const w of WEEKENDS) if (w.reward.finish && !BLUEPRINT_FINISHES.some((b) => b.name === w.reward.finish!.name)) BLUEPRINT_FINISHES.push(w.reward.finish);

export interface RoundResult {
  /** points scored (place points + clean bonus) and the place */
  me: number;
  place: number;
  clean: boolean;
  /** each field rival's points and place in the counted race, in field order */
  rivals: number[];
  rivalPlaces: number[];
  raceId: number;
  car: CarId;
  setup: SetupId;
  /** times this round was raced in this run (1 + retries) */
  tries: number;
}
export interface WeekendRun {
  /** runs started (a won weekend can be run again) */
  run: number;
  rounds: (RoundResult | null)[];
  /** the gearing picked for the next round */
  setup?: SetupId;
  /** this run's settle already counted a podium / a win on the weekend's record */
  runPodium?: boolean;
  runWon?: boolean;
  /** the reward was paid (once ever) */
  champion?: boolean;
  /** best total points in any finished run */
  best?: number;
}

const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const isSetup = (x: unknown): x is SetupId => typeof x === 'string' && (SETUP_ORDER as string[]).includes(x);

function cleanRound(x: unknown, n: number): RoundResult | null {
  if (!isObj(x)) return null;
  if (!isNum(x.me) || !isNum(x.place) || x.place < 1 || x.place > 4 || !Array.isArray(x.rivals) || x.rivals.length !== n || !x.rivals.every(isNum)) return null;
  const rp = Array.isArray(x.rivalPlaces) && x.rivalPlaces.length === n && x.rivalPlaces.every(isNum) ? (x.rivalPlaces as number[]) : x.rivals.map(() => 4);
  let car: CarId = 'junker';
  try { carById(x.car as CarId); car = x.car as CarId; } catch { /* unknown car id: keep the points */ }
  return { me: x.me, place: x.place, clean: x.clean === true, rivals: [...(x.rivals as number[])], rivalPlaces: [...rp], raceId: isNum(x.raceId) ? x.raceId : 0, car, setup: isSetup(x.setup) ? x.setup : 'balanced', tries: isNum(x.tries) ? Math.max(1, Math.floor(x.tries)) : 1 };
}

/** Old saves have no weekends; a malformed entry or an unknown weekend id is dropped, a malformed round is cleared. */
export function cleanWeekends(raw: unknown): Record<string, WeekendRun> | undefined {
  if (!isObj(raw)) return undefined;
  const out: Record<string, WeekendRun> = {};
  for (const [id, v] of Object.entries(raw)) {
    const def = weekendDef(id);
    if (!def || !isObj(v)) continue;
    const rounds = def.rounds.map((_, i) => (Array.isArray(v.rounds) ? cleanRound(v.rounds[i], def.field.length) : null));
    // rounds are raced in order: anything after a gap is dropped
    const gap = rounds.findIndex((r) => !r);
    if (gap >= 0) for (let i = gap; i < rounds.length; i++) rounds[i] = null;
    const w: WeekendRun = { run: isNum(v.run) ? Math.max(1, Math.floor(v.run)) : 1, rounds };
    if (isSetup(v.setup)) w.setup = v.setup;
    if (v.runPodium === true) w.runPodium = true;
    if (v.runWon === true) w.runWon = true;
    if (v.champion === true) w.champion = true;
    if (isNum(v.best) && v.best >= 0) w.best = v.best;
    out[id] = w;
  }
  return out;
}

const fresh = (def: WeekendDef): WeekendRun => ({ run: 1, rounds: def.rounds.map(() => null) });
/** A weekend's state, repaired and defaulted. A copy: safe for the UI. */
export function readWeekend(s: GameState, id: string): WeekendRun {
  const def = weekendDef(id)!;
  return cleanWeekends({ [id]: s.weekends?.[id] ?? fresh(def) })?.[id] ?? fresh(def);
}
/** The weekend's state inside a transaction (attached to the draft so changes stick). */
function weekendOf(s: GameState, id: string): WeekendRun {
  const w = readWeekend(s, id);
  (s.weekends ??= {})[id] = w;
  return w;
}

/** The first round without a result (rounds.length when every round is done). */
export const nextIndex = (w: WeekendRun) => { const i = w.rounds.findIndex((r) => !r); return i < 0 ? w.rounds.length : i; };
export const isComplete = (w: WeekendRun) => nextIndex(w) >= w.rounds.length;

/** The round the weekend's Race button starts: the next one, or a retry of the last when the run is finished but not
 *  won. Null when this run is won (run it again first). */
export function roundToRace(s: GameState, id: string): string | null {
  const def = weekendDef(id);
  if (!def) return null;
  const w = readWeekend(s, id);
  const n = nextIndex(w);
  if (n < def.rounds.length) return def.rounds[n].id;
  return w.runWon ? null : def.rounds[def.rounds.length - 1].id;
}

/** Can this round be started now? The next round, or (quick retry) the latest round raced while the run is not won. */
export function roundOpen(s: GameState, e: RaceEvent): { ok: boolean; why: string; retry: boolean } {
  const def = e.roundOf ? weekendDef(e.roundOf) : undefined;
  if (!def) return { ok: false, why: 'Not a weekend round', retry: false };
  const w = readWeekend(s, def.id);
  const idx = def.rounds.findIndex((r) => r.id === e.id);
  const n = nextIndex(w);
  if (idx === n) return { ok: true, why: '', retry: false };
  if (idx === n - 1 && !w.runWon) return { ok: true, why: '', retry: true };
  if (idx < n) return { ok: false, why: w.runWon ? `${def.name} won — run it again from its card` : `Round ${n + 1} is next: a round can be retried only until the next one is raced`, retry: false };
  return { ok: false, why: `Race round ${n + 1} first`, retry: false };
}

/** The setup for a weekend's next round: the one picked, else the one that suits that round. */
export function setupOf(s: GameState, id: string): SetupId {
  const w = readWeekend(s, id);
  if (w.setup) return w.setup;
  const def = weekendDef(id)!;
  return def.rounds[Math.min(nextIndex(w), def.rounds.length - 1)].setup;
}

/** Stats for a weekend round with the picked gearing (other races: unchanged). */
export function applySetup<T extends { top: number; accel: number; grip: number }>(s: GameState, eventId: string, stats: T): T {
  const e = eventById(eventId);
  if (!e.roundOf) return stats;
  const g = WEEKEND_SETUPS[setupOf(s, e.roundOf)];
  return { ...stats, top: stats.top * g.top, accel: stats.accel * g.accel, grip: stats.grip * g.grip };
}

export interface StandingRow { name: string; me: boolean; points: number; rounds: (number | null)[]; wins: number; finalPlace: number }
/** Points table, best first (ties: more round wins, then the better place in the latest round raced). */
export function standings(s: GameState, id: string, w: WeekendRun = readWeekend(s, id)): StandingRow[] {
  const def = weekendDef(id)!;
  const last = Math.max(0, nextIndex(w) - 1);
  const rows: StandingRow[] = [
    { name: 'You', me: true, points: 0, rounds: w.rounds.map((r) => r?.me ?? null), wins: 0, finalPlace: w.rounds[last]?.place ?? 4 },
    ...def.field.map((rid, k) => ({ name: RIVALS[rid].name, me: false, points: 0, rounds: w.rounds.map((r) => r?.rivals[k] ?? null), wins: 0, finalPlace: w.rounds[last]?.rivalPlaces[k] ?? 4 })),
  ];
  w.rounds.forEach((r) => {
    if (!r) return;
    if (r.place === 1) rows[0].wins++;
    r.rivalPlaces.forEach((p, k) => { if (p === 1) rows[k + 1].wins++; });
  });
  for (const row of rows) row.points = row.rounds.reduce<number>((a, b) => a + (b ?? 0), 0);
  return rows.sort((a, b) => b.points - a.points || b.wins - a.wins || a.finalPlace - b.finalPlace);
}
export const overallPlace = (s: GameState, id: string, w?: WeekendRun) => standings(s, id, w).findIndex((r) => r.me) + 1;

export const roundPoints = (place: number, clean: boolean) => (WEEKEND_POINTS[place - 1] ?? 0) + (clean ? CLEAN_ROUND_POINTS : 0);

/** Words for a weekend's reward (one line). */
export function rewardText(r: WeekendReward): string {
  const out: string[] = [];
  if (r.car) out.push(`the road to the ${carById(r.car).model}`);
  if (r.part) out.push(`a ${r.part.polished ? 'Polished ' : ''}T${r.part.tier} ${FAMILIES[r.part.family].name}`);
  if (r.finish) out.push(`the ${r.finish.name} paint`);
  out.push(`$${r.cash.toLocaleString('en-US')}${r.crates ? ` and ${r.crates} crates` : ''}`);
  return out.join(' · ');
}

function payReward(s: GameState, def: WeekendDef, events: GameEvent[]) {
  const r = def.reward;
  const cash = roundCash(r.cash);
  s.cash += cash;
  s.stats.earned = (s.stats.earned ?? 0) + cash;
  events.push({ type: 'cash', amount: cash, reason: 'weekend' });
  for (let k = 0; k < (r.crates ?? 0); k++) s.crates.push({ kind: 'std', source: 'boss' });
  if (r.part) {
    // first in the crate queue: it lands on the bench (or the shelf) as soon as there is room — never lost
    s.crates.unshift({ kind: 'targeted', family: r.part.family, tier: r.part.tier, source: 'shop' });
  }
  if (r.finish && !s.blueprints.includes(r.finish.name)) s.blueprints.push(r.finish.name);
}

/** The round result shown on the results screen. */
export interface WeekendRoundInfo {
  weekend: string; name: string; round: number; of: number;
  points: number; place: number; clean: boolean;
  /** false: a retry that did not beat the counted result (its points are not added) */
  counted: boolean; retry: boolean;
  total: number; overall: number; leadBy: number;
  done: boolean; champion: boolean; reward?: string;
}

/**
 * Score a committed live weekend round (called from P.commitRace, before its unlock check). Returns what happened, or
 * undefined for a race that is not a weekend round. Never scores a round out of order, never adds a retry to the
 * counted result, never pays the reward twice.
 */
export function commitRound(s: GameState, e: RaceEvent, o: LeanOutcome, raceId: number, car: CarId, events: GameEvent[]): WeekendRoundInfo | undefined {
  const def = e.roundOf ? weekendDef(e.roundOf) : undefined;
  if (!def) return undefined;
  const w = weekendOf(s, def.id);
  const idx = def.rounds.findIndex((r) => r.id === e.id);
  const n = nextIndex(w);
  const retry = idx === n - 1 && !w.runWon;
  if (idx < 0 || (idx !== n && !retry) || w.rounds.some((r) => r?.raceId === raceId && raceId !== 0)) {
    return { weekend: def.id, name: def.name, round: idx + 1, of: def.rounds.length, points: 0, place: o.place, clean: false, counted: false, retry: false, total: 0, overall: overallPlace(s, def.id, w), leadBy: 0, done: isComplete(w), champion: !!w.runWon };
  }
  const clean = (o.shifts ?? 0) >= 3 && o.shiftsClean === o.shifts;
  const me = roundPoints(o.place, clean);
  // rival places from the finishing order (standings are in place order; names are unique within a field)
  const rivalPlaces = def.field.map((rid) => { const i = o.standings.findIndex((x) => !x.isPlayer && x.name === RIVALS[rid].name); return i < 0 ? 4 : i + 1; });
  const result: RoundResult = { me, place: o.place, clean, rivals: rivalPlaces.map((p) => roundPoints(p, false)), rivalPlaces, raceId, car, setup: setupOf(s, def.id), tries: 1 };
  const old = w.rounds[idx];
  let counted = true;
  if (retry && old) {
    const better = me > old.me || (me === old.me && o.place < old.place);
    if (better) w.rounds[idx] = { ...result, tries: old.tries + 1 };
    else { old.tries++; counted = false; }
  } else w.rounds[idx] = result;
  const done = isComplete(w);
  let champion = false, rewardLine: string | undefined;
  const table = standings(s, def.id, w);
  const overall = table.findIndex((r) => r.me) + 1;
  const myPts = table.find((r) => r.me)!.points;
  const other = table.filter((r) => !r.me)[0]?.points ?? 0;
  if (done && counted) {
    // settle this run on the weekend's own record (the unlock race of a car): once per run for each of start / podium / win
    const rec = (s.events[def.id] ??= { wins: 0, starts: 0, bestPlace: 4, bestTime: null });
    if (!old) rec.starts++;
    rec.bestPlace = Math.min(rec.bestPlace, overall);
    if (overall <= 3 && !w.runPodium) { rec.podiums = (rec.podiums ?? 0) + 1; w.runPodium = true; }
    w.best = Math.max(w.best ?? 0, myPts);
    if (overall === 1 && !w.runWon) {
      rec.wins++;
      w.runWon = true;
      champion = true;
      if (!w.champion) { w.champion = true; payReward(s, def, events); rewardLine = rewardText(def.reward); }
    }
  }
  events.push({ type: 'weekend', id: def.id, round: idx + 1, points: counted ? me : 0, counted, done, champion, ...(rewardLine ? { reward: rewardLine } : {}) });
  return {
    weekend: def.id, name: def.name, round: idx + 1, of: def.rounds.length, points: me, place: o.place, clean, counted, retry: !!old,
    total: myPts, overall, leadBy: overall === 1 ? myPts - other : myPts - table[0].points, done, champion, reward: rewardLine,
  };
}

/** Pick the gearing for the next round. */
export function setSetup(s: GameState, id: string, setup: SetupId): GameEvent[] {
  if (!weekendDef(id) || !isSetup(setup)) return [{ type: 'invalid', reason: 'Unknown setup' }];
  weekendOf(s, id).setup = setup;
  return [];
}

/** Start a won (or finished) weekend again from round 1: standings clear; the reward is never paid again. */
export function restartWeekend(s: GameState, id: string): GameEvent[] {
  const def = weekendDef(id);
  if (!def) return [{ type: 'invalid', reason: 'Unknown weekend' }];
  const w = weekendOf(s, id);
  if (nextIndex(w) === 0) return [];
  if (!isComplete(w)) return [{ type: 'invalid', reason: 'Finish this weekend first (or keep racing it)' }];
  w.rounds = def.rounds.map(() => null);
  w.run++;
  delete w.runPodium;
  delete w.runWon;
  return [];
}


