// Probe (PROBE=1, prints only): 1.17 Car Mastery balance — skill against build, and what each upgrade does.
//
//   PROBE=1 npx vitest run tests/probe-balance.test.ts
//   PROBE=1 PROBE_SEEDS=8 PROBE_PART=skill npx vitest run tests/probe-balance.test.ts     (skill × build table only)
//   PROBE=1 PROBE_PART=upgrades npx vitest run tests/probe-balance.test.ts                (upgrade effects only)
//
// Skill × build: the same matchups (early, mid and late events, each against its own rivals, fixed seeds) raced in the
// reference build ("strong") and in a moderately weaker one (one tier below on two families, and ~5% lower stats), with
// early, late ("ordinary": a beat late, on the limiter), missed and clean shifts × late and Perfect boosts. A cell is
// mean time / wins of seeds / margin to the deciding rival (negative: ahead).
// Upgrades: each family one tier up from the reference build, measured the way a player reads it — 0–60 mph, top speed
// down a long straight, the exit speed of a named bend — on the car's Test & Compare course, plus the event time.
import { describe, it } from 'vitest';
import { rivalShiftFor } from '../src/core/progression';
import { NITRO, RaceSim, SHIFT, ShiftPolicy } from '../src/core/race';
import { mph } from '../src/core/units';
import { TestProbe, courseFor, courseTrack, courseEvent } from '../src/core/testDrive';
import { CarId, FAMILY_SLOPE, carById, eventById, EVENTS, RACE, Track } from '../src/data/tables';
import { Build, buildStats } from './ladder';
import { PLAYERS, runBot } from './bot';
import * as P from '../src/core/progression';

type Nitro = 'late' | 'perfect';
type Stats = { top: number; accel: number; grip: number };

/** One race: shift policy and nitro policy, the player's time, place and the margin to the deciding rival. */
export function raceOnce(eventId: string, car: CarId, stats: Stats, shift: ShiftPolicy, nitro: Nitro, seed: number) {
  const e = eventById(eventId);
  const sim = new RaceSim({ eventId, seed, player: { name: 'p', car, stats, paint: '#fff', perfectMul: carById(car).perfectMul }, nitroCharges: 2, shift, rivalShift: rivalShiftFor(e), launch: 'perfect', analysis: false });
  while (!sim.done) {
    if (sim.charges > 0 && sim.player.nitroLeft <= 0 && sim.player.finishTime === null) {
      const { active } = sim.windowState();
      if (nitro === 'perfect' && active && !sim.usedWindows.has(active.segIndex)) sim.tapNitro();
      if (nitro === 'late' && !active && sim.windows.some((w) => sim.player.x > w.end && sim.player.x < w.end + 25)) sim.tapNitro();
    }
    sim.step();
  }
  const o = sim.outcome();
  const rivals = o.standings.filter((r) => !r.isPlayer && r.finishTime !== null).map((r) => r.finishTime!).sort((a, b) => a - b);
  const need = Math.min(rivals.length - 1, (e.advance ?? 1) - 1);
  return { time: o.playerTime ?? 99, place: o.place, margin: (o.playerTime ?? 99) - (rivals[need] ?? 99), win: o.place <= (e.advance ?? 1) };
}

export function cell(eventId: string, car: CarId, stats: Stats, shift: ShiftPolicy, nitro: Nitro, seeds: number) {
  let t = 0, m = 0, w = 0;
  for (let i = 1; i <= seeds; i++) { const r = raceOnce(eventId, car, stats, shift, nitro, i * 101); t += r.time; m += r.margin; if (r.win) w++; }
  return { time: t / seeds, margin: m / seeds, wins: w };
}

/** The matchups: event, the car and its reference build, and which two families drop a tier in the weaker build. */
export const MATCHUPS: { stage: string; ev: string; b: Build; drop: [number, number] }[] = [
  { stage: 'early', ev: 'cul-de-sac', b: { car: 'hothatch', tiers: [4, 4, 4], label: 'Vexa T4' }, drop: [0, 2] },
  { stage: 'early', ev: 'maple-mile', b: { car: 'hothatch', tiers: [4, 4, 4], label: 'Vexa T4' }, drop: [0, 1] },
  { stage: 'mid', ev: 'cliff-esses', b: { car: 'muscle', tiers: [5, 5, 5], label: 'Ironhorse T5' }, drop: [1, 2] },
  { stage: 'mid', ev: 'neon-mile', b: { car: 'tourer', tiers: [6, 6, 6], label: 'Altamar T6' }, drop: [0, 2] },
  { stage: 'mid', ev: 'canyon-stage', b: { car: 'rally', tiers: [8, 8, 8], label: 'Corvo T8' }, drop: [0, 1] },
  { stage: 'late', ev: 'glacier-pass', b: { car: 'gt', tiers: [8, 8, 8], label: 'Strata T8' }, drop: [0, 2] },
  { stage: 'late', ev: 'corniche', b: { car: 'vireo', tiers: [9, 9, 9], label: 'Vireo T9' }, drop: [1, 2] },
  { stage: 'late', ev: 'port-sprint', b: { car: 'mako', tiers: [9, 9, 9], label: 'Mako T9' }, drop: [0, 2] },
];

