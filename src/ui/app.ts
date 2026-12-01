import { kitById, type KitId } from '../data/fabrication';
import { sfx, unlockAudio } from '../audio';
import { applyAudioSettings, music } from '../audio-api';
import type { GameEvent } from '../core/events';
import type { Game } from '../core/game';
import * as P from '../core/progression';
import type { GameState } from '../core/state';
import { CARS, EVENTS, FAMILIES, MAX_TIER, carById, eventById, type CarId } from '../data/tables';
import { progressSummary } from '../core/milestones';
import { GuideCoach } from './coach';
import { fmt, h } from './dom';
import { openGoalSheet } from './goalCard';
import { openShop } from './shop';
import { GarageView } from './garage';
import { RaceView } from './raceMenu';
import { RevealOverlay } from './reveal';
import { openGuide } from './guide';
import { openSettings } from './settings';
import { ShowroomView } from './showroom';
import { maybeOfflineClaim } from './offline';
import { icon, type IconName } from './icons';
import { onIdle } from './artCache';
import { onSigEvents } from './signature'; // 1.21 Signature parts
import { installTapFx, rollNumber, staggerIn } from './fx';
import { installNavLens } from './navLens'; // 1.24 liquid glass tab bar
// Skill-First UI: the shared design system (type, spacing, buttons, icons, app shell, overscroll), loaded after every
// screen's own stylesheet so its tokens and states apply app-wide.
import './css/skin.css';
// 1.15 smoothness: screen, sheet, nav and merge motion on the compositor (loaded last so its states win).
import './css/motion.css';
// 1.20 Night Garage: colour, light and motion for the hub (loaded last; part tiles stay in parts.css).
import './css/theme.css';
// 1.28 Menu Redesign: shared header, action-row, segmented-control and stat-strip patterns (after theme.css).
import './css/system.css';

export type Route = 'garage' | 'race' | 'showroom';

export interface View {
  el: HTMLElement;
  onEvents(ev: GameEvent[]): void;
  show(): void;
  hide?(): void;
  /** Build while hidden, in idle time, so the first switch to the screen finds it ready (1.15 smoothness). */
  prerender?(): void;
}

/** App shell: top bar, three destinations, sheets, toasts, and the reveal overlay. */
export class App {
  root: HTMLElement;
  route: Route = 'garage';
  views: Record<Route, View>;
  private chips: Record<string, HTMLElement> = {};
  private lvEl!: HTMLElement;
  private repBar!: HTMLElement;
  private navBtns: Record<Route, HTMLButtonElement>;
  private navPill!: HTMLElement;
  private ambientEl!: HTMLElement;
  private swTimer = 0;
  /** Screens whose entry stagger has played this visit. */
  private staggered = new Set<Route>();
  private toastEl: HTMLElement | null = null;
  private toastTimer = 0;
  busy = false; // true during a live race or reveal: no update prompts, no route changes
  updateReady: (() => void) | null = null;
  offlineReady = false;
  reveal: RevealOverlay | null = null;
  guide!: GuideCoach;
  /** 1.16: the race the player picked and the car picked for it. It survives Garage / Showroom trips, sheets
   *  opened from the result card and reloads, so coming back lands on the same race. */
  raceCtx: RaceContext | null = readRaceCtx();
  /** 1.17: the race id started from the Quick Race button (its label shows at the start, in the HUD and on the result;
   *  a rematch keeps it). A named event raced from the Events list keeps its own name. */
  quickRaceId: number | null = null;
  isQuickRace(raceId: number | null | undefined) { return raceId != null && raceId === this.quickRaceId; }

