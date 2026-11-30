// Rev Up — body kit renderer (1.15 Sound & Style). Draws the Customize parts onto any car: spoilers and wings,
// splitters and canards, arches, side skirts, hoods, exhaust tips, window tint, underglow, decals, and the supercar
// look (carbon sills, LED light blades, a deeper clearcoat). Everything is in car metres (x from the tail, y up) on
// the car's own context, placed from per-car anchor points so each part sits on every silhouette. Called by
// src/render/car.ts inside its layers, so race sprites cache the kit with the body. Imports only types from car.ts.
import type { CarDef, P } from './car';
import { type Kit, isSuperLook, kitColour } from '../data/kit';
import type { Tier } from '../data/masteryTiers';
import { badgeAnchor, drawBadge, drawSigLivery, drawSigUnder, isSig } from './masteryKit'; // 1.18 Mastery Tiers

export interface KitGeo { out: P[]; tags: string[]; glass: P[][]; top: { a: P; b: P }[]; front: P[]; D: P }

/** What the kit drawing needs from the car renderer. */
export interface KitCtx {
  ctx: CanvasRenderingContext2D; id: string; d: CarDef; g: KitGeo; paint: string; trim: string; kit: Kit;
  /** Close-up detail (weave, rivets, lettering); off while race sprites are built. */
  fine: boolean;
  /** The hood / engine cover is open (Mechanic Shop): no hood parts. */
  open: boolean;
  /** 0..1 LED intensity (the idle "breathing" glow in the garage and showroom). */
  pulse: number;
  /** A graphic colour that reads against the paint, and the car's race number. */
  ink: string; num: string;
  /** 1.18: the car's highest mastery tier (the badge metal). */
  tier?: Tier;
  lit(c: string, t: number): string; mix(a: string, b: string, t: number, alpha?: number): string;
  extrude(pts: P[], colour: (n: P) => string | CanvasGradient | null): void;
  fill(pts: P[], f: string | CanvasGradient): void;
  carbon(pts: P[]): void;
  ty(x: number): number;
  fp(u: number, y: number): P;
}

export interface KitAnchors {
  /** Where a tail spoiler sits: on the top plane just ahead of the tail. */
  deck: { x: number; y: number };
  /** The rear edge of the roof (roof spoilers). */
  roofEnd: { x: number; y: number };
  /** Bottom front corner of the bumper (splitters) and bottom rear corner (exhaust). */
  nose: { x: number; y: number };
  tail: { x: number; y: number };
  /** The sill between the wheels (skirts, LED blades). */
  sill: { x0: number; x1: number; y: number };
  /** The top plane over the front (hood parts). */
  hood: { x0: number; x1: number };
  /** Door panel centre and usable height (decals). */
  door: { x: number; y: number; h: number };
  /** Wheel centres and arch radii. */
  arches: { f: number; r: number; fr: number; rr: number };
  /** 1.18: the Mastery badge's centre and height (the rear quarter). */
  badge: { x: number; y: number; s: number };
}

const pt = (x: number, y: number): P => ({ x, y });

/** Which anchor points each kit slot is placed from (the tests check every car has them all). */
export const SLOT_ANCHORS: Record<import('../data/kit').KitSlot, (keyof KitAnchors)[]> = {
  spoiler: ['deck', 'roofEnd'], front: ['nose'], arches: ['arches'], skirts: ['sill'], hood: ['hood'], exhaust: ['tail'],
  rimfin: ['arches'], caliper: ['arches'], tint: ['door'], underglow: ['sill'], decal: ['door', 'arches', 'sill'], leds: ['sill', 'nose'],
  badge: ['badge', 'arches'], flame: ['tail'], // 1.18 Mastery Tiers
};
/** 1.18: per-car nudges for the Mastery badge (found on the mastery art sheet). */
const BADGE_FIX: Record<string, { dx?: number; dy?: number; s?: number }> = {};

/** Per-car nudges where the generic placement needs help (found on the art sheet). */
const FIX: Record<string, Partial<{ deckX: number; deckY: number; hood0: number; hood1: number; noseY: number; tailY: number }>> = {
  junker: { deckX: 0.3 }, hothatch: { deckX: 0.32 }, rally: { deckX: 0.38 },
  proto: { deckX: 0.2 }, ardent: { hood0: 3.0 }, sovereign: { deckX: 0.25 }, meridian: { deckX: 0.25 },
  tempest: { deckX: 0.22 },
};

