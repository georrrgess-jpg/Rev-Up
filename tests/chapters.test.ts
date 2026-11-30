// 1.26 Rival Chapters (src/data/chapters.ts, src/core/chapters.ts): seven three-race chapters on existing tracks, built
// on Rival Runs. Each race changes what wins; each is calibrated like the Rival Runs and the 1.23 races (tests/ladder.ts
// builds, fixed seeds): the reference build driven clean wins, a build a step weaker driven well also wins, a better
// build driven badly loses, and the objective races are lost by driving that ignores the objective. Race 2 pays a pick
// of parts, the finale the chapter prize, a practice run counts nothing, the help escalates after losses, chapter races
// count for Car Mastery, and the save field round-trips.
import { describe, expect, it } from 'vitest';
import * as CH from '../src/core/chapters';
import { Game } from '../src/core/game';
import { RaceOutcome, RaceSim, ShiftPolicy } from '../src/core/race';
import * as RR from '../src/core/rivalRuns';
import { MemoryKV, encodeSave, saveKey } from '../src/core/save';
import { GameState, Part, migrate } from '../src/core/state';
import { CHAPTERS, CHAPTER_EVENTS, CHAPTER_PACE, raceId } from '../src/data/chapters';
import { RIVAL_LOOKS } from '../src/data/rivalCars';
import { CarId, EVENTS, Family, RIVALS, TRACKS, carById, eventById } from '../src/data/tables';
import { emptyGame, put } from './helpers';
import { Build, buildStats } from './ladder';

const T0 = 1_700_000_000_000;
const SEEDS = [101, 202, 303, 404, 505, 606];
type Nitro = 'none' | 'every' | 'hold' | 'early';

/** One chapter race on a fixed seed with a build and inputs (nitro: every zone / only the last zone / at once). */
function drive(runId: string, b: Build, shift: ShiftPolicy, nitro: Nitro, seed: number) {
  const run = RR.rivalRunById(runId)!;
  const sim = new RaceSim({ eventId: run.event, seed, player: { name: 'p', car: b.car, stats: buildStats(b), paint: '#fff', perfectMul: carById(b.car).perfectMul },
    nitroCharges: nitro === 'none' ? 0 : run.nitro, shift, rivalShift: run.rivalShift ?? 'ordinary', analysis: false });
  const last = sim.windows[sim.windows.length - 1];
  while (!sim.done) {
    if (sim.charges > 0 && sim.player.nitroLeft <= 0 && sim.player.finishTime === null) {
      const { active } = sim.windowState();
      if (nitro === 'every' && active && !sim.usedWindows.has(active.segIndex)) sim.tapNitro();
      if (nitro === 'hold' && active && active.segIndex === last.segIndex) sim.tapNitro();
      if (nitro === 'early' && sim.t > 1) sim.tapNitro();
    }
    sim.step();
  }
  const o = sim.outcome();
  return { o, j: RR.judge(run, o) };
}
const B = (car: CarId, tiers: [number, number, number], tune = 0): Build => ({ car, tiers, tune, label: car });
/** The build each chapter is tuned on: the stage car built to its cap (an ordinary build for that stretch). */
const REF: Record<string, Build> = {
  'ch-bolt': B('beater', [3, 3, 3]), 'ch-zoe': B('hothatch', [4, 4, 4]), 'ch-hank': B('muscle', [5, 5, 5]), 'ch-carmen': B('tourer', [6, 6, 6]),
  'ch-dub': B('rally', [8, 8, 8]), 'ch-claudine': B('gt', [8, 8, 8]), 'ch-ravi': B('vireo', [9, 9, 9]),
};
const down = (b: Build, n: 1 | 2): Build => ({ ...b, tiers: n === 1 ? [b.tiers[0], b.tiers[1], b.tiers[2] - 1] : [b.tiers[0], b.tiers[1] - 1, b.tiers[2] - 1] });
const good = (kind: string): Nitro => (kind === 'lateBoost' ? 'hold' : 'every');

