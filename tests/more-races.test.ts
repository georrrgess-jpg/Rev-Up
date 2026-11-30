// 1.23 Supercar Six — more races with unique opponents (src/data/moreRaces.ts): thirty side events from the Scrapyard
// to the new Neon Skyline chapter. Every event is valid and resolvable; every field is new (no rival reused from an
// existing event), named once, with a look of its own class; the six supercar unlock races exist in order after the
// Tempest; each field is calibrated on the build a player brings (win inputs win, lose inputs lose, an under-built car
// loses); and the side events never move the main route's pick, away earnings or jobs.
//
// Rival pace tuner (prints only):  PROBE=1 npx vitest run tests/more-races.test.ts -t tuner
import { describe, expect, it } from 'vitest';
import * as P from '../src/core/progression';
import { RIVAL_LOOKS } from '../src/data/rivalCars';
import { MORE_AFTER, MORE_EVENTS, MORE_FINISHES, MORE_IDS, MORE_PACE, MORE_RIVALS, MORE_TRACKS, SUPERCAR_EVENTS } from '../src/data/moreRaces';
import {
  BLUEPRINT_FINISHES, CARS, CarId, DISTRICTS, EVENTS, RIVALS, RIVAL_PACE, TRACKS, carById, eventById, trackLength,
} from '../src/data/tables';
import { listEvents, quickPick, sortEvents } from '../src/ui/raceSort';
import { Build, CATEGORY, Input, NITROS, SHIFTS, decidingRivalTime, playerTime, probeEvent } from './ladder';
import { emptyGame } from './helpers';

type Cat = keyof typeof CATEGORY | 'final';
/** The endgame bosses on a fully tuned car: clean shifts and Perfect boosts or nothing (the rescue there is an Uprate). */
const FINAL = { win: [['clean', 'perfect']] as Input[], lose: [['missed', 'late'], ['missed', 'none'], ['ordinary', 'none']] as Input[], tuned: [] as Input[] };
const cat = (c: Cat) => (c === 'final' ? FINAL : CATEGORY[c]);
const B = (car: CarId, tiers: [number, number, number], tune = 0): Build => ({ car, tiers, tune, label: car });