/** New cars (NEWCARS) join when enabled: each on the first event its class suits. */
const NEW_CARS: { car: CarId; ev: string; tier: number }[] = [
  { car: 'scamp' as CarId, ev: 'maple-mile', tier: 4 }, { car: 'vandal' as CarId, ev: 'cliff-esses', tier: 6 }, { car: 'stiletto' as CarId, ev: 'port-sprint', tier: 9 },
];

export const INPUTS: [ShiftPolicy, Nitro, string][] = [
  ['clean', 'perfect', 'clean+Perfect'], ['clean', 'late', 'clean+late boost'], ['ordinary', 'perfect', 'late shift+Perfect'],
  ['ordinary', 'late', 'late shift+late boost'], ['early', 'perfect', 'early shift+Perfect'], ['missed', 'late', 'missed+late boost'],
];

export function weaker(b: Build, drop: [number, number]): Build {
  const tiers = [...b.tiers] as [number, number, number];
  for (const i of drop) tiers[i] = Math.max(1, tiers[i] - 1);
  return { ...b, tiers, label: `${b.label} −1 on ${drop.map((i) => 'ETU'[i]).join('')}` };
}
export const scaled = (s: Stats, k: number): Stats => ({ top: s.top * k, accel: s.accel * k, grip: s.grip * k });

// ---------------------------------------------------------------- upgrade metrics

/** Solo run on a track: 0–60 mph time, top speed (mph) and the exit speed (mph) of bend `bend` (segment index). */
export function metrics(car: CarId, stats: Stats, track: Track, bend: number, eventId: string, shift: ShiftPolicy = 'clean') {
  const sim = new RaceSim({ eventId, seed: 0x7e57, track, solo: true, player: { name: 'p', car, stats, paint: '#fff' }, nitroCharges: 0, shift, launch: 'perfect', analysis: false });
  let t60: number | null = null;
  const course = courseFor(car);
  const probe = new TestProbe(course, sim.track);
  while (!sim.done && sim.player.finishTime === null) {
    sim.step();
    probe.observe(sim);
    if (t60 === null && mph(sim.player.v) >= 60) t60 = sim.t;
  }
  const p = sim.player;
  const tm = probe.result(sim);
  return { t60: t60 ?? 99, top: mph(p.peak), exit: mph(p.splitV?.[bend] ?? 0), time: p.finishTime ?? 99, launch: tm.launch, ctop: tm.top };
}

/** A long straight (top speed): 2.4 km of highway after a launch. */
export const DRAG: Track = { ...courseTrack(courseFor('junker')), segments: [{ type: 'launch', length: 120 }, { type: 'highway', length: 2400 }] as Track['segments'], name: 'drag' };

export function upgradeRow(car: CarId, tiers: [number, number, number]) {
  const course = courseFor(car);
  const ev = courseEvent(course);
  const base = buildStats({ car, tiers, label: '' });
  const m = (s: Stats) => { const a = metrics(car, s, courseTrack(course), course.bend, ev); const d = metrics(car, s, DRAG, 0, ev); return { t60: a.t60, exit: a.exit, top: d.top, time: a.time, launch: a.launch, ctop: a.ctop }; };
  const b0 = m(base);
  const fam = ['engine', 'tires', 'turbo'].map((f, i) => {
    const t = [...tiers] as [number, number, number];
    t[i] = Math.min(carById(car).cap, t[i] + 1);
    if (t[i] === tiers[i]) t[i] = tiers[i]; // at the cap: the step below
    return { f, m: m(buildStats({ car, tiers: t, label: '' })), from: tiers[i], to: t[i] };
  });
  return { car, course: course.name, bend: course.bendName, b0, fam };
}

// tuning aid: PROBE_SLOPE=top,engineAccel,accel,grip overrides FAMILY_SLOPE; PROBE_KEEP overrides RACE.wheelspinKeep
if (process.env.PROBE_SLOPE) { const [a, b, c, d] = process.env.PROBE_SLOPE.split(',').map(Number); Object.assign(FAMILY_SLOPE, { top: a, engineAccel: b, accel: c, grip: d }); }
if (process.env.PROBE_OFFZONE) NITRO.offZoneMul = Number(process.env.PROBE_OFFZONE);
if (process.env.PROBE_LATE) { const k = Number(process.env.PROBE_LATE); for (const g of ['early', 'late', 'missed'] as const) { SHIFT.cutExtra[g] *= k; SHIFT.bog[g] *= k; } }
if (process.env.PROBE_PMUL) (RACE as { perfectMul: number }).perfectMul = Number(process.env.PROBE_PMUL);
if (process.env.PROBE_KEEP) (RACE as { wheelspinKeep: number }).wheelspinKeep = Number(process.env.PROBE_KEEP);

