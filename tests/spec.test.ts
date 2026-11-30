// 1.26 Spec Challenge (src/data/spec.ts, src/core/spec.ts): a featured loaner challenge with the same setup for every
// save. The schedule rotates weekly from a bundled list (local, offline) with earlier challenges kept in an archive;
// medal times come from developer runs; each medal pays once; and the same inputs give the same time on a new save and
// an advanced one. A starter-car save can race an upcoming supercar.
import { describe, expect, it } from 'vitest';
import { Game } from '../src/core/game';
import { RaceSim, RaceSetup, ShiftPolicy } from '../src/core/race';
import { MemoryKV, encodeSave, saveKey } from '../src/core/save';
import * as SP from '../src/core/spec';
import { GameState, migrate, newGame } from '../src/core/state';
import { SPEC_CHALLENGES, SPEC_EVENTS, SPEC_REWARDS, specBadge } from '../src/data/spec';
import { ENABLED_CARS, EVENTS, Family, TRACKS, carById, eventById } from '../src/data/tables';

const day = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).getTime();
const NOW = day(2026, 11, 30);

/** A scripted live run: tap SHIFT a fixed delay after the green, nitro inside every zone, LAUNCH on GO. */
function scripted(setup: RaceSetup, delay = 0.05) {
  const sim = new RaceSim({ ...setup, shift: 'manual' });
  let greenAt = -1;
  if (sim.hasLaunchControl) sim.tapLaunch(0);
  while (!sim.done) {
    const cue = sim.shiftCue();
    if (cue === 'green') { if (greenAt < 0) greenAt = sim.t; if (sim.t - greenAt >= delay) { sim.tapShift(); greenAt = -1; } } else greenAt = -1;
    if (sim.charges > 0 && sim.player.nitroLeft <= 0 && sim.player.finishTime === null) { const { active } = sim.windowState(); if (active && !sim.usedWindows.has(active.segIndex)) sim.tapNitro(); }
    sim.step();
  }
  return sim.outcome();
}
/** A bot run with the sim's own shift policy and a nitro policy. */
function bot(setup: RaceSetup, shift: ShiftPolicy, nitro: 'none' | 'perfect' | 'late') {
  const sim = new RaceSim({ ...setup, shift, analysis: false });
  while (!sim.done) {
    if (sim.charges > 0 && sim.player.nitroLeft <= 0 && sim.player.finishTime === null) {
      const { active } = sim.windowState();
      if (nitro === 'perfect' && active && !sim.usedWindows.has(active.segIndex)) sim.tapNitro();
      if (nitro === 'late' && !active && sim.windows.some((w) => sim.player.x > w.end && sim.player.x < w.end + 25)) sim.tapNitro();
    }
    sim.step();
  }
  return sim.outcome().playerTime!;
}

/** A late-game save: every car, Tune-ups, Uprates, a full T10 build on the cars the challenges lend. */
function advanced(): GameState {
  const s = newGame(0, 77);
  s.owned = ENABLED_CARS.map((c) => c.id); s.revealed = [...s.owned]; s.activeCar = 'tempest';
  s.cash = 900_000; s.scrap = 40_000; s.rep = 60_000;
  for (const c of s.owned) { s.tune[c] = 3; s.installed[c] = Object.fromEntries((['engine', 'tires', 'turbo'] as Family[]).map((f) => [f, { id: s.nextPartId++, f, t: Math.min(10, carById(c).cap + 2), q: 'mint' as const }])); }
  s.uprate = { tempest: 3, corsair: 2 };
  s.paints = { scamp: '#ff00ff' };
  return s;
}
const gameFrom = (s: GameState) => { const kv = new MemoryKV(); kv.setItem(saveKey('/t/'), encodeSave(s)); return new Game(kv, '/t/', NOW); };

