// Rival Chapters UI (1.26, RACEFLOW): the "Next rival" card at the top of the Race menu (the rival, the prize, Practice
// and Race), the intro card before each chapter race, the chapters list, the part pick after race 2, and the chapter
// block on the result card (registered through src/ui/resultHooks.ts). Rules: src/core/chapters.ts.
import './css/chapters.css';
import * as CH from '../core/chapters';
import * as RR from '../core/rivalRuns';
import { masteryResultLines } from '../core/mastery';
import type { GameState } from '../core/state';
import type { RaceOutcome } from '../core/race';
import { carsText, raceId, type Chapter } from '../data/chapters';
import { artOf, rivalCarModel, rivalLook } from '../data/rivalCars';
import type { RivalRun } from '../data/rivalRuns';
import { CarId, FAMILIES, Family, RIVALS, TRACKS, carById, eventById } from '../data/tables';
import { drawCar, type CarStyle } from '../render/car';
import type { App } from './app';
import { competitionSummary } from './contracts';
import { h } from './dom';
import { openFitParts } from './fit';
import { icon } from './icons';
import { addResultHook } from './resultHooks';
import { openRivalBrief } from './rivalRuns';

/** How the Race menu starts a chapter race (RaceView.startChapter): the intro card first if not seen yet. */
interface Starter { startChapter(runId: string, car: CarId, opts?: { practice?: boolean; skipIntro?: boolean }): void; focusEvent(id: string, o?: { events?: boolean }): void }
const starter = (app: App) => app.views.race as unknown as Starter;
/** Go to the Race tab (if needed) and start a chapter race there. */
export function goChapter(app: App, runId: string, car: CarId, opts: { practice?: boolean; skipIntro?: boolean } = {}) {
  if (app.route !== 'race') app.go('race');
  starter(app).startChapter(runId, car, opts);
}

/** A small side view of the rival's own car (their look and paint). Art that is not ready leaves it blank. */
export function rivalThumb(rivalId: string, w = 112, hgt = 44): HTMLCanvasElement {
  const r = RIVALS[rivalId];
  const cv = h('canvas', { class: 'ch-thumb', width: w * 2, height: hgt * 2, 'aria-hidden': 'true', style: `width:${w}px;height:${hgt}px` });
  try {
    const ctx = cv.getContext('2d');
    if (ctx && r) {
      ctx.scale(2, 2);
      const lk = rivalLook(r.look);
      drawCar(ctx, artOf(r), 4, hgt * 0.9, w - 8, { paint: r.paint, trim: lk?.trim ?? carById(r.car).trim, style: lk?.style as CarStyle | undefined, shadow: false });
    }
  } catch { /* art not ready: the card reads fine without it */ }
  return cv;
}

const stepPips = (done: number, cur: number) => h('span', { class: 'ch-pips', 'aria-hidden': 'true' },
  ...[0, 1, 2].map((i) => h('i', { class: i < done ? 'on' : i === cur ? 'now' : '' })));

/** The prize line for a chapter race (what winning it pays). */
function prizeLine(run: RivalRun, ch: Chapter): string {
  const p = run.prize;
  if (p.kind === 'none') return `Opens race ${run.series!.step + 1} · chapter prize: ${RR.prizeText(ch.finale)}`;
  if (p.kind === 'pick') return `Your pick: a T${p.tier} Engine, Tires or Turbo`;
  return RR.prizeText(p);
}

/** The Race menu's top card: the next rival in a Rival Chapter with the prize up front, and Practice / Race. With no
 *  chapter open, the next named rival on the main route (the boss race, one tap away) and when chapters open. */
