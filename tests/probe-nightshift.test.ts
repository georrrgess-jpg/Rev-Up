// Probe (PROBE=1): the 1.16 Night Shift cars against their tier on every course type, clean shifts and Perfect boosts.
import { describe, it } from 'vitest';
import { Build, playerTime } from './ladder';
import { CarId } from '../src/data/tables';

const COURSES: [string, string][] = [
  ['neon-mile', 'Neon Mile (4 tight corners)'], ['canyon-stage', 'Red Canyon (hairpins)'], ['corniche', 'Corniche (5 hairpins)'],
  ['foundry-final', 'Foundry (tight)'], ['cliff-esses', 'Cliffside Esses'], ['esplanade-gp', 'Esplanade (chicanes)'],
  ['midnight-run', 'Harbor Bridge (drag)'], ['ironhorse-revival', 'Mesa Flats (highway)'], ['causeway-run', 'Causeway (2 long straights)'],
  ['coast-crown', 'Coast Road'], ['maple-mile', 'Maple Highway'], ['glacier-pass', 'Glacier Pass (fast sweepers)'], ['corvo-airfield', 'Airfield (launch)'],
];

describe.skipIf(!process.env.PROBE)('night shift car probe', () => {
  it('prints times per course', () => {
    const B = (car: CarId, t: number): Build => ({ car, tiers: [t, t, t], label: car });
    const groups: Build[][] = [
      [B('wisp', 7), B('super', 7), B('tuner', 6), B('rally', 8)],
      [B('monsoon', 8), B('rally', 8), B('gt', 8), B('ardent', 8), B('super', 7)],
    ];
    for (const g of groups) {
      const lines = [`${'course'.padEnd(30)} ${g.map((b) => b.car.padStart(8)).join('')}`];
      for (const [ev, name] of COURSES) {
        const ts = g.map((b) => playerTime(ev, b, ['clean', 'perfect']));
        const best = Math.min(...ts);
        lines.push(`${name.padEnd(30)} ${ts.map((t) => `${t.toFixed(2)}${t === best ? '*' : ' '}`.padStart(8)).join('')}`);
      }
      console.log(lines.join('\n'));
    }
  });
});
