// 1.26 Run It Back: per-shift ms timing, the controlled what-if comparison, the one observation (only supported
// claims), the same-conditions rematch (same seed: same rivals, same craft; same inputs → same result) and the timing
// slip's data.
import { describe, expect, it } from 'vitest';
import { RaceSetup, RaceSim, type RaceOutcome } from '../src/core/race';
import { statsFor } from '../src/core/loadout';
import { CarId, Family, RACE, TIER_STAT, carById } from '../src/data/tables';
import type { Part } from '../src/core/state';
import { observeRun, readSplitBest, recordSplitBest, shiftLabels, timingSlip } from '../src/core/runReport';
import { migrate, newGame } from '../src/core/state';
import { decodeSave, encodeSave } from '../src/core/save';
import { Game } from '../src/core/game';
import { MemoryKV } from '../src/core/save';

const build = (car: CarId, t = Math.min(carById(car).cap, TIER_STAT.length - 1)) => {
  const eq: Partial<Record<Family, Part>> = { engine: { id: 1, f: 'engine', t, q: 'std' }, tires: { id: 2, f: 'tires', t, q: 'std' }, turbo: { id: 3, f: 'turbo', t, q: 'std' } };
  return statsFor(car, eq);
};
const setup = (eventId: string, car: CarId, seed = 7, extra: Partial<RaceSetup> = {}): RaceSetup =>
  ({ eventId, seed, player: { name: 'You', car, stats: build(car), paint: '#fff', perfectMul: carById(car).perfectMul }, nitroCharges: 2, shift: 'manual', rivalShift: 'clean', ...extra });

/** A scripted live driver: frames at `fps`; tap SHIFT `delay` frames after the cue turns `on` (per gear), and nitro on
 *  the first frame of each boost zone (when `nitro`). Same script → same inputs. */
function drive(s: RaceSetup, plan: { on: 'green' | 'late' | 'soon'; delay: number }[], nitro = true, fps = 60) {
  const sim = new RaceSim(s);
  let acc = 0;
  let wait = -1;
  while (!sim.done && sim.player.finishTime === null) {
    acc += 1 / fps;
    while (acc >= RACE.dt - 1e-9) { sim.step(); acc -= RACE.dt; }
    const p = plan[Math.min(plan.length - 1, sim.player.gear)];
    if (wait < 0 && sim.attempt.cue === p.on) wait = p.delay;
    if (wait >= 0 && wait-- === 0) { sim.tapShift(); wait = -1; }
    if (nitro && sim.charges > 0 && sim.player.nitroLeft <= 0) { const { active } = sim.windowState(); if (active && !sim.usedWindows.has(active.segIndex)) sim.tapNitro(); }
  }
  const o = sim.clone().finish();
  return { sim, o };
}

const CLEAN = [{ on: 'green' as const, delay: 1 }];
const LATE3 = [{ on: 'green' as const, delay: 1 }, { on: 'green' as const, delay: 1 }, { on: 'late' as const, delay: 5 }, { on: 'green' as const, delay: 1 }];

describe('Run It Back: shift timing in ms', () => {
  it('a clean shift reads 0 ms; a late one reads the time since the window closed; an early one a negative ms', () => {
    const { o } = drive(setup('maple-mile', 'hothatch'), LATE3);
    const log = (o.shiftLog ?? []).filter((x) => x.grade !== 'assist');
    expect(log.length).toBeGreaterThan(2);
    for (const x of log) {
      if (x.grade === 'clean') expect(x.ms).toBe(0);
      if (x.grade === 'late' || x.grade === 'missed') { expect(x.ms).toBeGreaterThan(0); expect(x.ms).toBeLessThan(2000); }
    }
    const late = log.find((x) => x.into === 3);
    expect(late?.grade).toBe('late');
    // tapped 6 frames after the cue went late: at least the 5 frames it waited, plus the latency allowance before
    expect(late!.ms!).toBeGreaterThanOrEqual(80);
    expect(late!.ms!).toBeLessThan(400);
  });

  it('records 0-60 mph and the nitro tap offsets', () => {
    const { o } = drive(setup('maple-mile', 'hothatch'), CLEAN);
    expect(o.t60).toBeGreaterThan(1);
    expect(o.t60).toBeLessThan(o.playerTime!);
    for (const b of o.boostLog ?? []) if (b.perfect) expect(b.ms).toBe(0);
  });
});

describe('Run It Back: controlled comparison (same seed, same inputs, one change)', () => {
  it('replaying the run as driven reproduces it exactly', () => {
    for (const [ev, car] of [['maple-mile', 'hothatch'], ['canyon-stage', 'rally'], ['foundry-final', 'muscle']] as [string, CarId][]) {
      const { sim, o } = drive(setup(ev, car), LATE3);
      const late = (o.shiftLog ?? []).findIndex((x) => x.grade === 'late');
      expect(late, ev).toBeGreaterThanOrEqual(0);
      const w = sim.whatIfShift(late)!;
      expect(w, ev).not.toBeNull();
      expect(w.exact, `${ev} base ${w.base} vs ${o.playerTime}`).toBe(true);
      // on a straight drag, taking the late shift clean is quicker (on a bendy course it can cost: a measurement)
      if (ev === 'maple-mile') expect(w.gain, ev).toBeGreaterThan(0.01);
    }
  });
});

