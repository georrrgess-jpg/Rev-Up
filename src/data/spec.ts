// Rev Up 1.26 — Spec Challenge (RACEFLOW): a featured time challenge in a loaner car with the same setup for everyone
// (your garage, cash and parts never matter), on a course you already know, with one thing varied at a time. Bronze,
// silver and gold times are set from the developer's own runs (gold: a clean, Perfect-boost run, which races beside you
// as the gold ghost). The schedule is bundled and local: a new challenge every Monday, in this order, looping; earlier
// ones stay playable in the archive. Each medal pays once per challenge (a little scrap; gold adds a badge).
//
// Fields are solo runs on existing tracks, kept out of EVENTS like the Redline and chapter fields (never listed,
// recommended or paid as races); eventById sees them through SERIES_EVENTS. Medal times: tests/spec.test.ts.
import { CarId, DistrictId, RaceEvent, SERIES_EVENTS, TRACKS } from './tables';

export interface SpecChallenge {
  id: string;
  name: string;
  /** The loaner: car and the tier of its Engine, Tires and Turbo (standard quality, no Tune-ups, standard gearbox). */
  car: CarId;
  tier: number;
  track: string;
  nitro: number;
  /** The one thing this challenge varies, in a few words (the card's tag). */
  twist: string;
  blurb: string;
  /** Finish times (s) for each medal. Gold is the developer run plus a hair. */
  medals: { bronze: number; silver: number; gold: number };
  /** The fixed race seed (the same for every save). */
  seed: number;
}

/** Monday 30 November 2026: week 0 of the schedule (local date). */
export const SPEC_EPOCH = { y: 2026, m: 10, d: 30 };
export const SPEC_WEEK_DAYS = 7;
/** One-time medal rewards per challenge: scrap for each medal; gold also adds the challenge's badge. */
export const SPEC_REWARDS = { bronze: 10, silver: 15, gold: 25 };
export const specBadge = (c: SpecChallenge) => `Spec Gold · ${c.name}`;

export const SPEC_CHALLENGES: SpecChallenge[] = [
  { id: 'spec-scamp', name: 'Short-Wheelbase Sprint', car: 'scamp', tier: 4, track: 'foundry', nitro: 1, seed: 26_001,
    twist: 'A demanding second shift', blurb: 'A Scamp R round the Foundry’s tight bends. The shift into 2nd comes right at the first corner.',
    medals: { bronze: 26.85, silver: 26.20, gold: 25.90 } },
  { id: 'spec-corsair', name: 'Causeway Burn', car: 'corsair', tier: 10, track: 'causeway', nitro: 1, seed: 26_002,
    twist: 'One nitro, a long run', blurb: 'A Corsair SV12 over the lagoon. One nitro: fire it where it carries the most speed.',
    medals: { bronze: 15.10, silver: 14.05, gold: 13.35 } },
  { id: 'spec-kestrel', name: 'Shifting Only', car: 'tuner', tier: 6, track: 'cliffs', nitro: 0, seed: 26_003,
    twist: 'No nitro', blurb: 'A Kestrel 1600 through the Cliffside Esses with no nitro at all. Every shift counts.',
    medals: { bronze: 19.55, silver: 19.25, gold: 19.10 } },
  { id: 'spec-corvo', name: 'Runway Rally', car: 'rally', tier: 8, track: 'airstrip', nitro: 2, seed: 26_004,
    twist: 'A 250 m launch', blurb: 'A Corvo Rally down the airfield. A quarter of the run is the launch.',
    medals: { bronze: 16.40, silver: 15.90, gold: 15.65 } },
  { id: 'spec-tempest', name: 'Launch Control', car: 'tempest', tier: 10, track: 'overpass', nitro: 2, seed: 26_005,
    twist: 'Launch control on GO', blurb: 'A Tempest E4 on the Neon Overpass. Tap LAUNCH right on GO.',
    medals: { bronze: 19.60, silver: 18.95, gold: 18.50 } },
  { id: 'spec-ironhorse', name: 'Coast Road Torque', car: 'muscle', tier: 5, track: 'coast', nitro: 2, seed: 26_006,
    twist: 'Two long straights', blurb: 'An Ironhorse 455 down the Coast Road. Big torque, long gears, one fast sweeper.',
    medals: { bronze: 20.85, silver: 20.15, gold: 19.70 } },
  { id: 'spec-vireo', name: 'Hairpin Exam', car: 'vireo', tier: 9, track: 'corniche', nitro: 3, seed: 26_007,
    twist: 'Three boost zones', blurb: 'A Vireo 9R through five hairpins. Three nitros, three zones: hit them all.',
    medals: { bronze: 25.65, silver: 25.15, gold: 24.95 } },
  { id: 'spec-nocturne', name: 'Night Boulevard', car: 'nocturne', tier: 10, track: 'grand', nitro: 2, seed: 26_008,
    twist: 'Top speed', blurb: 'A Nocturne GT down the Grand Riviera. Three long straights for the fastest car in the game.',
    medals: { bronze: 20.85, silver: 20.20, gold: 19.75 } },
];

export const specById = (id: string) => SPEC_CHALLENGES.find((c) => c.id === id);

const NO_PAY = { cash: [0, 0, 0, 0], rep: [0, 0, 0, 0], crates: [0, 0, 0, 0] };
export const SPEC_EVENTS: RaceEvent[] = SPEC_CHALLENGES.map((c) => ({
  id: c.id, name: `Spec · ${c.name}`, district: ((TRACKS as Record<string, { district?: string }>)[c.track]?.district ?? 'trials') as DistrictId,
  track: c.track as RaceEvent['track'], rivals: [], payout: NO_PAY, firstClear: { cash: 0, crates: 0 }, requires: {},
  timeAttack: c.medals, blurb: c.blurb,
}));
SERIES_EVENTS.push(...SPEC_EVENTS);
