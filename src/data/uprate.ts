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
 * One step per cap, keyed by the cap it reaches. Measured (scratch probe, README "Beyond Ten"): a player racing the
 * Beyond events earns roughly $0.4–0.8M an hour at caps 11–15, so the five steps past T10 ($2.1M and 0.19M scrap in
 * all) take about half of a 4–5 hour climb; the parts take the rest. The two catch-up steps (to T9 and T10) are cheap
 * so a T8 / T9 supercar can join the flagships.
 */
export const UPRATE_STEPS: UprateStep[] = [
  { cap: 9, cash: 30000, scrap: 1500, rep: 27000, name: 'Stage I uprate' },
  { cap: 10, cash: 60000, scrap: 3000, rep: 27000, name: 'Stage II uprate' },
  { cap: 11, cash: 120000, scrap: 6000, rep: 27000, name: 'Beyond I' },
  { cap: 12, cash: 220000, scrap: 14000, rep: 32000, name: 'Beyond II' },
  { cap: 13, cash: 380000, scrap: 30000, rep: 38000, name: 'Beyond III' },
  { cap: 14, cash: 560000, scrap: 55000, rep: 45000, name: 'Beyond IV' },
  { cap: 15, cash: 820000, scrap: 85000, rep: 53000, name: 'Beyond V' },
];

export const uprateStepTo = (cap: number): UprateStep | undefined => UPRATE_STEPS.find((u) => u.cap === cap);
