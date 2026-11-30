// 1.16 Race Weekends: UI contract between the Race menu / results (RACEMENU) and the Weekend feature (CONTENT).
// RACEMENU only calls weekendCard / weekendResult; keep those signatures stable. Rules: src/core/weekend.ts.
import './css/weekend.css';
import type { App } from './app';
import { currentGoal } from './contracts'; // 1.27
import { h } from './dom';
import { icon } from './icons';
import * as P from '../core/progression';
import * as WK from '../core/weekend';
import { computeLoadout } from '../core/loadout';
import { RaceSim } from '../core/race';
import { RIVALS, TRACKS, carById, eventById } from '../data/tables';
import { SETUP_ORDER, SetupId, WEEKENDS, WEEKEND_POINTS, CLEAN_ROUND_POINTS, WEEKEND_SETUPS, WeekendDef } from '../data/weekend';

const ord = (n: number) => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;
const pts = (n: number) => `${n} pt${n === 1 ? '' : 's'}`;

/** Open weekends in campaign order, with their state. */
function openWeekends(app: App) {
  const s = app.game.state;
  return WEEKENDS.map((w) => ({ w, run: WK.readWeekend(s, w.id), open: P.eventUnlocked(s, eventById(w.id)) }));
}

/** The weekend to feature: one in progress, else the latest open one not won yet, else the latest open one. */
export function featuredWeekend(app: App): WeekendDef | null {
  const list = openWeekends(app).filter((x) => x.open.ok);
  // 1.27 the weekend your goal car needs comes first, so the card and the goal never point at different weekends
  const g = currentGoal(app.game.state);
  const need = g?.road?.find((r) => r.key === 'weekend' && !r.done && r.action?.kind === 'weekend')?.action;
  const goalWk = need?.kind === 'weekend' ? list.find((x) => x.w.id === need.weekendId) : undefined;
  if (goalWk) return goalWk.w;
  const going = list.find((x) => WK.nextIndex(x.run) > 0 && !x.run.runWon);
  if (going) return going.w;
  const unwon = [...list].reverse().find((x) => !x.run.champion);
  return (unwon ?? list[list.length - 1])?.w ?? null;
}

/** Start a weekend's next round (or a retry of `roundId`) through the Race menu's own live start. */
function race(app: App, id: string) {
  const view = app.views.race as unknown as { startLive?(id: string): void };
  if (app.route !== 'race') app.go('race');
  if (view.startLive) view.startLive(id);
}

function statusLine(app: App, w: WeekendDef): string {
  const s = app.game.state;
  const run = WK.readWeekend(s, w.id);
  const n = WK.nextIndex(run);
  if (n === 0) return run.champion ? `Won before · run it again for the round purses` : `${w.rounds.length} rounds · points carry over`;
  const place = WK.overallPlace(s, w.id, run);
  const table = WK.standings(s, w.id, run);
  const me = table.find((r) => r.me)!;
  const gap = place === 1 ? me.points - (table[1]?.points ?? 0) : table[0].points - me.points;
  const lead = place === 1 ? (gap ? `you lead by ${pts(gap)}` : 'level on points') : `${pts(gap)} behind ${table[0].name}`;
  if (n < w.rounds.length) return `After round ${n} of ${w.rounds.length} · ${ord(place)} · ${lead}`;
  return run.runWon ? `Won · ${pts(me.points)}` : `Finished ${ord(place)} · ${lead} · retry the last round`;
}

/** A compact points table. */
function table(app: App, w: WeekendDef, full = false): HTMLElement {
  const s = app.game.state;
  const run = WK.readWeekend(s, w.id);
  const rows = WK.standings(s, w.id, run);
  return h('ol', { class: `wk-table${full ? ' full' : ''}`, 'aria-label': `${w.name} standings` },
    ...rows.map((r) => h('li', { class: r.me ? 'me' : '' },
      h('span', { class: 'wk-n' }, r.name),
      full ? h('span', { class: 'wk-rounds num' }, ...r.rounds.map((p) => h('i', {}, p === null ? '·' : String(p)))) : null,
      h('b', { class: 'num' }, String(r.points)))));
}

