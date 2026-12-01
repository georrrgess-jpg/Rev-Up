// The Race menu. 1.17: two clear choices at the top — **Quick Race** (one tap: a live race in the car you drive on the
// best suitable event, raceSort.quickPick; the label carries through the countdown, the HUD and the result) and
// **Events** (its own page: every named race as a compact card, sorted Recommended · Most Cash · Most Rep on one
// payout basis, src/ui/raceSort.ts; a ◆ tag on races that advance the pinned mastery goal; locked races folded away).
// A tap opens a card's actions; rules, rivals and prizes sit one more tap behind. The page, the open card, the sort
// and each page's scroll are kept across races, rematches, Garage trips and reloads (App.raceCtx, revup:raceSort).
// The crew run (core "Quick Race" before 1.17: simulated in the background for a share of the purse) stays on each
// won event's card as "Crew run". Owned by the mobile UX workstream.
import { carStyle } from '../core/style';
import { rivalCarModel } from '../data/rivalCars';
import type { GameState } from '../core/state';
import type { GameEvent } from '../core/events';
import { computeLoadout, stockRuleLine, stockRuleTag } from '../core/loadout';
import * as P from '../core/progression';
import { mph } from '../core/units';
import { DISTRICTS, FAMILIES, RIVALS, RaceEvent, TRACKS, TUNE_STAGES, carById, eventById, finishStripe, nitroCapFor } from '../data/tables';
import { drawCar } from '../render/car';
import type { App, View } from './app';
import { difficulty, fitStatus } from './benefit';
import { h, ordinal } from './dom';
import { openFitParts } from './fit';
import { RaceScreen } from './raceScreen';
import { openPitSetup } from './pitSetup';
import { rivalRunsSection } from './rivalRuns';
import { chapterRow, needsIntro, openChapterIntro } from './chapters'; // 1.26 Rival Chapters (1.28: one hub row)
import { specRow } from './spec'; // 1.26 Spec Challenge (1.28: one hub row)
import { openJobBoard } from './jobs';
import * as J from '../core/jobs';
import * as RR from '../core/rivalRuns';
import type { CarId } from '../data/tables';
import { competitionSummary, currentGoal, type GoalAction } from './contracts';
import { advancesPinned } from '../core/mastery';
import { openGoalSheet, runGoalAction } from './goalCard';
import { noteRoad, roadCard } from './road'; // 1.27 Road to the goal
import { weekendRow } from './weekend';
import { fadeRemove } from './fx'; // 1.25 the race screen fades out over the menu
import { areasOf, eligibility, eventPay, listEvents, PAY_BASIS, quickPick, raceType, SORTS, sortEvents, stillToWin, type EventPay, type RaceSort } from './raceSort';
import './css/race-menu.css';
import './css/race28.css'; // 1.28 Race Hub
import { heatChip, heatLine } from './heat'; // 1.29 Apex Heat
import { icon } from './icons';
import { onIdle, quietly, sizeCanvas, watchBox, prewarmLayout } from './artCache';

/** 1.14: a stock-class race's part cap (a knockout heat takes its parent's), and what the car's Tune-ups do there. */
const shownCap = (e: RaceEvent) => e.partCap ?? (e.heatOf ? eventById(e.heatOf).partCap : undefined);
const tuneNote = (s: GameState, car: CarId) => {
  const st = s.tune?.[car] ?? 0;
  return st >= TUNE_STAGES ? `the ${carById(car).model} is fully tuned (+${st * 2}%)` : `${st}/${TUNE_STAGES} Tune-up stages on the ${carById(car).model} (+${st * 2}%) — each stage adds 2% here`;
};

const fmtN = (n: number) => n.toLocaleString('en-US');

/** Competitive progress at a glance: the rival ladder, the next rival and prize, a class series, best vs ghost. */
function competitionStrip(s: GameState, jump: (eventId: string) => void): HTMLElement | null {
  const c = competitionSummary(s);
  if (!c) return null;
  const items: HTMLElement[] = [];
  if (c.ladder) items.push(h('div', { class: 'cs-item ladder' }, h('small', {}, c.ladder.label ?? 'Rival ladder'),
    h('b', { class: 'num' }, `${c.ladder.position}/${c.ladder.total}`),
    h('span', { class: 'cs-pips', 'aria-hidden': 'true' }, ...Array.from({ length: Math.min(12, c.ladder.total) }, (_, i) => h('i', { class: i < c.ladder!.position ? 'on' : '' })))));
  // 1.26: the next rival (and its prize) moved to the Next rival card at the top of the page (src/ui/chapters.ts)
  void jump;
  if (c.series) items.push(h('div', { class: 'cs-item series' }, h('small', {}, c.series.name), h('b', { class: 'num' }, `Round ${c.series.round}/${c.series.of}`),
    c.series.points !== undefined ? h('span', {}, `${c.series.points} pts${c.series.leader ? ` · leader ${c.series.leader}` : ''}`) : null));
  if (c.ghost && (c.ghost.text || c.ghost.best)) items.push(h('div', { class: 'cs-item cs-ghost' }, h('small', {}, 'Best vs ghost'),
    h('b', { class: 'num' }, c.ghost.text ?? `${c.ghost.best!.toFixed(2)} s`)));
  if (!items.length) return null;
  return h('section', { class: 'comp-strip', 'aria-label': 'Competition progress' }, ...items);
}

/** Speed-trap thresholds and records are stored in km/h until the stage-2 tables move to mph: show them in mph. */

export class RaceView implements View {
  el: HTMLElement;
  private head: HTMLElement;
  private headCanvas: HTMLCanvasElement;
  private fitBar: HTMLElement;
  /** 1.17 the first page: Quick Race and Events, then the Weekend, what you are working toward, jobs and Rival Runs. */
  private home: HTMLElement;
  /** 1.17 the Events page: every named race, sorted, compact cards that open on a tap (`list`: its scroller). */
  private eventsPane: HTMLElement;
  private evHead: HTMLElement;
  private list: HTMLElement;
  private visible = false;
  private timer = 0;
  /** Pit Setup sent the player to the Garage to merge: reopen it for this event when the Race menu shows again. */
  private pitReturn: string | null = null;
  /** Each page's scroll position, kept across Garage trips, races and rebuilds (a hidden page forgets its own). */
  private scrollAt = { home: 0, events: 0 };
  /** The mode of the last race started here, so a rematch from the result keeps the Quick Race label. */
  private lastStart: { id: string; quick: boolean } | null = null;

  /** The header car's CSS size (watched) and the look last drawn: unchanged art is never redrawn. */
  private headBox: { w: number; h: number };
  private headKey = '';
  /** Play changed what this menu shows since it was last built (it rebuilds in idle time while hidden). */
  private dirty = true;
  private renderedAt = 0;
  private later = quietly(500);

