// 1.17 Car Mastery UI: the Mastery sheet per car (the lesson, the path with progress bars, rewards, a live preview of
// the Signature look on the actual car), one pinned goal, one tap to race an eligible event (switching car if needed,
// started through the Race menu's live start), the Garage's pinned-goal strip and the step / reward celebration.
// Rules: src/core/mastery.ts. Data: src/data/mastery.ts.
import './css/mastery.css';
import { sfx } from '../audio';
import * as MA from '../core/mastery';
import type { GameEvent } from '../core/events';
import { isSuperLook } from '../data/kit';
import { type CarId, ENABLED_CARS, carById, eventById, finishStripe } from '../data/tables';
import { drawCar, drawCarGlow, fitCanvas } from '../render/car';
import type { App } from './app';
import { h } from './dom';
import { icon } from './icons';

const model = (car: CarId) => carById(car).model;

/** One tap to a race that can advance this step: pick the event, switch to the car if needed, start it live. */
export function raceForStep(app: App, car: CarId, stepId: string): boolean {
  const s = app.game.state;
  const ev = MA.raceFor(s, car, stepId);
  if (!ev) { app.toast('No open race counts for this step yet. Keep racing to open more events.'); return false; }
  if (s.activeCar !== car) { app.game.setActiveCar(car); app.toast(`Racing the ${model(car)} for ${eventById(ev).name}`); }
  const race = app.views.race as unknown as { startLive(id: string): void };
  race.startLive(ev);
  return true;
}

/** "2/4" for the Showroom badge. */
export function masteryBadge(app: App, car: CarId): string {
  const p = MA.carProgress(app.game.state, car);
  return p.total ? `${p.done}/${p.total}` : '';
}

