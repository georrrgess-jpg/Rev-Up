// Rev Up — body kit catalogue (1.15 Sound & Style). Visual parts bolted onto a car in the Customize screen: rim
// finishes, brake callipers, spoilers and wings, front splitters, arches, side skirts, hoods, exhaust tips, window
// tint, underglow, decals and (supercars) a light signature. Bought once with cash, fitted per car, never change
// performance. Rims themselves are wheel sets in STYLE_ITEMS (kind 'wheel'). Drawn by src/render/carKit.ts.
import type { CarId } from './tables';
import { MASTERY } from './mastery'; // 1.17 Car Mastery: signature pieces

export type KitSlot = 'rimfin' | 'caliper' | 'spoiler' | 'front' | 'arches' | 'skirts' | 'hood' | 'exhaust' | 'tint' | 'underglow' | 'decal' | 'leds'
  // 1.18 Mastery Tiers: the Mastery badge (earned only) and the nitro flame
  | 'badge' | 'flame';
/** The kit fitted to one car: one value per slot (missing = the factory part). */
export type Kit = Partial<Record<KitSlot, string>>;

export const KIT_SLOTS: readonly { id: KitSlot; name: string; blurb: string }[] = [
  { id: 'spoiler', name: 'Spoiler', blurb: 'Lips, ducktails and full wings on the tail.' },
  { id: 'front', name: 'Splitter', blurb: 'A lip, a race splitter or canards on the nose.' },
  { id: 'arches', name: 'Arches', blurb: 'Bolt-on widebody flares over the wheels.' },
  { id: 'skirts', name: 'Side skirts', blurb: 'A lower sill between the wheels.' },
  { id: 'hood', name: 'Hood', blurb: 'Vents, a scoop, louvres or bare carbon.' },
  { id: 'exhaust', name: 'Exhaust', blurb: 'The tips under the rear bumper.' },
  { id: 'rimfin', name: 'Rim finish', blurb: 'The colour of the rims.' },
  { id: 'caliper', name: 'Callipers', blurb: 'Brake calliper colour, seen through the spokes.' },
  { id: 'tint', name: 'Window tint', blurb: 'Light smoke to mirrored glass.' },
  { id: 'underglow', name: 'Underglow', blurb: 'Light under the car, on the ground.' },
  { id: 'decal', name: 'Decals', blurb: 'Numbers, stickers and graphics on top of the livery.' },
  { id: 'leds', name: 'Light signature', blurb: 'Supercars: the colour of the LED blades along the body.' },
  { id: 'flame', name: 'Nitro flame', blurb: 'The colour of the nitro flame out of the exhaust.' },
  { id: 'badge', name: 'Mastery badge', blurb: 'A metal plaque on the rear quarter. Earned on the car’s mastery path; it upgrades with every tier.' },
];
/** 1.18: slots with no shop parts (only mastery rewards fill them). */
export const EARNED_ONLY_SLOTS: readonly KitSlot[] = ['badge'];

/** Cars with the supercar look: carbon sills, LED light blades, a deeper clearcoat and the spotlit platform. */
export const SUPER_LOOK_CARS: readonly CarId[] = ['super', 'proto', 'vireo', 'mako', 'sovereign', 'ardent', 'meridian', 'tempest',
  'spectre', 'raijin', 'corsair', 'zephyr', 'nocturne', 'vortex' /* 1.23 Supercar Six */, 'zenith', 'obsidian', 'aurora', 'tachyon', 'helion' /* 1.29 Apex */];
export const isSuperLook = (car: CarId | string) => (SUPER_LOOK_CARS as readonly string[]).includes(car);

export interface KitItem {
  id: string; // `kit:<slot>:<value>`
  slot: KitSlot;
  value: string;
  name: string;
  price: number;
  /** Opens with this many cars owned (like STYLE_ITEMS). */
  opens: number;
  blurb: string;
  /** Only these cars can fit it ('super': the supercars). */
  only?: 'super';
  /** A colour chip for the button. */
  swatch?: string;
  /** 1.17 Car Mastery: a signature piece that belongs to this car alone, earned on its mastery path (never sold). */
  car?: CarId;
  earned?: 'mastery';
}

const K = (slot: KitSlot, value: string, name: string, price: number, opens: number, blurb: string, extra: Partial<KitItem> = {}): KitItem =>
  ({ id: `kit:${slot}:${value}`, slot, value, name, price, opens, blurb, ...extra });

