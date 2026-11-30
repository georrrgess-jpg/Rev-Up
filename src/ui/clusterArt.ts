// 1.19 Instrument Clusters: the cluster's geometry and its static art — the housing, bezel material (worn chrome,
// polished chrome, satin, piano black, carbon, knurled gold, brushed titanium, glass), the face (gradient, inner
// shadow, guilloché), tick marks with major/minor graduations, backlit numerals, the redline zone, sub-dial pods and
// the lens (glare, the Tapeback's crack). All of it is drawn once per size into cached canvases; raceGauge.ts blits
// them and draws only what moves (needle, lamps, digits, gear, nitro) on top.
import type { ClusterLayout, ClusterMaterial, ClusterStyle } from './clusterModel';

export const FONT = "'Saira Semi Condensed', 'Saira Fallback', system-ui, sans-serif";
/** Engine speed shown past the redline (the limiter zone) as a fraction of it. */
export const MAX_F = 1.08;

// ---------------------------------------------------------------- tracks: where engine speed is drawn

/** Where the tach is drawn: an arc (dials) or a horizontal bar (bar and screen displays). `off` is outward (away from
 *  the dial centre, or up from the bar). Everything that marks engine speed — segments, the shift window, its
 *  brackets, ticks — is drawn through this, so it reads the same on every instrument. */
export interface Track {
  kind: 'arc' | 'line';
  /** Track width (device px). */
  tw: number;
  pt(f: number, off: number): [number, number];
  /** A point a little along the track from f (dir +1 toward the redline), for a bracket's foot. */
  foot(f: number, off: number, dir: number): [number, number];
  stroke(ctx: CanvasRenderingContext2D, f0: number, f1: number, off: number, width: number): void;
  /** One block of a segmented tach (an LED or a bar segment) spanning f0..f1. */
  seg(ctx: CanvasRenderingContext2D, f0: number, f1: number): void;
}

const clampF = (f: number) => Math.max(0, Math.min(MAX_F, f));

export function arcTrack(cx: number, cy: number, r: number, tw: number): Track & { ang(f: number): number } {
  const a0 = Math.PI * (5 / 6), sweep = Math.PI * (4 / 3);
  const ang = (f: number) => a0 + sweep * (clampF(f) / MAX_F);
  return {
    kind: 'arc', tw, ang,
    pt: (f, off) => { const a = ang(f); return [cx + Math.cos(a) * (r + off), cy + Math.sin(a) * (r + off)]; },
    foot: (f, off, dir) => { const a = ang(f) + dir * 0.09; return [cx + Math.cos(a) * (r + off), cy + Math.sin(a) * (r + off)]; },
    stroke: (ctx, f0, f1, off, width) => { ctx.lineWidth = width; ctx.beginPath(); ctx.arc(cx, cy, r + off, ang(f0), ang(f1)); ctx.stroke(); },
    seg: (ctx, f0, f1) => { ctx.lineWidth = tw; ctx.beginPath(); ctx.arc(cx, cy, r, ang(f0), ang(f1)); ctx.stroke(); },
  };
}

/** A horizontal bar from x0 to x1 centred on y; `wedge` makes the segments grow taller toward the redline (the JDM
 *  bar tach), the bottom edge staying put. */
export function lineTrack(x0: number, x1: number, y: number, tw: number, wedge = false): Track {
  const x = (f: number) => x0 + (x1 - x0) * (clampF(f) / MAX_F);
  const bottom = y + tw / 2;
  const hAt = (f: number) => (wedge ? tw * (0.38 + 0.62 * (clampF(f) / MAX_F)) : tw);
  return {
    kind: 'line', tw,
    pt: (f, off) => [x(f), y - off],
    foot: (f, off, dir) => [x(f) + dir * Math.max(3, (x1 - x0) * 0.035), y - off],
    stroke: (ctx, f0, f1, off, width) => { ctx.lineWidth = width; ctx.beginPath(); ctx.moveTo(x(f0), y - off); ctx.lineTo(x(f1), y - off); ctx.stroke(); },
    seg: (ctx, f0, f1) => { const hh = hAt((f0 + f1) / 2); ctx.fillRect(x(f0), bottom - hh, Math.max(1, x(f1) - x(f0)), hh); },
  };
}

// ---------------------------------------------------------------- geometry

export interface Box { x: number; y: number; w: number; h: number }
export interface Geo {
  layout: ClusterLayout;
  W: number; H: number; s: number;
  /** Dial centre and radius (the dial layout; the display's centre otherwise). */
  cx: number; cy: number; R: number;
  /** Housing (screen and bar layouts) or the bezel's outer radius (dial). */
  housing: Box; bezelW: number;
  track: Track;
  /** Ring the needle sweeps over (dial), its hub, its tip radius. */
  needleTip: number;
  /** Outer speed ring radius (dial designs without a speedometer pod). */
  speedRing: number | null;
  strip: Box;
  digits: { x: number; y: number; size: number };
  unit: { x: number; y: number; size: number; align: CanvasTextAlign };
  gear: Box;
  /** Nitro charge pips: a stack going up from (x, y), or a row going right when `row`. */
  pips: { x: number; y: number; r: number; dir: 1 | -1; row?: boolean };
  burn: Box;
  pods: { x: number; y: number; r: number; side: -1 | 1 }[];
  extraBar: Box | null;
  delta: { x: number; y: number; size: number; align: CanvasTextAlign } | null;
  /** Small "HOLD"/"LC" and HI-CAM lamp spot. */
  tag: { x: number; y: number; size: number };
  narrow: boolean;
}

