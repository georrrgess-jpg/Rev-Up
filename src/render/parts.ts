import { FAMILIES, Family, Quality } from '../data/tables';
import { SIGS, isSigId, type SigId } from '../data/signature';

// Original part illustrations as SVG (viewBox 64×64), drawn in the language of the UI icon set (src/ui/icons.ts):
// one light from the top left, a near-black outline around every silhouette, metal shaded with real materials.
//
// 1.20 Parts & Polish — every tier is a visible step up, on three ladders at once:
// - Material: rust → cast iron → painted steel → brushed alloy → polished alloy → chrome → carbon → heat-tinted
//   titanium → gold → prism. Each tier keeps its identity colour (METAL) as paint and accents.
// - Build: the hardware grows (engines: a rusty single-cylinder lump → inline-4 → twin carbs → DOHC alloy → chrome
//   velocity stacks → V8 with a chrome air cleaner → carbon plenum V8 → V10 with titanium headers → V12 with gold cam
//   covers → hybrid V12 with a prism core; tires: a worn steel wheel → … → forged centre-lock slicks with coloured
//   sidewall lettering; turbo: a small rusty snail → … → twin ceramic-ball turbos with titanium heat shields).
// - Presence: the part is drawn larger at each tier (SCALE) over a light in the tier's colour that brightens (GLOW).
// Each family keeps one silhouette at every tier (a block with hardware on top, a wheel at a slight angle, a snail
// scroll with an outlet), so the family reads first at a 40 px cell and the tier second.
//
// 1.22 Beyond Ten adds T11–T15 (obsidian → fusion plasma → quartz → antimatter → singularity), each with its own
// material, hue, hardware, light effect and a mark at the top in place of the T10 crown (see "Beyond Ten" below). The
// tile classes for them are `tb-5 tx t<tier>` with a tier layer `.bfx` under the art (src/ui/css/parts.css).
// T1–T10 output is unchanged byte for byte.
//
// Quality is never only a tint: Standard is matte; Polished adds a mirror sweep across the part itself (masked to its
// silhouette) and a white glint; Mint a warm gold sweep and gold sparkles. The tile adds the frame and the glyph
// (diamond = Polished, star = Mint; src/ui/css/parts.css).
//
// Performance: every (family, tier, quality) is drawn once and cached as a self-contained SVG data URL; tiles use it
// in an <img>, so a board cell is one image node, the browser keeps one raster per size and device pixel ratio, and
// gradient ids never clash between tiles.

/**
 * Tier identity colour (index = tier): iron, copper, blue steel, gold, chrome, teal titanium, violet, crimson, plasma,
 * prism; 1.22 Beyond Ten: molten orange (obsidian), electric blue (plasma), rose (quartz), ultraviolet (antimatter),
 * white gold (singularity).
 */
export const METAL = ['#000', '#8d8478', '#c0763e', '#7fa7c9', '#e5b94c', '#eef1f4', '#4fd1ad', '#c58cff', '#ff6b7d', '#8af6ff', '#ffffff', '#ff7a2a', '#4d9dff', '#ff7ad1', '#a46bff', '#ffe7a3'];
export const METAL_DARK = ['#000', '#4c463f', '#6a3d1d', '#33536e', '#8a6418', '#6f7c8c', '#1d6b56', '#5a2f8f', '#7a1626', '#155e74', '#8a8f99', '#3b1406', '#0b2a6b', '#7a1f5c', '#1a0b33', '#7a5a12'];
/** Short material name per tier, for labels and accessibility. */
export const MATERIAL = ['', 'Iron', 'Copper', 'Blue steel', 'Gold', 'Chrome', 'Titanium', 'Violet alloy', 'Carbon', 'Plasma', 'Prism', 'Obsidian', 'Fusion', 'Quartz', 'Antimatter', 'Singularity'];
/** Tier bands: the build class a tier belongs to (index = band 1–5). */
export const TIER_BAND = ['', 'Street', 'Sport', 'Race', 'Prototype', 'Beyond'];
/** The highest tier the art draws (1.22 Beyond Ten). */
export const ART_MAX_TIER = 15;

const tierIdx = (t: number) => Math.max(1, Math.min(ART_MAX_TIER, Math.round(t)));
export const metalFor = (t: number) => METAL[tierIdx(t)];
export const metalDarkFor = (t: number) => METAL_DARK[tierIdx(t)];
/** Band 1–5 for a tier: 1 Street (T1–3), 2 Sport (T4–6), 3 Race (T7–8), 4 Prototype (T9–10), 5 Beyond (T11–15). */
export const bandOf = (t: number) => { const k = tierIdx(t); return k <= 3 ? 1 : k <= 6 ? 2 : k <= 8 ? 3 : k <= 10 ? 4 : 5; };

/** How large the part is drawn per tier (presence grows with the tier). */
const SCALE = [0, 0.84, 0.86, 0.88, 0.9, 0.92, 0.94, 0.96, 0.98, 1, 1, 1.01, 1.02, 1.03, 1.04, 1.05];
/** Strength of the light behind the part per tier (none on the street tiers, a halo at the top). */
const GLOW = [0, 0, 0, 0.14, 0.2, 0.26, 0.34, 0.42, 0.52, 0.64, 0.78, 0.82, 0.86, 0.9, 0.94, 0.98];

const OL = '#0d1014'; // outline, as the icon set's stroke
const CYAN = '#8af6ff';
const HV = '#ff8a1f'; // high-voltage orange
const GOLD = '#ffd75e';

function hex(c: string): number[] { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function mix(a: string, b: string, k: number): string {
  const x = hex(a), y = hex(b);
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * k).toString(16).padStart(2, '0')).join('');
}
const f1 = (n: number) => (Math.round(n * 10) / 10).toString();

// ---------------------------------------------------------------- materials

type Mat = 'rust' | 'iron' | 'steel' | 'blk' | 'paint' | 'alu' | 'pal' | 'chrome' | 'carbon' | 'sheen' | 'ti' | 'gold' | 'prism' | 'rubber' | 'oldrubber' | 'glow' | 'shadow'
  // 1.22 Beyond Ten
  | 'obsid' | 'magma' | 'navy' | 'plasma' | 'quartz' | 'ice' | 'void' | 'uv' | 'astral' | 'core';
type Stop = [number, string, number?];
const stops = (s: Stop[]) => s.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}"${a !== undefined ? ` stop-opacity="${a}"` : ''}/>`).join('');
const lin = (id: string, s: Stop[], x2 = 0.35, y2 = 1) => `<linearGradient id="${id}" x1="0" y1="0" x2="${x2}" y2="${y2}">${stops(s)}</linearGradient>`;
const rad = (id: string, s: Stop[]) => `<radialGradient id="${id}">${stops(s)}</radialGradient>`;

const toHsl = (c: string) => {
  const [r, g, b] = hex(c).map((v) => v / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
};
const fromHsl = (h: number, s: number, l: number) => {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return '#' + [r, g, b].map((v) => Math.round(Math.min(1, Math.max(0, v + m)) * 255).toString(16).padStart(2, '0')).join('');
};
/** "Colour" blend: the hue and saturation of `tint` with the lightness of `a` (shading kept, colour replaced). */
function colorize(a: string, tint: string, maxL = 1): string {
  const [h, s] = toHsl(tint), [, , l] = toHsl(a);
  return fromHsl(h, Math.min(1, s * 0.85 + 0.1), Math.min(maxL, l));
}
/**
 * Tier identity on the big surfaces: from T2 to T9 the body materials take the tier's colour by a colour blend (the
 * material's light and shade are kept, so chrome stays chrome and alloy stays alloy, just in copper, blue, yellow,
 * teal, violet, red or cyan), strongly enough that the tier's hue covers most of the part at 40 px. T1 stays rusty
 * grey and T5 white chrome; T10 is prism and gold.
 */
const TINTED = new Set<Mat>(['iron', 'steel', 'blk', 'alu', 'pal', 'chrome', 'ti']);
const TINT = [0, 0, 0.82, 0.85, 0.82, 0, 0.85, 0.88, 0.88, 0.82, 0, 0.8, 0.85, 0.8, 0.8, 0.7];
/** The hue the art is shaded in: the tier colour, with T3's blue deepened and T9's cyan cooled so they never meet T6's teal or each other. */
const artHue = (t: number) => (t === 3 ? '#5e8fe0' : t === 9 ? '#7ae6ff' : METAL[t]);
const tintOf = (t: number) => TINT[t];
/** A colour toned toward the tier's hue the same way (flat pipes, spokes, blades). */
export function tierTone(color: string, t: number): string {
  const k = tierIdx(t), f = tintOf(k);
  return f ? mix(color, colorize(color, artHue(k), 0.7), f) : color; // flat parts read as solid colour, not pastel
}

/** One gradient (or pattern) per material; `t` picks the tier's paint and glow colour. */
function matDef(m: Mat, id: string, t: number): string {
  const def = baseDef(m, id, t);
  const f = tintOf(t);
  if (!f || !TINTED.has(m)) return def;
  const c = artHue(t);
  return def.replace(/stop-color="(#[0-9a-f]{6})"/g, (_, col: string) => `stop-color="${mix(col, colorize(col, c), f)}"`);
}

function baseDef(m: Mat, id: string, t: number): string {
  const c = artHue(t), d = METAL_DARK[t];
  switch (m) {
    case 'rust': return lin(id, [[0, '#a7643c'], [0.45, '#7b4227'], [1, '#3d2014']]);
    case 'iron': return lin(id, [[0, '#868c93'], [0.5, '#585e65'], [1, '#2d3135']]);
    case 'steel': return lin(id, [[0, '#6a7480'], [0.45, '#434b55'], [1, '#22272d']]);
    case 'blk': return lin(id, [[0, '#56606b'], [0.28, '#232a31'], [1, '#0e1115']]);
    case 'paint': return lin(id, [[0, mix(c, '#ffffff', 0.5)], [0.45, c], [1, mix(c, d, 0.8)]]);
    case 'alu': return lin(id, [[0, '#f1f4f6'], [0.5, '#b9c1c9'], [1, '#7c8590']]);
    case 'pal': return lin(id, [[0, '#ffffff'], [0.34, '#d7dfe6'], [0.6, '#8d99a5'], [0.8, '#e2e8ee'], [1, '#a5b0bb']]);
    case 'chrome': return lin(id, [[0, '#ffffff'], [0.28, '#d9e3eb'], [0.47, '#6a7885'], [0.53, '#252e37'], [0.68, '#a2b3c3'], [1, '#f3f7fa']], 0, 1);
    case 'carbon': { // a coloured weave under clearcoat (T2–T9 and T11+ take the tier's colour, T10 a violet-black)
      const base = t === 10 ? '#1a1524' : tintOf(t) ? mix('#15181c', d, 0.55) : '#15181c';
      const weave = t === 10 ? '#4a3a66' : tintOf(t) ? mix('#353b45', c, 0.7) : '#353b45';
      return `<pattern id="${id}" width="4" height="4" patternUnits="userSpaceOnUse"><rect width="4" height="4" fill="${base}"/><path d="M0 4L4 0M-1 1L1 -1M3 5L5 3" stroke="${weave}" stroke-width="1.3"/></pattern>`;
    }
    case 'sheen': return lin(id, [[0, '#ffffff', 0.42], [0.45, '#ffffff', 0], [1, '#ffffff', 0.1]], 0, 1);
    case 'ti': return lin(id, [[0, '#ece2b4'], [0.22, '#d3a65c'], [0.46, '#9168c6'], [0.7, '#4d86d9'], [1, '#b2cadb']], 1, 0.45);
    case 'gold': return lin(id, [[0, '#fff6cf'], [0.3, GOLD], [0.66, '#d69e22'], [1, '#7d520a']]);
    case 'prism': return lin(id, [[0, '#ff6fc0'], [0.28, '#ffd85a'], [0.52, '#7dffb8'], [0.76, '#6fd0ff'], [1, '#b58cff']], 1, 1);
    case 'rubber': return lin(id, [[0, '#3c3834'], [1, '#121110']]);
    case 'oldrubber': return lin(id, [[0, '#5b534b'], [1, '#26221f']]);
    case 'glow': return t > 10 ? rad(id, [[0, mix(c, '#ffffff', 0.55), 1], [0.5, c, 0.42], [1, c, 0]])
      : rad(id, [[0, t >= 10 ? '#fff3c4' : c, 1], [0.55, t >= 10 ? '#ffb8e8' : c, 0.35], [1, c, 0]]);
    case 'shadow': return rad(id, [[0, '#000000', 0.6], [1, '#000000', 0]]);
    // 1.22 Beyond Ten materials
    case 'obsid': return lin(id, [[0, '#5b5866'], [0.16, '#24222b'], [0.42, '#0a090d'], [0.7, '#17141c'], [0.84, '#3a3542'], [1, '#08070a']], 0.5, 1); // black volcanic glass
    case 'magma': return lin(id, [[0, '#fff1b8'], [0.3, '#ffb43a'], [0.62, '#ff5a12'], [1, '#9e1a04']], 0, 1); // molten, white-hot at the top
    case 'navy': return lin(id, [[0, '#7fa6e8'], [0.25, '#2c4f9e'], [0.6, '#10224f'], [1, '#060d22']]); // deep anodised fusion alloy
    case 'plasma': return lin(id, [[0, '#ffffff'], [0.3, '#bfeaff'], [0.6, '#4fb4ff'], [1, '#1d4fe0']], 0, 1); // lit plasma
    case 'quartz': return lin(id, [[0, '#fff0fa'], [0.22, '#ffb1e4'], [0.46, '#e0569f'], [0.58, '#ffc8ec'], [0.8, '#b8397f'], [1, '#ffd9f1']], 1, 1); // rose quartz, facets catching light
    case 'ice': return lin(id, [[0, '#ffffff'], [0.3, '#ffe6f6'], [0.55, '#c9e9ff'], [0.78, '#fff2c9'], [1, '#e7d4ff']], 1, 0.6); // clear crystal with dispersion
    case 'void': return lin(id, [[0, '#7a62b4'], [0.18, '#2e1f4c'], [0.5, '#0b0614'], [1, '#22123c']]); // antimatter black, violet sheen
    case 'uv': return lin(id, [[0, '#f3e6ff'], [0.35, '#c79bff'], [0.7, '#8a3dff'], [1, '#4a10b0']], 0, 1); // ultraviolet energy
    case 'astral': return lin(id, [[0, '#ffffff'], [0.3, '#fff6dc'], [0.55, '#f4d58a'], [0.75, '#fffaf0'], [1, '#c99a3a']]); // white-gold pearl
    case 'core': return rad(id, [[0, '#ffffff', 1], [0.35, '#fffbe8', 1], [0.7, '#ffe7a3', 0.85], [1, '#ffb347', 0]]); // a star's white core
  }
}
/** Flat stand-ins for id-free icons (family pickers): no gradients, no patterns. */
const FLAT: Record<Mat, string> = {
  rust: '#7b4227', iron: '#585e65', steel: '#434b55', blk: '#232a31', paint: '', alu: '#b9c1c9', pal: '#c9d2da', chrome: '#c4d0da',
  carbon: '#202329', sheen: 'none', ti: '#9a7ec0', gold: '#f2c14e', prism: '#b58cff', rubber: '#24211e', oldrubber: '#3d3833', glow: 'none', shadow: 'none',
  obsid: '#16141b', magma: '#ff7a2a', navy: '#1a3577', plasma: '#7fd0ff', quartz: '#f08ac8', ice: '#eef4ff', void: '#0d0814', uv: '#a46bff', astral: '#f7e2a8', core: '#ffffff',
};

/** The drawing context: tier, tier colours, and a material lookup that adds each gradient once. */
class Ink {
  readonly band: number; readonly c: string; readonly d: string; readonly hi: string;
  private used = new Map<string, string>();
  /** `neutral`: materials keep their own colour (signature parts wear their maker's colours, not the tier's tint). */
  constructor(readonly uid: string, readonly t: number, readonly acc: string, readonly flat: boolean, readonly neutral = false) {
    this.band = bandOf(t); this.c = artHue(t); this.d = METAL_DARK[t]; this.hi = mix(this.c, '#ffffff', 0.55);
  }
  u(m: Mat): string {
    if (this.flat) return m === 'paint' ? this.c : FLAT[m];
    const id = this.uid + m;
    if (!this.used.has(id)) this.used.set(id, this.neutral ? baseDef(m, id, m === 'carbon' ? 1 : this.t) : matDef(m, id, this.t));
    return `url(#${id})`;
  }
  /** A flat colour toned toward the tier's hue (pipes, spokes, blades). */
  tone(color: string): string { return this.flat ? color : tierTone(color, this.t); }
  raw(id: string, def: string) { if (!this.used.has(this.uid + id)) this.used.set(this.uid + id, def); return `url(#${this.uid}${id})`; }
  defs() { return this.used.size ? `<defs>${[...this.used.values()].join('')}</defs>` : ''; }
}

// ---------------------------------------------------------------- shapes

const st = (sw: number) => ` stroke="${OL}" stroke-width="${sw}"`;
const R = (x: number, y: number, w: number, h: number, rx: number, fill: string, sw = 2) => `<rect x="${f1(x)}" y="${f1(y)}" width="${f1(w)}" height="${f1(h)}" rx="${rx}" fill="${fill}"${sw ? st(sw) : ''}/>`;
const C = (cx: number, cy: number, r: number, fill: string, sw = 1.8) => `<circle cx="${f1(cx)}" cy="${f1(cy)}" r="${f1(r)}" fill="${fill}"${sw ? st(sw) : ''}/>`;
const E = (cx: number, cy: number, rx: number, ry: number, fill: string, sw = 1.8) => `<ellipse cx="${f1(cx)}" cy="${f1(cy)}" rx="${f1(rx)}" ry="${f1(ry)}" fill="${fill}"${sw ? st(sw) : ''}/>`;
const P = (d: string, fill: string, sw = 2) => `<path d="${d}" fill="${fill}"${sw ? st(sw) : ''} stroke-linejoin="round"/>`;
/** An unoutlined line (highlights, ribs, seams). */
const L = (d: string, color: string, w: number, op = 1, extra = '') => `<path d="${d}" stroke="${color}" stroke-width="${w}" fill="none" stroke-linecap="round"${op < 1 ? ` opacity="${op}"` : ''}${extra}/>`;
/** A line drawn with an outline: a wider dark stroke under the coloured one (pipes, spokes, hoses). */
const pipe = (d: string, w: number, color: string, extra = '') =>
  `<path d="${d}" stroke="${OL}" stroke-width="${f1(w + 2.4)}" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="${d}" stroke="${color}" stroke-width="${w}" fill="none" stroke-linecap="round" stroke-linejoin="round"${extra}/>`;
/** A round tube: a pipe with a light core, so it reads as polished. */
const tube = (d: string, w: number, color: string, core = '#ffffff', op = 0.55) => pipe(d, w, color) + L(d, core, Math.max(0.7, w * 0.34), op);
/** A braided hose: outline, base colour, and a light dashed weave on top. */
const braid = (d: string, color: string) => pipe(d, 2.6, color) + `<path d="${d}" stroke="#fff" stroke-opacity=".55" stroke-width="2.6" stroke-dasharray="1.1 1.3" fill="none"/>`;
const glowDot = (x: number, y: number, r: number, G: string) => `<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(r * 2)}" fill="${G}" opacity=".3"/><circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(r)}" fill="${G}"/>`;
/** Carbon with a lit sheen on top (a rounded rect). */
const carbonRect = (k: Ink, x: number, y: number, w: number, h: number, rx: number, sw = 2.2) => R(x, y, w, h, rx, k.u('carbon'), sw) + R(x, y, w, h, rx, k.u('sheen'), 0);
/** Rust patches and pits for the T1 parts. */
const rustSpots = (pts: number[][]) => pts.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#c06d35" opacity=".75"/><circle cx="${x + r * 0.3}" cy="${y + r * 0.2}" r="${f1(r * 0.4)}" fill="#2a140b" opacity=".7"/>`).join('');
/** Bolt heads. */
const bolts = (pts: number[][], fill = '#d6dde3') => pts.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.05" fill="${fill}" stroke="${OL}" stroke-width=".6"/>`).join('');
/** The T10 crown: a three-point coronet over the part. */
const crown = (k: Ink, x = 32, y = 0) =>
  `<path d="M${x - 9} ${y + 9}L${x - 7.4} ${y + 1.5}L${x - 3.3} ${y + 5.4}L${x} ${y}L${x + 3.3} ${y + 5.4}L${x + 7.4} ${y + 1.5}L${x + 9} ${y + 9}Z" fill="${k.u('gold')}" stroke="${OL}" stroke-width="1.5" stroke-linejoin="round"/><path d="M${x - 8} ${y + 7.6}H${x + 8}" stroke="${k.flat ? '#b58cff' : k.u('prism')}" stroke-width="1.8"/><circle cx="${x}" cy="${y + 4}" r="1.2" fill="#fff"/>`;

/** Light behind the part: a disc in the tier's colour; T10 adds prism rays. */
function backlight(k: Ink): string {
  if (k.flat || !GLOW[k.t]) return '';
  if (k.t > 10) return `<circle cx="32" cy="34" r="31" fill="${k.u('glow')}" opacity="${GLOW[k.t]}"/>` + beyondFx(k);
  let s = `<circle cx="32" cy="34" r="31" fill="${k.u('glow')}" opacity="${GLOW[k.t]}"/>`;
  if (k.t >= 10) {
    let p = '';
    for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2 + 0.2; const r0 = i % 2 ? 22 : 20; p += `M${f1(32 + Math.cos(a) * r0)} ${f1(34 + Math.sin(a) * r0)}L${f1(32 + Math.cos(a) * 31)} ${f1(34 + Math.sin(a) * 31)}`; }
    s += `<path d="${p}" stroke="${k.u('prism')}" stroke-width="2" stroke-linecap="round" opacity=".55"/>`;
  }
  return s;
}

