// Rev Up — Car Mastery paths. 1.17 gave every car a short path that teaches how it wants to be driven and ended in a
// Signature look; 1.18 Mastery Tiers turns each path into five ranks (src/data/masteryTiers.ts): Bronze → Silver →
// Gold → Platinum → Legend, 2–3 steps per rank (12–13 per car). The 1.17 steps keep their ids (saves carry over) and
// sit in Bronze (its first two), Silver (its old last step) and Gold (its long count); the new steps above them are
// harder skill challenges (clean races with two Perfect boosts, wins by a margin, a perfect launch and the win on the
// car's own course, a perfect race) next to long counts with per-event caps, so close losses still move something.
// Only the current rank's steps track; finishing them ranks the car up and pays the rank's reward (core/mastery.ts
// tierReward: the car's own pieces from src/data/kit.ts SIGNATURE_KIT, plus cash, crates, scrap and a Polished part).
// Data only: no runtime imports beyond other data files (src/data/kit.ts builds the signature kit from this).
import type { CarId } from './tables';
import { TIERS, type Tier } from './masteryTiers';

/** The kind of course a step counts on (from the track's shape; src/core/mastery.ts courseTags). */
export type Course = 'any' | 'sprint' | 'twisty' | 'fast' | 'launch' | 'long' | 'stock';

/** What a step measures. Cumulative ones add up over races; the rest are judged on one live race. */
export type Metric =
  // ---- cumulative (any number of races; Quick Races count only where marked in core/mastery.ts QUICK_OK)
  | { k: 'cleanShifts' } // clean upshifts made in this car
  | { k: 'perfects' } // Perfect boosts
  | { k: 'podiums' } // top-3 finishes against rivals
  | { k: 'wins' }
  | { k: 'close' } // a win, or a loss by under CLOSE_S to the winner
  | { k: 'perfectLaunches' }
  | { k: 'launchControl' } // launch control engaged on GO
  | { k: 'eventsPodium' } // podiums at different events
  // ---- skill challenges (one live race; the best attempt is kept and shown)
  | { k: 'cleanInRace' } // clean shifts in one race
  | { k: 'allClean'; win?: boolean; podium?: boolean; perfects?: number } // every shift clean (at least one), plus …
  | { k: 'launchWin'; lc?: boolean; clean?: boolean } // a perfect launch (or launch control) and a win
  | { k: 'topSpeed'; mph: number } // reach this speed (score: best mph)
  | { k: 'highShifts'; gear: number; mph: number } // clean shifts into this gear or higher above this speed, one race
  | { k: 'boostAtSpeed'; mph: number } // a Perfect boost started at this speed or more, and a win
  | { k: 'perfectsInRace'; win?: boolean } // Perfect boosts in one race
  | { k: 'winBy'; s: number } // win by at least this many seconds
  | { k: 'win' } // a win (on the step's course)
  // 1.18: a perfect race: a perfect launch (launch control for `lc`), every shift clean, every boost Perfect, the win
  | { k: 'perfectRace'; lc?: boolean };

/** A loss by less than this to the winner is a close finish (and still counts toward 'close'). */
export const CLOSE_S = 0.3;

/** 1.17 per-step rewards (kept for the type; 1.18 pays a small purse per step and the big reward per rank). */
export interface MasteryReward {
  cash?: number;
  scrap?: number;
  crates?: number;
}

export interface MasteryStep {
  id: string;
  /** 1.18: the rank this step belongs to. */
  tier: Tier;
  title: string;
  text: string;
  metric: Metric;
  target: number;
  course?: Course;
  /** 1.18: only this event counts (the car's signature course; a heat or round counts as its event). */
  at?: string;
  /** At most this many races at one event count (so a long count takes varied racing, not one event on repeat). */
  perEvent?: number;
}

export interface Signature {
  /** The look's name ("Mudlark"). */
  name: string;
  /** The signature paint (worn at Legend in the Legend material; 1.17 Signature earners keep it in gloss). */
  paint: string;
  /** Underglow, calliper and LED colours. */
  glow: string;
  caliper: string;
  leds?: string;
  /** 1.18: the forged rims' finish (worn at Legend in the 'legend' material, drawn by src/render/car.ts). */
  rim?: string;
}

export interface MasteryPath {
  /** How this car wants to be driven (one line, shown with step 1). */
  lesson: string;
  /** Every step, ordered by tier (Bronze first). */
  steps: MasteryStep[];
  sig: Signature;
  /** 1.18: the car's own course (its class meet or home event), named on the sheet. */
  home?: { id: string; name: string };
}

// ---------------------------------------------------------------- step builders (texts written once)

type Opt = { course?: Course; at?: string; perEvent?: number };
const S = (tier: Tier, id: string, title: string, text: string, metric: Metric, target: number, o: Opt = {}): MasteryStep =>
  ({ id, tier, title, text, metric, target, ...(o.course ? { course: o.course } : {}), ...(o.at ? { at: o.at } : {}), ...(o.perEvent ? { perEvent: o.perEvent } : {}) });
const ON: Record<Course, string> = { any: '', sprint: ' on sprints', twisty: ' on tight-bend courses', fast: ' on long-straight courses', launch: ' on long-launch courses', long: ' on courses over 1 km', stock: ' in stock-class races' };
/** 1.17 lead: a long count accepts at most 8 races from one event. */
const VARIED = 8;
/** 1.18: the Platinum and Legend counts accept at most 5 races from one event (every capped count is checked against
 *  the events each car can fairly enter: tests/mastery.test.ts). */
const CAP = 5;

const cs = (tier: Tier, id: string, title: string, n: number, car: string) => S(tier, id, title, `Make ${n} clean shifts in the ${car}`, { k: 'cleanShifts' }, n);
const pod = (tier: Tier, id: string, title: string, n: number, course: Course = 'any', perEvent?: number) =>
  S(tier, id, title, `Podium ${n} times${ON[course]} (crew runs count)`, { k: 'podiums' }, n, { course, perEvent });
const wins = (tier: Tier, id: string, title: string, n: number, course: Course = 'any', perEvent?: number) =>
  S(tier, id, title, `Win ${n} races${ON[course]} (crew runs count)`, { k: 'wins' }, n, { course, perEvent });
const perfs = (tier: Tier, id: string, title: string, n: number) => S(tier, id, title, `Land ${n} Perfect boosts`, { k: 'perfects' }, n);
const launches = (tier: Tier, id: string, title: string, n: number) => S(tier, id, title, `${n} perfect launches`, { k: 'perfectLaunches' }, n);
const close = (tier: Tier, id: string, title: string, n: number, perEvent?: number) =>
  S(tier, id, title, `${n} close finishes: a win, or a loss by under 0.3 s`, { k: 'close' }, n, { perEvent });