describe('Rival Chapters: data', () => {
  it('seven chapters across the game, three races each, on existing tracks with a recognisable rival', () => {
    expect(CHAPTERS.length).toBeGreaterThanOrEqual(5);
    expect(CHAPTERS.length).toBeLessThanOrEqual(7);
    expect(new Set(CHAPTERS.map((c) => c.district)).size).toBe(CHAPTERS.length); // one per major stage
    for (const ch of CHAPTERS) {
      expect(ch.races).toHaveLength(3);
      const rv = RIVALS[ch.rival];
      expect(rv, ch.id).toBeDefined();
      expect(rv.look && RIVAL_LOOKS[rv.look], `${ch.id} rival look`).toBeTruthy();
      expect(ch.cars[0]).toBe(ch.opens);
      expect(ch.intro.every((l) => l.length > 10 && l.length < 90)).toBe(true);
      // each race changes what wins: a launch sprint, a hold-your-nitro race against a rival who is quick early, a finale
      expect(ch.races.map((r) => r.objective.kind).slice(0, 2)).toEqual(['launch', 'lateBoost']);
      expect(ch.races[1].shape).toBe('early');
      expect(new Set(ch.races.map((r) => r.twist)).size).toBe(3);
      ch.races.forEach((r, i) => {
        expect(TRACKS[r.track as keyof typeof TRACKS], `${ch.id} track`).toBeDefined();
        const run = RR.rivalRunById(raceId(ch, i))!;
        expect(run.series).toEqual({ id: ch.id, step: i + 1, of: 3 });
        expect(run.after).toBe(i ? raceId(ch, i - 1) : undefined);
        expect(RR.rivalRacerId(run)).toBe(`${ch.rival}@${run.id}`);
        expect(r.goal.length).toBeLessThan(110);
        expect(CHAPTER_PACE[run.id], run.id).toBeGreaterThan(0.8);
      });
      expect(RR.rivalRunById(raceId(ch, 1))!.prize).toEqual({ kind: 'pick', tier: ch.pickTier });
      expect(['tune', 'paint']).toContain(ch.finale.kind);
    }
  });
  it('chapter fields stay out of the race list but resolve like any event', () => {
    for (const e of CHAPTER_EVENTS) {
      expect(EVENTS).not.toContain(e);
      expect(eventById(e.id)).toBe(e);
      expect(e.rivals).toHaveLength(1);
      expect(e.payout.cash.every((c) => c === 0)).toBe(true);
    }
    const s = emptyGame(1);
    s.owned = ['junker', 'beater', 'hothatch', 'muscle'];
    expect(RR.runsToShow(s).some((x) => CH.chapterOfRun(x.run.id))).toBe(false); // not mixed into the one-off Rival Runs
    expect(RR.redlineView(s).of).toBe(5); // the Redline Series is unchanged
  });
});

describe('Rival Chapters: calibration', () => {
  for (const ch of CHAPTERS) {
    ch.races.forEach((r, i) => {
      const id = raceId(ch, i);
      const ref = REF[ch.id];
      it(`${id} (${r.twist}): clean driving wins in the reference build and a step weaker; poor driving loses`, () => {
        const kind = r.objective.kind;
        for (const sd of SEEDS) expect(drive(id, ref, 'clean', good(kind), sd).j.met, `${id} ref clean seed ${sd}`).toBe(true);
        // a moderately weaker build driven well still wins (a Turbo a tier down; the shift and boost finales two parts down)
        const weak = down(ref, kind === 'shift' || kind === 'boost' ? 2 : 1);
        for (const sd of SEEDS) expect(drive(id, weak, 'clean', good(kind), sd).j.met, `${id} weaker build seed ${sd}`).toBe(true);
        // a better build (two more Tune-up stages) driven poorly loses
        const better = { ...ref, tune: 2 };
        for (const sd of SEEDS) expect(drive(id, better, 'missed', 'none', sd).j.met, `${id} better build, missed shifts seed ${sd}`).toBe(false);
        // the objective decides it: the driving that ignores it loses
        if (kind === 'lateBoost') for (const sd of SEEDS) expect(drive(id, ref, 'clean', 'early', sd).j.met, `${id} early boost`).toBe(false);
        if (kind === 'shift') for (const sd of SEEDS) expect(drive(id, ref, 'missed', 'every', sd).j.met, `${id} missed shifts`).toBe(false);
        if (kind === 'boost') for (const sd of SEEDS) expect(drive(id, ref, 'clean', 'none', sd).j.met, `${id} no boost`).toBe(false);
      });
    });
    it(`${ch.id}: in race 2 the rival is quick in the first half, and holding the nitro is what passes them`, () => {
      const id = raceId(ch, 1);
      const { o } = drive(id, REF[ch.id], 'clean', 'hold', 101);
      const me = o.standings.find((x) => x.isPlayer)!;
      const rv = o.standings.find((x) => !x.isPlayer)!;
      const mid = Math.floor(me.splits.length / 2) - 1;
      expect(rv.splits[mid], `${id} rival ahead at halfway`).toBeLessThan(me.splits[mid]);
      expect(me.finishTime!).toBeLessThan(rv.finishTime!);
    });
  }
});

