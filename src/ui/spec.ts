// Spec Challenge UI (1.26, RACEFLOW): the featured card on the Race menu, the challenge sheet (loaner, medal times and
// rewards, the archive), the result card (results.ts hands a Spec run to specResultCard) and its medal block,
// registered as a 'top' result hook. Rules: src/core/spec.ts.
import './css/spec.css';
import * as SP from '../core/spec';
import type { LastResult } from '../core/state';
import { SPEC_CHALLENGES, type SpecChallenge } from '../data/spec';
import { TRACKS, carById } from '../data/tables';
import { mph } from '../core/units';
import type { App } from './app';
import { h } from './dom';
import { icon } from './icons';
import { addResultHook, renderResultHooks, type ResultHookCtx } from './resultHooks';
import { drawCar } from '../render/car';
import { cachedThumb } from './chapters';
import type { ResultOpts } from './results';

interface SpecStarter { startSpec(id: string): void; startQuickRace(): void }
const starter = (app: App) => app.views.race as unknown as SpecStarter;
/** Start a challenge from anywhere (the Race tab hosts the race). */
export function goSpec(app: App, id: string) {
  if (app.route !== 'race') app.go('race');
  starter(app).startSpec(id);
}

const KEYS = ['bronze', 'silver', 'gold'] as const;
/** Bronze · Silver · Gold times, your medal lit. */
function medalRow(c: SpecChallenge, medal: number, compact = false): HTMLElement {
  return h('div', { class: `sp-medals${compact ? ' compact' : ''}`, 'aria-label': `Medal times: bronze ${c.medals.bronze.toFixed(2)}, silver ${c.medals.silver.toFixed(2)}, gold ${c.medals.gold.toFixed(2)} seconds` },
    ...KEYS.map((k, i) => h('span', { class: `sp-medal${medal >= i + 1 ? ' won' : ''}` },
      h('span', { class: `medal-ico m${i + 1}`, 'aria-hidden': 'true' }), h('b', { class: 'num' }, c.medals[k].toFixed(2)))));
}
const loanerBits = (c: SpecChallenge) => [carById(c.car).model, `T${Math.min(c.tier, carById(c.car).cap)} parts`, c.nitro ? `${c.nitro} nitro` : 'no nitro'];
const loanerLine = (c: SpecChallenge) => loanerBits(c).join(' · ');

/** The Race menu card: this week's challenge, the loaner, medal times, your best, and Race. */
export function specCard(app: App, now = Date.now()): HTMLElement {
  const c = SP.featuredSpec(now);
  const rec = SP.specRecord(app.game.state, c.id);
  const arch = SP.specArchive(now).length;
  const nx = SP.nextMedal(c, rec.medal);
  return h('section', { class: 'sp-card', 'aria-label': `Spec Challenge: ${c.name}`, 'data-spec': c.id },
    h('div', { class: 'sp-head' },
      h('div', { class: 'grow' },
        h('div', { class: 'feat-label' }, 'Spec Challenge', h('span', { class: 'sp-week' }, ' · this week')),
        h('b', { class: 'sp-name' }, c.name),
        h('span', { class: 'tag sp-twist' }, c.twist),
        h('small', { class: 'sp-loaner' }, ...loanerBits(c).map((b, i) => h('span', { class: 'nw' }, i ? ` · ${b}` : `Loaner ${b}`))))),
    medalRow(c, rec.medal, true),
    h('small', { class: 'sp-status' }, rec.tries ? `Best ${rec.best !== null ? `${rec.best.toFixed(2)} s` : '—'}${nx ? ` · ${nx.name} at ${nx.time.toFixed(2)} s` : ' · Gold won'}` : 'Same car and setup for everyone: your garage does not count.'),
    h('div', { class: 'sp-btns' },
      h('button', { class: 'btn sp-go', 'aria-label': `Race the Spec Challenge ${c.name} in the loaner ${carById(c.car).model}`, onclick: () => goSpec(app, c.id) }, icon('flag'), h('span', { class: 'stack' }, rec.tries ? 'Retry' : 'Race', h('small', {}, carById(c.car).model))),
      h('button', { class: 'btn sp-more', onclick: () => openSpec(app, c.id) }, h('span', { class: 'stack' }, 'Details', h('small', {}, arch ? `${arch} in the archive` : 'Medal times')))));
}

/** 1.28 The Race Hub row: this week's challenge, its loaner (drawn) and one action, which opens the challenge sheet
 *  (the loaner, medal times, Race). */