// ---------------------------------------------------------------- engines (block silhouette, hardware on top)

/** Exhaust headers: four tubes out of a block side, tucked down beside it to a collector. */
function headers(x: number, dir: 1 | -1, y0: number, color: string, w = 2) {
  let s = '';
  for (let i = 0; i < 4; i++) {
    const y = y0 + i * 3.3, xe = x + dir * (4.6 - i * 0.9);
    s += tube(`M${f1(x)} ${f1(y)}H${f1(xe - dir * 1.5)}Q${f1(xe)} ${f1(y)} ${f1(xe)} ${f1(y + 3)}V55`, w, color, '#fff', 0.45);
  }
  return s;
}

function inline(x0: number, x1: number, body: string, sumpFill: string, shine: number) {
  const w = x1 - x0, o: string[] = [];
  o.push(R(x0 + 4, 48, w - 8, 8, 2.5, sumpFill, 1.8)); // sump
  o.push(R(x0, 30, w, 20, 3.5, body, 2.2)); // block
  o.push(R(x0 + 1.5, 25, w - 3, 6.5, 2, body, 2)); // head
  o.push(L(`M${x0 + 4} 37h${w - 8}M${x0 + 4} 43h${w - 8}`, '#000', 1.3, 0.3));
  if (shine) o.push(L(`M${x0 + 3.5} 32.6h${w - 7}`, '#fff', 1.4, shine));
  return o.join('');
}

/** A V block: wide, chamfered shoulders, two heads with a valley between them. */
function vblock(k: Ink, x0: number, x1: number, body: string) {
  const o: string[] = [];
  o.push(R(16, 48, 32, 8, 2.5, k.u('steel'), 1.8));
  o.push(P(`M${x0} 37L${x0 + 5} 31H${x1 - 5}L${x1} 37V50H${x0}Z`, body, 2.2));
  o.push(R(x0 + 2, 25.5, 27 - x0, 7, 2, body, 1.8), R(37, 25.5, x1 - 39, 7, 2, body, 1.8));
  o.push(L(`M${x0 + 4} 42h${x1 - x0 - 8}`, '#000', 1.3, 0.3), L(`M${x0 + 5} 33.8h${x1 - x0 - 10}`, '#fff', 1.3, 0.35));
  return o.join('');
}

/** The two cam covers of a V engine, one per bank, tipped outward a little. */
function vCovers(x0: number, x1: number, fill: string, ribs: string) {
  const one = (cx: number, w: number, ang: number) => `<g transform="translate(${f1(cx)} 22.5) rotate(${ang})">${R(-w / 2, -4, w, 8, 3.4, fill, 1.9)}${ribs ? L(`M${f1(-w / 2 + 3.5)} 1.2H${f1(w / 2 - 3.5)}`, ribs, 1.4, 0.85) : ''}${L(`M${f1(-w / 2 + 2.5)} -1.9H${f1(w / 2 - 4)}`, '#fff', 1.1, 0.6)}${bolts([[-w / 2 + 2.6, 2], [w / 2 - 2.6, 2]], '#2b333b')}</g>`;
  const w = 27 - x0;
  return one(x0 + 2 + w / 2, w, -7) + one(x1 - 2 - w / 2, w, 7);
}

/** Crank pulley, belt and alternator on the front of the block. */
const frontDrive = (cx: number, cy: number, pul: string, alt: string) =>
  L(`M${cx} ${cy - 4.6}L${cx + 9} ${cy - 9.5}M${cx + 3} ${cy + 3.8}L${cx + 11.5} ${cy - 5}`, '#15181c', 1.6) + C(cx, cy, 4.8, pul, 1.6) + C(cx, cy, 1.6, '#15181c', 0) + C(cx + 10, cy - 8, 3, alt, 1.4);

function engine(k: Ink): string {
  if (k.t > 10) return engineX(k);
  const { t, u } = { t: k.t, u: (m: Mat) => k.u(m) };
  const o: string[] = [];
  switch (t) {
    case 1: { // a rusty single-cylinder lump: finned barrel on a crankcase, one plug, a crude carb
      o.push(R(17, 39, 30, 16, 6, u('iron'), 2.2)); // crankcase
      o.push(C(47.5, 47, 4.2, u('iron'), 1.6), C(47.5, 47, 1.4, '#2a140b', 0));
      o.push(R(24, 19, 16, 22, 2, u('iron'), 2));
      for (let i = 0; i < 6; i++) o.push(R(20.5, 20 + i * 3.4, 23, 2, 1, u('iron'), 1.1));
      o.push(R(26, 14.5, 12, 5, 1.5, u('rust'), 1.6), R(30.8, 9, 2.4, 5.5, 0.8, '#d9d3c6', 1.1), R(30.3, 7.5, 3.4, 2.4, 1, '#5a3a2a', 1));
      o.push(pipe('M24 30H16', 2.4, '#5c4a3c'), C(13.5, 30, 3.6, u('iron'), 1.5));
      o.push(rustSpots([[21, 47, 2.4], [38, 44, 1.8], [29, 51, 1.6], [35, 25, 1.4]]));
      o.push(L('M42 52l2 3', '#2a140b', 1.2, 0.8)); // a crack
      break;
    }
    case 2: { // copper-painted inline-4: a plain iron rocker cover, one carb under a pancake filter
      o.push(R(7, 32, 8, 8, 2, u('iron'), 1.6)); // log exhaust stub
      o.push(inline(14, 50, u('paint'), u('iron'), 0.22));
      o.push(C(53, 42, 4.6, u('iron'), 1.6), C(53, 42, 1.6, k.hi, 0));
      o.push(R(17, 19, 30, 7, 3, u('iron'), 1.8), bolts([[20, 22.5], [44, 22.5]]));
      o.push(R(29.5, 11.5, 5, 8, 1, u('iron'), 1.4), E(32, 11, 10.5, 3.8, u('iron'), 1.8), E(32, 9.8, 8, 2.3, u('paint'), 1.2));
      break;
    }
    case 3: { // painted steel inline-4: ribbed blue cam cover, twin carbs, red plug leads, log manifold
      o.push(R(5, 31, 10, 13, 2.5, u('iron'), 1.6), L('M7 35h6M7 39h6', '#000', 1, 0.35));
      o.push(inline(13, 51, u('steel'), u('blk'), 0.3));
      o.push(C(54, 42, 5, u('alu'), 1.6), C(54, 42, 1.8, '#20252b', 0));
      o.push(R(16, 17.5, 32, 9, 3.5, u('paint'), 2));
      o.push(L('M20.5 20v4M24 20v4M27.5 20v4M31 20v4M34.5 20v4M38 20v4M41.5 20v4', k.d, 1.3));
      o.push(L('M18.5 19.3h10', '#fff', 1.2, 0.6));
      for (const x of [24, 40]) o.push(R(x - 2.3, 9, 4.6, 9.5, 1, u('iron'), 1.3), E(x, 8.4, 6.6, 3.6, u('alu'), 1.6), E(x - 0.8, 7.5, 3.6, 1.3, '#fff', 0), C(x, 8.4, 1, OL, 0));
      o.push(L('M20 26.5q-4 4-3 9M44 26.5q4 4 3 9', '#e23b2e', 1.6));
      break;
    }
    case 4: { // brushed-alloy DOHC inline-4: gold twin-cam cover, intake plenum on four runners, throttle body
      o.push(R(4, 31, 9, 13, 2.5, u('iron'), 1.6));
      o.push(inline(11, 53, u('alu'), u('steel'), 0.45));
      o.push(L('M15 35.5h34M15 39.8h34M15 45h34', '#ffffff', 0.6, 0.35)); // brushing
      o.push(C(56, 41, 5.4, u('alu'), 1.6), C(56, 41, 2, '#20252b', 0));
      o.push(P('M14 26V21.5Q14 17 19 17H29Q32 17 32 20Q32 17 35 17H45Q50 17 50 21.5V26Z', u('paint'), 2));
      o.push(bolts([[18, 22], [28, 22], [36, 22], [46, 22]], '#fff6cf'));
      for (const x of [19, 27, 35, 43]) o.push(tube(`M${x} 13V18`, 3, k.tone('#c9d1d8'), '#fff', 0.5));
      o.push(R(13, 6, 35, 8.5, 4.2, u('alu'), 2), L('M16 8.5h27', '#fff', 1.3, 0.6));
      o.push(pipe('M48 10H52', 3.6, k.tone('#b9c1c9')), C(55, 10, 5, u('paint'), 1.8), C(55, 10, 2.4, OL, 0));
      break;
    }
    case 5: { // polished-alloy twin-cam with chrome cam covers, chrome velocity stacks and chrome headers
      o.push(headers(11, -1, 32, k.tone('#e4ebf1'), 2));
      o.push(inline(11, 53, u('pal'), u('alu'), 0.6));
      o.push(C(56, 41, 5.6, u('chrome'), 1.6), C(56, 41, 2, '#20252b', 0));
      for (const x of [13, 33]) o.push(R(x, 17.5, 18, 9, 4, u('chrome'), 2), bolts([[x + 3, 22], [x + 15, 22]], '#2b333b'));
      for (const x of [18, 26, 34, 42]) o.push(P(`M${x} 18.5L${x - 2} 6.5H${x + 6}L${x + 4} 18.5Z`, u('chrome'), 1.5), E(x + 2, 6.5, 4, 1.6, OL, 0), E(x + 2, 6.5, 2.6, 0.8, '#3b4652', 0));
      break;
    }
    case 6: { // V8: chrome rocker covers, a chrome air cleaner on a four-barrel carb, teal plug leads, chrome headers
      o.push(headers(9, -1, 38, k.tone('#e4ebf1'), 1.9), headers(55, 1, 38, k.tone('#e4ebf1'), 1.9));
      o.push(vblock(k, 8, 56, u('alu')));
      o.push(vCovers(8, 56, u('chrome'), ''));
      o.push(L('M14 27q-3 4-2 9M21 27q-2 4-2 7M50 27q3 4 2 9M43 27q2 4 2 7', k.c, 1.5));
      o.push(R(27, 13, 10, 13, 2, u('pal'), 1.6));
      o.push(E(32, 12.5, 16, 5.2, u('chrome'), 2), E(32, 10.6, 12, 3, u('chrome'), 1.3), P('M29 7.4L32 9.2L35 7.4V9.6L32 10.8L29 9.6Z', u('pal'), 1));
      o.push(frontDrive(32, 42, u('chrome'), u('pal')));
      break;
    }
    case 7: { // carbon-plenum V8: violet anodised covers, chrome runners, braided feeds, chrome headers
      o.push(headers(8, -1, 38, k.tone('#e4ebf1'), 2), headers(56, 1, 38, k.tone('#e4ebf1'), 2));
      o.push(vblock(k, 7, 57, u('pal')));
      o.push(vCovers(7, 57, u('paint'), k.d));
      for (const x of [27.5, 32, 36.5]) o.push(tube(`M${x} 14V25`, 2.6, k.tone('#dfe6ec'), '#fff', 0.6));
      o.push(braid('M14 11C6 12 5 16 9 19', k.c), braid('M50 11C58 12 59 16 55 19', k.c));
      o.push(carbonRect(k, 13, 4, 38, 12, 6));
      o.push(L('M16 13.2h32', k.c, 2), L('M18 6.8h22', '#fff', 1.2, 0.45));
      o.push(frontDrive(32, 42, u('chrome'), u('paint')));
      break;
    }
    case 8: { // V10: crimson ribbed covers, a carbon plenum with a snorkel, heat-tinted titanium headers
      o.push(headers(7, -1, 38, k.u('ti'), 2.2), headers(57, 1, 38, k.u('ti'), 2.2));
      o.push(vblock(k, 6, 58, u('pal')));
      o.push(vCovers(6, 58, u('paint'), k.d));
      for (const x of [26.5, 30.2, 33.8, 37.5]) o.push(tube(`M${x} 15V25`, 2.4, k.tone('#b9c1c9'), '#fff', 0.5));
      o.push(carbonRect(k, 11, 6, 42, 11, 5.5));
      o.push(P('M25 7L28 1H36L39 7Z', k.u('carbon'), 1.7), P('M25 7L28 1H36L39 7Z', k.u('sheen'), 0), R(28.5, 1.8, 7, 2, 1, '#0b0d10', 0));
      o.push(L('M14 14.2h36', k.c, 2.2), L('M14.5 8.6h9M40.5 8.6h9', '#fff', 1.2, 0.45));
      o.push(frontDrive(32, 42, u('ti'), u('paint')));
      break;
    }
    case 9: { // V12: gold cam covers, a carbon plenum with a lit intake slot and gold trumpets, titanium headers
      o.push(headers(6, -1, 38, k.u('ti'), 2.3), headers(58, 1, 38, k.u('ti'), 2.3));
      o.push(vblock(k, 5, 59, u('pal')));
      o.push(vCovers(5, 59, u('paint'), k.d));
      for (const x of [26, 29.3, 32.6, 36, 39.3].map((v) => v - 0.6)) o.push(tube(`M${x} 15V25`, 2.2, GOLD, '#fff', 0.55));
      o.push(carbonRect(k, 9, 3.5, 46, 13, 6.5));
      o.push(R(14, 7.5, 36, 5, 2.5, '#06161c', 1.2), R(13, 6, 38, 8, 4, CYAN, 0).replace('/>', ' opacity=".3"/>'), R(16, 8.8, 32, 2.4, 1.2, CYAN, 0));
      o.push(L('M12 15h40', GOLD, 1.6));
      o.push(frontDrive(32, 42, u('gold'), u('ti')));
      o.push(glowDot(32, 42, 1.4, CYAN));
      break;
    }
    default: { // T10: hybrid V12 in carbon and gold — a prism core in the plenum, an e-motor with an HV lead, a crown
      o.push(headers(6, -1, 38, k.u('ti'), 2.3), headers(58, 1, 38, k.u('ti'), 2.3));
      o.push(vblock(k, 5, 59, k.u('prism')), P('M5 37L10 31H54L59 37V50H5Z', k.u('sheen'), 0), L('M9 46.5h46', GOLD, 1.8));
      o.push(vCovers(5, 59, u('gold'), '#8a5a0c'));
      for (const x of [26, 29.3, 32.6, 36, 39.3].map((v) => v - 0.6)) o.push(tube(`M${x} 17V25`, 2.2, GOLD, '#fff', 0.55));
      o.push(carbonRect(k, 9, 6.5, 46, 12, 6));
      o.push(R(13, 9, 38, 7, 3.5, u('gold'), 1.4), R(15.5, 10.5, 33, 4, 2, k.u('prism'), 0.8));
      o.push(R(15.5, 10.5, 33, 1.8, 0.9, '#fff', 0).replace('/>', ' opacity=".5"/>'));
      o.push(R(53, 38, 9, 14, 3.5, '#1c2128', 1.8), L('M57.5 41v8', k.u('prism'), 2.2), pipe('M57 38C58 31 57 24 54 20', 2.2, HV));
      o.push(frontDrive(32, 42, u('gold'), u('gold')));
      o.push(crown(k, 32, 0));
    }
  }
  return o.join('');
}

// ---------------------------------------------------------------- tires (a wheel at a slight angle: depth = width)

function spokes(n: number, cx: number, cy: number, r0: number, r1: number, w: number, color: string, rot = 0, twist = 0) {
  let s = '';
  for (let i = 0; i < n; i++) {
    const a = rot + (i / n) * Math.PI * 2;
    s += `M${f1(cx + Math.cos(a) * r0)} ${f1(cy + Math.sin(a) * r0)}L${f1(cx + Math.cos(a + twist) * r1)} ${f1(cy + Math.sin(a + twist) * r1)}`;
  }
  return pipe(s, w, color);
}
const ring = (cx: number, cy: number, r: number, color: string, w: number, extra = '') => `<circle cx="${f1(cx)}" cy="${f1(cy)}" r="${f1(r)}" fill="none" stroke="${color}" stroke-width="${w}"${extra}/>`;
/** Sidewall lettering: two arcs of dashes that read as a brand name at a glance. */
function lettering(cx: number, cy: number, r: number, color: string, w: number) {
  const arc = (a0: number, a1: number) => `M${f1(cx + Math.cos(a0) * r)} ${f1(cy + Math.sin(a0) * r)}A${f1(r)} ${f1(r)} 0 0 1 ${f1(cx + Math.cos(a1) * r)} ${f1(cy + Math.sin(a1) * r)}`;
  return `<path d="${arc(-2.5, -0.65)}${arc(0.65, 2.5)}" stroke="${color}" stroke-width="${f1(w)}" fill="none" stroke-dasharray="2.6 1 1.4 1 2 1 1 1.6"/>`;
}

