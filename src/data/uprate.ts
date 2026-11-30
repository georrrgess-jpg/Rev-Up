// Rev Up 1.22 "Beyond Ten" — Uprates: a late-game garage job that raises one car's part cap a step at a time, past
// the factory T10 all the way to T15, so the flagships (and the late supercars) run the new T11–T15 parts. The
// biggest money sink in the game: each step costs cash and scrap, rising steeply, and asks for Rep.
// Pure data with type-only imports (rules in core/uprate.ts).
import type { CarId } from './tables';

/** The highest cap an Uprate reaches. */
export const UPRATE_MAX_CAP = 15;
/** Cars whose factory cap is at least this can be Uprated (the T8 / T9 supercars first reach T10, then go on). */
export const UPRATE_MIN_BASE_CAP = 8;
/** Uprates open once you own this car: the flagships start the chain. */
export const UPRATE_OPENS: CarId = 'sovereign';

export interface UprateStep {
  /** The cap after this step. */
  cap: number;
  cash: number;
  scrap: number;
  /** Rep you must hold (never spent). */
  rep: number;
  /** What the step is called on the job card. */
  name: string;
}

/**
 * One step per cap, keyed by the cap it reaches. Measured with a scripted late-game player (owns the Tempest, everything
 * else won; Beyond events, crew runs, Merge All, recycling for scrap): the five steps past T10 ($4.32M, 40,000 scrap,
 * Rep 32k → 160k) set the pace of the climb, about 3.3 h (clean shifting, Perfect boosts) to 3.6 h (mixed / ordinary)
 * from the first Uprate to a full T15 build on one car; the parts (printer and race crates lifted by the best cap,
 * BEYOND_CRATE_LIFT) arrive 5–40 minutes behind each step. The two catch-up steps (to T9 and T10) are cheap, so a T8 /
 * T9 supercar can join the flagships.
 */
export const UPRATE_STEPS: UprateStep[] = [
  { cap: 9, cash: 40000, scrap: 500, rep: 25000, name: 'Stage I uprate' },
  { cap: 10, cash: 80000, scrap: 1000, rep: 27000, name: 'Stage II uprate' },
  { cap: 11, cash: 240000, scrap: 2000, rep: 32000, name: 'Beyond I' },
  { cap: 12, cash: 450000, scrap: 4000, rep: 55000, name: 'Beyond II' },
  { cap: 13, cash: 780000, scrap: 7000, rep: 85000, name: 'Beyond III' },
  { cap: 14, cash: 1150000, scrap: 11000, rep: 120000, name: 'Beyond IV' },
  { cap: 15, cash: 1700000, scrap: 16000, rep: 160000, name: 'Beyond V' },
];

export const uprateStepTo = (cap: number): UprateStep | undefined => UPRATE_STEPS.find((u) => u.cap === cap);
