// Car Mastery (1.17 paths, 1.18 Mastery Tiers): five ranks per car, progress from real race outcomes, a rank's reward
// paid once, sealed ranks, pin persistence, migration from 1.17 progress, the opening-session pacing and the
// feasibility of every capped count against the events each car can fairly enter.
import { describe, expect, it } from 'vitest';
import { Game } from '../src/core/game';
import * as MA from '../src/core/mastery';
import type { RaceOutcome } from '../src/core/race';
import { RaceSim } from '../src/core/race';
import { MemoryKV, encodeSave, saveKey } from '../src/core/save';
import { migrate, newGame, type GameState } from '../src/core/state';
import * as S from '../src/core/style';
import { MASTERY, type MasteryStep } from '../src/data/mastery';
import { TIERS, TIER_REWARD, masteryItemId, type Tier } from '../src/data/masteryTiers';
import { SIGNATURE_KIT, kitColour, kitFitBlock } from '../src/data/kit';
import { drivetrainFor } from '../src/data/drivetrain';
import { ENABLED_CARS, EVENTS, RIVALS, TRACKS, carById, type CarId, type RaceEvent } from '../src/data/tables';
import { runBot, PLAYERS } from './bot';

const T0 = 1_700_000_000_000;

/** A hand-built outcome: place, times (player first, then rivals), shifts, Perfect boosts and launch. */
function outcome(o: { place: number; me?: number; rivals?: number[]; shifts?: number; clean?: number; perfects?: number; perfectLaunch?: boolean; launchControl?: boolean; top?: number; log?: RaceOutcome['shiftLog']; boosts?: RaceOutcome['boosts']; eventId?: string }): RaceOutcome {
  const me = o.me ?? 20;
  const rivals = o.rivals ?? [me + 1, me + 2, me + 3];
  return {
    place: o.place, playerTime: me, gapText: '', perfects: o.perfects ?? 0, nitroUsed: o.perfects ?? 0, nitroLeft: 0, trapSpeed: null, cutoff: false, advice: null,
    standings: [{ isPlayer: true, finishTime: me, name: 'You' }, ...rivals.map((t, i) => ({ isPlayer: false, finishTime: t, name: `R${i}` }))] as unknown as RaceOutcome['standings'],
    shifts: o.shifts ?? 0, shiftsClean: o.clean ?? 0, shiftLog: o.log ?? [], topSpeed: (o.top ?? 0) / 2.23694,
    perfectLaunch: o.perfectLaunch, launchControl: o.launchControl, boosts: o.boosts ?? [], eventId: o.eventId,
  };
}
const fresh = (car: CarId): GameState => { const s = newGame(0); if (!s.owned.includes(car)) s.owned.push(car); s.activeCar = car; return s; };
const view = (s: GameState, car: CarId, id: string) => MA.stepViews(s, car).find((v) => v.step.id === id)!;
const live = (s: GameState, car: CarId, eventId: string, o: RaceOutcome) => MA.applyRace(s, { mode: 'live', car, eventId, outcome: o });
/** Put a car at a rank: the ranks below `t` reached (their steps done), `t` the one it works on. */
const atRank = (s: GameState, car: CarId, t: Tier) => {
  const below = TIERS.slice(0, TIERS.indexOf(t));
  (s.masteryPath ??= { cars: {} }).cars[car] = { p: {}, done: MASTERY[car]!.steps.filter((st) => below.includes(st.tier)).map((st) => st.id), tiers: [...below] };
};
/** A game opened up: every car owned, every event open. */
function openedGame(): GameState {
  const s = newGame(0);
  s.owned = ENABLED_CARS.map((c) => c.id); s.rep = 1e7; s.bosses = ['ray'];
  s.uprate = { vortex: 5 }; // 1.29: the Apex events need a car Uprated to T12–T15 (requires.cap)
  for (const e of EVENTS) { s.events[e.id] = { wins: 1, starts: 1, bestPlace: 1, bestTime: null }; if (e.goals) s.stars[e.id] = 7; }
  return s;
}
/** Events a car can fairly race for a step: open to it, on the step's course, and no rival more than one tier above. */
const rivalCap = (id: string) => carById(RIVALS[id as keyof typeof RIVALS].car).cap;
const fairEvents = (s: GameState, car: CarId, st: MasteryStep) =>
  EVENTS.filter((e) => MA.eventAdvances(s, car, st, e) && e.rivals.length && Math.max(...e.rivals.map(rivalCap)) <= carById(car).cap + 1);

