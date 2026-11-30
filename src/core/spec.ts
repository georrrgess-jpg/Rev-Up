// Spec Challenge rules (1.26, RACEFLOW): the bundled weekly schedule, the loaner setup (built from the challenge's data
// alone, so a new save and an advanced one race exactly the same car), medals and their one-time rewards, the saved
// best per challenge, and the developer's gold ghost. Everything that changes state runs inside Game.transact.
import { SPEC_CHALLENGES, SPEC_EPOCH, SPEC_REWARDS, SPEC_WEEK_DAYS, SpecChallenge, specBadge, specById } from '../data/spec';
import { carById } from '../data/tables';
import type { Family } from '../data/tables';
import { statsFor } from './loadout';
import { RaceSim, type RaceOutcome, type RaceSetup } from './race';
import type { Ghost } from './circuit';
import type { GameEvent } from './events';
import type { GameState, LastResult, Part } from './state';

export { SPEC_CHALLENGES, specById };
export type { SpecChallenge };

/** Per-challenge record: tries, best time, best medal (0–3) and the highest medal already paid. */
export interface SpecRecord { tries: number; best: number | null; medal: number; paid: number }
export type SpecSave = Record<string, SpecRecord>;

const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
/** A well-formed copy of the optional save field (unknown challenges and malformed records dropped), or undefined. */
export function cleanSpec(x: unknown): SpecSave | undefined {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return undefined;
  const out: SpecSave = {};
  for (const [id, r] of Object.entries(x as Record<string, unknown>)) {
    if (!specById(id) || !r || typeof r !== 'object') continue;
    const v = r as Partial<SpecRecord>;
    const medal = isNum(v.medal) ? Math.max(0, Math.min(3, Math.floor(v.medal))) : 0;
    out[id] = {
      tries: isNum(v.tries) ? Math.max(0, Math.floor(v.tries)) : 0,
      best: isNum(v.best) && v.best > 0 ? v.best : null,
      medal,
      paid: isNum(v.paid) ? Math.max(0, Math.min(medal, Math.floor(v.paid))) : 0,
    };
  }
  return Object.keys(out).length ? out : undefined;
}
export function specRecord(s: GameState, id: string): SpecRecord {
  return cleanSpec(s.spec)?.[id] ?? { tries: 0, best: null, medal: 0, paid: 0 };
}

// ---------------- the schedule ----------------

const DAY = 86_400_000;
/** Whole weeks since the schedule began, by the device's local date (negative before it began). */
export function weekIndex(now: number): number {
  const d = new Date(now);
  const today = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const start = Date.UTC(SPEC_EPOCH.y, SPEC_EPOCH.m, SPEC_EPOCH.d);
  return Math.floor((today - start) / DAY / SPEC_WEEK_DAYS);
}
const at = (w: number) => SPEC_CHALLENGES[((w % SPEC_CHALLENGES.length) + SPEC_CHALLENGES.length) % SPEC_CHALLENGES.length];
/** This week's featured challenge. */
export const featuredSpec = (now: number) => at(Math.max(0, weekIndex(now)));
/** Next week's challenge (shown, not playable yet), and the days until it opens. */
export function upcomingSpec(now: number): { c: SpecChallenge; days: number } {
  const w = Math.max(0, weekIndex(now));
  const d = new Date(now);
  const today = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const next = Date.UTC(SPEC_EPOCH.y, SPEC_EPOCH.m, SPEC_EPOCH.d) + (w + 1) * SPEC_WEEK_DAYS * DAY;
  return { c: at(w + 1), days: Math.max(1, Math.round((next - today) / DAY)) };
}
/** Earlier challenges, newest first (each once): still playable, medals still pay once. */
export function specArchive(now: number): SpecChallenge[] {
  const w = Math.max(0, weekIndex(now));
  const cur = featuredSpec(now);
  const out: SpecChallenge[] = [];
  for (let k = w - 1; k >= 0 && out.length < SPEC_CHALLENGES.length - 1; k--) { const c = at(k); if (c !== cur && !out.includes(c)) out.push(c); }
  return out;
}
/** A challenge can be raced: this week's, or one already in the archive. */
export const specPlayable = (id: string, now: number) => featuredSpec(now).id === id || specArchive(now).some((c) => c.id === id);

// ---------------- the loaner and the race ----------------

/** The loaner's stats: its Engine, Tires and Turbo at the challenge tier, standard quality, the car's factory cap, no
 *  Tune-ups, Build Sheet, Uprates or signature parts. Pure: nothing from any save. */
export function loanerStats(c: SpecChallenge) {
  const cap = carById(c.car).cap;
  const part = (f: Family): Part => ({ id: 0, f, t: Math.min(c.tier, cap), q: 'std' });
  return statsFor(c.car, { engine: part('engine'), tires: part('tires'), turbo: part('turbo') }, cap);
}
/** The race setup: identical for every save (the seed is the challenge's own). The live screen shifts by hand. */
export function specSetup(c: SpecChallenge): RaceSetup {
  const cls = carById(c.car);
  return {
    eventId: c.id, seed: c.seed, solo: true, nitroCharges: c.nitro,
    player: { name: 'You', car: c.car, stats: loanerStats(c), paint: cls.paint, perfectMul: cls.perfectMul },
  };
}