export function nextRivalCard(app: App): HTMLElement | null {
  const s = app.game.state;
  const v = CH.featuredChapter(s);
  if (!v) return fallbackCard(app);
  const ch = v.ch;
  const rv = RIVALS[ch.rival];
  if (v.pickPending) {
    return h('section', { class: 'ch-card pick', 'aria-label': `${ch.name}: pick your part`, 'data-chapter': ch.id },
      h('div', { class: 'feat-label' }, 'Next rival', h('span', { class: 'ch-of' }, ` · ${ch.name}`)),
      h('p', { class: 'ch-status' }, `You beat ${rv.name.split(' ')[0]} in race 2. Pick your part:`),
      pickBlock(app, ch, v.car ?? s.activeCar, () => app.views.race.show()));
  }
  const run = v.next!;
  const car = v.car!;
  const step = run.series!.step;
  const rec = RR.runRecord(s, run.id);
  const counts = CH.countsForPinned(s, run);
  return h('section', { class: 'ch-card', 'aria-label': `Next rival: ${rv.name}, ${ch.name} race ${step} of 3`, 'data-chapter': ch.id, 'data-run': run.id },
    h('div', { class: 'ch-top' },
      h('div', { class: 'ch-who' },
        h('div', { class: 'feat-label' }, 'Next rival', h('span', { class: 'ch-of' }, ` · ${ch.name}`)),
        h('button', { class: 'ch-name', 'aria-label': `${rv.name}: about this chapter`, onclick: () => openChapterIntro(app, run.id, car) }, rv.name),
        h('small', { class: 'ch-car' }, rivalCarModel(rv))),
      rivalThumb(ch.rival)),
    h('div', { class: 'ch-race' },
      stepPips(v.done, step - 1),
      h('b', {}, `Race ${step} of 3 · ${run.name}`),
      h('span', { class: 'tag ch-twist' }, ch.races[step - 1].twist),
      counts ? h('span', { class: 'tag mastery', title: `Counts for your pinned goal: ${counts}` }, '◆ ', counts) : null),
    h('div', { class: 'ch-prize' }, icon('trophy'), h('span', {}, prizeLine(run, ch))),
    rec.tries ? h('small', { class: 'ch-tries' }, `${rec.tries} ${rec.tries === 1 ? 'try' : 'tries'}${rec.bestGap !== null ? ` · closest ${rec.bestGap >= 0 ? 'win' : 'finish'} ${Math.abs(rec.bestGap).toFixed(2)} s ${rec.bestGap >= 0 ? 'ahead' : 'behind'}` : ''}`) : null,
    h('div', { class: 'ch-btns' },
      h('button', { class: 'btn ch-practice', 'aria-label': `Practice ${run.name}: wider boost zones, nothing counted`, onclick: () => goChapter(app, run.id, car, { practice: true }) }, h('span', { class: 'stack' }, 'Practice', h('small', {}, 'nothing counted'))),
      h('button', { class: 'btn ch-go', 'aria-label': `Race ${rv.name}: ${run.name} in your ${carById(car).model}`, onclick: () => goChapter(app, run.id, car) }, icon('flag'), h('span', { class: 'stack' }, 'Race', h('small', {}, carById(car).model))),
      ((won) => h('button', { class: 'btn ch-all', 'aria-label': `All chapters: ${won} of ${CH.CHAPTERS.length} won`, onclick: () => openChapters(app) },
        h('span', { class: 'stack' }, 'All chapters', h('small', {}, `${won}/${CH.CHAPTERS.length} won`))))(CH.CHAPTERS.filter((c) => CH.chapterView(s, c).complete).length)));
}

/** 1.28 hub art: one small drawing per rival (or car), kept and reused, so a menu rebuild never redraws it. */
const thumbs = new Map<string, HTMLCanvasElement>();
export function cachedThumb(key: string, make: () => HTMLCanvasElement): HTMLCanvasElement {
  let c = thumbs.get(key);
  if (!c) { c = make(); thumbs.set(key, c); }
  return c;
}

/** The car you race in a chapter race, drawn in its own paint (art that is not ready leaves it blank). */
function carArt(app: App, car: CarId, w = 120, hgt = 48): HTMLCanvasElement {
  const cv = h('canvas', { class: 'ch-thumb ch-mycar', width: w * 2, height: hgt * 2, 'aria-hidden': 'true', style: `width:${w}px;height:${hgt}px` });
  try {
    const ctx = cv.getContext('2d');
    const cls = carById(car);
    if (ctx) { ctx.scale(2, 2); drawCar(ctx, car, 4, hgt * 0.9, w - 8, { paint: app.game.state.paints[car] ?? cls.paint, trim: cls.trim, shadow: false }); }
  } catch { /* art not ready */ }
  return cv;
}

