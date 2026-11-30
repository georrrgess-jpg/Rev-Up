// Customize (1.15 Sound & Style; 1.26 Custom Garage): the car at full size on a studio stage, and every way to change
// how it looks: body paint and accent, premium finish, rims, liveries and decals, the body kit, the light signature,
// Car Mastery rewards (previewed on this car, with how to earn them) and the car's two named looks. Tap anything to
// see it on the car; one button buys it (cash, bought once) or fits it. Looks only: nothing here changes performance
// or what the car may enter. Opened from the Showroom (Customize) and the Mechanic Shop.
//
// Speed (1.26): a tap redraws only the stage and the chips it touches (no full rebuild), the car art is cached per
// look and size (src/ui/artCache.ts), and while the screen is still the looks on the current tab are drawn ahead in
// idle time, so a tap or an apply on a slow phone just copies a finished image.
import './css/customize.css';
import { sfx } from '../audio';
import * as S from '../core/style';
import * as L from '../core/looks';
import * as MA from '../core/mastery';
import type { GameState } from '../core/state';
import { KIT_SLOTS, type KitSlot, isSuperLook, kitFitBlock, kitItem } from '../data/kit';
import { TIERS, TIER_NAME, type Tier } from '../data/masteryTiers';
import { CarId, STYLE_ITEMS, StyleItem, carById, finishStripe } from '../data/tables';
import { type CarStyle, type PaintMaterial, type WheelSetId, drawCar, drawCarGlow, wheelKindOf } from '../render/car';
import type { App } from './app';
import { ArtCache, onIdle, sizeCanvas, watchBox } from './artCache';
import { fmt, h } from './dom';
import { icon } from './icons';
import { looksPanel } from './looks';
import { openMastery } from './mastery';
import { openPhotoCard } from './photoCard';

type StyleTab = 'rims' | 'livery' | 'finish';
type Tab = 'paint' | 'accent' | 'mastery' | 'looks' | StyleTab | KitSlot;
type Pending = { tab: Tab; value: string | null; snap?: L.LookSnap } | null;

