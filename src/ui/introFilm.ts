// The title intro's film: an edited, multi-shot sequence drawn in 2D canvas from the shared car art.
// Lazy-loaded with src/ui/intro.ts (which owns the DOM, the clock, the wordmark, the camera layer and the input).
//
// Shot list (first launch, seconds):
//   0.00 Cold open    black and rain; an extreme close-up of the nose: the light blade flickers on with bloom and an
//                     anamorphic flare, the shoulder line, the wheel ring and the sill light up; the camera creeps in
//   2.00 Wheel        hard cut: a low tracking shot on the front wheel at speed (rotational blur, road streaking,
//                     spray off the tyre, lamp streaks, road buzz, wind-blown rain)
//   2.45 The pass     a low wide shot on a wet night street: the car blasts past the camera (motion-smeared body,
//                     light trails, mirrored reflections, spray, parallax lamps, a shake as it passes); a foreground
//                     pillar wipes the frame
//   3.55 The stop     the car brakes into frame (brake glow, nose dive and rebound, spray and mist), the camera
//                     settles low; a light sweep runs over the body; the headlights flash twice
//   5.55 Title slam   REV UP drops onto the frame (intro.ts) and lands at 5.75 with a shake, a shockwave ring, a light
//                     burst and sparks while the letterbox bars part; tagline 6.1, Play 6.5, at rest from 7.3
// At rest: the static street, the car, a breathing glow on its light signature and an occasional sweep at ~30 fps.
// Return launches: the player's own car rolls in and settles (~1 s). Reduced motion: one composed still.
//
// Performance: the camera (push-ins, zoom, shake) is a CSS transform on the stage, the static street is its own
// canvas layer and the rain is two CSS-animated layers, so the compositor does all the scaling and scrolling. The film
// canvas only ever draws pre-rendered pieces at 1:1 (car sprites built at the exact size they are shown, a
// rotationally blurred wheel, a motion-smeared body, reflections flipped and faded in advance, the street's layers,
// flare and glow sprites, gradients as stretched strips): a frame is a handful of unscaled blits plus small glows.
// Particles are analytic (pure functions of time), which also lets ?introT hold any frame exactly.
import { carAnchors, carBodyPath, carLengthM, drawHeroCar, releaseHeroCache, type CarDrawOpts } from '../render/car';

type Cv = HTMLCanvasElement;
type C2 = CanvasRenderingContext2D;

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const span = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
const ease = (t: number) => { t = clamp(t); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
const easeOut = (t: number) => 1 - Math.pow(1 - clamp(t), 3);
const easeIn = (t: number) => clamp(t) ** 3;
const fr = (x: number) => x - Math.floor(x);
/** Deterministic noise in 0..1 (particles and layouts are pure functions of their index and time). */
const rnd = (i: number, k = 0) => fr(Math.sin(i * 127.1 + k * 311.7 + 0.5) * 43758.5453);
const mk = (w: number, h: number): Cv => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };
const g2 = (c: Cv) => c.getContext('2d')!;
const R = Math.round;

/** The first launch's beats, in seconds. */
export const SEQ = { cut1: 2.0, cut2: 2.45, cut3: 3.55, flash: 5.15, slam: 5.55, impact: 5.75, tag: 6.1, cta: 6.5, end: 7.3 } as const;
/** Return launch: the player's car rolls in, the wordmark lands, then the Garage. */
export const QUICK = { mark: 0.25, end: 1.0 } as const;

export interface FilmCar { id: string; paint: string; trim?: string; style?: CarDrawOpts['style'] }
export type FilmMode = 'first' | 'quick' | 'still';
/** The camera, applied by intro.ts as a CSS transform on the stage: zoom z about (ox, oy), then a shake (sx, sy); px. */
export interface Camera { z: number; ox: number; oy: number; sx: number; sy: number }

/** A car rendered once: its rear wheel's ground point sits at (ox, oy) and it is `w` px long. */
interface Sprite { cv: Cv; ox: number; oy: number; w: number; refl?: Cv }
/** A gradient as a 1-px strip, stretched at draw time instead of building a gradient per frame. */
const strip = (stops: [number, string][], vertical = true, n = 128): Cv => {
  const c = mk(vertical ? 1 : n, vertical ? n : 1), x = g2(c);
  const g = vertical ? x.createLinearGradient(0, 0, 0, n) : x.createLinearGradient(0, 0, n, 0);
  for (const [o, col] of stops) g.addColorStop(o, col);
  x.fillStyle = g; x.fillRect(0, 0, c.width, c.height);
  return c;
};
/** A soft round light: white core into `rgb`. */
const glow = (rgb: string, core = '255,255,255', n = 96): Cv => {
  const c = mk(n, n), x = g2(c), g = x.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
  g.addColorStop(0, `rgba(${core},1)`); g.addColorStop(0.12, `rgba(${rgb},0.75)`); g.addColorStop(0.4, `rgba(${rgb},0.22)`); g.addColorStop(1, `rgba(${rgb},0)`);
  x.fillStyle = g; x.fillRect(0, 0, n, n);
  return c;
};
/** An anamorphic streak: bright along a line, falling off fast across it. */
const streak = (rgb: string): Cv => {
  const w = 256, h = 24, c = mk(w, h), x = g2(c);
  const gh = x.createLinearGradient(0, 0, w, 0);
  gh.addColorStop(0, `rgba(${rgb},0)`); gh.addColorStop(0.35, `rgba(${rgb},0.35)`); gh.addColorStop(0.5, 'rgba(255,255,255,1)'); gh.addColorStop(0.65, `rgba(${rgb},0.35)`); gh.addColorStop(1, `rgba(${rgb},0)`);
  x.fillStyle = gh; x.fillRect(0, 0, w, h);
  x.globalCompositeOperation = 'destination-in';
  const gv = x.createLinearGradient(0, 0, 0, h);
  gv.addColorStop(0, 'rgba(0,0,0,0)'); gv.addColorStop(0.5, 'rgba(0,0,0,1)'); gv.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = gv; x.fillRect(0, 0, w, h);
  return c;
};

/**
 * Rain as two layers for the compositor: each a canvas three tiles tall (at CSS pixels), scrolled one tile per loop
 * by a CSS animation, so falling rain costs no canvas drawing at all. Far: dense, short and dim; near: sparse, long.
 */
export function makeRain(w: number, h: number): [Cv, Cv] {
  const th = Math.ceil(h / 2);
  const layer = (n: number, len: [number, number], lw: number, a: [number, number], seed: number) => {
    const c = mk(w, th * 3), x = g2(c);
    x.lineCap = 'round'; x.lineWidth = lw;
    for (let i = 0; i < n; i++) {
      const px = rnd(i, seed) * w, py = rnd(i, seed + 1) * th, l = lerp(len[0], len[1], rnd(i, seed + 2)) * h;
      x.strokeStyle = `rgba(190,218,230,${lerp(a[0], a[1], rnd(i, seed + 3)).toFixed(3)})`;
      for (let k = -1; k <= 3; k++) { const y0 = py + k * th; if (y0 > th * 3 || y0 + l < 0) continue; x.beginPath(); x.moveTo(px, y0); x.lineTo(px + l * 0.12, y0 + l); x.stroke(); }
    }
    return c;
  };
  return [layer(110, [0.012, 0.026], 0.8, [0.12, 0.28], 1), layer(26, [0.04, 0.075], 1.3, [0.18, 0.38], 7)];
}

interface Lay {
  /** street: the car's ground line, the far kerb, the resting car length and its rear x, lamp spacing */
  floorY: number; horizonY: number; restW: number; restX: number; P: number;
  /** close-up: px per car metre, the car's rear x and ground y */
  kc: number; cx: number; cy: number;
  /** letterbox bar height (fraction of the screen) in the cold open and in the street shots */
  bar1: number; bar2: number;
}

export class IntroFilm {
  W = 0; H = 0; dpr = 1;
  /** wordmark centre and width in screen px (for the impact's shockwave and sparks) */
  mark = { x: 0, y: 0, w: 0 };
  /** Rain is two compositor layers (see makeRain); the shots only set how strong it is and whether it is wind-blown. */
  rainA = 0;
  rainFast = false;
  /** rest-loop time of the tap on Play (a surge of the car's lights), or -1 */
  goAt = -1;
  private ctx: C2;
  private lay!: Lay;
  private Lm: number;
  /** car anchors in metres for a car of length Lm drawn at (0, 0) */
  private an: ReturnType<typeof carAnchors>;
  private tempest: boolean;
  private accent: string; // rgb triplet of the car's light signature
  private jobs: (() => void)[] = [];
  private sp: Record<string, Cv> = {};
  private close?: { off: Sprite; on: Sprite; wheel: Cv };
  private hero?: { lit: Sprite; lamps: Sprite; smear: Sprite; wF: Cv; wR: Cv };
  private lampTop = 0;
  private restPlate?: Cv; // the resting car, its reflection and lights, composed once
  private cam: Camera = { z: 1, ox: 0, oy: 0, sx: 0, sy: 0 };

