// The Race menu: one recommended event with the reason it suits your goal and build, then the catalogue.
// Each event shows track type, difficulty, reward and requirements; rivals and full payouts sit behind a tap.
// Live races (you drive: full purse and bonuses) and Quick Races (your crew drives while you merge: a share
// of the purse, no bonuses) are labelled and priced apart. Owned by the mobile UX workstream.
import { carStyle } from '../core/style';
import { rivalCarModel } from '../data/rivalCars';
import type { GameState } from '../core/state';
import type { GameEvent } from '../core/events';
import { computeLoadout, stockRuleLine, stockRuleTag } from '../core/loadout';
import * as P from '../core/progression';
import { mph } from '../core/units';
import { DISTRICTS, EVENTS, FAMILIES, RIVALS, RaceEvent, TRACKS, TUNE_STAGES, carById, eventById, finishStripe, CREW_NITRO, nitroCapFor } from '../data/tables';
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
import { competitionSummary, hintFor } from './contracts';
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

    // Empty or improvable slots: say so before the player races, with the one action that fixes it.
    const fs = fitStatus(s);
    const fitMsg = fs.empty.length
      ? `${fs.empty.length === 1 ? `The ${FAMILIES[fs.empty[0]].name} slot is` : `${fs.empty.length} part slots are`} empty on your ${cls.model}. Empty slots add nothing.`
      : fs.better.length ? `${fs.better.length === 1 && fs.better[0] !== 'tires' ? `A better ${FAMILIES[fs.better[0]].name} is` : `Better ${fs.better.map((f) => FAMILIES[f].name).join(' and ')} are`} on your bench, not on the car.` : '';
    this.fitBar.hidden = !fitMsg;
    this.fitBar.replaceChildren(...(fitMsg ? [h('span', { class: 'grow' }, fitMsg),
      h('button', { class: 'btn sm primary', 'data-coach': 'race-fit', onclick: () => openFitParts(this.app) }, 'Fit parts')] : []));

    const rec = P.recommendedEvent(s);
    const q = s.pendingQuick;
    const expanded = new Set(Array.from(this.list.querySelectorAll<HTMLDetailsElement>('details.event-detail[open]')).map((d) => d.dataset.event));
    for (const dd of Array.from(this.list.querySelectorAll<HTMLDetailsElement>('details.feat-rules[open]'))) expanded.add(`rules:${dd.dataset.event}`);
    const nitroNote = `${s.nitro + CREW_NITRO} nitro${s.nitro ? '' : ' (crew)'}`; // banked charges plus the free crew charge
    const details = (e: RaceEvent) => {
      const p = P.purse(s, e);
      const quick = P.canQuickRace(s, e) || (!e.boss && !e.timeAttack && !e.speedTrap && !e.knockout);
      return h('details', { class: 'event-detail', 'data-event': e.id, ...(expanded.has(e.id) ? { open: '' } : {}) },
        h('summary', {}, 'Rivals and payouts'),
        h('p', {}, e.blurb),
        e.rivals.length ? h('div', { class: 'rivals' }, ...e.rivals.map((id) => RIVALS[id]).map((r) => h('div', {}, h('b', {}, r.name), h('span', { class: 'rv-car' }, ` · ${rivalCarModel(r)}`), ` · ${r.line}`))) : null,
        e.timeAttack ? null : h('table', { class: 'paytable' },
          h('tr', {}, h('th', {}, ''), ...p.live.slice(0, e.rivals.length + 1).map((_, i) => h('th', {}, ordinal(i + 1)))),
          h('tr', {}, h('th', {}, 'Live'), ...p.live.slice(0, e.rivals.length + 1).map((c) => h('td', {}, `$${c}`))),
          quick ? h('tr', { class: 'q' }, h('th', {}, 'Quick'), ...p.quick.slice(0, e.rivals.length + 1).map((c) => h('td', {}, `$${c}`))) : null,
          h('tr', { class: 'r' }, h('th', {}, 'Rep'), ...e.payout.rep.slice(0, e.rivals.length + 1).map((c) => h('td', {}, `${c}`)))),
        h('p', {}, `Live only: +$${p.perfect} per Perfect boost (up to 2)${p.clean ? `, +$${p.clean} when every shift is clean` /* 1.10 (Progression) */ : ''}${p.firstClear ? `, +$${p.firstClear} for your first win` : ''}. Quick Race pays ${Math.round(p.quickShare * 100)}% of the live purse and no bonuses.`),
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
    const course = (e: RaceEvent) => h('span', { class: 'course' }, TRACKS[e.track].course);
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

    // Featured: one recommended event with a reason to run it now (a knockout shows the heat you race next).
    const shown = rec.knockout ? eventById(rec.knockout.heats[s.knockout?.heat ?? 0]) : rec;
    const fr = s.events[rec.id];
    const d = difficulty(s, shown, P.eventUnlocked(s, rec).switchCar ?? s.activeCar);
    const winRep = shown.payout.rep[0];
    const fact = (k: string, v: (string | HTMLElement)[] | string, cls = '') => h('div', { class: `fact ${cls}` }, h('small', {}, k), h('span', {}, ...(Array.isArray(v) ? v : [v])));
    const pz = P.purse(s, shown);
    const reward = shown.timeAttack ? `$${fmtN(shown.payout.cash[0])} a run · medals pay once`
      : `$${fmtN(shown.payout.cash[0] + (pz.firstClear ?? 0))} · ${winRep} Rep${shown.payout.crates[0] ? ` · ${shown.payout.crates[0]} crate${shown.payout.crates[0] > 1 ? 's' : ''}` : ''}`;
    // the goal's race hint only when it points somewhere other than this pick (no repeating the card above)
    const hint = hintFor(s, 'race');
    const tip = hint && !(hint.action?.kind === 'race' && hint.action.eventId === rec.id) ? hint.text : null;
    const featured = h('section', { class: 'featured lead', 'aria-label': 'Recommended race', 'data-jump': 'top' },
      h('div', { class: 'feat-label' }, icon('rep'), 'Recommended for you'),
      h('div', { class: 'top' }, h('span', { class: 'name' }, rec.name), stateBadge(rec), rec.boss && !s.bosses.includes(rec.boss.rival) ? h('span', { class: 'tag boss' }, 'Rival') : null, h('span', { class: `diff ${d.cls}` }, d.label)),
      h('p', { class: 'reason' }, reasonFor(rec)),
      shownCap(shown) ? h('p', { class: 'feat-stock', role: 'note' }, h('b', {}, stockRuleLine(shownCap(shown)!)), ` · ${tuneNote(s, P.eventUnlocked(s, rec).switchCar ?? s.activeCar)}`) : null,
      h('div', { class: 'feat-reward' }, icon('trophy'), h('small', {}, shown.timeAttack ? 'Pays' : pz.firstClear ? 'First win pays' : 'Win pays'), h('b', { class: 'num' }, reward)),
      rec.goals ? goalList(s, rec) : null,
      rec.knockout ? heatList(s, rec) : null,
      h('button', { class: `btn primary race-live feat-go${q && q.eventId === rec.id ? ' off' : ''}`, 'data-coach': 'race-live', onclick: () => this.startLive(rec.id) },
        icon('flag'), h('span', { class: 'stack' }, 'Race', h('small', {}, `you drive · full purse · ${nitroNote}`))),
      h('div', { class: 'feat-more' },
        h('button', { class: 'btn sm pit-btn', 'data-pit': rec.id, onclick: () => this.openPit(rec.id) }, icon('pit'), 'Pit Setup'),
        quickPart(rec, true)),
      tip ? h('p', { class: 'feat-tip' }, tip) : null,
      q?.eventId === rec.id ? h('div', { class: 'quickbar' }, h('i', { 'data-q': 'bar', style: `width:${Math.min(100, ((Date.now() - q!.startedAt) / (q!.endsAt - q!.startedAt)) * 100)}%` })) : null,
      h('details', { class: 'feat-rules', 'data-event': rec.id, ...(expanded.has(`rules:${rec.id}`) ? { open: '' } : {}) },
        h('summary', {}, 'Track, rules and payouts'),
      h('div', { class: 'facts' },
        fact('Track', [course(rec), ` ${TRACKS[rec.track].favours}`]),
        fact('Difficulty', [h('span', { class: `diff ${d.cls}` }, d.label), ` ${d.why}`]),
        fact('Win pays', shown.timeAttack ? `$${shown.payout.cash[0]} a run · medals pay once` : `$${shown.payout.cash[0]} and ${winRep} Rep${shown.payout.crates[0] ? ` · ${shown.payout.crates[0]} crate${shown.payout.crates[0] > 1 ? 's' : ''}` : ''}${P.purse(s, shown).firstClear ? ` · +$${P.purse(s, shown).firstClear} first win` : ''}`),
        fact('Needs', P.eventUnlocked(s, rec).switchCar ? `The ${carById(P.eventUnlocked(s, rec).switchCar!).model} (we'll switch to it)` : 'Nothing more — open now'),
        fr?.bestTime ? fact('Your record', `${fr.bestTime.toFixed(2)} s`) : null),
      quickPart(rec, false),
      details(rec)));

    // A second choice beside the recommendation: a different route with its own reward.
    const alts = P.alternatives(s, rec);
    const altBox = alts.length ? h('section', { class: 'alts', 'aria-label': 'Also worth racing' }, h('div', { class: 'feat-label' }, 'Or try'),
      ...alts.map(({ e }) => h('div', { class: `alt st-${raceState(e).st}` }, h('div', { class: 'grow' }, h('b', {}, e.name), ' ', stateBadge(e), ' ', diffTag(e), h('div', { class: 'd' }, reasonFor(e))),
        h('button', { class: 'btn sm pit-btn', 'data-pit': e.id, 'aria-label': `Pit Setup for ${e.name}`, onclick: () => this.openPit(e.id) }, icon('pit')),
        h('button', { class: `btn sm${q?.eventId === e.id ? ' off' : ''}`, 'aria-label': `Race ${e.name}`, onclick: () => this.startLive(e.id) }, icon('flag'), P.eventUnlocked(s, e).switchCar ? `Race · ${carById(P.eventUnlocked(s, e).switchCar!).model.split(' ')[0]}` : 'Race')))) : null;
    const comp = competitionStrip(s, (id) => this.jumpToEvent(id));
    // lead with the pick and its Race button; the competition summary is context, so it follows the choices
    const out: HTMLElement[] = [featured, ...(altBox ? [altBox] : []), ...(comp ? [comp] : [])];
    const jobs = jobBoardSection(this.app); // Job Board: short jobs, right under the races they ask for
    if (jobs) { jobs.dataset.jump = 'jobs'; out.push(jobs); }
    const runs = rivalRunsSection(this.app, (id, car) => this.startRivalRun(id, car));
    if (runs) { runs.dataset.jump = 'runs'; out.push(runs); }
    if (q && q.eventId !== rec.id) out.push(h('p', { class: 'crew-note', 'data-q': 'note' }, `Your crew is racing ${eventById(q.eventId).name} · ${Math.max(0, Math.ceil((q.endsAt - Date.now()) / 1000))} s left`));

    // Catalogue: districts you can race in first (open), locked districts after (closed, with what opens them).
    const openSections = new Set(Array.from(this.list.querySelectorAll<HTMLDetailsElement>('details.district-sec[open]')).map((dd) => dd.dataset.district));
    const firstRender = !this.list.querySelector('details.district-sec');
    // campaign order first; any district added later (stage-2 endgame) follows in table order
    const order: string[] = ['scrapyard', 'suburbs', 'meets', 'trials', 'coastal', 'downtown', 'desert', 'summit'];
    for (const e of EVENTS) if (!order.includes(e.district)) order.push(e.district);
    const medalName = ['', 'Bronze', 'Silver', 'Gold'];
    const sections: { el: HTMLElement; locked: boolean }[] = [];
    for (const dist of order) {
      const evs = EVENTS.filter((e) => e.district === dist && !e.heatOf);
      if (!evs.length) continue;
      const open = evs.filter((e) => P.eventUnlocked(s, e).ok || P.eventUnlocked(s, e).switchCar);
      let summary: string;
      if (dist === 'trials') summary = `${evs.reduce((n, e) => n + (s.medals?.[e.id] ?? 0), 0)}/${evs.length * 3} medals`;
      else if (dist === 'meets') summary = `${evs.filter((e) => s.events[e.id]?.wins).length}/${evs.length} trophies`;
      // stars: three goals per event plus (1.10) one per speed-trap medal (bronze · silver · gold), as P.starsIn counts them
      else if (dist === 'downtown') summary = `★ ${P.starsIn(s, dist)}/${evs.filter((e) => e.goals && e.district === dist).length * 3 + evs.filter((e) => e.speedTrap && e.district === dist).length * 3} · ${evs.filter((e) => s.events[e.id]?.wins).length}/${evs.length} won`;
      else summary = `${evs.filter((e) => s.events[e.id]?.wins).length}/${evs.length} won`;
      const states = evs.map((e) => raceState(e).st);
      const doneN = states.filter((x) => x === 'done').length, leftN = evs.length - doneN;
      // one count for every district, the same rule as the row badges (a speed trap or time attack is done at gold)
      if (dist === 'downtown') summary = `★ ${P.starsIn(s, dist)}/${evs.filter((e) => e.goals).length * 3 + evs.filter((e) => e.speedTrap).length * 3} · ${doneN}/${evs.length} done`;
      else if (dist !== 'trials' && dist !== 'meets') summary = `${doneN}/${evs.length} won`;
      const locked = !open.length;
      if (locked) summary = `Locked · ${P.eventUnlocked(s, evs[0]).why}`;
      else summary = leftN ? `${summary} · ${leftN} to go` : `✓ All complete · ${summary}`;
      const bar = locked ? null : h('span', { class: `dist-bar${leftN ? '' : ' full'}`, 'aria-hidden': 'true' }, h('i', { style: `width:${Math.round((doneN / evs.length) * 100)}%` }));
      const rows: HTMLElement[] = [];
      for (const e of evs) {
        if (e.id === rec.id) continue;
        const u = P.eventUnlocked(s, e);
        const r = s.events[e.id];
        const medal = s.medals?.[e.id] ?? 0;
        const status = !u.ok && !u.switchCar ? `Locked · ${u.why}`
          : e.knockout ? (s.knockout ? `Through to heat ${s.knockout.heat + 1} of ${e.knockout.heats.length}` : r?.wins ? `✓ Champion ×${r.wins}` : 'Three heats · knockout')
          : e.speedTrap ? `${medal ? `${medalName[medal]} · ` : ''}${medal < 3 ? `${medalName[medal + 1]} at ${[e.speedTrap.bronze, e.speedTrap.silver, e.speedTrap.gold][medal]} mph` : 'all medals'}${r && P.bestTrapMph(r) ? ` · best ${P.bestTrapMph(r)} mph` : ''}`
          : e.timeAttack ? (medal ? `${medalName[medal]}${medal < 3 ? ` · ${medalName[medal + 1]} at ${[e.timeAttack.bronze, e.timeAttack.silver, e.timeAttack.gold][medal].toFixed(2)} s` : ' · all medals'}` : `Bronze at ${e.timeAttack.bronze.toFixed(2)} s`) + (r?.bestTime ? ` · record ${r.bestTime.toFixed(2)} s` : '')
          : e.boss && s.bosses.includes(e.boss.rival) ? `Rival beaten${r?.bestTime ? ` · record ${r.bestTime.toFixed(2)} s` : ''}`
          : r?.wins ? `✓ Won · win pays $${e.payout.cash[0]} and ${e.payout.rep[0]} Rep`
          : r ? `Best ${ordinal(r.bestPlace)} · first win +$${e.firstClear.cash}` : e.boss ? `Rival race · ${e.boss.reward.blueprint} paint` : `Win: $${e.payout.cash[0] + e.firstClear.cash} and ${e.payout.rep[0]} Rep the first time`;
        const action = u.ok
          ? h('div', { class: 'row-btns' }, quickPart(e, true), h('button', { class: 'btn sm pit-btn', 'data-pit': e.id, 'aria-label': `Pit Setup for ${e.name}`, onclick: () => this.openPit(e.id) }, icon('pit')), h('button', { class: `btn sm primary-lite${q?.eventId === e.id ? ' off' : ''}`, 'aria-label': `Race ${e.name}`, onclick: () => this.startLive(e.id) }, icon('flag'), 'Race'))
          : u.switchCar && s.owned.includes(u.switchCar)
            ? h('div', { class: 'row-btns' }, h('button', { class: 'btn sm pit-btn', 'data-pit': e.id, 'aria-label': `Pit Setup for ${e.name}`, onclick: () => this.openPit(e.id) }, icon('pit')), h('button', { class: 'btn sm', 'aria-label': `Race ${e.name} in the ${carById(u.switchCar).model}`, onclick: () => this.startLive(e.id) }, icon('flag'), carById(u.switchCar).model.split(' ')[0]))
            : null;
        const tags = [
          e.series ? h('span', { class: 'tag' }, `Round ${e.series.round}/${e.series.of}`) : null,
          e.carOnly ? h('span', { class: 'tag' }, 'Class meet') : null,
          e.timeAttack ? h('span', { class: 'tag' }, 'Solo') : null,
          e.speedTrap ? h('span', { class: 'tag' }, 'Speed trap') : null,
          e.partCap ? h('span', { class: 'tag stock', title: stockRuleLine(e.partCap) }, stockRuleTag(e.partCap)) : null,
          e.knockout ? h('span', { class: 'tag boss' }, 'Knockout') : null,
          e.goals ? starTag(s.stars?.[e.id] ?? 0) : null,
          e.trophy && s.badges.includes(e.trophy) ? h('span', { class: 'tag done' }, icon('trophy'), e.trophy) : null,
        ];
        const rs = raceState(e);
        rows.push(h('div', { class: `evt-row st-${rs.st}${u.ok ? '' : ' locked'}`, 'data-state': rs.st },
          h('div', { class: 'row-main' },
            h('div', { class: 'name' }, stateBadge(e), e.name, ...tags),
            h('div', { class: 'meta' }, course(e), ' ', u.ok || u.switchCar ? diffTag(e) : null, ` ${status}`)),
          action,
          u.ok || u.switchCar ? details(e) : null));
      }
      if (!rows.length) continue;
      const shouldOpen = firstRender ? (!locked && evs.some((e) => !s.events[e.id]?.wins || (e.timeAttack && (s.medals?.[e.id] ?? 0) < 3))) : openSections.has(dist);
      sections.push({ locked, el: h('details', { class: `district-sec${locked ? ' locked' : ''}`, 'data-district': dist, ...(shouldOpen ? { open: '' } : {}) },
        h('summary', { class: 'district' }, h('span', {}, DISTRICTS[dist as keyof typeof DISTRICTS].name), h('span', { class: 'dist-sum' }, summary), bar),
        ...rows, leftN ? null : h('p', { class: 'all-won' }, `✓ Every ${DISTRICTS[dist as keyof typeof DISTRICTS].name} race is complete`)) });
    }
    const openSecs = sections.filter((x) => !x.locked).map((x) => x.el);
    const lockedSecs = sections.filter((x) => x.locked).map((x) => x.el);
    const hideDone = readHideDone();
    const filter = h('div', { class: 'race-filter', role: 'group', 'aria-label': 'Show races' },
      ...([[false, 'All races'], [true, 'Still to win']] as const).map(([v, label]) => h('button', {
        class: `chip${hideDone === v ? ' on' : ''}`, 'aria-pressed': String(hideDone === v),
        onclick: () => { writeHideDone(v); this.list.classList.toggle('hide-done', v); for (const b of filter.querySelectorAll('button')) { const on = b.textContent === label; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); } },
      }, label)));
    this.list.classList.toggle('hide-done', hideDone);
    if (openSecs.length) out.push(h('div', { class: 'feat-label cat-label all-head', 'data-jump': 'all' }, h('span', {}, 'All races'), filter), ...openSecs);
    if (lockedSecs.length) out.push(h('div', { class: 'feat-label cat-label', ...(openSecs.length ? {} : { 'data-jump': 'all' }) }, 'Still locked'), ...lockedSecs);
    // (a hidden rebuild keeps the list's scroll position by itself: reading it would lay out the hidden screen)
    const scroll = this.visible ? this.list.scrollTop : -1;
    this.list.replaceChildren(...out);
    if (scroll > 0) this.measureAll(); // real heights above the fold, so the list stays where it was
    if (scroll >= 0) this.list.scrollTop = scroll;
    this.renderJump(s);
  }

  /** Scroll to an event's row (opening its district) and flash it. */
  jumpToEvent(id: string) {
    const btn = this.list.querySelector<HTMLElement>(`[data-pit="${id}"]`);
    const row = btn?.closest<HTMLElement>('.evt-row, .featured, .alt');
    if (!row) return;
    this.measureAll();
    const sec = row.closest('details');
    if (sec) (sec as HTMLDetailsElement).open = true;
    row.scrollIntoView({ block: 'center', behavior: this.app.game.state.settings.reducedMotion ? 'auto' : 'smooth' });
    row.classList.remove('flash'); void row.offsetWidth; row.classList.add('flash');
  }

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