/** Seconds on the next round for the active car with each setup (clean shifts, Perfect boosts: the same yardstick
 *  for all three), measured with the race sim itself. */
let timesCache: { key: string; out: Record<SetupId, number> } | null = null;
function setupTimes(app: App, roundId: string): Record<SetupId, number> {
  const s = app.game.state;
  const car = s.activeCar;
  const lo = computeLoadout(s, car).stats;
  const key = JSON.stringify([roundId, car, lo]);
  if (timesCache?.key === key) return timesCache.out; // three short sims; picking a setup redraws without re-running them
  const out = {} as Record<SetupId, number>;
  for (const id of SETUP_ORDER) {
    const g = WEEKEND_SETUPS[id];
    const sim = new RaceSim({ eventId: roundId, seed: 7, player: { name: 'You', car, stats: { ...lo, top: lo.top * g.top, accel: lo.accel * g.accel, grip: lo.grip * g.grip }, paint: '#fff', perfectMul: carById(car).perfectMul }, nitroCharges: 2, shift: 'clean', rivalShift: P.rivalShiftFor(eventById(roundId)), analysis: false });
    while (!sim.done) {
      const { active } = sim.windowState();
      if (sim.charges > 0 && sim.player.nitroLeft <= 0 && active && !sim.usedWindows.has(active.segIndex)) sim.tapNitro();
      sim.step();
    }
    out[id] = sim.player.finishTime ?? 99;
  }
  timesCache = { key, out };
  return out;
}

/** The card for the Race menu (right under the recommended event). */
export function weekendCard(app: App): HTMLElement | null {
  const w = featuredWeekend(app);
  if (!w) return null;
  const s = app.game.state;
  const run = WK.readWeekend(s, w.id);
  const n = WK.nextIndex(run);
  const next = WK.roundToRace(s, w.id);
  const rd = next ? w.rounds.find((r) => r.id === next)! : null;
  const setup = WEEKEND_SETUPS[WK.setupOf(s, w.id)];
  const others = openWeekends(app).filter((x) => x.open.ok && x.w.id !== w.id).length;
  const reward = run.champion ? 'Reward won' : `Win it: ${WK.rewardText(w.reward)}`;
  return h('section', { class: 'wk-card', 'aria-label': `Race Weekend: ${w.name}`, 'data-weekend': w.id },
    h('div', { class: 'feat-label' }, 'Race Weekend', h('span', { class: 'wk-of' }, ` · ${w.name}`)),
    h('div', { class: 'wk-status' }, statusLine(app, w)),
    h('div', { class: 'wk-reward' }, icon('trophy'), h('span', {}, reward)),
    n > 0 ? table(app, w) : h('p', { class: 'wk-blurb' }, w.blurb),
    rd ? h('div', { class: 'wk-next' },
      h('b', {}, rd.name), h('small', {}, ` · ${TRACKS[rd.track].course}`),
      h('div', { class: 'wk-setup-line' }, `Setup: `, h('b', {}, setup.label), setup.id === rd.setup ? ' (suits this round)' : ` · ${WEEKEND_SETUPS[rd.setup].label} suits this round`)) : null,
    h('div', { class: 'wk-btns' },
      next ? h('button', { class: 'btn wk-go', onclick: () => race(app, w.id) }, icon('flag'), n < w.rounds.length ? (n === 0 ? 'Start round 1' : `Race round ${n + 1}`) : 'Retry last round')
        : h('button', { class: 'btn wk-go', onclick: () => { app.game.restartWeekend(w.id); openWeekend(app, w.id); } }, 'Run it again'),
      h('button', { class: 'btn wk-more', onclick: () => openWeekend(app, w.id) }, 'Setup & standings')),
    others ? h('button', { class: 'linkish wk-others', onclick: () => openWeekendList(app) }, `${others} more weekend${others > 1 ? 's' : ''} open`) : null);
}

/** 1.28 The Race Hub row: the featured weekend and where you stand, one action (the weekend sheet: rounds, setup,
 *  standings and Race; every other weekend one tap below). */