/** Every shift clean and `p` Perfect boosts in one race (and the win). */
const flaw = (tier: Tier, id: string, title: string, p: number, win = false) =>
  S(tier, id, title, `Every shift clean and ${p} Perfect boosts in one race${win ? ', and the win' : ''}`, { k: 'allClean', perfects: p, ...(win ? { win } : {}) }, 1);
/** Win by a margin on the car's own course (or a kind of course). */
const margin = (tier: Tier, id: string, title: string, s: number, where: { id: string; name: string } | Course) =>
  typeof where === 'string'
    ? S(tier, id, title, `Win by ${s} s${ON[where]}`, { k: 'winBy', s }, 1, { course: where })
    : S(tier, id, title, `Win the ${where.name} by ${s} s`, { k: 'winBy', s }, 1, { at: where.id });
/** A perfect launch (launch control) and the win on the car's own course. */
const homeLaunch = (tier: Tier, id: string, title: string, where: { id: string; name: string } | Course, lc = false) =>
  typeof where === 'string'
    ? S(tier, id, title, `${lc ? 'Launch control' : 'A perfect launch'}, then the win${ON[where]}`, { k: 'launchWin', ...(lc ? { lc } : {}) }, 1, { course: where })
    : S(tier, id, title, `${lc ? 'Launch control' : 'A perfect launch'}, then the win at the ${where.name}`, { k: 'launchWin', ...(lc ? { lc } : {}) }, 1, { at: where.id });
const perfect = (id: string, title: string, lc = false) =>
  S('legend', id, title, `A perfect race: ${lc ? 'launch control' : 'a perfect launch'}, every shift clean, every boost Perfect, and the win`, { k: 'perfectRace', ...(lc ? { lc } : {}) }, 1);

/** The upper ranks every car shares in shape (its own titles and course): Gold's clean race with two Perfect boosts and
 *  a margin win at home, Platinum's long count, home launch-and-win and clean win with two Perfect boosts, Legend's
 *  long win count across events and the perfect race. `gold` is the car's 1.17 long count (kept, with its progress). */
interface Upper { short: string; home: { id: string; name: string } | Course; gold: MasteryStep; plat?: MasteryStep; legend?: MasteryStep; lc?: boolean; t: [string, string, string, string, string, string, string] }
function upper(id: string, u: Upper): MasteryStep[] {
  return [
    u.gold,
    flaw('gold', `${id}-flawless`, u.t[0], 2),
    margin('gold', `${id}-margin`, u.t[1], 0.5, u.home),
    u.plat ?? pod('platinum', `${id}-podiums`, u.t[2], 40, 'any', CAP),
    homeLaunch('platinum', `${id}-launch`, u.t[3], u.home, u.lc),
    flaw('platinum', `${id}-two`, u.t[4], 2, true),
    u.legend ?? wins('legend', `${id}-wins`, u.t[5], 40, 'any', CAP),
    perfect(`${id}-perfect`, u.t[6], u.lc),
  ];
}

const HOME = (id: string, name: string) => ({ id, name });