export function layoutGeo(st: ClusterStyle, W: number, H: number, s: number): Geo {
  const narrow = W < H * 1.12;
  if (st.layout === 'dial') {
    const half = Math.min(W, H) / 2 - 1 * s;
    const R = Math.max(10 * s, Math.min(half - 3.5 * s, half / 1.085));
    const bezelW = half - R;
    const cx = W / 2, cy = H / 2;
    const tr = R * 0.84, tw = R * (st.tach === 'led' ? 0.13 : 0.09);
    const pods: Geo['pods'] = [];
    const podR = st.extra === 'speedo' ? R * 0.3 : R * 0.24;
    if (st.extra === 'boost2' || st.extra === 'chrono') pods.push({ x: cx - R * 0.7, y: cy + R * 0.8, r: podR, side: -1 });
    if (st.extra === 'boost2' || st.extra === 'boost' || st.extra === 'speedo') pods.push({ x: cx + R * (st.extra === 'speedo' ? 0.66 : 0.7), y: cy + R * (st.extra === 'speedo' ? 0.74 : 0.8), r: podR, side: 1 });
    const rightPod = pods.some((p) => p.side === 1);
    const gs = R * 0.3;
    const gear = { x: cx - gs / 2, y: cy + R * 0.6, w: gs, h: gs };
    const pipR = Math.max(2 * s, R * 0.05);
    const room = (W - 2 * (R + bezelW)) / 2;
    return {
      layout: 'dial', W, H, s, cx, cy, R, bezelW, narrow,
      housing: { x: cx - R - bezelW, y: cy - R - bezelW, w: 2 * (R + bezelW), h: 2 * (R + bezelW) },
      track: arcTrack(cx, cy, tr, tw), needleTip: tr + tw * 0.55,
      speedRing: st.extra === 'speedo' ? null : R * 0.965,
      strip: { x: cx - R * 0.39, y: cy - R * 0.495, w: R * 0.78, h: R * 0.19 },
      digits: { x: cx, y: cy + R * 0.45, size: R * 0.46 },
      unit: { x: cx, y: cy + R * 0.545, size: R * 0.09, align: 'center' },
      gear,
      pips: rightPod ? { x: gear.x - pipR * 2.2, y: gear.y + gs - pipR, r: pipR, dir: -1 } : { x: gear.x + gs + pipR * 2.2, y: gear.y + gs - pipR, r: pipR, dir: 1 },
      burn: { x: gear.x, y: gear.y + gs + R * 0.035, w: gs, h: Math.max(1.5 * s, R * 0.035) },
      pods,
      extraBar: st.extra === 'power' ? { x: cx - R * 0.36, y: cy - R * 0.2, w: R * 0.72, h: Math.max(2 * s, R * 0.05) }
        : st.extra === 'hybrid' ? { x: cx - R * 0.34, y: cy - R * 0.02, w: R * 0.68, h: Math.max(2.5 * s, R * 0.065) } : null, // 1.23: the Raijin's charge bar
      delta: room >= 34 * s ? { x: 2 * s, y: H - 4 * s, size: Math.min(12 * s, room * 0.32), align: 'left' } : null,
      tag: { x: cx, y: cy - R * 0.25, size: R * 0.1 },
    };
  }
  // bar and screen: a rounded display filling the box
  const pad = Math.max(2 * s, Math.min(W, H) * 0.02);
  const housing = { x: pad, y: pad, w: W - 2 * pad, h: H - 2 * pad };
  const bezelW = Math.max(3 * s, Math.min(W, H) * (st.design === 'vortex' ? 0.085 : 0.045)); // 1.23: the Vortex's wheel hub
  const ix = housing.x + bezelW, iy = housing.y + bezelW, iw = housing.w - 2 * bezelW, ih = housing.h - 2 * bezelW;
  const cx = W / 2, cy = H / 2, R = Math.min(iw, ih) / 2;
  const m = Math.max(3 * s, iw * 0.04);
  if (st.layout === 'bar') {
    // the bar tach across the top, the pill under it, then digits (left) and gear (right)
    const tw = ih * 0.26;
    const ty = iy + m * 0.6 + tw / 2;
    const track = lineTrack(ix + m, ix + iw - m, ty, tw, true);
    const gs = Math.min(ih * 0.34, iw * 0.3);
    const gear = { x: ix + iw - m - gs, y: iy + ih - m * 0.6 - gs, w: gs, h: gs };
    const dsize = Math.min(ih * 0.36, (iw - gs - m * 3) / 1.9);
    const pipR = Math.max(2 * s, gs * 0.12);
    return {
      layout: 'bar', W, H, s, cx, cy, R, bezelW, narrow, housing, track, needleTip: 0, speedRing: null,
      strip: { x: ix + m, y: ty + tw / 2 + ih * 0.06, w: iw - 2 * m, h: ih * 0.15 },
      digits: { x: ix + m + (iw - gs - 3 * m) / 2, y: iy + ih - m * 0.9 - ih * 0.1, size: dsize },
      unit: { x: ix + m + (iw - gs - 3 * m) / 2, y: iy + ih - m * 0.45, size: Math.max(6 * s, ih * 0.085), align: 'center' },
      gear,
      pips: { x: gear.x + gs / 2 - pipR * 2.6, y: gear.y - pipR * 2.2, r: pipR, dir: -1, row: true },
      burn: { x: gear.x, y: gear.y - pipR * 4.4 - Math.max(2 * s, ih * 0.035), w: gs, h: Math.max(2 * s, ih * 0.035) },
      pods: [], extraBar: null,
      delta: !narrow ? { x: ix + m, y: ty + tw / 2 + ih * 0.06 + ih * 0.15 + ih * 0.12, size: ih * 0.085, align: 'left' } : null,
      tag: { x: ix + m + 2 * s, y: ty + tw / 2 + ih * 0.06 + ih * 0.15 * 0.8, size: Math.max(6 * s, ih * 0.08) },
    };
  }
  // screen: lamp strip, rpm bar, then gear (centre, wide) or digits (centre, narrow)
  const stripH = ih * (st.design === 'corvo' || st.design === 'scamp' ? 0.2 : 0.15);
  const strip = { x: ix + m, y: iy + m * 0.5, w: iw - 2 * m, h: stripH };
  const tw = ih * 0.075;
  const ty = strip.y + stripH + ih * 0.06 + tw / 2;
  const track = lineTrack(ix + m, ix + iw - m, ty, tw);
  const top = ty + tw / 2 + ih * 0.05;
  const bottomBar = st.extra === 'hybrid' ? ih * 0.07 : 0;
  const bot = iy + ih - m * 0.6 - bottomBar - (bottomBar ? ih * 0.04 : 0);
  if (!narrow) {
    const gs = Math.min(bot - top, iw * 0.3);
    const gear = { x: cx - gs / 2, y: top + (bot - top - gs) / 2, w: gs, h: gs };
    const colW = (iw - gs) / 2 - m * 1.2;
    const pipR = Math.max(2 * s, gs * 0.09);
    return {
      layout: 'screen', W, H, s, cx, cy, R, bezelW, narrow, housing, track, needleTip: 0, speedRing: null, strip,
      digits: { x: ix + m + colW / 2, y: gear.y + gs * 0.62, size: Math.min(gs * 0.55, colW / 1.75) },
      unit: { x: ix + m + colW / 2, y: gear.y + gs * 0.9, size: Math.max(6 * s, ih * 0.075), align: 'center' },
      gear,
      pips: { x: ix + iw - m - colW / 2 - pipR * 2.6, y: gear.y + gs * 0.86, r: pipR, dir: 1, row: true },
      burn: { x: ix + iw - m - colW, y: gear.y + gs * 0.66, w: colW, h: Math.max(2 * s, ih * 0.035) },
      pods: [],
      extraBar: bottomBar ? { x: ix + m, y: iy + ih - m * 0.6 - bottomBar, w: iw - 2 * m, h: bottomBar } : null,
      delta: { x: ix + iw - m - colW / 2, y: gear.y + gs * 0.28, size: Math.max(6 * s, ih * 0.085), align: 'center' },
      tag: { x: ix + iw - m - colW / 2, y: gear.y + gs * 0.5, size: Math.max(6 * s, ih * 0.075) },
    };
  }
  // narrow screen: digits big in the middle, a small gear box bottom-right, pips bottom-left
  const gs = Math.min((bot - top) * 0.42, iw * 0.3);
  const gear = { x: ix + iw - m - gs, y: bot - gs, w: gs, h: gs };
  const pipR = Math.max(2 * s, gs * 0.12);
  return {
    layout: 'screen', W, H, s, cx, cy, R, bezelW, narrow, housing, track, needleTip: 0, speedRing: null, strip,
    digits: { x: cx, y: top + (bot - gs - top) * 0.5 + Math.min((bot - gs - top) * 0.9, iw / 2.1) * 0.36, size: Math.min((bot - gs - top) * 0.95, iw / 2.1) },
    unit: { x: cx, y: bot - gs * 0.2, size: Math.max(6 * s, ih * 0.07), align: 'center' },
    gear,
    pips: { x: ix + m + pipR, y: bot - pipR, r: pipR, dir: 1, row: true },
    burn: { x: ix + m, y: bot - gs, w: iw - 2 * m - gs - m, h: Math.max(2 * s, ih * 0.03) },
    pods: [],
    extraBar: bottomBar ? { x: ix + m, y: iy + ih - m * 0.6 - bottomBar, w: iw - 2 * m, h: bottomBar } : null,
    delta: null,
    tag: { x: cx, y: top + ih * 0.02, size: Math.max(6 * s, ih * 0.07) },
  };
}

