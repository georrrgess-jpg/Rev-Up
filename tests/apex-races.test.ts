// 1.29 Apex — the Apex Frontier (src/data/apex.ts): about fifteen harder late-game races on four new locations, the five
// Apex car unlock races chained after the Vortex RS, a three-round series, two bosses and a field of new rivals.
// Every event is valid and resolvable; every field is new; each course has its own scenery; and each field is
// calibrated (at heat neutral: no `heat` in the race setup, so core/heat.ts adds nothing) on a strong Uprated build of
// the best existing car for the course: a clean, boosted run wins most seeds but not every one, and missed shifts or
// no boost lose even on that build. Across the frontier a clean driver wins most of the races, not all of them.
//
// Rival pace tuner (prints only):        PROBE=1 npx vitest run tests/apex-races.test.ts -t tuner
// Car survey per course (prints only):   PROBE=1 npx vitest run tests/apex-races.test.ts -t survey
import { describe, expect, it } from 'vitest';
import * as P from '../src/core/progression';
import { statsFromContrib } from '../src/core/loadout';
import { RaceSim, ShiftPolicy } from '../src/core/race';
import { mph } from '../src/core/units';
import { RIVAL_LOOKS } from '../src/data/rivalCars';
import { APEX_AFTER, APEX_EVENTS, APEX_FINISHES, APEX_IDS, APEX_PACE, APEX_RIVALS, APEX_TRACKS, APEX_UNLOCK_EVENTS } from '../src/data/apex';
import { MORE_AFTER, MORE_IDS } from '../src/data/moreRaces';
import {
  BLUEPRINT_FINISHES, CARS, CarId, DISTRICTS, EVENTS, RIVALS, RIVAL_PACE, TIER_STAT, TRACKS, TUNE_STEP, carById, eventById, trackLength,
} from '../src/data/tables';
import { SCENERY_TRACKS } from '../src/render/sceneryTracks';
import { listEvents } from '../src/ui/raceSort';
import { emptyGame } from './helpers';

type Nitro = 'none' | 'late' | 'perfect';
type Input = [ShiftPolicy, Nitro];
/** A build: a car Uprated to `tier` with parts of that tier in all three slots and `tune` Tune-ups. */
interface UBuild { car: CarId; tier: number; tune: number }
const UB = (car: CarId, tier: number, tune = 3): UBuild => ({ car, tier, tune });
const hasCar = (id: string) => CARS.some((c) => c.id === id);

function statsOf(b: UBuild) {
  const st = statsFromContrib(b.car, TIER_STAT[b.tier], TIER_STAT[b.tier], TIER_STAT[b.tier], b.tier);
  const k = 1 + b.tune * TUNE_STEP;
  return { top: st.top * k, accel: st.accel * k, grip: st.grip * k };
}

/** Nitro a late garage brings: a full bank (NITRO_CAP 3 plus a tank upgrade), so one charge per boost zone, at most 4. */
const chargesFor = (eventId: string) => Math.min(4, TRACKS[eventById(eventId).track].segments.filter((g) => g.window).length);

/** One race on a fixed seed (no heat: static pace only). */
function race(eventId: string, b: UBuild, [shift, nitro]: Input, seed: number) {
  const e = eventById(eventId);
  const sim = new RaceSim({ eventId, seed: seed * 101, player: { name: 'p', car: b.car, stats: statsOf(b), paint: '#fff', perfectMul: carById(b.car).perfectMul }, nitroCharges: nitro === 'none' ? 0 : chargesFor(eventId), shift, rivalShift: P.rivalShiftFor(e), analysis: false });
  while (!sim.done) {
    if (sim.charges > 0 && sim.player.nitroLeft <= 0 && sim.player.finishTime === null) {
      const { active } = sim.windowState();
      if (nitro === 'perfect' && active && !sim.usedWindows.has(active.segIndex)) sim.tapNitro();
      if (nitro === 'late' && !active && sim.windows.some((w) => sim.player.x > w.end && sim.player.x < w.end + 25)) sim.tapNitro();
    }
    sim.step();
  }
  const o = sim.outcome();
  return { time: o.playerTime ?? 99, place: o.place, trap: mph(o.trapSpeed ?? 0) };
}
const wins = (id: string, b: UBuild, inp: Input, seeds: number) => { let n = 0; for (let s = 1; s <= seeds; s++) if (race(id, b, inp, s).place === 1) n++; return n; };

