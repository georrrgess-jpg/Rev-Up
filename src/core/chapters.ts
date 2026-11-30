// Rival Chapters (1.26, RACEFLOW): the rules on top of Rival Runs. A chapter is three Rival Runs in a chain
// (src/data/chapters.ts); this file adds what a chapter needs beyond a run: which chapter to feature next, the part
// pick after race 2, intro cards already seen, practice runs (wider boost zones, nothing counted), the escalating help
// after losses, and whether a race counts for the pinned Car Mastery goal. Each run's tries, best and prize stay in
// the Rival Runs record (s.rivalRuns); the optional save field `s.chapters` holds only the picks and the cards seen.
import { CHAPTERS, Chapter, chapterById, chapterOfRun, raceId } from '../data/chapters';
import { ACTIVE_FAMILIES, CarId, FAMILIES, Family, TRACKS, carById, eventById } from '../data/tables';
import type { RivalRun } from '../data/rivalRuns';
import * as RR from './rivalRuns';
import { computeLoadout, loadoutWith } from './loadout';
import { carCap } from './uprate';
import { fitted } from './install';
import { courseTags, pathFor, pinnedGoal } from './mastery';
import type { GameEvent } from './events';
import type { RaceOutcome } from './race';
import type { GameState, LastResult } from './state';

export { CHAPTERS, chapterById, chapterOfRun };
export type { Chapter };

/** The optional save field: the family picked after race 2 per chapter, and the intro cards already shown. */
export interface ChapterSave { picks?: Record<string, Family>; seen?: string[] }

/** A well-formed copy of the save field, or undefined (an older save has none; malformed entries are dropped). */
export function cleanChapters(x: unknown): ChapterSave | undefined {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return undefined;
  const src = x as { picks?: unknown; seen?: unknown };
  const out: ChapterSave = {};
  if (src.picks && typeof src.picks === 'object' && !Array.isArray(src.picks)) {
    for (const [id, f] of Object.entries(src.picks as Record<string, unknown>)) {
      if (chapterById(id) && typeof f === 'string' && (ACTIVE_FAMILIES as string[]).includes(f)) (out.picks ??= {})[id] = f as Family;
    }
  }
  if (Array.isArray(src.seen)) {
    const seen = [...new Set(src.seen.filter((r): r is string => typeof r === 'string' && !!chapterOfRun(r)))];
    if (seen.length) out.seen = seen;
  }
  return out.picks || out.seen ? out : undefined;
}
const save = (s: GameState): ChapterSave => cleanChapters(s.chapters) ?? {};

export const chapterRuns = (ch: Chapter): RivalRun[] => ch.races.map((_, i) => RR.rivalRunById(raceId(ch, i))!);

export interface ChapterStepView { run: RivalRun; step: number; open: boolean; done: boolean; current: boolean; tries: number; best: number | null; twist: string }
export interface ChapterView {
  ch: Chapter;
  /** Its car is owned. */
  open: boolean;
  lockedWhy: string | null;
  steps: ChapterStepView[];
  done: number;
  complete: boolean;
  /** The next race to run (null when complete or locked). */
  next: RivalRun | null;
  /** Race 2 is won and its part is still to be picked. */
  pickPending: boolean;
  picked: Family | null;
  /** The car to race it in (the car you drive when allowed). */
  car: CarId | null;
}

export function chapterView(s: GameState, ch: Chapter): ChapterView {
  const runs = chapterRuns(ch);
  const steps = runs.map((run, i): ChapterStepView => {
    const rec = RR.runRecord(s, run.id);
    return { run, step: i + 1, open: RR.runOpen(s, run), done: rec.claimed, current: false, tries: rec.tries, best: rec.best, twist: ch.races[i].twist };
  });
  const cur = steps.find((x) => x.open && !x.done);
  if (cur) cur.current = true;
  const open = s.owned.includes(ch.opens);
  const picked = save(s).picks?.[ch.id] ?? null;
  return {
    ch, open, lockedWhy: open ? null : `Opens with the ${carById(ch.opens).model}`,
    steps, done: steps.filter((x) => x.done).length, complete: steps.every((x) => x.done),
    next: cur?.run ?? null,
    pickPending: steps[1].done && !picked, picked,
    car: cur ? RR.defaultCar(s, cur.run) : RR.defaultCar(s, runs[0]),
  };
}