// ---------------------------------------------------------------- materials

type Ctx = CanvasRenderingContext2D;
const conic = (ctx: Ctx, a: number, x: number, y: number, stops: [number, string][], fallback: [number, number, number, number]) => {
  const c = (ctx as Ctx & { createConicGradient?: (a: number, x: number, y: number) => CanvasGradient }).createConicGradient;
  const g = c ? c.call(ctx, a, x, y) : ctx.createLinearGradient(...fallback);
  for (const [o, col] of stops) g.addColorStop(o, col);
  return g;
};

/** Seeded noise for the worn and carbon materials (the same marks every build). */
function rng(seed: number) { let x = seed >>> 0 || 1; return () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return (x >>> 0) / 4294967296; }; }

let carbonTile: HTMLCanvasElement | null = null;
function carbonPattern(ctx: Ctx, s: number): CanvasPattern | null {
  if (!carbonTile) {
    carbonTile = document.createElement('canvas');
    carbonTile.width = carbonTile.height = 8;
    const c = carbonTile.getContext('2d')!;
    c.fillStyle = '#121418'; c.fillRect(0, 0, 8, 8);
    // a 2×2 twill: alternating light weave blocks
    const g1 = c.createLinearGradient(0, 0, 4, 4); g1.addColorStop(0, '#3a3f48'); g1.addColorStop(1, '#16181d');
    const g2 = c.createLinearGradient(4, 0, 0, 4); g2.addColorStop(0, '#2a2e36'); g2.addColorStop(1, '#0d0e11');
    c.fillStyle = g1; c.fillRect(0, 0, 4, 4); c.fillRect(4, 4, 4, 4);
    c.fillStyle = g2; c.fillRect(4, 0, 4, 4); c.fillRect(0, 4, 4, 4);
  }
  const p = ctx.createPattern(carbonTile, 'repeat');
  if (p && s !== 1 && 'setTransform' in p) p.setTransform(new DOMMatrix().scale(Math.max(0.5, s * 0.5)));
  return p;
}

/** The bezel's paint for a material, laid over the ring or frame shape already in the path. */
function materialFill(ctx: Ctx, mat: ClusterMaterial, cx: number, cy: number, r: number, accent: string): string | CanvasGradient | CanvasPattern {
  const lin = (stops: [number, string][]) => { const g = ctx.createLinearGradient(cx - r * 0.7, cy - r, cx + r * 0.7, cy + r); for (const [o, c] of stops) g.addColorStop(o, c); return g; };
  switch (mat) {
    case 'chrome': return conic(ctx, -Math.PI / 4, cx, cy, [[0, '#fbfcfe'], [0.12, '#7e8590'], [0.25, '#f3f5f8'], [0.38, '#555b64'], [0.5, '#e9edf2'], [0.62, '#6a717b'], [0.75, '#ffffff'], [0.88, '#7a818b'], [1, '#fbfcfe']], [cx, cy - r, cx, cy + r]);
    case 'satin': return conic(ctx, -Math.PI / 3, cx, cy, [[0, '#d5dae0'], [0.25, '#8e96a1'], [0.5, '#c4cad2'], [0.75, '#7b838e'], [1, '#d5dae0']], [cx, cy - r, cx, cy + r]);
    case 'worn': return lin([[0, '#b9b19c'], [0.35, '#7d7563'], [0.6, '#9d947d'], [1, '#4f4838']]);
    case 'black': return lin([[0, '#4a4e57'], [0.25, '#16181c'], [0.55, '#2b2e35'], [1, '#050506']]);
    case 'carbon': return carbonPattern(ctx, r / 60) ?? '#16181d';
    case 'gold': return conic(ctx, -Math.PI / 5, cx, cy, [[0, '#fff1c2'], [0.14, '#a8781c'], [0.3, '#ffe7a0'], [0.45, '#7a5410'], [0.6, '#f1cf72'], [0.78, '#8a6418'], [1, '#fff1c2']], [cx, cy - r, cx, cy + r]);
    case 'titanium': return conic(ctx, -Math.PI / 4, cx, cy, [[0, '#e9ecf2'], [0.2, '#8a909c'], [0.45, '#d4d8e0'], [0.7, '#6c7280'], [1, '#e9ecf2']], [cx, cy - r, cx, cy + r]);
    case 'glass': default: { const g = ctx.createLinearGradient(cx, cy - r, cx, cy + r); g.addColorStop(0, 'rgba(70,90,110,0.95)'); g.addColorStop(0.5, 'rgba(12,18,26,0.95)'); g.addColorStop(1, 'rgba(30,40,52,0.95)'); void accent; return g; }
  }
}