/** The deciding rival's finish time on each seed (the player out of the way). */
function rivalTimes(eventId: string, seeds: number): number[] {
  const e = eventById(eventId);
  const out: number[] = [];
  for (let seed = 1; seed <= seeds; seed++) {
    const sim = new RaceSim({ eventId, seed: seed * 101, player: { name: 'p', car: 'junker', stats: { top: 300, accel: 40, grip: 9 }, paint: '#fff' }, nitroCharges: 0, rivalShift: P.rivalShiftFor(e), analysis: false });
    while (!sim.done) sim.step();
    out.push(Math.min(...sim.racers.filter((r) => !r.isPlayer).map((r) => r.finishTime ?? 99)));
  }
  return out;
}

const CLEAN: Input = ['clean', 'perfect'];
const SLOPPY: Input[] = [['missed', 'late'], ['missed', 'none'], ['ordinary', 'none']];
/** Each raced event: the reference build (the best existing car for the course, Uprated to the event's cap with three
 *  Tune-ups) and an under-built car (the same car a tier lower) that must lose driven decently (shifts a beat late). */
// (the best pre-Apex car on each course at its cap: the Nocturne GT on the dam, the Zephyr E-One in the caldera, the
// Vortex RS on the ice, the Corsair SV12 at the gantries, the Raijin RZ on the crawlerway; each Apex car is a touch
// quicker than these on its own course, see the survey)
const TARGETS: Record<string, { ref: UBuild; under: UBuild }> = {
  'ax-zenith': { ref: UB('nocturne', 12), under: UB('nocturne', 11) },
  'ax-ember': { ref: UB('zephyr', 12), under: UB('zephyr', 11) },
  'ax-obsidian': { ref: UB('zephyr', 12), under: UB('zephyr', 11) },
  'ax-cinder': { ref: UB('zephyr', 13), under: UB('zephyr', 12) },
  'ax-aurora': { ref: UB('vortex', 13), under: UB('vortex', 12) },
  'ax-whiteout': { ref: UB('vortex', 13), under: UB('vortex', 12) },
  'ax-cup-1': { ref: UB('vortex', 13), under: UB('vortex', 12) },
  'ax-cup-2': { ref: UB('nocturne', 13), under: UB('nocturne', 12) },
  'ax-cup-3': { ref: UB('corsair', 13), under: UB('corsair', 12) },
  'ax-tachyon': { ref: UB('corsair', 13), under: UB('corsair', 12) },
  'ax-tminus': { ref: UB('raijin', 14), under: UB('raijin', 13) },
  'ax-floodgate': { ref: UB('nocturne', 14), under: UB('nocturne', 13) },
  'ax-helion': { ref: UB('raijin', 14), under: UB('raijin', 13) },
  'ax-eclipse': { ref: UB('corsair', 15), under: UB('corsair', 14) },
};
const UNDER: Input = ['ordinary', 'late'];
const SEEDS = 8;
/** The share of seeds a clean, boosted run on the reference build is tuned to win. */
const TARGET_WIN = 0.75;