  constructor(public game: Game, mount: HTMLElement) {
    this.root = mount;
    const s = game.state;
    applyAudioSettings(s.settings); // mute + music / effects volume
    document.documentElement.classList.toggle('reduced', s.settings.reducedMotion);

    const chip = (key: string, cls: string, ico: IconName, label: string, onTap?: () => void) => {
      // .v holds the true value; .vroll is the count-up drawn over it while a change rolls (1.20)
      const kids = [icon(ico, 'cico'), h('span', { class: 'vw' }, h('span', { class: 'num v' }, '0'), h('span', { class: 'num vroll', 'aria-hidden': 'true' })),
        key === 'rep' ? h('span', { class: 'num of', 'aria-hidden': 'true' }) : null];
      // Cash and Rep explain themselves on tap: cash is spending money, Rep is earned progress.
      const el = onTap
        ? h('button', { class: `chip ${cls}`, title: label, 'aria-label': label, onclick: onTap }, ...kids)
        : h('span', { class: `chip ${cls}`, title: label, 'aria-label': label }, ...kids);
      this.chips[key] = el;
      return el;
    };
    // Earned progress (Garage Level, Rep and its bar toward the next threshold) sits apart from the wallet
    // (cash and scrap, spent in the Shop): one reads as "how far I've come", the other as "what I can buy".
    this.lvEl = h('span', { class: 'lv num', 'aria-hidden': 'true' });
    this.repBar = h('i');
    const rep = chip('rep', 'rep earned', 'rep', 'Rep: earned progress. Tap for details', () => this.explainRep());
    rep.prepend(this.lvEl);
    rep.append(h('span', { class: 'tb-bar', 'aria-hidden': 'true' }, this.repBar));
    const top = h('header', { class: 'topbar' },
      rep,
      h('div', { class: 'wallet', role: 'group', 'aria-label': 'Wallet: spending money' },
        chip('cash', 'cash', 'cash', 'Cash: spending money. Tap for details', () => this.explainCash()),
        chip('scrap', 'scrap', 'scrap', 'Scrap: spend it in the Shop')),
      h('span', { class: 'spacer' }),
      h('button', { class: 'iconbtn', 'aria-label': 'How to play', title: 'How to play', onclick: () => openGuide(this) }, icon('help')),
      h('button', { class: 'iconbtn', 'aria-label': 'Settings', title: 'Settings', onclick: () => openSettings(this) }, icon('settings')),
    );

    const views = h('main', { class: 'views' });
    this.views = {
      garage: new GarageView(this),
      race: new RaceView(this),
      showroom: new ShowroomView(this),
    };
    for (const v of Object.values(this.views)) views.append(v.el);

    const navBtn = (r: Route, ico: IconName, label: string) =>
      h('button', { 'aria-label': label, onclick: () => this.go(r) }, icon(ico, 'ni'), h('span', { class: 'nl' }, label));
    this.navBtns = { garage: navBtn('garage', 'garage', 'Garage'), race: navBtn('race', 'race', 'Race'), showroom: navBtn('showroom', 'showroom', 'Showroom') };
    // 1.20: one glowing pill slides under the current tab (its accent follows the screen)
    this.navPill = h('span', { class: 'nav-pill', 'aria-hidden': 'true' }, h('i', { class: 'nav-gloss' }));
    const nav = h('nav', { class: 'nav' }, this.navPill, this.navBtns.garage, this.navBtns.race, this.navBtns.showroom);
    installNavLens({ nav, pill: this.navPill, buttons: [this.navBtns.garage, this.navBtns.race, this.navBtns.showroom], routes: ['garage', 'race', 'showroom'],
      current: () => this.route, go: (r) => this.go(r), reduced: () => reducedMotion(this.game.state.settings.reducedMotion), tick: () => sfx.place() });
    // 1.20: the ambient night behind every screen: coloured light per screen (the garage wall in the Garage), and
    // three tiny motes drifting up
    const ambient = h('div', { class: 'ambient', 'aria-hidden': 'true' }, ...ROUTES.map((r) => h('i', { class: 'amb-l', 'data-l': r })), h('i', { class: 'amb-p' }), h('i', { class: 'amb-p' }), h('i', { class: 'amb-p' }));

    this.ambientEl = ambient;
    this.root.append(ambient, top, views, nav);
    installTapFx(this.root, () => reducedMotion(this.game.state.settings.reducedMotion));
    this.refreshTop();

    game.subscribe((ev) => this.onEvents(ev));
    window.addEventListener('hashchange', () => this.fromHash());
    window.addEventListener('resize', () => this.fitTop());
    document.fonts?.ready.then(() => this.fitTop());
    // First gesture unlocks audio (lazy) and counts as input.
    const first = () => { unlockAudio(); };
    window.addEventListener('pointerdown', first, { capture: true });
    window.addEventListener('keydown', first, { capture: true });
    window.addEventListener('pointerdown', () => game.input(), { capture: true, passive: true });
    window.addEventListener('keydown', () => game.input(), { capture: true });

    this.guide = new GuideCoach(this);
    this.fromHash(true);
  }

