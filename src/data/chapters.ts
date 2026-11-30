// Rev Up 1.26 — Rival Chapters (RACEFLOW). Seven short stories, one per stage of the game, each three races against one
// recurring rival on courses you already know. Each race changes what wins it: a launch sprint (leave the line level or
// ahead), a rival who is quick early so your one nitro has to wait for the last boost zone, and a finale that asks for
// both. Race 2 pays a part of your choice for the car you drive; the finale pays a Tune-up stage or the rival's own paint.
//
// Built on the Rival Runs machinery (src/data/rivalRuns.ts, src/core/rivalRuns.ts): every chapter race is a Rival Run
// (`series: { id: <chapter>, step, of: 3 }`, each step opening after the one before), so starting, judging, the
// one-time prize, best times, the retry and the result card are the existing ones. Fields are duels on existing
// tracks, kept out of EVENTS like the Redline fields (never listed, recommended or paid as races; eventById sees them
// through SERIES_EVENTS). Rival pace per race is measured in tests/chapters.test.ts.
import { BLUEPRINT_FINISHES, CarId, carById, DistrictId, RIVALS, RaceEvent, SERIES_EVENTS } from './tables';
import { RIVAL_RUNS, RivalObjective, RivalPrize, RivalRun } from './rivalRuns';

export interface ChapterRace {
  name: string;
  track: string; // a TRACKS id (the 1.23 courses are added to TRACKS at load)
  /** What wins this one, in two or three words (the card's tag). */
  twist: string;
  objective: RivalObjective;
  nitro: number;
  goal: string;
  /** The rival's line on the intro card before this race. */
  line: string;
  /** Rival pace on this race (× the rival's own stats), and the shape of their car here: `early` is quick off the
   *  line and through the first half (more acceleration, a little less top speed). */
  pace?: number;
  shape?: 'early' | 'even';
}

export interface Chapter {
  id: string;
  name: string;
  /** Where in the game it sits (shown on the card). */
  stage: string;
  district: DistrictId;
  /** Base rival id (RIVALS key): their name, car class and look are the usual ones. */
  rival: string;
  /** Opens when this car is owned; any car in `cars` can race it (the first is the one it is built for). */
  opens: CarId;
  cars: CarId[];
  /** Two short lines for the intro card: who they are to you, and what is at stake. */
  intro: [string, string];
  /** Their last word when the finale is won. */
  outro: string;
  /** Race 2's reward: one part of this tier (at most the car's cap), Engine, Tires or Turbo — you pick. */
  pickTier: number;
  finale: RivalPrize;
  races: [ChapterRace, ChapterRace, ChapterRace];
}

/** Exclusive chapter paints (any car can wear them once won). */
export const CHAPTER_FINISHES = {
  zoe: { name: 'Zoe’s Citrus', paint: '#d8e03a' },
  carmen: { name: 'Black Cherry', paint: '#5a0f2e' },
  claudine: { name: 'Endurance Blue', paint: '#1c4fa0' },
};
for (const f of Object.values(CHAPTER_FINISHES)) if (!BLUEPRINT_FINISHES.some((b) => b.name === f.name)) BLUEPRINT_FINISHES.push(f);

const launch = { kind: 'launch', within: 0.05 } as const;
const late = { kind: 'lateBoost' } as const;

