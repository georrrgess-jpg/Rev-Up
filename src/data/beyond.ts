// Rev Up 1.22 "Beyond Ten" — the endgame ladder for Uprated cars: five Beyond events, one per cap from T11 to T15,
// each opened by Uprating a car that far (`requires.cap`: your best effective cap), plus a speed trap on the causeway.
// Fields are scaled to T11–T15 builds; purses and crates fund the Uprate sink (data/uprate.ts). Pure data with
// type-only imports, spread into RIVALS and EVENTS (data/tables.ts), as data/circuit.ts is.
import type { RaceEvent, Rival, Track } from './tables';

const T = (id: string) => id as unknown as Track['id'];
const pay = (cash: number[], rep: number[], crates: number[]) => ({ cash, rep, crates });

/** The Beyond fields. Stats are each racer's final pace: the two support cars run about a full build one tier below the
 *  event's cap, the headliner about a full build at the cap (tests/beyond.test.ts measures the margins). */
export const BEYOND_RIVALS: Record<string, Rival> = {
  // ---- Beyond I · Overdrive Run (cap T11)
  bx_sasha: { id: 'bx_sasha', name: 'Sasha Okonkwo', car: 'sovereign', paint: '#d9dde4', line: 'Uprated her Sovereign the week the rules allowed it. Has the paperwork framed.', stats: { top: 97.9, accel: 19.26, grip: 3.12 } },
  bx_milo: { id: 'bx_milo', name: 'Milo Brandt', car: 'meridian', paint: '#2a5bd7', line: 'A Meridian on Beyond parts: the tallest gears on the coast, and taller now.', stats: { top: 96.8, accel: 17.99, grip: 3.03 } },
  bx_ines: { id: 'bx_ines', name: 'Inès Carvalho', car: 'tempest', paint: '#f0f6f8', line: 'Runs the first Uprated Tempest in the Riviera. Silent until she passes you.', stats: { top: 102.8, accel: 21.25, grip: 3.33 } },
  // ---- Beyond II · Lagoon Flat-Out (cap T12)
  bx_cole: { id: 'bx_cole', name: 'Cole Ashby', car: 'stiletto', paint: '#ffcf3a', line: 'Long tail, longer straights. Lifts for nothing on the causeway.', stats: { top: 102.2, accel: 19.72, grip: 3.28 } },
  bx_rhea: { id: 'bx_rhea', name: 'Rhea Lindqvist', car: 'sovereign', paint: '#7a1f2b', line: 'Rebuilt a Sovereign around a Beyond II engine. Calls it the second flagship.', stats: { top: 104.3, accel: 21.21, grip: 3.35 } },
  bx_tariq: { id: 'bx_tariq', name: 'Tariq Haddad', car: 'meridian', paint: '#0f2f6b', line: 'Lorne’s old mechanic. Took the Meridian two caps further than Lorne ever dared.', stats: { top: 103.5, accel: 20.51, grip: 3.32 } },
  // ---- Beyond III · Corniche Apex (cap T13)
  bx_noor: { id: 'bx_noor', name: 'Noor Valente', car: 'tempest', paint: '#b8f0ff', line: 'Four motors, torque vectoring she wrote herself. The hairpins are her home.', stats: { top: 106.3, accel: 22.47, grip: 3.49 } },
  bx_felix: { id: 'bx_felix', name: 'Felix Mårtensson', car: 'sovereign', paint: '#24262b', line: 'Brakes later every lap. Has never said how.', stats: { top: 105.2, accel: 21.84, grip: 3.43 } },
  bx_june: { id: 'bx_june', name: 'June Ishikawa', car: 'stiletto', paint: '#ffffff', line: 'Took the Corniche record from a Halcyon in a long-tail built for straights.', stats: { top: 103.4, accel: 20.94, grip: 3.42 } },
  // ---- Beyond IV · Airstrip Thunder (cap T14)
  bx_dante: { id: 'bx_dante', name: 'Dante Rossi', car: 'sovereign', look: 'rv-kade', paint: '#ff4d2e', line: 'A four-motor Kade on Beyond IV parts. The first marker is a formality.', stats: { top: 106.3, accel: 22.22, grip: 3.50 } },
  bx_mara: { id: 'bx_mara', name: 'Mara Quist', car: 'sovereign', paint: '#efe7d2', line: 'A cream Sovereign with a gold blade of light and four Uprates under it.', stats: { top: 106.7, accel: 21.83, grip: 3.53 } },
  bx_ezra: { id: 'bx_ezra', name: 'Ezra Kalu', car: 'tempest', paint: '#13181d', line: 'Never loses a start. Has never had to find out what happens after one.', stats: { top: 106.8, accel: 22.70, grip: 3.59 } },
  // ---- Beyond V · Apex Crown (cap T15): the last boss in the game
  bx_ilse: { id: 'bx_ilse', name: 'Ilse Varga', car: 'tempest', paint: '#5ef2ff', line: 'Back from the Corniche with a Tempest on five Uprates. Wants the crown you never knew existed.', stats: { top: 110.1, accel: 24.25, grip: 3.7 } },
  bx_omar: { id: 'bx_omar', name: 'Omar Sayegh', car: 'sovereign', look: 'rv-kade', paint: '#c9a24a', line: 'Built the Kade Q4 for the Beyond rules. It has every Beyond part ever made.', stats: { top: 109.0, accel: 23.62, grip: 3.64 } },
  bx_apex: { id: 'bx_apex', name: 'Celeste Arden', car: 'sovereign', paint: '#f7f3ea', line: 'Wrote the Uprate rules. Drives the only car that has always been T15.', stats: { top: 110.3, accel: 24.39, grip: 3.73 }, boss: true },
};