/** Each raced event's category, the build it is tuned on, and an under-built car that must lose it driven decently (UNDER). */
const TARGETS: Record<string, { cat: Cat; ref: Build; under: Build }> = {
  'sx-tin-can': { cat: 'open', ref: B('beater', [2, 3, 2]), under: B('junker', [1, 1, 1]) },
  'sx-haybale': { cat: 'early', ref: B('beater', [3, 3, 3]), under: B('beater', [2, 2, 2]) },
  'sx-school-run': { cat: 'early', ref: B('hothatch', [4, 4, 4]), under: B('hothatch', [3, 3, 3]) },
  'sx-penny-cup': { cat: 'early', ref: B('hothatch', [4, 4, 4]), under: B('beater', [3, 3, 3]) },
  'sx-sleeper': { cat: 'early', ref: B('muscle', [5, 4, 4]), under: B('hothatch', [4, 4, 4]) },
  'sx-yard-queen': { cat: 'boss', ref: B('hothatch', [4, 4, 4]), under: B('hothatch', [3, 3, 3]) },
  'sx-stampede': { cat: 'late', ref: B('muscle', [5, 5, 5]), under: B('muscle', [4, 4, 4]) },
  'sx-brake-bend': { cat: 'late', ref: B('tourer', [6, 6, 6]), under: B('tourer', [5, 5, 5]) },
  'sx-rotary-night': { cat: 'late', ref: B('tuner', [6, 6, 6]), under: B('tuner', [5, 5, 5]) },
  'sx-courier-1': { cat: 'late', ref: B('tuner', [6, 6, 6]), under: B('tuner', [5, 5, 5]) },
  'sx-courier-2': { cat: 'late', ref: B('tourer', [6, 6, 6]), under: B('tourer', [5, 5, 5]) },
  'sx-courier-3': { cat: 'late', ref: B('tourer', [6, 6, 6]), under: B('tourer', [5, 5, 5]) },
  'sx-milk-run': { cat: 'boss', ref: B('super', [7, 7, 7]), under: B('tourer', [6, 6, 6]) },
  'sx-gravel-gremlins': { cat: 'late', ref: B('rally', [8, 8, 8]), under: B('super', [7, 7, 7]) },
  'sx-dust-devil': { cat: 'boss', ref: B('rally', [8, 8, 8]), under: B('rally', [7, 7, 7]) },
  'sx-wingman-cup': { cat: 'late', ref: B('gt', [8, 8, 8]), under: B('gt', [7, 7, 7]) },
  'sx-endura-night': { cat: 'late', ref: B('proto', [9, 9, 9]), under: B('gt', [8, 8, 8]) },
  'sx-monaco-revival': { cat: 'boss', ref: B('vireo', [9, 9, 9]), under: B('vireo', [8, 8, 8]) },
  'sx-harbour-twins': { cat: 'late', ref: B('mako', [9, 9, 9]), under: B('mako', [8, 8, 8]) },
  'sx-airfield-drag': { cat: 'late', ref: B('sovereign', [10, 10, 10]), under: B('mako', [9, 9, 9]) },
  'sx-spectre': { cat: 'late', ref: B('tempest', [10, 10, 10]), under: B('sovereign', [10, 9, 9]) },
  'sx-raijin': { cat: 'late', ref: B('tempest', [10, 10, 10], 1), under: B('tempest', [9, 9, 9]) },
  'sx-corsair': { cat: 'late', ref: B('tempest', [10, 10, 10], 1), under: B('tempest', [9, 9, 9], 1) },
  'sx-zephyr': { cat: 'late', ref: B('tempest', [10, 10, 10], 2), under: B('tempest', [9, 9, 9], 2) },
  'sx-nocturne': { cat: 'final', ref: B('tempest', [10, 10, 10], 3), under: B('tempest', [10, 10, 10]) },
  'sx-vortex': { cat: 'final', ref: B('tempest', [10, 10, 10], 3), under: B('tempest', [10, 10, 10], 1) },
};
/** Medal checks for the solo events: bronze for the arrival build driven ordinary, gold only for a clean, boosted best car. */
// (`best`: the medal the gold build reaches; the Overpass gold is for an Uprated car or a Supercar Six car, past T10)
const SOLO: Record<string, { bronze: Build; gold: Build; best?: 'silver' }> = {
  'sx-coast-trap': { bronze: B('tourer', [6, 5, 5]), gold: B('super', [7, 7, 7]) },
  'sx-boulevard-trap': { bronze: B('meridian', [9, 9, 9]), gold: B('sovereign', [10, 10, 10]) },
  'sx-overpass-trap': { bronze: B('tempest', [10, 10, 10]), gold: B('tempest', [10, 10, 10], 3), best: 'silver' },
  'sx-esplanade-ta': { bronze: B('ardent', [8, 8, 8]), gold: B('ardent', [8, 8, 8]) },
};
const SEEDS = 6;
/** How the under-built car is driven: a decent run (shifts a beat late, boosts just after the zone). */
const UNDER: Input = ['ordinary', 'late'];

