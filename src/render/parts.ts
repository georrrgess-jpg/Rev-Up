import { FAMILIES, Family, Quality } from '../data/tables';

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
// Quality is never only a tint: Standard is matte; Polished adds a mirror sweep across the part itself (masked to its
// silhouette) and a white glint; Mint a warm gold sweep and gold sparkles. The tile adds the frame and the glyph
// (diamond = Polished, star = Mint; src/ui/css/parts.css).
//
// Performance: every (family, tier, quality) is drawn once and cached as a self-contained SVG data URL; tiles use it
// in an <img>, so a board cell is one image node, the browser keeps one raster per size and device pixel ratio, and
// gradient ids never clash between tiles.

/** Tier identity colour (index = tier): iron, copper, blue steel, gold, chrome, teal titanium, violet, crimson, plasma, prism. */
export const METAL = ['#000', '#8d8478', '#c0763e', '#7fa7c9', '#e5b94c', '#eef1f4', '#4fd1ad', '#c58cff', '#ff6b7d', '#8af6ff', '#ffffff'];
export const METAL_DARK = ['#000', '#4c463f', '#6a3d1d', '#33536e', '#8a6418', '#6f7c8c', '#1d6b56', '#5a2f8f', '#7a1626', '#155e74', '#8a8f99'];
/** Short material name per tier, for labels and accessibility. */
export const MATERIAL = ['', 'Iron', 'Copper', 'Blue steel', 'Gold', 'Chrome', 'Titanium', 'Violet alloy', 'Carbon', 'Plasma', 'Prism'];
/** Tier bands: the build class a tier belongs to (index = band 1–4). */
export const TIER_BAND = ['', 'Street', 'Sport', 'Race', 'Prototype'];

const tierIdx = (t: number) => Math.max(1, Math.min(10, Math.round(t)));
export const metalFor = (t: number) => METAL[tierIdx(t)];
export const metalDarkFor = (t: number) => METAL_DARK[tierIdx(t)];
/** Band 1–4 for a tier: 1 Street (T1–3), 2 Sport (T4–6), 3 Race (T7–8), 4 Prototype (T9–10). */
export const bandOf = (t: number) => { const k = tierIdx(t); return k <= 3 ? 1 : k <= 6 ? 2 : k <= 8 ? 3 : 4; };

/** How large the part is drawn per tier (presence grows with the tier). */
const SCALE = [0, 0.84, 0.86, 0.88, 0.9, 0.92, 0.94, 0.96, 0.98, 1, 1];
/** Strength of the light behind the part per tier (none on the street tiers, a halo at the top). */
const GLOW = [0, 0, 0, 0.14, 0.2, 0.26, 0.34, 0.42, 0.52, 0.64, 0.78];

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

type Mat = 'rust' | 'iron' | 'steel' | 'blk' | 'paint' | 'alu' | 'pal' | 'chrome' | 'carbon' | 'sheen' | 'ti' | 'gold' | 'prism' | 'rubber' | 'oldrubber' | 'glow' | 'shadow';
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
const TINT = [0, 0, 0.82, 0.85, 0.82, 0, 0.85, 0.88, 0.88, 0.82, 0];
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
    case 'carbon': { // a coloured weave under clearcoat (T2–T9 take the tier's colour, T10 a violet-black)
      const base = t >= 10 ? '#1a1524' : tintOf(t) ? mix('#15181c', d, 0.55) : '#15181c';
      const weave = t >= 10 ? '#4a3a66' : tintOf(t) ? mix('#353b45', c, 0.7) : '#353b45';
      return `<pattern id="${id}" width="4" height="4" patternUnits="userSpaceOnUse"><rect width="4" height="4" fill="${base}"/><path d="M0 4L4 0M-1 1L1 -1M3 5L5 3" stroke="${weave}" stroke-width="1.3"/></pattern>`;
    }
    case 'sheen': return lin(id, [[0, '#ffffff', 0.42], [0.45, '#ffffff', 0], [1, '#ffffff', 0.1]], 0, 1);
    case 'ti': return lin(id, [[0, '#ece2b4'], [0.22, '#d3a65c'], [0.46, '#9168c6'], [0.7, '#4d86d9'], [1, '#b2cadb']], 1, 0.45);
    case 'gold': return lin(id, [[0, '#fff6cf'], [0.3, GOLD], [0.66, '#d69e22'], [1, '#7d520a']]);
    case 'prism': return lin(id, [[0, '#ff6fc0'], [0.28, '#ffd85a'], [0.52, '#7dffb8'], [0.76, '#6fd0ff'], [1, '#b58cff']], 1, 1);
    case 'rubber': return lin(id, [[0, '#3c3834'], [1, '#121110']]);
    case 'oldrubber': return lin(id, [[0, '#5b534b'], [1, '#26221f']]);
    case 'glow': return rad(id, [[0, t >= 10 ? '#fff3c4' : c, 1], [0.55, t >= 10 ? '#ffb8e8' : c, 0.35], [1, c, 0]]);
    case 'shadow': return rad(id, [[0, '#000000', 0.6], [1, '#000000', 0]]);
  }
}
/** Flat stand-ins for id-free icons (family pickers): no gradients, no patterns. */
const FLAT: Record<Mat, string> = {
  rust: '#7b4227', iron: '#585e65', steel: '#434b55', blk: '#232a31', paint: '', alu: '#b9c1c9', pal: '#c9d2da', chrome: '#c4d0da',
  carbon: '#202329', sheen: 'none', ti: '#9a7ec0', gold: '#f2c14e', prism: '#b58cff', rubber: '#24211e', oldrubber: '#3d3833', glow: 'none', shadow: 'none',
};

