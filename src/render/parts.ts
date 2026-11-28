import { FAMILIES, Family, Quality } from '../data/tables';

// Original part illustrations as SVG (viewBox 64×64), drawn in the same language as the UI icon set (src/ui/icons.ts):
// one light from the top left, a near-black outline around every silhouette, flat metal with a highlight edge.
//
// Readability rules, smallest board cell first (36 px cell, art ≈ 30 px):
// - Each family keeps one silhouette at every tier, so the family reads before the detail: an engine is a block
//   with hardware on top, tires are a wheel seen at a slight angle (the tread depth shows the width), a turbo is a
//   snail scroll with an outlet pipe, a transmission is a gear, aero is a wing.
// - Tiers are real upgrades in four bands (STREET T1–3, SPORT T4–6, RACE T7–8, PROTOTYPE T9–10): the build changes
//   (single carb → twin carbs → finned covers → intake manifold → headers → polished cams with braided lines → carbon
//   plenum → hybrid → glowing core → crowned), the body grows within the silhouette, and each tier has its metal.
// - Quality is a shape, never only a tint: the tile shows a corner ribbon with a four-point sparkle (Polished) or a
//   five-point star (Mint); the art itself only adds a sheen. Art drawn without a tile (`badge: true`) carries both.
//
// Performance: every (family, tier, quality) is drawn once and cached as a self-contained SVG data URL; tiles use it
// in an <img>, so a board cell is one image node and gradient ids never clash between tiles.

/** Metal per tier (index = tier): iron, copper, blue steel, gold, chrome, teal titanium, violet, crimson carbon, plasma. */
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

const OL = '#0d1014'; // outline, as the icon set's stroke
const GLOW = '#8af6ff';
const HV = '#ff8a1f'; // high-voltage orange
const RUBBER = '#24211e';

function hex(c: string): number[] { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function mix(a: string, b: string, k: number): string {
  const x = hex(a), y = hex(b);
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * k).toString(16).padStart(2, '0')).join('');
}
const f1 = (n: number) => (Math.round(n * 10) / 10).toString();

interface Ink {
  t: number; band: number;
  /** base metal, dark metal, light metal, family accent */
  m: string; d: string; hi: string; acc: string;
  /** metal fill (lit gradient), carbon weave fill, glow colour (cyan, prism at T10) */
  M: string; CF: string; G: string;
}

function defsFor(uid: string, t: number): { defs: string; ink: Omit<Ink, 'acc'> } {
  const k = tierIdx(t);
  const m = METAL[k], d = METAL_DARK[k], hi = mix(m, '#ffffff', 0.5);
  let defs = `<linearGradient id="m${uid}" x1="0" y1="0" x2=".75" y2="1"><stop offset="0" stop-color="${hi}"/><stop offset=".5" stop-color="${m}"/><stop offset="1" stop-color="${mix(m, d, 0.7)}"/></linearGradient>`
    + `<pattern id="c${uid}" width="4" height="4" patternUnits="userSpaceOnUse"><rect width="4" height="4" fill="#202329"/><path d="M0 4L4 0M-1 1L1 -1M3 5L5 3" stroke="#3a3f49" stroke-width="1.3"/></pattern>`;
  let M = `url(#m${uid})`, G = GLOW;
  if (k >= 10) {
    defs += `<linearGradient id="p${uid}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff6fc0"/><stop offset=".28" stop-color="#ffd85a"/><stop offset=".52" stop-color="#7dffb8"/><stop offset=".76" stop-color="#6fd0ff"/><stop offset="1" stop-color="#b58cff"/></linearGradient>`;
    M = G = `url(#p${uid})`;
  }
  return { defs: `<defs>${defs}</defs>`, ink: { t: k, band: bandOf(k), m, d, hi, M, CF: `url(#c${uid})`, G } };
}

/** A line drawn with an outline: a wider dark stroke under the coloured one (pipes, spokes, hoses). */
const pipe = (d: string, w: number, color: string, extra = '') =>
  `<path d="${d}" stroke="${OL}" stroke-width="${f1(w + 2.4)}" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="${d}" stroke="${color}" stroke-width="${w}" fill="none" stroke-linecap="round" stroke-linejoin="round"${extra}/>`;
/** A braided hose: outline, base colour, and a light dashed weave on top. */
const braid = (d: string, color: string) => pipe(d, 2.6, color) + `<path d="${d}" stroke="#fff" stroke-opacity=".55" stroke-width="2.6" stroke-dasharray="1.1 1.3" fill="none"/>`;
const glowDot = (x: number, y: number, r: number, G: string) => `<circle cx="${x}" cy="${y}" r="${r * 2}" fill="${G}" opacity=".25"/><circle cx="${x}" cy="${y}" r="${r}" fill="${G}"/>`;
/** The T10 crown: a three-point coronet over the part. */
const crown = (G: string, x = 32, y = 0) =>
  `<path d="M${x - 10} ${y + 10}L${x - 8} ${y + 1.5}L${x - 3.6} ${y + 6}L${x} ${y}L${x + 3.6} ${y + 6}L${x + 8} ${y + 1.5}L${x + 10} ${y + 10}Z" fill="#ffd75e" stroke="${OL}" stroke-width="1.6" stroke-linejoin="round"/><path d="M${x - 9} ${y + 8.4}H${x + 9}" stroke="${G}" stroke-width="2"/><circle cx="${x}" cy="${y + 4.4}" r="1.3" fill="${G}"/>`;
