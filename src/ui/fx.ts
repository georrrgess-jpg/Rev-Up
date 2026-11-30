/**
 * 1.20 Night Garage micro-interactions (MAINUI): a ripple on every tap of a button (sparks on the primary ones),
 * count-ups for the top bar's numbers, and the screen-entry stagger. Transform/opacity only (theme.css draws them);
 * each is skipped under reduced motion (the setting or the system's).
 */
import { fmt } from './dom';

// (not the nav: its sliding pill is the tab's feedback)
const TAP = '.btn, .iconbtn, .topbar .chip, .rm-sort .chip';

/** One delegated listener: a ripple from the touch point, and sparks from a primary button. Never on the bench, the
 *  spare rack or a live race (those taps have their own payoff and must stay as light as possible). */
export function installTapFx(root: HTMLElement, reduced: () => boolean) {
  root.addEventListener('pointerdown', (e) => {
    if (e.button > 0 || reduced()) return;
    const t = (e.target as Element | null)?.closest?.<HTMLElement>(TAP);
    if (!t || (t as HTMLButtonElement).disabled || t.closest('.racescreen, .board, .tray, .reveal')) return;
    const r = t.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const x = e.clientX - r.left, y = e.clientY - r.top;
    const size = Math.ceil(Math.hypot(Math.max(x, r.width - x), Math.max(y, r.height - y)) * 2);
    const wrap = document.createElement('span');
    wrap.className = 'fx-rip';
    wrap.setAttribute('aria-hidden', 'true');
    const dot = document.createElement('i');
    dot.className = 'fx-dot';
    dot.style.cssText = `width:${size}px;height:${size}px;left:${x - size / 2}px;top:${y - size / 2}px`;
    wrap.append(dot);
    t.append(wrap);
    let sparks: HTMLElement | null = null;
    if (t.matches('.btn.primary:not(.off)')) {
      sparks = document.createElement('span');
      sparks.className = 'fx-sparks';
      sparks.setAttribute('aria-hidden', 'true');
      sparks.style.cssText = `left:${x}px;top:${y}px`;
      const n = 6;
      const dots: [HTMLElement, number, number][] = [];
      for (let k = 0; k < n; k++) {
        const s = document.createElement('i');
        s.className = 'fx-spark';
        dots.push([s, Math.round((360 / n) * k + Math.random() * 30 - 15), Math.round(22 + Math.random() * 16)]);
        sparks.append(s);
      }
      t.append(sparks);
      // explicit transforms (no custom properties in keyframes), so each spark runs on the compositor
      for (const [s, a, r] of dots) s.animate([{ transform: `rotate(${a}deg) translate3d(0, 0, 0) scale(1)`, opacity: 1 }, { transform: `rotate(${a}deg) translate3d(${r}px, 0, 0) scale(.3)`, opacity: 0 }],
        { duration: 460, easing: 'cubic-bezier(.15, .7, .3, 1)', fill: 'forwards' });
    }
    setTimeout(() => { wrap.remove(); sparks?.remove(); }, 620);
  }, { passive: true, capture: true });
}

/** Roll a top-bar number from its old value to its new one (~0.55 s, ease-out). The true value is already in `.v`;
 *  the rolling copy draws over it, then hands back. */
const rolls = new WeakMap<HTMLElement, number>();
export function rollNumber(chip: HTMLElement, from: number, to: number, reduced: boolean) {
  const roll = chip.querySelector<HTMLElement>('.vroll');
  const prev = rolls.get(chip);
  if (prev) cancelAnimationFrame(prev);
  chip.dataset.dir = to < from ? 'down' : 'up';
  if (!roll || reduced || from === to || !Number.isFinite(from) || !Number.isFinite(to)) { chip.classList.remove('rolling'); rolls.delete(chip); return; }
  const t0 = performance.now(), dur = Math.min(700, 380 + Math.log10(Math.abs(to - from) + 1) * 60);
  let last = '';
  const step = (now: number) => {
    const k = Math.min(1, (now - t0) / dur);
    const e = 1 - (1 - k) ** 3;
    const txt = fmt(Math.round(from + (to - from) * e));
    if (txt !== last) { roll.textContent = txt; last = txt; }
    if (k < 1) rolls.set(chip, requestAnimationFrame(step));
    else { chip.classList.remove('rolling'); rolls.delete(chip); }
  };
  roll.textContent = fmt(from);
  chip.classList.add('rolling');
  rolls.set(chip, requestAnimationFrame(step));
}

/** Screen entry (the first time a screen opens in a visit): its first cards arrive in a short stagger. Web Animations on a handful of elements (no
 *  class on the screen, so no style recalc of its subtree); a quick switch back restarts them. */
// the cards, not the big surfaces (the bench and the Showroom stage would cost a raster each time)
const ENTRY = ':scope .garage-body > :is(.goal-row, .carrow, .boardbar, .trayrow, .g28-bench, .g28-dock), :scope > .actions, :scope > .racehead, :scope .rm-home > *, :scope .rm-evlist > *, :scope > .scroll > :not(.show-hero)';
const entryAnims = new WeakMap<HTMLElement, Animation[]>();
export function staggerIn(view: HTMLElement) {
  for (const a of entryAnims.get(view) ?? []) a.cancel();
  if (typeof view.animate !== 'function') return;
  const els = Array.from(view.querySelectorAll<HTMLElement>(ENTRY)).slice(0, 6);
  entryAnims.set(view, els.map((el, i) => el.animate(
    [{ opacity: 0, transform: 'translate3d(0, 10px, 0)' }, { opacity: 1, transform: 'none' }],
    { duration: 260, delay: i * 30, easing: 'cubic-bezier(.2, .8, .2, 1)', fill: 'backwards' })));
}

/**
 * 1.25: an overlay screen (a race, a test drive) leaves by fading and settling back instead of vanishing, while the
 * menu underneath is already shown. It stops taking taps at once; removed when the fade ends (at once with reduced motion).
 */
export function fadeRemove(el: HTMLElement) {
  el.classList.add('leaving');
  const reduced = document.documentElement.classList.contains('reduced') || !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (reduced || typeof el.animate !== 'function') { el.remove(); return; }
  el.style.pointerEvents = 'none';
  const a = el.animate([{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(1.025)' }], { duration: 260, easing: 'cubic-bezier(.4, 0, .2, 1)', fill: 'forwards' });
  a.onfinish = () => el.remove();
  setTimeout(() => el.remove(), 600); // never left behind
}