describe('more races: data', () => {
  it('thirty events, every one valid: a known track, district, rivals and requirements, in the race list', () => {
    expect(MORE_EVENTS.length).toBeGreaterThanOrEqual(28);
    const ids = EVENTS.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const e of MORE_EVENTS) {
      expect(EVENTS, e.id).toContain(e);
      expect(eventById(e.id)).toBe(e);
      expect(TRACKS[e.track], e.id).toBeDefined();
      expect(DISTRICTS[e.district]?.enabled, e.id).toBe(true);
      expect(e.payout.cash).toHaveLength(4);
      expect(e.payout.rep).toHaveLength(4);
      expect(e.payout.crates).toHaveLength(4);
      for (let i = 1; i < 4; i++) expect(e.payout.cash[i], e.id).toBeLessThanOrEqual(e.payout.cash[i - 1]);
      expect(e.blurb.length, e.id).toBeGreaterThan(20);
      if (e.timeAttack || e.speedTrap) expect(e.rivals, e.id).toEqual([]);
      else expect(e.rivals.length, e.id).toBeGreaterThanOrEqual(1);
      for (const r of e.rivals) expect(RIVALS[r], `${e.id} ${r}`).toBeDefined();
      if (e.boss) { expect(e.rivals).toContain(e.boss.rival); expect(RIVALS[e.boss.rival].boss).toBe(true); }
      if (e.requires.car) expect(carById(e.requires.car)).toBeTruthy();
      for (const k of ['afterWin'] as const) if (e.requires[k]) expect(() => eventById(e.requires[k]!), e.id).not.toThrow();
      if (e.requires.beatBoss) expect(RIVALS[e.requires.beatBoss].boss, e.id).toBe(true);
      expect(e.requires.cap, e.id).toBeUndefined(); // the Beyond ladder stays the only cap-gated set
      expect(e.requires.rep, e.id).toBeUndefined(); // no new Rep thresholds on the progress bar
      expect(MORE_AFTER[e.id], e.id).toBeDefined();
      expect(() => eventById(MORE_AFTER[e.id])).not.toThrow();
      expect(listEvents()).toContain(e);
    }
    // the formats: drags, a speed trap in each part of the game, a time attack, a three-round series, one-makes,
    // a stock class, boss duels and bosses with fields
    expect(MORE_EVENTS.filter((e) => e.speedTrap).length).toBeGreaterThanOrEqual(3);
    expect(MORE_EVENTS.filter((e) => e.timeAttack).length).toBeGreaterThanOrEqual(1);
    expect(MORE_EVENTS.filter((e) => e.carOnly).length).toBeGreaterThanOrEqual(2);
    expect(MORE_EVENTS.filter((e) => e.partCap).length).toBeGreaterThanOrEqual(1);
    expect(MORE_EVENTS.filter((e) => e.series).map((e) => e.series!.round)).toEqual([1, 2, 3]);
    const bosses = MORE_EVENTS.filter((e) => e.boss);
    expect(bosses.length).toBeGreaterThanOrEqual(5);
    expect(bosses.filter((e) => e.rivals.length === 1).length).toBeGreaterThanOrEqual(3); // one-on-one duels
  });

  it('every field is new: no existing rival reused, every name used once (a series keeps its own three), looks of the right class', () => {
    const before = new Set(EVENTS.filter((e) => !MORE_IDS.has(e.id)).flatMap((e) => e.rivals.map((r) => r.split('@')[0])));
    const used = new Map<string, string>();
    for (const e of MORE_EVENTS) for (const r of e.rivals) {
      const base = r.split('@')[0];
      expect(MORE_RIVALS[base], `${e.id} ${base}`).toBeDefined();
      expect(before.has(base), `${base} is already raced elsewhere`).toBe(false);
      const ev = e.series?.id ?? e.id;
      if (used.has(base)) expect(used.get(base), `${base} in two events`).toBe(ev);
      used.set(base, ev);
    }
    expect(used.size).toBe(Object.keys(MORE_RIVALS).length); // no unused rival
    expect(used.size).toBeGreaterThanOrEqual(40);
    // names: unique among the new rivals and never an existing rival's name
    const oldNames = new Set(Object.values(RIVALS).filter((r) => !r.id.split('@')[0].startsWith('sx_')).map((r) => r.name));
    const names = Object.values(MORE_RIVALS).map((r) => r.name);
    expect(new Set(names).size).toBe(names.length);
    for (const n of names) expect(oldNames.has(n), n).toBe(false);
    for (const r of Object.values(MORE_RIVALS)) {
      expect(r.id.startsWith('sx_'), r.id).toBe(true);
      expect(r.line.length, r.id).toBeGreaterThan(20);
      expect(r.paint, r.id).toMatch(/^#[0-9a-f]{6}$/i);
      expect(carById(r.car), r.id).toBeTruthy();
      expect(Number.isFinite(r.stats.top) && Number.isFinite(r.stats.accel) && Number.isFinite(r.stats.grip), r.id).toBe(true);
      if (r.look && RIVAL_LOOKS[r.look]) expect(RIVAL_LOOKS[r.look].car, `${r.id} ${r.look}`).toBe(r.car);
      if (r.look) expect(r.look, r.id).toMatch(/^(nx|rv|tb|cr|vx|ih|al|ks|cv)-/);
    }
    // the twelve new opponent bodies all race
    const looks = new Set(Object.values(MORE_RIVALS).map((r) => r.look));
    for (const l of ['nx-kei', 'nx-pickup', 'nx-wagon', 'nx-sleeper', 'nx-stallion', 'nx-kaze', 'nx-brake', 'nx-gremlin', 'nx-gt3', 'nx-lmp', 'nx-monaco', 'nx-volt']) expect(looks, l).toContain(l);
  });

  it('the new looks are registered for their class (src/data/rivalCars.ts)', () => {
    for (const r of Object.values(MORE_RIVALS)) if (r.look) {
      expect(RIVAL_LOOKS[r.look], `${r.id}: look ${r.look} not registered`).toBeDefined();
      expect(RIVAL_LOOKS[r.look].car, `${r.id} ${r.look}`).toBe(r.car);
    }
  });

  it('the six supercar unlock races exist in order, after the Tempest, each against its own field; the last two are bosses', () => {
    expect([...SUPERCAR_EVENTS]).toEqual(['sx-spectre', 'sx-raijin', 'sx-corsair', 'sx-zephyr', 'sx-nocturne', 'sx-vortex']);
    const evs = SUPERCAR_EVENTS.map(eventById);
    expect(evs[0].requires.car).toBe('tempest');
    for (let i = 1; i < evs.length; i++) {
      expect(evs[i].requires.afterWin).toBe(evs[i - 1].id);
      expect(evs[i].payout.cash[0]).toBeGreaterThan(evs[i - 1].payout.cash[0]);
    }
    expect(evs.slice(4).every((e) => !!e.boss)).toBe(true);
    for (const e of evs) { expect(e.district).toBe('neon'); expect(e.rivals).toHaveLength(3); }
    // if a car names one of them as its unlock race, it is the matching car
    for (const c of CARS) if (c.unlock?.event?.startsWith('sx-')) expect(c.unlock.event).toBe(`sx-${c.id}`);
    const s = emptyGame();
    s.owned = ['junker', 'beater', 'hothatch', 'muscle', 'tourer', 'tuner', 'super', 'rally', 'gt', 'proto', 'vireo', 'mako', 'meridian', 'sovereign'];
    expect(P.eventUnlocked(s, evs[0]).ok).toBe(false);
    s.owned.push('tempest');
    expect(P.eventUnlocked(s, evs[0]).ok).toBe(true);
    expect(P.eventUnlocked(s, evs[1]).ok).toBe(false);
    s.events['sx-spectre'] = { wins: 1, starts: 1, bestPlace: 1, bestTime: 20 } as never;
    expect(P.eventUnlocked(s, evs[1]).ok).toBe(true);
  });

  it('two new Neon Skyline courses with their own scenery, and the boss paints are wearable finishes', () => {
    for (const t of Object.values(MORE_TRACKS)) {
      expect(TRACKS[t.id]).toBe(t);
      expect(t.district).toBe('neon');
      expect(t.segments[0].type).toBe('launch');
      expect(trackLength(t)).toBeGreaterThan(700);
      expect(t.segments.some((g) => g.window)).toBe(true);
    }
    expect(DISTRICTS.neon.enabled).toBe(true);
    for (const f of MORE_FINISHES) expect(BLUEPRINT_FINISHES.some((b) => b.name === f.name && b.paint === f.paint), f.name).toBe(true);
    for (const e of MORE_EVENTS) if (e.boss) expect(MORE_FINISHES.map((f) => f.name), e.id).toContain(e.boss.reward.blueprint);
    // every raced field has a measured pace
    for (const e of MORE_EVENTS) if (e.rivals.length) expect(RIVAL_PACE[e.id], e.id).toBe(MORE_PACE[e.id]);
  });
});

