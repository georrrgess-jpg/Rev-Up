// Paint shop rules: cosmetic purchases and choices. Nothing here changes performance.
import { CarId, STYLE_ITEMS, StyleItem, styleItem } from '../data/tables';
import type { GameEvent } from './events';
import type { GameState } from './state';
import type { CarStyle, PaintMaterial, WheelSetId } from '../render/car';
import { KIT_ITEMS, KIT_SLOT_IDS, SIGNATURE_KIT, type Kit, type KitItem, type KitSlot, kitFitBlock, kitItem, kitItemFor } from '../data/kit';

/** The cosmetic style a car is drawn with, everywhere it appears. */
export function carStyle(s: GameState, car: CarId): CarStyle {
  const st = s.style?.[car];
  const out: CarStyle = st ? { wheel: st.wheel as WheelSetId | undefined, material: st.material as PaintMaterial | undefined, restore: st.restore, livery: st.livery } : {};
  if (st?.kit && Object.keys(st.kit).length) out.kit = { ...st.kit }; // 1.15 body kit
  if (st?.accent) out.accent = st.accent; // 1.26 Custom Garage: the accent colour
  const mt = s.masteryPath?.cars?.[car]?.tiers; // 1.18 Mastery Tiers: the badge's metal, the Legend aura
  if (mt?.length) out.tier = mt[mt.length - 1];
  const cc = s.concours?.[car];
  if (cc) out.concours = cc; // Concours restoration stage: drawn by the car renderer
  return out;
}

/** Premium paint is bought per car; colours, wheels and liveries are bought (or earned) once and fit every car. */
export const ownsKey = (item: StyleItem, car: CarId) => (item.kind === 'material' ? `${item.id}:${car}` : item.id);
export const owned = (s: GameState, item: StyleItem, car: CarId) => (s.owns ?? []).includes(ownsKey(item, car));

/** Items shown for this car now: open by cars owned (an earned item shows as soon as it is owned); restoration only
 *  for the Tapeback and in order. */
export function shopItems(s: GameState, car: CarId): StyleItem[] {
  const restore = s.style[car]?.restore ?? 0;
  return STYLE_ITEMS.filter((i) => {
    if (s.owned.length < i.opens && !owned(s, i, car)) return false;
    if (i.kind === 'restore') return car === 'junker' && Number(i.value) <= restore + 1;
    return true;
  });
}

/** Buy an item and apply it to the car. Restoration stages are permanent; everything else can be swapped. */
export function buyStyle(s: GameState, itemId: string, car: CarId): GameEvent[] {
  const item = styleItem(itemId);
  if (!item || !s.owned.includes(car)) return [{ type: 'invalid', reason: 'Not available' }];
  if (!shopItems(s, car).includes(item)) return [{ type: 'invalid', reason: 'Not available yet' }];
  if (owned(s, item, car)) return applyStyle(s, itemId, car);
  if (s.cash < item.price) return [{ type: 'invalid', reason: `Need $${item.price - s.cash} more` }];
  s.cash -= item.price;
  s.stats.spent = (s.stats.spent ?? 0) + item.price;
  (s.owns ??= []).push(ownsKey(item, car));
  applyStyle(s, itemId, car);
  return [{ type: 'styleBought', item: item.id, car }];
}

/** Apply an owned item (or `null` to go back to the factory look for that kind). */
export function applyStyle(s: GameState, itemId: string | null, car: CarId, kind?: StyleItem['kind']): GameEvent[] {
  const st = (s.style[car] ??= {});
  if (itemId === null) {
    if (kind === 'wheel') delete st.wheel;
    if (kind === 'material') delete st.material;
    if (kind === 'livery') delete st.livery;
    return [];
  }
  const item = styleItem(itemId);
  if (!item || !owned(s, item, car)) return [{ type: 'invalid', reason: 'Not owned' }];
  if (item.kind === 'paint') s.paints[car] = item.value;
  if (item.kind === 'wheel') st.wheel = item.value;
  if (item.kind === 'material') st.material = item.value;
  if (item.kind === 'livery') st.livery = item.value;
  if (item.kind === 'restore') st.restore = Math.max(st.restore ?? 0, Number(item.value));
  return [];
}

/** Total Paint shop catalogue value still unbought for the cars owned (for the audit and Showroom progress). */
export const styleRemaining = (s: GameState) =>
  s.owned.reduce((a, car) => a + shopItems(s, car).filter((i) => !owned(s, i, car) && (i.kind !== 'paint' && i.kind !== 'wheel' && i.kind !== 'livery' || car === s.owned[0])).reduce((b, i) => b + i.price, 0), 0);