  /** `cv` is the film; `bg` (under it) holds the static street, shown from the stop on. */
  constructor(private cv: Cv, private bgCv: Cv, private car: FilmCar, private mode: FilmMode) {
    this.ctx = cv.getContext('2d')!;
    this.Lm = carLengthM(car.id);
    this.an = carAnchors(car.id, 0, 0, this.Lm);
    this.tempest = car.id === 'tempest';
    this.accent = this.tempest ? '94,242,255' : '255,214,150';
  }

  // ------------------------------------------------------------------ layout and building

  resize(wCss: number, hCss: number, dpr: number) {
    this.dpr = dpr;
    const W = this.W = Math.max(1, R(wCss * dpr)), H = this.H = Math.max(1, R(hCss * dpr));
    this.cv.width = W; this.cv.height = H;
    this.bgCv.width = W; this.bgCv.height = H;
    const portrait = H > W * 1.15;
    const floorY = R(H * (portrait ? 0.635 : 0.71));
    const restW = R(Math.min(W * (portrait ? 0.95 : 0.9), H * (portrait ? 0.95 : 0.88)));
    const depthX = this.an.depth.x * restW / this.Lm;
    const bar1 = portrait ? 0.2 : 0.13, bar2 = portrait ? 0.115 : 0.085;
    const band = H * (1 - 2 * bar1);
    const kc = Math.min(W / 2.55, band / 1.55);
    this.lay = {
      floorY, horizonY: R(floorY - H * (portrait ? 0.075 : 0.1)), restW, restX: R((W - restW - depthX) / 2), P: R(Math.min(W * 0.56, H * 0.95)),
      kc, cx: R(W * 0.72 - this.Lm * kc), cy: R(H / 2 + 0.62 * kc), bar1, bar2,
    };
    this.sp = {}; this.close = undefined; this.hero = undefined; this.restPlate = undefined;
    this.jobs = [];
    // the cold open's pieces first (built before the clock starts), the street and the hero while it plays
    this.jobs.push(() => this.buildFx());
    if (this.mode === 'first') this.jobs.push(() => this.buildClose());
    this.jobs.push(() => this.buildStreet(), () => this.buildHero(), () => this.buildBg());
  }
  /** Build the next pending piece (or all of them); returns true when everything is ready. */
  prepare(all = false): boolean {
    do { const j = this.jobs.shift(); if (!j) break; j(); } while (all && this.jobs.length);
    if (!this.jobs.length) releaseHeroCache();
    return !this.jobs.length;
  }
  get ready() { return !this.jobs.length; }

