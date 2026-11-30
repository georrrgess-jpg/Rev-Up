// 1.26 Custom Garage: two named looks per car, the accent colour, the body-paint choices and compact share codes.
// The look on the car (s.style[car] + s.paints[car]) is always the ACTIVE look, so everything that draws a car
// (the race, the Showroom, the Garage) wears it with no extra wiring. The other look waits in s.looks[car].saved.
// Switching stores the live look in its slot and puts the other one on the car. Looks only: nothing here touches
// performance or race eligibility.
import { BLUEPRINT_FINISHES, type CarId, SIGNATURE_FINISHES, STYLE_ITEMS, type StyleItem, carById } from '../data/tables';
import { KIT_SLOT_IDS, SIGNATURE_KIT, KIT_ITEMS, type KitItem, kitFitBlock, kitItemFor } from '../data/kit';
import type { CarStyle, PaintMaterial, WheelSetId } from '../render/car';
import { LIVERIES } from '../render/car';
import type { GameEvent } from './events';
import type { GameState } from './state';
import { carStyle, cleanKit, kitOwned, owned } from './style';
import { pathFor, signatureEarned } from './mastery';

type StyleEntry = NonNullable<GameState['style'][CarId]>;
/** One saved look: the body paint (absent = factory) and the style entry without the permanent restoration stage. */
export interface LookSnap { paint?: string; style: Omit<StyleEntry, 'restore'> }
export interface CarLooks {
  /** Which look is on the car now. */
  active: 0 | 1;
  /** Player names (absent = "Look A" / "Look B"). */
  names?: [string, string];
  /** The look NOT on the car (the active slot is the live style, stored here only while it is off the car). */
  saved: [LookSnap | null, LookSnap | null];
}
export type LooksState = Partial<Record<CarId, CarLooks>>;

export const LOOK_SLOTS = [0, 1] as const;
export const DEFAULT_LOOK_NAMES = ['Look A', 'Look B'] as const;
/** Short enough for a pill at 320 px. */
export const LOOK_NAME_MAX = 12;

const HEX = /^#[0-9a-f]{6}$/i;

// ---------------------------------------------------------------- accent (the trim colour: stripes, wheels, details)

/** Accent colours: free, any car. The factory accent is the car's own trim colour (no entry). */
export const ACCENTS: readonly { name: string; value: string }[] = [
  { name: 'Jet Black', value: '#15171a' },
  { name: 'Bright White', value: '#f2f2ee' },
  { name: 'Silver', value: '#b8bec6' },
  { name: 'Gold', value: '#c9a24a' },
  { name: 'Signal Red', value: '#d6202a' },
  { name: 'Safety Yellow', value: '#f5c518' },
  { name: 'Volt Lime', value: '#c7f23a' },
  { name: 'Cobalt', value: '#2f6fe0' },
  { name: 'Neon Cyan', value: '#36f0d0' },
  { name: 'Violet', value: '#7a3cf0' },
  { name: 'Hot Pink', value: '#ff3d7f' },
  { name: 'Copper', value: '#c2652a' },
];
export const accentName = (v?: string) => (v ? ACCENTS.find((a) => a.value === v)?.name ?? 'Custom' : 'Factory');

/** Set the accent colour (null = the factory trim). */
export function applyAccent(s: GameState, car: CarId, value: string | null): GameEvent[] {
  if (!s.owned.includes(car)) return [{ type: 'invalid', reason: 'Not available' }];
  const st = (s.style[car] ??= {});
  if (value === null) { Reflect.deleteProperty(st, 'accent'); return []; }
  if (!ACCENTS.some((a) => a.value === value)) return [{ type: 'invalid', reason: 'Not available' }];
  st.accent = value;
  return [];
}

// ---------------------------------------------------------------- body paint choices

