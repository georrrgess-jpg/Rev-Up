// 1.16 Race Weekends: UI contract between the Race menu / results (RACEMENU) and the Weekend feature (CONTENT).
// CONTENT fills these in; RACEMENU only calls them. Keep the signatures stable.
import type { App } from './app';

/** A card for the Race menu (shown right under the recommended event): the active or next Race Weekend, its
 *  standings and one action (start / continue / next round). Null when there is nothing to show. */
export function weekendCard(_app: App): HTMLElement | null {
  return null;
}

/** For the results screen after a race: if that race was a Weekend round, the standings line and the next action
 *  (e.g. "Round 2 of 3 · you lead by 4 pts" + "Next round"). Null for ordinary races. */
export function weekendResult(_app: App, _eventId: string): { text: string; action?: { label: string; run: () => void } } | null {
  return null;
}