export function weekendRow(app: App): HTMLElement | null {
  const w = featuredWeekend(app);
  if (!w) return null;
  const status = statusLine(app, w);
  return h('button', { class: 'ux-row amber rh-row rh-slim', 'data-weekend': w.id, 'aria-label': `Race Weekend: ${w.name}. ${status}. Open the weekend`, onclick: () => openWeekend(app, w.id) },
    h('span', { class: 'ux-ico' }, icon('trophy')),
    h('span', { class: 'ux-txt' }, h('b', {}, 'Race Weekend'), h('span', {}, `${w.name} · ${status}`)),
    h('span', { class: 'ux-chev', 'aria-hidden': 'true' }));
}

/** One weekend in full: standings by round, the next round, the setup decision (measured for your car), Pit Setup,
 *  race / retry, and the reward. */
export function openWeekend(app: App, id: string) {
  const w = WEEKENDS.find((x) => x.id === id);
  if (!w) return;
  app.sheet((close) => {
    const body = h('div', { class: 'pit wk-sheet', 'aria-label': w.name });
    const build = () => {
      const s = app.game.state;
      const run = WK.readWeekend(s, w.id);
      const n = WK.nextIndex(run);
      const next = WK.roundToRace(s, w.id);
      const rd = next ? w.rounds.find((r) => r.id === next)! : null;
      const lock = P.eventUnlocked(s, eventById(w.id));
      const pick = WK.setupOf(s, w.id);
      const times = rd && lock.ok ? setupTimes(app, rd.id) : null;
      const bestT = times ? Math.min(...Object.values(times)) : 0;
      const retryIdx = n - 1;
      const canRetry = retryIdx >= 0 && !run.runWon && n < w.rounds.length; // the last round is retried by the main button
      const go = (rid: string) => { close(); race(app, rid); };
      body.replaceChildren(...[
        h('button', { class: 'btn sm close', onclick: close }, 'Close'),
        h('h2', {}, w.name),
        h('p', { class: 'd' }, w.blurb),
        h('p', { class: 'wk-status' }, lock.ok ? statusLine(app, w) : `🔒 ${lock.why}`),
        h('div', { class: 'wk-reward' }, icon('trophy'), h('span', {}, run.champion ? `Won: ${WK.rewardText(w.reward)}` : `Win the weekend on points: ${WK.rewardText(w.reward)} (once)`)),
        h('ol', { class: 'wk-rounds-list' }, ...w.rounds.map((r, k) => {
          const res = run.rounds[k];
          return h('li', { class: res ? 'done' : k === n ? 'now' : '' },
            h('b', {}, r.name), h('small', {}, ` · ${TRACKS[r.track].course}`),
            h('div', { class: 'wk-res' }, res ? `${ord(res.place)} · ${pts(res.me)}${res.clean ? ` (clean +${CLEAN_ROUND_POINTS})` : ''} · ${carById(res.car).model}, ${WEEKEND_SETUPS[res.setup].label}${res.tries > 1 ? ` · best of ${res.tries}` : ''}` : r.blurb));
        })),
        n > 0 ? table(app, w, true) : null,
        h('p', { class: 'wk-rules' }, `Points: ${WEEKEND_POINTS.join(' · ')} by place, +${CLEAN_ROUND_POINTS} for a round with every shift clean. Retry the latest round until you race the next: the better result counts, never both.`),
        rd && lock.ok ? h('section', { class: 'wk-setup', 'aria-label': 'Setup for the next round' },
          h('h3', {}, `Setup for ${rd.name.replace(/^Round \d+ · /, '')}`),
          h('p', { class: 'd' }, `Measured for your ${carById(s.activeCar).model} with clean shifts and Perfect boosts:`),
          h('div', { class: 'wk-setups', role: 'radiogroup' }, ...SETUP_ORDER.map((sid) => {
            const g = WEEKEND_SETUPS[sid];
            const t = times![sid];
            return h('button', {
              class: `wk-setup-opt${sid === pick ? ' on' : ''}${t === bestT ? ' best' : ''}`, role: 'radio', 'aria-checked': String(sid === pick),
              onclick: () => { app.game.setWeekendSetup(w.id, sid); build(); },
            }, h('b', {}, g.label), h('small', {}, g.blurb), h('span', { class: 'num' }, `${t.toFixed(2)} s${t === bestT ? ' · fastest' : ` · +${(t - bestT).toFixed(2)}`}`));
          })),
          h('div', { class: 'pit-actions wk-actions' },
            h('button', { class: 'btn', onclick: () => { close(); void import('./pitSetup').then((m) => m.openPitSetup(app, rd.id, { onStart: (eid) => race(app, eid), onAwayToMerge: () => { app.go('garage'); app.toast(`Merge, then come back: ${w.name} keeps your place`, undefined, 5000); } })); } }, icon('pit'), 'Car & parts'),
            h('button', { class: 'btn primary', onclick: () => go(next!) }, icon('flag'), n < w.rounds.length ? `Race ${rd.name.split(' · ')[0].toLowerCase()}` : 'Retry last round'))) : null,
        canRetry ? h('button', { class: 'btn wide', onclick: () => go(w.rounds[retryIdx].id) }, `Retry ${w.rounds[retryIdx].name.split(' · ')[0].toLowerCase()} (best result counts)`) : null,
        !next && lock.ok ? h('button', { class: 'btn wide primary', onclick: () => { app.game.restartWeekend(w.id); build(); } }, 'Run it again (round purses only)') : null,
        h('div', { class: 'wk-field' }, h('small', {}, 'The field'), ...w.field.map((rid) => h('div', {}, h('b', {}, RIVALS[rid].name), ` — ${RIVALS[rid].line}`))),
        // 1.28 every other weekend, one tap away (the hub shows the featured one)
        ((others) => others ? h('button', { class: 'btn wide wk-others', onclick: () => { close(); openWeekendList(app); } }, `All Race Weekends · ${others} more open`) : null)(openWeekends(app).filter((x) => x.open.ok && x.w.id !== w.id).length),
      ].filter((x): x is HTMLElement => !!x));
    };
    build();
    return body;
  });
}