/** Prices sit on the cash steps ($10 to $1,000, $50 above); cheap enough to use early, a few premium pieces late. */
export const KIT_ITEMS: readonly KitItem[] = [
  // ---- spoilers and wings ('shaved' takes the factory spoiler off)
  K('spoiler', 'shaved', 'Shaved deck', 150, 1, 'Takes the factory spoiler off for a clean tail.'),
  K('spoiler', 'lip', 'Lip spoiler', 250, 1, 'A small body-colour lip on the tail.'),
  K('spoiler', 'ducktail', 'Ducktail', 450, 2, 'A tall upturned tail in body colour.'),
  K('spoiler', 'roof', 'Roof spoiler', 500, 2, 'A blade off the back of the roof.'),
  K('spoiler', 'gt', 'GT wing', 900, 3, 'A carbon wing on two pylons with end plates.'),
  K('spoiler', 'swan', 'Swan-neck wing', 1800, 5, 'A tall race wing hung from curved swan-neck stands.'),
  K('spoiler', 'active', 'Active aero wing', 3500, 7, 'A raised, lit active wing on hydraulic struts. Supercars only.', { only: 'super' }),
  // ---- front
  K('front', 'lip', 'Front lip', 250, 1, 'A slim black lip under the bumper.'),
  K('front', 'splitter', 'Race splitter', 700, 3, 'A deep carbon splitter that juts out ahead of the nose.'),
  K('front', 'canards', 'Splitter and canards', 1200, 4, 'A carbon splitter plus two dive planes on each corner.'),
  // ---- arches
  K('arches', 'widebody', 'Widebody flares', 1500, 3, 'Body-colour bolt-on flares with rivets: a wide, low stance.'),
  K('arches', 'boxed', 'Box flares', 900, 2, 'Square black overfenders, rally style.'),
  K('arches', 'vents', 'Arch vents', 600, 2, 'Louvred vents cut over and behind the front wheel.'),
  // ---- side skirts
  K('skirts', 'street', 'Street skirts', 350, 1, 'Body-colour skirts that drop the sill.'),
  K('skirts', 'carbon', 'Carbon skirts', 900, 3, 'Carbon blades with a winglet ahead of the rear wheel.'),
  K('skirts', 'lit', 'Lit skirts', 1600, 5, 'Black skirts with a glowing light strip.'),
  // ---- hood
  K('hood', 'vented', 'Vented hood', 600, 2, 'Two heat extractors in the hood.'),
  K('hood', 'scoop', 'Hood scoop', 700, 2, 'A raised scoop with a dark intake.'),
  K('hood', 'louvre', 'Louvred hood', 800, 3, 'Rows of louvres across the hood.'),
  K('hood', 'carbon', 'Carbon hood', 1400, 4, 'A bare carbon-weave hood.'),
  // ---- exhaust
  K('exhaust', 'twin', 'Twin tips', 300, 1, 'Two polished round tips.'),
  K('exhaust', 'quad', 'Quad tips', 600, 2, 'Four tips, two per side.'),
  K('exhaust', 'center', 'Centre exit', 900, 3, 'One big square tip in the middle of the diffuser.'),
  K('exhaust', 'burnt', 'Burnt titanium', 1200, 4, 'Two large tips heat-blued gold to violet.'),
  // ---- rim finish (any wheel set)
  K('rimfin', 'black', 'Gloss black', 250, 1, 'Black rims.', { swatch: '#17181b' }),
  K('rimfin', 'gunmetal', 'Gunmetal', 250, 1, 'Dark grey rims.', { swatch: '#4a5058' }),
  K('rimfin', 'white', 'White', 300, 2, 'White rims.', { swatch: '#eef0f0' }),
  K('rimfin', 'bronze', 'Bronze', 400, 2, 'Satin bronze rims.', { swatch: '#a8733f' }),
  K('rimfin', 'gold', 'Gold', 600, 3, 'Gold rims.', { swatch: '#d4a843' }),
  K('rimfin', 'red', 'Candy red', 600, 3, 'Red rims.', { swatch: '#c8231f' }),
  K('rimfin', 'neon', 'Neon lime', 800, 4, 'Lime green rims.', { swatch: '#a6f23a' }),
  K('rimfin', 'chrome', 'Chrome', 1200, 4, 'Mirror chrome rims.', { swatch: '#e8eef2' }),
  // ---- callipers
  K('caliper', 'red', 'Red', 150, 1, 'Red callipers.', { swatch: '#d8312a' }),
  K('caliper', 'yellow', 'Yellow', 150, 1, 'Yellow callipers.', { swatch: '#f2c21b' }),
  K('caliper', 'blue', 'Blue', 150, 1, 'Blue callipers.', { swatch: '#2f6fe0' }),
  K('caliper', 'green', 'Green', 200, 2, 'Green callipers.', { swatch: '#2fbf5a' }),
  K('caliper', 'orange', 'Orange', 200, 2, 'Orange callipers.', { swatch: '#f26a1b' }),
  K('caliper', 'black', 'Black', 200, 2, 'Black callipers.', { swatch: '#1c1d20' }),
  K('caliper', 'violet', 'Violet', 300, 3, 'Violet callipers.', { swatch: '#9b7bff' }),
  K('caliper', 'gold', 'Gold', 400, 3, 'Gold callipers.', { swatch: '#d4a843' }),
  K('caliper', 'cyan', 'Cyan', 400, 4, 'Cyan callipers.', { swatch: '#38d6e8' }),
  // ---- window tint
  K('tint', 'light', 'Light smoke', 150, 1, 'A light grey tint.', { swatch: '#5a6670' }),
  K('tint', 'dark', 'Dark smoke', 250, 1, 'A dark tint: the cabin goes shadowy.', { swatch: '#262c32' }),
  K('tint', 'limo', 'Limo black', 400, 2, 'Near-black glass.', { swatch: '#08090b' }),
  K('tint', 'blue', 'Blue mirror', 700, 3, 'A blue mirrored film.', { swatch: '#3a7fd0' }),
  K('tint', 'gold', 'Gold mirror', 900, 4, 'A gold mirrored film.', { swatch: '#d3a13c' }),
  // ---- underglow
  K('underglow', 'cyan', 'Cyan glow', 400, 2, 'Cyan light under the car.', { swatch: '#38e6ff' }),
  K('underglow', 'violet', 'Violet glow', 400, 2, 'Violet light under the car.', { swatch: '#a46bff' }),
  K('underglow', 'red', 'Red glow', 400, 2, 'Red light under the car.', { swatch: '#ff3434' }),
  K('underglow', 'green', 'Green glow', 400, 3, 'Green light under the car.', { swatch: '#3dff7a' }),
  K('underglow', 'pink', 'Pink glow', 500, 3, 'Hot pink light under the car.', { swatch: '#ff4fc0' }),
  K('underglow', 'amber', 'Amber glow', 500, 3, 'Warm amber light under the car.', { swatch: '#ffae2a' }),
  K('underglow', 'white', 'Ice white glow', 600, 4, 'Cold white light under the car.', { swatch: '#eaf6ff' }),
  // ---- decals
  K('decal', 'number', 'Door number', 200, 1, 'A big number box on the door.'),
  K('decal', 'stickers', 'Sticker pack', 300, 1, 'Sponsor-style stickers on the doors and quarters.'),
  K('decal', 'gills', 'Shark gills', 350, 2, 'Three tapered slashes behind the front wheel.'),
  K('decal', 'bolt', 'Lightning bolt', 500, 2, 'A lightning bolt down the flank.'),
  K('decal', 'tricolour', 'Tricolour sill', 500, 3, 'Three fine stripes along the sill.'),
  K('decal', 'offset', 'Offset stripe', 700, 3, 'One wide stripe over the hood, roof and deck, off centre.'),
  // ---- light signature (supercars)
  K('leds', 'ice', 'Ice white blades', 1500, 6, 'White LED blades. Supercars only.', { only: 'super', swatch: '#eaf6ff' }),
  K('leds', 'cyan', 'Cyan blades', 1500, 6, 'Cyan LED blades. Supercars only.', { only: 'super', swatch: '#38e6ff' }),
  K('leds', 'violet', 'Violet blades', 1800, 6, 'Violet LED blades. Supercars only.', { only: 'super', swatch: '#a46bff' }),
  K('leds', 'red', 'Red blades', 1800, 7, 'Red LED blades. Supercars only.', { only: 'super', swatch: '#ff3434' }),
  K('leds', 'gold', 'Gold blades', 2500, 7, 'Gold LED blades. Supercars only.', { only: 'super', swatch: '#ffc857' }),
  // ---- 1.18 nitro flame colour (the shape stays the car's own; a signature flame is earned on the mastery path)
  K('flame', 'ice', 'Ice flame', 500, 2, 'A blue-white nitro flame.', { swatch: '#9fd8ff' }),
  K('flame', 'violet', 'Violet flame', 700, 3, 'A violet-pink nitro flame.', { swatch: '#b26bff' }),
  K('flame', 'green', 'Toxic flame', 700, 3, 'A lime-green nitro flame.', { swatch: '#7dff4a' }),
  K('flame', 'inferno', 'Inferno flame', 900, 4, 'A deep red-orange nitro flame.', { swatch: '#ff4a1a' }),
];
/** 1.18: the flame colours by value (hot core, body, tail) for the renderer. */
export const FLAME_COLOURS: Record<string, [string, string, string]> = {
  ice: ['#ffffff', '#9fd8ff', '#3a7bff'], violet: ['#ffffff', '#b26bff', '#ff4fc0'],
  green: ['#f4ffe8', '#7dff4a', '#1fae5a'], inferno: ['#fff0d0', '#ff4a1a', '#8a0a0a'],
};

