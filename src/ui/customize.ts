// Customize (1.15 Sound & Style): rims, rim finish, callipers, spoilers and wings, splitters, arches, skirts, hoods,
// exhaust tips, window tint, underglow, decals, liveries and (supercars) the light signature, on a big live preview.
// Tap a part to see it on the car; one button buys it (cash, bought once, fits every car it suits) or fits it if you
// own it. Looks only: nothing here changes performance. Opened from the Showroom (Customize) and the Mechanic Shop.
import './css/customize.css';
import { sfx } from '../audio';
import * as S from '../core/style';
import type { GameState } from '../core/state';
import { KIT_SLOTS, type KitSlot, isSuperLook, kitFitBlock, kitItem } from '../data/kit';
import { CarId, STYLE_ITEMS, StyleItem, carById, finishStripe } from '../data/tables';
import { type CarStyle, type WheelSetId, drawCar, drawCarGlow, fitCanvas, wheelKindOf } from '../render/car';
import type { App } from './app';
import { fmt, h } from './dom';
import { icon } from './icons';

type Tab = 'rims' | 'livery' | KitSlot;
type Pending = { tab: Tab; value: string | null } | null;

/** The tabs in order: rims first, then the body, then the finishing touches. */
const TABS: { id: Tab; label: string }[] = [
  { id: 'rims', label: 'Rims' },
  { id: 'rimfin', label: 'Rim finish' },
  { id: 'spoiler', label: 'Spoiler' },
  { id: 'front', label: 'Splitter' },
  { id: 'arches', label: 'Arches' },
  { id: 'skirts', label: 'Skirts' },
  { id: 'hood', label: 'Hood' },
  { id: 'exhaust', label: 'Exhaust' },
  { id: 'caliper', label: 'Callipers' },
  { id: 'tint', label: 'Tint' },
  { id: 'underglow', label: 'Underglow' },
  { id: 'decal', label: 'Decals' },
  { id: 'livery', label: 'Livery' },
  { id: 'leds', label: 'Light blades' },
  { id: 'flame', label: 'Nitro flame' }, // 1.18 Mastery Tiers
  { id: 'badge', label: 'Badge' },
];

export interface CustomizeOpts {
  /** Open on this tab. */
  tab?: Tab;
  /** A "Paint and finishes" button leads here (the Showroom's Paint shop, the Mechanic's Body area). */
  paintShop?: () => void;
  /** Called after the screen closes. */
  onClose?: () => void;
}

const isKitTab = (t: Tab): t is KitSlot => t !== 'rims' && t !== 'livery';

