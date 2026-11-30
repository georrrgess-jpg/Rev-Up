// Rev Up — what changed since your last run (race workstream, 1.10 Redline). A finished race is summarised (time,
// launch split, top speed, clean shifts, boosts) and compared with the previous run of the same event in this
// session, or else with the personal best saved before this race. Pure; the result card draws the rows.
import type { RaceOutcome, ShiftRecord, WhatIf } from './race';
import { mph } from './units';
import { LAUNCH_CONTROL } from '../data/circuit';
import { EVENTS } from '../data/tables';

export interface RunSummary {
  eventId: string;
  car: string;
  time: number | null;
  /** Seconds to the end of the launch segment. */
  launch: number | null;
  top: number;
  clean: number;
  shifts: number;
  perfects: number;
  nitroUsed: number;
  place: number;
}

export function summarize(o: RaceOutcome): RunSummary {
  const me = o.standings.find((r) => r.isPlayer);
  return {
    eventId: o.eventId ?? '', car: me?.car ?? '', time: o.playerTime, launch: me?.splits[0] ?? null, top: mph(o.topSpeed ?? 0),
    clean: o.shiftsClean ?? 0, shifts: o.shifts ?? 0, perfects: o.perfects, nitroUsed: o.nitroUsed, place: o.place,
  };
}

export interface ChangeRow { label: string; now: string; was: string; delta: string; better: boolean | null }
export interface RunChanges { against: 'last' | 'best'; rows: ChangeRow[]; headline: string }

const sg = (x: number, d: number) => `${x > 0 ? '+' : x < 0 ? '−' : '±'}${Math.abs(x).toFixed(d)}`;

/**
 * What changed against the previous run of this event (same car), or against the personal best when there is no
 * previous run this session. Rows only for measures that moved; a headline that names the biggest one.
 */
export function compareRuns(cur: RunSummary, last: RunSummary | null, bestBefore: number | null): RunChanges | null {
  if (cur.time === null) return null;
  const rows: ChangeRow[] = [];
  if (last && last.eventId === cur.eventId && last.car === cur.car && last.time !== null) {
    const dt = cur.time - last.time;
    rows.push({ label: 'Time', now: `${cur.time.toFixed(2)} s`, was: `${last.time.toFixed(2)} s`, delta: `${sg(dt, 2)} s`, better: Math.abs(dt) < 0.005 ? null : dt < 0 });
    if (cur.launch !== null && last.launch !== null && Math.abs(cur.launch - last.launch) >= 0.01)
      rows.push({ label: 'Launch', now: `${cur.launch.toFixed(2)} s`, was: `${last.launch.toFixed(2)} s`, delta: `${sg(cur.launch - last.launch, 2)} s`, better: cur.launch < last.launch });
    if (cur.top !== last.top) rows.push({ label: 'Top speed', now: `${cur.top} mph`, was: `${last.top} mph`, delta: `${sg(cur.top - last.top, 0)} mph`, better: cur.top > last.top });
    if (cur.clean !== last.clean || cur.shifts !== last.shifts) rows.push({ label: 'Clean shifts', now: `${cur.clean}/${cur.shifts}`, was: `${last.clean}/${last.shifts}`, delta: '', better: cur.clean / Math.max(1, cur.shifts) > last.clean / Math.max(1, last.shifts) ? true : cur.clean / Math.max(1, cur.shifts) < last.clean / Math.max(1, last.shifts) ? false : null });
    if (cur.perfects !== last.perfects) rows.push({ label: 'Perfect boosts', now: `${cur.perfects}`, was: `${last.perfects}`, delta: '', better: cur.perfects > last.perfects ? true : cur.perfects < last.perfects ? false : null });
    const moved = rows.slice(1).filter((r) => r.better !== null);
    const lead = moved.find((r) => r.better === (dt < 0)) ?? moved[0];
    const headline = Math.abs(dt) < 0.005 ? 'Same time as your last run' : `${Math.abs(dt).toFixed(2)} s ${dt < 0 ? 'quicker' : 'slower'} than your last run${lead ? ` — ${lead.label.toLowerCase()} ${lead.was} → ${lead.now}` : ''}`;
    return { against: 'last', rows, headline };
  }
  if (bestBefore !== null && bestBefore > 0) {
    const dt = cur.time - bestBefore;
    rows.push({ label: 'Time', now: `${cur.time.toFixed(2)} s`, was: `${bestBefore.toFixed(2)} s`, delta: `${sg(dt, 2)} s`, better: Math.abs(dt) < 0.005 ? null : dt < 0 });
    return { against: 'best', rows, headline: dt < -0.005 ? `New best by ${Math.abs(dt).toFixed(2)} s` : `${dt.toFixed(2)} s off your best here` };
  }
  return null;
}

