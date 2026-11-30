// 1.16 Race menu sorting (pure: no DOM). One payout basis everywhere the list shows a reward: the standard
// first-place payout of a live race (cash and Rep), from the same reward rules the race pays with
// (core/progression purse / computePayout). One-time bonuses (first win, a rival's reward) are reported apart and
// never change the order. Available events come first; locked ones always follow.
import { uprateOpen } from '../core/uprate'; // 1.22 Beyond Ten
import * as P from '../core/progression';
import type { GameState } from '../core/state';
import { carById, EVENTS, TRACKS, type CarId, type RaceEvent } from '../data/tables';
import { MORE_AFTER } from '../data/moreRaces'; // 1.23 more races: where each side race sits in the campaign

export type RaceSort = 'rec' | 'cash' | 'rep';
export const SORTS: { id: RaceSort; label: string }[] = [
  { id: 'rec', label: 'Recommended' },
  { id: 'cash', label: 'Most Cash' },
  { id: 'rep', label: 'Most Rep' },
];
/** The label for the payout basis, shown beside the sort. */
export const PAY_BASIS = '1st-place payout';

export interface EventPay {
  e: RaceEvent;
  /** Standard 1st-place cash of a live race (what the list shows and sorts by). */
  cash: number;
  /** Standard 1st-place Rep (what the list shows and sorts by). */
  rep: number;
  /** One-time cash on top, paid once (first win or a rival's reward); 0 when none is left. */
  bonus: number;
  bonusLabel: string | null;
  /** Raceable now (directly, or by switching to an owned car for a class meet). */
  available: boolean;
  /** A class meet raced in another owned car. */
  switchCar?: CarId;
  /** Why it is locked (empty when available). */
  why: string;
}

/** The payout facts for one event, from the real reward rules. */
export function eventPay(s: GameState, e: RaceEvent): EventPay {
  const u = P.eventUnlocked(s, e);
  const switchCar = u.switchCar && s.owned.includes(u.switchCar) ? u.switchCar : undefined;
  const purse = P.purse(s, e);
  const bossLeft = !!e.boss && !s.bosses.includes(e.boss.rival);
  const bonus = purse.firstClear || (bossLeft ? e.boss!.reward.cash : 0);
  return {
    e,
    cash: purse.live[0] ?? 0,
    rep: e.payout.rep[0] ?? 0,
    bonus,
    bonusLabel: !bonus ? null : bossLeft ? 'rival reward, once' : 'first win, once',
    available: u.ok || !!switchCar,
    switchCar,
    why: u.ok || switchCar ? '' : u.why,
  };
}

/** Events a player can pick in the list (knockout heats are raced inside their event). */
export const listEvents = (): RaceEvent[] => EVENTS.filter((e) => !e.heatOf);

/** 1.23 Campaign order of a list: the main route as it stands, each side race (data/moreRaces.ts MORE_AFTER) right
 *  after the main event of its stage, so a longer list still reads from the Scrapyard to the Neon Skyline. */
export function campaignOrder(events: RaceEvent[]): Map<string, number> {
  const main = new Map<string, number>();
  events.forEach((e, i) => { if (!MORE_AFTER[e.id]) main.set(e.id, i); });
  const all = new Map<string, number>();
  events.forEach((e, i) => {
    const at = MORE_AFTER[e.id];
    const anchor = at === undefined ? undefined : main.get(at) ?? EVENTS.findIndex((x) => x.id === at);
    all.set(e.id, at === undefined ? i : (anchor ?? i) + 0.5 + i / 10000);
  });
  return all;
}

/** 1.23 The areas (districts) in a list, in campaign order: the Events list's area filter. */
export function areasOf(events: RaceEvent[]): RaceEvent['district'][] {
  const idx = campaignOrder(events);
  const out: RaceEvent['district'][] = [];
  for (const e of [...events].sort((a, b) => idx.get(a.id)! - idx.get(b.id)!)) if (!out.includes(e.district)) out.push(e.district);
  return out;
}

/** Not yet completed: unwon, a medal short of gold, or an unbeaten rival. */
export function stillToWin(s: GameState, e: RaceEvent): boolean {
  if (e.timeAttack || e.speedTrap) return (s.medals?.[e.id] ?? 0) < 3;
  if (e.boss) return !s.bosses.includes(e.boss.rival);
  return !(s.events[e.id]?.wins);
}