export function specRow(app: App, now = Date.now()): HTMLElement {
  const c = SP.featuredSpec(now);
  const rec = SP.specRecord(app.game.state, c.id);
  const nx = SP.nextMedal(c, rec.medal);
  const model = carById(c.car).model;
  const status = rec.tries ? (nx ? `Best ${rec.best !== null ? `${rec.best.toFixed(2)} s` : '—'} · ${nx.name} at ${nx.time.toFixed(2)} s` : 'Gold won') : `Loaner ${model}`;
  const art = cachedThumb(`loaner:${c.car}`, () => loanerArt(c, 92, 36));
  return h('button', { class: 'ux-row cyan rh-row rh-spec has-art', 'data-spec': c.id, 'aria-label': `Spec Challenge: ${c.name} in the loaner ${model}. ${status}. Open the challenge`, onclick: () => openSpec(app, c.id) },
    h('span', { class: 'ux-ico' }, icon('test')),
    h('span', { class: 'ux-txt' }, h('b', {}, 'Spec Challenge'), h('span', {}, `${c.name} · ${status}`)),
    h('span', { class: 'rh-side' }, art, h('span', { class: 'rh-act' }, rec.tries ? 'Retry' : 'View', h('span', { class: 'ux-chev', 'aria-hidden': 'true' }))));
}

/** The loaner, drawn in its stock paint (art that is not ready leaves it blank). */
function loanerArt(c: SpecChallenge, w: number, hgt: number): HTMLCanvasElement {
  const cv = h('canvas', { class: 'ch-thumb sp-loaner-art', width: w * 2, height: hgt * 2, 'aria-hidden': 'true', style: `width:${w}px;height:${hgt}px` });
  try {
    const ctx = cv.getContext('2d');
    const cls = carById(c.car);
    if (ctx) { ctx.scale(2, 2); drawCar(ctx, c.car, 4, hgt * 0.9, w - 8, { paint: cls.paint, trim: cls.trim, shadow: false }); }
  } catch { /* art not ready */ }
  return cv;
}

/** A challenge in full: the loaner, the one thing it varies, medal times and what each pays, your best; then the
 *  archive (earlier challenges, still playable) and next week's. */
export function openSpec(app: App, id: string, now = Date.now()) {
  app.sheet((close) => {
    const s = app.game.state;
    const c = SP.specById(id) ?? SP.featuredSpec(now);
    const rec = SP.specRecord(s, c.id);
    const st = SP.loanerStats(c);
    const featured = SP.featuredSpec(now).id === c.id;
    const up = SP.upcomingSpec(now);
    const row = (x: SpecChallenge) => {
      const r = SP.specRecord(s, x.id);
      return h('div', { class: 'sp-arch-row', 'data-spec': x.id },
        h('div', { class: 'grow' }, h('b', {}, x.name), h('small', {}, `${carById(x.car).model} · ${x.twist}`),
          h('small', {}, r.medal ? `${SP.MEDAL_NAME[r.medal]} · best ${r.best?.toFixed(2)} s` : r.tries ? `Best ${r.best?.toFixed(2) ?? '—'} s` : 'Not raced')),
        h('button', { class: 'btn sm', onclick: () => { close(); goSpec(app, x.id); } }, 'Race'));
    };
    const arch = SP.specArchive(now).filter((x) => x.id !== c.id);
    return h('div', { class: 'pit sp-sheet' },
      h('button', { class: 'btn sm close', onclick: close }, 'Close'),
      h('div', { class: 'ch-kicker' }, featured ? 'Spec Challenge · this week' : 'Spec Challenge · archive'),
      h('h2', {}, c.name),
      // 1.28 the loaner up front, before the race: everyone races this car
      h('div', { class: 'ch-yourcar sp-yourcar', 'aria-label': `Loaner: ${carById(c.car).model}` },
        loanerArt(c, 108, 42),
        h('div', {}, h('small', {}, 'Loaner · you race'), h('b', {}, carById(c.car).model), h('small', {}, loanerBits(c).slice(1).join(' · ')))),
      h('p', { class: 'd' }, c.blurb),
      h('div', { class: 'rr-facts' },
        fact('Loaner', `${loanerLine(c)} · ${mph(st.top)} mph top`),
        fact('Rules', 'The same car for everyone: your cash, parts and Tune-ups don’t count'),
        fact('Twist', c.twist),
        fact('Course', `${TRACKS[c.track as keyof typeof TRACKS].name} · ${TRACKS[c.track as keyof typeof TRACKS].course}`),
        fact('Gold ghost', `A gold-pace run (${c.medals.gold.toFixed(2)} s or better) races beside you`),
        fact('Your best', rec.tries ? `${rec.best !== null ? `${rec.best.toFixed(2)} s` : '—'} · ${rec.tries} ${rec.tries === 1 ? 'try' : 'tries'}` : 'Not raced yet')),
      h('h3', {}, 'Medals · each pays once'),
      h('ul', { class: 'sp-rewards' }, ...KEYS.map((k, i) => h('li', { class: rec.paid >= i + 1 ? 'paid' : '' },
        h('span', { class: `medal-ico m${i + 1}`, 'aria-hidden': 'true' }), h('b', { class: 'num' }, `${c.medals[k].toFixed(2)} s`), h('span', {}, rec.paid >= i + 1 ? `✓ ${SP.medalReward(c, i + 1)}` : SP.medalReward(c, i + 1))))),
      h('div', { class: 'pit-actions' }, h('button', { class: 'btn primary', onclick: () => { close(); goSpec(app, c.id); } }, icon('flag'), rec.tries ? 'Retry' : 'Race')),
      arch.length || !featured ? h('h3', {}, 'Archive') : null,
      !featured ? row(SP.featuredSpec(now)) : null,
      ...arch.map(row),
      h('p', { class: 'sp-next' }, `Next week (in ${up.days} day${up.days === 1 ? '' : 's'}): ${up.c.name} · ${carById(up.c.car).model}`),
      h('p', { class: 'wk-rules' }, `A new challenge every Monday (${SPEC_CHALLENGES.length} in the rotation). Works offline.`));
  });
}
const fact = (k: string, v: string) => h('div', { class: 'fact' }, h('small', {}, k), h('span', {}, v));