/** How each won paint is earned (shown on its locked swatch). */
export const FINISH_HOW: Record<string, string> = {
  'Ray’s Rust-Red': 'Beat Rusty Ray in a live race', 'Crown Teal': 'Win the Coastal Crown in a live race',
  'Main Event Neon': 'Win The Main Event', 'Canyon Ochre': 'Win the Canyon Rally Final', 'Summit Ice': 'Win the Summit Gala',
  'Riviera Gold': 'Win the Grand Riviera', 'Storm Cyan': 'Win Launch Control', 'Kit’s Apex Red': 'Win the Apex Duel Rival Run',
  'Redline Red': 'Step 1 of the Redline Series (Shakedown)', 'Heritage Green': '3 round wins in the Heritage Cup',
  'Circuit Volt': 'Win the Circuit Crown', 'Esplanade Orange': 'Beat Mika Lehtonen on the rival ladder (Esplanade GP)',
  'Paddock Lime': 'Win the Suburbs Weekend', 'Weekend Azure': 'Win the Riviera Weekend',
  'Scrapper Mustard': 'Beat Big Marge in the Yard Queen', 'Gold Top Cream': 'Win The Milk Run', 'Dust Devil Red': 'Win the Dust Devil',
  'Revival Green': 'Win the Monaco ’62 Revival', 'Midnight Gold': 'Beat Magnus Thale in the Midnight Grand Tour', 'Vortex Orange': 'Beat Zofia Kamińska in the Vortex Trophy',
  'Shop Primer': 'Fill a Workshop Order (Job Board)', 'Copper Leaf': 'Fill a Workshop Order (Job Board)', 'Machinist Blue': 'Fill a Workshop Order (Job Board)', 'Workshop Olive': 'Fill a Workshop Order (Job Board)',
};

export interface PaintChoice {
  name: string;
  /** null = the factory paint */
  value: string | null;
  /** the swatch colour */
  swatch: string;
  /** can go on the car now (free) */
  ready: boolean;
  /** a Paint shop colour still to buy */
  item?: StyleItem;
  /** why it is locked and how to earn it */
  how?: string;
  /** a Car Mastery reward */
  mastery?: boolean;
}

/** Every body paint for this car: factory, won finishes, its signature and mastery paints, shop colours (owned or
 *  to buy), then what is still to earn (with how). */
export function paintChoices(s: GameState, car: CarId): PaintChoice[] {
  const cls = carById(car);
  const out: PaintChoice[] = [{ name: 'Factory', value: null, swatch: cls.paint, ready: true }];
  const seen = new Set<string>();
  const add = (c: PaintChoice) => { if (c.value && seen.has(c.value.toLowerCase())) return; if (c.value) seen.add(c.value.toLowerCase()); out.push(c); };
  const sig = SIGNATURE_FINISHES[car];
  const mp = pathFor(car);
  for (const b of BLUEPRINT_FINISHES) if (s.blueprints.includes(b.name)) add({ name: b.name, value: b.paint, swatch: b.paint, ready: true });
  if (sig && s.livePodiums.includes(car)) add({ name: sig.name, value: sig.paint, swatch: sig.paint, ready: true });
  if (mp && signatureEarned(s, car)) add({ name: `${mp.sig.name} paint`, value: mp.sig.paint, swatch: mp.sig.paint, ready: true, mastery: true });
  for (const it of STYLE_ITEMS) {
    if (it.kind !== 'paint') continue;
    const own = owned(s, it, car);
    if (!own && s.owned.length < it.opens) continue;
    add({ name: it.name, value: it.value, swatch: it.value, ready: own, item: own ? undefined : it });
  }
  // still to earn: shown so the player sees what each one looks like on this car
  if (sig && !s.livePodiums.includes(car)) add({ name: sig.name, value: sig.paint, swatch: sig.paint, ready: false, how: 'Top 3 in a live race with this car' });
  if (mp && !signatureEarned(s, car)) add({ name: `${mp.sig.name} paint`, value: mp.sig.paint, swatch: mp.sig.paint, ready: false, how: 'Legend rank on this car’s Mastery path', mastery: true });
  for (const b of BLUEPRINT_FINISHES) if (!s.blueprints.includes(b.name)) add({ name: b.name, value: b.paint, swatch: b.paint, ready: false, how: FINISH_HOW[b.name] ?? 'Beat a rival for it' });
  return out;
}