export const CHAPTERS: Chapter[] = [
  {
    id: 'ch-bolt', name: 'Bolt’s Yard', stage: 'Scrapyard', district: 'scrapyard', rival: 'bolt',
    opens: 'beater', cars: ['beater', 'hothatch'],
    intro: ['Chidi owns the yard’s launch pad and wants you off it.', 'Three races. Win them and the Corsa gets a Tune-up on him.'],
    outro: '“Fine. The yard’s yours on Thursdays.”',
    pickTier: 3, finale: { kind: 'tune' },
    races: [
      { name: 'Off the Pad', track: 'scrapyard', twist: 'Launch sprint', objective: launch, nitro: 1, shape: 'even',
        goal: 'Leave the line level with Chidi or ahead, then beat him to the flag',
        line: '“Everybody loses to me in the first eighty metres. Everybody.”' },
      { name: 'Long Way Home', track: 'maple', twist: 'Hold your nitro', objective: late, nitro: 1, shape: 'early',
        goal: 'Chidi leads early: save your one nitro for the last boost zone (fire it inside) and pass him',
        line: '“Highway’s long. I’ll be gone before you find fourth.”' },
      { name: 'Foundry Final', track: 'foundry', twist: 'Launch and nitro', objective: { kind: 'beat' }, nitro: 2, shape: 'even',
        goal: 'Beat Chidi round the Foundry: a clean launch, then both boosts',
        line: '“Tight bends. Let’s see that launch hold up.”' },
    ],
  },
  {
    id: 'ch-zoe', name: 'Hatch Purist', stage: 'Suburbs', district: 'suburbs', rival: 'zoe',
    opens: 'hothatch', cars: ['hothatch', 'muscle'],
    intro: ['Zoe thinks your Vexa deserves a better driver.', 'Beat her three times and she hands over her own paint.'],
    outro: '“Keep the paint. It suits a hatch that can corner.”',
    pickTier: 4, finale: { kind: 'paint', ...CHAPTER_FINISHES.zoe },
    races: [
      { name: 'Foundry Jump', track: 'foundry', twist: 'Launch sprint', objective: launch, nitro: 1, shape: 'even',
        goal: 'Match Zoe off the line (level or ahead after the launch), then win',
        line: '“Light car, short gears. You won’t see my bumper till the first bend.”' },
      { name: 'Maple Overtake', track: 'maple', twist: 'Hold your nitro', objective: late, nitro: 1, shape: 'early',
        goal: 'Zoe is quick early: keep your nitro for the last boost zone, fire it inside, and pass her',
        line: '“I’ll be three lengths up at the sweeper. Then what?”' },
      { name: 'Coast Esses', track: 'cliffs', twist: 'Clean shifts', objective: { kind: 'shift', clean: 4 }, nitro: 2, shape: 'even',
        goal: 'Beat Zoe through the Cliffside Esses with 4 clean shifts and none missed',
        line: '“Three bends, six gear changes. One fumble and I’m gone.”' },
    ],
  },
  {
    id: 'ch-hank', name: 'Two-Tone', stage: 'Coast', district: 'coastal', rival: 'hank',
    opens: 'muscle', cars: ['muscle', 'tourer'],
    intro: ['Hank says an Ironhorse belongs on a straight road, driven by him.', 'Three races down the coast for a free Tune-up.'],
    outro: '“Two tones, one lesson. Don’t lift.”',
    pickTier: 5, finale: { kind: 'tune' },
    races: [
      { name: 'Harbour Holeshot', track: 'harbor', twist: 'Launch sprint', objective: launch, nitro: 1, shape: 'even',
        goal: 'Long launch: be level with Hank or ahead when it ends, then beat him',
        line: '“Hundred and sixty metres of launch. That’s my whole personality.”' },
      { name: 'Coast Road Chase', track: 'coast', twist: 'Hold your nitro', objective: late, nitro: 1, shape: 'early',
        goal: 'Hank pulls early: keep your nitro for the final boost zone, fire it inside, and catch him',
        line: '“See you at the sweeper. Or you’ll see my tail-lights.”' },
      { name: 'Esses Showdown', track: 'cliffs', twist: 'Perfect boosts', objective: { kind: 'boost', perfects: 2 }, nitro: 3, shape: 'even',
        goal: 'Beat Hank through the Esses with 2 Perfect boosts',
        line: '“Bends. My least favourite thing. Still faster than you.”' },
    ],
  },
  {
    id: 'ch-carmen', name: 'After Dark', stage: 'Downtown', district: 'downtown', rival: 'rhea2',
    opens: 'tourer', cars: ['tourer', 'tuner', 'super'],
    intro: ['Carmen runs the night traffic downtown in a black-cherry Altamar.', 'Beat her three times and her paint is yours.'],
    outro: '“Black Cherry. Wear it like you earned it. You did.”',
    pickTier: 6, finale: { kind: 'paint', ...CHAPTER_FINISHES.carmen },
    races: [
      { name: 'Bridge Drag', track: 'bridge', twist: 'Launch sprint', objective: launch, nitro: 1, shape: 'even',
        goal: 'Leave the line level with Carmen or ahead, then win the bridge drag',
        line: '“Straight bridge. Nowhere to hide a bad start.”' },
      { name: 'Coast Road Patience', track: 'coast', twist: 'Hold your nitro', objective: late, nitro: 1, shape: 'early',
        goal: 'Carmen leads early: hold your one nitro for the last boost zone, fire it inside, and pass her',
        line: '“Out of town, flat out. Burn your nitro early. Everybody does.”' },
      { name: 'Neon Final', track: 'downtown', twist: 'Clean shifts', objective: { kind: 'shift', clean: 5 }, nitro: 2, shape: 'even',
        goal: 'Beat Carmen round the Neon Mile with 5 clean shifts and none missed',
        line: '“Four corners. Twelve chances to get it wrong.”' },
    ],
  },
  {
    id: 'ch-dub', name: 'Dust Devil', stage: 'Desert', district: 'desert', rival: 'wren2',
    opens: 'rally', cars: ['rally', 'gt'],
    intro: ['Dub Calloway has raced Corvos since before they had roofs.', 'Three runs on dirt and tarmac for a Tune-up on your car.'],
    outro: '“Dust washes off. That result won’t.”',
    pickTier: 7, finale: { kind: 'tune' },
    races: [
      { name: 'Runway Launch', track: 'airstrip', twist: 'Launch sprint', objective: launch, nitro: 1, shape: 'even',
        goal: '250 m of runway launch: be level with Dub or ahead at the end of it, then beat him',
        line: '“A rally car off the line is a rock off a sling.”' },
      { name: 'Salt Flat Chase', track: 'mesa', twist: 'Hold your nitro', objective: late, nitro: 1, shape: 'early',
        goal: 'Dub leads early on the salt: save your nitro for the last boost zone, fire it inside, and pass him',
        line: '“Long flats. Long way back for you.”' },
      { name: 'Canyon Stage', track: 'canyon', twist: 'Launch and nitro', objective: { kind: 'beat' }, nitro: 2, shape: 'even',
        goal: 'Beat Dub through four hairpins on loose rock',
        line: '“Hairpins on gravel. My office.”' },
    ],
  },
  {
    id: 'ch-claudine', name: 'Endurance', stage: 'Summit', district: 'summit', rival: 'mirelle',
    opens: 'gt', cars: ['gt', 'ardent', 'proto'],
    intro: ['Claudine does her fastest lap in the last hour of a race.', 'Three races up the mountain for her Endurance Blue.'],
    outro: '“You’d last a twenty-four hour race. Take the blue.”',
    pickTier: 8, finale: { kind: 'paint', ...CHAPTER_FINISHES.claudine },
    races: [
      { name: 'Gravel Start', track: 'dunes', twist: 'Launch sprint', objective: launch, nitro: 1, shape: 'even',
        goal: 'A loose launch: be level with Claudine or ahead after it, then beat her',
        line: '“Wheelspin is just patience you haven’t learned.”' },
      { name: 'Salt Flat Wait', track: 'mesa', twist: 'Hold your nitro', objective: late, nitro: 1, shape: 'early',
        goal: 'Claudine is quick early: keep your nitro for the last boost zone, fire it inside, and pass her',
        line: '“I start fast on purpose. You’ll panic.”' },
      { name: 'Summit Circuit', track: 'summit', twist: 'Clean shifts', objective: { kind: 'shift', clean: 4 }, nitro: 2, shape: 'even',
        goal: 'Beat Claudine round the full Summit Circuit with 4 clean shifts and none missed',
        line: '“The long one. This is where I live.”' },
    ],
  },
  {
    id: 'ch-ravi', name: 'Test Driver', stage: 'Riviera', district: 'riviera', rival: 'ravi',
    opens: 'vireo', cars: ['vireo', 'mako', 'meridian', 'proto', 'sovereign'],
    intro: ['Ravi still drives like every lap is a test.', 'Three races on the coast for a Tune-up stage.'],
    outro: '“Data says you’re quick. I checked twice.”',
    pickTier: 8, finale: { kind: 'tune' },
    races: [
      { name: 'Port Launch', track: 'port', twist: 'Launch sprint', objective: launch, nitro: 1, shape: 'even',
        goal: 'The longest launch on the coast: be level with Ravi or ahead after it, then beat him',
        line: '“I’ve timed this launch four hundred times.”' },
      { name: 'Boulevard Hold', track: 'grand', twist: 'Hold your nitro', objective: late, nitro: 1, shape: 'early',
        goal: 'Ravi leads early: hold your nitro for the last boost zone, fire it inside, and pass him',
        line: '“My data says you’ll boost on the first straight.”' },
      { name: 'Hairpin Exam', track: 'corniche', twist: 'Perfect boosts', objective: { kind: 'boost', perfects: 2 }, nitro: 3, shape: 'even',
        goal: 'Beat Ravi through five hairpins with 2 Perfect boosts',
        line: '“Five hairpins. Final exam.”' },
    ],
  },
];