  constructor(private app: App) {
    this.headCanvas = h('canvas', { 'aria-hidden': 'true' });
    this.headBox = watchBox(this.headCanvas, () => this.drawHead());
    this.head = h('div', { class: 'stats' });
    this.fitBar = h('div', { class: 'fitbar' });
    this.home = h('div', { class: 'racelist scroll rm-home' });
    this.evHead = h('div', { class: 'rm-evhead' });
    this.list = h('div', { class: 'racelist scroll rm-evlist' });
    this.eventsPane = h('section', { class: 'rm-events', 'aria-label': 'Events' }, this.evHead, this.list);
    this.el = h('section', { class: 'view race-view', 'aria-label': 'Race' },
      h('div', { class: 'racehead' }, this.headCanvas, this.head, h('span', { style: 'flex:1' }),
        h('button', { class: 'btn sm secondary', 'aria-label': 'Change car in the Showroom', onclick: () => app.go('showroom') }, icon('showroom'), h('span', { class: 'bl' }, 'Change'))),
      this.fitBar,
      this.home,
      this.eventsPane);
    this.applyPage();
  }

  /** The page shown: the Events list or the two choices (kept with the race pick, App.raceCtx.view). */
  private get page(): 'home' | 'events' { return this.app.raceCtx?.view === 'events' ? 'events' : 'home'; }
  private applyPage() {
    const ev = this.page === 'events';
    this.home.hidden = ev;
    this.eventsPane.hidden = !ev;
    this.el.classList.toggle('on-events', ev);
  }
  /** Go to a page, keeping where each one was scrolled. */
  setPage(p: 'home' | 'events') {
    if (this.page === p) return;
    this.keepScroll();
    this.app.setRaceView(p);
    this.applyPage();
    this.restoreScroll();
  }
  private keepScroll() {
    if (!this.visible) return;
    if (!this.home.hidden) this.scrollAt.home = this.home.scrollTop;
    if (!this.eventsPane.hidden) this.scrollAt.events = this.list.scrollTop;
  }
  private restoreScroll() {
    // 1.32 laying out every section is only needed to land a scroll below the top
    if (this.page === 'events') { if (this.scrollAt.events > 0) { this.measureAll(); this.list.scrollTop = this.scrollAt.events; } else if (this.list.scrollTop) this.list.scrollTop = 0; }
    else if (this.scrollAt.home > 0 || this.home.scrollTop) this.home.scrollTop = this.scrollAt.home;
  }

  /** The header car, drawn only when the car, its look or the canvas size changed (sized from the watched box). */
  private drawHead() {
    // never while hidden, and not before the box is known (its observer draws on the first layout, before paint)
    if (!this.visible || !this.headBox.w) return;
    const s = this.app.game.state;
    const cls = carById(s.activeCar);
    const paint = s.paints[s.activeCar];
    const style = carStyle(s, s.activeCar);
    const key = [s.activeCar, paint ?? '', JSON.stringify(style ?? null), this.headBox.w, this.headBox.h].join('|');
    if (key === this.headKey) return;
    const { w, h: hh } = sizeCanvas(this.headCanvas, this.headBox);
    if (w < 4) return;
    this.headKey = key;
    const ctx = this.headCanvas.getContext('2d')!;
    ctx.clearRect(0, 0, w, hh);
    const length = Math.min(w * .83, hh * 1.85);
    drawCar(ctx, s.activeCar, (w - length * 1.06) / 2, hh * .91, length,
      { paint: paint ?? cls.paint, trim: cls.trim, livery: finishStripe(s.activeCar, paint), style });
  }

  /**
   * Off-screen sections of a list skip layout until they scroll near (content-visibility, 1.15). Before a jump or a
   * scroll restore, lay every section out once, so each one's real height is known and the jump lands where it aims.
   */
  private measureAll() {
    for (const el of [this.list, this.home]) {
      el.classList.add('cv-all');
      void el.scrollHeight;
      el.classList.remove('cv-all');
    }
  }

  show() {
    this.visible = true;
    this.applyPage();
    // A first visit builds at once. A changed menu shows its header now and rebuilds the list once the screen has
    // slid in, in idle time (1.15): the tap never waits for a full rebuild.
    if (!this.home.childElementCount) this.render();
    else if (this.dirty || performance.now() - this.renderedAt > 30_000) {
      this.renderHead();
      this.dirty = true;
      setTimeout(() => onIdle(() => { if (this.visible && this.dirty) this.render(); }, { timeout: 400 }), 260);
    } else this.drawHead();
    // 1.25: a hidden screen keeps its scroll position (content-visibility keeps its rendering state), so a scroll
    // restore here only forced a full layout of the menu in the first frame of the slide (~60 ms at 4x CPU). It is
    // needed only when the page changed while hidden (applyPage toggles the panes, which resets their scroll).
    if (this.page !== this.pageAtHide && (this.page === 'events' ? this.scrollAt.events : this.scrollAt.home)) this.restoreScroll();
    if (this.pitReturn && !this.app.busy) {
      const id = this.pitReturn;
      this.pitReturn = null;
      this.openPit(id);
    }
    clearInterval(this.timer);
    // a crew run under way: only its countdown and bar change each second (no rebuild of the whole menu, 1.15)
    this.timer = window.setInterval(() => this.tickQuick(), 1000);
  }
  private tickQuick() {
    const q = this.app.game.state.pendingQuick;
    if (!q) return;
    const left = Math.max(0, Math.ceil((q.endsAt - Date.now()) / 1000));
    const marks = this.el.querySelectorAll<HTMLElement>('[data-q]');
    for (const m of Array.from(marks)) {
      if (m.dataset.q === 'btn') m.textContent = `Crew racing · ${left} s`;
      else if (m.dataset.q === 'note') m.textContent = `Your crew is racing ${eventById(q.eventId).name} · ${left} s left`;
    }
  }
  hide() { this.keepScroll(); this.pageAtHide = this.page; this.visible = false; clearInterval(this.timer); }
  /** The page shown when the menu was hidden (null: rebuilt or never shown since, so its scroll must be restored). */
  private pageAtHide: string | null = null;
  prerender() { if (!this.visible && (this.dirty || !this.home.childElementCount)) this.render(); }
  onEvents(ev: GameEvent[]) {
    if (this.visible) { if (ev.length) this.render(); return; }
    // (any change counts while hidden, event or not: e.g. a car switch in the Showroom emits none)
    // hidden: rebuild once play settles, in idle time, so opening the tab finds it ready (no rebuild on the tap)
    this.dirty = true;
    this.later(() => { if (this.dirty && !this.visible && !this.app.busy) { this.render(); prewarmLayout(this.el, () => !this.visible && !this.app.busy); } });
  }

