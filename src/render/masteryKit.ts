// Rev Up — 1.18 Mastery Tiers: the tier rewards drawn on the car (src/data/masteryTiers.ts). Each car's own art:
//   bronze   the Mastery badge, a metal plaque on the rear quarter in the car's highest tier metal (kit 'badge')
//   silver   a two-tone signature underglow (kit 'underglow' m-<car>; the callipers are a plain colour slot)
//   gold     an exclusive forged rim design in the signature finish (kit 'rimfin' m-<car>; ten designs)
//   platinum a signature livery graphic (kit 'decal' m-<car>) and a signature nitro flame (kit 'flame' m-<car>)
//   legend   the Legend paint material (pearl colour-shift), light blades on any car (kit 'leds' m-<car>)
// Everything here is drawn inside the car renderer's layers (src/render/car.ts, src/render/carKit.ts), so race sprites
// cache it with the body: the per-frame race cost stays the wheels (one rim design) and the flame, as before.
// Original procedural art, no images.
import { MASTERY } from '../data/mastery';
import { TIER_METAL, TIERS, type Tier } from '../data/masteryTiers';
import type { P } from './car';
import type { KitAnchors, KitCtx } from './carKit';

// ---------------------------------------------------------------- colour helpers (hex in, css out)

export function rgbOf(hex: string): [number, number, number] {
  const m = /^#?([a-f\d]{6})$/i.exec(hex);
  if (!m) return [128, 128, 128];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export function mixc(a: string, b: string, t: number, alpha = 1): string {
  const A = rgbOf(a), B = rgbOf(b);
  const c = A.map((v, i) => Math.round(v + (B[i] - v) * t));
  return `rgba(${c[0]},${c[1]},${c[2]},${alpha})`;
}
const hex2 = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
/** Lighten (t > 0) or darken (t < 0) a hex colour, as hex. */
export function shade(c: string, t: number): string {
  const [r, g, b] = rgbOf(c), to = t >= 0 ? 255 : 0, k = Math.abs(t);
  return `#${hex2(r + (to - r) * k)}${hex2(g + (to - g) * k)}${hex2(b + (to - b) * k)}`;
}
const lum = (c: string) => { const [r, g, b] = rgbOf(c); return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; };

// ---------------------------------------------------------------- each car's signature art

export type RimDesign = 'splitY' | 'turbine' | 'hexmesh' | 'aeroblade' | 'crossspoke' | 'starburst' | 'monoblock' | 'rallydish' | 'crown' | 'ribbon';
export type LiveryDesign = 'tape' | 'sun' | 'pinline' | 'hockey' | 'wave' | 'shards' | 'surge' | 'chevrons' | 'roundel' | 'feather'
  | 'blade' | 'teeth' | 'horizon' | 'crest' | 'circuit' | 'slash' | 'firefly' | 'smoke' | 'needle'
  /** 1.23 Supercar Six */ | 'grid' | 'bolt' | 'hexes' | 'aurora' | 'gilt' | 'apex';
export type FlameShape = 'pop' | 'lance' | 'fork' | 'twin' | 'ribbon' | 'plasma';

export interface SigArt {
  /** Gold: the forged rim design, its metal and its accent (inlays, pinstripe, centre lock). */
  rim: RimDesign; rimBase: string; rimAccent: string;
  /** Platinum: the livery design and its two colours. */
  livery: LiveryDesign; liv: [string, string];
  /** Platinum: the nitro flame shape and its colours (hot core, body, tail). */
  flame: FlameShape; fc: [string, string, string];
  /** Silver: the underglow's second tone. */
  glow2: string;
}

export const RIM_DESIGNS: readonly RimDesign[] = ['splitY', 'turbine', 'hexmesh', 'aeroblade', 'crossspoke', 'starburst', 'monoblock', 'rallydish', 'crown', 'ribbon'];

const A = (rim: RimDesign, rimBase: string, rimAccent: string, livery: LiveryDesign, liv: [string, string], flame: FlameShape, fc: [string, string, string], glow2: string): SigArt =>
  ({ rim, rimBase, rimAccent, livery, liv, flame, fc, glow2 });

/** Every car with a mastery path has its own (tests check the set). Colours follow its signature (src/data/mastery.ts). */
export const SIG_ART: Record<string, SigArt> = {
  junker: A('rallydish', '#d8cfae', '#ffa62b', 'tape', ['#ffa62b', '#2b2a24'], 'pop', ['#fff4d8', '#ffa62b', '#c0461a'], '#ffdf8a'),
  beater: A('crossspoke', '#2a2a2e', '#f2c21b', 'sun', ['#f2c21b', '#ff6a3d'], 'lance', ['#fff6d8', '#ffb43a', '#ff5a2a'], '#f2c21b'),
  hothatch: A('splitY', '#1b1c20', '#ff2d55', 'pinline', ['#ff2d55', '#16171b'], 'fork', ['#ffffff', '#ff5a7a', '#c8102e'], '#ffffff'),
  muscle: A('monoblock', '#c9ced4', '#f2c21b', 'hockey', ['#ff9a1f', '#f2c21b'], 'twin', ['#fff0d0', '#ff9a1f', '#d8401a'], '#3a7bff'),
  tourer: A('starburst', '#c49a5a', '#7fd6ff', 'wave', ['#7fd6ff', '#c49a5a'], 'ribbon', ['#f4fbff', '#7fd6ff', '#c49a5a'], '#ffe1b0'),
  tuner: A('hexmesh', '#16181c', '#2fffd0', 'shards', ['#16181c', '#2fffd0'], 'lance', ['#eafffa', '#2fffd0', '#00b3ff'], '#00b3ff'),
  super: A('turbine', '#1a1530', '#ffcf6e', 'surge', ['#b26bff', '#ff5ac8'], 'plasma', ['#ffffff', '#c48bff', '#ff4fc0'], '#ff5ac8'),
  rally: A('rallydish', '#f4f4f0', '#ffcf3a', 'chevrons', ['#16171a', '#ffcf3a'], 'pop', ['#fff8dc', '#ffcf3a', '#ff6a1a'], '#ff7a1f'),
  gt: A('aeroblade', '#202a26', '#ffd24a', 'roundel', ['#7dffb5', '#ffd24a'], 'lance', ['#f4fff8', '#7dffb5', '#ffd24a'], '#ffd24a'),
  ardent: A('aeroblade', '#e9f2f5', '#ff4fa0', 'feather', ['#5ef2ff', '#ff4fa0'], 'ribbon', ['#ffffff', '#5ef2ff', '#ff4fa0'], '#ff4fa0'),
  proto: A('splitY', '#0e0f12', '#ff2a2a', 'blade', ['#ff2a2a', '#f4f4f4'], 'lance', ['#ffffff', '#ff4a3a', '#a0101a'], '#ff8a5a'),
  vireo: A('starburst', '#16181b', '#d6ff3a', 'shards', ['#16181b', '#d6ff3a'], 'fork', ['#fbffe8', '#d6ff3a', '#3a8bff'], '#3a8bff'),
  mako: A('monoblock', '#2b3036', '#ff5a1f', 'teeth', ['#ff5a1f', '#16181b'], 'twin', ['#fff2dc', '#ff7a2a', '#c8300a'], '#ffb02a'),
  meridian: A('turbine', '#2b2b2b', '#ffd08a', 'horizon', ['#ffd08a', '#a8401a'], 'ribbon', ['#fffaf0', '#ffd08a', '#ff7a3a'], '#ff7a3a'),
  sovereign: A('crown', '#1a0b10', '#ffcf6e', 'crest', ['#ffcf6e', '#2a0812'], 'plasma', ['#fffdf0', '#ffe08a', '#c8902a'], '#ff6aa0'),
  tempest: A('hexmesh', '#dfe7ee', '#4fd8ff', 'circuit', ['#4fd8ff', '#1a2a3a'], 'lance', ['#ffffff', '#9ff0ff', '#4f7bff'], '#9b7bff'),
  kestrelr: A('crossspoke', '#1d1d1d', '#ff5a00', 'slash', ['#1d1d1d', '#ffffff'], 'fork', ['#fff4e0', '#ff7a1a', '#c83000'], '#ffb000'),
  wisp: A('ribbon', '#3d3d3d', '#9dff5a', 'firefly', ['#9dff5a', '#2a2a2a'], 'ribbon', ['#f8fff0', '#9dff5a', '#ffe14d'], '#ffe14d'),
  monsoon: A('turbine', '#1c2a33', '#ff8a1f', 'wave', ['#38e6ff', '#ff8a1f'], 'twin', ['#f0fdff', '#38e6ff', '#ff8a1f'], '#ff8a1f'),
  scamp: A('rallydish', '#ffd23f', '#1b1b1b', 'roundel', ['#ffd23f', '#16171a'], 'pop', ['#fffbe0', '#ffd23f', '#ff7a1f'], '#ffffff'),
  vandal: A('monoblock', '#141414', '#ff4a1a', 'smoke', ['#9a9aa2', '#ff4a1a'], 'twin', ['#fff0d8', '#ff6a1a', '#8a1a0a'], '#ffb02a'),
  stiletto: A('ribbon', '#2a2540', '#7c5cff', 'needle', ['#7c5cff', '#16151c'], 'lance', ['#ffffff', '#a88cff', '#5a2cff'], '#e0d4ff'),
  // 1.23 Supercar Six
  spectre: A('starburst', '#d9dde0', '#c8201e', 'grid', ['#f2efe6', '#16171a'], 'pop', ['#fff4d8', '#ffb03a', '#4a7bff'], '#ff3a2a'),
  raijin: A('splitY', '#e9ecef', '#e0262f', 'bolt', ['#e0262f', '#16171b'], 'fork', ['#ffffff', '#ff4a5a', '#4a6bff'], '#4a8bff'),
  corsair: A('hexmesh', '#16181b', '#9be22a', 'hexes', ['#16181b', '#9be22a'], 'twin', ['#f8ffe8', '#b6ff3a', '#ff7a1a'], '#d6ff3a'),
  zephyr: A('aeroblade', '#eef4f8', '#2fd8f0', 'aurora', ['#2fd8f0', '#9b7bff'], 'ribbon', ['#ffffff', '#8ff4ff', '#7b8bff'], '#9b7bff'),
  nocturne: A('crown', '#121318', '#d4ad55', 'gilt', ['#d4ad55', '#3a2a10'], 'plasma', ['#fffaf0', '#ffd98a', '#c88a2a'], '#ffcf6e'),
  vortex: A('turbine', '#2a2d33', '#ff6a12', 'apex', ['#ff6a12', '#16171b'], 'lance', ['#ffffff', '#ffb05a', '#ff4a12'], '#ffa040'),
  // 1.29 Apex
  zenith: A('aeroblade', '#dfe3e7', '#2349ff', 'horizon', ['#2349ff', '#f4f6f8'], 'lance', ['#ffffff', '#8ab0ff', '#2349ff'], '#8ab0ff'),
  obsidian: A('splitY', '#17181c', '#ff4d2e', 'shards', ['#5b6068', '#ff4d2e'], 'plasma', ['#fff2e0', '#ff6a3a', '#9a3aff'], '#9a3aff'),
  aurora: A('ribbon', '#eef0ec', '#3fe0b0', 'aurora', ['#3fe0b0', '#a070ff'], 'ribbon', ['#ffffff', '#7affd8', '#a070ff'], '#a070ff'),
  tachyon: A('hexmesh', '#202226', '#ffd21a', 'circuit', ['#ffd21a', '#16171a'], 'fork', ['#fffbe0', '#ffd21a', '#4a8bff'], '#4a8bff'),
  helion: A('starburst', '#d9dee3', '#e9e4d6', 'pinline', ['#e9e4d6', '#24385a'], 'twin', ['#fff6e0', '#ffc878', '#e05a2a'], '#ffc878'),
};

export const sigArt = (car: string): SigArt | undefined => SIG_ART[car];
const sigOf = (car: string) => MASTERY[car as keyof typeof MASTERY]?.sig;
const dist = (a: string, b: string) => { const A = rgbOf(a), B = rgbOf(b); return Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]); };
const rimCache = new Map<string, SigArt>();
/** The rim art in the car's signature finish (src/data/mastery.ts sig.rim when set), with an accent that stands out. */
export function sigRimArt(car: string): SigArt | undefined {
  const a = SIG_ART[car];
  if (!a) return undefined;
  let v = rimCache.get(car);
  if (!v) {
    const sig = sigOf(car);
    const base = sig?.rim && /^#[a-f\d]{6}$/i.test(sig.rim) ? sig.rim : a.rimBase;
    const cands = [a.rimAccent, sig?.glow, sig?.caliper, lum(base) > 0.5 ? '#16171b' : '#ffd36e'].filter((c): c is string => !!c);
    const acc = cands.find((c) => dist(c, base) > 120) ?? cands[cands.length - 1];
    v = { ...a, rimBase: base, rimAccent: acc };
    rimCache.set(car, v);
  }
  return v;
}
/** Is this kit value a mastery signature piece (`m-<car>`)? */
export const isSig = (v: string | undefined): v is string => !!v && v.startsWith('m-');