/**
 * The list in the chosen order. Available events first, highest first for Most Cash / Most Rep using exactly the
 * values the rows show (ties: the other reward, then campaign order). Recommended: the pick, then races still to
 * win, then the rest, each in campaign order. Locked events always come after, in campaign order.
 */
export function sortEvents(s: GameState, sort: RaceSort, events: RaceEvent[] = listEvents(), recId?: string): { available: EventPay[]; locked: EventPay[] } {
  // 1.22 Beyond Ten: the Beyond events stay out of the list until Uprates open (you own the Sovereign)
  const all = events.filter((e) => !e.requires.cap || uprateOpen(s)).map((e) => eventPay(s, e));
  const idx = campaignOrder(events);
  const campaign = (a: EventPay, b: EventPay) => idx.get(a.e.id)! - idx.get(b.e.id)!;
  const available = all.filter((x) => x.available);
  const locked = all.filter((x) => !x.available).sort(campaign);
  if (sort === 'cash') available.sort((a, b) => b.cash - a.cash || b.rep - a.rep || campaign(a, b));
  else if (sort === 'rep') available.sort((a, b) => b.rep - a.rep || b.cash - a.cash || campaign(a, b));
  else {
    const rec = recId ?? P.recommendedEvent(s).id;
    const rank = (x: EventPay) => (x.e.id === rec ? 0 : stillToWin(s, x.e) ? 1 : 2);
    available.sort((a, b) => rank(a) - rank(b) || campaign(a, b));
  }
  return { available, locked };
}

/** A short race type for a row: the format when it has one, else the course in a word or two. */
export function raceType(e: RaceEvent): string {
  if (e.knockout) return 'Knockout';
  if (e.speedTrap) return 'Speed trap';
  if (e.timeAttack) return 'Time attack';
  return TRACKS[e.track].course.split(' · ')[0];
}

/** The key eligibility rule (car, class or part cap), or null when any car may enter. */
export function eligibility(e: RaceEvent, stockTag: (cap: number) => string): string | null {
  const parts: string[] = [];
  if (e.carOnly) parts.push(`${carById(e.carOnly).model} only`);
  if (e.partCap) parts.push(stockTag(e.partCap));
  return parts.length ? parts.join(' · ') : null;
}

/**
 * 1.17 Quick Race: the best suitable event for the car you drive, raced at once (a normal live race: you drive, the
 * event's own purse and bonuses). Suitable: open to the active car as it is (no car switch), a plain race (not a
 * knockout, a Weekend round, a time trial or a speed trap) and not the one your crew is out on. The Race menu's
 * recommendation when it qualifies; else a race the pinned mastery goal can use, then one still to win, then the
 * best-paying, each only where the field is no more than Even for your build (else the closest field).
 */
export function quickPick(s: GameState, opts: { rate?: (e: RaceEvent) => number; advances?: (e: RaceEvent) => boolean } = {}): RaceEvent | null {
  const busy = s.pendingQuick?.eventId;
  const ok = listEvents().filter((e) => !e.knockout && !e.weekend && !e.roundOf && !e.timeAttack && !e.speedTrap && e.id !== busy
    && P.eventUnlocked(s, e).ok && (!e.carOnly || e.carOnly === s.activeCar));
  if (!ok.length) return null;
  const rec = P.recommendedEvent(s);
  if (ok.some((e) => e.id === rec.id)) return rec;
  // rate: >= 0.97 is an even field or better (the Race menu's difficulty ratio); without a rater every race counts
  const rate = opts.rate ?? (() => 1);
  const fair = ok.filter((e) => rate(e) >= 0.97);
  const pool = fair.length ? fair : [...ok].sort((a, b) => rate(b) - rate(a)).slice(0, 1);
  const score = (e: RaceEvent) => (opts.advances?.(e) ? 2 : 0) + (stillToWin(s, e) ? 1 : 0);
  return [...pool].sort((a, b) => score(b) - score(a) || eventPay(s, b).cash - eventPay(s, a).cash || EVENTS.indexOf(a) - EVENTS.indexOf(b))[0];
}