function ringPath(ctx: Ctx, cx: number, cy: number, r0: number, r1: number) {
  ctx.beginPath(); ctx.arc(cx, cy, r1, 0, Math.PI * 2); ctx.arc(cx, cy, r0, 0, Math.PI * 2, true); ctx.closePath();
}
export function roundRect(ctx: Ctx, x: number, y: number, w: number, hh: number, r: number) {
  r = Math.max(0, Math.min(r, w / 2, hh / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + hh, r);
  ctx.arcTo(x + w, y + hh, x, y + hh, r);
  ctx.arcTo(x, y + hh, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Material details over the bezel: knurling on gold, scratches and rust on the worn ring, the accent light line. */
function bezelDetail(ctx: Ctx, st: ClusterStyle, cx: number, cy: number, r0: number, r1: number, s: number) {
  if (st.bezel === 'gold') {
    // knurled outer edge (coin edge) and an engraved inner bead
    ctx.strokeStyle = 'rgba(70,45,8,0.55)'; ctx.lineWidth = Math.max(0.7, 0.8 * s);
    const n = Math.round(r1 * 0.9 / s);
    ctx.beginPath();
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; ctx.moveTo(cx + Math.cos(a) * (r1 - (r1 - r0) * 0.38), cy + Math.sin(a) * (r1 - (r1 - r0) * 0.38)); ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); }
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,240,190,0.7)'; ctx.lineWidth = 0.8 * s;
    ctx.beginPath(); ctx.arc(cx, cy, r0 + (r1 - r0) * 0.45, 0, Math.PI * 2); ctx.stroke();
  } else if (st.bezel === 'worn') {
    const rand = rng(1111);
    ctx.save(); ringPath(ctx, cx, cy, r0, r1); ctx.clip();
    for (let i = 0; i < 26; i++) {
      const a = rand() * Math.PI * 2, rr = r0 + rand() * (r1 - r0);
      ctx.fillStyle = rand() < 0.6 ? `rgba(110,62,24,${0.35 + rand() * 0.4})` : `rgba(40,30,20,${0.3 + rand() * 0.3})`;
      ctx.beginPath(); ctx.arc(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, (0.6 + rand() * 1.8) * s, 0, Math.PI * 2); ctx.fill();
    }
    ctx.strokeStyle = 'rgba(255,250,235,0.35)'; ctx.lineWidth = 0.6 * s;
    for (let i = 0; i < 9; i++) { const a = rand() * Math.PI * 2; ctx.beginPath(); ctx.arc(cx, cy, r0 + rand() * (r1 - r0), a, a + 0.2 + rand() * 0.5); ctx.stroke(); }
    ctx.restore();
  } else if (st.bezel === 'carbon' || st.bezel === 'black' || st.bezel === 'glass') {
    // a thin lit edge in the car's colour
    ctx.strokeStyle = st.glow; ctx.globalAlpha = st.bezel === 'glass' ? 0.9 : 0.6; ctx.lineWidth = 1.1 * s;
    ctx.beginPath(); ctx.arc(cx, cy, r0 + 0.8 * s, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1;
  } else if (st.bezel === 'titanium') {
    ctx.strokeStyle = st.glow; ctx.lineWidth = 1.2 * s;
    ctx.beginPath(); ctx.arc(cx, cy, r0 + 0.9 * s, 0, Math.PI * 2); ctx.stroke();
  }
  if (st.design === 'vandal') {
    // the gold racing stripes across the black-chrome ring
    ctx.save(); ringPath(ctx, cx, cy, r0, r1); ctx.clip();
    ctx.fillStyle = '#e8b23a';
    const w = (r1 - r0) * 0.5;
    ctx.fillRect(cx - w * 1.9, cy - r1, w, r1 * 2); ctx.fillRect(cx + w * 0.9, cy - r1, w, r1 * 2);
    ctx.restore();
  }
}

// ---------------------------------------------------------------- the static layer

/** Everything that never moves, for one size: housing, bezel, face, ticks and numerals, redline zone, badge, pods. */
export function drawStatic(ctx: Ctx, g: Geo, st: ClusterStyle, redline: number, opts: { metal: string | null; glow: boolean; fonts: boolean }) {
  ctx.clearRect(0, 0, g.W, g.H);
  if (g.layout === 'dial') drawDialStatic(ctx, g, st, redline, opts);
  else drawDisplayStatic(ctx, g, st, redline, opts);
}

function faceFill(ctx: Ctx, st: ClusterStyle, cx: number, cy: number, r: number) {
  const f = ctx.createRadialGradient(cx, cy - r * 0.25, r * 0.1, cx, cy, r);
  f.addColorStop(0, st.dial[0]); f.addColorStop(1, st.dial[1]);
  return f;
}

function innerShadow(ctx: Ctx, st: ClusterStyle, cx: number, cy: number, r: number) {
  const sh = ctx.createRadialGradient(cx, cy + r * 0.06, r * 0.72, cx, cy, r);
  sh.addColorStop(0, 'rgba(0,0,0,0)'); sh.addColorStop(1, st.light ? 'rgba(40,40,60,0.38)' : 'rgba(0,0,0,0.62)');
  ctx.fillStyle = sh; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
}

function drawDialStatic(ctx: Ctx, g: Geo, st: ClusterStyle, redline: number, opts: { metal: string | null; glow: boolean; fonts: boolean }) {
  const { cx, cy, R, s } = g;
  const tr = g.track as ReturnType<typeof arcTrack>;
  const rOut = R + g.bezelW;
  // drop shadow under the housing (so it sits on the scenery)
  const ds = ctx.createRadialGradient(cx, cy + R * 0.08, R * 0.9, cx, cy + R * 0.08, rOut + 3 * s);
  ds.addColorStop(0, 'rgba(0,0,0,0.55)'); ds.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = ds; ctx.beginPath(); ctx.arc(cx, cy + R * 0.08, rOut + 3 * s, 0, Math.PI * 2); ctx.fill();
  // bezel ring
  ctx.fillStyle = materialFill(ctx, st.bezel, cx, cy, rOut, st.accent);
  ringPath(ctx, cx, cy, R, rOut); ctx.fill();
  if (st.bezel === 'carbon') { const sh = ctx.createLinearGradient(cx, cy - rOut, cx, cy + rOut); sh.addColorStop(0, 'rgba(255,255,255,0.22)'); sh.addColorStop(0.5, 'rgba(255,255,255,0)'); sh.addColorStop(1, 'rgba(0,0,0,0.35)'); ctx.fillStyle = sh; ringPath(ctx, cx, cy, R, rOut); ctx.fill(); }
  bezelDetail(ctx, st, cx, cy, R, rOut, s);
  // mastery metal: a fine outer ring in the car's highest rank metal
  if (opts.metal) { ctx.strokeStyle = opts.metal; ctx.lineWidth = 1.4 * s; ctx.beginPath(); ctx.arc(cx, cy, rOut - 0.7 * s, 0, Math.PI * 2); ctx.stroke(); }
  // the bezel's inner lip: a dark step down to the face, lit at the bottom
  ctx.lineWidth = 1.4 * s;
  ctx.strokeStyle = 'rgba(0,0,0,0.75)'; ctx.beginPath(); ctx.arc(cx, cy, R + 0.5 * s, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.28)'; ctx.beginPath(); ctx.arc(cx, cy, R + 0.5 * s, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke();
  // face
  ctx.fillStyle = faceFill(ctx, st, cx, cy, R); ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();
  if (st.guilloche) {
    // a rosette guilloché: overlapping circles turned around the centre, engraved in gold
    ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, R * 0.98, 0, Math.PI * 2); ctx.clip();
    ctx.strokeStyle = 'rgba(243,207,122,0.11)'; ctx.lineWidth = Math.max(0.5, 0.6 * s);
    ctx.beginPath();
    for (let i = 0; i < 40; i++) { const a = (i / 40) * Math.PI * 2, x = cx + Math.cos(a) * R * 0.42, y = cy + Math.sin(a) * R * 0.42; ctx.moveTo(x + R * 0.52, y); ctx.arc(x, y, R * 0.52, 0, Math.PI * 2); }
    ctx.stroke();
    ctx.strokeStyle = 'rgba(243,207,122,0.16)';
    for (let k = 1; k <= 3; k++) { ctx.beginPath(); ctx.arc(cx, cy, R * (0.66 + k * 0.025), 0, Math.PI * 2); ctx.stroke(); }
    ctx.restore();
  } else if (st.light) {
    // a fine sunburst brushing on the light faces
    ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.clip();
    ctx.strokeStyle = 'rgba(0,0,0,0.035)'; ctx.lineWidth = 0.6 * s;
    ctx.beginPath(); for (let i = 0; i < 120; i++) { const a = (i / 120) * Math.PI * 2; ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); } ctx.stroke();
    ctx.restore();
  }
  innerShadow(ctx, st, cx, cy, R);
  if (st.design === 'raijin') {
    // the JDM glow: a red-lit ring round the face, brightest at its edge
    const halo = ctx.createRadialGradient(cx, cy, R * 0.78, cx, cy, R);
    halo.addColorStop(0, 'rgba(255,42,58,0)'); halo.addColorStop(0.75, 'rgba(255,42,58,0.22)'); halo.addColorStop(1, 'rgba(255,42,58,0.55)');
    ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ff2a3a'; ctx.globalAlpha = 0.8; ctx.lineWidth = Math.max(1, 1.1 * s); ctx.beginPath(); ctx.arc(cx, cy, R * 0.985, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1;
  } else if (st.design === 'nocturne') {
    // a fine gold sunburst and a minute track inside the bezel
    ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.clip();
    ctx.strokeStyle = 'rgba(201,162,74,0.07)'; ctx.lineWidth = 0.6 * s;
    ctx.beginPath(); for (let i = 0; i < 90; i++) { const a = (i / 90) * Math.PI * 2; ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); } ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = 'rgba(234,208,138,0.55)'; ctx.lineWidth = Math.max(0.6, 0.7 * s);
    ctx.beginPath(); ctx.arc(cx, cy, R * 0.955, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); for (let i = 0; i < 60; i++) { const a = (i / 60) * Math.PI * 2; ctx.moveTo(cx + Math.cos(a) * R * 0.955, cy + Math.sin(a) * R * 0.955); ctx.lineTo(cx + Math.cos(a) * R * (i % 5 ? 0.93 : 0.91), cy + Math.sin(a) * R * (i % 5 ? 0.93 : 0.91)); } ctx.stroke();
  }
  // speed ring (thin outer track) base
  if (g.speedRing) { ctx.strokeStyle = st.light ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.1)'; ctx.lineWidth = R * 0.035; ctx.beginPath(); ctx.arc(cx, cy, g.speedRing, tr.ang(0), tr.ang(MAX_F)); ctx.stroke(); }
  // tach track: unlit LED segments, or the needle's printed scale
  if (st.tach === 'led') {
    const n = ledCount(st);
    for (let i = 0; i < n; i++) {
      const f0 = (i / n) * MAX_F, f1 = ((i + 0.7) / n) * MAX_F;
      ctx.strokeStyle = f0 >= 1 ? 'rgba(229,72,58,0.42)' : 'rgba(255,255,255,0.09)';
      tr.seg(ctx, f0, f1);
    }
  } else {
    ctx.strokeStyle = st.light ? 'rgba(0,0,0,0.1)' : 'rgba(255,255,255,0.08)';
    tr.stroke(ctx, 0, MAX_F, 0, g.track.tw);
    ctx.strokeStyle = st.design === 'stiletto' ? '#7a3cf0' : '#e5483a';
    tr.stroke(ctx, 1, MAX_F, 0, g.track.tw);
  }
  // graduations: majors every 1000 rpm (2000 on the electric motor), minors between, numerals backlit
  ticksAndNumerals(ctx, g, st, redline, opts);
  // the face lettering
  const lab = st.motor ? 'MOTOR ×1000' : st.design === 'tapeback' ? 'RPM' : 'RPM ×1000';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = st.light ? 'rgba(20,18,30,0.55)' : 'rgba(255,255,255,0.42)';
  ctx.font = `600 ${Math.max(5 * s, R * 0.075)}px ${FONT}`;
  const roomy = R >= 56 * s; // the face lettering only where it can be read
  if (st.extra !== 'power' && roomy) ctx.fillText(lab, cx, cy - R * 0.25);
  if (st.badge && roomy) {
    ctx.fillStyle = st.design === 'sovereign' || st.design === 'nocturne' ? '#f3cf7a' : st.light ? st.glow : st.glow;
    ctx.globalAlpha = 0.85;
    ctx.font = `800 ${Math.max(5 * s, R * (st.badge.length > 7 ? 0.07 : 0.085))}px ${FONT}`;
    ctx.fillText(st.badge, cx, cy - R * (st.extra === 'power' ? 0.06 : 0.15));
    ctx.globalAlpha = 1;
  }
  // pods: sub-dial faces with their own bezel and scale
  for (const p of g.pods) podStatic(ctx, st, p, s);
  // the needle's hub sits over everything printed
  void opts.fonts;
}

