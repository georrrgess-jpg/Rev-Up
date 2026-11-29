// 1.16 Race Weekends: points carry across rounds, rounds go in order, a quick retry keeps the better result (never
// both), the reward pays once, leaving and coming back keeps everything, old saves load, and every round is tuned so
// the suitable car, setup and clean inputs matter.
import { describe, expect, it } from 'vitest';
import { Game } from '../src/core/game';
import * as P from '../src/core/progression';
import { MemoryKV, encodeSave, saveKey } from '../src/core/save';
import { GameState, LeanOutcome, migrate } from '../src/core/state';
import * as WK from '../src/core/weekend';
import { RIVALS, eventById } from '../src/data/tables';
import { SETUP_ORDER, WEEKENDS, WEEKEND_SETUPS, weekendDef } from '../src/data/weekend';
import { emptyGame } from './helpers';
import { ROUND_REF, roundRivalTime, roundTime } from './weekendSim';

const T0 = 1_700_000_000_000;
const NIGHT = weekendDef('wk-night')!;
const names = NIGHT.field.map((id) => RIVALS[id].name);

/** A Lumen-era save: the Night Shift Weekend is open. */
function nightSave(): GameState {
  const s = emptyGame();
  s.owned = ['junker', 'beater', 'hothatch', 'muscle', 'tourer', 'tuner', 'super'];
  s.revealed = [...s.owned];
  s.activeCar = 'super';
  s.offline.lastSeenAt = T0;
  return s;
}
/** A lean outcome where the player finishes `place` and the field finishes in `order` around them. */
function outcome(place: number, o: Partial<LeanOutcome> = {}, order = names): LeanOutcome {
  const standings = order.map((name) => ({ name, time: 20, isPlayer: false }));
  standings.splice(place - 1, 0, { name: 'You', time: 19, isPlayer: true });
  return { place, playerTime: 20, gapText: '', perfects: 0, nitroUsed: 0, standings, advice: null, shifts: 5, shiftsClean: 3, ...o };
}
let seq = 100;
/** Start the weekend (its next round, or `round` directly) and commit the race. */
function race(s: GameState, id: string, o: LeanOutcome, round?: string) {
  const r = P.startRace(s, round ?? id, T0);
  if (!r.ok) return { ok: false as const, why: r.why };
  const raceId = s.pendingRace!.id;
  void seq++;
  return { ok: true as const, res: P.commitRace(s, { raceId, mode: 'live', outcome: o }, []), raceId, round: r.eventId };
}

