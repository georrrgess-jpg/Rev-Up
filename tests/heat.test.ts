// 1.29 Apex Heat (core/heat.ts): dynamic difficulty. Off for the whole opening game (the early save plays exactly as
// before, measured with the scripted player); in the late game a build that outclasses a field is answered so clean
// shifts and Perfect boosts decide it; bounded; a win streak builds and a loss eases it; the Challenge setting orders
// the three levels; pure and deterministic, and a same-seed rematch reproduces its race exactly.
//
// Full before/after table on a late save (prints only):  HEATPROBE=1 npx vitest run tests/heat.test.ts -t table
import { describe, expect, it } from 'vitest';
import * as H from '../src/core/heat';
import { Game } from '../src/core/game';
import { computeLoadout } from '../src/core/loadout';
import { eventUnlocked, rivalShiftFor } from '../src/core/progression';
import { RaceSetup, RaceSim, ShiftPolicy } from '../src/core/race';
import { MemoryKV } from '../src/core/save';
import { GameState, Part, migrate } from '../src/core/state';
import { applyPreset } from '../src/dev';
import { CarId, EVENTS, Family, RaceEvent, carById, eventById } from '../src/data/tables';
import { runBot } from './bot';
import { emptyGame } from './helpers';

type Nitro = 'none' | 'late' | 'perfect';
const T0 = 1_000_000;

function presetSave(preset: string): GameState {
  const g = new Game(new MemoryKV(), '/h/', T0);
  applyPreset(g, preset);
  return g.state;
}
/** A save that owns one car with Engine / Tires / Turbo at these tiers (and Tune-ups), every race won once. */
function buildSave(car: CarId, tiers: [number, number, number], tune = 0, uprate = 0): GameState {
  const s = emptyGame(3);
  for (const e of EVENTS) s.events[e.id] = { wins: 1, starts: 1, bestPlace: 1, bestTime: 30 };
  s.owned = [car]; s.activeCar = car; s.revealed = [car];
  s.installed = { [car]: Object.fromEntries((['engine', 'tires', 'turbo'] as Family[]).map((f, i) => [f, { id: s.nextPartId++, f, t: tiers[i], q: 'std' } as Part])) };
  if (tune) s.tune = { [car]: tune };
  if (uprate) s.uprate = { [car]: uprate };
  s.stats.races = 20; // past the guided first races (1.33)
  return s;
}

/** Race `e` with the save's active build (the probe player: fixed seeds, scripted thumbs), with or without Heat. */
function race(s: GameState, e: RaceEvent, shift: ShiftPolicy, nitro: Nitro, seed: number, heat?: RaceSetup['heat']) {
  const lo = computeLoadout(s, s.activeCar, undefined, e.partCap ?? (e.heatOf ? eventById(e.heatOf).partCap : undefined));
  const sim = new RaceSim({ eventId: e.id, seed, player: { name: 'p', car: s.activeCar, stats: lo.stats, paint: '#fff', perfectMul: carById(s.activeCar).perfectMul },
    nitroCharges: nitro === 'none' ? 0 : 3, shift, rivalShift: rivalShiftFor(e), analysis: false, ...(heat ? { heat } : {}) });
  while (!sim.done) {
    if (sim.charges > 0 && sim.player.nitroLeft <= 0 && sim.player.finishTime === null) {
      const { active } = sim.windowState();
      if (nitro === 'perfect' && active && !sim.usedWindows.has(active.segIndex)) sim.tapNitro();
      if (nitro === 'late' && !active && sim.windows.some((w) => sim.player.x > w.end && sim.player.x < w.end + 25)) sim.tapNitro();
    }
    sim.step();
  }
  const o = sim.outcome();
  return { win: o.place <= (e.advance ?? 1), time: o.playerTime, field: o.standings.map((r) => r.finishTime) };
}

const INPUTS: [ShiftPolicy, Nitro, string][] = [['clean', 'perfect', 'clean+Perfect'], ['clean', 'late', 'clean+late'], ['ordinary', 'perfect', 'late shifts+Perfect'], ['ordinary', 'late', 'late shifts+late boost'], ['missed', 'none', 'missed+no nitro']];

/** Existing late races (rivals shift clean) the late save can enter. */
const lateRaces = (s: GameState) => EVENTS.filter((e) => !e.knockout && !e.timeAttack && !e.speedTrap && !e.weekend && e.rivals.length
  && rivalShiftFor(e) === 'clean' && (!e.carOnly || e.carOnly === s.activeCar) && (e.district as string) !== 'apex' && eventUnlocked(s, e).ok);