  /** The car header (name, top speed, nitro): cheap, so a screen change shows the right car at once. */
  private renderHead() {
    const s = this.app.game.state;
    const cls = carById(s.activeCar);
    const lo = computeLoadout(s);
    this.head.replaceChildren(h('strong', {}, cls.model),
      h('div', { class: 'head-stats' }, h('span', {}, `${mph(lo.stats.top)} mph top`), h('span', { 'aria-label': `Nitro ${s.nitro} of ${nitroCapFor(s.upgrades.nitroTank)}` }, icon('nitro'), `${s.nitro}/${nitroCapFor(s.upgrades.nitroTank)}`)));
    this.drawHead();
  }

  /** 1.17 The Quick Race event: the best suitable race for the car you drive (raceSort.quickPick), else the pick. */
  quickEvent(): RaceEvent {
    const s = this.app.game.state;
    const rate = (e: RaceEvent) => ({ easy: 1.1, even: 1, solo: 1, tough: 0.93, vtough: 0.85 } as Record<string, number>)[difficulty(s, e).cls] ?? 1;
    return quickPick(s, { rate, advances: (e) => !!safeAdvances(s, e.id) }) ?? P.recommendedEvent(s);
  }

  render() {
    if (!this.visible) this.pageAtHide = null; // a rebuild while hidden resets the panes' scroll
    const s = this.app.game.state;
    this.dirty = false;
    this.renderedAt = performance.now();
    const cls = carById(s.activeCar);
    this.renderHead();
    this.applyPage();

    // Empty or improvable slots: say so before the player races, with the one action that fixes it (a quiet tool:
    // the screen's one primary action is the Quick Race button).
    const fs = fitStatus(s);
    const fitMsg = fs.empty.length
      ? `${fs.empty.length === 1 ? `The ${FAMILIES[fs.empty[0]].name} slot is` : `${fs.empty.length} part slots are`} empty on your ${cls.model}. Empty slots add nothing.`
      : fs.better.length ? `${fs.better.length === 1 && fs.better[0] !== 'tires' ? `A better ${FAMILIES[fs.better[0]].name} is` : `Better ${fs.better.map((f) => FAMILIES[f].name).join(' and ')} are`} on your bench, not on the car.` : '';
    this.fitBar.hidden = !fitMsg;
    this.fitBar.replaceChildren(...(fitMsg ? [h('span', { class: 'grow' }, fitMsg),
      h('button', { class: 'btn sm', 'data-coach': 'race-fit', onclick: () => openFitParts(this.app, s.activeCar, undefined, { onClose: () => this.app.returnToRace(undefined, { events: this.page === 'events' }) }) }, icon('fit'), 'Fit parts')] : []));

    const rec = P.recommendedEvent(s);
    const q = s.pendingQuick;
    const expanded = new Set(Array.from(this.list.querySelectorAll<HTMLDetailsElement>('details.event-detail[open]')).map((d) => d.dataset.event));
    const lockedOpen = !!this.list.querySelector('details.rm-locked[open]');
    const details = (e: RaceEvent) => {
      const p = P.purse(s, e);
      const crew = P.canQuickRace(s, e);
      return h('details', { class: 'event-detail', 'data-event': e.id, ...(expanded.has(e.id) ? { open: '' } : {}) },
        h('summary', {}, 'Rules, rivals and prizes'),
        h('p', {}, e.blurb),
        h('p', { class: 'rm-course' }, TRACKS[e.track].course, ` · ${TRACKS[e.track].favours}`),
        shownCap(e) ? h('p', { class: 'rm-course' }, h('b', {}, stockRuleLine(shownCap(e)!)), ` · ${tuneNote(s, P.eventUnlocked(s, e).switchCar ?? s.activeCar)}`) : null,
        e.rivals.length ? h('div', { class: 'rivals' }, ...e.rivals.map((id) => RIVALS[id]).map((r) => h('div', {}, h('b', {}, r.name), h('span', { class: 'rv-car' }, ` · ${rivalCarModel(r)}`), ` · ${r.line}`))) : null,
        e.timeAttack ? null : h('table', { class: 'paytable' },
          h('tr', {}, h('th', {}, ''), ...p.live.slice(0, e.rivals.length + 1).map((_, i) => h('th', {}, ordinal(i + 1)))),
          h('tr', {}, h('th', {}, 'You'), ...p.live.slice(0, e.rivals.length + 1).map((c) => h('td', {}, `$${c}`))),
          crew ? h('tr', { class: 'q' }, h('th', {}, 'Crew'), ...p.quick.slice(0, e.rivals.length + 1).map((c) => h('td', {}, `$${c}`))) : null,
          h('tr', { class: 'r' }, h('th', {}, 'Rep'), ...e.payout.rep.slice(0, e.rivals.length + 1).map((c) => h('td', {}, `${c}`)))),
        h('p', {}, `When you drive: +$${p.perfect} per Perfect boost (up to 2)${p.clean ? `, +$${p.clean} when every shift is clean` : ''}${p.firstClear ? `, +$${p.firstClear} for your first win` : ''}. A crew run pays ${Math.round(p.quickShare * 100)}% of the purse and no bonuses.`),
        e.boss ? h('p', { class: 'event-bonus' }, `First win: ${e.boss.reward.blueprint} paint, “${e.boss.reward.badge}” badge, $${e.boss.reward.cash} and ${e.boss.reward.crates} crates.`) : null);
    };
    /** The crew run (was "Quick Race" before 1.17): your crew races a won event in the background for a share. */
    const crewPart = (e: RaceEvent) => {
      if (!P.canQuickRace(s, e)) return null;
      const crew = P.purse(s, e).quick;
      const here = q?.eventId === e.id;
      const left = here ? Math.max(0, Math.ceil((q!.endsAt - Date.now()) / 1000)) : 0;
      return h('button', {
        class: `btn sm crew${q && !here ? ' off' : ''}`, 'data-coach': 'race-crew',
        'aria-label': `Crew run: your crew races ${e.name} while you merge, for up to $${crew[0]}, no bonuses`, onclick: () => this.startCrew(e.id),
        ...(here ? { 'data-q': 'btn' } : {}),
      }, here ? `Crew racing · ${left} s` : h('span', { class: 'stack' }, 'Crew run', h('small', {}, `$${fmtN(crew[0])}`)));
    };
    /** Where a race stands for you: won (done), part-way (a bronze or silver medal), still to win, or locked. */
    const raceState = (e: RaceEvent): { st: 'done' | 'part' | 'todo' | 'locked'; badge: string } => {
      const u = P.eventUnlocked(s, e);
      const r = s.events[e.id];
      const medal = s.medals?.[e.id] ?? 0;
      if (!u.ok && !u.switchCar && !r?.wins && !medal) return { st: 'locked', badge: 'Locked' };
      if (e.timeAttack || e.speedTrap) return medal >= 3 ? { st: 'done', badge: '✓ Gold' } : medal ? { st: 'part', badge: medal === 2 ? 'Silver' : 'Bronze' } : { st: 'todo', badge: 'To do' };
      if (e.knockout) return r?.wins ? { st: 'done', badge: '✓ Champion' } : { st: 'todo', badge: 'To win' };
      if (e.boss && s.bosses.includes(e.boss.rival)) return { st: 'done', badge: '✓ Beaten' };
      return r?.wins ? { st: 'done', badge: '✓ Won' } : { st: 'todo', badge: 'To win' };
    };
    const stateBadge = (e: RaceEvent) => { const x = raceState(e); return x.st === 'locked' ? null : h('span', { class: `win-badge ${x.st}` }, x.badge); };
    const diffTag = (e: RaceEvent) => {
      const car = P.eventUnlocked(s, e).switchCar ?? s.activeCar;
      const d = difficulty(s, e, car);
      return h('span', { class: `diff ${d.cls}`, title: d.why }, d.label);
    };
    const reasonFor = (e: RaceEvent) => {
      if (e.speedTrap) {
        const m = s.medals?.[e.id] ?? 0;
        const best = s.events[e.id] ? P.bestTrapMph(s.events[e.id]) : 0;
        return m >= 3 ? `Gold won${best ? ` · record ${best} mph` : ''}` : `${['Bronze', 'Silver', 'Gold'][m]} at ${[e.speedTrap.bronze, e.speedTrap.silver, e.speedTrap.gold][m]} mph through the gate${best ? ` · best ${best} mph` : ''}`;
      }
      return P.eventReason(s, e);
    };
    /** 1.17 the pinned mastery goal: a tag on races it can move on (src/core/mastery.ts advancesPinned). */
    // (on a card the ◆ says "advances your pinned goal": the goal's name is enough)
    const masteryTag = (e: RaceEvent) => { const t = safeAdvances(s, e.id); return t ? h('span', { class: 'tag mastery', title: t, 'aria-label': t }, '◆ ', t.replace(/^Advances:\s*/i, '')) : null; };
    /** Race type and the key entry rule (car, class or part cap): always visible on a card. */
    const typeLine = (e: RaceEvent) => {
      const rule = eligibility(e, stockRuleTag);
      return h('div', { class: 'rm-type' },
        h('span', { class: 'rm-kind' }, raceType(e)),
        e.boss && !s.bosses.includes(e.boss.rival) ? h('span', { class: 'tag boss' }, 'Rival') : null,
        e.series ? h('span', { class: 'tag' }, `Round ${e.series.round}/${e.series.of}`) : null,
        rule ? h('span', { class: `tag rule${e.partCap ? ' stock' : ''}`, title: e.partCap ? stockRuleLine(e.partCap) : rule }, rule) : h('span', { class: 'rm-any' }, 'Any car'),
        e.goals ? starTag(s.stars?.[e.id] ?? 0) : null);
    };
    /** The reward on the shared basis (1st-place payout): cash over Rep on a card, any one-time bonus behind a tap. */
    const rewardBox = (x: EventPay, big = false) => h('div', { class: `rm-pay${big ? ' big' : ''}`, 'aria-label': `1st-place payout $${fmtN(x.cash)} and ${x.rep} Rep${x.bonus ? `, plus $${fmtN(x.bonus)} ${x.bonusLabel}` : ''}` },
      h('b', { class: 'num rm-cash' }, `$${fmtN(x.cash)}`), h('b', { class: 'num rm-rep' }, `${x.rep} Rep`),
      x.bonus && big ? h('span', { class: 'rm-bonus num' }, `+$${fmtN(x.bonus)} ${x.bonusLabel}`) : null);

    // ================= home (1.28 Race Hub): Quick Race right under the car, the goal, then one row per mode
    const qe = this.quickEvent();
    const qPay = eventPay(s, qe);
    const qd = difficulty(s, qe);
    const qTag = safeAdvances(s, qe.id);
    const sort = readSort();
    const { available, locked } = sortEvents(s, sort, listEvents(), rec.id);
    const open = available.length;
    const toWin = available.filter((x) => stillToWin(s, x.e)).length;
    const forGoal = available.filter((x) => safeAdvances(s, x.e.id)).length;
    const crewHere = q?.eventId === qe.id;
    // The coral button names the race it starts and what 1st pays; the caption under it says what a tap does (no
    // preview step: it starts the race at once, in the car you drive).
    const quickCard = h('section', { class: 'rm-quick rh-quick', 'aria-label': 'Quick Race', 'data-event': qe.id },
      h('button', { class: `btn primary rm-quick-go${crewHere ? ' off' : ''}`, 'data-coach': 'race-live', 'data-quick': qe.id,
        'aria-label': `Quick Race: ${qe.name} in your ${cls.model}. Starts now; you drive for the full purse: $${fmtN(qPay.cash)} and ${qPay.rep} Rep for 1st`, onclick: () => this.startQuickRace() },
        h('span', { class: 'rh-qflag', 'aria-hidden': 'true' }, icon('flag')),
        h('span', { class: 'rh-qtxt' },
          h('span', { class: 'rh-qtitle' }, 'Quick Race'),
          h('span', { class: 'rh-qevent rm-qname' }, qe.name),
          h('span', { class: 'rh-qpay num' }, '1st · ', h('b', { class: 'rm-cash' }, `$${fmtN(qPay.cash)}`), ' · ', h('b', { class: 'rm-rep' }, `${qPay.rep} Rep`)))),
      h('p', { class: 'rh-qcap rm-qsub' },
        h('span', { class: 'rh-qnow' }, crewHere ? 'Your crew is on this race' : `Starts now · ${cls.model.split(' ')[0]}`),
        h('span', { class: 'rh-qdot', 'aria-hidden': 'true' }, '·'), raceType(qe),
        h('span', { class: `diff ${qd.cls}`, title: qd.why }, qd.label),
        heatChip(s, qe), // 1.29 Apex Heat: "Rivals: pushing +18%"
        qTag ? h('span', { class: 'tag mastery', title: qTag }, '◆ ', qTag.replace(/^Advances:\s*/i, '')) : null));
    const sortLabel = SORTS.find((o) => o.id === sort)?.label ?? 'Recommended';
    const eventsBtn = h('button', { class: 'ux-row coral rh-row rm-events-go', 'aria-label': `Events: ${open} open, ${toWin} still to win, sorted by ${sortLabel}. Pick a race and sort by cash or Rep`, onclick: () => { this.setPage('events'); } },
      h('span', { class: 'ux-ico' }, icon('race')),
      h('span', { class: 'ux-txt' }, h('b', {}, 'Events'),
        h('span', {}, `${open} open · ${toWin} to win${forGoal ? ` · ` : ''}`, forGoal ? h('span', { class: 'ux-hl' }, `◆ ${forGoal} for your goal`) : null),
        h('small', { class: 'rh-sortnow' }, `Sorted: ${sortLabel}`)),
      h('span', { class: 'ux-chev', 'aria-hidden': 'true' }));
    const homeOut: HTMLElement[] = [h('div', { class: 'rm-choices' }, quickCard)];
    // 1.27 Road to your next car: right under Quick Race (compact on the hub: the next step; the head opens the rest)
    const goalStrip = this.goalStrip(qe.id);
    if (goalStrip) { goalStrip.dataset.jump = 'goal'; goalStrip.classList.add('rh-goal'); homeOut.push(goalStrip); }
    // the race modes: one row each, one action each (details sit one tap behind, in their own sheet or page)
    const modes: HTMLElement[] = [];
    try { const ch = chapterRow(this.app); if (ch) { ch.dataset.jump = 'rival'; modes.push(ch); } } catch (err) { console.warn('chapterRow failed', err); }
    modes.push(eventsBtn);
    if (s.stats.races >= 3) { try { modes.push(specRow(this.app)); } catch (err) { console.warn('specRow failed', err); } } // (not in the first races)
    homeOut.push(h('div', { class: 'ux-rows rh-modes', role: 'group', 'aria-label': 'Race modes' }, ...modes));
    if (q) homeOut.push(h('p', { class: 'crew-note', 'data-q': 'note' }, `Your crew is racing ${eventById(q.eventId).name} · ${Math.max(0, Math.ceil((q.endsAt - Date.now()) / 1000))} s left`));
    // More racing: Race Weekend, Job Board and Rival Runs as slim rows (each opens its own sheet), then the strip
    const more: HTMLElement[] = [];
    try { const wk = weekendRow(this.app); if (wk) more.push(wk); } catch (err) { console.warn('weekendRow failed', err); }
    const jobs = this.jobsRow();
    if (jobs) { jobs.dataset.jump = 'jobs'; more.push(jobs); }
    const runs = this.runsRow();
    if (runs) { runs.dataset.jump = 'runs'; more.push(runs); }
    if (more.length) homeOut.push(h('section', { class: 'rh-more', 'aria-label': 'More racing' },
      h('div', { class: 'ux-hd' }, h('h2', {}, 'More racing')),
      h('div', { class: 'ux-rows' }, ...more)));
    const comp = competitionStrip(s, (id) => this.focusEvent(id, { events: true }));
    if (comp) homeOut.push(comp);

    // ================= Events: sort (Recommended · Most Cash · Most Rep) on one payout basis; locked folded away
    const rowFor = (x: EventPay) => {
      const e = x.e;
      const rs = raceState(e);
      const sel = this.selected === e.id && this.closed !== e.id;
      const head = h('button', { class: 'rm-head', 'aria-expanded': String(sel), 'aria-label': `${e.name}: ${raceType(e)}, 1st-place payout $${x.cash} and ${x.rep} Rep. ${sel ? 'Hide' : 'Show'} details`, onclick: () => this.toggle(e.id) },
        h('div', { class: 'name' }, e.name),
        h('div', { class: 'rm-tags' }, stateBadge(e), e.id === rec.id ? h('span', { class: 'tag pick' }, 'Top pick') : null, masteryTag(e)),
        typeLine(e),
        h('div', { class: 'rm-side' }, rewardBox(x)));
      const row = h('div', { class: `evt-row rm-row st-${rs.st}${sel ? ' sel' : ''}`, 'data-state': rs.st, 'data-event': e.id }, head);
      if (sel) row.append(this.rowMore(e, x, { crewPart, details, diffTag, reasonFor }));
      return row;
    };
    this.moreFor = (e: RaceEvent, x: EventPay) => this.rowMore(e, x, { crewPart, details, diffTag, reasonFor });
    const hideDone = readHideDone();
    const sortBar = h('div', { class: 'rm-sort ux-seg', role: 'radiogroup', 'aria-label': 'Sort races' },
      ...SORTS.map((o) => h('button', { class: `chip${sort === o.id ? ' on' : ''}`, role: 'radio', 'aria-checked': String(sort === o.id), 'data-sort': o.id,
        onclick: () => { if (readSort() !== o.id) { writeSort(o.id); this.scrollAt.events = 0; this.render(); this.list.scrollTop = 0; } } }, o.label)));
    const filter = h('div', { class: 'race-filter', role: 'group', 'aria-label': 'Show races' },
      ...([[false, 'All'], [true, 'Still to win']] as const).map(([v, label]) => h('button', {
        class: `chip${hideDone === v ? ' on' : ''}`, 'aria-pressed': String(hideDone === v),
        onclick: () => { writeHideDone(v); this.list.classList.toggle('hide-done', v); for (const b of filter.querySelectorAll('button')) { const on = b.textContent === label; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); } },
      }, label)));
    this.list.classList.toggle('hide-done', hideDone);
    // 1.23 the area filter: with the longer list (data/moreRaces.ts), races in one district at a time
    const areas = areasOf([...available, ...locked].map((x) => x.e));
    const area = areas.includes(readArea() as RaceEvent['district']) ? readArea() : '';
    const inArea = (x: EventPay) => !area || x.e.district === area;
    const shown = available.filter(inArea), shownLocked = locked.filter(inArea);
    const areaPick = areas.length > 2 ? h('label', { class: 'rm-area' },
      h('select', { 'aria-label': 'Show races in one area', 'data-area': area || 'all',
        onchange: (ev: Event) => { writeArea((ev.target as HTMLSelectElement).value); this.scrollAt.events = 0; this.render(); this.list.scrollTop = 0; } },
      h('option', { value: '', ...(area ? {} : { selected: '' }) }, `All areas · ${available.length + locked.length}`),
      ...areas.map((d) => h('option', { value: d, ...(area === d ? { selected: '' } : {}) }, `${DISTRICTS[d]?.name ?? d} · ${[...available, ...locked].filter((x) => x.e.district === d).length}`)))) : null;
    // 1.28 the Events header: Back to the hub, the title, then Sort (kept per device: revup:raceSort) and Show
    this.evHead.replaceChildren(
      h('div', { class: 'rm-evtitle' },
        h('button', { class: 'btn sm secondary rm-back', 'aria-label': 'Back to the Race Hub', onclick: () => this.setPage('home') }, h('span', { class: 'rm-backchev', 'aria-hidden': 'true' }), 'Hub'),
        h('h2', { class: 'rh-evh' }, 'Events', h('small', {}, `${available.length} open · ${toWin} to win`)), filter),
      h('div', { class: 'rh-sortrow' }, h('span', { class: 'rh-sortlab', 'aria-hidden': 'true' }, icon('sort'), 'Sort'), sortBar),
      h('div', { class: 'rm-basis-row' }, h('small', { class: 'rm-basis' }, `Rewards shown: ${PAY_BASIS}`), areaPick));
    const evOut: HTMLElement[] = [];
    evOut.push(h('div', { class: 'rm-rows' }, ...shown.map(rowFor), h('p', { class: 'all-won' }, area ? '✓ Every open race here is complete' : '✓ Every open race is complete')));
    if (shownLocked.length) {
      const locked = shownLocked;
      evOut.push(h('details', { class: 'rm-locked', ...(lockedOpen ? { open: '' } : {}) },
        h('summary', {}, icon('lock'), `Locked · ${locked.length} race${locked.length > 1 ? 's' : ''}`, h('small', {}, 'what opens each one')),
        ...locked.map((x) => h('div', { class: 'evt-row rm-row locked st-locked', 'data-event': x.e.id },
          h('div', { class: 'rm-head' },
            h('div', { class: 'name' }, x.e.name),
            typeLine(x.e),
            h('div', { class: 'rm-side' }, rewardBox(x)),
            h('div', { class: 'rm-why' }, `${DISTRICTS[x.e.district as keyof typeof DISTRICTS]?.name ?? ''} · ${x.why}`))))));
    }