describe('Run It Back: same-conditions rematch', () => {
  it('same seed and same inputs give the same result', () => {
    const a = drive(setup('maple-mile', 'hothatch', 99), LATE3).o;
    const b = drive(setup('maple-mile', 'hothatch', 99), LATE3).o;
    expect(b.playerTime).toBe(a.playerTime);
    expect(b.standings.map((r) => `${r.id}:${r.finishTime}`)).toEqual(a.standings.map((r) => `${r.id}:${r.finishTime}`));
  });

  it('Game.startRace with the same seed: same rivals and craft, a new single-use race id', () => {
    const g = new Game(new MemoryKV(), '/rb/', 1000);
    const first = g.startRace('yard-sprint', 1000)!;
    const id1 = g.pendingRaceId;
    g.abandonRace(1001);
    const again = g.startRace('yard-sprint', 1002, { sameSeed: first.seed, sameAs: 'yard-sprint' })!;
    expect(again.seed).toBe(first.seed);
    expect(g.pendingRaceId).not.toBe(id1);
    const r1 = new RaceSim(first), r2 = new RaceSim(again);
    expect(r2.racers.map((r) => [r.id, r.stats.top, r.craft?.launch])).toEqual(r1.racers.map((r) => [r.id, r.stats.top, r.craft?.launch]));
    // an ordinary start draws a new seed
    g.abandonRace(1003);
    expect(g.startRace('yard-sprint', 1004)!.seed).not.toBe(first.seed);
  });
});

describe('Run It Back: the one observation claims only what the run supports', () => {
  const obs = (o: RaceOutcome, sim: RaceSim) => observeRun(o, sim);

  it('names the late shift with its ms, and the measured effect of fixing it', () => {
    const { sim, o } = drive(setup('maple-mile', 'hothatch'), LATE3);
    const x = obs(o, sim);
    expect(x).not.toBeNull();
    expect(x!.text).toMatch(/3rd→4th shift was \d+ ms late/);
    const late = o.shiftLog!.find((s) => s.into === 3)!;
    expect(x!.text).toContain(`${late.ms} ms late`);
    // any time claim is the controlled comparison's own number
    if (x!.whatIf) expect(x!.text).toContain(x!.whatIf.gain.toFixed(2));
  });

  it('never claims a win the replay did not produce, and says nothing about time for a clean run', () => {
    const { sim, o } = drive(setup('maple-mile', 'hothatch'), CLEAN);
    const x = obs(o, sim);
    if (x) {
      expect(x.text).not.toMatch(/would have won/);
      expect(x.text).not.toMatch(/ms late|ms early/);
    }
  });

  it('"would have won" only when the fixed replay actually finished first', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const { sim, o } = drive(setup('maple-mile', 'hothatch', seed), LATE3);
      const x = obs(o, sim);
      if (x && /would have won/.test(x.text)) { expect(x.whatIf!.place).toBe(1); expect(x.whatIf!.exact).toBe(true); expect(o.place).toBeGreaterThan(1); }
    }
  });

  it('clean shifts with nitro left unused: the observation names the nitro and its measured worth', () => {
    const { sim, o } = drive(setup('maple-mile', 'hothatch'), CLEAN, false);
    const x = obs(o, sim)!;
    expect(x.kind).toBe('boost');
    expect(x.text).toContain(`${o.nitroLeft} nitro unused`);
    if ((o.boostLoss ?? 0) >= 0.01) expect(x.text).toContain(o.boostLoss!.toFixed(2));
  });

  it('the timing slip lists launch, every shift with ms and grade, nitro, and splits vs the winner', () => {
    const { o } = drive(setup('maple-mile', 'hothatch'), LATE3);
    const slip = timingSlip(o, null);
    expect(slip.launch.t60).toBe(o.t60);
    expect(slip.shifts.length).toBe((o.shiftLog ?? []).filter((s) => s.grade !== 'assist').length);
    expect(slip.shifts.find((s) => s.label === '3rd→4th')?.grade).toBe('late');
    expect(slip.splits.length).toBeGreaterThan(0);
    expect(slip.nitro.length).toBe(o.nitroUsed);
  });
});

describe('Run It Back: best splits save field (splitBest)', () => {
  it('round-trips through the save; a malformed entry or unknown event is dropped; old saves load unchanged', () => {
    const s = newGame(0, 5);
    expect(s.splitBest).toBeUndefined();
    const { o } = drive(setup('maple-mile', 'hothatch'), CLEAN);
    expect(recordSplitBest(s, o)).toBe(true);
    // a slower run does not replace it
    const slow = drive(setup('maple-mile', 'hothatch'), LATE3).o;
    if (slow.playerTime! > o.playerTime!) expect(recordSplitBest(s, slow)).toBe(false);
    const back = decodeSave(encodeSave(s))!;
    expect(back.splitBest).toEqual(s.splitBest);
    expect(readSplitBest(back, 'maple-mile', 'hothatch')?.t).toBeCloseTo(o.playerTime!, 3);
    const bad = JSON.parse(JSON.stringify(s));
    bad.splitBest['nope|hothatch'] = { t: 10, s: [1000] };
    bad.splitBest['maple-mile|beater'] = { t: -1, s: ['x'] };
    const clean = migrate(bad)!;
    expect(Object.keys(clean.splitBest!)).toEqual(['maple-mile|hothatch']);
    const old = JSON.parse(JSON.stringify(newGame(0, 5)));
    expect(migrate(old)!.splitBest).toBeUndefined();
    // the slip compares against it
    const slip = timingSlip(o, readSplitBest(back, 'maple-mile', 'hothatch'));
    expect(slip.splits.every((x) => x.vsBest !== null && Math.abs(x.vsBest) < 0.002)).toBe(true);
  });
});

describe('timing slip shift labels (QA)', () => {
  it('a gear taken again after a downshift reads "again", so no two lines look the same', () => {
    // 1st→2nd, 2nd→3rd, 3rd→4th, a downshift in a bend, then 3rd→4th again
    expect(shiftLabels([{ into: 1 }, { into: 2 }, { into: 3 }, { into: 3 }])).toEqual(['1st→2nd', '2nd→3rd', '3rd→4th', '3rd→4th again']);
  });
});