/** Paints this car may wear right now (the factory paint is always allowed). */
export const paintAllowed = (s: GameState, car: CarId, value: string | null | undefined) =>
  !value || paintChoices(s, car).some((c) => c.ready && c.value?.toLowerCase() === value.toLowerCase());

// ---------------------------------------------------------------- looks

const cleanName = (x: unknown): string | null => {
  if (typeof x !== 'string') return null;
  const t = x.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, LOOK_NAME_MAX).trim();
  return t || null;
};

/** The look's name ("Look A", or the player's). */
export function lookName(s: GameState, car: CarId, i: 0 | 1): string {
  return s.looks?.[car]?.names?.[i] || DEFAULT_LOOK_NAMES[i];
}
/** Which look is on the car (0 for a car that never switched). */
export const activeLook = (s: GameState, car: CarId): 0 | 1 => s.looks?.[car]?.active ?? 0;

/** The look on the car now, as a snapshot (paint + style, no restoration stage). */
export function liveSnap(s: GameState, car: CarId): LookSnap {
  const st = { ...(s.style[car] ?? {}) };
  Reflect.deleteProperty(st, 'restore');
  if (st.kit) st.kit = { ...st.kit };
  const paint = s.paints[car];
  return paint ? { paint, style: st } : { style: st };
}

/** A look's snapshot: the active one is the live style; the other is its saved copy (or, never saved, the live one). */
export function lookSnap(s: GameState, car: CarId, i: 0 | 1): LookSnap {
  if (i === activeLook(s, car)) return liveSnap(s, car);
  return s.looks?.[car]?.saved?.[i] ?? liveSnap(s, car);
}
/** Whether the other look has been made yet (a fresh car has one look in both slots). */
export const lookSaved = (s: GameState, car: CarId, i: 0 | 1) => i === activeLook(s, car) || !!s.looks?.[car]?.saved?.[i];

/** How a look draws: its paint and the CarStyle the renderer takes (with the car's permanent marks: restoration,
 *  Concours stage, mastery rank). */
export function lookDraw(s: GameState, car: CarId, i: 0 | 1): { paint: string; style: CarStyle } {
  const snap = lookSnap(s, car, i);
  return { paint: snap.paint ?? carById(car).paint, style: styleFromSnap(s, car, snap) };
}
/** A stable key for a CarStyle (property order and undefined fields never change it): for art caches. */
export function lookKey(paint: string, st: CarStyle): string {
  const kit = st.kit ? Object.keys(st.kit).sort().filter((k) => st.kit![k as keyof typeof st.kit]).map((k) => `${k}=${st.kit![k as keyof typeof st.kit]}`).join(',') : '';
  return [paint.toLowerCase(), st.wheel ?? '', st.material ?? '', st.livery ?? '', st.accent ?? '', st.restore ?? 0, st.concours ?? 0, st.tier ?? '', kit].join('|');
}

/** A snapshot as a CarStyle on this car. */
export function styleFromSnap(s: GameState, car: CarId, snap: LookSnap): CarStyle {
  const base = carStyle(s, car); // tier, concours, restore
  const st = snap.style;
  const out: CarStyle = { restore: base.restore, concours: base.concours, tier: base.tier };
  if (st.wheel) out.wheel = st.wheel as WheelSetId;
  if (st.material) out.material = st.material as PaintMaterial;
  if (st.livery) out.livery = st.livery;
  if (st.accent) out.accent = st.accent;
  if (st.kit && Object.keys(st.kit).length) out.kit = { ...st.kit };
  for (const k of ['restore', 'concours', 'tier'] as const) if (out[k] === undefined) Reflect.deleteProperty(out, k);
  return out;
}

const readLooks = (s: GameState, car: CarId): CarLooks => {
  const all = (s.looks ??= {});
  return (all[car] ??= { active: 0, saved: [null, null] });
};