// ---------------------------------------------------------------- bronze: the Mastery badge

/** Rank of a tier 0..4 (bronze..legend). */
export const tierRank = (t: Tier | undefined) => Math.max(0, TIERS.indexOf(t ?? 'bronze'));

/** Where the badge sits: the rear quarter just ahead of the rear wheel arch, mid-flank. */
export function badgeAnchor(d: { rx: number; r: number; belt: number; sill: number }, rr: number, nudge?: { dx?: number; dy?: number; s?: number }) {
  const s = Math.min(0.32, (d.belt - d.sill) * 0.52) * (nudge?.s ?? 1);
  return { x: d.rx + rr + 0.07 + s * 0.41 + (nudge?.dx ?? 0), y: (d.belt + d.sill) / 2 + 0.03 + (nudge?.dy ?? 0), s };
}

/** A shield outline of height s centred at (x, y) (y is up). */
function shieldPath(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  const w = s * 0.82, top = y + s / 2, bot = y - s / 2;
  ctx.beginPath();
  ctx.moveTo(x - w / 2, top - s * 0.06);
  ctx.quadraticCurveTo(x, top + s * 0.06, x + w / 2, top - s * 0.06);
  ctx.lineTo(x + w / 2, y - s * 0.05);
  ctx.quadraticCurveTo(x + w * 0.46, bot + s * 0.18, x, bot);
  ctx.quadraticCurveTo(x - w * 0.46, bot + s * 0.18, x - w / 2, y - s * 0.05);
  ctx.closePath();
}

/** The tier glyph engraved in a badge or medal: chevrons for bronze..gold, a star for platinum, a crown for legend.
 *  Drawn at (x, y) with size s; `up` = +1 when y points up (car metres), -1 for screen pixels. */
