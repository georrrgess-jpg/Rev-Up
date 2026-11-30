// 1.21 Signature parts: fifteen named premium parts (five Engines, five Tires, five Turbos) that sit beside the
// T1–T10 ladder. A signature part is an ordinary Part with `x` set: it still has a tier and a quality, still merges
// up the ladder, and keeps its identity when it does. Each one has its own maker, bespoke art and one clear trait.
// Shared contract between SIGSYS (rules, drops, balance, UI) and SIGART (drawing): keep the ids stable.
import type { Family } from './tables';

export const SIG_IDS = [
  'kiln6', 'vesper13', 'bastion8', 'halo6', 'aurora12',
  'graphite', 'mistral', 'talon', 'silica', 'nova',
  'hornet', 'typhoon', 'gemini', 'cyclone', 'lumina',
] as const;
export type SigId = typeof SIG_IDS[number];
export const isSigId = (v: unknown): v is SigId => typeof v === 'string' && (SIG_IDS as readonly string[]).includes(v);

export type StatKey = 'top' | 'accel' | 'grip';

export interface SigDef {
  id: SigId;
  f: Family;
  /** The part's name ("Vesper Rotary 13") and its maker ("Vesper Motorworks"). */
  name: string;
  maker: string;
  /** Short words for tiles and toasts ("Rotary 13"). */
  short: string;
  /** One line on what it does, in the game's voice. */
  trait: string;
  /** Drops only once you own a car whose cap reaches this tier (spreads the fifteen from early to late game). */
  entry: number;
  /** Maker colours for art and UI: [main, accent, glow]. */
  colors: [string, string, string];
  /** Art brief for SIGART: the silhouette and the details that make it unmistakable. */
  art: string;
  /**
   * Balance (SIGSYS tunes the numbers; keep the shape):
   *  - `mul`  multiplies the part's own contribution to its family's stat (TIER_STAT × quality × mul)
   *  - `side` percent changes to the car's final stats while fitted (+0.03 = +3 %), the trait's trade-off or bonus
   *  - `race` race-sim hooks that stack with Overbuilt's: launch (× launch grip), lowPull (× low-rpm pull), bog (× turbo bog)
   */
  mul: number;
  side?: Partial<Record<StatKey, number>>;
  race?: { launch?: number; lowPull?: number; bog?: number };
}