// ---------------------------------------------------------------- 1.26 Run It Back
// The one observation under the result's headline, and the compact timing slip behind one tap. Every sentence is
// either a direct reading of this run's telemetry (a shift's ms outside its window, a split, unused nitro) or a
// controlled comparison: RaceSim.whatIfShift replays the run's own inputs on the same seed with one shift taken clean,
// and only that measured difference is quoted as time ("a clean one would have won by 0.05 s").

export const GEAR_NAMES = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th', '10th'];
const NTH = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'];
/** "3rd→4th" for a shift into gear index 3. */
export const shiftLabel = (into: number) => `${GEAR_NAMES[into - 1] ?? `${into}th`}→${GEAR_NAMES[into] ?? `${into + 1}th`}`;
const secs = (x: number) => `${Math.abs(x).toFixed(2)} s`;
/** Each shift's label, in order; a gear taken again (after a downshift in a bend) reads "3rd→4th again". */
export function shiftLabels(log: readonly { into: number }[]): string[] {
  const seen = new Set<number>();
  return log.map((s) => { const again = seen.has(s.into); seen.add(s.into); return `${shiftLabel(s.into)}${again ? ' again' : ''}`; });
}

/** How a shift's timing reads: "80 ms late", "40 ms early", "on the green" ("missed" when the box shifted itself). */
export function shiftTiming(s: ShiftRecord): string {
  if (s.grade === 'clean' || s.grade === 'assist') return 'on the green';
  if (s.ms === undefined) return s.grade === 'missed' ? 'missed' : s.grade;
  if (s.grade === 'early') return `${Math.abs(s.ms)} ms early`;
  return s.grade === 'missed' ? `missed (${s.ms} ms late)` : `${s.ms} ms late`;
}

export interface Observation {
  /** One or two short sentences ("You were ahead at halfway. Your 3rd→4th shift was 80 ms late — …"). */
  text: string;
  kind: 'shift' | 'boost' | 'launch' | 'clean' | 'pace';
  /** The controlled comparison behind a time claim (only when the text quotes one). */
  whatIf?: WhatIf;
}

/** Measures what-ifs on demand (RaceSim.whatIfShift; injectable for tests). */
export interface WhatIfSource { whatIfShift(fix: number): WhatIf | null; windows?: readonly unknown[] }

/**
 * The single most useful true thing about this run, for the line under the result's headline. A loss leads with the
 * half-way position when it contrasts with the finish. The input fact is the shift whose clean version gains the most
 * (measured), else a boost fired outside its zone or nitro left unused, else launch control not engaged, else a clean
 * run. Time is quoted only from a controlled comparison, and "would have won" only when the fixed replay reproduced
 * this run exactly and finished first.
 */