// ---- 1.17 Car Mastery: each car's signature underglow, callipers and LED blades, in the car's own colours
// (src/data/mastery.ts). Drawn by the colour slots like any kit part; only that car can wear them; never sold.
// 1.18 Mastery Tiers adds the tier rewards (src/data/masteryTiers.ts), all `m-<car>`: the badge (bronze), forged rims
// in the signature finish (gold), the livery and nitro flame (platinum) and light blades on any car (legend). Their
// art is per car in src/render/masteryKit.ts.
export const SIGNATURE_KIT: readonly KitItem[] = Object.entries(MASTERY).flatMap(([car, p]) => {
  const sig = p!.sig, extra = { car: car as CarId, earned: 'mastery' as const }, v = `m-${car}`;
  return [
    K('badge', v, `${sig.name} badge`, 0, 1, 'Mastery badge: a metal plaque in your highest tier. Bronze reward.', { ...extra, swatch: '#b4733f' }),
    K('underglow', v, `${sig.name} glow`, 0, 1, `Signature two-tone underglow. Earned on its mastery path.`, { ...extra, swatch: sig.glow }),
    K('caliper', v, `${sig.name} callipers`, 0, 1, `Signature callipers. Earned on its mastery path.`, { ...extra, swatch: sig.caliper }),
    K('rimfin', v, `${sig.name} forged`, 0, 1, 'Exclusive forged rims in the signature finish. Gold reward.', { ...extra, swatch: sig.rim ?? sig.caliper }),
    K('decal', v, `${sig.name} livery`, 0, 1, 'The car’s own signature livery. Platinum reward.', { ...extra, swatch: sig.glow }),
    K('flame', v, `${sig.name} flame`, 0, 1, 'The car’s own nitro flame. Platinum reward.', { ...extra, swatch: sig.glow }),
    K('leds', v, `${sig.name} blades`, 0, 1, `Signature light blades, on any car. Legend reward.`, { ...extra, swatch: sig.leds ?? sig.glow }),
  ];
});
const ALL_KIT: readonly KitItem[] = [...KIT_ITEMS, ...SIGNATURE_KIT];