describe('apex races: data', () => {
  it('fifteen-odd events, every one valid, all in the Apex Frontier, listed and placed after the Neon Skyline', () => {
    expect(APEX_EVENTS.length).toBeGreaterThanOrEqual(15);
    expect(APEX_EVENTS.length).toBeLessThanOrEqual(20);
    const ids = EVENTS.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(DISTRICTS.apex.enabled).toBe(true);
    for (const e of APEX_EVENTS) {
      expect(EVENTS, e.id).toContain(e);
      expect(eventById(e.id)).toBe(e);
      expect(e.district, e.id).toBe('apex');
      expect(TRACKS[e.track], e.id).toBe((APEX_TRACKS as Record<string, unknown>)[e.track]);
      expect(e.payout.cash).toHaveLength(4);
      for (let i = 1; i < 4; i++) expect(e.payout.cash[i], e.id).toBeLessThanOrEqual(e.payout.cash[i - 1]);
      expect(e.blurb.length, e.id).toBeGreaterThan(20);
      expect(e.requires.cap, e.id).toBeGreaterThanOrEqual(12); // an Uprated garage only
      expect(e.requires.rep, e.id).toBeUndefined();
      if (e.requires.afterWin) expect(APEX_IDS.has(e.requires.afterWin), e.id).toBe(true);
      if (e.timeAttack || e.speedTrap) expect(e.rivals, e.id).toEqual([]);
      else { expect(e.rivals.length, e.id).toBeGreaterThanOrEqual(1); expect(e.rivalShift, e.id).toBe('clean'); }
      if (e.boss) { expect(e.rivals).toContain(e.boss.rival); expect(RIVALS[e.boss.rival].boss).toBe(true); expect(APEX_FINISHES.map((f) => f.name)).toContain(e.boss.reward.blueprint); }
      expect(APEX_AFTER[e.id]).toBe('launch-final');
      expect(MORE_AFTER[e.id]).toBe('launch-final'); // the side-race rules of data/moreRaces.ts apply
      expect(MORE_IDS.has(e.id)).toBe(true);
      expect(listEvents()).toContain(e);
      if (e.rivals.length) expect(RIVAL_PACE[e.id], e.id).toBe(APEX_PACE[e.id]);
    }
    // the formats: grid races, a drag, a speed trap, a time attack, a three-round series, a boss duel and a boss with a field
    expect(APEX_EVENTS.filter((e) => e.speedTrap)).toHaveLength(1);
    expect(APEX_EVENTS.filter((e) => e.timeAttack)).toHaveLength(1);
    expect(APEX_EVENTS.filter((e) => e.series).map((e) => e.series!.round)).toEqual([1, 2, 3]);
    const bosses = APEX_EVENTS.filter((e) => e.boss);
    expect(bosses.map((e) => e.rivals.length).sort()).toEqual([1, 3]);
    for (const f of APEX_FINISHES) expect(BLUEPRINT_FINISHES.some((b) => b.name === f.name && b.paint === f.paint), f.name).toBe(true);
  });

  it('the five unlock races are chained after the Vortex RS, each paying more than the one before', () => {
    expect([...APEX_UNLOCK_EVENTS]).toEqual(['ax-zenith', 'ax-obsidian', 'ax-aurora', 'ax-tachyon', 'ax-helion']);
    const evs = APEX_UNLOCK_EVENTS.map(eventById);
    expect(evs[0].requires.car).toBe('vortex');
    for (let i = 1; i < evs.length; i++) {
      expect(evs[i].requires.afterWin).toBe(evs[i - 1].id);
      expect(evs[i].payout.cash[0]).toBeGreaterThan(evs[i - 1].payout.cash[0]);
    }
    expect(evs[4].boss).toBeTruthy();
    for (const c of CARS) if (c.unlock?.event?.startsWith('ax-')) expect(c.unlock.event).toBe(`ax-${c.id}`);
    const s = emptyGame();
    s.owned = CARS.filter((c) => c.enabled && !APEX_UNLOCK_EVENTS.includes(`ax-${c.id}` as never) && c.id !== 'vortex').map((c) => c.id);
    s.uprate = { tempest: 2 };
    s.owned.includes('tempest') || s.owned.push('tempest');
    expect(P.eventUnlocked(s, evs[0]).ok).toBe(false); // no Vortex yet
    s.owned.push('vortex');
    expect(P.eventUnlocked(s, evs[0]).ok).toBe(true);
    expect(P.eventUnlocked(s, evs[1]).ok).toBe(false);
    s.events['ax-zenith'] = { wins: 1, starts: 1, bestPlace: 1, bestTime: 20 } as never;
    expect(P.eventUnlocked(s, evs[1]).ok).toBe(true);
    expect(P.eventUnlocked(s, evs[2]).ok).toBe(false); // T13 and a win at Black Glass
  });

  it('every field is new: new rivals, named once (a series keeps its three), with looks of their own class', () => {
    const before = new Set(EVENTS.filter((e) => !APEX_IDS.has(e.id)).flatMap((e) => e.rivals.map((r) => r.split('@')[0])));
    const used = new Map<string, string>();
    for (const e of APEX_EVENTS) for (const r of e.rivals) {
      const base = r.split('@')[0];
      expect(APEX_RIVALS[base], `${e.id} ${base}`).toBeDefined();
      expect(before.has(base), base).toBe(false);
      const ev = e.series?.id ?? e.id;
      if (used.has(base)) expect(used.get(base), `${base} in two events`).toBe(ev);
      used.set(base, ev);
    }
    expect(used.size).toBe(Object.keys(APEX_RIVALS).length);
    const oldNames = new Set(Object.values(RIVALS).filter((r) => !r.id.split('@')[0].startsWith('ax_')).map((r) => r.name));
    const names = Object.values(APEX_RIVALS).map((r) => r.name);
    expect(new Set(names).size).toBe(names.length);
    for (const n of names) expect(oldNames.has(n), n).toBe(false);
    for (const r of Object.values(APEX_RIVALS)) {
      expect(r.id.startsWith('ax_'), r.id).toBe(true);
      expect(r.line.length, r.id).toBeGreaterThan(20);
      expect(r.paint, r.id).toMatch(/^#[0-9a-f]{6}$/i);
      expect(carById(r.car), r.id).toBeTruthy();
      if (r.look) { expect(RIVAL_LOOKS[r.look], r.id).toBeDefined(); expect(RIVAL_LOOKS[r.look].car, r.id).toBe(r.car); }
    }
  });

  it('four new locations (five courses), each with its own scenery and a different demand', () => {
    const tracks = Object.values(APEX_TRACKS);
    expect(tracks).toHaveLength(5);
    for (const t of tracks) {
      expect(TRACKS[t.id]).toBe(t);
      expect(t.district).toBe('apex');
      expect(t.segments[0].type).toBe('launch');
      expect(t.segments.some((g) => g.window), t.id).toBe(true);
      expect(SCENERY_TRACKS, t.id).toContain(t.id);
    }
    // the demands: a 2 km top-speed crest, a tight caldera (four boost zones), sweepers on the ice (r 60–150), mid-speed
    // bends between fast straights at the gantries (r 35–60), a long launch into a rolling bend on the crawlerway
    const T = APEX_TRACKS;
    expect(trackLength(T.ironwall)).toBeGreaterThan(1800);
    expect(T.caldera.segments.filter((g) => g.window).length).toBeGreaterThanOrEqual(4);
    expect(T.caldera.segments.filter((g) => g.type === 'bend').every((g) => g.radius! <= 32)).toBe(true);
    expect(T.icerun.segments.filter((g) => g.type === 'hwbend').every((g) => g.radius! >= 60 && g.radius! <= 150)).toBe(true);
    expect(T.gantry.segments.filter((g) => g.type === 'bend').every((g) => g.radius! >= 35 && g.radius! <= 60)).toBe(true);
    expect(T.crawler.segments[0].length).toBeGreaterThanOrEqual(250);
  });
});

describe('apex races: economy', () => {
  it('purses sit above the Neon Skyline and beside the Beyond ladder; no fountain', () => {
    const vortex = eventById('sx-vortex').payout.cash[0];
    const beyondTop = Math.max(...EVENTS.filter((e) => e.requires.cap && !APEX_IDS.has(e.id) && !e.boss).map((e) => e.payout.cash[0]));
    for (const e of APEX_EVENTS) {
      if (e.speedTrap || e.timeAttack) continue;
      expect(e.payout.cash[0], e.id).toBeGreaterThan(vortex);
      expect(e.payout.cash[0], e.id).toBeLessThanOrEqual(beyondTop);
    }
    // the bosses' rewards stay under the Beyond Ten crown
    for (const e of APEX_EVENTS) if (e.boss) expect(e.boss.reward.cash).toBeLessThan(eventById('beyond-5').boss!.reward.cash);
    // away earnings never read an Apex purse
    const s = emptyGame();
    s.owned = CARS.filter((c) => c.enabled).map((c) => c.id); s.uprate = { vortex: 5 }; s.rep = 1e6;
    s.bosses = Object.values(RIVALS).filter((r) => r.boss).map((r) => r.id);
    for (const e of EVENTS) s.events[e.id] = { wins: 1, starts: 1, bestPlace: 1, bestTime: 20 } as never;
    expect(APEX_IDS.has(P.stagePurse(s).event.id)).toBe(false);
  });
});

describe('apex races: calibration (heat neutral)', () => {
  it('a clean, boosted run on the reference build wins most seeds; sloppy runs and an under-built car lose', () => {
    const fails: string[] = [], table: string[] = [];
    let won = 0, raced = 0;
    for (const [id, t] of Object.entries(TARGETS)) {
      const w = wins(id, t.ref, CLEAN, SEEDS);
      const sloppy = SLOPPY.map((i) => wins(id, t.ref, i, SEEDS));
      const under = wins(id, t.under, UNDER, SEEDS);
      won += w; raced += SEEDS;
      table.push(`${id.padEnd(14)} ${t.ref.car} T${t.ref.tier}  clean ${w}/${SEEDS}  sloppy ${sloppy.join('/')}  under ${under}`);
      if (w < SEEDS / 2) fails.push(`${id}: a clean run should win most seeds (${w}/${SEEDS})`);
      sloppy.forEach((n, i) => { if (n > 1) fails.push(`${id}: ${SLOPPY[i].join('/')} should lose (${n}/${SEEDS})`); });
      if (under > 1) fails.push(`${id}: the under-built ${t.under.car} T${t.under.tier} should lose (${under}/${SEEDS})`);
    }
    // most but not all: across the frontier a clean driver loses some
    const rate = won / raced;
    if (rate < 0.6 || rate > 0.92) fails.push(`clean win rate ${rate.toFixed(2)} should sit between 0.60 and 0.92`);
    if (fails.length || process.env.PROBE) console.log(table.join('\n') + `\nclean win rate ${(rate * 100).toFixed(0)}%`);
    expect(fails).toEqual([]);
  }, 600_000);

  it('solo events: bronze for a decent run on the reference build, gold only for a clean, boosted one', () => {
    const trap = eventById('ax-dam-trap'), ta = eventById('ax-caldera-ta');
    const nb = UB('nocturne', 12), vb = UB('zephyr', 12);
    expect(race(trap.id, nb, ['ordinary', 'late'], 1).trap).toBeGreaterThanOrEqual(trap.speedTrap!.bronze);
    expect(race(trap.id, nb, ['ordinary', 'late'], 1).trap).toBeLessThan(trap.speedTrap!.gold);
    expect(race(trap.id, UB('nocturne', 13), CLEAN, 1).trap).toBeGreaterThanOrEqual(trap.speedTrap!.gold);
    expect(race(trap.id, UB('nocturne', 13), ['missed', 'none'], 1).trap).toBeLessThan(trap.speedTrap!.gold);
    expect(race(ta.id, vb, ['ordinary', 'late'], 1).time).toBeLessThanOrEqual(ta.timeAttack!.bronze);
    expect(race(ta.id, UB('zephyr', 13), CLEAN, 1).time).toBeLessThanOrEqual(ta.timeAttack!.gold);
    expect(race(ta.id, UB('zephyr', 13), ['missed', 'none'], 1).time).toBeGreaterThan(ta.timeAttack!.gold);
  }, 120_000);
});

describe.skipIf(!process.env.PROBE)('apex races: tuner', () => {
  it('prints APEX_PACE (clean, boosted reference run beats the deciding rival on ~TARGET_WIN of seeds)', () => {
    const seeds = 16, out: string[] = [], notes: string[] = [];
    for (const [id, t] of Object.entries(TARGETS)) {
      const e = eventById(id);
      const tWin = race(id, t.ref, CLEAN, 1).time;
      const tSloppy = Math.min(...SLOPPY.map((i) => race(id, t.ref, i, 1).time), race(id, t.under, UNDER, 1).time);
      const base = e.rivals.map((r) => ({ ...RIVALS[r].stats }));
      const apply = (m: number) => e.rivals.forEach((r, i) => { RIVALS[r].stats = { top: base[i].top * m, accel: base[i].accel * m, grip: base[i].grip * m }; });
      let lo = 0.6, hi = 1.6;
      for (let k = 0; k < 20; k++) { const mid = (lo + hi) / 2; apply(mid); const beat = rivalTimes(id, seeds).filter((x) => x > tWin).length / seeds; if (beat >= TARGET_WIN) lo = mid; else hi = mid; }
      const m = lo; apply(m);
      const rt = rivalTimes(id, seeds); apply(1);
      out.push(`  '${id}': ${((RIVAL_PACE[id] ?? 1) * m).toFixed(3)},`);
      notes.push(`${id.padEnd(14)} clean ${tWin.toFixed(2)} best sloppy/under ${tSloppy.toFixed(2)} rival ${Math.min(...rt).toFixed(2)}..${Math.max(...rt).toFixed(2)} ×${m.toFixed(3)}`);
    }
    console.log(notes.join('\n') + '\n\nexport const APEX_PACE = {\n' + out.join('\n') + '\n};');
  }, 900_000);
});

describe.skipIf(!process.env.PROBE)('apex races: solo medals', () => {
  it('prints the trap speeds and lap times the medals are set from', () => {
    const r = (id: string, b: UBuild, i: Input) => race(id, b, i, 1);
    for (const [n, t] of [['nocturne', 12], ['nocturne', 13], ['zenith', 12], ['stiletto', 12]] as const) if (hasCar(n)) console.log(`trap ${n} T${t}: ordinary/late ${r('ax-dam-trap', UB(n, t), ['ordinary', 'late']).trap} clean/late ${r('ax-dam-trap', UB(n, t), ['clean', 'late']).trap} clean ${r('ax-dam-trap', UB(n, t), CLEAN).trap} missed ${r('ax-dam-trap', UB(n, t), ['missed', 'none']).trap}`);
    for (const [n, t] of [['zephyr', 12], ['zephyr', 13], ['vortex', 12], ['obsidian', 12]] as const) if (hasCar(n)) console.log(`ta ${n} T${t}: ordinary/late ${r('ax-caldera-ta', UB(n, t), ['ordinary', 'late']).time.toFixed(2)} clean/late ${r('ax-caldera-ta', UB(n, t), ['clean', 'late']).time.toFixed(2)} clean ${r('ax-caldera-ta', UB(n, t), CLEAN).time.toFixed(2)} missed ${r('ax-caldera-ta', UB(n, t), ['missed', 'none']).time.toFixed(2)}`);
  });
});

describe.skipIf(!process.env.PROBE)('apex races: home cars', () => {
  it('prints how each Apex car does in its own unlock race at the event cap (clean, boosted) against the tuned field', () => {
    for (const id of APEX_UNLOCK_EVENTS) {
      const car = id.slice(3);
      if (!hasCar(car)) continue;
      const tier = eventById(id).requires.cap!;
      const ref = TARGETS[id].ref;
      console.log(`${id.padEnd(12)} ${car} T${tier}: clean ${wins(id, UB(car as CarId, tier), CLEAN, SEEDS)}/${SEEDS} sloppy ${SLOPPY.map((i) => wins(id, UB(car as CarId, tier), i, SEEDS)).join('/')}  (ref ${ref.car} ${wins(id, ref, CLEAN, SEEDS)}/${SEEDS})`);
    }
  });
});

describe.skipIf(!process.env.PROBE)('apex races: survey', () => {
  it('prints the fastest cars on each course at its cap (clean, boosted), the Apex cars included', () => {
    const field = ['tempest', 'sovereign', 'meridian', 'stiletto', 'proto', 'mako', 'vireo', 'spectre', 'raijin', 'corsair', 'zephyr', 'nocturne', 'vortex', 'zenith', 'obsidian', 'aurora', 'tachyon', 'helion'].filter(hasCar) as CarId[];
    for (const e of APEX_EVENTS) {
      const tier = e.requires.cap ?? 12;
      const rows = field.map((c) => [c, race(e.id, UB(c, tier), CLEAN, 1)] as const).sort((a, b) => a[1].time - b[1].time);
      console.log(`${e.id.padEnd(14)} T${tier} ${rows.slice(0, 7).map(([c, r]) => `${c} ${r.time.toFixed(2)}${e.speedTrap ? `(${r.trap})` : ''}`).join('  ')}`);
    }
  }, 900_000);
});