/** Put a snapshot on the car (keeping its restoration stage). */
function wear(s: GameState, car: CarId, snap: LookSnap) {
  const restore = s.style[car]?.restore;
  const st: StyleEntry = { ...snap.style };
  if (st.kit) st.kit = { ...st.kit };
  if (restore !== undefined) st.restore = restore;
  s.style[car] = st;
  if (snap.paint) s.paints[car] = snap.paint; else Reflect.deleteProperty(s.paints, car);
}

/** Switch the car to look `i`: the live look is kept in its slot, look `i` goes on the car (a look never made
 *  starts as a copy of the current one). Instant; looks only. */
export function switchLook(s: GameState, car: CarId, i: 0 | 1): GameEvent[] {
  if (!s.owned.includes(car) || (i !== 0 && i !== 1)) return [{ type: 'invalid', reason: 'Not available' }];
  const cur = activeLook(s, car);
  if (cur === i) return [];
  const L = readLooks(s, car);
  const next = L.saved[i] ?? liveSnap(s, car);
  L.saved[cur] = liveSnap(s, car);
  L.saved[i] = null; // the active look lives on the car
  L.active = i;
  wear(s, car, next);
  return [];
}

/** Save the look on the car into slot `i` (the other slot: a copy; the active slot is already the live look). */
export function saveLookTo(s: GameState, car: CarId, i: 0 | 1): GameEvent[] {
  if (!s.owned.includes(car) || (i !== 0 && i !== 1)) return [{ type: 'invalid', reason: 'Not available' }];
  if (i === activeLook(s, car)) return [];
  readLooks(s, car).saved[i] = liveSnap(s, car);
  return [];
}

/** Name a look (trimmed, at most LOOK_NAME_MAX characters; blank goes back to "Look A" / "Look B"). */
export function renameLook(s: GameState, car: CarId, i: 0 | 1, name: string): GameEvent[] {
  if (!s.owned.includes(car) || (i !== 0 && i !== 1)) return [{ type: 'invalid', reason: 'Not available' }];
  const L = readLooks(s, car);
  const n = cleanName(name);
  const names: [string, string] = [...(L.names ?? DEFAULT_LOOK_NAMES)] as [string, string];
  names[i] = n ?? DEFAULT_LOOK_NAMES[i];
  if (names[0] === DEFAULT_LOOK_NAMES[0] && names[1] === DEFAULT_LOOK_NAMES[1]) Reflect.deleteProperty(L, 'names');
  else L.names = names;
  return [];
}

// ---------------------------------------------------------------- save migration

function cleanStyleEntry(x: unknown): Omit<StyleEntry, 'restore'> | null {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return null;
  const v = x as Record<string, unknown>;
  const out: Omit<StyleEntry, 'restore'> = {};
  const str = (k: string) => (typeof v[k] === 'string' && (v[k] as string).length <= 24 ? (v[k] as string) : undefined);
  const wheel = str('wheel'), material = str('material'), livery = str('livery'), accent = str('accent');
  if (wheel) out.wheel = wheel;
  if (material) out.material = material;
  if (livery) out.livery = livery;
  if (accent && ACCENTS.some((a) => a.value === accent)) out.accent = accent;
  const kit = cleanKit(v.kit);
  if (kit) out.kit = kit;
  return out;
}
function cleanSnap(x: unknown): LookSnap | null {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return null;
  const v = x as Record<string, unknown>;
  const style = cleanStyleEntry(v.style);
  if (!style) return null;
  return typeof v.paint === 'string' && HEX.test(v.paint) ? { paint: v.paint, style } : { style };
}

/** Keep well-formed looks for owned cars; drop anything else (never fatal). Also drops an unknown accent colour from
 *  the live style. Called once from state.migrate. */