function winTable(s: GameState, events: RaceEvent[], seeds: number) {
  const before = INPUTS.map(() => 0), after = INPUTS.map(() => 0);
  for (const e of events) {
    const hs = H.heatSetup(s, e);
    for (let k = 1; k <= seeds; k++) INPUTS.forEach(([sh, ni], i) => {
      if (race(s, e, sh, ni, k * 101).win) before[i]++;
      if (race(s, e, sh, ni, k * 101, hs).win) after[i]++;
    });
  }
  const n = events.length * seeds;
  return { n, before: before.map((w) => w / n), after: after.map((w) => w / n) };
}

describe('1.33: Heat is on for every race after the guided first races', () => {
  it('a brand-new save races as calibrated through its first races (the guided session), then every race is matched', () => {
    const s = emptyGame(1);
    for (const e of EVENTS) expect(H.rivalPaceFor(s, e, s.activeCar), e.id).toBe(1);
    s.stats.races = H.HEAT.graceRaces;
    const opening = EVENTS.filter((e) => !e.knockout && e.rivals.length && e.district === 'scrapyard');
    // 1.36: after the guided races every field runs at the level's base pace (Competitive: a little slower)
    expect(opening.every((e) => Math.abs(H.rivalPaceFor(s, e, s.activeCar) - 1) > 1e-3)).toBe(true);
  });

  it('a first win is matched too: a race not yet won answers the build like any other', () => {
    const s = presetSave('beyond');
    const e = eventById('summit-gala');
    delete s.events[e.id];
    expect(H.heatOn(s, e)).toBe(true);
    expect(H.rivalPaceFor(s, e)).toBeGreaterThan(1.2);
  });

  it('the opening districts are matched for a late car as well (no race is a walkover)', () => {
    const s = presetSave('beyond');
    const early = EVENTS.filter((x) => rivalShiftFor(x) === 'ordinary' && !x.knockout && x.rivals.length && (x.district as string) !== 'apex' && !x.partCap);
    // 1.36: a walkover is pushed back, but never past the Competitive cap
    expect(early.some((e) => H.rivalPaceFor(s, e) > 1.1)).toBe(true);
    for (const e of early) expect(H.rivalPaceFor(s, e)).toBeLessThanOrEqual(H.HEAT.maxBuild.competitive * H.HEAT.base.competitive + 1e-3);
  });

  it('1.35: a stronger build is answered harder than a weaker one (a weaker build faces the usual field)', () => {
    const e = eventById('grand-riviera');
    const weak = H.heatFor(buildSave('sovereign', [7, 7, 7]), e, 'sovereign');
    const maxed = H.heatFor(buildSave('sovereign', [10, 10, 10], 3), e, 'sovereign');
    expect(weak.pace).toBeLessThanOrEqual(maxed.pace + 0.01);
    expect(weak.pace).toBeLessThan(1.15);
  });

  it('1.35: a player from a new save progresses with Heat on (Competitive) about as fast as the calibrated game', () => {
    const off = runBot({ seed: 4, untilCar: 'muscle', shift: 'clean', policy: 'perfect', tune: true, maxS: 4000 });
    const on = runBot({ seed: 4, untilCar: 'muscle', shift: 'clean', policy: 'perfect', tune: true, heat: true, maxS: 4000 });
    expect(on.milestones.muscle, 'reaches the Ironhorse').toBeDefined();
    expect(on.milestones.muscle).toBeLessThanOrEqual(off.milestones.muscle * 1.3);
    expect(on.maxLossStreak).toBeLessThanOrEqual(5);
  }, 240_000);
});