/** The drawing context: tier, tier colours, and a material lookup that adds each gradient once. */
class Ink {
  readonly band: number; readonly c: string; readonly d: string; readonly hi: string;
  private used = new Map<string, string>();
  constructor(readonly uid: string, readonly t: number, readonly acc: string, readonly flat: boolean) {
    this.band = bandOf(t); this.c = artHue(t); this.d = METAL_DARK[t]; this.hi = mix(this.c, '#ffffff', 0.55);
  }
  u(m: Mat): string {
    if (this.flat) return m === 'paint' ? this.c : FLAT[m];
    const id = this.uid + m;
    if (!this.used.has(id)) this.used.set(id, matDef(m, id, this.t));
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
function scroll(cx: number, cy: number, r: number, s: Scroll) {
  const o: string[] = [];
  if (s.turbine) o.push(C(cx - r * 0.5, cy + r * 0.55, r * 0.62, s.turbine, 2));
  const r0 = r * 0.7, end = cx + r + 6;
  let p = `M${cx} ${f1(cy - r0)}`;
  for (let i = 1; i <= 24; i++) {
    const th = (i / 24) * Math.PI * 2, rr = r0 + (r - r0) * (i / 24), a = -Math.PI / 2 + th;
    p += `L${f1(cx + Math.cos(a) * rr)} ${f1(cy + Math.sin(a) * rr)}`;
  }
  p += `L${f1(end)} ${f1(cy - r)}L${f1(end)} ${f1(cy - r0)}Z`;
  o.push(P(p, s.house, 2.2));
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
const LADDER: Mat[] = ['iron', 'iron', 'paint', 'paint', 'alu', 'pal', 'chrome', 'pal', 'ti', 'chrome', 'prism'];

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
  o.push(t >= 9 ? glowDot(cx, cy, 3, t >= 10 ? k.u('prism') : CYAN) : C(cx, cy, 3, k.hi, 0));
  if (t >= 10) o.push(crown(k, 50, 0));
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
    if (t >= 9) o.push(L('M7 29.5Q32 22 57 29.5', t >= 10 ? k.u('prism') : CYAN, 2));
    if (t >= 10) o.push(crown(k, 32, 0));
  }
  return o.join('');
}

const DRAW: Record<Family, (ink: Ink) => string> = { engine, tires, turbo, transmission, aero };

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
}

let uidN = 0;
function buildSvg(f: Family, t: number, q: Quality, uid: string, badge: boolean, standalone: boolean, flat = false): string {
  const k = tierIdx(t);
  const ink = new Ink(uid, k, FAMILIES[f].color, flat);
  const s = SCALE[k];
  const artId = `${uid}art`;
  const art = DRAW[f](ink);
  const shadow = flat ? '' : `<ellipse cx="32" cy="59" rx="${f1(24 * s)}" ry="3.6" fill="${ink.u('shadow')}"/>`;
  const body = `<g${flat ? '' : ` id="${artId}"`} transform="translate(32 34) scale(${s}) translate(-32 -34)">${art}</g>`;
  const back = backlight(ink);
  const fin = finish(ink, q, artId);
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
  return buildSvg(f, t, q, `i${uidN = (uidN + 1) % 1e6}`, !!opts.badge, false);
}

/** The cache key of a part's art: one image per family, tier and quality (vector: the browser rasterises per size and DPR). */
export const partArtKey = (f: Family, t: number, q: Quality) => `${f}:${tierIdx(t)}:${q}`;
const urlCache = new Map<string, string>();
/**
 * The cached data URL of a part's art. Each image is its own document, so ids never clash and a hidden copy elsewhere
 * can never blank it out.
 */
export function partArtUrl(f: Family, t: number, q: Quality): string {
  const key = partArtKey(f, t, q);
  let u = urlCache.get(key);
  if (!u) {
    u = 'data:image/svg+xml,' + buildSvg(f, t, q, 'a', false, true).replace(/"/g, "'").replace(/[%#<>]/g, encodeURIComponent);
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
export function partTileArtUrl(f: Family, t: number, q: Quality): string {
  const key = partArtKey(f, t, q), px = partRasterPx();
  const r = rasterUrl.get(`${key}@${px}`);
  if (r) return r;
  const svg = partArtUrl(f, t, q);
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

/**
 * A complete part tile (art, tier numeral, quality frame and tag, family dot) as HTML, shared by the bench, the
 * equipment strip, the spare rack, the shelf and the fit views so a part looks the same wherever it is. `extra` adds
 * classes.
 */
export function partTileHtml(f: Family, t: number, q: Quality, extra = '', label = ''): string {
  const k = tierIdx(t);
  const aria = label || `T${k} ${FAMILIES[f].name}${q !== 'std' ? `, ${qualityName(q)}` : ''}`;
  return `<div class="part q-${q} fam-${f} tb-${bandOf(k)}${k >= 10 ? ' t10' : ''}${extra ? ` ${extra}` : ''}" style="--metal:${METAL[k]};--fam:${FAMILIES[f].color}" aria-label="${aria}"><img class="part-art" src="${partTileArtUrl(f, k, q)}" data-art="${partArtKey(f, k, q)}" alt="" draggable="false"><span class="tier" aria-hidden="true">${k}</span>${ribbon(q)}<span class="fam" aria-hidden="true"></span></div>`;
}
