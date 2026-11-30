// 1.26 Custom Garage: the photo card. The car in one of its looks on a clean 4:5 card (wordmark, model, look name,
// a few stats, the paint and accent swatches), drawn with the same 2D car renderer, saved as a PNG or shared through
// the Web Share API (files) where the browser offers it, else downloaded.
import { sfx } from '../audio';
import { computeLoadout } from '../core/loadout';
import { activeLook, lookDraw, lookName, accentName } from '../core/looks';
import { carTier, pathFor } from '../core/mastery';
import type { GameState } from '../core/state';
import { mph } from '../core/units';
import { isSuperLook } from '../data/kit';
import { TIER_METAL, TIER_NAME } from '../data/masteryTiers';
import { type CarId, DISTRICTS, carById, finishStripe } from '../data/tables';
import { drawCar, drawCarGlow } from '../render/car';
import type { App } from './app';
import { h } from './dom';
import { icon } from './icons';

export const CARD_W = 1080;
export const CARD_H = 1350;
const FONT = "'Saira Semi Condensed', 'Saira Fallback', system-ui, sans-serif";

/** Shrink a font until the text fits `max` px. */
function fitFont(ctx: CanvasRenderingContext2D, text: string, weight: string, size: number, max: number, italic = false): number {
  let s = size;
  for (; s > 12; s -= 2) {
    ctx.font = `${italic ? 'italic ' : ''}${weight} ${s}px ${FONT}`;
    if (ctx.measureText(text).width <= max) break;
  }
  return s;
}

const rr = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, hh: number, r: number) => {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + hh, r); ctx.arcTo(x + w, y + hh, x, y + hh, r);
  ctx.arcTo(x, y + hh, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
};

