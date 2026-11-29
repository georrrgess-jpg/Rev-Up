import { describe, expect, it } from 'vitest';
import { countBeat } from '../src/ui/raceScreen';

/** The race screen's countdown loop (raceScreen.ts frame()), with the numbers it calls out. */
function callouts(total: number, frames: number[]): string[] {
  const beat = total / 3;
  const out = [String(countBeat(total, beat))];
  let left = total;
  for (const dt of frames) {
    if (left <= 0) break;
    const before = countBeat(left, beat);
    left -= Math.min(dt, beat * 0.45);
    const after = countBeat(left, beat);
    if (left <= 0) out.push('GO');
    else if (after !== before) out.push(String(after));
  }
  return out;
}
const steady = (dt: number) => new Array(2000).fill(dt);

describe('race countdown', () => {
  it('reads 3 · 2 · 1 · GO for the full, quick-retry and reduced-motion lengths at 60, 30 and 12 fps', () => {
    for (const total of [2.4, 1.6, 1.2]) for (const dt of [1 / 60, 1 / 30, 1 / 12]) {
      expect(callouts(total, steady(dt)), `${total} s at ${Math.round(1 / dt)} fps`).toEqual(['3', '2', '1', 'GO']);
    }
  });
  it('never skips a number when one frame is very slow (the first car sprites being drawn)', () => {
    for (const total of [2.4, 1.6]) for (const hitch of [0.5, 0.9, 1.4, 3]) {
      expect(callouts(total, [hitch, ...steady(1 / 60)]), `${total} s, ${hitch} s hitch`).toEqual(['3', '2', '1', 'GO']);
      expect(callouts(total, [1 / 60, 1 / 60, hitch, ...steady(1 / 60)])).toEqual(['3', '2', '1', 'GO']);
    }
  });
  it('maps time left to the number on screen', () => {
    expect(countBeat(2.4, 0.8)).toBe(3);
    expect(countBeat(1.6, 0.8)).toBe(2);
    expect(countBeat(1.59, 0.8)).toBe(2);
    expect(countBeat(0.8, 0.8)).toBe(1);
    expect(countBeat(0.01, 0.8)).toBe(1);
    expect(countBeat(0, 0.8)).toBe(0);
  });
});