describe('Race Weekends: points, order, retries and rewards', () => {
  it('lists at least three weekends at different stages, each three rounds with different demands, outside the race list', () => {
    expect(WEEKENDS.length).toBeGreaterThanOrEqual(3);
    const needs = WEEKENDS.map((w) => w.requires.car);
    expect(needs).toEqual(['hothatch', 'super', 'rally', 'vireo']);
    for (const w of WEEKENDS) {
      expect(w.rounds.length).toBe(3);
      expect(new Set(w.rounds.map((r) => r.track)).size).toBe(3);
      expect(new Set(w.rounds.map((r) => r.demand)).size).toBeGreaterThanOrEqual(2);
      const e = eventById(w.id);
      expect(e.weekend?.rounds).toEqual(w.rounds.map((r) => r.id));
      for (const r of w.rounds) expect(eventById(r.id).roundOf).toBe(w.id);
    }
  });

  it('opens with its car; rounds are raced in order and the Race button starts the next one', () => {
    const s = nightSave();
    s.owned = s.owned.filter((c) => c !== 'super');
    s.activeCar = 'tuner';
    expect(P.eventUnlocked(s, eventById('wk-night')).ok).toBe(false);
    const t = nightSave();
    expect(P.eventUnlocked(t, eventById('wk-night')).ok).toBe(true);
    expect(P.eventUnlocked(t, eventById('wk-night:2')).ok).toBe(false); // round 2 waits for round 1
    expect(P.canQuickRace(t, eventById('wk-night'))).toBe(false);
    const r = race(t, 'wk-night', outcome(1));
    expect(r.ok && r.round).toBe('wk-night:1');
    expect(WK.readWeekend(t, 'wk-night').rounds[0]).toMatchObject({ place: 1, me: 10 });
    expect(WK.roundToRace(t, 'wk-night')).toBe('wk-night:2');
  });

  it('carries points across rounds, with +2 for a clean round, and keeps the standings by points', () => {
    const s = nightSave();
    race(s, 'wk-night', outcome(2, { shifts: 6, shiftsClean: 6 }));            // 6 + 2 clean
    race(s, 'wk-night', outcome(1, {}, [names[1], names[0], names[2]]));        // 10
    const table = WK.standings(s, 'wk-night');
    const me = table.find((r) => r.me)!;
    expect(me.points).toBe(18);
    expect(me.rounds).toEqual([8, 10, null]);
    // rival points from the counted races: names[0] was 1st then 3rd: 10 + 4
    expect(table.find((r) => r.name === names[0])!.points).toBe(14);
    expect(WK.overallPlace(s, 'wk-night')).toBe(1);
    expect(s.lastResult?.weekend).toMatchObject({ round: 2, of: 3, points: 10, counted: true, total: 18, overall: 1, leadBy: 4 });
  });

  it('a quick retry of the latest round keeps the better result and never adds both; it closes once the next round is raced', () => {
    const s = nightSave();
    race(s, 'wk-night', outcome(3)); // 4 pts
    // a worse retry: nothing changes, and it says so
    const worse = race(s, 'wk-night', outcome(4), 'wk-night:1');
    expect(worse.ok).toBe(true);
    expect(worse.ok && worse.res?.weekend).toMatchObject({ counted: false });
    expect(WK.readWeekend(s, 'wk-night').rounds[0]).toMatchObject({ me: 4, place: 3, tries: 2 });
    // a better retry replaces it
    race(s, 'wk-night', outcome(1), 'wk-night:1');
    expect(WK.readWeekend(s, 'wk-night').rounds[0]).toMatchObject({ me: 10, place: 1, tries: 3 });
    expect(WK.standings(s, 'wk-night').find((r) => r.me)!.points).toBe(10);
    // after round 2 is raced, round 1 can no longer be retried
    race(s, 'wk-night', outcome(2));
    expect(P.eventUnlocked(s, eventById('wk-night:1')).ok).toBe(false);
    expect(race(s, 'wk-night', outcome(1), 'wk-night:1').ok).toBe(false);
    expect(WK.standings(s, 'wk-night').find((r) => r.me)!.points).toBe(16);
  });

  it('one race scores once: a repeated commit of the same race id pays and scores nothing', () => {
    const s = nightSave();
    P.startRace(s, 'wk-night', T0);
    const id = s.pendingRace!.id;
    expect(P.commitRace(s, { raceId: id, mode: 'live', outcome: outcome(1) }, [])).not.toBeNull();
    const cash = s.cash;
    expect(P.commitRace(s, { raceId: id, mode: 'live', outcome: outcome(1) }, [])).toBeNull();
    expect(s.cash).toBe(cash);
    expect(WK.readWeekend(s, 'wk-night').rounds.filter(Boolean).length).toBe(1);
  });

  it('winning on points pays the reward once, records the weekend win (the road to the Wisp S), and can be run again without paying twice', () => {
    const s = nightSave();
    s.rep = 4300; s.crafted = ['tires:7'];
    for (let k = 0; k < 3; k++) race(s, 'wk-night', outcome(1));
    const w = WK.readWeekend(s, 'wk-night');
    expect(w.champion).toBe(true);
    expect(s.events['wk-night']).toMatchObject({ wins: 1, starts: 1, bestPlace: 1, podiums: 1 });
    expect(s.owned).toContain('wisp'); // the weekend was the Wisp's unlock race
    expect(s.lastResult?.weekend).toMatchObject({ done: true, champion: true });
    expect(s.lastResult?.weekend?.reward).toMatch(/Wisp S/);
    // a won run is closed: the Race button refuses until it is run again
    expect(P.startRace(s, 'wk-night', T0).ok).toBe(false);
    const cash = s.cash;
    WK.restartWeekend(s, 'wk-night');
    expect(WK.nextIndex(WK.readWeekend(s, 'wk-night'))).toBe(0);
    let purses = 0;
    for (let k = 0; k < 3; k++) { const r = race(s, 'wk-night', outcome(1)); purses += r.ok ? r.res!.cash : 0; }
    expect(s.cash - cash).toBe(purses); // the round purses only: no second reward
    expect(s.events['wk-night'].wins).toBe(2);
    expect(WK.readWeekend(s, 'wk-night').run).toBe(2);
  });

  it('a weekend lost on points can retry its last round; an improved final settles it once', () => {
    const s = nightSave();
    race(s, 'wk-night', outcome(4)); // 2
    race(s, 'wk-night', outcome(4)); // 2
    race(s, 'wk-night', outcome(2)); // 6: lost on points
    const w = WK.readWeekend(s, 'wk-night');
    expect(WK.isComplete(w)).toBe(true);
    expect(w.champion).toBeFalsy();
    expect(s.events['wk-night']).toMatchObject({ wins: 0, starts: 1 });
    expect(WK.roundToRace(s, 'wk-night')).toBe('wk-night:3');
    race(s, 'wk-night', outcome(1)); // still not enough: 2 + 2 + 10 against a rival with more
    expect(s.events['wk-night'].starts).toBe(1); // a retry is not a new start
  });

  it('the setup picked between rounds changes the car for that round only', () => {
    const g = new Game(new MemoryKV(), '/wk/', T0, nightSave());
    const base = g.startRace('neon-mile', T0)!.player.stats;
    g.abandonRace(T0);
    g.setWeekendSetup('wk-night', 'lowdrag', T0);
    const wk = g.startRace('wk-night', T0)!;
    expect(wk.eventId).toBe('wk-night:1');
    expect(wk.player.stats.top).toBeCloseTo(base.top * WEEKEND_SETUPS.lowdrag.top, 6);
    expect(wk.player.stats.grip).toBeCloseTo(base.grip * WEEKEND_SETUPS.lowdrag.grip, 6);
    g.abandonRace(T0);
    expect(g.startRace('neon-mile', T0)!.player.stats.top).toBeCloseTo(base.top, 6);
  });

  it('leaving and coming back keeps the weekend; a race in flight at reload is not counted; old and damaged saves load', () => {
    const kv = new MemoryKV();
    const g = new Game(kv, '/wk/', T0, nightSave());
    g.setWeekendSetup('wk-night', 'downforce', T0);
    const st = g.startRace('wk-night', T0)!;
    g.commitRace(g.pendingRaceId!, { ...outcome(1), standings: outcome(1).standings.map((x) => ({ ...x, finishTime: x.time, id: x.name, isPlayer: x.isPlayer })) } as never, T0 + 20_000);
    void st;
    g.startRace('wk-night', T0 + 30_000); // round 2 in flight, then the page reloads
    const again = new Game(kv, '/wk/', T0 + 60_000);
    const w = WK.readWeekend(again.state, 'wk-night');
    expect(w.rounds[0]).toMatchObject({ place: 1, setup: 'downforce' });
    expect(w.rounds[1]).toBeNull();
    expect(again.state.pendingRace).toBeNull();
    expect(WK.roundToRace(again.state, 'wk-night')).toBe('wk-night:2');
    // an old save without weekends loads; damaged weekend data is dropped or repaired, never fatal
    const old = nightSave() as unknown as Record<string, unknown>;
    delete old.weekends;
    expect(migrate(JSON.parse(JSON.stringify(old)))).not.toBeNull();
    const bad = { ...nightSave(), weekends: { 'wk-night': { run: 'x', rounds: [{ me: 'lots' }, { me: 10, place: 1, rivals: [1, 2, 3], rivalPlaces: [2, 3, 4], raceId: 3, car: 'super', setup: 'warp', tries: 1 }] }, 'wk-nope': { run: 1, rounds: [] } } };
    const m = migrate(JSON.parse(JSON.stringify(bad)))!;
    expect(m).not.toBeNull();
    expect(Object.keys(m.weekends!)).toEqual(['wk-night']);
    expect(m.weekends!['wk-night'].rounds).toEqual([null, null, null]); // a round after a broken one is dropped too
    const kv2 = new MemoryKV();
    kv2.setItem(saveKey('/old/'), encodeSave(old as never));
    expect(new Game(kv2, '/old/', T0).state.weekends).toBeUndefined();
  });
});