describe.skipIf(!process.env.PROBE)('1.17 balance probe', () => {
  const seeds = Number(process.env.PROBE_SEEDS ?? 6);
  const part = process.env.PROBE_PART;
  it.skipIf(part && part !== 'skill')('skill × build', { timeout: 600_000 }, () => {
    const out: string[] = [`skill × build · seeds ${seeds} · cell: mean time s · wins/${seeds} · margin to the deciding rival (− ahead)`];
    const rows = [...MATCHUPS];
    for (const n of NEW_CARS) if (carById(n.car)?.enabled) rows.push({ stage: 'new', ev: n.ev, b: { car: n.car, tiers: [n.tier, n.tier, n.tier], label: `${carById(n.car).name} T${n.tier}` }, drop: [0, 2] });
    for (const mu of rows) {
      const e = eventById(mu.ev);
      const strong = buildStats(mu.b, e.partCap);
      const weak = buildStats(weaker(mu.b, mu.drop), e.partCap);
      const k5 = scaled(strong, 0.95);
      out.push(`\n[${mu.stage}] ${e.name} (${mu.ev}) · ${mu.b.label} · rivals shift ${rivalShiftFor(e)}`);
      out.push(`  ${'input'.padEnd(24)}${['strong', weaker(mu.b, mu.drop).label.replace(mu.b.label, 'weak'), '−5% stats'].map((x) => x.padEnd(26)).join('')}`);
      for (const [sh, ni, label] of INPUTS) {
        const cells = [strong, weak, k5].map((st) => { const c = cell(mu.ev, mu.b.car, st, sh, ni, seeds); return `${c.time.toFixed(2)}s ${c.wins}/${seeds} ${c.margin >= 0 ? '+' : ''}${c.margin.toFixed(2)}`.padEnd(26); });
        out.push(`  ${label.padEnd(24)}${cells.join('')}`);
      }
    }
    console.log(out.join('\n'));
  });
  it.skipIf(part && part !== 'families')('one family a tier down, per event (clean + Perfect)', { timeout: 600_000 }, () => {
    const out: string[] = ['event time lost with one family a tier down (clean shifts, Perfect boosts, 2 seeds) · and the skill spread (late shift + late boost − clean + Perfect)'];
    for (const mu of MATCHUPS) {
      const e = eventById(mu.ev);
      const t0 = cell(mu.ev, mu.b.car, buildStats(mu.b, e.partCap), 'clean', 'perfect', 2).time;
      const sloppy = cell(mu.ev, mu.b.car, buildStats(mu.b, e.partCap), 'ordinary', 'late', 2).time;
      const fam = [0, 1, 2].map((i) => cell(mu.ev, mu.b.car, buildStats(weaker(mu.b, [i, i].slice(0, 1) as unknown as [number, number]), e.partCap), 'clean', 'perfect', 2).time - t0);
      out.push(`${mu.ev.padEnd(14)} ${mu.b.label.padEnd(14)} engine +${fam[0].toFixed(2)}  tires +${fam[1].toFixed(2)}  turbo +${fam[2].toFixed(2)}   skill spread ${(sloppy - t0).toFixed(2)}`);
    }
    console.log(out.join('\n'));
  });
  it.skipIf(part && part !== 'upgrades')('upgrade effects', { timeout: 600_000 }, () => {
    const out: string[] = ['upgrade effects (clean shifts, no nitro): one tier up per family from the reference build · 0–60 s · top mph (2.4 km straight) · bend exit mph · course time'];
    const cars: [CarId, [number, number, number]][] = [['junker', [1, 1, 1]], ['beater', [2, 2, 2]], ['hothatch', [3, 3, 3]], ['muscle', [4, 4, 4]], ['tourer', [5, 5, 5]], ['tuner', [5, 5, 5]], ['super', [6, 6, 6]], ['rally', [7, 7, 7]], ['gt', [7, 7, 7]], ['proto', [8, 8, 8]], ['vireo', [8, 8, 8]], ['mako', [8, 8, 8]], ['sovereign', [9, 9, 9]], ['tempest', [9, 9, 9]], ['wisp', [6, 6, 6]], ['monsoon', [7, 7, 7]]];
    for (const n of NEW_CARS) if (carById(n.car)?.enabled) cars.push([n.car, [n.tier - 1, n.tier - 1, n.tier - 1]]);
    for (const [car, tiers] of cars) {
      if (!carById(car)?.enabled) continue;
      const r = upgradeRow(car, tiers);
      const f = (x: { t60: number; top: number; exit: number; time: number; launch: number; ctop: number }) => `${x.t60.toFixed(2)}s ${x.top.toFixed(0)}mph ${x.exit.toFixed(1)}mph ${x.time.toFixed(2)}s · T&C launch ${x.launch.toFixed(2)}s top ${x.ctop.toFixed(0)}`;
      out.push(`\n${carById(car).name} T${tiers.join('/')} · ${r.course} (${r.bend})`);
      out.push(`  base          ${f(r.b0)}`);
      for (const x of r.fam) {
        const d = (k: 't60' | 'top' | 'exit' | 'time' | 'launch' | 'ctop') => x.m[k] - r.b0[k];
        out.push(`  ${`${x.f} T${x.to}`.padEnd(14)}Δ 0–60 ${d('t60').toFixed(2)}s · launch ${d('launch').toFixed(2)}s · top ${d('top') >= 0 ? '+' : ''}${d('top').toFixed(0)} (course ${d('ctop') >= 0 ? '+' : ''}${d('ctop').toFixed(0)}) · exit ${d('exit') >= 0 ? '+' : ''}${d('exit').toFixed(1)} · time ${d('time').toFixed(2)}s`);
      }
    }
    console.log(out.join('\n'));
  });
  // Active vs away earnings: the bot's cash earned per active minute in each car's stretch, against an 8 h away claim
  // at that stage (Lock-up 0 and 1), as minutes of active play. And the bot's log for a stretch (LOG_FROM / LOG_TO s).
  it.skipIf(part && part !== 'offline')('active vs away earnings, per stage', { timeout: 900_000 }, () => {
    const who = process.env.PLAYER ?? 'clean';
    const stages: { car: string; t0: number; earned: number; away8: number; away8l1: number; rate: number; scrap0: number; scrapIn: number; scrapOut: number }[] = [];
    let last = 0, prevCash = 0, owned = 0, prevScrap = 0;
    let cur: (typeof stages)[number] | null = null;
    const startLog = Number(process.env.LOG_FROM ?? 1e9), endLog = Number(process.env.LOG_TO ?? 0);
    const L = runBot({ seed: 1, untilCar: process.env.UNTIL ?? 'tempest', maxS: 8000, ...PLAYERS[who], onStep: (g, t) => {
      const s = g.state;
      if (s.owned.length !== owned || !cur) {
        owned = s.owned.length;
        const st = structuredClone(s);
        const a8 = P.offlinePayout(st, 8 * 3600).cash;
        st.upgrades.lockup = 1;
        const a8l1 = P.offlinePayout(st, 8 * 3600).cash;
        cur = { car: s.activeCar, t0: t, earned: 0, away8: a8, away8l1: a8l1, rate: 0, scrap0: s.scrap, scrapIn: 0, scrapOut: 0 };
        stages.push(cur);
        prevCash = s.cash; prevScrap = s.scrap;
      }
      if (s.cash > prevCash) cur.earned += s.cash - prevCash;
      if (s.scrap > prevScrap) cur.scrapIn += s.scrap - prevScrap; else cur.scrapOut += prevScrap - s.scrap;
      prevCash = s.cash; prevScrap = s.scrap;
      last = t;
    } });
    for (let i = 0; i < stages.length; i++) { const e = (stages[i + 1]?.t0 ?? last) - stages[i].t0; stages[i].rate = stages[i].earned / Math.max(1, e / 60); }
    const out = [`${who} player · earned $/active min per stretch · an 8 h away claim at the stretch's start (Lock-up 0 / 1) in minutes of that play`];
    for (const st of stages) out.push(`${st.car.padEnd(10)} from ${(st.t0 / 60).toFixed(1).padStart(5)} min  $${Math.round(st.rate).toString().padStart(6)}/min  away 8 h $${st.away8.toString().padStart(6)} = ${(st.away8 / Math.max(1, st.rate)).toFixed(1).padStart(5)} min  (Lock-up: $${st.away8l1} = ${(st.away8l1 / Math.max(1, st.rate)).toFixed(1)} min) · scrap ${st.scrap0} +${st.scrapIn} −${st.scrapOut}`);
    const log = L.log.filter((l) => { const t = Number(l.split('s ')[0]); return t >= startLog && t <= endLog; });
    console.log(out.join('\n') + (log.length ? `\n\nbot log ${startLog}–${endLog} s:\n${log.join('\n')}` : ''));
  });
});

void EVENTS;
