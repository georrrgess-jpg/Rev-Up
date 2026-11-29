// 1.17 Car Mastery — contract between MASTERY (owns this file and implements it) and the Race menu / results (call it).
// Keep these exported signatures stable; MASTERY may add more.
//
// Rules: every car has a path (src/data/mastery.ts). A committed race in a car advances its steps (Game.commitRace /
// the Quick Race settle, in the same transaction as the payout): cumulative steps add up over races (Quick Races count
// only for podiums and wins), challenges keep the best single live race. Every step but the last tracks at once; the
// last (the Signature look) opens when the others are done. A step's reward is paid once, when the step is marked done.
// Mastery never gates a car unlock. Nothing here changes performance.
import type { GameEvent } from './events';
import type { GameState, LeanOutcome, MasteryCarRecord, MasteryPathState } from './state';
import type { RaceOutcome, ShiftRecord } from './race';
import { CLOSE_S, MASTERY, type Course, type MasteryPath, type MasteryReward, type MasteryStep, type Metric } from '../data/mastery';
import { ENABLED_CARS, EVENTS, type CarId, type RaceEvent, TRACKS, carById, eventById, roundCash } from '../data/tables';
import { kitItem } from '../data/kit';
import { carStyle } from './style';
import { eventUnlocked } from './progression';
import { MPH_PER_MS } from './units';
import type { CarStyle } from '../render/car';

/** The pinned mastery goal (or the active car's next one when nothing is pinned), for the Garage / Race menu. */
export interface MasteryGoalView { car: CarId; id: string; title: string; text: string; progress: number; target: number; rewardLabel: string }

// ---------------------------------------------------------------- the paths

export const pathFor = (car: CarId): MasteryPath | undefined => MASTERY[car];
const finalStep = (p: MasteryPath) => p.steps[p.steps.length - 1];

/** Challenges are judged on one live race (the best attempt is kept); the rest add up over races. */
const SKILL = new Set<Metric['k']>(['cleanInRace', 'allClean', 'launchWin', 'topSpeed', 'highShifts', 'boostAtSpeed', 'perfectsInRace', 'winBy', 'win']);
export const isSkill = (st: MasteryStep) => SKILL.has(st.metric.k);
/** Cumulative goals a simulated Quick Race may add to (results, not driving skill). */
const QUICK_OK = new Set<Metric['k']>(['podiums', 'wins', 'eventsPodium']);
export const quickCounts = (st: MasteryStep) => QUICK_OK.has(st.metric.k);
/** Steps that need rivals on the road (a time trial or speed trap has none). */
const NEEDS_RIVALS = new Set<Metric['k']>(['podiums', 'wins', 'close', 'eventsPodium', 'launchWin', 'boostAtSpeed', 'winBy', 'win']);
const needsWin = (m: Metric) => m.k === 'wins' || m.k === 'launchWin' || m.k === 'boostAtSpeed' || m.k === 'winBy' || m.k === 'win'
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

/** Read a committed race (the sim's full outcome, or a Quick Race's lean one) for mastery. */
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
    default: return 0;
  }
}

// ---------------------------------------------------------------- state views

/** Steps whose progress is a list of events (one entry per counted race; distinct for "at different events"). */
const usesEvents = (st: MasteryStep) => st.metric.k === 'eventsPodium' || !!st.perEvent;
/** Races already counted at this event for a step with a per-event cap. */
const atEvent = (s: GameState, car: CarId, st: MasteryStep, id: string) => (recOf(s, car)?.ev?.[st.id] ?? []).filter((x) => x === id).length;

const readPath = (s: GameState): MasteryPathState => (s.masteryPath ??= { cars: {} });
const recOf = (s: GameState, car: CarId): MasteryCarRecord | undefined => s.masteryPath?.cars?.[car];

export interface StepView {
  step: MasteryStep;
  /** progress toward the target (a count, or the best single race) */
  p: number;
  target: number;
  done: boolean;
  /** the last step waits until the others are done */
  locked: boolean;
  skill: boolean;
}