/** The developer run: clean shifts, a Perfect boost in every zone it can reach, launch control hit on GO. */
export function devRun(c: SpecChallenge): RaceOutcome {
  const sim = new RaceSim({ ...specSetup(c), shift: 'clean', launch: 'perfect', analysis: false });
  while (!sim.done) {
    if (sim.charges > 0 && sim.player.nitroLeft <= 0 && sim.player.finishTime === null) {
      const { active } = sim.windowState();
      if (active && !sim.usedWindows.has(active.segIndex)) sim.tapNitro();
    }
    sim.step();
  }
  return sim.outcome();
}
const ghosts = new Map<string, Ghost | null>();
/** The gold ghost: the developer run, raced beside you (computed once per session; it never changes). */
export function devGhost(c: SpecChallenge): Ghost | null {
  if (!ghosts.has(c.id)) {
    const o = devRun(c);
    ghosts.set(c.id, o.playerTime && o.trace && o.trace.length >= 2 ? { t: +o.playerTime.toFixed(3), car: c.car, d: o.trace } : null);
  }
  return ghosts.get(c.id) ?? null;
}

export const MEDAL_NAME = ['', 'Bronze', 'Silver', 'Gold'] as const;
/** The medal a time earns (0 none, 1 bronze, 2 silver, 3 gold). */
export function medalFor(c: SpecChallenge, t: number | null): number {
  if (t === null) return 0;
  return t <= c.medals.gold ? 3 : t <= c.medals.silver ? 2 : t <= c.medals.bronze ? 1 : 0;
}
/** The next medal to aim for and its time, or null at gold. */
export function nextMedal(c: SpecChallenge, medal: number): { name: string; time: number } | null {
  if (medal >= 3) return null;
  const k = (['bronze', 'silver', 'gold'] as const)[medal];
  return { name: MEDAL_NAME[medal + 1], time: c.medals[k] };
}
/** What each medal pays, once. */
export function medalReward(c: SpecChallenge, m: number): string {
  if (m === 3) return `${SPEC_REWARDS.gold} scrap + “${specBadge(c)}” badge`;
  return `${m === 2 ? SPEC_REWARDS.silver : SPEC_REWARDS.bronze} scrap`;
}

export interface SpecResult {
  raceId: number;
  specId: string;
  time: number | null;
  medal: number;
  /** Medals reached for the first time in this run (each paid once). */
  newMedals: number[];
  newBest: boolean;
  /** The previous best before this run. */
  prevBest: number | null;
  scrap: number;
  badge: string | null;
}

/** Reserve a Spec Challenge run: the pending race carries the challenge's own seed. Nothing is paid until the finish. */
export function startSpec(s: GameState, id: string, now: number): { ok: true; setup: RaceSetup; raceId: number } | { ok: false; why: string } {
  const c = specById(id);
  if (!c) return { ok: false, why: 'Unknown challenge' };
  if (!specPlayable(id, now)) return { ok: false, why: 'Not open yet' };
  s.raceSeed = (Math.imul(s.raceSeed, 1664525) + 1013904223) >>> 0; // (the run's id only; the race uses c.seed)
  const setup = specSetup(c);
  s.pendingRace = { id: s.raceSeed, eventId: c.id, car: c.car, seed: c.seed, startedAt: now };
  return { ok: true, setup, raceId: s.raceSeed };
}

/** Commit a finished run once: tries, best time and medal, and each new medal's one-time reward. */
export function commitSpec(s: GameState, raceId: number, id: string, o: RaceOutcome, _events: GameEvent[]): { result: SpecResult; last: LastResult } | null {
  const c = specById(id);
  const pr = s.pendingRace;
  if (!c || !pr || pr.id !== raceId || pr.eventId !== id) return null;
  s.pendingRace = null;
  const all = cleanSpec(s.spec) ?? {};
  const rec = all[id] ?? { tries: 0, best: null, medal: 0, paid: 0 };
  const t = o.playerTime;
  const prevBest = rec.best;
  rec.tries++;
  const newBest = t !== null && (rec.best === null || t < rec.best - 1e-9);
  if (newBest) rec.best = +t!.toFixed(3);
  const m = medalFor(c, t);
  const newMedals: number[] = [];
  let scrap = 0;
  let badge: string | null = null;
  for (let k = rec.paid + 1; k <= m; k++) {
    newMedals.push(k);
    scrap += k === 3 ? SPEC_REWARDS.gold : k === 2 ? SPEC_REWARDS.silver : SPEC_REWARDS.bronze;
    if (k === 3) { badge = specBadge(c); if (!s.badges.includes(badge)) s.badges.push(badge); }
  }
  if (m > rec.medal) rec.medal = m;
  rec.paid = Math.max(rec.paid, m);
  if (scrap) s.scrap += scrap;
  all[id] = rec;
  s.spec = all;
  const last: LastResult = {
    raceId, eventId: c.id, place: 1, mode: 'live', time: t, gapText: t !== null ? `${t.toFixed(2)} s` : 'Did not finish',
    cash: 0, rep: 0, crates: 0, precision: 0, firstClear: false, boss: false, perfects: o.perfects, nitroUsed: o.nitroUsed, advice: '',
    medal: m || undefined, newMedals: newMedals.length ? newMedals : undefined,
    standings: o.standings.map((r) => ({ name: r.name, time: r.finishTime, isPlayer: r.isPlayer })),
  };
  return { result: { raceId, specId: id, time: t, medal: m, newMedals, newBest, prevBest, scrap, badge }, last };
}
