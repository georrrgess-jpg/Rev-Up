// Car Mastery UI (1.17, 1.18 Mastery Tiers): the Mastery sheet per car — a luxury object: the car on a lit plinth
// wearing the next rank's reward, a track of five medals (Bronze → Legend) with the current rank lit, the pinned goal,
// steps grouped by rank (ranks above the current one sealed) and each rank's reward as a collectible card; one pinned
// goal, one tap to race an eligible event (switching car if needed, started through the Race menu's live start), the
// Garage's pinned-goal strip, the Showroom's rank row, the step toast and, after a race that ranks a car up, the
// rank-up ceremony (src/ui/masteryCeremony.ts). Rules: src/core/mastery.ts. Data: src/data/mastery.ts.
import './css/mastery.css';
import { sfx } from '../audio';
import * as MA from '../core/mastery';
import type { GameEvent } from '../core/events';
import { isSuperLook } from '../data/kit';
import { TIERS, TIER_METAL, TIER_NAME, type Tier } from '../data/masteryTiers';
import { type CarId, ENABLED_CARS, carById, eventById, finishStripe } from '../data/tables';
import { drawCar, drawCarGlow, fitCanvas } from '../render/car';
import type { App } from './app';
import { h } from './dom';
import { icon } from './icons';
import { playMasteryCeremony } from './masteryCeremony';
import { drawMasteryMedal } from '../render/masteryFx';

const model = (car: CarId) => carById(car).model;
const short = (car: CarId) => model(car).split(' ')[0];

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

/** "Gold 2/3" (the rank being worked on), or "Legend" once reached, for the Showroom badge. */
export function masteryBadge(app: App, car: CarId): string {
  const s = app.game.state;
  const cur = MA.currentTier(s, car);
  return cur ? MA.tierLabel(s, car, cur) : MA.pathFor(car) ? 'Legend' : '';
}

// ---------------------------------------------------------------- medals (src/render/masteryFx.ts drawMasteryMedal)

const MEDAL_PX = { sm: 26, md: 44, lg: 64 } as const;
const medalCache = new Map<string, HTMLCanvasElement>();
/** A medal: `state` lit (the rank being worked on), done (reached), sealed (above: dimmed, unlit). Drawn once per tier
 *  and size into a cached bitmap, then copied (the sheet rebuilds on every game event). */
export function medal(t: Tier, state: 'done' | 'lit' | 'sealed' | 'plain' = 'plain', size: keyof typeof MEDAL_PX = 'md'): HTMLElement {
  const [base, light, dark] = TIER_METAL[t];
  const px = MEDAL_PX[size];
  const dpr = Math.min(3, Math.max(1, Math.round((typeof devicePixelRatio === 'number' ? devicePixelRatio : 1) * 2) / 2));
  const el = h('span', { class: `ms-medal t-${t} ${state} ${size}`, style: `--m0:${base};--m1:${light};--m2:${dark}`, 'aria-hidden': 'true' });
  const cv = h('canvas', { width: String(px * dpr), height: String(px * dpr) });
  const ctx = cv.getContext?.('2d');
  if (ctx) {
    const key = `${t}|${px}|${dpr}`;
    let src = medalCache.get(key);
    if (!src) {
      src = document.createElement('canvas');
      src.width = px * dpr; src.height = px * dpr;
      const c = src.getContext('2d');
      if (c) { c.scale(dpr, dpr); try { drawMasteryMedal(c, px / 2, px / 2, px * (t === 'legend' ? 0.66 : 0.8), t, 0.35); } catch { /* art not ready: the CSS rim shows */ } }
      medalCache.set(key, src);
    }
    ctx.drawImage(src, 0, 0);
  }
  el.append(cv);
  return el;
}