/** 1.28 The Race Hub row for Rival Chapters: the rival, "Race 1 of 3" and one action, Continue, which opens the
 *  chapter view (the rival, stage progress, your car, Practice and Race). Before chapters open: the route's next rival
 *  (Show opens that race in Events) or what opens the first chapter. */
export function chapterRow(app: App): HTMLElement | null {
  const s = app.game.state;
  const v = CH.featuredChapter(s);
  const row = (o: { label: string; status: string; act: string; art?: HTMLElement | null; data?: Record<string, string>; run: () => void }) =>
    h('button', { class: `ux-row gold rh-row rh-chapter${o.art ? ' has-art' : ''}`, 'aria-label': `Rival Chapters: ${o.status}. ${o.act}`, onclick: o.run, ...(o.data ?? {}) },
      h('span', { class: 'ux-ico' }, icon('trophy')),
      h('span', { class: 'ux-txt' }, h('b', {}, o.label), h('span', {}, o.status)),
      h('span', { class: 'rh-side' }, o.art ?? null, h('span', { class: 'rh-act' }, o.act, h('span', { class: 'ux-chev', 'aria-hidden': 'true' }))));
  if (!v) {
    if (s.stats.races < 3) return null; // the first races keep the hub to Quick Race and Events
    const nr = competitionSummary(s)?.nextRival;
    const lockedCh = CH.nextLockedChapter(s);
    if (nr?.eventId) return row({ label: 'Next rival', status: `${nr.name}${nr.ready ? ' · ready' : ''}${nr.prize ? ` · ${nr.prize}` : ''}`, act: 'Show', run: () => starter(app).focusEvent(nr.eventId!, { events: true }) });
    if (lockedCh) return row({ label: 'Rival Chapters', status: `Opens with the ${carById(lockedCh.ch.opens).model}`, act: 'View', run: () => openChapters(app) });
    return null;
  }
  const ch = v.ch;
  const rv = RIVALS[ch.rival];
  const art = cachedThumb(`rv:${ch.rival}`, () => rivalThumb(ch.rival, 92, 36));
  if (v.pickPending) {
    return row({ label: 'Rival Chapters', status: `${rv.name} · pick your part`, act: 'Pick', art, data: { 'data-chapter': ch.id }, run: () => openPick(app, ch, v.car ?? s.activeCar) });
  }
  const run = v.next!;
  return row({ label: 'Rival Chapters', status: `${rv.name} · Race ${run.series!.step} of 3`, act: 'Continue', art, data: { 'data-chapter': ch.id, 'data-run': run.id }, run: () => openChapterIntro(app, run.id, v.car!) });
}

/** The part pick after race 2, as its own sheet (from the hub row). */
function openPick(app: App, ch: Chapter, car: CarId) {
  const rv = RIVALS[ch.rival];
  app.sheet((close) => h('div', { class: 'pit ch-intro', 'aria-label': `${ch.name}: pick your part` },
    h('button', { class: 'btn sm close', onclick: close }, 'Close'),
    h('div', { class: 'ch-kicker' }, `Rival Chapter · ${ch.name}`),
    h('h2', {}, rv.name),
    h('p', { class: 'ch-status' }, `You beat ${rv.name.split(' ')[0]} in race 2. Pick your part:`),
    pickBlock(app, ch, car, close)));
}

/** No chapter open: the main route's next named rival (from the competition summary) and when chapters start. */
function fallbackCard(app: App): HTMLElement | null {
  const s = app.game.state;
  if (s.stats.races < 3) return null; // the first races keep the page to Quick Race and Events
  const nr = competitionSummary(s)?.nextRival;
  const lockedCh = CH.nextLockedChapter(s);
  if (!nr && !lockedCh) return null;
  return h('section', { class: 'ch-card route', 'aria-label': nr ? `Next rival: ${nr.name}` : 'Rival Chapters' },
    h('div', { class: 'feat-label' }, nr ? (nr.ready ? 'Next rival · ready' : 'Next rival') : 'Rival Chapters'),
    nr ? h('b', { class: 'ch-name static' }, nr.name) : null,
    nr?.prize ? h('div', { class: 'ch-prize' }, icon('trophy'), h('span', {}, nr.prize)) : null,
    lockedCh ? h('small', { class: 'ch-tries' }, `Rival Chapters open with the ${carById(lockedCh.ch.opens).model}: three races against ${RIVALS[lockedCh.ch.rival].name}.`) : null,
    nr?.eventId ? h('div', { class: 'ch-btns' }, h('button', { class: 'btn ch-go', onclick: () => starter(app).focusEvent(nr.eventId!, { events: true }) }, icon('flag'), 'Show the race')) : null);
}

