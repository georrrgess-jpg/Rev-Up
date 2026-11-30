// 1.26 Custom Garage UI: the Looks panel inside Customize (two named looks: wear, rename, save the current look into
// a slot, share codes, the photo card) and the result card block (the car in the look it raced in, with a Photo
// button). Rules live in src/core/looks.ts.
import './css/looks.css';
import { sfx } from '../audio';
import * as L from '../core/looks';
import type { LookSnap } from '../core/looks';
import type { GameState } from '../core/state';
import { isSuperLook } from '../data/kit';
import { type CarId, carById, finishStripe } from '../data/tables';
import { type CarStyle, drawCar, drawCarGlow } from '../render/car';
import type { App } from './app';
import { ArtCache } from './artCache';
import { h } from './dom';
import { openPhotoCard } from './photoCard';
import { addResultHook } from './resultHooks';

/** Small car art (thumbnails, the result card), drawn once per look and size. */
const thumbs = new ArtCache(1_500_000);

/** Draw a car in a look into a fixed-size canvas (CSS w × h; no layout read). */
export function drawLookThumb(cv: HTMLCanvasElement, car: CarId, paint: string, style: CarStyle, w: number, hh: number) {
  const dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2);
  const W = Math.round(w * dpr), H = Math.round(hh * dpr);
  const art = thumbs.get(`${car}|${W}|${H}|${L.lookKey(paint, style)}`, W, H, (ctx) => {
    const cls = carById(car);
    const len = Math.min(W * 0.94, H * 2.15);
    const x0 = (W - len) / 2;
    const gy = H * 0.86;
    const fl = ctx.createRadialGradient(W / 2, gy, 0, W / 2, gy, len * 0.6);
    fl.addColorStop(0, 'rgba(170,200,240,0.28)'); fl.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = fl; ctx.fillRect(0, H * 0.6, W, H * 0.4);
    drawCar(ctx, car, x0, gy, len, { paint, trim: cls.trim, livery: finishStripe(car, paint), style, detail: len >= 140, light: 0.6, wheelAngle: 0.35 });
    if (isSuperLook(car)) drawCarGlow(ctx, car, x0, gy, len, paint, style.accent ?? cls.trim, style, 0.7);
  });
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  const ctx = cv.getContext('2d')!;
  ctx.clearRect(0, 0, W, H);
  ctx.drawImage(art, 0, 0);
}

export interface LooksPanelHooks {
  /** Show a look on the big stage (null: back to the car as it is). */
  preview: (snap: LookSnap | null, label?: string) => void;
  /** Something changed on the car: rebuild Customize. */
  changed: (note: string) => void;
}

