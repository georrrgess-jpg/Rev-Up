// 1.27 Road to the goal: every goal is a readable checklist whose next step is something the player can actually do
// right now (a race they can enter, a weekend that is open, a merge or an order), never a dead button.
import { describe, expect, it } from 'vitest';
import * as G from '../src/core/goals';
import * as P from '../src/core/progression';
import { newGame, type GameState } from '../src/core/state';
import { ENABLED_CARS, EVENTS, carById, eventById } from '../src/data/tables';
import { WEEKENDS } from '../src/data/weekend';
import { emptyGame } from './helpers';

function stage(last: string): GameState {
  const s = emptyGame();
  const ladder = ENABLED_CARS.map((c) => c.id);
  s.owned = ladder.slice(0, ladder.indexOf(last as never) + 1);
  s.activeCar = last as never; s.revealed = [...s.owned];
  s.rep = carById(last as never).unlock?.rep ?? 0;
  for (let k = 0; k < 8; k++) for (const e of EVENTS) {
    if (e.heatOf || s.events[e.id]) continue;
    if (!P.eventUnlocked({ ...s, activeCar: e.carOnly ?? s.activeCar }, e).ok) continue;
    s.events[e.id] = { wins: 1, starts: 1, bestPlace: 1, bestTime: 20 };
    if (e.boss) s.bosses.push(e.boss.rival);
  }
  return s;
}

/** Can the player do this action right now? */
function doable(s: GameState, a: G.GoalAction): boolean {
  if (a.kind === 'race') {
    const e = eventById(a.eventId);
    const u = P.eventUnlocked(s, e);
    return (u.ok || (!!u.switchCar && s.owned.includes(u.switchCar))) && !WEEKENDS.some((w) => w.id === e.id);
  }
  if (a.kind === 'weekend') return P.eventUnlocked(s, eventById(a.weekendId)).ok;
  return true;
}

const saves: [string, GameState][] = [
  ['new game', newGame(0, 1)],
  ...['hothatch', 'muscle', 'tuner', 'super', 'rally', 'gt', 'proto', 'mako', 'sovereign'].map((c) => [`up to ${c}`, stage(c)] as [string, GameState]),
];

describe('Road to the goal', () => {
  for (const [name, s] of saves) {
    it(`${name}: every goal has a checklist and a next step you can do now`, () => {
      for (const g of G.goalOptions(s)) {
        expect(g.road.length, g.key).toBeGreaterThan(0);
        for (const st of g.road) {
          expect(st.label.trim(), g.key).not.toBe('');
          expect(st.detail.trim(), `${g.key} ${st.label}`).not.toBe('');
          expect(st.progress).toBeGreaterThanOrEqual(0);
          expect(st.progress).toBeLessThanOrEqual(1);
          if (st.done) expect(st.action).toBeUndefined();
          if (st.action) expect(doable(s, st.action), `${g.key} ${st.label}: ${st.action.label}`).toBe(true);
        }
        if (g.next >= 0) {
          const nx = g.road[g.next];
          expect(nx.done).toBe(false);
          expect(nx.action).toBeTruthy();
        }
        // a car goal lists each of the car's requirements once
        if (g.kind === 'car') {
          const u = carById(g.car!).unlock!;
          expect(g.road.length).toBe(2 + (u.event ? 1 : 0) + (u.stars ? 1 : 0));
        }
      }
    });
  }

  it('a weekend unlock opens that weekend (it is not in the Events list) and names the round', () => {
    const s = stage('super');
    s.goalPick = 'wisp';
    const g = G.currentGoal(s)!;
    expect(g.key).toBe('wisp');
    const wk = g.road.find((r) => r.key === 'weekend')!;
    expect(wk.label).toBe('Win the Night Shift Weekend');
    expect(wk.action).toMatchObject({ kind: 'weekend', weekendId: 'wk-night' });
    expect(wk.action!.label).toBe('Race round 1 of the Night Shift Weekend');
    expect(wk.cta).toBe('Race round 1');
    expect(wk.detail).toMatch(/3 rounds.*round 1: /);
    expect(wk.detail).not.toMatch(/Round 1 ·/); // no "round 1: Round 1 · …"
  });

  it('a race behind a series walks back to the first race you can enter', () => {
    const s = stage('muscle');
    delete s.events['harbor-launch']; delete s.events['cliff-esses']; delete s.events['coast-crown'];
    const c = ENABLED_CARS.find((x) => x.unlock?.event === 'coast-crown');
    expect(c).toBeTruthy();
    s.goalPick = c!.id;
    const g = G.currentGoal(s)!;
    const st = g.road.find((r) => r.key === 'race')!;
    expect(st.locked).toBe('');
    expect(st.action).toMatchObject({ kind: 'race', eventId: 'harbor-launch' });
    expect(st.detail).toMatch(/races in order · start: Harbor Launch/);
    expect(st.action!.label).toMatch(/on the way to the Coastal Crown/);
  });

  it('Rep says how far and roughly how many wins, at a race you can enter', () => {
    const s = newGame(0, 1);
    const g = G.goalOptions(s).find((x) => x.kind === 'car');
    expect(g).toBeTruthy();
    const rep = g!.road.find((r) => r.key === 'rep')!;
    if (rep.done) return;
    expect(rep.detail).toMatch(/^[\d,]+ to go · about \d+ wins? at .+/);
  });
});
