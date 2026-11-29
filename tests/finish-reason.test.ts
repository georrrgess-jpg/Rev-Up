// 1.17 What decided a finish (core/circuit explainFinish): the single biggest real cause, named with its gear or part
// of the course, and the margin text. Built from synthetic race outcomes so each cause is known exactly.
import { describe, expect, it } from 'vitest';
import { explainFinish, marginText, segmentName } from '../src/core/circuit';
import type { RaceOutcome, Racer, ShiftRecord } from '../src/core/race';
import { GHOST_STEPS } from '../src/core/race';
import { RACE, TRACKS, eventById, type CarId } from '../src/data/tables';

const EVENT = 'yard-sprint';
const track = TRACKS[eventById(EVENT).track];
const segs = track.segments;
/** Base time per segment (s) for both cars. */
const BASE = segs.map((s) => s.length / 30);

function racer(name: string, isPlayer: boolean, per: number[], stats = { top: 40, accel: 6, grip: 1.2 }, car: CarId = 'muscle'): Racer {
  const splits: number[] = [];
  per.reduce((a, t) => { splits.push(a + t); return a + t; }, 0);
  return {
    id: name, name, car, paint: '#fff', isPlayer, stats, x: 0, v: 30, finishTime: splits[splits.length - 1], nitroLeft: 0, nitroMul: 1,
    splits, splitV: per.map(() => 30), gear: 4, cut: 0, limiterT: 0, policy: 'clean', peak: 40,
  } as unknown as Racer;
}

/** The player's distance trace (decimetres every GHOST_STEPS steps) from their segment times. */
function traceOf(per: number[]): number[] {
  const dt = GHOST_STEPS * RACE.dt;
  const out: number[] = [];
  const total = per.reduce((a, b) => a + b, 0);
  for (let t = 0; t < total; t += dt) {
    let acc = 0, x = 0;
    for (let i = 0; i < per.length; i++) {
      if (t <= acc + per[i]) { x += segs[i].length * ((t - acc) / per[i]); break; }
      acc += per[i]; x += segs[i].length;
    }
    out.push(Math.round(x * 10));
  }
  return out;
}
/** The time the player is halfway through segment i. */
const midOf = (per: number[], i: number) => per.slice(0, i).reduce((a, b) => a + b, 0) + per[i] / 2;

function outcome(me: Racer, foe: Racer, mePer: number[], extra: Partial<RaceOutcome> = {}): RaceOutcome {
  const st = [me, foe].sort((a, b) => a.finishTime! - b.finishTime!);
  return {
    place: st.indexOf(me) + 1, standings: st, playerTime: me.finishTime, gapText: '', perfects: 2, nitroUsed: 2, nitroLeft: 0, trapSpeed: null, cutoff: false, advice: null,
    shifts: 4, shiftsClean: 4, shiftLog: [], shiftLoss: 0, boostLoss: 0, eventId: EVENT, perfectLaunch: false, launchControl: false, trace: traceOf(mePer), ...extra,
  };
}

const lastStraight = segs.map((s, i) => (!s.radius && s.type !== 'launch' ? i : -1)).filter((i) => i >= 0).pop()!;