/** The Looks tab: two look cards, then sharing and the photo card. */
export function looksPanel(app: App, car: CarId, hooks: LooksPanelHooks): HTMLElement {
  const game = app.game;
  const s = game.state;
  const act = L.activeLook(s, car);
  const model = carById(car).model;
  const card = (i: 0 | 1): HTMLElement => {
    const on = i === act;
    const made = L.lookSaved(s, car, i);
    const thumb = h('canvas', { class: 'look-thumb', 'aria-hidden': 'true' });
    const d = L.lookDraw(s, car, i);
    drawLookThumb(thumb, car, d.paint, d.style, 132, 60);
    const input = h('input', {
      class: 'look-name', type: 'text', maxlength: String(L.LOOK_NAME_MAX), value: L.lookName(s, car, i),
      'aria-label': `Name of ${L.DEFAULT_LOOK_NAMES[i]}`, autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'done',
    }) as HTMLInputElement;
    const commitName = () => {
      const before = L.lookName(game.state, car, i);
      if (input.value.trim() === before) return;
      game.transact((x) => L.renameLook(x, car, i, input.value));
      const now = L.lookName(game.state, car, i);
      input.value = now;
      hooks.changed(`Renamed to ${now}.`);
    };
    input.addEventListener('change', commitName);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') input.blur(); });
    const save = h('button', {
      class: 'btn sm secondary', 'aria-label': `Save the look on the car as ${L.lookName(s, car, i)}`,
      onclick: () => {
        if (made && save.dataset.armed !== '1') { save.dataset.armed = '1'; save.textContent = 'Tap again to replace'; return; }
        game.transact((x) => L.saveLookTo(x, car, i)); sfx.place();
        hooks.changed(`The look on the car is saved as ${L.lookName(game.state, car, i)}.`);
      },
    }, 'Save look here');
    return h('div', { class: `look-card${on ? ' on' : ''}` },
      h('button', {
        class: 'look-pick', 'aria-pressed': String(on), 'aria-label': on ? `${L.lookName(s, car, i)} is on the car` : `Wear ${L.lookName(s, car, i)}`,
        onclick: () => {
          if (on) return;
          game.transact((x) => L.switchLook(x, car, i)); sfx.place();
          hooks.changed(`${L.lookName(game.state, car, i)} is on the ${model}. It races in this look.`);
        },
        onpointerenter: () => { if (!on) hooks.preview(L.lookSnap(game.state, car, i), L.lookName(game.state, car, i)); },
        onpointerleave: () => { if (!on) hooks.preview(null); },
      }, thumb, h('small', {}, on ? 'Racing in this look' : made ? 'Tap to wear' : 'Tap to start (copy of the other)')),
      h('div', { class: 'look-row' }, input, on ? null : save));
  };
  // ---- share codes
  const code = L.encodeLook(L.liveSnap(s, car));
  const codeOut = h('output', { class: 'look-code num', 'aria-label': 'Share code for the look on the car' }, code);
  const copy = h('button', {
    class: 'btn sm', onclick: async () => {
      try { await navigator.clipboard.writeText(code); copy.textContent = 'Copied'; } catch { copy.textContent = 'Select and copy'; }
    },
  }, 'Copy code');
  const codeIn = h('input', { class: 'look-code-in', type: 'text', placeholder: 'RV-…', 'aria-label': 'Paste a share code', autocomplete: 'off', spellcheck: 'false' }) as HTMLInputElement;
  const msg = h('p', { class: 'd look-msg', role: 'status' });
  let imported: LookSnap | null = null;
  const wearBtn = h('button', { class: 'btn sm primary', hidden: '', onclick: () => {
    if (!imported) return;
    const fit = L.lookFit(game.state, car, imported);
    game.transact((x) => L.wearLook(x, car, imported!)); sfx.place();
    hooks.changed(fit.missing.length ? `Fitted what you own. Still to get: ${fit.missing.join(', ')}.` : 'Code look fitted.');
  } }, 'Wear what I own');
  const tryCode = h('button', { class: 'btn sm', onclick: () => {
    imported = L.decodeLook(codeIn.value);
    if (!imported) { msg.textContent = 'That code does not read. Check it and try again.'; wearBtn.hidden = true; hooks.preview(null); return; }
    const fit = L.lookFit(game.state, car, imported);
    hooks.preview(imported, 'Code look');
    msg.textContent = fit.missing.length ? `On the car above. You don’t have: ${fit.missing.join(', ')}.` : 'On the car above. You own every piece.';
    wearBtn.hidden = false;
  } }, 'Preview');
  return h('div', { class: 'looks-panel' },
    h('div', { class: 'look-cards' }, card(0), card(1)),
    h('p', { class: 'd' }, 'Changes you make go on the look that is on the car. Both looks save on this device.'),
    h('div', { class: 'look-share' },
      h('h3', {}, 'Share code'),
      h('div', { class: 'look-code-row' }, codeOut, copy),
      h('div', { class: 'look-code-row' }, codeIn, tryCode),
      msg, wearBtn),
    h('button', { class: 'btn wide look-photo', onclick: () => openPhotoCard(app, car, L.activeLook(game.state, car)) }, 'Photo card · save or share'));
}

// ---------------------------------------------------------------- result card: the car in the look it raced in

/** The look each race was run in (by race id), so the card keeps showing it. */
const raced = new Map<number, { car: CarId; look: 0 | 1 }>();

export function lookResultBlock(app: App, raceId: number, carHint: CarId | undefined): HTMLElement | null {
  const s: GameState = app.game.state;
  let rec = raced.get(raceId);
  if (!rec && carHint && !s.owned.includes(carHint)) return null; // a loaner (Spec Challenge): not one of your looks
  if (!rec) {
    const car = carHint && s.owned.includes(carHint) ? carHint : s.activeCar;
    rec = { car, look: L.activeLook(s, car) };
    raced.set(raceId, rec);
    if (raced.size > 8) raced.delete(raced.keys().next().value!);
  }
  const { car, look } = rec;
  if (!s.owned.includes(car)) return null;
  const cv = h('canvas', { class: 'res-look-car', 'aria-hidden': 'true' });
  const d = L.lookDraw(s, car, look);
  drawLookThumb(cv, car, d.paint, d.style, 116, 52);
  const name = L.lookName(s, car, look);
  return h('div', { class: 'res-look' }, cv,
    h('div', { class: 'res-look-t' }, h('small', {}, 'Raced in'), h('b', {}, name)),
    h('button', { class: 'btn sm', 'aria-label': `Photo card of the ${carById(car).model} in ${name}`, onclick: () => openPhotoCard(app, car, look) }, 'Photo'));
}

addResultHook({
  slot: 'body',
  render: ({ app, result, outcome }) => lookResultBlock(app, result.raceId, outcome?.standings?.find((r) => r.isPlayer)?.car),
});