    // (a hidden rebuild keeps each list's scroll position by itself: reading it would lay out the hidden screen)
    this.keepScroll();
    this.home.replaceChildren(...homeOut);
    this.list.replaceChildren(...evOut);
    if (this.visible) this.restoreScroll();
  }

  /** "Working toward": the current goal, the one thing missing, and one action that advances it. */
  private goalStrip(quickId: string): HTMLElement | null {
    const s = this.app.game.state;
    if (s.pendingReveal) {
      const c = carById(s.pendingReveal);
      return h('section', { class: 'rm-goal ready', 'aria-label': 'Working toward' },
        h('div', { class: 'grow' }, h('small', {}, 'Car ready'), h('b', {}, c.model)),
        h('button', { class: 'btn sm', onclick: () => this.app.openReveal(c.id) }, icon('inspect'), 'Reveal'));
    }
    const g = currentGoal(s);
    if (!g) return null;
    if ((g.road ?? []).length) { return roadCard(this.app, g, (a) => this.goalAct(a), () => openGoalSheet(this.app)); }
    const a = g.action;
    const isPick = a.kind === 'race' && a.eventId === quickId;
    return h('section', { class: 'rm-goal', 'aria-label': `Working toward ${g.title}. Still needed: ${g.missing}` },
      h('div', { class: 'grow' },
        h('small', {}, 'Working toward'),
        h('b', {}, g.title),
        h('span', { class: 'rm-miss' }, isPick ? `${g.missing} · Quick Race does it` : g.missing),
        h('span', { class: 'bar', 'aria-hidden': 'true' }, h('i', { style: `width:${Math.round(Math.max(0, Math.min(1, g.progress)) * 100)}%` }))),
      isPick ? null : h('button', { class: 'btn sm', 'aria-label': a.label, onclick: () => this.goalAct(a) }, icon(a.kind === 'race' || a.kind === 'run' ? 'flag' : a.kind === 'order' || a.kind === 'upgrade' ? 'shop' : a.kind === 'shelf' ? 'store' : a.kind === 'workshop' ? 'fit' : 'merge'), h('span', { class: 'rm-verb' }, /^\S+/.exec(a.label.trim())?.[0] ?? a.label)));
  }

  /** 1.28 Job Board as one hub row: open jobs and jobs done; it opens the board (jobs and Workshop Orders). */
  private jobsRow(): HTMLElement | null {
    const s = this.app.game.state;
    if (!J.jobsUnlocked(s)) return null;
    const j = J.readJobs(s);
    const openJobs = j.slots.filter((x) => !!x).length;
    return h('button', { class: 'ux-row amber rh-row rh-slim', 'data-coach': 'jobs', 'aria-label': `Job Board: ${openJobs} open jobs, ${j.done} done. Open the board`, onclick: () => openJobBoard(this.app) },
      h('span', { class: 'ux-ico' }, icon('jobs')),
      h('span', { class: 'ux-txt' }, h('b', { class: 'feat-label' }, 'Job Board'),
        h('span', {}, `${openJobs} open job${openJobs === 1 ? '' : 's'} · ${j.done} done${j.streak ? ` · streak ${j.streak}` : ''}`)),
      h('span', { class: 'ux-chev', 'aria-hidden': 'true' }));
  }

  /** 1.28 Rival Runs (with the Redline Series above them) as one hub row; the runs open in a sheet. */
  private runsRow(): HTMLElement | null {
    const s = this.app.game.state;
    const list = RR.runsToShow(s);
    const series = RR.redlineView(s);
    if (!list.length && !series.visible) return null;
    const solo = RR.RIVAL_RUNS.filter((r) => !r.series);
    const claimed = solo.filter((r) => RR.runRecord(s, r.id).claimed).length;
    const bits = [series.visible ? `Redline Series ${series.done}/${series.of}` : '', list.length ? `${claimed}/${solo.length} prizes` : ''].filter(Boolean);
    return h('button', { class: 'ux-row lav rh-row rh-slim', 'aria-label': `Rival Runs: ${bits.join(', ')}. Open the runs`, onclick: () => this.openRuns() },
      h('span', { class: 'ux-ico' }, icon('flag')),
      h('span', { class: 'ux-txt' }, h('b', {}, 'Rival Runs'), h('span', {}, bits.join(' · '))),
      h('span', { class: 'ux-chev', 'aria-hidden': 'true' }));
  }

  /** The Rival Runs (and Redline Series) in a sheet; starting a run closes it. */
  private openRuns() {
    this.app.sheet((close) => {
      const start = (id: string, car: CarId) => { close(); this.startRivalRun(id, car); };
      return h('div', { class: 'pit rh-runs-sheet', 'aria-label': 'Rival Runs' },
        h('button', { class: 'btn sm close', onclick: close }, 'Close'),
        h('h2', {}, 'Rival Runs'),
        rivalRunsSection(this.app, start) ?? h('p', { class: 'd' }, 'No runs open yet.'));
    });
  }

  /** The goal's action; a race goal opens that race in Events instead of starting it unseen. */
  private goalAct(a: GoalAction) {
    if (a.kind === 'race' && listEvents().some((e) => e.id === a.eventId)) {
      this.focusEvent(a.eventId, { events: true });
      return;
    }
    runGoalAction(this.app, a);
  }

  /** An opened card: why race it, its actions, then the full rules and prizes behind one more tap. */
  private rowMore(e: RaceEvent, x: EventPay, f: {
    crewPart: (e: RaceEvent) => HTMLElement | null; details: (e: RaceEvent) => HTMLElement;
    diffTag: (e: RaceEvent) => HTMLElement; reasonFor: (e: RaceEvent) => string;
  }): HTMLElement {
    const s = this.app.game.state;
    const q = s.pendingQuick;
    const car = x.switchCar;
    const tag = car ? carById(car).model.split(' ')[0] : null;
    return h('div', { class: 'rm-more' },
      h('p', { class: 'rm-reason' }, f.diffTag(e), ' ', f.reasonFor(e)),
      heatLine(s, e), // 1.29 Apex Heat: why this race is hard
      x.bonus ? h('p', { class: 'rm-reason rm-once' }, h('span', { class: 'rm-bonus num' }, `+$${fmtN(x.bonus)} ${x.bonusLabel}`)) : null,
      e.goals ? goalList(s, e) : null,
      e.knockout ? heatList(s, e) : null,
      h('div', { class: 'row-btns' },
        f.crewPart(e),
        h('button', { class: 'btn sm pit-btn', 'data-pit': e.id, 'aria-label': `Pit Setup for ${e.name}`, onclick: () => this.openPit(e.id) }, icon('pit')),
        h('button', { class: `btn sm primary-lite rm-go${q?.eventId === e.id ? ' off' : ''}`, 'aria-label': car ? `Race ${e.name} in the ${carById(car).model}` : `Race ${e.name}`, onclick: () => this.startLive(e.id) }, icon('flag'), tag ? `Race · ${tag}` : 'Race')),
      f.details(e));
  }

  /** The selected race (persisted with the app's race context): opened in the list, restored on return. */
  private get selected(): string | null { return this.app.raceCtx?.eventId || null; }

  /** Tap a card: select and open it (another tap closes it). */
  private toggle(id: string) {
    const was = this.selected === id && !!this.list.querySelector(`.rm-row.sel[data-event="${id}"]`);
    if (was) { this.closed = id; this.collapse(); return; }
    this.closed = null;
    this.app.setRaceContext(id, eventPay(this.app.game.state, eventById(id)).switchCar ?? this.app.game.state.activeCar, 'events');
    // open in place: only the two cards change (no rebuild, so the list does not jump)
    const prev = this.list.querySelector<HTMLElement>('.rm-row.sel');
    if (prev) { prev.classList.remove('sel'); prev.querySelector('.rm-more')?.remove(); prev.querySelector('.rm-head')?.setAttribute('aria-expanded', 'false'); }
    // 1.32 the opened card gets its details in place; the rest of the menu is not rebuilt (was ~130 ms on a phone)
    const row = this.list.querySelector<HTMLElement>(`.rm-row[data-event="${id}"]`);
    if (row && this.moreFor) {
      const e = eventById(id);
      row.classList.add('sel');
      row.querySelector('.rm-head')?.setAttribute('aria-expanded', 'true');
      row.append(this.moreFor(e, eventPay(this.app.game.state, e)));
    } else this.render();
    if (row) row.scrollIntoView({ block: 'nearest', behavior: this.app.game.state.settings.reducedMotion ? 'auto' : 'smooth' });
  }
  /** 1.32 Builds an event card's details (set by render, with that render's helpers). */
  private moreFor: ((e: RaceEvent, x: EventPay) => HTMLElement) | null = null;
  /** A card the player closed again: it stays closed until another is picked. */
  private closed: string | null = null;
  private collapse() {
    const row = this.list.querySelector<HTMLElement>('.rm-row.sel');
    if (!row) return;
    row.classList.remove('sel');
    row.querySelector('.rm-more')?.remove();
    row.querySelector('.rm-head')?.setAttribute('aria-expanded', 'false');
  }

  /**
   * Select a race and bring it into view in Events, opened (its group unfolded), with a short flash. A card already
   * in view stays exactly where it is (Back to events keeps the player's place).
   */
  focusEvent(id: string, opts: { events?: boolean } = {}) {
    // 1.28 a Quick Race result's "Race Hub" (events: false) goes back to the hub it was started from, not the list
    if (opts.events === false) {
      this.keepScroll();
      this.app.setRaceView('home');
      this.applyPage();
      if (this.dirty) this.render();
      return;
    }
    let e: RaceEvent;
    try { e = eventById(id); } catch { return; }
    if (e.heatOf) e = eventById(e.heatOf);
    this.closed = null;
    this.app.setRaceContext(e.id, this.app.raceCtx?.eventId === e.id ? this.app.raceCtx.car : undefined, 'events');
    this.applyPage();
    if (this.dirty || !this.list.querySelector(`.rm-row.sel[data-event="${e.id}"]`)) this.render();
    this.restoreScroll();
    const row = this.list.querySelector<HTMLElement>(`.rm-row[data-event="${e.id}"]`);
    if (!row) return;
    const grp = row.closest('details');
    if (grp) (grp as HTMLDetailsElement).open = true;
    this.measureAll();
    const lr = this.list.getBoundingClientRect(), rr = row.getBoundingClientRect();
    const inView = rr.top >= lr.top - 1 && rr.top < lr.bottom - Math.min(rr.height, 120);
    if (!inView) row.scrollIntoView({ block: 'start', behavior: 'auto' });
    row.classList.remove('flash'); void row.offsetWidth; row.classList.add('flash');
    this.scrollAt.events = this.list.scrollTop;
  }
  /** (older name, used by the Showroom) */
  jumpToEvent(id: string) { this.focusEvent(id, { events: true }); }

  /** Pit Setup for an event: fit the car that will race it, then start (or come back here after a merge/order). */
  openPit(id: string) {
    if (this.app.busy) return;
    openPitSetup(this.app, id, {
      onStart: (eid) => this.startLive(eid),
      onAwayToMerge: (eid) => {
        this.pitReturn = eid;
        this.app.go('garage');
        this.app.toast(`Merge the pair, then tap Race — Pit Setup for ${eventById(eid).name} will be waiting`, undefined, 5000);
      },
    });
  }

  /** 1.26 Rival Chapters: a chapter race, with its intro card first the first time (Practice: wider boost zones, nothing
   *  counted). */
  startChapter(runId: string, car: CarId, opts: { practice?: boolean; skipIntro?: boolean } = {}) {
    if (this.app.busy) return;
    if (!opts.skipIntro && !opts.practice && needsIntro(this.app.game.state, runId)) {
      openChapterIntro(this.app, runId, car, (practice) => this.startRivalRun(runId, car, { practice }));
      return;
    }
    this.startRivalRun(runId, car, { practice: opts.practice });
  }

  /** 1.26 Spec Challenge: the loaner run (same car and setup for every save); its result card retries in one tap. */
  startSpec(id: string) {
    if (this.app.busy) return;
    const setup = this.app.game.startSpec(id);
    if (!setup) return;
    this.app.busy = true;
    const rs = new RaceScreen(this.app, setup, this.app.game.pendingRaceId!, () => {
      this.app.busy = false;
      fadeRemove(rs.el);
      this.app.views[this.app.route].show();
      this.app.guide?.update();
    });
    this.app.root.append(rs.el);
  }

  /** A Rival Run: the run's car rule, cap and nitro are applied by the game; the result card offers a fast retry. */
  startRivalRun(runId: string, car: CarId, opts: { practice?: boolean } = {}) {
    if (this.app.busy) return;
    noteRoad(currentGoal(this.app.game.state)); // 1.27
    const setup = this.app.game.startRivalRun(runId, car, undefined, opts);
    if (!setup) return;
    this.app.busy = true;
    const rs = new RaceScreen(this.app, setup, this.app.game.pendingRaceId!, () => {
      this.app.busy = false;
      fadeRemove(rs.el);
      this.app.views[this.app.route].show();
      this.app.guide?.update();
    });
    this.app.root.append(rs.el);
  }

  /** A crew run (core "Quick Race": simulated in the background for a share of the purse, no bonuses). */
  startCrew(id: string) {
    const s = this.app.game.state;
    if (s.pendingQuick) { this.app.toast('Your crew is already out on a run'); return; }
    this.app.game.quickRace(id);
    this.app.toast(`Crew run started. Results in about ${Math.round((this.app.game.state.pendingQuick?.outcome.playerTime ?? 20))} s — keep merging.`);
    this.render();
  }

  /** 1.17 Quick Race: one tap from the menu, a live race in the car you drive on the best suitable event. */
  startQuickRace() { this.startLive(this.quickEvent().id, { quick: true }); }

  /** Race the same event again in the same mode (the result card's Rematch, the pause menu's Restart). */
  /** [runback 1.26] `same`: a same-conditions rematch (the given seed again when `sameAs` comes up). */
  rematch(id: string, same?: { sameSeed: number; sameAs: string }) { this.startLive(id, { quick: this.lastStart?.id === id && this.lastStart.quick, ...same }); }

  startLive(id: string, opts: { quick?: boolean; sameSeed?: number; sameAs?: string } = {}) {
    if (this.app.busy) return;
    // A class meet recommended for an earlier car switches to that car first (never for a Quick Race: it picks a race
    // the car you drive can enter).
    const u = P.eventUnlocked(this.app.game.state, eventById(id));
    if (!opts.quick && !u.ok && u.switchCar && this.app.game.state.owned.includes(u.switchCar)) {
      this.app.game.setActiveCar(u.switchCar);
      this.app.toast(`Racing the ${carById(u.switchCar).model} for ${eventById(id).name}`);
    }
    noteRoad(currentGoal(this.app.game.state)); // 1.27 so the result card can say which goal step this race completed
    const setup = this.app.game.startRace(id, undefined, { sameSeed: opts.sameSeed, sameAs: opts.sameAs }); // [runback]
    if (!setup) return;
    const base = eventById(id).heatOf ?? id;
    this.lastStart = { id: base, quick: !!opts.quick };
    this.app.quickRaceId = opts.quick ? this.app.game.pendingRaceId : null;
    // the race (and car) to come back to after the result; a named event keeps the Events page and its place
    if (opts.quick) { if (this.app.raceCtx?.eventId !== base) this.app.setRaceContext(base, undefined, this.page); } else this.app.setRaceContext(base);
    this.closed = null;
    this.keepScroll();
    this.app.busy = true;
    const rs = new RaceScreen(this.app, setup, this.app.game.pendingRaceId!, () => {
      this.app.busy = false;
      fadeRemove(rs.el);
      this.app.views[this.app.route].show();
      if (this.app.game.state.pendingReveal) this.app.openReveal(this.app.game.state.pendingReveal);
      else this.app.maybeShowUpdate();
      this.app.guide?.update();
    });
    this.app.root.append(rs.el);
  }
}