export function observeRun(o: RaceOutcome, sim: WhatIfSource | null): Observation | null {
  const me = o.standings.find((r) => r.isPlayer);
  if (!me || me.finishTime === null || o.playerTime === null) return null;
  const st = o.standings;
  const idx = st.indexOf(me);
  const foe = idx > 0 ? st[idx - 1] : null;
  const lost = o.place > 1;
  // half-way: the segment edge nearest the middle of the course
  let context = '';
  if (foe && foe.finishTime !== null && me.splits.length > 2) {
    const n = me.splits.length;
    const i = Math.max(0, Math.min(n - 2, Math.round(n / 2) - 1));
    const d = me.splits[i] - (foe.splits[i] ?? Infinity);
    if (d < -0.005) context = `You were ahead${foe.id !== st[0].id ? ` of ${foe.name.split(' ')[0]}` : ''} at halfway.`;
    else if (Math.abs(d) <= 0.005) context = 'You were level at halfway.';
  }
  const log = o.shiftLog ?? [];
  // the shift whose clean version gains the most (up to four of the worst by cost are measured)
  const bad = log.map((s, i) => ({ s, i })).filter(({ s }) => s.grade !== 'clean' && s.grade !== 'assist').sort((a, b) => b.s.cost - a.s.cost).slice(0, 4);
  let best: { s: ShiftRecord; w: WhatIf | null } | null = null;
  for (const { s, i } of bad) {
    const w = sim ? sim.whatIfShift(i) : null;
    if (!best || (w?.gain ?? -1) > (best.w?.gain ?? -1)) best = { s, w };
  }
  const join = (fact: string) => (context ? `${context} ${fact}` : fact);
  const bl = o.boostLoss ?? 0;
  const shiftObs = (): Observation | null => {
    if (!best) return null;
    const { s, w } = best;
    const fact = `Your ${log.indexOf(s) > log.findIndex((x) => x.into === s.into) ? 'second ' : ''}${shiftLabel(s.into)} shift was ${shiftTiming(s)}`;
    if (w && w.gain >= 0.01) {
      const second = w.field.find((r) => r.id !== 'player');
      const me2 = w.field.find((r) => r.id === 'player');
      const wonBy = w.exact && lost && w.place === 1 && second?.t != null && me2?.t != null ? second.t - me2.t : null;
      const tail = wonBy !== null && wonBy >= 0.005 ? ` — a clean one would have won by ${secs(wonBy)} (${w.gain.toFixed(2)} s quicker).`
        : ` — a clean one was worth ${w.gain.toFixed(2)} s.`;
      return { text: join(`${fact}${tail}`), kind: 'shift', whatIf: w };
    }
    return { text: join(`${fact}.`), kind: 'shift' };
  };
  const nitroObs = (): Observation | null => {
    const worth = bl >= 0.01 ? ` Perfect boosts were worth ${bl.toFixed(2)} s.` : '';
    const off = (o.boostLog ?? []).map((b, i) => ({ b, i })).find(({ b }) => !b.perfect && b.ms !== undefined && b.ms !== 0);
    if (off) {
      const ms = off.b.ms!;
      return { text: join(`Your ${NTH[off.i] ?? 'last'} nitro fired ${ms > 0 ? `${ms} ms after the zone closed` : `${-ms} ms before the zone opened`}.${worth}`), kind: 'boost' };
    }
    if ((o.nitroLeft ?? 0) > 0 && (sim?.windows?.length ?? 1) > 0 && o.nitroUsed < (sim?.windows?.length ?? Infinity)) {
      return { text: join(`You finished with ${o.nitroLeft} nitro unused.${worth}`), kind: 'boost' };
    }
    return null;
  };
  // boost timing is measured the same way (the run replayed with Perfect boosts): when it is worth clearly more than
  // the best shift fix, the nitro is the one change to name
  const nitroFirst = bl >= 0.05 && bl > (best?.w?.gain ?? 0) * 1.25;
  const lead = nitroFirst ? nitroObs() ?? shiftObs() : shiftObs() ?? nitroObs();
  if (lead) return lead;
  if (!o.launchControl && LAUNCH_CONTROL.cars.includes(me.car)) {
    return { text: join('Launch control wasn’t engaged.'), kind: 'launch' };
  }
  const counted = log.filter((s) => s.grade !== 'assist');
  if (counted.length && counted.every((s) => s.grade === 'clean')) {
    const skill = (o.shiftLoss ?? 0) + bl;
    return { text: join(`All ${counted.length} shifts on the green${o.perfects && o.perfects === o.nitroUsed ? ', every boost Perfect' : ''}${lost && skill < 0.01 && o.shiftLoss != null ? ' — the time is in the car' : ''}.`), kind: 'clean' };
  }
  return context ? { text: context, kind: 'pace' } : null;
}

/** One split on the timing slip: the segment, your time to its end, and the gap to the reference car and your best. */
export interface SlipSplit { label: string; t: number; vsRef: number | null; vsBest: number | null }
export interface TimingSlip {
  launch: { t60: number | null; split: number | null; vsRef: number | null; launchControl: boolean | null };
  shifts: { label: string; grade: ShiftRecord['grade']; ms: number | null; text: string }[];
  nitro: { n: number; perfect: boolean; ms: number | null; text: string }[];
  nitroLeft: number;
  /** Who the splits compare with: the winner, or (when you won) the runner-up. */
  ref: string | null;
  splits: SlipSplit[];
  /** Your best here in this car (before this race), when there is one. */
  best: { t: number } | null;
}

const SEG_NAME: Record<string, string> = { launch: 'Launch', straight: 'Straight', bend: 'Bend', highway: 'Highway', hwbend: 'Sweeper' };

/** The compact timing slip: launch (0–60, the launch split), each shift (ms and grade), nitro, splits vs the
 *  winner (or runner-up) and vs your saved best splits. */