function tires(k: Ink): string {
  if (k.t > 10) return tiresX(k);
  const t = k.t, u = (m: Mat) => k.u(m);
  const o: string[] = [];
  const w = [0, 3, 3, 4, 5, 6, 6, 7, 7, 8, 8][t];
  const RR = 26, cy = 33, cx = 31 - w / 2;
  const rim = [0, 10.5, 12, 13.5, 14.5, 15.5, 16.5, 17, 17.5, 18, 18.5][t];
  // tyre body: back face, tread band, front face
  o.push(C(cx + w, cy, RR, '#121010', 2.2));
  o.push(`<rect x="${f1(cx)}" y="${cy - RR}" width="${w}" height="${2 * RR}" fill="#121010"/>` + L(`M${f1(cx)} ${cy - RR}h${w}M${f1(cx)} ${cy + RR}h${w}`, OL, 2.2));
  o.push(C(cx, cy, RR, u(t <= 1 ? 'oldrubber' : 'rubber'), 2.2));
  // tread on the visible edge: worn and cracked → blocks → fine sport tread → slick with a shine
  if (t === 1) o.push(ring(cx, cy, RR - 2.6, '#6a6158', 2.2, ' stroke-dasharray="2 5" opacity=".6"'), L(`M${f1(cx - 17)} ${cy + 12}l2.5-1.2M${f1(cx + 14)} ${cy + 15}l1-2.6M${f1(cx - 6)} ${cy - 21}l2 1.6`, '#151210', 1.1));
  else if (t <= 3) o.push(ring(cx, cy, RR - 2.6, '#3f3a35', 3.6, ' stroke-dasharray="4.2 2.6"'));
  else if (t <= 6) o.push(ring(cx, cy, RR - 2.2, '#35312d', 2.4, ' stroke-dasharray="2 1.5"'));
  // sidewall highlight from the top-left light (a gloss on slicks)
  o.push(`<path d="M${f1(cx - RR + 4)} ${cy - 9}A${RR - 3} ${RR - 3} 0 0 1 ${f1(cx - 6)} ${cy - RR + 4}" stroke="${t >= 7 ? '#8d8780' : '#6a635b'}" stroke-width="${t >= 7 ? 2.6 : 2.2}" fill="none" stroke-linecap="round"/>`);
  // a sidewall stripe in the tier's colour (T2–T9; prism at T10): tiers read by colour even on the rubber
  if (t >= 2) o.push(ring(cx, cy, RR - 1.7, t >= 10 ? k.u('prism') : k.tone('#f0f0f0'), t <= 4 ? 2.8 : 2.2));
  if (t >= 5) o.push(lettering(cx, cy, (RR + rim) / 2 + 0.6, t <= 6 ? '#ece6dc' : t === 7 ? k.c : t === 8 ? k.c : t === 9 ? CYAN : k.u('prism'), Math.min(2.6, (RR - rim) * 0.36)));
  // big brakes behind the spokes from T6: a disc and a calliper in the tier's colour
  if (t >= 6) {
    o.push(C(cx, cy, rim - 1.2, k.tone(t >= 8 ? '#5d5852' : '#8a9199'), 1));
    if (t >= 7) o.push(ring(cx, cy, rim - 4, '#2a2d31', 1.4, ' stroke-dasharray="1.3 2"'));
    if (t >= 8) o.push(ring(cx, cy, rim - 2.2, '#b49a5e', 0.9));
    const a0 = -1, a1 = -0.12, rr = rim - 3;
    o.push(pipe(`M${f1(cx + Math.cos(a0) * rr)} ${f1(cy + Math.sin(a0) * rr)}A${rr} ${rr} 0 0 1 ${f1(cx + Math.cos(a1) * rr)} ${f1(cy + Math.sin(a1) * rr)}`, 4.4, t >= 9 ? GOLD : k.c));
  }
  const hub = (r: number, fill: string) => C(cx, cy, r, fill, 1.6);
  switch (t) {
    case 1: // a rusty, dented steel wheel with four slots
      o.push(C(cx, cy, rim, u('iron'), 2), ring(cx, cy, rim - 2.6, u('rust'), 1.8));
      for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; o.push(C(cx + Math.cos(a) * 6.2, cy + Math.sin(a) * 6.2, 1.8, OL, 0)); }
      o.push(hub(3.2, u('iron')), rustSpots([[cx - 5, cy - 6, 1.6], [cx + 6, cy + 3, 1.3], [cx - 2, cy + 7, 1.1]]));
      break;
    case 2: // painted steel wheel (copper), a small alloy hubcap and five lugs
      o.push(C(cx, cy, rim, u('paint'), 2), ring(cx, cy, rim - 3, k.d, 1.5));
      o.push(hub(6.4, u('alu')));
      for (let i = 0; i < 5; i++) { const a = i * Math.PI * 2 / 5 - Math.PI / 2; o.push(C(cx + Math.cos(a) * 3.9, cy + Math.sin(a) * 3.9, 1.1, OL, 0)); }
      o.push(L(`M${f1(cx - 4)} ${cy - 2.5}a5 5 0 0 1 3.5-2.8`, '#fff', 1.3, 0.75));
      break;
    case 3: // painted five-spoke
      o.push(C(cx, cy, rim, mix(k.c, '#000000', 0.35), 2), ring(cx, cy, rim - 1.4, u('paint'), 2.6));
      o.push(spokes(5, cx, cy, 3, rim - 1.5, 3.6, k.c, -Math.PI / 2));
      o.push(hub(3.8, u('alu')));
      break;
    case 4: // brushed-alloy ten-spoke with a gold centre cap
      o.push(C(cx, cy, rim, mix(k.c, '#000000', 0.55), 2), ring(cx, cy, rim - 1.4, u('alu'), 2.6));
      o.push(spokes(10, cx, cy, 3, rim - 1.5, 1.9, k.tone('#c3cad1')));
      o.push(hub(4.2, u('paint')), C(cx - 1, cy - 1, 1.2, '#fff6cf', 0));
      break;
    case 5: // polished deep dish: a thick chrome lip, six polished spokes
      o.push(C(cx, cy, rim, '#3a3f45', 2), ring(cx, cy, rim - 2.2, OL, 5.6), ring(cx, cy, rim - 2.2, u('chrome'), 4));
      o.push(spokes(6, cx, cy, 3, rim - 5, 2.8, k.tone('#dfe6ec'), Math.PI / 6));
      o.push(hub(4.4, u('chrome')));
      break;
    case 6: // chrome cross-laced mesh over a teal big brake
      o.push(ring(cx, cy, rim, OL, 4.6), ring(cx, cy, rim, u('chrome'), 2.8));
      o.push(spokes(10, cx, cy, 4, rim - 1.2, 1.2, k.tone('#e6edf3'), 0, 0.42), spokes(10, cx, cy, 4, rim - 1.2, 1.2, k.tone('#e6edf3'), 0, -0.42));
      o.push(hub(4.6, u('chrome')), C(cx, cy, 1.8, k.c, 0));
      break;
    case 7: // forged gunmetal Y-spokes, violet pinstripe, drilled disc, centre-lock nut
      o.push(ring(cx, cy, rim, OL, 4.6), ring(cx, cy, rim, k.tone('#4b535d'), 2.8), ring(cx, cy, rim + 0.2, k.c, 0.9));
      o.push(spokes(6, cx, cy, 4, rim - 1, 2.2, k.tone('#7d8792'), 0, 0.16), spokes(6, cx, cy, 4, rim - 1, 2.2, k.tone('#7d8792'), 0, -0.16));
      o.push(hub(5.2, u('paint')), `<path d="M${f1(cx)} ${f1(cy - 2.8)}l2.4 1.4v2.8l-2.4 1.4l-2.4-1.4v-2.8z" fill="#20252b"/>`);
      break;
    case 8: // a carbon barrel with heat-tinted titanium spokes over carbon-ceramic brakes
      o.push(ring(cx, cy, rim, OL, 5), ring(cx, cy, rim, u('carbon'), 3.2), ring(cx, cy, rim + 1.2, k.c, 1));
      o.push(spokes(10, cx, cy, 4, rim - 1, 1.6, u('ti'), 0, 0.25));
      o.push(hub(5, u('carbon')), C(cx, cy, 2.2, k.c, 0));
      break;
    case 9: // forged centre-lock in cyan-anodised chrome with gold lips, a gold nut with a lit core
      o.push(C(cx, cy, rim, mix(k.c, '#000000', 0.6), 0), ring(cx, cy, rim, OL, 5), ring(cx, cy, rim, u('chrome'), 3.2), ring(cx, cy, rim + 1.4, GOLD, 0.9));
      o.push(spokes(7, cx, cy, 4.5, rim - 1, 1.9, u('paint'), 0, 0.14), spokes(7, cx, cy, 4.5, rim - 1, 1.9, u('paint'), 0, -0.14));
      o.push(hub(5.4, u('gold')), glowDot(cx, cy, 2, CYAN));
      break;
    default: { // T10: a carbon aero disc with gold turbine blades, a prism ring, a gold centre-lock and a crown
      o.push(C(cx, cy, rim + 0.5, u('prism'), 2), C(cx, cy, rim + 0.5, u('carbon'), 0).replace('/>', ' opacity=".45"/>'), C(cx, cy, rim + 0.5, u('sheen'), 0), ring(cx, cy, rim - 0.8, u('prism'), 1.8));
      let p = '';
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI * 2 / 8;
        p += `M${f1(cx + Math.cos(a) * 6)} ${f1(cy + Math.sin(a) * 6)}Q${f1(cx + Math.cos(a + 0.35) * 11)} ${f1(cy + Math.sin(a + 0.35) * 11)} ${f1(cx + Math.cos(a + 0.75) * (rim - 3))} ${f1(cy + Math.sin(a + 0.75) * (rim - 3))}`;
      }
      o.push(pipe(p, 1.8, u('gold')));
      o.push(hub(5.4, u('gold')), C(cx, cy, 2.6, u('prism'), 0.8));
      o.push(crown(k, 32, 0));
    }
  }
  return o.join('');
}

// ---------------------------------------------------------------- turbos (snail scroll + outlet pipe)

interface Scroll { house: string; cover: string; inlet: string; blades: number; blade: string; turbine?: string; ring?: string }
/**
 * One turbo centred at (cx, cy), radius r: a turbine housing behind, the compressor volute winding out to the outlet
 * on the right (the snail's shell), the compressor cover, and the inlet with its blades.
 */