/** The Beyond events, spread into EVENTS (tables.ts). Each opens once a car you own is Uprated to its cap. */
export const BEYOND_EVENTS: RaceEvent[] = [
  {
    id: 'beyond-1', name: 'Overdrive Run', district: 'beyond', track: 'grand', rivals: ['bx_sasha', 'bx_milo', 'bx_ines'],
    payout: pay([5000, 3500, 2600, 1900], [220, 150, 110, 80], [4, 3, 2, 1]), firstClear: { cash: 15000, crates: 6 },
    requires: { cap: 11 }, rivalShift: 'clean',
    blurb: 'Beyond I: the Grand Riviera boulevard for Uprated cars only. Three long straights; a T11 build and clean shifts take it.',
  },
  {
    id: 'beyond-2', name: 'Lagoon Flat-Out', district: 'beyond', track: T('causeway'), rivals: ['bx_cole', 'bx_rhea', 'bx_tariq'],
    payout: pay([6500, 4600, 3400, 2500], [260, 180, 130, 95], [4, 3, 2, 1]), firstClear: { cash: 22000, crates: 6 },
    requires: { cap: 12, afterWin: 'beyond-1' }, rivalShift: 'clean',
    blurb: 'Beyond II: a kilometre of causeway at speeds the bridge was never rated for. Top speed and a Perfect boost on the second straight.',
  },
  {
    id: 'beyond-3', name: 'Corniche Apex', district: 'beyond', track: 'corniche', rivals: ['bx_noor', 'bx_felix', 'bx_june'],
    payout: pay([8500, 6000, 4400, 3200], [300, 210, 150, 110], [5, 3, 2, 1]), firstClear: { cash: 30000, crates: 7 },
    requires: { cap: 13, afterWin: 'beyond-2' }, rivalShift: 'clean',
    blurb: 'Beyond III: five hairpins above the sea, with three hundred mph of car. Grip parts and brave exits.',
  },
  {
    id: 'beyond-4', name: 'Airstrip Thunder', district: 'beyond', track: T('airstrip'), rivals: ['bx_dante', 'bx_mara', 'bx_ezra'],
    payout: pay([11000, 7700, 5700, 4100], [340, 240, 170, 125], [5, 3, 2, 1]), firstClear: { cash: 40000, crates: 7 },
    requires: { cap: 14, afterWin: 'beyond-3' }, rivalShift: 'clean',
    blurb: 'Beyond IV: the runway again, against launch-control Tempests on four Uprates. The start decides it; the taxiway turn settles it.',
  },
  {
    id: 'beyond-5', name: 'Apex Crown', district: 'beyond', track: 'grand', rivals: ['bx_ilse', 'bx_omar', 'bx_apex'],
    payout: pay([14000, 9800, 7200, 5200], [380, 270, 190, 140], [6, 4, 2, 1]), firstClear: { cash: 0, crates: 0 },
    requires: { cap: 15, afterWin: 'beyond-4' }, rivalShift: 'clean',
    boss: { rival: 'bx_apex', reward: { cash: 120000, crates: 10, blueprint: 'Apex Prism', badge: 'Beyond Ten' } },
    blurb: 'Beyond V: the last race in the game. Celeste Arden’s Sovereign has always been T15; yours has to be too.',
  },
  {
    id: 'beyond-trap', name: 'Causeway Speed Trap', district: 'beyond', track: T('causeway'), rivals: [],
    payout: pay([2500, 2500, 2500, 2500], [90, 90, 90, 90], [2, 2, 2, 2]), firstClear: { cash: 10000, crates: 4 },
    requires: { cap: 12 }, speedTrap: { bronze: 325, silver: 340, gold: 355 },
    blurb: 'The fastest gate in the game, at the end of the causeway. Uprate a flagship, fit Beyond Engines and save a Perfect boost.',
  },
];