/** Rival pace per chapter race (× the rival's own stats), measured in tests/chapters.test.ts. */
// Each race: a clean run in the reference build wins (all test seeds), and so does one a step weaker driven well; the
// same build with a Tune-up or two more loses it with missed shifts and no nitro (launch and finale-beat races), and
// the objective races (hold the nitro, clean shifts, Perfect boosts) are lost by the driving that ignores them.
export const CHAPTER_PACE: Record<string, number> = {
  'ch-bolt-1': 1.22, 'ch-bolt-2': 1.213, 'ch-bolt-3': 1.205,
  'ch-zoe-1': 1.024, 'ch-zoe-2': 1.008, 'ch-zoe-3': 0.945,
  'ch-hank-1': 1.44, 'ch-hank-2': 1.333, 'ch-hank-3': 1.36,
  'ch-carmen-1': 1.035, 'ch-carmen-2': 1.003, 'ch-carmen-3': 0.875,
  'ch-dub-1': 0.985, 'ch-dub-2': 1.124, 'ch-dub-3': 0.957,
  'ch-claudine-1': 1.125, 'ch-claudine-2': 1.057, 'ch-claudine-3': 1.045,
  'ch-ravi-1': 1.1, 'ch-ravi-2': 1.036, 'ch-ravi-3': 1.055,
};

