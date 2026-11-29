// Rev Up — 1.16 Night Shift: Race Weekends (data). A weekend is a short series of three rounds with different demands
// (a launch sprint, a technical course, a fast route) against the same three rivals. Points carry across the rounds,
// the player picks a gearing setup (and car and parts, through Pit Setup) between rounds, and winning the weekend on
// points pays its reward once. Two weekends are the road to the two new cars (their unlock `event` is the weekend).
// Rules: src/core/weekend.ts. UI: src/ui/weekend.ts.
//
// Like the Redline Series, the parent and its rounds are kept out of EVENTS: they are never listed in the race list,
// recommended, used as the away-earnings yardstick or offered as jobs. Only `eventById` sees them (tables.ts takes one
// marked line), so the race, HUD, scenery, Pit Setup and results work as for any event. Pure data, type-only imports.
import type { CarId, DistrictId, Family, RaceEvent, Rival, Track } from './tables';

/** Points by place in a round (1st..4th), and the bonus for a round with every shift clean (3 or more). */
export const WEEKEND_POINTS = [10, 6, 4, 2];
export const CLEAN_ROUND_POINTS = 2;

/** The setup between rounds: each trades one strength for another, for that round only (applied to the car's stats at
 *  the start). Which one suits a round depends on the course and the car (a grippy car on a long straight wants low
 *  drag; a powerful, light-footed one wants downforce in the corners): each round names the one that suits the car the
 *  weekend is built around, and the weekend card shows the measured difference for your own car. */
export type SetupId = 'downforce' | 'balanced' | 'lowdrag';
export type Demand = 'launch' | 'corners' | 'speed';
export interface WeekendSetup { id: SetupId; label: string; blurb: string; accel: number; top: number; grip: number }
export const WEEKEND_SETUPS: Record<SetupId, WeekendSetup> = {
  downforce: { id: 'downforce', label: 'Downforce', blurb: '+5% grip; −5% acceleration and −4% top speed', accel: 0.95, top: 0.96, grip: 1.05 },
  balanced: { id: 'balanced', label: 'Balanced', blurb: 'The car as it is', accel: 1, top: 1, grip: 1 },
  lowdrag: { id: 'lowdrag', label: 'Low drag', blurb: '+8% top speed and +4% acceleration; −3% grip', accel: 1.04, top: 1.08, grip: 0.97 },
};
export const SETUP_ORDER: SetupId[] = ['downforce', 'balanced', 'lowdrag'];

export interface WeekendReward {
  cash: number;
  crates?: number;
  part?: { family: Family; tier: number; polished?: boolean };
  finish?: { name: string; paint: string };
  /** The car this weekend is the unlock race of (it still needs its Rep and keystone). */
  car?: CarId;
}

export interface WeekendDef {
  id: string;
  name: string;
  district: DistrictId;
  requires: RaceEvent['requires'];
  /** One line on what the weekend asks for. */
  blurb: string;
  rounds: { id: string; name: string; track: Track['id']; demand: Demand; setup: SetupId; blurb: string; pay: number[]; rep: number[] }[];
  /** The three rivals (base ids in WEEKEND_RIVALS) and what each is best at. */
  field: [string, string, string];
  reward: WeekendReward;
}

/** Paints earned only from a Race Weekend; any car can wear them in the Showroom. */
export const WEEKEND_FINISHES = {
  paddock: { name: 'Paddock Lime', paint: '#9ccf3c' },
  riviera: { name: 'Weekend Azure', paint: '#2a7fd4' },
};

const R = (top: number, accel: number, grip: number) => ({ top, accel, grip });
/** Weekend rivals: each has a speciality (launch, corners or speed) and races all three rounds of one weekend. Stats
 *  are a base; each round's pace (WEEKEND_PACE) and the speciality bias scale them. */