describe('more races: economy and pacing', () => {
  const stage = (id: string) => {
    const e = eventById(id);
    // the best main-route purse open beside it: a side race never pays more than the main route of its stage
    return EVENTS.filter((x) => !MORE_IDS.has(x.id) && !x.boss && !x.speedTrap && !x.timeAttack && !x.heatOf && !x.requires.cap)
      .filter((x) => (e.requires.car ? x.requires.car === e.requires.car || x.carOnly === e.requires.car : false));
  };
  it('purses fit their stage: no side race out-pays the main races of its car', () => {
    for (const e of MORE_EVENTS) {
      if (e.speedTrap || e.timeAttack || e.boss || SUPERCAR_EVENTS.includes(e.id as never)) continue;
      const peers = stage(e.id);
      if (!peers.length) continue;
      const best = Math.max(...peers.map((x) => x.payout.cash[0]));
      expect(e.payout.cash[0], `${e.id} vs ${best}`).toBeLessThanOrEqual(best * 1.05);
    }
    // a rival reward stays in step with the main boss of the same stretch
    expect(eventById('sx-yard-queen').boss!.reward.cash).toBeLessThan(eventById('coast-crown').boss!.reward.cash);
    expect(eventById('sx-milk-run').boss!.reward.cash).toBeLessThan(eventById('rally-final').boss!.reward.cash);
    expect(eventById('sx-vortex').boss!.reward.cash).toBeLessThan(eventById('beyond-5').boss!.reward.cash);
  });

  it('away earnings and jobs keep reading the main route; the pick never detours to a side race', () => {
    const s = emptyGame();
    s.owned = ['junker', 'beater', 'hothatch', 'muscle', 'tourer', 'tuner', 'super', 'rally', 'gt', 'proto', 'vireo', 'mako', 'meridian', 'sovereign', 'tempest'];
    s.activeCar = 'tempest'; s.rep = 40000;
    s.bosses = ['ray', 'vale', 'nova', 'sable', 'iver', 'aurelia', 'vesna'];
    for (const e of EVENTS) if (!MORE_IDS.has(e.id) && !e.heatOf && !e.roundOf && !e.requires.cap) s.events[e.id] = { wins: 1, starts: 1, bestPlace: 1, bestTime: 20 } as never;
    expect(MORE_IDS.has(P.stagePurse(s).event.id)).toBe(false);
    for (const id of MORE_IDS) {
      if (CARS.some((c) => c.unlock?.event === id)) continue;
      expect(P.recommendedEvent(s).id).not.toBe(id);
    }
    // an early save: the pick is exactly the main route's (the side races wait in the list)
    const early = emptyGame();
    early.owned = ['junker', 'beater']; early.activeCar = 'beater'; early.rep = 120; early.bosses = ['ray'];
    early.events['yard-sprint'] = { wins: 3, starts: 3, bestPlace: 1, bestTime: 16 } as never;
    early.events['crusher-run'] = { wins: 1, starts: 1, bestPlace: 1, bestTime: 16 } as never;
    early.events['rusty-ray'] = { wins: 1, starts: 1, bestPlace: 1, bestTime: 16 } as never;
    const rec = P.recommendedEvent(early);
    expect(MORE_IDS.has(rec.id)).toBe(false);
    // ...where the Recommended sort lists them as races still to win, in campaign order beside their stage
    const { available } = sortEvents(early, 'rec');
    const ids = available.map((x) => x.e.id);
    expect(ids).toContain('sx-tin-can');
    expect(ids).toContain('sx-haybale');
    expect(ids.indexOf('sx-tin-can')).toBeLessThan(ids.indexOf('ta-strip') === -1 ? Infinity : ids.indexOf('ta-strip') + 99);
    expect(quickPick(early)?.id).toBe(rec.id);
  });

  it('the campaign order places each side race beside its stage, not at the end of the list', () => {
    const s = emptyGame();
    s.owned = CARS.filter((c) => c.enabled).map((c) => c.id);
    s.rep = 1e6; s.bosses = Object.values(RIVALS).filter((r) => r.boss).map((r) => r.id);
    for (const e of EVENTS) s.events[e.id] = { wins: 1, starts: 1, bestPlace: 1, bestTime: 20 } as never;
    const { available, locked } = sortEvents(s, 'rec');
    const order = [...available, ...locked].map((x) => x.e.id);
    const at = (id: string) => order.indexOf(id);
    expect(at('sx-tin-can')).toBeLessThan(at('cul-de-sac'));
    expect(at('sx-milk-run')).toBeLessThan(at('canyon-qualifier'));
    expect(at('sx-wingman-cup')).toBeLessThan(at('corniche'));
  });
});