/** The part pick after race 2: three buttons, each with what it does on your car now. */
export function pickBlock(app: App, ch: Chapter, car: CarId, after: () => void): HTMLElement {
  const s = app.game.state;
  const usable = s.owned.includes(car) ? car : s.activeCar;
  const opts = CH.pickOptions(s, ch, usable);
  return h('div', { class: 'ch-pick', role: 'group', 'aria-label': 'Pick one part' },
    ...opts.map((o) => h('button', {
      class: `ch-pick-opt${o.gain ? ' gain' : ''}`, 'data-family': o.family,
      onclick: () => {
        const ev = app.game.chapterPick(ch.id, o.family as Family, usable);
        if (ev.some((e) => e.type === 'invalid')) return;
        app.toast(`T${o.tier} ${FAMILIES[o.family].name} is on your bench`, o.gain ? { label: 'Fit it', run: () => openFitParts(app, usable, o.family) } : undefined);
        after();
      },
    }, h('b', {}, `T${o.tier} ${FAMILIES[o.family].name}`), h('small', {}, o.text))));
}

/** The intro card before a chapter race (shown once per race; the rival's name on the Next rival card opens it again). */
export function openChapterIntro(app: App, runId: string, car: CarId, onRace?: (practice: boolean) => void) {
  const ch = CH.chapterOfRun(runId);
  const run = RR.rivalRunById(runId);
  if (!ch || !run) return;
  const step = run.series!.step;
  const rv = RIVALS[ch.rival];
  const race = ch.races[step - 1];
  const ev = eventById(run.event);
  const go = (practice: boolean) => { if (onRace) onRace(practice); else goChapter(app, runId, car, { practice, skipIntro: true }); };
  // 1.28 the chapter view (from the hub's Continue, and before a race's first start): the rival, stage progress, the
  // car you will race (required by the chapter's car rule), Practice and Race; every chapter one tap below
  const s = app.game.state;
  const v = CH.chapterView(s, ch);
  const rec = RR.runRecord(s, run.id);
  const counts = CH.countsForPinned(s, run);
  const ruled = run.cars.length > 0;
  const won = CH.CHAPTERS.filter((c) => CH.chapterView(s, c).complete).length;
  app.sheet((close) => h('div', { class: 'pit ch-intro', 'aria-label': `${rv.name}: ${run.name}` },
    h('button', { class: 'btn sm close', onclick: close }, 'Close'),
    h('div', { class: 'ch-kicker' }, `Rival Chapter · ${ch.name}`),
    h('div', { class: 'ch-intro-head' },
      rivalThumb(ch.rival, 120, 48),
      h('div', {}, h('h2', {}, rv.name), h('small', {}, rivalCarModel(rv)))),
    h('div', { class: 'ch-race ch-stage' },
      stepPips(v.done, step - 1),
      h('b', {}, `Race ${step} of 3 · ${run.name}`),
      h('span', { class: 'tag ch-twist' }, race.twist),
      counts ? h('span', { class: 'tag mastery', title: `Counts for your pinned goal: ${counts}` }, '◆ ', counts) : null),
    rec.tries ? h('small', { class: 'ch-tries' }, `${rec.tries} ${rec.tries === 1 ? 'try' : 'tries'}${rec.bestGap !== null ? ` · closest ${rec.bestGap >= 0 ? 'win' : 'finish'} ${Math.abs(rec.bestGap).toFixed(2)} s ${rec.bestGap >= 0 ? 'ahead' : 'behind'}` : ''}`) : null,
    h('p', { class: 'ch-who-line' }, rv.line),
    step === 1 ? h('p', { class: 'ch-lines' }, ch.intro[0], ' ', ch.intro[1]) : null,
    h('p', { class: 'rr-taunt' }, race.line),
    h('div', { class: 'ch-yourcar', 'aria-label': `You race the ${carById(car).model}` },
      carArt(app, car, 108, 42),
      h('div', {}, h('small', {}, ruled ? 'Car rule · you race' : 'You race'), h('b', {}, carById(car).model),
        ruled ? h('small', {}, `Allowed: ${carsText(run.cars)}`) : null)),
    h('div', { class: 'rr-facts' },
      fact('To win', `${race.twist}: ${run.goal}`),
      fact('Course', `${TRACKS[ev.track].name} · ${TRACKS[ev.track].course}`),
      fact('Rules', `${carsText(run.cars)} · ${run.nitro} nitro · one on one · no cash or Rep`),
      fact('Prize', prizeLine(run, ch))),
    h('button', { class: 'linkish ch-alllink', onclick: () => { close(); openChapters(app); } }, `All chapters · ${won}/${CH.CHAPTERS.length} won`),
    h('div', { class: 'pit-actions' },
      h('button', { class: 'btn', onclick: () => { close(); openRivalBrief(app, runId, (id, c) => goChapter(app, id, c, { skipIntro: true }), car); } }, h('span', { class: 'stack' }, 'Car & parts', h('small', {}, carById(car).model))),
      h('button', { class: 'btn', onclick: () => { close(); go(true); } }, h('span', { class: 'stack' }, 'Practice', h('small', {}, 'wider boost zones'))),
      h('button', { class: 'btn primary ch-intro-go', onclick: () => { close(); go(false); } }, icon('flag'), 'Race'))));
}
const fact = (k: string, v: string) => h('div', { class: 'fact' }, h('small', {}, k), h('span', {}, v));