export function tierGlyph(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, tier: Tier, fill: string, up = 1) {
  const r = tierRank(tier);
  ctx.fillStyle = fill;
  const Y = (v: number) => y + v * s * up;
  if (r <= 2) {
    const n = r + 1, gap = s * 0.2, h = s * 0.14;
    const y0 = (n - 1) * gap / 2;
    for (let i = 0; i < n; i++) {
      const cy = y0 / s - (i * gap) / s;
      ctx.beginPath();
      ctx.moveTo(x - s * 0.34, Y(cy)); ctx.lineTo(x, Y(cy + 0.2)); ctx.lineTo(x + s * 0.34, Y(cy));
      ctx.lineTo(x + s * 0.34, Y(cy - h / s)); ctx.lineTo(x, Y(cy + 0.2 - h / s)); ctx.lineTo(x - s * 0.34, Y(cy - h / s));
      ctx.closePath(); ctx.fill();
    }
  } else if (r === 3) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? s * 0.17 : s * 0.4;
      ctx.lineTo(x + Math.cos(a) * rr, Y(-Math.sin(a) * rr / s));
    }
    ctx.closePath(); ctx.fill();
  } else {
    // a crown: a band and five points
    ctx.beginPath();
    ctx.moveTo(x - s * 0.38, Y(-0.22)); ctx.lineTo(x + s * 0.38, Y(-0.22)); ctx.lineTo(x + s * 0.4, Y(0.2));
    ctx.lineTo(x + s * 0.2, Y(0.02)); ctx.lineTo(x + s * 0.1, Y(0.3)); ctx.lineTo(x, Y(0.06)); ctx.lineTo(x - s * 0.1, Y(0.3));
    ctx.lineTo(x - s * 0.2, Y(0.02)); ctx.lineTo(x - s * 0.4, Y(0.2)); ctx.closePath(); ctx.fill();
  }
}

/** The bronze reward: a metal shield plaque with an enamel field and the tier glyph. */
export function drawBadge(k: KitCtx, A: KitAnchors) {
  if (!isSig(k.kit.badge)) return;
  const { ctx } = k;
  const tier = k.tier ?? 'bronze';
  const [base, light, dark] = TIER_METAL[tier];
  const { x, y, s } = A.badge;
  const legend = tier === 'legend';
  // shadow, then the metal body (a bevel: light top-left, dark bottom-right)
  ctx.save();
  ctx.translate(0.012, -0.012); shieldPath(ctx, x, y, s * 1.04); ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fill();
  ctx.restore();
  const metal = ctx.createLinearGradient(x - s * 0.4, y + s * 0.5, x + s * 0.4, y - s * 0.5);
  metal.addColorStop(0, light); metal.addColorStop(0.45, base); metal.addColorStop(0.7, dark); metal.addColorStop(1, base);
  shieldPath(ctx, x, y, s); ctx.fillStyle = metal; ctx.fill();
  // the enamel field: the car's own dark paint deepened, with a soft lit dome
  const sig = sigOf(k.id);
  const enamel = legend ? '#1a0d3a' : shade(sig?.paint ?? k.paint, lum(sig?.paint ?? k.paint) > 0.5 ? -0.75 : -0.55);
  const fld = ctx.createRadialGradient(x - s * 0.12, y + s * 0.15, s * 0.05, x, y, s * 0.55);
  fld.addColorStop(0, shade(enamel, 0.22)); fld.addColorStop(1, enamel);
  shieldPath(ctx, x, y, s * 0.74); ctx.fillStyle = fld; ctx.fill();
  if (legend) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const halo = ctx.createRadialGradient(x, y, 0, x, y, s * 0.9);
    halo.addColorStop(0, 'rgba(255,211,110,0.35)'); halo.addColorStop(1, 'rgba(139,92,255,0)');
    ctx.fillStyle = halo; ctx.fillRect(x - s, y - s, s * 2, s * 2);
    ctx.restore();
  }
  tierGlyph(ctx, x, y - s * 0.02, s * 0.62, tier, k.fine ? light : base, 1);
  if (legend) { ctx.fillStyle = sig?.glow ?? '#ffd36e'; ctx.beginPath(); ctx.arc(x, y - s * 0.24, s * 0.06, 0, Math.PI * 2); ctx.fill(); }
  // a crisp rim highlight along the top edge
  ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = Math.max(0.008, s * 0.035);
  ctx.beginPath(); ctx.moveTo(x - s * 0.36, y + s * 0.42); ctx.quadraticCurveTo(x, y + s * 0.53, x + s * 0.36, y + s * 0.42); ctx.stroke();
  if (k.fine) {
    ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 0.006;
    shieldPath(ctx, x, y, s * 0.74); ctx.stroke();
  }
}

// ---------------------------------------------------------------- silver: the two-tone underglow