/** Draw the card for `car` in look `look` onto a CARD_W × CARD_H canvas. */
export function drawPhotoCard(cv: HTMLCanvasElement, s: GameState, car: CarId, look: 0 | 1 = activeLook(s, car)) {
  cv.width = CARD_W; cv.height = CARD_H;
  const ctx = cv.getContext('2d')!;
  const W = CARD_W, H = CARD_H;
  const cls = carById(car);
  const { paint, style } = lookDraw(s, car, look);
  const accent = style.accent ?? cls.trim;
  // ---- the night studio
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#0a0d18'); bg.addColorStop(0.55, '#151b2e'); bg.addColorStop(0.56, '#0c101d'); bg.addColorStop(1, '#06080f');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  // a diagonal amber light sweep and a wash of the car's accent behind it
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const wash = ctx.createRadialGradient(W * 0.5, H * 0.5, 0, W * 0.5, H * 0.5, W * 0.7);
  wash.addColorStop(0, `${accent}40`); wash.addColorStop(1, `${accent}00`);
  ctx.fillStyle = wash; ctx.fillRect(0, 0, W, H);
  ctx.translate(W * 0.62, 0); ctx.rotate(0.32);
  const sweep = ctx.createLinearGradient(-160, 0, 160, 0);
  sweep.addColorStop(0, 'rgba(255,206,135,0)'); sweep.addColorStop(0.5, 'rgba(255,206,135,0.13)'); sweep.addColorStop(1, 'rgba(255,206,135,0)');
  ctx.fillStyle = sweep; ctx.fillRect(-160, -200, 320, H * 1.6);
  ctx.restore();
  // floor lines (a garage floor in perspective)
  const gy = H * 0.56;
  ctx.save();
  ctx.strokeStyle = 'rgba(160,180,230,0.08)'; ctx.lineWidth = 2;
  for (let i = -8; i <= 8; i++) { ctx.beginPath(); ctx.moveTo(W / 2 + i * 40, gy - 10); ctx.lineTo(W / 2 + i * 220, H * 0.76); ctx.stroke(); }
  ctx.restore();
  const floor = ctx.createRadialGradient(W / 2, gy, 0, W / 2, gy, W * 0.55);
  floor.addColorStop(0, 'rgba(190,210,255,0.22)'); floor.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = floor; ctx.fillRect(0, gy - H * 0.1, W, H * 0.25);
  // ---- the car, big
  const len = W * 0.8;
  const x0 = (W - len) / 2 + len * 0.02; // the art's tail (wings) reaches back past x0
  drawCar(ctx, car, x0, gy, len, { paint, trim: cls.trim, livery: finishStripe(car, paint), style, detail: true, light: 0.85, wheelAngle: 0.35 });
  if (isSuperLook(car)) drawCarGlow(ctx, car, x0, gy, len, paint, accent, style, 0.8);
  // ---- the wordmark (top left) and the card label (top right)
  const pad = 64;
  ctx.textBaseline = 'alphabetic';
  ctx.font = `italic 800 84px ${FONT}`;
  const mark = ctx.createLinearGradient(0, 70, 0, 150);
  mark.addColorStop(0, '#fff6e3'); mark.addColorStop(0.45, '#ffce87'); mark.addColorStop(1, '#ec9f4c');
  ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillText('REV UP', pad + 2, 150 + 5);
  ctx.fillStyle = mark; ctx.fillText('REV UP', pad, 150);
  ctx.font = `600 30px ${FONT}`;
  ctx.fillStyle = '#c1c8dc'; ctx.textAlign = 'right';
  ctx.fillText('GARAGE CARD', W - pad, 116);
  const tier = carTier(s, car);
  if (tier && pathFor(car)) {
    const [, mid] = TIER_METAL[tier];
    ctx.font = `800 30px ${FONT}`; ctx.fillStyle = mid;
    ctx.fillText(`${TIER_NAME[tier].toUpperCase()} MASTERY`, W - pad, 152);
  }
  ctx.textAlign = 'left';
  // ---- the name plate
  const py = H * 0.645;
  ctx.fillStyle = '#ffce87';
  ctx.font = `800 30px ${FONT}`;
  const kicker = `${cls.name.toUpperCase()} · ${DISTRICTS[cls.district].name.toUpperCase()}`;
  fitFont(ctx, kicker, '800', 30, W - pad * 2);
  ctx.fillText(kicker, pad, py);
  const fs = fitFont(ctx, cls.model, '800', 104, W - pad * 2, true);
  ctx.fillStyle = '#f2f3f3';
  ctx.fillText(cls.model, pad, py + fs * 0.95);
  // the look: name chip with its paint and accent swatches
  const ly = py + fs * 0.95 + 30;
  const name = lookName(s, car, look);
  ctx.font = `800 34px ${FONT}`;
  const tw = ctx.measureText(name).width;
  const chipW = Math.min(W - pad * 2, tw + 150);
  rr(ctx, pad, ly, chipW, 64, 32); ctx.fillStyle = 'rgba(31,39,64,0.92)'; ctx.fill();
  ctx.strokeStyle = '#5b6a98'; ctx.lineWidth = 2; ctx.stroke();
  for (const [i, col] of [paint, accent].entries()) {
    ctx.beginPath(); ctx.arc(pad + 36 + i * 30, ly + 32, 16, 0, Math.PI * 2); ctx.fillStyle = col; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.stroke();
  }
  ctx.fillStyle = '#f2f3f3'; ctx.fillText(name, pad + 96, ly + 44, chipW - 120);
  // ---- stats
  const lo = computeLoadout(s, car).stats;
  const stats: [string, string][] = [[`${mph(lo.top)}`, 'MPH TOP'], [lo.accel.toFixed(1), 'ACCEL'], [lo.grip.toFixed(2), 'GRIP'], [`T${cls.cap}`, 'PARTS']];
  const sy = H - 196;
  const cw = (W - pad * 2) / stats.length;
  stats.forEach(([v, k], i) => {
    const x = pad + i * cw;
    if (i) { ctx.fillStyle = 'rgba(91,106,152,0.6)'; ctx.fillRect(x - 1, sy - 52, 2, 92); }
    ctx.fillStyle = '#f2f3f3'; ctx.font = `800 64px ${FONT}`;
    ctx.fillText(v, x + (i ? 24 : 0), sy, cw - 30);
    ctx.fillStyle = '#a3acc6'; ctx.font = `600 26px ${FONT}`;
    ctx.fillText(k, x + (i ? 24 : 0), sy + 36, cw - 30);
  });
  // ---- footer: an amber rule, the accent name, the date
  ctx.fillStyle = '#ec9f4c'; ctx.fillRect(pad, H - 116, W - pad * 2, 4);
  ctx.fillStyle = '#a3acc6'; ctx.font = `600 26px ${FONT}`;
  ctx.fillText(`Accent · ${accentName(style.accent)}`, pad, H - 70);
  ctx.textAlign = 'right';
  ctx.fillText(new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }), W - pad, H - 70);
  ctx.textAlign = 'left';
}