describe('explainFinish: the single biggest real cause', () => {
  it('a late shift into 4th, named with where it happened', () => {
    const mePer = BASE.map((t, i) => t + (i === lastStraight ? 0.12 : 0));
    const log: ShiftRecord[] = [
      { t: 0.8, into: 1, grade: 'clean', rpm: 0, cost: 0 }, { t: 2, into: 2, grade: 'clean', rpm: 0, cost: 0 },
      { t: midOf(mePer, lastStraight), into: 3, grade: 'late', rpm: 0, cost: 0.12 },
    ];
    const x = explainFinish(outcome(racer('You', true, mePer), racer('Gus Hale', false, BASE), mePer, { shiftLog: log, shiftLoss: 0.12, shiftsClean: 3 }));
    expect(x.cause?.kind).toBe('shift');
    expect(x.cause?.label).toBe('Late shift into 4th');
    expect(x.headline).toBe('Lost by 0.12 s · Late shift into 4th');
    expect(x.cause?.seg).toBe(lastStraight);
    expect(x.cause?.detail).toContain(`on ${segmentName(segs, lastStraight)}`);
    expect(x.reasons[0]).toBe(x.cause?.detail);
  });

  it('an early shift into 3rd beats a smaller boost loss', () => {
    const mePer = BASE.map((t, i) => t + (i === 1 ? 0.3 : 0));
    const log: ShiftRecord[] = [{ t: midOf(mePer, 1), into: 2, grade: 'early', rpm: 0, cost: 0.25 }];
    const x = explainFinish(outcome(racer('You', true, mePer), racer('Gus Hale', false, BASE), mePer, { shiftLog: log, shiftLoss: 0.25, boostLoss: 0.08, perfects: 1 }));
    expect(x.cause?.label).toBe('Early shift into 3rd');
    expect(x.headline).toMatch(/^Lost by 0\.3 s · Early shift into 3rd$/);
  });

  it('a late boost: the zone named when the race reports its boosts, else the count', () => {
    const mePer = BASE.map((t, i) => t + (i === lastStraight ? 0.4 : 0));
    const base = { shiftLoss: 0.02, boostLoss: 0.4, perfects: 1, nitroUsed: 2 };
    const plain = explainFinish(outcome(racer('You', true, mePer), racer('Gus Hale', false, BASE), mePer, base));
    expect(plain.cause?.kind).toBe('boost');
    expect(plain.cause?.label).toBe('Boost outside the zone');
    expect(plain.headline).toBe('Lost by 0.4 s · Boost outside the zone');
    const logged = explainFinish(outcome(racer('You', true, mePer), racer('Gus Hale', false, BASE), mePer,
      { ...base, boostLog: [{ t: 1, seg: 1, perfect: true }, { t: midOf(mePer, lastStraight), seg: lastStraight, perfect: false, late: true }] } as Partial<RaceOutcome>));
    expect(logged.cause?.label).toBe(`Boost fired late on ${segmentName(segs, lastStraight)}`);
    const unused = explainFinish(outcome(racer('You', true, mePer), racer('Gus Hale', false, BASE), mePer, { ...base, nitroUsed: 0, perfects: 0, nitroLeft: 2 }));
    expect(unused.cause?.label).toBe('Nitro left unused');
  });

  it('launch: a missed launch control loses it; a Perfect launch wins it', () => {
    const mePer = BASE.map((t, i) => t + (i === 0 ? 0.25 : 0));
    const lc = explainFinish(outcome(racer('You', true, mePer, undefined, 'tempest'), racer('Gus Hale', false, BASE, undefined, 'tempest'), mePer, { launchControl: false }));
    expect(lc.cause?.kind).toBe('launch');
    expect(lc.headline).toBe('Lost by 0.25 s · Launch control missed');
    const winPer = BASE.map((t, i) => t - (i === 0 ? 0.4 : 0));
    const win = explainFinish(outcome(racer('You', true, winPer), racer('Gus Hale', false, BASE), winPer, { perfectLaunch: true }));
    expect(win.headline).toBe('Won by 0.4 s · Perfect launch');
  });

  it('build-limited: the stat the rival really has more of, with both numbers', () => {
    const mePer = BASE.map((t, i) => t + (segs[i].radius || segs[i].type === 'launch' ? 0 : 0.3));
    const x = explainFinish(outcome(racer('You', true, mePer, { top: 36, accel: 6, grip: 1.2 }), racer('Gus Hale', false, BASE, { top: 42, accel: 6, grip: 1.2 }), mePer));
    expect(x.cause?.kind).toBe('build');
    expect(x.cause?.label).toMatch(/^Down on top speed \(\d+ mph vs \d+ mph\)$/);
    expect(x.headline).toMatch(/^Lost by 0\.[0-9] s · Down on top speed/);
    // the same loss with equal stats and clean driving: the rival's pace, not a made-up cause
    const y = explainFinish(outcome(racer('You', true, mePer), racer('Gus Hale', false, BASE), mePer));
    expect(y.cause?.kind).toBe('pace');
    expect(y.headline).toMatch(/· Gus quicker here$/);
  });

  it('a skill loss bigger than the build gap leads; a 3rd place names the car ahead by place', () => {
    const mePer = BASE.map((t, i) => t + (i === lastStraight ? 0.5 : 0));
    const third = racer('Dex Moro', false, BASE.map((t) => t - 0.01));
    const me = racer('You', true, mePer, { top: 39.5, accel: 6, grip: 1.2 });
    const foe = racer('Gus Hale', false, BASE, { top: 40, accel: 6, grip: 1.2 });
    const o = outcome(me, foe, mePer, { shiftLog: [{ t: midOf(mePer, lastStraight), into: 4, grade: 'missed', rpm: 0, cost: 0.45 }], shiftLoss: 0.45 });
    o.standings = [third, foe, me]; o.place = 3;
    const x = explainFinish(o);
    expect(x.headline).toBe('0.5 s behind 2nd · Missed shift into 5th');
  });
});

describe('margin text', () => {
  it('two decimals in a close finish, one otherwise, three for a photo finish', () => {
    expect(marginText(0.123)).toBe('0.12 s');
    expect(marginText(-0.29)).toBe('0.29 s');
    expect(marginText(0.4)).toBe('0.4 s');
    expect(marginText(0.94)).toBe('0.9 s');
    expect(marginText(0.004)).toBe('0.004 s');
    expect(marginText(2.26)).toBe('2.3 s');
  });
  it('segments read as places on the course', () => {
    expect(segmentName(segs, 0)).toBe('off the line');
    expect(segmentName(segs, lastStraight)).toMatch(/^the (last |first |\d+\w\w )?(straight|highway)$/);
  });
});
