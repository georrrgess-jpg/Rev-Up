// 1.27 Road to the goal: the next car (or challenge) as a checklist anyone can read at a glance. Every requirement is
// a row with a tick or its own progress, where you stand in plain words ("Round 1 of 3 next: Neon Loop") and its own
// way forward; one big button names the very next race or merge in full ("Race round 1 of the Night Shift Weekend").
// Shown at the top of the Race menu, in the Garage goal sheet, and (as "Step done") on the result card.
import type { App } from './app';
import type { RoadStep } from '../core/goals';
import type { Goal, GoalAction } from './contracts';
import { carById, type CarId } from '../data/tables';
import { drawCar } from '../render/car';
import { ArtCache, blit, sizeCanvas } from './artCache';
import { currentGoal } from './contracts';
import { h } from './dom';
import { icon, type IconName } from './icons';
import { addResultHook } from './resultHooks';
import './css/road.css';

const ACT_ICON: Partial<Record<GoalAction['kind'], IconName>> = { race: 'flag', run: 'flag', weekend: 'trophy', craft: 'merge', merge: 'merge', order: 'shop', upgrade: 'shop', workshop: 'fit', shelf: 'store' };
export const actIcon = (a: GoalAction): IconName => ACT_ICON[a.kind] ?? 'next';

/** The step the goal's main button works on (null when nothing can be done right now). */
export function nextStep(g: Goal): RoadStep | null {
  const road = g.road ?? [];
  return road[g.next ?? -1] ?? road.find((r) => !r.done && !!r.action) ?? null;
}
export const doneCount = (g: Goal) => (g.road ?? []).filter((r) => r.done).length;

/** The kicker over a goal: what kind of goal it is and how far along. */
export function goalKicker(g: Goal): string {
  const road = g.road ?? [];
  const what = g.kind === 'car' ? 'Next car' : g.kind === 'series' ? 'Redline Series' : 'Challenge';
  return road.length > 1 ? `${what} · ${doneCount(g)} of ${road.length} done` : what;
}

/** One checklist row. `run` makes the row a button that goes to that step. */
function stepRow(st: RoadStep, isNext: boolean, run: (a: GoalAction) => void): HTMLElement {
  const state = st.done ? 'done' : st.locked ? 'locked' : isNext ? 'next' : 'open';
  const mark = h('span', { class: 'rd-mark', 'aria-hidden': 'true' },
    st.done ? icon('check') : st.locked ? icon('lock') : h('i', { style: `--p:${Math.round(st.progress * 100)}` }));
  const body = h('span', { class: 'rd-body' },
    h('span', { class: 'rd-label' }, st.label, isNext ? h('em', { class: 'rd-now' }, 'Next') : null),
    h('span', { class: 'rd-detail' }, st.detail));
  const label = `${st.label}: ${st.done ? 'done' : st.locked || st.detail}`;
  if (st.action && !st.done && !st.locked) {
    const a = st.action;
    return h('button', { class: `rd-step ${state}`, 'aria-label': `${label}. ${a.label}`, onclick: () => run(a) },
      mark, body, h('span', { class: 'rd-go' }, icon(actIcon(a)), h('span', {}, st.cta)));
  }
  return h('div', { class: `rd-step ${state}`, role: 'listitem', 'aria-label': label }, mark, body);
}

/** The checklist itself. */
export function roadList(g: Goal, run: (a: GoalAction) => void): HTMLElement {
  const road = g.road ?? [];
  const nx = nextStep(g);
  return h('div', { class: 'rd-list', role: 'list' }, ...road.map((st) => stepRow(st, st === nx, run)));
}

/** The big button: the very next thing to do, in full. */
export function nextButton(g: Goal, run: (a: GoalAction) => void, cls = ''): HTMLElement | null {
  const st = nextStep(g);
  const a = st?.action ?? g.action;
  if (!a) return null;
  return h('button', { class: `btn primary rd-next ${cls}`, 'data-coach': 'goal-next', 'aria-label': `Next step: ${a.label}`, onclick: () => run(a) },
    icon(actIcon(a)), h('span', { class: 'stack' }, h('small', {}, 'Next step'), a.label));
}