  /** Remember the race (and car) the player picked. */
  setRaceContext(eventId: string, car: CarId = this.game.state.activeCar, view: RaceContext['view'] = this.raceCtx?.view) {
    if (this.raceCtx?.eventId === eventId && this.raceCtx.car === car && this.raceCtx.view === view) return;
    this.raceCtx = { eventId, car, ...(view ? { view } : {}) };
    try { localStorage.setItem(RACE_CTX_KEY, JSON.stringify(this.raceCtx)); } catch { /* private mode: kept for this visit only */ }
  }
  /** 1.17: which Race menu page the player is on (the two choices, or the Events list), kept with the race pick. */
  setRaceView(view: 'home' | 'events') {
    if (this.raceCtx) this.setRaceContext(this.raceCtx.eventId, this.raceCtx.car, view);
    else { this.raceCtx = { eventId: '', car: this.game.state.activeCar, view }; try { localStorage.setItem(RACE_CTX_KEY, JSON.stringify(this.raceCtx)); } catch { /* kept for this visit */ } }
  }

  /** Back to the picked race: the Race tab, that race selected, opened and in view (one tap from Race). 1.17: `events`
   *  opens it in the Events list (sort, scroll and the open card as the player left them). */
  returnToRace(eventId = this.raceCtx?.eventId, opts: { events?: boolean } = {}) {
    if (this.busy) return;
    if (eventId) this.setRaceContext(eventId, this.raceCtx?.eventId === eventId ? this.raceCtx.car : undefined, opts.events ? 'events' : this.raceCtx?.view);
    if (this.route !== 'race') this.go('race');
    const race = this.views.race as unknown as { focusEvent?(id: string, opts?: { events?: boolean }): void };
    if (eventId) race.focusEvent?.(eventId, opts);
  }

  /** True while the title screen is up: no reveal, away claim or coach marks start underneath it. */
  intro = false;
  private started = false;
  /** Called once the title screen has gone (main.ts): load notices, a waiting reveal, the away claim, music. */
  start() {
    if (this.started) return;
    this.started = true;
    this.intro = false;
    const s = this.game.state;
    if (this.route === 'garage') music.play('garage');
    this.views[this.route].show();
    if (!reducedMotion(s.settings.reducedMotion)) { this.staggered.add(this.route); staggerIn(this.views[this.route].el); }
    this.guide?.update();
    if (this.game.load.problem) this.toast(this.game.load.problem, undefined, 6000);
    if (s.pendingReveal) setTimeout(() => this.openReveal(s.pendingReveal!), 300);
    else maybeOfflineClaim(this);
    // the other screens build in idle time once the first one has settled: the first tap on a tab only shows it
    setTimeout(() => {
      for (const [k, v] of Object.entries(this.views)) if (k !== this.route && v.prerender) onIdle(() => {
        if (k === this.route || this.busy) return;
        v.prerender!();
        // 1.25: and lay it out once while still invisible, in its own idle slot: a hidden screen keeps that rendering
        // state, so the first switch to it costs a paint instead of a 150-200 ms style and layout of the whole screen
        onIdle(() => { if (k === this.route || this.busy) return; v.el.classList.add('prewarm'); void v.el.offsetHeight; v.el.classList.remove('prewarm'); }, { timeout: 4000 });
      }, { timeout: 4000 });
    }, 800);
    // 1.32 Parts Storage's signature collection art, ahead of the first open
    setTimeout(() => void import('./signature').then((m) => m.prewarmSigArt((fn) => onIdle(fn, { timeout: 6000 }))), 2500);
  }

  fromHash(initial = false) {
    const r = location.hash.replace('#', '') as Route;
    const route: Route = r === 'race' || r === 'showroom' ? r : 'garage';
    if (initial || route !== this.route) this.go(route, false);
  }