/** A signature underglow: the car's glow at the core, its second tone out to the edges, and a twin tube. */
export function drawSigUnder(k: KitCtx, col: string) {
  const art = sigArt(k.id);
  const c2 = art?.glow2 ?? col;
  const { ctx, d, g } = k;
  const cx = d.L / 2 + g.D.x / 2, cy = g.D.y / 2;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const ug = ctx.createRadialGradient(cx, cy, 0.05, cx, cy, d.L * 0.66);
  ug.addColorStop(0, mixc(col, '#ffffff', 0.35, 0.95)); ug.addColorStop(0.3, mixc(col, col, 0, 0.7));
  ug.addColorStop(0.62, mixc(c2, c2, 0, 0.45)); ug.addColorStop(1, mixc(c2, c2, 0, 0));
  ctx.fillStyle = ug;
  ctx.beginPath(); ctx.ellipse(cx, cy, d.L * 0.66, 0.38, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = mixc(col, '#ffffff', 0.6, 0.95);
  ctx.fillRect(d.rx, d.sill * 0.45, d.fx - d.rx, 0.025);
  ctx.fillStyle = mixc(c2, '#ffffff', 0.4, 0.8);
  ctx.fillRect(d.rx + 0.1, d.sill * 0.45 - 0.035, d.fx - d.rx - 0.2, 0.014);
  ctx.restore();
}

// ---------------------------------------------------------------- gold: the forged rims

/**
 * One signature rim in the wheel's own frame (already rotated; R = rim radius, y up). `detail` adds machined
 * chamfers. Every design ends in the same centre lock in the accent colour.
 */
export function drawSigRim(ctx: CanvasRenderingContext2D, R: number, art: SigArt, detail: boolean) {
  const base = art.rimBase, acc = art.rimAccent;
  const hi = shade(base, lum(base) > 0.6 ? 0.5 : 0.38), lo = shade(base, -0.45);
  const dark = lum(base) > 0.55 ? 'rgba(10,12,16,0.85)' : 'rgba(4,5,7,0.9)';
  // a polished stepped lip
  const lip = ctx.createLinearGradient(-R, R, R, -R);
  lip.addColorStop(0, '#ffffff'); lip.addColorStop(0.45, shade(base, 0.2)); lip.addColorStop(0.55, lo); lip.addColorStop(1, '#f2f4f6');
  ctx.strokeStyle = lip; ctx.lineWidth = R * 0.1;
  ctx.beginPath(); ctx.arc(0, 0, R * 0.93, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = acc; ctx.lineWidth = R * 0.028;
  ctx.beginPath(); ctx.arc(0, 0, R * 0.865, 0, Math.PI * 2); ctx.stroke();
  const spokes = (n: number, fn: (i: number) => void) => { for (let i = 0; i < n; i++) { ctx.save(); ctx.rotate((i * Math.PI * 2) / n); fn(i); ctx.restore(); } };
  const poly = (pts: number[][], fill: string) => { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x * R, y * R) : ctx.moveTo(x * R, y * R))); ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); };
  switch (art.rim) {
    case 'splitY':
      // five forked spokes in two layers: a dark rear blade, a lit front blade and an accent pinstripe down the fork
      spokes(5, () => {
        poly([[0.16, -0.09], [0.52, -0.08], [0.86, -0.24], [0.86, -0.1], [0.6, 0], [0.86, 0.1], [0.86, 0.24], [0.52, 0.08], [0.16, 0.09]], lo);
        poly([[0.18, -0.05], [0.5, -0.045], [0.84, -0.19], [0.84, -0.13], [0.54, -0.01], [0.54, 0.01], [0.84, 0.13], [0.84, 0.19], [0.5, 0.045], [0.18, 0.05]], hi);
        ctx.strokeStyle = acc; ctx.lineWidth = R * 0.022;
        ctx.beginPath(); ctx.moveTo(R * 0.2, 0); ctx.lineTo(R * 0.54, 0); ctx.lineTo(R * 0.82, -R * 0.16); ctx.moveTo(R * 0.54, 0); ctx.lineTo(R * 0.82, R * 0.16); ctx.stroke();
      });
      break;
    case 'turbine':
      // twelve curved turbine blades round a big gold centre lock
      spokes(12, (i) => {
        ctx.beginPath();
        ctx.moveTo(R * 0.26, -R * 0.05); ctx.quadraticCurveTo(R * 0.6, -R * 0.22, R * 0.86, -R * 0.06);
        ctx.lineTo(R * 0.86, R * 0.06); ctx.quadraticCurveTo(R * 0.6, -R * 0.08, R * 0.26, R * 0.05); ctx.closePath();
        ctx.fillStyle = i % 2 ? hi : base; ctx.fill();
      });
      ctx.strokeStyle = lo; ctx.lineWidth = R * 0.05; ctx.beginPath(); ctx.arc(0, 0, R * 0.3, 0, Math.PI * 2); ctx.stroke();
      break;
    case 'hexmesh': {
      // a hexagonal honeycomb between the hub and the lip
      ctx.save();
      ctx.beginPath(); ctx.arc(0, 0, R * 0.86, 0, Math.PI * 2); ctx.arc(0, 0, R * 0.26, 0, Math.PI * 2, true); ctx.clip('evenodd');
      ctx.fillStyle = dark; ctx.fillRect(-R, -R, R * 2, R * 2);
      const c = R * 0.2;
      ctx.strokeStyle = base; ctx.lineWidth = R * 0.075; ctx.lineJoin = 'round';
      ctx.beginPath();
      for (let q = -4; q <= 4; q++) for (let rr = -4; rr <= 4; rr++) {
        const hx = c * 1.5 * q, hy = c * Math.sqrt(3) * (rr + q / 2);
        if (hx * hx + hy * hy > R * R * 1.1) continue;
        for (let j = 0; j <= 6; j++) { const a = (j * Math.PI) / 3; const px = hx + Math.cos(a) * c, py = hy + Math.sin(a) * c; if (j) ctx.lineTo(px, py); else ctx.moveTo(px, py); }
      }
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = R * 0.02; ctx.stroke();
      ctx.restore();
      ctx.strokeStyle = base; ctx.lineWidth = R * 0.07; ctx.beginPath(); ctx.arc(0, 0, R * 0.28, 0, Math.PI * 2); ctx.stroke();
      break;
    }
    case 'aeroblade':
      // six broad curved aero blades, each with an accent inlay along its length
      spokes(6, () => {
        ctx.beginPath();
        ctx.moveTo(R * 0.22, -R * 0.1); ctx.bezierCurveTo(R * 0.5, -R * 0.3, R * 0.7, -R * 0.32, R * 0.87, -R * 0.24);
        ctx.lineTo(R * 0.87, R * 0.05); ctx.bezierCurveTo(R * 0.66, -R * 0.06, R * 0.48, -R * 0.02, R * 0.22, R * 0.1); ctx.closePath();
        ctx.fillStyle = base; ctx.fill();
        ctx.strokeStyle = acc; ctx.lineWidth = R * 0.03;
        ctx.beginPath(); ctx.moveTo(R * 0.3, -R * 0.02); ctx.bezierCurveTo(R * 0.5, -R * 0.14, R * 0.68, -R * 0.16, R * 0.84, -R * 0.1); ctx.stroke();
      });
      break;
    case 'crossspoke':
      // six pairs of twin spokes that cross on the way out, an accent bolt at each crossing
      ctx.lineCap = 'round';
      spokes(6, (i) => {
        ctx.strokeStyle = i % 2 ? hi : base; ctx.lineWidth = R * 0.085;
        ctx.beginPath(); ctx.moveTo(R * 0.24, -R * 0.12); ctx.lineTo(R * 0.86, R * 0.16); ctx.moveTo(R * 0.24, R * 0.12); ctx.lineTo(R * 0.86, -R * 0.16); ctx.stroke();
        ctx.fillStyle = acc; ctx.beginPath(); ctx.arc(R * 0.5, 0, R * 0.045, 0, Math.PI * 2); ctx.fill();
      });
      break;
    case 'starburst':
      // ten thin tapered spokes through an accent ring
      spokes(10, (i) => poly([[0.22, -0.035], [0.87, -0.075], [0.87, 0.02], [0.22, 0.035]], i % 2 ? base : hi));
      ctx.strokeStyle = acc; ctx.lineWidth = R * 0.05; ctx.beginPath(); ctx.arc(0, 0, R * 0.56, 0, Math.PI * 2); ctx.stroke();
      break;
    case 'monoblock':
      // a deep concave monoblock: a full face with five pocketed windows edged in the accent
      ctx.fillStyle = base; ctx.beginPath(); ctx.arc(0, 0, R * 0.87, 0, Math.PI * 2); ctx.fill();
      spokes(5, () => {
        ctx.beginPath();
        ctx.moveTo(R * 0.36, -R * 0.12); ctx.lineTo(R * 0.8, -R * 0.36); ctx.quadraticCurveTo(R * 0.9, 0, R * 0.8, R * 0.36); ctx.lineTo(R * 0.36, R * 0.12); ctx.quadraticCurveTo(R * 0.32, 0, R * 0.36, -R * 0.12); ctx.closePath();
        ctx.fillStyle = dark; ctx.fill();
        ctx.strokeStyle = acc; ctx.lineWidth = R * 0.025; ctx.stroke();
      });
      if (detail) { const sh = ctx.createRadialGradient(-R * 0.3, R * 0.3, R * 0.05, 0, 0, R * 0.9); sh.addColorStop(0, 'rgba(255,255,255,0.3)'); sh.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = sh; ctx.beginPath(); ctx.arc(0, 0, R * 0.87, 0, Math.PI * 2); ctx.fill(); }
      break;
    case 'rallydish':
      // a forged rally dish: a solid face cut by eight round ports, an accent ring between them
      ctx.fillStyle = base; ctx.beginPath(); ctx.arc(0, 0, R * 0.87, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = dark;
      for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; ctx.beginPath(); ctx.arc(Math.cos(a) * R * 0.6, Math.sin(a) * R * 0.6, R * 0.14, 0, Math.PI * 2); ctx.fill(); }
      ctx.strokeStyle = acc; ctx.lineWidth = R * 0.045; ctx.beginPath(); ctx.arc(0, 0, R * 0.38, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = R * 0.03; ctx.beginPath(); ctx.arc(0, 0, R * 0.8, 0, Math.PI * 2); ctx.stroke();
      break;
    case 'crown':
      // seven spokes that flare into crown points at the lip, the points gilded
      spokes(7, () => {
        poly([[0.22, -0.05], [0.7, -0.07], [0.86, -0.2], [0.8, 0], [0.86, 0.2], [0.7, 0.07], [0.22, 0.05]], base);
        poly([[0.72, -0.07], [0.86, -0.2], [0.8, 0], [0.86, 0.2], [0.72, 0.07], [0.76, 0]], acc);
      });
      break;
    case 'ribbon':
      // eight twisted ribbon spokes, each lit along one edge in the accent
      ctx.lineCap = 'round';
      spokes(8, () => {
        ctx.strokeStyle = base; ctx.lineWidth = R * 0.1;
        ctx.beginPath(); ctx.moveTo(R * 0.24, 0); ctx.bezierCurveTo(R * 0.45, -R * 0.2, R * 0.62, R * 0.18, R * 0.85, R * 0.02); ctx.stroke();
        ctx.strokeStyle = acc; ctx.lineWidth = R * 0.03;
        ctx.beginPath(); ctx.moveTo(R * 0.26, -R * 0.03); ctx.bezierCurveTo(R * 0.45, -R * 0.23, R * 0.62, R * 0.14, R * 0.84, -R * 0.02); ctx.stroke();
      });
      break;
  }
  // the centre lock: a dark hub, an accent hex nut, a bright cap
  ctx.fillStyle = lo; ctx.beginPath(); ctx.arc(0, 0, R * 0.24, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = acc; ctx.beginPath();
  for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3 + 0.3; ctx.lineTo(Math.cos(a) * R * 0.16, Math.sin(a) * R * 0.16); }
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = shade(acc, 0.6); ctx.beginPath(); ctx.arc(-R * 0.02, R * 0.02, R * 0.07, 0, Math.PI * 2); ctx.fill();
  if (detail) {
    // machined chamfers catch the key light on the upper spokes
    ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = R * 0.018;
    ctx.beginPath(); ctx.arc(0, 0, R * 0.8, Math.PI * 0.2, Math.PI * 0.8); ctx.stroke();
  }
}