/** The chapter to feature on the Race menu: one with a part still to pick, else the latest-stage open chapter still
 *  to finish (the one that matches your garage now), else null. */
export function featuredChapter(s: GameState): ChapterView | null {
  const views = CHAPTERS.map((ch) => chapterView(s, ch));
  return views.find((v) => v.pickPending) ?? [...views].reverse().find((v) => v.open && !v.complete && v.car) ?? null;
}
/** The next chapter still locked (shown as a preview when nothing is open). */
export function nextLockedChapter(s: GameState): ChapterView | null {
  const v = CHAPTERS.map((ch) => chapterView(s, ch)).find((x) => !x.open);
  return v ?? null;
}

// ---------------- the part pick after race 2 ----------------

export interface PickOption { family: Family; tier: number; gain: string | null; text: string }
/** The tier on offer in one family: the chapter's tier at most the car's cap; when the car already runs that tier,
 *  one tier up for the chapter's next car (kept until it arrives: parts in hand arrive fitted). */
function pickTier(s: GameState, ch: Chapter, car: CarId, family: Family): { tier: number; forCar: CarId } {
  const tier = Math.max(1, Math.min(ch.pickTier, carCap(s, car)));
  const have = fitted(s, car)[family];
  const later = ch.cars.find((c) => carById(c).cap > carCap(s, car));
  if (have && have.t >= tier && later) return { tier: Math.min(tier + 1, carById(later).cap), forCar: later };
  return { tier, forCar: car };
}
/** The three parts on offer for a car, and what each does on it now (or which car it is for). */
export function pickOptions(s: GameState, ch: Chapter, car: CarId): PickOption[] {
  const before = computeLoadout(s, car).stats;
  return (['engine', 'tires', 'turbo'] as Family[]).map((family) => {
    const { tier, forCar } = pickTier(s, ch, car, family);
    if (forCar !== car) return { family, tier, gain: null, text: `Yours is T${fitted(s, car)[family]!.t} already: a T${tier} for the ${carById(forCar).model}` };
    const part = { id: -1, f: family, t: tier, q: 'std' as const };
    const after = loadoutWith(s, car, { [family]: part }).stats;
    const stat = FAMILIES[family].stat as 'top' | 'accel' | 'grip';
    const d = after[stat] - before[stat];
    const have = fitted(s, car)[family];
    const gain = d > 1e-9 ? (stat === 'top' ? `+${Math.max(1, Math.round(d * 2.23694))} mph top speed` : `+${Math.max(1, Math.round((d / before[stat]) * 100))}% ${stat === 'accel' ? 'acceleration' : 'grip'}`) : null;
    const text = gain ? `${gain} on your ${carById(car).model}` : have ? `Your ${FAMILIES[family].name} is already T${have.t}: keep it as a spare or merge it` : 'A spare for later';
    return { family, tier, gain, text };
  });
}

/** Take the race-2 part (once per chapter): it lands on the bench, or waits as a crate if the bench is full. */
export function pickPart(s: GameState, chId: string, family: Family, car: CarId, events: GameEvent[]): { ok: true } | { ok: false; why: string } {
  const ch = chapterById(chId);
  if (!ch) return { ok: false, why: 'Unknown chapter' };
  const v = chapterView(s, ch);
  if (!v.pickPending) return { ok: false, why: v.picked ? 'Already picked' : 'Win race 2 first' };
  if (!(['engine', 'tires', 'turbo'] as Family[]).includes(family)) return { ok: false, why: 'Pick Engine, Tires or Turbo' };
  const usable: CarId = s.owned.includes(car) ? car : s.activeCar;
  const { tier } = pickTier(s, ch, usable, family);
  RR.grantPrize(s, { kind: 'part', family, tier, why: '' }, events, usable);
  s.chapters = { ...save(s), picks: { ...(save(s).picks ?? {}), [ch.id]: family } };
  return { ok: true };
}

