// Rev Up — 1.17 Car Mastery: every car's permanent mastery path. Each path teaches one thing about how that car wants
// to be driven (the lesson, shown with step 1), mixes cumulative progress (counts that every race adds to, so a close
// loss still moves something) with skill challenges (one live race), and ends in the car's Signature look: a paint and
// kit pieces that belong to that car only (drawn through the 1.15 kit slots, src/data/kit.ts SIGNATURE_KIT).
// The last step opens once the others are done, so a signature takes several sessions of varied racing.
// Rules live in src/core/mastery.ts. Data only: no runtime imports (src/data/kit.ts builds the signature kit from it).
import type { CarId } from './tables';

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
  | { k: 'win' }; // a win (on the step's course)

/** A loss by less than this to the winner is a close finish (and still counts toward 'close'). */
export const CLOSE_S = 0.3;

export interface MasteryReward {
  /** Cash: a share of this car's home win purse (core/mastery.ts rewardCash), times this. */
  cash?: number;
  scrap?: number;
  crates?: number;
  /** Signature kit pieces this step gives (fitted at once if the slot is empty). */
  kit?: ('underglow' | 'caliper' | 'leds')[];
  /** The signature paint (with it the Signature look is complete). */
  paint?: boolean;
}

export interface MasteryStep {
  id: string;
  title: string;
  text: string;
  metric: Metric;
  target: number;
  course?: Course;
  /** At most this many races at one event count (so a long count takes varied racing, not one event on repeat). */
  perEvent?: number;
  reward: MasteryReward;
}

export interface Signature {
  /** The look's name ("Mudlark"). */
  name: string;
  paint: string;
  /** Underglow, calliper and (supercars) LED colours. */
  glow: string;
  caliper: string;
  leds?: string;
}

export interface MasteryPath {
  /** How this car wants to be driven (one line, shown with step 1). */
  lesson: string;
  steps: MasteryStep[];
  sig: Signature;
}

const S = (id: string, title: string, text: string, metric: Metric, target: number, reward: MasteryReward, course?: Course, perEvent?: number): MasteryStep =>
  ({ id, title, text, metric, target, reward, ...(course ? { course } : {}), ...(perEvent ? { perEvent } : {}) });
/** The long count of a path: podiums (Quick Races count) on a kind of course, at most 5 at any one event. */
const VARIED = 8; // 1.17 lead: signature paced over several sessions (long counts ×1.6, per-event cap 5 → 8)

// Reward patterns: a goodie first, a signature piece in the middle, the signature paint (and the rest) last.
const G1: MasteryReward = { cash: 1, crates: 1 };
const PIECE: MasteryReward = { kit: ['underglow'] };
const G2: MasteryReward = { scrap: 20, cash: 1 };
const FINAL: MasteryReward = { paint: true, kit: ['caliper'] };
const FINAL_SUPER: MasteryReward = { paint: true, kit: ['caliper', 'leds'] };