/** Every chapter: progress, the prize ahead, and the next race (or what opens it). */
export function openChapters(app: App) {
  app.sheet((close) => {
    const s = app.game.state;
    return h('div', { class: 'pit ch-list-sheet' },
      h('button', { class: 'btn sm close', onclick: close }, 'Close'),
      h('h2', {}, 'Rival Chapters'),
      h('p', { class: 'd' }, 'Three races against one rival, each won a different way. Race 2 pays a part you pick; the finale pays the chapter prize. Optional, no cash or Rep, retry any time.'),
      ...CH.CHAPTERS.map((c) => {
        const v = CH.chapterView(s, c);
        const rv = RIVALS[c.rival];
        return h('div', { class: `ch-row${v.open ? '' : ' locked'}${v.complete ? ' done' : ''}`, 'data-chapter': c.id },
          h('div', { class: 'ch-row-main' },
            h('b', {}, c.name),
            h('small', {}, `${rv.name} · ${c.stage} · ${v.open ? `${v.done}/3 won` : v.lockedWhy}`),
            h('small', { class: 'ch-row-prize' }, `${v.complete ? 'Won' : 'Prize'}: ${RR.prizeText(c.finale)}${v.picked ? ` · picked ${FAMILIES[v.picked].name}` : ''}`),
            v.pickPending ? pickBlock(app, c, v.car ?? s.activeCar, () => { close(); openChapters(app); }) : null),
          v.open && v.next && v.car ? h('button', { class: 'btn sm', onclick: () => { close(); goChapter(app, v.next!.id, v.car!); } }, `Race ${v.next.series!.step}`)
            : v.complete ? h('button', { class: 'btn sm', onclick: () => { close(); openRivalBrief(app, raceId(c, 2), (id, car) => goChapter(app, id, car, { skipIntro: true })); } }, 'Replay') : null);
      }));
  });
}

// ---------------- the result card ----------------