export function sanitizeLooks(m: GameState, raw: unknown) {
  for (const st of Object.values(m.style ?? {})) {
    if (st && st.accent !== undefined && !(typeof st.accent === 'string' && ACCENTS.some((a) => a.value === st.accent))) Reflect.deleteProperty(st, 'accent');
  }
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
  const out: LooksState = {};
  if (src) for (const [car, v] of Object.entries(src)) {
    if (!m.owned.includes(car as CarId) || !v || typeof v !== 'object' || Array.isArray(v)) continue;
    const e = v as Record<string, unknown>;
    const active: 0 | 1 = e.active === 1 ? 1 : 0;
    const sv = Array.isArray(e.saved) ? e.saved : [];
    const saved: [LookSnap | null, LookSnap | null] = [cleanSnap(sv[0]), cleanSnap(sv[1])];
    saved[active] = null;
    const nm = Array.isArray(e.names) ? e.names : [];
    const names: [string, string] = [cleanName(nm[0]) ?? DEFAULT_LOOK_NAMES[0], cleanName(nm[1]) ?? DEFAULT_LOOK_NAMES[1]];
    const L: CarLooks = { active, saved };
    if (names[0] !== DEFAULT_LOOK_NAMES[0] || names[1] !== DEFAULT_LOOK_NAMES[1]) L.names = names;
    out[car as CarId] = L;
  }
  if (Object.keys(out).length) m.looks = out; else Reflect.deleteProperty(m, 'looks');
}

// ---------------------------------------------------------------- share codes

// A look packs into bytes: version, flags, paint RGB, accent, wheel, livery and material (catalogue indexes, 0 =
// factory), then a (kit slot, item) pair for each kit part fitted, and a checksum. Catalogues only ever grow at the
// end, so old codes keep reading. Base64 (URL-safe symbols), grouped: "RV-xxxx-xxxx-…" (about 20 characters for a typical look).
const CODE_V = 1;
const WHEELS = (): string[] => STYLE_ITEMS.filter((i) => i.kind === 'wheel').map((i) => i.value);
const LIVS = (): string[] => LIVERIES.map((l) => l.id);
const MATS = (): string[] => [...STYLE_ITEMS.filter((i) => i.kind === 'material').map((i) => i.value), 'legend'];
const slotItems = (slot: string): KitItem[] => [...KIT_ITEMS, ...SIGNATURE_KIT].filter((i) => i.slot === slot);

// base64 with '.' and '_' for '+' and '/', so the '-' between groups is never part of the code
const b64 = (bytes: number[]) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '.').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (str: string): number[] | null => {
  try {
    const t = str.replace(/\./g, '+').replace(/_/g, '/');
    return [...atob(t + '='.repeat((4 - (t.length % 4)) % 4))].map((c) => c.charCodeAt(0));
  } catch { return null; }
};
const sum = (b: number[]) => b.reduce((a, x, i) => (a + x * (i + 7)) % 251, 0);

/** A look as a short code another player can import. */
export function encodeLook(snap: LookSnap): string {
  const st = snap.style;
  const idx = (list: string[], v?: string) => (v ? list.indexOf(v) + 1 : 0);
  const flags = snap.paint ? 1 : 0;
  const rgb = snap.paint && HEX.test(snap.paint) ? [1, 3, 5].map((k) => parseInt(snap.paint!.slice(k, k + 2), 16)) : [0, 0, 0];
  const bytes = [CODE_V, flags, ...rgb, st.accent ? ACCENTS.findIndex((a) => a.value === st.accent) + 1 : 0,
    idx(WHEELS(), st.wheel), idx(LIVS(), st.livery), idx(MATS(), st.material)];
  KIT_SLOT_IDS.forEach((slot, k) => {
    const v = st.kit?.[slot];
    const i = v ? slotItems(slot).findIndex((it) => it.value === v) + 1 : 0;
    if (i > 0 && i < 256) bytes.push(k, i);
  });
  bytes.push(sum(bytes)); // the checksum always comes last
  const body = b64(bytes);
  return `RV-${body.match(/.{1,4}/g)!.join('-')}`;
}