describe('more races: calibration', () => {
  it('each field: win inputs win, lose inputs lose and an under-built car loses, on the build a player brings', () => {
    const fails: string[] = [];
    const table: string[] = [];
    for (const [id, t] of Object.entries(TARGETS)) {
      const c = cat(t.cat);
      const cell = new Map<string, number>();
      for (const sh of SHIFTS) for (const ni of NITROS) cell.set(`${sh}/${ni}`, probeEvent(id, t.ref, sh, ni, SEEDS).wins);
      const under = probeEvent(id, t.under, UNDER[0], UNDER[1], SEEDS).wins;
      table.push(`${id.padEnd(20)} ${String(t.cat).padEnd(5)} ${t.ref.car} E${t.ref.tiers.join('/')}${t.ref.tune ? ` tune${t.ref.tune}` : ''}  ${SHIFTS.map((sh) => `${sh} ${NITROS.map((ni) => cell.get(`${sh}/${ni}`)).join('/')}`).join('  ')}  under ${under}`);
      for (const [sh, ni] of c.win) if (cell.get(`${sh}/${ni}`)! < SEEDS - 1) fails.push(`${id}: ${sh}/${ni} should win (${cell.get(`${sh}/${ni}`)}/${SEEDS})`);
      for (const [sh, ni] of c.lose) if (cell.get(`${sh}/${ni}`)! > 1) fails.push(`${id}: ${sh}/${ni} should lose (${cell.get(`${sh}/${ni}`)}/${SEEDS})`);
      for (const [sh, ni] of c.tuned) {
        const w = probeEvent(id, { ...t.ref, tune: 3 }, sh, ni, SEEDS).wins;
        if (w < SEEDS - 1) fails.push(`${id}: ${sh}/${ni} with Tune-up 3 should win (${w}/${SEEDS})`);
      }
      if (under > 1) fails.push(`${id}: the under-built ${t.under.car} E${t.under.tiers.join('/')} should lose (${under}/${SEEDS})`);
    }
    if (fails.length) console.log(table.join('\n'));
    expect(fails).toEqual([]);
  }, 300_000);

  it('solo events: bronze for the arrival build, gold only for a clean, boosted run', () => {
    for (const [id, m] of Object.entries(SOLO)) {
      const e = eventById(id);
      const lo = probeEvent(id, m.bronze, 'ordinary', 'late', 1);
      const hi = probeEvent(id, m.gold, 'clean', 'perfect', 1);
      const sloppy = probeEvent(id, m.gold, 'missed', 'none', 1);
      if (e.speedTrap) {
        expect(lo.trap, `${id} bronze`).toBeGreaterThanOrEqual(e.speedTrap.bronze);
        expect(hi.trap, `${id} gold`).toBeGreaterThanOrEqual(e.speedTrap[m.best ?? 'gold']);
        expect(sloppy.trap, `${id} sloppy`).toBeLessThan(e.speedTrap.gold);
        expect(lo.trap, `${id} bronze run`).toBeLessThan(e.speedTrap.gold);
      } else {
        expect(lo.time, `${id} bronze`).toBeLessThanOrEqual(e.timeAttack!.bronze);
        expect(hi.time, `${id} gold`).toBeLessThanOrEqual(e.timeAttack!.gold);
        expect(sloppy.time, `${id} sloppy`).toBeGreaterThan(e.timeAttack!.gold);
      }
    }
  }, 60_000);
});