export const MASTERY: Partial<Record<CarId, MasteryPath>> = {
  junker: {
    lesson: 'A tired four-speed: wait for the green every time. A rushed shift bogs it down.',
    sig: { name: 'Patchwork', paint: '#8a8f63', glow: '#ffa62b', caliper: '#d8cfae' },
    steps: [
      S('patience', 'Patience', 'Make 8 clean shifts in the Tapeback', { k: 'cleanShifts' }, 8, G1),
      S('no-bog', 'No Bog', 'A race with every shift clean', { k: 'allClean' }, 1, PIECE),
      S('hanging-on', 'Old Faithful', 'Podium 32 times (Quick Races count)', { k: 'podiums' }, 32, { scrap: 10, cash: 1 }, undefined, VARIED),
      S('tape-holds', 'The Tape Holds', 'Win a race with every shift clean', { k: 'allClean', win: true }, 1, FINAL),
    ],
  },
  beater: {
    lesson: 'Honest and forgiving: build a rhythm. Shift in the green, hit the boost zone, repeat.',
    sig: { name: 'Rojo Sol', paint: '#d2462e', glow: '#ff6a3d', caliper: '#f2c21b' },
    steps: [
      S('rhythm', 'Rhythm', 'Make 12 clean shifts in the Corsa', { k: 'cleanShifts' }, 12, G1),
      S('tidy', 'Tidy Driver', 'Podium with every shift clean and a Perfect boost', { k: 'allClean', podium: true, perfects: 1 }, 1, PIECE),
      S('on-the-mark', 'Corsa Miles', 'Make 140 clean shifts in the Corsa', { k: 'cleanShifts' }, 140, G2),
      S('rojo-tour', 'Rojo Tour', 'Podiums at 4 different events (Quick Races count)', { k: 'eventsPodium' }, 4, FINAL),
    ],
  },
  hothatch: {
    lesson: 'Short gears come fast: keep your thumb ready and shift as soon as the green lights.',
    sig: { name: 'Pinstripe', paint: '#eef0f2', glow: '#ff2d55', caliper: '#ff2d55' },
    steps: [
      S('quick-hands', 'Quick Hands', 'Make 12 clean shifts in the Vexa', { k: 'cleanShifts' }, 12, G1),
      S('four-up', 'Four Up', 'All 4 shifts clean in one sprint', { k: 'cleanInRace' }, 4, PIECE, 'sprint'),
      S('hot-corners', 'Hot Corners', 'Podium 32 times on tight-bend courses (Quick Races count)', { k: 'podiums' }, 32, G2, 'twisty', VARIED),
      S('gti-spirit', 'GTi Spirit', 'Win on a tight-bend course with every shift clean', { k: 'allClean', win: true }, 1, FINAL, 'twisty'),
    ],
  },
  muscle: {
    lesson: 'Only three shifts a race and each one counts double. Never rush the green.',
    sig: { name: 'Thunder Bay', paint: '#1f3b73', glow: '#ff9a1f', caliper: '#f2c21b' },
    steps: [
      S('three-count', 'Each One Counts', 'Make 9 clean shifts in the Ironhorse', { k: 'cleanShifts' }, 9, G1),
      S('hole-shot', 'Hole Shot', 'A perfect launch: clean first shift, first out of the launch', { k: 'perfectLaunches' }, 1, PIECE),
      S('open-road', 'Open Road', 'Podium 24 times on long-straight courses (Quick Races count)', { k: 'podiums' }, 24, G2, 'fast', VARIED),
      S('v8-clean', 'Clean V8', 'Win with every shift clean', { k: 'allClean', win: true }, 1, FINAL),
    ],
  },
  tourer: {
    lesson: 'Heavy off the line, unstoppable at speed: save your boost for the long straight.',
    sig: { name: 'Riviera Cream', paint: '#e8dcc0', glow: '#7fd6ff', caliper: '#c49a5a' },
    steps: [
      S('grand-boost', 'Grand Boost', 'Land 4 Perfect boosts', { k: 'perfects' }, 4, G1),
      S('cruising', 'Cruising Speed', 'Reach 130 mph in one race', { k: 'topSpeed', mph: 130 }, 130, PIECE, 'fast'),
      S('coast-run', 'Coast Run', 'Podium 32 times on long-straight courses (Quick Races count)', { k: 'podiums' }, 32, G2, 'fast', VARIED),
      S('carried', 'Carried Speed', 'Start a Perfect boost above 100 mph, then win', { k: 'boostAtSpeed', mph: 100 }, 1, FINAL, 'fast'),
    ],
  },
  tuner: {
    lesson: 'A screaming four with a narrow green: shift high in the band and attack the corners.',
    sig: { name: 'Night Kestrel', paint: '#ffd400', glow: '#2fffd0', caliper: '#00b3ff' },
    steps: [
      S('high-band', 'High Band', 'Make 12 clean shifts in the Kestrel', { k: 'cleanShifts' }, 12, G1),
      S('jump', 'The Jump', 'A perfect launch', { k: 'perfectLaunches' }, 1, PIECE),
      S('street-wins', 'Street Wins', 'Win 15 races on tight-bend courses', { k: 'wins' }, 15, G2, 'twisty', VARIED),
      S('city-clean', 'City Clean', 'Win a sprint with every shift clean', { k: 'allClean', win: true }, 1, FINAL, 'sprint'),
    ],
  },
  super: {
    lesson: 'Its Surge makes a Perfect boost 1.7×: every boost zone is a chance, so never waste a charge.',
    sig: { name: 'Surge', paint: '#4b2bd6', glow: '#b26bff', caliper: '#e0d4ff', leds: '#c48bff' },
    steps: [
      S('surge', 'Surge', 'Land 4 Perfect boosts', { k: 'perfects' }, 4, G1),
      S('double-surge', 'Double Surge', '2 Perfect boosts in one race', { k: 'perfectsInRace' }, 2, PIECE),
      S('highway', 'Highway Star', 'Podium 32 times on long-straight courses (Quick Races count)', { k: 'podiums' }, 32, G2, 'fast', VARIED),
      S('light-speed', 'Light Speed', 'Reach 170 mph in one race', { k: 'topSpeed', mph: 170 }, 170, { scrap: 30, crates: 1 }, 'fast'),
      S('full-surge', 'Full Surge', 'Win with 2 Perfect boosts in the race', { k: 'perfectsInRace', win: true }, 2, FINAL_SUPER),
    ],
  },
  rally: {
    lesson: 'All-wheel drive grips where others slide: win the launch, then the loose bends.',
    sig: { name: 'Dust Devil', paint: '#e07b1f', glow: '#ffcf3a', caliper: '#f4f4f0' },
    steps: [
      S('traction', 'Traction', '2 perfect launches', { k: 'perfectLaunches' }, 2, G1),
      S('gravel', 'Gravel King', 'Win on a tight-bend course', { k: 'win' }, 1, PIECE, 'twisty'),
      S('stages', 'Stage Hunter', 'Podium 32 times on tight-bend courses (Quick Races count)', { k: 'podiums' }, 32, G2, 'twisty', VARIED),
      S('flat-out', 'Flat Out', 'A perfect launch, then the win', { k: 'launchWin' }, 1, FINAL),
    ],
  },
  gt: {
    lesson: 'Aero grip loves speed: carry it through the fast sweepers and shift cleanly at the top.',
    sig: { name: 'Endurance', paint: '#0f6e5a', glow: '#7dffb5', caliper: '#ffd24a' },
    steps: [
      S('stint', 'First Stint', 'Make 15 clean shifts in the Strata', { k: 'cleanShifts' }, 15, G1),
      S('downforce', 'Downforce', 'Reach 160 mph in one race', { k: 'topSpeed', mph: 160 }, 160, PIECE, 'fast'),
      S('sweepers', 'Sweepers', 'Podium 32 times on long-straight courses (Quick Races count)', { k: 'podiums' }, 32, G2, 'fast', VARIED),
      S('distance', 'Full Distance', 'Win a course over 1 km with every shift clean', { k: 'allClean', win: true }, 1, FINAL, 'long'),
    ],
  },
  ardent: {
    lesson: 'Featherweight: carry speed through the bends. That is where it wins.',
    sig: { name: 'Featherlight', paint: '#c7e7f0', glow: '#5ef2ff', caliper: '#ff4fa0', leds: '#5ef2ff' },
    steps: [
      S('light-hands', 'Light Hands', 'Make 15 clean shifts in the Ardent', { k: 'cleanShifts' }, 15, G1),
      S('clear', 'Clear Air', 'Win by 0.5 s on a tight-bend course', { k: 'winBy', s: 0.5 }, 1, PIECE, 'twisty'),
      S('apex', 'Apex', 'Win 15 races on tight-bend courses', { k: 'wins' }, 15, G2, 'twisty', VARIED),
      S('spyder', 'Spyder', 'Win on a tight-bend course with every shift clean', { k: 'allClean', win: true }, 1, FINAL_SUPER, 'twisty'),
    ],
  },
  proto: {
    lesson: 'The narrowest green in the game: a missed shift costs more here than anywhere. Precision first.',
    sig: { name: 'Blade', paint: '#101820', glow: '#ff2a2a', caliper: '#ff2a2a', leds: '#ff3a2a' },
    steps: [
      S('needle', 'Needle', 'Make 16 clean shifts in the Halcyon', { k: 'cleanShifts' }, 16, G1),
      S('perfect-run', 'Perfect Run', 'A race with every shift clean', { k: 'allClean' }, 1, PIECE),
      S('photo', 'Photo Finish', '20 close finishes: a win, or a loss by under 0.3 s', { k: 'close' }, 20, G2, undefined, VARIED),
      S('vmax', 'Vmax', 'Reach 190 mph in one race', { k: 'topSpeed', mph: 190 }, 190, { scrap: 30, crates: 1 }, 'fast'),
      S('halcyon', 'Halcyon', 'Win with every shift clean', { k: 'allClean', win: true }, 1, FINAL_SUPER),
    ],
  },
  vireo: {
    lesson: 'Seven short gears and a screaming V10: rhythm shifting, six times a race.',
    sig: { name: 'Redline Ten', paint: '#c8ff1a', glow: '#c8ff1a', caliper: '#16181b', leds: '#d6ff3a' },
    steps: [
      S('rhythm-ten', 'Ten Thousand', 'Make 24 clean shifts in the Vireo', { k: 'cleanShifts' }, 24, G1),
      S('six-clean', 'Six Clean', '6 clean shifts in one race', { k: 'cleanInRace' }, 6, PIECE),
      S('direction', 'Change of Direction', 'Win 15 races on tight-bend courses', { k: 'wins' }, 15, G2, 'twisty', VARIED),
      S('screamer', 'Screamer', 'Win on a tight-bend course with every shift clean', { k: 'allClean', win: true }, 1, FINAL_SUPER, 'twisty'),
    ],
  },
  mako: {
    lesson: 'Twin turbos pull from mid-revs: launch hard, and carry speed into every boost.',
    sig: { name: 'Hammerhead', paint: '#59636e', glow: '#ff5a1f', caliper: '#ff5a1f', leds: '#ff7a2a' },
    steps: [
      S('shove', 'Shove', '2 perfect launches', { k: 'perfectLaunches' }, 2, G1),
      S('spooled', 'Spooled', 'Start a Perfect boost above 120 mph, then win', { k: 'boostAtSpeed', mph: 120 }, 1, PIECE),
      S('pack', 'Pack Hunter', 'Podium 40 times (Quick Races count)', { k: 'podiums' }, 40, G2, undefined, VARIED),
      S('twin-turbo', 'Twin Turbo', 'A perfect launch, then the win', { k: 'launchWin' }, 1, FINAL_SUPER),
    ],
  },
  meridian: {
    lesson: 'Built for the longest road you can find: keep it flat and let it run.',
    sig: { name: 'Horizon', paint: '#d98c3a', glow: '#ffd08a', caliper: '#2b2b2b', leds: '#ffd08a' },
    steps: [
      S('long-road', 'Long Road', 'Podium 5 times on long-straight courses (Quick Races count)', { k: 'podiums' }, 5, G1, 'fast'),
      S('top-end', 'Top End', 'Reach 205 mph in one race', { k: 'topSpeed', mph: 205 }, 205, PIECE, 'fast'),
      S('slipstream', 'Slipstream', 'Land 30 Perfect boosts', { k: 'perfects' }, 30, G2),
      S('horizon', 'Over the Horizon', 'Win a long-straight course by 0.5 s', { k: 'winBy', s: 0.5 }, 1, FINAL_SUPER, 'fast'),
    ],
  },
  sovereign: {
    lesson: 'The flagship is calm at any speed: clean, complete races are its signature.',
    sig: { name: 'Crown', paint: '#5a1026', glow: '#ffcf6e', caliper: '#ffcf6e', leds: '#ffe08a' },
    steps: [
      S('composure', 'Composure', 'Make 20 clean shifts in the Sovereign', { k: 'cleanShifts' }, 20, G1),
      S('flawless', 'Flawless', 'Every shift clean and 2 Perfect boosts in one race', { k: 'allClean', perfects: 2 }, 1, PIECE),
      S('realm', 'The Realm', 'Podiums at 8 different events (Quick Races count)', { k: 'eventsPodium' }, 8, G2),
      S('crown', 'The Crown', 'Win with every shift clean', { k: 'allClean', win: true }, 1, FINAL_SUPER),
    ],
  },
  tempest: {
    lesson: 'Launch control decides it: tap LAUNCH right on GO, then make two clean shifts.',
    sig: { name: 'Storm Cell', paint: '#e6eef5', glow: '#4fd8ff', caliper: '#4fd8ff', leds: '#9ff0ff' },
    steps: [
      S('armed', 'Armed', 'Engage launch control 2 times', { k: 'launchControl' }, 2, G1),
      S('lightning', 'Lightning', 'Launch control, then the win', { k: 'launchWin', lc: true }, 1, PIECE),
      S('two-shifts', 'Storm Season', 'Engage launch control 20 times', { k: 'launchControl' }, 20, G2),
      S('storm', 'The Storm', 'Launch control, every shift clean, and the win', { k: 'launchWin', lc: true, clean: true }, 1, FINAL_SUPER),
    ],
  },
  kestrelr: {
    lesson: 'Grip and launch over top speed: win the hairpins and the stock-class races.',
    sig: { name: 'Redline R', paint: '#ff5a00', glow: '#ff5a00', caliper: '#1d1d1d' },
    steps: [
      S('bite', 'Bite', '2 perfect launches', { k: 'perfectLaunches' }, 2, G1),
      S('stock', 'Stock Hero', 'Win a stock-class race', { k: 'win' }, 1, PIECE, 'stock'),
      S('hairpins', 'Hairpins', 'Win 15 races on tight-bend courses', { k: 'wins' }, 15, G2, 'twisty', VARIED),
      S('r-spec', 'R-Spec', 'A perfect launch, then the win on a tight-bend course', { k: 'launchWin' }, 1, FINAL, 'twisty'),
    ],
  },
  wisp: {
    lesson: 'Almost nothing slows it in a bend: pick the tight courses and stay off long straights.',
    sig: { name: 'Firefly', paint: '#ffe14d', glow: '#9dff5a', caliper: '#3d3d3d' },
    steps: [
      S('flit', 'Flit', 'Podium 5 times on tight-bend courses (Quick Races count)', { k: 'podiums' }, 5, G1, 'twisty'),
      S('bubble', 'Bubble', 'Win on a tight-bend course with every shift clean', { k: 'allClean', win: true }, 1, PIECE, 'twisty'),
      S('weightless', 'Weightless', 'Make 175 clean shifts in the Wisp', { k: 'cleanShifts' }, 175, G2),
      S('gone', 'Gone', 'Win by 0.5 s on a tight-bend course', { k: 'winBy', s: 0.5 }, 1, FINAL, 'twisty'),
    ],
  },
  monsoon: {
    lesson: 'Turbo shove from mid-revs: shift early in the green and boost on the long straight.',
    sig: { name: 'Typhoon', paint: '#2c6e8f', glow: '#38e6ff', caliper: '#ff8a1f' },
    steps: [
      S('boost-pressure', 'Boost Pressure', 'Land 3 Perfect boosts', { k: 'perfects' }, 3, G1),
      S('carry', 'Carry It In', 'Start a Perfect boost above 110 mph, then win', { k: 'boostAtSpeed', mph: 110 }, 1, PIECE),
      S('straights', 'Straight Line', 'Podium 32 times on long-straight courses (Quick Races count)', { k: 'podiums' }, 32, G2, 'fast', VARIED),
      S('typhoon', 'Typhoon', 'Reach 175 mph in one race', { k: 'topSpeed', mph: 175 }, 175, FINAL, 'fast'),
    ],
  },
  scamp: {
    lesson: 'Short gears and a buzzing four: shift quick and clean, again and again.',
    sig: { name: 'Mudlark', paint: '#2e8b57', glow: '#ffd23f', caliper: '#ffd23f' },
    steps: [
      S('buzz', 'Buzz', 'Make 12 clean shifts in the Scamp', { k: 'cleanShifts' }, 12, G1),
      S('clean-sweep', 'Clean Sweep', '3 clean shifts in one sprint', { k: 'cleanInRace' }, 3, PIECE, 'sprint'),
      S('dart', 'Dart', 'Podium 32 times on sprints (Quick Races count)', { k: 'podiums' }, 32, G2, 'sprint', VARIED),
      S('mudlark', 'Mudlark', 'Win with every shift clean', { k: 'allClean', win: true }, 1, FINAL),
    ],
  },
  vandal: {
    lesson: 'All torque: nail the launch and it is gone. The first shift is the race.',
    sig: { name: 'Smokeshow', paint: '#a3170f', glow: '#ff4a1a', caliper: '#141414' },
    steps: [
      S('burnout', 'Burnout', '2 perfect launches', { k: 'perfectLaunches' }, 2, G1),
      S('smoke', 'Smoke Show', 'A perfect launch, then the win', { k: 'launchWin' }, 1, PIECE),
      S('street', 'Street Boss', 'Podium 32 times on sprints (Quick Races count)', { k: 'podiums' }, 32, G2, 'sprint', VARIED),
      S('vandalised', 'Vandalised', 'Win by 0.5 s', { k: 'winBy', s: 0.5 }, 1, FINAL),
    ],
  },
  stiletto: {
    lesson: 'Five tall, close gears: the race is won by clean shifts at high speed.',
    sig: { name: 'Needle', paint: '#b8c4cf', glow: '#7c5cff', caliper: '#7c5cff' },
    steps: [
      S('precision', 'Precision', 'Make 12 clean shifts in the Stiletto', { k: 'cleanShifts' }, 12, G1),
      S('high-wire', 'High Wire', '2 clean shifts into 4th and 5th above 150 mph in one race', { k: 'highShifts', gear: 4, mph: 150 }, 2, PIECE, 'fast'),
      S('long-tail', 'Long Tail', 'Podium 32 times on long-straight courses (Quick Races count)', { k: 'podiums' }, 32, G2, 'fast', VARIED),
      S('point', 'The Point', 'Win with every shift clean', { k: 'allClean', win: true }, 1, FINAL),
    ],
  },
};

/** This car's path (every enabled car has one; tests check it). */
export const masteryPath = (car: CarId): MasteryPath | undefined => MASTERY[car];