  go(r: Route, push = true) {
    if (this.busy) return;
    const prev = this.route;
    this.views[prev].hide?.();
    this.route = r;
    for (const [k, v] of Object.entries(this.views)) v.el.classList.toggle('on', k === r);
    // the accent follows the screen on the nav pill and the ambient light only (never on #app: that would restyle everything)
    this.navPill.dataset.route = r;
    this.ambientEl.dataset.route = r;
    if (prev !== r) {
      this.swap(this.views[prev].el, this.views[r].el, ROUTES.indexOf(r) > ROUTES.indexOf(prev) ? 1 : -1);
      // the entry stagger plays the first time each screen opens in a visit: measured at 4x CPU, playing it on every
      // switch repainted the screen for a quarter second each time (the slide alone keeps later switches as smooth as before)
      if (this.started && !this.staggered.has(r) && !reducedMotion(this.game.state.settings.reducedMotion)) { this.staggered.add(r); staggerIn(this.views[r].el); }
      // while the screens slide, the ambient motes and button loops hold still (they would add style work to every
      // frame of the switch); an attribute only selectors with class features read, so this restyles a few elements
      this.root.setAttribute('data-sw', '');
      clearTimeout(this.swTimer);
      this.swTimer = window.setTimeout(() => this.root.removeAttribute('data-sw'), 520);
    }
    for (const [k, b] of Object.entries(this.navBtns)) {
      b.classList.toggle('on', k === r);
      if (k === r) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    }
    if (push && location.hash !== `#${r}`) history.replaceState(null, '', `#${r}`);
    this.views[r].show();
    if (r === 'garage' && !this.intro) music.play('garage');
    this.maybeShowUpdate();
    // 1.25: the coach measures its targets on the new screen (a forced layout of the whole screen); after a switch it
    // waits until the slide has finished instead of doing that in the slide's first frame
    if (prev !== r && this.started) { this.guide?.hideNow(); if (this.guide) this.guide.holdUntil = performance.now() + 350; clearTimeout(this.guideTimer); this.guideTimer = window.setTimeout(() => this.guide?.update(), 360); }
    else this.guide?.update();
  }
  private guideTimer = 0;

  /**
   * Screen change: a shared-axis slide and fade on the compositor (transform and opacity only, ~240 ms). The views
   * stay mounted (hidden ones skip style, layout and paint through content-visibility), so coming back to a screen
   * re-uses its layout instead of rebuilding it. A tap mid-transition starts the next one from where this one is.
   */
  private viewAnims = new Map<HTMLElement, Animation[]>();
  private swap(out: HTMLElement, inn: HTMLElement, dir: number) {
    // an interrupted transition continues from the views' current look instead of jumping
    const now = (el: HTMLElement) => {
      if (!this.viewAnims.has(el)) return null;
      const cs = getComputedStyle(el);
      return { opacity: cs.opacity, transform: cs.transform };
    };
    const inFrom = now(inn), outFrom = now(out);
    for (const list of this.viewAnims.values()) for (const a of list) a.cancel();
    this.viewAnims.clear();
    for (const v of Object.values(this.views)) v.el.classList.remove('leaving');
    if (!this.started || typeof inn.animate !== 'function' || reducedMotion(this.game.state.settings.reducedMotion)) return;
    out.classList.add('leaving');
    // 1.25 a shared-axis switch with the fade and the move on separate clocks: the old screen fades out quickly
    // (gone in ~110 ms, so the two never sit on top of each other as a double image) while it drifts away; the new one
    // fades in just behind it and glides in from a little further with a hint of depth on a long ease-out
    const enter = [
      inn.animate([{ opacity: inFrom?.opacity ?? '0' }, { opacity: '1' }], { duration: 200, delay: inFrom ? 0 : 45, easing: 'cubic-bezier(.3, 0, .2, 1)', fill: 'backwards' }),
      inn.animate([{ transform: inFrom?.transform ?? `translate3d(${dir * 42}px, 0, 0) scale(.985)` }, { transform: 'translate3d(0, 0, 0) scale(1)' }], { duration: 360, easing: 'cubic-bezier(.22, 1, .36, 1)' }),
    ];
    const exit = [
      out.animate([{ opacity: outFrom?.opacity ?? '1' }, { opacity: '0' }], { duration: 110, easing: 'cubic-bezier(.4, 0, 1, 1)', fill: 'forwards' }),
      out.animate([{ transform: outFrom?.transform ?? 'translate3d(0, 0, 0)' }, { transform: `translate3d(${dir * -30}px, 0, 0) scale(.99)` }], { duration: 200, easing: 'cubic-bezier(.4, 0, .6, 1)', fill: 'forwards' }),
    ];
    this.viewAnims.set(inn, enter).set(out, exit);
    enter[1].onfinish = () => { if (this.viewAnims.get(inn) === enter) this.viewAnims.delete(inn); };
    exit[1].onfinish = () => {
      if (this.viewAnims.get(out) !== exit) return;
      this.viewAnims.delete(out);
      out.classList.remove('leaving');
      for (const a of exit) a.cancel();
    };
  }