/** Prototype halo: a soft disc of light behind the part; T10 adds prism rays. */
function halo(k: Ink): string {
  let s = `<circle cx="32" cy="34" r="29" fill="${k.G}" opacity="${k.t >= 10 ? '.18' : '.12'}"/>`;
  if (k.t >= 10) {
    let p = '';
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2 + 0.13; p += `M${f1(32 + Math.cos(a) * 20)} ${f1(34 + Math.sin(a) * 20)}L${f1(32 + Math.cos(a) * 31)} ${f1(34 + Math.sin(a) * 31)}`; }
    s += `<path d="${p}" stroke="${k.G}" stroke-width="2.2" stroke-linecap="round" opacity=".5"/>`;
  }
  return s;
}

// ---------------------------------------------------------------- engines (block silhouette, hardware on top)

function engine(k: Ink): string {
  const { t, M, CF, G, d, hi, acc } = k;
  const o: string[] = [];
  if (t >= 9) o.push(halo(k));
  const vee = t >= 7;
  const x0 = t <= 3 ? 15 : 11, x1 = t <= 3 ? 49 : 53, w = x1 - x0;
  // pulley on the right, exhaust stub on the left (T5+ grows headers instead)
  o.push(`<circle cx="${x1 + 3}" cy="41" r="${t <= 3 ? 4.5 : 5.5}" fill="${d}" stroke="${OL}" stroke-width="1.8"/><circle cx="${x1 + 3}" cy="41" r="1.8" fill="${hi}"/>`);
  if (t <= 4) o.push(`<rect x="${x0 - 7}" y="34" width="8" height="7" rx="2" fill="${d}" stroke="${OL}" stroke-width="1.6"/>`);
  if (!vee) {
    o.push(`<rect x="${x0 + 4}" y="47" width="${w - 8}" height="9" rx="2.5" fill="${d}" stroke="${OL}" stroke-width="1.8"/>`); // sump
    o.push(`<rect x="${x0}" y="26" width="${w}" height="24" rx="4" fill="${M}" stroke="${OL}" stroke-width="2.2"/>`);
    o.push(`<path d="M${x0 + 4} 36h${w - 8}M${x0 + 4} 42.5h${w - 8}" stroke="${d}" stroke-width="1.6" opacity=".85"/>`);
    o.push(`<path d="M${x0 + 3.5} 29h${w - 7}" stroke="#fff" stroke-opacity=".45" stroke-width="1.6" stroke-linecap="round"/>`);
  } else {
    o.push(`<rect x="14" y="47" width="36" height="9" rx="2.5" fill="${d}" stroke="${OL}" stroke-width="1.8"/>`);
    o.push(`<path d="M6 33L17 21L32 28L47 21L58 33V50H6Z" fill="${M}" stroke="${OL}" stroke-width="2.2" stroke-linejoin="round"/>`);
    o.push(`<path d="M11 39h42M11 44.5h42" stroke="${d}" stroke-width="1.6" opacity=".85"/><path d="M9.5 33.5l7.5-9M54.5 33.5l-7.5-9" stroke="#fff" stroke-opacity=".45" stroke-width="1.6" stroke-linecap="round"/>`);
  }
  switch (t) {
    case 1: // a small block with one carburettor under a round air filter
      o.push(`<rect x="29.5" y="18" width="5" height="9" fill="${d}" stroke="${OL}" stroke-width="1.4"/>`);
      o.push(`<ellipse cx="32" cy="17" rx="10" ry="4.6" fill="${d}" stroke="${OL}" stroke-width="1.8"/><ellipse cx="31" cy="15.8" rx="6.5" ry="2.2" fill="${hi}"/>`);
      break;
    case 2: // valve cover and twin carbs
      o.push(`<rect x="18" y="20.5" width="28" height="7" rx="2" fill="${d}" stroke="${OL}" stroke-width="1.6"/>`);
      for (const x of [24, 40]) o.push(`<rect x="${x - 2.2}" y="13" width="4.4" height="8" fill="${d}" stroke="${OL}" stroke-width="1.3"/><ellipse cx="${x}" cy="12" rx="6.4" ry="3.8" fill="${M}" stroke="${OL}" stroke-width="1.6"/><ellipse cx="${x - 1}" cy="11" rx="3.4" ry="1.3" fill="#fff" opacity=".55"/>`);
      break;
    case 3: // finned alloy cam cover and plug leads
      o.push(`<path d="M22 16C22 7 42 7 42 16" stroke="${acc}" stroke-width="2.4" fill="none" stroke-linecap="round"/>`);
      o.push(`<rect x="16.5" y="14" width="31" height="13.5" rx="4.5" fill="${M}" stroke="${OL}" stroke-width="2"/>`);
      o.push(`<path d="M21 17v8M24.5 17v8M28 17v8M31.5 17v8M35 17v8M38.5 17v8M42 17v8" stroke="${d}" stroke-width="1.5"/>`);
      break;
    case 4: // a big intake manifold: plenum, four runners and a throttle body
      for (const x of [17, 25, 33, 41]) o.push(pipe(`M${x} 15V25`, 3.2, k.m));
      o.push(`<rect x="12" y="7" width="34" height="10" rx="5" fill="${M}" stroke="${OL}" stroke-width="2"/><path d="M15 9.6h27" stroke="#fff" stroke-opacity=".5" stroke-width="1.4" stroke-linecap="round"/>`);
      o.push(pipe('M45 12H50', 4, k.m));
      o.push(`<circle cx="53" cy="12" r="5.5" fill="${acc}" stroke="${OL}" stroke-width="1.8"/><circle cx="53" cy="12" r="2.2" fill="${OL}"/>`);
      break;
    case 5: // turbo-ready: tubular exhaust headers on the left, velocity stacks on top
      for (let i = 0; i < 4; i++) o.push(pipe(`M${x0 + 2} ${30 + i * 4.6}H${x0 - 3}Q4 ${30 + i * 4.6} 4.5 ${52}`, 2.2, hi));
      o.push(`<rect x="1" y="50" width="8" height="9" rx="2" fill="${d}" stroke="${OL}" stroke-width="1.6"/>`);
      o.push(`<rect x="15" y="20.5" width="34" height="7" rx="2" fill="${d}" stroke="${OL}" stroke-width="1.6"/>`);
      for (const x of [19, 27, 35, 43]) o.push(`<path d="M${x} 21L${x - 1.2} 9H${x + 4.2}L${x + 3} 21Z" fill="${M}" stroke="${OL}" stroke-width="1.5" stroke-linejoin="round"/><ellipse cx="${x + 1.5}" cy="9" rx="3.4" ry="1.5" fill="${OL}"/>`);
      break;
    case 6: // polished twin cam covers with braided oil lines
      o.push(braid('M47 18C60 16 61 30 55 36', acc));
      o.push(braid('M17 18C5 18 4 30 9 36', acc));
      for (const x of [13, 33]) o.push(`<rect x="${x}" y="12" width="18" height="15" rx="6" fill="${M}" stroke="${OL}" stroke-width="2"/><path d="M${x + 3.5} 15.5h8" stroke="#fff" stroke-width="2.2" stroke-linecap="round" opacity=".85"/><circle cx="${x + 9}" cy="21.5" r="2" fill="${d}"/>`);
      break;
    case 7: // V-block with a carbon plenum and braided feeds
      o.push(braid('M51 17C61 18 61 28 57 33', acc), braid('M13 17C3 18 3 28 7 33', acc));
      o.push(`<rect x="11" y="8" width="42" height="16" rx="7" fill="${CF}" stroke="${OL}" stroke-width="2.2"/><path d="M15 20.5h34" stroke="${k.m}" stroke-width="2"/><path d="M16 11.4h30" stroke="#fff" stroke-opacity=".35" stroke-width="1.4" stroke-linecap="round"/>`);
      o.push(`<rect x="27" y="11" width="10" height="7" rx="2" fill="${acc}" stroke="${OL}" stroke-width="1.3"/>`);
      break;
    case 8: // hybrid: carbon plenum plus an electric motor-generator and its orange high-voltage cable
      o.push(`<rect x="14" y="9" width="40" height="15" rx="7" fill="${CF}" stroke="${OL}" stroke-width="2.2"/><path d="M18 20.5h32" stroke="${k.m}" stroke-width="2"/>`);
      o.push(pipe('M7 21C6 9 16 6 22 12', 2.6, HV));
      o.push(`<rect x="0.5" y="20" width="13" height="26" rx="5" fill="#2a2f36" stroke="${OL}" stroke-width="2"/><path d="M3.5 26h7M3.5 30.5h7M3.5 35h7M3.5 39.5h7" stroke="${k.m}" stroke-width="1.4"/>`);
      o.push(`<path d="M36 10.5l-5.5 6.5h4l-2.5 5 7-7.4h-4l3-4.1z" fill="#ffd34d" stroke="${OL}" stroke-width=".9" stroke-linejoin="round"/>`);
      break;
    default: { // T9+: a glowing hybrid core — glass plenum lit from inside, a lit motor and energy rails
      o.push(`<rect x="12" y="8" width="40" height="17" rx="7" fill="#0f1c24" stroke="${OL}" stroke-width="2.2"/><rect x="15" y="11" width="34" height="11" rx="5" fill="none" stroke="${k.M}" stroke-width="1.6"/>`);
      o.push(`<rect x="17" y="14.5" width="30" height="4" rx="2" fill="${G}"/><rect x="15" y="12.5" width="34" height="8" rx="4" fill="${G}" opacity=".3"/>`);
      o.push(`<rect x="0.5" y="21" width="12" height="25" rx="5" fill="#1c2128" stroke="${OL}" stroke-width="2"/><path d="M6.5 25v17" stroke="${G}" stroke-width="2.6" stroke-linecap="round"/>`);
      o.push(`<path d="M12 33H52" stroke="${G}" stroke-width="2" stroke-linecap="round"/>`);
      o.push(glowDot(32, 39, 2.4, G));
      if (t >= 10) o.push(crown(G, 32, 0));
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

function tires(k: Ink): string {
  const { t, M, CF, G, d, acc } = k;
  const o: string[] = [];
  if (t >= 9) o.push(halo(k));
  const w = [0, 3, 3, 4, 5, 6, 6, 7, 7, 7, 7][t];
  const R = 26, cy = 33, cx = 31 - w / 2;
  const rim = [0, 11.5, 12.5, 14, 15, 16, 17, 17.5, 18, 18, 18][t];
  // tyre body: back face, tread band between, front face
  o.push(`<circle cx="${f1(cx + w)}" cy="${cy}" r="${R}" fill="#121010" stroke="${OL}" stroke-width="2.2"/>`);
  o.push(`<rect x="${f1(cx)}" y="${cy - R}" width="${w}" height="${2 * R}" fill="#121010"/><path d="M${f1(cx)} ${cy - R}h${w}M${f1(cx)} ${cy + R}h${w}" stroke="${OL}" stroke-width="2.2"/>`);
  o.push(`<circle cx="${f1(cx)}" cy="${cy}" r="${R}" fill="${RUBBER}" stroke="${OL}" stroke-width="2.2"/>`);
  if (t <= 2) o.push(`<circle cx="${f1(cx)}" cy="${cy}" r="${R - 2.6}" fill="none" stroke="#3d3833" stroke-width="3.6" stroke-dasharray="4.2 3"/>`);
  else if (t <= 4) o.push(`<circle cx="${f1(cx)}" cy="${cy}" r="${R - 2.2}" fill="none" stroke="#3d3833" stroke-width="2.6" stroke-dasharray="2.4 1.8"/>`);
  // sidewall highlight from the top-left light
  o.push(`<path d="M${f1(cx - R + 4)} ${cy - 9}A${R - 3} ${R - 3} 0 0 1 ${f1(cx - 6)} ${cy - R + 4}" stroke="#6a635b" stroke-width="2.2" fill="none" stroke-linecap="round"/>`);
  // sidewall: lettering band (sport), coloured race stripe (race+)
  if (t >= 5 && t <= 6) o.push(`<circle cx="${f1(cx)}" cy="${cy}" r="${rim + 4}" fill="none" stroke="#e9e4dc" stroke-width="1.5" stroke-dasharray="5 3.5" opacity=".85"/>`);
  if (t >= 7) o.push(`<circle cx="${f1(cx)}" cy="${cy}" r="${rim + 4}" fill="none" stroke="${t >= 9 ? G : acc}" stroke-width="1.8"/>`);
  // big brakes behind the spokes from T6
  if (t >= 6 && t <= 8) {
    o.push(`<circle cx="${f1(cx)}" cy="${cy}" r="${rim - 1.5}" fill="${t >= 8 ? '#4a4c52' : '#7a8088'}" stroke="${OL}" stroke-width="1"/>`);
    if (t >= 7) o.push(`<circle cx="${f1(cx)}" cy="${cy}" r="${rim - 4.5}" fill="none" stroke="#2c3036" stroke-width="1.4" stroke-dasharray="1.4 2.2"/>`);
    const a0 = -0.95, a1 = -0.1, rr = rim - 3;
    o.push(pipe(`M${f1(cx + Math.cos(a0) * rr)} ${f1(cy + Math.sin(a0) * rr)}A${rr} ${rr} 0 0 1 ${f1(cx + Math.cos(a1) * rr)} ${f1(cy + Math.sin(a1) * rr)}`, 4.2, t >= 8 ? '#ffcf3a' : '#e0403a'));
  }
  const hub = (r: number, fill = M) => `<circle cx="${f1(cx)}" cy="${cy}" r="${r}" fill="${fill}" stroke="${OL}" stroke-width="1.6"/>`;
  switch (t) {
    case 1: // plain steel wheel with four slots
      o.push(`<circle cx="${f1(cx)}" cy="${cy}" r="${rim}" fill="${M}" stroke="${OL}" stroke-width="2"/>`);
      for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; o.push(`<circle cx="${f1(cx + Math.cos(a) * 6.8)}" cy="${f1(cy + Math.sin(a) * 6.8)}" r="2" fill="${OL}"/>`); }
      o.push(hub(3.4, d));
      break;
    case 2: // steel wheel with a domed hubcap and five lugs
      o.push(`<circle cx="${f1(cx)}" cy="${cy}" r="${rim}" fill="${M}" stroke="${OL}" stroke-width="2"/><circle cx="${f1(cx)}" cy="${cy}" r="${rim - 3}" fill="none" stroke="${d}" stroke-width="1.5"/>`);
      o.push(hub(6.5));
      for (let i = 0; i < 5; i++) { const a = i * Math.PI * 2 / 5 - Math.PI / 2; o.push(`<circle cx="${f1(cx + Math.cos(a) * 4)}" cy="${f1(cy + Math.sin(a) * 4)}" r="1.2" fill="${OL}"/>`); }
      o.push(`<path d="M${f1(cx - 4)} ${cy - 2.5}a5 5 0 0 1 3.5-2.8" stroke="#fff" stroke-width="1.4" opacity=".7" fill="none" stroke-linecap="round"/>`);
      break;
    case 3: // five-spoke alloy
      o.push(`<circle cx="${f1(cx)}" cy="${cy}" r="${rim}" fill="#1a1d22" stroke="${OL}" stroke-width="2"/><circle cx="${f1(cx)}" cy="${cy}" r="${rim - 1.4}" fill="none" stroke="${M}" stroke-width="2.4"/>`);
      o.push(spokes(5, cx, cy, 3, rim - 1.5, 3.6, k.m, -Math.PI / 2));
      o.push(hub(3.8));
      break;
    case 4: // wider, ten-spoke alloy
      o.push(`<circle cx="${f1(cx)}" cy="${cy}" r="${rim}" fill="#1a1d22" stroke="${OL}" stroke-width="2"/><circle cx="${f1(cx)}" cy="${cy}" r="${rim - 1.4}" fill="none" stroke="${M}" stroke-width="2.4"/>`);
      o.push(spokes(10, cx, cy, 3, rim - 1.5, 1.8, k.m));
      o.push(hub(4));
      break;
    case 5: // low-profile deep-dish chrome: a thick polished lip and six spokes
      o.push(`<circle cx="${f1(cx)}" cy="${cy}" r="${rim}" fill="#1a1d22" stroke="${OL}" stroke-width="2"/><circle cx="${f1(cx)}" cy="${cy}" r="${rim - 2.2}" fill="none" stroke="${M}" stroke-width="4"/>`);
      o.push(spokes(6, cx, cy, 3, rim - 5, 2.8, k.m, Math.PI / 6));
      o.push(hub(4.4));
      break;
    case 6: // forged multi-spoke (paired spokes) over a red-calliper big brake
      o.push(`<circle cx="${f1(cx)}" cy="${cy}" r="${rim}" fill="none" stroke="${OL}" stroke-width="4.4"/><circle cx="${f1(cx)}" cy="${cy}" r="${rim}" fill="none" stroke="${M}" stroke-width="2.4"/>`);
      o.push(spokes(7, cx, cy, 3.5, rim - 1, 1.6, k.m, 0, 0.12), spokes(7, cx, cy, 3.5, rim - 1, 1.6, k.m, 0, -0.12));
      o.push(hub(4.4));
      break;
    case 7: // racing slick: forged Y-spokes, drilled disc, centre-lock nut
      o.push(`<circle cx="${f1(cx)}" cy="${cy}" r="${rim}" fill="none" stroke="${OL}" stroke-width="4.4"/><circle cx="${f1(cx)}" cy="${cy}" r="${rim}" fill="none" stroke="${M}" stroke-width="2.4"/>`);
      o.push(spokes(6, cx, cy, 4, rim - 1, 2.6, k.m, 0, 0.18));
      o.push(hub(5.4, acc), `<path d="M${f1(cx)} ${cy - 3.6}v7.2M${f1(cx - 3.6)} ${cy}h7.2" stroke="${OL}" stroke-width="1.6"/>`);
      break;
    case 8: // carbon rim with lightweight spokes over carbon-ceramic brakes (gold calliper)
      o.push(`<circle cx="${f1(cx)}" cy="${cy}" r="${rim}" fill="none" stroke="${OL}" stroke-width="5"/><circle cx="${f1(cx)}" cy="${cy}" r="${rim}" fill="none" stroke="${CF}" stroke-width="3"/><circle cx="${f1(cx)}" cy="${cy}" r="${rim + 1.1}" fill="none" stroke="${k.m}" stroke-width="1"/>`);
      o.push(spokes(10, cx, cy, 4, rim - 1, 1.5, '#2d3038', 0, 0.25));
      o.push(hub(5, CF), `<circle cx="${f1(cx)}" cy="${cy}" r="2" fill="${k.m}"/>`);
      break;
    default: { // T9+: a carbon aero disc with turbine slots and a ring of light
      o.push(`<circle cx="${f1(cx)}" cy="${cy}" r="${rim + 0.5}" fill="${CF}" stroke="${OL}" stroke-width="2"/><circle cx="${f1(cx)}" cy="${cy}" r="${rim - 1}" fill="none" stroke="${k.M}" stroke-width="1.6"/>`);
      let p = '';
      for (let i = 0; i < 7; i++) {
        const a = i * Math.PI * 2 / 7;
        p += `M${f1(cx + Math.cos(a) * 6)} ${f1(cy + Math.sin(a) * 6)}Q${f1(cx + Math.cos(a + 0.35) * 11)} ${f1(cy + Math.sin(a + 0.35) * 11)} ${f1(cx + Math.cos(a + 0.75) * (rim - 3))} ${f1(cy + Math.sin(a + 0.75) * (rim - 3))}`;
      }
      o.push(`<path d="${p}" stroke="${G}" stroke-width="2" fill="none" stroke-linecap="round"/>`);
      o.push(glowDot(cx, cy, 3.2, G));
      if (t >= 10) o.push(crown(G, 32, 0));
    }
  }
  return o.join('');
}

// ---------------------------------------------------------------- turbos (snail scroll + outlet pipe)

/**
 * One compressor scroll centred at (cx, cy), radius r: a volute that winds out from the top and leaves as the outlet
 * pipe to the right (the snail's shell), a compressor cover and the inlet with its blades.
 */
function scroll(cx: number, cy: number, r: number, k: Ink, blades: number, inlet: string, fill = k.M) {
  const o: string[] = [];
  const r0 = r * 0.7, end = cx + r + 6;
  let p = `M${cx} ${f1(cy - r0)}`;
  for (let i = 1; i <= 24; i++) {
    const th = (i / 24) * Math.PI * 2, rr = r0 + (r - r0) * (i / 24), a = -Math.PI / 2 + th;
    p += `L${f1(cx + Math.cos(a) * rr)} ${f1(cy + Math.sin(a) * rr)}`;
  }
  p += `L${f1(end)} ${f1(cy - r)}L${f1(end)} ${f1(cy - r0)}Z`;
  o.push(`<path d="${p}" fill="${fill}" stroke="${OL}" stroke-width="2.2" stroke-linejoin="round"/>`);
  o.push(`<rect x="${f1(end - 1)}" y="${f1(cy - r - 2.5)}" width="4" height="${f1(r - r0 + 5)}" rx="1.2" fill="${k.d}" stroke="${OL}" stroke-width="1.4"/>`);
  o.push(`<path d="M${f1(cx - r * 0.74)} ${f1(cy - r * 0.38)}A${f1(r * 0.82)} ${f1(r * 0.82)} 0 0 1 ${f1(cx - r * 0.2)} ${f1(cy - r * 0.76)}" stroke="#fff" stroke-opacity=".5" stroke-width="1.6" fill="none" stroke-linecap="round"/>`);
  o.push(`<circle cx="${cx}" cy="${cy}" r="${f1(r * 0.6)}" fill="${fill}" stroke="${OL}" stroke-width="1.8"/>`);
  const ri = r * 0.4;
  o.push(`<circle cx="${cx}" cy="${cy}" r="${f1(ri)}" fill="${inlet}" stroke="${OL}" stroke-width="1.4"/>`);
  if (blades) {
    let q = '';
    for (let i = 0; i < blades; i++) {
      const a = (i / blades) * Math.PI * 2;
      q += `M${cx} ${cy}Q${f1(cx + Math.cos(a + 0.5) * ri * 0.7)} ${f1(cy + Math.sin(a + 0.5) * ri * 0.7)} ${f1(cx + Math.cos(a + 0.9) * ri)} ${f1(cy + Math.sin(a + 0.9) * ri)}`;
    }
    o.push(`<path d="${q}" stroke="${inlet === GLOW || inlet.startsWith('url(#p') ? OL : k.hi}" stroke-width="1.2" fill="none"/>`);
  }
  o.push(`<circle cx="${cx}" cy="${cy}" r="${f1(Math.max(1.3, ri * 0.26))}" fill="${k.hi}"/>`);
  return o.join('');
}

function turbo(k: Ink): string {
  const { t, CF, G, d, acc } = k;
  const o: string[] = [];
  const dark = '#1d2126';
  if (t >= 9) o.push(halo(k));
  switch (t) {
    case 1: // a small snail
      o.push(`<rect x="22" y="48" width="14" height="8" rx="2" fill="${d}" stroke="${OL}" stroke-width="1.6"/>`);
      o.push(scroll(29, 36, 13, k, 0, dark));
      break;
    case 2: // larger housing with a heat-shield band
      o.push(`<rect x="20" y="50" width="16" height="8" rx="2" fill="${d}" stroke="${OL}" stroke-width="1.6"/>`);
      o.push(scroll(28, 36, 15.5, k, 0, dark));
      o.push(`<path d="M14.5 27A15.5 15.5 0 0 0 15 46" stroke="${d}" stroke-width="3" fill="none" stroke-linecap="round"/>`);
      break;
    case 3: // a bigger compressor with a bell-mouth inlet and visible blades
      o.push(scroll(28, 36, 17, k, 7, dark));
      o.push(`<circle cx="28" cy="36" r="8.6" fill="none" stroke="${k.hi}" stroke-width="1.4"/>`);
      break;
    case 4: // intercooler piping: charge pipe out to a finned intercooler core
      o.push(pipe('M45 22H52V30', 4.4, k.m));
      o.push(`<rect x="45" y="29" width="17" height="29" rx="2.5" fill="#2a3138" stroke="${OL}" stroke-width="2"/><path d="M48 34h11M48 38.5h11M48 43h11M48 47.5h11M48 52h11" stroke="${k.m}" stroke-width="1.4"/>`);
      o.push(scroll(24, 38, 16, k, 7, dark));
      break;
    case 5: // a big housing, wastegate canister and blow-off valve
      o.push(`<circle cx="9" cy="53" r="7" fill="${k.M}" stroke="${OL}" stroke-width="2"/>`);
      o.push(pipe('M14 48L20 42', 2, d));
      o.push(scroll(29, 35, 18.5, k, 8, dark));
      o.push(`<rect x="38" y="5" width="9" height="8" rx="2" fill="${acc}" stroke="${OL}" stroke-width="1.6"/>`);
      break;
    case 6: // twin turbos
      o.push(scroll(19, 44, 12.5, k, 6, dark), scroll(37, 23, 12.5, k, 6, dark));
      break;
    case 7: // twin turbos in ceramic heat wrap, glowing hot sides
      o.push(`<circle cx="19" cy="44" r="15" fill="#ff7a2f" opacity=".28"/><circle cx="37" cy="23" r="15" fill="#ff7a2f" opacity=".28"/>`);
      o.push(scroll(19, 44, 12.5, k, 7, dark), scroll(37, 23, 12.5, k, 7, dark));
      for (const [x, y] of [[19, 44], [37, 23]]) o.push(`<path d="M${x - 12} ${y + 3}A12.5 12.5 0 0 0 ${x + 3} ${y + 12.2}" stroke="#efe6d2" stroke-width="3.2" stroke-dasharray="2.6 1.4" fill="none"/>`);
      break;
    case 8: { // titanium twins with a carbon intercooler and braided lines
      o.push(`<rect x="46" y="34" width="16" height="25" rx="2.5" fill="${CF}" stroke="${OL}" stroke-width="2"/><path d="M49 39h10M49 44h10M49 49h10M49 54h10" stroke="${k.m}" stroke-width="1.3"/>`);
      o.push(braid('M50 18C58 18 58 26 55 34', acc), braid('M32 38C40 40 42 44 46 46', acc));
      o.push(scroll(19, 44, 12.5, k, 7, dark), scroll(37, 23, 12.5, k, 7, dark));
      break;
    }
    default: { // T9+: electric-assist: a motor behind a big compressor, lit inlet, high-voltage cable
      if (t >= 10) {
        o.push(scroll(19, 46, 12.5, k, 7, G), scroll(38, 29, 12.5, k, 7, G));
        o.push(pipe('M3 58C3 42 6 36 12 34', 2.4, HV));
        o.push(crown(G, 30, 0));
      } else {
        o.push(`<rect x="1" y="26" width="15" height="26" rx="5" fill="#1c2128" stroke="${OL}" stroke-width="2"/><path d="M8.5 30v18" stroke="${G}" stroke-width="2.6" stroke-linecap="round"/>`);
        o.push(pipe('M8 26C8 12 18 8 24 10', 2.4, HV));
        o.push(scroll(32, 38, 17.5, k, 8, G));
      }
    }
  }
  return o.join('');
}

// ---------------------------------------------------------------- expansion families (not in drops yet)

function gear(cx: number, cy: number, r: number, teeth: number, fill: string, k: Ink) {
  let p = '';
  for (let i = 0; i < teeth * 2; i++) {
    const a = (i / (teeth * 2)) * Math.PI * 2;
    const rr = i % 2 ? r * 0.8 : r;
    p += `${i ? 'L' : 'M'}${f1(cx + Math.cos(a - 0.12) * rr)} ${f1(cy + Math.sin(a - 0.12) * rr)}L${f1(cx + Math.cos(a + 0.12) * rr)} ${f1(cy + Math.sin(a + 0.12) * rr)}`;
  }
  return `<path d="${p}Z" fill="${fill}" stroke="${OL}" stroke-width="2" stroke-linejoin="round"/><circle cx="${cx}" cy="${cy}" r="${f1(r * 0.38)}" fill="${k.d}" stroke="${OL}" stroke-width="1.4"/>`;
}

function transmission(k: Ink): string {
  const { t, M, CF, G } = k;
  const o: string[] = [];
  if (t >= 9) o.push(halo(k));
  const r = 19 + Math.min(4, t * 0.6);
  if (t >= 4) o.push(gear(50, 50, 11, 9, M, k));
  o.push(gear(t >= 4 ? 27 : 32, t >= 4 ? 28 : 33, r, 8 + t, M, k));
  const c = t >= 4 ? [27, 28] : [32, 33];
  if (t >= 7) o.push(`<circle cx="${c[0]}" cy="${c[1]}" r="${f1(r * 0.55)}" fill="${CF}" stroke="${OL}" stroke-width="1.6"/>`);
  o.push(t >= 9 ? glowDot(c[0], c[1], 3, G) : `<circle cx="${c[0]}" cy="${c[1]}" r="3" fill="${k.hi}"/>`);
  if (t >= 10) o.push(crown(G, 50, 0));
  return o.join('');
}

function aero(k: Ink): string {
  const { t, M, CF, G, d } = k;
  const o: string[] = [];
  if (t >= 9) o.push(halo(k));
  if (t <= 3) { // a ducktail lip on a deck lid
    o.push(`<path d="M4 46Q32 36 60 40V54H4Z" fill="${d}" stroke="${OL}" stroke-width="2"/>`);
    o.push(`<path d="M6 44Q32 ${36 - t * 3} 58 ${36 - t * 2}L60 42Q32 40 6 47Z" fill="${M}" stroke="${OL}" stroke-width="2" stroke-linejoin="round"/>`);
  } else {
    const blade = t >= 7 ? CF : M;
    o.push(`<rect x="15" y="26" width="5" height="26" fill="${d}" stroke="${OL}" stroke-width="1.6"/><rect x="44" y="26" width="5" height="26" fill="${d}" stroke="${OL}" stroke-width="1.6"/><rect x="8" y="50" width="48" height="6" rx="2" fill="${d}" stroke="${OL}" stroke-width="1.6"/>`);
    o.push(`<path d="M5 26Q32 ${14 - t} 59 26L59 32Q32 24 5 32Z" fill="${blade}" stroke="${OL}" stroke-width="2" stroke-linejoin="round"/>`);
    if (t >= 7) o.push(`<path d="M9 18Q32 ${8 - t * 0.5} 55 18L55 21Q32 15 9 21Z" fill="${M}" stroke="${OL}" stroke-width="1.6"/>`);
    if (t >= 6) { const h = t >= 7 ? 26 : 18; o.push(`<rect x="1" y="${36 - h}" width="5" height="${h}" rx="1.5" fill="${M}" stroke="${OL}" stroke-width="1.6"/><rect x="58" y="${36 - h}" width="5" height="${h}" rx="1.5" fill="${M}" stroke="${OL}" stroke-width="1.6"/>`); }
    if (t >= 9) o.push(`<path d="M7 29.5Q32 22 57 29.5" stroke="${G}" stroke-width="2" fill="none"/>`);
    if (t >= 10) o.push(crown(G, 32, 0));
  }
  return o.join('');
}

const DRAW: Record<Family, (ink: Ink) => string> = { engine, tires, turbo, transmission, aero };

// ---------------------------------------------------------------- quality

/** Four-point sparkle (Polished) and five-point star (Mint), centred on (x, y), radius r. */
export function qualityGlyph(q: Quality, x: number, y: number, r: number, stroke = OL): string {
  if (q === 'std') return '';
  if (q === 'polished') {
    const s = r * 0.32;
    return `<path d="M${x} ${y - r}L${f1(x + s)} ${f1(y - s)}L${x + r} ${y}L${f1(x + s)} ${f1(y + s)}L${x} ${y + r}L${f1(x - s)} ${f1(y + s)}L${x - r} ${y}L${f1(x - s)} ${f1(y - s)}Z" fill="#eef4f8" stroke="${stroke}" stroke-width="1.2" stroke-linejoin="round"/>`;
  }
  let p = '';
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5; const rr = i % 2 ? r * 0.45 : r; p += `${i ? 'L' : 'M'}${f1(x + Math.cos(a) * rr)} ${f1(y + Math.sin(a) * rr)}`; }
  return `<path d="${p}Z" fill="#ffd75e" stroke="${stroke}" stroke-width="1.2" stroke-linejoin="round"/>`;
}

/** The sheen quality adds to the art itself (the shape mark lives on the tile's corner ribbon). */
function sheen(q: Quality): string {
  if (q === 'polished') return `<path d="M13 4H21L7 60H1Z" fill="#fff" opacity=".13"/>`;
  if (q === 'mint') return `<path d="M12 4H22L8 60H1Z" fill="#fff6d0" opacity=".2"/><path d="M25 4H28L14 60H11Z" fill="#fff6d0" opacity=".14"/>`;
  return '';
}

export interface PartSvgOpts {
  /** Draw the tier numeral and quality mark inside the art (for places without an HTML tile). */
  badge?: boolean;
}

let uidN = 0;
function buildSvg(f: Family, t: number, q: Quality, uid: string, badge: boolean, standalone: boolean): string {
  const k = tierIdx(t);
  const { defs, ink } = defsFor(uid, k);
  const art = DRAW[f]({ ...ink, acc: FAMILIES[f].color });
  let b = '';
  if (badge) {
    const wide = k >= 10;
    b = `<rect x="0.5" y="0.5" width="${wide ? 25 : 17}" height="19" rx="5" fill="#0d1116" stroke="${METAL[k]}" stroke-width="2"/><text x="${wide ? 13 : 9}" y="15.5" text-anchor="middle" font-size="16" font-weight="900" fill="#fff" font-family="system-ui,sans-serif">${k}</text>`
      + qualityGlyph(q, 56, 8, 7.5);
  }
  return `<svg${standalone ? ' xmlns="http://www.w3.org/2000/svg"' : ''} viewBox="0 0 64 64"${standalone ? ' width="64" height="64"' : ' aria-hidden="true" class="part-art"'}>${defs}${art}${sheen(q)}${b}</svg>`;
}

/** A part illustration as inline SVG. Signature kept stable for other screens: `partSvg(family, tier, quality)`. */
export function partSvg(f: Family, t: number, q: Quality, opts: PartSvgOpts = {}): string {
  // inline SVGs share the document's id space: give each its own gradient ids
  return buildSvg(f, t, q, `i${uidN = (uidN + 1) % 1e6}`, !!opts.badge, false);
}

const urlCache = new Map<string, string>();
/**
 * The cached data URL of a part's art (one per family, tier and quality; vector, so one per size too). Each image is
 * its own document, so ids never clash and a hidden copy elsewhere can never blank it out.
 */
export function partArtUrl(f: Family, t: number, q: Quality): string {
  const key = `${f}${tierIdx(t)}${q}`;
  let u = urlCache.get(key);
  if (!u) {
    u = 'data:image/svg+xml,' + buildSvg(f, t, q, 'a', false, true).replace(/"/g, "'").replace(/[%#<>]/g, encodeURIComponent);
    urlCache.set(key, u);
    // decode ahead so the first tile of a new part never paints blank for a frame
    if (typeof Image !== 'undefined') { const im = new Image(); im.src = u; }
  }
  return u;
}

const iconCache = new Map<Family, string>();
/** The family's look at a neutral tier (pickers, empty slots): inline SVG without gradient ids, cached. */
export function familyIcon(f: Family): string {
  let s = iconCache.get(f);
  if (!s) {
    // flat fills, no ids: the same icon can sit in several views (some hidden) without one blanking another
    s = buildSvg(f, 3, 'std', 'F', false, false).replace(/<defs>.*?<\/defs>/, '').replace(/url\(#mF\)/g, METAL[3]).replace(/url\(#cF\)/g, '#202329');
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
    s = `<span class="qtag" aria-hidden="true"><svg viewBox="0 0 16 16">${qualityGlyph(q, 8, 8, 6.6)}</svg><b>${q === 'mint' ? 'MINT' : 'POL'}</b></span>`;
    ribbonCache.set(q, s);
  }
  return s;
}

/**
 * A complete part tile (art, tier numeral, quality ribbon, family dot) as HTML, shared by the bench, the equipment
 * strip, the spare rack, the shelf and the fit views so a part looks the same wherever it is. `extra` adds classes.
 */
export function partTileHtml(f: Family, t: number, q: Quality, extra = '', label = ''): string {
  const k = tierIdx(t);
  const aria = label || `T${k} ${FAMILIES[f].name}${q !== 'std' ? `, ${qualityName(q)}` : ''}`;
  return `<div class="part q-${q} fam-${f} tb-${bandOf(k)}${k >= 10 ? ' t10' : ''}${extra ? ` ${extra}` : ''}" style="--metal:${METAL[k]};--fam:${FAMILIES[f].color}" aria-label="${aria}"><img class="part-art" src="${partArtUrl(f, k, q)}" alt="" draggable="false"><span class="tier" aria-hidden="true">${k}</span>${ribbon(q)}<span class="fam" aria-hidden="true"></span></div>`;
}