  private carSprite(w: number, o: Partial<CarDrawOpts> & { rimLight?: string | number }, x0m = -0.9, x1m = 99): Sprite {
    const k = w / this.Lm, D = this.an.depth;
    const ox = Math.ceil(k * 0.9), oy = Math.ceil(k * (1.7 - D.y)) + Math.ceil(k * 0.3);
    const full = mk(w + k * (D.x + 1.8), oy + k * 0.3);
    drawHeroCar(g2(full), this.car.id, ox, oy, w, { paint: this.car.paint, trim: this.car.trim, style: this.car.style, detail: true, light: this.tempest ? 0.35 : 0.7, shadow: true, ...o });
    const sx = Math.max(0, Math.floor(ox + x0m * k)), sw = Math.min(full.width - sx, Math.ceil((x1m - x0m) * k));
    if (sx === 0 && sw >= full.width) return { cv: full, ox, oy, w };
    const out = mk(sw, full.height);
    g2(out).drawImage(full, sx, 0, sw, full.height, 0, 0, sw, full.height);
    return { cv: out, ox: ox - sx, oy, w };
  }
  /** Darken (or tint) a sprite's own pixels. */
  private tint(s: Sprite, col: string) {
    const x = g2(s.cv); x.globalCompositeOperation = 'source-atop'; x.fillStyle = col; x.fillRect(0, 0, s.cv.width, s.cv.height); x.globalCompositeOperation = 'source-over';
  }
  /** The sprite mirrored in a wet road, faded with distance from the ground line (drawn with its top at the ground). */
  private withRefl(s: Sprite, strength: number): Sprite {
    const k = s.w / this.Lm, h = Math.min(s.oy, Math.ceil(k * 1.45)), c = mk(s.cv.width, h), x = g2(c);
    x.translate(0, h); x.scale(1, -1);
    x.drawImage(s.cv, 0, s.oy - h, s.cv.width, h, 0, 0, s.cv.width, h);
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.globalCompositeOperation = 'destination-in';
    const g = x.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, `rgba(0,0,0,${strength})`); g.addColorStop(0.45, `rgba(0,0,0,${strength * 0.35})`); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(0, 0, c.width, h);
    // a cool cast: the road's sheen over the mirrored paint
    x.globalCompositeOperation = 'source-atop'; x.fillStyle = 'rgba(10,30,40,0.25)'; x.fillRect(0, 0, c.width, h);
    s.refl = c;
    return s;
  }
  /** A wheel cut from a sprite and blurred around its axle (drawn rotating over the wheel, it reads as spinning fast). */
  private wheelBlur(s: Sprite, wheel: { x: number; y: number; r: number }): Cv {
    const f = s.w / this.Lm, cx = s.ox + wheel.x * f, cy = s.oy + wheel.y * f, Rw = Math.ceil(wheel.r * f * 0.985);
    const c = mk(2 * Rw + 2, 2 * Rw + 2), x = g2(c);
    x.beginPath(); x.arc(Rw + 1, Rw + 1, Rw, 0, Math.PI * 2); x.clip();
    x.fillStyle = '#08090b'; x.fill();
    const n = 14;
    for (let i = 0; i < n; i++) {
      x.save(); x.translate(Rw + 1, Rw + 1); x.rotate((i / (n - 1) - 0.5) * 1.3);
      x.globalAlpha = 1 / (i + 1);
      x.drawImage(s.cv, cx - Rw - 1, cy - Rw - 1, 2 * Rw + 2, 2 * Rw + 2, -Rw - 1, -Rw - 1, 2 * Rw + 2, 2 * Rw + 2);
      x.restore();
    }
    // a faint ring of light where the rim's glow smears into a circle
    x.globalCompositeOperation = 'lighter';
    x.strokeStyle = `rgba(${this.accent},0.22)`; x.lineWidth = Math.max(1, Rw * 0.07);
    x.beginPath(); x.arc(Rw + 1, Rw + 1, Rw * 0.74, 0, Math.PI * 2); x.stroke();
    return c;
  }
  /** The body smeared along its travel (motion blur for the pass), trailing to the left. */
  private smear(s: Sprite, len: number): Sprite {
    const c = mk(s.cv.width + len, s.cv.height), x = g2(c), n = 9;
    for (let i = 0; i < n; i++) { x.globalAlpha = 1 / (i + 1); x.drawImage(s.cv, len - (len * i) / (n - 1), 0); }
    return { cv: c, ox: s.ox + len, oy: s.oy, w: s.w };
  }

  private buildFx() {
    const sp = this.sp;
    sp.gC = glow(this.accent, '235,255,255'); sp.gA = glow('255,170,80', '255,236,200'); sp.gW = glow('200,225,255'); sp.gR = glow('255,40,50', '255,200,200');
    sp.stC = streak(this.accent === '94,242,255' ? '110,220,255' : '255,200,140'); sp.stA = streak('255,170,90');
    sp.puff = (() => { const n = 64, c = mk(n, n), x = g2(c), g = x.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2); g.addColorStop(0, 'rgba(170,200,212,0.5)'); g.addColorStop(0.5, 'rgba(130,165,180,0.18)'); g.addColorStop(1, 'rgba(130,165,180,0)'); x.fillStyle = g; x.fillRect(0, 0, n, n); return c; })();
  }

  private buildClose() {
    const { kc, cx, cy } = this.lay, { W, H } = this;
    const w = R(this.Lm * kc);
    const x0 = this.Lm - 2.45, x1 = this.Lm + 0.75;
    const on = this.withRefl(this.carSprite(w, { headlights: 0, rimLight: this.tempest ? '#9fe6ff' : 0.6 }, x0, x1), 0.32);
    const off = this.carSprite(w, { headlights: 0, trim: this.tempest ? '#0b1d22' : this.car.trim, rimLight: 0.35 }, x0, x1);
    this.tint(off, 'rgba(2,4,7,0.62)');
    this.tint(on, 'rgba(3,7,12,0.18)');
    this.close = { off, on, wheel: this.wheelBlur(on, this.an.front) };
    // the cold open's backdrop: the blade's light in the rain and spilled on the wet ground (faded in with the blade)
    const bm = this.bladeMid(cx, cy, w), c = mk(W, H), x = g2(c);
    x.fillStyle = '#010203'; x.fillRect(0, 0, W, H);
    x.globalCompositeOperation = 'lighter';
    x.globalAlpha = 0.32; x.drawImage(this.sp.gC, bm.x - W * 0.9, bm.y - W * 0.62, W * 1.8, W * 1.24);
    x.globalAlpha = 0.7; x.drawImage(this.sp.gC, bm.x - kc * 0.3 - W * 0.7, cy - kc * 0.12, W * 1.4, kc * 0.26);
    this.sp.openBg = c;
  }

  private buildHero() {
    const { restW } = this.lay;
    const rim = this.tempest ? '#9fe6ff' : 0.5;
    const lit = this.withRefl(this.carSprite(restW, { headlights: 0, rimLight: rim }), 0.46);
    const lamps = this.withRefl(this.carSprite(restW, { headlights: 1, rimLight: rim }), 0.46);
    this.hero = { lit, lamps, smear: this.withRefl(this.smear(lit, R(restW * 0.16)), 0.4), wF: this.wheelBlur(lit, this.an.front), wR: this.wheelBlur(lit, this.an.rear) };
  }

  /** The night street: a soft far skyline, sodium lamps over a wet road (with their streaked reflections). */
  private buildStreet() {
    const { W, H, dpr } = this, { horizonY, P } = this.lay, sp = this.sp;
    // sky and skyline: drawn at half resolution (soft, like a long lens's depth of field), 1.5 screens wide for pans,
    // then enlarged once to full size so the shots blit it 1:1
    const SW = Math.ceil(W * 1.5 / 2), SH = Math.ceil(horizonY / 2) + 2;
    const sky = mk(SW, SH), x = g2(sky);
    const sg = x.createLinearGradient(0, 0, 0, SH);
    sg.addColorStop(0, '#020609'); sg.addColorStop(0.45, '#06141b'); sg.addColorStop(0.82, '#0f2228'); sg.addColorStop(1, '#2a2522');
    x.fillStyle = sg; x.fillRect(0, 0, SW, SH);
    const haze = x.createLinearGradient(0, SH * 0.6, 0, SH);
    haze.addColorStop(0, 'rgba(255,140,70,0)'); haze.addColorStop(1, 'rgba(255,140,70,0.22)');
    x.fillStyle = haze; x.fillRect(0, SH * 0.6, SW, SH * 0.4);
    const skyline = (n: number, seed: number, hMin: number, hMax: number, col: string, lit: number, winA: number) => {
      let px = -rnd(seed) * 40;
      for (let i = 0; px < SW && i < n; i++) {
        const bw = (0.05 + rnd(i, seed) * 0.1) * W / 2, bh = (hMin + rnd(i, seed + 1) * (hMax - hMin)) * SH;
        x.fillStyle = col; x.fillRect(px, SH - bh, bw, bh);
        if (rnd(i, seed + 7) > 0.55) x.fillRect(px + bw * 0.4, SH - bh - bh * 0.08, Math.max(1, bw * 0.06), bh * 0.08); // an antenna
        const cols = Math.max(2, Math.floor(bw / 4)), rows = Math.floor(bh / 5);
        for (let r = 1; r < rows; r++) for (let c = 0; c < cols; c++) {
          const q = rnd(i * 131 + r * 17 + c, seed + 3);
          if (q > lit) continue;
          x.fillStyle = q < lit * 0.3 ? `rgba(200,230,255,${winA})` : `rgba(255,185,105,${winA})`;
          x.fillRect(px + 1.5 + c * (bw - 3) / cols, SH - bh + r * 5, 1.4, 1.8);
        }
        if (rnd(i, seed + 9) > 0.7) { x.fillStyle = 'rgba(255,60,60,0.9)'; x.fillRect(px + bw * 0.4, SH - bh - bh * 0.08 - 2, 2, 2); }
        px += bw + rnd(i, seed + 5) * 6;
      }
    };
    skyline(60, 11, 0.25, 0.62, '#0a1a20', 0.06, 0.4);
    skyline(40, 23, 0.12, 0.38, '#060f13', 0.045, 0.65);
    // distant bokeh: out-of-focus lights over the street
    x.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 18; i++) {
      const r = (0.012 + rnd(i, 41) * 0.03) * W / 2, bx = rnd(i, 42) * SW, by = SH * (0.55 + rnd(i, 43) * 0.4);
      x.globalAlpha = 0.18 + rnd(i, 44) * 0.25;
      x.drawImage(rnd(i, 45) > 0.35 ? sp.gA : sp.gC, bx - r, by - r, r * 2, r * 2);
    }
    const skyFull = mk(SW * 2, horizonY);
    g2(skyFull).drawImage(sky, 0, 0, SW * 2, SH * 2);
    sp.sky = skyFull;
    // the road: far kerb, wet asphalt with a faint sheen where the sky reflects
    const road = mk(W, H - horizonY), rc = g2(road);
    rc.drawImage(strip([[0, '#141c20'], [0.03, '#0d1519'], [0.3, '#0a1216'], [0.55, '#070d10'], [1, '#040709']]), 0, 0, W, road.height);
    rc.fillStyle = 'rgba(255,190,130,0.28)'; rc.fillRect(0, 0, W, Math.max(1, dpr));
    sp.road = road;
    // one lamp cell: pole, arm and sodium head, its light cone, the pool on the road and its streaked wet reflection
    const headY = horizonY - H * 0.215, top = Math.max(0, Math.floor(headY - W * 0.12)), bot = Math.min(H, Math.ceil(horizonY + H * 0.35));
    const cell = mk(P, bot - top), c = g2(cell);
    c.translate(0, -top); this.lampTop = top;
    const poleX = P * 0.28, armL = W * 0.075, hx = poleX + armL;
    const cone = c.createLinearGradient(0, headY, 0, horizonY);
    cone.addColorStop(0, 'rgba(255,170,90,0.16)'); cone.addColorStop(1, 'rgba(255,150,80,0.03)');
    c.fillStyle = cone; c.beginPath(); c.moveTo(hx - W * 0.015, headY); c.lineTo(hx + W * 0.015, headY); c.lineTo(hx + W * 0.16, horizonY); c.lineTo(hx - W * 0.16, horizonY); c.closePath(); c.fill();
    c.strokeStyle = '#0b1317'; c.lineWidth = Math.max(2, W * 0.007);
    c.beginPath(); c.moveTo(poleX, horizonY); c.lineTo(poleX, headY - H * 0.01); c.quadraticCurveTo(poleX, headY - H * 0.018, poleX + armL * 0.4, headY - H * 0.014); c.lineTo(hx, headY - H * 0.006); c.stroke();
    c.strokeStyle = 'rgba(255,170,100,0.25)'; c.lineWidth = Math.max(1, W * 0.002);
    c.beginPath(); c.moveTo(poleX + W * 0.003, horizonY); c.lineTo(poleX + W * 0.003, headY); c.stroke();
    c.fillStyle = '#0d1418'; c.beginPath(); c.roundRect(hx - W * 0.03, headY - H * 0.01, W * 0.06, H * 0.012, H * 0.004); c.fill();
    c.fillStyle = '#ffe2b0'; c.fillRect(hx - W * 0.022, headY + H * 0.0015, W * 0.044, Math.max(1.5, H * 0.0025));
    c.globalCompositeOperation = 'lighter';
    const gs = W * 0.2; c.globalAlpha = 0.85; c.drawImage(sp.gA, hx - gs / 2, headY - gs / 2, gs, gs);
    c.globalAlpha = 0.6; c.drawImage(sp.gA, hx - W * 0.2, horizonY - H * 0.018, W * 0.4, H * 0.04);
    // wet reflection: broken horizontal dashes falling off towards the camera
    for (let y = horizonY + H * 0.004, i = 0; y < Math.min(H, horizonY + H * 0.34); y += Math.max(2, 2.6 * dpr), i++) {
      const k = 1 - (y - horizonY) / (H * 0.34);
      const ww = W * (0.012 + 0.035 * rnd(i, 61)) * (0.5 + k);
      c.globalAlpha = 0.5 * k * k * (0.45 + 0.55 * rnd(i, 62));
      c.fillStyle = i % 5 === 0 ? '#ffe8c8' : '#ff9d4a';
      c.fillRect(hx - ww / 2 + (rnd(i, 63) - 0.5) * W * 0.01, y, ww, Math.max(1, 1.4 * dpr));
    }
    c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
    sp.lamp = cell;
    // the same cell smeared sideways, for the pan in the pass
    const sm = mk(P, cell.height), s = g2(sm);
    for (let i = 0; i < 8; i++) { s.globalAlpha = 1 / (i + 1); s.drawImage(cell, -W * 0.05 + (W * 0.1 * i) / 7, 0); }
    sp.lampSmear = sm;
    // a foreground pillar that wipes the frame at the end of the pass (soft-edged: it's very near and out of focus)
    const pw = Math.ceil(W * 1.35), pil = mk(pw, H), p = g2(pil);
    const pg = p.createLinearGradient(0, 0, pw, 0);
    pg.addColorStop(0, 'rgba(2,4,5,0)'); pg.addColorStop(0.1, 'rgba(14,12,10,0.96)'); pg.addColorStop(0.13, 'rgba(3,5,6,1)'); pg.addColorStop(0.88, 'rgba(3,5,6,1)'); pg.addColorStop(1, 'rgba(2,4,5,0)');
    p.fillStyle = pg; p.fillRect(0, 0, pw, H);
    sp.pillar = pil;
    // the wheel shot's road: streaks of wet asphalt and smeared reflections, tileable sideways
    const ry = this.wheelGround() - R(H * 0.012), rh = H - ry, rd = mk(W, rh), r = g2(rd);
    r.fillStyle = '#05090b'; r.fillRect(0, 0, W, rh);
    for (let i = 0; i < 150; i++) {
      const y = rnd(i, 71) ** 1.6 * rh, l = (0.1 + rnd(i, 72) * 0.5) * W, x0 = rnd(i, 73) * W;
      const warm = rnd(i, 74) > 0.86;
      r.fillStyle = warm ? `rgba(255,160,80,${0.12 + rnd(i, 75) * 0.3})` : `rgba(120,160,175,${0.04 + rnd(i, 75) * 0.1})`;
      const hh = Math.max(1, (1 + rnd(i, 76) * 2) * dpr);
      r.fillRect(x0, y, l, hh); r.fillRect(x0 - W, y, l, hh);
    }
    sp.roadStreak = rd;
  }

  /** The static street, once, on its own layer (the stop, the title and the rest loop show it under the film). */
  private buildBg() { this.street(g2(this.bgCv), 0, false); }

  /** Draw the street layers with the camera panned by camX (parallax per layer), all at 1:1. */
  private street(x: C2, camX: number, smear: boolean) {
    const { W, sp } = this, { horizonY, P } = this.lay;
    const sw = sp.sky.width;
    x.drawImage(sp.sky, R(-(sw - W) * 0.25 - ((camX * 0.12) % (sw - W))), 0);
    x.drawImage(sp.road, 0, horizonY);
    const off = ((camX * 0.8) % P + P) % P;
    for (let lx = -off - P * 0.1; lx < W; lx += P) x.drawImage(smear ? sp.lampSmear : sp.lamp, R(lx), this.lampTop);
  }

  // ------------------------------------------------------------------ helpers used by the shots

  /** Draw a sprite (built at the size it is shown, so this is an unscaled blit at whole pixels). */
  private sprite(x: C2, s: Sprite, rx: number, gy: number, alpha = 1) {
    if (alpha <= 0.003) return;
    if (alpha < 1) x.globalAlpha = alpha;
    x.drawImage(s.cv, R(rx - s.ox), R(gy - s.oy));
    if (alpha < 1) x.globalAlpha = 1;
  }
  /** Its reflection on the wet road, in bands that waver like rippling water. */
  private reflect(x: C2, s: Sprite, rx: number, gy: number, alpha: number, t: number) {
    const r = s.refl;
    if (!r || alpha <= 0.003) return;
    x.globalAlpha = alpha;
    const n = 4, bh = Math.ceil(r.height / n), x0 = R(rx - s.ox), y0 = R(gy);
    for (let i = 0; i < n; i++) x.drawImage(r, 0, i * bh, r.width, Math.min(bh, r.height - i * bh), x0 + R(Math.sin(t * 5 + i * 1.7) * 1.5 * this.dpr * (i + 1) / n), y0 + i * bh, r.width, Math.min(bh, r.height - i * bh));
    x.globalAlpha = 1;
  }
  /** A car-metre point of a car drawn at (rx, gy) with length w. */
  private pt(p: { x: number; y: number }, rx: number, gy: number, w: number) { const f = w / this.Lm; return { x: rx + p.x * f, y: gy + p.y * f }; }
  private bladeMid(rx: number, gy: number, w: number) { return this.pt({ x: (this.an.lamp.x + this.an.lampFar.x) / 2, y: (this.an.lamp.y + this.an.lampFar.y) / 2 }, rx, gy, w); }
  private blit(x: C2, img: Cv, cx: number, cy: number, w: number, h: number, a: number) {
    if (a <= 0.003) return;
    x.globalAlpha = Math.min(1, a); x.drawImage(img, cx - w / 2, cy - h / 2, w, h); x.globalAlpha = 1;
  }
  private rain(fast: boolean, alpha: number) { this.rainA = alpha; this.rainFast = fast; }
  private flare(x: C2, lx: number, ly: number, size: number, k: number, wide: number) {
    if (k <= 0.01) return;
    const { W, H, sp } = this;
    x.globalCompositeOperation = 'lighter';
    this.blit(x, sp.gW, lx, ly, size, size, k);
    this.blit(x, sp.stC, lx, ly, W * wide, Math.max(6, size * 0.12), k * 0.9);
    // ghosts along the line through the frame's centre
    const vx = W / 2 - lx, vy = H * 0.45 - ly;
    for (const [d, r, a] of [[0.6, 0.03, 0.14], [1.2, 0.06, 0.09], [1.55, 0.02, 0.18]] as const) {
      const s = Math.max(W, H) * r * 2;
      this.blit(x, sp.gC, lx + vx * d, ly + vy * d, s, s, a * k);
    }
    x.globalCompositeOperation = 'source-over';
  }
  /** The light blade across the nose (and, on the Tempest, the shoulder line that runs back from it). */
  private blade(x: C2, rx: number, gy: number, w: number, b: number, line: number) {
    if (b <= 0.01) return;
    const a = this.an, f = w / this.Lm;
    const L = a.lamp, F = a.lampFar, e = 0.12 / 0.76;
    const p0 = this.pt({ x: L.x + (L.x - F.x) * e, y: L.y + (L.y - F.y) * e }, rx, gy, w);
    const p1 = this.pt({ x: F.x + (F.x - L.x) * e, y: F.y + (F.y - L.y) * e }, rx, gy, w);
    x.globalCompositeOperation = 'lighter'; x.lineCap = 'round';
    const strokeAll = (path: () => void, scale: number) => {
      for (const [lw, al, col] of [[0.1, 0.16, this.accent], [0.04, 0.5, this.accent], [0.014, 1, '255,255,255']] as const) {
        x.strokeStyle = `rgba(${col},${Math.min(1, al * b * scale)})`; x.lineWidth = Math.max(1, lw * f * (col === '255,255,255' ? 1 : 0.8 + 0.4 * Math.min(1, b)));
        x.beginPath(); path(); x.stroke();
      }
    };
    strokeAll(() => { x.moveTo(p0.x, p0.y); x.lineTo(p1.x, p1.y); }, 1);
    if (this.tempest && line > 0) {
      // the hairline from the nose back along the shoulder (a quadratic in car metres)
      const q = (s: number) => { const u = 1 - s; return this.pt({ x: u * u * 4.85 + 2 * u * s * 4.2 + s * s * 3.5, y: -(u * u * 0.5 + 2 * u * s * 0.66 + s * s * 0.74) }, rx, gy, w); };
      strokeAll(() => { for (let i = 0; i <= 16; i++) { const p = q((i / 16) * line); if (i) x.lineTo(p.x, p.y); else x.moveTo(p.x, p.y); } }, 0.7);
    }
    const mx = (p0.x + p1.x) / 2, my = (p0.y + p1.y) / 2, gs = f * (0.9 + 0.5 * Math.min(1.5, b));
    this.blit(x, this.sp.gC, mx, my, gs * 1.4, gs, 0.55 * Math.min(1.2, b));
    x.globalCompositeOperation = 'source-over';
  }
  /** Rings of light on the wheels (the Tempest's lit aero discs), `k` 0..1 = how far round they have lit. */
  private rings(x: C2, rx: number, gy: number, w: number, k: number, glowA: number, which: ('front' | 'rear')[] = ['front', 'rear']) {
    if (k <= 0) return;
    const f = w / this.Lm;
    x.globalCompositeOperation = 'lighter';
    for (const wh of which) {
      const c = this.pt(this.an[wh], rx, gy, w), r = this.an[wh].r * f * 0.76;
      for (const [lw, al] of [[0.09, 0.2], [0.03, 0.85]] as const) {
        x.strokeStyle = `rgba(${this.accent},${al})`; x.lineWidth = Math.max(1, lw * f);
        x.beginPath(); x.arc(c.x, c.y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k); x.stroke();
      }
      this.blit(x, this.sp.gC, c.x, c.y, r * 3.4, r * 3.4, glowA);
    }
    x.globalCompositeOperation = 'source-over';
  }
  /** A light's reflection streaked down a wet road: broken horizontal dashes that thin out towards the camera. */
  private wet(x: C2, cx: number, y0: number, w: number, len: number, rgb: string, a: number, seed: number) {
    if (a <= 0.01) return;
    x.globalCompositeOperation = 'lighter';
    x.fillStyle = `rgb(${rgb})`;
    const step = Math.max(2, 2.4 * this.dpr);
    for (let y = 0, i = 0; y < len; y += step, i++) {
      const k = 1 - y / len, ww = w * (0.25 + 0.75 * rnd(i, seed)) * (0.4 + 0.6 * k);
      x.globalAlpha = a * k * k * (0.35 + 0.65 * rnd(i, seed + 1));
      x.fillRect(cx - ww / 2 + (rnd(i, seed + 2) - 0.5) * w * 0.3, y0 + y, ww, Math.max(1, this.dpr * 1.2));
    }
    x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
  }
  /** Analytic spray: droplets thrown from `origin(tb)` with velocities from `vel`, under gravity; drawn as short streaks. */
  private spray(x: C2, t: number, t0: number, t1: number, rate: number, life: number, seed: number,
    origin: (tb: number) => { x: number; y: number }, vel: (i: number, tb: number) => { x: number; y: number }, g: number, alpha: number, lw: number) {
    if (t < t0) return;
    const n0 = Math.max(0, Math.floor((t - life - t0) * rate)), n1 = Math.floor((Math.min(t, t1) - t0) * rate);
    x.strokeStyle = `rgba(205,228,238,${alpha})`; x.lineWidth = Math.max(1, lw * this.dpr); x.lineCap = 'round';
    x.beginPath();
    for (let i = n0; i <= n1; i++) {
      const tb = t0 + i / rate, age = t - tb;
      if (age < 0 || age > life) continue;
      const o = origin(tb), v = vel(i + seed * 1000, tb);
      const px = o.x + v.x * age, py = o.y + v.y * age + 0.5 * g * age * age;
      const vy = v.y + g * age, k = 0.018 * (1 - age / life);
      x.moveTo(px, py); x.lineTo(px - v.x * k, py - vy * k);
    }
    x.stroke();
  }
  /** Analytic mist: soft puffs that grow, drift and fade. */
  private mist(x: C2, t: number, t0: number, t1: number, rate: number, life: number, seed: number,
    origin: (tb: number) => { x: number; y: number }, drift: number, size: number, alpha: number) {
    if (t < t0) return;
    const n0 = Math.max(0, Math.floor((t - life - t0) * rate)), n1 = Math.floor((Math.min(t, t1) - t0) * rate);
    for (let i = n0; i <= n1; i++) {
      const tb = t0 + i / rate, age = t - tb;
      if (age < 0 || age > life) continue;
      const o = origin(tb), k = age / life, s = size * (0.5 + 1.3 * k) * (0.7 + 0.6 * rnd(i, seed));
      this.blit(x, this.sp.puff, o.x + drift * age * (0.6 + rnd(i, seed + 1)), o.y - s * 0.25 - this.H * 0.03 * age * rnd(i, seed + 2), s * 1.6, s, alpha * Math.sin(Math.PI * Math.min(1, k * 1.2 + 0.05)));
    }
  }
  /** Horizontal speed lines. */
  private speedLines(x: C2, t: number, n: number, y0: number, y1: number, v: number, a: number) {
    const { W } = this;
    x.fillStyle = `rgba(200,225,235,${a})`;
    for (let i = 0; i < n; i++) {
      const l = W * (0.15 + 0.35 * rnd(i, 81)), y = lerp(y0, y1, rnd(i, 82));
      const px = W + l - fr(rnd(i, 83) + t * v * (0.7 + 0.6 * rnd(i, 84)) / (W * 2 + l)) * (W * 2 + l);
      x.fillRect(px, y, l, Math.max(1, this.dpr * (0.6 + rnd(i, 85))));
    }
  }
  private shake(t: number, amp: number) { return amp <= 0 ? { x: 0, y: 0 } : { x: (Math.sin(t * 71.3) + Math.sin(t * 43.1) * 0.6) * amp * 0.6, y: (Math.sin(t * 59.7 + 1) + Math.sin(t * 97.3) * 0.5) * amp * 0.6 }; }
  private wheelGround() { return R(this.H - this.lay.bar2 * this.H - this.H * 0.085); }

  // ------------------------------------------------------------------ the timeline

  /** Letterbox bar height (fraction of the screen, each) at time t. */
  bars(t: number): number {
    if (this.mode !== 'first') return 0;
    if (t < SEQ.cut1) return this.lay.bar1;
    return this.lay.bar2 * (1 - easeOut(span(t, SEQ.impact, SEQ.impact + 0.55)));
  }
  /** Whether the static street layer shows under the film at time t. */
  bgOn(t: number) { return this.mode !== 'first' || t >= SEQ.cut3; }
  /** The camera at time t (zoom about a point, then a shake), applied to the stage by intro.ts. */
  camera(t: number, rest = false): Camera {
    const { W, H } = this, { floorY } = this.lay;
    const at = (z: number, ox: number, oy: number, s = { x: 0, y: 0 }): Camera => {
      // a little extra zoom while shaking, so the frame's edges never show
      const m = Math.hypot(s.x, s.y);
      return (this.cam = { z: z + (m ? 2.4 * m / W : 0), ox, oy, sx: s.x, sy: s.y });
    };
    if (this.mode === 'quick') return at(1, W / 2, floorY);
    if (rest || this.mode === 'still') return at(1.035, W / 2, floorY);
    if (t < SEQ.cut1) {
      // the cold open creeps in on the light blade and drifts
      const bm = this.bladeMid(this.lay.cx, this.lay.cy, this.Lm * this.lay.kc);
      const z = 1 + 0.11 * ease(t / SEQ.cut1);
      return (this.cam = { z, ox: bm.x, oy: bm.y, sx: -W * 0.012 * t, sy: 0 });
    }
    if (t < SEQ.cut2) return at(1, W / 2, H / 2, this.shake(t, this.dpr * 3.5));
    if (t < SEQ.cut3) { const tau = t - SEQ.cut2; return at(1.2, W / 2, floorY, this.shake(tau, this.dpr * 11 * Math.exp(-(((tau - 0.4) / 0.14) ** 2)))); }
    const imp = t - SEQ.impact;
    return at(1 + 0.035 * ease(clamp((t - SEQ.cut3) / (SEQ.end - SEQ.cut3))), W / 2, floorY, this.shake(t, imp > 0 ? this.dpr * 14 * Math.exp(-imp * 7) : 0));
  }

  /** Light-blade intensity in the cold open: off, a fluorescent flicker, on (with a flash), a surge before the cut. */
  private bladeLevel(t: number): number {
    if (t < 0.42) return 0;
    if (t < 0.66) { const fl = [[0.42, 0.7], [0.455, 0.06], [0.5, 1], [0.54, 0.18], [0.585, 0.85], [0.62, 0.3]]; let v = 0; for (const [a, b] of fl) if (t >= a) v = b; return v; }
    return 1 + 0.7 * Math.max(0, 1 - Math.abs(t - 0.7) / 0.16) + 0.8 * easeIn(span(t, 1.65, 2.0));
  }

  /** Paint the sequence at time t (seconds). Call camera(t) for the same t. */
  draw(t: number) {
    const { ctx: x, W, H } = this;
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
    if (this.mode === 'quick') { x.clearRect(0, 0, W, H); this.shotQuick(x, t); return; }
    const b = this.bars(t) * H;
    x.save();
    if (b > 0) { x.beginPath(); x.rect(0, Math.floor(b), W, Math.ceil(H - 2 * b)); x.clip(); }
    if (t < SEQ.cut1) this.shotOpen(t);
    else if (t < SEQ.cut2) this.shotWheel(t - SEQ.cut1);
    else if (t < SEQ.cut3) this.shotPass(t - SEQ.cut2);
    else { x.clearRect(0, 0, W, H); this.shotHero(t); }
    // a flash frame on each hard cut
    for (const c of [SEQ.cut1, SEQ.cut2]) { const k = 1 - span(t, c, c + 0.07); if (t >= c && k > 0) { x.fillStyle = `rgba(225,245,255,${0.28 * k})`; x.fillRect(0, 0, W, H); } }
    x.restore();
  }

  private shotOpen(t: number) {
    const { ctx: x, W, H, sp } = this, { kc, cx, cy } = this.lay, c = this.close;
    const b = this.bladeLevel(t), w = R(this.Lm * kc);
    // black, and the blade's light in the rain and on the wet ground as it comes on
    x.fillStyle = '#010203'; x.fillRect(0, 0, W, H);
    if (sp.openBg && b > 0) { x.globalAlpha = Math.min(1, 0.55 * b); x.drawImage(sp.openBg, 0, 0); x.globalAlpha = 1; }
    if (c) {
      const reveal = easeOut(span(t, 0.45, 1.25)), on = ease(span(t, 1.05, 1.5));
      this.reflect(x, c.on, cx, cy, 0.5 * on, t);
      if (on < 1) this.sprite(x, c.off, cx, cy, reveal * (1 - on));
      this.sprite(x, c.on, cx, cy, on);
    }
    this.blade(x, cx, cy, w, b, easeOut(span(t, 0.78, 1.25)));
    this.rings(x, cx, cy, w, easeOut(span(t, 1.1, 1.45)), 0.35 * span(t, 1.1, 1.45) * (1 + 0.5 * easeIn(span(t, 1.65, 2))), ['front']);
    // the sill line runs back from the front arch
    const sill = easeOut(span(t, 1.3, 1.7));
    if (this.tempest && sill > 0) {
      const f = w / this.Lm, y = cy - (0.15 + 0.107) * f, x1 = cx + (4.0 - 0.365 - 0.1) * f, x0 = lerp(x1, cx + 1.46 * f, sill);
      x.globalCompositeOperation = 'lighter';
      x.fillStyle = `rgba(${this.accent},0.25)`; x.fillRect(x0, y - 0.04 * f, x1 - x0, 0.08 * f);
      x.fillStyle = 'rgba(235,255,255,0.95)'; x.fillRect(x0, y - 0.008 * f, x1 - x0, 0.016 * f);
      x.globalCompositeOperation = 'source-over';
    }
    // rain catches the blade's light; the anamorphic flare stretches across the frame
    this.rain(false, 0.25 + 0.55 * Math.min(1, b));
    const flash = Math.max(0, 1 - Math.abs(t - 0.7) / 0.2) + easeIn(span(t, 1.7, 2.0));
    const bm = this.bladeMid(cx, cy, w);
    x.globalCompositeOperation = 'lighter';
    this.blit(x, sp.stC, bm.x, bm.y, W * (1.5 + flash), H * 0.014 * (1 + flash), 0.7 * Math.min(1, b));
    this.blit(x, sp.stC, bm.x, bm.y, W * 2.2, H * 0.05, 0.12 * Math.min(1, b) + 0.2 * flash);
    x.globalCompositeOperation = 'source-over';
  }

  private shotWheel(tau: number) {
    const { ctx: x, W, H, sp } = this, { kc } = this.lay, c = this.close;
    const b2 = this.lay.bar2 * H;
    const gy = this.wheelGround(), w = R(this.Lm * kc), f = w / this.Lm;
    const rx = R(W * 0.36 - this.an.front.x * f);
    x.fillStyle = '#03070a'; x.fillRect(0, 0, W, H);
    // lamp streaks rushing past behind the car
    x.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 7; i++) {
      const y = lerp(b2 + H * 0.03, gy - H * 0.18, rnd(i, 91)), l = W * (0.5 + 0.5 * rnd(i, 92));
      const px = W + l - fr(rnd(i, 93) + tau * 2.2) * (W * 2 + l);
      this.blit(x, rnd(i, 94) > 0.3 ? sp.stA : sp.stC, px, y, l, H * (0.012 + 0.02 * rnd(i, 95)), 0.5 + 0.4 * rnd(i, 96));
    }
    x.globalCompositeOperation = 'source-over';
    // the road surface streaking under the wheel
    const rd = sp.roadStreak, ry = H - rd.height, off = R((tau * 11 * W) % W);
    x.drawImage(rd, -off, ry); x.drawImage(rd, W - off, ry);
    const bounce = R(Math.sin(tau * 95) * this.dpr * 0.8);
    if (c) {
      this.reflect(x, c.on, rx, gy, 0.7, tau * 3);
      this.sprite(x, c.on, rx, gy + bounce);
      // the front wheel: the blurred wheel spinning over the static one
      const wc = this.pt(this.an.front, rx, gy + bounce, w), Rw = c.wheel.width / 2;
      x.save(); x.translate(wc.x, wc.y); x.rotate(tau * 47); x.drawImage(c.wheel, -Rw, -Rw); x.restore();
      this.rings(x, rx, gy + bounce, w, 1, 0.3, ['front']);
      this.blade(x, rx, gy + bounce, w, 1.1, 1);
      // spray thrown back off the tyre
      const contact = { x: wc.x - this.an.front.r * f * 0.4, y: gy };
      this.spray(x, tau, 0, 1, 260, 0.32, 1, () => contact, (i) => ({ x: -(0.9 + 1.6 * rnd(i, 1)) * W, y: -(0.1 + 0.55 * rnd(i, 2)) * H }), 3.2 * H, 0.35, 1.3);
      this.mist(x, tau, 0, 1, 24, 0.45, 5, () => ({ x: contact.x - W * 0.05, y: gy - H * 0.01 }), -1.4 * W, H * 0.09, 0.4);
    }
    this.speedLines(x, tau, 16, b2, H - b2, 5 * W, 0.13);
    this.rain(true, 0.8);
  }

  private shotPass(tau: number) {
    const { ctx: x, W, H } = this, { floorY, restW } = this.lay, h = this.hero;
    const camX = W * 0.6 * ease(tau / 1.1);
    const front = -W * 0.12 + 2.75 * W * tau; // the car's nose
    const w = restW, f = w / this.Lm, rx = front - this.Lm * f;
    this.street(x, camX, true);
    // lane dashes streaking with the pan
    x.fillStyle = 'rgba(220,226,220,0.18)';
    const dash = W * 0.3, gap = W * 0.22, off = camX % (dash + gap);
    for (let dx = -off; dx < W * 1.2; dx += dash + gap) x.fillRect(dx, floorY + H * 0.085, dash, Math.max(2, H * 0.005));
    if (h) {
      this.reflect(x, h.smear, rx, floorY, 1, tau);
      // light trails: the shoulder blade and sill in the car's colour, the tail lamp in red; they hang in the air
      const tail = this.pt(this.an.tail, rx, floorY, w);
      const trail = (y: number, rgb: string, th: number, len: number, a: number) => {
        const img = this.trailStrip(rgb), x1 = tail.x + f * 0.15, x0 = x1 - len;
        x.globalCompositeOperation = 'lighter';
        x.globalAlpha = a * 0.5; x.drawImage(img, x0, y - th * 2.5, len, th * 5);
        x.globalAlpha = Math.min(1, a * 1.4); x.drawImage(img, x0, y - th / 2, len, th);
        x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
      };
      const tlen = W * 1.1 * clamp(tau / 0.35);
      trail(tail.y, '255,50,60', Math.max(2, f * 0.03), tlen, 0.9);
      if (this.tempest) {
        trail(floorY - f * 0.26, this.accent, Math.max(2, f * 0.022), tlen * 1.2, 0.85);
        trail(floorY - f * 0.74, this.accent, Math.max(1.5, f * 0.018), tlen * 0.8, 0.6);
      }
      // the car: the motion-smeared body under a ghost of the sharp one, wheels spinning
      this.sprite(x, h.smear, rx, floorY);
      this.sprite(x, h.lit, rx, floorY, 0.55);
      const ang = front / (this.an.front.r * f);
      for (const [wh, img] of [['front', h.wF], ['rear', h.wR]] as const) {
        const c = this.pt(this.an[wh], rx, floorY, w), Rw = img.width / 2;
        x.save(); x.translate(c.x, c.y); x.rotate(ang); x.drawImage(img, -Rw, -Rw); x.restore();
      }
      this.blade(x, rx, floorY, w, 1.2, 1);
      this.rings(x, rx, floorY, w, 1, 0.25);
      // spray and mist off both tyres
      const pos = (tb: number, wh: 'front' | 'rear') => { const r2 = -W * 0.12 + 2.75 * W * tb - this.Lm * f; return { x: r2 + this.an[wh].x * f, y: floorY }; };
      for (const wh of ['rear', 'front'] as const) {
        this.spray(x, tau, 0, 0.9, 150, 0.45, wh === 'rear' ? 2 : 3, (tb) => pos(tb, wh), (i) => ({ x: (0.6 + 1.4 * rnd(i, 1)) * W, y: -(0.12 + 0.45 * rnd(i, 2)) * H }), 2.8 * H, 0.3, 1.2);
      }
      this.mist(x, tau, 0, 0.9, 24, 0.8, 7, (tb) => pos(tb, 'rear'), W * 0.5, H * 0.12, 0.3);
    }
    this.speedLines(x, tau, 10, floorY - H * 0.3, H, 3.2 * W, 0.09);
    this.rain(true, 0.75);
    // the foreground pillar wipes the frame
    this.pillar(x, span(tau, 0.82, 1.1) * 0.5);
  }
  /** A light trail strip in a colour: transparent behind, white-hot at the car. */
  private trailStrip(rgb: string): Cv {
    return this.sp[`trail${rgb}`] ??= strip([[0, `rgba(${rgb},0)`], [0.55, `rgba(${rgb},0.4)`], [0.92, `rgba(${rgb},1)`], [1, 'rgba(255,255,255,1)']], false);
  }
  /** The near pillar: k 0 → entering from the right, 0.5 → covering the frame, 1 → gone to the left. */
  private pillar(x: C2, k: number) {
    if (k <= 0 || k >= 1) return;
    const { W } = this, pw = this.sp.pillar.width;
    x.drawImage(this.sp.pillar, R(lerp(W + pw / 2, -pw / 2, k) - pw / 2), 0);
  }

  /** The stop and the title: the car brakes into a low hero frame; the sweep, the flash, the slam's impact. */
  private shotHero(t: number) {
    const x = this.ctx, tau = t - SEQ.cut3;
    this.heroFrame(x, t, tau);
    this.rain(false, 0.7);
    const imp = t - SEQ.impact;
    if (imp > -0.2) this.impact(x, imp);
    this.pillar(x, 0.5 + span(tau, 0, 0.3) * 0.5);
  }

  /** The hero car over the street layer; `still` = the resting frame without its moving parts. */
  private heroFrame(x: C2, t: number, tau: number, still = false) {
    const { W, H } = this, { floorY, restW, restX } = this.lay, h = this.hero, sp = this.sp;
    if (!h) return;
    const w = restW, f = w / this.Lm;
    // arrival: decelerating hard from off screen to the mark (an ease-out is a constant brake)
    const arrive = still ? 1 : span(tau, 0, 0.85);
    const dist = W * 1.75;
    const rx = restX - dist * (1 - easeOut(arrive));
    const v = still ? 0 : 3 * dist / 0.85 * (1 - arrive) ** 2; // px/s
    // pitch: the nose dives under braking, then rebounds and settles
    let dive = still ? 0 : tau < 0.85 ? 0.022 * easeOut(span(tau, 0.04, 0.35)) : 0.022 * Math.cos(16 * (tau - 0.85)) * Math.exp(-8 * (tau - 0.85));
    if (Math.abs(dive) < 0.0025) dive = 0; // settled: back to whole-pixel blits
    const lights = still ? 1 : this.lampsAt(tau);
    const fast = clamp(v / (W * 2.2));
    this.reflect(x, fast > 0.35 ? h.smear : lights > 0.5 ? h.lamps : h.lit, rx, floorY, 1, t);
    // the car's lights streaked down the wet road: wheel rings and blade in its colour, the tail lamp red
    const tail = this.pt(this.an.tail, rx, floorY, w);
    const brake = still ? 0.3 : tau < 1.2 ? 1 : lerp(1, 0.3, span(tau, 1.2, 1.6));
    {
      const lit2 = 1 - fast;
      if (this.tempest) for (const wh of ['front', 'rear'] as const) { const c = this.pt(this.an[wh], rx, floorY, w); this.wet(x, c.x, floorY + f * 0.05, f * 0.5, H * 0.2, this.accent, 0.45 * lit2, wh === 'front' ? 3 : 4); }
      const lm = this.pt(this.an.lamp, rx, floorY, w);
      this.wet(x, lm.x, floorY + f * 0.05, f * 0.45, H * 0.22, lights > 0.5 ? '255,245,225' : this.accent, (0.35 + 0.35 * lights) * lit2, 5);
      this.wet(x, tail.x, floorY + f * 0.05, f * 0.3, H * 0.16, '255,50,60', (0.2 + 0.3 * brake) * lit2, 6);
    }
    x.save();
    if (dive) { const px = rx + w * 0.55; x.translate(px, floorY); x.rotate(dive); x.translate(-px, -floorY); }
    if (fast > 0.02) this.sprite(x, h.smear, rx, floorY, fast);
    this.sprite(x, h.lit, rx, floorY, 1 - fast * 0.6);
    if (lights > 0) this.sprite(x, h.lamps, rx, floorY, lights * (1 - fast * 0.6));
    if (fast > 0.01) {
      const ang = (rx - restX) / (this.an.front.r * f); // wheel angle from distance travelled
      for (const [wh, img] of [['front', h.wF], ['rear', h.wR]] as const) {
        const c = this.pt(this.an[wh], rx, floorY, w), Rw = img.width / 2;
        x.save(); x.globalAlpha = clamp(fast * 3); x.translate(c.x, c.y); x.rotate(ang); x.drawImage(img, -Rw, -Rw); x.restore();
      }
    }
    // the light sweep over the body
    if (!still) this.sweep(x, rx, floorY, w, span(tau, 1.0, 1.8));
    x.globalCompositeOperation = 'lighter';
    this.blit(x, sp.gR, tail.x, tail.y, f * 0.9, f * 0.55, 0.65 * brake);
    this.blit(x, sp.gR, tail.x, tail.y, f * 0.28, f * 0.12, 0.9 * brake);
    x.globalCompositeOperation = 'source-over';
    if (!still) {
      const pulse = 0.85 + 0.15 * Math.sin(t * 2.6);
      const imp = t - SEQ.impact, surge = imp > 0 ? Math.exp(-imp * 5) : 0;
      if (this.tempest) {
        this.blade(x, rx, floorY, w, (0.9 + surge * 1.2) * pulse, 1);
        this.rings(x, rx, floorY, w, 1, (0.22 + surge * 0.5) * pulse);
      }
    }
    x.restore();
    if (still) return;
    // spray and mist while it brakes, a mist cloud hanging after
    const t3 = SEQ.cut3;
    const pos = (tb: number, wh: 'front' | 'rear') => { const a = span(tb - t3, 0, 0.85); const r2 = restX - dist * (1 - easeOut(a)); return { x: r2 + this.an[wh].x * f, y: floorY }; };
    for (const wh of ['rear', 'front'] as const) {
      this.spray(x, t, t3, t3 + 0.8, 170, 0.5, wh === 'rear' ? 4 : 5, (tb) => pos(tb, wh), (i, tb) => { const vv = 3 * dist / 0.85 * (1 - span(tb - t3, 0, 0.85)) ** 2; return { x: vv * (0.25 + 0.5 * rnd(i, 1)) + W * 0.2 * (rnd(i, 3) - 0.5), y: -(0.1 + 0.4 * rnd(i, 2)) * H * (0.3 + vv / (W * 3)) }; }, 2.6 * H, 0.3, 1.2);
    }
    this.mist(x, t, t3 + 0.05, t3 + 0.9, 20, 1.2, 9, (tb) => pos(tb, 'front'), W * 0.08, H * 0.1, 0.16);
    this.mist(x, t, t3 + 0.05, t3 + 0.9, 14, 1.0, 13, (tb) => pos(tb, 'rear'), -W * 0.02, H * 0.09, 0.14);
    // headlight flare when they flash on
    const fl = this.flashAt(tau);
    if (lights > 0) {
      const lamp = this.pt(this.an.lamp, rx, floorY, w);
      this.flare(x, lamp.x, lamp.y, f * (0.9 + 1.6 * fl), 0.35 * lights + 0.8 * fl, 0.9 + 0.8 * fl);
    }
  }
  private lampsAt(tau: number) { const s = SEQ.flash - SEQ.cut3; return tau < s ? 0 : tau < s + 0.07 ? 1 : tau < s + 0.16 ? 0.12 : 1; }
  private flashAt(tau: number) { const s = SEQ.flash - SEQ.cut3; return Math.max(0, 1 - Math.abs(tau - s - 0.02) / 0.1) + Math.max(0, 1 - Math.abs(tau - s - 0.18) / 0.14) * 0.8; }

  /** A slanted band of light run over the body (clipped to its outline, near side and top planes). */
  private sweep(x: C2, rx: number, gy: number, w: number, k: number) {
    if (k <= 0 || k >= 1) return;
    const f = w / this.Lm, D = this.an.depth;
    x.save();
    const path = new Path2D();
    const rec = { beginPath() { /* one path for both outlines */ }, moveTo: path.moveTo.bind(path), lineTo: path.lineTo.bind(path), closePath: path.closePath.bind(path) } as unknown as C2;
    carBodyPath(rec, this.car.id, rx, gy, w);
    carBodyPath(rec, this.car.id, rx + D.x * f, gy + D.y * f, w);
    x.clip(path, 'nonzero');
    const cxs = lerp(rx + w * 1.15, rx - w * 0.15, ease(k));
    if (!this.sp.band) {
      const n = 128, c = mk(n, n), b = g2(c), g = b.createLinearGradient(0, n, n, 0);
      g.addColorStop(0.3, 'rgba(255,250,235,0)'); g.addColorStop(0.47, 'rgba(255,250,235,0.18)'); g.addColorStop(0.5, 'rgba(255,252,240,0.7)'); g.addColorStop(0.54, 'rgba(255,250,235,0.18)'); g.addColorStop(0.7, 'rgba(255,250,235,0)');
      b.fillStyle = g; b.fillRect(0, 0, n, n); this.sp.band = c;
    }
    x.globalCompositeOperation = 'lighter';
    x.drawImage(this.sp.band, cxs - w * 0.3, gy - f * 1.7, w * 0.6, f * 1.9);
    x.restore();
  }

  /** The title's impact (seconds since it): screen flash, light burst, shockwave ring and sparks around the wordmark. */
  private impact(x: C2, s: number) {
    const { W, H, sp } = this, c = this.cam;
    // the wordmark is on the screen, the film under the camera: find the mark in film pixels
    const m = { x: c.ox + (this.mark.x - c.ox - c.sx) / c.z, y: c.oy + (this.mark.y - c.oy - c.sy) / c.z, w: this.mark.w / c.z };
    if (s < 0) { // a glow gathering where it will land
      x.globalCompositeOperation = 'lighter';
      this.blit(x, sp.gA, m.x, m.y, W * 0.8, H * 0.16, 0.25 * span(s, -0.2, 0));
      x.globalCompositeOperation = 'source-over';
      return;
    }
    if (s > 1.2) return;
    x.globalCompositeOperation = 'lighter';
    const p = easeOut(s / 0.6);
    // the burst behind the letters and an anamorphic line through them
    this.blit(x, sp.gA, m.x, m.y, W * (0.8 + 0.5 * p), H * (0.16 + 0.1 * p), 0.95 * (1 - span(s, 0, 0.6)) ** 2);
    this.blit(x, sp.stA, m.x, m.y, W * (1.2 + 1.5 * p), H * 0.03, 0.9 * (1 - span(s, 0, 0.5)));
    // the shockwave: a thin ring racing outwards
    if (s < 0.45) {
      const q = easeOut(s / 0.45), r = m.w * 0.55 + Math.max(W, H) * 0.9 * q, a = (1 - span(s, 0, 0.45)) ** 1.5;
      x.save(); x.translate(m.x, m.y); x.scale(1.7, 1);
      x.strokeStyle = `rgba(255,190,110,${0.16 * a})`; x.lineWidth = H * 0.012 * (1 - q * 0.6);
      x.beginPath(); x.arc(0, 0, r / 1.7, 0, Math.PI * 2); x.stroke();
      x.strokeStyle = `rgba(255,240,215,${0.6 * a})`; x.lineWidth = Math.max(1, this.dpr * 1.6 * (1 - q * 0.5));
      x.beginPath(); x.arc(0, 0, r / 1.7 * 0.97, 0, Math.PI * 2); x.stroke();
      x.restore();
    }
    // sparks: thrown out from under the letters, falling, each a short motion-blurred streak
    x.lineCap = 'round';
    for (let i = 0; i < 54; i++) {
      const life = 0.45 + 0.6 * rnd(i, 101); if (s > life) continue;
      const ang = Math.PI * (1.05 + 0.9 * rnd(i, 102)) + (rnd(i, 107) > 0.75 ? Math.PI * 0.95 : 0), sp0 = (0.5 + 1.4 * rnd(i, 103)) * W;
      const ox = m.x + (rnd(i, 104) - 0.5) * m.w * 0.9, oy = m.y + H * 0.02;
      const vx = Math.cos(ang) * sp0 * 1.3, vy = Math.sin(ang) * sp0 * 0.7 - H * 0.25, g = 2.2 * H;
      const px = ox + vx * s, py = oy + vy * s + 0.5 * g * s * s, k = 0.03;
      const a = 1 - s / life;
      x.strokeStyle = rnd(i, 105) > 0.4 ? `rgba(255,200,120,${a})` : `rgba(255,248,230,${a})`; x.lineWidth = Math.max(1, this.dpr * (0.8 + 1.2 * rnd(i, 106)));
      x.beginPath(); x.moveTo(px, py); x.lineTo(px - vx * k, py - (vy + g * s) * k); x.stroke();
    }
    x.globalCompositeOperation = 'source-over';
    const fl = 1 - span(s, 0, 0.14);
    if (fl > 0) { x.fillStyle = `rgba(255,236,210,${0.2 * fl})`; x.fillRect(0, 0, W, H); }
  }

  // ------------------------------------------------------------------ return launch, rest and still

  /** Return launch (~1 s): the player's car rolls in and settles under a light sweep. */
  private shotQuick(x: C2, t: number) {
    const { W } = this, { floorY, restW, restX } = this.lay, h = this.hero;
    if (h) {
      const w = restW, f = w / this.Lm, a = span(t, 0, 0.6), rx = restX - W * 0.7 * (1 - easeOut(a));
      const fast = clamp(2.5 * (1 - a) ** 2);
      const lights = span(t, 0.45, 0.6);
      this.reflect(x, lights > 0.5 ? h.lamps : h.lit, rx, floorY, 1, t);
      if (fast > 0.05) this.sprite(x, h.smear, rx, floorY, fast);
      this.sprite(x, h.lit, rx, floorY, 1 - fast * 0.5);
      if (lights > 0) this.sprite(x, h.lamps, rx, floorY, lights);
      this.sweep(x, rx, floorY, w, span(t, 0.35, 0.95));
      const tail = this.pt(this.an.tail, rx, floorY, w), br = 1 - span(t, 0.6, 1.0) * 0.7;
      x.globalCompositeOperation = 'lighter';
      this.blit(x, this.sp.gR, tail.x, tail.y, f * 0.9, f * 0.55, 0.6 * br);
      x.globalCompositeOperation = 'source-over';
      if (this.tempest) { this.blade(x, rx, floorY, w, 0.9, 1); this.rings(x, rx, floorY, w, 1, 0.2); }
      if (lights > 0) { const lamp = this.pt(this.an.lamp, rx, floorY, w); this.flare(x, lamp.x, lamp.y, f * 1.1, 0.5 * lights, 0.9); }
    }
    this.rain(false, 0.6);
  }

  /** The living rest state: the car over the street, a breathing glow on its light signature, an occasional sweep. */
  drawRest(t: number, still = false) {
    if (!this.ready) this.prepare(true);
    const { ctx: x, W, H } = this, { floorY, restW, restX } = this.lay;
    x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
    x.clearRect(0, 0, W, H);
    if (this.mode === 'quick') { this.shotQuick(x, QUICK.end + t); return; }
    if (!this.restPlate) { const c = mk(W, H); this.heroFrame(g2(c), t, 99, true); this.restPlate = c; }
    x.drawImage(this.restPlate, 0, 0);
    const go = this.goAt >= 0 ? t - this.goAt : -1, surge = go >= 0 ? Math.exp(-go * 3.5) * Math.min(1, go * 12) : 0;
    const pulse = still ? 1 : 0.8 + 0.2 * Math.sin(t * 2.2);
    const f = restW / this.Lm;
    if (this.tempest) {
      this.blade(x, restX, floorY, restW, (0.85 + surge * 1.4) * pulse, 1);
      this.rings(x, restX, floorY, restW, 1, (0.2 + surge * 0.6) * pulse);
    }
    if (!still) this.sweep(x, restX, floorY, restW, fr(t / 7) * 7 - 2.5); // one pass every 7 s
    const lamp = this.pt(this.an.lamp, restX, floorY, restW);
    this.flare(x, lamp.x, lamp.y, f * (0.9 + surge * 2), 0.35 * pulse + surge, 0.9 + surge);
    if (surge > 0) { x.fillStyle = `rgba(230,245,255,${0.12 * surge})`; x.fillRect(0, 0, W, H); }
    this.rain(false, 0.6);
  }
}