/** The five medals on a rail, the reached ones solid, the current one lit with its progress filling the rail. */
function tierTrack(app: App, car: CarId, onPick?: (t: Tier) => void): HTMLElement {
  const s = app.game.state;
  const reached = MA.tiersReached(s, car);
  const cur = MA.currentTier(s, car);
  const curP = cur ? MA.tierProgress(s, car, cur) : null;
  // the rail fills to the reached medals plus the current rank's share of the way to its medal
  const filled = reached.length - 1 + (cur && curP ? curP.done / curP.total : 0);
  const pct = Math.max(0, Math.min(100, (filled / (TIERS.length - 1)) * 100));
  return h('div', { class: 'ms-track', role: 'list', 'aria-label': `Mastery ranks: ${cur ? `${MA.tierLabel(s, car, cur)} in progress` : 'Legend reached'}` },
    h('span', { class: 'ms-rail', 'aria-hidden': 'true' }, h('i', { style: `width:${pct}%` })),
    ...TIERS.map((t) => {
      const st = reached.includes(t) ? 'done' : t === cur ? 'lit' : 'sealed';
      const p = MA.tierProgress(s, car, t);
      return h('button', { class: `ms-tier ${st}`, role: 'listitem', 'aria-label': `${TIER_NAME[t]}: ${st === 'done' ? 'reached' : st === 'lit' ? `${p.done} of ${p.total} steps` : 'sealed'}`, onclick: () => onPick?.(t) },
        medal(t, st, 'md'), h('small', {}, TIER_NAME[t]), h('em', { class: 'num' }, st === 'done' ? '✓' : `${p.done}/${p.total}`));
    }));
}

// ---------------------------------------------------------------- reward cards (collectibles)

/** The emblem drawn on a reward card for its kind (CSS art in the car's own colours). */
function emblem(car: CarId, t: Tier): HTMLElement {
  const sig = MA.pathFor(car)!.sig;
  const kind = MA.tierReward(car, t).kind;
  const el = h('span', { class: `ms-emb e-${kind}`, style: `--sg:${sig.glow};--sc:${sig.caliper};--sp:${sig.paint};--sr:${sig.rim ?? sig.caliper};--sl:${sig.leds ?? sig.glow}`, 'aria-hidden': 'true' });
  if (kind === 'plate') el.append(medal(t, 'done', 'sm'));
  if (kind === 'rims') el.append(h('i'));
  if (kind === 'livery') el.append(h('i'), h('i'));
  if (kind === 'legend') el.append(h('i'));
  return el;
}

function rewardCard(car: CarId, t: Tier, state: 'owned' | 'next' | 'sealed'): HTMLElement {
  const r = MA.tierReward(car, t);
  const extra: string[] = [];
  if (r.cash) extra.push(`$${r.cash.toLocaleString('en-US')}`);
  if (r.part) extra.push(`Polished T${r.part.tier} ${r.part.family[0].toUpperCase()}${r.part.family.slice(1)}`);
  if (r.crates) extra.push(`${r.crates} crate${r.crates > 1 ? 's' : ''}`);
  if (r.scrap) extra.push(`${r.scrap} scrap`);
  const [base, light, dark] = TIER_METAL[t];
  return h('div', { class: `ms-card r-${t} ${state}`, style: `--m0:${base};--m1:${light};--m2:${dark}` },
    emblem(car, t),
    h('span', { class: 'ms-card-txt' },
      h('small', {}, `${TIER_NAME[t]} reward${state === 'owned' ? ' · owned' : ''}`),
      h('b', {}, MA.tierItemLabel(car, t)),
      h('span', { class: 'ms-card-x' }, extra.join(' · '))),
    h('span', { class: 'ms-card-seal', 'aria-hidden': 'true' }, state === 'owned' ? icon('check') : state === 'sealed' ? icon('lock') : null));
}

// ---------------------------------------------------------------- the Mastery sheet