export const WEEKEND_RIVALS: Record<string, Rival> = {
  // Suburbs Weekend (Corsa Rojo / Vexa GTi era)
  rosa: { id: 'rosa', name: 'Rosa Lindqvist', car: 'hothatch', look: 'rv-lark', paint: '#e85d75', line: 'Launch specialist. Her Vexa is all first gear and nerve.', stats: R(37.5, 5.8, 0.92) },
  benny: { id: 'benny', name: 'Benny Marsh', car: 'beater', look: 'cr-bram', paint: '#5a7d9a', line: 'Never brakes in the Foundry. Nobody knows how.', stats: R(37.0, 5.4, 0.98) },
  walt: { id: 'walt', name: 'Walt Kerrigan', car: 'muscle', look: 'ih-hank', paint: '#8a5a2b', line: 'Brought his dad’s Ironhorse for the highway round. Waits for it.', stats: R(39.5, 5.4, 0.9) },
  // Night Shift Weekend (Lumen RS / Kestrel 1600 era)
  suki: { id: 'suki', name: 'Suki Tanaka', car: 'super', paint: '#ff4f8b', line: 'Night-shift nurse, day-off drag racer. Leaves on the G of GO.', stats: R(64.0, 11.4, 1.72) },
  lev: { id: 'lev', name: 'Lev Orlov', car: 'tuner', paint: '#3fe0c5', line: 'Knows the Neon Mile’s kerbs by their paint chips.', stats: R(55.0, 11.0, 1.95) },
  nadia: { id: 'nadia', name: 'Nadia Brooks', car: 'tourer', paint: '#b08cff', line: 'Altamar on tall gears. Comes alive after the second sign.', stats: R(64.5, 10.4, 1.65) },
  // Desert Weekend (Corvo Rally era)
  rafe: { id: 'rafe', name: 'Rafe Calder', car: 'rally', look: 'rv-dunerunner', paint: '#d9822b', line: 'Ex-airfield marshal. Counts the runway lights in his sleep.', stats: R(57.0, 13.2, 2.25) },
  paz: { id: 'paz', name: 'Paz Medina', car: 'rally', look: 'rv-sandpiper', paint: '#4a7c59', line: 'Canyon local. Takes the hairpins on the handbrake.', stats: R(56.5, 12.6, 2.4) },
  cole: { id: 'cole', name: 'Cole Haskins', car: 'gt', look: 'rv-halden', paint: '#c9cfd6', line: 'Salt-flat record holder. Bores everyone with his top speeds.', stats: R(66.0, 12.0, 2.1) },
  // Riviera Weekend (late supercars)
  livia: { id: 'livia', name: 'Livia Conti', car: 'mako', paint: '#d63a2f', line: 'Leaves the quay like the harbour is on fire.', stats: R(82.0, 16.2, 2.5) },
  theo: { id: 'theo', name: 'Theo Marchetti', car: 'vireo', look: 'rv-corsair', paint: '#f2e8c9', line: 'Corniche hill-climb winner, three years running.', stats: R(79.5, 15.4, 2.7) },
  sasha: { id: 'sasha', name: 'Sasha Volkov', car: 'meridian', paint: '#1c3f7a', line: 'Meridian on causeway gears. Doesn’t lift for the kink.', stats: R(89.0, 15.4, 2.5) },
};

/** What each weekend rival is best at: their stats get a bias on that demand's round. */
export const RIVAL_SPECIALITY: Record<string, Demand> = {
  rosa: 'launch', benny: 'corners', walt: 'speed',
  suki: 'launch', lev: 'corners', nadia: 'speed',
  rafe: 'launch', paz: 'corners', cole: 'speed',
  livia: 'launch', theo: 'corners', sasha: 'speed',
};
/** A rival on the round that suits them races this much faster (all stats). */
export const SPECIALITY_BIAS = 1.03;

