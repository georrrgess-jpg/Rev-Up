// Rev Up — 1.23 Supercar Six: the six late-game supercars' bodies, drawn through hooks in the car renderer
// (src/render/car.ts) exactly like every other car: profile, glass, wheels, engine bay, lamps and nitro trail here,
// shading, paint materials, kits, liveries, mastery rewards and the race-size pass from the shared renderer.
//   Spectre 88    1980s mid-engined wedge: pop-up headlamps, side strakes, deck louvres, a tall wing, black bumpers.
//   Raijin RZ     hybrid twin-turbo V6 coupe: sharp creases, a ducktail, a black roof, red lightning accents.
//   Corsair SV12  scissor-door V12 wedge: hexagonal intakes, Y lamps front and back, carbon lower body, glass deck.
//   Zephyr E-One  electric hypercar: a teardrop glass canopy, a full-width light bar, flush everything, cyan.
//   Nocturne GT   stealth front-engined hyper-GT: a very long bonnet, a fastback, gold gills, pinlines and grille.
//   Vortex RS     track-only aero hypercar: a giant swan-neck wing, a shark fin, louvred open arches, carbon.
// Original designs: no real makes, badges or logos. Coordinates are car metres, x from the tail, y up.
import type { CarDef, EngineDef, P, RivalKit } from './car';

export interface SixKit extends RivalKit {
  id: string;
  /** The car's accent: an earned signature stripe colour, else its trim. */
  acc: string;
  /** The engine cover / bonnet is open in the service bay (skip what sits on it). */
  open: boolean;
  /** 0..1 extra key light (showroom, bay). */
  lt: number;
  /** The near-side body outline (for clipping). */
  out: P[];
  /** A livery or a decal is fitted (the car leaves off its own number). */
  dressed: boolean;
}

export interface SixArt {
  def: CarDef;
  engine: EngineDef;
  tail: { x: number; y: number; len: number };
  lampY: number;
  trail: { ys: number[]; len: number; cols: [string, string, string, string]; x0?: number };
  gloss: number;
  number: string;
  look: { paint: string; trim: string };
  /** Inside the body clip, over the paint (under seams and glass). */
  body?(k: SixKit): void;
  /** Near-side construction details. */
  side(k: SixKit): void;
  /** Top planes, wings, bumpers (front layer). */
  top(k: SixKit): void;
  /** The fascia on the front plane. */
  face(k: SixKit): void;
}

type XY = [number, number];
const T = { tire: '#111113', side: '#1c1c1f' };

// ---------------------------------------------------------------- shared pieces

function poly(k: SixKit, pts: XY[], f: string | CanvasGradient) { k.fill(pts.map(([x, y]) => k.pt(x, y)), f); }
function line(k: SixKit, pts: XY[], col: string | CanvasGradient, w: number) {
  const { ctx } = k;
  ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
}
function strokePts(k: SixKit, pts: P[], col: string, w: number, close = false) {
  const { ctx } = k;
  ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); if (close) ctx.closePath(); ctx.stroke();
}
/** A recessed intake: dark falloff, an optional fine mesh, a lit leading lip. */
function intake(k: SixKit, pts: XY[], lip: string, mesh = 0) {
  const { ctx } = k;
  let x0 = Infinity, x1 = -Infinity;
  for (const [x] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); }
  const g = ctx.createLinearGradient(x1, 0, x0, 0);
  g.addColorStop(0, '#010102'); g.addColorStop(1, '#17191d');
  poly(k, pts, g);
  if (mesh && k.fine) {
    ctx.save(); k.path(pts.map(([x, y]) => k.pt(x, y))); ctx.clip();
    ctx.strokeStyle = 'rgba(120,128,138,0.35)'; ctx.lineWidth = 0.007;
    let y0 = Infinity, y1 = -Infinity;
    for (const [, y] of pts) { y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    ctx.beginPath();
    for (let x = x0 - 1; x < x1 + 1; x += mesh) { ctx.moveTo(x, y0); ctx.lineTo(x + (y1 - y0), y1); ctx.moveTo(x, y1); ctx.lineTo(x + (y1 - y0), y0); }
    ctx.stroke(); ctx.restore();
  }
  ctx.strokeStyle = lip; ctx.lineWidth = 0.016; ctx.lineJoin = 'round';
  k.path(pts.map(([x, y]) => k.pt(x, y))); ctx.stroke();
}
/** A glass panel on the top planes: dark at the ends, sky in the middle, an edge line. */
function glassTop(k: SixKit, x0: number, x1: number, u0: number, u1: number, edge?: string) {
  const { ctx } = k;
  const g = ctx.createLinearGradient(x0, 0, x1, 0);
  g.addColorStop(0, '#0d141b'); g.addColorStop(0.55, `rgba(120,152,178,${0.88 + k.lt * 0.1})`); g.addColorStop(1, '#101a23');
  const pts = k.topPatch(x0, x1, u0, u1, 0.003, 10);
  k.fill(pts, g);
  // a soft sky streak across the glass
  const a = k.P3(x0 + (x1 - x0) * 0.3, u0 + 0.1, k.ty(x0 + (x1 - x0) * 0.3) + 0.004), b = k.P3(x0 + (x1 - x0) * 0.62, u1 - 0.15, k.ty(x0 + (x1 - x0) * 0.62) + 0.004);
  strokePts(k, [a, b], `rgba(235,245,255,${0.25 + k.lt * 0.2})`, 0.035);
  if (edge) strokePts(k, pts, edge, 0.012, true);
}
/** A wing element across the car: its section extruded along the depth, the near face filled. */
function wingEl(k: SixKit, sec: XY[], top: string, under: string, face: string) {
  const pts = sec.map(([x, y]) => k.pt(x, y));
  k.extrude(pts, (n) => (n.y > 0.35 ? top : n.y < -0.35 ? null : under));
  k.fill(pts, face);
}
/** A lamp lens on the side of the car: dark housing, lit core, a glint. */
function sideLamp(k: SixKit, pts: XY[], core: XY[], col: string) {
  poly(k, pts, '#0c0606');
  poly(k, core, col);
}
const mirrorStalk = (k: SixKit, x: number, y: number, col: string, w = 0.18) => {
  line(k, [[x + 0.06, y - 0.07], [x, y]], '#0f1115', 0.022);
  k.rect(x - w, y - 0.01, w + 0.02, 0.085, col, 0.04);
  k.ctx.strokeStyle = 'rgba(0,0,0,0.6)'; k.ctx.lineWidth = 0.01; k.ctx.stroke();
};
const carbonSill = (k: SixKit, y0: number, y1: number, acc?: string) => {
  const { d } = k, a = d.rx + d.r + d.archGap + 0.05, b = d.fx - d.r - d.archGap - 0.05;
  k.carbon([k.pt(a, y0), k.pt(b, y0), k.pt(b - 0.03, y1), k.pt(a + 0.03, y1)]);
  if (acc) k.rect(a + 0.03, y1 - 0.004, b - a - 0.06, 0.012, acc);
};
const hexPts = (cx: number, cy: number, r: number, sq = 1): XY[] => Array.from({ length: 6 }, (_, i) => { const a = (i / 6) * Math.PI * 2; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r * sq] as XY; });
/** A Y of light: two arms meeting at a stem (car metres, side view). */
function yLight(k: SixKit, cx: number, cy: number, s: number, col: string, flip = 1) {
  line(k, [[cx - s * 0.7 * flip, cy + s * 0.5], [cx, cy], [cx - s * 0.7 * flip, cy - s * 0.5]], col, s * 0.16);
  line(k, [[cx, cy], [cx + s * 0.5 * flip, cy]], col, s * 0.16);
}

// ---------------------------------------------------------------- the six rims

export type SixRim = 'dial' | 'bolt' | 'hexa' | 'vane' | 'gilt' | 'lock';
interface RimIn { fin?: string; rimCol?: string; caliper?: string }
const lighten = (lit: (c: string, t: number) => string, c: string, t: number) => lit(c, t);