/** Open the Mastery sheet for an owned car (arrows step through the other owned cars). */
export function openMastery(app: App, car0: CarId, opts: { onClose?: () => void } = {}): () => void {
  const game = app.game;
  const cars = () => game.state.owned.filter((c) => ENABLED_CARS.some((e) => e.id === c) && MA.pathFor(c));
  let car: CarId = cars().includes(car0) ? car0 : game.state.activeCar;
  let raf = 0;
  const bitmap = { key: '', cv: null as HTMLCanvasElement | null };
  let unsub: (() => void) | null = null;
  let onResize: (() => void) | null = null;
  /** the rank the plinth shows (the rank being worked on by default; a tap on a medal shows that rank's reward) */
  let show: Tier | null = null;
  let fresh = true; // the sheen sweep plays when the sheet opens or the car changes

  return app.sheet((close) => {
    const root = h('div', { class: 'mastery' });
    queueMicrotask(() => root.parentElement?.classList.add('ms-sheet'));
    const canvas = h('canvas', { class: 'ms-car', 'aria-hidden': 'true' });

    /** The car wearing the shown rank's reward on a lit plinth; supercars (and Legend) breathe their light blades. */
    const draw = (t = 0) => {
      if (!canvas.isConnected) return;
      const { w, h: hh } = fitCanvas(canvas, 2);
      const ctx = canvas.getContext('2d');
      if (!ctx || w < 4 || hh < 4) return;
      const cls = carById(car);
      const tier = show ?? MA.currentTier(game.state, car) ?? 'legend';
      const look = MA.previewLook(game.state, car, tier);
      const [mBase, mLight, mDark] = TIER_METAL[tier];
      const sig = MA.pathFor(car)!.sig;
      // studio: a deep backdrop, a spotlight cone from above, a soft floor
      const bg = ctx.createLinearGradient(0, 0, 0, hh);
      bg.addColorStop(0, '#171b22'); bg.addColorStop(0.62, '#0d1016'); bg.addColorStop(1, '#050608');
      ctx.fillStyle = bg; ctx.fillRect(0, 0, w, hh);
      const cone = ctx.createRadialGradient(w / 2, -hh * 0.2, 0, w / 2, -hh * 0.2, hh * 1.25);
      cone.addColorStop(0, 'rgba(255,248,230,.30)'); cone.addColorStop(0.55, 'rgba(255,248,230,.07)'); cone.addColorStop(1, 'rgba(255,248,230,0)');
      ctx.fillStyle = cone;
      ctx.beginPath(); ctx.moveTo(w * 0.36, 0); ctx.lineTo(w * 0.64, 0); ctx.lineTo(w * 0.96, hh); ctx.lineTo(w * 0.04, hh); ctx.closePath(); ctx.fill();
      const gy = hh * 0.74;
      const len = Math.min(w * 0.74, hh * 1.8);
      const x0 = (w - len) / 2 - len * 0.04;
      // the plinth: a brushed disc with a polished edge in the rank's metal
      const pr = Math.min(w * 0.46, len * 0.62), ph = pr * 0.16, py = gy + ph * 0.25;
      const side = ctx.createLinearGradient(w / 2 - pr, 0, w / 2 + pr, 0);
      side.addColorStop(0, mDark); side.addColorStop(0.35, mBase); side.addColorStop(0.5, mLight); side.addColorStop(0.65, mBase); side.addColorStop(1, mDark);
      ctx.fillStyle = side;
      ctx.beginPath(); ctx.ellipse(w / 2, py + ph * 0.55, pr, ph, 0, 0, Math.PI); ctx.lineTo(w / 2 - pr, py); ctx.ellipse(w / 2, py, pr, ph, 0, Math.PI, 0, true); ctx.closePath(); ctx.fill();
      const top = ctx.createLinearGradient(0, py - ph, 0, py + ph);
      top.addColorStop(0, '#2a3038'); top.addColorStop(1, '#14181e');
      ctx.fillStyle = top; ctx.beginPath(); ctx.ellipse(w / 2, py, pr, ph, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = mLight; ctx.globalAlpha = 0.55; ctx.lineWidth = 1; ctx.stroke(); ctx.globalAlpha = 1;
      const pool = ctx.createRadialGradient(w / 2, py, 0, w / 2, py, pr);
      pool.addColorStop(0, `${sig.glow}55`); pool.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = pool; ctx.beginPath(); ctx.ellipse(w / 2, py, pr, ph, 0, 0, Math.PI * 2); ctx.fill();
      const key = `${car}|${w}|${hh}|${look.paint}|${JSON.stringify(look.style)}`;
      if (bitmap.key !== key || !bitmap.cv) {
        const cv = bitmap.cv ?? document.createElement('canvas');
        cv.width = w; cv.height = hh;
        const c2 = cv.getContext('2d')!;
        c2.clearRect(0, 0, w, hh);
        drawCar(c2, car, x0, gy, len, { paint: look.paint, trim: cls.trim, livery: finishStripe(car, look.paint), style: look.style, detail: true, light: 0.78, wheelAngle: 0.35 });
        bitmap.key = key; bitmap.cv = cv;
      }
      ctx.drawImage(bitmap.cv, 0, 0);
      if (isSuperLook(car) || tier === 'legend') drawCarGlow(ctx, car, x0, gy, len, look.paint, cls.trim, look.style, game.state.settings.reducedMotion ? 0.8 : 0.62 + 0.38 * (0.5 + 0.5 * Math.sin(t / 650)));
    };
    const animate = () => {
      cancelAnimationFrame(raf);
      const tier = show ?? MA.currentTier(game.state, car) ?? 'legend';
      if (!(isSuperLook(car) || tier === 'legend') || game.state.settings.reducedMotion) { draw(0); return; }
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
      const pin = s.masteryPath?.pin;
      const reached = MA.tiersReached(s, car);
      const cur = MA.currentTier(s, car);
      const top = MA.carTier(s, car);
      const list = cars();
      const idx = list.indexOf(car);
      const stepCar = (d: number) => { car = list[(idx + d + list.length) % list.length]; show = null; fresh = true; build(); };
      const shown = show ?? cur ?? 'legend';

      const stepRow = (v: MA.StepView, n: number) => {
        const pinned = pin?.car === car && pin.step === v.step.id;
        const course = v.step.course && v.step.course !== 'any' && !v.step.text.includes(MA.COURSE_NAME[v.step.course]) ? MA.COURSE_NAME[v.step.course] : null;
        const pct = Math.round((v.p / v.target) * 100);
        const open = !v.done && !v.locked;
        const evId = open ? MA.raceFor(s, car, v.step.id) : null;
        return h('li', { class: `ms-step${v.done ? ' done' : ''}${pinned ? ' pinned' : ''}`, 'data-step': v.step.id },
          h('div', { class: 'ms-num', 'aria-hidden': 'true' }, v.done ? icon('check') : String(n)),
          h('div', { class: 'ms-body' },
            h('div', { class: 'ms-top' },
              h('b', {}, v.step.title),
              h('span', { class: `ms-kind ${v.skill ? 'skill' : 'count'}` }, v.skill ? 'Challenge' : 'Progress')),
            h('p', { class: 'ms-text' }, v.step.text, course ? h('span', { class: 'ms-course' }, ` · on ${course}`) : null,
              v.step.perEvent ? h('span', { class: 'ms-course' }, ` · up to ${v.step.perEvent} at one event`) : null),
            v.done ? null : h('div', { class: 'ms-bar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(v.target), 'aria-valuenow': String(v.p), 'aria-label': `${v.step.title}: ${MA.progressText(v)}` }, h('i', { style: `width:${pct}%` })),
            h('div', { class: 'ms-foot' },
              h('span', { class: 'ms-prog num' }, MA.progressText(v)),
              h('span', { class: 'ms-reward' }, icon('cash'), MA.rewardLabel(car, MA.stepReward(v.step)))),
            open ? h('div', { class: 'ms-acts' },
              h('button', { class: `btn sm ms-pin${pinned ? ' on' : ''}`, 'aria-pressed': String(pinned), 'aria-label': pinned ? `Unpin ${v.step.title}` : `Pin ${v.step.title} as your goal`, onclick: () => {
                game.pinMastery(car, pinned ? null : v.step.id);
                app.toast(pinned ? 'Goal unpinned' : `Pinned: ${v.step.title} · shown in the Garage and the Race menu`);
                build();
              } }, pinned ? 'Pinned' : 'Pin'),
              h('button', { class: `btn sm primary-lite ms-race${evId ? '' : ' off'}`, 'aria-label': evId ? `Race ${eventById(evId).name} in the ${model(car)} for ${v.step.title}` : 'No open race for this step yet', onclick: () => {
                if (!evId) { app.toast('No open race counts for this step yet'); return; }
                close();
                requestAnimationFrame(() => raceForStep(app, car, v.step.id));
              } }, icon('flag'), h('span', { class: 'stack' }, 'Race', h('small', {}, evId ? eventById(evId).name : 'none open')))) : null));
      };

      /** One rank: its medal and state, its reward card, its steps (a sealed rank shows what it asks, not the rows). */
      const tierSection = (t: Tier) => {
        const steps = views.filter((v) => v.tier === t);
        const p = MA.tierProgress(s, car, t);
        const state = reached.includes(t) ? 'done' : t === cur ? 'lit' : 'sealed';
        const prev = TIERS[TIERS.indexOf(t) - 1];
        return h('section', { class: `ms-rank ${state} r-${t}`, 'aria-label': `${TIER_NAME[t]} rank` },
          h('header', { class: 'ms-rank-h' },
            medal(t, state, 'sm'),
            h('h3', {}, TIER_NAME[t]),
            h('span', { class: 'ms-rank-s num' }, state === 'done' ? 'Complete' : state === 'lit' ? `${p.done}/${p.total} · in progress` : `Sealed · opens after ${TIER_NAME[prev]}`)),
          rewardCard(car, t, state === 'done' ? 'owned' : state === 'lit' ? 'next' : 'sealed'),
          state === 'sealed'
            ? h('div', { class: 'ms-sealed' }, h('span', { class: 'ms-wax', 'aria-hidden': 'true' }, icon('lock')),
              h('p', {}, `${steps.length} steps: `, steps.map((v) => v.step.title).join(' · ')))
            : state === 'done'
            ? h('p', { class: 'ms-donelist' }, icon('check'), steps.map((v) => v.step.title).join(' · '))
            : h('ol', { class: 'ms-path', 'aria-label': `${TIER_NAME[t]} steps` }, ...steps.map((v, i) => stepRow(v, i + 1))));
      };

      // the goal that matters now: the pinned step if it is this car's, else the current rank's next step
      const pinV = pin?.car === car ? views.find((v) => v.step.id === pin.step && !v.done && !v.locked) : undefined;
      const goalV = pinV ?? MA.nextStep(s, car);
      const goal = goalV && !goalV.locked ? (() => {
        const ev = MA.raceFor(s, car, goalV.step.id);
        return h('div', { class: `ms-goal${pinV ? ' pinned' : ''}` },
          h('div', { class: 'ms-goal-t' },
            h('small', {}, pinV ? 'Pinned goal' : 'Next goal', ' · ', MA.tierLabel(s, car, goalV.tier)),
            h('b', {}, goalV.step.title),
            h('span', {}, goalV.step.text),
            h('span', { class: 'ms-bar', 'aria-hidden': 'true' }, h('i', { style: `width:${Math.round((goalV.p / goalV.target) * 100)}%` })),
            h('em', { class: 'num' }, MA.progressText(goalV), ' · ', MA.stepRewardLabel(s, car, goalV.step))),
          h('button', { class: `btn primary ms-goal-race${ev ? '' : ' off'}`, 'aria-label': ev ? `Race ${eventById(ev).name} for ${goalV.step.title}` : 'No open race for this step yet', onclick: () => {
            if (!ev) { app.toast('No open race counts for this step yet'); return; }
            close(); requestAnimationFrame(() => raceForStep(app, car, goalV.step.id));
          } }, icon('flag'), 'Race'));
      })() : null;

      const owned = (s.owns ?? []);
      const unworn = TIERS.some((t) => MA.tierReward(car, t).items.some((i) => owned.includes(i.id) && s.style[car]?.kit?.[i.slot] !== i.value))
        || (MA.signatureEarned(s, car) && !MA.signatureWorn(s, car));
      const caption = shown === cur
        ? `Preview · ${TIER_NAME[shown]} reward: ${MA.tierItemLabel(car, shown)}`
        : reached.includes(shown) ? `${TIER_NAME[shown]} · ${MA.tierItemLabel(car, shown)} · owned` : `Preview · ${TIER_NAME[shown]} reward (sealed)`;

      root.classList.toggle('sheen', fresh && !s.settings.reducedMotion);
      fresh = false;
      root.replaceChildren(...([
        h('div', { class: 'ms-head' },
          list.length > 1 ? h('button', { class: 'btn sm ms-nav', 'aria-label': 'Previous car', onclick: () => stepCar(-1) }, icon('prev')) : null,
          h('div', { class: 'ms-title' },
            h('small', {}, 'Car Mastery'),
            h('h2', {}, model(car)),
            h('span', { class: 'ms-rankline' }, top ? medal(top, 'done', 'sm') : null, h('span', {}, top === 'legend' ? `${path.sig.name} Legend` : top ? `${TIER_NAME[top]} rank` : 'Unranked', cur ? ` · ${MA.tierLabel(s, car, cur)}` : ''))),
          list.length > 1 ? h('button', { class: 'btn sm ms-nav', 'aria-label': 'Next car', onclick: () => stepCar(1) }, icon('next')) : null,
          h('button', { class: 'btn sm topx', 'aria-label': 'Close', onclick: () => close() }, icon('close'))),
        h('div', { class: `ms-stage r-${shown}` }, h('div', { class: 'ms-sig' }, h('b', {}, `${path.sig.name}`), h('small', {}, caption)), canvas),
        tierTrack(app, car, (t) => { show = t === show ? null : t; bitmap.key = ''; build(); }),
        goal,
        unworn && reached.length ? h('button', { class: 'btn primary ms-wear', onclick: () => { game.wearSignature(car); sfx.cash(); app.toast(`${path.sig.name} pieces on the ${model(car)}`); build(); } }, icon('paint'), `Wear the ${path.sig.name} pieces`) : null,
        h('p', { class: 'ms-lesson' }, h('b', {}, 'How it wants to be driven: '), path.lesson),
        ...TIERS.map(tierSection),
        h('p', { class: 'ms-note' }, 'Only the current rank tracks; finish its steps to rank up and unseal the next. Progress steps add up over races (a close loss still counts); challenges need one live race. Crew runs count only for podiums and wins. Rewards belong to this car alone and are never sold. Mastery never blocks a car unlock.'),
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

/** 1.18 the Showroom car page's Mastery row: the car's rank medal, the rank in progress and its bar, the next step. */
export function masteryRow(app: App, car: CarId, onClose?: () => void): HTMLElement | null {
  const s = app.game.state;
  if (!MA.pathFor(car)) return null;
  const top = MA.carTier(s, car);
  const cur = MA.currentTier(s, car);
  const p = cur ? MA.tierProgress(s, car, cur) : null;
  const nx = MA.nextStep(s, car);
  const label = cur ? MA.tierLabel(s, car, cur) : `${MA.pathFor(car)!.sig.name} Legend`;
  return h('button', { class: 'btn hero-mastery ms-row', 'aria-label': `Mastery for the ${model(car)}: ${top ? `${TIER_NAME[top]} rank` : 'unranked'}${cur ? `, ${label}` : ''}${nx ? `. Next: ${nx.step.title}, ${MA.progressText(nx)}` : ''}`, onclick: () => openMastery(app, car, { onClose }) },
    medal(top ?? cur ?? 'bronze', top ? 'done' : 'sealed', 'sm'),
    h('span', { class: 'stack' },
      h('span', {}, 'Mastery ', h('span', { class: 'ms-badge num' }, label)),
      p ? h('span', { class: 'ms-mini', 'aria-hidden': 'true' }, h('i', { style: `width:${Math.round((p.done / p.total) * 100)}%` })) : null,
      h('small', {}, nx ? `${nx.step.title} · ${MA.progressText(nx)}` : 'Every rank reached')));
}

/** The Garage's pinned-goal strip (under the Next Goal card): the car's rank medal, what you were chasing and its
 *  progress, and one tap to race. */
export class MasteryPin {
  el: HTMLElement;
  private label: HTMLElement;
  private prog: HTMLElement;
  private bar: HTMLElement;
  private med: HTMLElement;
  private race: HTMLButtonElement;
  private key = '';

  constructor(private app: App) {
    this.label = h('span', { class: 'mp-t' });
    this.prog = h('span', { class: 'mp-p num' });
    this.bar = h('i');
    this.med = h('span', { class: 'mp-m' });
    const open = h('button', { class: 'mp-open', onclick: () => { const p = MA.pinnedStep(app.game.state); if (p) openMastery(app, p.car); } },
      this.med, h('span', { class: 'mp-txt' }, this.label, this.prog), h('span', { class: 'mp-bar', 'aria-hidden': 'true' }, this.bar));
    this.race = h('button', { class: 'btn sm primary-lite mp-race', onclick: () => { const p = MA.pinnedStep(app.game.state); if (p) raceForStep(app, p.car, p.v.step.id); } }, icon('flag'), 'Race');
    this.el = h('div', { class: 'mpin', role: 'group', 'aria-label': 'Pinned mastery goal', hidden: true }, open, this.race);
  }

  render() {
    const s = this.app.game.state;
    const p = MA.pinnedStep(s);
    if (!p) { this.el.hidden = true; this.key = ''; return; }
    const tl = MA.tierLabel(s, p.car, p.v.tier);
    const key = `${p.car}|${p.v.step.id}|${p.v.p}|${s.activeCar}|${tl}`;
    this.el.hidden = false;
    if (key === this.key) return;
    this.key = key;
    this.med.replaceChildren(medal(p.v.tier, 'lit', 'sm'));
    this.label.textContent = `${short(p.car)} · ${p.v.step.title}`; // the medal shows the rank (full text in the aria label)
    this.prog.textContent = MA.progressText(p.v);
    this.bar.style.width = `${Math.round((p.v.p / p.v.target) * 100)}%`;
    const ev = MA.raceFor(s, p.car, p.v.step.id);
    this.race.classList.toggle('off', !ev);
    this.race.setAttribute('aria-label', ev ? `Race ${eventById(ev).name} in the ${model(p.car)} for ${p.v.step.title}` : 'No open race for this step yet');
    this.el.setAttribute('aria-label', `Pinned mastery goal: ${model(p.car)}, ${tl}, ${p.v.step.title}: ${p.v.step.text}. ${MA.progressText(p.v)}. Reward: ${MA.stepRewardLabel(s, p.car, p.v.step)}`);
  }
}

/** Celebrate completed steps once the race and its results are closed: a toast for a step, the rank-up ceremony
 *  (src/ui/masteryCeremony.ts) for a step that completes its rank. */
let feedbackOn = false;
export function initMasteryFeedback(app: App) {
  if (feedbackOn) return;
  feedbackOn = true;
  const queue: Extract<GameEvent, { type: 'mastery' }>[] = [];
  let timer = 0;
  const next = (ms: number) => { timer = queue.length ? window.setTimeout(flush, ms) : 0; };
  const flush = () => {
    timer = 0;
    if (!queue.length) return;
    if (app.busy) { timer = window.setTimeout(flush, 600); return; }
    const e = queue.shift()!;
    document.querySelector('.mpin')?.classList.add('mp-hit');
    setTimeout(() => document.querySelector('.mpin')?.classList.remove('mp-hit'), 1200);
    if (e.rankUp) {
      const t = e.rankUp;
      const sig = MA.pathFor(e.car)?.sig;
      timer = -1; // the ceremony holds the queue until it is closed
      let done = false;
      const t0 = performance.now();
      const after = () => {
        if (done) return;
        done = true;
        // a ceremony that closed at once (not drawn, or failed): say it in a toast instead
        const fast = performance.now() - t0 < 300;
        if (fast) {
          if (t === 'legend') sfx.fanfare(); else sfx.cash();
          app.toast(`${TIER_NAME[t]} rank · ${model(e.car)}! ${MA.tierRewardLabel(e.car, t)}`, { label: 'Wear it', run: () => { app.game.wearSignature(e.car); openMastery(app, e.car); } }, 5200);
        }
        next(fast ? 5400 : 600);
      };
      try {
        playMasteryCeremony(app, {
          car: e.car, tier: t,
          title: t === 'legend' ? `${sig?.name ?? model(e.car)} Legend` : `${sig?.name ?? model(e.car)} · rank ${TIERS.indexOf(t) + 1} of ${TIERS.length}`,
          rewards: MA.ceremonyRewards(e.car, t),
          onWear: () => { app.game.wearSignature(e.car); },
        }).then(after, after);
      } catch (err) { console.warn('mastery ceremony failed', err); after(); }
      return;
    }
    sfx.cash();
    app.toast(`Mastery · ${model(e.car)}: ${e.title} · ${e.tier ? `${MA.tierLabel(app.game.state, e.car, e.tier)} · ` : ''}${e.reward}`, { label: 'See', run: () => openMastery(app, e.car) }, 5200);
    next(5400);
  };
  app.game.subscribe((ev) => {
    for (const e of ev) if (e.type === 'mastery') queue.push(e);
    // a step that ranked the car up is celebrated by the ceremony alone (drop the same race's other step toasts)
    if (queue.some((q) => q.rankUp)) {
      for (let i = queue.length - 1; i >= 0; i--) if (!queue[i].rankUp && queue.some((q) => q.rankUp && q.car === queue[i].car)) queue.splice(i, 1);
    }
    if (queue.length && !timer) timer = window.setTimeout(flush, 700);
  });
}