/** Open the Customize screen for an owned car. Returns a function that closes it. */
export function openCustomize(app: App, car0: CarId, opts: CustomizeOpts = {}): () => void {
  const game = app.game;
  let car: CarId = game.state.owned.includes(car0) ? car0 : game.state.activeCar;
  let tab: Tab = opts.tab ?? 'rims';
  let pending: Pending = null;
  let note = '';
  let raf = 0;
  let onResize: (() => void) | null = null;
  const reduced = () => game.state.settings.reducedMotion;
  const bitmap = { key: '', cv: null as HTMLCanvasElement | null };

  return app.sheet((close) => {
    const root = h('div', { class: 'cust' });
    const canvas = h('canvas', { class: 'cust-car', 'aria-hidden': 'true' });
    const stage = h('div', { class: 'cust-stage' }, canvas);

    /** The look on show: the car's style with the part being previewed on top. */
    const shown = (): { paint: string; style: CarStyle } => {
      const s = game.state;
      const cls = carById(car);
      const style: CarStyle = { ...S.carStyle(s, car) };
      style.kit = { ...(style.kit ?? {}) };
      const p = pending;
      if (p) {
        if (p.tab === 'rims') { if (p.value) style.wheel = p.value as WheelSetId; else delete style.wheel; }
        else if (p.tab === 'livery') { if (p.value) style.livery = p.value; else delete style.livery; }
        else if (p.value) style.kit[p.tab] = p.value; else delete style.kit[p.tab];
      }
      if (!Object.keys(style.kit).length) delete style.kit;
      return { paint: s.paints[car] ?? cls.paint, style };
    };

    const draw = (t = 0) => {
      if (!canvas.isConnected) return;
      const { w, h: hh } = fitCanvas(canvas, 2);
      const ctx = canvas.getContext('2d');
      if (!ctx || w < 4 || hh < 4) return;
      const cls = carById(car);
      const { paint, style } = shown();
      const sup = isSuperLook(car);
      // the stage: a dark studio, a lit floor; supercars get a platform ring and light blades in their LED colour
      const bg = ctx.createLinearGradient(0, 0, 0, hh);
      bg.addColorStop(0, sup ? '#151a24' : '#202934'); bg.addColorStop(0.68, sup ? '#0d1017' : '#151b22'); bg.addColorStop(0.69, '#0b0e13'); bg.addColorStop(1, '#07090c');
      ctx.fillStyle = bg; ctx.fillRect(0, 0, w, hh);
      const gy = hh * 0.8;
      const len = Math.min(w * 0.8, hh * 1.75);
      const x0 = (w - len) / 2 - len * 0.04;
      const breathe = reduced() ? 0.8 : 0.62 + 0.38 * (0.5 + 0.5 * Math.sin(t / 650));
      const led = sup ? (style.kit?.leds ? kitItem(`kit:leds:${style.kit.leds}`)?.swatch : undefined) ?? cls.trim : '#9fc6e8';
      const floor = ctx.createRadialGradient(w / 2, gy, 0, w / 2, gy, len * 0.75);
      floor.addColorStop(0, sup ? `${led}55` : 'rgba(170,200,230,0.22)'); floor.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = floor; ctx.fillRect(0, hh * 0.55, w, hh * 0.45);
      if (sup) {
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        for (const fx of [0.1, 0.9]) {
          const bx = w * fx;
          const blade = ctx.createLinearGradient(0, 0, 0, gy);
          blade.addColorStop(0, `${led}00`); blade.addColorStop(0.5, `${led}${Math.round(0x40 * breathe).toString(16).padStart(2, '0')}`); blade.addColorStop(1, `${led}00`);
          ctx.fillStyle = blade; ctx.fillRect(bx - 2, hh * 0.04, 4, gy - hh * 0.04);
        }
        ctx.strokeStyle = led; ctx.globalAlpha = 0.25 + 0.5 * breathe; ctx.lineWidth = Math.max(1.5, len * 0.006);
        ctx.beginPath(); ctx.ellipse(w / 2, gy + len * 0.01, len * 0.6, len * 0.07, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      }
      // the car: rendered once per look and size, the LED halo breathes live on top
      const flameOn = tab === 'flame'; // 1.18: the flame tab shows the nitro lit
      const key = `${car}|${w}|${hh}|${paint}|${JSON.stringify(style)}|${flameOn}`;
      if (bitmap.key !== key || !bitmap.cv) {
        const cv = bitmap.cv ?? document.createElement('canvas');
        cv.width = w; cv.height = hh;
        const c2 = cv.getContext('2d')!;
        c2.clearRect(0, 0, w, hh);
        drawCar(c2, car, x0, gy, len, { paint, trim: cls.trim, livery: finishStripe(car, paint), style, detail: true, light: 0.7, wheelAngle: 0.35, nitro: flameOn ? 0.9 : 0 });
        bitmap.key = key; bitmap.cv = cv;
      }
      ctx.drawImage(bitmap.cv, 0, 0);
      if (sup) drawCarGlow(ctx, car, x0, gy, len, paint, cls.trim, style, breathe);
    };
    const animate = () => {
      cancelAnimationFrame(raf);
      if (!isSuperLook(car) || reduced()) { draw(0); return; }
      let last = 0;
      const loop = (t: number) => {
        if (!canvas.isConnected) return;
        if (t - last > 32) { last = t; draw(t); } // ~30 fps is plenty for a breathing glow
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
    };

    // ---- the item list for the current tab
    type Row = { key: string; name: string; sub: string; swatch?: string; on: boolean; owned: boolean; price: number; locked: string | null; value: string | null };
    const rows = (s: GameState): Row[] => {
      const cur = s.style[car] ?? {};
      if (tab === 'rims' || tab === 'livery') {
        const kind = tab === 'rims' ? 'wheel' : 'livery';
        const now = kind === 'wheel' ? cur.wheel : cur.livery;
        const open = S.shopItems(s, car).filter((i) => i.kind === kind);
        const later = STYLE_ITEMS.filter((i) => i.kind === kind && !open.includes(i)).slice(0, 4);
        const row = (i: StyleItem, locked: string | null): Row => {
          const own = S.owned(s, i, car);
          return { key: i.id, name: i.name, sub: i.blurb, on: now === i.value, owned: own, price: i.price, locked, value: i.value };
        };
        return [
          { key: 'factory', name: kind === 'wheel' ? 'Factory rims' : 'Clean', sub: 'The look it left the factory with.', on: !now, owned: true, price: 0, locked: null, value: null },
          ...open.map((i) => row(i, null)),
          ...later.map((i) => row(i, `Opens with your ${i.opens}${i.opens === 2 ? 'nd' : i.opens === 3 ? 'rd' : 'th'} car`)),
        ];
      }
      const list = S.kitItems(s, car, tab);
      const factory = tab === 'spoiler' ? 'Factory spoiler' : tab === 'rimfin' ? 'Factory finish' : tab === 'caliper' ? 'Factory callipers' : tab === 'leds' ? 'Factory light colour' : tab === 'flame' ? 'Factory flame' : tab === 'badge' ? 'No badge' : 'Stock';
      return [
        { key: 'factory', name: factory, sub: 'Free. The part it came with.', on: !cur.kit?.[tab], owned: true, price: 0, locked: null, value: null },
        ...list.map(({ item, owned, on, locked, block }) => ({ key: item.id, name: item.name, sub: item.blurb, swatch: item.swatch, on, owned, price: item.price, locked: block ?? locked, value: item.value })),
      ];
    };

    const commit = (s: GameState): HTMLElement => {
      const p = pending;
      const bar = (...kids: (HTMLElement | null)[]) => h('div', { class: 'cust-commit' }, ...kids);
      if (!p) {
        const n = S.kitCount(s, car);
        return bar(h('p', { class: 'd' }, n ? `${n} kit part${n > 1 ? 's' : ''} on your ${carById(car).model}. Tap a part to see it on the car.` : 'Tap a part to see it on the car before you buy it.'));
      }
      const cancel = h('button', { class: 'btn', onclick: () => { pending = null; note = ''; build(); } }, 'Cancel');
      const lock = rows(s).find((r) => r.value === p.value)?.locked;
      if (lock) return bar(cancel, h('p', { class: 'd' }, `Preview only · ${lock}.`));
      if (p.value === null) {
        return bar(cancel, h('button', { class: 'btn primary go', onclick: () => {
          if (p.tab === 'rims') game.applyStyle(null, car, 'wheel');
          else if (p.tab === 'livery') game.applyStyle(null, car, 'livery' as 'wheel');
          else game.transact((d) => S.applyKit(d, car, p.tab as KitSlot, null));
          sfx.place(); pending = null; note = 'Back to the factory part.'; build();
        } }, h('span', { class: 'stack' }, 'Fit factory part', h('small', {}, 'Free'))));
      }
      if (isKitTab(p.tab)) {
        const it = kitItem(`kit:${p.tab}:${p.value}`)!;
        const own = S.kitOwned(s, it);
        const block = kitFitBlock(it, car);
        const short = it.price - s.cash;
        if (block) return bar(cancel, h('p', { class: 'd' }, `${it.name}: ${block.toLowerCase()}.`));
        return bar(cancel, h('button', {
          class: `btn primary go${!own && short > 0 ? ' off' : ''}`, 'aria-disabled': String(!own && short > 0),
          onclick: () => {
            if (!own && short > 0) { note = `Need $${fmt(short)} more for ${it.name}.`; build(); return; }
            const ev = game.transact((d) => S.buyKit(d, it.id, car));
            if (ev.some((e) => e.type === 'invalid')) { note = (ev[0] as { reason?: string }).reason ?? 'Not available'; build(); return; }
            if (own) sfx.place(); else sfx.cash();
            note = own ? `${it.name} fitted.` : `${it.name} bought and fitted · −$${fmt(it.price)}.`;
            pending = null; build();
          },
        }, h('span', { class: 'stack' }, own ? `Fit ${it.name}` : `Buy ${it.name} · $${fmt(it.price)}`, h('small', {}, own ? 'Owned · free' : short > 0 ? `$${fmt(short)} more cash needed` : 'Cash · fits every car · looks only'))));
      }
      const it = STYLE_ITEMS.find((i) => i.kind === (p.tab === 'rims' ? 'wheel' : 'livery') && i.value === p.value)!;
      const own = S.owned(s, it, car);
      const short = it.price - s.cash;
      return bar(cancel, h('button', {
        class: `btn primary go${!own && short > 0 ? ' off' : ''}`, 'aria-disabled': String(!own && short > 0),
        onclick: () => {
          if (!own && short > 0) { note = `Need $${fmt(short)} more for ${it.name}.`; build(); return; }
          if (own) { game.applyStyle(it.id, car); sfx.place(); note = `${it.name} fitted.`; }
          else { game.buyStyle(it.id, car); sfx.cash(); note = `${it.name} bought and fitted · −$${fmt(it.price)}.`; }
          pending = null; build();
        },
      }, h('span', { class: 'stack' }, own ? `Fit ${it.name}` : `Buy ${it.name} · $${fmt(it.price)}`, h('small', {}, own ? 'Owned · free' : short > 0 ? `$${fmt(short)} more cash needed` : 'Cash · fits every car · looks only'))));
    };

    let tabsEl: HTMLElement | null = null;
    const build = () => {
      const s = game.state;
      if (!s.owned.includes(car)) car = s.activeCar;
      const cls = carById(car);
      const sup = isSuperLook(car);
      const scrollX = tabsEl?.scrollLeft ?? 0;
      tabsEl = h('div', { class: 'cust-tabs', role: 'tablist', 'aria-label': 'Part to change' }, ...TABS.map((t) => {
        const fitted = t.id === 'rims' ? !!s.style[car]?.wheel : t.id === 'livery' ? !!s.style[car]?.livery : !!s.style[car]?.kit?.[t.id];
        return h('button', {
          class: `seg${t.id === tab ? ' on' : ''}${t.id === 'leds' && !sup ? ' dim' : ''}`, role: 'tab', 'aria-selected': String(t.id === tab), 'data-tab': t.id,
          onclick: () => { tab = t.id; pending = null; note = ''; build(); },
        }, t.label, fitted ? h('span', { class: 'dot', 'aria-label': ', fitted' }) : null);
      }));
      const list = rows(s);
      const about = isKitTab(tab) ? KIT_SLOTS.find((k) => k.id === tab)!.blurb : tab === 'rims' ? 'Wheel designs. Bought once, fit every car. Pick a finish under Rim finish.' : 'Graphics over the paint. Bought once, fit every car.';
      const items = h('div', { class: 'cust-items' }, ...list.map((r) => {
        const previewing = pending?.tab === tab && pending.value === r.value;
        return h('button', {
          class: `cust-chip${r.on ? ' applied' : ''}${previewing ? ' on' : ''}${r.locked ? ' locked' : ''}`, 'aria-pressed': String(previewing),
          'aria-label': `${r.name}, ${r.on ? 'on the car' : r.locked ? `locked: ${r.locked}` : r.owned ? 'owned' : `$${r.price}`}`,
          onclick: () => {
            if (r.locked) { note = `${r.name}: ${r.locked}.`; pending = { tab, value: r.value }; build(); return; }
            pending = previewing || r.on ? null : { tab, value: r.value }; note = ''; build();
          },
        }, r.swatch ? h('span', { class: 'swatch', style: `--paint:${r.swatch}`, 'aria-hidden': 'true' }) : null,
        h('span', { class: 'stack' }, r.name, h('small', { class: r.owned ? 'own' : 'num' }, r.on ? 'On car' : r.locked ? r.locked : r.owned ? (r.value === null ? 'Free' : 'Owned') : `$${fmt(r.price)}`)));
      }));
      const cars = s.owned.length > 1 ? h('div', { class: 'cust-cars', role: 'tablist', 'aria-label': 'Car' }, ...s.owned.map((id) => h('button', {
        class: `chipbtn${id === car ? ' on' : ''}`, role: 'tab', 'aria-selected': String(id === car),
        onclick: () => { car = id; pending = null; note = ''; build(); animate(); },
      }, carById(id).model))) : null;
      const reset = h('button', {
        class: 'btn sm secondary', 'aria-label': `Reset the ${cls.model} to its factory look`,
        onclick: () => {
          if (reset.dataset.armed !== '1') { reset.dataset.armed = '1'; reset.textContent = 'Tap again to reset'; return; }
          game.transact((d) => S.resetLook(d, car)); sfx.place(); pending = null; note = `${cls.model} back to its factory look. Everything you bought stays yours.`; build();
        },
      }, 'Reset');
      root.replaceChildren(...[
        h('div', { class: 'cust-top' },
          h('div', { class: 'cust-head' },
            h('div', { class: 'grow' }, h('h2', {}, 'Customize'), h('p', { class: 'd' }, `${cls.model}${sup ? ' · supercar' : ''} · looks only`)),
            h('span', { class: 'chip cash num', 'aria-label': `Cash $${s.cash}` }, `$${fmt(s.cash)}`),
            h('button', { class: 'btn sm close', onclick: close, 'aria-label': 'Close Customize' }, icon('close'), 'Close')),
          stage, tabsEl),
        cars,
        h('section', { class: 'cust-panel', 'aria-label': TABS.find((t) => t.id === tab)!.label },
          h('p', { class: 'd' }, about, tab === 'leds' && !sup ? ' Only the supercars carry light blades.' : '',
            tab === 'caliper' && ['steel', 'cover'].includes(wheelKindOf(car, shown().style)) ? ' These wheels hide the brakes: fit open rims to show the colour.' : ''),
          items,
          h('div', { class: 'cust-extra' }, reset, opts.paintShop ? h('button', { class: 'btn sm secondary', onclick: () => { close(); opts.paintShop!(); } }, icon('paint'), 'Paint and finishes') : null)),
        h('div', { class: 'cust-foot' }, h('p', { class: 'cust-note', role: 'status' }, note), commit(s)),
      ].filter((x): x is HTMLElement => !!x));
      tabsEl.scrollLeft = scrollX;
      if (!scrollX) requestAnimationFrame(() => tabsEl?.querySelector<HTMLElement>('.seg.on')?.scrollIntoView({ inline: 'nearest', block: 'nearest' }));
      requestAnimationFrame(() => draw(performance.now()));
    };
    build();
    animate();
    onResize = () => { bitmap.key = ''; draw(performance.now()); };
    window.addEventListener('resize', onResize);
    return root;
  }, () => {
    cancelAnimationFrame(raf);
    if (onResize) window.removeEventListener('resize', onResize);
    opts.onClose?.();
  });
}