/** The mastery contract's tag for an event (null until MASTERY implements it; never breaks the menu). */
function safeAdvances(s: GameState, id: string): string | null {
  try { return advancesPinned(s, id); } catch (err) { console.warn('advancesPinned failed', err); return null; }
}

// ---------------------------------------------------------------------------------------------

/** ★★☆ for an event's goals. */
function starTag(bits: number): HTMLElement {
  const n = (bits & 1) + ((bits >> 1) & 1) + ((bits >> 2) & 1);
  return h('span', { class: `tag stars${n === 3 ? ' done' : ''}`, 'aria-label': `${n} of 3 goals` }, '★'.repeat(n) + '☆'.repeat(3 - n));
}

/** The three goals for this event, ticked when met, each with its one-time pay. */
function goalList(s: GameState, e: RaceEvent): HTMLElement {
  const bits = s.stars?.[e.id] ?? 0;
  const items = [`Win`, `Under ${e.goals!.par.toFixed(1)} s`, 'A Perfect boost'];
  return h('div', { class: 'goals', 'aria-label': 'Event goals' }, ...items.map((t, k) => h('span', { class: bits & (1 << k) ? 'met' : '' }, bits & (1 << k) ? '★ ' : '☆ ', t)),
    h('span', { class: 'pay' }, `$${P.starCash(e)} each, once`));
}