/** The six cars' own rim designs (drawn turning, y up, centred on the hub). */
export const SIX_RIMS: Record<SixRim, (ctx: CanvasRenderingContext2D, R: number, w: RimIn, lit: (c: string, t: number) => string, detail: boolean) => void> = {
  // Spectre: an 80s "dial" face: a flat silver disc, five long rounded windows, a black centre and a polished lip
  dial(ctx, R, w, lit) {
    const col = w.fin ?? w.rimCol ?? '#c4c9ce';
    const face = ctx.createRadialGradient(-R * 0.3, R * 0.35, R * 0.05, 0, 0, R);
    face.addColorStop(0, lighten(lit, col, 0.4)); face.addColorStop(0.7, col); face.addColorStop(1, lit(col, -0.35));
    ctx.fillStyle = face; ctx.beginPath(); ctx.arc(0, 0, R * 0.97, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = R * 0.03; ctx.beginPath(); ctx.arc(0, 0, R * 0.84, 0, Math.PI * 2); ctx.stroke();
    for (let i = 0; i < 5; i++) {
      ctx.save(); ctx.rotate((i * Math.PI * 2) / 5);
      ctx.fillStyle = '#0a0b0d'; ctx.beginPath(); ctx.ellipse(R * 0.55, 0, R * 0.21, R * 0.13, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = lit(col, 0.45); ctx.lineWidth = R * 0.03; ctx.beginPath(); ctx.ellipse(R * 0.55, 0, R * 0.23, R * 0.15, 0, Math.PI * 0.9, Math.PI * 1.9); ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = '#16171a'; ctx.beginPath(); ctx.arc(0, 0, R * 0.22, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = w.caliper && !w.fin ? w.caliper : lit(col, 0.2); ctx.beginPath(); ctx.arc(0, 0, R * 0.09, 0, Math.PI * 2); ctx.fill();
  },
  // Raijin: six lightning spokes (each kinks halfway out) in gunmetal, a red pinstripe on the lip
  bolt(ctx, R, w, lit) {
    const col = w.fin ?? w.rimCol ?? '#3d424a', acc = w.caliper ?? '#e0262f';
    ctx.strokeStyle = '#1a1c20'; ctx.lineWidth = R * 0.1; ctx.beginPath(); ctx.arc(0, 0, R * 0.92, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = acc; ctx.lineWidth = R * 0.028; ctx.beginPath(); ctx.arc(0, 0, R * 0.96, 0, Math.PI * 2); ctx.stroke();
    for (let i = 0; i < 6; i++) {
      ctx.save(); ctx.rotate((i * Math.PI) / 3);
      ctx.beginPath();
      ctx.moveTo(R * 0.18, -R * 0.07); ctx.lineTo(R * 0.5, -R * 0.09); ctx.lineTo(R * 0.56, R * 0.02); ctx.lineTo(R * 0.9, -R * 0.06);
      ctx.lineTo(R * 0.9, R * 0.1); ctx.lineTo(R * 0.5, R * 0.13); ctx.lineTo(R * 0.44, R * 0.03); ctx.lineTo(R * 0.18, R * 0.07); ctx.closePath();
      ctx.fillStyle = col; ctx.fill();
      ctx.strokeStyle = lit(col, 0.5); ctx.lineWidth = R * 0.02;
      ctx.beginPath(); ctx.moveTo(R * 0.2, -R * 0.07); ctx.lineTo(R * 0.5, -R * 0.09); ctx.lineTo(R * 0.56, R * 0.02); ctx.lineTo(R * 0.88, -R * 0.06); ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = '#1d2024'; ctx.beginPath(); ctx.arc(0, 0, R * 0.22, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = acc; ctx.beginPath(); ctx.arc(0, 0, R * 0.08, 0, Math.PI * 2); ctx.fill();
  },
  // Corsair: a hexagon ring at mid-radius tied to the hub and the lip by six spokes, gloss black with a green line
  hexa(ctx, R, w, lit) {
    const col = w.fin ?? w.rimCol ?? '#17181b', acc = w.caliper ?? '#9be22a';
    ctx.strokeStyle = '#2b2e33'; ctx.lineWidth = R * 0.08; ctx.beginPath(); ctx.arc(0, 0, R * 0.93, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = acc; ctx.lineWidth = R * 0.022; ctx.beginPath(); ctx.arc(0, 0, R * 0.88, 0, Math.PI * 2); ctx.stroke();
    const hx = (r: number, a0: number) => { ctx.beginPath(); for (let i = 0; i < 6; i++) { const a = a0 + (i * Math.PI) / 3; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.closePath(); };
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.strokeStyle = col; ctx.lineWidth = R * 0.11; hx(R * 0.56, 0); ctx.stroke();
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3, b = a + Math.PI / 6;
      ctx.moveTo(Math.cos(a) * R * 0.56, Math.sin(a) * R * 0.56); ctx.lineTo(Math.cos(a) * R * 0.88, Math.sin(a) * R * 0.88);
      ctx.moveTo(Math.cos(b) * R * 0.2, Math.sin(b) * R * 0.2); ctx.lineTo(Math.cos(a) * R * 0.5, Math.sin(a) * R * 0.5);
      ctx.moveTo(Math.cos(b) * R * 0.2, Math.sin(b) * R * 0.2); ctx.lineTo(Math.cos(a + Math.PI / 3) * R * 0.5, Math.sin(a + Math.PI / 3) * R * 0.5);
    }
    ctx.lineWidth = R * 0.075; ctx.stroke();
    ctx.strokeStyle = lit(col, 0.55); ctx.lineWidth = R * 0.018; hx(R * 0.6, 0); ctx.stroke();
    ctx.fillStyle = '#0d0e10'; hx(R * 0.2, Math.PI / 6); ctx.fill();
    ctx.fillStyle = acc; hx(R * 0.08, Math.PI / 6); ctx.fill();
  },
  // Zephyr: a flush ice-white aero disc cut by five curved vanes, a cyan-lit ring and hub
  vane(ctx, R, w, lit) {
    const col = w.fin ?? w.rimCol ?? '#e8eef2', acc = w.caliper ?? '#2fd8f0';
    const face = ctx.createRadialGradient(-R * 0.3, R * 0.35, R * 0.05, 0, 0, R * 0.96);
    face.addColorStop(0, '#ffffff'); face.addColorStop(0.6, col); face.addColorStop(1, lit(col, -0.4));
    ctx.fillStyle = face; ctx.beginPath(); ctx.arc(0, 0, R * 0.96, 0, Math.PI * 2); ctx.fill();
    for (let i = 0; i < 5; i++) {
      ctx.save(); ctx.rotate((i * Math.PI * 2) / 5);
      ctx.fillStyle = '#0b0e12';
      ctx.beginPath(); ctx.moveTo(R * 0.3, R * 0.02); ctx.quadraticCurveTo(R * 0.6, R * 0.26, R * 0.86, R * 0.1);
      ctx.lineTo(R * 0.86, R * 0.01); ctx.quadraticCurveTo(R * 0.6, R * 0.12, R * 0.32, -R * 0.06); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = acc; ctx.lineWidth = R * 0.02; ctx.beginPath(); ctx.moveTo(R * 0.32, -R * 0.06); ctx.quadraticCurveTo(R * 0.6, R * 0.12, R * 0.86, R * 0.01); ctx.stroke();
      ctx.restore();
    }
    ctx.strokeStyle = acc; ctx.lineWidth = R * 0.03; ctx.beginPath(); ctx.arc(0, 0, R * 0.9, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#e9f1f5'; ctx.beginPath(); ctx.arc(0, 0, R * 0.22, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = acc; ctx.lineWidth = R * 0.03; ctx.beginPath(); ctx.arc(0, 0, R * 0.13, 0, Math.PI * 2); ctx.stroke();
  },
  // Nocturne: twenty fine black spokes in pairs, a wide gold lip and a gold centre
  gilt(ctx, R, w, lit) {
    const col = w.fin ?? w.rimCol ?? '#18191d', gold = '#d4ad55';
    const lip = ctx.createLinearGradient(-R, R, R, -R);
    lip.addColorStop(0, '#fff2c8'); lip.addColorStop(0.45, '#8a6a2c'); lip.addColorStop(0.55, '#e8cc84'); lip.addColorStop(1, '#6c5222');
    ctx.strokeStyle = lip; ctx.lineWidth = R * 0.1; ctx.beginPath(); ctx.arc(0, 0, R * 0.93, 0, Math.PI * 2); ctx.stroke();
    ctx.lineCap = 'round';
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI * 2) / 10;
      for (const o of [-0.07, 0.07]) {
        ctx.strokeStyle = o < 0 ? lit(col, 0.35) : col; ctx.lineWidth = R * 0.05;
        ctx.beginPath(); ctx.moveTo(Math.cos(a) * R * 0.22, Math.sin(a) * R * 0.22); ctx.lineTo(Math.cos(a + o) * R * 0.87, Math.sin(a + o) * R * 0.87); ctx.stroke();
      }
    }
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(0, 0, R * 0.25, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = gold; ctx.beginPath(); ctx.arc(0, 0, R * 0.14, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff0c0'; ctx.beginPath(); ctx.arc(-R * 0.03, R * 0.03, R * 0.05, 0, Math.PI * 2); ctx.fill();
  },
  // Vortex: a magnesium centre-lock race wheel: five twin spokes, a machined lip, a big orange nut with its pin
  lock(ctx, R, w, lit) {
    const col = w.fin ?? w.rimCol ?? '#55595f', acc = w.caliper ?? '#ff6a12';
    const lip = ctx.createLinearGradient(-R, R, R, -R);
    lip.addColorStop(0, '#f2f4f6'); lip.addColorStop(0.5, '#7b8288'); lip.addColorStop(1, '#d8dce0');
    ctx.strokeStyle = lip; ctx.lineWidth = R * 0.07; ctx.beginPath(); ctx.arc(0, 0, R * 0.95, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = lit(col, -0.4); ctx.lineWidth = R * 0.07; ctx.beginPath(); ctx.arc(0, 0, R * 0.86, 0, Math.PI * 2); ctx.stroke();
    for (let i = 0; i < 5; i++) {
      ctx.save(); ctx.rotate((i * Math.PI * 2) / 5);
      for (const s of [-1, 1]) {
        ctx.fillStyle = s < 0 ? lit(col, 0.3) : lit(col, -0.1);
        ctx.beginPath(); ctx.moveTo(R * 0.24, s * R * 0.03); ctx.lineTo(R * 0.86, s * R * 0.12); ctx.lineTo(R * 0.86, s * R * 0.2); ctx.lineTo(R * 0.24, s * R * 0.1); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    }
    ctx.fillStyle = lit(col, -0.25); ctx.beginPath(); ctx.arc(0, 0, R * 0.27, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = acc; ctx.beginPath();
    for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3; ctx.lineTo(Math.cos(a) * R * 0.2, Math.sin(a) * R * 0.2); }
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f4f4f2'; ctx.beginPath(); ctx.arc(0, 0, R * 0.065, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#e8e8e4'; ctx.lineWidth = R * 0.02; ctx.beginPath(); ctx.arc(R * 0.1, -R * 0.1, R * 0.06, 0, Math.PI * 1.5); ctx.stroke();
  },
};
/** Blurred race-speed tones of each rim: [outer disc, inner disc]. */
export const SIX_RIM_TONE: Record<SixRim, [string, string]> = {
  dial: ['rgb(170,175,180)', 'rgb(40,42,46)'], bolt: ['rgb(58,62,68)', 'rgb(200,40,46)'], hexa: ['rgb(34,36,40)', 'rgb(150,220,60)'],
  vane: ['rgb(210,218,224)', 'rgb(60,200,226)'], gilt: ['rgb(40,40,44)', 'rgb(200,164,84)'], lock: ['rgb(86,90,96)', 'rgb(255,110,30)'],
};
/** How each rim reads blurred at race size (see RACE_RIMS in car.ts). */
export const SIX_RACE_RIMS: Record<SixRim, { n: number; w: number; holes?: boolean; twin?: boolean }> = {
  dial: { n: 5, w: 0.22, holes: true }, bolt: { n: 6, w: 0.16 }, hexa: { n: 6, w: 0.12 }, vane: { n: 5, w: 0.1 },
  gilt: { n: 10, w: 0.07, twin: true }, lock: { n: 5, w: 0.14, twin: true },
};

// ---------------------------------------------------------------- Spectre 88

const spectre: SixArt = {
  // a hard wedge: a tall square tail, a flat deck rising into the buttresses, a steep flat screen, a long falling bonnet
  def: {
    L: 4.44, width: 2.0, rx: 0.95, fx: 3.5, r: 0.34, tireW: 0.14, rearTireW: 0.19, sill: 0.17, archGap: 0.03, flare: 0.05,
    profile: [[0.04, 0.17, 0.02], [0, 0.3, 0.02], [0, 0.88, 0.02], [0.06, 0.95, 0.02], [0.82, 0.97, 0.04], [1.55, 1.1, 0.06], [2.22, 1.12, 0.06, 'g'],
      [2.95, 0.8, 0.03], [4.28, 0.6, 0.05], [4.44, 0.5, 0.03], [4.44, 0.3, 0.03], [4.36, 0.16, 0.02]],
    glass: [[[1.7, 0.86, 0.02], [1.76, 1.04, 0.03], [2.2, 1.07, 0.03], [2.82, 0.84, 0.02]]],
    belt: 0.84, wheel: { kind: 'dial', rim: 0.74, ...T, caliper: '#16171a', rimCol: '#c4c9ce' }, cabin: { seat: '#d9c9a8' },
  },
  engine: { x0: 0.3, x1: 1.45, mid: true, kind: 'v8', col: '#c8201e', turbo: 2, lid: 'louvre' },
  tail: { x: 0.04, y: 0.68, len: 0.08 }, lampY: 0.42, gloss: 0.92, number: '88',
  look: { paint: '#d2232a', trim: '#141414' },
  trail: { ys: [0.27, 0.33], len: 1.15, cols: ['rgba(255,250,230,0.98)', 'rgba(255,170,70,0.92)', 'rgba(120,160,255,0.45)', 'rgba(80,110,255,0)'] },
  side(k) {
    const { ctx, d, paint } = k, lo = d.sill + 0.05;
    k.seam([[2.86, 0.82], [2.9, 0.5], [2.82, lo]]);
    k.seam([[1.72, 0.85], [1.74, 0.74]]);
    // the side strakes: a long intake ahead of the rear wheel, fenced by five body-colour fins that run on onto the door
    intake(k, [[2.18, 0.73], [1.06, 0.77], [1.04, 0.36], [2.14, 0.37]], lit2(k, paint, 0.4));
    for (let i = 0; i < 5; i++) {
      const y = 0.43 + i * 0.065, x1 = 2.62 - i * 0.07;
      poly(k, [[1.06, y], [x1, y - 0.008], [x1 - 0.04, y + 0.026], [1.06, y + 0.032]], k.lit(paint, 0.05 + k.lt * 0.08));
      line(k, [[1.07, y + 0.03], [x1 - 0.04, y + 0.024]], k.lit(paint, 0.45), 0.01);
      line(k, [[1.07, y - 0.004], [x1, y - 0.012]], 'rgba(0,0,0,0.45)', 0.008);
    }
    // the NACA duct on the door, a black rubbing sill, an amber marker, the tail's ribbed lamp
    poly(k, [[2.62, 0.75], [2.34, 0.76], [2.42, 0.79], [2.62, 0.78]], '#0a0a0b');
    k.rect(d.rx + d.r + 0.08, d.sill - 0.01, d.fx - d.rx - 2 * d.r - 0.16, 0.07, '#141517', 0.02);
    k.rect(d.rx + d.r + 0.1, d.sill + 0.045, d.fx - d.rx - 2 * d.r - 0.2, 0.008, 'rgba(255,255,255,0.18)');
    k.rect(4.16, 0.46, 0.14, 0.04, '#e5932a', 0.015);
    sideLamp(k, [[0, 0.58], [0.1, 0.58], [0.1, 0.78], [0, 0.78]], [[0, 0.63], [0.085, 0.63], [0.085, 0.72], [0, 0.72]], '#d8181c');
    for (let i = 0; i < 4; i++) k.rect(0, 0.64 + i * 0.022, 0.085, 0.006, 'rgba(0,0,0,0.35)');
    if (k.detail) { k.label('88', 3.62, 0.5, 0.085, accOr(k, '#f2efe6'), 'italic 900'); k.handle(2.42, 0.68); }
    mirrorStalk(k, 2.76, 0.86, paint, 0.16);
    void ctx;
  },
  top(k) {
    const { ctx, paint, D, glow } = k;
    if (!k.open) {
      // the deck louvres: black slats over the rear glass and the engine
      k.fill(k.topPatch(0.14, 1.48, 0.13, 0.87, 0.002, 10), '#0b0b0d');
      ctx.strokeStyle = k.lit(paint, -0.05); ctx.lineWidth = 0.04;
      for (let i = 0; i < 12; i++) k.across(0.2 + i * 0.105, 0.14, 0.86, 0.006);
      ctx.strokeStyle = k.lit(paint, 0.4); ctx.lineWidth = 0.008;
      for (let i = 0; i < 12; i++) k.across(0.215 + i * 0.105, 0.14, 0.86, 0.02);
    }
    // the pop-up headlamps: flush lids with shut lines, flipped up as lit pods when the lights are on
    for (const [u0, u1] of [[0.66, 0.92], [0.08, 0.34]] as const) {
      const x0 = 3.84, x1 = 4.12;
      if (glow > 0) {
        const yb = k.ty(x0), h = 0.11, xf = x0 + 0.2, yf = k.ty(xf), P = (x: number, u: number, y: number) => k.P3(x, u, y);
        k.fill([P(x0, u0, yb), P(xf, u0, yf), P(xf - 0.03, u0, yb + h), P(x0, u0, yb + h)], k.lit(paint, -0.2));
        k.fill([P(x0, u0, yb + h), P(xf - 0.03, u0, yb + h), P(xf - 0.03, u1, yb + h), P(x0, u1, yb + h)], k.lit(paint, 0.22));
        k.fill([P(xf, u0, yf), P(xf, u1, yf), P(xf - 0.03, u1, yb + h), P(xf - 0.03, u0, yb + h)], '#0b0c0e');
        // a wide rectangular lens across the pod's face, with a bright core
        const L = (uu: number, t: number) => P(xf - 0.03 * t, uu, yf + (yb + h - yf) * t);
        k.fill([L(u0 + 0.03, 0.2), L(u1 - 0.03, 0.2), L(u1 - 0.03, 0.82), L(u0 + 0.03, 0.82)], '#fff6d8');
        k.fill([L(u0 + 0.06, 0.38), L(u1 - 0.06, 0.38), L(u1 - 0.06, 0.64), L(u0 + 0.06, 0.64)], '#ffffff');
      } else {
        const lid = k.topPatch(x0, x1, u0, u1, 0.002, 3);
        k.fill(lid, k.lit(paint, 0.06));
        strokePts(k, lid, 'rgba(0,0,0,0.55)', 0.01, true);
      }
    }
    // black 80s bumpers wrapping both ends
    k.bumper('rear', 0.2, 0.32, 0.3, '#141517', '#2c2e32', '#0e0f11');
    k.bumper('front', 0.2, 0.3, 0.32, '#141517', '#2c2e32', '#0e0f11');
    // the tall wing on two pylons, in body colour
    if (!k.noWing) {
      for (const u of [0.82, 0.18]) {
        const b = k.P3(0.3, u, k.ty(0.3)), t = k.P3(0.18, u, 1.17);
        k.fill([b, k.pt(b.x + 0.12, b.y), k.pt(t.x + 0.1, t.y), t], u > 0.5 ? '#0d0e10' : '#1a1b1e');
      }
      wingEl(k, [[-0.12, 1.15], [0.56, 1.19], [0.56, 1.235], [-0.1, 1.22]], k.lit(paint, 0.22), k.lit(paint, -0.3), k.lit(paint, -0.02));
      poly(k, [[-0.14, 1.08], [0.16, 1.1], [0.16, 1.27], [-0.14, 1.25]], k.lit(paint, -0.12));
      line(k, [[-0.13, 1.245], [0.15, 1.262]], k.lit(paint, 0.5), 0.012);
    }
    void D;
  },
  face(k) {
    const { paint } = k;
    k.fill(k.quad(0.02, 0.98, 0.34, 0.5), k.lit(paint, -0.12));
    // slim grille slots between the driving lamps, square indicators at the corners
    for (let i = 0; i < 3; i++) k.fill(k.quad(0.3, 0.7, 0.37 + i * 0.035, 0.385 + i * 0.035), '#070708');
    for (const [a, b] of [[0.05, 0.25], [0.75, 0.95]] as const) {
      k.fill(k.quad(a, b, 0.38, 0.46), '#0c0d0f');
      k.fill(k.quad(a + 0.015, b - 0.07, 0.392, 0.448), k.lens(false));
      k.fill(k.quad(b - 0.06, b - 0.015, 0.392, 0.448), '#e8962c');
    }
    k.fill(k.quad(0.46, 0.54, 0.255, 0.285), '#d9dde0');
  },
};
function lit2(k: SixKit, c: string, t: number) { return k.lit(c, t); }
/** The accent, unless it is near-black (a black trim): then the car's own accent colour. */
function accOr(k: SixKit, fallback: string): string {
  const m = /^#([a-f\d]{6})$/i.exec(k.acc);
  if (!m) return fallback;
  const n = parseInt(m[1], 16), l = (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
  return l < 0.15 ? fallback : k.acc;
}

// ---------------------------------------------------------------- Raijin RZ

const raijin: SixArt = {
  // a front-engined coupe: a long creased bonnet, the cabin mid-car, a fastback into a kicked ducktail
  def: {
    L: 4.56, width: 1.98, rx: 0.95, fx: 3.6, r: 0.35, tireW: 0.145, rearTireW: 0.165, sill: 0.18, archGap: 0.025, flare: 0.06,
    profile: [[0.06, 0.19, 0.02], [0, 0.32, 0.02], [0, 0.84, 0.02], [0.04, 0.99, 0.01], [0.14, 1.01, 0.02], [0.52, 0.95, 0.06], [1.55, 1.24, 0.14],
      [2.15, 1.25, 0.1, 'g'], [2.72, 0.95, 0.04], [3.95, 0.86, 0.08], [4.48, 0.7, 0.04], [4.56, 0.58, 0.02], [4.56, 0.34, 0.02], [4.46, 0.18, 0.02]],
    glass: [
      [[1.26, 0.97, 0.02], [1.6, 1.18, 0.05], [1.9, 1.2, 0.02], [1.9, 0.97, 0.02]],
      [[1.98, 0.97, 0.02], [1.98, 1.2, 0.02], [2.12, 1.2, 0.04], [2.62, 0.97, 0.02]],
    ],
    belt: 0.95, wheel: { kind: 'bolt', rim: 0.76, ...T, caliper: '#e0262f', rimCol: '#3d424a' }, cabin: { seat: '#1b1c20' },
  },
  engine: { x0: 2.86, x1: 4.25, kind: 'v6', col: '#e0262f', turbo: 2, hybrid: true },
  tail: { x: 0.05, y: 0.85, len: 0.12 }, lampY: 0.52, gloss: 0.9, number: '21',
  look: { paint: '#f3f4f6', trim: '#e0202e' },
  trail: { ys: [0.3], len: 1.7, cols: ['rgba(255,255,255,0.98)', 'rgba(255,90,90,0.92)', 'rgba(120,120,255,0.45)', 'rgba(80,80,255,0)'] },
  body(k) {
    // the hard shoulder crease: lit above, a shadowed fall below, running nose to tail
    const { ctx } = k;
    const g = ctx.createLinearGradient(0, 0.82, 0, 0.62);
    g.addColorStop(0, 'rgba(0,0,0,0.16)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    poly(k, [[0.02, 0.84], [4.42, 0.74], [4.42, 0.56], [0.02, 0.64]], g);
    line(k, [[0.04, 0.845], [4.4, 0.745]], `rgba(255,255,255,${0.4 + k.lt * 0.3})`, 0.014);
  },
  side(k) {
    const { d, paint } = k, lo = d.sill + 0.05, red = k.acc;
    k.seam([[1.94, 0.95], [1.96, 0.5], [2.02, lo]]);
    k.seam([[2.66, 0.94], [2.7, 0.55], [2.62, lo]]);
    // an angular scoop ahead of the rear wheel with a red fence
    intake(k, [[1.86, 0.78], [1.42, 0.7], [1.36, 0.38], [1.78, 0.42]], k.lit(paint, 0.3));
    poly(k, [[1.82, 0.6], [1.42, 0.56], [1.41, 0.53], [1.81, 0.565]], red);
    // the lightning bolt along the doors, from the front wheel back to a point at the scoop
    const top: XY[] = [[3.24, 0.52], [2.84, 0.5], [2.7, 0.58], [2.3, 0.54], [2.16, 0.62], [1.92, 0.6]];
    const bot: XY[] = top.map(([x, y]) => [x + 0.05, y - 0.055]);
    poly(k, [...top, [1.84, 0.565], ...bot.reverse()], red);
    line(k, top, k.lit(red, 0.35), 0.008);
    // slash vents behind the front wheel, a carbon sill with a red edge
    for (const x of [3.02, 3.14]) { poly(k, [[x, 0.48], [x + 0.06, 0.48], [x + 0.17, 0.74], [x + 0.11, 0.74]], '#07080a'); line(k, [[x + 0.06, 0.48], [x + 0.17, 0.74]], red, 0.01); }
    carbonSill(k, d.sill - 0.01, d.sill + 0.08, red);
    // an angular tail lamp slashing round the corner, a reversing lamp under it
    sideLamp(k, [[0, 0.79], [0.24, 0.81], [0.2, 0.88], [0, 0.88]], [[0, 0.82], [0.2, 0.833], [0.18, 0.865], [0, 0.865]], '#ff2433');
    k.rect(0, 0.75, 0.08, 0.025, 'rgba(240,240,240,0.8)');
    k.rect(4.4, 0.6, 0.12, 0.035, '#e5932a', 0.012);
    if (k.detail) { k.label('RZ', 3.3, 0.6, 0.075, red, 'italic 900'); k.label('HYBRID', 0.08, 0.66, 0.035, '#5aa8ff', '800'); }
    mirrorStalk(k, 2.62, 0.99, paint, 0.17);
  },
  top(k) {
    const { ctx, paint } = k, red = k.acc;
    // a gloss-black roof and offset twin red pinlines nose to tail
    k.fill(k.topPatch(1.32, 2.14, 0.1, 0.9, 0.002, 8), '#141518');
    k.stripes([[0.26, 0.3], [0.33, 0.345]], red);
    if (!k.open) {
      // two angular vents in the bonnet over the turbos
      for (const [u0, u1, s] of [[0.12, 0.36, 1], [0.64, 0.88, -1]] as const) {
        const y = (x: number) => k.ty(x) + 0.003;
        const pts = [k.P3(3.3, u0 + (s > 0 ? 0.04 : 0), y(3.3)), k.P3(3.78, u0, y(3.78)), k.P3(3.82, u1, y(3.82)), k.P3(3.34, u1 - (s > 0 ? 0 : 0.04), y(3.34))];
        k.fill(pts, '#08090b');
        ctx.strokeStyle = 'rgba(160,166,174,0.5)'; ctx.lineWidth = 0.008;
        for (let i = 1; i < 4; i++) k.across(3.32 + i * 0.12, u0 + 0.02, u1 - 0.02, 0.006);
      }
    }
    // the ducktail's lip edged in red, with a small gurney when no kit wing replaces it
    const a = k.P3(0.05, 0, 1.0), b = k.P3(0.05, 1, 1.0);
    strokePts(k, [a, b], red, 0.022);
    if (!k.noWing) wingEl(k, [[0.02, 0.99], [0.14, 1.01], [0.13, 1.05], [0.03, 1.04]], k.lit(paint, 0.18), k.lit(paint, -0.25), k.lit(paint, -0.05));
    k.carbon([k.pt(-0.04, 0.14), k.pt(0.5, 0.17), k.pt(0.5, 0.21), k.pt(-0.02, 0.26)]);
  },
  face(k) {
    const red = k.acc;
    // a wide lower intake with mesh and a red bar, angular lamps with a lightning DRL, a carbon splitter
    k.fill([k.fp(0.1, 0.22), k.fp(0.9, 0.22), k.fp(0.8, 0.42), k.fp(0.2, 0.42)], '#050607');
    for (let i = 0; i < 4; i++) k.fill(k.quad(0.16 + i * 0.01, 0.84 - i * 0.01, 0.25 + i * 0.045, 0.258 + i * 0.045), '#262a2f');
    k.fill(k.quad(0.22, 0.78, 0.44, 0.456), red);
    for (const s of [1, -1]) {
      const U = (u: number) => (s > 0 ? u : 1 - u);
      k.fill([k.fp(U(0.02), 0.49), k.fp(U(0.31), 0.52), k.fp(U(0.29), 0.585), k.fp(U(0.03), 0.565)], '#0b0c0f');
      k.fill([k.fp(U(0.05), 0.505), k.fp(U(0.27), 0.528), k.fp(U(0.26), 0.56), k.fp(U(0.05), 0.548)], k.lens(false));
      strokePts(k, [k.fp(U(0.04), 0.495), k.fp(U(0.12), 0.485), k.fp(U(0.15), 0.51), k.fp(U(0.29), 0.5)], k.glow > 0 ? '#ffffff' : '#ffe9ea', 0.014);
    }
    k.carbon(k.quad(-0.01, 1.01, 0.15, 0.2));
    k.fill(k.quad(0.0, 1.0, 0.195, 0.205), red);
    k.fill(k.ellipse(0.5, 0.48, 0.03, 0.022), red);
  },
};

// ---------------------------------------------------------------- Corsair SV12

const corsair: SixArt = {
  // one unbroken wedge from the nose up the screen, a long glass deck falling to a chopped, vented tail
  def: {
    L: 4.83, width: 2.06, rx: 1.02, fx: 3.82, r: 0.36, tireW: 0.15, rearTireW: 0.19, sill: 0.14, archGap: 0.02, flare: 0.06,
    profile: [[0.05, 0.15, 0.02], [0, 0.3, 0.02], [0, 0.74, 0.02], [0.06, 0.83, 0.02], [0.9, 0.91, 0.05], [1.9, 1.07, 0.1], [2.45, 1.1, 0.08, 'g'],
      [3.45, 0.74, 0.03], [4.6, 0.5, 0.05], [4.83, 0.42, 0.02], [4.83, 0.22, 0.02], [4.74, 0.13, 0.02]],
    glass: [[[2.02, 0.84, 0.02], [2.12, 1.0, 0.04], [2.44, 1.04, 0.03], [3.3, 0.78, 0.02]]],
    belt: 0.8, wheel: { kind: 'hexa', rim: 0.78, ...T, caliper: '#9be22a', rimCol: '#17181b' }, cabin: { seat: '#9be22a' },
  },
  engine: { x0: 0.38, x1: 1.78, mid: true, kind: 'v12', col: '#9be22a', lid: 'glass' },
  tail: { x: 0.12, y: 0.66, len: 0.22 }, lampY: 0.34, gloss: 1, number: '12',
  look: { paint: '#7ed321', trim: '#111214' },
  trail: { ys: [0.44, 0.5], len: 1.3, x0: -0.02, cols: ['rgba(250,255,236,0.98)', 'rgba(190,255,110,0.92)', 'rgba(255,140,40,0.45)', 'rgba(255,90,20,0)'] },
  body(k) {
    // carbon lower body: the flank below a rising line is bare carbon (two-tone)
    const { d } = k;
    k.carbon([k.pt(-0.1, 0), k.pt(d.L + 0.1, 0), k.pt(d.L + 0.1, 0.24), k.pt(3.4, 0.33), k.pt(1.9, 0.33), k.pt(0.3, 0.42), k.pt(-0.1, 0.42)]);
    line(k, [[0.3, 0.425], [1.9, 0.335], [3.4, 0.335], [4.9, 0.245]], k.lit(k.paint, 0.35), 0.012);
  },
  side(k) {
    const { ctx, paint } = k, acc = accOr(k, '#9be22a');
    // the scissor door's cut: up the A-pillar base, along the waist and down ahead of the intake
    k.seam([[3.3, 0.79], [3.36, 0.5], [3.32, 0.35]]);
    k.seam([[2.16, 0.83], [2.2, 0.6], [2.14, 0.36]]);
    // the big hexagonal intake ahead of the rear wheel, with a hex mesh and a lit edge
    const hx: XY[] = [[2.12, 0.74], [1.86, 0.8], [1.5, 0.71], [1.42, 0.46], [1.62, 0.36], [2.02, 0.39]];
    intake(k, hx, k.lit(paint, 0.4));
    if (k.fine) {
      ctx.save(); k.path(hx.map(([x, y]) => k.pt(x, y))); ctx.clip();
      ctx.strokeStyle = 'rgba(150,226,60,0.3)'; ctx.lineWidth = 0.007;
      for (let i = 0; i < 9; i++) for (let j = 0; j < 6; j++) { ctx.beginPath(); hexPts(1.42 + i * 0.08 + (j % 2) * 0.04, 0.36 + j * 0.07, 0.04).forEach(([x, y], n) => (n ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.stroke(); }
      ctx.restore();
    }
    line(k, [[2.1, 0.735], [1.86, 0.79], [1.52, 0.705]], acc, 0.012);
    // a smaller hex vent behind the front wheel
    intake(k, hexPts(3.18, 0.55, 0.09, 0.8), k.lit(paint, 0.35));
    // the near Y headlamp, visible on the corner of the nose
    poly(k, [[4.3, 0.53], [4.72, 0.45], [4.78, 0.4], [4.4, 0.45]], '#0a0b0c');
    yLight(k, 4.56, 0.465, 0.13, k.glow > 0 ? '#ffffff' : '#eef7ff');
    // the Y tail lamp wrapping the rear corner
    poly(k, [[0, 0.58], [0.3, 0.6], [0.3, 0.74], [0, 0.76]], '#120608');
    yLight(k, 0.1, 0.665, 0.16, '#ff2a2a', -1);
    k.rect(0.2, 0.655, 0.09, 0.02, '#ff2a2a');
    if (k.detail) k.label('SV12', 3.55, 0.42, 0.055, acc, 'italic 900');
    mirrorStalk(k, 3.24, 0.86, '#141518', 0.16);
  },
  top(k) {
    const { ctx, paint } = k, acc = accOr(k, '#9be22a');
    k.fill(k.topPatch(1.9, 2.45, 0.12, 0.88, 0.002, 6), '#121315');
    if (!k.open) {
      // the glass engine cover: the green-capped V12 under hexagon-cut louvres, a black spine
      k.fill(k.topPatch(0.42, 1.78, 0.14, 0.86), '#0b0d10');
      for (const u of [0.31, 0.69]) k.fill(k.topPatch(0.55, 1.62, u - 0.09, u + 0.09, -0.008, 6), k.lit('#9be22a', -0.3));
      ctx.strokeStyle = 'rgba(210,235,190,0.3)'; ctx.lineWidth = 0.012;
      for (let i = 0; i < 9; i++) { k.across(0.5 + i * 0.14, 0.14, 0.47, 0.004); k.across(0.57 + i * 0.14, 0.53, 0.86, 0.004); }
      k.fill(k.topPatch(0.42, 1.78, 0.47, 0.53, 0.006, 6), '#121315');
      // twin hexagonal bonnet vents
      for (const u of [0.28, 0.72]) {
        const x = 4.05, y = k.ty(x) + 0.004;
        k.fill(hexPts(0, 0, 1).map(([a, b]) => k.P3(x + a * 0.15, u + b * 0.12, y)), '#060708');
      }
    }
    // the active wing over the chopped tail, a deep carbon diffuser
    if (!k.noWing) {
      for (const u of [0.75, 0.25]) { const b = k.P3(0.32, u, k.ty(0.32)); k.fill([b, k.pt(b.x + 0.06, b.y), k.pt(b.x + 0.02, b.y + 0.1), k.pt(b.x - 0.04, b.y + 0.1)], '#0d0e10'); }
      wingEl(k, [[-0.04, 0.92], [0.52, 0.96], [0.5, 1.0], [-0.02, 0.99]], '#2a2d31', '#0c0d0f', '#17181b');
      line(k, [[-0.02, 0.985], [0.5, 0.993]], acc, 0.01);
    }
    k.carbon([k.pt(-0.06, 0.08), k.pt(0.7, 0.12), k.pt(0.7, 0.16), k.pt(-0.03, 0.3)]);
    ctx.strokeStyle = 'rgba(160,170,180,0.4)'; ctx.lineWidth = 0.012;
    for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.moveTo(i * 0.17, 0.12); ctx.lineTo(i * 0.12, 0.26 - i * 0.03); ctx.stroke(); }
    // three hexagonal exits high in the tail
    for (const u of [0.42, 0.5, 0.58]) { const c = k.P3(-0.02, u, 0.47); k.fill(hexPts(c.x, c.y, 0.045).map(([x, y]) => k.pt(x, y)), '#c4c9ce'); k.fill(hexPts(c.x, c.y, 0.03).map(([x, y]) => k.pt(x, y)), '#050506'); }
    void paint;
  },
  face(k) {
    const acc = accOr(k, '#9be22a');
    // two big hexagonal intakes either side of a body-colour nose, Y lamps at the corners, a carbon splitter
    for (const s of [1, -1]) {
      const U = (u: number) => (s > 0 ? u : 1 - u);
      const pts = [k.fp(U(0.04), 0.3), k.fp(U(0.12), 0.36), k.fp(U(0.36), 0.33), k.fp(U(0.4), 0.24), k.fp(U(0.32), 0.17), k.fp(U(0.06), 0.18)];
      k.fill(pts, '#040405');
      for (let i = 0; i < 3; i++) k.fill([k.fp(U(0.08), 0.2 + i * 0.045), k.fp(U(0.34), 0.2 + i * 0.045), k.fp(U(0.34), 0.21 + i * 0.045), k.fp(U(0.08), 0.21 + i * 0.045)], '#232629');
      const c = k.fp(U(0.14), 0.385), a1 = k.fp(U(0.04), 0.41), a2 = k.fp(U(0.04), 0.36), e = k.fp(U(0.26), 0.385);
      strokePts(k, [a1, c, a2], k.glow > 0 ? '#ffffff' : '#eaf6ff', 0.016); strokePts(k, [c, e], k.glow > 0 ? '#ffffff' : '#eaf6ff', 0.016);
    }
    k.carbon(k.quad(-0.01, 1.01, 0.1, 0.15));
    k.fill(k.quad(0.0, 1.0, 0.146, 0.156), acc);
  },
};

// ---------------------------------------------------------------- Zephyr E-One

const zephyr: SixArt = {
  // a smooth teardrop: a round low nose, the glass canopy as one bubble mid-car, a long tapering tail
  def: {
    L: 4.72, width: 2.02, rx: 1.0, fx: 3.78, r: 0.35, tireW: 0.145, rearTireW: 0.16, sill: 0.15, archGap: 0.018, flare: 0.03,
    profile: [[0.06, 0.15, 0.02], [0, 0.29, 0.02], [0, 0.62, 0.04], [0.1, 0.74, 0.06], [0.9, 0.86, 0.3], [1.7, 1.04, 0.35], [2.45, 1.12, 0.3, 'g'],
      [3.4, 0.78, 0.15], [4.35, 0.6, 0.2], [4.7, 0.46, 0.08], [4.72, 0.3, 0.03], [4.62, 0.15, 0.02]],
    glass: [[[1.76, 0.84, 0.05], [2.1, 1.01, 0.14], [2.55, 1.05, 0.1], [3.28, 0.8, 0.04]]],
    belt: 0.8, wheel: { kind: 'vane', rim: 0.78, ...T, caliper: '#2fd8f0', rimCol: '#e8eef2' }, cabin: { seat: '#e9eef2' },
  },
  engine: { x0: 0.34, x1: 1.6, mid: true, kind: 'e4', col: '#2fd8f0', hybrid: true },
  tail: { x: 0.2, y: 0.69, len: 0.4 }, lampY: 0.4, gloss: 1, number: 'E1',
  look: { paint: '#eef6fb', trim: '#16c8e0' },
  trail: { ys: [0.5], len: 3.0, cols: ['rgba(255,255,255,0.98)', 'rgba(110,236,255,0.92)', 'rgba(170,200,255,0.45)', 'rgba(150,180,255,0)'] },
  body(k) {
    // the sculpted channel along the flank: a soft concave shadow between the wheels, lit on its lower lip
    const { ctx, d } = k;
    const g = ctx.createLinearGradient(0, 0.66, 0, 0.36);
    g.addColorStop(0, 'rgba(20,40,60,0)'); g.addColorStop(0.6, 'rgba(20,40,60,0.2)'); g.addColorStop(1, 'rgba(20,40,60,0.05)');
    poly(k, [[d.fx - 0.3, 0.6], [2.2, 0.64], [d.rx + 0.5, 0.62], [d.rx + 0.4, 0.36], [2.2, 0.36], [d.fx - 0.4, 0.38]], g);
    line(k, [[d.fx - 0.4, 0.37], [2.2, 0.355], [d.rx + 0.42, 0.37]], `rgba(255,255,255,${0.5 + k.lt * 0.3})`, 0.012);
  },
  side(k) {
    const { d, paint } = k, cy = k.acc;
    k.seam([[3.32, 0.79], [3.38, 0.46], [3.3, d.sill + 0.06]]);
    k.seam([[1.78, 0.86], [1.82, 0.42]]);
    // the light bar wraps the nose and runs back along the flank; the tail bar wraps the rear the same way
    poly(k, [[4.7, 0.43], [4.18, 0.54], [4.18, 0.525], [4.7, 0.405]], k.glow > 0 ? '#ffffff' : k.mix(cy, '#ffffff', 0.55));
    poly(k, [[4.7, 0.438], [4.1, 0.56], [4.1, 0.548], [4.7, 0.43]], k.mix(cy, cy, 0, 0.5));
    poly(k, [[0, 0.68], [0.48, 0.73], [0.48, 0.715], [0, 0.664]], '#ff2b3a');
    poly(k, [[0, 0.695], [0.42, 0.74], [0.42, 0.735], [0, 0.69]], cy);
    // a cyan-lit blade along the sill, a charge port, the model script, a camera pod
    carbonSill(k, d.sill - 0.01, d.sill + 0.07);
    k.rect(d.rx + d.r + 0.1, d.sill + 0.075, d.fx - d.rx - 2 * d.r - 0.2, 0.04, k.mix(cy, cy, 0, 0.25));
    k.rect(d.rx + d.r + 0.1, d.sill + 0.085, d.fx - d.rx - 2 * d.r - 0.2, 0.012, cy);
    if (k.detail) {
      k.rect(0.52, 0.62, 0.15, 0.1, k.lit(paint, -0.06), 0.03);
      k.ctx.strokeStyle = cy; k.ctx.lineWidth = 0.008; k.ctx.beginPath(); k.ctx.arc(0.595, 0.67, 0.03, 0, Math.PI * 2); k.ctx.stroke();
      k.label('E-ONE', 3.5, 0.47, 0.05, cy, 'italic 900');
    }
    poly(k, [[3.28, 0.82], [3.14, 0.88], [3.02, 0.88], [3.1, 0.84]], '#0d1014');
    k.rect(3.03, 0.874, 0.04, 0.006, cy);
  },
  top(k) {
    const { paint } = k, cy = k.acc;
    // the teardrop canopy: all glass from the nose of the cabin to the engine bay, edged in cyan
    glassTop(k, 1.5, 2.5, 0.1, 0.9, k.mix(cy, '#ffffff', 0.3, 0.75));
    if (!k.open) {
      // two flush air tunnels through the bonnet
      for (const [u0, u1] of [[0.14, 0.34], [0.66, 0.86]] as const) k.fill(k.topPatch(3.95, 4.42, u0, u1, 0.002, 4), '#0b0f13');
      k.fill(k.topPatch(0.5, 1.5, 0.3, 0.7, 0.002, 6), k.lit(paint, -0.08));
    }
    // a flush tail lip edged in light, a diffuser
    if (!k.noWing) {
      wingEl(k, [[0.02, 0.73], [0.38, 0.77], [0.36, 0.8], [0.03, 0.78]], k.lit(paint, 0.15), k.lit(paint, -0.2), k.lit(paint, 0.02));
      line(k, [[0.03, 0.776], [0.36, 0.797]], cy, 0.01);
    }
    k.carbon([k.pt(-0.04, 0.1), k.pt(0.62, 0.13), k.pt(0.62, 0.17), k.pt(-0.02, 0.25)]);
  },
  face(k) {
    const cy = k.acc;
    // no grille: a gloss face, the full-width light bar, a slim low intake
    k.fill(k.quad(0.03, 0.97, 0.22, 0.44), '#0a0d10');
    k.fill(k.quad(-0.01, 1.01, 0.385, 0.425), k.mix(cy, '#000000', 0.25, k.glow > 0 ? 0.65 : 0.4));
    k.fill(k.quad(0.0, 1.0, 0.398, 0.412), k.glow > 0 ? '#ffffff' : k.mix(cy, '#ffffff', 0.5));
    k.fill(k.quad(0.3, 0.7, 0.18, 0.21), '#020304');
    k.carbon(k.quad(-0.01, 1.01, 0.14, 0.17));
    k.fill(k.quad(0.0, 1.0, 0.166, 0.173), cy);
  },
};

// ---------------------------------------------------------------- Nocturne GT

const nocturne: SixArt = {
  // a very long bonnet with the cabin set far back, a fastback over a short kamm tail
  def: {
    L: 5.16, width: 2.06, rx: 1.06, fx: 4.0, r: 0.37, tireW: 0.15, rearTireW: 0.18, sill: 0.17, archGap: 0.025, flare: 0.05,
    profile: [[0.06, 0.18, 0.02], [0, 0.32, 0.02], [0, 0.8, 0.04], [0.08, 0.9, 0.04], [0.38, 0.93, 0.06], [1.6, 1.24, 0.3], [2.05, 1.26, 0.15, 'g'],
      [2.7, 0.98, 0.05], [4.5, 0.86, 0.25], [5.08, 0.66, 0.1], [5.16, 0.5, 0.03], [5.16, 0.32, 0.03], [5.06, 0.18, 0.02]],
    glass: [
      [[1.3, 0.98, 0.02], [1.62, 1.17, 0.07], [1.96, 1.2, 0.03], [1.96, 0.98, 0.02]],
      [[2.04, 0.99, 0.02], [2.04, 1.19, 0.02], [2.16, 1.19, 0.03], [2.6, 1.0, 0.02]],
    ],
    belt: 0.95, wheel: { kind: 'gilt', rim: 0.78, ...T, caliper: '#c9a24a', rimCol: '#18191d' }, cabin: { seat: '#6b4a2a' },
  },
  engine: { x0: 2.86, x1: 4.72, kind: 'v12', col: '#c9a24a', turbo: 2 },
  tail: { x: 0.04, y: 0.82, len: 0.08 }, lampY: 0.5, gloss: 1, number: '16',
  look: { paint: '#101115', trim: '#c9a24a' },
  trail: { ys: [0.25, 0.3], len: 1.4, cols: ['rgba(255,252,236,0.98)', 'rgba(255,214,120,0.92)', 'rgba(255,150,60,0.45)', 'rgba(200,110,30,0)'] },
  body(k) {
    // a long lit swell over each wheel and a sculpted lower crease (dark paint needs its shapes drawn in light)
    const { ctx, d } = k;
    for (const [x, rx] of [[d.fx, 0.85], [d.rx, 0.8]] as const) {
      const h = ctx.createRadialGradient(x, d.belt - 0.12, 0.05, x, d.belt - 0.2, rx);
      h.addColorStop(0, `rgba(210,220,235,${0.16 + k.lt * 0.1})`); h.addColorStop(1, 'rgba(210,220,235,0)');
      ctx.fillStyle = h; ctx.beginPath(); ctx.ellipse(x, d.belt - 0.2, rx, 0.22, 0, 0, Math.PI * 2); ctx.fill();
    }
    line(k, [[d.fx - 0.45, 0.44], [2.4, 0.4], [d.rx + 0.5, 0.44]], `rgba(220,230,245,${0.3 + k.lt * 0.25})`, 0.012);
  },
  side(k) {
    const { d, paint } = k, gold = k.acc;
    k.seam([[2.0, 0.97], [2.02, 0.5], [2.1, d.sill + 0.05]]);
    k.seam([[2.7, 0.96], [2.74, 0.55], [2.66, d.sill + 0.05]]);
    // a gold pinline along the shoulder and the waist under the glass
    poly(k, [[5.0, 0.8], [0.05, 0.875], [0.05, 0.863], [5.0, 0.788]], gold);
    k.rect(1.32, 0.96, 1.26, 0.012, gold);
    // three gold-edged gills behind the front wheel
    for (const x of [3.2, 3.34, 3.48]) { poly(k, [[x, 0.46], [x + 0.06, 0.46], [x + 0.13, 0.76], [x + 0.07, 0.76]], '#030304'); line(k, [[x + 0.06, 0.46], [x + 0.13, 0.76]], gold, 0.01); }
    // a black sill with a gold lip, the kamm tail's light line, the quad exits' near pair
    k.rect(d.rx + d.r + 0.1, d.sill - 0.01, d.fx - d.rx - 2 * d.r - 0.2, 0.07, '#08090b', 0.02);
    k.rect(d.rx + d.r + 0.1, d.sill + 0.055, d.fx - d.rx - 2 * d.r - 0.2, 0.01, gold);
    sideLamp(k, [[0, 0.79], [0.14, 0.8], [0.14, 0.85], [0, 0.85]], [[0, 0.81], [0.13, 0.815], [0.13, 0.83], [0, 0.83]], '#ff2a1e');
    for (const u of [0.22, 0.08]) {
      const ex = -0.07 + k.D.x * u, ey = 0.26 + k.D.y * u;
      k.rect(ex, ey - 0.05, 0.15, 0.1, '#2b2d31', 0.04);
      k.fill(k.ellipse0(ex, ey, 0.03, 0.052), gold); k.fill(k.ellipse0(ex, ey, 0.02, 0.038), '#060607');
    }
    if (k.detail) { k.label('NOCTURNE', 3.1, 0.36, 0.04, gold, '800'); k.label('GT', 0.5, 0.6, 0.07, gold, 'italic 900'); }
    mirrorStalk(k, 2.66, 0.99, paint, 0.18);
  },
  top(k) {
    const { ctx, paint } = k, gold = k.acc;
    // dark rear glass over the fastback, a gold spine nose to tail
    const rg = ctx.createLinearGradient(0.5, 0, 1.55, 0);
    rg.addColorStop(0, '#07090c'); rg.addColorStop(0.6, 'rgba(70,86,104,0.95)'); rg.addColorStop(1, '#0a0d11');
    k.fill(k.topPatch(0.55, 1.5, 0.14, 0.86, 0.003, 8), rg);
    k.stripes([[0.495, 0.505]], gold);
    if (!k.open) {
      // two long power domes down the bonnet, gold-slatted vents between them
      for (const u of [0.3, 0.7]) {
        const p = k.topPatch(2.85, 4.55, u - 0.1, u + 0.1, 0.022, 10);
        k.fill(p, k.lit(paint, 0.12 + k.lt * 0.08));
        strokePts(k, p.slice(0, 11), k.lit(paint, 0.4), 0.01);
      }
      for (const [u0, u1] of [[0.42, 0.48], [0.52, 0.58]] as const) {
        k.fill(k.topPatch(3.4, 3.9, u0, u1, 0.002, 4), '#030304');
        ctx.strokeStyle = gold; ctx.lineWidth = 0.006;
        for (let i = 0; i < 5; i++) k.across(3.44 + i * 0.1, u0, u1, 0.004);
      }
    }
    if (!k.noWing) {
      wingEl(k, [[0.02, 0.89], [0.32, 0.92], [0.3, 0.97], [0.03, 0.95]], k.lit(paint, 0.25), k.lit(paint, -0.2), k.lit(paint, 0.04));
      line(k, [[0.03, 0.948], [0.3, 0.968]], gold, 0.01);
    }
    k.carbon([k.pt(-0.04, 0.14), k.pt(0.5, 0.17), k.pt(0.5, 0.21), k.pt(-0.02, 0.27)]);
  },
  face(k) {
    const gold = k.acc;
    // a wide low grille of gold slats, slim lamps under gold brows, a gold bar across the nose
    k.fill([k.fp(0.14, 0.22), k.fp(0.86, 0.22), k.fp(0.82, 0.44), k.fp(0.18, 0.44)], '#040405');
    for (let i = 0; i < 11; i++) { const u = 0.2 + i * 0.06; k.fill(k.quad(u - 0.006, u + 0.006, 0.24, 0.42), k.mix(gold, '#000000', 0.25)); }
    k.fill(k.quad(0.18, 0.82, 0.44, 0.452), gold);
    for (const [a, b] of [[0.02, 0.25], [0.75, 0.98]] as const) {
      k.fill(k.quad(a, b, 0.48, 0.54), '#08090b');
      k.fill(k.quad(a + 0.03, b - 0.03, 0.495, 0.525), k.lens(false));
      k.fill(k.quad(a, b, 0.545, 0.556), gold);
    }
    k.carbon(k.quad(-0.01, 1.01, 0.17, 0.21));
  },
};

// ---------------------------------------------------------------- Vortex RS

const vortex: SixArt = {
  // a closed-cockpit track car: a low bubble canopy, a long deck to the wing, a sculpted fender over each front wheel
  def: {
    L: 4.97, width: 2.04, rx: 1.0, fx: 3.92, r: 0.35, tireW: 0.16, rearTireW: 0.2, sill: 0.1, archGap: 0.03, flare: 0.09,
    profile: [[0.04, 0.12, 0.02], [0, 0.24, 0.02], [0, 0.74, 0.02], [0.1, 0.8, 0.02], [1.0, 0.86, 0.15], [1.9, 1.06, 0.22], [2.6, 1.1, 0.18, 'g'],
      [3.3, 0.82, 0.1], [3.62, 0.8, 0.12], [4.12, 0.76, 0.14], [4.42, 0.6, 0.12], [4.9, 0.42, 0.06], [4.97, 0.36, 0.02], [4.97, 0.2, 0.02], [4.88, 0.1, 0.01]],
    glass: [[[2.02, 0.88, 0.03], [2.16, 1.03, 0.08], [2.6, 1.05, 0.06], [3.18, 0.84, 0.03]]],
    belt: 0.8, wheel: { kind: 'lock', rim: 0.78, tire: '#0f0f10', side: '#1a1a1d', caliper: '#ff6a12', rimCol: '#55595f' }, cabin: { seat: '#1c1d21', single: true, cage: true },
  },
  engine: { x0: 0.36, x1: 1.75, mid: true, kind: 'v8', col: '#ff6a12', hybrid: true, lid: 'louvre' },
  tail: { x: 0.2, y: 0.72, len: 0.36 }, lampY: 0.3, gloss: 0.95, number: '07',
  look: { paint: '#ff6a13', trim: '#1a1b1e' },
  trail: { ys: [0.36], len: 1.25, x0: -0.04, cols: ['rgba(255,255,240,0.98)', 'rgba(255,160,60,0.92)', 'rgba(190,90,255,0.45)', 'rgba(140,60,255,0)'] },
  body(k) {
    // carbon sidepods: the whole lower flank is bare carbon under an orange upper body
    const { d } = k;
    k.carbon([k.pt(-0.1, 0), k.pt(d.L + 0.1, 0), k.pt(d.L + 0.1, 0.3), k.pt(4.3, 0.36), k.pt(3.3, 0.5), k.pt(1.6, 0.52), k.pt(0.4, 0.5), k.pt(-0.1, 0.5)]);
    line(k, [[-0.1, 0.505], [0.4, 0.505], [1.6, 0.525], [3.3, 0.505], [4.3, 0.365], [5.0, 0.305]], k.lit(k.paint, 0.4), 0.014);
  },
  side(k) {
    const { ctx, d, paint } = k;
    // the deep sidepod scoop feeding the radiators, the canopy door, a vent behind the front wheel
    intake(k, [[3.32, 0.62], [2.5, 0.64], [2.02, 0.32], [3.1, 0.28]], k.lit(paint, 0.4), 0.05);
    k.seam([[3.22, 0.84], [3.1, 0.62]]);
    k.seam([[2.0, 0.88], [2.02, 0.66]]);
    const fa = d.fx - d.r - d.archGap;
    intake(k, [[fa - 0.02, 0.36], [fa - 0.3, 0.38], [fa - 0.26, 0.7], [fa - 0.02, 0.72]], k.lit(paint, 0.3));
    for (let i = 0; i < 4; i++) k.rect(fa - 0.27, 0.42 + i * 0.07, 0.24, 0.02, '#26282c');
    // the fender lamp along the sloped nose
    poly(k, [[4.36, 0.62], [4.82, 0.45], [4.86, 0.41], [4.4, 0.57]], '#0a0b0c');
    poly(k, [[4.42, 0.6], [4.8, 0.455], [4.82, 0.44], [4.44, 0.585]], k.glow > 0 ? '#ffffff' : '#e8f2ff');
    // the race number on the door in a white roundel, a red rain light, the tail light bar
    if (!k.dressed) {
      ctx.fillStyle = '#f5f3ee'; ctx.beginPath(); ctx.arc(1.74, 0.69, 0.12, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#1b1c20'; ctx.lineWidth = 0.014; ctx.stroke();
      ctx.save(); ctx.translate(1.74, 0.69); ctx.scale(0.0125, -0.0125); ctx.fillStyle = '#101216'; ctx.font = 'italic 900 12px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('07', 0, 0.8); ctx.restore();
    }
    sideLamp(k, [[0, 0.68], [0.4, 0.71], [0.4, 0.75], [0, 0.76]], [[0, 0.705], [0.38, 0.725], [0.38, 0.735], [0, 0.735]], '#ff2433');
    if (k.detail) k.label('RS', 3.5, 0.42, 0.07, '#f5f3ee', 'italic 900');
    mirrorStalk(k, 3.24, 0.92, '#1b1c20', 0.15);
  },
  top(k) {
    const { ctx, paint, D } = k, acc = '#1b1c20';
    // louvres cut into the top of each front fender, the hot air leaving the wheel
    for (const [u0, u1] of [[0.62, 0.92], [0.08, 0.38]] as const) {
      k.fill(k.topPatch(3.62, 4.14, u0, u1, 0.002, 5), '#0a0a0b');
      ctx.strokeStyle = k.lit(paint, 0.1); ctx.lineWidth = 0.025;
      for (let i = 0; i < 6; i++) k.across(3.66 + i * 0.08, u0 + 0.01, u1 - 0.01, 0.004);
    }
    if (!k.open) { ctx.strokeStyle = 'rgba(6,7,9,0.85)'; ctx.lineWidth = 0.02; for (let i = 0; i < 8; i++) k.across(0.55 + i * 0.12, 0.3, 0.7, 0.004); }
    // the shark fin on the centreline from the roof to the wing
    const F = (x: number, y: number) => k.P3(x, 0.5, y);
    if (!k.open) { // (it lifts with the engine cover)
      const fin = [F(2.0, 1.06), F(0.7, 1.2), F(0.2, 1.24), F(0.2, k.ty(0.2)), F(1.3, k.ty(1.3))];
      k.fill(fin, k.lit(paint, -0.12));
      strokePts(k, [fin[0], fin[1], fin[2]], k.lit(paint, 0.45), 0.012);
      k.fill([F(1.1, 1.14), F(0.4, 1.215), F(0.4, 1.17), F(1.1, 1.1)], acc);
    }
    // the giant swan-neck wing: the element hangs from two curved pylons that rise off the deck
    if (!k.noWing) {
      for (const u of [0.74, 0.26]) {
        ctx.strokeStyle = u > 0.5 ? '#0c0d0f' : '#202227'; ctx.lineWidth = 0.045; ctx.lineCap = 'round';
        const a = k.P3(0.55, u, k.ty(0.55)), c = k.P3(0.7, u, 1.55), e = k.P3(0.3, u, 1.5);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo(c.x, c.y, e.x, e.y); ctx.stroke();
      }
      wingEl(k, [[-0.22, 1.42], [0.66, 1.47], [0.64, 1.53], [-0.2, 1.5]], '#30333a', '#0c0d10', '#16181c');
      wingEl(k, [[-0.18, 1.36], [0.34, 1.37], [0.33, 1.4], [-0.17, 1.39]], '#2a2d33', '#0c0d10', '#121316');
      // the near endplate, carbon with an orange edge
      const ep: XY[] = [[-0.24, 1.32], [0.42, 1.34], [0.7, 1.44], [0.68, 1.58], [-0.24, 1.58]];
      k.carbon(ep.map(([x, y]) => k.pt(x, y)));
      line(k, [[-0.24, 1.575], [0.68, 1.575]], paint, 0.03);
    }
    // a huge carbon splitter with dive planes, a deep diffuser with strakes
    wingEl(k, [[4.5, 0.08], [5.08, 0.06], [5.08, 0.1], [4.5, 0.13]], '#33363b', '#111215', '#16181b');
    k.carbon([k.pt(4.72, 0.3), k.pt(5.02, 0.34), k.pt(5.03, 0.31), k.pt(4.74, 0.26)]);
    k.carbon([k.pt(-0.08, 0.06), k.pt(0.75, 0.1), k.pt(0.75, 0.15), k.pt(-0.05, 0.32)]);
    ctx.strokeStyle = 'rgba(160,170,180,0.45)'; ctx.lineWidth = 0.014;
    for (let i = 1; i < 5; i++) { ctx.beginPath(); ctx.moveTo(i * 0.16, 0.1); ctx.lineTo(i * 0.1, 0.29 - i * 0.03); ctx.stroke(); }
    const rl = k.P3(-0.03, 0.5, 0.42);
    k.rect(rl.x - 0.01, rl.y - 0.03, 0.03, 0.06, '#ff2a20');
    void D;
  },
  face(k) {
    // a carbon nose: a central intake, two small lamp pods, the splitter edge in orange
    k.fill(k.quad(0.3, 0.7, 0.16, 0.32), '#040405');
    for (let i = 0; i < 3; i++) k.fill(k.quad(0.32, 0.68, 0.19 + i * 0.04, 0.198 + i * 0.04), '#24272b');
    for (const u of [0.13, 0.87]) { k.fill(k.ellipse(u, 0.28, 0.08, 0.05), '#0c0d0f'); k.fill(k.ellipse(u, 0.28, 0.05, 0.03), k.lens(false)); }
    k.fill(k.quad(0.0, 1.0, 0.115, 0.125), k.paint);
  },
};

/** The six, by car id. */
export const SIX_ART: Record<string, SixArt> = { spectre, raijin, corsair, zephyr, nocturne, vortex };
export const SIX_IDS = Object.keys(SIX_ART);