describe('Race Weekend rounds are tuned: the suitable car, the setup that suits the round and clean inputs all matter', () => {
  it('on every round the reference car with its suited setup wins with good inputs and loses with missed shifts', { timeout: 120_000 }, () => {
    const fails: string[] = [];
    for (const w of WEEKENDS) for (const r of w.rounds) {
      const ref = ROUND_REF[r.id];
      const rival = roundRivalTime(r.id);
      const t = (sh: 'clean' | 'ordinary' | 'missed', n: 'perfect' | 'late' | 'none', setup = r.setup, b = ref.good) => roundTime(r.id, b, setup, sh, n);
      const win: ['clean' | 'ordinary', 'perfect' | 'late'][] = ref.cat === 'early' ? [['ordinary', 'perfect'], ['clean', 'late']] : [['clean', 'perfect'], ['ordinary', 'perfect'], ['clean', 'late']];
      for (const [a, b] of win) if (!(t(a, b) < rival)) fails.push(`${r.id} ${a}/${b} ${t(a, b).toFixed(2)} ≥ ${rival.toFixed(2)}`);
      for (const n of ['none', 'late'] as const) if (ref.cat === 'late' || n === 'none') if (!(t('missed', n) > rival)) fails.push(`${r.id} missed/${n} wins`);
      // the setup the round names is the quickest of the three for that car
      const best = Math.min(...SETUP_ORDER.map((sid) => t('clean', 'perfect', sid)));
      if (t('clean', 'perfect') > best + 1e-9) fails.push(`${r.id}: ${r.setup} is not the quickest setup`);
    }
    expect(fails).toEqual([]);
  });

  it('the wrong car loses where the weekend asks for a different one, and the wrong setup can cost a round', { timeout: 120_000 }, () => {
    const cases = ['wk-night:1', 'wk-night:2', 'wk-desert:1', 'wk-desert:2', 'wk-desert:3', 'wk-riviera:2', 'wk-riviera:3', 'wk-suburbs:1', 'wk-suburbs:2', 'wk-suburbs:3'];
    for (const id of cases) {
      const ref = ROUND_REF[id];
      const r = WEEKENDS.flatMap((w) => w.rounds).find((x) => x.id === id)!;
      expect(roundTime(id, ref.bad!, r.setup, 'clean', 'perfect'), `${id} ${ref.bad!.car}`).toBeGreaterThan(roundRivalTime(id));
    }
    // Night Shift round 2 (Neon Mile, Lumen RS): ordinary shifts with Perfect boosts win on downforce, lose on the others
    const ref = ROUND_REF['wk-night:2'];
    const rival = roundRivalTime('wk-night:2');
    expect(roundTime('wk-night:2', ref.good, 'downforce', 'ordinary', 'perfect')).toBeLessThan(rival);
    expect(roundTime('wk-night:2', ref.good, 'balanced', 'ordinary', 'perfect')).toBeGreaterThan(rival);
    expect(roundTime('wk-night:2', ref.good, 'lowdrag', 'ordinary', 'perfect')).toBeGreaterThan(rival);
  });
});
