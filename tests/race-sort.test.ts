import { describe, expect, it } from 'vitest';
import { uprateOpen } from '../src/core/uprate';
import * as P from '../src/core/progression';
import { newGame, type GameState } from '../src/core/state';
import { EVENTS, type RaceEvent } from '../src/data/tables';
import { eventPay, quickPick, sortEvents } from '../src/ui/raceSort';

/** A mid-game save: four cars, the first rival beaten, some wins. */
function lateState(): GameState {
  const s = newGame(0, 7);
  s.owned = ['junker', 'beater', 'hothatch', 'muscle'];
  s.activeCar = 'muscle';
  s.revealed = [...s.owned];
  s.rep = 1400;
  s.bosses = ['ray'];
  for (const id of ['yard-sprint', 'crusher-run', 'rusty-ray', 'cul-de-sac', 'maple-mile']) s.events[id] = { wins: 1, starts: 1, bestPlace: 1, bestTime: 18 };
  return s;
}

const states: [string, () => GameState][] = [['fresh', () => newGame(0, 3)], ['late', lateState]];

describe('Race menu sort', () => {
  for (const [name, make] of states) {
    describe(name, () => {
      const s = make();

      it('Most Cash: available events by the displayed 1st-place cash, highest first', () => {
        const { available } = sortEvents(s, 'cash');
        expect(available.length).toBeGreaterThan(0);
        for (let i = 1; i < available.length; i++) expect(available[i - 1].cash).toBeGreaterThanOrEqual(available[i].cash);
        // the displayed value is the real 1st-place live payout (the same rule the race pays with)
        for (const x of available) {
          const paid = P.computePayout(s, x.e, 1, 'live', 0);
          expect(x.cash).toBe(paid.cash - (paid.firstClear ? x.bonus : 0) - paid.clean);
        }
      });

      it('Most Rep: available events by the displayed 1st-place Rep, highest first', () => {
        const { available } = sortEvents(s, 'rep');
        for (let i = 1; i < available.length; i++) expect(available[i - 1].rep).toBeGreaterThanOrEqual(available[i].rep);
        for (const x of available) expect(x.rep).toBe(x.e.payout.rep[0]);
      });

      it('locked events come last in every sort, and every event is listed once', () => {
        for (const sort of ['rec', 'cash', 'rep'] as const) {
          const { available, locked } = sortEvents(s, sort);
          expect(available.every((x) => x.available)).toBe(true);
          expect(locked.every((x) => !x.available && x.why)).toBe(true);
          const ids = [...available, ...locked].map((x) => x.e.id);
          expect(new Set(ids).size).toBe(ids.length);
          expect(ids.length).toBe(EVENTS.filter((e) => !e.heatOf && (!e.requires.cap || uprateOpen(s))).length); // (1.22: Beyond events once Uprates open)
        }
      });

      it('Recommended: the pick first', () => {
        const { available } = sortEvents(s, 'rec');
        expect(available[0].e.id).toBe(P.recommendedEvent(s).id);
      });
    });
  }

  it('ranks Most Cash and Most Rep differently when the best cash and Rep races differ', () => {
    // two made-up events whose cash and Rep leaders differ
    const s = newGame(0, 3);
    const base = EVENTS.find((e) => !e.heatOf && P.eventUnlocked(s, e).ok)!;
    const a: RaceEvent = { ...base, id: 'test-a', payout: { ...base.payout, cash: [900, 0, 0, 0], rep: [10, 0, 0, 0] } };
    const b: RaceEvent = { ...base, id: 'test-b', payout: { ...base.payout, cash: [300, 0, 0, 0], rep: [80, 0, 0, 0] } };
    const c: RaceEvent = { ...base, id: 'test-c', payout: { ...base.payout, cash: [600, 0, 0, 0], rep: [40, 0, 0, 0] } };
    const locked: RaceEvent = { ...base, id: 'test-l', requires: { rep: 99999 }, payout: { ...base.payout, cash: [5000, 0, 0, 0], rep: [500, 0, 0, 0] } };
    const evs = [locked, b, c, a];
    expect(sortEvents(s, 'cash', evs, 'test-c').available.map((x) => x.e.id)).toEqual(['test-a', 'test-c', 'test-b']);
    expect(sortEvents(s, 'rep', evs, 'test-c').available.map((x) => x.e.id)).toEqual(['test-b', 'test-c', 'test-a']);
    expect(sortEvents(s, 'cash', evs, 'test-c').locked.map((x) => x.e.id)).toEqual(['test-l']);
    expect(sortEvents(s, 'rec', evs, 'test-c').available[0].e.id).toBe('test-c');
    // a big one-time bonus is shown apart and never lifts a race in Most Cash
    const d: RaceEvent = { ...base, id: 'test-d', boss: undefined, payout: { ...base.payout, cash: [500, 0, 0, 0], rep: [5, 0, 0, 0] }, firstClear: { cash: 5000, crates: 0 } };
    const withBonus = sortEvents(s, 'cash', [a, d, c], 'test-c').available;
    expect(withBonus.map((x) => x.e.id)).toEqual(['test-a', 'test-c', 'test-d']);
    expect(withBonus[2].bonus).toBe(5000);
  });

  it('reports a first-win bonus apart from the 1st-place payout', () => {
    const s = newGame(0, 3);
    const e = EVENTS.find((x) => !x.heatOf && !x.boss && x.firstClear.cash > 0 && P.eventUnlocked(s, x).ok)!;
    const p = eventPay(s, e);
    expect(p.bonus).toBe(P.purse(s, e).firstClear);
    expect(p.bonusLabel).toMatch(/first win/);
    s.events[e.id] = { wins: 1, starts: 1, bestPlace: 1, bestTime: 20 };
    expect(eventPay(s, e).bonus).toBe(0);
  });

  // 1.17 Quick Race: one tap, the best suitable race for the car you drive
  it('Quick Race picks a plain race the active car can enter as it is', () => {
    for (const [, make] of states) {
      const s = make();
      const e = quickPick(s)!;
      expect(e).toBeTruthy();
      const u = P.eventUnlocked(s, e);
      expect(u.ok).toBe(true); // no car switch
      expect(!!(e.knockout || e.weekend || e.roundOf || e.timeAttack || e.speedTrap || e.heatOf)).toBe(false);
      // the Race menu's own recommendation when it qualifies
      const rec = P.recommendedEvent(s);
      if (!rec.knockout && !rec.timeAttack && !rec.speedTrap && !rec.weekend && P.eventUnlocked(s, rec).ok) expect(e.id).toBe(rec.id);
    }
  });

  it('Quick Race never picks the race the crew is out on, and prefers a race the pinned goal can use', () => {
    const s = lateState();
    const first = quickPick(s)!;
    s.pendingQuick = { id: 1, eventId: first.id, car: s.activeCar, startedAt: 0, endsAt: 1, outcome: {} as never };
    const second = quickPick(s)!;
    expect(second.id).not.toBe(first.id);
    // with the recommendation out of reach, a race that advances the pinned goal comes first among fair fields
    const target = EVENTS.find((e) => e.id !== second.id && e.id !== first.id && !e.heatOf && !e.knockout && !e.timeAttack && !e.speedTrap && !e.weekend && P.eventUnlocked(s, e).ok)!;
    s.pendingQuick = { id: 1, eventId: P.recommendedEvent({ ...s, pendingQuick: null }).id, car: s.activeCar, startedAt: 0, endsAt: 1, outcome: {} as never };
    const picked = quickPick(s, { advances: (e) => e.id === target.id });
    if (P.recommendedEvent(s).id !== picked!.id) expect(picked!.id).toBe(target.id);
  });
});