/** A small drawing of the goal car (covered until you own it). */
const thumbs = new ArtCache(400_000);
/** 1.32 the card's car at its fixed CSS size (84 × 40, road.css): drawn once per car and look, then copied, with no
 *  layout read (the card is rebuilt while the Race menu is hidden, where measuring forced a layout of that screen). */
function carThumb(app: App, id: CarId | undefined): HTMLElement | null {
  if (!id) return null;
  let cls; try { cls = carById(id); } catch { return null; }
  const c = h('canvas', { class: 'rd-car', 'aria-hidden': 'true' });
  const s = app.game.state;
  const box = { w: 84, h: 40 };
  const { w, h: hh } = sizeCanvas(c, box, 2);
  const paint = s.paints[id] ?? cls.paint;
  const cover = s.owned.includes(id) ? 0 : 1;
  try {
    blit(c, thumbs.get(`${id}|${paint}|${cover}|${w}x${hh}`, w, hh, (ctx) => {
      const cw = Math.min(w * .94, hh * 1.95);
      drawCar(ctx, id, (w - cw) / 2, hh * .92, cw, { paint, trim: cls.trim, cover });
    }));
  } catch { /* art not ready */ }
  return c;
}

/** The Race menu's goal card: title and progress, then only the steps still to do (the next one first, with its own
 *  highlighted button); done steps are counted in the kicker and listed in full in the goal sheet. Compact, so Quick
 *  Race stays in view right under it on a small phone. */
export function roadCard(app: App, g: Goal, run: (a: GoalAction) => void, more: () => void): HTMLElement {
  const st = nextStep(g);
  const left = (g.road ?? []).filter((r) => !r.done).sort((a, b) => (a === st ? -1 : b === st ? 1 : 0));
  return h('section', { class: `rd-card kind-${g.kind}`, 'aria-label': `${goalKicker(g)}: ${g.title}`, 'data-goal': g.key },
    h('button', { class: 'rd-head', 'aria-label': `${g.title}: open the full checklist, reward and other goals`, onclick: more },
      h('div', { class: 'rd-titles' },
        h('small', { class: 'rd-kicker' }, goalKicker(g)),
        h('b', { class: 'rd-title' }, g.title),
        h('span', { class: 'rd-bar', 'aria-hidden': 'true' }, h('i', { style: `width:${Math.round(Math.max(0, Math.min(1, g.progress)) * 100)}%` }))),
      carThumb(app, g.car as CarId | undefined),
      h('span', { class: 'rd-chev', 'aria-hidden': 'true' })),
    h('div', { class: 'rd-list', role: 'list' }, ...left.map((x) => stepRow(x, x === st, run))));
}

// ---------------------------------------------------------------- "Step done" on the result card
// The checklist as last shown or raced toward, per goal: a result that completes a row (or the whole goal) says so,
// and names the next step, so progress is never silent.
const seen = new Map<string, string[]>();
const doneKeys = (g: Goal) => (g.road ?? []).filter((r) => r.done).map((r) => r.label);
/** Remember the checklist as it stands when a race starts (the result card compares against it). */
export function noteRoad(g: Goal | null) { if (g) seen.set(g.key, doneKeys(g)); }

addResultHook({
  slot: 'top',
  render: ({ app, close }) => {
    const s = app.game.state;
    if (s.pendingReveal) return null; // the car itself is the news
    const g = currentGoal(s);
    if (!g || !(g.road ?? []).length) return null;
    const before = seen.get(g.key);
    const now = doneKeys(g);
    if (!before) return null;
    seen.delete(g.key); // said once
    const fresh = now.filter((k) => !before.includes(k));
    if (!fresh.length) return null;
    const total = (g.road ?? []).length;
    const st = nextStep(g);
    const run = (a: GoalAction) => { close(); void import('./goalCard').then((m) => m.runGoalAction(app, a)); };
    return h('div', { class: 'rd-done', role: 'status' },
      h('span', { class: 'rd-done-ico', 'aria-hidden': 'true' }, icon('check')),
      h('span', { class: 'rd-body' },
        h('b', {}, `Step done: ${fresh.join(' · ')}`),
        h('small', {}, `${g.title} · ${now.length} of ${total} done${st ? ` · next: ${st.label}` : ''}`)),
      st?.action ? h('button', { class: 'btn sm', onclick: () => run(st.action!) }, icon(actIcon(st.action)), st.cta) : null);
  },
});