/** Read a share code back into a look (null when it is not a valid code). */
export function decodeLook(code: string): LookSnap | null {
  const raw = code.trim().replace(/^RV-?/i, '').replace(/[\s-]/g, '');
  if (!raw || raw.length > 80 || !/^[A-Za-z0-9_.]+$/.test(raw)) return null;
  const b = unb64(raw);
  if (!b || b.length < 10 || b.length > 80 || b[0] !== CODE_V) return null;
  const check = b.pop()!;
  if (sum(b) !== check || (b.length - 9) % 2) return null;
  const pick = (list: string[], i: number) => (i > 0 && i <= list.length ? list[i - 1] : undefined);
  const style: LookSnap['style'] = {};
  const accent = b[5] > 0 ? ACCENTS[b[5] - 1]?.value : undefined;
  const wheel = pick(WHEELS(), b[6]), livery = pick(LIVS(), b[7]), material = pick(MATS(), b[8]);
  if (accent) style.accent = accent;
  if (wheel) style.wheel = wheel;
  if (livery) style.livery = livery;
  if (material) style.material = material;
  const kit: Record<string, string> = {};
  for (let k = 9; k + 1 < b.length; k += 2) {
    const slot = KIT_SLOT_IDS[b[k]];
    const it = slot ? slotItems(slot)[b[k + 1] - 1] : undefined;
    if (it) kit[slot] = it.value;
  }
  const ck = cleanKit(kit);
  if (ck) style.kit = ck;
  const paint = b[1] & 1 ? `#${b.slice(2, 5).map((x) => x.toString(16).padStart(2, '0')).join('')}` : undefined;
  return paint ? { paint, style } : { style };
}

/** What of a look this car can wear now, and what is missing (to buy, to earn, or not for this car). */
export function lookFit(s: GameState, car: CarId, snap: LookSnap): { wearable: LookSnap; missing: string[] } {
  const st = snap.style;
  const out: LookSnap['style'] = {};
  const missing: string[] = [];
  const styleOk = (kind: StyleItem['kind'], v?: string) => {
    if (!v) return false;
    const it = STYLE_ITEMS.find((i) => i.kind === kind && i.value === v);
    if (it && owned(s, it, car)) return true;
    if (kind === 'material' && v === 'legend' && s.style[car]?.material === 'legend') return true;
    if (kind === 'material' && v === 'legend' && (s.masteryPath?.cars?.[car]?.tiers ?? []).includes('legend')) return true;
    missing.push(it?.name ?? (kind === 'material' ? 'Legend finish' : v));
    return false;
  };
  if (st.accent) out.accent = st.accent;
  if (styleOk('wheel', st.wheel)) out.wheel = st.wheel;
  if (styleOk('material', st.material)) out.material = st.material;
  if (st.livery) {
    const it = STYLE_ITEMS.find((i) => (i.kind as string) === 'livery' && i.value === st.livery);
    if (it && owned(s, it, car)) out.livery = st.livery; else missing.push(it?.name ?? LIVERIES.find((l) => l.id === st.livery)?.name ?? 'Livery');
  }
  for (const [slot, v] of Object.entries(st.kit ?? {})) {
    const it = kitItemFor(slot as never, v as string);
    if (!it) continue;
    if (kitFitBlock(it, car) || (it.car && it.car !== car)) { missing.push(`${it.name} (not for this car)`); continue; }
    if (kitOwned(s, it)) out.kit = { ...(out.kit ?? {}), [it.slot]: it.value }; else missing.push(it.name);
  }
  let paint: string | undefined;
  if (snap.paint) {
    if (paintAllowed(s, car, snap.paint)) paint = snap.paint;
    else missing.push(paintChoices(s, car).find((c) => c.value?.toLowerCase() === snap.paint!.toLowerCase())?.name ?? 'That paint colour');
  }
  return { wearable: paint ? { paint, style: out } : { style: out }, missing };
}

/** Wear what this car can of an imported look (owned pieces only; nothing is bought). */
export function wearLook(s: GameState, car: CarId, snap: LookSnap): GameEvent[] {
  if (!s.owned.includes(car)) return [{ type: 'invalid', reason: 'Not available' }];
  wear(s, car, lookFit(s, car, snap).wearable);
  return [];
}
