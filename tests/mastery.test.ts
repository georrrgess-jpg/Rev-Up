// 1.17 Car Mastery: paths for every car, progress from real race outcomes, rewards once, pin persistence, migration
// and the opening-session pacing.
import { describe, expect, it } from 'vitest';
import { Game } from '../src/core/game';
import * as MA from '../src/core/mastery';
import type { RaceOutcome } from '../src/core/race';
import { RaceSim } from '../src/core/race';
import { MemoryKV, encodeSave, saveKey } from '../src/core/save';
import { migrate, newGame, type GameState } from '../src/core/state';
import * as S from '../src/core/style';
import { MASTERY } from '../src/data/mastery';
import { SIGNATURE_KIT, kitColour, kitFitBlock } from '../src/data/kit';
import { ENABLED_CARS, EVENTS, type CarId } from '../src/data/tables';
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

describe('mastery paths', () => {
  it('every enabled car has a 3–5 step path with a lesson, a challenge, cumulative progress and a visible reward of its own', () => {
    for (const c of ENABLED_CARS) {
      const p = MASTERY[c.id];
      expect(p, c.id).toBeTruthy();
      expect(p!.lesson.length).toBeGreaterThan(20);
      expect(p!.steps.length).toBeGreaterThanOrEqual(3);
      expect(p!.steps.length).toBeLessThanOrEqual(5);
      expect(p!.steps.some((st) => MA.isSkill(st)), `${c.id} challenge`).toBe(true);
      expect(p!.steps.some((st) => !MA.isSkill(st)), `${c.id} cumulative`).toBe(true);
      expect(new Set(p!.steps.map((st) => st.id)).size).toBe(p!.steps.length);
      // a visible reward drawn on the car that belongs to it: signature kit pieces only it can wear, and its paint
      const own = SIGNATURE_KIT.filter((i) => i.car === c.id);
      expect(own.length, c.id).toBeGreaterThanOrEqual(2);
      for (const i of own) {
        expect(kitFitBlock(i, c.id)).toBeNull();
        expect(kitFitBlock(i, c.id === 'junker' ? 'beater' : 'junker')).not.toBeNull();
        expect(kitColour(i.slot, i.value)).toMatch(/^#[0-9a-f]{6}$/i);
      }
      const rewardsKit = p!.steps.flatMap((st) => st.reward.kit ?? []);
      expect(rewardsKit.length).toBeGreaterThan(0);
      expect(p!.steps[p!.steps.length - 1].reward.paint).toBe(true);
      expect(p!.sig.paint).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  it('every step of every enabled car has an open race once the game is opened up', () => {
    const s = newGame(0);
    s.owned = ENABLED_CARS.map((c) => c.id); s.rep = 1e7; s.bosses = ['ray'];
    for (const e of EVENTS) { s.events[e.id] = { wins: 1, starts: 1, bestPlace: 1, bestTime: null }; if (e.goals) s.stars[e.id] = 7; }
    for (const c of ENABLED_CARS) for (const st of MASTERY[c.id]!.steps) expect(MA.raceFor(s, c.id, st.id), `${c.id}:${st.id}`).not.toBeNull();
    // the Race menu tag points at a few best-fitting events, not every open race
    for (const c of ENABLED_CARS) for (const st of MASTERY[c.id]!.steps.slice(0, -1)) {
      s.masteryPath = { cars: {}, pin: { car: c.id, step: st.id } };
      const tagged = EVENTS.filter((e) => MA.advancesPinned(s, e.id));
      expect(tagged.length, `${c.id}:${st.id}`).toBeGreaterThan(0);
      expect(tagged.length, `${c.id}:${st.id}`).toBeLessThanOrEqual(3);
    }
  });
});

describe('mastery progress from race outcomes', () => {
  it('clean shifts add up race by race and pay the first reward once', () => {
    const s = fresh('junker');
    const cash0 = s.cash, crates0 = s.crates.length;
    live(s, 'junker', 'yard-sprint', outcome({ place: 2, shifts: 3, clean: 3 }));
    expect(view(s, 'junker', 'patience').p).toBe(3);
    live(s, 'junker', 'yard-sprint', outcome({ place: 4, me: 30, shifts: 3, clean: 2 }));
    expect(view(s, 'junker', 'patience').p).toBe(5);
    const ev = live(s, 'junker', 'yard-sprint', outcome({ place: 3, shifts: 3, clean: 3 }));
    expect(view(s, 'junker', 'patience').done).toBe(true);
    expect(ev.some((e) => e.type === 'mastery' && e.step === 'patience')).toBe(true);
    expect(s.cash - cash0).toBe(MA.rewardCash('junker'));
    expect(s.crates.length - crates0).toBe(1);
    // paid once: more clean shifts change nothing (a 4th place: no podium step either)
    live(s, 'junker', 'yard-sprint', outcome({ place: 4, me: 30, shifts: 3, clean: 3 }));
    expect(s.cash - cash0).toBe(MA.rewardCash('junker'));
    expect(s.masteryPath!.cars.junker!.done.filter((d) => d === 'patience').length).toBe(1);
  });

  it('a close loss still advances: cumulative counts and a "within 0.3 s" finish', () => {
    const s = fresh('proto');
    live(s, 'proto', 'summit-gala', outcome({ place: 2, me: 30.2, rivals: [30.0, 31, 32], shifts: 5, clean: 4 }));
    expect(view(s, 'proto', 'photo').p).toBe(1);
    expect(view(s, 'proto', 'needle').p).toBe(4);
    // a loss by more than 0.3 s is not a close finish
    live(s, 'proto', 'summit-gala', outcome({ place: 2, me: 31, rivals: [30.0, 32, 33], shifts: 5, clean: 5 }));
    expect(view(s, 'proto', 'photo').p).toBe(1);
    expect(view(s, 'proto', 'needle').p).toBe(9);
  });

  it('a skill challenge completes only when its condition is met, on its kind of course', () => {
    const s = fresh('scamp');
    // 3 clean shifts in one sprint: a longer course does not count, 2 clean is a best, 3 completes
    live(s, 'scamp', 'canyon-stage', outcome({ place: 1, shifts: 4, clean: 4 }));
    expect(view(s, 'scamp', 'clean-sweep').p).toBe(0);
    live(s, 'scamp', 'yard-sprint', outcome({ place: 2, shifts: 4, clean: 2 }));
    expect(view(s, 'scamp', 'clean-sweep')).toMatchObject({ p: 2, done: false });
    live(s, 'scamp', 'yard-sprint', outcome({ place: 4, me: 30, shifts: 4, clean: 1 }));
    expect(view(s, 'scamp', 'clean-sweep').p).toBe(2); // the best attempt is kept
    live(s, 'scamp', 'yard-sprint', outcome({ place: 3, shifts: 4, clean: 3 }));
    expect(view(s, 'scamp', 'clean-sweep').done).toBe(true);
    expect(s.owns).toContain('kit:underglow:m-scamp');
    expect(s.style.scamp?.kit?.underglow).toBe('m-scamp'); // fitted at once (the slot was empty)

    // Vandal: a perfect launch alone or a win alone is not enough
    const v = fresh('vandal');
    live(v, 'vandal', 'yard-sprint', outcome({ place: 2, perfectLaunch: true, shifts: 4, clean: 4 }));
    live(v, 'vandal', 'yard-sprint', outcome({ place: 1, perfectLaunch: false, shifts: 4, clean: 4 }));
    expect(view(v, 'vandal', 'smoke').done).toBe(false);
    live(v, 'vandal', 'yard-sprint', outcome({ place: 1, perfectLaunch: true, shifts: 4, clean: 3 }));
    expect(view(v, 'vandal', 'smoke').done).toBe(true);

    // Stiletto: clean shifts into 5th–7th above 150 mph (speed and gear from the shift log)
    const st = fresh('stiletto');
    const at = (into: number, mph: number, grade: 'clean' | 'late' = 'clean') => ({ t: 1, into, grade, rpm: 0.9, cost: 0, v: mph / 2.23694 });
    live(st, 'stiletto', 'causeway-run', outcome({ place: 2, shifts: 6, clean: 5, log: [at(1, 40), at(2, 70), at(3, 110), at(4, 140), at(5, 160, 'late'), at(6, 175)] }));
    expect(view(st, 'stiletto', 'high-wire')).toMatchObject({ p: 1, done: false }); // 5th at 140 mph and a late 6th don't count
    live(st, 'stiletto', 'causeway-run', outcome({ place: 3, shifts: 6, clean: 6, log: [at(1, 40), at(2, 70), at(3, 110), at(4, 152), at(5, 165), at(6, 178)] }));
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

  it('Quick Races count for podiums and wins only, never for challenges or driving counts', () => {
    const s = fresh('junker');
    MA.applyRace(s, { mode: 'quick', car: 'junker', eventId: 'yard-sprint', outcome: { place: 1, playerTime: 20, gapText: '', perfects: 0, nitroUsed: 0, shifts: 3, shiftsClean: 3, standings: [{ name: 'You', time: 20, isPlayer: true }, { name: 'R', time: 21, isPlayer: false }], advice: null } });
    expect(view(s, 'junker', 'hanging-on').p).toBe(1);
    expect(view(s, 'junker', 'patience').p).toBe(0);
    expect(view(s, 'junker', 'no-bog').p).toBe(0);
  });

  it('the Signature step opens only after the others, then pays the look once', () => {
    const s = fresh('junker');
    live(s, 'junker', 'yard-sprint', outcome({ place: 1, shifts: 3, clean: 3 }));
    expect(view(s, 'junker', 'tape-holds')).toMatchObject({ locked: true, done: false });
    // the long count takes varied racing: at most 8 podiums at one event (1.17: paced over several sessions)
    for (let k = 0; k < 10; k++) live(s, 'junker', 'yard-sprint', outcome({ place: 2, shifts: 3, clean: 3 }));
    expect(view(s, 'junker', 'hanging-on').p).toBe(8);
    expect(MA.eventAdvances(s, 'junker', MASTERY.junker!.steps[2], EVENTS.find((e) => e.id === 'yard-sprint')!)).toBe(false);
    for (const ev of ['crusher-run', 'tapeback-trophy', 'rusty-ray']) for (let k = 0; k < 8; k++) live(s, 'junker', ev, outcome({ place: 3, shifts: 3, clean: 3 }));
    expect(MA.stepViews(s, 'junker').slice(0, 3).every((v) => v.done)).toBe(true);
    expect(MA.signatureEarned(s, 'junker')).toBe(false);
    const ev = live(s, 'junker', 'yard-sprint', outcome({ place: 1, shifts: 3, clean: 3 }));
    expect(ev.find((e) => e.type === 'mastery' && e.signature)).toBeTruthy();
    expect(MA.signatureEarned(s, 'junker')).toBe(true);
    expect(s.owns).toContain('kit:caliper:m-junker');
    MA.wearSignature(s, 'junker');
    expect(s.paints.junker).toBe(MASTERY.junker!.sig.paint);
    expect(S.carStyle(s, 'junker').kit).toMatchObject({ underglow: 'm-junker', caliper: 'm-junker' });
    // a signature piece can't be bought, and the Customize list shows only this car's own
    const b = fresh('beater');
    expect(S.buyKit(b, 'kit:underglow:m-beater', 'beater')[0]).toMatchObject({ type: 'invalid' });
    expect(S.kitItems(b, 'beater', 'underglow').filter((r) => r.item.car).map((r) => r.item.car)).toEqual(['beater']);
    expect(MA.masteryResultLines(s, outcome({ place: 1 })).length).toBeGreaterThanOrEqual(0);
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
    const seen: string[] = [];
    g.subscribe((ev) => { for (const e of ev) if (e.type === 'mastery') seen.push(e.step); });
    const { id, o } = drive(g, 'yard-sprint');
    g.commitRace(id, o, T0 + 30_000);
    const p1 = view(g.state, 'junker', 'patience').p;
    expect(p1).toBe(o.shiftsClean);
    expect(MA.masteryResultLines(g.state, o).length).toBeGreaterThan(0);
    expect(g.commitRace(id, o, T0 + 31_000)).toBeNull();
    expect(view(g.state, 'junker', 'patience').p).toBe(p1);
  });

  it('the pinned goal is saved and survives a reload; it moves on when its step is done', () => {
    const kv = new MemoryKV();
    const g = new Game(kv, '/p/', T0);
    g.pinMastery('junker', 'no-bog', T0);
    expect(MA.pinnedGoal(g.state)).toMatchObject({ car: 'junker', id: 'no-bog' });
    expect(MA.advancesPinned(g.state, 'yard-sprint')).toBe('Advances: No Bog');
    const g2 = new Game(kv, '/p/', T0 + 60_000);
    expect(g2.state.masteryPath?.pin).toEqual({ car: 'junker', step: 'no-bog' });
    expect(MA.pinnedGoal(g2.state)?.title).toBe('No Bog');
    // completing it moves the pin to the car's next step
    g2.transact((d) => MA.applyRace(d, { mode: 'live', car: 'junker', eventId: 'yard-sprint', outcome: outcome({ place: 2, shifts: 3, clean: 3 }) }), T0 + 61_000);
    expect(g2.state.masteryPath?.pin?.step).not.toBe('no-bog');
    // one pin at a time
    g2.pinMastery('junker', 'hanging-on', T0 + 62_000);
    g2.pinMastery('junker', 'patience', T0 + 63_000);
    expect(g2.state.masteryPath?.pin).toEqual({ car: 'junker', step: 'patience' });
  });

  it('old saves load with every path at 0; malformed mastery data is cleaned, never fatal', () => {
    const old = newGame(T0) as unknown as Record<string, unknown>;
    delete old.masteryPath;
    const kv = new MemoryKV();
    kv.setItem(saveKey('/o/'), encodeSave(old as never));
    const g = new Game(kv, '/o/', T0);
    expect(g.load.status).toBe('loaded');
    expect(MA.carProgress(g.state, 'junker')).toEqual({ done: 0, total: MASTERY.junker!.steps.length });
    expect(MA.pinnedGoal(g.state)?.car).toBe('junker'); // the active car's first step, nothing pinned
    const bad = { ...newGame(T0), masteryPath: { cars: { junker: { p: { patience: 4, nope: 3, 'no-bog': -1 }, done: ['hanging-on', 'x', 'hanging-on'], ev: { 'hanging-on': ['a', 5] } }, zzz: { p: {}, done: [] }, beater: 'bad' }, pin: { car: 'junker', step: 'missing' } } };
    const m = migrate(JSON.parse(JSON.stringify(bad)))!;
    expect(m).not.toBeNull();
    expect(m.masteryPath!.cars.junker).toEqual({ p: { patience: 4 }, done: ['hanging-on'], ev: { 'hanging-on': ['a'] } });
    expect(Object.keys(m.masteryPath!.cars)).toEqual(['junker']);
    expect(m.masteryPath!.pin).toBeUndefined();
    expect(migrate(JSON.parse(JSON.stringify({ ...newGame(T0), masteryPath: 7 })))!.masteryPath).toBeUndefined();
  });
});

describe('mastery pacing', () => {
  it('a good opening session on the starter earns the first reward within 15 minutes', () => {
    let first: { t: number; races: number; step: string } | null = null;
    let tNow = 0;
    runBot({
      ...PLAYERS.clean, seed: 7, untilCar: 'hothatch', maxS: 900,
      onStep: (g, t) => {
        tNow = t;
        if (first) return;
        const done = Object.entries(g.state.masteryPath?.cars ?? {}).find(([, r]) => r!.done.length);
        if (done) first = { t: tNow, races: g.state.stats.races, step: `${done[0]}:${done[1]!.done[0]}` };
      },
    });
    expect(first, 'a mastery reward in the opening session').not.toBeNull();
    expect(first!.t).toBeLessThan(15 * 60);
    expect(first!.step.startsWith('junker:')).toBe(true); // earned on the starter car
  }, 60_000);
});