export function ledCount(st: ClusterStyle) { return st.design === 'lumen' ? 40 : st.design === 'tempest' ? 36 : 30; }

function ticksAndNumerals(ctx: Ctx, g: Geo, st: ClusterStyle, redline: number, opts: { glow: boolean }) {
  const { R, s } = g;
  const tr = g.track as ReturnType<typeof arcTrack>;
  const step = redline > 12000 ? 2000 : 1000;
  const minor = Math.max(1, st.minor);
  const inner = -g.track.tw / 2 - 1 * s;
  const ink = st.ink;
  for (let rpm = 0; rpm <= redline * MAX_F + 1; rpm += step / minor) {
    const major = Math.round(rpm) % step === 0;
    const f = rpm / redline;
    if (f > MAX_F) break;
    const red = f >= 1;
    if (st.design === 'nocturne' && major && !red) {
      // an applied gold baton: a faceted bar with a dark edge and a lit side
      const [x0, y0] = tr.pt(f, inner), [x1, y1] = tr.pt(f, inner - R * 0.13);
      const w = Math.max(1.6 * s, R * 0.034), ang = Math.atan2(y1 - y0, x1 - x0);
      ctx.save(); ctx.translate(x0, y0); ctx.rotate(ang);
      const len = Math.hypot(x1 - x0, y1 - y0);
      const gg = ctx.createLinearGradient(0, -w / 2, 0, w / 2); gg.addColorStop(0, '#fff3c8'); gg.addColorStop(0.5, '#c9a24a'); gg.addColorStop(1, '#6a4a12');
      ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(0.6 * s, -w / 2 + 0.8 * s, len, w);
      ctx.fillStyle = gg; ctx.fillRect(0, -w / 2, len, w);
      ctx.restore();
      continue;
    }
    if (st.design === 'zephyr' && !major) continue;
    ctx.strokeStyle = red ? (st.design === 'stiletto' ? '#7a3cf0' : '#ff5a4a') : ink;
    ctx.globalAlpha = major ? 0.95 : 0.55;
    ctx.lineWidth = (major ? Math.max(1.2, R * 0.025) : Math.max(0.7, R * (st.design === 'stiletto' ? 0.009 : 0.013))) ;
    const len = major ? R * 0.11 : R * 0.055;
    const [x0, y0] = tr.pt(f, inner);
    const [x1, y1] = tr.pt(f, inner - len);
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // numerals
  const fs = Math.max(6 * s, R * (st.design === 'stiletto' ? 0.12 : 0.135));
  ctx.font = `${['stiletto', 'tempest', 'zephyr', 'nocturne'].includes(st.design) ? 600 : 800} ${fs}px ${FONT}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const every = st.design === 'zephyr' ? (R > 46 * s ? 2 : 4) : R > 46 * s ? 1 : 2; // 1.23: the Zephyr's face is minimal
  // backlight: a soft halo in the glow colour behind each numeral (strokes, not a blur filter: cheap on a phone)
  const glow = opts.glow && !st.light;
  for (let rpm = 0, n = 0; rpm <= redline * MAX_F + 1; rpm += step, n++) {
    const f = rpm / redline;
    if (n % every) continue;
    const [x, y] = tr.pt(f, inner - R * 0.22);
    if (glow) { ctx.strokeStyle = st.glow; ctx.lineJoin = 'round'; ctx.globalAlpha = 0.16; ctx.lineWidth = fs * 0.32; ctx.strokeText(String(rpm / 1000), x, y); ctx.globalAlpha = 0.28; ctx.lineWidth = fs * 0.14; ctx.strokeText(String(rpm / 1000), x, y); ctx.globalAlpha = 1; }
    ctx.fillStyle = f >= 1 ? (st.design === 'stiletto' ? '#7a3cf0' : '#ff6a5a') : st.ink;
    ctx.fillText(String(rpm / 1000), x, y);
  }
}

function podStatic(ctx: Ctx, st: ClusterStyle, p: Geo['pods'][number], s: number) {
  const b = Math.max(2 * s, p.r * 0.16);
  ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.beginPath(); ctx.arc(p.x, p.y + 1.5 * s, p.r + b + 1 * s, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = materialFill(ctx, st.bezel === 'carbon' ? 'satin' : st.bezel, p.x, p.y, p.r + b, st.accent);
  ringPath(ctx, p.x, p.y, p.r, p.r + b); ctx.fill();
  ctx.fillStyle = faceFill(ctx, st, p.x, p.y, p.r); ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
  if (st.guilloche) { ctx.strokeStyle = 'rgba(243,207,122,0.16)'; ctx.lineWidth = 0.6 * s; for (let k = 1; k < 5; k++) { ctx.beginPath(); ctx.arc(p.x, p.y, p.r * k / 5, 0, Math.PI * 2); ctx.stroke(); } }
  innerShadow(ctx, st, p.x, p.y, p.r);
  // scale: a 240° sweep with 6 marks (boost) or speed marks; chrono: 12 marks all round
  ctx.strokeStyle = st.ink; ctx.lineWidth = Math.max(0.7, p.r * 0.06);
  const full = st.extra === 'chrono';
  const n = full ? 12 : 7;
  for (let i = 0; i < n; i++) {
    const a = full ? -Math.PI / 2 + (i / n) * Math.PI * 2 : Math.PI * (5 / 6) + (i / (n - 1)) * Math.PI * (4 / 3);
    const l = i % (full ? 3 : 2) === 0 ? 0.28 : 0.16;
    ctx.globalAlpha = l > 0.2 ? 0.9 : 0.5;
    ctx.beginPath(); ctx.moveTo(p.x + Math.cos(a) * p.r * 0.92, p.y + Math.sin(a) * p.r * 0.92); ctx.lineTo(p.x + Math.cos(a) * p.r * (0.92 - l), p.y + Math.sin(a) * p.r * (0.92 - l)); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  if (st.extra === 'boost' || st.extra === 'boost2') {
    // the overboost zone
    ctx.strokeStyle = '#ff5a4a'; ctx.lineWidth = p.r * 0.1;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 0.84, Math.PI * (5 / 6) + Math.PI * (4 / 3) * 0.82, Math.PI * (5 / 6) + Math.PI * (4 / 3)); ctx.stroke();
  }
  const lab = st.extra === 'speedo' ? 'MPH' : st.extra === 'chrono' ? 'NOS' : st.extra === 'boost2' ? (p.side < 0 ? 'BOOST L' : 'BOOST R') : 'BOOST';
  ctx.fillStyle = st.ink; ctx.globalAlpha = 0.7;
  ctx.font = `700 ${Math.max(4 * s, p.r * 0.24)}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(lab, p.x, p.y + p.r * 0.52);
  ctx.globalAlpha = 1;
}

function drawDisplayStatic(ctx: Ctx, g: Geo, st: ClusterStyle, redline: number, opts: { metal: string | null; glow: boolean }) {
  const { housing: hb, s } = g;
  const r = Math.min(hb.h * 0.16, 14 * s);
  // drop shadow
  ctx.fillStyle = 'rgba(0,0,0,0.45)'; roundRect(ctx, hb.x - 1 * s, hb.y + 2 * s, hb.w + 2 * s, hb.h, r); ctx.fill();
  // housing in its material
  ctx.fillStyle = materialFill(ctx, st.bezel, g.cx, g.cy, Math.max(hb.w, hb.h) / 2, st.accent);
  roundRect(ctx, hb.x, hb.y, hb.w, hb.h, r); ctx.fill();
  if (st.bezel === 'carbon' || st.bezel === 'black') {
    const sh = ctx.createLinearGradient(0, hb.y, 0, hb.y + hb.h); sh.addColorStop(0, 'rgba(255,255,255,0.2)'); sh.addColorStop(0.45, 'rgba(255,255,255,0)'); sh.addColorStop(1, 'rgba(0,0,0,0.4)');
    ctx.fillStyle = sh; roundRect(ctx, hb.x, hb.y, hb.w, hb.h, r); ctx.fill();
  }
  if (opts.metal) { ctx.strokeStyle = opts.metal; ctx.lineWidth = 1.4 * s; roundRect(ctx, hb.x + 0.7 * s, hb.y + 0.7 * s, hb.w - 1.4 * s, hb.h - 1.4 * s, r); ctx.stroke(); }
  // the screen
  const ix = hb.x + g.bezelW, iy = hb.y + g.bezelW, iw = hb.w - 2 * g.bezelW, ih = hb.h - 2 * g.bezelW;
  const ir = Math.max(2 * s, r - g.bezelW * 0.6);
  const f = ctx.createLinearGradient(0, iy, 0, iy + ih);
  f.addColorStop(0, st.dial[0]); f.addColorStop(1, st.dial[1]);
  ctx.fillStyle = f; roundRect(ctx, ix, iy, iw, ih, ir); ctx.fill();
  // pixel grid / scanlines on the motorsport screens (subtle), a fine hex for the glass cockpit
  ctx.save(); roundRect(ctx, ix, iy, iw, ih, ir); ctx.clip();
  if (st.layout === 'screen' && st.bezel !== 'glass') { ctx.fillStyle = 'rgba(255,255,255,0.025)'; for (let y = iy; y < iy + ih; y += 2 * s) ctx.fillRect(ix, y, iw, Math.max(0.5, 0.5 * s)); }
  if (st.design === 'corsair') {
    // 1.23 the Corsair's aircraft display: a fine honeycomb under everything
    const hr = Math.max(4 * s, ih * 0.075), dx = hr * Math.sqrt(3), dy = hr * 1.5;
    ctx.strokeStyle = 'rgba(157,255,58,0.07)'; ctx.lineWidth = Math.max(0.5, 0.6 * s);
    ctx.beginPath();
    for (let row = 0, y = iy; y < iy + ih + hr; row++, y += dy) for (let x = ix + (row % 2 ? dx / 2 : 0); x < ix + iw + dx; x += dx) hexPath(ctx, x, y, hr, false);
    ctx.stroke();
  }
  if (st.design === 'spectre') {
    // 1.23 the Spectre's 1980s LCD: a faint grid behind the bar graph
    ctx.strokeStyle = 'rgba(61,255,122,0.05)'; ctx.lineWidth = Math.max(0.5, 0.5 * s);
    ctx.beginPath(); for (let x = ix; x < ix + iw; x += 4 * s) { ctx.moveTo(x, iy); ctx.lineTo(x, iy + ih); } for (let y = iy; y < iy + ih; y += 4 * s) { ctx.moveTo(ix, y); ctx.lineTo(ix + iw, y); } ctx.stroke();
  }
  if (st.bezel === 'glass') { const gl = ctx.createRadialGradient(g.cx, iy + ih, 0, g.cx, iy + ih, iw * 0.7); gl.addColorStop(0, st.glow + '30'); gl.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = gl; ctx.fillRect(ix, iy, iw, ih); }
  // inner shadow along the screen's top edge
  const ish = ctx.createLinearGradient(0, iy, 0, iy + ih * 0.25); ish.addColorStop(0, 'rgba(0,0,0,0.55)'); ish.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = ish; ctx.fillRect(ix, iy, iw, ih * 0.25);
  ctx.restore();
  ctx.strokeStyle = st.bezel === 'glass' ? st.glow : 'rgba(0,0,0,0.8)'; ctx.globalAlpha = st.bezel === 'glass' ? 0.7 : 1; ctx.lineWidth = 1 * s;
  roundRect(ctx, ix, iy, iw, ih, ir); ctx.stroke(); ctx.globalAlpha = 1;
  // the tach's unlit scale
  const t = g.track;
  if (g.layout === 'bar') {
    const n = barCount(g);
    for (let i = 0; i < n; i++) {
      const f0 = (i / n) * MAX_F, f1 = ((i + 0.72) / n) * MAX_F;
      // the Spectre's unlit LCD segments keep their colour, faintly (green, amber, red)
      ctx.fillStyle = st.design === 'spectre' ? (f0 >= 0.86 ? 'rgba(255,90,58,0.18)' : f0 >= 0.62 ? 'rgba(255,210,63,0.14)' : 'rgba(61,255,122,0.12)') : f0 >= 1 ? 'rgba(229,72,58,0.4)' : 'rgba(255,255,255,0.08)';
      t.seg(ctx, f0, f1);
    }
  } else if (st.design === 'corsair') {
    for (let i = 0; i < CORSAIR_CELLS; i++) { const f0 = (i / CORSAIR_CELLS) * MAX_F; ctx.fillStyle = f0 >= 1 ? 'rgba(229,72,58,0.45)' : 'rgba(255,255,255,0.08)'; t.seg(ctx, f0, f0 + (0.78 / CORSAIR_CELLS) * MAX_F); }
  } else {
    ctx.strokeStyle = 'rgba(255,255,255,0.09)'; t.stroke(ctx, 0, MAX_F, 0, t.tw);
    ctx.strokeStyle = 'rgba(229,72,58,0.55)'; t.stroke(ctx, 1, MAX_F, 0, t.tw);
  }
  // rpm numerals under the bar (every 1000 / 2000; every other one when tight)
  const step = redline > 12000 ? 2000 : 1000;
  const [xa] = t.pt(0, 0), [xb] = t.pt(MAX_F, 0);
  const per = (xb - xa) / ((redline * MAX_F) / step);
  const fs = Math.max(5 * s, Math.min(ih * 0.075, per * 0.8));
  const every = per < fs * 1.4 ? 2 : 1;
  ctx.font = `700 ${fs}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  for (let rpm = 0, n = 0; rpm <= redline * MAX_F + 1; rpm += step, n++) {
    const f = rpm / redline;
    const [x, y] = t.pt(f, -t.tw / 2 - 1.5 * s);
    ctx.fillStyle = f >= 1 ? '#ff6a5a' : st.ink; ctx.globalAlpha = 0.75;
    ctx.fillRect(x - 0.5 * s, y - 1 * s, 1 * s, 2.5 * s);
    if (n % every === 0 && g.layout === 'bar') ctx.fillText(String(rpm / 1000), x, y + 2 * s);
  }
  ctx.globalAlpha = 1;
  // the empty lamp strip (screen layouts) and the badge
  if (g.layout === 'screen') {
    for (const [x, y, rr] of lampSpots(g, st.lamps)) {
      ctx.fillStyle = 'rgba(255,255,255,0.07)'; ctx.beginPath();
      if (st.design === 'corsair') hexPath(ctx, x, y, rr * 1.08, false); else ctx.arc(x, y, rr, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 0.8 * s; ctx.stroke();
    }
  }
  if (st.design === 'vortex') wheelControls(ctx, g, s);
  if (st.badge && !g.narrow) {
    ctx.fillStyle = st.glow; ctx.globalAlpha = 0.75;
    ctx.font = `800 ${Math.max(5 * s, ih * 0.075)}px ${FONT}`;
    ctx.textBaseline = 'alphabetic';
    if (g.layout === 'screen') { ctx.textAlign = 'center'; ctx.fillText(st.badge, g.digits.x, g.gear.y + g.gear.h * 0.08 + Math.max(5 * s, ih * 0.075) * 0.4); }
    else { ctx.textAlign = 'right'; ctx.fillText(st.badge, g.gear.x - 4 * s, g.unit.y); }
    ctx.globalAlpha = 1;
  }
}

/** 1.23: cells in the Corsair's rpm bar. */
export const CORSAIR_CELLS = 24;

/** A flat-topped hexagon path (`fresh`: start a new path). */
export function hexPath(ctx: Ctx, x: number, y: number, r: number, fresh = true) {
  if (fresh) ctx.beginPath();
  for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + (i * Math.PI) / 3; const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r; if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); }
  ctx.closePath();
}

/** 1.23 the Vortex's steering wheel: coloured push buttons and a rotary knob on each side of the hub, paddles behind. */
function wheelControls(ctx: Ctx, g: Geo, s: number) {
  const hb = g.housing, bw = g.bezelW;
  // paddles peeking out above the hub at both top corners
  ctx.fillStyle = '#2a2c31';
  for (const side of [-1, 1]) {
    const x = side < 0 ? hb.x + bw * 0.2 : hb.x + hb.w - bw * 0.2;
    ctx.beginPath(); ctx.moveTo(x, hb.y + bw * 0.4); ctx.lineTo(x + side * -bw * 0.9, hb.y + bw * 0.4); ctx.lineTo(x + side * -bw * 0.6, hb.y + bw * 1.6); ctx.closePath(); ctx.fill();
  }
  const cols = ['#e5202e', '#ffc21a', '#1e7bff', '#22c55e'];
  const r = Math.max(1.6 * s, bw * 0.24);
  for (const side of [-1, 1]) {
    const x = side < 0 ? hb.x + bw / 2 : hb.x + hb.w - bw / 2;
    for (let k = 0; k < 2; k++) {
      const y = hb.y + hb.h * (0.3 + k * 0.22);
      ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.beginPath(); ctx.arc(x, y + 0.8 * s, r * 1.15, 0, Math.PI * 2); ctx.fill();
      const gg = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r);
      gg.addColorStop(0, '#ffffff'); gg.addColorStop(0.35, cols[(side < 0 ? 0 : 2) + k]); gg.addColorStop(1, '#000000');
      ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
    // a knurled rotary knob with a white index
    const ky = hb.y + hb.h * 0.82, kr = r * 1.35;
    ctx.fillStyle = '#3a3d44'; ctx.beginPath(); ctx.arc(x, ky, kr, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = Math.max(0.5, 0.5 * s); ctx.beginPath();
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; ctx.moveTo(x + Math.cos(a) * kr * 0.75, ky + Math.sin(a) * kr * 0.75); ctx.lineTo(x + Math.cos(a) * kr, ky + Math.sin(a) * kr); }
    ctx.stroke();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = Math.max(0.8, 0.9 * s); ctx.beginPath(); ctx.moveTo(x, ky); ctx.lineTo(x + side * kr * 0.5, ky - kr * 0.6); ctx.stroke();
  }
}

export function barCount(g: Geo) { return Math.max(16, Math.min(34, Math.round(g.housing.w / (6 * g.s)))); }

/** Lamp centres and radius for an n-lamp strip in the strip box. */
export function lampSpots(g: Geo, n: number): [number, number, number][] {
  if (n <= 0) return [];
  const b = g.strip;
  const pitch = b.w / n;
  const r = Math.min(b.h * 0.42, pitch * 0.4);
  const out: [number, number, number][] = [];
  for (let i = 0; i < n; i++) out.push([b.x + pitch * (i + 0.5), b.y + b.h / 2, r]);
  return out;
}

// ---------------------------------------------------------------- the lens (drawn over everything that moves)

export function drawGlass(ctx: Ctx, g: Geo, st: ClusterStyle) {
  ctx.clearRect(0, 0, g.W, g.H);
  const s = g.s;
  if (g.layout === 'dial') {
    const { cx, cy, R } = g;
    ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.clip();
    // a soft crescent of glare across the top-left of the lens
    const gl = ctx.createLinearGradient(cx - R, cy - R, cx + R * 0.2, cy + R * 0.1);
    gl.addColorStop(0, `rgba(255,255,255,${st.light ? 0.28 : st.design === 'wisp' ? 0.3 : 0.17})`); gl.addColorStop(0.55, 'rgba(255,255,255,0.03)'); gl.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gl;
    ctx.beginPath(); ctx.arc(cx, cy, R, Math.PI * 0.95, Math.PI * 1.75); ctx.quadraticCurveTo(cx, cy - R * 0.15, cx - R * 0.98, cy + R * 0.15); ctx.closePath(); ctx.fill();
    // a bright edge reflection at the bottom right
    ctx.strokeStyle = 'rgba(255,255,255,0.13)'; ctx.lineWidth = R * 0.03;
    ctx.beginPath(); ctx.arc(cx, cy, R * 0.97, Math.PI * 0.1, Math.PI * 0.4); ctx.stroke();
    if (st.cracked) {
      // the Tapeback's cracked lens: a star from a stone chip, upper right
      const rand = rng(4242);
      const ox = cx + R * 0.48, oy = cy - R * 0.5;
      ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = Math.max(0.6, 0.7 * s);
      for (let i = 0; i < 7; i++) {
        let a = (i / 7) * Math.PI * 2 + rand() * 0.5, x = ox, y = oy;
        ctx.beginPath(); ctx.moveTo(x, y);
        const len = R * (0.35 + rand() * 0.65);
        for (let k = 0; k < 4; k++) { a += (rand() - 0.5) * 0.5; x += Math.cos(a) * len / 4; y += Math.sin(a) * len / 4; ctx.lineTo(x, y); }
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.3)';
      ctx.beginPath(); ctx.arc(ox, oy, R * 0.1, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.beginPath(); ctx.arc(ox, oy, 1.6 * s, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    for (const p of g.pods) {
      const pg = ctx.createLinearGradient(p.x - p.r, p.y - p.r, p.x + p.r * 0.3, p.y);
      pg.addColorStop(0, 'rgba(255,255,255,0.2)'); pg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = pg; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, Math.PI, Math.PI * 1.8); ctx.closePath(); ctx.fill();
    }
    return;
  }
  const hb = g.housing;
  const ix = hb.x + g.bezelW, iy = hb.y + g.bezelW, iw = hb.w - 2 * g.bezelW, ih = hb.h - 2 * g.bezelW;
  ctx.save(); roundRect(ctx, ix, iy, iw, ih, Math.max(2 * s, Math.min(hb.h * 0.16, 14 * s) - g.bezelW * 0.6)); ctx.clip();
  const gl = ctx.createLinearGradient(ix, iy, ix + iw * 0.6, iy + ih);
  gl.addColorStop(0, 'rgba(255,255,255,0.12)'); gl.addColorStop(0.4, 'rgba(255,255,255,0.02)'); gl.addColorStop(0.41, 'rgba(255,255,255,0)');
  ctx.fillStyle = gl; ctx.fillRect(ix, iy, iw, ih);
  ctx.restore();
}