export const WEEKENDS: WeekendDef[] = [
  {
    id: 'wk-suburbs', name: 'Suburbs Weekend', district: 'suburbs', requires: { car: 'hothatch' },
    blurb: 'Three rounds, three demands: a launch, the Foundry’s bends, then the highway. Points count.',
    field: ['rosa', 'benny', 'walt'],
    rounds: [
      { id: 'wk-suburbs:1', name: 'Round 1 · Strip Launch', track: 'scrapyard', demand: 'launch', setup: 'downforce', blurb: 'A drag launch and one bend. The first 80 m decide it.', pay: [150, 110, 80, 60], rep: [24, 16, 12, 9] },
      { id: 'wk-suburbs:2', name: 'Round 2 · Foundry Bends', track: 'foundry', demand: 'corners', setup: 'downforce', blurb: 'Two tight bends at night shift. Grip in, short gears out.', pay: [170, 120, 90, 65], rep: [26, 18, 13, 10] },
      { id: 'wk-suburbs:3', name: 'Round 3 · Maple Highway', track: 'maple', demand: 'speed', setup: 'downforce', blurb: 'Long straights to finish. Tall gears and a strong engine.', pay: [200, 140, 100, 75], rep: [30, 21, 15, 11] },
    ],
    reward: { cash: 400, part: { family: 'tires', tier: 4, polished: true }, finish: WEEKEND_FINISHES.paddock },
  },
  {
    id: 'wk-night', name: 'Night Shift Weekend', district: 'downtown', requires: { car: 'super' },
    blurb: 'Bridge drag, Neon Mile corners, Skyline sweepers. Swap cars between rounds. Win it for the road to the Wisp S.',
    field: ['suki', 'lev', 'nadia'],
    rounds: [
      { id: 'wk-night:1', name: 'Round 1 · Bridge Drag', track: 'bridge', demand: 'speed', setup: 'lowdrag', blurb: 'Flat out across the harbour bridge. Long gears and the fastest car you own.', pay: [520, 370, 270, 200], rep: [56, 40, 28, 21] },
      { id: 'wk-night:2', name: 'Round 2 · Neon Corners', track: 'downtown', demand: 'corners', setup: 'downforce', blurb: 'Four tight corners under the signs. A light car on short gears.', pay: [540, 380, 280, 210], rep: [58, 41, 29, 22] },
      { id: 'wk-night:3', name: 'Round 3 · Skyline Final', track: 'skyline', demand: 'speed', setup: 'downforce', blurb: 'Expressway sweepers, then one tight exit ramp.', pay: [600, 420, 310, 230], rep: [64, 45, 32, 24] },
    ],
    reward: { cash: 1500, crates: 3, car: 'wisp' },
  },
  {
    id: 'wk-desert', name: 'Desert Weekend', district: 'desert', requires: { car: 'rally' },
    blurb: 'A runway launch, the canyon hairpins, then the salt flats. Bring a fast car for the last round. Win it for the road to the Monsoon GT-T.',
    field: ['rafe', 'paz', 'cole'],
    rounds: [
      { id: 'wk-desert:1', name: 'Round 1 · Runway Launch', track: 'airstrip' as Track['id'], demand: 'launch', setup: 'lowdrag', blurb: 'A 250 m standing start and one taxiway turn.', pay: [760, 540, 400, 300], rep: [80, 56, 40, 30] },
      { id: 'wk-desert:2', name: 'Round 2 · Canyon Hairpins', track: 'canyon', demand: 'corners', setup: 'downforce', blurb: 'Four hairpins on loose rock. Grip and short gears.', pay: [800, 560, 420, 310], rep: [84, 59, 42, 32] },
      { id: 'wk-desert:3', name: 'Round 3 · Salt Flat Mile', track: 'mesa', demand: 'speed', setup: 'lowdrag', blurb: 'The salt flats and one long sweeper. The fastest car you own, on long gears.', pay: [860, 600, 450, 340], rep: [90, 63, 45, 34] },
    ],
    reward: { cash: 2500, crates: 4, car: 'monsoon' },
  },
  {
    id: 'wk-riviera', name: 'Riviera Weekend', district: 'riviera', requires: { car: 'vireo' },
    blurb: 'The quay launch, the Corniche hairpins and the causeway. Three supercars, three different jobs.',
    field: ['livia', 'theo', 'sasha'],
    rounds: [
      { id: 'wk-riviera:1', name: 'Round 1 · Quay Launch', track: 'port', demand: 'launch', setup: 'downforce', blurb: 'A long launch off the quay and three slow corners.', pay: [1500, 1050, 790, 590], rep: [130, 91, 65, 49] },
      { id: 'wk-riviera:2', name: 'Round 2 · Corniche Climb', track: 'corniche', demand: 'corners', setup: 'downforce', blurb: 'Five hairpins on the cliff road. Short gears.', pay: [1550, 1080, 810, 610], rep: [134, 94, 67, 50] },
      { id: 'wk-riviera:3', name: 'Round 3 · Causeway Blast', track: 'causeway' as Track['id'], demand: 'speed', setup: 'lowdrag', blurb: 'A kilometre over the lagoon. Long gears and the tallest top end you own.', pay: [1700, 1190, 890, 670], rep: [146, 102, 73, 55] },
    ],
    reward: { cash: 6000, crates: 5, part: { family: 'engine', tier: 9, polished: true }, finish: WEEKEND_FINISHES.riviera },
  },
];

/** Rival pace per round (difficulty knob; tuned with PROBE=1 tests/probe-weekend.test.ts against tests/weekend.test.ts). */
export const WEEKEND_PACE: Record<string, number> = {
  'wk-suburbs:1': 1.249, 'wk-suburbs:2': 1.240, 'wk-suburbs:3': 1.237,
  'wk-night:1': 0.984, 'wk-night:2': 0.932, 'wk-night:3': 1.012,
  'wk-desert:1': 1.025, 'wk-desert:2': 0.986, 'wk-desert:3': 1.051,
  'wk-riviera:1': 0.909, 'wk-riviera:2': 1.040, 'wk-riviera:3': 0.936,
};

const NO_FIRST = { cash: 0, crates: 0 };
/** The parent events (one per weekend: its name, requirements and the unlock-race record) and every round. */
export const WEEKEND_EVENTS: RaceEvent[] = WEEKENDS.flatMap((w): RaceEvent[] => [
  {
    id: w.id, name: w.name, district: w.district, track: w.rounds[0].track, rivals: [], requires: w.requires,
    payout: { cash: [0, 0, 0, 0], rep: [0, 0, 0, 0], crates: [0, 0, 0, 0] }, firstClear: NO_FIRST,
    weekend: { rounds: w.rounds.map((r) => r.id) }, blurb: w.blurb,
  },
  ...w.rounds.map((r): RaceEvent => ({
    id: r.id, name: r.name, district: w.district, track: r.track, rivals: [...w.field], requires: {},
    payout: { cash: r.pay, rep: r.rep, crates: [1, 1, 0, 0] }, firstClear: NO_FIRST, roundOf: w.id, blurb: r.blurb,
  })),
]);

export const weekendDef = (id: string): WeekendDef | undefined => WEEKENDS.find((w) => w.id === id);