export function stepViews(s: GameState, car: CarId): StepView[] {
  const path = pathFor(car);
  if (!path) return [];
  const rec = recOf(s, car);
  const done = new Set(rec?.done ?? []);
  const fin = finalStep(path);
  const othersDone = path.steps.every((st) => st === fin || done.has(st.id));
  return path.steps.map((st) => {
    const d = done.has(st.id);
    const raw = usesEvents(st) ? (rec?.ev?.[st.id]?.length ?? 0) : (rec?.p?.[st.id] ?? 0);
    return { step: st, p: d ? st.target : Math.min(raw, st.target), target: st.target, done: d, locked: !d && st === fin && !othersDone, skill: isSkill(st) };
  });
}

/** Steps done / total for a car (Showroom badge). */
export function carProgress(s: GameState, car: CarId): { done: number; total: number } {
  const v = stepViews(s, car);
  return { done: v.filter((x) => x.done).length, total: v.length };
}

/** The car's next step to chase: the first open step, else the first locked one; null when the path is complete. */
export function nextStep(s: GameState, car: CarId): StepView | null {
  const v = stepViews(s, car);
  return v.find((x) => !x.done && !x.locked) ?? v.find((x) => !x.done) ?? null;
}

/** Player-facing progress ("7/12", "Best 124 of 130 mph"). */
export function progressText(v: StepView): string {
  if (v.done) return 'Done';
  if (v.locked) return 'Opens after the other steps';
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
const sigKit = (car: CarId, slot: 'underglow' | 'caliper' | 'leds') => kitItem(`kit:${slot}:m-${car}`);

/** "$40 · 1 crate" / "Mudlark glow" / "Mudlark look: paint and callipers". */
export function rewardLabel(car: CarId, r: MasteryReward): string {
  const path = pathFor(car);
  const parts: string[] = [];
  const pieces = (r.kit ?? []).map((k) => sigKit(car, k)).filter(Boolean).map((i) => i!.name);
  if (r.paint && path) parts.push(`${path.sig.name} look: paint${r.kit?.length ? ` + ${(r.kit ?? []).filter((k) => sigKit(car, k)).map((k) => (k === 'caliper' ? 'callipers' : k === 'leds' ? 'light blades' : 'glow')).join(' + ')}` : ''}`);
  else parts.push(...pieces);
  if (r.cash) parts.push(`$${rewardCash(car, r.cash).toLocaleString('en-US')}`);
  if (r.scrap) parts.push(`${r.scrap} scrap`);
  if (r.crates) parts.push(`${r.crates} crate${r.crates > 1 ? 's' : ''}`);
  return parts.join(' · ');
}

/** Pay a step's reward (once: the caller marks the step done in the same transaction). */
function grant(s: GameState, car: CarId, r: MasteryReward) {
  if (r.cash) { const c = rewardCash(car, r.cash); s.cash += c; s.stats.earned = (s.stats.earned ?? 0) + c; }
  if (r.scrap) s.scrap += r.scrap;
  for (let k = 0; k < (r.crates ?? 0); k++) s.crates.push({ kind: 'std', source: 'race' });
  for (const slot of r.kit ?? []) {
    const it = sigKit(car, slot);
    if (!it) continue;
    if (!(s.owns ??= []).includes(it.id)) s.owns.push(it.id);
    // fitted at once when that slot is still the factory part (a part the player chose stays)
    const st = (s.style[car] ??= {});
    if (!st.kit?.[slot] && s.owned.includes(car)) st.kit = { ...(st.kit ?? {}), [slot]: it.value };
  }
}

/** The car's Signature look is earned (its last step is done). */
export function signatureEarned(s: GameState, car: CarId): boolean {
  const p = pathFor(car);
  return !!p && !!recOf(s, car)?.done.includes(finalStep(p).id);
}
/** The car is wearing its signature paint. */
export const signatureWorn = (s: GameState, car: CarId) => !!pathFor(car) && s.paints[car] === pathFor(car)!.sig.paint;

/** The car drawn in its Signature look (for the preview): the current style with the signature paint and every
 *  signature piece fitted. */
export function signatureLook(s: GameState, car: CarId): { paint: string; style: CarStyle } {
  const p = pathFor(car)!;
  const style: CarStyle = { ...carStyle(s, car) };
  const kit = { ...(style.kit ?? {}) };
  for (const slot of ['underglow', 'caliper', 'leds'] as const) { const it = sigKit(car, slot); if (it) kit[slot] = it.value; }
  style.kit = kit;
  return { paint: p.sig.paint, style };
}

/** Put the earned Signature look on the car: its paint and every signature piece owned. */
export function wearSignature(s: GameState, car: CarId): GameEvent[] {
  const p = pathFor(car);
  if (!p || !s.owned.includes(car)) return [{ type: 'invalid', reason: 'Not available' }];
  if (!signatureEarned(s, car)) return [{ type: 'invalid', reason: `Finish the ${carById(car).model} mastery path first` }];
  s.paints[car] = p.sig.paint;
  const st = (s.style[car] ??= {});
  for (const slot of ['underglow', 'caliper', 'leds'] as const) {
    const it = sigKit(car, slot);
    if (it && (s.owns ?? []).includes(it.id)) st.kit = { ...(st.kit ?? {}), [slot]: it.value };
  }
  return [];
}

// ---------------------------------------------------------------- applying a race

/** Result lines from the last applied race (read by the results screen through masteryResultLines). */
let lastLines: { o: object | null; eventId: string; lines: { text: string; done?: boolean }[] } = { o: null, eventId: '', lines: [] };
const linesByOutcome = new WeakMap<object, { text: string; done?: boolean }[]>();

/** Apply one committed race to its car's path. Called inside the race's single-use commit (Game.commitRace and the
 *  Quick Race settle), so a repeated commit never counts twice. Returns 'mastery' events for completed steps. */
export function applyRace(s: GameState, input: { mode: 'live' | 'quick'; car: CarId; eventId: string; outcome: RaceOutcome | LeanOutcome }): GameEvent[] {
  const path = pathFor(input.car);
  const out: GameEvent[] = [];
  const lines: { text: string; done?: boolean }[] = [];
  const remember = () => {
    lastLines = { o: input.outcome, eventId: input.eventId, lines };
    linesByOutcome.set(input.outcome, lines);
  };
  if (!path) { remember(); return out; }
  const f = raceFacts(input.mode, input.car, input.eventId, input.outcome);
  const mp = readPath(s);
  const rec = (mp.cars[input.car] ??= { p: {}, done: [] });
  rec.p ??= {};
  const fin = finalStep(path);
  const pinned = mp.pin?.car === input.car ? mp.pin.step : null;
  const progressLines: { text: string; pin: boolean }[] = [];
  for (const st of path.steps) {
    if (rec.done.includes(st.id)) continue;
    if (st === fin && !path.steps.every((x) => x === fin || rec.done.includes(x.id))) continue; // opens last
    if (!f.tags.has(st.course ?? 'any')) continue;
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
      grant(s, input.car, st.reward);
      const reward = rewardLabel(input.car, st.reward);
      out.push({ type: 'mastery', car: input.car, step: st.id, title: st.title, reward, signature: st === fin });
      lines.push({ text: `${st === fin ? 'Signature look earned' : 'Mastery'}: ${st.title} · ${reward}`, done: true });
      continue;
    }
    if (moved) progressLines.push({ text: `${st.title} ${shortProgress(st, now)}${st.metric.k === 'cleanShifts' && f.clean ? ` (+${f.clean} clean)` : ''}`, pin: st.id === pinned });
  }
  // the pinned goal moves on to the car's next step once it is done
  if (mp.pin && mp.pin.car === input.car && rec.done.includes(mp.pin.step)) {
    const nx = nextStep(s, input.car);
    mp.pin = nx ? { car: input.car, step: nx.step.id } : null;
  }
  // 1.17 lead: the pinned goal always gets a line when this race could count for it, even without progress, so a
  // returning player sees what they are chasing and what it asks for ("Hole Shot · not yet: a perfect launch …")
  if (pinned && !rec.done.includes(pinned) && !progressLines.some((l) => l.pin) && !lines.length) {
    const st = path.steps.find((x) => x.id === pinned);
    if (st && f.tags.has(st.course ?? 'any') && !(input.mode === 'quick' && isSkill(st))) {
      const have = usesEvents(st) ? (rec.ev?.[st.id]?.length ?? 0) : rec.p[st.id] ?? 0;
      progressLines.push({ text: `${st.title} ${shortProgress(st, have)} · ${st.text}`, pin: true });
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
  if (!eventUnlocked({ ...s, activeCar: car }, e).ok) return false;
  if (!courseTags(e).has(st.course ?? 'any')) return false;
  if (NEEDS_RIVALS.has(st.metric.k) && !e.rivals.length) return false;
  if (st.perEvent && atEvent(s, car, st, e.id) >= st.perEvent) return false; // this event has counted its share
  // a Perfect-boost challenge needs that many boost zones on the course
  const m = st.metric;
  const zones = m.k === 'perfectsInRace' ? st.target : m.k === 'allClean' ? m.perfects ?? 0 : m.k === 'boostAtSpeed' ? 1 : 0;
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
  if (!v || v.done) return null;
  return { car: pin.car, v };
}

const goalView = (car: CarId, v: StepView): MasteryGoalView => ({
  car, id: v.step.id, title: v.step.title, text: v.step.text, progress: v.p, target: v.target, rewardLabel: rewardLabel(car, v.step.reward),
});

export function pinnedGoal(s: GameState): MasteryGoalView | null {
  const pin = pinnedStep(s);
  if (pin) return goalView(pin.car, pin.v);
  if (!ENABLED_CARS.some((c) => c.id === s.activeCar)) return null;
  const nx = nextStep(s, s.activeCar);
  return nx ? goalView(s.activeCar, nx) : null;
}

/** A short tag when racing this event in the pinned goal's car can advance the pinned goal ("Advances: Clean Sweep"). */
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
  const top = rankedRaces(s, g.car, st.id).slice(0, (st.course ?? 'any') === 'any' ? 2 : 3);
  return top.includes(e.id) ? `Advances: ${st.title}` : null;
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
/** Keep only well-formed mastery records: known cars and steps, finite counts, short event lists, a valid pin. */
export function cleanMastery(x: unknown): MasteryPathState | undefined {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return undefined;
  const src = x as { cars?: unknown; pin?: unknown };
  const out: MasteryPathState = { cars: {} };
  if (src.cars && typeof src.cars === 'object' && !Array.isArray(src.cars)) {
    for (const [car, v] of Object.entries(src.cars as Record<string, unknown>)) {
      const path = MASTERY[car as CarId];
      if (!path || !v || typeof v !== 'object' || Array.isArray(v)) continue;
      const ids = new Set(path.steps.map((st) => st.id));
      const r = v as { p?: unknown; ev?: unknown; done?: unknown };
      const rec: MasteryCarRecord = { p: {}, done: [] };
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
      out.cars[car as CarId] = rec;
    }
  }
  const pin = src.pin as { car?: unknown; step?: unknown } | null | undefined;
  if (pin && typeof pin === 'object' && typeof pin.car === 'string' && typeof pin.step === 'string'
    && MASTERY[pin.car as CarId]?.steps.some((st) => st.id === pin.step)) out.pin = { car: pin.car as CarId, step: pin.step };
  return out;
}
