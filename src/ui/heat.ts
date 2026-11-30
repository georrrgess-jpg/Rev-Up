// 1.29 Apex Heat in the UI (rules in core/heat.ts): a compact chip for the Race hub's Quick Race and event captions,
// the line the race intro calls out, the result card block (via resultHooks, without owning results.ts) and the
// Challenge setting (Relaxed / Competitive / Brutal) in Settings.
import * as H from '../core/heat';
import type { GameState } from '../core/state';
import { type RaceEvent, eventById } from '../data/tables';
import type { App } from './app';
import { h } from './dom';
import { addResultHook } from './resultHooks';
import './css/heat.css';

/** "Rivals: pushing +18%" as a small chip (null when the race is cool). Its title carries the one-line why. */
export function heatChip(s: GameState, e: RaceEvent): HTMLElement | null {
  let v: H.HeatView;
  try { v = H.heatView(s, e); } catch { return null; }
  if (!v.level) return null;
  return h('span', { class: `heat-chip lv${v.level}`, title: v.why, 'aria-label': `Heat ${v.level} of 5: ${v.why}` }, h('i', { 'aria-hidden': 'true' }), v.short);
}

/** The opened event card's line: the chip and why this race is hard (null when cool). */
export function heatLine(s: GameState, e: RaceEvent): HTMLElement | null {
  let v: H.HeatView;
  try { v = H.heatView(s, e); } catch { return null; }
  if (!v.level) return null;
  return h('p', { class: `rm-reason heat-line lv${v.level}` }, heatChip(s, e), ' ', v.why);
}

/** What the race intro calls out for a setup with Heat (null when none): label from the race's own Heat. */
export function heatIntro(s: GameState, eventId: string, heat: { pace: number; craft: number } | undefined): { text: string; level: number } | null {
  if (!heat || heat.pace <= 1.0001) return null;
  const level = H.levelOf(heat.pace);
  let why = '';
  try { const e = eventById(eventId); const hv = H.heatFor(s, e); why = hv.margin > 0 && hv.build > 1.0001 ? ` · your build would win by ${hv.margin.toFixed(1)}\u00a0s` : hv.streak > 1.0001 ? ` · ${H.streakOf(s)} wins in a row` : ''; } catch { /* the label alone */ }
  return { text: `Heat ${level}: rivals ${H.HEAT_LABELS[level].toLowerCase()} +${Math.round((heat.pace - 1) * 100)}%${why}`, level };
}

// The result card: the Heat this race ran at, and where the streak stands now (live races with Heat only).
addResultHook({ slot: 'body', render: ({ app, result }) => {
  const s = app.game.state;
  const last = s.heat?.last;
  if (!last || !result || result.mode !== 'live' || last.id !== result.raceId || last.event !== result.eventId) return null;
  let on = false;
  try { on = H.heatOn(s, eventById(last.event)); } catch { return null; }
  if (!on) return null;
  const level = H.levelOf(last.pace);
  const st = H.streakOf(s);
  const won = result.place === 1;
  const streakText = won ? (st > 1 ? `${st} wins in a row: the next field pushes harder` : 'Win again and the next field pushes harder')
    : st > 0 ? `Heat eases: streak down to ${st}` : 'Heat eases after a loss';
  return h('section', { class: `heat-res lv${level}`, 'aria-label': 'Heat' },
    h('div', { class: 'heat-res-top' },
      h('b', {}, level ? `Heat ${level} · ${H.HEAT_LABELS[level]}` : 'Heat · Cool'),
      h('span', { class: 'num' }, level ? `rivals +${Math.round((last.pace - 1) * 100)}%` : 'rivals at their usual pace')),
    h('small', {}, `${level && last.craft >= 0.5 ? 'The leaders launched hard and saved nitro for you. ' : ''}${streakText}.`));
} });

/** Settings: the Challenge segmented control. */
export function challengeSetting(app: App): HTMLElement {
  const game = app.game;
  const desc = h('div', { class: 'd' });
  const seg = h('div', { class: 'ux-seg heat-seg', role: 'radiogroup', 'aria-label': 'Challenge' });
  const paint = () => {
    const cur = H.challengeOf(game.state);
    desc.textContent = H.CHALLENGES.find((c) => c.id === cur)!.text;
    for (const b of Array.from(seg.children)) b.setAttribute('aria-checked', String((b as HTMLElement).dataset.ch === cur));
  };
  for (const c of H.CHALLENGES) {
    seg.append(h('button', { role: 'radio', 'data-ch': c.id, 'aria-checked': 'false', onclick: () => {
      game.transact((d) => { H.setChallenge(d, c.id); return []; });
      paint();
    } }, c.label));
  }
  paint();
  return h('div', { class: 'row heat-setting' }, h('div', { class: 'grow' }, h('div', { class: 't' }, 'Challenge'), desc,
    h('div', { class: 'd heat-note' }, 'Late game: in races you have already won, rivals match a T10+ car that outclasses them and push back on win streaks. First wins and the opening races never change.')), seg);
}
