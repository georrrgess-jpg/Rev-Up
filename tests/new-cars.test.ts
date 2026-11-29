// 1.16 Night Shift: the two new cars — enabled, earned through their Race Weekends (never bought), distinct on the
// road (measured with the race sim), and each with a race that suits it.
import { describe, expect, it } from 'vitest';
import * as P from '../src/core/progression';
import { CAR_PRICE } from '../src/core/buyCar';
import { BENCHMARK_MPH, DRIVETRAINS } from '../src/data/drivetrain';
import { CarId, ENABLED_CARS, SIGNATURE_FINISHES, TUNE_PRICE, carById, eventById } from '../src/data/tables';
import { NITRO_STYLE } from '../src/ui/nitroSequence';
import { Build, decidingRivalTime, playerTime } from './ladder';
import { emptyGame } from './helpers';

const B = (car: CarId, t: number): Build => ({ car, tiers: [t, t, t], label: car });
const fast = (ev: string, b: Build) => playerTime(ev, b, ['clean', 'perfect']);

describe('the Wisp S and the Monsoon GT-T', () => {
  it('are enabled side cars with a clear unlock: Rep, a crafted keystone and a won Race Weekend; never for sale', () => {
    for (const id of ['wisp', 'monsoon'] as const) {
      const c = carById(id);
      expect(c.enabled).toBe(true);
      expect(ENABLED_CARS).toContain(c);
      expect(c.earnedBy).toBe('weekend');
      expect(c.unlock?.event && eventById(c.unlock.event).weekend).toBeTruthy();
      expect(CAR_PRICE[id]).toBeUndefined();
      // every per-car table has an entry
      expect(TUNE_PRICE[id]).toBeGreaterThan(0);
      expect(SIGNATURE_FINISHES[id]).toBeTruthy();
      expect(DRIVETRAINS[id]).toBeTruthy();
      expect(BENCHMARK_MPH[id]).toBeGreaterThan(0);
      expect(NITRO_STYLE[id]).toBeTruthy();
      // unlock stages pay on the way (half Rep, keystone, a top 3 in the weekend)
      expect(P.carStages(c).map((d) => d.id)).toEqual(['half', 'key', 'podium']);
    }
    expect(carById('wisp').unlock).toMatchObject({ rep: 4200, family: 'tires', tier: 7, event: 'wk-night', after: 'super' });
    expect(carById('monsoon').unlock).toMatchObject({ rep: 7200, family: 'turbo', tier: 8, event: 'wk-desert', after: 'rally' });
  });

  it('unlock only when the weekend is won (or three overall podiums there), with the Rep and keystone', () => {
    const s = emptyGame();
    s.owned = ['junker', 'beater', 'hothatch', 'muscle', 'tourer', 'tuner', 'super'];
    s.activeCar = 'super';
    s.rep = 4300;
    s.crafted = ['tires:7'];
    P.checkUnlocks(s, []);
    expect(s.owned).not.toContain('wisp');
    expect(P.chaseableCars(s).map((c) => c.id)).toContain('wisp');
    expect(P.goalStatus(s, carById('wisp'))!.line).toContain('Win the Night Shift Weekend');
    s.events['wk-night'] = { wins: 1, starts: 1, bestPlace: 1, bestTime: null };
    P.checkUnlocks(s, []);
    expect(s.owned).toContain('wisp');
    expect(s.pendingReveal).toBe('wisp');
    // the persistence route counts for the weekend as for any unlock race
    const t = emptyGame();
    t.owned = ['junker', 'beater', 'hothatch', 'muscle', 'tourer', 'tuner', 'super', 'rally'];
    t.activeCar = 'rally'; t.rep = 7300; t.crafted = ['turbo:8'];
    t.events['wk-desert'] = { wins: 0, starts: 3, bestPlace: 2, bestTime: null, podiums: 3 };
    P.checkUnlocks(t, []);
    expect(t.owned).toContain('monsoon');
  });

  it('drive differently: the Wisp wins tight courses against its tier and loses long straights; the Monsoon the reverse', () => {
    const tight = ['neon-mile', 'canyon-stage', 'corniche', 'cliff-esses', 'esplanade-gp'];
    for (const ev of tight) {
      expect(fast(ev, B('wisp', 7)), ev).toBeLessThan(fast(ev, B('super', 7)) - 0.5);
      expect(fast(ev, B('wisp', 7)), ev).toBeLessThan(fast(ev, B('tuner', 6)) - 0.5);
    }
    for (const ev of ['midnight-run', 'causeway-run']) expect(fast(ev, B('wisp', 7)), ev).toBeGreaterThan(fast(ev, B('super', 7)) + 0.5);
    for (const ev of ['midnight-run', 'causeway-run']) for (const other of ['rally', 'gt', 'ardent'] as const) {
      expect(fast(ev, B('monsoon', 8)), `${ev} vs ${other}`).toBeLessThan(fast(ev, B(other, 8)) - 0.3);
    }
    for (const ev of ['canyon-stage', 'corniche']) for (const other of ['rally', 'gt', 'ardent'] as const) {
      expect(fast(ev, B('monsoon', 8)), `${ev} vs ${other}`).toBeGreaterThan(fast(ev, B(other, 8)));
    }
  });

  it('each has a race worth entering: the right car with clean inputs wins it, the wrong car or sloppy inputs do not', () => {
    const fw = decidingRivalTime('featherweight-esses', 3);
    expect(playerTime('featherweight-esses', B('wisp', 7), ['clean', 'perfect'])).toBeLessThan(fw);
    expect(playerTime('featherweight-esses', B('wisp', 7), ['ordinary', 'perfect'])).toBeLessThan(fw);
    expect(playerTime('featherweight-esses', B('wisp', 7), ['missed', 'none'])).toBeGreaterThan(fw);
    expect(playerTime('featherweight-esses', B('super', 7), ['clean', 'perfect'])).toBeGreaterThan(fw);
    expect(playerTime('featherweight-esses', B('tuner', 6), ['clean', 'perfect'])).toBeGreaterThan(fw);
    const bb = decidingRivalTime('bridge-boost', 3);
    expect(playerTime('bridge-boost', B('monsoon', 8), ['clean', 'perfect'])).toBeLessThan(bb);
    expect(playerTime('bridge-boost', B('monsoon', 8), ['clean', 'none'])).toBeLessThan(bb);
    expect(playerTime('bridge-boost', B('monsoon', 8), ['ordinary', 'perfect'])).toBeGreaterThan(bb);
    expect(playerTime('bridge-boost', B('monsoon', 8), ['missed', 'perfect'])).toBeGreaterThan(bb);
    for (const other of ['rally', 'gt', 'ardent'] as const) expect(playerTime('bridge-boost', B(other, 8), ['clean', 'perfect']), other).toBeGreaterThan(bb);
    expect(eventById('featherweight-esses').requires.car).toBe('wisp');
    expect(eventById('bridge-boost').requires.car).toBe('monsoon');
  });
});
