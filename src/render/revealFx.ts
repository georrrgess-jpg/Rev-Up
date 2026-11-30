import { carAnchors, carBodyPath, carLengthM } from './car';

// Signature reveal moments for the Circuit supercars, drawn over the cached car in the reveal overlay.
//   Tempest E4: the light blade powers on from the centre of the nose with an electric arc along the sill.
//   Meridian LT: one long light sweep travels the full length of the body under a moving ceiling strip.
//   Ardent Spyder: the driver's visor catches the light and the rear wheel spins up in a cloud of tyre smoke.
//   1.17 Car Mastery: Wisp S (green halos flick on round its round lamps, a glint runs over the bubble canopy), Monsoon
//   GT-T (the amber lamps light and the fat exhaust coughs one blue-orange blow-off pop), Scamp R (the roof bar and the
//   bonnet spots switch on one by one), Vandal SS (the fat rear tyre lights up a burnout: a gold glint along the stripe,
//   then smoke rolling off the haunch), Stiletto LT (a violet needle of light runs nose to tail and climbs the fin).
//   1.23 Supercar Six: Spectre 88 (the pop-up lamps flip up and light, a turbo pop on the turn), Raijin RZ (red lightning
//   crackles down the bolt on the doors, a blue hybrid glow at both wheels), Corsair SV12 (the Y lamps ignite, a green
//   pulse runs the sill), Zephyr E-One (the light bar grows out from the middle, cyan rings spin up), Nocturne GT (a gold
//   line traces the shoulder nose to tail, the four exits glow), Vortex RS (wind lines stream over the body and the wing).
//   1.29 Apex: Zenith LS-1 (the halo ring lights round the tail cone and a cobalt line runs the arrow to the needle),
//   Obsidian F-7 (the chevrons blink on, then the afterburner lights in rings), Aurora H2 (the light ribbon flows nose to
//   tail from mint to violet, a soft breath of vapour at the tail), Tachyon AX-1 (the light bar runs through the lattice,
//   the flaps flick up and the wing tips glow), Helion Sixteen (the porthole lamps warm up and the four side pipes glow).
// Reduced motion: no flicker, arcs, smoke or travel — each car gets a single soft, static version of its moment.

export type RevealPhase = 'cover' | 'pull' | 'spot' | 'lights' | 'turn' | 'done';

export const REVEAL_SIGNATURE_CARS: readonly string[] = ['tempest', 'meridian', 'ardent', 'wisp', 'monsoon', 'scamp', 'vandal', 'stiletto',
  'spectre', 'raijin', 'corsair', 'zephyr', 'nocturne', 'vortex', 'zenith', 'obsidian', 'aurora', 'tachyon', 'helion'];