  onEvents(ev: GameEvent[]) {
    this.refreshTop(ev);
    for (const v of Object.values(this.views)) v.onEvents(ev);
    onSigEvents(this, ev); // 1.21 a signature part dropped: the first-find reveal, later a toast
    for (const e of ev) {
      if (e.type === 'unlock' && !this.reveal) setTimeout(() => this.promptReveal(), 450);
      // a tab that slept while visible: the gap became one bounded away claim (Game.tick); offer it when safe
      if (e.type === 'stage') setTimeout(() => this.toast(`${carById(e.car).model} stage: ${e.label} · ${e.reward}`, undefined, 3200, 'trophy'), 900);
      if (e.type === 'kitsUsed') setTimeout(() => this.toast(`Race kit used: ${e.kits.map((k) => kitById(k as KitId)?.name ?? k).join(', ')}`), 600);
      if (e.type === 'offline' && !this.busy) setTimeout(() => maybeOfflineClaim(this), 0);
      // fitting a part by hand is the lesson the 'fit' beat teaches: once done, it never shows again
      if ((e.type === 'install' || e.type === 'move-fit') && !this.game.state.tips.fit) setTimeout(() => this.game.markTip('fit'), 0);
      if (e.type === 'invalid') {
        sfx.invalid();
        if (e.reason !== 'empty') this.toast(e.reason === 'Different family' || e.reason === 'Different tier' ? 'Match two parts of the same family and tier' : e.reason, undefined, 3200, 'close', true);
      }
    }
  }

  refreshTop(ev: GameEvent[] = []) {
    const s = this.game.state;
    const set = (k: string, n: number, bump: boolean) => {
      const el = this.chips[k];
      const span = el.querySelector('.v')!;
      const v = fmt(n);
      const was = this.topVals[k];
      this.topVals[k] = n;
      if (span.textContent !== v) {
        if ((span.textContent ?? '').length !== v.length) this.refit = true;
        span.textContent = v;
        // restart the bump on the next frame instead of forcing a layout here (a merge must paint at once)
        if (bump) {
          el.classList.remove('bump'); requestAnimationFrame(() => el.classList.add('bump'));
          // 1.20: the number counts up (or down) to its new value; the true value is already in .v
          if (was !== undefined) rollNumber(el, was, n, reducedMotion(s.settings.reducedMotion));
        }
      }
    };
    const any = ev.length > 0;
    set('cash', s.cash, any);
    set('rep', s.rep, any);
    const pg = progressInfo(s);
    const of = this.chips.rep.querySelector('.of')!;
    const ofText = pg.repNext ? `/${fmt(pg.repNext)}` : '';
    if (of.textContent !== ofText) { if ((of.textContent ?? '').length !== ofText.length) this.refit = true; of.textContent = ofText; }
    this.repBar.style.width = `${Math.round(pg.repFrac * 100)}%`;
    const lv = pg.level ? `Lv ${pg.level}` : '';
    if (this.lvEl.textContent !== lv) this.lvEl.textContent = lv;
    this.lvEl.hidden = !lv;
    this.chips.rep.setAttribute('aria-label', `${lv ? `Garage Level ${pg.level}. ` : ''}Rep ${s.rep}${pg.repNext ? `, next at ${pg.repNext}: ${pg.nextWhat}` : ''}. Earned progress, never spent. Tap for details`);
    set('scrap', s.scrap, any);
    if (this.refit) { this.refit = false; this.fitTopSoon(); }
    // the "new car" badge is added once and kept (so its pop plays once, not on every refresh)
    const badge = this.navBtns.showroom.querySelector('.badge');
    if (!s.pendingReveal) badge?.remove();
    else if (!badge) this.navBtns.showroom.append(h('span', { class: 'badge' }, '1'));
  }
  /** The top bar's last shown numbers (the count-ups start from these). */
  private topVals: Record<string, number> = {};