const rimSprites = new Map<string, HTMLCanvasElement>();
/**
 * The rim face at race size as a cached bitmap (one per design and pixel size), blitted under the wheel's rotation:
 * the spokes still turn, but a frame costs one drawImage instead of the whole design. `px` = device px per unit.
 * Returns false where no canvas is available (the caller draws the design directly).
 */
export function blitSigRim(ctx: CanvasRenderingContext2D, R: number, art: SigArt, px: number): boolean {
  if (typeof document === 'undefined') return false;
  const size = Math.max(4, Math.ceil(R * px * 2) + 2);
  const key = `${art.rim}|${art.rimBase}|${art.rimAccent}|${size}`;
  let cv = rimSprites.get(key);
  if (!cv) {
    if (rimSprites.size > 48) rimSprites.delete(rimSprites.keys().next().value!);
    cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const c = cv.getContext('2d');
    if (!c) return false;
    // drawn y-down here; the caller's frame is y-up, which turns it the right way round
    c.translate(size / 2, size / 2); c.scale((size - 2) / 2, (size - 2) / 2);
    drawSigRim(c, 1, art, false);
    rimSprites.set(key, cv);
  }
  ctx.drawImage(cv, -R * size / (size - 2), -R * size / (size - 2), 2 * R * size / (size - 2), 2 * R * size / (size - 2));
  return true;
}

/** Spoke count of each design (the race strobe). */
const RIM_N: Record<RimDesign, number> = { splitY: 5, turbine: 12, hexmesh: 6, aeroblade: 6, crossspoke: 6, starburst: 10, monoblock: 5, rallydish: 8, crown: 7, ribbon: 8 };