/** Anchor points for every kit slot on this car, from its geometry (plus a few per-car nudges). */
export function computeAnchors(id: string, d: CarDef, g: KitGeo, ty: (x: number) => number): KitAnchors {
  const fix = FIX[id] ?? {};
  let topMax = 0;
  for (const p of g.out) topMax = Math.max(topMax, p.y);
  const at = (x: number) => ty(x) || ty(x + 0.1) || ty(x + 0.2) || d.belt;
  const dx = fix.deckX ?? 0.2;
  const deck = { x: dx, y: fix.deckY ?? at(dx) };
  let rx = 0.2;
  for (let x = 0; x < d.L * 0.7; x += 0.02) if (ty(x) >= topMax - 0.06) { rx = x; break; }
  const roofEnd = { x: rx, y: ty(rx) || topMax };
  const last = d.profile[d.profile.length - 1], first = d.profile[0];
  const nose = { x: d.L, y: fix.noseY ?? Math.max(0.1, last[1]) };
  const tail = { x: Math.min(0.1, first[0]), y: fix.tailY ?? Math.max(0.12, first[1]) };
  const arF = d.r + d.archGap, arR = d.r + d.archGap + d.flare * 0.5;
  const sill = { x0: d.rx + arR + 0.03, x1: d.fx - arF - 0.03, y: d.sill };
  const lastG = g.tags.lastIndexOf('g');
  const cowl = lastG >= 0 ? g.out[(lastG + 1) % g.out.length].x : d.fx - 0.6;
  let h1 = cowl;
  for (let x = cowl; x < d.L; x += 0.02) if (ty(x) > 0) h1 = x;
  const hood = { x0: fix.hood0 ?? cowl + 0.06, x1: fix.hood1 ?? Math.max(cowl + 0.3, h1 - 0.1) };
  const lo = d.sill + 0.04, hi = d.belt - 0.04;
  const door = { x: (d.rx + d.fx) / 2 + 0.1, y: (lo + hi) / 2, h: hi - lo };
  const badge = badgeAnchor(d, arR, BADGE_FIX[id]);
  return { deck, roofEnd, nose, tail, sill, hood, door, arches: { f: d.fx, r: d.rx, fr: arF, rr: arR }, badge };
}