export const SIGS: Record<SigId, SigDef> = {
  // ---------- Engines ----------
  kiln6: {
    id: 'kiln6', f: 'engine', name: 'Kiln Flathead Six', maker: 'Kiln Works', short: 'Flathead 6', entry: 3,
    trait: 'Torque from idle: hard off the line, a little short at the top',
    colors: ['#8a2f1d', '#e2a24a', '#ff8a3d'],
    art: 'A long, low inline-six with a flat finned head in oxblood enamel, six brass spark leads in a row, a big brass Kiln oval badge, twin downdraft carbs with round brass air filters, a cast exhaust log',
    mul: 1.06, side: { top: -0.02 }, race: { lowPull: 1.06, launch: 1.02 },
  },
  vesper13: {
    id: 'vesper13', f: 'engine', name: 'Vesper Rotary 13', maker: 'Vesper Motorworks', short: 'Rotary 13', entry: 4,
    trait: 'Revs to the sky: strong top end, soft below the power band',
    colors: ['#1d3f8a', '#e8eef7', '#6fc3ff'],
    art: 'A compact twin-rotor rotary: two stacked rounded-triangle rotor housings in deep blue with a white "13" in a circle, a short ram-air trumpet, a slim exhaust, a visible triangular rotor through a window',
    mul: 1.12, side: { accel: 0.01 }, race: { lowPull: 0.95 },
  },
  bastion8: {
    id: 'bastion8', f: 'engine', name: 'Bastion Big-Block V8', maker: 'Bastion Iron', short: 'Big-Block V8', entry: 5,
    trait: 'Brute power, heavy nose: huge top speed, a touch less grip',
    colors: ['#121417', '#d4262c', '#ff4a3d'],
    art: 'A massive black V8 with a polished blower-style scoop on top, red crinkle valve covers with "BASTION" lettering, eight chrome stub stacks, a red ignition coil and braided red leads',
    mul: 1.15, side: { grip: -0.025 },
  },
  halo6: {
    id: 'halo6', f: 'engine', name: 'Halo Boxer Six', maker: 'Halo Engineering', short: 'Boxer 6', entry: 6,
    trait: 'Flat and low: balanced power that also steadies the car in bends',
    colors: ['#c9ccd1', '#1f8f7a', '#7ef0d4'],
    art: 'A wide flat-six seen from above-front: two horizontally opposed cylinder banks with fine silver fins, a central teal cooling fan shroud with a ring-shaped Halo emblem, twin teal intake runners',
    mul: 1.08, side: { grip: 0.025 },
  },
  aurora12: {
    id: 'aurora12', f: 'engine', name: 'Aurora Hybrid W12', maker: 'Aurora', short: 'Hybrid W12', entry: 8,
    trait: 'Electric fill under a W12: top speed and instant shove together',
    colors: ['#f3f1ea', '#c8a34a', '#9ae8ff'],
    art: 'A jewel-like W12 under a pearl-white carbon cover with gold W-shaped cam covers, a glowing cyan battery cell and orange high-voltage loops beside it, an Aurora sunburst badge',
    mul: 1.12, side: { accel: 0.03 }, race: { lowPull: 1.04 },
  },
  // ---------- Tires ----------
  graphite: {
    id: 'graphite', f: 'tires', name: 'Graphite Street Comp', maker: 'Graphite', short: 'Street Comp', entry: 3,
    trait: 'Sticky street compound: more grip and a cleaner launch',
    colors: ['#2a2d33', '#f2c230', '#ffd75a'],
    art: 'A tyre with a yellow-lettered sidewall ("GRAPHITE" in an arc) on a matt gunmetal 6-spoke wheel with a yellow pinstripe on the lip, a deep directional tread',
    mul: 1.08, race: { launch: 1.03 },
  },
  mistral: {
    id: 'mistral', f: 'tires', name: 'Mistral All-Weather', maker: 'Mistral', short: 'All-Weather', entry: 4,
    trait: 'Siped all-weather tread: grip that never falls away',
    colors: ['#dfe7ee', '#2f7fd0', '#8fd0ff'],
    art: 'A tall white-walled tyre with blue wave lettering and fine siping, on a white turbine-fan wheel with blue-edged vanes; a small blue raindrop emblem on the centre cap',
    mul: 1.12,
  },
  talon: {
    id: 'talon', f: 'tires', name: 'Talon Drag Radial', maker: 'Talon', short: 'Drag Radial', entry: 5,
    trait: 'Wrinkle-wall drag radial: savage launch, a little vague in bends',
    colors: ['#151515', '#ff6a1a', '#ffa34d'],
    art: 'A fat tyre with a soft, wrinkled sidewall and orange "TALON" lettering, a near-slick tread with two grooves, on a polished skinny-spoke drag wheel with an orange beadlock ring of bolts',
    mul: 1.04, side: { accel: 0.03 }, race: { launch: 1.08 },
  },
  silica: {
    id: 'silica', f: 'tires', name: 'Silica Track Slick', maker: 'Silica', short: 'Track Slick', entry: 6,
    trait: 'Track slick: the most grip in the game, a hair of drag',
    colors: ['#202326', '#e83a6b', '#ff7aa2'],
    art: 'A treadless shiny slick with a magenta sidewall stripe and white "SILICA" lettering, on a black centre-lock wheel with magenta nut and thin Y-spokes; a heat shimmer on the tread',
    mul: 1.17, side: { top: -0.015 },
  },
  nova: {
    id: 'nova', f: 'tires', name: 'Nova Aero Monoblock', maker: 'Nova', short: 'Aero Monoblock', entry: 8,
    trait: 'Carbon aero wheels: grip and a cleaner top end',
    colors: ['#0e1420', '#9a7bff', '#d6c8ff'],
    art: 'A low-profile tyre on a carbon-weave monoblock with an aero disc cover carved into five violet turbine blades, a star-shaped Nova centre cap, violet glowing edge on the rim lip',
    mul: 1.1, side: { top: 0.02 },
  },
  // ---------- Turbos ----------
  hornet: {
    id: 'hornet', f: 'turbo', name: 'Hornet Ball-Bearing', maker: 'Hornet', short: 'Ball-Bearing', entry: 3,
    trait: 'Spools instantly: no turbo lag, a smaller peak',
    colors: ['#f2c11a', '#151515', '#ffe066'],
    art: 'A small turbo in yellow-and-black hazard stripes, a short black inlet with a mesh guard, a visible ball-bearing ring on the centre section, a tiny hornet emblem',
    mul: 1.04, race: { bog: 0.4 },
  },
  typhoon: {
    id: 'typhoon', f: 'turbo', name: 'Typhoon Big-Single', maker: 'Typhoon', short: 'Big-Single', entry: 4,
    trait: 'One huge turbo: a massive surge once it spools, more lag first',
    colors: ['#3a4250', '#36c2f0', '#7fe2ff'],
    art: 'An oversized single turbo with a huge cyan-anodised compressor inlet, a swirling spiral housing in brushed gunmetal, a big blow-off valve, a thick cyan charge pipe',
    mul: 1.17, race: { bog: 1.35 },
  },
  gemini: {
    id: 'gemini', f: 'turbo', name: 'Gemini Twin-Scroll', maker: 'Gemini', short: 'Twin-Scroll', entry: 5,
    trait: 'Twin-scroll: smooth, strong boost with less lag',
    colors: ['#e5e7ea', '#2fbf71', '#7af0ab'],
    art: 'A polished turbo whose turbine housing is split into two visible scrolls (one green, one white) joined by a Y-pipe, a green compressor wheel, a "Gemini" twin-star badge',
    mul: 1.1, race: { bog: 0.7 },
  },
  cyclone: {
    id: 'cyclone', f: 'turbo', name: 'Cyclone Supercharger', maker: 'Cyclone', short: 'Supercharger', entry: 6,
    trait: 'Belt-driven: boost from the first metre, a little drag at the top',
    colors: ['#b8bec7', '#7a3cff', '#b48bff'],
    art: 'A twin-screw supercharger: a ribbed polished box with two visible helical rotors through a window, a purple belt over a pulley, a purple snout and inlet',
    mul: 1.1, side: { top: -0.015 }, race: { bog: 0, lowPull: 1.03 },
  },
  lumina: {
    id: 'lumina', f: 'turbo', name: 'Lumina E-Turbo', maker: 'Lumina', short: 'E-Turbo', entry: 8,
    trait: 'Electric-assist turbo: no lag and the strongest boost in the game',
    colors: ['#f5f7fb', '#00d1c1', '#7ffff2'],
    art: 'A sleek white turbo with an electric motor pod on its shaft (teal glowing coil rings), a teal lit compressor inlet, slim orange high-voltage cable, a Lumina ring-of-light badge',
    mul: 1.14, race: { bog: 0.25 },
  },
};

export const SIGS_BY_FAMILY = (f: Family) => SIG_IDS.filter((id) => SIGS[id].f === f).map((id) => SIGS[id]);
