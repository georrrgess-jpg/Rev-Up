// 1.17 Car Mastery — contract between MASTERY (owns this file and implements it) and the Race menu / results (call it).
// Keep these exported signatures stable; MASTERY may add more.
import type { GameState } from './state';
import type { RaceOutcome } from './race';
import type { CarId } from '../data/tables';

/** The pinned mastery goal (or the active car's next one when nothing is pinned), for the Garage / Race menu. */
export interface MasteryGoalView { car: CarId; id: string; title: string; text: string; progress: number; target: number; rewardLabel: string }
export function pinnedGoal(_s: GameState): MasteryGoalView | null { return null; }

/** A short tag when racing this event in the pinned goal's car can advance the pinned goal ("Advances: Clean Sweep"). */
export function advancesPinned(_s: GameState, _eventId: string): string | null { return null; }

/** Lines for the results screen describing mastery progress made by this race (already applied to the state). */
export function masteryResultLines(_s: GameState, _o: RaceOutcome): { text: string; done?: boolean }[] { return []; }