/** Remember an intro card as shown (it shows once per race; the rival's lines stay on the card's details). */
export function markSeen(s: GameState, runId: string) {
  if (!chapterOfRun(runId)) return;
  const sv = save(s);
  if (sv.seen?.includes(runId)) return;
  s.chapters = { ...sv, seen: [...(sv.seen ?? []), runId] };
}
export const seenIntro = (s: GameState, runId: string) => !!save(s).seen?.includes(runId);

// ---------------- practice ----------------

/** Boost zones are this much wider in a practice run (as in the first race of the game). */
export const PRACTICE_WINDOW = 1.6;

/** Commit a practice run: the judgement only — no try counted, no best time, no prize. */
export function commitPractice(s: GameState, raceId: number, runId: string, o: RaceOutcome): { result: RR.RivalRunResult; last: LastResult } | null {
  const run = RR.rivalRunById(runId);
  const pr = s.pendingRace;
  if (!run || !pr || pr.id !== raceId) return null;
  s.pendingRace = null;
  const j = RR.judge(run, o);
  const suggestion = RR.suggestFor(s, run, pr.car, o, j);
  const last: LastResult = {
    raceId, eventId: run.event, place: o.place, mode: 'live', time: o.playerTime, gapText: o.gapText,
    cash: 0, rep: 0, crates: 0, precision: 0, firstClear: false, boss: false,
    perfects: o.perfects, nitroUsed: o.nitroUsed, advice: suggestion ?? '',
    standings: o.standings.map((r) => ({ name: r.name, time: r.finishTime, isPlayer: r.isPlayer })),
  };
  return { result: { raceId, runId, car: pr.car, judgement: j, newBest: false, prized: false, firstTry: false, suggestion, practice: true }, last };
}

// ---------------- help for a player who keeps losing ----------------

export interface ChapterHelp {
  /** 1: one driving change; 2: one upgrade as well; 3: practice and other cars too. */
  level: 1 | 2 | 3;
  text: string;
  /** One part to fit (an owned upgrade) or to get (the most this race allows). */
  part?: { family: Family; car: CarId; owned: boolean };
  practice: boolean;
  /** A later car you own that this chapter accepts. */
  otherCar?: CarId;
}

/** Where the rival gained most on you (from the splits): the part family that helps there. */
function weakFamily(run: RivalRun, o: RaceOutcome): { family: Family; lost: number; where: string } | null {
  const me = o.standings.find((r) => r.isPlayer);
  const rv = o.standings.find((r) => r.id === RR.rivalRacerId(run));
  if (!me || !rv) return null;
  const segs = TRACKS[eventById(run.event).track].segments;
  const by: Partial<Record<Family, { lost: number; where: string }>> = {};
  segs.forEach((sg, i) => {
    if (me.splits[i] === undefined || rv.splits[i] === undefined) return;
    const lost = (me.splits[i] - (i ? me.splits[i - 1] : 0)) - (rv.splits[i] - (i ? rv.splits[i - 1] : 0));
    const f: Family = sg.type === 'launch' ? 'turbo' : sg.type === 'bend' || sg.type === 'hwbend' ? 'tires' : 'engine';
    const where = f === 'turbo' ? 'the launch' : f === 'tires' ? 'the bends' : 'the straights';
    by[f] = { lost: (by[f]?.lost ?? 0) + lost, where };
  });
  const top = (Object.entries(by) as [Family, { lost: number; where: string }][]).sort((a, b) => b[1].lost - a[1].lost)[0];
  return top && top[1].lost > 0.05 ? { family: top[0], ...top[1] } : null;
}