const fileName = (s: GameState, car: CarId, look: 0 | 1) =>
  `rev-up-${carById(car).model}-${lookName(s, car, look)}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-+$/, '') + '.png';

const toBlob = (cv: HTMLCanvasElement) => new Promise<Blob | null>((res) => cv.toBlob(res, 'image/png'));

/** Can this browser share an image file? */
export function canShareFiles(): boolean {
  try {
    const f = new File([new Uint8Array(1)], 'x.png', { type: 'image/png' });
    return typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [f] });
  } catch { return false; }
}

/** Share the card (Web Share with files) or save it as a PNG download. */
export async function shareOrSave(cv: HTMLCanvasElement, name: string, share: boolean): Promise<'shared' | 'saved' | 'cancelled' | 'failed'> {
  const blob = await toBlob(cv);
  if (!blob) return 'failed';
  if (share) {
    const file = new File([blob], name, { type: 'image/png' });
    try {
      if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: 'Rev Up garage card' }); return 'shared'; }
    } catch (e) { if ((e as Error)?.name === 'AbortError') return 'cancelled'; }
  }
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return 'saved';
}

/** The photo card sheet: the card, a look switch, Share / Save PNG. */
export function openPhotoCard(app: App, car: CarId, look0?: 0 | 1): () => void {
  const game = app.game;
  let look: 0 | 1 = look0 ?? activeLook(game.state, car);
  const share = canShareFiles();
  let root: HTMLElement | null = null;
  const closeSheet = app.sheet((close) => {
    const cv = h('canvas', { class: 'pc-card', role: 'img', 'aria-label': '' });
    const status = h('p', { class: 'pc-status', role: 'status' });
    const render = () => {
      drawPhotoCard(cv, game.state, car, look);
      cv.setAttribute('aria-label', `Garage card: ${carById(car).model} in ${lookName(game.state, car, look)}`);
    };
    const pills = h('div', { class: 'pc-looks', role: 'tablist', 'aria-label': 'Look on the card' }, ...([0, 1] as const).map((i) => h('button', {
      class: `look-pill${i === look ? ' on' : ''}`, role: 'tab', 'aria-selected': String(i === look),
      onclick: (e: Event) => {
        look = i; render();
        for (const b of pills.children) { b.classList.toggle('on', b === e.currentTarget); b.setAttribute('aria-selected', String(b === e.currentTarget)); }
      },
    }, lookName(game.state, car, i))));
    const go = (asShare: boolean) => async () => {
      status.textContent = asShare ? 'Opening share…' : 'Saving…';
      const r = await shareOrSave(cv, fileName(game.state, car, look), asShare);
      if (r !== 'failed' && r !== 'cancelled') sfx.place();
      status.textContent = r === 'shared' ? 'Shared.' : r === 'saved' ? 'Saved as a PNG.' : r === 'cancelled' ? '' : 'Could not make the image. Try again.';
    };
    const el = h('div', { class: 'photo-card' },
      h('div', { class: 'pc-head' },
        h('h2', {}, 'Photo card'),
        h('button', { class: 'btn sm close', onclick: close, 'aria-label': 'Close the photo card' }, icon('close'), 'Close')),
      h('div', { class: 'pc-frame' }, cv),
      pills,
      h('div', { class: 'pc-acts' },
        share ? h('button', { class: 'btn primary', onclick: go(true) }, 'Share') : null,
        h('button', { class: `btn${share ? '' : ' primary'}`, onclick: go(false) }, 'Save PNG')),
      status);
    // fonts first, so the wordmark and names draw in Saira
    render();
    const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
    if (fonts?.load) void Promise.all([fonts.load(`800 84px ${FONT}`), fonts.load(`600 30px ${FONT}`)]).then(() => { if (cv.isConnected) render(); }).catch(() => {});
    root = el;
    return el;
  });
  // over the race screen too (the result card's Photo button)
  const back = (root as HTMLElement | null)?.closest<HTMLElement>('.sheet-back');
  if (back) back.style.zIndex = '90';
  return closeSheet;
}