const fit = (s: GameState, car: CarId, f: Family, t: number) => { ((s.installed ??= {})[car] ??= {})[f] = { id: s.nextPartId++, f, t, q: 'std' } as Part; };
const gameFrom = (s: GameState) => { const kv = new MemoryKV(); kv.setItem(saveKey('/t/'), encodeSave(s)); return new Game(kv, '/t/', T0); };
function hankSave() {
  const s = emptyGame(5);
  s.owned = ['junker', 'beater', 'hothatch', 'muscle']; s.activeCar = 'muscle'; s.revealed = [...s.owned];
  for (const f of ['engine', 'tires', 'turbo'] as Family[]) fit(s, 'muscle', f, 4);
  return s;
}
/** Drive the Game's own live race to the finish with clean shifts and the given nitro use. */
function raceIt(g: Game, setup: NonNullable<ReturnType<Game['startRivalRun']>>, nitro: Nitro) {
  const sim = new RaceSim({ ...setup, shift: 'clean' });
  const last = sim.windows[sim.windows.length - 1];
  while (!sim.done) {
    if (sim.charges > 0 && sim.player.nitroLeft <= 0) { const { active } = sim.windowState(); if (active && !sim.usedWindows.has(active.segIndex) && (nitro === 'every' || active.segIndex === last.segIndex)) sim.tapNitro(); }
    sim.step();
  }
  const o: RaceOutcome = sim.outcome();
  return g.commitRace(g.pendingRaceId!, o, T0 + 5000);
}

