// The Race menu (rebuilt 1.16): what you are working toward, one recommended event with one Race button, then every
// race in one list sorted three ways (Recommended · Most Cash · Most Rep) on one payout basis (the 1st-place payout,
// src/ui/raceSort.ts). Each row shows name, race type, the entry rule and the reward; a tap opens its actions, and
// rules, rivals and prizes sit one more tap behind. Locked races fold away at the end. The picked race and the sort
// are kept across Garage trips and reloads (App.raceCtx, revup:raceSort).
// Live races (you drive: full purse and bonuses) and Quick Races (your crew drives while you merge: a share
// of the purse, no bonuses) are labelled and priced apart. Owned by the mobile UX workstream.
import { carStyle } from '../core/style';
import { rivalCarModel } from '../data/rivalCars';
import type { GameState } from '../core/state';
import type { GameEvent } from '../core/events';
import { computeLoadout, stockRuleLine, stockRuleTag } from '../core/loadout';
import * as P from '../core/progression';
import { mph } from '../core/units';
import { DISTRICTS, FAMILIES, RIVALS, RaceEvent, TRACKS, TUNE_STAGES, carById, eventById, finishStripe, CREW_NITRO, nitroCapFor } from '../data/tables';
import { drawCar } from '../render/car';
import type { App, View } from './app';
import { difficulty, fitStatus } from './benefit';
import { h, ordinal } from './dom';
import { openFitParts } from './fit';
import { RaceScreen } from './raceScreen';
import { openPitSetup } from './pitSetup';
import { rivalRunsSection } from './rivalRuns';
import { jobBoardSection } from './jobs';
import { jobsUnlocked, readJobs } from '../core/jobs';
import type { CarId } from '../data/tables';
import { competitionSummary, currentGoal, hintFor, type GoalAction } from './contracts';
import { runGoalAction } from './goalCard';
import { weekendCard } from './weekend';
import { eligibility, eventPay, listEvents, PAY_BASIS, raceType, SORTS, sortEvents, type EventPay, type RaceSort } from './raceSort';
import './css/race-menu.css';
import { icon } from './icons';
import { onIdle, quietly, sizeCanvas, watchBox } from './artCache';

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
  if (c.nextRival) {
    const nr = c.nextRival;
    items.push(h(nr.eventId ? 'button' : 'div', { class: `cs-item next${nr.ready ? ' ready' : ''}`, ...(nr.eventId ? { onclick: () => jump(nr.eventId!), 'aria-label': `Next rival ${nr.name}${nr.prize ? `, prize ${nr.prize}` : ''}. Show the race` } : {}) },
      h('small', {}, nr.ready ? 'Next rival · ready' : 'Next rival'), h('b', {}, nr.name), nr.prize ? h('span', { class: 'cs-prize' }, nr.prize) : null));
  }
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
  private list: HTMLElement;
  /** Jump links to each part of the menu (Top pick, Job Board, Rival Runs, All races): one tap, no long scroll. */
  private jump: HTMLElement;
  private visible = false;
  private timer = 0;
  /** Pit Setup sent the player to the Garage to merge: reopen it for this event when the Race menu shows again. */
  private pitReturn: string | null = null;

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
    this.list = h('div', { class: 'racelist scroll' });
    this.jump = h('nav', { class: 'race-jump', 'aria-label': 'Race menu sections' });
    this.el = h('section', { class: 'view race-view', 'aria-label': 'Race' },
      h('div', { class: 'racehead' }, this.headCanvas, this.head, h('span', { style: 'flex:1' }),
        h('button', { class: 'btn sm secondary', 'aria-label': 'Change car in the Showroom', onclick: () => app.go('showroom') }, icon('showroom'), h('span', { class: 'bl' }, 'Change'))),
      this.fitBar,
      this.jump,
      this.list);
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
   * Off-screen sections of the list skip layout until they scroll near (content-visibility, 1.15). Before a jump,
   * lay every section out once, so each one's real height is known and the jump lands where it aims.
   */
  private measureAll() {
    this.list.classList.add('cv-all');
    void this.list.scrollHeight;
    this.list.classList.remove('cv-all');
  }

  /** Scroll the list so a section's top sits at the top of the list. */
  private jumpTo(key: string) {
    const el = this.list.querySelector<HTMLElement>(`[data-jump="${key}"]`);
    if (!el) return;
    this.measureAll();
    const top = el.getBoundingClientRect().top - this.list.getBoundingClientRect().top + this.list.scrollTop - 4;
    this.list.scrollTo({ top, behavior: this.app.game.state.settings.reducedMotion ? 'auto' : 'smooth' });
    if (el instanceof HTMLDetailsElement) el.open = true;
  }

  private renderJump(s: GameState) {
    const links: [string, string, string?][] = [['top', 'Top pick']];
    const ICONS: Record<string, Parameters<typeof icon>[0]> = { top: 'rep', jobs: 'jobs', runs: 'flag', all: 'race' };
    const jobs = this.list.querySelector('[data-jump="jobs"]');
    if (jobs) {
      const J = jobsUnlocked(s) ? readJobs(s) : null;
      const open = J ? J.slots.filter(Boolean).length : 0;
      links.push(['jobs', 'Job Board', open ? String(open) : undefined]);
    }
    if (this.list.querySelector('[data-jump="runs"]')) links.push(['runs', 'Rival Runs']);
    if (this.list.querySelector('[data-jump="all"]')) links.push(['all', 'All races']);
    const key = links.map((l) => l.join(':')).join('|');
    if (this.jump.dataset.k === key) return;
    this.jump.dataset.k = key;
    this.jump.hidden = links.length < 3;
    this.jump.replaceChildren(...links.map(([k, label, badge]) => h('button', { class: `jump${k === 'jobs' ? ' jobs' : ''}`, 'data-coach': k === 'jobs' ? 'jobs-jump' : null, onclick: () => this.jumpTo(k) },
      icon(ICONS[k] ?? 'next'), label, badge ? h('span', { class: 'jb-n num' }, badge) : null)));
  }

  show() {
    this.visible = true;
    // A first visit builds at once. A changed menu shows its header now and rebuilds the list once the screen has
    // slid in, in idle time (1.15): the tap never waits for a full rebuild.
    if (!this.list.childElementCount) this.render();
    else if (this.dirty || performance.now() - this.renderedAt > 30_000) {
      this.renderHead();
      this.dirty = true;
      setTimeout(() => onIdle(() => { if (this.visible && this.dirty) this.render(); }, { timeout: 400 }), 260);
    } else this.drawHead();
    if (this.pitReturn && !this.app.busy) {
      const id = this.pitReturn;
      this.pitReturn = null;
      this.openPit(id);
    }
    clearInterval(this.timer);
    // a Quick Race under way: only its countdown and bar change each second (no rebuild of the whole menu, 1.15)
    this.timer = window.setInterval(() => this.tickQuick(), 1000);
  }
  private tickQuick() {
    const q = this.app.game.state.pendingQuick;
    if (!q) return;
    const left = Math.max(0, Math.ceil((q.endsAt - Date.now()) / 1000));
    const marks = this.list.querySelectorAll<HTMLElement>('[data-q]');
    if (!marks.length) return;
    for (const m of Array.from(marks)) {
      if (m.dataset.q === 'btn') m.textContent = `Crew racing · ${left} s`;
      else if (m.dataset.q === 'bar') m.style.width = `${Math.min(100, ((Date.now() - q.startedAt) / (q.endsAt - q.startedAt)) * 100)}%`;
      else if (m.dataset.q === 'note') m.textContent = `Your crew is racing ${eventById(q.eventId).name} · ${left} s left`;
    }
  }
  hide() { this.visible = false; clearInterval(this.timer); }
  prerender() { if (!this.visible && this.dirty) this.render(); }
  onEvents(ev: GameEvent[]) {
    if (this.visible) { if (ev.length) this.render(); return; }
    // (any change counts while hidden, event or not: e.g. a car switch in the Showroom emits none)
    // hidden: rebuild once play settles, in idle time, so opening the tab finds it ready (no rebuild on the tap)
    this.dirty = true;
    this.later(() => { if (this.dirty && !this.visible && !this.app.busy) this.render(); });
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

  render() {
    const s = this.app.game.state;
    this.dirty = false;
    this.renderedAt = performance.now();
    const cls = carById(s.activeCar);
    this.renderHead();

    // Empty or improvable slots: say so before the player races, with the one action that fixes it (a quiet tool:
    // the screen's one primary action is the Race button on the pick).
    const fs = fitStatus(s);
    const fitMsg = fs.empty.length
      ? `${fs.empty.length === 1 ? `The ${FAMILIES[fs.empty[0]].name} slot is` : `${fs.empty.length} part slots are`} empty on your ${cls.model}. Empty slots add nothing.`
      : fs.better.length ? `${fs.better.length === 1 && fs.better[0] !== 'tires' ? `A better ${FAMILIES[fs.better[0]].name} is` : `Better ${fs.better.map((f) => FAMILIES[f].name).join(' and ')} are`} on your bench, not on the car.` : '';
    this.fitBar.hidden = !fitMsg;
    this.fitBar.replaceChildren(...(fitMsg ? [h('span', { class: 'grow' }, fitMsg),
      h('button', { class: 'btn sm', 'data-coach': 'race-fit', onclick: () => openFitParts(this.app, s.activeCar, undefined, { onClose: () => this.app.returnToRace() }) }, icon('fit'), 'Fit parts')] : []));

    const rec = P.recommendedEvent(s);
    const q = s.pendingQuick;
    const expanded = new Set(Array.from(this.list.querySelectorAll<HTMLDetailsElement>('details.event-detail[open]')).map((d) => d.dataset.event));
    for (const dd of Array.from(this.list.querySelectorAll<HTMLDetailsElement>('details.feat-rules[open]'))) expanded.add(`rules:${dd.dataset.event}`);
    const lockedOpen = !!this.list.querySelector('details.rm-locked[open]');
    const nitroNote = `${s.nitro + CREW_NITRO} nitro${s.nitro ? '' : ' (crew)'}`; // banked charges plus the free crew charge
    const details = (e: RaceEvent) => {
      const p = P.purse(s, e);
      const quick = P.canQuickRace(s, e) || (!e.boss && !e.timeAttack && !e.speedTrap && !e.knockout);
      return h('details', { class: 'event-detail', 'data-event': e.id, ...(expanded.has(e.id) ? { open: '' } : {}) },
        h('summary', {}, 'Rules, rivals and prizes'),
        h('p', {}, e.blurb),
        h('p', { class: 'rm-course' }, TRACKS[e.track].course, ` · ${TRACKS[e.track].favours}`),
        e.rivals.length ? h('div', { class: 'rivals' }, ...e.rivals.map((id) => RIVALS[id]).map((r) => h('div', {}, h('b', {}, r.name), h('span', { class: 'rv-car' }, ` · ${rivalCarModel(r)}`), ` · ${r.line}`))) : null,
        e.timeAttack ? null : h('table', { class: 'paytable' },
          h('tr', {}, h('th', {}, ''), ...p.live.slice(0, e.rivals.length + 1).map((_, i) => h('th', {}, ordinal(i + 1)))),
          h('tr', {}, h('th', {}, 'Live'), ...p.live.slice(0, e.rivals.length + 1).map((c) => h('td', {}, `$${c}`))),
          quick ? h('tr', { class: 'q' }, h('th', {}, 'Quick'), ...p.quick.slice(0, e.rivals.length + 1).map((c) => h('td', {}, `$${c}`))) : null,
          h('tr', { class: 'r' }, h('th', {}, 'Rep'), ...e.payout.rep.slice(0, e.rivals.length + 1).map((c) => h('td', {}, `${c}`)))),
        h('p', {}, `Live only: +$${p.perfect} per Perfect boost (up to 2)${p.clean ? `, +$${p.clean} when every shift is clean` : ''}${p.firstClear ? `, +$${p.firstClear} for your first win` : ''}. Quick Race pays ${Math.round(p.quickShare * 100)}% of the live purse and no bonuses.`),
        e.boss ? h('p', { class: 'event-bonus' }, `First win: ${e.boss.reward.blueprint} paint, “${e.boss.reward.badge}” badge, $${e.boss.reward.cash} and ${e.boss.reward.crates} crates.`) : null);
    };
    const quickPart = (e: RaceEvent, small: boolean) => {
      const crew = P.purse(s, e).quick;
      if (!P.canQuickRace(s, e)) {
        if (small || e.boss || e.timeAttack || e.speedTrap || e.knockout || e.heatOf) return null;
        return h('div', { class: 'quick-locked' }, h('b', {}, 'Quick Race'), ` opens after your first live win here — then your crew can race it for $${crew[0]} while you merge.`);
      }
      const here = q?.eventId === e.id;
      const left = here ? Math.max(0, Math.ceil((q!.endsAt - Date.now()) / 1000)) : 0;
      return h('button', {
        class: `btn quick${small ? ' sm' : ''}${q && !here ? ' off' : ''}`, 'data-coach': small ? null : 'race-quick',
        'aria-label': `Quick Race: your crew races for up to $${crew[0]}, no bonuses`, onclick: () => this.startQuick(e.id),
        ...(here ? { 'data-q': 'btn' } : {}),
      }, here ? `Crew racing · ${left} s` : small ? h('span', { class: 'stack' }, 'Quick', h('small', {}, `$${crew[0]}`))
        : h('span', { class: 'stack' }, 'Quick Race', h('small', {}, `crew drives · up to $${crew[0]}`)));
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
    /** Race type and the key entry rule (car, class or part cap): always visible on a row. */
    const typeLine = (e: RaceEvent) => {
      const rule = eligibility(e, stockRuleTag);
      return h('div', { class: 'rm-type' },
        h('span', { class: 'rm-kind' }, raceType(e)),
        e.boss && !s.bosses.includes(e.boss.rival) ? h('span', { class: 'tag boss' }, 'Rival') : null,
        e.series ? h('span', { class: 'tag' }, `Round ${e.series.round}/${e.series.of}`) : null,
        rule ? h('span', { class: `tag rule${e.partCap ? ' stock' : ''}`, title: e.partCap ? stockRuleLine(e.partCap) : rule }, rule) : h('span', { class: 'rm-any' }, 'Any car'),
        e.goals ? starTag(s.stars?.[e.id] ?? 0) : null);
    };
    /** The reward on the shared basis (1st-place payout), with any one-time bonus beside it, never added in. */
    const rewardBox = (x: EventPay, big = false) => h('div', { class: `rm-pay${big ? ' big' : ''}`, 'aria-label': `1st-place payout $${fmtN(x.cash)} and ${x.rep} Rep${x.bonus ? `, plus $${fmtN(x.bonus)} ${x.bonusLabel}` : ''}` },
      h('b', { class: 'num rm-cash' }, `$${fmtN(x.cash)}`), h('b', { class: 'num rm-rep' }, `${x.rep} Rep`),
      x.bonus ? h('span', { class: 'rm-bonus num' }, `+$${fmtN(x.bonus)} ${x.bonusLabel}`) : null);

    // ---- what you are working toward: the goal, what is missing, and the one action that advances it
    const goalStrip = this.goalStrip(rec.id);

    // ---- the pick: one recommended event, its reward and the screen's one primary action
    const shown = rec.knockout ? eventById(rec.knockout.heats[s.knockout?.heat ?? 0]) : rec;
    const recPay = eventPay(s, rec);
    const d = difficulty(s, shown, P.eventUnlocked(s, rec).switchCar ?? s.activeCar);
    const hint = hintFor(s, 'race');
    const tip = hint && !(hint.action?.kind === 'race' && hint.action.eventId === rec.id) ? hint.text : null;
    const fr = s.events[rec.id];
    const fact = (k: string, v: (string | HTMLElement)[] | string) => h('div', { class: 'fact' }, h('small', {}, k), h('span', {}, ...(Array.isArray(v) ? v : [v])));
    const featured = h('section', { class: `featured lead rm-lead${this.selected === rec.id ? ' sel' : ''}`, 'aria-label': 'Recommended race', 'data-jump': 'top', 'data-event': rec.id },
      h('div', { class: 'feat-label' }, icon('rep'), 'Recommended for you'),
      h('div', { class: 'top' }, h('span', { class: 'name' }, rec.name), stateBadge(rec), h('span', { class: `diff ${d.cls}` }, d.label)),
      typeLine(rec),
      h('p', { class: 'reason' }, reasonFor(rec)),
      h('div', { class: 'feat-reward' }, h('small', { class: 'rm-basis-l' }, icon('trophy'), PAY_BASIS), rewardBox(recPay, true)),
      h('button', { class: `btn primary race-live feat-go${q && q.eventId === rec.id ? ' off' : ''}`, 'data-coach': 'race-live', onclick: () => this.startLive(rec.id) },
        icon('flag'), h('span', { class: 'stack' }, 'Race', h('small', {}, `you drive · full purse · ${nitroNote}`))),
      h('div', { class: 'feat-more' },
        h('button', { class: 'btn sm pit-btn', 'data-pit': rec.id, onclick: () => this.openPit(rec.id) }, icon('pit'), 'Pit Setup'),
        quickPart(rec, true)),
      tip ? h('p', { class: 'feat-tip' }, tip) : null,
      q?.eventId === rec.id ? h('div', { class: 'quickbar' }, h('i', { 'data-q': 'bar', style: `width:${Math.min(100, ((Date.now() - q!.startedAt) / (q!.endsAt - q!.startedAt)) * 100)}%` })) : null,
      h('details', { class: 'feat-rules', 'data-event': rec.id, ...(expanded.has(`rules:${rec.id}`) ? { open: '' } : {}) },
        h('summary', {}, 'Track, rules and prizes'),
        h('div', { class: 'facts' },
          shownCap(shown) ? fact('Rule', [h('b', {}, stockRuleLine(shownCap(shown)!)), ` · ${tuneNote(s, P.eventUnlocked(s, rec).switchCar ?? s.activeCar)}`]) : null,
          fact('Difficulty', [h('span', { class: `diff ${d.cls}` }, d.label), ` ${d.why}`]),
          fact('Needs', P.eventUnlocked(s, rec).switchCar ? `The ${carById(P.eventUnlocked(s, rec).switchCar!).model} (we'll switch to it)` : 'Nothing more — open now'),
          fr?.bestTime ? fact('Your record', `${fr.bestTime.toFixed(2)} s`) : null),
        rec.goals ? goalList(s, rec) : null,
        rec.knockout ? heatList(s, rec) : null,
        quickPart(rec, false),
        details(rec)));

    // lead with the pick and its Race button (in view on a small phone); the Weekend card sits right under it, then
    // the goal it all works toward
    const out: HTMLElement[] = [featured];
    // 1.16 Race Weekends (feature UI): right under the pick
    try { const wk = weekendCard(this.app); if (wk) out.push(wk); } catch (err) { console.warn('weekendCard failed', err); }
    if (goalStrip) out.push(goalStrip);
    if (q && q.eventId !== rec.id) out.push(h('p', { class: 'crew-note', 'data-q': 'note' }, `Your crew is racing ${eventById(q.eventId).name} · ${Math.max(0, Math.ceil((q.endsAt - Date.now()) / 1000))} s left`));

    // ---- every race: three sorts on one payout basis; locked races after, folded away
    const sort = readSort();
    const { available, locked } = sortEvents(s, sort, listEvents(), rec.id);
    const rowFor = (x: EventPay) => {
      const e = x.e;
      const rs = raceState(e);
      const sel = this.selected === e.id && this.closed !== e.id;
      const head = h('button', { class: 'rm-head', 'aria-expanded': String(sel), 'aria-label': `${e.name}: ${raceType(e)}, 1st-place payout $${x.cash} and ${x.rep} Rep. ${sel ? 'Hide' : 'Show'} details`, onclick: () => this.toggle(e.id) },
        h('div', { class: 'name' }, stateBadge(e), e.name, e.id === rec.id ? h('span', { class: 'tag pick' }, 'Pick') : null),
        typeLine(e),
        rewardBox(x),
        h('span', { class: 'rm-chev', 'aria-hidden': 'true' }));
      const row = h('div', { class: `evt-row rm-row st-${rs.st}${sel ? ' sel' : ''}`, 'data-state': rs.st, 'data-event': e.id }, head);
      if (sel) row.append(this.rowMore(e, x, { quickPart, details, diffTag, reasonFor }));
      return row;
    };
    const hideDone = readHideDone();
    const sortBar = h('div', { class: 'rm-sort', role: 'radiogroup', 'aria-label': 'Sort races' },
      ...SORTS.map((o) => h('button', { class: `chip${sort === o.id ? ' on' : ''}`, role: 'radio', 'aria-checked': String(sort === o.id), 'data-sort': o.id,
        onclick: () => { if (readSort() !== o.id) { writeSort(o.id); this.render(); this.list.querySelector('[data-jump="all"]')?.scrollIntoView({ block: 'start' }); } } }, o.label)));
    const filter = h('div', { class: 'race-filter', role: 'group', 'aria-label': 'Show races' },
      ...([[false, 'All'], [true, 'Still to win']] as const).map(([v, label]) => h('button', {
        class: `chip${hideDone === v ? ' on' : ''}`, 'aria-pressed': String(hideDone === v),
        onclick: () => { writeHideDone(v); this.list.classList.toggle('hide-done', v); for (const b of filter.querySelectorAll('button')) { const on = b.textContent === label; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); } },
      }, label)));
    this.list.classList.toggle('hide-done', hideDone);
    out.push(h('div', { class: 'rm-all-head', 'data-jump': 'all' },
      h('div', { class: 'rm-all-title' }, h('span', { class: 'feat-label' }, 'All races'), h('small', { class: 'rm-basis' }, `Rewards: ${PAY_BASIS}`)),
      sortBar, filter));
    const rows = available.filter((x) => sort !== 'rec' || x.e.id !== rec.id).map(rowFor);
    out.push(h('div', { class: 'rm-rows' }, ...rows, h('p', { class: 'all-won' }, '✓ Every open race is complete')));
    if (locked.length) {
      out.push(h('details', { class: 'rm-locked', ...(lockedOpen ? { open: '' } : {}) },
        h('summary', {}, icon('lock'), `Locked · ${locked.length} race${locked.length > 1 ? 's' : ''}`, h('small', {}, 'what opens each one')),
        ...locked.map((x) => h('div', { class: 'evt-row rm-row locked st-locked', 'data-event': x.e.id },
          h('div', { class: 'rm-head' },
            h('div', { class: 'name' }, x.e.name),
            typeLine(x.e),
            rewardBox(x),
            h('div', { class: 'rm-why' }, `${DISTRICTS[x.e.district as keyof typeof DISTRICTS]?.name ?? ''} · ${x.why}`))))));
    }

    // ---- the rest of the Race tab: jobs, Rival Runs, competition progress
    const jobs = jobBoardSection(this.app); // Job Board: short jobs for races
    if (jobs) { jobs.dataset.jump = 'jobs'; out.push(jobs); }
    const runs = rivalRunsSection(this.app, (id, car) => this.startRivalRun(id, car));
    if (runs) { runs.dataset.jump = 'runs'; out.push(runs); }
    const comp = competitionStrip(s, (id) => this.focusEvent(id));
    if (comp) out.push(comp);

    // (a hidden rebuild keeps the list's scroll position by itself: reading it would lay out the hidden screen)
    const scroll = this.visible ? this.list.scrollTop : -1;
    this.list.replaceChildren(...out);
    if (scroll > 0) this.measureAll(); // real heights above the fold, so the list stays where it was
    if (scroll >= 0) this.list.scrollTop = scroll;
    this.renderJump(s);
  }

  /** "Working toward": the current goal, the one thing missing, and one action that advances it. */
  private goalStrip(recId: string): HTMLElement | null {
    const s = this.app.game.state;
    if (s.pendingReveal) {
      const c = carById(s.pendingReveal);
      return h('section', { class: 'rm-goal ready', 'aria-label': 'Working toward' },
        h('div', { class: 'grow' }, h('small', {}, 'Car ready'), h('b', {}, c.model)),
        h('button', { class: 'btn sm', onclick: () => this.app.openReveal(c.id) }, icon('inspect'), 'Reveal'));
    }
    const g = currentGoal(s);
    if (!g) return null;
    const a = g.action;
    const isPick = a.kind === 'race' && a.eventId === recId;
    return h('section', { class: 'rm-goal', 'aria-label': `Working toward ${g.title}. Still needed: ${g.missing}` },
      h('div', { class: 'grow' },
        h('small', {}, 'Working toward'),
        h('b', {}, g.title),
        h('span', { class: 'rm-miss' }, isPick ? `${g.missing} · the pick below does it` : g.missing),
        h('span', { class: 'bar', 'aria-hidden': 'true' }, h('i', { style: `width:${Math.round(Math.max(0, Math.min(1, g.progress)) * 100)}%` }))),
      isPick ? null : h('button', { class: 'btn sm', 'aria-label': a.label, onclick: () => this.goalAct(a) }, icon(a.kind === 'race' || a.kind === 'run' ? 'flag' : a.kind === 'order' || a.kind === 'upgrade' ? 'shop' : a.kind === 'shelf' ? 'store' : a.kind === 'workshop' ? 'fit' : 'merge'), h('span', { class: 'rm-verb' }, /^\S+/.exec(a.label.trim())?.[0] ?? a.label)));
  }

  /** The goal's action; a race goal opens that race here instead of starting it unseen. */
  private goalAct(a: GoalAction) {
    if (a.kind === 'race') {
      try { eventById(a.eventId); } catch { return; }
      this.focusEvent(a.eventId);
      return;
    }
    runGoalAction(this.app, a);
  }

  /** An opened row: why race it, its actions, then the full rules and prizes behind one more tap. */
  private rowMore(e: RaceEvent, x: EventPay, f: {
    quickPart: (e: RaceEvent, small: boolean) => HTMLElement | null; details: (e: RaceEvent) => HTMLElement;
    diffTag: (e: RaceEvent) => HTMLElement; reasonFor: (e: RaceEvent) => string;
  }): HTMLElement {
    const s = this.app.game.state;
    const q = s.pendingQuick;
    const car = x.switchCar;
    const tag = car ? carById(car).model.split(' ')[0] : null;
    return h('div', { class: 'rm-more' },
      h('p', { class: 'rm-reason' }, f.diffTag(e), ' ', f.reasonFor(e)),
      e.goals ? goalList(s, e) : null,
      e.knockout ? heatList(s, e) : null,
      h('div', { class: 'row-btns' },
        f.quickPart(e, true),
        h('button', { class: 'btn sm pit-btn', 'data-pit': e.id, 'aria-label': `Pit Setup for ${e.name}`, onclick: () => this.openPit(e.id) }, icon('pit')),
        h('button', { class: `btn sm primary-lite rm-go${q?.eventId === e.id ? ' off' : ''}`, 'aria-label': car ? `Race ${e.name} in the ${carById(car).model}` : `Race ${e.name}`, onclick: () => this.startLive(e.id) }, icon('flag'), tag ? `Race · ${tag}` : 'Race')),
      f.details(e));
  }

  /** The selected race (persisted with the app's race context): opened in the list, restored on return. */
  private get selected(): string | null { return this.app.raceCtx?.eventId ?? null; }

  /** Tap a row: select and open it (another tap closes it). */
  private toggle(id: string) {
    const was = this.selected === id && !!this.list.querySelector(`.rm-row.sel[data-event="${id}"]`);
    if (was) { this.closed = id; this.collapse(); return; }
    this.closed = null;
    this.app.setRaceContext(id, eventPay(this.app.game.state, eventById(id)).switchCar ?? this.app.game.state.activeCar);
    this.render();
    const row = this.list.querySelector<HTMLElement>(`.rm-row[data-event="${id}"]`);
    if (row) row.scrollIntoView({ block: 'nearest', behavior: this.app.game.state.settings.reducedMotion ? 'auto' : 'smooth' });
  }
  /** A row the player closed again: it stays closed until another is picked. */
  private closed: string | null = null;
  private collapse() {
    const row = this.list.querySelector<HTMLElement>('.rm-row.sel');
    if (!row) return;
    row.classList.remove('sel');
    row.querySelector('.rm-more')?.remove();
    row.querySelector('.rm-head')?.setAttribute('aria-expanded', 'false');
  }

  /** Select a race and bring it into view, opened (its group unfolded), with a short flash. */
  focusEvent(id: string) {
    let e: RaceEvent;
    try { e = eventById(id); } catch { return; }
    if (e.heatOf) e = eventById(e.heatOf);
    this.closed = null;
    this.app.setRaceContext(e.id, this.app.raceCtx?.eventId === e.id ? this.app.raceCtx.car : undefined);
    if (this.dirty || !this.list.querySelector(`[data-event="${e.id}"].rm-row.sel, .rm-lead[data-event="${e.id}"]`)) this.render();
    const row = this.list.querySelector<HTMLElement>(`.rm-row[data-event="${e.id}"], .rm-lead[data-event="${e.id}"]`);
    if (!row) return;
    const grp = row.closest('details');
    if (grp) (grp as HTMLDetailsElement).open = true;
    this.measureAll();
    row.scrollIntoView({ block: row.classList.contains('rm-lead') ? 'start' : 'center', behavior: 'auto' });
    row.classList.remove('flash'); void row.offsetWidth; row.classList.add('flash');
  }
  /** (older name, used by the Showroom) */
  jumpToEvent(id: string) { this.focusEvent(id); }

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

  /** A Rival Run: the run's car rule, cap and nitro are applied by the game; the result card offers a fast retry. */
  startRivalRun(runId: string, car: CarId) {
    if (this.app.busy) return;
    const setup = this.app.game.startRivalRun(runId, car);
    if (!setup) return;
    this.app.busy = true;
    const rs = new RaceScreen(this.app, setup, this.app.game.pendingRaceId!, () => {
      this.app.busy = false;
      rs.el.remove();
      this.app.views[this.app.route].show();
      this.app.guide?.update();
    });
    this.app.root.append(rs.el);
  }

  startQuick(id: string) {
    const s = this.app.game.state;
    if (s.pendingQuick) { this.app.toast('Your crew is already out on a Quick Race'); return; }
    this.app.game.quickRace(id);
    this.app.toast(`Quick Race started. Results in about ${Math.round((this.app.game.state.pendingQuick?.outcome.playerTime ?? 20))} s — keep merging.`);
    this.render();
  }

  startLive(id: string) {
    if (this.app.busy) return;
    // A class meet recommended for an earlier car switches to that car first.
    const u = P.eventUnlocked(this.app.game.state, eventById(id));
    if (!u.ok && u.switchCar && this.app.game.state.owned.includes(u.switchCar)) {
      this.app.game.setActiveCar(u.switchCar);
      this.app.toast(`Racing the ${carById(u.switchCar).model} for ${eventById(id).name}`);
    }
    const setup = this.app.game.startRace(id);
    if (!setup) return;
    this.app.setRaceContext(eventById(id).heatOf ?? id); // the race (and car) to come back to after the result
    this.closed = null;
    this.app.busy = true;
    const rs = new RaceScreen(this.app, setup, this.app.game.pendingRaceId!, () => {
      this.app.busy = false;
      rs.el.remove();
      this.app.views[this.app.route].show();
      if (this.app.game.state.pendingReveal) this.app.openReveal(this.app.game.state.pendingReveal);
      else this.app.maybeShowUpdate();
      this.app.guide?.update();
    });
    this.app.root.append(rs.el);
  }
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
const SORT_KEY = 'revup:raceSort';
function readSort(): RaceSort { try { const v = localStorage.getItem(SORT_KEY); return v === 'cash' || v === 'rep' ? v : 'rec'; } catch { return 'rec'; } }
function writeSort(v: RaceSort) { try { localStorage.setItem(SORT_KEY, v); } catch { /* private mode: the sort just isn't remembered */ } }