// ---------------------------------------------------------------- 1.15 Sound & Style: the body kit (Customize)

/** Kit parts are bought once and fit every car they suit (supercar-only pieces stay on supercars). */
export const kitOwned = (s: GameState, item: KitItem) => (s.owns ?? []).includes(item.id);

const ordinalCar = (n: number) => (n === 1 ? 'first' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`);

/** What the Customize screen lists for this car in one slot: open by cars owned, or already owned. `block` says
 *  why the car cannot wear it (shown, not hidden, so the player sees what the supercars get). */
export function kitItems(s: GameState, car: CarId, slot: KitSlot): { item: KitItem; owned: boolean; on: boolean; locked: string | null; block: string | null }[] {
  const cur = s.style[car]?.kit?.[slot];
  // 1.17 Car Mastery: this car's own signature pieces come first (other cars' are not listed)
  const sig = SIGNATURE_KIT.filter((i) => i.slot === slot && i.car === car);
  return [...sig, ...KIT_ITEMS.filter((i) => i.slot === slot)].map((item) => {
    const own = kitOwned(s, item);
    return {
      item, owned: own, on: cur === item.value,
      locked: !own && item.earned ? 'Car Mastery reward' : !own && s.owned.length < item.opens ? `Opens with your ${ordinalCar(item.opens)} car` : null,
      block: kitFitBlock(item, car),
    };
  });
}

/** Buy a kit part (if not owned yet) and fit it to the car. */
export function buyKit(s: GameState, itemId: string, car: CarId): GameEvent[] {
  const item = kitItem(itemId);
  if (!item || !s.owned.includes(car)) return [{ type: 'invalid', reason: 'Not available' }];
  const block = kitFitBlock(item, car);
  if (block) return [{ type: 'invalid', reason: block }];
  if (kitOwned(s, item)) return applyKit(s, car, item.slot, item.value);
  if (item.earned) return [{ type: 'invalid', reason: 'Earned on this car’s mastery path' }]; // 1.17 Car Mastery
  if (s.owned.length < item.opens) return [{ type: 'invalid', reason: 'Not available yet' }];
  if (s.cash < item.price) return [{ type: 'invalid', reason: `Need $${item.price - s.cash} more` }];
  s.cash -= item.price;
  s.stats.spent = (s.stats.spent ?? 0) + item.price;
  (s.owns ??= []).push(item.id);
  applyKit(s, car, item.slot, item.value);
  return [{ type: 'styleBought', item: item.id, car }];
}

/** Fit an owned kit part, or `null` to go back to the factory part in that slot. */
export function applyKit(s: GameState, car: CarId, slot: KitSlot, value: string | null): GameEvent[] {
  if (!s.owned.includes(car)) return [{ type: 'invalid', reason: 'Not available' }];
  const st = (s.style[car] ??= {});
  if (value === null) {
    if (st.kit) {
      const rest = { ...st.kit };
      Reflect.deleteProperty(rest, slot);
      if (Object.keys(rest).length) st.kit = rest; else Reflect.deleteProperty(st, 'kit');
    }
    return [];
  }
  const item = kitItemFor(slot, value);
  if (!item || !kitOwned(s, item)) return [{ type: 'invalid', reason: 'Not owned' }];
  const block = kitFitBlock(item, car);
  if (block) return [{ type: 'invalid', reason: block }];
  st.kit = { ...(st.kit ?? {}), [slot]: value };
  return [];
}

/** Back to the factory look: no kit, factory wheels, no livery, gloss paint, factory colour. Everything stays owned
 *  (refit any of it for free); restoration stages are permanent and stay. */
export function resetLook(s: GameState, car: CarId): GameEvent[] {
  if (!s.owned.includes(car)) return [{ type: 'invalid', reason: 'Not available' }];
  const st = s.style[car];
  if (st) for (const k of ['kit', 'wheel', 'livery', 'material', 'accent'] as const) Reflect.deleteProperty(st, k);
  Reflect.deleteProperty(s.paints, car);
  return [];
}

/** How many kit parts are on the car (the Customize summary). */
export const kitCount = (s: GameState, car: CarId) => Object.keys(s.style[car]?.kit ?? {}).length;

/** Keep only well-formed kit choices: known slots with a catalogue value (save migration). */
export function cleanKit(x: unknown): Kit | undefined {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return undefined;
  const out: Kit = {};
  for (const slot of KIT_SLOT_IDS) {
    const v = (x as Record<string, unknown>)[slot];
    if (typeof v === 'string' && kitItemFor(slot, v)) out[slot] = v;
  }
  return Object.keys(out).length ? out : undefined;
}