describe('Spec Challenge: data and schedule', () => {
  it('eight challenges on existing tracks, each varying one thing, with medal times in order', () => {
    expect(SPEC_CHALLENGES.length).toBeGreaterThanOrEqual(6);
    expect(new Set(SPEC_CHALLENGES.map((c) => c.twist)).size).toBe(SPEC_CHALLENGES.length);
    for (const c of SPEC_CHALLENGES) {
      expect(TRACKS[c.track as keyof typeof TRACKS], c.id).toBeDefined();
      expect(c.medals.gold).toBeLessThan(c.medals.silver);
      expect(c.medals.silver).toBeLessThan(c.medals.bronze);
      expect(eventById(c.id).rivals).toEqual([]);
    }
    for (const e of SPEC_EVENTS) expect(EVENTS).not.toContain(e); // never in the race list or paid as a race
    expect(SPEC_CHALLENGES.some((c) => carById(c.car).cap >= 10)).toBe(true); // a supercar to try
  });
  it('rotates every Monday from a bundled list, keeps earlier ones in the archive, and loops', () => {
    expect(SP.weekIndex(NOW)).toBe(0);
    expect(SP.featuredSpec(NOW).id).toBe(SPEC_CHALLENGES[0].id);
    expect(SP.featuredSpec(day(2026, 12, 6)).id).toBe(SPEC_CHALLENGES[0].id); // Sunday: same week
    expect(SP.featuredSpec(day(2026, 12, 7)).id).toBe(SPEC_CHALLENGES[1].id); // Monday: the next one
    expect(SP.featuredSpec(day(2026, 11, 1)).id).toBe(SPEC_CHALLENGES[0].id); // before the schedule: the first
    expect(SP.specArchive(NOW)).toEqual([]);
    expect(SP.specArchive(day(2026, 12, 15)).map((c) => c.id)).toEqual([SPEC_CHALLENGES[1].id, SPEC_CHALLENGES[0].id]);
    const later = day(2027, 3, 1); // past one full loop
    expect(SP.specArchive(later)).toHaveLength(SPEC_CHALLENGES.length - 1);
    expect(SP.specArchive(later)).not.toContain(SP.featuredSpec(later));
    expect(SP.upcomingSpec(NOW)).toEqual({ c: SPEC_CHALLENGES[1], days: 7 });
    expect(SP.specPlayable(SPEC_CHALLENGES[1].id, NOW)).toBe(false); // next week's is shown, not playable
    expect(SP.specPlayable(SPEC_CHALLENGES[0].id, day(2026, 12, 9))).toBe(true); // last week's: in the archive
  });
});

describe('Spec Challenge: same car for everyone', () => {
  it('the same inputs give the same time on a new save and an advanced save', () => {
    for (const c of SPEC_CHALLENGES) {
      const a = SP.specSetup(c);
      const g1 = gameFrom(newGame(0, 3));
      const g2 = gameFrom(advanced());
      const at = SPEC_CHALLENGES.indexOf(c) * 7 * 86_400_000;
      const s1 = g1.startSpec(c.id, NOW + at)!;
      const s2 = g2.startSpec(c.id, NOW + at)!;
      expect(s1, c.id).toEqual(a);
      expect(s2, c.id).toEqual(a);
      const t1 = scripted(s1).playerTime!;
      const t2 = scripted(s2).playerTime!;
      expect(t1, c.id).toBeGreaterThan(0);
      expect(Math.abs(t1 - t2), c.id).toBeLessThan(1e-9);
      // and the committed results match
      g1.commitRace(g1.pendingRaceId!, scripted(s1), NOW + at + 1);
      g2.commitRace(g2.pendingRaceId!, scripted(s2), NOW + at + 1);
      expect(g1.specResult!.time).toBe(g2.specResult!.time);
      expect(g1.specResult!.medal).toBe(g2.specResult!.medal);
    }
  });
  it('a starter-car save can race an upcoming supercar, and nothing of its garage changes', () => {
    const s = newGame(0, 9);
    expect(s.owned).toEqual(['junker']);
    const corsair = SPEC_CHALLENGES.find((c) => c.car === 'corsair')!;
    const at = NOW + SPEC_CHALLENGES.indexOf(corsair) * 7 * 86_400_000;
    const g = gameFrom(s);
    const setup = g.startSpec(corsair.id, at)!;
    expect(setup.player.car).toBe('corsair');
    expect(g.rivalRunName).toMatch(/^Spec Challenge · /);
    expect(g.specGhost?.car).toBe('corsair');
    g.commitRace(g.pendingRaceId!, scripted(setup), at + 1);
    expect(g.state.owned).toEqual(['junker']);
    expect(g.state.cash).toBe(0);
    expect(g.state.pendingRace).toBeNull();
  });
});