/** The tabs in order: paint and accent first, wheels and graphics, the mastery rewards, then the body kit. */
const TABS: { id: Tab; label: string }[] = [
  { id: 'paint', label: 'Paint' },
  { id: 'accent', label: 'Accent' },
  { id: 'rims', label: 'Rims' },
  { id: 'livery', label: 'Livery' },
  { id: 'decal', label: 'Decals' },
  { id: 'mastery', label: 'Mastery' }, // 1.26: this car's rank rewards, previewed on it
  { id: 'looks', label: 'Looks' }, // 1.26: Look A / Look B, share codes, the photo card
  { id: 'finish', label: 'Finish' },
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

const isKitTab = (t: Tab): t is KitSlot => !['paint', 'accent', 'mastery', 'looks', 'rims', 'livery', 'finish'].includes(t);
const STYLE_KIND: Record<StyleTab, StyleItem['kind']> = { rims: 'wheel', livery: 'livery' as StyleItem['kind'], finish: 'material' };
const isStyleTab = (t: Tab): t is StyleTab => t === 'rims' || t === 'livery' || t === 'finish';

/** The rendered car on the stage, by look and pixel size (kept between visits, so reopening is instant too). */
const stageArt = new ArtCache(9_000_000);

/** The rank whose reward is this kit piece (a Car Mastery piece), or null. */
function masteryTierOf(car: CarId, itemId: string): Tier | null {
  if (!MA.pathFor(car)) return null;
  for (const t of TIERS) if (MA.tierReward(car, t).items.some((i) => i.id === itemId)) return t;
  return null;
}
/** How to earn a rank, in one line ("Reach Gold: Launch Master 1/3"). */
function earnText(s: GameState, car: CarId, t: Tier): string {
  const reached = MA.tiersReached(s, car).includes(t);
  if (reached) return `${TIER_NAME[t]} reached`;
  const cur = MA.currentTier(s, car);
  if (cur !== t) return `Reach ${TIER_NAME[t]} on this car’s Mastery path`;
  const next = MA.stepViews(s, car).find((v) => v.tier === t && !v.done);
  const p = MA.tierProgress(s, car, t);
  return next ? `Reach ${TIER_NAME[t]} (${p.done}/${p.total}): ${next.step.title} · ${MA.progressText(next)}` : `Reach ${TIER_NAME[t]}`;
}

/** Open the Customize screen for an owned car. Returns a function that closes it. */
export function openCustomize(app: App, car0: CarId, opts: CustomizeOpts = {}): () => void {
  const game = app.game;
  let car: CarId = game.state.owned.includes(car0) ? car0 : game.state.activeCar;
  let tab: Tab = opts.tab ?? 'paint';
  let pending: Pending = null;
  let note = '';
  let raf = 0;
  let warmGen = 0;
  const reduced = () => game.state.settings.reducedMotion;

  return app.sheet((close) => {
    const root = h('div', { class: 'cust' });
    const canvas = h('canvas', { class: 'cust-car', 'aria-hidden': 'true' });
    const stageTag = h('span', { class: 'stage-tag', 'aria-hidden': 'true' });
    const lookPills = h('div', { class: 'stage-looks', role: 'tablist', 'aria-label': 'Look on the car' });
    const photoBtn = h('button', { class: 'stage-photo', 'aria-label': 'Photo card of this car', onclick: () => openPhotoCard(app, car, L.activeLook(game.state, car)) }, 'Photo');
    const stage = h('div', { class: 'cust-stage' }, canvas, stageTag, lookPills, photoBtn);
    let size = { w: 0, h: 0 };
    // the canvas size comes from a ResizeObserver, so a tap never forces a layout read before drawing
    const box = watchBox(canvas, () => { draw(performance.now()); warm(); });

    /** A pending choice on top of a look (paint + style). */
    const overlay = (paint: string, style0: CarStyle, p: Pending): { paint: string; style: CarStyle } => {
      const cls = carById(car);
      const style: CarStyle = { ...style0, kit: { ...(style0.kit ?? {}) } };
      if (p) {
        if (p.snap) { const d = L.styleFromSnap(game.state, car, p.snap); return { paint: p.snap.paint ?? cls.paint, style: d }; }
        if (p.tab === 'mastery' && p.value) { const pl = MA.previewLook(game.state, car, p.value as Tier); return { paint: pl.paint, style: pl.style }; }
        if (p.tab === 'paint') paint = p.value ?? cls.paint;
        else if (p.tab === 'accent') { if (p.value) style.accent = p.value; else delete style.accent; }
        else if (p.tab === 'rims') { if (p.value) style.wheel = p.value as WheelSetId; else delete style.wheel; }
        else if (p.tab === 'livery') { if (p.value) style.livery = p.value; else delete style.livery; }
        else if (p.tab === 'finish') { if (p.value) style.material = p.value as PaintMaterial; else delete style.material; }
        else if (isKitTab(p.tab)) { if (p.value) style.kit![p.tab] = p.value; else delete style.kit![p.tab]; }
      }
      if (!Object.keys(style.kit!).length) delete style.kit;
      return { paint, style };
    };
    /** The look on show: the car's look with the part being previewed on top. */
    const shown = (p: Pending = pending) => {
      const s = game.state;
      return overlay(s.paints[car] ?? carById(car).paint, S.carStyle(s, car), p);
    };

    /** The car art for a look at the stage's pixel size (cached). */
    const artFor = (paint: string, style: CarStyle, w: number, hh: number, flameOn: boolean) => {
      const cls = carById(car);
      const len = Math.min(w * 0.8, hh * 1.75);
      const x0 = (w - len) / 2 - len * 0.04;
      const gy = hh * 0.8;
      const key = `${car}|${w}|${hh}|${L.lookKey(paint, style)}|${flameOn}`;
      return { key, x0, gy, len, get: () => stageArt.get(key, w, hh, (c2) => drawCar(c2, car, x0, gy, len, { paint, trim: cls.trim, livery: finishStripe(car, paint), style, detail: true, light: 0.7, wheelAngle: 0.35, nitro: flameOn ? 0.9 : 0 })) };
    };

    const draw = (t = 0) => {
      if (!canvas.isConnected || box.w < 2) return;
      const { w, h: hh } = sizeCanvas(canvas, box, 2);
      size = { w, h: hh };
      const ctx = canvas.getContext('2d');
      if (!ctx || w < 4 || hh < 4) return;
      const cls = carById(car);
      const { paint, style } = shown();
      const sup = isSuperLook(car);
      // the stage: a dark studio, a lit floor; supercars get a platform ring and light blades in their LED colour
      const bg = ctx.createLinearGradient(0, 0, 0, hh);
      bg.addColorStop(0, sup ? '#151a24' : '#202934'); bg.addColorStop(0.68, sup ? '#0d1017' : '#151b22'); bg.addColorStop(0.69, '#0b0e13'); bg.addColorStop(1, '#07090c');
      ctx.fillStyle = bg; ctx.fillRect(0, 0, w, hh);
      const flameOn = tab === 'flame'; // 1.18: the flame tab shows the nitro lit
      const a = artFor(paint, style, w, hh, flameOn);
      const breathe = reduced() ? 0.8 : 0.62 + 0.38 * (0.5 + 0.5 * Math.sin(t / 650));
      const led = sup ? (style.kit?.leds ? kitItem(`kit:leds:${style.kit.leds}`)?.swatch : undefined) ?? style.accent ?? cls.trim : '#9fc6e8';
      const floor = ctx.createRadialGradient(w / 2, a.gy, 0, w / 2, a.gy, a.len * 0.75);
      floor.addColorStop(0, sup ? `${led}55` : 'rgba(170,200,230,0.22)'); floor.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = floor; ctx.fillRect(0, hh * 0.55, w, hh * 0.45);
      if (sup) {
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        for (const fx of [0.1, 0.9]) {
          const bx = w * fx;
          const blade = ctx.createLinearGradient(0, 0, 0, a.gy);
          blade.addColorStop(0, `${led}00`); blade.addColorStop(0.5, `${led}${Math.round(0x40 * breathe).toString(16).padStart(2, '0')}`); blade.addColorStop(1, `${led}00`);
          ctx.fillStyle = blade; ctx.fillRect(bx - 2, hh * 0.04, 4, a.gy - hh * 0.04);
        }
        ctx.strokeStyle = led; ctx.globalAlpha = 0.25 + 0.5 * breathe; ctx.lineWidth = Math.max(1.5, a.len * 0.006);
        ctx.beginPath(); ctx.ellipse(w / 2, a.gy + a.len * 0.01, a.len * 0.6, a.len * 0.07, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      }
      // the car: rendered once per look and size (cached), the LED halo breathes live on top
      ctx.drawImage(a.get(), 0, 0);
      if (sup) drawCarGlow(ctx, car, a.x0, a.gy, a.len, paint, style.accent ?? cls.trim, style, breathe);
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
    type Row = { key: string; name: string; sub: string; swatch?: string; on: boolean; owned: boolean; price: number; locked: string | null; value: string | null; tier?: Tier };
    const rows = (s: GameState): Row[] => {
      const cur = s.style[car] ?? {};
      if (tab === 'looks') return [];
      if (tab === 'paint') {
        const now = s.paints[car] ?? null;
        return L.paintChoices(s, car).map((c) => ({
          key: c.value ?? 'factory', name: c.name, sub: '', swatch: c.swatch, value: c.value,
          on: (c.value ?? null)?.toLowerCase() === now?.toLowerCase() || (c.value === null && now === null),
          owned: c.ready, price: c.item?.price ?? 0, locked: c.how ?? null,
        }));
      }
      if (tab === 'accent') {
        return [
          { key: 'factory', name: 'Factory', sub: '', swatch: carById(car).trim, on: !cur.accent, owned: true, price: 0, locked: null, value: null },
          ...L.ACCENTS.map((a) => ({ key: a.value, name: a.name, sub: '', swatch: a.value, on: cur.accent === a.value, owned: true, price: 0, locked: null, value: a.value })),
        ];
      }
      if (tab === 'mastery') {
        if (!MA.pathFor(car)) return [];
        const reached = MA.tiersReached(s, car);
        return TIERS.map((t) => ({
          key: t, name: TIER_NAME[t], sub: MA.tierItemLabel(car, t), value: t, tier: t,
          on: false, owned: reached.includes(t), price: 0, locked: reached.includes(t) ? null : earnText(s, car, t),
        }));
      }
      if (isStyleTab(tab)) {
        const kind = STYLE_KIND[tab];
        const now = kind === 'wheel' ? cur.wheel : kind === 'material' ? cur.material : cur.livery;
        const open = S.shopItems(s, car).filter((i) => i.kind === kind);
        const later = STYLE_ITEMS.filter((i) => i.kind === kind && !open.includes(i)).slice(0, 4);
        const row = (i: StyleItem, locked: string | null): Row => {
          const own = S.owned(s, i, car);
          return { key: i.id, name: i.name, sub: i.blurb, on: now === i.value, owned: own, price: i.price, locked, value: i.value };
        };
        const legend = kind === 'material' && now === 'legend' ? [{ key: 'legend', name: 'Legend', sub: '', on: true, owned: true, price: 0, locked: null, value: 'legend' }] : [];
        return [
          { key: 'factory', name: kind === 'wheel' ? 'Factory rims' : kind === 'material' ? 'Gloss' : 'Clean', sub: 'The look it left the factory with.', on: !now, owned: true, price: 0, locked: null, value: null },
          ...legend,
          ...open.map((i) => row(i, null)),
          ...later.map((i) => row(i, `Opens with your ${i.opens}${i.opens === 2 ? 'nd' : i.opens === 3 ? 'rd' : 'th'} car`)),
        ];
      }
      const slot = tab as KitSlot;
      const list = S.kitItems(s, car, slot);
      const factory = slot === 'spoiler' ? 'Factory spoiler' : slot === 'rimfin' ? 'Factory finish' : slot === 'caliper' ? 'Factory callipers' : slot === 'leds' ? 'Factory light colour' : slot === 'flame' ? 'Factory flame' : slot === 'badge' ? 'No badge' : 'Stock';
      return [
        { key: 'factory', name: factory, sub: 'Free. The part it came with.', on: !cur.kit?.[slot], owned: true, price: 0, locked: null, value: null },
        ...list.map(({ item, owned, on, locked, block }) => {
          // 1.26: a Car Mastery piece says which rank earns it
          const t = !owned && item.earned ? masteryTierOf(car, item.id) : null;
          return { key: item.id, name: item.name, sub: item.blurb, swatch: item.swatch, on, owned, price: item.price, locked: block ?? (t ? `${TIER_NAME[t]} Mastery reward` : locked), value: item.value, tier: t ?? undefined };
        }),
      ];
    };

    const after = (msg: string, cash = false) => { if (cash) sfx.cash(); else sfx.place(); pending = null; note = msg; build(); };

    const commit = (s: GameState): HTMLElement => {
      const p = pending;
      const bar = (...kids: (HTMLElement | null)[]) => h('div', { class: 'cust-commit' }, ...kids);
      const cls = carById(car);
      if (!p) {
        if (tab === 'looks') return bar(h('p', { class: 'd' }, `${L.lookName(s, car, L.activeLook(s, car))} is on the ${cls.model}. Tap the other look to wear it.`));
        if (tab === 'mastery') return bar(h('p', { class: 'd' }, MA.pathFor(car) ? 'Tap a rank to see its reward on this car.' : `The ${cls.model} has no Mastery path.`));
        const n = S.kitCount(s, car);
        return bar(h('p', { class: 'd' }, n ? `${n} kit part${n > 1 ? 's' : ''} on your ${cls.model}. Tap anything to see it on the car.` : 'Tap anything to see it on the car before you buy it.'));
      }
      const cancel = h('button', { class: 'btn', onclick: () => { pending = null; note = ''; refresh(); } }, 'Cancel');
      if (p.snap) return bar(cancel, h('p', { class: 'd' }, 'Preview of a look. Use the buttons below to wear it.'));
      const row = rows(s).find((r) => r.value === p.value);
      const go = (label: string, sub: string, fn: () => void, off = false) => h('button', {
        class: `btn primary go${off ? ' off' : ''}`, 'aria-disabled': String(off), onclick: fn,
      }, h('span', { class: 'stack' }, label, h('small', {}, sub)));
      // ---- mastery ranks
      if (p.tab === 'mastery') {
        const t = p.value as Tier;
        if (row?.owned) return bar(cancel, go('Wear earned pieces', `${TIER_NAME[t]} reached · free`, () => { game.wearSignature(car); after(`Earned Mastery pieces fitted. They race with the ${cls.model}.`); }));
        return bar(cancel, h('button', { class: 'btn go', onclick: () => { close(); openMastery(app, car); } }, h('span', { class: 'stack' }, 'Mastery steps', h('small', {}, earnText(s, car, t)))));
      }
      if (row?.locked) {
        const t = row.tier;
        if (t) return bar(cancel, h('button', { class: 'btn go', onclick: () => { close(); openMastery(app, car); } }, h('span', { class: 'stack' }, 'Mastery steps', h('small', {}, earnText(s, car, t)))));
        return bar(cancel, h('p', { class: 'd' }, `Preview only · ${row.locked}.`));
      }
      // ---- body paint and accent
      if (p.tab === 'paint') {
        const c = L.paintChoices(s, car).find((x) => (x.value ?? null) === p.value);
        if (!c) return bar(cancel);
        if (c.item) {
          const it = c.item, short = it.price - s.cash;
          return bar(cancel, go(`Buy ${it.name} · $${fmt(it.price)}`, short > 0 ? `$${fmt(short)} more cash needed` : 'Cash · fits every car · looks only', () => {
            if (short > 0) { note = `Need $${fmt(short)} more for ${it.name}.`; refresh(); return; }
            game.buyStyle(it.id, car); after(`${it.name} bought and on the car · −$${fmt(it.price)}.`, true);
          }, short > 0));
        }
        return bar(cancel, go(c.value ? `Paint it ${c.name}` : 'Factory paint', 'Free', () => { game.setPaint(car, c.value); after(`${c.name} on the ${cls.model}.`); }));
      }
      if (p.tab === 'accent') {
        return bar(cancel, go(`${L.accentName(p.value ?? undefined)} accent`, 'Free · any car', () => { game.transact((d) => L.applyAccent(d, car, p.value)); after(`${L.accentName(p.value ?? undefined)} accent on the ${cls.model}.`); }));
      }
      if (p.value === null) {
        return bar(cancel, go('Fit factory part', 'Free', () => {
          if (p.tab === 'rims') game.applyStyle(null, car, 'wheel');
          else if (p.tab === 'livery') game.applyStyle(null, car, 'livery' as 'wheel');
          else if (p.tab === 'finish') game.applyStyle(null, car, 'material');
          else game.transact((d) => S.applyKit(d, car, p.tab as KitSlot, null));
          after('Back to the factory part.');
        }));
      }
      if (isKitTab(p.tab)) {
        const it = kitItem(`kit:${p.tab}:${p.value}`)!;
        const own = S.kitOwned(s, it);
        const block = kitFitBlock(it, car);
        const short = it.price - s.cash;
        if (block) return bar(cancel, h('p', { class: 'd' }, `${it.name}: ${block.toLowerCase()}.`));
        return bar(cancel, go(own ? `Fit ${it.name}` : `Buy ${it.name} · $${fmt(it.price)}`, own ? 'Owned · free' : short > 0 ? `$${fmt(short)} more cash needed` : 'Cash · fits every car · looks only', () => {
          if (!own && short > 0) { note = `Need $${fmt(short)} more for ${it.name}.`; refresh(); return; }
          const ev = game.transact((d) => S.buyKit(d, it.id, car));
          if (ev.some((e) => e.type === 'invalid')) { note = (ev[0] as { reason?: string }).reason ?? 'Not available'; refresh(); return; }
          after(own ? `${it.name} fitted.` : `${it.name} bought and fitted · −$${fmt(it.price)}.`, !own);
        }, !own && short > 0));
      }
      if (p.tab === 'finish' && p.value === 'legend') return bar(cancel);
      const kind = STYLE_KIND[p.tab as StyleTab];
      const it = STYLE_ITEMS.find((i) => i.kind === kind && i.value === p.value);
      if (!it) return bar(cancel);
      const own = S.owned(s, it, car);
      const short = it.price - s.cash;
      const forCar = kind === 'material' ? `For the ${cls.model} · looks only` : 'Cash · fits every car · looks only';
      return bar(cancel, go(own ? `Fit ${it.name}` : `Buy ${it.name} · $${fmt(it.price)}`, own ? 'Owned · free' : short > 0 ? `$${fmt(short)} more cash needed` : forCar, () => {
        if (!own && short > 0) { note = `Need $${fmt(short)} more for ${it.name}.`; refresh(); return; }
        if (own) { game.applyStyle(it.id, car); after(`${it.name} fitted.`); }
        else { game.buyStyle(it.id, car); after(`${it.name} bought and fitted · −$${fmt(it.price)}.`, true); }
      }, !own && short > 0));
    };

    // ---- the parts of the screen a tap changes (no full rebuild: a tap must feel instant on a slow phone)
    let itemsEl: HTMLElement | null = null;
    let footEl: HTMLElement | null = null;
    const renderLookPills = () => {
      const s = game.state;
      const act = L.activeLook(s, car);
      lookPills.replaceChildren(...([0, 1] as const).map((i) => h('button', {
        class: `look-pill${i === act ? ' on' : ''}`, role: 'tab', 'aria-selected': String(i === act),
        'aria-label': i === act ? `${L.lookName(s, car, i)}, on the car` : `Wear ${L.lookName(s, car, i)}`,
        onclick: () => {
          if (i === L.activeLook(game.state, car)) { if (tab !== 'looks') { tab = 'looks'; pending = null; note = ''; build(); } return; }
          game.transact((d) => L.switchLook(d, car, i));
          after(`${L.lookName(game.state, car, i)} is on the ${carById(car).model}. It races in this look.`);
        },
      }, L.lookName(s, car, i))));
    };
    const refresh = () => {
      const s = game.state;
      if (itemsEl) for (const el of itemsEl.querySelectorAll<HTMLElement>('.cust-chip')) {
        const v = el.dataset.value === '\u0000' ? null : el.dataset.value ?? null;
        const prev = !!pending && !pending.snap && pending.tab === tab && pending.value === v;
        el.classList.toggle('on', prev);
        el.setAttribute('aria-pressed', String(prev));
      }
      footEl?.replaceChildren(h('p', { class: 'cust-note', role: 'status' }, note), commit(s));
      stageTag.textContent = pending?.snap ? (pendingLabel || 'Preview') : pending?.tab === 'mastery' && pending.value ? `${TIER_NAME[pending.value as Tier]} reward · preview` : '';
      draw(performance.now());
    };
    let pendingLabel = '';

    /** Draw the looks this tab can show ahead of time, one per idle slot, so the first tap is instant too. */
    const warm = () => {
      const gen = ++warmGen;
      const s = game.state;
      const list = tab === 'looks' ? [] : rows(s).map((r) => ({ tab, value: r.value } as Pending));
      list.push(...([0, 1] as const).filter((i) => i !== L.activeLook(s, car)).map((i) => ({ tab: 'looks' as Tab, value: null, snap: L.lookSnap(s, car, i) })));
      list.unshift(null); // the current look first (Cancel, apply)
      const step = () => {
        if (gen !== warmGen || !canvas.isConnected) return;
        if (!size.w) { onIdle(step, { timeout: 1000 }); return; }
        const p = list.shift();
        if (p === undefined) return;
        const { paint, style } = shown(p);
        const a = artFor(paint, style, size.w, size.h, tab === 'flame');
        if (!stageArt.has(a.key)) a.get();
        onIdle(step, { timeout: 1000 });
      };
      onIdle(step, { timeout: 1000 });
    };

    let tabsEl: HTMLElement | null = null;
    const build = () => {
      const s = game.state;
      if (!s.owned.includes(car)) car = s.activeCar;
      const cls = carById(car);
      const sup = isSuperLook(car);
      const scrollX = tabsEl?.scrollLeft ?? 0;
      const hasPath = !!MA.pathFor(car);
      tabsEl = h('div', { class: 'cust-tabs', role: 'tablist', 'aria-label': 'Part to change' }, ...TABS.filter((t) => t.id !== 'mastery' || hasPath).map((t) => {
        const st = s.style[car];
        const fitted = t.id === 'paint' ? !!s.paints[car] : t.id === 'accent' ? !!st?.accent : t.id === 'rims' ? !!st?.wheel : t.id === 'livery' ? !!st?.livery
          : t.id === 'finish' ? !!st?.material : t.id === 'mastery' || t.id === 'looks' ? false : !!st?.kit?.[t.id as KitSlot];
        return h('button', {
          class: `seg${t.id === tab ? ' on' : ''}${t.id === 'leds' && !sup ? ' dim' : ''}`, role: 'tab', 'aria-selected': String(t.id === tab), 'data-tab': t.id,
          onclick: () => { tab = t.id; pending = null; note = ''; build(); },
        }, t.label, fitted ? h('span', { class: 'dot', 'aria-label': ', fitted' }) : null);
      }));
      if (tab === 'mastery' && !hasPath) tab = 'paint';
      const list = rows(s);
      const about = tab === 'paint' ? 'Body colour. Won finishes are free; shop colours are bought once and fit every car.'
        : tab === 'accent' ? 'The second colour: stripes, wheel centres and trim. Free, any car.'
        : tab === 'finish' ? `Premium paint for the ${cls.model} only.`
        : tab === 'mastery' ? `Rank rewards on the ${cls.model}’s Mastery path. Tap one to see it on the car; earned pieces race with it.`
        : tab === 'looks' ? 'Two looks for this car. The one on the car is the one you race.'
        : isKitTab(tab) ? KIT_SLOTS.find((k) => k.id === tab)!.blurb : tab === 'rims' ? 'Wheel designs. Bought once, fit every car. Pick a finish under Rim finish.' : 'Graphics over the paint. Bought once, fit every car.';
      itemsEl = tab === 'looks' ? looksPanel(app, car, {
        preview: (snap, label) => { pending = snap ? { tab: 'looks', value: null, snap } : null; pendingLabel = label ?? ''; refresh(); },
        changed: (msg) => after(msg),
      }) : h('div', { class: 'cust-items' }, ...list.map((r) => h('button', {
        class: `cust-chip${r.on ? ' applied' : ''}${r.locked ? ' locked' : ''}${tab === 'mastery' ? ' rank' : ''}`, 'aria-pressed': 'false', 'data-value': r.value ?? '\u0000',
        'aria-label': `${r.name}${tab === 'mastery' ? `: ${r.sub}` : ''}, ${r.on ? 'on the car' : r.locked ? `locked: ${r.locked}` : r.owned ? (tab === 'mastery' ? 'earned' : 'owned') : `$${r.price}`}`,
        onclick: () => {
          const previewing = pending?.tab === tab && pending.value === r.value && !pending.snap;
          if (r.locked) { note = ''; pending = previewing ? null : { tab, value: r.value }; refresh(); return; } // the bar below says how to earn it
          pending = previewing || r.on ? null : { tab, value: r.value }; note = ''; refresh();
        },
      }, r.swatch ? h('span', { class: 'swatch', style: `--paint:${r.swatch}`, 'aria-hidden': 'true' }) : null,
      h('span', { class: 'stack' }, r.name, h('small', { class: r.owned ? 'own' : 'num' },
        tab === 'mastery' ? `${r.sub}${r.owned ? ' · earned' : ''}` : r.on ? 'On car' : r.locked ? r.locked : r.owned ? (r.value === null || tab === 'accent' ? 'Free' : 'Owned') : `$${fmt(r.price)}`)))));
      const cars = s.owned.length > 1 ? h('div', { class: 'cust-cars', role: 'tablist', 'aria-label': 'Car' }, ...s.owned.map((id) => h('button', {
        class: `chipbtn${id === car ? ' on' : ''}`, role: 'tab', 'aria-selected': String(id === car),
        onclick: () => { car = id; pending = null; note = ''; build(); animate(); },
      }, carById(id).model))) : null;
      const reset = h('button', {
        class: 'btn sm secondary', 'aria-label': `Reset the ${cls.model} to its factory look`,
        onclick: () => {
          if (reset.dataset.armed !== '1') { reset.dataset.armed = '1'; reset.textContent = 'Tap again to reset'; return; }
          game.transact((d) => S.resetLook(d, car)); after(`${cls.model} back to its factory look. Everything you bought stays yours.`);
        },
      }, 'Reset look');
      footEl = h('div', { class: 'cust-foot' });
      renderLookPills();
      root.replaceChildren(...[
        h('div', { class: 'cust-top' },
          h('div', { class: 'cust-head' },
            h('div', { class: 'grow' }, h('h2', {}, 'Customize'), h('p', { class: 'd' }, `${cls.model} · ${L.lookName(s, car, L.activeLook(s, car))}`)),
            h('span', { class: 'chip cash num', 'aria-label': `Cash $${s.cash}` }, `$${fmt(s.cash)}`),
            h('button', { class: 'btn sm close', onclick: close, 'aria-label': 'Close Customize' }, icon('close'), 'Close')),
          stage, tabsEl),
        cars,
        h('section', { class: 'cust-panel', 'aria-label': TABS.find((t) => t.id === tab)!.label },
          h('p', { class: 'd' }, about, tab === 'leds' && !sup ? ' Only the supercars carry light blades.' : '',
            tab === 'caliper' && ['steel', 'cover'].includes(wheelKindOf(car, shown().style)) ? ' These wheels hide the brakes: fit open rims to show the colour.' : ''),
          itemsEl,
          tab === 'looks' ? null : h('div', { class: 'cust-extra' }, reset, opts.paintShop ? h('button', { class: 'btn sm secondary', onclick: () => { close(); opts.paintShop!(); } }, icon('paint'), 'Paint shop') : null)),
        footEl,
      ].filter((x): x is HTMLElement => !!x));
      tabsEl.scrollLeft = scrollX;
      if (!scrollX) requestAnimationFrame(() => tabsEl?.querySelector<HTMLElement>('.seg.on')?.scrollIntoView({ inline: 'nearest', block: 'nearest' }));
      refresh();
      warm();
    };
    build();
    animate();
    return root;
  }, () => {
    cancelAnimationFrame(raf);
    warmGen++;
    opts.onClose?.();
  });
}