/** At race speed (spokes blurred): the signature disc, a slow strobe of its spokes in the accent, the gold centre. */
const raceCols = new WeakMap<SigArt, { face: string; spoke: string }>();
export function drawSigRimRace(ctx: CanvasRenderingContext2D, R: number, art: SigArt, angle: number, blur: number) {
  let rc = raceCols.get(art);
  if (!rc) { rc = { face: shade(art.rimBase, -0.15), spoke: lum(art.rimBase) > 0.45 ? 'rgba(10,12,16,0.75)' : shade(art.rimBase, 0.55) }; raceCols.set(art, rc); }
  ctx.fillStyle = '#07080a'; ctx.beginPath(); ctx.arc(0, 0, R * 1.02, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = rc.face; ctx.beginPath(); ctx.arc(0, 0, R * 0.9, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = art.rimAccent; ctx.lineWidth = R * 0.07; ctx.beginPath(); ctx.arc(0, 0, R * 0.84, 0, Math.PI * 2); ctx.stroke();
  const n = RIM_N[art.rim];
  ctx.save(); ctx.rotate(-angle * 0.06);
  ctx.globalAlpha = Math.max(0.45, 0.9 - (blur - 0.6) * 0.8);
  ctx.strokeStyle = rc.spoke; ctx.lineWidth = R * (n > 8 ? 0.08 : 0.13);
  ctx.beginPath();
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; ctx.moveTo(Math.cos(a) * R * 0.3, Math.sin(a) * R * 0.3); ctx.lineTo(Math.cos(a + 0.18) * R * 0.8, Math.sin(a + 0.18) * R * 0.8); }
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = art.rimAccent; ctx.beginPath(); ctx.arc(0, 0, R * 0.2, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.beginPath(); ctx.arc(0, 0, R * 0.07, 0, Math.PI * 2); ctx.fill();
}

// ---------------------------------------------------------------- platinum: the signature livery

/** The car's signature livery on the near side (the caller clips to the body outline). */
export function drawSigLivery(k: KitCtx, A: KitAnchors) {
  const art = sigArt(k.id);
  if (!art) return;
  const { ctx, d } = k;
  const [c1, c2] = art.liv;
  const L = d.L, lo = d.sill, hi = d.belt, h = hi - lo;
  const fx = A.arches.f, rx = A.arches.r, fr = A.arches.fr, rr = A.arches.rr;
  const P = (x: number, y: number): P => ({ x, y });
  const fillPoly = (pts: P[], f: string | CanvasGradient) => { ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath(); ctx.fillStyle = f; ctx.fill(); };
  const grad = (x0: number, x1: number, a: string, b: string, alphaA = 1, alphaB = 1) => { const g = ctx.createLinearGradient(x0, 0, x1, 0); g.addColorStop(0, mixc(a, a, 0, alphaA)); g.addColorStop(1, mixc(b, b, 0, alphaB)); return g; };
  const line = (pts: P[], col: string, w: number) => { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.stroke(); };
  const num = (x: number, y: number, s: number, bg: string, fg: string, ring: string) => {
    ctx.fillStyle = ring; ctx.beginPath(); ctx.arc(x, y, s * 0.56, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(x, y, s * 0.48, 0, Math.PI * 2); ctx.fill();
    ctx.save(); ctx.translate(x, y); ctx.scale(s / 12, -s / 12);
    ctx.fillStyle = fg; ctx.font = `italic 900 ${k.num.length > 1 ? 8 : 10}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(k.num, 0, 0.6); ctx.restore();
  };
  switch (art.livery) {
    case 'tape': {
      // racer's tape: two crossed strips over the door and a bold band low on the flank
      fillPoly([P(rx + rr, lo + 0.05), P(fx - fr, lo + 0.05), P(fx - fr, lo + 0.13), P(rx + rr, lo + 0.13)], c1);
      const cx = (rx + fx) / 2;
      ctx.save(); ctx.translate(cx, lo + h * 0.6);
      for (const a of [0.5, -0.5]) { ctx.save(); ctx.rotate(a); ctx.fillStyle = a > 0 ? c1 : shade(c1, -0.2); ctx.fillRect(-h * 0.55, -0.045, h * 1.1, 0.09); ctx.restore(); }
      ctx.restore();
      fillPoly([P(0, lo + 0.17), P(rx + rr, lo + 0.17), P(rx + rr, lo + 0.2), P(0, lo + 0.2)], c2);
      break;
    }
    case 'sun': {
      // a rising sun: rays fanned out from behind the rear wheel, fading toward the nose
      const ox = rx, oy = lo - 0.1;
      for (let i = 0; i < 9; i++) {
        const a0 = 0.08 + i * 0.13, a1 = a0 + 0.06;
        const R = L * 0.9;
        fillPoly([P(ox, oy), P(ox + Math.cos(a0) * R, oy + Math.sin(a0) * R), P(ox + Math.cos(a1) * R, oy + Math.sin(a1) * R)], grad(ox, ox + R, i % 2 ? c1 : c2, c1, 0.9, 0));
      }
      break;
    }
    case 'pinline': {
      // twin pinstripes that swoop from the nose down along the sill, a small roundel on the door
      for (const [o, w] of [[0, 0.03], [0.055, 0.014]] as const) {
        ctx.strokeStyle = c1; ctx.lineWidth = w; ctx.beginPath();
        ctx.moveTo(L + 0.1, hi - 0.1 - o); ctx.bezierCurveTo(fx, hi - 0.08 - o, (fx + rx) / 2, lo + 0.12 + o, 0, lo + 0.2 + o); ctx.stroke();
      }
      num((rx + fx) / 2 + 0.1, lo + h * 0.62, Math.min(0.3, h * 0.6), '#f6f5f0', c2, c1);
      break;
    }
    case 'hockey': {
      // the muscle-car hockey stick: a broad stripe down the flank that kicks up over the rear wheel, a fine twin above
      const y = lo + h * 0.55;
      fillPoly([P(L, y + 0.06), P(rx + rr + 0.3, y + 0.06), P(rx + 0.05, hi + 0.05), P(rx - 0.25, hi + 0.05), P(rx + rr + 0.15, y - 0.06), P(L, y - 0.06)], grad(0, L, c2, c1));
      line([P(L, y + 0.12), P(rx + rr + 0.38, y + 0.12), P(rx + 0.15, hi + 0.06)], c2, 0.02);
      break;
    }
    case 'wave': {
      // a long rolling wave along the flank in a gradient, with a fine crest line
      const pts: P[] = [];
      for (let i = 0; i <= 24; i++) { const x = (i / 24) * L; pts.push(P(x, lo + h * 0.35 + Math.sin(i * 0.55) * h * 0.14 + (i / 24) * h * 0.1)); }
      fillPoly([...pts, P(L, lo - 0.1), P(0, lo - 0.1)], grad(0, L, c2, c1, 0.95, 0.95));
      line(pts.map((p) => P(p.x, p.y + 0.05)), c1, 0.016);
      break;
    }
    case 'shards': {
      // geometric shards cascading back from the front wheel, getting smaller toward the tail
      for (let i = 0; i < 7; i++) {
        const x = fx - fr - 0.1 - i * (L * 0.1), s = h * (0.95 - i * 0.1);
        if (s <= 0.05) break;
        fillPoly([P(x, lo + 0.04), P(x - s * 0.9, lo + 0.04 + s * 0.5), P(x - s * 0.2, lo + 0.04 + s)], i % 2 ? c2 : c1);
      }
      fillPoly([P(L, lo + 0.04), P(fx - fr - 0.1, lo + 0.04), P(fx - fr + 0.1, lo + 0.1), P(L, lo + 0.1)], c2);
      break;
    }
    case 'surge': {
      // flowing gradient ribbons nose to tail, rising toward the rear
      for (const [o, w, a] of [[0, 0.13, 0.95], [0.18, 0.05, 0.8], [0.27, 0.025, 0.7]] as const) {
        ctx.strokeStyle = grad(0, L, c2, c1, a, a); ctx.lineWidth = w; ctx.lineCap = 'butt';
        ctx.beginPath(); ctx.moveTo(L + 0.1, lo + 0.1 + o * 0.6); ctx.bezierCurveTo(L * 0.6, lo + 0.06 + o, L * 0.35, hi - 0.25 + o * 0.3, -0.1, hi - 0.06 + o * 0.2); ctx.stroke();
      }
      break;
    }
    case 'chevrons': {
      // a row of bold chevrons pointing forward along the lower flank
      const y0 = lo + 0.05, ch = h * 0.5;
      for (let i = 0; i < 9; i++) {
        const x = rx - rr + i * ((fx - rx + rr) / 8.5);
        fillPoly([P(x, y0), P(x + 0.14, y0), P(x + 0.28, y0 + ch / 2), P(x + 0.14, y0 + ch), P(x, y0 + ch), P(x + 0.14, y0 + ch / 2)], i % 2 ? c1 : c2);
      }
      break;
    }
    case 'roundel': {
      // an endurance roundel on the door over three speed bars
      const y = lo + h * 0.55, s = Math.min(0.36, h * 0.72);
      for (let i = 0; i < 3; i++) fillPoly([P(rx, y - s * 0.3 + i * s * 0.22), P((rx + fx) / 2, y - s * 0.3 + i * s * 0.22), P((rx + fx) / 2, y - s * 0.22 + i * s * 0.22), P(rx, y - s * 0.22 + i * s * 0.22)], grad(rx, (rx + fx) / 2, c1, c1, 0, 0.9));
      num((rx + fx) / 2 + 0.05, y, s, '#f6f5f0', '#101216', c2);
      break;
    }
    case 'feather': {
      // three long feather strokes sweeping back, cyan into pink
      for (let i = 0; i < 3; i++) {
        const y = lo + h * (0.28 + i * 0.22);
        fillPoly([P(L - 0.2 - i * 0.2, y + 0.01), P(L * 0.45, y + 0.07), P(0.1 + i * 0.25, y + 0.15 - i * 0.02), P(L * 0.45, y + 0.02)], grad(0, L, c2, c1, 0.95, 0.95));
      }
      break;
    }
    case 'blade': {
      // one long razor slash from the nose to the tail with two speed lines under it
      fillPoly([P(L + 0.05, lo + 0.12), P(0, hi - 0.05), P(0, hi - 0.15)], c1);
      for (let i = 1; i <= 2; i++) line([P(L * (0.35 + i * 0.1), lo + 0.08 + i * 0.05), P(L * (0.05 + i * 0.08), lo + 0.12 + i * 0.07)], c2, 0.014);
      break;
    }
    case 'teeth': {
      // a sawtooth band along the sill, like a row of teeth
      const y = lo + 0.04, n = 14;
      const pts: P[] = [P(0, y)];
      for (let i = 0; i <= n; i++) { const x = (i / n) * L; pts.push(P(x, y + (i % 2 ? h * 0.32 : h * 0.12))); }
      pts.push(P(L, y));
      fillPoly(pts, c1);
      line([P(0, y + h * 0.4), P(L, y + h * 0.4)], c1, 0.014);
      break;
    }
    case 'horizon': {
      // sunset bands that thin toward the top, glowing at the tail and fading toward the nose
      for (let i = 0; i < 5; i++) {
        const y = lo + 0.04 + i * h * 0.14, t = h * (0.12 - i * 0.018);
        fillPoly([P(0, y), P(L, y), P(L, y + t), P(0, y + t)], grad(0, L, i % 2 ? c2 : c1, c1, 1, 0.3));
      }
      break;
    }
    case 'crest': {
      // a regal sash: a broad gold band with a deep pinline along the flank, ending in a scroll over the rear wheel
      fillPoly([P(L - 0.1, lo + h * 0.42), P(rx + 0.45, lo + h * 0.5), P(rx + 0.45, lo + h * 0.62), P(L - 0.1, lo + h * 0.55)], grad(rx, L, c1, shade(c1, -0.25)));
      line([P(L - 0.1, lo + h * 0.38), P(rx + 0.45, lo + h * 0.46)], c2, 0.03);
      for (const o of [0, 0.04]) line([P(L - 0.15, hi - 0.1 - o), P(rx + 0.45, hi - 0.09 - o)], c1, 0.014);
      ctx.strokeStyle = c1; ctx.lineWidth = 0.022;
      ctx.beginPath(); ctx.moveTo(rx + 0.45, hi - 0.09); ctx.bezierCurveTo(rx + 0.1, hi - 0.08, rx, hi - 0.25, rx + 0.18, hi - 0.28);
      ctx.bezierCurveTo(rx + 0.3, hi - 0.3, rx + 0.3, hi - 0.18, rx + 0.2, hi - 0.19); ctx.stroke();
      line([P(L - 0.15, lo + 0.08), P(0.15, lo + 0.08)], c1, 0.012);
      break;
    }
    case 'circuit': {
      // circuit traces running back from the nose, each ending in a lit node
      for (let i = 0; i < 5; i++) {
        const y = lo + 0.06 + i * h * 0.16, x1 = L * (0.75 - i * 0.12), x2 = x1 - 0.25;
        line([P(L + 0.05, y), P(x1, y), P(x2, y + h * 0.1), P(x2 - 0.4, y + h * 0.1)], c1, 0.018);
        ctx.fillStyle = c1; ctx.beginPath(); ctx.arc(x2 - 0.4, y + h * 0.1, 0.03, 0, Math.PI * 2); ctx.fill();
      }
      break;
    }
    case 'slash': {
      // a big two-colour slash across the doors with a racing number cut into it
      fillPoly([P(fx - 0.1, lo), P(fx - 0.55, lo), P(rx + 0.55, hi), P(rx + 1.0, hi)], c1);
      fillPoly([P(fx + 0.05, lo), P(fx - 0.05, lo), P(rx + 1.1, hi), P(rx + 1.2, hi)], c2);
      break;
    }
    case 'firefly': {
      // a swoosh trailing a scatter of glowing dots
      ctx.strokeStyle = grad(0, L, c1, c2 === '#2a2a2a' ? c1 : c2); ctx.lineWidth = 0.1; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(L, lo + h * 0.2); ctx.quadraticCurveTo(L * 0.55, lo + h * 0.2, L * 0.25, lo + h * 0.62); ctx.stroke();
      line([P(L, lo + h * 0.36), P(L * 0.58, lo + h * 0.38), P(L * 0.3, lo + h * 0.75)], c1, 0.02);
      for (let i = 0; i < 16; i++) {
        const t = i / 16, x = L * (0.26 - t * 0.2) + ((i * 0.618) % 1) * 0.45, y = lo + h * (0.55 + ((i * 0.754) % 1) * 0.42);
        ctx.fillStyle = mixc(c1, '#ffffff', 0.3, 0.95 - t * 0.5); ctx.beginPath(); ctx.arc(x, y, 0.02 + ((i * 0.37) % 1) * 0.025, 0, Math.PI * 2); ctx.fill();
      }
      break;
    }
    case 'smoke': {
      // tapering smoke ribbons streaming back from the front wheel, edged in the accent
      for (let i = 0; i < 3; i++) {
        const y = lo + h * (0.2 + i * 0.25);
        const pts = [P(fx - fr * 0.5, y), P(fx * 0.6, y + 0.12), P(fx * 0.3, y - 0.04), P(0, y + 0.08)];
        ctx.strokeStyle = c1; ctx.lineWidth = 0.1 - i * 0.025; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y); ctx.bezierCurveTo(pts[1].x, pts[1].y, pts[2].x, pts[2].y, pts[3].x, pts[3].y); ctx.stroke();
        ctx.strokeStyle = c2; ctx.lineWidth = 0.012;
        ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y + 0.05 - i * 0.012); ctx.bezierCurveTo(pts[1].x, pts[1].y + 0.05, pts[2].x, pts[2].y + 0.05, pts[3].x, pts[3].y + 0.04); ctx.stroke();
      }
      break;
    }
    case 'needle': {
      // one long tapering needle nose to tail, a fine double pinline under it
      fillPoly([P(L + 0.05, lo + h * 0.55), P(0, lo + h * 0.78), P(0, lo + h * 0.42)], grad(0, L, c1, shade(c1, 0.3), 1, 1));
      fillPoly([P(L + 0.05, lo + h * 0.55), P(0, lo + h * 0.66), P(0, lo + h * 0.56)], c2);
      for (const o of [0.08, 0.12]) line([P(L, lo + h * 0.45 - o), P(0.05, lo + h * 0.4 - o)], c1, 0.016);
      break;
    }
    case 'grid': {
      // 1.23 Spectre: an 80s tri-stripe from the tail fading out toward the nose, over a fine grid on the rear quarter
      for (const [o, w] of [[0, 0.07], [0.1, 0.045], [0.17, 0.025]] as const) fillPoly([P(0, lo + h * 0.3 + o), P(L, lo + h * 0.3 + o - 0.05), P(L, lo + h * 0.3 + o + w - 0.05), P(0, lo + h * 0.3 + o + w)], grad(0, L, c1, c1, 0.95, 0.05));
      ctx.strokeStyle = mixc(c1, c1, 0, 0.35); ctx.lineWidth = 0.006; ctx.beginPath();
      for (let i = 0; i <= 8; i++) { ctx.moveTo(0.05 + i * 0.07, lo + h * 0.62); ctx.lineTo(0.05 + i * 0.07, hi - 0.04); }
      for (let j = 0; j <= 3; j++) { const y = lo + h * 0.62 + j * ((hi - 0.04 - lo - h * 0.62) / 3); ctx.moveTo(0.05, y); ctx.lineTo(0.61, y); }
      ctx.stroke();
      break;
    }
    case 'bolt': {
      // 1.23 Raijin: one big lightning bolt from the front wheel back over the rear quarter, edged in the dark tone
      const b: P[] = [P(fx - fr, lo + h * 0.75), P(fx - fr - L * 0.22, lo + h * 0.62), P(fx - fr - L * 0.2, lo + h * 0.82), P(rx + rr + 0.05, lo + h * 0.48),
        P(rx + rr + 0.25, lo + h * 0.48), P(rx + rr - 0.05, lo + h * 0.12), P(fx - fr - L * 0.26, lo + h * 0.45), P(fx - fr - L * 0.28, lo + h * 0.28)];
      fillPoly(b, c1);
      ctx.strokeStyle = c2; ctx.lineWidth = 0.014; ctx.beginPath(); b.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath(); ctx.stroke();
      break;
    }
    case 'hexes': {
      // 1.23 Corsair: a honeycomb breaking up from the rear wheel toward the nose, the cells shrinking as they go
      for (let i = 0; i < 10; i++) for (let j = 0; j < 3; j++) {
        const s = 0.09 * (1 - i * 0.075), x = rx + rr * 0.4 + i * 0.22 + (j % 2) * 0.11, y = lo + 0.08 + j * 0.15;
        if (x > L - 0.2 || y > hi - 0.05) continue;
        ctx.beginPath(); for (let n = 0; n < 6; n++) { const a = (n / 6) * Math.PI * 2; ctx.lineTo(x + Math.cos(a) * s, y + Math.sin(a) * s); } ctx.closePath();
        ctx.fillStyle = mixc((i + j) % 3 ? c1 : c2, (i + j) % 3 ? c1 : c2, 0, 1 - i * 0.07); ctx.fill();
      }
      break;
    }
    case 'aurora': {
      // 1.23 Zephyr: three soft aurora ribbons along the flank, cyan into violet
      for (let i = 0; i < 3; i++) {
        ctx.strokeStyle = grad(0, L, c2, c1, 0.55 - i * 0.12, 0.8 - i * 0.15); ctx.lineWidth = 0.1 - i * 0.025; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(L - 0.1, lo + h * (0.2 + i * 0.18)); ctx.bezierCurveTo(L * 0.65, lo + h * (0.55 + i * 0.1), L * 0.35, lo + h * (0.05 + i * 0.15), 0.05, lo + h * (0.5 + i * 0.15)); ctx.stroke();
      }
      break;
    }
    case 'gilt': {
      // 1.23 Nocturne: a fine double gilt pinline down the flank, curling into a scroll at each end
      for (const o of [0, 0.035]) line([P(L - 0.35, hi - 0.12 - o), P(0.35, hi - 0.08 - o)], c1, o ? 0.008 : 0.016);
      for (const [x, s] of [[L - 0.35, 1], [0.35, -1]] as const) {
        ctx.strokeStyle = c1; ctx.lineWidth = 0.014; ctx.beginPath();
        ctx.moveTo(x, hi - 0.12); ctx.bezierCurveTo(x + s * 0.18, hi - 0.12, x + s * 0.2, hi - 0.3, x + s * 0.06, hi - 0.28);
        ctx.bezierCurveTo(x - s * 0.02, hi - 0.26, x + s * 0.04, hi - 0.19, x + s * 0.1, hi - 0.21); ctx.stroke();
      }
      line([P(fx - fr - 0.1, lo + 0.06), P(rx + rr + 0.1, lo + 0.06)], c1, 0.01);
      break;
    }
    case 'apex': {
      // 1.23 Vortex: a race livery: a dark wedge sweeping back from the nose, a speed stripe, a big door number
      fillPoly([P(L + 0.1, lo), P(L + 0.1, lo + h * 0.7), P(fx - fr - 0.6, lo + h * 0.25), P(fx - fr - 0.6, lo)], c2);
      fillPoly([P(fx - fr - 0.55, lo + h * 0.3), P(L + 0.1, lo + h * 0.76), P(L + 0.1, lo + h * 0.84), P(fx - fr - 0.6, lo + h * 0.36)], c1);
      num((rx + fx) / 2 - 0.25, lo + h * 0.62, Math.min(0.34, h * 0.7), '#f6f5f0', '#101216', c1);
      break;
    }
  }
}

// ---------------------------------------------------------------- platinum: the signature nitro flame

const rgbStr = (hex: string, a: number) => { const [r, g, b] = rgbOf(hex); return `rgba(${r},${g},${b},${a})`; };
/** The signature flame's light colour (the nitro bloom, road pool and pilot light). */
export function sigFlameGlow(car: string): [number, number, number] | null {
  const a = sigArt(car);
  return a ? rgbOf(a.fc[1]) : null;
}

/**
 * The signature nitro flame from each exit `ys` at `x0` (car metres, pointing back). Shapes: pop (short fat bursts),
 * lance (a long thin jet), fork (a split tail), twin (two stacked tongues), ribbon (a wavy trail), plasma (a core
 * inside a wide soft sheath). A Perfect boost keeps the shape and runs gold-white at the core.
 */
export function drawSigFlame(ctx: CanvasRenderingContext2D, car: string, ys: number[], x0: number, len: number, lvl: number, phase: number, perfect: boolean) {
  const art = sigArt(car);
  if (!art) return;
  const [c0, c1, c2] = perfect ? ['#ffffff', '#ffe58a', art.fc[1]] : art.fc;
  const shape = art.flame;
  const L = len * (shape === 'lance' ? 1.25 : shape === 'pop' ? 0.75 : 1);
  const thick = (0.7 + 0.5 * lvl) * (perfect ? 1.4 : 1) * (shape === 'pop' ? 1.35 : shape === 'lance' ? 0.75 : 1);
  ctx.globalAlpha = Math.min(1, 0.35 + lvl);
  ys.forEach((y, i) => {
    const l = L * (i ? 0.85 + 0.15 * Math.sin(phase * 7) : 1);
    const g = ctx.createLinearGradient(x0, 0, x0 - l, 0);
    g.addColorStop(0, rgbStr(c0, 0.98)); g.addColorStop(0.18, rgbStr(c1, 0.95)); g.addColorStop(0.62, rgbStr(c2, 0.5)); g.addColorStop(1, rgbStr(c2, 0));
    ctx.fillStyle = g;
    const t = thick;
    ctx.beginPath();
    if (shape === 'fork') {
      ctx.moveTo(x0, y + 0.07 * t); ctx.quadraticCurveTo(x0 - l * 0.5, y + 0.13 * t, x0 - l, y + 0.1 * t);
      ctx.lineTo(x0 - l * 0.55, y); ctx.lineTo(x0 - l * 0.9, y - 0.1 * t);
      ctx.quadraticCurveTo(x0 - l * 0.45, y - 0.11 * t, x0, y - 0.06 * t);
    } else if (shape === 'ribbon') {
      const w = Math.sin(phase * 6) * 0.05;
      ctx.moveTo(x0, y + 0.06 * t);
      ctx.bezierCurveTo(x0 - l * 0.3, y + 0.14 * t + w, x0 - l * 0.6, y - 0.04 * t - w, x0 - l, y + w);
      ctx.bezierCurveTo(x0 - l * 0.6, y - 0.12 * t - w, x0 - l * 0.3, y + 0.02 * t + w, x0, y - 0.06 * t);
    } else if (shape === 'twin') {
      for (const o of [0.05, -0.05]) {
        ctx.moveTo(x0, y + o * t + 0.045 * t); ctx.quadraticCurveTo(x0 - l * 0.5, y + o * t * 1.6 + 0.06 * t, x0 - l * (o > 0 ? 1 : 0.8), y + o * t * 1.2);
        ctx.quadraticCurveTo(x0 - l * 0.5, y + o * t * 1.6 - 0.05 * t, x0, y + o * t - 0.04 * t);
      }
    } else {
      // pop, lance and plasma share the teardrop
      ctx.moveTo(x0, y + 0.07 * t); ctx.quadraticCurveTo(x0 - l * 0.5, y + 0.12 * t, x0 - l, y); ctx.quadraticCurveTo(x0 - l * 0.5, y - 0.1 * t, x0, y - 0.06 * t);
    }
    ctx.closePath(); ctx.fill();
    if (shape === 'plasma') {
      // a wide soft sheath round the core
      const s = ctx.createLinearGradient(x0, 0, x0 - l * 1.15, 0);
      s.addColorStop(0, rgbStr(c1, 0.45)); s.addColorStop(1, rgbStr(c2, 0));
      ctx.fillStyle = s; ctx.beginPath(); ctx.ellipse(x0 - l * 0.5, y, l * 0.62, 0.17 * t, 0, 0, Math.PI * 2); ctx.fill();
    } else if (shape === 'pop') {
      // a fireball at the exit
      ctx.fillStyle = rgbStr(c1, 0.6); ctx.beginPath(); ctx.arc(x0 - 0.12, y, 0.1 * t * (0.8 + 0.2 * Math.sin(phase * 11)), 0, Math.PI * 2); ctx.fill();
    } else if (shape === 'lance') {
      // a white-hot needle down the middle
      ctx.strokeStyle = rgbStr(c0, 0.9); ctx.lineWidth = 0.02 * t; ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x0 - l * 0.7, y); ctx.stroke();
    }
  });
  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------- the whole look at a tier

/** The kit a car wears with every reward up to `tier` (bronze badge … legend blades), as `m-<car>` values. */
export function tierKit(car: string, tier: Tier): Partial<Record<'badge' | 'underglow' | 'caliper' | 'rimfin' | 'decal' | 'flame' | 'leds', string>> {
  const r = tierRank(tier), v = `m-${car}`;
  return {
    badge: v,
    ...(r >= 1 ? { underglow: v, caliper: v } : {}),
    ...(r >= 2 ? { rimfin: v } : {}),
    ...(r >= 3 ? { decal: v, flame: v } : {}),
    ...(r >= 4 ? { leds: v } : {}),
  };
}