/** Knockout progress: each heat, how many go through, and where you are. */
function heatList(s: GameState, e: RaceEvent): HTMLElement {
  const at = s.knockout?.heat ?? 0;
  return h('ol', { class: 'heats' }, ...e.knockout!.heats.map((id, k) => {
    const hEv = eventById(id);
    return h('li', { class: k < at && s.knockout ? 'done' : k === at ? 'now' : '' }, h('b', {}, hEv.name), ` · ${hEv.advance === 1 ? 'win to take it' : `top ${hEv.advance} go through`}`);
  }));
}

/** "Still to win" filter for the race list, remembered per device (a convenience: safe if storage is unavailable). */
const HIDE_DONE_KEY = 'revup:raceFilter';
function readHideDone(): boolean { try { return localStorage.getItem(HIDE_DONE_KEY) === 'todo'; } catch { return false; } }
function writeHideDone(v: boolean) { try { localStorage.setItem(HIDE_DONE_KEY, v ? 'todo' : 'all'); } catch { /* private mode: filter just isn't remembered */ } }

/** The chosen sort, remembered per device like the filter. */
const AREA_KEY = 'revup:raceArea';
function readArea(): string { try { return localStorage.getItem(AREA_KEY) ?? ''; } catch { return ''; } }
function writeArea(v: string) { try { if (v) localStorage.setItem(AREA_KEY, v); else localStorage.removeItem(AREA_KEY); } catch { /* private mode: the area just isn't remembered */ } }
const SORT_KEY = 'revup:raceSort';
function readSort(): RaceSort { try { const v = localStorage.getItem(SORT_KEY); return v === 'cash' || v === 'rep' ? v : 'rec'; } catch { return 'rec'; } }
function writeSort(v: RaceSort) { try { localStorage.setItem(SORT_KEY, v); } catch { /* private mode: the sort just isn't remembered */ } }