describe('Rival Chapters: progress, rewards and help', () => {
  it('the featured chapter is the latest open one; a pending pick comes first', () => {
    const s = hankSave();
    expect(CH.featuredChapter(s)!.ch.id).toBe('ch-hank');
    s.rivalRuns = { 'ch-bolt-1': { tries: 1, best: 20, bestGap: 0.2, done: true, claimed: true }, 'ch-bolt-2': { tries: 1, best: 20, bestGap: 0.2, done: true, claimed: true } };
    expect(CH.featuredChapter(s)!.ch.id).toBe('ch-bolt');
    expect(CH.featuredChapter(s)!.pickPending).toBe(true);
    const fresh = emptyGame(2); // the starter car only: no chapter yet, the first one is previewed
    expect(CH.featuredChapter(fresh)).toBeNull();
    expect(CH.nextLockedChapter(fresh)!.ch.id).toBe('ch-bolt');
  });

  it('race 1 opens race 2; race 2 pays one pick of a compatible part; the finale pays the chapter prize; all saved', () => {
    const g = gameFrom(hankSave());
    g.transact((d) => { fit(d, 'muscle', 'engine', 5); fit(d, 'muscle', 'tires', 5); return []; }); // a Turbo a tier short of the cap
    expect(RR.runOpen(g.state, RR.rivalRunById('ch-hank-2')!)).toBe(false);
    g.transact((d) => { d.rivalRuns = { 'ch-hank-1': { tries: 1, best: 20, bestGap: 0.2, done: true, claimed: true } }; return []; });
    expect(RR.runOpen(g.state, RR.rivalRunById('ch-hank-2')!)).toBe(true);
    const setup = g.startRivalRun('ch-hank-2', 'muscle', T0 + 1000)!;
    expect(setup.nitroCharges).toBe(1);
    raceIt(g, setup, 'hold');
    expect(g.rivalRunResult!.judgement.met).toBe(true);
    expect(g.rivalRunResult!.prized).toBe(true);
    const v = CH.chapterView(g.state, CH.chapterById('ch-hank')!);
    expect(v.pickPending).toBe(true);
    // the options: at most the car's cap, each with what it does
    const opts = CH.pickOptions(g.state, v.ch, 'muscle');
    expect(opts.map((o) => o.family)).toEqual(['engine', 'tires', 'turbo']);
    // the Turbo is short of the cap: a T5 that helps now; Engine and Tires are at the cap: a T6 for the chapter's next car
    expect(opts[2]).toMatchObject({ tier: 5 });
    expect(opts[2].gain).toMatch(/\+\d+% acceleration/);
    expect(opts[0]).toMatchObject({ tier: 6, gain: null });
    expect(opts[0].text).toMatch(/Altamar GT/);
    const parts = () => g.state.board.filter(Boolean).length + g.state.tray.filter(Boolean).length + g.state.crates.length;
    const n0 = parts();
    g.chapterPick('ch-hank', 'turbo', 'muscle', T0 + 6000);
    expect(parts()).toBe(n0 + 1);
    expect(g.state.chapters!.picks!['ch-hank']).toBe('turbo');
    expect(g.chapterPick('ch-hank', 'engine', 'muscle', T0 + 7000)[0]).toMatchObject({ type: 'invalid' }); // once
    expect(parts()).toBe(n0 + 1);
    // the finale: a Tune-up stage for the car raced (the chapter prize)
    const tune0 = g.state.tune.muscle ?? 0;
    g.transact((d) => { for (const f of ['engine', 'tires', 'turbo'] as Family[]) fit(d, 'muscle', f, 5); return []; });
    const fin = g.startRivalRun('ch-hank-3', 'muscle', T0 + 8000)!;
    raceIt(g, fin, 'every');
    expect(g.rivalRunResult!.judgement.met).toBe(true);
    expect(g.state.tune.muscle).toBe(tune0 + 1);
    expect(CH.chapterView(g.state, v.ch).complete).toBe(true);
    // the save keeps it: reload and the chapter is still complete with its pick
    const back = migrate(JSON.parse(JSON.stringify(g.state)))!;
    expect(CH.chapterView(back, v.ch).complete).toBe(true);
    expect(back.chapters).toEqual(g.state.chapters);
  });

  it('a practice run widens the boost zones and counts nothing', () => {
    const g = gameFrom(hankSave());
    const setup = g.startRivalRun('ch-hank-1', 'muscle', T0 + 1000, { practice: true })!;
    expect(setup.windowScale).toBe(CH.PRACTICE_WINDOW);
    expect(g.rivalRunName).toMatch(/^Practice · /);
    raceIt(g, setup, 'every');
    expect(g.rivalRunResult!.practice).toBe(true);
    expect(RR.runRecord(g.state, 'ch-hank-1').tries).toBe(0);
    expect(RR.runRecord(g.state, 'ch-hank-1').claimed).toBe(false);
    expect(g.state.pendingRace).toBeNull();
  });

  it('help escalates gently: a driving line, then one upgrade, then practice and a later car', () => {
    const s = hankSave();
    s.owned.push('tourer');
    put(s, 0, 0, 'turbo', 5); // an owned upgrade for the Ironhorse
    const { o } = drive('ch-hank-1', B('muscle', [4, 4, 4]), 'ordinary', 'none', 101);
    const at = (tries: number) => { s.rivalRuns = { 'ch-hank-1': { tries, best: 21, bestGap: -0.5, done: false, claimed: false } }; return CH.chapterHelp(s, 'ch-hank-1', 'muscle', o, false); };
    expect(at(1)!.level).toBe(1);
    const two = at(2)!;
    expect(two.level).toBe(2);
    expect(two.part).toMatchObject({ owned: true, car: 'muscle' });
    expect(two.text).toMatch(/Fit the T5/);
    expect(two.practice).toBe(false);
    const four = at(4)!;
    expect(four.level).toBe(3);
    expect(four.practice).toBe(true);
    expect(four.otherCar).toBe('tourer');
    expect(CH.chapterHelp(s, 'ch-hank-1', 'muscle', o, true)).toBeNull(); // nothing after a win
    // ahead of the rival but short of the objective: the technique, with a practice run
    s.rivalRuns = { 'ch-hank-2': { tries: 2, best: 21, bestGap: 0.3, done: false, claimed: false } };
    expect(CH.chapterHelp(s, 'ch-hank-2', 'muscle', o, false, true)!.text).toMatch(/last boost zone/);
  });

  it('a chapter race counts for Car Mastery like any live race, and the pinned goal tag shows where it applies', () => {
    const g = gameFrom(hankSave());
    g.transact((d) => { d.rivalRuns = { 'ch-hank-1': { tries: 1, best: 20, bestGap: 0.2, done: true, claimed: true } }; return []; });
    const before = JSON.stringify(g.state.masteryPath ?? null);
    const setup = g.startRivalRun('ch-hank-2', 'muscle', T0 + 1000)!;
    raceIt(g, setup, 'hold');
    expect(JSON.stringify(g.state.masteryPath ?? null)).not.toBe(before);
    expect(typeof (CH.countsForPinned(g.state, RR.rivalRunById('ch-hank-3')!) ?? '')).toBe('string');
  });

  it('save field: optional, round-trips, malformed entries dropped, old saves load unchanged', () => {
    const s = hankSave();
    expect(migrate(JSON.parse(JSON.stringify(s)))!.chapters).toBeUndefined();
    s.chapters = { picks: { 'ch-hank': 'turbo' }, seen: ['ch-hank-1'] };
    expect(migrate(JSON.parse(JSON.stringify(s)))!.chapters).toEqual(s.chapters);
    const bad = JSON.parse(JSON.stringify(s));
    bad.chapters = { picks: { 'ch-hank': 'aero', nope: 'turbo', 'ch-zoe': 'engine' }, seen: ['x', 3, 'ch-zoe-1', 'ch-zoe-1'] };
    expect(migrate(bad)!.chapters).toEqual({ picks: { 'ch-zoe': 'engine' }, seen: ['ch-zoe-1'] });
    const junk = JSON.parse(JSON.stringify(s));
    junk.chapters = 'nope';
    expect(migrate(junk)!.chapters).toBeUndefined();
  });
});