describe('build matching on a late save', () => {
  it('1.35: a T10 car on each T10-era race at the build it was calibrated on faces about the calibrated field', () => {
    const refs: [string, CarId, [number, number, number], number][] = [
      ['grand-riviera', 'sovereign', [10, 9, 9], 0], ['sx-airfield-drag', 'sovereign', [10, 10, 10], 0], ['sx-spectre', 'tempest', [10, 10, 10], 0],
      ['sx-raijin', 'tempest', [10, 10, 10], 1], ['sx-corsair', 'tempest', [10, 10, 10], 1], ['sx-zephyr', 'tempest', [10, 10, 10], 2],
      ['sx-nocturne', 'tempest', [10, 10, 10], 3], ['sx-vortex', 'tempest', [10, 10, 10], 3],
    ];
    for (const [id, car, tiers, tune] of refs) {
      const p = H.rivalPaceFor(buildSave(car, tiers, tune), eventById(id), car);
      expect(p, `${id} on a ${car} ${tiers.join('/')} +${tune}`).toBeLessThanOrEqual(1.15);
    }
  });

  it('an overbuilt late car (T13 parts, signature parts, Tune-ups) is answered only for careless driving (1.35)', () => {
    const s = presetSave('beyond');
    const events = lateRaces(s).filter((e) => H.heatFor(s, e).build > 1.05 && H.heatFor(s, e).build < H.HEAT.maxBuild.competitive);
    expect(events.length).toBeGreaterThanOrEqual(8);
    const t = winTable(s, events, 2);
    console.log(`late save (${s.activeCar}), ${events.length} matched races × 2 seeds: ${INPUTS.map(([, , l], i) => `${l} ${Math.round(t.before[i] * 100)}% → ${Math.round(t.after[i] * 100)}%`).join(' · ')}`);
    expect(t.before[4]).toBeGreaterThanOrEqual(0.75); // before: even missed shifts and no nitro won nearly everything
    expect(t.after[0]).toBeGreaterThanOrEqual(0.95); // 1.36: clean shifts and Perfect boosts win
    expect(t.after[3]).toBeGreaterThanOrEqual(0.8); // late shifts and late boosts win almost always too
  }, 240_000);

  it('a stronger build is answered harder, and never past the bounds', () => {
    const e = eventById('grand-riviera');
    const t10 = H.heatFor(buildSave('tempest', [10, 10, 10]), e, 'tempest');
    const t13 = H.heatFor(buildSave('tempest', [13, 13, 13], 3, 3), e, 'tempest');
    expect(t13.pace).toBeGreaterThan(t10.pace);
    const s = presetSave('beyond');
    for (const ev of EVENTS) {
      const h = H.heatFor(s, ev);
      expect(h.build).toBeGreaterThanOrEqual(1);
      expect(h.build).toBeLessThanOrEqual(H.HEAT.maxBuild.competitive);
      expect(h.pace).toBeLessThanOrEqual(H.HEAT.maxPace);
      expect(h.craft).toBeGreaterThanOrEqual(0);
      expect(h.craft).toBeLessThanOrEqual(1);
    }
  });
});

describe('1.34: easing so races are hard but never a wall', () => {
  it('a one-car race eases its field (you cannot bring a better car)', () => {
    const e = EVENTS.find((x) => x.carOnly === 'muscle' && !x.knockout)!;
    const s = buildSave('muscle', [5, 5, 5]);
    const one = H.heatFor(s, e, 'muscle');
    const keep = { ...H.HEAT.singleCar };
    try {
      H.HEAT.singleCar.relaxed = 0; H.HEAT.singleCar.competitive = 0; H.HEAT.singleCar.brutal = 0;
      H.clearHeatCache();
      expect(one.pace).toBeLessThanOrEqual(H.heatFor(s, e, 'muscle').pace);
    } finally { Object.assign(H.HEAT.singleCar, keep); }
  });

  it('loss relief: past a couple of losses in a row the race eases step by step, bounded, and a win clears it', () => {
    const s = buildSave('sovereign', [13, 13, 13], 3, 3);
    const e = EVENTS.find((x) => { if (x.knockout || !x.rivals.length) return false; const b = H.heatFor(s, x, 'sovereign').build; return b > 1.05 && b < H.HEAT.maxBuild.competitive - 0.05; })!;
    const p0 = H.rivalPaceFor(s, e, 'sovereign');
    for (let i = 0; i < 3; i++) H.onLiveResult(s, e, 4);
    expect(H.lossesIn(s, e.id)).toBe(3);
    const p3 = H.rivalPaceFor(s, e, 'sovereign');
    expect(p3).toBeLessThan(p0);
    for (let i = 0; i < 40; i++) H.onLiveResult(s, e, 4);
    const pLots = H.rivalPaceFor(s, e, 'sovereign');
    expect(pLots).toBeLessThanOrEqual(p3);
    expect(pLots).toBeGreaterThanOrEqual(1);
    expect(H.heatView(s, e, 'sovereign').why).toMatch(/eased after \d+ losses in a row/i);
    H.onLiveResult(s, e, 1);
    expect(H.lossesIn(s, e.id)).toBe(0);
    expect(H.rivalPaceFor(s, e, 'sovereign')).toBeCloseTo(p0, 2);
    expect(H.cleanHeat({ streak: 1, losses: { 'grand-riviera': 4.6, bad: -2, x: 'y' } })).toEqual({ streak: 1, losses: { 'grand-riviera': 4 } });
  });

  it("a Rival Run's own rules are used: with a part cap and Tune-ups off, the field never expects Tune-ups", () => {
    const e = eventById('grand-riviera');
    const s = buildSave('sovereign', [10, 10, 10], 3);
    const tuned = H.heatFor(s, e, 'sovereign', { partCap: 8 });
    const untuned = H.heatFor(s, e, 'sovereign', { partCap: 8, untuned: true });
    expect(untuned.pace).toBeLessThanOrEqual(tuned.pace);
  });
});