  /** Set when a top-bar value changes length: only then can the bar need re-fitting. */
  private refit = true;
  private fitRaf = 0;
  /** Re-fit the top bar at the next frame, when layout is due anyway (never in the middle of a merge). */
  fitTopSoon() { if (!this.fitRaf) this.fitRaf = requestAnimationFrame(() => { this.fitRaf = 0; this.fitTop(); }); }
  /** Words ("Rep", "Scrap") read best, but large balances need the room: fall back to glyphs when a value would clip. */
  private topBar: HTMLElement | null = null;
  fitTop() {
    const bar = this.topBar ?? (this.topBar = this.root.querySelector('.topbar'));
    if (!bar) return;
    bar.classList.remove('compact', 'wrap', 'no-of');
    const clipping = () => Object.values(this.chips).some((c) => c.scrollWidth > c.clientWidth + 1);
    if (!clipping()) return;
    // first shorten the words (Scrap → ♻, Nitro → ⚡): the Rep threshold ("0/20") is what makes the Rep number
    // read as progress, so it stays
    bar.classList.add('compact');
    if (!clipping()) return;
    // then the Rep threshold ("/2,300"): the bar under the number still shows how far to the next one
    bar.classList.add('no-of');
    if (!clipping()) return;
    // enlarged text or very large balances: let the bar take a second row rather than cut numbers off
    bar.classList.add('wrap');
  }

  promptReveal() {
    const car = this.game.state.pendingReveal;
    if (!car || this.reveal) return;
    if (this.busy) return; // race result screen will prompt after closing
    this.openReveal(car);
  }

  openReveal(car: NonNullable<Game['state']['pendingReveal']>) {
    if (this.reveal || this.busy || this.game.state.pendingReveal !== car) return;
    this.busy = true;
    this.reveal = new RevealOverlay(this, car, () => {
      this.reveal = null;
      this.busy = false;
      this.views[this.route].show();
      if (this.game.state.pendingReveal) this.promptReveal();
      else this.maybeShowUpdate();
    });
    this.root.append(this.reveal.el);
  }

  /** Replay a car's unveil from the Showroom without touching the save. */
  replayReveal(car: NonNullable<Game['state']['pendingReveal']>) {
    if (this.reveal) return;
    this.busy = true;
    this.reveal = new RevealOverlay(this, car, () => {
      this.reveal = null;
      this.busy = false;
      this.views[this.route].show();
    }, true);
    this.root.append(this.reveal.el);
  }

  private toastMsg = '';
  private toastCount = 0;
  toast(msg: string, action?: { label: string; run: () => void }, ms = 3200, ico: IconName = 'nitro', warn = false, cls = '', style = '') {
    // Repeated notices group into one ("×3") instead of stacking over the bench or the Race button.
    const same = this.toastEl?.isConnected && this.toastMsg === msg && !action;
    this.toastCount = same ? this.toastCount + 1 : 1;
    this.toastMsg = msg;
    this.toastEl?.remove();
    clearTimeout(this.toastTimer);
    const el = h('div', { class: `toast${action ? ' has-action' : ''}${same ? ' again' : ''}${warn ? ' warn' : ''}${cls ? ` ${cls}` : ''}`, role: 'status', 'data-route': this.route, ...(style ? { style } : {}) },
      h('span', { class: 'toast-ico', 'aria-hidden': 'true' }, icon(ico)), h('span', {}, msg),
      this.toastCount > 1 ? h('span', { class: 'toast-count' }, `×${this.toastCount}`) : null,
      action ? h('button', { class: 'btn sm primary', onclick: () => { el.remove(); action.run(); } }, action.label) : null);
    this.toastEl = el;
    this.root.append(el);
    this.toastTimer = window.setTimeout(() => el.remove(), ms);
  }

