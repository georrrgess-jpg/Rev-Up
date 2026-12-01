// 1.21 Signature parts in the UI: the first-find reveal, the drop toast, the maker / trait / numbers line for inspect
// views, and the Signature collection (Parts Storage). Rules live in core/signature.ts, art in render/parts.ts.
import type { App } from './app';
import type { GameEvent } from '../core/events';
import type { GameState, Part } from '../core/state';
import { SIGS, SIG_IDS, type SigId } from '../data/signature';
import { FAMILIES } from '../data/tables';
import { foundSigs, sigNumbers } from '../core/signature';
import { partArtUrl, qualityName } from '../render/parts';
import { sfx } from '../audio';
import { h } from './dom';
import './css/signature.css';

/** Soft hyphens in the long maker / part words, so a narrow collection slot breaks them where a reader would. */
const SOFT: Record<string, string> = { Supercharger: 'Super\u00adcharger', Monoblock: 'Mono\u00adblock', Engineering: 'Engin\u00adeering', Motorworks: 'Motor\u00adworks', 'Big-Block': 'Big-\u200bBlock' };
const soft = (t: string) => t.replace(/[A-Za-z-]{9,}/g, (w) => SOFT[w] ?? w);
const vars = (x: SigId) => { const [a, b, c] = SIGS[x].colors; return `--sc:${a};--sa:${b};--sg:${c}`; };
const reduced = (app: App) => app.game.state.settings.reducedMotion || document.documentElement.classList.contains('reduced') || !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** "Bastion Iron · +15% engine power · −2.5% grip" under a part's name (null for a plain part). */
export function sigLine(p: Pick<Part, 'x'> | null | undefined, withTrait = false): HTMLElement | null {
  if (!p?.x) return null;
  const d = SIGS[p.x];
  return h('span', { class: 'sig-line', style: vars(p.x) },
    h('b', { class: 'sig-maker' }, d.maker), ` · ${sigNumbers(p.x)}`,
    withTrait ? h('span', { class: 'sig-trait' }, d.trait) : null);
}

/** One plain sentence for hint lines and aria: "Bastion Iron · +15% engine power · −2.5% grip". */
export const sigText = (x: SigId) => `${SIGS[x].maker} · ${sigNumbers(x)}`;

/** A card for an inspect view: the maker, the trait in words and in numbers. */
export function sigCard(p: Pick<Part, 'x'>): HTMLElement | null {
  if (!p.x) return null;
  const d = SIGS[p.x];
  return h('div', { class: 'sig-card', style: vars(p.x) },
    h('div', { class: 'sig-kick' }, 'Signature part', h('span', {}, ` · ${d.maker}`)),
    h('div', { class: 'sig-trait' }, d.trait),
    h('div', { class: 'sig-nums' }, sigNumbers(p.x)));
}

let queue: Extract<GameEvent, { type: 'sigDrop' }>[] = [];
let open = false;

/** Route the signature events of a transaction: the first ever opens the reveal, later ones a toast. */
export function onSigEvents(app: App, ev: GameEvent[]) {
  for (const e of ev) {
    if (e.type !== 'sigDrop') continue;
    if (e.first) { queue.push(e); setTimeout(() => nextReveal(app), 650); }
    else setTimeout(() => sigDropToast(app, e), 500);
  }
}

function nextReveal(app: App) {
  if (open || !queue.length) return;
  if (app.busy || document.querySelector('.reveal, .race-screen')) { setTimeout(() => nextReveal(app), 900); return; }
  const e = queue.shift()!;
  showSigReveal(app, e);
}

/** A later drop: a short toast in the maker's colours. */
export function sigDropToast(app: App, e: { x: SigId; tier: number; fresh: boolean; q?: Part['q'] }) {
  const d = SIGS[e.x];
  app.toast(`${e.fresh ? 'New signature' : 'Signature'}: T${e.tier} ${d.name}${e.fresh ? ` · ${foundSigs(app.game.state).length}/${SIG_IDS.length}` : ''}`, undefined, 3800, 'trophy', false, `sig-toast ${e.fresh ? 'fresh' : ''}`, vars(e.x));
  // the part itself in place of the icon
  const ico = app.root.querySelector<HTMLElement>('.toast.sig-toast .toast-ico');
  if (ico) ico.replaceChildren(h('img', { src: partArtUrl(d.f, e.tier, e.q ?? 'std', e.x), alt: '', draggable: 'false' }));
  try { sfx.mint(); } catch { /* audio optional */ }
}

