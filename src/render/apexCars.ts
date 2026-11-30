// Rev Up — 1.29 Apex: the five tier-10 Apex cars' bodies, drawn through the same hooks as the Supercar Six (the shared
// renderer in src/render/car.ts merges APEX_ART into its SIX_ART table): profile, glass, wheels, engine bay, lamps and
// nitro trail here; shading, paint materials, kits, liveries, mastery rewards and the race-size pass from the renderer.
//   Zenith LS-1     land-speed streamliner: a needle nose, a bubble canopy set far back, a spatted rear wheel, twin tail
//                   fins, a cobalt arrow down the flank and a halo ring of light round the tail cone.
//   Obsidian F-7    stealth jet car: faceted flat panels, a gold-visored fighter canopy, ramp intakes with splitter plates,
//                   canted twin fins and a petal afterburner nozzle that glows.
//   Aurora H2       hydrogen fuel-cell grand tourer: a long glass roof cut into open cells, a light ribbon nose to tail
//                   that shifts from mint to violet, a pearl body with an iridescent sheen and a vapour outlet.
//   Tachyon AX-1    active-aero hybrid: an exposed carbon lattice through the flanks with a light bar running through it,
//                   moving flaps over the front wheels and a split, raised rear wing on actuators.
//   Helion Sixteen  retro-futurist V16 coupe: teardrop pontoon wings, chrome speed lines, four side exhausts, porthole
//                   lamps, a chrome waterfall grille and a boat tail with a dorsal seam.
// Original designs: no real makes, badges or logos. Coordinates are car metres, x from the tail, y up.
import type { P } from './car';
import type { SixArt, SixKit } from './supercarSix';

type XY = [number, number];
const T = { tire: '#111113', side: '#1c1c1f' };

// ---------------------------------------------------------------- shared pieces

function poly(k: SixKit, pts: XY[], f: string | CanvasGradient) { k.fill(pts.map(([x, y]) => k.pt(x, y)), f); }
function line(k: SixKit, pts: XY[], col: string | CanvasGradient, w: number) {
  const { ctx } = k;
  ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
}
function strokePts(k: SixKit, pts: P[], col: string | CanvasGradient, w: number, close = false) {
  const { ctx } = k;
  ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); if (close) ctx.closePath(); ctx.stroke();
}
/** The top planes' height at x, or `fb` where there is no top plane there (a tail or a nose face). */
const tyS = (k: SixKit, x: number, fb: number) => { const y = k.ty(x); return y > 0.2 ? y : fb; };
/** A recessed intake: dark falloff and a lit leading lip. */
function intake(k: SixKit, pts: XY[], lip: string) {
  const { ctx } = k;
  let x0 = Infinity, x1 = -Infinity;
  for (const [x] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); }
  const g = ctx.createLinearGradient(x1, 0, x0, 0);
  g.addColorStop(0, '#010102'); g.addColorStop(1, '#17191d');
  poly(k, pts, g);
  ctx.strokeStyle = lip; ctx.lineWidth = 0.016; ctx.lineJoin = 'round';
  k.path(pts.map(([x, y]) => k.pt(x, y))); ctx.stroke();
}
/** A glass panel on the top planes: dark at the ends, sky in the middle, an optional edge line. */
function glassTop(k: SixKit, x0: number, x1: number, u0: number, u1: number, edge?: string, tint = '120,152,178') {
  const { ctx } = k;
  const g = ctx.createLinearGradient(x0, 0, x1, 0);
  g.addColorStop(0, '#0d141b'); g.addColorStop(0.55, `rgba(${tint},${0.88 + k.lt * 0.1})`); g.addColorStop(1, '#101a23');
  const pts = k.topPatch(x0, x1, u0, u1, 0.003, 10);
  k.fill(pts, g);
  const n = (pts.length >> 1) - 1, near = pts.slice(0, n + 1), far = pts.slice(n + 1).reverse();
  const at = (i: number, t: number) => ({ x: near[i].x + (far[i].x - near[i].x) * t, y: near[i].y + (far[i].y - near[i].y) * t });
  strokePts(k, [at(Math.round(n * 0.3), 0.15), at(Math.round(n * 0.62), 0.8)], `rgba(235,245,255,${0.25 + k.lt * 0.2})`, 0.03);
  if (edge) strokePts(k, pts, edge, 0.012, true);
  return pts;
}
/** A wing element across the car: its section extruded along the depth, the near face filled. */
function wingEl(k: SixKit, sec: XY[], top: string, under: string, face: string) {
  const pts = sec.map(([x, y]) => k.pt(x, y));
  k.extrude(pts, (n) => (n.y > 0.35 ? top : n.y < -0.35 ? null : under));
  k.fill(pts, face);
}
function sideLamp(k: SixKit, pts: XY[], core: XY[], col: string) { poly(k, pts, '#0c0606'); poly(k, core, col); }
const mirrorStalk = (k: SixKit, x: number, y: number, col: string, w = 0.18) => {
  line(k, [[x + 0.06, y - 0.07], [x, y]], '#0f1115', 0.022);
  k.rect(x - w, y - 0.01, w + 0.02, 0.085, col, 0.04);
  k.ctx.strokeStyle = 'rgba(0,0,0,0.6)'; k.ctx.lineWidth = 0.01; k.ctx.stroke();
};
/** The accent, unless it is near-black (a black trim): then the fallback. */
function accOr(k: SixKit, fallback: string): string {
  const m = /^#([a-f\d]{6})$/i.exec(k.acc);
  if (!m) return fallback;
  const n = parseInt(m[1], 16), l = (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
  return l < 0.15 ? fallback : k.acc;
}
/** A polished chrome gradient running down a band (top light, dark horizon, bright lower kick). */
function chrome(k: SixKit, y0: number, y1: number): CanvasGradient {
  const g = k.ctx.createLinearGradient(0, y1, 0, y0);
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.35, '#c9d0d8'); g.addColorStop(0.5, '#4b525c'); g.addColorStop(0.62, '#e9eef3'); g.addColorStop(1, '#8a929c');
  return g;
}

// ---------------------------------------------------------------- the five rims

export type ApexRim = 'spat' | 'facet' | 'cell' | 'web' | 'deco';
interface RimIn { fin?: string; rimCol?: string; caliper?: string }