/** The LED colour: the light-signature choice, else the car's own trim glow. */
function ledCol(k: KitCtx): string {
  return kitColour('leds', k.kit.leds) ?? (/^#[a-f\d]{6}$/i.test(k.trim) ? k.trim : '#5ef2ff');
}
const superOf = (k: KitCtx) => isSuperLook(k.id);
/** The light blades: the supercar look, or (1.18 Legend) the signature blades on any car. */
const bladesOf = (k: KitCtx) => superOf(k) || isSig(k.kit.leds);

// ---------------------------------------------------------------- under the car

/** Underglow on the ground (back layer, before the far wheels), and the supercars' faint coloured floor wash. */
export function kitUnder(k: KitCtx) {
  const { ctx, d, g } = k;
  const col = kitColour('underglow', k.kit.underglow);
  if (!col) return;
  if (isSig(k.kit.underglow)) { drawSigUnder(k, col); return; } // 1.18 the two-tone signature glow
  const cx = d.L / 2 + g.D.x / 2, cy = g.D.y / 2;
  const ug = ctx.createRadialGradient(cx, cy, 0.05, cx, cy, d.L * 0.62);
  ug.addColorStop(0, k.mix(col, '#ffffff', 0.25, 0.95)); ug.addColorStop(0.35, k.mix(col, col, 0, 0.6)); ug.addColorStop(1, k.mix(col, col, 0, 0));
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = ug;
  ctx.beginPath(); ctx.ellipse(cx, cy, d.L * 0.62, 0.34, 0, 0, Math.PI * 2); ctx.fill();
  // the tube itself: a hot line just under the sill
  ctx.fillStyle = k.mix(col, '#ffffff', 0.6, 0.9);
  ctx.fillRect(d.rx, d.sill * 0.45, d.fx - d.rx, 0.025);
  ctx.restore();
}

// ---------------------------------------------------------------- inside the near panel (clipped to the body)

/** The supercar clearcoat, drawn over the paint and livery inside the body outline. */
export function kitSide(k: KitCtx) {
  const { ctx, d } = k;
  if (superOf(k)) {
    // a deeper clearcoat: a long soft reflection band, a crisp second horizon and a darker lower third
    const lower = ctx.createLinearGradient(0, d.sill + 0.22, 0, d.sill);
    lower.addColorStop(0, 'rgba(0,0,0,0)'); lower.addColorStop(1, 'rgba(0,0,0,0.38)');
    ctx.fillStyle = lower; ctx.fillRect(0, d.sill, d.L, 0.22);
    const band = ctx.createLinearGradient(d.L * 0.25, 0, d.L * 0.75, 0);
    band.addColorStop(0, 'rgba(255,255,255,0)'); band.addColorStop(0.5, 'rgba(255,255,255,0.16)'); band.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = band;
    ctx.beginPath(); ctx.moveTo(d.L * 0.2, d.belt + 0.02); ctx.lineTo(d.L * 0.8, d.belt - 0.06); ctx.lineTo(d.L * 0.8, d.belt - 0.2); ctx.lineTo(d.L * 0.2, d.belt - 0.12); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(d.L * 0.08, (d.belt + d.sill) / 2 - 0.01, d.L * 0.84, 0.008);
  }
}

/** Decals on the near side, over the car's own panel details (the caller clips to the body outline). */
export function kitDecals(k: KitCtx, A: KitAnchors) {
  const { ctx, d } = k;
  const dec = k.kit.decal;
  if (!dec) return;
  if (isSig(dec)) { drawSigLivery(k, A); return; } // 1.18 the platinum signature livery
  const { x: dx, y: dy, h } = A.door;
  const lo = dy - h / 2, hi = dy + h / 2;
  if (dec === 'number') {
    const bh = Math.min(0.34, h * 0.8), bw = bh * 1.25;
    ctx.fillStyle = k.ink; ctx.beginPath(); ctx.roundRect(dx - bw / 2 - 0.025, dy - bh / 2 - 0.025, bw + 0.05, bh + 0.05, 0.05); ctx.fill();
    ctx.fillStyle = '#f6f5f0'; ctx.beginPath(); ctx.roundRect(dx - bw / 2, dy - bh / 2, bw, bh, 0.04); ctx.fill();
    ctx.save(); ctx.translate(dx, dy); ctx.scale(bh / 12, -bh / 12);
    ctx.fillStyle = '#101216'; ctx.font = `italic 900 ${k.num.length > 1 ? 10 : 12}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(k.num, 0, 0.8); ctx.restore();
  } else if (dec === 'stickers') {
    const stick = (x: number, y: number, w: number, hh: number, bg: string, fg: string, text: string) => {
      ctx.fillStyle = bg; ctx.beginPath(); ctx.roundRect(x, y, w, hh, 0.012); ctx.fill();
      if (!k.fine) { ctx.fillStyle = fg; ctx.fillRect(x + w * 0.15, y + hh * 0.4, w * 0.7, hh * 0.2); return; }
      ctx.save(); ctx.translate(x + w / 2, y + hh / 2); ctx.scale(hh / 10, -hh / 10);
      ctx.fillStyle = fg; ctx.font = 'italic 900 8px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, 0, 0.5);
      ctx.restore();
    };
    const x0 = A.arches.f - A.arches.fr - 0.62, y0 = d.sill + 0.06;
    stick(x0, y0, 0.5, 0.09, '#f4f2ec', '#c8231f', 'REV UP');
    stick(x0 + 0.04, y0 + 0.11, 0.24, 0.08, '#f2c21b', '#111111', 'APEX');
    stick(x0 + 0.3, y0 + 0.11, 0.2, 0.08, '#111317', '#f4f2ec', 'GRIP');
    stick(x0 + 0.06, y0 + 0.21, 0.38, 0.07, '#2f6fe0', '#f4f2ec', 'TORQUE');
    const xr = A.arches.r + A.arches.rr + 0.08;
    stick(xr, y0 + 0.02, 0.32, 0.08, '#c8231f', '#f4f2ec', 'NITRO');
    stick(xr, y0 + 0.12, 0.26, 0.07, '#f4f2ec', '#111111', 'R-SPEC');
  } else if (dec === 'gills') {
    ctx.fillStyle = k.ink;
    const x0 = A.arches.f - A.arches.fr - 0.12;
    for (let i = 0; i < 3; i++) {
      const x = x0 - i * 0.13;
      ctx.beginPath(); ctx.moveTo(x, lo + h * 0.2); ctx.lineTo(x + 0.05, lo + h * 0.2); ctx.lineTo(x - 0.06, hi - h * 0.05); ctx.lineTo(x - 0.1, hi - h * 0.05); ctx.closePath(); ctx.fill();
    }
  } else if (dec === 'bolt') {
    // a bold Z-shaped bolt from above the front wheel down to a point ahead of the rear wheel
    const x0 = A.arches.f - A.arches.fr * 0.3, x1 = A.arches.r + A.arches.rr * 0.6, span = x0 - x1;
    const m = (t: number) => x0 - span * t;
    const pts = [pt(m(0), hi - h * 0.12), pt(m(0.56), lo + h * 0.36), pt(m(0.44), hi - h * 0.34), pt(m(1), lo + h * 0.08)];
    ctx.lineJoin = 'miter'; ctx.miterLimit = 6; ctx.lineCap = 'butt';
    for (const [w, c] of [[h * 0.2, k.mix(k.ink, '#000000', 0.55, 0.7)], [h * 0.15, k.ink]] as const) {
      ctx.strokeStyle = c; ctx.lineWidth = w;
      ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.stroke();
    }
  } else if (dec === 'tricolour') {
    const cols = ['#d8312a', '#f4f2ec', '#2f6fe0'];
    cols.forEach((c, i) => { ctx.fillStyle = c; ctx.fillRect(0.05, d.sill + 0.06 + i * 0.045, d.L - 0.1, 0.03); });
  }
}

// ---------------------------------------------------------------- over the glass (after the near panel)

/** Window tint over the side glass and the windshield plane. */
export function kitGlass(k: KitCtx) {
  const tint = k.kit.tint;
  if (!tint) return;
  const { ctx, g } = k;
  const D = g.D;
  const fillFor = (y0: number, y1: number): string | CanvasGradient => {
    if (tint === 'blue' || tint === 'gold') {
      const gr = ctx.createLinearGradient(0, y1, 0, y0);
      const [a, b] = tint === 'blue' ? ['rgba(120,190,255,0.92)', 'rgba(20,50,110,0.94)'] : ['rgba(255,226,140,0.92)', 'rgba(120,80,20,0.94)'];
      gr.addColorStop(0, a); gr.addColorStop(1, b);
      return gr;
    }
    return tint === 'light' ? 'rgba(14,18,24,0.4)' : tint === 'dark' ? 'rgba(6,8,12,0.68)' : 'rgba(2,3,5,0.9)';
  };
  for (const w of g.glass) {
    let y0 = Infinity, y1 = -Infinity;
    for (const p of w) { y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
    k.fill(w, fillFor(y0, y1));
    // the reflection band survives the tint
    ctx.save(); ctx.beginPath(); w.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath(); ctx.clip();
    let x0 = Infinity; for (const p of w) x0 = Math.min(x0, p.x);
    ctx.fillStyle = 'rgba(235,244,252,0.16)';
    ctx.beginPath(); ctx.moveTo(x0 + 0.12, y1); ctx.lineTo(x0 + 0.3, y1); ctx.lineTo(x0 + 0.14, y0); ctx.lineTo(x0 - 0.04, y0); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  for (let i = 0; i < g.out.length; i++) {
    if (g.tags[i] !== 'g') continue;
    const a = g.out[i], b = g.out[(i + 1) % g.out.length];
    const ex = b.x - a.x, ey = b.y - a.y, l = Math.hypot(ex, ey) || 1;
    const n = { x: -ey / l, y: ex / l };
    if (n.x * D.x + n.y * D.y <= 0) continue;
    k.fill([a, b, pt(b.x + D.x, b.y + D.y), pt(a.x + D.x, a.y + D.y)], fillFor(Math.min(a.y, b.y), Math.max(a.y, b.y) + D.y));
  }
}

// ---------------------------------------------------------------- the front layer (in front of the near wheels)

/** A patch on the top planes between x0..x1 and u0..u1, lifted by `lift`. */
function topPatch(k: KitCtx, x0: number, x1: number, u0: number, u1: number, lift = 0, n = 8): P[] {
  const D = k.g.D;
  const near: P[] = [], far: P[] = [];
  let last = 0;
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n, t = k.ty(x) || last || k.ty(x1), y = t + lift;
    last = t; near.push(pt(x + D.x * u0, y + D.y * u0)); far.push(pt(x + D.x * u1, y + D.y * u1));
  }
  return [...near, ...far.reverse()];
}
const P3 = (k: KitCtx, x: number, u: number, y: number) => pt(x + k.g.D.x * u, y + k.g.D.y * u);

/** An aerofoil: extruded across the car, lit along the top. */
function foil(k: KitCtx, pts: P[], face: string, under: string) {
  k.extrude(pts, (n) => (n.y > 0.3 ? k.lit(face, 0.22) : n.y < -0.3 ? under : face));
  k.fill(pts, face);
}

/** Does this kit replace the car's own spoiler? */
export const kitTakesWing = (kit?: Kit) => !!kit?.spoiler;

function spoiler(k: KitCtx, A: KitAnchors) {
  const sp = k.kit.spoiler;
  if (!sp || sp === 'shaved') return;
  const { ctx } = k;
  const paint = k.paint;
  const y0 = A.deck.y, x0 = A.deck.x;
  const body = (n: P) => (n.y > 0.4 ? k.lit(paint, 0.16) : n.y < -0.3 ? k.lit(paint, -0.45) : k.lit(paint, -0.2));
  const edge = (a: P, b: P, col: string, w = 0.014) => { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); };
  if (sp === 'lip') {
    const pts = [pt(x0 - 0.22, y0 - 0.01), pt(x0 + 0.16, y0 + 0.005), pt(x0 + 0.14, y0 + 0.05), pt(x0 - 0.2, y0 + 0.075)];
    k.extrude(pts, body); k.fill(pts, k.lit(paint, -0.04)); edge(pts[3], pts[2], k.lit(paint, 0.5), 0.01);
    return;
  }
  if (sp === 'ducktail') {
    const pts = [pt(x0 - 0.24, y0 - 0.01), pt(x0 + 0.28, y0 + 0.01), pt(x0 + 0.22, y0 + 0.08), pt(x0 - 0.22, y0 + 0.19)];
    k.extrude(pts, body); k.fill(pts, k.lit(paint, -0.02)); edge(pts[3], pts[2], k.lit(paint, 0.55), 0.012);
    return;
  }
  if (sp === 'roof') {
    const { x, y } = A.roofEnd;
    const pts = [pt(x - 0.16, y + 0.0), pt(x + 0.42, y + 0.01), pt(x + 0.4, y + 0.05), pt(x - 0.22, y + 0.06)];
    k.extrude(pts, (n) => (n.y > 0.4 ? '#30353b' : '#15181b')); k.fill(pts, '#1a1d21');
    edge(pts[3], pts[0], k.lit(paint, 0.2), 0.01);
    return;
  }
  // pylon wings: the far stand first, then the blade (extruded across), then the near stand and end plate
  const lift = sp === 'gt' ? 0.27 : sp === 'swan' ? 0.36 : 0.32;
  const wy = y0 + lift;
  const sx = x0 + 0.08;
  const blade = sp === 'active'
    ? [pt(sx - 0.56, wy + 0.02), pt(sx + 0.24, wy + 0.06), pt(sx + 0.22, wy + 0.09), pt(sx - 0.54, wy + 0.06)]
    : [pt(sx - 0.52, wy), pt(sx + 0.24, wy + 0.05), pt(sx + 0.22, wy + 0.1), pt(sx - 0.5, wy + 0.08)];
  const stand = (u: number, near: boolean) => {
    const col = near ? '#1c1f23' : '#0c0d10';
    if (sp === 'swan') {
      ctx.strokeStyle = col; ctx.lineWidth = 0.04; ctx.lineCap = 'round';
      const a = P3(k, sx + 0.06, u, y0 - 0.01), c1 = P3(k, sx + 0.2, u, wy + 0.24), e = P3(k, sx - 0.1, u, wy + 0.1);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo(c1.x, c1.y, e.x, e.y); ctx.stroke();
    } else if (sp === 'active') {
      ctx.strokeStyle = near ? '#9aa1a8' : '#4a4f55'; ctx.lineWidth = 0.022; ctx.lineCap = 'round';
      const a = P3(k, sx - 0.02, u, y0 - 0.01), e = P3(k, sx - 0.12, u, wy + 0.04);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(e.x, e.y); ctx.stroke();
      ctx.strokeStyle = near ? '#2a2d31' : '#15171a'; ctx.lineWidth = 0.045;
      const m = P3(k, sx - 0.05, u, y0 + lift * 0.35);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(m.x, m.y); ctx.stroke();
    } else {
      k.fill([P3(k, sx - 0.06, u, y0 - 0.01), P3(k, sx + 0.04, u, y0 - 0.01), P3(k, sx - 0.02, u, wy + 0.04), P3(k, sx - 0.1, u, wy + 0.04)], col);
    }
  };
  stand(0.78, false);
  const face = sp === 'active' ? '#1b1d22' : '#202328';
  foil(k, blade, face, '#0b0c0e');
  if (k.fine) k.carbon(blade);
  if (sp === 'active') {
    // a second element and a lit trailing edge across the whole span
    const flap = [pt(sx - 0.56, wy + 0.08), pt(sx - 0.28, wy + 0.1), pt(sx - 0.28, wy + 0.13), pt(sx - 0.58, wy + 0.12)];
    foil(k, flap, '#25282e', '#0b0c0e');
    const led = ledCol(k);
    const a = pt(sx - 0.58, wy + 0.12), b = pt(a.x + k.g.D.x, a.y + k.g.D.y);
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
    for (const [w, al] of [[0.06, 0.25 * k.pulse], [0.022, 0.9]] as const) { ctx.strokeStyle = k.mix(led, led, 0, al); ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
    ctx.restore();
  }
  stand(0.22, true);
  // near end plate with a trim-coloured top edge
  const ep = sp === 'active'
    ? [pt(sx - 0.6, wy - 0.02), pt(sx + 0.26, wy + 0.02), pt(sx + 0.24, wy + 0.12), pt(sx - 0.6, wy + 0.15)]
    : [pt(sx - 0.56, wy - 0.08), pt(sx + 0.28, wy - 0.03), pt(sx + 0.26, wy + 0.17), pt(sx - 0.54, wy + 0.17)];
  k.fill(ep, sp === 'active' ? '#15171b' : '#1a1c20');
  if (k.fine && sp !== 'active') k.carbon(ep);
  ctx.fillStyle = sp === 'active' ? ledCol(k) : k.trim;
  ctx.fillRect(ep[3].x, ep[3].y - 0.025, ep[2].x - ep[3].x, 0.022);
}

function front(k: KitCtx, A: KitAnchors) {
  const fr = k.kit.front;
  if (!fr) return;
  const { ctx } = k;
  const { x: L, y: ny } = A.nose;
  const dark = (n: P) => (n.y > 0.4 ? '#34383e' : n.x > 0.5 ? '#111215' : '#0a0b0d');
  if (fr === 'lip') {
    const pts = [pt(L - 0.45, ny - 0.0), pt(L + 0.03, ny - 0.02), pt(L + 0.04, ny + 0.005), pt(L - 0.45, ny + 0.025)];
    k.extrude(pts, dark); k.fill(pts, '#16181b');
    return;
  }
  const sp = [pt(L - 0.6, ny - 0.015), pt(L + 0.11, ny - 0.035), pt(L + 0.11, ny - 0.008), pt(L - 0.6, ny + 0.02)];
  k.extrude(sp, dark);
  k.carbon(sp);
  ctx.strokeStyle = k.trim; ctx.lineWidth = 0.012; ctx.beginPath(); ctx.moveTo(sp[0].x, sp[0].y + 0.003); ctx.lineTo(sp[1].x, sp[1].y + 0.003); ctx.stroke();
  // a small fence at the near end and a support rod
  k.fill([pt(L + 0.02, ny - 0.03), pt(L + 0.11, ny - 0.035), pt(L + 0.1, ny + 0.04), pt(L + 0.03, ny + 0.05)], '#121417');
  ctx.strokeStyle = '#8a9096'; ctx.lineWidth = 0.012; ctx.beginPath(); ctx.moveTo(L + 0.06, ny - 0.01); ctx.lineTo(L - 0.06, ny + 0.1); ctx.stroke();
  if (fr === 'canards') {
    for (const [dy, len] of [[0.12, 0.2], [0.23, 0.15]] as const) {
      const y = ny + dy;
      const c = [pt(L - len, y - 0.01), pt(L + 0.03, y + 0.0), pt(L + 0.035, y + 0.035), pt(L - len + 0.04, y + 0.0)];
      k.extrude(c, dark);
      k.carbon(c);
      ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 0.008; ctx.beginPath(); ctx.moveTo(c[0].x, c[0].y); ctx.lineTo(c[1].x, c[1].y); ctx.stroke();
    }
  }
}

function arches(k: KitCtx, A: KitAnchors) {
  const ar = k.kit.arches;
  if (!ar) return;
  const { ctx, d } = k;
  const cy = d.r + 0.01;
  const rivet = (x: number, y: number) => { if (!k.fine) return; ctx.fillStyle = '#d5d9dd'; ctx.beginPath(); ctx.arc(x, y, 0.014, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.beginPath(); ctx.arc(x + 0.004, y - 0.004, 0.007, 0, Math.PI * 2); ctx.fill(); };
  for (const [wx, gap] of [[A.arches.f, A.arches.fr], [A.arches.r, A.arches.rr]] as const) {
    if (ar === 'widebody') {
      const R = gap + 0.06;
      ctx.lineCap = 'butt';
      ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 0.13;
      ctx.beginPath(); ctx.arc(wx, cy, R + 0.005, 0.02, Math.PI - 0.02); ctx.stroke();
      const gr = ctx.createLinearGradient(0, cy + R + 0.08, 0, cy);
      gr.addColorStop(0, k.lit(k.paint, 0.3)); gr.addColorStop(0.5, k.lit(k.paint, 0.02)); gr.addColorStop(1, k.lit(k.paint, -0.3));
      ctx.strokeStyle = gr; ctx.lineWidth = 0.11;
      ctx.beginPath(); ctx.arc(wx, cy, R, 0.04, Math.PI - 0.04); ctx.stroke();
      // flare feet run down to the sill
      for (const s of [-1, 1]) k.fill([pt(wx + s * (R - 0.05), d.sill + 0.06), pt(wx + s * (R + 0.08), d.sill - 0.03), pt(wx + s * (R + 0.1), cy + 0.02), pt(wx + s * (R - 0.04), cy + 0.06)], k.lit(k.paint, -0.12));
      ctx.strokeStyle = k.lit(k.paint, 0.6); ctx.lineWidth = 0.012;
      ctx.beginPath(); ctx.arc(wx, cy, R + 0.05, 0.35, Math.PI - 0.35); ctx.stroke();
      for (let i = 1; i < 8; i++) { const a = (i / 8) * Math.PI; rivet(wx + Math.cos(a) * (R + 0.02), cy + Math.sin(a) * (R + 0.02)); }
    } else if (ar === 'boxed') {
      const R = gap + 0.03;
      const pts = [pt(wx - R - 0.1, d.sill - 0.02), pt(wx - R * 0.78, cy + R * 0.98), pt(wx + R * 0.78, cy + R * 0.98), pt(wx + R + 0.1, d.sill - 0.02)];
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#141619'; ctx.lineWidth = 0.1;
      ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.14)'; ctx.lineWidth = 0.012;
      ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y + 0.045) : ctx.moveTo(p.x, p.y + 0.045))); ctx.stroke();
      for (let i = 0; i < 3; i++) for (const t of [0.33, 0.66]) {
        const a = pts[i], b = pts[i + 1];
        rivet(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
      }
    } else if (ar === 'vents' && wx === A.arches.f) {
      // louvred gill behind the front wheel and an extractor on the fender top
      const x0 = wx - gap - 0.08;
      ctx.fillStyle = '#07080a';
      for (let i = 0; i < 4; i++) {
        const x = x0 - i * 0.075;
        ctx.beginPath(); ctx.moveTo(x, d.sill + 0.12); ctx.lineTo(x + 0.035, d.sill + 0.12); ctx.lineTo(x + 0.06, d.belt - 0.1); ctx.lineTo(x + 0.025, d.belt - 0.1); ctx.closePath(); ctx.fill();
      }
      if (!k.open) {
        k.fill(topPatch(k, wx - 0.25, wx + 0.22, 0.05, 0.3, 0.003, 4), '#08090b');
        ctx.strokeStyle = k.lit(k.paint, 0.1); ctx.lineWidth = 0.014;
        for (let i = 0; i < 5; i++) { const x = wx - 0.21 + i * 0.09, y = k.ty(x) + 0.006; const a = P3(k, x, 0.06, y), b = P3(k, x, 0.29, y); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
      }
    }
  }
}

function skirts(k: KitCtx, A: KitAnchors) {
  const sk = k.kit.skirts;
  const sup = bladesOf(k);
  if (!sk && !sup) return;
  const { ctx } = k;
  const { x0, x1, y } = A.sill;
  if (x1 - x0 < 0.3) return;
  const blade = [pt(x0, y + 0.07), pt(x1, y + 0.07), pt(x1 - 0.03, y - 0.06), pt(x0 + 0.06, y - 0.075)];
  const led = ledCol(k);
  const lightLine = (yy: number, col: string) => {
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
    for (const [w, a] of [[0.07, 0.18 * k.pulse], [0.03, 0.4 * k.pulse], [0.012, 1]] as const) {
      ctx.strokeStyle = k.mix(col, '#ffffff', w < 0.02 ? 0.45 : 0, a); ctx.lineWidth = w;
      ctx.beginPath(); ctx.moveTo(x0 + 0.08, yy); ctx.lineTo(x1 - 0.06, yy); ctx.stroke();
    }
    ctx.restore();
  };
  if (!sk) {
    // the supercar look: a slim carbon sill blade with an LED strip along it
    const b2 = [pt(x0 + 0.02, y + 0.05), pt(x1, y + 0.05), pt(x1 - 0.02, y - 0.035), pt(x0 + 0.06, y - 0.04)];
    k.carbon(b2);
    lightLine(y - 0.01, led);
    return;
  }
  if (sk === 'street') {
    k.fill(blade, k.lit(k.paint, -0.14));
    ctx.fillStyle = k.lit(k.paint, 0.35); ctx.fillRect(x0 + 0.02, y + 0.055, x1 - x0 - 0.04, 0.012);
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(x0 + 0.06, y - 0.075, x1 - x0 - 0.1, 0.02);
  } else if (sk === 'carbon') {
    k.carbon(blade);
    // a winglet ahead of the rear wheel
    k.fill([pt(x0 + 0.02, y - 0.06), pt(x0 + 0.24, y - 0.05), pt(x0 + 0.02, y + 0.12)], '#121417');
    ctx.strokeStyle = k.trim; ctx.lineWidth = 0.012; ctx.beginPath(); ctx.moveTo(x0, y + 0.065); ctx.lineTo(x1, y + 0.065); ctx.stroke();
  } else if (sk === 'lit') {
    k.fill(blade, '#121418');
    lightLine(y - 0.005, kitColour('underglow', k.kit.underglow) ?? led);
  }
}

function hood(k: KitCtx, A: KitAnchors) {
  const hd = k.kit.hood;
  if (!hd || k.open) return;
  const { ctx } = k;
  const { x0, x1 } = A.hood;
  const span = x1 - x0;
  if (span < 0.25) return;
  if (hd === 'carbon') {
    k.carbon(topPatch(k, x0, x1, 0.05, 0.95, 0.003, 10));
    ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 0.012; const pp = topPatch(k, x0, x1, 0.05, 0.95, 0.003, 10);
    ctx.beginPath(); pp.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath(); ctx.stroke();
  } else if (hd === 'vented') {
    const c = x0 + span * 0.5, half = Math.min(0.24, span * 0.28);
    for (const [u0, u1] of [[0.14, 0.38], [0.62, 0.86]] as const) {
      k.fill(topPatch(k, c - half, c + half, u0, u1, 0.002, 4), '#060708');
      ctx.strokeStyle = k.lit(k.paint, 0.05); ctx.lineWidth = 0.016;
      for (let i = 0; i < 5; i++) { const x = c - half + 0.04 + i * ((half * 2 - 0.08) / 4), y = k.ty(x) + 0.005; const a = P3(k, x, u0 + 0.02, y), b = P3(k, x, u1 - 0.02, y); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
    }
  } else if (hd === 'louvre') {
    ctx.strokeStyle = 'rgba(4,5,7,0.9)'; ctx.lineWidth = 0.022;
    const n = Math.max(4, Math.min(9, Math.floor(span / 0.11)));
    for (let i = 0; i < n; i++) {
      const x = x0 + span * 0.15 + i * (span * 0.7 / (n - 1)), y = k.ty(x) + 0.004;
      for (const [u0, u1] of [[0.12, 0.42], [0.58, 0.88]] as const) { const a = P3(k, x, u0, y), b = P3(k, x, u1, y); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
    }
  } else if (hd === 'scoop') {
    const xa = x0 + span * 0.2, xm = x0 + span * 0.45, xb = x0 + span * 0.78, hgt = 0.1;
    const base = (x: number, u: number) => P3(k, x, u, k.ty(x));
    const up = (p: P, f = 1) => pt(p.x, p.y + hgt * f);
    const a = base(xa, 0.34), m1 = base(xm, 0.34), b = base(xb, 0.34), e = base(xb, 0.66), m2 = base(xm, 0.66), f = base(xa, 0.66);
    k.fill([a, up(m1), up(b), b], k.lit(k.paint, -0.14));
    k.fill([up(m1), up(b), up(e), up(m2), f, a], k.lit(k.paint, 0.24));
    k.fill([b, up(b), up(e), e], '#05070a');
    ctx.strokeStyle = k.lit(k.paint, 0.55); ctx.lineWidth = 0.014;
    ctx.beginPath(); ctx.moveTo(up(m1).x, up(m1).y); ctx.lineTo(up(b).x, up(b).y); ctx.stroke();
  }
}

function exhaust(k: KitCtx, A: KitAnchors) {
  const ex = k.kit.exhaust;
  if (!ex || k.id === 'tempest' || k.id === 'zephyr') return; // electric: no exhaust
  const { ctx } = k;
  const y = A.tail.y + 0.05;
  const tip = (u: number, r: number, burnt: boolean, square = false) => {
    const b = P3(k, 0.18, u, y), t = P3(k, -0.13, u, y);
    const body = ctx.createLinearGradient(0, b.y + r, 0, b.y - r);
    if (burnt) { body.addColorStop(0, '#f1d48a'); body.addColorStop(0.45, '#b06a8c'); body.addColorStop(1, '#3d4fa8'); }
    else { body.addColorStop(0, '#f6f8fa'); body.addColorStop(0.5, '#8d949b'); body.addColorStop(1, '#d9dee2'); }
    ctx.fillStyle = body;
    ctx.beginPath(); if (square) ctx.rect(t.x, t.y - r, b.x - t.x, r * 2); else ctx.roundRect(t.x, t.y - r, b.x - t.x, r * 2, r * 0.4); ctx.fill();
    ctx.fillStyle = burnt ? '#5a4a8a' : '#aab1b7';
    ctx.beginPath(); if (square) ctx.rect(t.x - 0.018, t.y - r, 0.036, r * 2); else ctx.ellipse(t.x, t.y, r * 0.42, r, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#050506';
    ctx.beginPath(); if (square) ctx.rect(t.x - 0.01, t.y - r * 0.75, 0.02, r * 1.5); else ctx.ellipse(t.x, t.y, r * 0.28, r * 0.74, 0, 0, Math.PI * 2); ctx.fill();
  };
  if (ex === 'twin') { tip(0.32, 0.05, false); tip(0.16, 0.05, false); }
  else if (ex === 'quad') { for (const u of [0.44, 0.33, 0.2, 0.09]) tip(u, 0.042, false); }
  else if (ex === 'center') tip(0.5, 0.07, false, true);
  else if (ex === 'burnt') { tip(0.36, 0.065, true); tip(0.14, 0.065, true); }
}

/** Decals on the top planes (the offset stripe). */
function topDecal(k: KitCtx) {
  if (k.kit.decal !== 'offset') return;
  const { ctx, g } = k;
  const D = g.D;
  ctx.fillStyle = k.ink;
  for (const { a, b } of g.top) for (const [f0, f1] of [[0.18, 0.38], [0.41, 0.44]] as const) {
    ctx.beginPath();
    ctx.moveTo(a.x + D.x * f0, a.y + D.y * f0); ctx.lineTo(b.x + D.x * f0, b.y + D.y * f0);
    ctx.lineTo(b.x + D.x * f1, b.y + D.y * f1); ctx.lineTo(a.x + D.x * f1, a.y + D.y * f1);
    ctx.closePath(); ctx.fill();
  }
}

/** The supercar light blade across the lower front fascia. */
function frontBlade(k: KitCtx, A: KitAnchors) {
  if (!bladesOf(k)) return;
  const { ctx } = k;
  const led = ledCol(k);
  const y = A.nose.y + 0.09;
  const a = k.fp(0.04, y), b = k.fp(0.96, y);
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
  for (const [w, al] of [[0.08, 0.16 * k.pulse], [0.03, 0.45 * k.pulse], [0.012, 1]] as const) {
    ctx.strokeStyle = k.mix(led, '#ffffff', w < 0.02 ? 0.5 : 0, al); ctx.lineWidth = w;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  ctx.restore();
}

/** Everything that stands on the body in front of the near wheels. */
export function kitTop(k: KitCtx, A: KitAnchors) {
  hood(k, A);
  topDecal(k);
  arches(k, A);
  skirts(k, A);
  front(k, A);
  exhaust(k, A);
  spoiler(k, A);
  frontBlade(k, A);
  drawBadge(k, A); // 1.18 the Mastery badge
}

/** A soft breathing halo over the LED blades (drawn live over a cached car in the garage and showroom). */
export function kitGlow(k: KitCtx, A: KitAnchors, amount: number) {
  if (!bladesOf(k) || amount <= 0) return;
  const { ctx } = k;
  const led = ledCol(k);
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
  const line = (a: P, b: P) => {
    for (const [w, al] of [[0.18, 0.08], [0.09, 0.16]] as const) {
      ctx.strokeStyle = k.mix(led, led, 0, al * amount); ctx.lineWidth = w;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
  };
  if (!k.kit.skirts || k.kit.skirts === 'lit') line(pt(A.sill.x0 + 0.08, A.sill.y - 0.01), pt(A.sill.x1 - 0.06, A.sill.y - 0.01));
  line(k.fp(0.04, A.nose.y + 0.09), k.fp(0.96, A.nose.y + 0.09));
  ctx.restore();
}