/** The first signature part: a short celebratory card with the art large, the name, maker and trait. Tap to dismiss. */
export function showSigReveal(app: App, e: { x: SigId; tier: number; q: Part['q'] }) {
  const d = SIGS[e.x];
  open = true;
  const calm = reduced(app);
  const q = qualityName(e.q);
  const opener = document.activeElement;
  const el = h('div', { class: `sig-reveal${calm ? ' calm' : ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': `Signature part found: ${d.name}`, style: vars(e.x) });
  const close = () => {
    if (!el.isConnected) return;
    document.removeEventListener('keydown', onKey);
    if (calm || typeof el.animate !== 'function') el.remove();
    else { el.classList.add('out'); setTimeout(() => el.remove(), 260); }
    open = false;
    if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    setTimeout(() => nextReveal(app), 300);
  };
  const onKey = (k: KeyboardEvent) => { if (k.key === 'Escape' || k.key === 'Enter' || k.key === ' ') { k.preventDefault(); close(); } };
  const btn = h('button', { class: 'btn primary wide sr-go', onclick: (ev: Event) => { ev.stopPropagation(); close(); } }, 'Continue');
  el.append(
    h('div', { class: 'sr-rays', 'aria-hidden': 'true' }),
    h('div', { class: 'sr-card' },
      h('div', { class: 'sr-kick' }, h('span', { class: 'sr-star', 'aria-hidden': 'true' }, '✦'), 'Signature part', h('span', { class: 'sr-star', 'aria-hidden': 'true' }, '✦')),
      h('div', { class: 'sr-art', 'aria-hidden': 'true' }, h('span', { class: 'sr-halo' }), h('img', { src: partArtUrl(d.f, e.tier, e.q, e.x), alt: '', draggable: 'false' }), h('span', { class: 'sr-shine' })),
      h('div', { class: 'sr-tier' }, `T${e.tier} ${FAMILIES[d.f].name}${q ? ` · ${q}` : ''}`),
      h('h2', { class: 'sr-name' }, d.name),
      h('div', { class: 'sr-maker' }, `by ${d.maker}`),
      h('p', { class: 'sr-trait' }, d.trait),
      h('p', { class: 'sr-nums' }, sigNumbers(e.x)),
      h('p', { class: 'sr-note' }, `Your first of ${SIG_IDS.length}. It keeps its name when it merges: a plain T${e.tier} ${FAMILIES[d.f].name} feeds it. See them all in Parts Storage.`),
      btn));
  el.addEventListener('click', close);
  document.addEventListener('keydown', onKey);
  app.root.append(el);
  requestAnimationFrame(() => btn.isConnected && btn.focus({ preventScroll: true }));
  try { sfx.keystone(); setTimeout(() => sfx.mint(), 380); } catch { /* audio optional */ }
}

/** 1.32 Build the collection's part art ahead, one part per idle slot after start-up, so the first open of Parts
 *  Storage only lays out (building the fifteen vector arts there was ~25 ms on a phone). */
export function prewarmSigArt(idle: (fn: () => void) => void) {
  const queue = [...SIG_IDS];
  const next = () => { const x = queue.shift(); if (!x) return; const d = SIGS[x]; partArtUrl(d.f, Math.max(d.entry, 3), 'std', x); idle(next); };
  idle(next);
}

/** The Signature collection: fifteen slots, found ones with art and trait, unfound as silhouettes of their family. */
export function sigCollection(s: GameState): HTMLElement {
  const found = new Set(foundSigs(s));
  const slot = (x: SigId) => {
    const d = SIGS[x];
    const have = found.has(x);
    return h('div', { class: `sig-slot${have ? ' found' : ' unfound'}`, style: vars(x), role: 'listitem',
      'aria-label': have ? `${d.name} by ${d.maker}: ${d.trait}. ${sigNumbers(x)}` : `Not found yet: a signature ${FAMILIES[d.f].name}, drops once a car of cap T${d.entry} is yours` },
    h('span', { class: 'ss-art', 'aria-hidden': 'true' }, h('img', { src: partArtUrl(d.f, Math.max(d.entry, 3), 'std', x), alt: '', loading: 'lazy', draggable: 'false' })),
    h('span', { class: 'ss-name' }, have ? soft(d.short) : '???'),
    h('span', { class: 'ss-sub' }, have ? soft(d.maker) : `${FAMILIES[d.f].name} · T${d.entry}+ car`),
    have ? h('span', { class: 'ss-trait' }, sigNumbers(x)) : null);
  };
  const fams = (['engine', 'tires', 'turbo'] as const);
  return h('section', { class: 'sig-coll', 'aria-label': 'Signature collection' },
    h('h3', {}, 'Signature collection', h('span', { class: 'sc-count' }, ` ${found.size}/${SIG_IDS.length}`)),
    h('p', { class: 'd' }, found.size
      ? 'Named parts from five makers per family. Rare in crates; each keeps its name as it merges up.'
      : 'Fifteen named parts, five per family, each with its own trait. They turn up rarely in crates once you own a car that fits T3 or more.'),
    ...fams.map((f) => h('div', { class: 'sig-row', role: 'list', 'aria-label': FAMILIES[f].plural }, ...SIG_IDS.filter((x) => SIGS[x].f === f).map(slot))));
}