/** Open the Mastery sheet for an owned car (arrows step through the other owned cars). */
export function openMastery(app: App, car0: CarId, opts: { onClose?: () => void } = {}): () => void {
  const game = app.game;
  const cars = () => game.state.owned.filter((c) => ENABLED_CARS.some((e) => e.id === c) && MA.pathFor(c));
  let car: CarId = cars().includes(car0) ? car0 : game.state.activeCar;
  let raf = 0;
  const bitmap = { key: '', cv: null as HTMLCanvasElement | null };
  let unsub: (() => void) | null = null;
  let onResize: (() => void) | null = null;

  return app.sheet((close) => {
    const root = h('div', { class: 'mastery' });
    const canvas = h('canvas', { class: 'ms-car', 'aria-hidden': 'true' });

    /** The Signature look drawn on the car, studio-lit; supercars breathe their LED blades. */
    const draw = (t = 0) => {
      if (!canvas.isConnected) return;
      const { w, h: hh } = fitCanvas(canvas, 2);
      const ctx = canvas.getContext('2d');
      if (!ctx || w < 4 || hh < 4) return;
      const cls = carById(car);
      const look = MA.signatureLook(game.state, car);
      const sup = isSuperLook(car);
      const bg = ctx.createLinearGradient(0, 0, 0, hh);
      bg.addColorStop(0, '#1d2633'); bg.addColorStop(0.7, '#121820'); bg.addColorStop(0.71, '#0b0e13'); bg.addColorStop(1, '#07090c');
      ctx.fillStyle = bg; ctx.fillRect(0, 0, w, hh);
      const gy = hh * 0.82;
      const len = Math.min(w * 0.78, hh * 1.9);
      const x0 = (w - len) / 2 - len * 0.04;
      const sig = MA.pathFor(car)!.sig;
      const floor = ctx.createRadialGradient(w / 2, gy, 0, w / 2, gy, len * 0.7);
      floor.addColorStop(0, `${sig.glow}40`); floor.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = floor; ctx.fillRect(0, hh * 0.5, w, hh * 0.5);
      const key = `${car}|${w}|${hh}|${look.paint}|${JSON.stringify(look.style)}`;
      if (bitmap.key !== key || !bitmap.cv) {
        const cv = bitmap.cv ?? document.createElement('canvas');
        cv.width = w; cv.height = hh;
        const c2 = cv.getContext('2d')!;
        c2.clearRect(0, 0, w, hh);
        drawCar(c2, car, x0, gy, len, { paint: look.paint, trim: cls.trim, livery: finishStripe(car, look.paint), style: look.style, detail: true, light: 0.7, wheelAngle: 0.35 });
        bitmap.key = key; bitmap.cv = cv;
      }
      ctx.drawImage(bitmap.cv, 0, 0);
      if (sup) drawCarGlow(ctx, car, x0, gy, len, look.paint, cls.trim, look.style, game.state.settings.reducedMotion ? 0.8 : 0.62 + 0.38 * (0.5 + 0.5 * Math.sin(t / 650)));
    };
    const animate = () => {
      cancelAnimationFrame(raf);
      if (!isSuperLook(car) || game.state.settings.reducedMotion) { draw(0); return; }
      let last = 0;
      const loop = (t: number) => {
        if (!canvas.isConnected) return;
        if (t - last > 32) { last = t; draw(t); }
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
    };

    const build = () => {
      const s = game.state;
      const path = MA.pathFor(car)!;
      const views = MA.stepViews(s, car);
      const prog = MA.carProgress(s, car);
      const pin = s.masteryPath?.pin;
      const earned = MA.signatureEarned(s, car);
      const worn = MA.signatureWorn(s, car);
      const list = cars();
      const idx = list.indexOf(car);
      const step = (d: number) => { car = list[(idx + d + list.length) % list.length]; build(); };
      const fin = views[views.length - 1];

      const rows = views.map((v, i) => {
        const pinned = pin?.car === car && pin.step === v.step.id;
        const course = v.step.course && v.step.course !== 'any' && !v.step.text.includes(MA.COURSE_NAME[v.step.course]) ? MA.COURSE_NAME[v.step.course] : null;
        const pct = Math.round((v.p / v.target) * 100);
        const evId = !v.done && !v.locked ? MA.raceFor(s, car, v.step.id) : null;
        return h('li', { class: `ms-step${v.done ? ' done' : ''}${v.locked ? ' locked' : ''}${pinned ? ' pinned' : ''}${i === views.length - 1 ? ' sig' : ''}`, 'data-step': v.step.id },
          h('div', { class: 'ms-num', 'aria-hidden': 'true' }, v.done ? icon('check') : v.locked ? icon('lock') : String(i + 1)),
          h('div', { class: 'ms-body' },
            h('div', { class: 'ms-top' },
              h('b', {}, v.step.title),
              h('span', { class: `ms-kind ${v.skill ? 'skill' : 'count'}` }, v.skill ? 'Challenge' : 'Progress')),
            h('p', { class: 'ms-text' }, v.step.text, course ? h('span', { class: 'ms-course' }, ` · on ${course}`) : null,
              v.step.perEvent ? h('span', { class: 'ms-course' }, ` · up to ${v.step.perEvent} at one event`) : null),
            h('div', { class: 'ms-bar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(v.target), 'aria-valuenow': String(v.p), 'aria-label': `${v.step.title}: ${MA.progressText(v)}` }, h('i', { style: `width:${pct}%` })),
            h('div', { class: 'ms-foot' },
              h('span', { class: 'ms-prog num' }, MA.progressText(v)),
              h('span', { class: 'ms-reward' }, icon(i === views.length - 1 ? 'paint' : 'trophy'), MA.rewardLabel(car, v.step.reward))),
            v.done || v.locked ? null : h('div', { class: 'ms-acts' },
              h('button', { class: `btn sm ms-pin${pinned ? ' on' : ''}`, 'aria-pressed': String(pinned), 'aria-label': pinned ? `Unpin ${v.step.title}` : `Pin ${v.step.title} as your goal`, onclick: () => {
                game.pinMastery(car, pinned ? null : v.step.id);
                app.toast(pinned ? 'Goal unpinned' : `Pinned: ${v.step.title} · shown in the Garage and the Race menu`);
                build();
              } }, pinned ? 'Pinned' : 'Pin'),
              h('button', { class: `btn sm primary-lite ms-race${evId ? '' : ' off'}`, 'aria-label': evId ? `Race ${eventById(evId).name} in the ${model(car)} for ${v.step.title}` : 'No open race for this step yet', onclick: () => {
                if (!evId) { app.toast('No open race counts for this step yet'); return; }
                close();
                requestAnimationFrame(() => raceForStep(app, car, v.step.id));
              } }, icon('flag'), h('span', { class: 'stack' }, 'Race', h('small', {}, evId ? eventById(evId).name : 'none open'))))));
      });

      root.replaceChildren(...([
        h('div', { class: 'ms-head' },
          list.length > 1 ? h('button', { class: 'btn sm ms-nav', 'aria-label': 'Previous car', onclick: () => step(-1) }, icon('prev')) : null,
          h('div', { class: 'ms-title' }, h('small', {}, `Car Mastery · ${prog.done} of ${prog.total}`), h('h2', {}, model(car))),
          list.length > 1 ? h('button', { class: 'btn sm ms-nav', 'aria-label': 'Next car', onclick: () => step(1) }, icon('next')) : null,
          h('button', { class: 'btn sm topx', 'aria-label': 'Close', onclick: () => close() }, icon('close'))),
        h('div', { class: 'ms-stage' }, canvas,
          h('div', { class: 'ms-sig' },
            h('b', {}, `${path.sig.name} look`),
            h('small', {}, earned ? (worn ? 'On the car' : 'Earned') : `Preview · earned by ${fin.step.title}`))),
        h('p', { class: 'ms-lesson' }, h('b', {}, 'How it wants to be driven: '), path.lesson),
        earned && !worn ? h('button', { class: 'btn primary ms-wear', onclick: () => { game.wearSignature(car); sfx.cash(); app.toast(`${path.sig.name} look on the ${model(car)}`); build(); } }, icon('paint'), `Wear the ${path.sig.name} look`) : null,
        h('ol', { class: 'ms-path', 'aria-label': `${model(car)} mastery path` }, ...rows),
        h('p', { class: 'ms-note' }, 'Progress steps add up over races (a close loss still counts); challenges need one live race. Quick Races count only for podiums and wins. Mastery never blocks a car unlock.'),
      ] as (HTMLElement | null)[]).filter((x): x is HTMLElement => !!x));
      requestAnimationFrame(() => animate());
    };
    build();
    // live: a race finished while open (or another tab) redraws the path
    unsub = game.subscribe(() => { if (root.isConnected) build(); }) as unknown as () => void;
    onResize = () => { bitmap.key = ''; draw(); };
    window.addEventListener('resize', onResize);
    return root;
  }, () => {
    cancelAnimationFrame(raf);
    unsub?.();
    if (onResize) window.removeEventListener('resize', onResize);
    opts.onClose?.();
  });
}

/** The Garage's pinned-goal strip (under the Next Goal card): what you were chasing, its progress, and one tap to race. */
export class MasteryPin {
  el: HTMLElement;
  private label: HTMLElement;
  private prog: HTMLElement;
  private bar: HTMLElement;
  private race: HTMLButtonElement;
  private key = '';

  constructor(private app: App) {
    this.label = h('span', { class: 'mp-t' });
    this.prog = h('span', { class: 'mp-p num' });
    this.bar = h('i');
    const open = h('button', { class: 'mp-open', onclick: () => { const p = MA.pinnedStep(app.game.state); if (p) openMastery(app, p.car); } },
      icon('trophy', 'mp-i'), h('span', { class: 'mp-txt' }, this.label, this.prog), h('span', { class: 'mp-bar', 'aria-hidden': 'true' }, this.bar));
    this.race = h('button', { class: 'btn sm primary-lite mp-race', onclick: () => { const p = MA.pinnedStep(app.game.state); if (p) raceForStep(app, p.car, p.v.step.id); } }, icon('flag'), 'Race');
    this.el = h('div', { class: 'mpin', role: 'group', 'aria-label': 'Pinned mastery goal', hidden: true }, open, this.race);
  }

  render() {
    const s = this.app.game.state;
    const p = MA.pinnedStep(s);
    if (!p) { this.el.hidden = true; this.key = ''; return; }
    const key = `${p.car}|${p.v.step.id}|${p.v.p}|${s.activeCar}`;
    this.el.hidden = false;
    if (key === this.key) return;
    this.key = key;
    this.label.textContent = `${model(p.car).split(' ')[0]} · ${p.v.step.title}`;
    this.prog.textContent = MA.progressText(p.v);
    this.bar.style.width = `${Math.round((p.v.p / p.v.target) * 100)}%`;
    const ev = MA.raceFor(s, p.car, p.v.step.id);
    this.race.classList.toggle('off', !ev);
    this.race.setAttribute('aria-label', ev ? `Race ${eventById(ev).name} in the ${model(p.car)} for ${p.v.step.title}` : 'No open race for this step yet');
    this.el.setAttribute('aria-label', `Pinned mastery goal: ${model(p.car)}, ${p.v.step.title}: ${p.v.step.text}. ${MA.progressText(p.v)}. Reward: ${MA.rewardLabel(p.car, p.v.step.reward)}`);
  }
}

/** Celebrate completed steps: a toast once the race and results are closed, a fanfare for a Signature look. */
let feedbackOn = false;
export function initMasteryFeedback(app: App) {
  if (feedbackOn) return;
  feedbackOn = true;
  const queue: Extract<GameEvent, { type: 'mastery' }>[] = [];
  let timer = 0;
  const flush = () => {
    timer = 0;
    if (!queue.length) return;
    if (app.busy) { timer = window.setTimeout(flush, 600); return; }
    const e = queue.shift()!;
    if (e.signature) sfx.fanfare(); else sfx.cash();
    const label = e.signature ? `${model(e.car)} Signature look earned! ${e.reward}` : `Mastery · ${model(e.car)}: ${e.title} · ${e.reward}`;
    app.toast(label, e.signature ? { label: 'Wear it', run: () => { app.game.wearSignature(e.car); openMastery(app, e.car); } } : { label: 'See', run: () => openMastery(app, e.car) }, 5200);
    document.querySelector('.mpin')?.classList.add('mp-hit');
    setTimeout(() => document.querySelector('.mpin')?.classList.remove('mp-hit'), 1200);
    if (queue.length) timer = window.setTimeout(flush, 5400);
  };
  app.game.subscribe((ev) => {
    for (const e of ev) if (e.type === 'mastery') queue.push(e);
    if (queue.length && !timer) timer = window.setTimeout(flush, 700);
  });
}