/** The compressor volute: a scroll that winds out from 0.7 r to r and ends in the outlet flange on the right. */
function volute(cx: number, cy: number, r: number) {
  const r0 = r * 0.7, end = cx + r + 6;
  let p = `M${cx} ${f1(cy - r0)}`;
  for (let i = 1; i <= 24; i++) {
    const th = (i / 24) * Math.PI * 2, rr = r0 + (r - r0) * (i / 24), a = -Math.PI / 2 + th;
    p += `L${f1(cx + Math.cos(a) * rr)} ${f1(cy + Math.sin(a) * rr)}`;
  }
  return p + `L${f1(end)} ${f1(cy - r)}L${f1(end)} ${f1(cy - r0)}Z`;
}
function scroll(cx: number, cy: number, r: number, s: Scroll) {
  const o: string[] = [];
  if (s.turbine) o.push(C(cx - r * 0.5, cy + r * 0.55, r * 0.62, s.turbine, 2));
  const r0 = r * 0.7, end = cx + r + 6;
  o.push(P(volute(cx, cy, r), s.house, 2.2));
  o.push(R(end - 1, cy - r - 2.5, 4, r - r0 + 5, 1.2, s.ring ?? s.house, 1.4));
  o.push(`<path d="M${f1(cx - r * 0.74)} ${f1(cy - r * 0.38)}A${f1(r * 0.82)} ${f1(r * 0.82)} 0 0 1 ${f1(cx - r * 0.2)} ${f1(cy - r * 0.76)}" stroke="#fff" stroke-opacity=".5" stroke-width="1.5" fill="none" stroke-linecap="round"/>`);
  o.push(C(cx, cy, r * 0.6, s.cover, 1.8));
  const ri = r * 0.4;
  if (s.ring) o.push(ring(cx, cy, ri + 1.1, s.ring, 1.6));
  o.push(C(cx, cy, ri, s.inlet, 1.4));
  if (s.blades) {
    let q = '';
    for (let i = 0; i < s.blades; i++) {
      const a = (i / s.blades) * Math.PI * 2;
      q += `M${f1(cx)} ${f1(cy)}Q${f1(cx + Math.cos(a + 0.5) * ri * 0.7)} ${f1(cy + Math.sin(a + 0.5) * ri * 0.7)} ${f1(cx + Math.cos(a + 0.9) * ri)} ${f1(cy + Math.sin(a + 0.9) * ri)}`;
    }
    o.push(L(q, s.blade, 1.1));
  }
  o.push(C(cx, cy, Math.max(1.2, ri * 0.26), '#e9eef2', 0));
  return o.join('');
}
/** A heat-shield blanket over the lower-left of a turbo (dashed weave or titanium foil). */
const shield = (cx: number, cy: number, r: number, color: string, w = 3.4, dash = '') =>
  `<path d="M${f1(cx - r)} ${f1(cy + 2)}A${r} ${r} 0 0 0 ${f1(cx + 2)} ${f1(cy + r)}" stroke="${OL}" stroke-width="${f1(w + 2)}" fill="none" stroke-linecap="round"/><path d="M${f1(cx - r)} ${f1(cy + 2)}A${r} ${r} 0 0 0 ${f1(cx + 2)} ${f1(cy + r)}" stroke="${color}" stroke-width="${w}" fill="none" stroke-linecap="round"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
/** Ceramic ball bearings: a ring of white dots round the hub. */
const balls = (cx: number, cy: number, r: number) => { let s = ''; for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; s += `<circle cx="${f1(cx + Math.cos(a) * r)}" cy="${f1(cy + Math.sin(a) * r)}" r=".7" fill="#fff"/>`; } return s; };

function turbo(k: Ink): string {
  if (k.t > 10) return turboX(k);
  const t = k.t, u = (m: Mat) => k.u(m);
  const o: string[] = [];
  const dark = '#1d2126';
  switch (t) {
    case 1: // a small rusty snail, no visible blades
      o.push(R(23, 46, 13, 9, 2, u('iron'), 1.6));
      o.push(scroll(30, 37, 11, { house: u('iron'), cover: u('rust'), inlet: '#140c08', blades: 0, blade: '', turbine: u('iron') }));
      o.push(rustSpots([[24, 31, 1.6], [37, 43, 1.3], [33, 28, 1]]));
      break;
    case 2: // cast iron, a copper oil feed
      o.push(R(21, 48, 15, 9, 2, u('iron'), 1.6));
      o.push(pipe('M29 22C29 14 42 12 44 20', 2, k.c));
      o.push(scroll(29, 36, 13, { house: u('paint'), cover: u('iron'), inlet: dark, blades: 0, blade: '', turbine: u('iron') }));
      break;
    case 3: // a blue painted compressor cover with visible blades
      o.push(R(20, 49, 16, 8, 2, u('steel'), 1.6));
      o.push(pipe('M28 20C28 12 42 11 44 19', 2, '#c0763e'));
      o.push(scroll(28, 36, 14.5, { house: u('steel'), cover: u('paint'), inlet: dark, blades: 6, blade: k.tone('#c9d1d8'), turbine: u('iron') }));
      break;
    case 4: // brushed alloy with a gold inlet ring and a charge pipe out over the top
      o.push(tube('M47 22H53V34', 4, k.tone('#c3cad1')), R(49.5, 33, 7, 5, 1.5, u('paint'), 1.4));
      o.push(scroll(27, 37, 15.5, { house: u('alu'), cover: u('alu'), inlet: dark, blades: 7, blade: k.tone('#d7dee4'), turbine: u('iron'), ring: u('paint') }));
      break;
    case 5: // polished housing, chrome bell-mouth, blow-off valve and wastegate can
      o.push(C(10, 53, 6.5, u('pal'), 1.8), pipe('M14 48L19 43', 2, k.tone('#8d99a5')));
      o.push(scroll(29, 35, 16.5, { house: u('pal'), cover: u('chrome'), inlet: dark, blades: 8, blade: k.tone('#e3e9ee'), turbine: u('steel'), ring: u('chrome') }));
      o.push(R(38, 5, 9, 8, 2.5, u('chrome'), 1.6), R(40, 2.5, 5, 3, 1, u('pal'), 1.2));
      break;
    case 6: // chrome compressor on a heat-tinted titanium turbine housing, teal couplers
      o.push(scroll(29, 34, 17.5, { house: u('chrome'), cover: u('chrome'), inlet: dark, blades: 9, blade: k.tone('#e3e9ee'), turbine: u('ti'), ring: u('paint') }));
      o.push(R(52, 10, 5, 9, 2, u('paint'), 1.4));
      o.push(balls(29, 34, 4.5));
      break;
    case 7: { // twin chrome turbos in carbon heat shields, violet couplers
      const s: Scroll = { house: u('chrome'), cover: u('pal'), inlet: dark, blades: 7, blade: k.tone('#e3e9ee'), turbine: u('ti'), ring: u('paint') };
      o.push(scroll(19, 44, 12.5, s), shield(19, 44, 12.4, u('carbon'), 3.4), scroll(37, 23, 12.5, s), shield(37, 23, 12.4, u('carbon'), 3.4));
      break;
    }
    case 8: { // twin titanium turbos, a carbon intercooler with crimson end tanks, braided lines
      o.push(carbonRect(k, 46, 33, 16, 26, 2.5, 2), L('M49 38h10M49 43h10M49 48h10M49 53h10', k.c, 1.2));
      o.push(braid('M50 18C58 18 58 26 55 33', k.c), braid('M32 38C40 40 42 44 46 46', k.c));
      const s: Scroll = { house: u('ti'), cover: u('pal'), inlet: dark, blades: 8, blade: k.tone('#e3e9ee'), turbine: u('steel'), ring: u('paint') };
      o.push(scroll(19, 44, 12.5, s), scroll(37, 23, 12.5, s));
      break;
    }
    case 9: { // twin ceramic-ball turbos with titanium heat shields on gold foil, lit inlets
      const s: Scroll = { house: u('paint'), cover: u('chrome'), inlet: '#06161c', blades: 8, blade: CYAN, turbine: u('gold'), ring: u('gold') };
      o.push(scroll(19, 45, 13, s), shield(19, 45, 13, u('ti'), 3.8), scroll(38, 23, 13, s), shield(38, 23, 13, u('ti'), 3.8));
      o.push(balls(19, 45, 3.6), balls(38, 23, 3.6), glowDot(19, 45, 1.2, CYAN), glowDot(38, 23, 1.2, CYAN));
      break;
    }
    default: { // T10: twin electric-assist turbos in gold with prism inlets, titanium shields, an HV lead and a crown
      o.push(R(1, 26, 12, 24, 4.5, '#1c2128', 1.8), L('M7 30v16', u('prism'), 2.4), pipe('M7 26C7 15 15 11 22 13', 2.3, HV));
      const s: Scroll = { house: u('prism'), cover: u('gold'), inlet: u('prism'), blades: 8, blade: OL, turbine: u('ti'), ring: u('gold') };
      o.push(scroll(21, 46, 13, s), shield(21, 46, 13, u('ti'), 3.8), scroll(39, 27, 13, s), shield(39, 27, 13, u('ti'), 3.8));
      o.push(balls(21, 46, 3.6), balls(39, 27, 3.6));
      o.push(crown(k, 32, 0));
    }
  }
  return o.join('');
}

// ---------------------------------------------------------------- expansion families (not in drops yet)

/** Body material per tier for the simpler expansion families. */
const LADDER: Mat[] = ['iron', 'iron', 'paint', 'paint', 'alu', 'pal', 'chrome', 'pal', 'ti', 'chrome', 'prism', 'obsid', 'navy', 'quartz', 'void', 'astral'];

function gear(cx: number, cy: number, r: number, teeth: number, fill: string, hub: string) {
  let p = '';
  for (let i = 0; i < teeth * 2; i++) {
    const a = (i / (teeth * 2)) * Math.PI * 2;
    const rr = i % 2 ? r * 0.8 : r;
    p += `${i ? 'L' : 'M'}${f1(cx + Math.cos(a - 0.12) * rr)} ${f1(cy + Math.sin(a - 0.12) * rr)}L${f1(cx + Math.cos(a + 0.12) * rr)} ${f1(cy + Math.sin(a + 0.12) * rr)}`;
  }
  return P(`${p}Z`, fill, 2) + C(cx, cy, r * 0.38, hub, 1.4);
}

function transmission(k: Ink): string {
  const t = k.t, body = k.u(LADDER[t]);
  const o: string[] = [];
  const r = 18 + Math.min(4, t * 0.5);
  const [cx, cy] = t >= 4 ? [27, 28] : [32, 33];
  if (t >= 4) o.push(gear(50, 50, 11, 9, body, k.u('steel')));
  o.push(gear(cx, cy, r, 8 + t, body, k.u(t >= 7 ? 'carbon' : 'steel')));
  if (t === 1) o.push(rustSpots([[cx - 7, cy - 5, 1.8], [cx + 6, cy + 6, 1.4]]));
  if (t >= 5) o.push(ring(cx, cy, r * 0.62, k.c, 1.4));
  if (t > 10) o.push(glowDot(cx, cy, 3, k.c), ornament(k, 50, 0));
  else o.push(t >= 9 ? glowDot(cx, cy, 3, t >= 10 ? k.u('prism') : CYAN) : C(cx, cy, 3, k.hi, 0));
  if (t === 10) o.push(crown(k, 50, 0));
  return o.join('');
}

function aero(k: Ink): string {
  const t = k.t, body = k.u(LADDER[t]);
  const o: string[] = [];
  if (t <= 3) { // a ducktail lip on a deck lid
    o.push(P('M4 46Q32 36 60 40V54H4Z', k.u('steel'), 2));
    o.push(P(`M6 44Q32 ${36 - t * 3} 58 ${36 - t * 2}L60 42Q32 40 6 47Z`, body, 2));
    if (t === 1) o.push(rustSpots([[20, 42, 1.6], [44, 39, 1.3]]));
  } else {
    o.push(R(15, 26, 5, 26, 0, k.u('steel'), 1.6), R(44, 26, 5, 26, 0, k.u('steel'), 1.6), R(8, 50, 48, 6, 2, k.u('steel'), 1.6));
    o.push(P(`M5 26Q32 ${14 - t} 59 26L59 32Q32 24 5 32Z`, body, 2));
    if (t >= 7) o.push(P(`M9 18Q32 ${8 - t * 0.5} 55 18L55 21Q32 15 9 21Z`, k.u('carbon'), 1.6));
    if (t >= 6) { const h = t >= 7 ? 26 : 18; o.push(R(1, 36 - h, 5, h, 1.5, k.u('paint'), 1.6), R(58, 36 - h, 5, h, 1.5, k.u('paint'), 1.6)); }
    if (t >= 9) o.push(L('M7 29.5Q32 22 57 29.5', t > 10 ? k.c : t >= 10 ? k.u('prism') : CYAN, 2));
    if (t === 10) o.push(crown(k, 32, 0));
    else if (t > 10) o.push(ornament(k, 32, 0));
  }
  return o.join('');
}

// ---------------------------------------------------------------- 1.22 Beyond Ten (T11–T15)
//
// A new era above the prism parts: every tier has its own material, hue and hardware, and its own mark at the top in
// place of the T10 crown.
// - T11 Obsidian: black volcanic glass cracked with molten orange veins, magma-hot pipes, embers in the light.
// - T12 Fusion: deep-blue anodised alloy round a caged plasma core, lightning arcs, a ring of arcs in the light.
// - T13 Quartz: rose quartz and clear crystal, cut facets and a big gem, refracted beams in the light.
// - T14 Antimatter: violet-black void with ultraviolet edges, a contained black orb, a dark-matter halo round the tile.
// - T15 Singularity: white-gold pearl and gold round a white star core with orbiting rings, a starfield behind.
// Builds evolve past the hybrid V12 (W16 → fusion V16 → crystal V16 → antimatter reactor → singularity core), the
// wheels go to energy rims and finally float inside the tyre, the turbos become plasma compressors and a black hole.

/** A small seeded random source: the art is identical on every run and build. */
const rnd = (seed: number) => { let s = seed; return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646; };
/** A molten vein: a hot orange crack with a white-hot core and a soft glow round it. */
const vein = (d: string, w = 1) => L(d, '#ff4a00', w * 2.8, 0.35) + L(d, '#ff8a1f', w * 1.2) + L(d, '#ffe6a0', w * 0.45);
/** A lightning arc from (x0, y0) to (x1, y1): n jagged steps of up to `amp` off the line. */
function boltD(x0: number, y0: number, x1: number, y1: number, n: number, amp: number, r: () => number) {
  const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len;
  let d = `M${f1(x0)} ${f1(y0)}`;
  for (let i = 1; i < n; i++) { const k = i / n, o = (r() - 0.5) * 2 * amp; d += `L${f1(x0 + dx * k + nx * o)} ${f1(y0 + dy * k + ny * o)}`; }
  return d + `L${f1(x1)} ${f1(y1)}`;
}
/** An electric arc: a blue glow, a light body and a white core. */
const zap = (d: string, w = 1, c = '#4d9dff') => L(d, c, w * 3, 0.3) + L(d, '#bfeaff', w * 1.1) + L(d, '#ffffff', w * 0.45);
/** A tilted ring (an orbit), drawn as an ellipse outline. */
const orbit = (cx: number, cy: number, rx: number, ry: number, deg: number, color: string, w: number, op = 1) =>
  `<ellipse cx="${f1(cx)}" cy="${f1(cy)}" rx="${f1(rx)}" ry="${f1(ry)}" transform="rotate(${deg} ${f1(cx)} ${f1(cy)})" fill="none" stroke="${color}" stroke-width="${w}"${op < 1 ? ` opacity="${op}"` : ''}/>`;
/** Scattered dots (embers, particles, stars) inside a box, from a seed. */
function dots(seed: number, n: number, x0: number, y0: number, w: number, h: number, colors: string[], r0: number, r1: number, keep?: (x: number, y: number) => boolean) {
  const r = rnd(seed);
  let s = '';
  for (let i = 0; s.length < n * 80 && i < n * 4; i++) {
    const x = x0 + r() * w, y = y0 + r() * h, rr = r0 + r() * (r1 - r0);
    if (keep && !keep(x, y)) continue;
    s += `<circle cx="${f1(x)}" cy="${f1(y)}" r="${f1(rr)}" fill="${colors[i % colors.length]}"/>`;
    if (s.split('<').length > n) break;
  }
  return s;
}
/** The black orb of the antimatter tier: a void with an ultraviolet event-horizon rim. */
const voidOrb = (k: Ink) => k.raw('vo', rad(k.uid + 'vo', [[0, '#000000'], [0.7, '#05020a'], [0.88, '#5a2ab0'], [1, '#e2c8ff']]));
/** A plasma glow (white → blue → clear). */
const plasmaGlow = (k: Ink) => k.raw('pg', rad(k.uid + 'pg', [[0, '#ffffff', 1], [0.35, '#bfeaff', 0.95], [0.7, '#4d9dff', 0.55], [1, '#1d4fe0', 0]]));
/** Deep space (the singularity tier's dark discs). */
const SPACE = '#0b0a1a';

/** Each Beyond tier's mark over the part, in place of the T10 crown. */
function ornament(k: Ink, x = 32, y = 0): string {
  const u = (m: Mat) => k.u(m);
  switch (k.t) {
    case 11: // three obsidian shards with molten cores on a magma band
      return P(`M${x - 9} ${y + 9.5}L${x - 6.8} ${y + 2.6}L${x - 3.6} ${y + 9.5}Z`, u('obsid'), 1.3) + P(`M${x + 9} ${y + 9.5}L${x + 6.8} ${y + 2.6}L${x + 3.6} ${y + 9.5}Z`, u('obsid'), 1.3)
        + P(`M${x - 4} ${y + 9.5}L${x} ${y - 0.5}L${x + 4} ${y + 9.5}Z`, u('obsid'), 1.4)
        + vein(`M${x - 6.6} ${y + 5}L${x - 6.2} ${y + 8.6}M${x} ${y + 2.6}L${x - 0.6} ${y + 5.4}L${x + 0.4} ${y + 8.6}M${x + 6.6} ${y + 5}L${x + 6.2} ${y + 8.6}`, 0.8)
        + R(x - 10, y + 8.6, 20, 2.6, 1.3, u('magma'), 1.2);
    case 12: // a plasma orb floating in a halo ring
      return C(x, y + 4.6, 6, plasmaGlow(k), 0) + `<ellipse cx="${x}" cy="${y + 6.4}" rx="9.4" ry="2.6" fill="none" stroke="${OL}" stroke-width="3.4"/>`
        + `<ellipse cx="${x}" cy="${y + 6.4}" rx="9.4" ry="2.6" fill="none" stroke="${u('plasma')}" stroke-width="1.7"/>` + C(x, y + 4.2, 3.2, u('plasma'), 1.2) + C(x - 0.9, y + 3.3, 1, '#fff', 0);
    case 13: // a tiara of three crystal prisms
      return P(`M${x - 7.6} ${y + 10}L${x - 9.4} ${y + 5}L${x - 7} ${y + 2.4}L${x - 4.8} ${y + 5}L${x - 5.8} ${y + 10}Z`, u('ice'), 1.2)
        + P(`M${x + 7.6} ${y + 10}L${x + 9.4} ${y + 5}L${x + 7} ${y + 2.4}L${x + 4.8} ${y + 5}L${x + 5.8} ${y + 10}Z`, u('ice'), 1.2)
        + P(`M${x - 2.2} ${y + 10.5}L${x - 3.8} ${y + 3.4}L${x} ${y - 0.6}L${x + 3.8} ${y + 3.4}L${x + 2.2} ${y + 10.5}Z`, u('quartz'), 1.3)
        + L(`M${x} ${y - 0.2}V${y + 10}M${x - 3.6} ${y + 3.5}H${x + 3.6}`, '#fff', 0.6, 0.7) + glint(x + 3.6, y + 1.6, 2.6, '#ffffff');
    case 14: // a void orb ringed in ultraviolet
      return C(x, y + 5, 7, '#a46bff', 0).replace('/>', ' opacity=".28"/>') + C(x, y + 5, 4.4, voidOrb(k), 1.2)
        + `<ellipse cx="${x}" cy="${y + 5.4}" rx="9.6" ry="2.2" transform="rotate(-12 ${x} ${y + 5.4})" fill="none" stroke="${OL}" stroke-width="3"/>`
        + orbit(x, y + 5.4, 9.6, 2.2, -12, u('uv'), 1.5) + C(x, y + 5, 1.4, '#000', 0);
    default: // T15: a radiant eight-point star in a gold ring
      return C(x, y + 5.4, 7, u('core'), 0) + ring(x, y + 5.4, 5.2, OL, 2.6) + ring(x, y + 5.4, 5.2, u('gold'), 1.4)
        + `<g transform="rotate(45 ${x} ${y + 5.4})">${glint(x, y + 5.4, 6.4, '#ffe7a3')}</g>` + glint(x, y + 5.4, 8.6, '#ffffff') + C(x, y + 5.4, 1.6, '#fff', 0);
  }
}

/** The Beyond tiers' light: the glow plus the tier's own effect (shared with signature parts). */
function beyondFx(k: Ink): string {
  const t = k.t, c = 32, cy = 34;
  switch (t) {
    case 11: { // embers rising round the part and short molten rays
      let p = '';
      for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 + 0.3; p += `M${pt(c, cy, 23, a)}L${pt(c, cy, 29.5, a)}`; }
      return `<path d="${p}" stroke="#ff8a1f" stroke-width="1.6" stroke-linecap="round" opacity=".45"/>`
        + dots(1101, 14, 2, 4, 60, 58, ['#ffb43a', '#ff7a2a', '#ffe6a0'], 0.45, 1.15, (x, y) => Math.hypot(x - c, y - cy) > 21);
    }
    case 12: { // rays and a ring of lightning arcs
      const r = rnd(1201);
      let p = '', z = '';
      for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2 + 0.2; p += `M${pt(c, cy, i % 2 ? 23 : 21, a)}L${pt(c, cy, 30.5, a)}`; }
      for (let i = 0; i < 4; i++) {
        const a0 = (i / 4) * Math.PI * 2 + 0.5, n = 7;
        z += `M${pt(c, cy, 27, a0)}`;
        for (let j = 1; j <= n; j++) z += `L${pt(c, cy, 27 + (r() - 0.5) * 3.6, a0 + (j / n) * 0.95)}`;
      }
      return `<path d="${p}" stroke="#4d9dff" stroke-width="1.8" stroke-linecap="round" opacity=".5"/>` + zap(z, 0.8);
    }
    case 13: { // refracted beams in four colours and a hexagonal halo
      const cols = ['#ff9ad5', '#ffe07a', '#9dffd0', '#9fd8ff'];
      let s = '';
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 + 0.26, w = i % 2 ? 0.05 : 0.08;
        s += `<path d="M${pt(c, cy, 14, a)}L${pt(c, cy, 33, a - w)}L${pt(c, cy, 33, a + w)}Z" fill="${cols[i % 4]}" opacity=".5"/>`;
      }
      let h = ''; for (let i = 0; i < 6; i++) h += `${i ? 'L' : 'M'}${pt(c, cy, 29.5, (i / 6) * Math.PI * 2 + Math.PI / 6)}`;
      return s + `<path d="${h}Z" fill="none" stroke="#ffb1e4" stroke-width="1" opacity=".7"/>` + glint(9, 12, 3.2, '#ffffff', 0.9) + glint(56, 54, 2.6, '#ffd9f1', 0.9);
    }
    case 14: { // a dark-matter halo: a ring of darkness with an ultraviolet horizon, particles falling in
      const dm = k.raw('dm', rad(k.uid + 'dm', [[0, '#000000', 0], [0.6, '#000000', 0], [0.8, '#030106', 0.8], [0.92, '#7a3dff', 0.85], [1, '#a46bff', 0]]));
      let p = '';
      const r = rnd(1401);
      for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2 + r() * 0.3, r0 = 25 + r() * 4; p += `M${pt(c, cy, r0 + 3.2, a + 0.12)}L${pt(c, cy, r0, a)}`; }
      return `<circle cx="32" cy="34" r="32" fill="${dm}"/>` + ring(c, cy, 28.6, '#c79bff', 0.7, ' opacity=".8"')
        + `<path d="${p}" stroke="#d9b8ff" stroke-width=".9" stroke-linecap="round" opacity=".75"/>`;
    }
    default: { // T15: a starfield, two orbits and golden rays
      let p = '';
      for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; p += `M${pt(c, cy, 22, a)}L${pt(c, cy, 31, a)}`; }
      return dots(1501, 26, 1, 1, 62, 62, ['#ffffff', '#ffe7a3', '#cfe0ff'], 0.3, 0.95)
        + `<path d="${p}" stroke="#ffe7a3" stroke-width="1.4" stroke-linecap="round" opacity=".4"/>`
        + orbit(c, cy, 30, 9.5, -22, '#ffe7a3', 0.8, 0.65) + orbit(c, cy, 30, 9.5, 22, '#fff6dc', 0.6, 0.5)
        + glint(7, 10, 3.4, '#ffffff') + glint(57, 9, 2.4, '#ffe7a3') + glint(55, 56, 3, '#ffffff', 0.9);
    }
  }
}

function engineX(k: Ink): string {
  const u = (m: Mat) => k.u(m), o: string[] = [];
  const runners = (fill: string, core: string, y0 = 17) => { for (const x of [25.4, 28.7, 32, 35.3, 38.6]) o.push(tube(`M${x} ${y0}V25`, 2.2, fill, core, 0.7)); };
  switch (k.t) {
    case 11: { // Obsidian W16: a black-glass block cracked with molten veins, magma headers, a lava-lit intake
      o.push(headers(6, -1, 38, u('magma'), 2.4), headers(58, 1, 38, u('magma'), 2.4));
      o.push(vblock(k, 5, 59, u('obsid')));
      o.push(vein('M8 46.5L13.5 42.8L19 45.4L25 41.2L30.5 44.8L36.5 40.8L42.5 44.4L48.5 41.6L56 45.6M19 45.4L20.6 49.4M36.5 40.8L35.6 36.4M48.5 41.6L50.4 48.6'));
      o.push(vCovers(5, 59, u('obsid'), '#ff7a2a'));
      runners('#1d1a22', '#ff9a4a');
      o.push(R(7, 6.5, 50, 13, 6.5, u('obsid'), 2.2), R(7, 6.5, 50, 13, 6.5, u('sheen'), 0));
      o.push(R(10, 8.4, 44, 9.2, 4.6, '#ff7a2a', 0).replace('/>', ' opacity=".35"/>'), R(12.5, 10, 39, 6, 3, u('magma'), 1.3));
      o.push(L('M15 12h34', '#fff6d0', 1, 0.8), vein('M9.5 16.5L13 14.5M54.5 9L51 11.5', 0.7));
      o.push(frontDrive(32, 42, u('magma'), u('obsid')), glowDot(32, 42, 1.4, '#ffe6a0'));
      break;
    }
    case 12: { // Fusion V16: deep-blue alloy round a glass capsule with a caged plasma core and lightning between electrodes
      o.push(headers(6, -1, 38, u('navy'), 2.4), headers(58, 1, 38, u('navy'), 2.4));
      o.push(vblock(k, 5, 59, u('navy')), L('M9 46.5h46', '#7fd0ff', 3.4, 0.3), L('M9 46.5h46', '#bfeaff', 1.4));
      o.push(vCovers(5, 59, u('navy'), '#7fd0ff'));
      runners('#1a3577', '#bfeaff');
      o.push(R(9, 6, 46, 14, 7, '#06122e', 2.2));
      o.push(`<ellipse cx="32" cy="13" rx="19" ry="5.6" fill="${plasmaGlow(k)}"/>`);
      const r = rnd(1202);
      o.push(zap(boltD(13, 13, 51, 13, 9, 3, r), 0.9), zap(boltD(14, 12, 50, 14, 7, 2.2, r), 0.6));
      for (const x of [20, 32, 44]) o.push(L(`M${x} 6.6v12.8`, '#0d1014', 1.6), L(`M${x - 0.6} 6.6v12.8`, '#9ab4d8', 0.6, 0.8)); // the cage bars
      o.push(R(4.5, 7.5, 6.5, 11, 2.6, u('chrome'), 1.6), R(53, 7.5, 6.5, 11, 2.6, u('chrome'), 1.6), C(32, 13, 2.6, '#ffffff', 0));
      o.push(R(11, 7.4, 42, 2.4, 1.2, '#ffffff', 0).replace('/>', ' opacity=".35"/>'));
      o.push(frontDrive(32, 42, u('plasma'), u('navy')), glowDot(32, 42, 1.4, '#bfeaff'));
      break;
    }
    case 13: { // Quartz V16: a rose-quartz block cut in facets, clear crystal cam covers and a brilliant-cut gem in the valley
      o.push(headers(6, -1, 38, u('quartz'), 2.4), headers(58, 1, 38, u('quartz'), 2.4));
      o.push(vblock(k, 5, 59, u('quartz')));
      o.push(L('M4.5 38L17 50M17 31.5L29 50M30 31.5L42 50M44 31.5L56 46M9 31.5L4.5 36', '#ffffff', 0.8, 0.6), L('M21 50L33 31.5M36 50L47 31.5', '#8a1f5c', 0.7, 0.45));
      o.push(vCovers(5, 59, u('ice'), '#e0569f'));
      // the gem: crown facets over a deep pavilion
      o.push(P('M12 14L19 7H45L52 14L32 30Z', u('quartz'), 2.2));
      o.push(P('M19 7H45L39.5 14H24.5Z', u('ice'), 0.8), P('M12 14L19 7L24.5 14Z', '#ffd9f1', 0.8), P('M52 14L45 7L39.5 14Z', '#c0408a', 0.8));
      o.push(L('M12 14H52M24.5 14L32 30L39.5 14M18 14L32 30L46 14', '#ffffff', 0.7, 0.75), L('M20 8.4h12', '#ffffff', 1.2, 0.9));
      o.push(L('M45 9L62 3M47 12L63 11', '#ffe07a', 0.8, 0.75), L('M19 9L2 3M17 12L1 11', '#9fd8ff', 0.8, 0.75));
      o.push(frontDrive(32, 42, u('ice'), u('quartz')), glint(47, 26, 3, '#ffffff'), glint(16, 40, 2.4, '#ffffff', 0.9));
      break;
    }
    case 14: { // Antimatter reactor: a void-black block with ultraviolet edges, a black orb in a containment ring
      o.push(headers(6, -1, 38, u('void'), 2.4), headers(58, 1, 38, u('void'), 2.4));
      o.push(vblock(k, 5, 59, u('void')), L('M9 33.8h46', '#c79bff', 1.2, 0.85), L('M8 46.5h48', '#a46bff', 3.4, 0.3), L('M8 46.5h48', u('uv'), 1.6));
      o.push(L('M5.6 37L10.4 31.6H53.6L58.4 37', '#d9b8ff', 1, 0.9));
      o.push(vCovers(5, 59, u('void'), '#a46bff'));
      o.push(R(10, 13, 4.6, 12, 1.6, u('void'), 1.4), R(49.4, 13, 4.6, 12, 1.6, u('void'), 1.4), L('M12.3 14.5v9M51.7 14.5v9', u('uv'), 1.2));
      o.push(`<ellipse cx="32" cy="15" rx="21" ry="5.6" transform="rotate(-5 32 15)" fill="none" stroke="${OL}" stroke-width="4.6"/>`, orbit(32, 15, 21, 5.6, -5, u('uv'), 2.6));
      o.push(C(32, 13, 11, '#a46bff', 0).replace('/>', ' opacity=".25"/>'), C(32, 13, 8.6, voidOrb(k), 1.6));
      // the front half of the ring passes over the orb (an ellipse's stroke starts at its right end and runs under first)
      const front = (stroke: string, sw: number) => `<ellipse cx="32" cy="15" rx="21" ry="5.6" transform="rotate(-5 32 15)" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-dasharray="48.4 60"/>`;
      o.push(front(OL, 4.6), front(u('uv'), 2.6));
      o.push(dots(1402, 7, 20, 4, 24, 20, ['#e2c8ff', '#c79bff'], 0.35, 0.8, (x, y) => Math.hypot(x - 32, y - 13) > 9.5));
      o.push(frontDrive(32, 42, u('uv'), u('void')), glowDot(32, 42, 1.3, '#e2c8ff'));
      break;
    }
    default: { // T15 Singularity core: white-gold pearl and gold, a white star core with an accretion disc and two orbits
      o.push(headers(6, -1, 38, u('gold'), 2.4), headers(58, 1, 38, u('gold'), 2.4));
      o.push(vblock(k, 5, 59, u('astral')), L('M9 46.5h46', GOLD, 1.8), L('M9 33.8h46', '#ffffff', 1.3, 0.8));
      o.push(vCovers(5, 59, u('gold'), '#8a5a0c'));
      const ad = k.raw('ad', lin(k.uid + 'ad', [[0, '#c99a3a', 0.2], [0.3, '#ffd75e'], [0.5, '#ffffff'], [0.7, '#ffd75e'], [1, '#c99a3a', 0.2]], 1, 0));
      o.push(C(32, 15, 13, u('core'), 0).replace('/>', ' opacity=".7"/>'));
      o.push(`<ellipse cx="32" cy="15.5" rx="24" ry="4.2" fill="${OL}" opacity=".55"/>`, `<ellipse cx="32" cy="15.5" rx="23" ry="3.4" fill="${ad}"/>`);
      o.push(C(32, 14.6, 6.4, u('core'), 0), C(32, 14.6, 3.6, '#ffffff', 0));
      o.push(orbit(32, 15, 15, 4.4, -30, '#fff6dc', 1, 0.9), orbit(32, 15, 15, 4.4, 30, GOLD, 1, 0.9));
      o.push(glint(32, 14.6, 10, '#ffffff'), C(46, 9, 1.3, '#ffffff', 0.6), C(18.6, 21, 1.1, GOLD, 0.6));
      o.push(frontDrive(32, 42, u('gold'), u('astral')), glowDot(32, 42, 1.4, '#ffffff'));
    }
  }
  o.push(ornament(k, 32, 0));
  return o.join('');
}

function tiresX(k: Ink): string {
  const t = k.t, u = (m: Mat) => k.u(m), o: string[] = [];
  const w = 9, RR = 26, cy = 33, cx = 31 - w / 2, rim = 18.6 + (t - 11) * 0.4, lev = t >= 14;
  const c = k.c, lit = ['#ffb43a', '#7fd0ff', '#ffb1e4', '#c79bff', '#ffe7a3'][t - 11];
  // the tyre: back face, tread band, front face (obsidian rubber at T11; a dark energy tyre on the floating tiers)
  o.push(C(cx + w, cy, RR, '#121010', 2.2));
  o.push(`<rect x="${f1(cx)}" y="${cy - RR}" width="${w}" height="${2 * RR}" fill="#121010"/>` + L(`M${f1(cx)} ${cy - RR}h${w}M${f1(cx)} ${cy + RR}h${w}`, OL, 2.2));
  o.push(L(arcD(cx + w * 0.55, cy, RR - 0.4, -1.3, 1.3), lit, 3.6, 0.3), L(arcD(cx + w * 0.55, cy, RR - 0.4, -1.3, 1.3), lit, 1.3)); // a lit tread line
  o.push(C(cx, cy, RR, t === 11 ? u('obsid') : lev ? u('void') : u('rubber'), 2.2));
  o.push(L(arcD(cx, cy, RR - 3, -2.75, -1.75), t === 11 ? '#8a8494' : '#8d8780', 2.6, 0.8));
  o.push(ring(cx, cy, RR - 1.7, OL, 4), ring(cx, cy, RR - 1.7, t === 15 ? u('gold') : lev ? u('uv') : c, 2.2));
  o.push(lettering(cx, cy, (RR + rim) / 2 + 0.8, lit, 2.4));
  if (t === 11) o.push(vein(arcD(cx, cy, RR - 4.2, 2.2, 2.75), 0.6), vein(arcD(cx, cy, RR - 4.4, -0.4, 0.15), 0.6));
  // the floating tiers: a gap of nothing between tyre and rim, particles in it, and a light under the wheel
  if (lev) {
    o.push(ring(cx, cy, rim + 2.2, '#000000', 3.6), ring(cx, cy, rim + 2.2, lit, 0.6, ' stroke-dasharray="1 2.4" opacity=".9"'));
    o.push(`<ellipse cx="${f1(cx + 4)}" cy="61" rx="17" ry="2" fill="${lit}" opacity=".55"/>`);
  }
  // calliper on the first three tiers (a hot one, a blue one, a crystal one)
  if (!lev) o.push(C(cx, cy, rim - 1, t === 11 ? '#2a1208' : t === 12 ? '#0a1838' : '#f6e6f2', 1), pipe(`M${pt(cx, cy, rim - 3, -1)}A${f1(rim - 3)} ${f1(rim - 3)} 0 0 1 ${pt(cx, cy, rim - 3, -0.12)}`, 4.4, t === 11 ? u('magma') : t === 12 ? u('plasma') : u('quartz')));
  const lip = (fill: string, w2 = 2.6) => ring(cx, cy, rim - 0.8, OL, w2 + 1.6) + ring(cx, cy, rim - 0.8, fill, w2);
  switch (t) {
    case 11: { // an obsidian disc with molten-edged twin spokes and a white-hot centre-lock
      let s = '';
      for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + (i / 5) * Math.PI * 2; s += `M${pt(cx, cy, 4, a)}L${pt(cx, cy, rim - 2, a - 0.13)}M${pt(cx, cy, 4, a)}L${pt(cx, cy, rim - 2, a + 0.13)}`; }
      o.push(ring(cx, cy, rim - 4.4, '#ff7a2a', 1.2, ' stroke-dasharray="1.4 2" opacity=".85"'));
      o.push(pipe(s, 2.2, u('obsid')), L(s, '#ff8a1f', 0.6, 0.9));
      o.push(lip(u('obsid')), ring(cx, cy, rim + 0.5, '#ff7a2a', 0.9));
      o.push(C(cx, cy, 5.2, u('obsid'), 1.6), glowDot(cx, cy, 2.4, u('magma')));
      break;
    }
    case 12: { // a fusion rim: no spokes, a plasma hub throwing lightning to an energy ring
      o.push(C(cx, cy, rim - 0.5, '#06122e', 1.2), ring(cx, cy, rim - 5, '#4d9dff', 1, ' stroke-dasharray="2 2" opacity=".8"'));
      o.push(C(cx, cy, 9, plasmaGlow(k), 0));
      const r = rnd(1203);
      let z = '';
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2 + 0.4; z += boltD(cx + Math.cos(a) * 4.6, cy + Math.sin(a) * 4.6, cx + Math.cos(a + 0.3) * (rim - 2), cy + Math.sin(a + 0.3) * (rim - 2), 4, 1.6, r); }
      o.push(zap(z, 0.7));
      o.push(lip(u('navy'), 2.8), ring(cx, cy, rim - 0.8, '#bfeaff', 0.8));
      o.push(C(cx, cy, 5, u('navy'), 1.6), C(cx, cy, 3, u('plasma'), 0.8), C(cx - 0.8, cy - 0.8, 1, '#fff', 0));
      break;
    }
    case 13: { // a clear crystal disc with six cut quartz spokes and a gem centre
      o.push(C(cx, cy, rim - 0.5, u('ice'), 1.2).replace('/>', ' opacity=".9"/>'));
      for (let i = 0; i < 6; i++) {
        const a = -Math.PI / 2 + (i / 6) * Math.PI * 2;
        o.push(P(`M${pt(cx, cy, 4.4, a)}L${pt(cx, cy, 10, a - 0.2)}L${pt(cx, cy, rim - 2, a)}L${pt(cx, cy, 10, a + 0.2)}Z`, u('quartz'), 1.2), L(`M${pt(cx, cy, 5, a)}L${pt(cx, cy, rim - 2.6, a)}`, '#ffffff', 0.6, 0.8));
      }
      o.push(lip(u('quartz')), L(arcD(cx, cy, rim - 0.8, -2.6, -1.9), '#ffffff', 1.2, 0.9));
      let hx = ''; for (let i = 0; i < 6; i++) hx += `${i ? 'L' : 'M'}${pt(cx, cy, 4.8, (i / 6) * Math.PI * 2)}`;
      o.push(P(hx + 'Z', u('quartz'), 1.4), P(`M${pt(cx, cy, 4.8, Math.PI)}L${pt(cx, cy, 4.8, Math.PI * 4 / 3)}L${pt(cx, cy, 4.8, Math.PI * 5 / 3)}L${pt(cx, cy, 4.8, 0)}Z`, '#ffe6f6', 0), glint(cx + 5, cy - 6, 2.8, '#ffffff'));
      break;
    }
    case 14: { // the floating antimatter rim: a void disc with ultraviolet vanes round a black orb
      o.push(C(cx, cy, rim, u('void'), 2));
      let v = '';
      for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2; v += `M${pt(cx, cy, 5.5, a)}Q${pt(cx, cy, 11, a + 0.4)} ${pt(cx, cy, rim - 2.2, a + 0.95)}`; }
      o.push(L(v, '#a46bff', 2.6, 0.35), L(v, '#d9b8ff', 1));
      o.push(lip(u('uv'), 2.2));
      o.push(C(cx, cy, 7.6, '#a46bff', 0).replace('/>', ' opacity=".3"/>'), C(cx, cy, 5.4, voidOrb(k), 1.4), orbit(cx, cy, 8, 2.2, -20, '#d9b8ff', 1));
      break;
    }
    default: { // T15: a deep-space disc with a gold sunburst, a star at the hub and two orbits round it
      o.push(C(cx, cy, rim, SPACE, 2), dots(1502, 9, cx - rim, cy - rim, rim * 2, rim * 2, ['#ffffff', '#ffe7a3'], 0.3, 0.7, (x, y) => Math.hypot(x - cx, y - cy) < rim - 3));
      let s = '';
      for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; s += `M${pt(cx, cy, 6, a)}L${pt(cx, cy, rim - 2.4, a)}`; }
      o.push(L(s, GOLD, 1.1, 0.85));
      o.push(lip(u('astral'), 2.8), ring(cx, cy, rim + 0.6, GOLD, 0.9));
      o.push(orbit(cx, cy, rim + 2.5, 5.4, -32, '#fff6dc', 1, 0.9), orbit(cx, cy, rim + 2.5, 5.4, 32, GOLD, 1, 0.9));
      o.push(C(cx, cy, 7.5, u('core'), 0), glint(cx, cy, 8, '#ffffff'), C(cx, cy, 2.4, '#ffffff', 0));
    }
  }
  o.push(ornament(k, 32, 0));
  return o.join('');
}

function turboX(k: Ink): string {
  const t = k.t, u = (m: Mat) => k.u(m), o: string[] = [];
  switch (t) {
    case 11: { // twin obsidian turbos with molten seams, magma turbine housings and white-hot inlets
      const s: Scroll = { house: u('obsid'), cover: u('obsid'), inlet: u('magma'), blades: 8, blade: '#3b1406', turbine: u('magma'), ring: '#ff7a2a' };
      o.push(scroll(21, 46, 13.5, s), shield(21, 46, 13.5, u('magma'), 3.4), scroll(40, 26, 13.5, s), shield(40, 26, 13.5, u('magma'), 3.4));
      o.push(vein('M30 37L33.5 34L32 31M12 41L9.4 44M47 17.5L51 15.8', 0.8));
      o.push(R(1, 26, 11, 22, 4.5, u('obsid'), 1.8), vein('M6.5 29v16', 1.1));
      break;
    }
    case 12: { // a big plasma compressor: a deep-blue scroll, a ring of field coils and a plasma vortex in the inlet
      const cx = 28, cy = 36, r = 19;
      o.push(scroll(cx, cy, r, { house: u('navy'), cover: u('navy'), inlet: '#06122e', blades: 0, blade: '', turbine: u('navy'), ring: u('plasma') }));
      for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; o.push(`<g transform="rotate(${f1((a * 180) / Math.PI)} ${cx} ${cy})">${R(cx + r * 0.5, cy - 1.5, 3.4, 3, 0.8, u('plasma'), 0.8)}</g>`); }
      const ri = r * 0.4;
      o.push(C(cx, cy, ri, plasmaGlow(k), 0));
      let sw = '';
      for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2; sw += `M${pt(cx, cy, 1, a)}Q${pt(cx, cy, ri * 0.8, a + 0.9)} ${pt(cx, cy, ri, a + 2)}`; }
      o.push(L(sw, '#ffffff', 0.9, 0.85));
      const rr = rnd(1204);
      o.push(zap(boltD(cx + r + 5, cy - r + 2, 60, 6, 5, 1.8, rr), 0.7), zap(boltD(cx - r + 1, cy + 4, 3, 58, 5, 1.8, rr), 0.7));
      o.push(C(cx, cy, 2.2, '#ffffff', 0));
      break;
    }
    case 13: { // a crystal compressor: a rose-quartz scroll cut in facets, a clear cover and a cut gem in the inlet
      const cx = 28, cy = 36, r = 18.5;
      o.push(scroll(cx, cy, r, { house: u('quartz'), cover: u('ice'), inlet: '#2a0b1f', blades: 0, blade: '', turbine: u('quartz'), ring: u('quartz') }));
      let f = '';
      for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i / 10) * Math.PI * 2; f += `M${pt(cx, cy, r * 0.62, a)}L${pt(cx, cy, r * (0.72 + 0.28 * (i / 10)), a)}`; }
      o.push(L(f, '#ffffff', 0.7, 0.7));
      const ri = r * 0.4;
      let g = ''; for (let i = 0; i < 8; i++) g += `${i ? 'L' : 'M'}${pt(cx, cy, ri, (i / 8) * Math.PI * 2 + Math.PI / 8)}`;
      o.push(P(g + 'Z', u('quartz'), 1.3));
      let gi = ''; for (let i = 0; i < 8; i++) gi += `${i ? 'L' : 'M'}${pt(cx, cy, ri * 0.5, (i / 8) * Math.PI * 2 + Math.PI / 8)}`;
      let sp = ''; for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + Math.PI / 8; sp += `M${pt(cx, cy, ri * 0.5, a)}L${pt(cx, cy, ri, a)}`; }
      o.push(P(gi + 'Z', u('ice'), 0.6), L(sp, '#ffffff', 0.6, 0.8));
      o.push(L('M44 26L63 18M45 31L63 30', '#ffe07a', 0.8, 0.8), L('M45 28.5L63 24', '#9dffd0', 0.8, 0.8), glint(cx - 3, cy - 3, 3, '#ffffff'));
      break;
    }
    case 14: { // a black-hole compressor: a void scroll with an ultraviolet rim, an accretion swirl falling into the inlet
      const cx = 28, cy = 36, r = 19;
      o.push(scroll(cx, cy, r, { house: u('void'), cover: u('void'), inlet: '#000000', blades: 0, blade: '', turbine: u('void'), ring: u('uv') }));
      o.push(P(volute(cx, cy, r), 'none', 0).replace('fill="none"', `fill="none" stroke="#c79bff" stroke-width="1.3" opacity=".95"`));
      const ri = r * 0.4;
      let sw = '';
      for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; sw += `M${pt(cx, cy, r * 0.58, a)}Q${pt(cx, cy, r * 0.5, a + 0.8)} ${pt(cx, cy, ri * 0.55, a + 1.7)}`; }
      o.push(L(sw, '#a46bff', 2.4, 0.35), L(sw, '#e2c8ff', 0.8));
      o.push(ring(cx, cy, r * 0.6, '#a46bff', 1.2), C(cx, cy, ri, voidOrb(k), 1.4), C(cx, cy, ri * 0.55, '#000000', 0));
      o.push(dots(1403, 8, cx - r, cy - r, r * 2, r * 2, ['#e2c8ff', '#a46bff'], 0.35, 0.8, (x, y) => { const d = Math.hypot(x - cx, y - cy); return d > ri + 1 && d < r * 0.6; }));
      break;
    }
    default: { // T15: a celestial compressor: a white-gold scroll, a star core in a deep-space inlet, two orbits round it all
      const cx = 28, cy = 36, r = 18.5;
      o.push(orbit(cx, cy, 27, 7.6, -24, OL, 2.6, 0.6), orbit(cx, cy, 27, 7.6, -24, GOLD, 1.2));
      o.push(scroll(cx, cy, r, { house: u('astral'), cover: u('gold'), inlet: SPACE, blades: 0, blade: '', turbine: u('gold'), ring: u('astral') }));
      const ri = r * 0.4;
      o.push(dots(1503, 6, cx - ri, cy - ri, ri * 2, ri * 2, ['#ffffff', '#ffe7a3'], 0.3, 0.6, (x, y) => Math.hypot(x - cx, y - cy) < ri - 1));
      o.push(C(cx, cy, ri * 0.75, u('core'), 0), glint(cx, cy, ri * 1.2, '#ffffff'), C(cx, cy, 1.8, '#ffffff', 0));
      o.push(orbit(cx, cy, 25, 6.4, 18, '#fff6dc', 1, 0.95), C(cx + 23.5, cy + 6.6, 1.6, '#ffffff', 0.8), C(cx - 24, cy + 9.6, 1.3, GOLD, 0.8));
    }
  }
  o.push(ornament(k, 32, 0));
  return o.join('');
}

const DRAW: Record<Family, (ink: Ink) => string> = { engine, tires, turbo, transmission, aero };

// ---------------------------------------------------------------- 1.21 signature parts
//
// Fifteen named parts with their own drawings (src/data/signature.ts has each one's art brief and maker colours).
// They keep their family's silhouette (a block with hardware on top, a wheel at a slight angle, a snail or a blower
// box with a round inlet) so they read as Engine / Tires / Turbo first, then as themselves. What makes them premium:
// enamel in the maker's colours with a clearcoat, a maker emblem or lettering, an aura in the maker's glow colour
// hugging the silhouette and a rim light on its lower-right edge (one SVG filter, rasterised once by the tile cache).
// The tier still climbs: the fittings go brushed alloy (T1–3) → polished (T4–6) → chrome (T7–8) → gold (T9–10), the
// part is drawn larger, the maker light behind it brightens, rays join it from T7, sparkles from T9, a crown at T10.

/** Lettering face for maker names (a heavy grotesque wherever the system has one). */
const FONT = 'Arial Black,Arial,Helvetica,sans-serif';
/** Signature fittings by tier: brushed alloy → polished alloy → chrome → gold. */
const sigTrimMat = (t: number): Mat => (t > 10 ? BEYOND_TRIM[t - 11] : t <= 3 ? 'alu' : t <= 6 ? 'pal' : t <= 8 ? 'chrome' : 'gold');
const sigTrimFlat = (t: number) => (t > 10 ? BEYOND_TRIM_FLAT[t - 11] : t <= 3 ? '#b9c1c9' : t <= 6 ? '#dde4ea' : t <= 8 ? '#f4f7fa' : GOLD);
/** Strength of the maker's light behind a signature part per tier (always lit: a signature is never plain). */
const SIG_GLOW = [0, 0.22, 0.27, 0.32, 0.4, 0.47, 0.54, 0.63, 0.71, 0.8, 0.88, 0.9, 0.92, 0.94, 0.96, 0.98];
/** 1.22: the Beyond tiers' fittings on signature parts (molten, plasma, crystal, ultraviolet, white gold). */
const BEYOND_TRIM: Mat[] = ['magma', 'plasma', 'ice', 'uv', 'astral'];
const BEYOND_TRIM_FLAT = ['#ff9a4a', '#9fd8ff', '#ffe6f6', '#c79bff', '#fff1c4'];

/** Drawing context for one signature part: the maker's colours as enamel gradients and the tier's fittings. */
interface SP {
  id: SigId; t: number; band: number; main: string; acc: string; glow: string; trimC: string;
  /** Enamel in colour c: a lit top, the colour, a deep shade. */
  en: (n: string, c: string) => string;
  paint: () => string; accent: () => string; trim: () => string;
}
function sigCtx(k: Ink, id: SigId): SP {
  const [main, acc, glow] = SIGS[id].colors;
  const en = (n: string, c: string) => k.raw(n, lin(k.uid + n, [[0, mix(c, '#ffffff', 0.62)], [0.2, mix(c, '#ffffff', 0.2)], [0.55, c], [1, mix(c, '#000000', 0.62)]]));
  return { id, t: k.t, band: k.band, main, acc, glow, trimC: sigTrimFlat(k.t), en, paint: () => en('pm', main), accent: () => en('pa', acc), trim: () => k.u(sigTrimMat(k.t)) };
}
const pt = (cx: number, cy: number, r: number, a: number) => `${f1(cx + Math.cos(a) * r)} ${f1(cy + Math.sin(a) * r)}`;
const arcD = (cx: number, cy: number, r: number, a0: number, a1: number, sweep = 1) => `M${pt(cx, cy, r, a0)}A${f1(r)} ${f1(r)} 0 0 ${sweep} ${pt(cx, cy, r, a1)}`;
/** Maker lettering along an arc (tyre sidewalls), or straight at (x, y). */
function arcText(k: Ink, n: string, d: string, txt: string, size: number, fill: string, ls = 0.4) {
  k.raw(n, `<path id="${k.uid}${n}" d="${d}"/>`);
  return `<text font-size="${size}" font-weight="900" font-family="${FONT}" fill="${fill}" letter-spacing="${ls}"><textPath href="#${k.uid}${n}" startOffset="50%" text-anchor="middle">${txt}</textPath></text>`;
}
const text = (x: number, y: number, txt: string, size: number, fill: string, ls = 0, extra = '') =>
  `<text x="${f1(x)}" y="${f1(y)}" font-size="${size}" font-weight="900" font-family="${FONT}" fill="${fill}" text-anchor="middle"${ls ? ` letter-spacing="${ls}"` : ''}${extra}>${txt}</text>`;
/** A clearcoat: a soft white sheen over a shape (same geometry, no outline). */
const coat = (k: Ink, shape: string) => shape.replace(/fill="[^"]*"/, `fill="${k.u('sheen')}"`).replace(/ stroke="[^"]*" stroke-width="[^"]*"/, '');

/**
 * Each maker's emblem in a unit box (−1…1), in `fg` with `bg` details: a flame (Kiln), a rotor (Vesper), a shield
 * (Bastion), a halo (Halo), a sunburst (Aurora), a hex (Graphite), a raindrop (Mistral), claw marks (Talon), a cut
 * gem (Silica), a four-point star (Nova), a striped hornet (Hornet), a spiral (Typhoon), twin stars (Gemini), a
 * vortex (Cyclone), a ring of light (Lumina).
 */
function emblemUnit(id: SigId, fg: string, bg: string): string {
  const star4 = (x: number, y: number, r: number, c: string) => { const s = r * 0.26; return `<path d="M${x} ${f1(y - r)}L${f1(x + s)} ${f1(y - s)}L${f1(x + r)} ${y}L${f1(x + s)} ${f1(y + s)}L${x} ${f1(y + r)}L${f1(x - s)} ${f1(y + s)}L${f1(x - r)} ${y}L${f1(x - s)} ${f1(y - s)}Z" fill="${c}"/>`; };
  const sk = (d: string, c: string, w: number) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
  switch (id) {
    case 'kiln6': return `<path d="M0 -1C.55 -.42 .85 .02 .66 .5C.5 .9 -.5 .9 -.66 .5C-.82 .06 -.3 -.2 -.12 -.5C0 -.2 .1 -.1 0 -1Z" fill="${fg}"/><path d="M0 -.05C.28 .22 .35 .45 .22 .62C.1 .76 -.12 .76 -.22 .62C-.34 .44 -.16 .2 0 -.05Z" fill="${bg}"/>`;
    case 'vesper13': { const v = [0, 1, 2].map((i) => -Math.PI / 2 + (i * Math.PI * 2) / 3), R0 = 0.92, S = R0 * Math.sqrt(3);
      return `<path d="M${pt(0, 0, R0, v[0])}A${f1(S)} ${f1(S)} 0 0 1 ${pt(0, 0, R0, v[1])}A${f1(S)} ${f1(S)} 0 0 1 ${pt(0, 0, R0, v[2])}A${f1(S)} ${f1(S)} 0 0 1 ${pt(0, 0, R0, v[0])}Z" fill="${fg}"/><circle r=".3" fill="${bg}"/>`; }
    case 'bastion8': return `<path d="M-.82 -.9H.82V-.1Q.82 .62 0 1Q-.82 .62 -.82 -.1Z" fill="${fg}"/><path d="M-.5 -.55H.5M0 -.55V.58" stroke="${bg}" stroke-width=".26" fill="none"/>`;
    case 'halo6': return `<circle r=".72" fill="none" stroke="${fg}" stroke-width=".34"/><circle r=".26" fill="${fg}"/>`;
    case 'aurora12': { let r = ''; for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; r += `M${pt(0, 0, 0.58, a)}L${pt(0, 0, i % 2 ? 0.86 : 1, a)}`; }
      return `<path d="${r}" stroke="${fg}" stroke-width=".18" stroke-linecap="round"/><circle r=".44" fill="${fg}"/><circle r=".2" fill="${bg}"/>`; }
    case 'graphite': { let p = ''; for (let i = 0; i < 6; i++) p += `${i ? 'L' : 'M'}${pt(0, 0, 0.95, (i / 6) * Math.PI * 2 + Math.PI / 6)}`;
      let q = ''; for (let i = 0; i < 6; i++) q += `${i ? 'L' : 'M'}${pt(0, 0, 0.45, (i / 6) * Math.PI * 2 + Math.PI / 6)}`;
      return `<path d="${p}Z" fill="${fg}"/><path d="${q}Z" fill="${bg}"/>`; }
    case 'mistral': return `<path d="M0 -1Q.78 -.05 .68 .38A.7 .62 0 0 1 -.68 .38Q-.78 -.05 0 -1Z" fill="${fg}"/><path d="M-.32 .3Q-.3 .58 0 .62" stroke="${bg}" stroke-width=".16" fill="none" stroke-linecap="round"/>`;
    case 'talon': return sk('M-.7 -.85Q-.2 -.2 -.62 .9M-.08 -.95Q.4 -.2 -.02 .95M.52 -.85Q.95 -.2 .6 .9', fg, 0.3);
    case 'silica': return `<path d="M0 -1L.82 -.2L0 1L-.82 -.2Z" fill="${fg}"/><path d="M-.82 -.2H.82M-.34 -.2L0 1L.34 -.2" stroke="${bg}" stroke-width=".14" fill="none"/>`;
    case 'nova': return star4(0, 0, 1, fg) + `<circle r=".18" fill="${bg}"/>`;
    case 'hornet': return `<path d="M-.15 -.45Q-.95 -1 -.85 -.35Q-.75 0 -.2 -.15ZM.15 -.45Q.95 -1 .85 -.35Q.75 0 .2 -.15Z" fill="${bg}" opacity=".8"/><ellipse cy=".18" rx=".42" ry=".78" fill="${fg}"/><path d="M-.4 0H.4M-.38 .38H.38" stroke="${bg}" stroke-width=".2"/>`;
    case 'typhoon': return sk('M.08 .02A.16 .16 0 1 1 -.2 -.1A.42 .42 0 0 1 .46 .08A.66 .66 0 0 1 -.4 .58A.92 .92 0 0 1 -.62 -.76', fg, 0.24);
    case 'gemini': return star4(-0.38, -0.3, 0.62, fg) + star4(0.42, 0.36, 0.56, fg);
    case 'cyclone': { let p = ''; for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2; p += `M${pt(0, 0, 0.22, a)}Q${pt(0, 0, 0.75, a + 0.5)} ${pt(0, 0, 0.98, a + 1.5)}`; }
      return sk(p, fg, 0.26) + `<circle r=".22" fill="${fg}"/>`; }
    case 'lumina': { let d = ''; for (let i = 0; i < 8; i++) d += `<circle cx="${f1(Math.cos((i / 8) * Math.PI * 2) * 0.86)}" cy="${f1(Math.sin((i / 8) * Math.PI * 2) * 0.86)}" r=".13" fill="${fg}"/>`;
      return `<circle r=".5" fill="none" stroke="${fg}" stroke-width=".22"/>${d}`; }
  }
}
/** A maker emblem at (x, y), radius r, on a round badge plate (`plate`) with an outline. */
function plateEmblem(id: SigId, x: number, y: number, r: number, plate: string, fg: string, bg: string, sw = 1.3) {
  return C(x, y, r, plate, sw) + `<g transform="translate(${f1(x)} ${f1(y)}) scale(${f1(r * 0.66)})">${emblemUnit(id, fg, bg)}</g>`;
}
/** The emblem alone as a small inline SVG (the tile's corner mark; screens may reuse it). */
const emblemCache = new Map<SigId, string>();
export function sigEmblemSvg(x: SigId): string {
  let s = emblemCache.get(x);
  if (!s) {
    const [main, acc, glow] = SIGS[x].colors;
    const fg = toHsl(main)[2] > 0.6 ? acc : mix(glow, '#ffffff', 0.25);
    s = `<svg viewBox="-1.15 -1.15 2.3 2.3" aria-hidden="true">${emblemUnit(x, fg, main)}</svg>`;
    emblemCache.set(x, s);
  }
  return s;
}

// ---- engines

function sigKiln(k: Ink, s: SP): string {
  const o: string[] = [], brass = s.accent(), ox = s.paint(), dk = mix(s.main, '#000000', 0.55);
  o.push(R(11, 47, 40, 8.5, 2.5, k.u('blk'), 1.8)); // sump
  o.push(R(4, 29, 52, 20, 3.5, ox, 2.2), coat(k, R(4, 29, 52, 9, 3.5, ox, 0))); // the long, low block in oxblood enamel
  o.push(L('M8 31.6h44', '#fff', 1.2, 0.4), L('M8 36.2h44', '#000', 1, 0.25));
  o.push(tube('M7 45.8H47', 3.6, '#5d6369', '#c8ced4', 0.35), L('M12 45.8h.1M20 45.8h.1M28 45.8h.1M36 45.8h.1M44 45.8h.1', '#22262a', 2.2)); // the cast exhaust log and its ports
  o.push(pipe('M7 45.8Q2.5 46 2.5 54', 3.6, '#5d6369'));
  o.push(C(57.5, 40, 4.4, s.trim(), 1.6), C(57.5, 40, 1.5, OL, 0)); // crank pulley
  // the flat finned head: a full-length slab, fins along it
  o.push(R(5.5, 20.5, 49, 9.5, 3, ox, 2));
  for (let i = 0; i < 4; i++) o.push(L(`M8.5 ${f1(22.6 + i * 1.9)}h43`, dk, 0.9), L(`M8.5 ${f1(22 + i * 1.9)}h43`, mix(s.main, '#ffffff', 0.45), 0.5, 0.7));
  // twin downdraft carbs with round brass air filters
  for (const x of [21, 39]) {
    o.push(R(x - 2.8, 10.5, 5.6, 10.5, 1.2, s.trim(), 1.4), L(`M${x - 1.4} 12v7`, '#fff', 0.8, 0.5));
    o.push(E(x, 9.6, 8.4, 3.8, brass, 1.8), E(x, 8.4, 6.4, 2.1, mix(s.acc, '#ffffff', 0.45), 0.9), L(`M${x - 6} 10.6h12`, '#6b3f12', 0.7, 0.6), C(x, 8.1, 1.1, s.trim(), 0.8));
  }
  // six brass plug caps in a row with their leads to a loom
  o.push(R(6.5, 13.4, 47, 2.6, 1.3, '#2a1a12', 1.2));
  for (let i = 0; i < 6; i++) { const x = 9.5 + i * 8.2; o.push(L(`M${f1(x)} 15.6V19`, s.acc, 1.3), R(x - 1.3, 18.2, 2.6, 3, 0.8, brass, 0.9)); }
  // the big brass Kiln oval on the block
  o.push(E(30, 39.6, 10.5, 5.6, brass, 1.6), E(30, 39.6, 8.6, 4, dk, 0), E(30, 39.6, 8.6, 4, 'none', 0).replace('/>', ` stroke="${mix(s.acc, '#ffffff', 0.5)}" stroke-width=".5"/>`));
  o.push(text(30, 41.4, 'KILN', 5, mix(s.acc, '#ffffff', 0.3), 0.3));
  o.push(bolts([[8, 33], [52, 33], [8, 44], [52, 44]], s.trimC));
  return o.join('');
}

function sigVesper(k: Ink, s: SP): string {
  const o: string[] = [], blue = s.paint(), back = s.en('pb', mix(s.main, '#000000', 0.3));
  o.push(R(14, 49, 30, 7, 2.5, k.u('blk'), 1.6)); // oil pan
  o.push(pipe('M16 50Q9 54 3 52', 2.2, s.trimC), E(3, 52, 1.6, 2, OL, 0)); // the slim exhaust
  // two stacked rotor housings: rear housing, centre plate, front housing (rounded peanut shapes)
  o.push(R(18, 13, 40, 31, 13.5, back, 2.1));
  o.push(L('M24 16.4h28', '#fff', 1, 0.3), L('M57 22v16', '#000', 1.2, 0.3));
  o.push(R(14.5, 16.5, 40, 31, 13.5, k.u('pal'), 1.8));
  o.push(R(10, 20.5, 40, 31, 13.5, blue, 2.2), coat(k, R(10, 20.5, 40, 14, 13.5, blue, 0)));
  // the ram-air trumpet on top
  o.push(P('M40 15.5L38.6 9Q37.6 5.2 33.5 4.2H52.5Q48.4 5.2 47.4 9L46 15.5Z', s.trim(), 1.7), E(43, 4.3, 9.4, 1.9, OL, 0), E(43, 4.2, 7.4, 1.1, '#2b3540', 0));
  o.push(L('M39.6 12.5h7', '#fff', 0.9, 0.5));
  // the window onto the rotor
  const wx = 32, wy = 37;
  o.push(C(wx, wy, 10.4, '#0b1426', 1.8));
  const v = [0, 1, 2].map((i) => -Math.PI / 2 + 0.35 + (i * Math.PI * 2) / 3), R0 = 7.6, S = R0 * Math.sqrt(3);
  o.push(P(`M${pt(wx, wy + 0.6, R0, v[0])}A${f1(S)} ${f1(S)} 0 0 1 ${pt(wx, wy + 0.6, R0, v[1])}A${f1(S)} ${f1(S)} 0 0 1 ${pt(wx, wy + 0.6, R0, v[2])}A${f1(S)} ${f1(S)} 0 0 1 ${pt(wx, wy + 0.6, R0, v[0])}Z`, s.trim(), 1.2));
  o.push(C(wx, wy + 0.6, 2.4, '#2a3340', 1), C(wx, wy + 0.6, 0.9, s.glow, 0));
  o.push(C(wx, wy, 10.4, 'none', 0).replace('/>', ` stroke="${s.glow}" stroke-width=".8" opacity=".7"/>`), L(`M${wx - 7} ${wy - 4}a8 8 0 0 1 6-5`, '#fff', 1.4, 0.55));
  // the white "13" roundel, plug leads, pulley
  o.push(C(16.5, 27.5, 5.6, s.accent(), 1.6), C(16.5, 27.5, 4.4, 'none', 0).replace('/>', ` stroke="${s.main}" stroke-width=".7"/>`), text(16.5, 29.9, '13', 6.2, s.main, -0.3));
  o.push(L('M47 26q5-3 6-9M49 31q6-3 7-11', s.glow, 1.3), R(45.5, 24.5, 3, 3, 0.8, s.acc, 0.8), R(47.5, 29.5, 3, 3, 0.8, s.acc, 0.8));
  o.push(C(48, 46, 4.2, s.trim(), 1.5), C(48, 46, 1.4, OL, 0));
  return o.join('');
}

function sigBastion(k: Ink, s: SP): string {
  const o: string[] = [], red = s.accent(), blk = s.paint();
  // eight chrome stub stacks, four out of each side
  for (let i = 0; i < 4; i++) {
    const y = 34 + i * 3.6;
    o.push(tube(`M7 ${f1(y)}L2 ${f1(y - 3.2)}`, 2.3, s.trimC, '#fff', 0.6), tube(`M57 ${f1(y)}L62 ${f1(y - 3.2)}`, 2.3, s.trimC, '#fff', 0.6));
  }
  o.push(vblock(k, 5, 59, blk), coat(k, P('M5 37L10 31H54L59 37V40H5Z', blk, 0)));
  // red crinkle valve covers with BASTION lettering
  const crk = k.raw('ck', `<pattern id="${k.uid}ck" width="1.6" height="1.6" patternUnits="userSpaceOnUse"><circle cx=".5" cy=".5" r=".42" fill="#000" opacity=".28"/><circle cx="1.3" cy="1.2" r=".3" fill="#fff" opacity=".18"/></pattern>`);
  // the blower: a black ribbed case under a polished scoop
  o.push(R(23, 10.5, 18, 15, 2.5, k.u('blk'), 1.9));
  o.push(L('M25.5 13.5h13M25.5 16.5h13M25.5 19.5h13M25.5 22.5h13', s.trimC, 0.9, 0.55));
  o.push(P('M21 11.5L23 2.6Q23.5 1 25.4 1H38.6Q40.5 1 41 2.6L43 11.5Z', s.trim(), 1.9));
  o.push(R(25, 3, 14, 4.8, 1.6, '#0b0d10', 0), L('M26.5 4.4h11M26.5 6.4h11', '#5b636c', 0.7), L('M23.4 9.8h17', '#fff', 1, 0.45));
  for (const [cx, ang] of [[13.2, -8], [50.8, 8]] as const) {
    o.push(`<g transform="translate(${cx} 25) rotate(${ang})">${R(-10.6, -4.6, 21.2, 9.2, 3.6, red, 2)}${R(-10.6, -4.6, 21.2, 9.2, 3.6, crk, 0)}${L('M-8 -2.5H6', '#fff', 1, 0.55)}${text(0, 2.1, 'BASTION', 3.3, '#fff4ea', 0.1)}</g>`);
  }
  // red coil and braided red leads
  o.push(braid('M50 13C55 15 56 18 54 21', s.acc), braid('M48 13C45 15 44 18 42 21', s.acc));
  o.push(R(46.6, 5, 5.2, 8.4, 1.6, red, 1.4), R(47.4, 3.5, 3.6, 2, 0.8, '#191b1e', 1));
  o.push(frontDrive(32, 42, s.trim(), red));
  o.push(plateEmblem('bastion8', 32, 52.4, 3.4, '#121417', s.acc, '#121417', 1.1));
  return o.join('');
}

function sigHalo(k: Ink, s: SP): string {
  const o: string[] = [], teal = s.accent(), fin = k.u('pal'), dk = '#5c636b';
  // heat exchangers under each bank
  o.push(R(6, 49, 15, 6, 2.5, k.u('steel'), 1.6), R(43, 49, 15, 6, 2.5, k.u('steel'), 1.6));
  // the crankcase in the middle
  o.push(R(21, 30, 22, 24, 4, s.paint(), 2), L('M24 44h16', '#000', 1, 0.25));
  // two opposed banks of three finned cylinders, cylinder heads at the ends
  for (const [x0, hx] of [[4, 1.5], [41, 57.5]] as const) {
    o.push(R(x0, 30.5, 19, 19, 2.5, fin, 2));
    for (let i = 0; i < 9; i++) { const x = x0 + 2.2 + i * 1.85; o.push(L(`M${f1(x)} 32v15`, dk, 0.8), L(`M${f1(x + 0.65)} 32v15`, '#ffffff', 0.45, 0.7)); }
    o.push(L(`M${x0 + 1} 36.8h17M${x0 + 1} 43.2h17`, OL, 1.1));
    o.push(R(hx, 29, 5, 22, 2.2, teal, 1.8), L(`M${hx + 1.4} 31v18`, '#fff', 0.8, 0.45));
  }
  // twin teal intake runners up to the plenum
  o.push(tube('M13 31C13 22 16 17 22 15.5', 3.2, s.acc, '#dffcf4', 0.5), tube('M51 31C51 22 48 17 42 15.5', 3.2, s.acc, '#dffcf4', 0.5));
  // the central fan shroud with the ring-shaped Halo emblem
  o.push(R(19, 15, 26, 17, 6, teal, 2), coat(k, R(19, 15, 26, 7, 6, teal, 0)));
  o.push(C(32, 21.5, 10.5, s.trim(), 2), C(32, 21.5, 8.6, '#101418', 1));
  let bl = '';
  for (let i = 0; i < 11; i++) { const a = (i / 11) * Math.PI * 2; bl += `M${pt(32, 21.5, 3, a)}Q${pt(32, 21.5, 6.4, a + 0.3)} ${pt(32, 21.5, 8.2, a + 0.75)}`; }
  o.push(L(bl, '#9aa3ab', 1.2));
  o.push(C(32, 21.5, 4.2, s.trim(), 1.2), `<circle cx="32" cy="21.5" r="2.6" fill="none" stroke="${s.acc}" stroke-width="1.3"/>`, C(32, 21.5, 0.9, s.glow, 0));
  o.push(L('M25 15.6a10 10 0 0 1 9-4', '#fff', 1.3, 0.55));
  return o.join('');
}

function sigAurora(k: Ink, s: SP): string {
  const o: string[] = [], gold = k.u('gold');
  const pearl = k.raw('pl', lin(k.uid + 'pl', [[0, '#ffffff'], [0.32, '#f3f1ea'], [0.52, '#dcd3c3'], [0.68, '#f1ecff'], [0.84, '#e3f6f8'], [1, '#9e978a']]));
  const pc = k.raw('pc', `<pattern id="${k.uid}pc" width="3.4" height="3.4" patternUnits="userSpaceOnUse"><rect width="3.4" height="3.4" fill="#efeae0"/><path d="M0 3.4L3.4 0M-1 1L1 -1M2.4 4.4L4.4 2.4" stroke="#d2cabb" stroke-width="1.1"/></pattern>`);
  o.push(headers(5, -1, 38, k.u('ti'), 2.2));
  o.push(vblock(k, 5, 59, pearl));
  for (const x of [25.5, 29, 32.5, 36, 39.5].map((v) => v - 0.6)) o.push(tube(`M${x} 18V26`, 2.2, s.trimC, '#fff', 0.55));
  // the pearl carbon cover with gold W cam covers and the sunburst
  o.push(R(7, 5, 50, 15, 6.5, pc, 2.2), R(7, 5, 50, 15, 6.5, k.u('sheen'), 0));
  // the gold cam covers, each embossed with the W of the twelve
  for (const x0 of [10, 38]) o.push(R(x0, 8, 16, 9, 3.6, gold, 1.6), L(`M${x0 + 2.5} 10.5l2.6 4.2l2.9-3.4l2.9 3.4l2.6-4.2`, '#8a5a0c', 1.1), L(`M${x0 + 2} 9.4h11`, '#fff', 0.8, 0.6));
  o.push(plateEmblem('aurora12', 32, 12.5, 5, '#fbf7ec', '#c8a34a', '#fff6cf', 1.4));
  // the glowing cyan cell beside it and its orange HV loops
  o.push(pipe('M51 33C52 26 47 24 44 27.5', 2, HV), pipe('M57 33C59 21 49 17 45 21', 2, HV));
  const cell = k.raw('cl', lin(k.uid + 'cl', [[0, '#0a2a36'], [0.5, '#0e4252'], [1, '#062029']], 1, 0));
  o.push(R(47.5, 33, 14, 21, 4, cell, 1.9));
  o.push(R(50, 36, 9, 15, 2.5, s.glow, 0).replace('/>', ' opacity=".35"/>'), R(51.5, 37.5, 6, 12, 2, s.glow, 0));
  o.push(L('M51.5 41.5h6M51.5 45.5h6', '#0e4252', 1), R(51, 31.2, 7, 2.4, 1, gold, 1));
  o.push(frontDrive(30, 42, gold, s.trim()));
  return o.join('');
}

// ---- tires

/** A signature tyre: the back face, the tread band and the front face, with tread marks on the visible band. */
function sigTyre(k: Ink, w: number, RR: number, tread: 'chevron' | 'sipe' | 'grooves' | 'slick' | 'low') {
  const cy = 33, cx = 31 - w / 2, o: string[] = [];
  const rub = k.raw('rb', lin(k.uid + 'rb', [[0, '#4d4843'], [0.38, '#262321'], [1, '#0b0a09']]));
  o.push(C(cx + w, cy, RR, '#141211', 2.2));
  o.push(`<rect x="${f1(cx)}" y="${cy - RR}" width="${w}" height="${2 * RR}" fill="#141211"/>` + L(`M${f1(cx)} ${cy - RR}h${w}M${f1(cx)} ${cy + RR}h${w}`, OL, 2.2));
  let tm = '';
  for (let a = -1.35; a <= 1.36; a += tread === 'sipe' ? 0.13 : 0.22) {
    const x = cx + Math.cos(a) * RR, y = cy + Math.sin(a) * RR;
    if (tread === 'chevron') tm += `M${f1(x + 0.5)} ${f1(y + 1)}L${f1(x + w / 2)} ${f1(y - 1.3)}L${f1(x + w - 0.3)} ${f1(y + 1)}`;
    else if (tread === 'sipe') tm += `M${f1(x + 0.6)} ${f1(y)}l${f1(w - 1)} ${f1(-0.8)}`;
  }
  if (tm) o.push(L(tm, '#020202', tread === 'sipe' ? 0.6 : 1.3), L(tm, '#5d5650', 0.4, 0.5, ' transform="translate(0 -.7)"'));
  if (tread === 'grooves') for (const f of [0.36, 0.68]) o.push(L(arcD(cx + w * f, cy, RR, -1.35, 1.35), '#020202', 1.3));
  if (tread === 'slick' || tread === 'low') o.push(L(arcD(cx + w * 0.55, cy, RR - 0.6, -1.1, 0.5), '#9d958d', 1.4, 0.55));
  o.push(C(cx, cy, RR, rub, 2.2));
  o.push(L(arcD(cx, cy, RR - 3, -2.75, -1.75), '#8d857c', 2.4, 0.75)); // the sidewall's gloss from the top-left light
  return { cx, cy, s: o.join('') };
}
/** Brake disc and a calliper in colour c behind the spokes. */
const brake = (cx: number, cy: number, r: number, c: string) =>
  C(cx, cy, r, '#6e747b', 1) + ring(cx, cy, r - 2.4, '#2a2d31', 1.3, ' stroke-dasharray="1.2 1.8"') + pipe(`M${pt(cx, cy, r - 2, -1.05)}A${f1(r - 2)} ${f1(r - 2)} 0 0 1 ${pt(cx, cy, r - 2, -0.15)}`, 4.2, c);

function sigGraphite(k: Ink, s: SP): string {
  const rim = 16.5, { cx, cy, s: tyre } = sigTyre(k, 6, 26, 'chevron'), o = [tyre];
  o.push(arcText(k, 'tx', arcD(cx, cy, 21.4, -2.7, -0.44), 'GRAPHITE', 4.3, s.acc, 0.5));
  o.push(arcText(k, 'tb', arcD(cx, cy, 23.6, 2.45, 0.69, 0), 'STREET COMP', 2.8, mix(s.acc, '#000000', 0.15), 0.3));
  o.push(C(cx, cy, rim, '#16191c', 2), brake(cx, cy, rim - 1.6, s.acc));
  const gm = k.raw('gm', lin(k.uid + 'gm', [[0, '#7d858e'], [0.5, '#4a5058'], [1, '#2a2e33']]));
  o.push(spokes(6, cx, cy, 4, rim - 1.8, 3.6, gm, -Math.PI / 2));
  let hl = ''; for (let i = 0; i < 6; i++) { const a = -Math.PI / 2 + (i / 6) * Math.PI * 2; hl += `M${pt(cx - 0.5, cy - 0.5, 5, a)}L${pt(cx - 0.5, cy - 0.5, rim - 3, a)}`; }
  o.push(L(hl, '#c4cbd2', 0.7, 0.5));
  o.push(ring(cx, cy, rim - 0.9, OL, 4.2), ring(cx, cy, rim - 0.9, gm, 2.6), ring(cx, cy, rim + 0.2, s.acc, 0.9)); // the lip and its yellow pinstripe
  o.push(L(arcD(cx, cy, rim - 0.9, -2.6, -1.9), s.trimC, 1.2, 0.8));
  o.push(plateEmblem('graphite', cx, cy, 4.6, s.trim(), s.acc, '#2a2d33', 1.4));
  return o.join('');
}

function sigMistral(k: Ink, s: SP): string {
  const rim = 13.5, { cx, cy, s: tyre } = sigTyre(k, 5, 27, 'sipe'), o = [tyre];
  // the white wall with blue wave lettering
  const ww = k.raw('ww', lin(k.uid + 'ww', [[0, '#ffffff'], [0.6, '#e2eaf0'], [1, '#aebdca']]));
  o.push(ring(cx, cy, 19.6, OL, 7.6), ring(cx, cy, 19.6, ww, 6.2));
  o.push(arcText(k, 'tx', arcD(cx, cy, 18.3, -2.75, -0.4), 'MISTRAL', 4, s.acc, 0.6));
  o.push(`<path d="${arcD(cx, cy, 19.8, 0.5, 2.65)}" stroke="${s.acc}" stroke-width=".9" fill="none" stroke-dasharray="3 1.2"/>`, L(arcD(cx, cy, 21.9, 0.6, 2.55), s.glow, 0.7, 0.9));
  // the white turbine-fan wheel with blue-edged vanes
  const wf = k.raw('wf', lin(k.uid + 'wf', [[0, '#ffffff'], [0.55, '#dfe7ee'], [1, '#93a6b8']]));
  o.push(C(cx, cy, rim, wf, 2), C(cx, cy, rim - 2.2, '#1a2633', 0.8));
  let v = '';
  for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; v += `M${pt(cx, cy, 4, a)}Q${pt(cx, cy, 8, a + 0.32)} ${pt(cx, cy, rim - 2.2, a + 0.75)}`; }
  o.push(L(v, s.acc, 2.3), L(v, '#f4f8fb', 1.1));
  o.push(ring(cx, cy, rim - 1, s.trim(), 1.4));
  o.push(C(cx, cy, 4.6, wf, 1.4), `<g transform="translate(${f1(cx)} ${f1(cy)}) scale(2.9)">${emblemUnit('mistral', s.acc, '#ffffff')}</g>`);
  return o.join('');
}

function sigTalon(k: Ink, s: SP): string {
  const rim = 14, { cx, cy, s: tyre } = sigTyre(k, 12, 25, 'grooves'), o = [tyre];
  // the wrinkled soft sidewall
  let wr = '';
  for (let i = 0; i < 22; i++) { const a = (i / 22) * Math.PI * 2 + 0.1; wr += `M${pt(cx, cy, rim + 1.4, a)}Q${pt(cx, cy, rim + 3.6, a + 0.08)} ${pt(cx, cy, rim + 5.6, a - 0.02)}`; }
  o.push(L(wr, '#050505', 1), L(wr, '#6a625a', 0.5, 0.55, ' transform="translate(-.5 -.5)"'));
  o.push(arcText(k, 'tx', arcD(cx, cy, 21.2, -2.75, -0.38), 'TALON', 5, s.acc, 0.9));
  o.push(arcText(k, 'tb', arcD(cx, cy, 22, 2.5, 0.64, 0), 'DRAG RADIAL', 2.7, mix(s.acc, '#000000', 0.2), 0.3));
  // the polished skinny-spoke drag wheel with an orange beadlock ring
  o.push(C(cx, cy, rim, '#121416', 2));
  o.push(spokes(5, cx, cy, 3.2, rim - 2, 1.05, s.trim(), -Math.PI / 2, 0.12), spokes(5, cx, cy, 3.2, rim - 2, 1.05, s.trim(), -Math.PI / 2, -0.12));
  o.push(ring(cx, cy, rim - 1.4, OL, 4), ring(cx, cy, rim - 1.4, s.trim(), 2.6));
  o.push(ring(cx, cy, rim + 0.9, OL, 3.8), ring(cx, cy, rim + 0.9, s.accent(), 2.4));
  let b = ''; for (let i = 0; i < 16; i++) b += `<circle cx="${f1(cx + Math.cos((i / 16) * Math.PI * 2) * (rim + 0.9))}" cy="${f1(cy + Math.sin((i / 16) * Math.PI * 2) * (rim + 0.9))}" r=".55" fill="#fff2e6"/>`;
  o.push(b);
  o.push(C(cx, cy, 3.6, s.trim(), 1.4), C(cx, cy, 1.4, s.acc, 0));
  return o.join('');
}

function sigSilica(k: Ink, s: SP): string {
  const rim = 17, w = 8, { cx, cy, s: tyre } = sigTyre(k, w, 26, 'slick'), o = [tyre];
  // heat shimmer off the tread
  o.push(L(`M${f1(cx + 26 + w + 1.5)} 18q2 3 0 6t0 6t0 6t0 6M${f1(cx + 26 + w + 4)} 24q1.6 2.6 0 5.2t0 5.2t0 5.2`, s.glow, 1, 0.55));
  o.push(ring(cx, cy, 24, OL, 3.2), ring(cx, cy, 24, s.accent(), 1.9)); // the magenta sidewall stripe
  o.push(arcText(k, 'tx', arcD(cx, cy, 19.6, -2.7, -0.44), 'SILICA', 4, '#ffffff', 0.9));
  o.push(L(arcD(cx, cy, 25, -2.6, -1.9), '#fff', 1.1, 0.5)); // the slick's gloss
  // the black centre-lock wheel with thin Y-spokes and a magenta nut
  const bw = k.raw('bw', lin(k.uid + 'bw', [[0, '#5a616a'], [0.4, '#262a30'], [1, '#0c0e10']]));
  o.push(C(cx, cy, rim, '#0d0f11', 2), brake(cx, cy, rim - 1.8, s.acc));
  let y = '';
  for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + (i / 5) * Math.PI * 2; y += `M${pt(cx, cy, 4, a)}L${pt(cx, cy, 9, a)}M${pt(cx, cy, rim - 1.6, a - 0.2)}L${pt(cx, cy, 9, a)}L${pt(cx, cy, rim - 1.6, a + 0.2)}`; }
  o.push(pipe(y, 1.7, bw), L(y, '#8a929b', 0.5, 0.6));
  o.push(ring(cx, cy, rim - 0.8, OL, 3.8), ring(cx, cy, rim - 0.8, bw, 2.4), L(arcD(cx, cy, rim - 0.8, -2.7, -1.9), '#cfd5da', 1, 0.7));
  let hx = ''; for (let i = 0; i < 6; i++) hx += `${i ? 'L' : 'M'}${pt(cx, cy, 4.4, (i / 6) * Math.PI * 2)}`;
  o.push(P(hx + 'Z', s.accent(), 1.4), C(cx, cy, 1.8, s.trim(), 0.8));
  return o.join('');
}

function sigNova(k: Ink, s: SP): string {
  const rim = 20, { cx, cy, s: tyre } = sigTyre(k, 7, 26, 'low'), o = [tyre];
  o.push(L(arcD(cx, cy, 23, -2.5, -0.7), s.acc, 0.9, 0.9, ' stroke-dasharray="2.4 1 .8 1"'));
  // the carbon monoblock
  const cb = k.raw('cb', `<pattern id="${k.uid}cb" width="3.2" height="3.2" patternUnits="userSpaceOnUse"><rect width="3.2" height="3.2" fill="#121624"/><path d="M0 3.2L3.2 0M-1 1L1 -1M2.2 4.2L4.2 2.2" stroke="#2f2a4e" stroke-width="1.1"/></pattern>`);
  o.push(C(cx, cy, rim, cb, 2), C(cx, cy, rim, k.u('sheen'), 0));
  // the aero disc carved into five violet turbine blades
  const vi = s.accent();
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i / 5) * Math.PI * 2;
    o.push(P(`M${pt(cx, cy, 5, a)}Q${pt(cx, cy, 12, a + 0.25)} ${pt(cx, cy, rim - 2.2, a + 0.95)}L${pt(cx, cy, rim - 2.2, a + 1.3)}Q${pt(cx, cy, 10, a + 0.75)} ${pt(cx, cy, 5, a + 0.62)}Z`, vi, 1.2));
    o.push(L(`M${pt(cx, cy, 6, a + 0.12)}Q${pt(cx, cy, 12, a + 0.37)} ${pt(cx, cy, rim - 3, a + 1.02)}`, s.glow, 0.7, 0.8));
  }
  // the glowing violet lip
  o.push(ring(cx, cy, rim, s.glow, 3.2, ' opacity=".35"'), ring(cx, cy, rim - 0.3, s.glow, 1.1));
  o.push(C(cx, cy, 6.4, s.trim(), 1.4), C(cx, cy, 5, '#0e1420', 0.8), `<g transform="translate(${f1(cx)} ${f1(cy)}) scale(4)">${emblemUnit('nova', s.glow, '#0e1420')}</g>`);
  return o.join('');
}

// ---- turbos

function sigHornet(k: Ink, s: SP): string {
  const o: string[] = [], cx = 28, cy = 35, r = 17;
  const hz = k.raw('hz', `<pattern id="${k.uid}hz" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(40)"><rect width="5" height="5" fill="${s.main}"/><rect width="2.4" height="5" fill="${s.acc}"/></pattern>`);
  const sh = k.raw('sh', lin(k.uid + 'sh', [[0, '#ffffff', 0.35], [0.45, '#ffffff', 0], [0.7, '#000000', 0.1], [1, '#000000', 0.45]]));
  // the outlet pipe and its yellow coupler
  o.push(tube('M51 20.5H55Q59 20.5 59 16V6', 4.2, '#24272b', '#8a9199', 0.4), R(55.8, 8, 6.4, 4.2, 1.4, s.paint(), 1.3));
  o.push(C(cx - 8, cy + 10, 10, k.u('blk'), 2)); // turbine housing
  o.push(P(volute(cx, cy, r), hz, 2.2), P(volute(cx, cy, r), sh, 0));
  o.push(R(cx + r + 5, cy - r - 2.5, 4, r * 0.3 + 5, 1.2, s.paint(), 1.4));
  // the centre section's ball-bearing ring
  o.push(C(cx, cy, r * 0.62, s.trim(), 1.8));
  let b = ''; for (let i = 0; i < 12; i++) b += `<circle cx="${f1(cx + Math.cos((i / 12) * Math.PI * 2) * r * 0.535)}" cy="${f1(cy + Math.sin((i / 12) * Math.PI * 2) * r * 0.535)}" r=".75" fill="#fff" stroke="${OL}" stroke-width=".35"/>`;
  o.push(b);
  // the short black inlet behind a mesh guard
  const mesh = k.raw('ms', `<pattern id="${k.uid}ms" width="1.7" height="1.7" patternUnits="userSpaceOnUse"><rect width="1.7" height="1.7" fill="#0b0c0e"/><path d="M0 0H1.7M0 0V1.7" stroke="#8c949c" stroke-width=".5"/></pattern>`);
  o.push(C(cx, cy, r * 0.44, '#191a1c', 1.6), C(cx, cy, r * 0.36, mesh, 0.9), L(`M${cx - 3.4} ${cy - 2.6}a4.5 4.5 0 0 1 4-2`, '#fff', 0.9, 0.6));
  // the hornet emblem on a black plate
  o.push(plateEmblem('hornet', 9, 14, 6.2, '#151515', s.main, '#151515', 1.4));
  return o.join('');
}