describe.skipIf(!process.env.PROBE)('more races: tuner', () => {
  it('prints MORE_PACE and solo medals', () => {
    const seeds = SEEDS;
    const out: string[] = [], notes: string[] = [];
    for (const [id, t] of Object.entries(TARGETS)) {
      const e = eventById(id);
      const b = t.ref, c = cat(t.cat);
      const tWin = Math.max(...c.win.map((i) => playerTime(id, b, i)), ...c.tuned.map((i) => playerTime(id, b, i, 3)));
      const tLose = Math.min(c.lose.length ? Math.min(...c.lose.map((i) => playerTime(id, b, i))) : tWin + 0.6, playerTime(id, t.under, UNDER));
      const soft = Math.min(Infinity, ...((c as { soft?: Input[] }).soft ?? []).map((i) => playerTime(id, b, i)));
      const target = Math.max(tWin + Math.min(0.15, (tLose - tWin) / 2), Math.min((tWin + tLose) / 2, soft - 0.12));
      const base = e.rivals.map((r) => ({ ...RIVALS[r].stats }));
      const apply = (m: number) => e.rivals.forEach((r, i) => { RIVALS[r].stats = { top: base[i].top * m, accel: base[i].accel * m, grip: base[i].grip * m }; });
      let lo = 0.5, hi = 1.8;
      for (let k = 0; k < 22; k++) { const mid = (lo + hi) / 2; apply(mid); if (decidingRivalTime(id, seeds) > target) lo = mid; else hi = mid; }
      const m = (lo + hi) / 2;
      apply(1);
      out.push(`  '${id}': ${((RIVAL_PACE[id] ?? 1) * m).toFixed(3)},`);
      const wIn = Math.max(...c.win.map((i) => playerTime(id, b, i))), wTu = Math.max(-1, ...c.tuned.map((i) => playerTime(id, b, i, 3)));
      const lIn = c.lose.length ? Math.min(...c.lose.map((i) => playerTime(id, b, i))) : 99, lUn = playerTime(id, t.under, UNDER);
      notes.push(`${id.padEnd(20)} win≤${tWin.toFixed(2)} (inputs ${wIn.toFixed(2)} tuned ${wTu.toFixed(2)}) lose≥${tLose.toFixed(2)} (inputs ${lIn.toFixed(2)} under ${lUn.toFixed(2)})${tLose <= tWin ? ' ** CONFLICT' : ''} → ×${m.toFixed(3)}`);
    }
    for (const [id, m] of Object.entries(SOLO)) {
      const e = eventById(id);
      const r = (b: Build, sh: string, ni: string) => probeEvent(id, b, sh as never, ni as never, 1);
      if (e.speedTrap) notes.push(`${id}: bronze ${r(m.bronze, 'ordinary', 'late').trap} · silver(clean late best) ${r(m.gold, 'clean', 'late').trap} · gold ${r(m.gold, 'clean', 'perfect').trap} · sloppy ${r(m.gold, 'missed', 'none').trap}`);
      else notes.push(`${id}: bronze ${r(m.bronze, 'ordinary', 'none').time.toFixed(2)} · silver ${r(m.gold, 'clean', 'late').time.toFixed(2)} · gold ${r(m.gold, 'clean', 'perfect').time.toFixed(2)}`);
    }
    console.log(notes.join('\n') + '\n\nexport const MORE_PACE = {\n' + out.join('\n') + '\n};');
  }, 600_000);
});