describe('win streak, Challenge and the view', () => {
  const e = eventById('corniche');
  it('wins build the streak (bounded), a loss eases it, and the pace follows', () => {
    const s = buildSave('tempest', [10, 10, 10]);
    const p0 = H.rivalPaceFor(s, e);
    for (let i = 0; i < 3; i++) H.onLiveResult(s, e, 1);
    expect(H.streakOf(s)).toBe(3);
    const p3 = H.rivalPaceFor(s, e);
    expect(p3).toBeGreaterThan(p0);
    for (let i = 0; i < 30; i++) H.onLiveResult(s, e, 1);
    const pMax = H.rivalPaceFor(s, e);
    expect(pMax / p0).toBeLessThanOrEqual(1 + H.HEAT.streakStep.competitive * H.HEAT.streakMax + 1e-3);
    H.onLiveResult(s, e, 2);
    expect(H.streakOf(s)).toBeLessThan(33);
    const mid = H.streakOf(s);
    H.onLiveResult(s, e, 4);
    expect(H.streakOf(s)).toBe(Math.max(0, mid - H.HEAT.lossEase));
  });

  it('a live win in a race with Heat on counts toward the streak; the guided first races have none', () => {
    const g = new Game(new MemoryKV(), '/h/', T0);
    applyPreset(g, 'beyond');
    const drive = (id: string) => {
      const setup = g.startRace(id, T0)!;
      const sim = new RaceSim({ ...setup, shift: 'clean' });
      while (!sim.done) { if (sim.charges > 0 && sim.player.nitroLeft <= 0) { const { active } = sim.windowState(); if (active && !sim.usedWindows.has(active.segIndex)) sim.tapNitro(); } sim.step(); }
      return g.commitRace(g.pendingRaceId!, sim.outcome(), T0)!;
    };
    const st0 = H.streakOf(g.state);
    const r2 = drive('corniche'); // every race has Heat on (1.33)
    expect(H.streakOf(g.state)).toBe(r2.place === 1 ? st0 + 1 : Math.max(0, st0 - H.HEAT.lossEase));
    // and a race in the guided first session (Heat off) leaves the streak alone
    const g2 = new Game(new MemoryKV(), '/h2/', T0);
    const before = H.streakOf(g2.state);
    const id = EVENTS.find((x) => x.rivals.length && !x.knockout && g2.state.events && H.heatOn({ ...g2.state, stats: { ...g2.state.stats, races: 99 } }, x))!.id;
    expect(H.heatOn(g2.state, eventById(id))).toBe(false);
    expect(H.streakOf(g2.state)).toBe(before);
  }, 60_000);

  it('Relaxed ≤ Competitive ≤ Brutal; the setting is saved and cleaned', () => {
    const s = presetSave('beyond');
    for (const id of ['grand-riviera', 'summit-gala', 'sx-zephyr', 'corniche']) {
      const ev = eventById(id);
      H.setChallenge(s, 'relaxed'); const r = H.rivalPaceFor(s, ev);
      H.setChallenge(s, 'competitive'); const c = H.rivalPaceFor(s, ev);
      H.setChallenge(s, 'brutal'); const b = H.rivalPaceFor(s, ev);
      expect(r, id).toBeLessThanOrEqual(c);
      expect(c, id).toBeLessThanOrEqual(b);
    }
    H.setChallenge(s, 'competitive');
    expect(s.heat?.challenge).toBeUndefined();
    expect(H.cleanHeat({ streak: 4.7, challenge: 'brutal', last: { seed: 5, event: 'corniche', pace: 1.2, craft: 0.5, id: 9 } }))
      .toEqual({ streak: 4, challenge: 'brutal', last: { seed: 5, event: 'corniche', pace: 1.2, craft: 0.5, id: 9 } });
    expect(H.cleanHeat({ streak: 'x', challenge: 'insane', last: { seed: 1, event: 'e', pace: 9, craft: 0 } })).toEqual({ streak: 0 });
    expect(H.cleanHeat(null)).toBeUndefined();
    const raw = JSON.parse(JSON.stringify({ ...emptyGame(2), heat: { streak: -3, challenge: 7 } }));
    expect(migrate(raw)!.heat).toEqual({ streak: 0 });
    const old = JSON.parse(JSON.stringify(emptyGame(2)));
    expect(migrate(old)!.heat).toBeUndefined();
  });

  it('the view says how hard and why, in one line', () => {
    const s = presetSave('beyond');
    const v = H.heatView(s, eventById('summit-gala'));
    expect(v.level).toBeGreaterThanOrEqual(3);
    expect(v.short).toMatch(/^Rivals: [a-z ]+ \+\d+%$/);
    expect(v.why).toMatch(/would win by \d+\.\d\s+s: rivals \+\d+% pace/);
    const cool = H.heatView(emptyGame(1), eventById('yard-sprint'));
    expect(cool).toMatchObject({ on: false, level: 0, short: '' });
  });
});