function sigTyphoon(k: Ink, s: SP): string {
  const o: string[] = [], cx = 26, cy = 35, r = 20;
  const gun = k.raw('gn', lin(k.uid + 'gn', [[0, '#a7b0bd'], [0.35, '#5b6575'], [0.7, s.main], [1, '#1b2028']]));
  // the thick cyan charge pipe
  o.push(tube('M49 18H55Q60 18 60 23V48', 5.4, s.acc, '#d9f6ff', 0.5), R(56.6, 26, 6.8, 4, 1.4, s.trim(), 1.3), R(56.6, 40, 6.8, 4, 1.4, s.trim(), 1.3));
  o.push(C(cx - 9, cy + 11, 10.5, k.u('steel'), 2));
  o.push(P(volute(cx, cy, r), gun, 2.4));
  // brushed spiral lines following the housing
  let sp = '';
  for (const f of [0.8, 0.9]) { sp += `M${pt(cx, cy, r * f, -1.2)}`; for (let i = 1; i <= 16; i++) { const a = -1.2 + (i / 16) * 4.4; sp += `L${pt(cx, cy, r * (f + 0.06 * (i / 16)), a)}`; } }
  o.push(L(sp, '#e3e9ef', 0.6, 0.45));
  o.push(R(cx + r + 5, cy - r - 2.5, 4, r * 0.3 + 5, 1.2, s.trim(), 1.4));
  o.push(C(cx, cy, r * 0.62, gun, 1.9));
  // the huge cyan-anodised inlet
  const cy2 = k.raw('cy', lin(k.uid + 'cy', [[0, '#d6f6ff'], [0.4, s.acc], [1, '#0d5c78']]));
  o.push(ring(cx, cy, r * 0.5, OL, 5.6), ring(cx, cy, r * 0.5, cy2, 4));
  const ri = r * 0.4;
  o.push(C(cx, cy, ri, '#0d1116', 1.2));
  let q = '';
  for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; q += `M${f1(cx)} ${f1(cy)}Q${pt(cx, cy, ri * 0.7, a + 0.5)} ${pt(cx, cy, ri, a + 0.9)}`; }
  o.push(L(q, s.glow, 1.2), C(cx, cy, 2.2, '#e9eef2', 0.8));
  o.push(L(arcD(cx, cy, r * 0.5, -2.7, -1.6), '#fff', 1.2, 0.7));
  // the big blow-off valve on the outlet
  o.push(R(37, 4, 11, 10.5, 3, s.trim(), 1.8), R(38.8, 1.6, 7.4, 3.6, 1.4, s.accent(), 1.3), L('M39 8h7', '#000', 0.8, 0.3), R(40.5, 13.5, 4, 3.5, 0.5, '#2a3038', 1.1));
  o.push(plateEmblem('typhoon', 10, 12, 5, '#1b2028', s.acc, '#1b2028', 1.3));
  return o.join('');
}