/**
 * After a lost chapter race: one specific thing, escalating gently with the losses on this race. The first loss gets
 * the race's own driving tip (the result card shows it); from the second, the one part that helps most where the
 * rival gained (an owned upgrade to fit, or the tier to get); from the fourth, a practice run and any later car you own
 * that the chapter accepts. Null after a win or a practice run.
 */
export function chapterHelp(s: GameState, runId: string, car: CarId, o: RaceOutcome | undefined, met: boolean, ahead = false): ChapterHelp | null {
  const run = RR.rivalRunById(runId);
  if (!run || !chapterOfRun(runId) || met) return null;
  const rec = RR.runRecord(s, runId);
  if (rec.claimed) return null;
  const losses = rec.tries;
  if (losses < 1) return null;
  const level: ChapterHelp['level'] = losses >= 4 ? 3 : losses >= 2 ? 2 : 1;
  const who = RR.rivalName(run).split(' ')[0];
  const others = run.cars.filter((c) => c !== car && s.owned.includes(c) && carById(c).cap > carById(car).cap);
  const otherCar = level >= 3 ? others[others.length - 1] : undefined;
  if (level === 1) return { level, text: `${who} is beatable in this car: one clean change usually does it.`, practice: false };
  // ahead of the rival but short of the race's objective: it is the technique, not the car (the tip on the card says
  // which); a practice run widens the boost zones to learn it
  if (ahead) return { level, text: `You beat ${who}; the race asks for ${objectiveText(run)}. Practice it with wider boost zones, nothing counted.`, practice: true };
  const wk = o ? weakFamily(run, o) : null;
  const fams: Family[] = wk ? [wk.family, ...(['turbo', 'engine', 'tires'] as Family[]).filter((f) => f !== wk.family)] : ['turbo', 'engine', 'tires'];
  let part: ChapterHelp['part'];
  let text = '';
  for (const f of fams) {
    const up = RR.bestOwnedUpgrade(s, car, f, run.partCap);
    if (up) { part = { family: f, car, owned: true }; text = `${wk && f === wk.family ? `${who} gains most in ${wk.where}. ` : ''}Fit the ${up.text}: ${up.gain}.`; break; }
  }
  if (!part && wk) {
    const cap = carCap(s, car);
    const have = fitted(s, car)[wk.family];
    if (!have || have.t < cap) { part = { family: wk.family, car, owned: false }; text = `${who} gains most in ${wk.where}. A T${cap} ${FAMILIES[wk.family].name} is the most your ${carById(car).model} takes — merge or order one.`; }
  }
  if (!text) text = `Your ${carById(car).model} is built out for this. It comes down to the drive: clean shifts and the boost timing.`;
  if (level >= 3) text += otherCar ? ` Or bring your ${carById(otherCar).model}: this chapter takes it.` : ' A practice run widens the boost zones and counts nothing.';
  return { level, text, part, practice: level >= 3, otherCar };
}

/** What a race's objective asks for, in a few words. */
export function objectiveText(run: RivalRun): string {
  const o = run.objective;
  if (o.kind === 'launch') return 'a launch level with the rival or better';
  if (o.kind === 'lateBoost') return 'a Perfect boost in the last boost zone';
  if (o.kind === 'shift') return `${o.clean} clean shifts and none missed`;
  if (o.kind === 'boost') return `${o.perfects} Perfect boosts`;
  return 'the win';
}

// ---------------- Car Mastery ----------------

/** "Counts for your pinned goal" when the pinned Car Mastery goal is for a car this race takes and on its kind of
 *  course (chapter races apply to mastery like any live race: Game.commitRivalRun). */
export function countsForPinned(s: GameState, run: RivalRun): string | null {
  try {
    const g = pinnedGoal(s);
    if (!g || !run.cars.includes(g.car) || !s.owned.includes(g.car)) return null;
    const st = pathFor(g.car)?.steps.find((x) => x.id === g.id);
    if (!st || st.at) return null;
    if (!courseTags(eventById(run.event)).has(st.course ?? 'any')) return null;
    return g.title;
  } catch { return null; }
}