  /** Rep: what it is, where it stands, and what each next threshold opens. */
  explainRep() {
    const s = this.game.state;
    const ms = repMilestones(s).slice(0, 4);
    const last = s.lastResult;
    this.sheet((close) => h('div', { class: 'explainer' },
      h('button', { class: 'btn sm close', onclick: close }, 'Close'),
      h('h2', {}, `Rep · ${fmt(s.rep)}`),
      h('p', {}, 'Rep is your racing reputation. Every race finish earns it (wins earn most) and it is never spent. Reaching a Rep threshold opens new races and, with the other requirements, new cars.'),
      last ? h('p', { class: 'last' }, `Last race: +${last.rep} Rep at ${eventById(last.eventId).name}.`) : null,
      h('h3', {}, ms.length ? 'Coming up' : 'Every Rep threshold reached'),
      ...ms.map((m) => h('div', { class: 'row' }, h('div', { class: 'grow' }, h('div', { class: 't' }, m.what), h('div', { class: 'd' }, m.also ?? '')),
        h('span', { class: 'num need' }, `${fmt(m.rep)} Rep`, h('small', {}, `${fmt(m.rep - s.rep)} to go`)))),
      P.goalStatus(s) ? h('button', { class: 'btn wide', onclick: () => { close(); openGoalSheet(this); } }, 'Everything the next car needs') : null,
      h('button', { class: 'btn wide primary', onclick: () => { close(); this.go('race'); } }, 'Race for Rep'),
    ));
  }

  /** Cash: spending money, and where it goes. */
  explainCash() {
    const s = this.game.state;
    this.sheet((close) => h('div', { class: 'explainer' },
      h('button', { class: 'btn sm close', onclick: close }, 'Close'),
      h('h2', {}, `Cash · $${fmt(s.cash)}`),
      h('p', {}, 'Cash is your spending money. Races pay it by place (live races pay the most), merges add a little, and your cars earn some while you are away.'),
      h('p', {}, 'Spend it in the Shop on parts, tune-ups and garage upgrades, or on paint and wheels in the Paint shop. Spending never lowers your Rep.'),
      h('button', { class: 'btn wide primary', onclick: () => { close(); openShop(this); } }, 'Open the Shop'),
    ));
  }

  sheet(build: (close: () => void) => HTMLElement, onClose?: () => void): () => void {
    const back = h('div', { class: 'sheet-back', 'data-route': this.route });
    const opener = document.activeElement;
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      leaveSheet(back, this.game.state.settings.reducedMotion);
      document.removeEventListener('keydown', onKey);
      onClose?.();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    back.addEventListener('click', (e) => { if (e.target === back) close(); });
    const sh = h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true' });
    sh.append(build(close));
    back.append(sh);
    this.root.append(back);
    // focus moves with the next frame's layout (focusing now would force a layout of the new sheet in this task)
    const first = sh.querySelector('button') as HTMLButtonElement | null;
    if (first) requestAnimationFrame(() => { if (first.isConnected && !back.classList.contains('closing')) first.focus({ preventScroll: true }); });
    return close;
  }

  /** Offer a staged service-worker update only on a safe screen. */
  private updateOffered = false;
  maybeShowUpdate() {
    if (!this.updateReady || this.busy || this.intro || this.updateOffered) return;
    this.updateOffered = true; // offered once; Settings keeps a Reload button afterwards
    const apply = this.updateReady;
    this.toast('An update is ready.', { label: 'Reload', run: () => { this.game.saveNow(); apply(); } }, 12000, 'play');
  }

  get topTier() { return MAX_TIER; }
}

const ROUTES: Route[] = ['garage', 'race', 'showroom'];