export const kitItem = (id: string) => ALL_KIT.find((i) => i.id === id);
export const kitItemFor = (slot: KitSlot, value: string) => ALL_KIT.find((i) => i.slot === slot && i.value === value);
export const KIT_SLOT_IDS: readonly KitSlot[] = KIT_SLOTS.map((s) => s.id);

/** Why this car cannot wear the item (null = it fits). Keeps each car's identity: supercar-only aero and light
 *  signatures, no exhaust on the electric Tempest. */
export function kitFitBlock(item: KitItem, car: CarId): string | null {
  if (item.car && item.car !== car) return 'Signature piece: its own car only'; // 1.17 Car Mastery
  if (item.only === 'super' && !isSuperLook(car)) return 'Supercars only';
  if (item.slot === 'exhaust' && (car === 'tempest' || car === 'zephyr')) return 'Electric: no exhaust';
  return null;
}

/** Colours of the colour slots, by value (the renderer reads these). */
export const KIT_COLOURS: Record<string, string> = Object.fromEntries(ALL_KIT.filter((i) => i.swatch).map((i) => [`${i.slot}:${i.value}`, i.swatch!]));
export const kitColour = (slot: KitSlot, value: string | undefined) => (value ? KIT_COLOURS[`${slot}:${value}`] : undefined);