export function timingSlip(o: RaceOutcome, best: SplitBest | null, segments?: { type: string; radius?: number }[]): TimingSlip {
  const me = o.standings.find((r) => r.isPlayer);
  const ref = me ? (o.standings[0] === me ? o.standings[1] : o.standings[0]) ?? null : null;
  const splits: SlipSplit[] = (me?.splits ?? []).map((t, i) => {
    const sg = segments?.[i];
    const name = sg ? (sg.radius && sg.radius <= 30 ? 'Hairpin' : SEG_NAME[sg.type] ?? 'Sector') : `Sector ${i + 1}`;
    const r = ref?.splits[i];
    const b = best?.s[i];
    return { label: i === (me?.splits.length ?? 0) - 1 ? 'Finish' : name, t, vsRef: r !== undefined ? t - r : null, vsBest: b !== undefined ? t - b / 1000 : null };
  });
  const sp = me?.splits[0] ?? null;
  return {
    launch: { t60: o.t60 ?? null, split: sp, vsRef: sp !== null && ref?.splits[0] !== undefined ? sp - ref.splits[0] : null, launchControl: me && LAUNCH_CONTROL.cars.includes(me.car) ? !!o.launchControl : null },
    shifts: ((log) => { const labels = shiftLabels(log); return log.map((s, i) => ({ s, label: labels[i] })).filter(({ s }) => s.grade !== 'assist').map(({ s, label }) => ({ label, grade: s.grade, ms: s.ms ?? null, text: shiftTiming(s) })); })(o.shiftLog ?? []),
    nitro: (o.boostLog ?? []).map((b, i) => ({ n: i + 1, perfect: b.perfect, ms: b.ms ?? null, text: b.perfect ? 'Perfect' : b.ms === undefined ? 'outside a zone' : b.ms > 0 ? `${b.ms} ms late` : b.ms < 0 ? `${-b.ms} ms early` : 'in a used zone' })),
    nitroLeft: o.nitroLeft ?? 0,
    ref: ref?.name ?? null,
    splits,
    best: best ? { t: best.t } : null,
  };
}

// ---- best splits per event and car (save field `splitBest`, optional): the slip's "vs your best"

/** Your best run's splits at an event in a car: finish time (s) and each segment's split in whole ms. */
export interface SplitBest { t: number; s: number[] }
export const splitKey = (eventId: string, car: string) => `${eventId}|${car}`;

export function readSplitBest(s: { splitBest?: Record<string, SplitBest> }, eventId: string, car: string): SplitBest | null {
  const b = s.splitBest?.[splitKey(eventId, car)];
  return b && isSplitBest(b) ? b : null;
}

/** Keep this run's splits when it is the quickest finish at this event in this car (a live race only). */
export function recordSplitBest(s: { splitBest?: Record<string, SplitBest> }, o: RaceOutcome): boolean {
  const me = o.standings.find((r) => r.isPlayer);
  if (!me || o.playerTime === null || !o.eventId || !me.splits.length) return false;
  const k = splitKey(o.eventId, me.car);
  const was = s.splitBest?.[k];
  if (was && isSplitBest(was) && was.t <= o.playerTime) return false;
  (s.splitBest ??= {})[k] = { t: Math.round(o.playerTime * 1000) / 1000, s: me.splits.map((x) => Math.round(x * 1000)) };
  return true;
}

const isSplitBest = (b: unknown): b is SplitBest => {
  const x = b as SplitBest;
  return !!x && typeof x === 'object' && typeof x.t === 'number' && Number.isFinite(x.t) && x.t > 0 && x.t < 120
    && Array.isArray(x.s) && x.s.length > 0 && x.s.length <= 24 && x.s.every((v, i) => Number.isInteger(v) && v > 0 && (i === 0 || v >= x.s[i - 1]));
};

/** Save cleaner (state.migrate): malformed entries and unknown events dropped; the field removed when empty. */
export function cleanSplitBest(s: { splitBest?: unknown }): void {
  const v = s.splitBest;
  if (v === undefined) return;
  if (!v || typeof v !== 'object' || Array.isArray(v)) { delete s.splitBest; return; }
  const m = v as Record<string, unknown>;
  for (const [k, b] of Object.entries(m)) if (!isSplitBest(b) || !EVENTS.some((e) => e.id === k.split('|')[0])) delete m[k];
  if (!Object.keys(m).length) delete s.splitBest;
}