export interface RaceContext { eventId: string; car: CarId; view?: 'home' | 'events' }
const RACE_CTX_KEY = 'revup:raceCtx';
/** The saved race pick (a per-device convenience: unknown events and cars are dropped). */
function readRaceCtx(): RaceContext | null {
  try {
    const v = JSON.parse(localStorage.getItem(RACE_CTX_KEY) ?? 'null') as Partial<RaceContext> | null;
    if (!v || typeof v.eventId !== 'string' || typeof v.car !== 'string') return null;
    if (v.eventId) eventById(v.eventId); carById(v.car as CarId); // throw on ids this build does not know
    return { eventId: v.eventId, car: v.car as CarId, ...(v.view === 'events' || v.view === 'home' ? { view: v.view } : {}) };
  } catch { return null; }
}

/** The player's reduced-motion setting or the system's. */
export function reducedMotion(setting = false): boolean {
  return setting || document.documentElement.classList.contains('reduced') || !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Close a sheet with a short slide down and fade (compositor only), then remove it. It is marked `closing` and inert
 * at once, so nothing finds or taps it while it leaves (selectors for open sheets skip `.closing`).
 */
export function leaveSheet(back: HTMLElement, reduced = false) {
  const sh = back.querySelector<HTMLElement>('.sheet');
  if (reduced || !sh || typeof sh.animate !== 'function' || reducedMotion()) { back.remove(); return; }
  back.classList.add('closing');
  back.inert = true;
  back.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 190, easing: 'ease-in', fill: 'forwards' });
  const a = sh.animate([{ transform: 'translate3d(0, 0, 0)' }, { transform: 'translate3d(0, 42%, 0)' }], { duration: 190, easing: 'cubic-bezier(.4, 0, 1, 1)', fill: 'forwards' });
  const done = () => back.remove();
  a.onfinish = done;
  a.oncancel = done;
  setTimeout(done, 400); // a background tab never finishes animations
}

/** Earned progress for the top bar and the Garage: Rep toward its next threshold, and the Garage Level once the
 *  Job Board is open. The single adapter over progression (core/milestones progressSummary for the level). */
export function progressInfo(s: GameState): { rep: number; repNext: number | null; repFrac: number; nextWhat: string; level: number | null; levelFrac: number } {
  const ms = repMilestones(s);
  const next = ms[0] ?? null;
  // the bar fills from the last threshold passed, so each step reads as fresh progress
  const passed = [0, ...EVENTS.map((e) => e.requires.rep ?? 0), ...CARS.map((c) => c.unlock?.rep ?? 0)].filter((r) => r <= s.rep);
  const from = Math.max(...passed);
  const repFrac = next ? Math.max(0, Math.min(1, (s.rep - from) / Math.max(1, next.rep - from))) : 1;
  const gl = progressSummary(s).earned.garage;
  const levelFrac = gl.xpNext > gl.xpLevel ? Math.max(0, Math.min(1, (gl.xp - gl.xpLevel) / (gl.xpNext - gl.xpLevel))) : 1;
  return { rep: s.rep, repNext: next?.rep ?? null, repFrac, nextWhat: next?.what ?? '', level: gl.open ? gl.level : null, levelFrac };
}

/** Rep thresholds still ahead, nearest first: races that open at a Rep level and the next car's Rep. */
export function repMilestones(s: GameState): { rep: number; what: string; also?: string }[] {
  const out: { rep: number; what: string; also?: string }[] = [];
  const g = P.goalStatus(s);
  if (g && g.repNeed > s.rep) {
    const other = [!g.keystoneDone ? `a crafted T${g.tier} ${FAMILIES[g.family].name}` : '', g.event && !g.eventDone ? `a win at ${eventById(g.event).name}` : ''].filter(Boolean);
    out.push({ rep: g.repNeed, what: `The ${g.car.model}`, also: other.length ? `Also needs ${other.join(' and ')}` : 'The last thing it needs' });
  }
  for (const e of EVENTS) {
    const r = e.requires.rep;
    if (!r || r <= s.rep || e.heatOf) continue;
    const other = [e.requires.car && !s.owned.includes(e.requires.car) ? `the ${carById(e.requires.car).model}` : '',
      e.requires.beatBoss && !s.bosses.includes(e.requires.beatBoss) ? 'a rival win' : ''].filter(Boolean);
    out.push({ rep: r, what: `${e.name} race`, also: other.length ? `Also needs ${other.join(' and ')}` : 'Opens in the Race tab' });
  }
  return out.sort((a, b) => a.rep - b.rep);
}