/** The medal block under the result headline: the medal, any reward paid, and the next target. */
function medalBlock(app: App, r: SP.SpecResult): HTMLElement {
  const c = SP.specById(r.specId)!;
  const rec = SP.specRecord(app.game.state, c.id);
  const nx = SP.nextMedal(c, rec.medal);
  const gap = nx && r.time !== null ? r.time - nx.time : null;
  return h('section', { class: 'sp-res', 'aria-label': 'Medal' },
    medalRow(c, rec.medal),
    r.newMedals.length ? h('p', { class: 'sp-paid' }, `${r.newMedals.map((m) => SP.MEDAL_NAME[m]).join(' + ')}: +${r.scrap} scrap${r.badge ? ` · “${r.badge}” badge` : ''}`) : null,
    h('p', { class: 'sp-target' }, nx ? `${nx.name} at ${nx.time.toFixed(2)} s${gap !== null && gap > 0 ? ` · ${gap.toFixed(2)} s to find` : ''}` : 'Gold won. Chase your best, or try the archive.'));
}

addResultHook({ slot: 'top', render: (c: ResultHookCtx) => {
  const r = c.app.game.specResult;
  return r && r.raceId === c.result.raceId ? medalBlock(c.app, r) : null;
} });

/** The result card for a Spec run (results.ts hands it over), or null for any other race. One primary: Retry. */
export function specResultCard(app: App, r: LastResult, o: ResultOpts): HTMLElement | null {
  const sr = app.game.specResult;
  if (!sr || sr.raceId !== r.raceId) return null;
  const c = SP.specById(sr.specId)!;
  const close = () => o.onClose();
  const hookCtx: ResultHookCtx = { app, result: r, outcome: o.outcome, close };
  const title = sr.medal ? `${SP.MEDAL_NAME[sr.medal]} time` : 'Run complete';
  const vsBest = sr.prevBest !== null && sr.time !== null ? sr.time - sr.prevBest : null;
  return h('div', { class: `card sp-result${sr.newMedals.length ? ' reward' : ''}`, role: 'dialog', 'aria-label': 'Spec Challenge result' },
    h('div', { class: 'res-kicker sp-kick' }, 'Spec Challenge'),
    h('div', { class: `place${sr.medal ? ' p1' : ''}` }, title),
    h('div', { class: 'gap' }, h('span', { class: 'gap-main' }, `${c.name} · ${sr.time !== null ? `${sr.time.toFixed(2)} s` : 'no time'}`),
      h('span', { class: 'gap-sub' }, sr.newBest && sr.prevBest !== null ? `New best · ${Math.abs(vsBest!).toFixed(2)} s quicker` : vsBest !== null ? `Best ${sr.prevBest!.toFixed(2)} s · +${vsBest.toFixed(2)} s` : `Loaner ${carById(c.car).model}`)),
    ...renderResultHooks('top', hookCtx),
    h('div', { class: 'btns' },
      h('button', { class: 'btn primary', onclick: () => { close(); goSpec(app, c.id); } }, icon('flag'), 'Retry'),
      h('button', { class: 'btn', onclick: () => { close(); if (app.route !== 'race') app.go('race'); starter(app).startQuickRace(); } }, 'Quick Race'),
      h('button', { class: 'btn', onclick: close }, 'Done')),
    ...renderResultHooks('body', hookCtx),
    o.extras?.length ? h('details', { class: 'race-more' }, h('summary', {}, icon('compare'), 'Run details'), h('div', { class: 'extras' }, ...o.extras)) : null);
}
