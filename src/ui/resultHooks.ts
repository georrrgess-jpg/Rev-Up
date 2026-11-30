// 1.26 Result card hooks: features outside the result card (Rival Chapters, the Spec Challenge, the Custom Garage)
// add a block to it without owning results.ts. results.ts (RUNBACK) renders every registered hook: 'top' blocks right
// under the headline (chapter progress, a medal), 'body' blocks in the main card above the "Race details" fold.
// A hook returns null when it has nothing to say about this race.
import type { App } from './app';
import type { LastResult } from '../core/state';
import type { RaceOutcome } from '../core/race';

export interface ResultHookCtx {
  app: App;
  result: LastResult;
  outcome?: RaceOutcome;
  /** Close the card and run something (e.g. open a chapter, retry a challenge). */
  close: () => void;
}
export interface ResultHook { slot: 'top' | 'body'; render: (c: ResultHookCtx) => HTMLElement | null }

export const RESULT_HOOKS: ResultHook[] = [];
export const addResultHook = (h: ResultHook) => { RESULT_HOOKS.push(h); };
export function renderResultHooks(slot: ResultHook['slot'], c: ResultHookCtx): HTMLElement[] {
  const out: HTMLElement[] = [];
  for (const h of RESULT_HOOKS) {
    if (h.slot !== slot) continue;
    try { const el = h.render(c); if (el) out.push(el); } catch { /* a broken hook never breaks the result card */ }
  }
  return out;
}