function sigGemini(k: Ink, s: SP): string {
  const o: string[] = [], cx = 31, cy = 31, r = 16.5, green = s.accent();
  // the twin scrolls (one green, one white) and the Y-pipe that joins them
  o.push(pipe('M12 49L19 56.5M28 52L22 56.5M20.5 57V63', 3.4, s.trimC));
  o.push(C(13, 45, 8, green, 2), C(13, 45, 4, '#0f1a14', 1), C(27.5, 49, 8, s.paint(), 2), C(27.5, 49, 4, '#151a1e', 1));
  o.push(L('M8.5 40.5a6 6 0 0 1 6-2.5M23 44.5a6 6 0 0 1 6-2.5', '#fff', 1, 0.6));
  o.push(P(volute(cx, cy, r), k.u('pal'), 2.2), P(volute(cx, cy, r), k.u('sheen'), 0));
  o.push(R(cx + r + 5, cy - r - 2.5, 4, r * 0.3 + 5, 1.2, green, 1.4));
  o.push(C(cx, cy, r * 0.6, s.trim(), 1.8), ring(cx, cy, r * 0.47, green, 1.8));
  // the green compressor wheel
  const ri = r * 0.4;
  o.push(C(cx, cy, ri, '#0c1510', 1.3));
  let q = '';
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; q += `M${f1(cx)} ${f1(cy)}Q${pt(cx, cy, ri * 0.7, a + 0.5)} ${pt(cx, cy, ri, a + 0.9)}`; }
  o.push(L(q, s.glow, 1.4), C(cx, cy, 1.9, green, 0.7));
  o.push(L(arcD(cx, cy, r * 0.82, -2.75, -1.75), '#fff', 1.5, 0.6));
  // the twin-star badge
  o.push(R(43, 41, 15, 9, 3, '#13201a', 1.4), `<g transform="translate(50.5 45.5) scale(3.6)">${emblemUnit('gemini', '#ffffff', '#13201a')}</g>`, `<g transform="translate(52 47) scale(1.6)">${emblemUnit('nova', s.glow, '#13201a')}</g>`);
  return o.join('');
}