/** Rival stat shape: `early` trades top speed for acceleration — ahead at halfway, caught on the last straight. */
const SHAPE = { early: { top: 0.8, accel: 2, grip: 1 }, even: { top: 1, accel: 1, grip: 1 } };

export const raceId = (ch: Chapter, i: number) => `${ch.id}-${i + 1}`;

/** "Vexa GTi or Ironhorse 455", or the first two and a count. */
export const carsText = (cars: CarId[]) => {
  const m = cars.map((c) => carById(c).model);
  return m.length <= 2 ? m.join(' or ') : `${m.slice(0, 2).join(', ')} or ${m.length - 2} more`;
};

const NO_PAY = { cash: [0, 0, 0, 0], rep: [0, 0, 0, 0], crates: [0, 0, 0, 0] };
export const CHAPTER_EVENTS: RaceEvent[] = [];
for (const ch of CHAPTERS) {
  const base = RIVALS[ch.rival];
  ch.races.forEach((r, i) => {
    const id = raceId(ch, i);
    const k = CHAPTER_PACE[id] ?? r.pace ?? 1;
    const sh = SHAPE[r.shape ?? 'even'];
    const rid = `${ch.rival}@${id}`;
    RIVALS[rid] = { ...base, id: rid, boss: undefined,
      stats: { top: +(base.stats.top * k * sh.top).toFixed(3), accel: +(base.stats.accel * k * sh.accel).toFixed(3), grip: +(base.stats.grip * k * sh.grip).toFixed(4) } };
    const ev: RaceEvent = {
      id, name: `${ch.name} ${i + 1} · ${r.name}`, district: ch.district, track: r.track as RaceEvent['track'], rivals: [rid], payout: NO_PAY,
      firstClear: { cash: 0, crates: 0 }, requires: {}, rivalShift: i === 0 ? 'ordinary' : 'clean',
      blurb: `${ch.name}, race ${i + 1} of 3: ${r.twist.toLowerCase()}.`,
    };
    CHAPTER_EVENTS.push(ev);
    SERIES_EVENTS.push(ev);
    const prize: RivalPrize = i === 0 ? { kind: 'none' } : i === 1 ? { kind: 'pick', tier: ch.pickTier } : ch.finale;
    const run: RivalRun = {
      id, name: r.name, rival: ch.rival, event: id, cars: ch.cars, nitro: r.nitro, rivalShift: i === 0 ? 'ordinary' : 'clean',
      objective: r.objective, goal: r.goal,
      rule: `${carsText(ch.cars)} · ${r.nitro} nitro · one on one`,
      prize, opens: ch.opens, taunt: r.line,
      series: { id: ch.id, step: i + 1, of: 3 },
      ...(i ? { after: raceId(ch, i - 1) } : {}),
    };
    RIVAL_RUNS.push(run);
  });
}

export const chapterById = (id: string) => CHAPTERS.find((c) => c.id === id);
/** The chapter a Rival Run id belongs to (null for an ordinary Rival Run). */
export const chapterOfRun = (runId: string) => CHAPTERS.find((c) => runId.startsWith(`${c.id}-`) && c.races.some((_, i) => raceId(c, i) === runId)) ?? null;