/** The five cars' own rim designs (drawn turning, y up, centred on the hub). */
export const APEX_RIMS: Record<ApexRim, (ctx: CanvasRenderingContext2D, R: number, w: RimIn, lit: (c: string, t: number) => string, detail: boolean) => void> = {
  // Zenith: a salt-flat aero disc: polished aluminium, a cobalt ring, three cooling slots and a domed hub
  spat(ctx, R, w, lit) {
    const col = w.fin ?? w.rimCol ?? '#d5dbe1', acc = w.caliper ?? '#2349ff';
    const face = ctx.createRadialGradient(-R * 0.35, R * 0.4, R * 0.05, 0, 0, R);
    face.addColorStop(0, '#ffffff'); face.addColorStop(0.55, col); face.addColorStop(0.85, lit(col, -0.3)); face.addColorStop(1, lit(col, 0.2));
    ctx.fillStyle = face; ctx.beginPath(); ctx.arc(0, 0, R * 0.97, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = acc; ctx.lineWidth = R * 0.05; ctx.beginPath(); ctx.arc(0, 0, R * 0.74, 0, Math.PI * 2); ctx.stroke();
    for (let i = 0; i < 3; i++) {
      ctx.save(); ctx.rotate((i * Math.PI * 2) / 3);
      ctx.fillStyle = '#0b0d10'; ctx.beginPath(); ctx.arc(0, 0, R * 0.88, -0.32, 0.32); ctx.arc(0, 0, R * 0.8, 0.32, -0.32, true); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    ctx.strokeStyle = 'rgba(0,0,0,0.22)'; ctx.lineWidth = R * 0.02; ctx.beginPath(); ctx.arc(0, 0, R * 0.5, 0, Math.PI * 2); ctx.stroke();
    const hub = ctx.createRadialGradient(-R * 0.06, R * 0.06, R * 0.01, 0, 0, R * 0.2);
    hub.addColorStop(0, '#ffffff'); hub.addColorStop(1, lit(col, -0.35));
    ctx.fillStyle = hub; ctx.beginPath(); ctx.arc(0, 0, R * 0.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = acc; ctx.beginPath(); ctx.arc(0, 0, R * 0.07, 0, Math.PI * 2); ctx.fill();
  },
  // Obsidian: a seven-point faceted star, each point split into a lit and a dark facet, a red ring at the lip
  facet(ctx, R, w, lit) {
    const col = w.fin ?? w.rimCol ?? '#33363c', acc = w.caliper ?? '#ff4d2e';
    ctx.strokeStyle = '#121316'; ctx.lineWidth = R * 0.1; ctx.beginPath(); ctx.arc(0, 0, R * 0.92, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = acc; ctx.lineWidth = R * 0.025; ctx.beginPath(); ctx.arc(0, 0, R * 0.86, 0, Math.PI * 2); ctx.stroke();
    const n = 7;
    for (let i = 0; i < n; i++) {
      ctx.save(); ctx.rotate((i * Math.PI * 2) / n);
      const h = Math.PI / n;
      ctx.fillStyle = lit(col, 0.35);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(R * 0.86, 0); ctx.lineTo(Math.cos(h * 0.55) * R * 0.34, Math.sin(h * 0.55) * R * 0.34); ctx.closePath(); ctx.fill();
      ctx.fillStyle = lit(col, -0.2);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(R * 0.86, 0); ctx.lineTo(Math.cos(-h * 0.55) * R * 0.34, Math.sin(-h * 0.55) * R * 0.34); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = '#0c0d0f';
    ctx.beginPath(); for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3 + Math.PI / 6; ctx.lineTo(Math.cos(a) * R * 0.17, Math.sin(a) * R * 0.17); } ctx.closePath(); ctx.fill();
    ctx.fillStyle = acc; ctx.beginPath(); ctx.arc(0, 0, R * 0.06, 0, Math.PI * 2); ctx.fill();
  },
  // Aurora: a pearl aero disc pierced by a ring of hexagonal cells, a mint ring and a pearl hub
  cell(ctx, R, w, lit) {
    const col = w.fin ?? w.rimCol ?? '#eef0ec', acc = w.caliper ?? '#3fe0b0';
    const face = ctx.createRadialGradient(-R * 0.3, R * 0.35, R * 0.05, 0, 0, R * 0.96);
    face.addColorStop(0, '#ffffff'); face.addColorStop(0.6, col); face.addColorStop(1, lit(col, -0.4));
    ctx.fillStyle = face; ctx.beginPath(); ctx.arc(0, 0, R * 0.96, 0, Math.PI * 2); ctx.fill();
    const hx = (cx: number, cy: number, r: number) => { ctx.beginPath(); for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3; ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); } ctx.closePath(); };
    for (const [rr, n, s] of [[0.68, 12, 0.11], [0.43, 7, 0.09]] as const) {
      for (let i = 0; i < n; i++) {
        const a = (i * Math.PI * 2) / n + (n === 7 ? 0.2 : 0);
        hx(Math.cos(a) * R * rr, Math.sin(a) * R * rr, R * s); ctx.fillStyle = '#0a1013'; ctx.fill();
        ctx.strokeStyle = lit(acc, 0.1); ctx.lineWidth = R * 0.012; ctx.stroke();
      }
    }
    ctx.strokeStyle = acc; ctx.lineWidth = R * 0.03; ctx.beginPath(); ctx.arc(0, 0, R * 0.9, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#f6f7f3'; ctx.beginPath(); ctx.arc(0, 0, R * 0.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = acc; hx(0, 0, R * 0.08); ctx.fill();
  },
  // Tachyon: a carbon web: ten thin spokes crossing in triangles, a yellow ring and a centre lock
  web(ctx, R, w, lit) {
    const col = w.fin ?? w.rimCol ?? '#202226', acc = w.caliper ?? '#ffd21a';
    ctx.strokeStyle = '#2a2d32'; ctx.lineWidth = R * 0.08; ctx.beginPath(); ctx.arc(0, 0, R * 0.93, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = acc; ctx.lineWidth = R * 0.03; ctx.beginPath(); ctx.arc(0, 0, R * 0.87, 0, Math.PI * 2); ctx.stroke();
    ctx.lineCap = 'round';
    const n = 5;
    for (let i = 0; i < n; i++) {
      const a = (i * Math.PI * 2) / n, b = a + Math.PI / n, c = a - Math.PI / n;
      ctx.strokeStyle = lit(col, 0.3); ctx.lineWidth = R * 0.07;
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * R * 0.2, Math.sin(a) * R * 0.2); ctx.lineTo(Math.cos(b) * R * 0.86, Math.sin(b) * R * 0.86); ctx.stroke();
      ctx.strokeStyle = col; ctx.lineWidth = R * 0.07;
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * R * 0.2, Math.sin(a) * R * 0.2); ctx.lineTo(Math.cos(c) * R * 0.86, Math.sin(c) * R * 0.86); ctx.stroke();
    }
    ctx.strokeStyle = lit(col, 0.2); ctx.lineWidth = R * 0.03; ctx.beginPath(); ctx.arc(0, 0, R * 0.55, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#121316'; ctx.beginPath(); ctx.arc(0, 0, R * 0.22, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = acc; ctx.beginPath(); for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3; ctx.lineTo(Math.cos(a) * R * 0.15, Math.sin(a) * R * 0.15); } ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#15161a'; ctx.beginPath(); ctx.arc(0, 0, R * 0.05, 0, Math.PI * 2); ctx.fill();
  },
  // Helion: a chrome art-deco turbine: a sunburst of curved fins, an ivory band at the lip, a stepped chrome cap
  deco(ctx, R, w, lit) {
    const col = w.fin ?? w.rimCol ?? '#d9dee3', acc = w.caliper ?? '#e9e4d6';
    ctx.strokeStyle = acc; ctx.lineWidth = R * 0.13; ctx.beginPath(); ctx.arc(0, 0, R * 0.92, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = lit(col, 0.3); ctx.lineWidth = R * 0.04; ctx.beginPath(); ctx.arc(0, 0, R * 0.83, 0, Math.PI * 2); ctx.stroke();
    const face = ctx.createLinearGradient(-R, R, R, -R);
    face.addColorStop(0, '#ffffff'); face.addColorStop(0.45, col); face.addColorStop(0.55, lit(col, -0.45)); face.addColorStop(1, lit(col, 0.25));
    ctx.fillStyle = face; ctx.beginPath(); ctx.arc(0, 0, R * 0.8, 0, Math.PI * 2); ctx.fill();
    for (let i = 0; i < 16; i++) {
      ctx.save(); ctx.rotate((i * Math.PI * 2) / 16);
      ctx.strokeStyle = i % 2 ? 'rgba(0,0,0,0.38)' : 'rgba(255,255,255,0.55)'; ctx.lineWidth = R * 0.03;
      ctx.beginPath(); ctx.moveTo(R * 0.26, 0); ctx.quadraticCurveTo(R * 0.55, R * 0.12, R * 0.78, R * 0.04); ctx.stroke();
      ctx.restore();
    }
    for (const [r, t] of [[0.3, -0.2], [0.22, 0.35], [0.13, -0.1]] as const) { ctx.fillStyle = lit(col, t); ctx.beginPath(); ctx.arc(0, 0, R * r, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = '#24385a'; ctx.beginPath(); ctx.arc(0, 0, R * 0.06, 0, Math.PI * 2); ctx.fill();
  },
};
/** Blurred race-speed tones of each rim: [outer disc, inner disc]. */
export const APEX_RIM_TONE: Record<ApexRim, [string, string]> = {
  spat: ['rgb(205,212,220)', 'rgb(40,70,230)'], facet: ['rgb(46,48,54)', 'rgb(240,80,50)'], cell: ['rgb(222,226,220)', 'rgb(70,210,170)'],
  web: ['rgb(36,38,42)', 'rgb(250,210,30)'], deco: ['rgb(220,214,198)', 'rgb(200,206,212)'],
};
/** How each rim reads blurred at race size. */
export const APEX_RACE_RIMS: Record<ApexRim, { n: number; w: number; holes?: boolean; twin?: boolean }> = {
  spat: { n: 3, w: 0.08, holes: true }, facet: { n: 7, w: 0.16 }, cell: { n: 12, w: 0.08, holes: true }, web: { n: 5, w: 0.1, twin: true }, deco: { n: 16, w: 0.05 },
};

// ---------------------------------------------------------------- Zenith LS-1

const zenith: SixArt = {
  // a salt-flat streamliner: a tail that tapers to a cone, a bubble canopy set well back, a long falling bonnet to a needle
  def: {
    L: 5.42, width: 1.94, rx: 1.32, fx: 4.3, r: 0.34, tireW: 0.12, rearTireW: 0.15, sill: 0.12, archGap: 0.02, flare: 0,
    profile: [[0.14, 0.15, 0.02], [0, 0.36, 0.05], [0.06, 0.52, 0.08], [0.55, 0.72, 0.3], [1.55, 0.86, 0.3], [2.05, 0.93, 0.12], [2.55, 1.12, 0.14, 'g'],
      [3.15, 0.86, 0.08], [4.4, 0.64, 0.4], [5.3, 0.36, 0.08], [5.42, 0.27, 0.02], [5.34, 0.15, 0.02]],
    glass: [[[2.1, 0.9, 0.03], [2.36, 1.06, 0.08], [2.62, 1.07, 0.04], [3.04, 0.88, 0.02]]],
    belt: 0.86, wheel: { kind: 'spat', rim: 0.8, ...T, caliper: '#2349ff', rimCol: '#d5dbe1' }, cabin: { seat: '#1b2140', single: true, cage: true },
  },
  engine: { x0: 0.55, x1: 1.95, mid: true, kind: 'v12', col: '#2349ff', turbo: 2, lid: 'paint' },
  tail: { x: 0.34, y: 0.66, len: 0.46 }, lampY: 0.44, gloss: 1, number: '01',
  look: { paint: '#dfe3e7', trim: '#2349ff' },
  trail: { ys: [0.36], len: 2.3, x0: -0.04, cols: ['rgba(255,255,255,0.98)', 'rgba(120,150,255,0.92)', 'rgba(60,80,255,0.45)', 'rgba(40,60,255,0)'] },
  body(k) {
    // polished aluminium: a long bright highlight along the shoulder and a cool reflection of the salt below the waist
    const { ctx, d } = k;
    const g = ctx.createLinearGradient(0, 0.84, 0, 0.18);
    g.addColorStop(0, `rgba(255,255,255,${0.28 + k.lt * 0.2})`); g.addColorStop(0.18, 'rgba(255,255,255,0)'); g.addColorStop(0.7, 'rgba(70,90,120,0.12)'); g.addColorStop(1, 'rgba(230,236,244,0.22)');
    ctx.fillStyle = g; ctx.fillRect(-0.2, 0, d.L + 0.4, 1.2);
    line(k, [[0.4, 0.69], [1.6, 0.82], [3.2, 0.8], [4.6, 0.6], [5.25, 0.4]], `rgba(255,255,255,${0.55 + k.lt * 0.3})`, 0.012);
  },
  side(k) {
    const { ctx, d, paint } = k, cob = accOr(k, '#2349ff');
    k.seam([[3.04, 0.86], [3.1, 0.42], [3.02, d.sill + 0.06]]);
    k.seam([[2.08, 0.9], [2.06, 0.5]]);
    // the cobalt arrow: a long tapering band from the needle to the tail cone, edged in white
    const arrow: XY[] = [[5.28, 0.4], [4.2, 0.5], [2.6, 0.54], [1.2, 0.56], [0.3, 0.52], [0.3, 0.44], [1.2, 0.46], [2.6, 0.44], [4.2, 0.42]];
    poly(k, arrow, cob);
    line(k, [[5.28, 0.405], [4.2, 0.505], [2.6, 0.545], [1.2, 0.565], [0.3, 0.525]], 'rgba(255,255,255,0.8)', 0.008);
    // the front wheel's tight fairing lip and a teardrop mirror pod
    line(k, [[d.fx - d.r - 0.06, 0.5], [d.fx, 0.56], [d.fx + d.r + 0.06, 0.48]], k.lit(paint, 0.3), 0.02);
    // the needle's slit headlamp and the halo ring round the tail cone (the tail lamp)
    poly(k, [[4.82, 0.5], [5.26, 0.4], [5.28, 0.37], [4.84, 0.465]], '#07080b');
    poly(k, [[4.88, 0.485], [5.24, 0.4], [5.25, 0.39], [4.89, 0.475]], k.glow > 0 ? '#ffffff' : '#dbe6ff');
    ctx.fillStyle = '#0a0b0e'; ctx.beginPath(); ctx.ellipse(0.06, 0.36, 0.05, 0.11, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ff2a35'; ctx.lineWidth = 0.022; ctx.beginPath(); ctx.ellipse(0.06, 0.36, 0.06, 0.13, 0, 0, Math.PI * 2); ctx.stroke();
    sideLamp(k, [[0.12, 0.62], [0.6, 0.735], [0.6, 0.755], [0.12, 0.645]], [[0.14, 0.628], [0.58, 0.739], [0.58, 0.749], [0.14, 0.638]], '#ff2a35');
    // the record-car roundel (left off under a livery), the model script, a push-bar notch
    if (!k.dressed) {
      ctx.fillStyle = '#f7f8fa'; ctx.beginPath(); ctx.arc(3.5, 0.66, 0.11, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = cob; ctx.lineWidth = 0.016; ctx.stroke();
      ctx.save(); ctx.translate(3.5, 0.66); ctx.scale(0.0115, -0.0115); ctx.fillStyle = '#101522'; ctx.font = 'italic 900 12px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('01', 0, 0.8); ctx.restore();
    }
    if (k.detail) { k.label('ZENITH', 3.9, 0.3, 0.05, cob, 'italic 900'); k.label('LS-1', 0.7, 0.6, 0.05, cob, 'italic 900'); }
    poly(k, [[3.12, 0.88], [2.98, 0.94], [2.86, 0.93], [2.94, 0.885]], '#0d1014');
  },
  top(k) {
    const { ctx, paint } = k, cob = accOr(k, '#2349ff');
    {
    // the rear wheel spat: a polished panel over the wheel, a shut line, a cobalt pinstripe and a cooling gill
      const { d } = k, rx = d.rx, R = d.r + 0.06, paint = k.paint;
      const spat: XY[] = [[rx - R - 0.04, 0.17]];
      for (let i = 0; i <= 10; i++) { const t = Math.PI - (i / 10) * Math.PI; spat.push([rx + Math.cos(t) * (R + 0.02), 0.34 + Math.sin(t) * 0.3]); }
      spat.push([rx + R + 0.02, 0.15]);
      const sg = ctx.createLinearGradient(0, 0.62, 0, 0.12);
      sg.addColorStop(0, k.lit(paint, 0.15)); sg.addColorStop(0.55, k.lit(paint, -0.05)); sg.addColorStop(1, k.lit(paint, -0.32));
      poly(k, spat, sg);
      strokePts(k, spat.map(([x, y]) => k.pt(x, y)), 'rgba(0,0,0,0.45)', 0.01, true);
      line(k, [[rx - R + 0.04, 0.2], [rx + R - 0.02, 0.19]], cob, 0.012);
      for (let i = 0; i < 3; i++) poly(k, [[rx + R - 0.2 + i * 0.06, 0.32], [rx + R - 0.16 + i * 0.06, 0.32], [rx + R - 0.1 + i * 0.06, 0.5], [rx + R - 0.14 + i * 0.06, 0.5]], '#090a0d');
    }
    // the cobalt spine nose to tail, the bubble canopy, NACA ducts in the bonnet
    k.stripes([[0.46, 0.54]], cob);
    k.stripes([[0.455, 0.462], [0.538, 0.545]], '#ffffff');
    glassTop(k, 2.12, 2.52, 0.24, 0.76, k.lit(paint, 0.3), '140,170,220');
    if (!k.open) {
      for (const u of [0.28, 0.72]) {
        const y = (x: number) => k.ty(x) + 0.003;
        k.fill([k.P3(3.6, u - 0.03, y(3.6)), k.P3(4.15, u - 0.08, y(4.15)), k.P3(4.15, u + 0.08, y(4.15)), k.P3(3.6, u + 0.03, y(3.6))], '#0a0c10');
      }
      ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 0.008;
      for (let i = 0; i < 6; i++) k.across(0.7 + i * 0.2, 0.36, 0.64, 0.004);
    }
    // twin tail fins: tall, raked, polished, each with a cobalt leading edge and a red tip light
    for (const u of [0.8, 0.2]) {
      const F = (x: number, y: number) => k.P3(x, u, y);
      const fin = [F(1.5, tyS(k, 1.5, 0.84)), F(0.62, 1.12), F(0.22, 1.14), F(0.2, tyS(k, 0.2, 0.6))];
      k.fill(fin, u > 0.5 ? k.lit(paint, -0.25) : k.lit(paint, 0.08));
      strokePts(k, [fin[0], fin[1]], cob, 0.018);
      strokePts(k, [fin[1], fin[2]], k.lit(paint, 0.5), 0.01);
      const tip = F(0.22, 1.13); k.rect(tip.x - 0.01, tip.y - 0.02, 0.05, 0.03, '#ff2a35', 0.01);
    }
    // a flat belly pan and a short diffuser under the cone
    k.carbon([k.pt(0.1, 0.06), k.pt(0.9, 0.09), k.pt(0.9, 0.13), k.pt(0.14, 0.2)]);
    void paint;
  },
  face(k) {
    const cob = accOr(k, '#2349ff');
    // a tiny oval ram intake under the needle, slit lamps either side, a cobalt chin
    k.fill(k.ellipse(0.5, 0.25, 0.14, 0.05), '#040506');
    k.fill(k.ellipse(0.5, 0.25, 0.1, 0.025), '#1d2026');
    for (const [a, b] of [[0.08, 0.32], [0.68, 0.92]] as const) {
      k.fill(k.quad(a, b, 0.3, 0.33), '#07080a');
      k.fill(k.quad(a + 0.02, b - 0.02, 0.306, 0.322), k.glow > 0 ? '#ffffff' : k.lens(false));
    }
    k.fill(k.quad(0.1, 0.9, 0.16, 0.18), cob);
  },
};

// ---------------------------------------------------------------- Obsidian F-7

const obsidian: SixArt = {
  // flat facets everywhere: a kicked tail, a long fighter canopy, a sharp cowl and a chisel nose
  def: {
    L: 4.66, width: 2.08, rx: 1.02, fx: 3.72, r: 0.35, tireW: 0.15, rearTireW: 0.19, sill: 0.12, archGap: 0.025, flare: 0.05,
    profile: [[0.06, 0.14, 0.01], [0, 0.3, 0.01], [0, 0.7, 0.01], [0.08, 0.87, 0.01], [0.9, 0.92, 0.01], [1.55, 1.0, 0.01], [1.95, 1.13, 0.02], [2.45, 1.15, 0.02, 'g'],
      [3.2, 0.82, 0.01], [3.9, 0.66, 0.01], [4.5, 0.42, 0.01], [4.66, 0.3, 0.01], [4.6, 0.14, 0.01]],
    glass: [[[1.98, 0.93, 0.01], [2.12, 1.08, 0.02], [2.45, 1.1, 0.02], [3.1, 0.84, 0.01]]],
    belt: 0.84, wheel: { kind: 'facet', rim: 0.78, ...T, caliper: '#ff4d2e', rimCol: '#33363c' }, cabin: { seat: '#2a1612' },
  },
  engine: { x0: 0.35, x1: 1.75, mid: true, kind: 'v8', col: '#ff4d2e', turbo: 2, lid: 'louvre' },
  tail: { x: 0.04, y: 0.79, len: 0.08 }, lampY: 0.5, gloss: 0.55, number: 'F7',
  look: { paint: '#1a1c21', trim: '#ff4d2e' },
  trail: { ys: [0.5], len: 1.9, x0: -0.06, cols: ['rgba(255,248,236,0.98)', 'rgba(255,120,50,0.92)', 'rgba(180,70,255,0.5)', 'rgba(120,40,255,0)'] },
  body(k) {
    // flat-shaded facets: each panel catches the light at its own angle, with a fine seam between them
    const { ctx } = k;
    const F: [XY[], number][] = [
      [[[0.0, 0.72], [0.9, 0.9], [1.5, 0.86], [1.4, 0.56], [0.0, 0.52]], 0.1],
      [[[1.5, 0.86], [3.2, 0.8], [3.9, 0.64], [3.3, 0.56], [1.4, 0.56]], 0.16],
      [[[3.9, 0.64], [4.5, 0.42], [4.66, 0.3], [4.0, 0.36], [3.3, 0.56]], 0.04],
      [[[0.0, 0.52], [1.4, 0.56], [3.3, 0.56], [4.0, 0.36], [4.6, 0.14], [0.06, 0.14]], -0.14],
    ];
    for (const [pts, t] of F) poly(k, pts, k.lit(k.paint, t + k.lt * 0.05));
    ctx.globalAlpha = 0.7;
    line(k, [[0.0, 0.52], [1.4, 0.56], [3.3, 0.56], [4.0, 0.36], [4.66, 0.3]], 'rgba(0,0,0,0.6)', 0.008);
    line(k, [[0.02, 0.525], [1.4, 0.565], [3.3, 0.565], [4.0, 0.37]], `rgba(200,210,225,${0.35 + k.lt * 0.25})`, 0.006);
    line(k, [[1.5, 0.86], [1.4, 0.56]], 'rgba(0,0,0,0.5)', 0.008);
    line(k, [[3.9, 0.64], [3.3, 0.56]], 'rgba(255,255,255,0.16)', 0.008);
    ctx.globalAlpha = 1;
  },
  side(k) {
    const { ctx, d, paint } = k, red = accOr(k, '#ff4d2e');
    k.seam([[3.08, 0.84], [3.14, 0.58], [3.06, d.sill + 0.06]]);
    // the gold visor over the canopy glass
    const gv = ctx.createLinearGradient(2.0, 1.1, 3.0, 0.85);
    gv.addColorStop(0, 'rgba(255,190,90,0.15)'); gv.addColorStop(0.5, 'rgba(255,200,110,0.42)'); gv.addColorStop(1, 'rgba(200,120,40,0.2)');
    poly(k, [[1.99, 0.935], [2.13, 1.075], [2.45, 1.095], [3.08, 0.845]], gv);
    // the fighter ramp intake ahead of the rear wheel, a splitter plate standing off it
    intake(k, [[2.12, 0.74], [1.42, 0.68], [1.44, 0.34], [2.18, 0.4]], k.lit(paint, 0.35));
    poly(k, [[2.24, 0.76], [2.18, 0.76], [2.24, 0.38], [2.3, 0.38]], k.lit(paint, 0.25));
    line(k, [[2.25, 0.755], [2.29, 0.39]], red, 0.008);
    // stencils: a red rescue arrow, a no-step mark, low-vis lettering
    poly(k, [[3.5, 0.5], [3.3, 0.5], [3.3, 0.48], [3.5, 0.48], [3.5, 0.46], [3.56, 0.49], [3.5, 0.52]], red);
    // the chevron lamp at the nose corner and the slit tail light
    poly(k, [[4.12, 0.6], [4.5, 0.47], [4.58, 0.42], [4.2, 0.54]], '#08090b');
    line(k, [[4.18, 0.57], [4.36, 0.51], [4.5, 0.455]], k.glow > 0 ? '#ffffff' : '#ffe9e2', 0.014);
    line(k, [[4.24, 0.535], [4.36, 0.51]], red, 0.01);
    sideLamp(k, [[0, 0.74], [0.4, 0.81], [0.4, 0.83], [0, 0.77]], [[0, 0.75], [0.38, 0.815], [0.38, 0.822], [0, 0.758]], '#ff2433');
    // the afterburner: a petal nozzle at the tail, its core lit hot
    const cx = 0.02, cy = 0.48;
    ctx.fillStyle = '#0d0e11'; ctx.beginPath(); ctx.ellipse(cx, cy, 0.07, 0.16, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#3a3d44'; ctx.lineWidth = 0.008;
    for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * 0.035, cy + Math.sin(a) * 0.08); ctx.lineTo(cx + Math.cos(a) * 0.07, cy + Math.sin(a) * 0.16); ctx.stroke(); }
    const core = ctx.createRadialGradient(cx, cy, 0.005, cx, cy, 0.09);
    core.addColorStop(0, '#fff2d8'); core.addColorStop(0.4, red); core.addColorStop(1, 'rgba(120,40,255,0)');
    ctx.fillStyle = core; ctx.beginPath(); ctx.ellipse(cx, cy, 0.04, 0.09, 0, 0, Math.PI * 2); ctx.fill();
    // a black sill blade with a red edge
    k.rect(d.rx + d.r + 0.08, d.sill - 0.02, d.fx - d.rx - 2 * d.r - 0.16, 0.06, '#08090b', 0.01);
    k.rect(d.rx + d.r + 0.08, d.sill + 0.035, d.fx - d.rx - 2 * d.r - 0.16, 0.008, red);
    if (k.detail) { k.label('F-7', 3.42, 0.62, 0.06, 'rgba(150,156,166,0.85)', 'italic 900'); k.label('OBSIDIAN', 0.5, 0.62, 0.035, 'rgba(150,156,166,0.7)', '800'); k.label('NO STEP', 1.0, 0.86, 0.025, 'rgba(150,156,166,0.55)', '800'); }
    mirrorStalk(k, 3.14, 0.86, '#121317', 0.15);
  },
  top(k) {
    const { ctx, paint } = k, red = accOr(k, '#ff4d2e');
    // faceted top planes: alternating tones split down the spine
    k.fill(k.topPatch(0.1, 1.9, 0.5, 0.9, 0.002, 6), k.lit(paint, 0.12));
    k.fill(k.topPatch(3.25, 4.5, 0.5, 0.92, 0.002, 6), k.lit(paint, 0.08));
    strokePts(k, [k.P3(0.1, 0.5, k.ty(0.1) + 0.004), k.P3(1.9, 0.5, k.ty(1.9) + 0.004)], 'rgba(255,255,255,0.12)', 0.006);
    if (!k.open) {
      // radar-absorbing serrated exhaust louvres over the engine
      ctx.strokeStyle = '#050506'; ctx.lineWidth = 0.022;
      for (let i = 0; i < 7; i++) k.across(0.4 + i * 0.15, 0.3, 0.7, 0.004);
      // a pair of flush chisel intakes on the bonnet
      for (const [u0, u1] of [[0.16, 0.36], [0.64, 0.84]] as const) k.fill(k.topPatch(3.6, 4.1, u0, u1, 0.002, 3), '#060708');
    }
    // canted twin fins: each leans outward, with a red tip light
    for (const [u, lean] of [[0.78, 0.12], [0.22, -0.12]] as const) {
      const b0 = k.P3(0.95, u, tyS(k, 0.95, 0.92)), b1 = k.P3(0.3, u, tyS(k, 0.3, 0.88)), t1 = k.P3(0.12, u + lean, 1.22), t0 = k.P3(0.5, u + lean, 1.2);
      k.fill([b0, t0, t1, b1], u > 0.5 ? '#0c0d10' : k.lit(paint, 0.06));
      strokePts(k, [b0, t0, t1], k.lit(paint, 0.4), 0.008);
      k.fill([t1, k.pt(t1.x + 0.08, t1.y - 0.004), k.pt(t1.x + 0.07, t1.y - 0.03), k.pt(t1.x - 0.005, t1.y - 0.03)], red);
    }
    // the gold canopy glass from above
    glassTop(k, 1.97, 2.43, 0.22, 0.78, 'rgba(255,190,100,0.6)', '190,150,90');
    // a sharp carbon splitter, a stepped diffuser
    k.carbon([k.pt(4.2, 0.08), k.pt(4.74, 0.08), k.pt(4.72, 0.12), k.pt(4.22, 0.14)]);
    k.carbon([k.pt(-0.05, 0.08), k.pt(0.7, 0.1), k.pt(0.7, 0.15), k.pt(-0.03, 0.3)]);
  },
  face(k) {
    const red = accOr(k, '#ff4d2e');
    // a chisel nose: two diamond intakes, chevron light blades, a red splitter edge
    for (const s of [1, -1]) {
      const U = (u: number) => (s > 0 ? u : 1 - u);
      k.fill([k.fp(U(0.06), 0.24), k.fp(U(0.2), 0.32), k.fp(U(0.38), 0.24), k.fp(U(0.2), 0.16)], '#040405');
      strokePts(k, [k.fp(U(0.04), 0.4), k.fp(U(0.16), 0.36), k.fp(U(0.3), 0.4)], k.glow > 0 ? '#ffffff' : '#ffe9e2', 0.014);
    }
    k.fill(k.quad(0.44, 0.56, 0.2, 0.34), '#08090b');
    k.fill(k.quad(0.0, 1.0, 0.115, 0.125), red);
  },
};

// ---------------------------------------------------------------- Aurora H2

const aurora: SixArt = {
  // a long, soft grand tourer: a teardrop glasshouse running far back, a falling tail, a low rounded bonnet
  def: {
    L: 5.04, width: 2.0, rx: 1.08, fx: 3.92, r: 0.36, tireW: 0.14, rearTireW: 0.165, sill: 0.15, archGap: 0.02, flare: 0.03,
    profile: [[0.06, 0.17, 0.02], [0, 0.32, 0.03], [0.02, 0.66, 0.08], [0.3, 0.8, 0.25], [1.2, 0.98, 0.4], [1.9, 1.2, 0.35], [2.55, 1.22, 0.3, 'g'],
      [3.35, 0.88, 0.12], [4.55, 0.7, 0.3], [4.98, 0.48, 0.1], [5.04, 0.32, 0.03], [4.95, 0.16, 0.02]],
    glass: [
      [[1.35, 0.95, 0.03], [1.85, 1.14, 0.1], [2.5, 1.17, 0.05], [2.5, 0.94, 0.02]],
      [[2.58, 0.94, 0.02], [2.58, 1.16, 0.03], [3.25, 0.9, 0.02]],
    ],
    belt: 0.92, wheel: { kind: 'cell', rim: 0.78, ...T, caliper: '#3fe0b0', rimCol: '#eef0ec' }, cabin: { seat: '#d8d2c4' },
  },
  engine: { x0: 3.35, x1: 4.65, kind: 'e4', col: '#3fe0b0', hybrid: true },
  tail: { x: 0.06, y: 0.72, len: 0.2 }, lampY: 0.5, gloss: 1, number: 'H2',
  look: { paint: '#f4f1ea', trim: '#3fe0b0' },
  trail: { ys: [0.36], len: 2.6, cols: ['rgba(255,255,255,0.98)', 'rgba(110,255,210,0.92)', 'rgba(170,120,255,0.5)', 'rgba(150,110,255,0)'] },
  body(k) {
    // pearl: an iridescent sheen that runs mint at the nose to violet at the tail, and a soft sculpted cove
    const { ctx, d } = k;
    const ir = ctx.createLinearGradient(d.L, 0, 0, 0);
    ir.addColorStop(0, 'rgba(63,224,176,0.16)'); ir.addColorStop(0.5, 'rgba(120,180,255,0.1)'); ir.addColorStop(1, 'rgba(160,110,255,0.16)');
    ctx.fillStyle = ir; ctx.fillRect(-0.2, 0, d.L + 0.4, 1.3);
    const cove = ctx.createLinearGradient(0, 0.66, 0, 0.32);
    cove.addColorStop(0, 'rgba(40,60,80,0)'); cove.addColorStop(0.6, 'rgba(40,60,80,0.16)'); cove.addColorStop(1, 'rgba(40,60,80,0.03)');
    poly(k, [[d.fx - 0.36, 0.62], [2.4, 0.66], [d.rx + 0.42, 0.62], [d.rx + 0.4, 0.34], [2.4, 0.33], [d.fx - 0.42, 0.36]], cove);
    line(k, [[d.fx - 0.42, 0.35], [2.4, 0.325], [d.rx + 0.42, 0.345]], `rgba(255,255,255,${0.55 + k.lt * 0.3})`, 0.012);
  },
  side(k) {
    const { ctx, d, paint } = k, mint = k.acc;
    k.seam([[3.28, 0.9], [3.34, 0.48], [3.24, d.sill + 0.06]]);
    k.seam([[2.54, 0.94], [2.56, 0.46]]);
    // the light ribbon along the shoulder: mint at the nose, violet at the tail, one unbroken line
    const rib = ctx.createLinearGradient(d.L, 0, 0, 0);
    rib.addColorStop(0, k.glow > 0 ? '#ffffff' : mint); rib.addColorStop(0.55, k.mix(mint, '#8a7bff', 0.5)); rib.addColorStop(1, '#a070ff');
    line(k, [[4.95, 0.52], [4.5, 0.66], [3.4, 0.82], [2.4, 0.88], [1.2, 0.86], [0.4, 0.76], [0.04, 0.68]], rib, 0.018);
    line(k, [[4.95, 0.52], [4.5, 0.66], [3.4, 0.82], [2.4, 0.88], [1.2, 0.86], [0.4, 0.76], [0.04, 0.68]], 'rgba(255,255,255,0.55)', 0.005);
    // the fuel-cell cove behind the front wheel: a mint-lit slot and the H2 badge
    for (let i = 0; i < 3; i++) { const y = 0.44 + i * 0.05; poly(k, [[3.2, y], [2.96 + i * 0.02, y + 0.004], [2.96 + i * 0.02, y + 0.026], [3.2, y + 0.03]], '#0a1416'); line(k, [[3.19, y + 0.004], [3.19, y + 0.026]], mint, 0.01); }
    // the vapour outlet at the tail, and a faint plume of water vapour when lit
    k.rect(0.02, 0.24, 0.24, 0.05, '#1a2228', 0.02);
    k.rect(0.04, 0.255, 0.2, 0.02, mint, 0.01);
    if (k.lt > 0 || k.glow > 0) { const v = ctx.createLinearGradient(0, 0, -0.5, 0); v.addColorStop(0, 'rgba(220,250,255,0.35)'); v.addColorStop(1, 'rgba(220,250,255,0)'); ctx.fillStyle = v; ctx.beginPath(); ctx.ellipse(-0.2, 0.28, 0.3, 0.06, 0, 0, Math.PI * 2); ctx.fill(); }
    // the slim wraparound lamps front and back
    poly(k, [[4.62, 0.62], [4.96, 0.5], [4.98, 0.47], [4.6, 0.6]], k.glow > 0 ? '#ffffff' : '#e6fff7');
    sideLamp(k, [[0, 0.66], [0.32, 0.74], [0.32, 0.76], [0, 0.69]], [[0, 0.67], [0.3, 0.745], [0.3, 0.752], [0, 0.678]], '#ff3a6a');
    // a pearl sill with a mint blade
    k.rect(d.rx + d.r + 0.1, d.sill - 0.01, d.fx - d.rx - 2 * d.r - 0.2, 0.06, k.lit(paint, -0.18), 0.02);
    k.rect(d.rx + d.r + 0.1, d.sill + 0.045, d.fx - d.rx - 2 * d.r - 0.2, 0.008, mint);
    if (k.detail) {
      ctx.fillStyle = '#0f2a26'; ctx.beginPath(); ctx.arc(3.06, 0.7, 0.055, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = mint; ctx.lineWidth = 0.008; ctx.stroke();
      k.label('H2', 3.025, 0.685, 0.038, mint, '900');
      k.label('AURORA', 0.4, 0.5, 0.045, k.mix(mint, '#6a5bd8', 0.4), 'italic 800');
      k.handle(2.9, 0.82, true);
    }
    mirrorStalk(k, 3.18, 0.95, paint, 0.17);
  },
  top(k) {
    const { ctx, paint } = k, mint = k.acc;
    // the open-cell canopy: one sweep of glass from the screen to the tail, cut by a pearl lattice of hexagonal cells
    const pts = glassTop(k, 1.3, 2.52, 0.12, 0.88, k.lit(paint, 0.2), '110,170,190');
    ctx.save(); k.path(pts); ctx.clip();
    ctx.strokeStyle = k.lit(paint, 0.05); ctx.lineWidth = 0.016; ctx.lineJoin = 'round';
    const cw = 0.2, ch = 0.17;
    for (let i = 0; i < 12; i++) for (let j = 0; j < 5; j++) {
      const x = 1.2 + i * cw + (j % 2) * cw * 0.5, u = 0.18 + j * ch;
      if (x > 2.6 || u > 0.9) continue;
      const y = tyS(k, x, 1.1) + 0.006;
      ctx.beginPath();
      for (let n = 0; n <= 6; n++) { const a = (n / 6) * Math.PI * 2; const p = k.P3(x + Math.cos(a) * cw * 0.48, u + Math.sin(a) * ch * 0.55, y); if (n) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y); }
      ctx.stroke();
    }
    ctx.restore();
    // a mint seam down the bonnet and the flush charge flap
    k.stripes([[0.497, 0.503]], mint);
    if (!k.open) k.fill(k.topPatch(4.1, 4.32, 0.7, 0.84, 0.002, 3), k.lit(paint, -0.08));
    // a soft tail lip with the ribbon across it
    if (!k.noWing) {
      wingEl(k, [[0.02, 0.7], [0.4, 0.76], [0.38, 0.79], [0.03, 0.75]], k.lit(paint, 0.12), k.lit(paint, -0.2), k.lit(paint, 0.02));
      line(k, [[0.03, 0.745], [0.38, 0.785]], '#a070ff', 0.01);
    }
    
  },
  face(k) {
    const mint = k.acc;
    // a closed pearl face: the full-width ribbon, a fine mint mesh slot, round fog lamps in the cove
    k.fill(k.quad(0.02, 0.98, 0.44, 0.47), k.glow > 0 ? '#ffffff' : mint);
    k.fill(k.quad(0.0, 1.0, 0.43, 0.44), 'rgba(0,0,0,0.3)');
    k.fill(k.quad(0.28, 0.72, 0.22, 0.3), '#061012');
    for (let i = 0; i < 5; i++) k.fill(k.quad(0.3, 0.7, 0.232 + i * 0.014, 0.236 + i * 0.014), k.mix(mint, '#000000', 0.5));
    for (const u of [0.12, 0.88]) { k.fill(k.ellipse(u, 0.27, 0.05, 0.035), '#0b1214'); k.fill(k.ellipse(u, 0.27, 0.03, 0.02), k.lens(false)); }
  },
};

// ---------------------------------------------------------------- Tachyon AX-1

const tachyon: SixArt = {
  // a compact mid-engined wedge with a cab-forward canopy, a high split tail and short overhangs
  def: {
    L: 4.61, width: 2.06, rx: 1.0, fx: 3.66, r: 0.35, tireW: 0.155, rearTireW: 0.2, sill: 0.1, archGap: 0.028, flare: 0.07,
    profile: [[0.05, 0.12, 0.02], [0, 0.26, 0.02], [0, 0.72, 0.02], [0.12, 0.84, 0.03], [0.8, 0.88, 0.12], [1.6, 0.98, 0.2], [2.1, 1.1, 0.12], [2.5, 1.12, 0.1, 'g'],
      [3.15, 0.8, 0.05], [3.4, 0.78, 0.08], [3.9, 0.74, 0.12], [4.35, 0.52, 0.08], [4.61, 0.34, 0.03], [4.61, 0.2, 0.02], [4.52, 0.1, 0.01]],
    glass: [[[2.05, 0.86, 0.03], [2.2, 1.04, 0.06], [2.5, 1.07, 0.04], [3.05, 0.82, 0.02]]],
    belt: 0.8, wheel: { kind: 'web', rim: 0.78, tire: '#0f0f10', side: '#1a1a1d', caliper: '#ffd21a', rimCol: '#202226' }, cabin: { seat: '#16171a', cage: true },
  },
  engine: { x0: 0.38, x1: 1.75, mid: true, kind: 'v8', col: '#ffd21a', hybrid: true, lid: 'louvre' },
  tail: { x: 0.02, y: 0.76, len: 0.06 }, lampY: 0.48, gloss: 0.95, number: 'AX',
  look: { paint: '#ffd21a', trim: '#16171a' },
  trail: { ys: [0.4], len: 1.5, x0: -0.04, cols: ['rgba(255,255,245,0.98)', 'rgba(255,220,60,0.92)', 'rgba(90,150,255,0.45)', 'rgba(60,120,255,0)'] },
  body(k) {
    // the exposed lattice: the flank between the wheels is an open carbon frame of triangles over a dark core, a light
    // bar running through the middle of it
    const { ctx, d } = k;
    const x0 = d.rx + d.r + 0.06, x1 = d.fx - d.r - 0.06, y0 = 0.2, y1 = 0.66;
    const core = ctx.createLinearGradient(0, y1, 0, y0);
    core.addColorStop(0, '#16181c'); core.addColorStop(1, '#060708');
    poly(k, [[x0, y1], [x1, y1 - 0.04], [x1 + 0.08, y0], [x0 - 0.06, y0]], core);
    const n = 6, step = (x1 - x0) / n;
    ctx.lineCap = 'round';
    for (let i = 0; i <= n; i++) {
      const xa = x0 + i * step, xb = xa + step;
      ctx.strokeStyle = '#3c4048'; ctx.lineWidth = 0.034;
      if (i < n) { ctx.beginPath(); ctx.moveTo(xa, y0 + 0.02); ctx.lineTo(xa + step / 2, y1 - 0.04); ctx.lineTo(xb, y0 + 0.02); ctx.stroke(); }
      ctx.strokeStyle = 'rgba(200,206,214,0.35)'; ctx.lineWidth = 0.008;
      if (i < n) { ctx.beginPath(); ctx.moveTo(xa + 0.01, y0 + 0.03); ctx.lineTo(xa + step / 2, y1 - 0.05); ctx.stroke(); }
    }
    line(k, [[x0 - 0.04, y0 + 0.02], [x1 + 0.06, y0 + 0.02]], '#2f3238', 0.03);
    line(k, [[x0, y1 - 0.01], [x1, y1 - 0.05]], '#2f3238', 0.03);
    // the light bar through the lattice
    const lb = k.glow > 0 ? '#ffffff' : k.mix('#ffd21a', '#ffffff', 0.35);
    line(k, [[x0 + 0.02, 0.43], [x1 - 0.02, 0.41]], k.mix('#ffd21a', '#ffd21a', 0, 0.35), 0.05);
    line(k, [[x0 + 0.02, 0.43], [x1 - 0.02, 0.41]], lb, 0.014);
    // nodes where the struts meet, each a yellow-capped bolt
    for (let i = 0; i <= n; i++) { ctx.fillStyle = '#ffd21a'; ctx.beginPath(); ctx.arc(x0 + i * step, y0 + 0.02, 0.016, 0, Math.PI * 2); ctx.fill(); }
  },
  side(k) {
    const { ctx, d, paint } = k, yel = accOr(k, '#ffd21a');
    k.seam([[3.08, 0.82], [3.0, 0.68]]);
    k.seam([[2.04, 0.88], [2.0, 0.7]]);
    // the front fender's active flap: a small airfoil standing off the arch on two struts
    const fx = d.fx;
    for (const x of [fx - 0.18, fx + 0.14]) line(k, [[x, 0.64], [x - 0.02, 0.76]], '#202227', 0.018);
    wingEl(k, [[fx - 0.34, 0.76], [fx + 0.3, 0.8], [fx + 0.28, 0.83], [fx - 0.33, 0.79]], '#2c2f35', '#0d0e10', '#16181c');
    line(k, [[fx - 0.33, 0.788], [fx + 0.28, 0.826]], yel, 0.008);
    // a deep cut behind the front wheel venting the arch, the lattice tail with its lamp blade
    intake(k, [[3.2, 0.66], [3.06, 0.66], [3.04, 0.24], [3.22, 0.22]], k.lit(paint, 0.25));
    sideLamp(k, [[0, 0.72], [0.3, 0.74], [0.3, 0.77], [0, 0.78]], [[0, 0.735], [0.28, 0.752], [0.28, 0.758], [0, 0.745]], '#ff2433');
    // the nose's light blade sweeping up the fender
    poly(k, [[4.0, 0.7], [4.4, 0.5], [4.46, 0.47], [4.06, 0.66]], '#0a0b0c');
    line(k, [[4.04, 0.67], [4.42, 0.49]], k.glow > 0 ? '#ffffff' : '#fff8d8', 0.014);
    if (!k.dressed) {
      ctx.fillStyle = '#16171a'; ctx.beginPath(); ctx.roundRect(1.38, 0.66, 0.36, 0.18, 0.03); ctx.fill();
      ctx.save(); ctx.translate(1.56, 0.75); ctx.scale(0.012, -0.012); ctx.fillStyle = yel; ctx.font = 'italic 900 12px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('AX', 0, 0.8); ctx.restore();
    }
    if (k.detail) { k.label('TACHYON', 3.3, 0.36, 0.04, yel, 'italic 900'); k.label('ACTIVE AERO', 0.36, 0.6, 0.03, '#16171a', '800'); }
    mirrorStalk(k, 3.14, 0.9, '#16171a', 0.15);
  },
  top(k) {
    const { ctx, paint } = k, yel = accOr(k, '#ffd21a');
    // a carbon spine over the canopy and the engine, a lattice engine cover
    k.fill(k.topPatch(0.4, 3.0, 0.4, 0.6, 0.003, 10), '#15161a');
    if (!k.open) {
      k.fill(k.topPatch(0.4, 1.8, 0.16, 0.84, 0.002, 6), '#0a0b0d');
      ctx.strokeStyle = '#3c4048'; ctx.lineWidth = 0.02;
      for (let i = 0; i < 7; i++) {
        const x = 0.45 + i * 0.19;
        const a = k.P3(x, 0.18, tyS(k, x, 0.88) + 0.006), b = k.P3(x + 0.095, 0.82, tyS(k, x + 0.095, 0.88) + 0.006), c = k.P3(x + 0.19, 0.18, tyS(k, x + 0.19, 0.88) + 0.006);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(c.x, c.y); ctx.stroke();
      }
      // fender-top flap slots over each front wheel
      for (const [u0, u1] of [[0.66, 0.9], [0.1, 0.34]] as const) k.fill(k.topPatch(3.5, 3.9, u0, u1, 0.002, 4), '#0a0a0b');
    }
    glassTop(k, 2.12, 2.48, 0.2, 0.8, k.lit(paint, 0.3));
    // the split active rear wing: two raised elements on hydraulic actuators, a yellow gurney between them
    if (!k.noWing) {
      for (const u of [0.78, 0.22]) {
        const a = k.P3(0.42, u, tyS(k, 0.42, 0.86)), b = k.P3(0.3, u, 1.22);
        line(k, [[a.x, a.y], [b.x, b.y]], u > 0.5 ? '#0c0d0f' : '#25282e', 0.04);
        line(k, [[a.x + 0.06, a.y], [b.x + 0.05, b.y - 0.12]], '#9aa0a8', 0.012);
      }
      wingEl(k, [[-0.16, 1.16], [0.5, 1.21], [0.49, 1.25], [-0.15, 1.21]], '#2a2d33', '#0c0d10', '#15171b');
      wingEl(k, [[-0.2, 1.24], [0.14, 1.3], [0.13, 1.33], [-0.19, 1.28]], k.lit(paint, 0.1), k.lit(paint, -0.35), k.lit(paint, -0.08));
      line(k, [[-0.16, 1.205], [0.49, 1.245]], yel, 0.01);
      const ep: XY[] = [[-0.22, 1.1], [0.52, 1.14], [0.56, 1.3], [-0.22, 1.36]];
      k.carbon(ep.map(([x, y]) => k.pt(x, y)));
    }
    // a carbon splitter with flaps, a lattice diffuser
    wingEl(k, [[4.2, 0.07], [4.7, 0.06], [4.7, 0.1], [4.2, 0.12]], '#33363b', '#111215', '#16181b');
    k.carbon([k.pt(-0.06, 0.07), k.pt(0.72, 0.1), k.pt(0.72, 0.15), k.pt(-0.04, 0.3)]);
    ctx.strokeStyle = 'rgba(255,210,26,0.5)'; ctx.lineWidth = 0.012;
    for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.moveTo(i * 0.18, 0.1); ctx.lineTo(i * 0.12, 0.28 - i * 0.03); ctx.stroke(); }
  },
  face(k) {
    const yel = accOr(k, '#ffd21a');
    // a lattice nose: a triangulated grille, a light bar across the full width, a carbon lip
    k.fill(k.quad(0.12, 0.88, 0.16, 0.36), '#050506');
    for (let i = 0; i < 7; i++) {
      const u = 0.14 + i * 0.105;
      strokePts(k, [k.fp(u, 0.17), k.fp(u + 0.052, 0.35), k.fp(u + 0.105, 0.17)], '#3c4048', 0.016);
    }
    k.fill(k.quad(0.0, 1.0, 0.4, 0.425), k.glow > 0 ? '#ffffff' : k.mix(yel, '#ffffff', 0.4));
    k.carbon(k.quad(-0.01, 1.01, 0.1, 0.15));
    k.fill(k.quad(0.0, 1.0, 0.146, 0.154), yel);
  },
};

// ---------------------------------------------------------------- Helion Sixteen

const helion: SixArt = {
  // a long-bonnet streamline coupe: a tall bonnet, a short cabin set back, a fastback falling to a pointed boat tail
  def: {
    L: 5.08, width: 2.04, rx: 1.02, fx: 3.86, r: 0.37, tireW: 0.14, rearTireW: 0.17, sill: 0.17, archGap: 0.03, flare: 0.04,
    profile: [[0.1, 0.24, 0.02], [0, 0.5, 0.06], [0.35, 0.78, 0.3], [1.1, 1.02, 0.35], [1.75, 1.2, 0.25], [2.15, 1.21, 0.12, 'g'],
      [2.7, 0.98, 0.05], [4.55, 0.9, 0.2], [5.0, 0.72, 0.12], [5.08, 0.5, 0.04], [5.04, 0.28, 0.03], [4.95, 0.18, 0.02]],
    glass: [
      [[1.3, 1.0, 0.03], [1.72, 1.17, 0.1], [2.1, 1.18, 0.03], [2.1, 0.99, 0.02]],
      [[2.18, 0.99, 0.02], [2.18, 1.17, 0.03], [2.6, 1.0, 0.02]],
    ],
    belt: 0.97, wheel: { kind: 'deco', rim: 0.76, ...T, caliper: '#e9e4d6', rimCol: '#d9dee3' }, cabin: { seat: '#8a3a2a' },
  },
  engine: { x0: 2.85, x1: 4.7, kind: 'v12', col: '#d9dee3' },
  tail: { x: 0.12, y: 0.64, len: 0.18 }, lampY: 0.66, gloss: 1, number: '16',
  look: { paint: '#24385a', trim: '#e9e4d6' },
  trail: { ys: [0.3], len: 1.5, cols: ['rgba(255,250,236,0.98)', 'rgba(255,200,120,0.92)', 'rgba(255,110,60,0.45)', 'rgba(200,80,40,0)'] },
  body(k) {
    // two-tone: an ivory lower body under a sweep that falls from the front wing to the boat tail
    const { ctx, d } = k, iv = accOr(k, '#e9e4d6');
    const g = ctx.createLinearGradient(0, 0.5, 0, 0.1);
    g.addColorStop(0, iv); g.addColorStop(1, k.lit(iv, -0.3));
    poly(k, [[-0.1, 0], [d.L + 0.1, 0], [d.L + 0.1, 0.4], [4.4, 0.44], [3.2, 0.36], [2.0, 0.34], [0.8, 0.4], [-0.1, 0.48]], g);
    line(k, [[-0.05, 0.48], [0.8, 0.4], [2.0, 0.34], [3.2, 0.36], [4.4, 0.44], [5.05, 0.42]], chrome(k, 0.32, 0.46), 0.02);
    // a long lit swell over the front wing
    const h = ctx.createRadialGradient(d.fx, d.belt - 0.12, 0.05, d.fx, d.belt - 0.2, 0.9);
    h.addColorStop(0, `rgba(210,225,245,${0.2 + k.lt * 0.12})`); h.addColorStop(1, 'rgba(210,225,245,0)');
    ctx.fillStyle = h; ctx.beginPath(); ctx.ellipse(d.fx, d.belt - 0.2, 0.9, 0.24, 0, 0, Math.PI * 2); ctx.fill();
  },
  side(k) {
    const { ctx, d, paint } = k, iv = accOr(k, '#e9e4d6');
    k.seam([[2.66, 0.97], [2.7, 0.5], [2.62, 0.36]]);
    k.seam([[2.14, 0.99], [2.16, 0.5]]);
    // the teardrop pontoon over the front wheel, trailing into the door, with a chrome spear down its length
    const fx = d.fx;
    const tear = ctx.createLinearGradient(0, 0.94, 0, 0.4);
    tear.addColorStop(0, k.lit(paint, 0.3)); tear.addColorStop(0.5, k.lit(paint, 0.05)); tear.addColorStop(1, k.lit(paint, -0.25));
    ctx.fillStyle = tear; ctx.beginPath();
    ctx.moveTo(fx + 0.62, 0.62); ctx.quadraticCurveTo(fx + 0.5, 0.92, fx, 0.9); ctx.quadraticCurveTo(fx - 0.6, 0.88, 2.7, 0.66); ctx.quadraticCurveTo(fx - 0.6, 0.6, fx - d.r - 0.06, 0.52); ctx.lineTo(fx + 0.6, 0.52); ctx.closePath(); ctx.fill();
    line(k, [[fx + 0.55, 0.7], [fx, 0.8], [3.0, 0.72], [2.7, 0.67]], chrome(k, 0.66, 0.82), 0.022);
    // three chrome speed lines on the wing
    for (let i = 0; i < 3; i++) line(k, [[fx + 0.42 - i * 0.04, 0.6 - i * 0.04], [fx - 0.1 - i * 0.12, 0.6 - i * 0.04]], chrome(k, 0.5, 0.62), 0.014);
    // four side exhausts leaving the bonnet through chrome-ringed ports, sweeping back into the sill
    for (let i = 0; i < 4; i++) {
      const x = 3.24 + i * 0.12, y = 0.76;
      ctx.strokeStyle = k.mix('#c9d0d8', '#5a626c', 0.3); ctx.lineWidth = 0.03; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x, y); ctx.bezierCurveTo(x - 0.05, 0.56, x - 0.3, 0.42, 2.7 - i * 0.04, 0.3); ctx.stroke();
      ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 0.008;
      ctx.beginPath(); ctx.moveTo(x + 0.014, y - 0.01); ctx.bezierCurveTo(x - 0.035, 0.56, x - 0.29, 0.43, 2.71 - i * 0.04, 0.29); ctx.stroke();
      ctx.fillStyle = '#0a0b0d'; ctx.beginPath(); ctx.ellipse(x, y, 0.035, 0.03, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#e9eef3'; ctx.lineWidth = 0.01; ctx.stroke();
    }
    // a chrome rocker, the boat tail's tall red rocket lamp, a portholed rear quarter
    k.rect(d.rx + d.r + 0.06, d.sill - 0.01, d.fx - d.rx - 2 * d.r - 0.12, 0.05, chrome(k, d.sill - 0.01, d.sill + 0.04) as unknown as string, 0.02);
    sideLamp(k, [[0.06, 0.52], [0.22, 0.6], [0.22, 0.74], [0.08, 0.7]], [[0.09, 0.56], [0.2, 0.62], [0.2, 0.71], [0.1, 0.68]], '#e8202a');
    for (const x of [0.72, 0.88, 1.04]) { ctx.fillStyle = '#0c0d10'; ctx.beginPath(); ctx.arc(x, 0.76, 0.035, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = '#e9eef3'; ctx.lineWidth = 0.01; ctx.stroke(); }
    // the porthole headlamp at the front of the pontoon
    ctx.fillStyle = '#0b0c0e'; ctx.beginPath(); ctx.ellipse(fx + 0.6, 0.68, 0.06, 0.1, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = k.glow > 0 ? '#ffffff' : '#fff3d0'; ctx.beginPath(); ctx.ellipse(fx + 0.61, 0.68, 0.035, 0.07, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#e9eef3'; ctx.lineWidth = 0.012; ctx.beginPath(); ctx.ellipse(fx + 0.6, 0.68, 0.065, 0.105, 0, 0, Math.PI * 2); ctx.stroke();
    if (!k.dressed && k.detail) k.label('SIXTEEN', 3.1, 0.88, 0.04, iv, 'italic 800');
    if (k.detail) { k.label('HELION', 0.5, 0.56, 0.05, iv, 'italic 900'); k.handle(2.42, 0.86, true); }
    mirrorStalk(k, 2.62, 1.01, '#e9eef3', 0.14);
  },
  top(k) {
    const { ctx, paint } = k, iv = accOr(k, '#e9e4d6');
    // the chrome centre seam the full length of the bonnet and the boat tail, louvres either side of it
    k.stripes([[0.493, 0.507]], '#e9eef3');
    if (!k.open) {
      for (const [u0, u1] of [[0.2, 0.42], [0.58, 0.8]] as const) {
        k.fill(k.topPatch(3.2, 4.2, u0, u1, 0.002, 6), k.lit(paint, -0.12));
        ctx.strokeStyle = '#0a0b0d'; ctx.lineWidth = 0.016;
        for (let i = 0; i < 9; i++) k.across(3.25 + i * 0.11, u0 + 0.02, u1 - 0.02, 0.004);
        ctx.strokeStyle = 'rgba(255,255,255,0.3)'; ctx.lineWidth = 0.006;
        for (let i = 0; i < 9; i++) k.across(3.27 + i * 0.11, u0 + 0.02, u1 - 0.02, 0.008);
      }
      // a small winged mascot at the nose
      const m = k.P3(4.72, 0.5, k.ty(4.72));
      k.fill([m, k.pt(m.x - 0.16, m.y + 0.05), k.pt(m.x - 0.02, m.y + 0.09), k.pt(m.x + 0.04, m.y + 0.02)], '#e9eef3');
    }
    // the boat tail's ribbed dorsal fin, ivory pinlines
    const F = (x: number, y: number) => k.P3(x, 0.5, y);
    const fin = [F(1.3, tyS(k, 1.3, 1.04)), F(0.7, tyS(k, 0.7, 0.9) + 0.07), F(0.45, tyS(k, 0.45, 0.8) + 0.05), F(0.45, tyS(k, 0.45, 0.8))];
    k.fill(fin, chrome(k, 0.8, 1.1));
    k.stripes([[0.3, 0.31], [0.69, 0.7]], iv);
    // slim chrome bumperettes wrapping the nose and the boat tail
    line(k, [[4.86, 0.3], [5.05, 0.31]], chrome(k, 0.27, 0.34), 0.03);
    line(k, [[0.04, 0.4], [0.22, 0.34]], chrome(k, 0.31, 0.43), 0.03);
  },
  face(k) {
    // the chrome waterfall: a tall oval grille of vertical bars, porthole lamps either side, a chrome bar under it
    k.fill(k.ellipse(0.5, 0.5, 0.17, 0.22), '#060708');
    for (let i = 0; i < 9; i++) { const u = 0.36 + i * 0.035; k.fill(k.quad(u - 0.006, u + 0.006, 0.32, 0.68), '#d9dee3'); }
    strokePts(k, k.ellipse(0.5, 0.5, 0.17, 0.22), '#f2f5f8', 0.02, true);
    for (const u of [0.13, 0.87]) {
      k.fill(k.ellipse(u, 0.66, 0.08, 0.07), '#e9eef3');
      k.fill(k.ellipse(u, 0.66, 0.06, 0.05), k.glow > 0 ? '#ffffff' : '#fff3d0');
    }
    k.fill(k.quad(0.04, 0.96, 0.24, 0.28), '#e9eef3');
  },
};

/** The five, by car id. */
export const APEX_ART: Record<string, SixArt> = { zenith, obsidian, aurora, tachyon, helion };
export const APEX_IDS = Object.keys(APEX_ART);