describe('determinism and the same-seed rematch', () => {
  it('is pure: the same save gives the same Heat, and reading it changes nothing', () => {
    const s = presetSave('beyond');
    const before = JSON.stringify(s);
    const a = EVENTS.map((e) => H.rivalPaceFor(s, e));
    H.clearHeatCache();
    const b = EVENTS.map((e) => H.rivalPaceFor(structuredClone(s), e));
    expect(b).toEqual(a);
    expect(JSON.stringify(s)).toBe(before);
  });

  it('a setup without Heat races exactly as one with pace 1 and no craft (no extra draws)', () => {
    for (const id of ['grand-riviera', 'canyon-stage', 'beyond-1']) {
      const e = eventById(id);
      const s = buildSave('tempest', [10, 10, 10]);
      expect(race(s, e, 'clean', 'perfect', 303)).toEqual(race(s, e, 'clean', 'perfect', 303, { pace: 1, craft: 0 }));
    }
  });

  it('a same-seed rematch reuses its race’s Heat after the streak moved, and reproduces the race exactly', () => {
    const g = new Game(new MemoryKV(), '/h/', T0);
    applyPreset(g, 'beyond');
    const drive = (setup: RaceSetup) => {
      const sim = new RaceSim({ ...setup, shift: 'clean' });
      while (!sim.done) { if (sim.charges > 0 && sim.player.nitroLeft <= 0) { const { active } = sim.windowState(); if (active && !sim.usedWindows.has(active.segIndex)) sim.tapNitro(); } sim.step(); }
      return sim.outcome();
    };
    const first = g.startRace('summit-gala', T0)!;
    expect(first.heat?.pace).toBeGreaterThan(1);
    const o1 = drive(first);
    g.commitRace(g.pendingRaceId!, o1, T0);
    g.transact((d) => { d.heat = { ...d.heat!, streak: 6 }; return []; }); // the streak moved since
    const again = g.startRace('summit-gala', T0 + 1, { sameSeed: first.seed, sameAs: first.eventId })!;
    expect(again.seed).toBe(first.seed);
    expect(again.heat).toEqual(first.heat);
    const o2 = drive(again);
    expect(o2.standings.map((r) => [r.id, r.finishTime])).toEqual(o1.standings.map((r) => [r.id, r.finishTime]));
    g.abandonRace(T0 + 2);
    const fresh = g.startRace('summit-gala', T0 + 3)!; // a new race (new seed) takes the streak into account
    expect(fresh.heat!.pace).toBeGreaterThan(first.heat!.pace);
  }, 60_000);
});

describe.skipIf(!process.env.HEATPROBE)('table', () => {
  it('prints the before / after win table for the late save', () => {
    const s = presetSave(process.env.HEATPRESET ?? 'beyond');
    if (process.env.HEATCAR) s.activeCar = process.env.HEATCAR as CarId;
    if (process.env.CHALLENGE) H.setChallenge(s, process.env.CHALLENGE as H.Challenge);
    const seeds = Number(process.env.SEEDS ?? 4);
    const rows: string[] = [];
    const all = lateRaces(s);
    for (const e of all) {
      const h = H.heatFor(s, e);
      const t = winTable(s, [e], seeds);
      rows.push(`${e.id.padEnd(20)} ${e.district.padEnd(8)} margin ${h.margin.toFixed(1).padStart(5)} s  pace ×${h.pace.toFixed(3)} craft ${h.craft.toFixed(2)}  before ${t.before.map((x) => Math.round(x * seeds)).join('/')}  after ${t.after.map((x) => Math.round(x * seeds)).join('/')}`);
    }
    const t = winTable(s, all, seeds);
    rows.push(`ALL ${all.length} races × ${seeds} seeds (${INPUTS.map((x) => x[2]).join(' / ')}): before ${t.before.map((x) => `${Math.round(x * 100)}%`).join(' / ')}  after ${t.after.map((x) => `${Math.round(x * 100)}%`).join(' / ')}`);
    console.log(rows.join('\n'));
  }, 600_000);
});