function sigCyclone(k: Ink, s: SP): string {
  const o: string[] = [], pu = s.accent();
  // the belt over the pulley, running down to the crank
  o.push(pipe('M2.6 27L4.6 52M15.4 27L13.4 52', 2.2, mix(s.acc, '#000000', 0.25)), C(9, 52, 5, '#1a1420', 1.8), ring(9, 52, 3.8, mix(s.acc, '#000000', 0.25), 2.2), C(9, 52, 1.6, s.trimC, 0.8));
  // the ribbed polished case
  o.push(R(13, 12, 44, 30, 5.5, k.u('pal'), 2.2), coat(k, R(13, 12, 44, 10, 5.5, '#fff', 0)));
  o.push(L('M18 14.8h34M18 17.4h34M18 20h34', '#5d6a76', 0.8, 0.8), L('M18 14.1h34M18 16.7h34M18 19.3h34', '#fff', 0.5, 0.8));
  o.push(bolts([[16.5, 15.5], [53.5, 15.5], [16.5, 38.5], [53.5, 38.5]], '#3b444d'));
  // the window onto the two helical rotors
  o.push(R(18.5, 22, 33, 15, 3, '#0d1014', 1.6));
  let h1 = '', h2 = '';
  for (let x = 20.5; x < 50; x += 2.6) { h1 += `M${f1(x)} 23.6l2.4 5.4`; h2 += `M${f1(x + 2.4)} 30l-2.4 5.4`; }
  o.push(R(19.8, 23.4, 30.4, 5.8, 2.6, s.trim(), 0.8), L(h1, '#59626c', 1), R(19.8, 29.8, 30.4, 5.8, 2.6, mix(s.acc, '#ffffff', 0.35), 0.8), L(h2, mix(s.acc, '#000000', 0.45), 1));
  o.push(L('M21 24.5l7 10M30 24.5l3 4.4', '#fff', 1, 0.35));
  // the purple snout and the pulley with its belt
  o.push(P('M13.5 19L6 22V31L13.5 35Z', pu, 1.8));
  o.push(C(9, 26.5, 7, '#1a1420', 1.8), ring(9, 26.5, 5.6, pu, 2.6), C(9, 26.5, 3.4, s.trim(), 1.2), C(9, 26.5, 1, OL, 0));
  // the purple inlet facing out, with its throttle blade
  o.push(R(13, 41, 44, 6, 2.5, k.u('blk'), 1.8));
  o.push(C(47, 47, 10, pu, 2), ring(47, 47, 8.4, mix(s.acc, '#ffffff', 0.4), 0.8), C(47, 47, 6.6, '#0e0b14', 1.2));
  o.push(L('M42.5 51.4L51.5 42.6', s.trimC, 1.8), C(47, 47, 1.4, s.trimC, 0.6), L('M40.5 42a8 8 0 0 1 6-4', '#fff', 1.2, 0.6));
  o.push(plateEmblem('cyclone', 26, 47, 4.6, '#1a1420', s.glow, '#1a1420', 1.3));
  return o.join('');
}