export const MASTERY: Partial<Record<CarId, MasteryPath>> = {
  junker: {
    lesson: 'A tired four-speed: wait for the green every time. A rushed shift bogs it down.',
    sig: { name: 'Patchwork', paint: '#8a8f63', glow: '#ffa62b', caliper: '#d8cfae', leds: '#ffb84a', rim: '#c9b27a' },
    home: HOME('tapeback-trophy', 'Tapeback Trophy'),
    steps: [
      cs('bronze', 'patience', 'Patience', 6, 'Tapeback'), // 1.18: 8 → 6, so a mixed driver's opening races reach Bronze
      S('bronze', 'no-bog', 'No Bog', 'A race with every shift clean', { k: 'allClean' }, 1),
      S('silver', 'tape-holds', 'The Tape Holds', 'Win a race with every shift clean', { k: 'allClean', win: true }, 1),
      pod('silver', 'scrap-miles', 'Scrap Miles', 10, 'any', 4),
      // the starter has few fair races, so its long counts are driving counts (Gold keeps its 1.17 podium count)
      ...upper('tb', {
        short: 'Tapeback', home: HOME('tapeback-trophy', 'Tapeback Trophy'),
        gold: pod('gold', 'hanging-on', 'Old Faithful', 32, 'any', VARIED),
        plat: cs('platinum', 'old-hands', 'Old Hands', 90, 'Tapeback'),
        legend: cs('legend', 'lifer', 'Lifer', 240, 'Tapeback'),
        t: ['Rattle Free', 'Grudge Match', '', 'Trophy Launch', 'Two for Two', '', 'Perfect Patchwork'],
      }),
    ],
  },
  beater: {
    lesson: 'Honest and forgiving: build a rhythm. Shift in the green, hit the boost zone, repeat.',
    sig: { name: 'Rojo Sol', paint: '#d2462e', glow: '#ff6a3d', caliper: '#f2c21b', leds: '#ff8a4a', rim: '#f2c21b' },
    home: HOME('corsa-club', 'Corsa Club Run'),
    steps: [
      cs('bronze', 'rhythm', 'Rhythm', 12, 'Corsa'),
      S('bronze', 'tidy', 'Tidy Driver', 'Podium with every shift clean and a Perfect boost', { k: 'allClean', podium: true, perfects: 1 }, 1),
      S('silver', 'rojo-tour', 'Rojo Tour', 'Podiums at 4 different events (crew runs count)', { k: 'eventsPodium' }, 4),
      S('silver', 'rojo-win', 'Clean Corsa', 'Win a race with every shift clean', { k: 'allClean', win: true }, 1),
      ...upper('rojo', {
        short: 'Corsa', home: HOME('corsa-club', 'Corsa Club Run'),
        gold: cs('gold', 'on-the-mark', 'Corsa Miles', 140, 'Corsa'),
        plat: pod('platinum', 'rojo-podiums', 'Sunday Driver', 24, 'any', CAP),
        legend: cs('legend', 'rojo-lifer', 'High Mileage', 320, 'Corsa'),
        t: ['Two-Step', 'Club Champion', '', 'Club Launch', 'Rojo Flawless', '', 'Perfect Rojo'],
      }),
    ],
  },
  hothatch: {
    lesson: 'Short gears come fast: keep your thumb ready and shift as soon as the green lights.',
    sig: { name: 'Pinstripe', paint: '#eef0f2', glow: '#ff2d55', caliper: '#ff2d55', leds: '#ff5a7a', rim: '#1b1c20' },
    home: HOME('hatch-attack', 'Hatch Attack'),
    steps: [
      cs('bronze', 'quick-hands', 'Quick Hands', 12, 'Vexa'),
      S('bronze', 'four-up', 'Four Up', 'All 4 shifts clean in one sprint', { k: 'cleanInRace' }, 4, { course: 'sprint' }),
      S('silver', 'gti-spirit', 'GTi Spirit', 'Win on a tight-bend course with every shift clean', { k: 'allClean', win: true }, 1, { course: 'twisty' }),
      pod('silver', 'hatch-pack', 'Hatch Pack', 10, 'any', 4),
      ...upper('gti', {
        short: 'Vexa', home: HOME('hatch-attack', 'Hatch Attack'),
        gold: pod('gold', 'hot-corners', 'Hot Corners', 32, 'twisty', VARIED),
        t: ['Flat Chat', 'Hatch Hero', 'Everyday Hero', 'Attack Launch', 'Hot Lap', 'Giant Slayer', 'Perfect GTi'],
      }),
    ],
  },
  muscle: {
    lesson: 'Only three shifts a race and each one counts double. Never rush the green.',
    sig: { name: 'Thunder Bay', paint: '#1f3b73', glow: '#ff9a1f', caliper: '#f2c21b', leds: '#ffb04a', rim: '#d9dde2' },
    home: HOME('ironhorse-revival', 'Ironhorse Revival'),
    steps: [
      cs('bronze', 'three-count', 'Each One Counts', 9, 'Ironhorse'),
      S('bronze', 'hole-shot', 'Hole Shot', 'A perfect launch: clean first shift, first out of the launch', { k: 'perfectLaunches' }, 1),
      S('silver', 'v8-clean', 'Clean V8', 'Win with every shift clean', { k: 'allClean', win: true }, 1),
      launches('silver', 'big-block', 'Big Block', 6),
      ...upper('iron', {
        short: 'Ironhorse', home: HOME('ironhorse-revival', 'Ironhorse Revival'),
        gold: pod('gold', 'open-road', 'Open Road', 24, 'fast', VARIED),
        t: ['Smooth V8', 'Revival', 'Iron Will', 'Salt Flat Launch', 'Muscle Memory', 'Thunder Road', 'Perfect Iron'],
      }),
    ],
  },
  tourer: {
    lesson: 'Heavy off the line, unstoppable at speed: save your boost for the long straight.',
    sig: { name: 'Riviera Cream', paint: '#e8dcc0', glow: '#7fd6ff', caliper: '#c49a5a', leds: '#a8e4ff', rim: '#c49a5a' },
    home: HOME('altamar-tour', 'Altamar Grand Tour'),
    steps: [
      perfs('bronze', 'grand-boost', 'Grand Boost', 4),
      S('bronze', 'cruising', 'Cruising Speed', 'Reach 130 mph in one race', { k: 'topSpeed', mph: 130 }, 130, { course: 'fast' }),
      S('silver', 'carried', 'Carried Speed', 'Start a Perfect boost above 100 mph, then win', { k: 'boostAtSpeed', mph: 100 }, 1, { course: 'fast' }),
      perfs('silver', 'grand-charge', 'Grand Charge', 20),
      ...upper('tour', {
        short: 'Altamar', home: HOME('altamar-tour', 'Altamar Grand Tour'),
        gold: pod('gold', 'coast-run', 'Coast Run', 32, 'fast', VARIED),
        t: ['Grand Composure', 'Grand Tourer', 'Long Haul', 'Tour Launch', 'Gran Turismo', 'Coast to Coast', 'Perfect Tour'],
      }),
    ],
  },
  tuner: {
    lesson: 'A screaming four with a narrow green: shift high in the band and attack the corners.',
    sig: { name: 'Night Kestrel', paint: '#ffd400', glow: '#2fffd0', caliper: '#00b3ff', leds: '#5affe0', rim: '#16181b' },
    home: HOME('kestrel-chicane', 'Kestrel Chicane Cup'),
    steps: [
      cs('bronze', 'high-band', 'High Band', 12, 'Kestrel'),
      S('bronze', 'jump', 'The Jump', 'A perfect launch', { k: 'perfectLaunches' }, 1),
      S('silver', 'city-clean', 'City Clean', 'Win a sprint with every shift clean', { k: 'allClean', win: true }, 1, { course: 'sprint' }),
      cs('silver', 'band-work', 'Band Work', 40, 'Kestrel'),
      ...upper('kes', {
        short: 'Kestrel', home: HOME('kestrel-chicane', 'Kestrel Chicane Cup'),
        gold: wins('gold', 'street-wins', 'Street Wins', 15, 'twisty', VARIED),
        t: ['Redline Rhythm', 'Chicane King', 'Night Shift', 'Chicane Launch', 'Night Run', 'Street Legend', 'Perfect Kestrel'],
      }),
    ],
  },
  super: {
    lesson: 'Its Surge makes a Perfect boost 1.7×: every boost zone is a chance, so never waste a charge.',
    sig: { name: 'Surge', paint: '#4b2bd6', glow: '#b26bff', caliper: '#e0d4ff', leds: '#c48bff', rim: '#e0d4ff' },
    home: HOME('riviera-night', 'Lumen Riviera Night'),
    steps: [
      perfs('bronze', 'surge', 'Surge', 4),
      S('bronze', 'double-surge', 'Double Surge', '2 Perfect boosts in one race', { k: 'perfectsInRace' }, 2),
      S('silver', 'full-surge', 'Full Surge', 'Win with 2 Perfect boosts in the race', { k: 'perfectsInRace', win: true }, 2),
      S('silver', 'light-speed', 'Light Speed', 'Reach 170 mph in one race', { k: 'topSpeed', mph: 170 }, 170, { course: 'fast' }),
      perfs('silver', 'surge-charge', 'Surge Charge', 20),
      ...upper('lumen', {
        short: 'Lumen', home: HOME('riviera-night', 'Lumen Riviera Night'),
        gold: pod('gold', 'highway', 'Highway Star', 32, 'fast', VARIED),
        t: ['Clean Surge', 'Riviera Night', 'Night Light', 'Riviera Launch', 'Surge Flawless', 'Supernova', 'Perfect Surge'],
      }),
    ],
  },
  rally: {
    lesson: 'All-wheel drive grips where others slide: win the launch, then the loose bends.',
    sig: { name: 'Dust Devil', paint: '#e07b1f', glow: '#ffcf3a', caliper: '#f4f4f0', leds: '#ffdf6a', rim: '#f4f4f0' },
    home: HOME('corvo-airfield', 'Corvo Airfield Dash'),
    steps: [
      launches('bronze', 'traction', 'Traction', 2),
      S('bronze', 'gravel', 'Gravel King', 'Win on a tight-bend course', { k: 'win' }, 1, { course: 'twisty' }),
      S('silver', 'flat-out', 'Flat Out', 'A perfect launch, then the win', { k: 'launchWin' }, 1),
      pod('silver', 'loose', 'Loose Surface', 10, 'twisty', 4),
      ...upper('corvo', {
        short: 'Corvo', home: HOME('corvo-airfield', 'Corvo Airfield Dash'),
        gold: pod('gold', 'stages', 'Stage Hunter', 32, 'twisty', VARIED),
        t: ['Clean Stage', 'Airfield Dash', 'Rally Raid', 'Airfield Launch', 'Special Stage', 'Champion Driver', 'Perfect Stage'],
      }),
    ],
  },
  gt: {
    lesson: 'Aero grip loves speed: carry it through the fast sweepers and shift cleanly at the top.',
    sig: { name: 'Endurance', paint: '#0f6e5a', glow: '#7dffb5', caliper: '#ffd24a', leds: '#9dffc8', rim: '#ffd24a' },
    home: HOME('glacier-pass', 'Glacier Pass'),
    steps: [
      cs('bronze', 'stint', 'First Stint', 15, 'Strata'),
      S('bronze', 'downforce', 'Downforce', 'Reach 160 mph in one race', { k: 'topSpeed', mph: 160 }, 160, { course: 'fast' }),
      S('silver', 'distance', 'Full Distance', 'Win a course over 1 km with every shift clean', { k: 'allClean', win: true }, 1, { course: 'long' }),
      cs('silver', 'second-stint', 'Second Stint', 50, 'Strata'),
      ...upper('strata', {
        short: 'Strata', home: HOME('glacier-pass', 'Glacier Pass'),
        gold: pod('gold', 'sweepers', 'Sweepers', 32, 'fast', VARIED),
        t: ['Aero Clean', 'Glacier King', 'Night Stint', 'Glacier Launch', 'Endurance Win', 'Twenty-Four Hours', 'Perfect Stint'],
      }),
    ],
  },
  ardent: {
    lesson: 'Featherweight: carry speed through the bends. That is where it wins.',
    sig: { name: 'Featherlight', paint: '#c7e7f0', glow: '#5ef2ff', caliper: '#ff4fa0', leds: '#5ef2ff', rim: '#ff4fa0' },
    home: HOME('esplanade-gp', 'Esplanade Grand Prix'),
    steps: [
      cs('bronze', 'light-hands', 'Light Hands', 15, 'Ardent'),
      S('bronze', 'clear', 'Clear Air', 'Win by 0.5 s on a tight-bend course', { k: 'winBy', s: 0.5 }, 1, { course: 'twisty' }),
      S('silver', 'spyder', 'Spyder', 'Win on a tight-bend course with every shift clean', { k: 'allClean', win: true }, 1, { course: 'twisty' }),
      pod('silver', 'feather-pods', 'Feather Touch', 10, 'twisty', 4),
      ...upper('ardent', {
        short: 'Ardent', home: HOME('esplanade-gp', 'Esplanade Grand Prix'),
        gold: wins('gold', 'apex', 'Apex', 15, 'twisty', VARIED),
        t: ['Clean Apex', 'Esplanade', 'Bend Hunter', 'Esplanade Launch', 'Weightless Win', 'Featherweight Legend', 'Perfect Spyder'],
      }),
    ],
  },
  proto: {
    lesson: 'The narrowest green in the game: a missed shift costs more here than anywhere. Precision first.',
    sig: { name: 'Blade', paint: '#101820', glow: '#ff2a2a', caliper: '#ff2a2a', leds: '#ff3a2a', rim: '#ff2a2a' },
    home: HOME('summit-gala', 'Summit Gala'),
    steps: [
      cs('bronze', 'needle', 'Needle', 16, 'Halcyon'),
      S('bronze', 'perfect-run', 'Perfect Run', 'A race with every shift clean', { k: 'allClean' }, 1),
      S('silver', 'halcyon', 'Halcyon', 'Win with every shift clean', { k: 'allClean', win: true }, 1),
      S('silver', 'vmax', 'Vmax', 'Reach 190 mph in one race', { k: 'topSpeed', mph: 190 }, 190, { course: 'fast' }),
      cs('silver', 'blade-shifts', 'Blade Work', 60, 'Halcyon'),
      ...upper('halcyon', {
        short: 'Halcyon', home: HOME('summit-gala', 'Summit Gala'),
        gold: close('gold', 'photo', 'Photo Finish', 20, VARIED),
        t: ['Razor Clean', 'Summit Gala', 'Cutting Edge', 'Summit Launch', 'Blade Runner', 'Prototype Legend', 'Perfect Blade'],
      }),
    ],
  },
  vireo: {
    lesson: 'Seven short gears and a screaming V10: rhythm shifting, six times a race.',
    sig: { name: 'Redline Ten', paint: '#c8ff1a', glow: '#c8ff1a', caliper: '#16181b', leds: '#d6ff3a', rim: '#16181b' },
    home: HOME('corniche', 'Corniche Hairpins'),
    steps: [
      cs('bronze', 'rhythm-ten', 'Ten Thousand', 24, 'Vireo'),
      S('bronze', 'six-clean', 'Six Clean', '6 clean shifts in one race', { k: 'cleanInRace' }, 6),
      S('silver', 'screamer', 'Screamer', 'Win on a tight-bend course with every shift clean', { k: 'allClean', win: true }, 1, { course: 'twisty' }),
      cs('silver', 'v10-song', 'V10 Song', 80, 'Vireo'),
      ...upper('vireo', {
        short: 'Vireo', home: HOME('corniche', 'Corniche Hairpins'),
        gold: wins('gold', 'direction', 'Change of Direction', 15, 'twisty', VARIED),
        t: ['Seven Clean', 'Hairpin Master', 'Riviera Regular', 'Corniche Launch', 'Redline Rhythm', 'V10 Legend', 'Perfect Ten'],
      }),
    ],
  },
  mako: {
    lesson: 'Twin turbos pull from mid-revs: launch hard, and carry speed into every boost.',
    sig: { name: 'Hammerhead', paint: '#59636e', glow: '#ff5a1f', caliper: '#ff5a1f', leds: '#ff7a2a', rim: '#2a2e33' },
    home: HOME('port-sprint', 'Port Sprint'),
    steps: [
      launches('bronze', 'shove', 'Shove', 2),
      S('bronze', 'spooled', 'Spooled', 'Start a Perfect boost above 120 mph, then win', { k: 'boostAtSpeed', mph: 120 }, 1),
      S('silver', 'twin-turbo', 'Twin Turbo', 'A perfect launch, then the win', { k: 'launchWin' }, 1),
      perfs('silver', 'full-boost', 'Full Boost', 20),
      ...upper('mako', {
        short: 'Mako', home: HOME('port-sprint', 'Port Sprint'),
        gold: pod('gold', 'pack', 'Pack Hunter', 40, 'any', VARIED),
        plat: close('platinum', 'mako-close', 'Shark Bite', 30, CAP),
        t: ['Clean Bite', 'Port King', '', 'Port Launch', 'Feeding Frenzy', 'Apex Predator', 'Perfect Hammerhead'],
      }),
    ],
  },
  meridian: {
    lesson: 'Built for the longest road you can find: keep it flat and let it run.',
    sig: { name: 'Horizon', paint: '#d98c3a', glow: '#ffd08a', caliper: '#2b2b2b', leds: '#ffd08a', rim: '#2b2b2b' },
    home: HOME('boulevard-run', 'Boulevard Run'),
    steps: [
      pod('bronze', 'long-road', 'Long Road', 5, 'fast'),
      S('bronze', 'top-end', 'Top End', 'Reach 205 mph in one race', { k: 'topSpeed', mph: 205 }, 205, { course: 'fast' }),
      S('silver', 'horizon', 'Over the Horizon', 'Win a long-straight course by 0.5 s', { k: 'winBy', s: 0.5 }, 1, { course: 'fast' }),
      cs('silver', 'long-legs', 'Long Legs', 50, 'Meridian'),
      ...upper('meridian', {
        short: 'Meridian', home: HOME('boulevard-run', 'Boulevard Run'),
        gold: perfs('gold', 'slipstream', 'Slipstream', 30),
        plat: pod('platinum', 'meridian-podiums', 'Open Highway', 40, 'fast', CAP),
        t: ['Flat and Clean', 'Boulevard King', '', 'Boulevard Launch', 'Long Tail Win', 'Endless Road', 'Perfect Horizon'],
      }),
    ],
  },
  sovereign: {
    lesson: 'The flagship is calm at any speed: clean, complete races are its signature.',
    sig: { name: 'Crown', paint: '#5a1026', glow: '#ffcf6e', caliper: '#ffcf6e', leds: '#ffe08a', rim: '#ffcf6e' },
    home: HOME('grand-riviera', 'Grand Riviera'),
    steps: [
      cs('bronze', 'composure', 'Composure', 20, 'Sovereign'),
      S('bronze', 'flawless', 'Flawless', 'Every shift clean and 2 Perfect boosts in one race', { k: 'allClean', perfects: 2 }, 1),
      S('silver', 'crown', 'The Crown', 'Win with every shift clean', { k: 'allClean', win: true }, 1),
      pod('silver', 'court', 'The Court', 10, 'any', 4),
      // its Gold already has the clean race with two Perfect boosts in Bronze: Gold asks for a bigger margin instead
      S('gold', 'realm', 'The Realm', 'Podiums at 8 different events (crew runs count)', { k: 'eventsPodium' }, 8),
      margin('gold', 'sov-margin', 'Majesty', 1, 'any'),
      margin('gold', 'sov-home', 'Grand Riviera', 0.5, HOME('grand-riviera', 'Grand Riviera')),
      pod('platinum', 'sov-podiums', 'Royal Tour', 40, 'any', CAP),
      homeLaunch('platinum', 'sov-launch', 'Coronation', HOME('grand-riviera', 'Grand Riviera')),
      flaw('platinum', 'sov-two', 'Royal Flush', 2, true),
      wins('legend', 'sov-wins', 'Sovereign State', 40, 'any', CAP),
      perfect('sov-perfect', 'Perfect Crown'),
    ],
  },
  tempest: {
    lesson: 'Launch control decides it: tap LAUNCH right on GO, then make two clean shifts.',
    sig: { name: 'Storm Cell', paint: '#e6eef5', glow: '#4fd8ff', caliper: '#4fd8ff', leds: '#9ff0ff', rim: '#4fd8ff' },
    home: HOME('launch-final', 'Launch Control'),
    steps: [
      S('bronze', 'armed', 'Armed', 'Engage launch control 2 times', { k: 'launchControl' }, 2),
      S('bronze', 'lightning', 'Lightning', 'Launch control, then the win', { k: 'launchWin', lc: true }, 1),
      S('silver', 'storm', 'The Storm', 'Launch control, every shift clean, and the win', { k: 'launchWin', lc: true, clean: true }, 1),
      perfs('silver', 'regen', 'Regen', 15),
      ...upper('tempest', {
        short: 'Tempest', home: HOME('launch-final', 'Launch Control'), lc: true,
        gold: S('gold', 'two-shifts', 'Storm Season', 'Engage launch control 20 times', { k: 'launchControl' }, 20),
        t: ['Silent Running', 'Final Launch', 'Weather Front', 'Lightning Rod', 'Storm Front', 'Eye of the Storm', 'Perfect Storm'],
      }),
    ],
  },
  kestrelr: {
    lesson: 'Grip and launch over top speed: win the hairpins and the stock-class races.',
    sig: { name: 'Redline R', paint: '#ff5a00', glow: '#ff5a00', caliper: '#1d1d1d', leds: '#ff7a2a', rim: '#1d1d1d' },
    steps: [
      launches('bronze', 'bite', 'Bite', 2),
      S('bronze', 'stock', 'Stock Hero', 'Win a stock-class race', { k: 'win' }, 1, { course: 'stock' }),
      S('silver', 'r-spec', 'R-Spec', 'A perfect launch, then the win on a tight-bend course', { k: 'launchWin' }, 1, { course: 'twisty' }),
      cs('silver', 'r-shifts', 'R Rhythm', 50, 'Kestrel R'),
      ...upper('r', {
        short: 'Kestrel R', home: 'stock',
        gold: wins('gold', 'hairpins', 'Hairpins', 15, 'twisty', VARIED),
        t: ['R Clean', 'Stock Master', 'Homologated', 'Stock Launch', 'R Flawless', 'Race-Bred', 'Perfect R'],
      }),
    ],
  },
  wisp: {
    lesson: 'Almost nothing slows it in a bend: pick the tight courses and stay off long straights.',
    sig: { name: 'Firefly', paint: '#ffe14d', glow: '#9dff5a', caliper: '#3d3d3d', leds: '#b8ff7a', rim: '#3d3d3d' },
    home: HOME('featherweight-esses', 'Featherweight Esses'),
    steps: [
      pod('bronze', 'flit', 'Flit', 5, 'twisty'),
      S('bronze', 'bubble', 'Bubble', 'Win on a tight-bend course with every shift clean', { k: 'allClean', win: true }, 1, { course: 'twisty' }),
      S('silver', 'gone', 'Gone', 'Win by 0.5 s on a tight-bend course', { k: 'winBy', s: 0.5 }, 1, { course: 'twisty' }),
      pod('silver', 'glow-worm', 'Glow-worm', 10, 'twisty', 4),
      ...upper('wisp', {
        short: 'Wisp', home: HOME('featherweight-esses', 'Featherweight Esses'),
        gold: cs('gold', 'weightless', 'Weightless', 175, 'Wisp'),
        t: ['Clean Flight', 'Esses Ace', 'Swarm', 'Esses Launch', 'Firefly Flawless', 'Will-o’-the-Wisp', 'Perfect Firefly'],
      }),
    ],
  },
  monsoon: {
    lesson: 'Turbo shove from mid-revs: shift early in the green and boost on the long straight.',
    sig: { name: 'Typhoon', paint: '#2c6e8f', glow: '#38e6ff', caliper: '#ff8a1f', leds: '#6aefff', rim: '#ff8a1f' },
    home: HOME('bridge-boost', 'Bridge Boost Run'),
    steps: [
      perfs('bronze', 'boost-pressure', 'Boost Pressure', 3),
      S('bronze', 'carry', 'Carry It In', 'Start a Perfect boost above 110 mph, then win', { k: 'boostAtSpeed', mph: 110 }, 1),
      S('silver', 'typhoon', 'Typhoon', 'Reach 175 mph in one race', { k: 'topSpeed', mph: 175 }, 175, { course: 'fast' }),
      perfs('silver', 'storm-surge', 'Storm Surge', 20),
      ...upper('monsoon', {
        short: 'Monsoon', home: HOME('bridge-boost', 'Bridge Boost Run'),
        gold: pod('gold', 'straights', 'Straight Line', 32, 'fast', VARIED),
        t: ['Clean Spool', 'Bridge Boss', 'Trade Winds', 'Bridge Launch', 'Eye Wall', 'Super Typhoon', 'Perfect Typhoon'],
      }),
    ],
  },
  scamp: {
    lesson: 'Short gears and a buzzing four: shift quick and clean, again and again.',
    sig: { name: 'Mudlark', paint: '#2e8b57', glow: '#ffd23f', caliper: '#ffd23f', leds: '#ffe06a', rim: '#f4f4f0' },
    home: HOME('cliffside-flick', 'Cliffside Flick'),
    steps: [
      cs('bronze', 'buzz', 'Buzz', 12, 'Scamp'),
      S('bronze', 'clean-sweep', 'Clean Sweep', '3 clean shifts in one sprint', { k: 'cleanInRace' }, 3, { course: 'sprint' }),
      S('silver', 'mudlark', 'Mudlark', 'Win with every shift clean', { k: 'allClean', win: true }, 1),
      pod('silver', 'mud-pods', 'Mud Pack', 10, 'any', 4),
      ...upper('scamp', {
        short: 'Scamp', home: HOME('cliffside-flick', 'Cliffside Flick'),
        gold: pod('gold', 'dart', 'Dart', 32, 'sprint', VARIED),
        t: ['Clean Buzz', 'Flick King', 'Stage Regular', 'Flick Launch', 'Rally Flawless', 'Pocket Rocket', 'Perfect Mudlark'],
      }),
    ],
  },
  vandal: {
    lesson: 'All torque: nail the launch and it is gone. The first shift is the race.',
    sig: { name: 'Smokeshow', paint: '#a3170f', glow: '#ff4a1a', caliper: '#141414', leds: '#ff6a3a', rim: '#d4a843' },
    home: HOME('smoke-show', 'Smoke Show'),
    steps: [
      launches('bronze', 'burnout', 'Burnout', 2),
      S('bronze', 'smoke', 'Smoke Show', 'A perfect launch, then the win', { k: 'launchWin' }, 1),
      S('silver', 'vandalised', 'Vandalised', 'Win by 0.5 s', { k: 'winBy', s: 0.5 }, 1),
      launches('silver', 'rubber', 'Rubber', 8),
      ...upper('vandal', {
        short: 'Vandal', home: HOME('smoke-show', 'Smoke Show'),
        gold: pod('gold', 'street', 'Street Boss', 32, 'sprint', VARIED),
        t: ['Clean Burn', 'Smoke Signal', 'Block Party', 'Smoke Launch', 'Burnout Flawless', 'Street Legend', 'Perfect Smokeshow'],
      }),
    ],
  },
  stiletto: {
    lesson: 'Five tall, close gears: the race is won by clean shifts at high speed.',
    sig: { name: 'Needle', paint: '#b8c4cf', glow: '#7c5cff', caliper: '#7c5cff', leds: '#9b7bff', rim: '#7c5cff' },
    home: HOME('long-tail-run', 'Long Tail Run'),
    steps: [
      cs('bronze', 'precision', 'Precision', 12, 'Stiletto'),
      S('bronze', 'high-wire', 'High Wire', '2 clean shifts into 4th and 5th above 150 mph in one race', { k: 'highShifts', gear: 4, mph: 150 }, 2, { course: 'fast' }),
      S('silver', 'point', 'The Point', 'Win with every shift clean', { k: 'allClean', win: true }, 1),
      cs('silver', 'needlework', 'Needlework', 50, 'Stiletto'),
      ...upper('stiletto', {
        short: 'Stiletto', home: HOME('long-tail-run', 'Long Tail Run'),
        gold: pod('gold', 'long-tail', 'Long Tail', 32, 'fast', VARIED),
        t: ['Clean Needle', 'Long Tail King', 'Thread the Needle', 'Long Tail Launch', 'Stiletto Flawless', 'Sharpest Point', 'Perfect Needle'],
      }),
    ],
  },
  // ---- 1.23 Supercar Six: each path's home is the car's own unlock race (data/moreRaces.ts), raced again in the car
  spectre: {
    lesson: 'Twin turbos with real lag: keep it in the boost. Shift on the green and it surges; shift short and it falls flat.',
    sig: { name: 'Miami Nights', paint: '#ff3d7a', glow: '#35e0ff', caliper: '#f4f4f6', leds: '#ff6aa0', rim: '#e8e8ec' },
    home: HOME('sx-spectre', 'Wedge Night'),
    steps: [
      cs('bronze', 'spool', 'Spool Up', 12, 'Spectre'),
      S('bronze', 'full-boost', 'Full Boost', 'Reach 190 mph in one race', { k: 'topSpeed', mph: 190 }, 190, { course: 'fast' }),
      S('silver', 'wedge-life', 'Wedge Life', 'Win with every shift clean', { k: 'allClean', win: true }, 1),
      perfs('silver', 'surge', 'Surge', 20),
      ...upper('spectre', {
        short: 'Spectre', home: HOME('sx-spectre', 'Wedge Night'),
        gold: pod('gold', 'poster-car', 'Poster Car', 32, 'fast', VARIED),
        t: ['Clean Boost', 'Wedge Night King', 'Bedroom Wall', 'Wedge Launch', 'Spectre Flawless', 'Turbo Era', 'Perfect 88'],
      }),
    ],
  },
  raijin: {
    lesson: 'All-wheel drive and a hybrid kick: nail the launch, then let the motors pull you out of every slow corner.',
    sig: { name: 'Thunder God', paint: '#1b1d24', glow: '#ff2a3a', caliper: '#ff2a3a', leds: '#ffd23f', rim: '#d8dde4' },
    home: HOME('sx-raijin', 'Lightning Run'),
    steps: [
      launches('bronze', 'strike', 'Strike', 2),
      S('bronze', 'bolt', 'Bolt from the Blue', 'A perfect launch, then the win', { k: 'launchWin' }, 1),
      S('silver', 'raiden', 'Raiden', 'Win by 0.5 s on a long-launch course', { k: 'winBy', s: 0.5 }, 1, { course: 'launch' }),
      launches('silver', 'storm-cell', 'Storm Cell', 8),
      ...upper('raijin', {
        short: 'Raijin', home: HOME('sx-raijin', 'Lightning Run'),
        gold: pod('gold', 'four-wheels', 'Four Wheels', 32, 'launch', VARIED),
        t: ['Clean Strike', 'Lightning King', 'Storm Front', 'Lightning Launch', 'Raijin Flawless', 'God of Thunder', 'Perfect Raijin'],
      }),
    ],
  },
  corsair: {
    lesson: 'A screaming V12 that lives at the limiter: hold every gear to the green and never short-shift it.',
    sig: { name: 'Verde Furioso', paint: '#c8ff1a', glow: '#9dff3a', caliper: '#111214', leds: '#d8ff6a', rim: '#111214' },
    home: HOME('sx-corsair', 'Scissor Doors'),
    steps: [
      cs('bronze', 'shriek', 'Shriek', 14, 'Corsair'),
      S('bronze', 'seven-up', 'Seven Up', '6 clean shifts in one race', { k: 'cleanInRace' }, 6),
      S('silver', 'scissor', 'Scissor Doors', '2 clean shifts into 5th and 6th above 160 mph in one race', { k: 'highShifts', gear: 5, mph: 160 }, 2, { course: 'fast' }),
      cs('silver', 'twelve', 'Twelve Cylinders', 60, 'Corsair'),
      ...upper('corsair', {
        short: 'Corsair', home: HOME('sx-corsair', 'Scissor Doors'),
        gold: pod('gold', 'sweepers', 'Sweepers', 32, 'fast', VARIED),
        t: ['Clean Shriek', 'Scissor King', 'Drama Queen', 'Scissor Launch', 'Corsair Flawless', 'Full Opera', 'Perfect SV12'],
      }),
    ],
  },
  zephyr: {
    lesson: 'Two motor speeds and torque from zero: one shift a race, so make it count, and save your boosts for the exits.',
    sig: { name: 'Glacier', paint: '#bff4ff', glow: '#16c8e0', caliper: '#16c8e0', leds: '#7af0ff', rim: '#f6fbff' },
    home: HOME('sx-zephyr', 'Silent Running'),
    steps: [
      perfs('bronze', 'charge', 'Charge', 3),
      S('bronze', 'one-shift', 'One Shift', 'Win with every shift clean', { k: 'allClean', win: true }, 1),
      S('silver', 'silent', 'Silent Running', '2 Perfect boosts in one race, and the win', { k: 'perfectsInRace', win: true }, 2),
      perfs('silver', 'kilowatts', 'Kilowatts', 20),
      ...upper('zephyr', {
        short: 'Zephyr', home: HOME('sx-zephyr', 'Silent Running'),
        gold: pod('gold', 'current', 'Current', 32, 'twisty', VARIED),
        t: ['Clean Current', 'Silent King', 'Full Charge', 'Silent Launch', 'Zephyr Flawless', 'Zero Emission', 'Perfect E-One'],
      }),
    ],
  },
  nocturne: {
    lesson: 'Sixteen cylinders and four turbos: it is heavy, so be patient in the bends and let it run on the long straights.',
    sig: { name: 'Black Gold', paint: '#0b0b0e', glow: '#e8c877', caliper: '#c9a24a', leds: '#ffe2a0', rim: '#c9a24a' },
    home: HOME('sx-nocturne', 'Midnight Grand Tour'),
    steps: [
      cs('bronze', 'grand-tour', 'Grand Tour', 12, 'Nocturne'),
      S('bronze', 'vmax', 'V-Max', 'Reach 210 mph in one race', { k: 'topSpeed', mph: 210 }, 210, { course: 'fast' }),
      S('silver', 'midnight', 'Midnight', 'Start a Perfect boost above 160 mph, then win', { k: 'boostAtSpeed', mph: 160 }, 1),
      pod('silver', 'autobahn', 'Autobahn', 10, 'fast', 4),
      ...upper('nocturne', {
        short: 'Nocturne', home: HOME('sx-nocturne', 'Midnight Grand Tour'),
        gold: pod('gold', 'long-road', 'Long Road', 32, 'fast', VARIED),
        t: ['Clean Midnight', 'Grand Tourer', 'After Dark', 'Midnight Launch', 'Nocturne Flawless', 'Top Speed King', 'Perfect Nocturne'],
      }),
    ],
  },
  vortex: {
    lesson: 'More grip than anything on the road: brake late, carry the speed through every bend and shift fast on the short gears.',
    sig: { name: 'Downforce', paint: '#1a1b1e', glow: '#ff6a13', caliper: '#ff6a13', leds: '#ffa04a', rim: '#ff6a13' },
    home: HOME('sx-vortex', 'Vortex Trophy'),
    steps: [
      cs('bronze', 'dog-box', 'Dog Box', 14, 'Vortex'),
      pod('bronze', 'apex', 'Apex', 5, 'twisty'),
      S('silver', 'downforce', 'Downforce', 'Win by 0.5 s on a tight-bend course', { k: 'winBy', s: 0.5 }, 1, { course: 'twisty' }),
      pod('silver', 'pit-lane', 'Pit Lane', 10, 'twisty', 4),
      ...upper('vortex', {
        short: 'Vortex', home: HOME('sx-vortex', 'Vortex Trophy'),
        gold: wins('gold', 'track-day', 'Track Day', 15, 'twisty', VARIED),
        t: ['Clean Lap', 'Trophy Winner', 'Lap Record', 'Trophy Launch', 'Vortex Flawless', 'Slipstream', 'Perfect RS'],
      }),
    ],
  },
  // ---- 1.29 Apex: each path's home is the car's own Apex unlock race (data/apex.ts), raced again in the car
  zenith: {
    lesson: 'Six gears with a towering sixth and the least drag in the game: be patient off the line, shift clean, and let it run on the long road.',
    sig: { name: 'Salt Flat', paint: '#f2f4f6', glow: '#2349ff', caliper: '#2349ff', leds: '#8ab0ff', rim: '#dfe3e7' },
    home: HOME('ax-zenith', 'Crest Line'),
    steps: [
      cs('bronze', 'long-gears', 'Long Gears', 12, 'Zenith'),
      S('bronze', 'record-run', 'Record Run', 'Reach 230 mph in one race', { k: 'topSpeed', mph: 230 }, 230, { course: 'fast' }),
      S('silver', 'flying-mile', 'Flying Mile', '2 clean shifts into 5th and 6th above 170 mph in one race', { k: 'highShifts', gear: 5, mph: 170 }, 2, { course: 'fast' }),
      pod('silver', 'salt', 'Salt', 10, 'fast', 4),
      ...upper('zenith', {
        short: 'Zenith', home: HOME('ax-zenith', 'Crest Line'),
        gold: pod('gold', 'long-road', 'Endless Road', 32, 'fast', VARIED),
        t: ['Clean Record', 'Crest King', 'Land Speed', 'Crest Launch', 'Zenith Flawless', 'Vmax', 'Perfect LS-1'],
      }),
    ],
  },
  obsidian: {
    lesson: 'The afterburner is the car: a Perfect boost hits harder than on anything else. Miss one and it is just quick.',
    sig: { name: 'Radar Black', paint: '#0c0d10', glow: '#ff4d2e', caliper: '#ff4d2e', leds: '#ff7a4a', rim: '#33363c' },
    home: HOME('ax-obsidian', 'Black Glass'),
    steps: [
      perfs('bronze', 'ignite', 'Ignite', 4),
      S('bronze', 'reheat', 'Reheat', '2 Perfect boosts in one race, and the win', { k: 'perfectsInRace', win: true }, 2),
      S('silver', 'supercruise', 'Supercruise', 'Start a Perfect boost above 170 mph, then win', { k: 'boostAtSpeed', mph: 170 }, 1),
      perfs('silver', 'sorties', 'Sorties', 24),
      ...upper('obsidian', {
        short: 'Obsidian', home: HOME('ax-obsidian', 'Black Glass'),
        gold: pod('gold', 'low-observable', 'Low Observable', 32, 'any', VARIED),
        t: ['Clean Burn', 'Black Glass Ace', 'Afterburner', 'Black Glass Launch', 'Obsidian Flawless', 'Stealth', 'Perfect F-7'],
      }),
    ],
  },
  aurora: {
    lesson: 'Fuel-cell smooth: four forgiving speeds and full torque. Carry speed through the sweepers and keep every shift in the green.',
    sig: { name: 'Northern Lights', paint: '#dff7ee', glow: '#3fe0b0', caliper: '#a070ff', leds: '#7affd8', rim: '#f6f7f3' },
    home: HOME('ax-aurora', 'Northern Lights'),
    steps: [
      cs('bronze', 'flow', 'Flow', 10, 'Aurora'),
      S('bronze', 'sweepers', 'Sweepers', 'Win with every shift clean', { k: 'allClean', win: true }, 1),
      S('silver', 'polar', 'Polar Night', 'Win by 0.5 s on a fast course', { k: 'winBy', s: 0.5 }, 1, { course: 'fast' }),
      pod('silver', 'grand-tour', 'Grand Tour', 10, 'long', 4),
      ...upper('aurora', {
        short: 'Aurora', home: HOME('ax-aurora', 'Northern Lights'),
        gold: pod('gold', 'zero-emission', 'Only Water', 32, 'fast', VARIED),
        t: ['Clean Current', 'Lights King', 'Ice Road', 'Lights Launch', 'Aurora Flawless', 'Solar Wind', 'Perfect H2'],
      }),
    ],
  },
  tachyon: {
    lesson: 'Active aero: brake late into the mid-speed bends, trust the grip, and shift fast on seven short gears out of them.',
    sig: { name: 'Lattice', paint: '#16171a', glow: '#ffd21a', caliper: '#ffd21a', leds: '#ffe56a', rim: '#ffd21a' },
    home: HOME('ax-tachyon', 'Countdown'),
    steps: [
      cs('bronze', 'flaps-up', 'Flaps Up', 14, 'Tachyon'),
      pod('bronze', 'gantry', 'Gantry', 5, 'twisty'),
      S('silver', 'downforce-on', 'Flaps Down', 'Win by 0.5 s on a tight-bend course', { k: 'winBy', s: 0.5 }, 1, { course: 'twisty' }),
      S('silver', 'seven-clean', 'Seven Clean', '6 clean shifts in one race', { k: 'cleanInRace' }, 6),
      ...upper('tachyon', {
        short: 'Tachyon', home: HOME('ax-tachyon', 'Countdown'),
        gold: wins('gold', 'faster-than-light', 'Faster Than Light', 15, 'any', VARIED),
        t: ['Clean Lattice', 'Countdown King', 'Liftoff', 'Countdown Launch', 'Tachyon Flawless', 'Superluminal', 'Perfect AX-1'],
      }),
    ],
  },
  helion: {
    lesson: 'Sixteen cylinders and torque everywhere: launch it clean, then let the roll-on win. Be patient in the tight stuff.',
    sig: { name: 'Art Deco', paint: '#0e1830', glow: '#e9c98a', caliper: '#e9c98a', leds: '#ffe2a0', rim: '#e9e4d6' },
    home: HOME('ax-helion', 'Ignition'),
    steps: [
      launches('bronze', 'ignition', 'Ignition', 2),
      S('bronze', 'liftoff', 'Liftoff', 'A perfect launch, then the win', { k: 'launchWin' }, 1),
      S('silver', 'roll-on', 'Roll-On', 'Win by 0.5 s on a long-launch course', { k: 'winBy', s: 0.5 }, 1, { course: 'launch' }),
      launches('silver', 'sixteen', 'Sixteen', 8),
      ...upper('helion', {
        short: 'Helion', home: HOME('ax-helion', 'Ignition'),
        gold: pod('gold', 'grand-salon', 'Grand Salon', 32, 'launch', VARIED),
        t: ['Clean Ignition', 'Ignition King', 'Streamline', 'Ignition Launch', 'Helion Flawless', 'Golden Age', 'Perfect Sixteen'],
      }),
    ],
  },
};

/** The 1.17 last step of each path (its Signature look): a save that finished it is ranked to Silver on load and keeps
 *  the signature paint (core/mastery.ts cleanMastery). */
export const LEGACY_FINAL: Partial<Record<CarId, string>> = {
  junker: 'tape-holds', beater: 'rojo-tour', hothatch: 'gti-spirit', muscle: 'v8-clean', tourer: 'carried', tuner: 'city-clean',
  super: 'full-surge', rally: 'flat-out', gt: 'distance', ardent: 'spyder', proto: 'halcyon', vireo: 'screamer', mako: 'twin-turbo',
  meridian: 'horizon', sovereign: 'crown', tempest: 'storm', kestrelr: 'r-spec', wisp: 'gone', monsoon: 'typhoon', scamp: 'mudlark',
  vandal: 'vandalised', stiletto: 'point',
};

/** This car's path (every enabled car has one; tests check it). */
export const masteryPath = (car: CarId): MasteryPath | undefined => MASTERY[car];
/** The steps of one rank. */
export const tierSteps = (p: MasteryPath, t: Tier) => p.steps.filter((st) => st.tier === t);
export { TIERS };