describe('mastery tiers: structure', () => {
  it('every enabled car has five ranks of 2–3 steps, skill challenges from Silver up and cumulative counts', () => {
    for (const c of ENABLED_CARS) {
      const p = MASTERY[c.id];
      expect(p, c.id).toBeTruthy();
      expect(p!.lesson.length).toBeGreaterThan(20);
      expect(new Set(p!.steps.map((st) => st.id)).size, c.id).toBe(p!.steps.length);
      expect(p!.steps.length, c.id).toBeGreaterThanOrEqual(12);
      expect(p!.steps.length, c.id).toBeLessThanOrEqual(13);
      // ordered by rank
      expect(p!.steps.map((st) => TIERS.indexOf(st.tier)), c.id).toEqual([...p!.steps.map((st) => TIERS.indexOf(st.tier))].sort((a, b) => a - b));
      for (const t of TIERS) {
        const steps = p!.steps.filter((st) => st.tier === t);
        expect(steps.length, `${c.id} ${t}`).toBeGreaterThanOrEqual(2);
        expect(steps.length, `${c.id} ${t}`).toBeLessThanOrEqual(3);
        if (t !== 'bronze') expect(steps.some((st) => MA.isSkill(st)), `${c.id} ${t} challenge`).toBe(true);
        for (const st of steps) expect(st.text.length, `${c.id}:${st.id}`).toBeGreaterThan(8);
      }
      expect(p!.steps.filter((st) => !MA.isSkill(st)).length, `${c.id} cumulative`).toBeGreaterThanOrEqual(4);
      // the harder skill challenges from Gold up: a clean race with Perfect boosts, a margin win, a perfect race
      const hi = p!.steps.filter((st) => TIERS.indexOf(st.tier) >= 2);
      expect(hi.some((st) => st.metric.k === 'allClean' && (st.metric.perfects ?? 0) >= 2), c.id).toBe(true);
      expect(hi.some((st) => st.metric.k === 'winBy'), c.id).toBe(true);
      expect(hi.some((st) => st.metric.k === 'launchWin'), c.id).toBe(true);
      expect(p!.steps.some((st) => st.tier === 'legend' && st.metric.k === 'perfectRace'), c.id).toBe(true);
      expect(p!.sig.paint).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  it('each rank pays the contract reward: the car’s own pieces, exclusive and never sold, plus purse, crates, scrap and from Gold a Polished part', () => {
    const SLOT_OF: Record<string, string[]> = { plate: ['badge'], glow: ['underglow', 'caliper'], rims: ['rimfin'], livery: ['decal', 'flame'], legend: ['leds'] };
    for (const c of ENABLED_CARS) {
      for (const t of TIERS) {
        const r = MA.tierReward(c.id, t);
        expect(r.kind).toBe(TIER_REWARD[t]);
        expect(r.items.map((i) => i.slot).sort(), `${c.id} ${t}`).toEqual([...SLOT_OF[TIER_REWARD[t]]].sort());
        for (const i of r.items) {
          expect(i.value).toBe(masteryItemId(c.id));
          expect(SIGNATURE_KIT).toContain(i);
          expect(i.earned).toBe('mastery');
          expect(kitFitBlock(i, c.id), `${c.id} ${i.id}`).toBeNull();
          expect(kitFitBlock(i, c.id === 'junker' ? 'beater' : 'junker')).not.toBeNull();
          expect(kitColour(i.slot, i.value)).toMatch(/^#[0-9a-f]{6}$/i);
        }
        expect(r.cash).toBeGreaterThan(0);
        expect(r.crates).toBeGreaterThan(0);
        expect(!!r.part, `${c.id} ${t} part`).toBe(TIERS.indexOf(t) >= 2);
        if (r.part) expect(r.part.tier).toBe(c.cap);
        expect(r.paint).toBe(t === 'legend');
      }
      // the purse grows with the rank
      const cash = TIERS.map((t) => MA.tierReward(c.id, t).cash);
      expect(cash).toEqual([...cash].sort((a, b) => a - b));
    }
    expect(S.buyKit(fresh('beater'), 'kit:underglow:m-beater', 'beater')[0]).toMatchObject({ type: 'invalid' });
    expect(S.kitItems(fresh('beater'), 'beater', 'underglow').filter((r) => r.item.car).map((r) => r.item.car)).toEqual(['beater']);
  });

  it('every step of every enabled car has an open race once the game is opened up; the Race menu tag points at a few', () => {
    const s = openedGame();
    for (const c of ENABLED_CARS) for (const st of MASTERY[c.id]!.steps) expect(MA.raceFor(s, c.id, st.id), `${c.id}:${st.id}`).not.toBeNull();
    for (const c of ENABLED_CARS) for (const st of MASTERY[c.id]!.steps) {
      atRank(s, c.id, st.tier);
      s.masteryPath!.pin = { car: c.id, step: st.id };
      const tagged = EVENTS.filter((e) => MA.advancesPinned(s, e.id));
      expect(tagged.length, `${c.id}:${st.id}`).toBeGreaterThan(0);
      expect(tagged.length, `${c.id}:${st.id}`).toBeLessThanOrEqual(3);
      expect(MA.advancesPinned(s, tagged[0].id)).toMatch(new RegExp(`^Advances: (Bronze|Silver|Gold|Platinum|Legend) \\d/\\d · ${st.title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`));
    }
  });

  it('every capped count is reachable on the events each car can fairly enter (one tier of rivals above it at most)', () => {
    const s = openedGame();
    const report: string[] = [];
    for (const c of ENABLED_CARS) for (const st of MASTERY[c.id]!.steps) {
      if (st.metric.k === 'eventsPodium') expect(fairEvents(s, c.id, st).length, `${c.id}:${st.id}`).toBeGreaterThanOrEqual(st.target);
      if (!st.perEvent) continue;
      const n = fairEvents(s, c.id, st).length;
      report.push(`${c.id}:${st.id} ${st.target} ≤ ${n}×${st.perEvent}`);
      expect(n * st.perEvent, `${c.id}:${st.id} (${n} fair events × ${st.perEvent})`).toBeGreaterThanOrEqual(st.target);
      // and it really takes varied racing: no count can be done at one event
      expect(Math.ceil(st.target / st.perEvent), `${c.id}:${st.id}`).toBeGreaterThanOrEqual(2);
    }
    if (process.env.PROBE) console.log(report.join('\n'));
  });
});

describe('mastery progress from race outcomes', () => {
  it('clean shifts add up race by race and pay the step purse once', () => {
    const s = fresh('junker');
    const cash0 = s.cash;
    live(s, 'junker', 'yard-sprint', outcome({ place: 2, shifts: 3, clean: 2 }));
    expect(view(s, 'junker', 'patience').p).toBe(2);
    live(s, 'junker', 'yard-sprint', outcome({ place: 4, me: 30, shifts: 3, clean: 2 }));
    expect(view(s, 'junker', 'patience')).toMatchObject({ p: 4, target: 6 });
    const ev = live(s, 'junker', 'yard-sprint', outcome({ place: 3, shifts: 3, clean: 2 }));
    expect(view(s, 'junker', 'patience').done).toBe(true);
    expect(ev.find((e) => e.type === 'mastery' && e.step === 'patience')).toMatchObject({ tier: 'bronze' });
    expect(ev.some((e) => e.type === 'mastery' && e.rankUp)).toBe(false); // Bronze has a step left
    expect(s.cash - cash0).toBe(MA.rewardCash('junker', 0.5));
    live(s, 'junker', 'yard-sprint', outcome({ place: 4, me: 30, shifts: 3, clean: 2 }));
    expect(s.cash - cash0).toBe(MA.rewardCash('junker', 0.5));
    expect(s.masteryPath!.cars.junker!.done.filter((d) => d === 'patience').length).toBe(1);
    expect(MA.masteryResultLines(s, outcome({ place: 4 })).length).toBeGreaterThanOrEqual(0);
  });

  it('a close loss still advances: cumulative counts and a "within 0.3 s" finish', () => {
    const s = fresh('proto');
    atRank(s, 'proto', 'gold');
    live(s, 'proto', 'summit-gala', outcome({ place: 2, me: 30.2, rivals: [30.0, 31, 32], shifts: 5, clean: 4 }));
    expect(view(s, 'proto', 'photo').p).toBe(1);
    live(s, 'proto', 'summit-gala', outcome({ place: 2, me: 31, rivals: [30.0, 32, 33], shifts: 5, clean: 5 }));
    expect(view(s, 'proto', 'photo').p).toBe(1);
    // and a lower rank's count: Bronze
    const b = fresh('proto');
    live(b, 'proto', 'summit-gala', outcome({ place: 4, me: 33, rivals: [30.0, 31, 32], shifts: 5, clean: 4 }));
    expect(view(b, 'proto', 'needle').p).toBe(4);
  });

  it('only the current rank tracks: the ranks above are sealed until it is complete', () => {
    const s = fresh('junker');
    live(s, 'junker', 'yard-sprint', outcome({ place: 1, shifts: 3, clean: 2 }));
    expect(view(s, 'junker', 'tape-holds')).toMatchObject({ locked: true, done: false, p: 0 });
    expect(view(s, 'junker', 'scrap-miles').p).toBe(0); // a podium, but Silver is sealed
    expect(MA.progressText(view(s, 'junker', 'scrap-miles'))).toBe('Sealed · opens after Bronze');
    expect(MA.setPin(s, 'junker', 'scrap-miles')[0]).toMatchObject({ type: 'invalid' });
    expect(MA.currentTier(s, 'junker')).toBe('bronze');
  });

  it('a skill challenge completes only when its condition is met, on its kind of course', () => {
    const s = fresh('scamp');
    live(s, 'scamp', 'canyon-stage', outcome({ place: 1, shifts: 4, clean: 4 }));
    expect(view(s, 'scamp', 'clean-sweep').p).toBe(0); // a longer course does not count
    live(s, 'scamp', 'yard-sprint', outcome({ place: 2, shifts: 4, clean: 2 }));
    expect(view(s, 'scamp', 'clean-sweep')).toMatchObject({ p: 2, done: false });
    live(s, 'scamp', 'yard-sprint', outcome({ place: 4, me: 30, shifts: 4, clean: 1 }));
    expect(view(s, 'scamp', 'clean-sweep').p).toBe(2); // the best attempt is kept
    live(s, 'scamp', 'yard-sprint', outcome({ place: 3, shifts: 4, clean: 3 }));
    expect(view(s, 'scamp', 'clean-sweep').done).toBe(true);

    // Vandal: a perfect launch alone or a win alone is not enough
    const v = fresh('vandal');
    live(v, 'vandal', 'yard-sprint', outcome({ place: 2, perfectLaunch: true, shifts: 3, clean: 3 }));
    live(v, 'vandal', 'yard-sprint', outcome({ place: 1, perfectLaunch: false, shifts: 3, clean: 3 }));
    expect(view(v, 'vandal', 'smoke').done).toBe(false);
    live(v, 'vandal', 'yard-sprint', outcome({ place: 1, perfectLaunch: true, shifts: 3, clean: 2 }));
    expect(view(v, 'vandal', 'smoke').done).toBe(true);

    // Stiletto: clean shifts into 4th and 5th above 150 mph (speed and gear from the shift log)
    const st = fresh('stiletto');
    const at = (into: number, mph: number, grade: 'clean' | 'late' = 'clean') => ({ t: 1, into, grade, rpm: 0.9, cost: 0, v: mph / 2.23694 });
    live(st, 'stiletto', 'causeway-run', outcome({ place: 2, shifts: 4, clean: 3, log: [at(1, 40), at(2, 90), at(3, 140), at(4, 160, 'late')] }));
    expect(view(st, 'stiletto', 'high-wire')).toMatchObject({ p: 0, done: false });
    live(st, 'stiletto', 'causeway-run', outcome({ place: 3, shifts: 4, clean: 4, log: [at(1, 40), at(2, 90), at(3, 152), at(4, 170)] }));
    expect(view(st, 'stiletto', 'high-wire').done).toBe(true);

    // a turbo car: carry speed into a Perfect boost and beat the rivals to the line
    const m = fresh('monsoon');
    live(m, 'monsoon', 'bridge-boost', outcome({ place: 1, perfects: 1, boosts: [{ t: 3, v: 100 / 2.23694, perfect: true }] }));
    expect(view(m, 'monsoon', 'carry').done).toBe(false);
    live(m, 'monsoon', 'bridge-boost', outcome({ place: 2, perfects: 1, boosts: [{ t: 3, v: 130 / 2.23694, perfect: true }] }));
    expect(view(m, 'monsoon', 'carry').done).toBe(false);
    live(m, 'monsoon', 'bridge-boost', outcome({ place: 1, perfects: 1, boosts: [{ t: 3, v: 130 / 2.23694, perfect: true }] }));
    expect(view(m, 'monsoon', 'carry').done).toBe(true);

    // Tempest: launch control then the win
    const t = fresh('tempest');
    live(t, 'tempest', 'launch-final', outcome({ place: 1, launchControl: false, shifts: 2, clean: 2 }));
    expect(view(t, 'tempest', 'lightning').done).toBe(false);
    live(t, 'tempest', 'launch-final', outcome({ place: 1, launchControl: true, shifts: 2, clean: 2 }));
    expect(view(t, 'tempest', 'lightning').done).toBe(true);
  });

  it('Gold and up: a win by a margin at the car’s own course, a clean race with two Perfect boosts, a perfect race', () => {
    const s = fresh('junker');
    atRank(s, 'junker', 'gold');
    // the margin win counts only at the Tapeback Trophy
    live(s, 'junker', 'yard-sprint', outcome({ place: 1, me: 20, rivals: [21, 22, 23] }));
    expect(view(s, 'junker', 'tb-margin').done).toBe(false);
    live(s, 'junker', 'tapeback-trophy', outcome({ place: 1, me: 20, rivals: [20.3, 22, 23] }));
    expect(view(s, 'junker', 'tb-margin').done).toBe(false); // 0.3 s is not 0.5 s
    live(s, 'junker', 'tapeback-trophy', outcome({ place: 1, me: 20, rivals: [20.6, 22, 23] }));
    expect(view(s, 'junker', 'tb-margin').done).toBe(true);
    expect(MA.eventAdvances(s, 'junker', view(s, 'junker', 'tb-margin').step, EVENTS.find((e) => e.id === 'yard-sprint')!)).toBe(false);
    // every shift clean and 2 Perfect boosts
    live(s, 'junker', 'yard-sprint', outcome({ place: 4, me: 30, shifts: 3, clean: 3, perfects: 1 }));
    expect(view(s, 'junker', 'tb-flawless').done).toBe(false);
    live(s, 'junker', 'yard-sprint', outcome({ place: 4, me: 30, shifts: 3, clean: 3, perfects: 2 }));
    expect(view(s, 'junker', 'tb-flawless').done).toBe(true);
    // the perfect race: launch, every shift clean, every boost Perfect, the win
    const L = fresh('vireo');
    atRank(L, 'vireo', 'legend');
    const perf = { t: 3, v: 50, perfect: true };
    live(L, 'vireo', 'corniche', outcome({ place: 1, shifts: 6, clean: 6, perfects: 1, perfectLaunch: true, boosts: [perf, { ...perf, perfect: false }] }));
    expect(view(L, 'vireo', 'vireo-perfect').done).toBe(false); // one boost was late
    live(L, 'vireo', 'corniche', outcome({ place: 1, shifts: 6, clean: 5, perfects: 2, perfectLaunch: true, boosts: [perf, perf] }));
    expect(view(L, 'vireo', 'vireo-perfect').done).toBe(false); // a shift was late
    live(L, 'vireo', 'corniche', outcome({ place: 1, shifts: 6, clean: 6, perfects: 2, perfectLaunch: true, boosts: [perf, perf] }));
    expect(view(L, 'vireo', 'vireo-perfect').done).toBe(true);
  });

  it('crew runs count for podiums and wins only, never for challenges or driving counts', () => {
    const s = fresh('junker');
    atRank(s, 'junker', 'silver');
    const lean = { place: 1, playerTime: 20, gapText: '', perfects: 0, nitroUsed: 0, shifts: 3, shiftsClean: 3, standings: [{ name: 'You', time: 20, isPlayer: true }, { name: 'R', time: 21, isPlayer: false }], advice: null };
    MA.applyRace(s, { mode: 'quick', car: 'junker', eventId: 'yard-sprint', outcome: lean });
    expect(view(s, 'junker', 'scrap-miles').p).toBe(1);
    expect(view(s, 'junker', 'tape-holds').p).toBe(0);
    const b = fresh('junker');
    MA.applyRace(b, { mode: 'quick', car: 'junker', eventId: 'yard-sprint', outcome: lean });
    expect(view(b, 'junker', 'patience').p).toBe(0);
  });

  it('a rank-up pays the rank’s reward once: pieces owned and fitted in factory slots, purse, crates, scrap, a Polished part', () => {
    const s = fresh('junker');
    live(s, 'junker', 'yard-sprint', outcome({ place: 2, shifts: 3, clean: 3 }));
    const cash0 = s.cash, crates0 = s.crates.length;
    const ev = live(s, 'junker', 'yard-sprint', outcome({ place: 2, shifts: 3, clean: 3 }));
    const up = ev.find((e) => e.type === 'mastery' && e.rankUp);
    expect(up).toMatchObject({ type: 'mastery', car: 'junker', rankUp: 'bronze', signature: false });
    expect(MA.carTier(s, 'junker')).toBe('bronze');
    expect(MA.currentTier(s, 'junker')).toBe('silver');
    expect(s.owns).toContain('kit:badge:m-junker');
    expect(s.style.junker?.kit?.badge).toBe('m-junker');
    expect(S.carStyle(s, 'junker').tier).toBe('bronze'); // the badge's metal
    // No Bog was done in the first race; Patience (6 clean) finishes here: its purse and the Bronze reward
    expect(s.cash - cash0).toBe(MA.rewardCash('junker', 0.5) + MA.tierReward('junker', 'bronze').cash);
    expect(s.crates.length - crates0).toBe(1);
    expect(MA.masteryResultLines(s, outcome({ place: 2 })).some((l) => /^Rank up: Bronze/.test(l.text))).toBe(true);
    // once: more races change nothing for Bronze
    live(s, 'junker', 'yard-sprint', outcome({ place: 2, shifts: 3, clean: 3 }));
    expect(s.masteryPath!.cars.junker!.tiers).toEqual(['bronze']);

    // a player-chosen part stays fitted; Gold adds a Polished part at the car's own tier
    const g = fresh('junker');
    atRank(g, 'junker', 'gold');
    g.style.junker = { kit: { rimfin: 'gold' } };
    for (const id of ['hanging-on', 'tb-flawless']) g.masteryPath!.cars.junker!.done.push(id);
    const n0 = g.crates.length;
    const e2 = live(g, 'junker', 'tapeback-trophy', outcome({ place: 1, me: 20, rivals: [21, 22, 23] }));
    expect(e2.find((e) => e.type === 'mastery' && e.rankUp)).toMatchObject({ rankUp: 'gold' });
    expect(g.owns).toContain('kit:rimfin:m-junker');
    expect(g.style.junker?.kit?.rimfin).toBe('gold');
    expect(g.crates.slice(n0).filter((c) => c.kind === 'targeted' && c.q === 'polished' && c.tier === carById('junker').cap).length).toBe(1);
    expect(g.crates.length - n0).toBe(MA.tierReward('junker', 'gold').crates + 1);
  });

  it('Legend: the signature paint in the Legend material, worn on request', () => {
    const s = fresh('sovereign');
    atRank(s, 'sovereign', 'legend');
    s.masteryPath!.cars.sovereign!.done.push('sov-wins');
    const ev = live(s, 'sovereign', 'grand-riviera', outcome({ place: 1, shifts: 5, clean: 5, perfects: 2, perfectLaunch: true, boosts: [{ t: 2, v: 60, perfect: true }, { t: 6, v: 70, perfect: true }] }));
    expect(ev.find((e) => e.type === 'mastery' && e.rankUp)).toMatchObject({ rankUp: 'legend', signature: true });
    expect(MA.signatureEarned(s, 'sovereign')).toBe(true);
    expect(s.owns).toContain('kit:leds:m-sovereign');
    expect(MA.currentTier(s, 'sovereign')).toBeNull();
    MA.wearSignature(s, 'sovereign');
    expect(s.paints.sovereign).toBe(MASTERY.sovereign!.sig.paint);
    expect(s.style.sovereign?.material).toBe('legend');
    expect(MA.previewLook(s, 'sovereign').style.kit).toMatchObject({ badge: 'm-sovereign', underglow: 'm-sovereign', caliper: 'm-sovereign', rimfin: 'm-sovereign', decal: 'm-sovereign', flame: 'm-sovereign', leds: 'm-sovereign' });
    // a finished path ignores races
    expect(live(s, 'sovereign', 'grand-riviera', outcome({ place: 1 }))).toEqual([]);
  });
});

describe('mastery through the Game', () => {
  const drive = (g: Game, eventId: string) => {
    const setup = g.startRace(eventId, T0)!;
    const sim = new RaceSim({ ...setup, shift: 'clean' });
    const o = sim.finish();
    return { id: g.pendingRaceId!, o };
  };

  it('a live race commits mastery once (a repeated commit pays nothing), with result lines and events', () => {
    const g = new Game(new MemoryKV(), '/m/', T0);
    const { id, o } = drive(g, 'yard-sprint');
    g.commitRace(id, o, T0 + 30_000);
    const p1 = view(g.state, 'junker', 'patience').p;
    expect(p1).toBe(o.shiftsClean);
    expect(MA.masteryResultLines(g.state, o).length).toBeGreaterThan(0);
    expect(g.commitRace(id, o, T0 + 31_000)).toBeNull();
    expect(view(g.state, 'junker', 'patience').p).toBe(p1);
  });

  it('the pinned goal is saved and survives a reload; it moves on (into the next rank) when its step is done', () => {
    const kv = new MemoryKV();
    const g = new Game(kv, '/p/', T0);
    g.pinMastery('junker', 'no-bog', T0);
    expect(MA.pinnedGoal(g.state)).toMatchObject({ car: 'junker', id: 'no-bog', tier: 'bronze', tierLabel: 'Bronze 0/2' });
    expect(MA.advancesPinned(g.state, 'yard-sprint')).toBe('Advances: Bronze 0/2 · No Bog');
    const g2 = new Game(kv, '/p/', T0 + 60_000);
    expect(g2.state.masteryPath?.pin).toEqual({ car: 'junker', step: 'no-bog' });
    expect(MA.pinnedGoal(g2.state)?.title).toBe('No Bog');
    g2.transact((d) => MA.applyRace(d, { mode: 'live', car: 'junker', eventId: 'yard-sprint', outcome: outcome({ place: 2, shifts: 3, clean: 3 }) }), T0 + 61_000);
    expect(g2.state.masteryPath?.pin?.step).toBe('patience');
    // the rank-up moves the pin into Silver
    for (let k = 0; k < 2; k++) g2.transact((d) => MA.applyRace(d, { mode: 'live', car: 'junker', eventId: 'yard-sprint', outcome: outcome({ place: 2, shifts: 3, clean: 3 }) }), T0 + 62_000 + k);
    expect(MA.pinnedGoal(g2.state)).toMatchObject({ tier: 'silver', tierLabel: 'Silver 0/2' });
    // one pin at a time
    g2.pinMastery('junker', 'scrap-miles', T0 + 70_000);
    g2.pinMastery('junker', 'tape-holds', T0 + 71_000);
    expect(g2.state.masteryPath?.pin).toEqual({ car: 'junker', step: 'tape-holds' });
  });

  it('old saves load with every path at 0; malformed mastery data is cleaned, never fatal', () => {
    const old = newGame(T0) as unknown as Record<string, unknown>;
    delete old.masteryPath;
    const kv = new MemoryKV();
    kv.setItem(saveKey('/o/'), encodeSave(old as never));
    const g = new Game(kv, '/o/', T0);
    expect(g.load.status).toBe('loaded');
    expect(MA.carProgress(g.state, 'junker')).toMatchObject({ done: 0, total: MASTERY.junker!.steps.length, tier: null, next: 'bronze' });
    expect(MA.pinnedGoal(g.state)?.car).toBe('junker');
    const bad = { ...newGame(T0), masteryPath: { cars: { junker: { p: { patience: 4, nope: 3, 'no-bog': -1 }, done: ['hanging-on', 'x', 'hanging-on'], ev: { 'hanging-on': ['a', 5] }, tiers: ['silver', 7], legacy: 'yes' }, zzz: { p: {}, done: [] }, beater: 'bad' }, pin: { car: 'junker', step: 'missing' } } };
    const m = migrate(JSON.parse(JSON.stringify(bad)))!;
    expect(m).not.toBeNull();
    // tiers must run from Bronze: ['silver', 7] reaches nothing
    expect(m.masteryPath!.cars.junker).toEqual({ p: { patience: 4 }, done: ['hanging-on'], tiers: [] });
    expect(Object.keys(m.masteryPath!.cars)).toEqual(['junker']);
    expect(m.masteryPath!.pin).toBeUndefined();
    expect(migrate(JSON.parse(JSON.stringify({ ...newGame(T0), masteryPath: 7 })))!.masteryPath).toBeUndefined();
  });

  it('1.17 progress moves onto the ranks: finished steps stay finished, counters carry, a Signature earner is ranked to Silver and keeps everything', () => {
    const s117 = newGame(T0) as GameState;
    s117.owned.push('beater', 'scamp');
    // the 1.17 Tapeback signature (all four steps, with its pieces fitted and the paint on)
    s117.masteryPath = {
      cars: {
        junker: { p: {}, done: ['patience', 'no-bog', 'hanging-on', 'tape-holds'] },
        // part way: step 1 done, the long count part way, a best attempt on a challenge
        beater: { p: { 'tidy': 0, 'on-the-mark': 37 }, done: ['rhythm'], ev: { 'rojo-tour': ['yard-sprint', 'crusher-run'] } },
        // Bronze complete in 1.17 terms (steps 1 and 2), nothing else
        scamp: { p: { dart: 0 }, done: ['buzz', 'clean-sweep'], ev: { dart: ['yard-sprint', 'yard-sprint'] } },
      } as never,
      pin: { car: 'beater', step: 'tidy' },
    };
    s117.owns = ['kit:underglow:m-junker', 'kit:caliper:m-junker', 'kit:underglow:m-scamp'];
    s117.style.junker = { kit: { underglow: 'm-junker', caliper: 'm-junker' } };
    s117.paints.junker = MASTERY.junker!.sig.paint;
    const kv = new MemoryKV();
    kv.setItem(saveKey('/v117/'), encodeSave(s117));
    const g = new Game(kv, '/v117/', T0);
    expect(g.load.status).toBe('loaded');
    const st = g.state;
    expect(st.v).toBe(2);
    // the Signature earner: Bronze and Silver reached, its Gold long count done, the paint still on and wearable
    const j = st.masteryPath!.cars.junker!;
    expect(j.tiers).toEqual(['bronze', 'silver']);
    expect(j.legacy).toBe(true);
    expect(j.done).toEqual(expect.arrayContaining(['patience', 'no-bog', 'tape-holds', 'scrap-miles', 'hanging-on']));
    expect(MA.currentTier(st, 'junker')).toBe('gold');
    expect(MA.tierProgress(st, 'junker', 'gold')).toEqual({ done: 1, total: 3 });
    expect(st.owns).toEqual(expect.arrayContaining(['kit:underglow:m-junker', 'kit:caliper:m-junker', 'kit:badge:m-junker']));
    expect(st.style.junker?.kit).toMatchObject({ underglow: 'm-junker', caliper: 'm-junker' });
    expect(st.paints.junker).toBe(MASTERY.junker!.sig.paint);
    expect(MA.signatureEarned(st, 'junker')).toBe(true);
    // part way: counters and best attempts carry, nothing is reached, the pin stays
    const b = st.masteryPath!.cars.beater!;
    expect(b).toMatchObject({ done: ['rhythm'], tiers: [], p: { 'tidy': 0, 'on-the-mark': 37 }, ev: { 'rojo-tour': ['yard-sprint', 'crusher-run'] } });
    expect(st.masteryPath!.pin).toEqual({ car: 'beater', step: 'tidy' });
    expect(view(st, 'beater', 'rojo-tour')).toMatchObject({ p: 2, locked: true });
    // 1.17 steps 1–2 done = Bronze reached (its badge owned, no purse paid again); the 1.17 glow stays owned
    const sc = st.masteryPath!.cars.scamp!;
    expect(sc.tiers).toEqual(['bronze']);
    expect(sc.ev?.dart).toEqual(['yard-sprint', 'yard-sprint']);
    expect(st.owns).toEqual(expect.arrayContaining(['kit:underglow:m-scamp', 'kit:badge:m-scamp']));
    expect(st.cash).toBe(s117.cash);
    // a 1.18 record round-trips unchanged
    const again = migrate(JSON.parse(JSON.stringify(st)))!;
    expect(again.masteryPath).toEqual(st.masteryPath);
  });
});

/** An ideal driver: every race a win by 2 s, every shift clean, a perfect launch (and launch control), every boost
 *  Perfect at speed, flat out; each race on the best open event for the car's next step (raceFor, which honours the
 *  per-event caps). The fewest live races each rank can take. */
function idealRaces(car: CarId): Record<Tier, number> {
  const s = openedGame();
  s.activeCar = car;
  const gears = drivetrainFor(car).gears.length;
  const out = {} as Record<Tier, number>;
  let n = 0;
  for (const t of TIERS) {
    let guard = 0;
    while (MA.currentTier(s, car) === t && guard++ < 1000) {
      const nx = MA.nextStep(s, car)!;
      const ev = MA.raceFor(s, car, nx.step.id)!;
      const e: RaceEvent = EVENTS.find((x) => x.id === ev)!;
      const windows = TRACKS[e.track as keyof typeof TRACKS].segments.filter((g) => g.window).length;
      const log = Array.from({ length: gears - 1 }, (_, i) => ({ t: i, into: i + 1, grade: 'clean' as const, rpm: 0.9, cost: 0, v: (100 + i * 40) / 2.23694 }));
      live(s, car, ev, outcome({ place: 1, me: 20, rivals: [22, 23, 24], shifts: gears - 1, clean: gears - 1, perfects: windows, perfectLaunch: true, launchControl: true, top: 320, log, boosts: Array.from({ length: windows }, () => ({ t: 1, v: 200 / 2.23694, perfect: true })) }));
      n++;
    }
    out[t] = n;
  }
  return out;
}

describe('mastery pacing', () => {
  it('a good opening session on the starter reaches Bronze within 15 minutes (clean and mixed drivers)', () => {
    for (const who of ['clean', 'mixed'] as const) {
      let bronze: number | null = null;
      runBot({
        ...PLAYERS[who], seed: 7, untilCar: 'hothatch', maxS: 900,
        onStep: (g, t) => { if (bronze === null && g.state.masteryPath?.cars.junker?.tiers?.includes('bronze')) bronze = t; },
      });
      expect(bronze, `${who}: Bronze on the starter in the opening session`).not.toBeNull();
      expect(bronze!, who).toBeLessThan(15 * 60);
    }
  }, 60_000);

  it('the ranks pace out: Bronze in a few races, Silver within ~2 sessions, Legend a long-term goal for every car', () => {
    const rows: string[] = [];
    for (const c of ENABLED_CARS) {
      const r = idealRaces(c.id);
      rows.push(`${c.id.padEnd(9)} ${TIERS.map((t) => `${t} ${r[t]}`).join(' · ')}`);
      expect(r.bronze, c.id).toBeLessThanOrEqual(8);
      expect(r.silver, c.id).toBeLessThanOrEqual(30);
      expect(r.gold - r.silver, c.id).toBeGreaterThanOrEqual(8);
      expect(r.legend, c.id).toBeGreaterThanOrEqual(80);
      expect(r.legend, c.id).toBeLessThanOrEqual(260);
    }
    if (process.env.PROBE) console.log(`ideal live races to reach each rank (cumulative):\n${rows.join('\n')}`);
  });
});