function sigLumina(k: Ink, s: SP): string {
  const o: string[] = [], cx = 33, cy = 31, r = 16.5;
  const wh = k.raw('wh', lin(k.uid + 'wh', [[0, '#ffffff'], [0.45, '#eef1f6'], [0.75, '#c3cbd6'], [1, '#8a94a3']]));
  // the slim orange HV cable
  o.push(pipe('M8 44C2 36 4 22 13 17', 1.6, HV), R(11, 13.5, 5.5, 5, 1.4, '#2a2f36', 1.1));
  // the electric motor pod on the shaft, its coil rings lit teal
  o.push(R(4, 40, 24, 15, 6, '#1e232a', 2), coat(k, R(4, 40, 24, 6, 6, '#fff', 0)));
  for (const x of [10, 15, 20]) o.push(L(`M${x} 41.5v12`, s.acc, 3.2, 0.35), L(`M${x} 41.5v12`, s.glow, 1.3));
  o.push(R(26, 43, 6, 9, 1.5, s.trim(), 1.3));
  o.push(P(volute(cx, cy, r), wh, 2.2));
  o.push(R(cx + r + 5, cy - r - 2.5, 4, r * 0.3 + 5, 1.2, s.trim(), 1.4));
  o.push(C(cx, cy, r * 0.6, wh, 1.8));
  // the lit teal inlet
  const ri = r * 0.4;
  const lit = k.raw('lt', rad(k.uid + 'lt', [[0, '#e8fffc', 1], [0.5, s.glow, 1], [1, s.acc, 1]]));
  o.push(ring(cx, cy, ri + 1.3, s.glow, 3.4, ' opacity=".45"'), C(cx, cy, ri, lit, 1.4));
  let q = '';
  for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; q += `M${f1(cx)} ${f1(cy)}Q${pt(cx, cy, ri * 0.7, a + 0.5)} ${pt(cx, cy, ri, a + 0.9)}`; }
  o.push(L(q, '#0a5e58', 1.1), C(cx, cy, 1.6, '#ffffff', 0));
  o.push(L(arcD(cx, cy, r * 0.82, -2.75, -1.75), '#fff', 1.5, 0.8));
  // the ring-of-light badge
  o.push(plateEmblem('lumina', 48, 46, 5.2, '#1e232a', s.glow, '#1e232a', 1.3));
  return o.join('');
}

const SIG_DRAW: Record<SigId, (k: Ink, s: SP) => string> = {
  kiln6: sigKiln, vesper13: sigVesper, bastion8: sigBastion, halo6: sigHalo, aurora12: sigAurora,
  graphite: sigGraphite, mistral: sigMistral, talon: sigTalon, silica: sigSilica, nova: sigNova,
  hornet: sigHornet, typhoon: sigTyphoon, gemini: sigGemini, cyclone: sigCyclone, lumina: sigLumina,
};

/** The maker's light behind a signature part: a glow that brightens with the tier, rays from T7, prism rays at T10. */
function sigBacklight(k: Ink, s: SP): string {
  const t = k.t, g = k.raw('sg', rad(k.uid + 'sg', [[0, s.glow, 1], [0.5, s.glow, 0.34], [1, s.glow, 0]]));
  let o = `<circle cx="32" cy="34" r="31" fill="${g}" opacity="${SIG_GLOW[t]}"/>`;
  // Sport tiers and up: an orbit ring in the maker's accent (dashed at T4–6, solid and doubled from T9)
  if (t >= 4) o += ring(32, 34, 29.5, t >= 9 ? s.glow : s.acc, t >= 7 ? 1.1 : 0.9, ` opacity="${f1(0.35 + (t - 4) * 0.07)}"${t <= 6 ? ' stroke-dasharray="5 2.5"' : ''}`);
  if (t >= 9) o += ring(32, 34, 31.2, s.glow, 0.6, ' opacity=".5"');
  if (t >= 7) {
    const n = t >= 9 ? 16 : 12;
    let p = '';
    const tr = Math.min(t, 10);
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + 0.2; p += `M${pt(32, 34, i % 2 ? 23 : 21, a)}L${pt(32, 34, 28 + (tr - 7) + (i % 2 ? 0 : 2), a)}`; }
    o += `<path d="${p}" stroke="${t === 10 ? k.u('prism') : s.glow}" stroke-width="${t >= 9 ? 2 : 1.6}" stroke-linecap="round" opacity="${f1(0.3 + (tr - 7) * 0.1)}"/>`;
  }
  // 1.22 Beyond tiers: the tier's own light joins the maker's (embers, arcs, beams, the dark halo, the starfield)
  if (t > 10) o += beyondFx(k);
  return o;
}
/** The aura (a soft halo in the maker's glow round the silhouette) and the rim light on its lower-right edge. */
function sigFilter(k: Ink, s: SP): string {
  const t = k.t;
  return k.raw('fx', `<filter id="${k.uid}fx" x="-.15" y="-.15" width="1.3" height="1.3" color-interpolation-filters="sRGB"><feMorphology in="SourceAlpha" operator="dilate" radius="${f1(0.5 + t * 0.07)}"/><feGaussianBlur stdDeviation="${f1(1 + t * 0.09)}" result="b"/><feFlood flood-color="${s.glow}" flood-opacity="${f1(0.5 + t * 0.045)}"/><feComposite in2="b" operator="in" result="a"/><feOffset in="SourceAlpha" dx="-1" dy="-1" result="o"/><feComposite in="SourceAlpha" in2="o" operator="out" result="e"/><feFlood flood-color="${mix(s.glow, '#ffffff', 0.3)}" flood-opacity=".85"/><feComposite in2="e" operator="in" result="r"/><feMerge><feMergeNode in="a"/><feMergeNode in="SourceGraphic"/><feMergeNode in="r"/></feMerge></filter>`);
}
/** Prototype-tier sparkle: two glints in the maker's glow (T9+). */
const sigSparkle = (k: Ink, s: SP) => (k.t >= 9 ? glint(8, 13, 3.6, mix(s.glow, '#ffffff', 0.5)) + glint(57, 52, 2.8, s.glow, 0.9) : '');

// ---------------------------------------------------------------- quality

/** Diamond (Polished) and five-point star (Mint), centred on (x, y), radius r. Shapes differ, not only colours. */
export function qualityGlyph(q: Quality, x: number, y: number, r: number, stroke = OL): string {
  if (q === 'std') return '';
  if (q === 'polished') {
    const w = r * 0.78;
    return `<path d="M${x} ${f1(y - r)}L${f1(x + w)} ${y}L${x} ${f1(y + r)}L${f1(x - w)} ${y}Z" fill="#f4f8fb" stroke="${stroke}" stroke-width="1.2" stroke-linejoin="round"/><path d="M${f1(x - w)} ${y}H${f1(x + w)}M${x} ${f1(y - r)}L${f1(x - w * 0.35)} ${y}L${x} ${f1(y + r)}" stroke="#8796a5" stroke-width=".8" fill="none"/>`;
  }
  let p = '';
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5; const rr = i % 2 ? r * 0.45 : r; p += `${i ? 'L' : 'M'}${f1(x + Math.cos(a) * rr)} ${f1(y + Math.sin(a) * rr)}`; }
  return `<path d="${p}Z" fill="${GOLD}" stroke="${stroke}" stroke-width="1.2" stroke-linejoin="round"/>`;
}

/** A four-point glint. */
const glint = (x: number, y: number, r: number, fill: string, op = 1) => {
  const s = r * 0.22;
  return `<path d="M${x} ${f1(y - r)}L${f1(x + s)} ${f1(y - s)}L${f1(x + r)} ${y}L${f1(x + s)} ${f1(y + s)}L${x} ${f1(y + r)}L${f1(x - s)} ${f1(y + s)}L${f1(x - r)} ${y}L${f1(x - s)} ${f1(y - s)}Z" fill="${fill}"${op < 1 ? ` opacity="${op}"` : ''}/>`;
};

/**
 * What quality adds to the art itself: a mirror sweep masked to the part's own silhouette (white for Polished, warm
 * gold for Mint) and glints on top (one white glint; three gold sparkles). Standard stays matte.
 */
function finish(k: Ink, q: Quality, artId: string): string {
  if (q === 'std') return '';
  const mint = q === 'mint';
  let s = '';
  if (!k.flat) {
    const sw = k.raw('sw', lin(k.uid + 'sw', mint
      ? [[0, '#fff3b8', 0], [0.42, '#fff3b8', 0.85], [0.5, '#ffffff', 0.95], [0.58, '#ffd75e', 0.7], [1, '#ffd75e', 0]]
      : [[0, '#ffffff', 0], [0.4, '#ffffff', 0.8], [0.5, '#ffffff', 0.95], [0.6, '#dff1ff', 0.6], [1, '#ffffff', 0]], 1, 0));
    const mk = k.raw('mk', `<mask id="${k.uid}mk" mask-type="alpha" style="mask-type:alpha"><use href="#${artId}"/></mask>`);
    s += `<g mask="${mk}"><path d="M6 64L28 0H42L20 64Z" fill="${sw}" opacity="${mint ? 0.5 : 0.42}"/><path d="M27 64L49 0H53L31 64Z" fill="${sw}" opacity=".32"/>${mint ? `<rect width="64" height="64" fill="#ffc933" opacity=".08"/>` : ''}</g>`;
  }
  if (mint) s += glint(11, 29, 5, GOLD) + glint(53, 37, 4, '#fff1b0') + glint(36, 6, 2.6, GOLD, 0.9);
  else s += glint(52, 29, 4.6, '#ffffff');
  return s;
}

export interface PartSvgOpts {
  /** Draw the tier numeral and quality mark inside the art (for places without an HTML tile). */
  badge?: boolean;
  /** 1.21: a signature part's id: its own drawing in place of the family's ladder art. */
  x?: SigId;
}
/** A valid signature id or nothing (anything else draws the plain part). */
const sigOf = (x: unknown): SigId | undefined => (isSigId(x) ? x : undefined);

let uidN = 0;
function buildSvg(f: Family, t: number, q: Quality, uid: string, badge: boolean, standalone: boolean, flat = false, x?: SigId): string {
  const k = tierIdx(t);
  const sx = flat ? undefined : sigOf(x);
  const ink = new Ink(uid, k, FAMILIES[f].color, flat, !!sx);
  const sp = sx ? sigCtx(ink, sx) : undefined;
  const s = SCALE[k];
  const artId = `${uid}art`;
  const art = sx && sp ? SIG_DRAW[sx](ink, sp) + (k === 10 ? crown(ink, 32, -1) : k > 10 ? ornament(ink, 32, -1) : '') : DRAW[f](ink);
  const shadow = flat ? '' : `<ellipse cx="32" cy="59" rx="${f1(24 * s)}" ry="3.6" fill="${ink.u('shadow')}"/>`;
  let body = `<g${flat ? '' : ` id="${artId}"`} transform="translate(32 34) scale(${s}) translate(-32 -34)">${art}</g>`;
  if (sp) body = `<g filter="${sigFilter(ink, sp)}">${body}</g>`; // the maker's aura and rim light round the silhouette
  const back = sp ? sigBacklight(ink, sp) : backlight(ink);
  const fin = finish(ink, q, artId) + (sp ? sigSparkle(ink, sp) : '');
  let b = '';
  if (badge) {
    const wide = k >= 10;
    b = `<rect x="0.5" y="0.5" width="${wide ? 25 : 17}" height="19" rx="5" fill="#0d1116" stroke="${METAL[k]}" stroke-width="2"/><text x="${wide ? 13 : 9}" y="15.5" text-anchor="middle" font-size="16" font-weight="900" fill="#fff" font-family="system-ui,sans-serif">${k}</text>`
      + qualityGlyph(q, 56, 8, 7.5);
  }
  return `<svg${standalone ? ' xmlns="http://www.w3.org/2000/svg"' : ''} viewBox="0 0 64 64"${standalone ? ' width="64" height="64"' : ' aria-hidden="true" class="part-art"'}>${ink.defs()}${back}${shadow}${body}${fin}${b}</svg>`;
}

/** A part illustration as inline SVG. Signature kept stable for other screens: `partSvg(family, tier, quality)`. */
export function partSvg(f: Family, t: number, q: Quality, opts: PartSvgOpts = {}): string {
  // inline SVGs share the document's id space: give each its own gradient ids
  return buildSvg(f, t, q, `i${uidN = (uidN + 1) % 1e6}`, !!opts.badge, false, false, opts.x);
}

/**
 * The cache key of a part's art: one image per family, tier and quality (vector: the browser rasterises per size and
 * DPR), and per signature part: a signature never shares an image with a plain part.
 */
export const partArtKey = (f: Family, t: number, q: Quality, x?: SigId) => { const sx = sigOf(x); return `${f}:${tierIdx(t)}:${q}${sx ? `:${sx}` : ''}`; };
const urlCache = new Map<string, string>();
/**
 * The cached data URL of a part's art. Each image is its own document, so ids never clash and a hidden copy elsewhere
 * can never blank it out.
 */
export function partArtUrl(f: Family, t: number, q: Quality, x?: SigId): string {
  const key = partArtKey(f, t, q, x);
  let u = urlCache.get(key);
  if (!u) {
    u = 'data:image/svg+xml,' + buildSvg(f, t, q, 'a', false, true, false, sigOf(x)).replace(/"/g, "'").replace(/[%#<>]/g, encodeURIComponent);
    urlCache.set(key, u);
    // decode ahead so the first tile of a new part never paints blank for a frame
    if (typeof Image !== 'undefined') { const im = new Image(); im.src = u; }
  }
  return u;
}

// Raster cache: the vector art costs a rasterisation per tile on every board paint, so tiles use a bitmap of it,
// drawn once per part and device pixel ratio (`partRasterPx`) and kept as a blob URL. Until a bitmap is ready a tile
// shows the vector (same picture), and the bitmap replaces it in place, decoded first, so nothing flickers.
const rasterUrl = new Map<string, string>();
const rasterBusy = new Set<string>();
let rasterQueue: Promise<void> = Promise.resolve();
/** Bitmap size for tile art: 80 CSS px (the largest tile art) at the screen's pixel ratio, in 16 px steps, ≤ 240. */
export function partRasterPx(): number {
  const d = typeof devicePixelRatio === 'number' && devicePixelRatio > 0 ? devicePixelRatio : 1;
  return Math.min(240, Math.max(64, Math.round((80 * Math.min(3, d)) / 16) * 16));
}
function rasterize(key: string, svg: string, px: number) {
  const rk = `${key}@${px}`;
  if (rasterBusy.has(rk) || typeof document === 'undefined' || typeof Image === 'undefined' || typeof URL?.createObjectURL !== 'function') return;
  rasterBusy.add(rk);
  rasterQueue = rasterQueue.then(async () => {
    try {
      const im = new Image(); im.src = svg; await im.decode();
      const cv = document.createElement('canvas'); cv.width = cv.height = px;
      const ctx = cv.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(im, 0, 0, px, px);
      const blob = await new Promise<Blob | null>((res) => cv.toBlob(res, 'image/png'));
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const ready = new Image(); ready.src = url; await ready.decode();
      rasterUrl.set(rk, url);
      for (const img of document.querySelectorAll<HTMLImageElement>(`img.part-art[data-art="${key}"]`)) img.src = url;
    } catch { /* keep the vector */ }
  });
}
/** The art a tile shows: the cached bitmap at this screen's pixel ratio once drawn, the cached vector until then. */
export function partTileArtUrl(f: Family, t: number, q: Quality, x?: SigId): string {
  const key = partArtKey(f, t, q, x), px = partRasterPx();
  const r = rasterUrl.get(`${key}@${px}`);
  if (r) return r;
  const svg = partArtUrl(f, t, q, x);
  rasterize(key, svg, px);
  return svg;
}

const iconCache = new Map<Family, string>();
/** The family's look at a neutral tier (pickers, empty slots): inline SVG with flat fills and no ids, cached. */
export function familyIcon(f: Family): string {
  let s = iconCache.get(f);
  if (!s) {
    // flat fills, no ids: the same icon can sit in several views (some hidden) without one blanking another
    s = buildSvg(f, 5, 'std', 'F', false, false, true);
    iconCache.set(f, s);
  }
  return s;
}

/** Short quality label used beside the tier ("Polished", "Mint"); empty for standard parts. */
export const qualityName = (q: Quality) => (q === 'mint' ? 'Mint' : q === 'polished' ? 'Polished' : '');

const ribbonCache = new Map<Quality, string>();
function ribbon(q: Quality): string {
  if (q === 'std') return '';
  let s = ribbonCache.get(q);
  if (!s) {
    // the frame finish (chrome ring / gold ring with a shimmer) and the corner tag with its glyph
    s = `<span class="qfx" aria-hidden="true"></span><span class="qtag" aria-hidden="true"><svg viewBox="0 0 16 16">${qualityGlyph(q, 8, 8, 6.4)}</svg><b>${q === 'mint' ? 'MINT' : 'POL'}</b></span>`;
    ribbonCache.set(q, s);
  }
  return s;
}

/** A signature tile's own layers: the holographic maker frame (with its slow glint) and the emblem tab. */
const sigBitsCache = new Map<SigId, string>();
function sigBits(x: SigId): string {
  let s = sigBitsCache.get(x);
  if (!s) {
    s = `<span class="sigfx" aria-hidden="true"></span><span class="sigtag" aria-hidden="true">${sigEmblemSvg(x)}</span>`;
    sigBitsCache.set(x, s);
  }
  return s;
}

/**
 * A complete part tile (art, tier numeral, quality frame and tag, family dot) as HTML, shared by the bench, the
 * equipment strip, the spare rack, the shelf and the fit views so a part looks the same wherever it is. `extra` adds
 * classes. 1.21: `x` makes it a signature tile (class `sig sig-<id>`, the maker's colours as --sg1/2/3, its own art,
 * a holographic frame and the emblem tab); the quality frame and tag still sit on top.
 */
export function partTileHtml(f: Family, t: number, q: Quality, extra = '', label = '', x?: SigId): string {
  const k = tierIdx(t), sx = sigOf(x), sd = sx ? SIGS[sx] : undefined;
  const aria = label || `${sd ? `${sd.name}, T${k}` : `T${k} ${FAMILIES[f].name}`}${q !== 'std' ? `, ${qualityName(q)}` : ''}`;
  const sigCls = sx ? ` sig sig-${sx}` : '', sigVars = sd ? `;--sg1:${sd.colors[0]};--sg2:${sd.colors[1]};--sg3:${sd.colors[2]}` : '';
  // 1.22 Beyond tiers: `tx t<k>` and a tier layer (.bfx) under the art
  const tierCls = k === 10 ? ' t10' : k > 10 ? ` tx t${k}` : '';
  return `<div class="part q-${q} fam-${f} tb-${bandOf(k)}${tierCls}${sigCls}${extra ? ` ${extra}` : ''}" style="--metal:${METAL[k]};--fam:${FAMILIES[f].color}${sigVars}" aria-label="${aria}">${k > 10 ? '<span class="bfx" aria-hidden="true"></span>' : ''}<img class="part-art" src="${partTileArtUrl(f, k, q, sx)}" data-art="${partArtKey(f, k, q, sx)}" alt="" draggable="false"><span class="tier" aria-hidden="true">${k}</span>${sx ? sigBits(sx) : ''}${ribbon(q)}<span class="fam" aria-hidden="true"></span></div>`;
}