/** Every weekend, open or not, with its state. */
export function openWeekendList(app: App) {
  app.sheet((close) => h('div', { class: 'pit wk-sheet' },
    h('button', { class: 'btn sm close', onclick: close }, 'Close'),
    h('h2', {}, 'Race Weekends'),
    h('p', { class: 'd' }, 'Three rounds each, points carry over. Change setup, car and parts between rounds.'),
    ...openWeekends(app).map(({ w, run, open }) => h('button', { class: `wk-list-row${open.ok ? '' : ' locked'}`, onclick: () => { close(); openWeekend(app, w.id); } },
      h('b', {}, w.name), h('small', {}, open.ok ? statusLine(app, w) : `🔒 ${open.why}`),
      h('span', { class: 'wk-list-reward' }, run.champion ? '✓ Won' : WK.rewardText(w.reward))))));
}

/** For the results screen after a race: if it was a weekend round, the points it scored, the standings line and
 *  the next action. Null for ordinary races. */
export function weekendResult(app: App, eventId: string): { text: string; action?: { label: string; run: () => void } } | null {
  let e;
  try { e = eventById(eventId); } catch { return null; }
  if (!e.roundOf) return null;
  const w = WEEKENDS.find((x) => x.id === e.roundOf)!;
  const info = app.game.state.lastResult?.eventId === eventId ? app.game.state.lastResult.weekend : undefined;
  const s = app.game.state;
  const run = WK.readWeekend(s, w.id);
  const head = info
    ? info.counted
      ? `${w.name} · round ${info.round} of ${info.of}: ${ord(info.place)}, +${pts(info.points)}${info.clean ? ` (clean +${CLEAN_ROUND_POINTS})` : ''}${info.retry ? ' (replaces your earlier result)' : ''}`
      : `${w.name} · round ${info.round}: this retry did not beat your counted result, so the standings stay as they were`
    : `${w.name}`;
  const tail = statusLine(app, w);
  const text = info?.champion ? `${head}. Weekend won!${info.reward ? ` Reward: ${info.reward}.` : ''}` : `${head}. ${tail}.`;
  const n = WK.nextIndex(run);
  if (!run.runWon && n < w.rounds.length) return { text, action: { label: `Round ${n + 1}: setup`, run: () => openWeekend(app, w.id) } };
  return { text, action: { label: 'Standings', run: () => openWeekend(app, w.id) } };
}