/** The chapter block under the result headline: progress, the pick, the next race, or help after a loss. */
function chapterResultBlock(app: App, close: () => void, outcome: RaceOutcome | undefined): HTMLElement | null {
  const s = app.game.state;
  const rr = app.game.rivalRunResult;
  if (!rr) return null;
  const ch = CH.chapterOfRun(rr.runId);
  if (!ch) return null;
  const v = CH.chapterView(s, ch);
  const step = RR.rivalRunById(rr.runId)!.series!.step;
  const head = h('div', { class: 'ch-res-head' }, stepPips(v.done, v.next ? v.next.series!.step - 1 : 3), h('b', {}, `${ch.name} · race ${step} of 3`));
  const go = (id: string, practice = false) => { close(); goChapter(app, id, rr.car, { practice, skipIntro: !practice && CH.seenIntro(app.game.state, id) }); };
  const out = h('section', { class: `ch-res${rr.judgement.met && !rr.practice ? ' won' : ''}`, 'aria-label': `${ch.name} progress` }, head);
  // (a practice run's Race for real / Practice again buttons are the result card's own: src/ui/results.ts)
  if (rr.practice) {
    out.append(h('p', {}, rr.judgement.met ? 'You’d have won it. Now race it for real.' : 'Nothing counted: try it again or race it for real.'));
    return out;
  }
  if (rr.prized) {
    if (step === 2 && v.pickPending) {
      const slot = h('div', {});
      const fill = () => {
        const now = CH.chapterView(app.game.state, ch);
        slot.replaceChildren(now.pickPending ? h('p', {}, 'Pick your part:') : h('p', { class: 'ch-picked' }, `✓ ${now.picked ? FAMILIES[now.picked].name : 'Part'} picked: it is on your bench`),
          ...[now.pickPending ? pickBlock(app, ch, rr.car, fill) : nextButton(now)].filter((x): x is HTMLElement => !!x));
      };
      const nextButton = (now: CH.ChapterView) => now.next ? h('button', { class: 'btn ch-go', onclick: () => go(now.next!.id) }, icon('flag'), `Finale · ${now.next.name}`) : null;
      fill();
      out.append(slot);
    } else if (step === 3) {
      out.append(h('p', { class: 'rr-taunt' }, ch.outro), h('p', {}, `Chapter won: ${RR.prizeText(ch.finale)}.`));
      const nextCh = CH.featuredChapter(app.game.state);
      if (nextCh && nextCh.ch.id !== ch.id && nextCh.next) out.append(h('small', { class: 'ch-tries' }, `Next rival: ${RIVALS[nextCh.ch.rival].name} · ${nextCh.ch.name}`));
    } else if (v.next) {
      out.append(h('div', { class: 'ch-btns' }, h('button', { class: 'btn ch-go', onclick: () => go(v.next!.id) }, icon('flag'), h('span', { class: 'stack' }, `Race ${v.next.series!.step} · ${v.next.name}`, h('small', {}, ch.races[v.next.series!.step - 1].twist)))));
    }
  } else if (!rr.judgement.met) {
    const help = CH.chapterHelp(s, rr.runId, rr.car, outcome, false, rr.judgement.ahead);
    if (help && help.level >= 2) {
      out.append(h('p', { class: 'ch-help' }, help.text),
        h('div', { class: 'ch-btns' },
          help.part?.owned ? h('button', { class: 'btn', onclick: () => { close(); openFitParts(app, help.part!.car, help.part!.family); } }, icon('fit'), `Fit ${FAMILIES[help.part.family].name}`) : null,
          help.practice ? h('button', { class: 'btn', onclick: () => go(rr.runId, true) }, 'Practice') : null,
          help.otherCar ? h('button', { class: 'btn', onclick: () => { close(); goChapter(app, rr.runId, help.otherCar!, { skipIntro: true }); } }, `Race in the ${carById(help.otherCar).model.split(' ')[0]}`) : null));
    }
  }
  // a chapter race counts for Car Mastery like any live race: the lines it moved
  if (outcome && !rr.practice) {
    try {
      const lines = masteryResultLines(s, outcome).slice(0, 2);
      if (lines.length) out.append(h('ul', { class: 'res-mastery' }, ...lines.map((m) => h('li', { class: m.done ? 'done' : '' }, h('span', { class: 'mi', 'aria-hidden': 'true' }, m.done ? '✓' : '◆'), m.text))));
    } catch { /* mastery lines are optional here */ }
  }
  return out;
}

addResultHook({ slot: 'top', render: (c) => {
  const rr = c.app.game.rivalRunResult;
  if (!rr || rr.raceId !== c.result.raceId || !CH.chapterOfRun(rr.runId)) return null;
  return chapterResultBlock(c.app, c.close, c.outcome);
} });

/** Used by the Race menu: whether a chapter run should show its intro card before racing. */
export const needsIntro = (s: GameState, runId: string) => !!CH.chapterOfRun(runId) && !CH.seenIntro(s, runId);