describe('Spec Challenge: medals', () => {
  it('gold is a developer run (the gold ghost) with a hair to spare; silver needs a good run; ordinary driving earns bronze', () => {
    for (const c of SPEC_CHALLENGES) {
      const st = SP.specSetup(c);
      const dev = SP.devRun(c).playerTime!;
      expect(dev, c.id).toBeLessThanOrEqual(c.medals.gold);
      expect(SP.devGhost(c)!.t).toBeCloseTo(dev, 2);
      // a player tapping SHIFT on the green with every boost Perfect reaches silver at least; well-timed taps inside the
      // green reach gold (the no-nitro Kestrel run asks for each shift late in the green)
      expect(scripted(st, 0).playerTime!, `${c.id} manual on green`).toBeLessThanOrEqual(c.medals.silver);
      expect(Math.min(...[0, 0.1, 0.2, 0.3].map((d) => scripted(st, d).playerTime!)), `${c.id} best manual`).toBeLessThanOrEqual(c.medals.gold);
      // ordinary shifting and late boosts: bronze, not silver
      const ord = bot(st, 'ordinary', 'late');
      expect(ord, `${c.id} ordinary`).toBeLessThanOrEqual(c.medals.bronze);
      if (c.nitro) expect(ord, `${c.id} ordinary`).toBeGreaterThan(c.medals.silver);
      // missed shifts, no nitro: no silver
      expect(bot(st, 'missed', 'none'), `${c.id} missed`).toBeGreaterThan(c.medals.silver);
    }
  });
  it('each medal pays once: scrap for each, a badge with gold; a slower run pays nothing', () => {
    const c = SPEC_CHALLENGES[0];
    const g = gameFrom(newGame(0, 4));
    const run = (t: number) => {
      g.startSpec(c.id, NOW);
      const o = scripted(SP.specSetup(c));
      return g.commitRace(g.pendingRaceId!, { ...o, playerTime: t }, NOW + 1)!;
    };
    let r = run(c.medals.bronze - 0.01);
    expect(g.specResult!.newMedals).toEqual([1]);
    expect(g.state.scrap).toBe(SPEC_REWARDS.bronze);
    expect(r.medal).toBe(1);
    run(c.medals.bronze + 1); // slower: nothing
    expect(g.state.scrap).toBe(SPEC_REWARDS.bronze);
    expect(SP.specRecord(g.state, c.id).best).toBeCloseTo(c.medals.bronze - 0.01, 3);
    r = run(c.medals.gold - 0.01); // silver and gold together
    expect(g.specResult!.newMedals).toEqual([2, 3]);
    expect(g.state.scrap).toBe(SPEC_REWARDS.bronze + SPEC_REWARDS.silver + SPEC_REWARDS.gold);
    expect(g.state.badges).toContain(specBadge(c));
    run(c.medals.gold - 0.5); // gold again: paid already
    expect(g.state.scrap).toBe(SPEC_REWARDS.bronze + SPEC_REWARDS.silver + SPEC_REWARDS.gold);
    expect(g.state.badges.filter((b) => b === specBadge(c))).toHaveLength(1);
    expect(SP.specRecord(g.state, c.id)).toMatchObject({ tries: 4, medal: 3, paid: 3 });
    // a small reward: all medals of every challenge together are worth a handful of crates
    expect(SPEC_REWARDS.bronze + SPEC_REWARDS.silver + SPEC_REWARDS.gold).toBeLessThanOrEqual(60);
  });
  it('save field: optional, round-trips, malformed values cleaned, old saves load unchanged', () => {
    const s = newGame(0, 5);
    expect(migrate(JSON.parse(JSON.stringify(s)))!.spec).toBeUndefined();
    s.spec = { 'spec-scamp': { tries: 3, best: 26.1, medal: 2, paid: 2 } };
    expect(migrate(JSON.parse(JSON.stringify(s)))!.spec).toEqual(s.spec);
    const bad = JSON.parse(JSON.stringify(s));
    bad.spec = { 'spec-scamp': { tries: -2, best: 'x', medal: 9, paid: 5 }, nope: { tries: 1 } };
    expect(migrate(bad)!.spec).toEqual({ 'spec-scamp': { tries: 0, best: null, medal: 3, paid: 3 } });
    const junk = JSON.parse(JSON.stringify(s));
    junk.spec = [1, 2];
    expect(migrate(junk)!.spec).toBeUndefined();
  });
});