/** Deterministic noise so the arc flickers without allocating. */
const n01 = (a: number) => { const x = Math.sin(a * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

/**
 * Draw the car's signature moment. (x, y, w) are the car's drawCar coordinates on this canvas (any transform the
 * caller applies to the car applies here too). `t` is seconds into the phase. Returns true while it wants frames.
 */
export function drawRevealSignature(ctx: CanvasRenderingContext2D, id: string, x: number, y: number, w: number, phase: RevealPhase, t: number, reduced: boolean): boolean {
  if (!REVEAL_SIGNATURE_CARS.includes(id) || phase === 'cover' || phase === 'pull') return false;
  const a = carAnchors(id, x, y, w);
  const u = a.k; // px per metre
  ctx.save();
  if (id === 'tempest') tempest(ctx, a, u, phase, t, reduced);
  else if (id === 'meridian') meridian(ctx, id, x, y, w, a, u, phase, t, reduced);
  else if (id === 'ardent') ardent(ctx, a, u, phase, t, reduced);
  else if (id === 'wisp') wisp(ctx, a, u, phase, t, reduced);
  else if (id === 'monsoon') monsoon(ctx, a, u, phase, t, reduced);
  else if (id === 'scamp') scamp(ctx, a, u, phase, t, reduced);
  else if (id === 'vandal') vandal(ctx, a, u, phase, t, reduced);
  else if (id === 'stiletto') stiletto(ctx, a, u, phase, t, reduced);
  else if (APEX_REVEAL.includes(id)) apex(ctx, id, a, u, phase, t, reduced);
  else six(ctx, id, a, u, phase, t, reduced);
  ctx.restore();
  return phase === 'lights' || phase === 'turn';
}

type A = ReturnType<typeof carAnchors>;

function glowLine(ctx: CanvasRenderingContext2D, pts: { x: number; y: number }[], col: string, width: number, alpha: number) {
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const [k, al] of [[5, 0.12], [2.4, 0.3], [1, 1]] as const) {
    ctx.strokeStyle = col; ctx.globalAlpha = al * alpha; ctx.lineWidth = width * k;
    ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.stroke();
  }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}

function tempest(ctx: CanvasRenderingContext2D, a: A, u: number, phase: RevealPhase, t: number, reduced: boolean) {
  const cyan = '#5ef2ff';
  // the light blade across the nose: from the near lamp to the far lamp, growing out from the middle
  const grow = phase === 'spot' ? 0 : phase === 'lights' ? (reduced ? 1 : Math.min(1, t / 0.35)) : 1;
  const flick = phase === 'lights' && !reduced && t < 0.35 ? 0.6 + 0.4 * n01(Math.floor(t * 40)) : 1;
  if (grow > 0) {
    const mx = (a.lamp.x + a.lampFar.x) / 2, my = (a.lamp.y + a.lampFar.y) / 2;
    const hx = ((a.lampFar.x - a.lamp.x) / 2) * grow * 1.15, hy = ((a.lampFar.y - a.lamp.y) / 2) * grow * 1.15;
    glowLine(ctx, [{ x: mx - hx, y: my - hy }, { x: mx + hx, y: my + hy }], cyan, Math.max(1.5, u * 0.02), (phase === 'done' ? 0.55 : 0.9) * flick);
    const bl = ctx.createRadialGradient(mx, my, 0, mx, my, u * 0.9);
    bl.addColorStop(0, `rgba(94,242,255,${0.35 * grow * flick})`); bl.addColorStop(1, 'rgba(94,242,255,0)');
    ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = bl; ctx.beginPath(); ctx.arc(mx, my, u * 0.9, 0, Math.PI * 2); ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  }
  // the electric arc: a jagged bolt from the rear wheel to the front along the sill, then each wheel ring flashes
  if (phase === 'lights' && !reduced && t < 0.75) {
    const fade = 1 - t / 0.75;
    const seed = Math.floor(t * 30);
    const pts = [];
    const n = 14;
    for (let i = 0; i <= n; i++) {
      const f = i / n;
      const jit = i === 0 || i === n ? 0 : (n01(seed * 31 + i) - 0.5) * u * 0.22;
      pts.push({ x: a.rear.x + (a.front.x - a.rear.x) * f, y: a.sillY - u * 0.05 + jit });
    }
    glowLine(ctx, pts, '#d9fbff', Math.max(1, u * 0.008), fade);
    glowLine(ctx, pts, cyan, Math.max(1, u * 0.015), fade * 0.6);
    for (const wh of [a.rear, a.front]) {
      ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = cyan; ctx.globalAlpha = fade; ctx.lineWidth = Math.max(1.5, u * 0.03);
      ctx.beginPath(); ctx.arc(wh.x, wh.y, wh.r * 0.7, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    }
  }
}

function meridian(ctx: CanvasRenderingContext2D, id: string, x: number, y: number, w: number, a: A, u: number, phase: RevealPhase, t: number, reduced: boolean) {
  // progress of the long sweep over the lights and turn phases together (≈2.5 s), tail → nose
  const p = reduced ? 0.55 : phase === 'spot' ? 0 : phase === 'lights' ? Math.min(1, t / 0.9) * 0.35 : phase === 'turn' ? 0.35 + 0.65 * Math.min(1, t / 1.6) : 1.2;
  if (p <= 0 || p > 1.1) return;
  const sx = x + (w + u * 0.8) * p - u * 0.4;
  // the ceiling strip that carries the light
  const sy = a.roofY - u * 0.9;
  const strip = ctx.createLinearGradient(sx - u * 1.2, 0, sx + u * 1.2, 0);
  strip.addColorStop(0, 'rgba(220,235,255,0)'); strip.addColorStop(0.5, 'rgba(235,245,255,0.9)'); strip.addColorStop(1, 'rgba(220,235,255,0)');
  ctx.fillStyle = strip; ctx.fillRect(sx - u * 1.2, sy, u * 2.4, Math.max(2, u * 0.03));
  // the band of light running along the paint
  ctx.save();
  carBodyPath(ctx, id, x, y, w);
  ctx.clip();
  const band = ctx.createLinearGradient(sx - u * 0.7, y - u, sx + u * 0.7, y);
  band.addColorStop(0, 'rgba(255,255,255,0)'); band.addColorStop(0.4, 'rgba(225,238,255,0.25)'); band.addColorStop(0.5, `rgba(240,248,255,${reduced ? 0.35 : 0.85})`);
  band.addColorStop(0.56, 'rgba(225,238,255,0.15)'); band.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = band; ctx.fillRect(sx - u * 2, y - u * 2, u * 4, u * 2.2);
  ctx.restore();
}

function ardent(ctx: CanvasRenderingContext2D, a: A, u: number, phase: RevealPhase, t: number, reduced: boolean) {
  // the visor glint: the helmet sits above the cockpit (see car.ts ardentCockpit)
  const hx = a.rear.x + u * (1.82 - 0.82) + a.depth.x * 0.3 + u * 0.07, hy = a.rear.y - u * (1.11 - 0.33) + a.depth.y * 0.3;
  const glint = phase === 'spot' ? 0 : phase === 'lights' ? Math.max(0, 1 - Math.abs(t - 0.25) / 0.25) : reduced ? 0 : 0;
  if (glint > 0 || (reduced && phase === 'lights')) {
    const k = reduced ? 0.6 : glint;
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = `rgba(255,255,255,${0.9 * k})`; ctx.lineWidth = Math.max(1, u * 0.012); ctx.lineCap = 'round';
    for (const [dx, dy] of [[1, 0], [0, 1], [0.7, 0.7], [-0.7, 0.7]]) {
      const L = u * 0.16 * (dx && dy ? 0.5 : 1);
      ctx.beginPath(); ctx.moveTo(hx - dx * L, hy - dy * L); ctx.lineTo(hx + dx * L, hy + dy * L); ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
  }
  if (reduced || (phase !== 'lights' && phase !== 'turn')) return;
  // the rear wheel spins up: a blurred spinning disc with streaks, and smoke rolling back off the tyre
  const spin = phase === 'lights' ? Math.min(1, t / 0.3) : Math.max(0, 1 - t / 0.8);
  if (spin <= 0) return;
  const r = a.rear;
  ctx.save();
  ctx.globalAlpha = 0.55 * spin; ctx.fillStyle = '#5d5040';
  ctx.beginPath(); ctx.arc(r.x, r.y, r.r * 0.78, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,240,220,0.7)'; ctx.lineWidth = Math.max(1, r.r * 0.05);
  for (const q of [0.4, 0.62]) { const s = t * 40 * q; ctx.beginPath(); ctx.arc(r.x, r.y, r.r * q, s, s + 2.4); ctx.stroke(); }
  ctx.restore();
  const T = phase === 'lights' ? t : 0.9 + t;
  for (let i = 0; i < 14; i++) {
    const born = i * 0.08;
    const age = T - born;
    if (age < 0 || age > 1.1) continue;
    const life = age / 1.1;
    const px = r.x - r.r * 0.6 - age * u * (1.2 + n01(i) * 0.8);
    const py = r.y + r.r * 0.75 - age * u * (0.35 + n01(i + 9) * 0.3);
    const rad = r.r * (0.35 + life * 1.4);
    const g = ctx.createRadialGradient(px, py, 0, px, py, rad);
    g.addColorStop(0, `rgba(215,212,205,${0.38 * (1 - life) * Math.min(1, spin + 0.3)})`); g.addColorStop(1, 'rgba(215,212,205,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(px, py, rad, 0, Math.PI * 2); ctx.fill();
  }
}

// ---------------------------------------------------------------- 1.17 Car Mastery signatures

/** 0..1 how far into its moment the car is: ramps over the lights phase, holds after (reduced motion: a fixed, soft 0.6). */
const ramp = (phase: RevealPhase, t: number, reduced: boolean, len = 0.4) => (reduced ? 0.6 : phase === 'spot' ? 0 : phase === 'lights' ? Math.min(1, t / len) : 1);

function halo(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rgb: string, al: number) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${rgb},${al})`); g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
}

/** Smoke puffs rolling back from (x, y): `T` seconds into the burn, `n` puffs, strength 0..1. */
function smoke(ctx: CanvasRenderingContext2D, x: number, y: number, rr: number, u: number, T: number, n: number, k: number, rgb = '215,212,205') {
  for (let i = 0; i < n; i++) {
    const age = T - i * 0.08;
    if (age < 0 || age > 1.1) continue;
    const life = age / 1.1;
    const px = x - age * u * (1.1 + n01(i) * 0.8), py = y - age * u * (0.3 + n01(i + 9) * 0.3), rad = rr * (0.35 + life * 1.5);
    const g = ctx.createRadialGradient(px, py, 0, px, py, rad);
    g.addColorStop(0, `rgba(${rgb},${0.4 * (1 - life) * k})`); g.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(px, py, rad, 0, Math.PI * 2); ctx.fill();
  }
}

function wisp(ctx: CanvasRenderingContext2D, a: A, u: number, phase: RevealPhase, t: number, reduced: boolean) {
  const k = ramp(phase, t, reduced, 0.3);
  if (k <= 0) return;
  const flick = phase === 'lights' && !reduced && t < 0.3 ? 0.5 + 0.5 * n01(Math.floor(t * 30)) : 1;
  for (const p of [a.lamp, a.lampFar]) {
    ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = `rgba(160,255,200,${0.9 * k * flick})`; ctx.lineWidth = Math.max(1.2, u * 0.018);
    ctx.beginPath(); ctx.arc(p.x, p.y, u * 0.09, 0, Math.PI * 2); ctx.stroke(); ctx.globalCompositeOperation = 'source-over';
    halo(ctx, p.x, p.y, u * 0.4, '160,255,200', 0.35 * k * flick);
  }
  // the glint over the bubble canopy (mid-car, at the roof)
  const g = phase === 'turn' && !reduced ? Math.min(1, t / 0.9) : reduced ? 0.5 : -1;
  if (g >= 0) {
    const cx = a.rear.x + (a.front.x - a.rear.x) * (0.25 + 0.5 * g) + a.depth.x * 0.4, cy = a.roofY + u * 0.06 + a.depth.y * 0.4;
    halo(ctx, cx, cy, u * 0.25, '255,255,255', 0.6 * (reduced ? 0.6 : Math.sin(g * Math.PI)));
  }
}

function monsoon(ctx: CanvasRenderingContext2D, a: A, u: number, phase: RevealPhase, t: number, reduced: boolean) {
  const k = ramp(phase, t, reduced, 0.25);
  if (k <= 0) return;
  for (const p of [a.lamp, a.lampFar]) halo(ctx, p.x, p.y, u * 0.45, '255,190,80', 0.45 * k);
  // one blow-off pop at the fat exhaust under the tail, early in the turn
  const ex = { x: a.tail.x - u * 0.05, y: a.rear.y + a.rear.r * 0.45 };
  const pop = reduced ? 0.35 : phase === 'turn' ? Math.max(0, 1 - Math.abs(t - 0.18) / 0.18) : 0;
  if (pop > 0) {
    halo(ctx, ex.x - u * 0.15, ex.y, u * 0.35 * (0.6 + pop), '255,150,60', 0.8 * pop);
    halo(ctx, ex.x - u * 0.08, ex.y, u * 0.16, '120,170,255', 0.7 * pop);
  }
}

function scamp(ctx: CanvasRenderingContext2D, a: A, u: number, phase: RevealPhase, t: number, reduced: boolean) {
  if (phase === 'spot') return;
  // the roof bar's four lamps (at the windscreen top) then the two bonnet spots, switched on one at a time
  const T = reduced ? 9 : phase === 'lights' ? t : 9;
  const roofX = a.rear.x + (a.front.x - a.rear.x) * 0.48, roofY = a.roofY - u * 0.06;
  for (let i = 0; i < 4; i++) {
    const on = Math.max(0, Math.min(1, (T - i * 0.09) / 0.06)) * (reduced ? 0.6 : 1);
    if (on > 0) halo(ctx, roofX + a.depth.x * (0.2 + i * 0.2), roofY + a.depth.y * (0.2 + i * 0.2), u * 0.22, '255,246,214', 0.75 * on);
  }
  for (let i = 0; i < 2; i++) {
    const on = Math.max(0, Math.min(1, (T - 0.4 - i * 0.12) / 0.06)) * (reduced ? 0.6 : 1);
    if (on > 0) halo(ctx, a.nose.x - u * 0.38 + a.depth.x * (0.22 + i * 0.56), a.nose.y - u * 0.42 + a.depth.y * (0.22 + i * 0.56), u * 0.3, '255,246,214', 0.8 * on);
  }
}

function vandal(ctx: CanvasRenderingContext2D, a: A, u: number, phase: RevealPhase, t: number, reduced: boolean) {
  if (phase === 'spot') return;
  // a gold glint running along the shoulder stripe
  const gx = reduced ? 0.5 : phase === 'lights' ? Math.min(1, t / 0.6) : -1;
  if (gx >= 0) halo(ctx, a.rear.x + (a.nose.x - a.rear.x) * (0.15 + 0.8 * gx), a.sillY - u * 0.55, u * 0.3, '255,214,120', 0.7 * (reduced ? 0.6 : Math.sin(gx * Math.PI)));
  if (reduced || phase !== 'turn') return;
  // the burnout: the fat rear tyre lights up and smoke rolls back off the haunch
  const r = a.rear, spin = Math.max(0, 1 - t / 1.2);
  ctx.save(); ctx.globalAlpha = 0.5 * spin; ctx.strokeStyle = 'rgba(255,240,220,0.8)'; ctx.lineWidth = Math.max(1, r.r * 0.06);
  for (const q of [0.45, 0.68]) { const s0 = t * 44 * q; ctx.beginPath(); ctx.arc(r.x, r.y, r.r * q, s0, s0 + 2.4); ctx.stroke(); }
  ctx.restore();
  smoke(ctx, r.x - r.r * 0.6, r.y + r.r * 0.7, r.r, u, t, 16, Math.min(1, spin + 0.3));
}

function stiletto(ctx: CanvasRenderingContext2D, a: A, u: number, phase: RevealPhase, t: number, reduced: boolean) {
  // a violet needle of light from the nose to the tail along the waist line, then up the fin
  const p = reduced ? 1 : phase === 'spot' ? 0 : phase === 'lights' ? Math.min(1, t / 0.8) : 1;
  if (p <= 0) return;
  const y0 = a.sillY - u * 0.36;
  const head = a.nose.x - (a.nose.x - a.tail.x) * p;
  glowLine(ctx, [{ x: a.nose.x, y: a.nose.y + u * 0.05 }, { x: head, y: y0 }], '#9a6bff', Math.max(1.5, u * 0.022), reduced ? 0.6 : phase === 'done' ? 0.5 : 1);
  if (p >= 1) {
    const f = reduced ? 1 : phase === 'turn' ? Math.min(1, t / 0.4) : phase === 'done' ? 1 : 0;
    if (f > 0) {
      const fx0 = a.tail.x + u * 0.2 + a.depth.x * 0.5, fy0 = a.roofY + u * 0.35 + a.depth.y * 0.5;
      glowLine(ctx, [{ x: fx0, y: fy0 }, { x: fx0 + u * 0.4 * f, y: fy0 + u * 0.06 * f }], '#b896ff', Math.max(1.5, u * 0.022), reduced ? 0.6 : 1);
    }
  }
}

/** 1.23 Supercar Six: each new car's moment, placed in car metres (x from the tail, y up). */
function six(ctx: CanvasRenderingContext2D, id: string, a: A, u: number, phase: RevealPhase, t: number, reduced: boolean) {
  if (phase === 'spot') return;
  const ox = a.nose.x - carLengthM(id) * u, gy = a.rear.y + a.rear.r;
  const M = (x: number, y: number, d = 0) => ({ x: ox + x * u + a.depth.x * d, y: gy - y * u + a.depth.y * d });
  const p = reduced ? 1 : phase === 'lights' ? Math.min(1, t / 0.7) : 1;
  const turn = !reduced && phase === 'turn' ? t : -1;
  const al = reduced ? 0.6 : 1;
  if (id === 'spectre') {
    // the pop-ups flip up and light (one after the other), then a turbo pop at the tail on the turn
    for (const [d, dl] of [[0.21, 0], [0.79, 0.12]] as const) {
      const on = Math.max(0, Math.min(1, (p * 0.7 - dl) / 0.2));
      if (on > 0) halo(ctx, M(4.06, 0.7, d).x, M(4.06, 0.7, d).y, u * 0.3, '255,246,214', 0.85 * on * al);
    }
    if (turn >= 0 && turn < 0.5) { const e = M(-0.05, 0.3, 0.3), k = 1 - turn / 0.5; halo(ctx, e.x, e.y, u * 0.4 * (0.6 + k), '255,150,60', 0.8 * k); halo(ctx, e.x, e.y, u * 0.18, '120,160,255', 0.7 * k); }
  } else if (id === 'raijin') {
    // red lightning crackles back along the bolt on the doors; the hybrid glows blue at both wheels
    const pts: { x: number; y: number }[] = [];
    const bolt: [number, number][] = [[3.24, 0.5], [2.84, 0.48], [2.7, 0.56], [2.3, 0.52], [2.16, 0.6], [1.86, 0.57]];
    const n = Math.max(1, Math.round(p * (bolt.length - 1)));
    for (let i = 0; i <= n; i++) { const j = reduced ? 0 : (n01(i + Math.floor(t * 30)) - 0.5) * 0.04; pts.push(M(bolt[i][0], bolt[i][1] + j)); }
    glowLine(ctx, pts, '#ff3a44', Math.max(1.2, u * 0.02), al * (phase === 'done' ? 0.5 : 1));
    if (turn >= 0 || reduced) for (const w of [a.rear, a.front]) halo(ctx, w.x, w.y, w.r * 1.3, '90,150,255', 0.45 * al * (reduced ? 1 : Math.min(1, turn / 0.3)));
  } else if (id === 'corsair') {
    // the Y lamps ignite at the nose, then a green pulse runs the sill from the tail to the nose
    const c = M(4.56, 0.465), s = u * 0.13;
    glowLine(ctx, [{ x: c.x - s * 0.7, y: c.y - s * 0.5 }, c, { x: c.x - s * 0.7, y: c.y + s * 0.5 }], '#f2fbff', Math.max(1.2, u * 0.016), p * al);
    glowLine(ctx, [c, { x: c.x + s * 0.5, y: c.y }], '#f2fbff', Math.max(1.2, u * 0.016), p * al);
    const g = reduced ? 0.6 : turn >= 0 ? Math.min(1, turn / 0.8) : -1;
    if (g >= 0) { const h = M(0.3 + 4.2 * g, 0.33); halo(ctx, h.x, h.y, u * 0.35, '160,240,60', 0.7 * al); }
  } else if (id === 'zephyr') {
    // the light bar grows out from the centre of the nose, then cyan rings spin up in both wheels
    const mx = (a.lamp.x + a.lampFar.x) / 2, my = (a.lamp.y + a.lampFar.y) / 2;
    const hx = ((a.lampFar.x - a.lamp.x) / 2) * p * 1.2, hy = ((a.lampFar.y - a.lamp.y) / 2) * p * 1.2;
    glowLine(ctx, [{ x: mx - hx, y: my - hy }, { x: mx + hx, y: my + hy }], '#7ff0ff', Math.max(1.5, u * 0.025), al);
    halo(ctx, mx, my, u * 0.5 * p, '110,240,255', 0.5 * al);
    if (turn >= 0 || reduced) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = '#5ef2ff'; ctx.globalAlpha = 0.7 * al; ctx.lineWidth = Math.max(1, u * 0.015);
      for (const w of [a.rear, a.front]) { const s0 = reduced ? 0 : turn * 9; ctx.beginPath(); ctx.arc(w.x, w.y, w.r * 0.7, s0, s0 + 4.2); ctx.stroke(); }
      ctx.restore();
    }
  } else if (id === 'nocturne') {
    // a gold line traces the shoulder from the nose back to the tail; on the turn the four exits glow
    const head = 5.0 - 4.95 * p;
    glowLine(ctx, [M(5.0, 0.8), M(head, 0.8 + (5.0 - head) * 0.015)], '#ffd98a', Math.max(1.2, u * 0.016), al * (phase === 'done' ? 0.5 : 1));
    if (turn >= 0 || reduced) for (const d of [0.08, 0.22, 0.78, 0.92]) { const e = M(-0.07, 0.27, d); halo(ctx, e.x, e.y, u * 0.12, '255,200,110', 0.7 * al); }
  } else {
    // wind lines stream back over the canopy and the wing, the rain light blinks
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
      const f = reduced ? 0.5 : ((t * 1.4 + i * 0.17) % 1), y0 = 0.86 + i * 0.06, x = 5.2 - f * 6;
      ctx.strokeStyle = `rgba(230,240,255,${(reduced ? 0.25 : 0.45 * Math.sin(f * Math.PI)) * al})`; ctx.lineWidth = Math.max(1, u * 0.012);
      const q0 = M(x, y0 + (x < 0.6 ? 0.45 : 0), 0.5), q1 = M(x - 0.8, y0 + (x < 1.4 ? 0.5 : 0), 0.5);
      ctx.beginPath(); ctx.moveTo(q0.x, q0.y); ctx.lineTo(q1.x, q1.y); ctx.stroke();
    }
    ctx.restore();
    const blink = reduced || Math.floor(t * 4) % 2 === 0;
    if (blink) { const r = M(-0.03, 0.42, 0.5); halo(ctx, r.x, r.y, u * 0.18, '255,50,30', 0.8 * al); }
  }
  ctx.globalCompositeOperation = 'source-over';
}

// ---------------------------------------------------------------- 1.29 Apex
const APEX_REVEAL: readonly string[] = ['zenith', 'obsidian', 'aurora', 'tachyon', 'helion'];
function apex(ctx: CanvasRenderingContext2D, id: string, a: A, u: number, phase: RevealPhase, t: number, reduced: boolean) {
  if (phase === 'spot') return;
  const ox = a.nose.x - carLengthM(id) * u, gy = a.rear.y + a.rear.r;
  const M = (x: number, y: number, d = 0) => ({ x: ox + x * u + a.depth.x * d, y: gy - y * u + a.depth.y * d });
  const p = reduced ? 1 : phase === 'lights' ? Math.min(1, t / 0.7) : 1;
  const turn = !reduced && phase === 'turn' ? t : -1;
  const al = reduced ? 0.6 : 1;
  const w = Math.max(1.2, u * 0.016);
  if (id === 'zenith') {
    // the halo ring lights round the tail cone, then a cobalt line runs the arrow from the tail to the needle
    const c = M(0.06, 0.36);
    halo(ctx, c.x, c.y, u * 0.3 * p, '255,60,70', 0.8 * al);
    const head = 0.3 + 5.0 * (turn >= 0 ? Math.min(1, turn / 0.8) : reduced ? 1 : 0);
    if (head > 0.35) glowLine(ctx, [M(0.3, 0.48), M(Math.min(head, 5.28), 0.48 - Math.max(0, head - 2.6) * 0.03)], '#7f9bff', w, al * (phase === 'done' ? 0.5 : 1));
  } else if (id === 'obsidian') {
    // the chevrons blink on twice, then the afterburner lights ring by ring at the tail
    const on = reduced || phase !== 'lights' || Math.floor(t * 8) % 3 !== 1;
    if (on) glowLine(ctx, [M(4.18, 0.57), M(4.36, 0.51), M(4.5, 0.455)], '#ffe9e2', w, p * al);
    const e = M(0.02, 0.48), k = reduced ? 1 : turn >= 0 ? Math.min(1, turn / 0.5) : phase === 'done' ? 1 : 0;
    if (k > 0) { halo(ctx, e.x, e.y, u * 0.45 * k, '255,90,50', 0.75 * al); halo(ctx, e.x, e.y, u * 0.2 * k, '170,90,255', 0.7 * al); halo(ctx, e.x, e.y, u * 0.08, '255,244,224', 0.9 * al * k); }
  } else if (id === 'aurora') {
    // the light ribbon flows from the nose back to the tail, mint turning violet; a breath of vapour at the tail
    const rib: [number, number][] = [[4.95, 0.52], [4.5, 0.66], [3.4, 0.82], [2.4, 0.88], [1.2, 0.86], [0.4, 0.76], [0.04, 0.68]];
    const n = Math.max(1, Math.round(p * (rib.length - 1)));
    glowLine(ctx, rib.slice(0, n + 1).map(([x, y]) => M(x, y)), n < 4 ? '#6affd2' : '#a88bff', w, al * (phase === 'done' ? 0.55 : 1));
    if (turn >= 0 || reduced) { const v = M(-0.1, 0.28), k = reduced ? 0.5 : Math.sin(Math.min(1, turn / 1.2) * Math.PI); halo(ctx, v.x, v.y, u * 0.4, '220,250,255', 0.4 * k * al); }
  } else if (id === 'tachyon') {
    // the light bar runs back through the lattice, then the wing tips and the front flap glow on the turn
    const x0 = 3.2, x1 = 1.5, hx = x0 + (x1 - x0) * p;
    glowLine(ctx, [M(x0, 0.41), M(hx, 0.42)], '#ffe56a', w * 1.2, al);
    if (turn >= 0 || reduced) {
      const k = reduced ? 0.6 : Math.min(1, turn / 0.4);
      for (const d of [0.22, 0.78]) { const q = M(-0.18, 1.3, d); halo(ctx, q.x, q.y, u * 0.12, '255,220,60', 0.8 * k * al); }
      const f = M(3.66, 0.8); halo(ctx, f.x, f.y, u * 0.2, '255,230,120', 0.5 * k * al);
    }
  } else {
    // the porthole lamps warm up from amber to white, then the four side pipes glow in turn
    halo(ctx, a.lamp.x, a.lamp.y, u * 0.35 * p, p < 1 ? '255,200,120' : '255,246,224', 0.85 * al);
    const g = reduced ? 1 : turn >= 0 ? Math.min(1, turn / 0.9) : phase === 'done' ? 1 : 0;
    for (let i = 0; i < 4; i++) {
      const on = Math.max(0, Math.min(1, g * 4 - i));
      if (on > 0) { const q = M(3.24 + i * 0.12, 0.76); halo(ctx, q.x, q.y, u * 0.1, '255,170,90', 0.8 * on * al); }
    }
  }
  ctx.globalCompositeOperation = 'source-over';
}
