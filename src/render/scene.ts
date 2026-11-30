// Race scenery: each track's sky, landmarks, ground, verge, road dressing and foreground. Owned by the art workstream.
// The race screen owns the camera, the road surface, nitro zones and the cars; it calls these in order:
// drawBackdrop → (road) → drawRoadDressing → (zones, cars, effects) → drawForeground.
//
// Every track has its own recipe (src/render/sceneryTracks.ts): a palette, four parallax layers (far skyline, mid
// landmarks, near ground band, the verge right behind the road) and a foreground band under the road.
//
// Performance: the sky and every parallax layer (with its landmarks) are painted once into offscreen tiles per track
// and screen size and scrolled with two drawImage calls each. Only small flat-colour shapes move live (a bounded set
// of emitters baked into the tiles: smoke, beacons, a swinging magnet, a crusher ram, a turning wheel; plus a few
// movers such as boats, a train or snow), so race frames stay cheap on phones. Reduced motion keeps the tiles and the
// machinery at rest and drops the motion; lighter effects (settings.lightFx, or the race's own quality drop) thin
// the particles. Parallax scrolls with the camera's position at the base zoom, so a drama zoom never slides the
// scenery sideways.
import { TRACKS, type Track } from '../data/tables';
import { hash, signText, type C2, type Kit } from './sceneryKit';
import { apexRoadDressing } from './sceneryApex'; // 1.29 Apex Frontier road dressing
import { recipeFor, drawEmitter, PARTICLE_KINDS, type Emit, type Recipe, type RecipeBuilder, type LiveCtx } from './sceneryTracks';

export { hash, fitFontPx, signText } from './sceneryKit';

export interface SceneView {
  ctx: CanvasRenderingContext2D;
  W: number; H: number; dpr: number;
  /** Screen rows (device px): horizon line, road top and bottom edges. */
  horizon: number; roadTop: number; roadBot: number;
  /** Camera: world x (m) at the left edge and pixels per metre. */
  camX: number; ppm: number;
  /** Race clock (s) for gentle scenic motion. */
  t: number;
  /** The area look (a track theme, or a district look such as 'riviera' / 'neon': see sceneLook). */
  theme: Track['theme'] | Look;
  trackId: Track['id'] | string;
  reduced: boolean;
  /** Lighter effects (settings.lightFx or the race's quality drop): fewer live particles. */
  light?: boolean;
}

type Theme = Track['theme'];
/** District looks that reuse a track theme's physics but get their own scenery. */
export type Look = Theme | 'riviera' | 'neon';
export const THEMES: readonly Look[] = ['scrap', 'suburb', 'foundry', 'coast', 'night', 'desert', 'summit', 'riviera', 'neon'];

/** The scenery for a track: its district's own look when it has one (the Azure Riviera's coast tracks, the Neon
 *  Skyline — the Skyline Run's expressway), else the track theme. Unknown themes fall back to a daytime palette, so a
 *  new track always draws. Visual only: the look never changes the race. */
export function sceneLook(theme: string, trackId?: string): Look {
  const district = trackId ? (TRACKS as Record<string, Track | undefined>)[trackId]?.district as string | undefined : undefined;
  if (theme === 'riviera' || district === 'riviera') return 'riviera';
  if (theme === 'neon' || district === 'neon' || trackId === 'skyline') return 'neon';
  return theme as Look;
}

export interface Pal {
  sky: [string, string, string]; // top, middle, horizon
  sun: string; sunGlow: string; sunY: number; sunR: number; moon?: boolean; stars?: boolean;
  cloud: string; ground: string; road: string; highway: string; fore: string; post: string; lights: number;
  /** Sun x as a fraction of the width (default 0.76). */
  sunX?: number;
  /** Aerial haze laid over distant layers (#rrggbb); defaults to the horizon sky colour. */
  haze?: string;
  /** Rim light on lit edges (rgba). */
  rim?: string;
}

/** Each area's palette: sky, stage light, ground, road and foreground — carried through the race scene. Tracks
 *  refine the sky and ground in their recipe (sceneryTracks.ts); the road and headlights stay per area. */
export const PALETTES: Record<Look, Pal> = {
  // Scrapyard Strip: a blazing violet-and-tangerine sunset over the yard
  scrap: { sky: ['#2a1640', '#a63d52', '#ffb04a'], sun: '#ffe08a', sunGlow: 'rgba(255,170,80,0.55)', sunY: 0.86, sunR: 0.075, cloud: 'rgba(255,150,120,0.35)', ground: '#5a3424', road: '#4a3f3a', highway: '#3d3f45', fore: '#24140e', post: '#3a2418', lights: 0.25 },
  // Maple Highway: a bright autumn afternoon
  suburb: { sky: ['#1f63c4', '#5fb0ee', '#ffe2a6'], sun: '#fff4c8', sunGlow: 'rgba(255,240,190,0.5)', sunY: 0.4, sunR: 0.05, cloud: 'rgba(255,255,255,0.85)', ground: '#4f8f3a', road: '#3f4147', highway: '#383b42', fore: '#20381c', post: '#f2efe6', lights: 0.35 },
  // Foundry Circuit: steel-blue dusk lit orange by the furnaces
  foundry: { sky: ['#0b1430', '#2f3f73', '#ff8a3d'], sun: '#ffd7a8', sunGlow: 'rgba(255,120,50,0.5)', sunY: 0.92, sunR: 0.06, cloud: 'rgba(120,110,150,0.45)', ground: '#262a36', road: '#34373e', highway: '#2f3238', fore: '#0d1017', post: '#38404e', lights: 0.85 },
  // Coastal Highway: turquoise sea, white cliffs, a warm late sun
  coast: { sky: ['#1b6fc0', '#6cc4f2', '#ffd8a0'], sun: '#fff2c2', sunGlow: 'rgba(255,230,170,0.55)', sunY: 0.72, sunR: 0.055, cloud: 'rgba(255,255,255,0.8)', ground: '#e2c487', road: '#45434a', highway: '#3c3f46', fore: '#1d3a2a', post: '#e9e4d8', lights: 0.3 },
  // Downtown Nights: violet sky, moon, neon
  night: { sky: ['#070718', '#25124a', '#6a1f6e'], sun: '#eef0ff', sunGlow: 'rgba(200,190,255,0.35)', sunY: 0.3, sunR: 0.032, moon: true, stars: true, cloud: 'rgba(120,80,170,0.35)', ground: '#140f24', road: '#1f1f2a', highway: '#25252f', fore: '#08070f', post: '#1d1a2c', lights: 1 },
  // Desert Proving Ground: cobalt sky over red mesas
  desert: { sky: ['#1857b8', '#5fb4ea', '#ffd59a'], sun: '#fff7d6', sunGlow: 'rgba(255,236,180,0.6)', sunY: 0.32, sunR: 0.06, cloud: 'rgba(255,255,255,0.6)', ground: '#d98a4e', road: '#5a4a40', highway: '#4d4440', fore: '#7a3a1e', post: '#5b3a24', lights: 0.2 },
  // Summit Gala: alpine blue, snowy peaks, the grand-finale gantry
  summit: { sky: ['#0d2f78', '#4b97e0', '#dff0ff'], sun: '#ffffff', sunGlow: 'rgba(255,255,255,0.55)', sunY: 0.35, sunR: 0.045, cloud: 'rgba(255,255,255,0.9)', ground: '#e8f1f8', road: '#363b47', highway: '#30353f', fore: '#1d3346', post: '#2d3b4c', lights: 0.4 },
  // Azure Riviera: a golden-hour Mediterranean — ultramarine sea, pastel villas, cypress and stone balustrades
  riviera: { sky: ['#2b4fa8', '#7fb6ea', '#ffd2a8'], sun: '#fff1c9', sunGlow: 'rgba(255,200,150,0.6)', sunY: 0.62, sunR: 0.06, cloud: 'rgba(255,236,228,0.8)', ground: '#c9b48a', road: '#44424b', highway: '#3b3c46', fore: '#2d4a32', post: '#efe6d2', lights: 0.35 },
  // Neon Skyline: a teal-to-magenta night above glass towers and holo billboards
  neon: { sky: ['#03101f', '#0f2f52', '#a0237a'], sun: '#ffd6f5', sunGlow: 'rgba(255,80,200,0.35)', sunY: 0.5, sunR: 0.03, moon: true, stars: true, cloud: 'rgba(80,40,120,0.3)', ground: '#0b0b1c', road: '#191a26', highway: '#1d1f2c', fore: '#05050c', post: '#141428', lights: 1 },
};
const palOf = (theme: string): Pal => PALETTES[theme as Look] ?? PALETTES.suburb;

/** Headlight strength for this area (night areas run full beams). */
export const sceneLights = (theme: string) => palOf(theme).lights;
/** Road surface colours for this area. */
export const roadColors = (theme: string) => { const p = palOf(theme); return { road: p.road, highway: p.highway }; };

// ---------------------------------------------------------------- tiles

export interface Layer { cv: HTMLCanvasElement; par: number; top: number; w: number; emit: Emit[] }
interface Built { key: string; pal: Pal; sky: HTMLCanvasElement; cloud: HTMLCanvasElement; clouds: HTMLCanvasElement[]; layers: Layer[]; fore: Layer | null; recipe: Recipe; live: { after: number; draw: (L: LiveCtx) => void }[] }
let built: Built | null = null;

function canvas(w: number, h: number) {
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.ceil(w)); cv.height = Math.max(1, Math.ceil(h));
  return cv;
}

function blitLayer(ctx: C2, L: Layer, scroll: number) {
  // whole device pixels: an integer offset is a straight copy (no resampling of a screen-sized bitmap)
  const off = Math.round(((scroll * L.par) % L.w + L.w) % L.w);
  const top = Math.round(L.top);
  ctx.drawImage(L.cv, -off, top);
  if (L.w - off < ctx.canvas.width) ctx.drawImage(L.cv, L.w - off, top);
}

/** The race HUD's standings and progress bar sit over the top ~170 CSS px. On short screens the landmarks reach up
 *  there, so a soft darkening is baked into the sky and into every tile that reaches that high (only over what the
 *  tile painted), which keeps the HUD text readable at no per-frame cost. `c` draws in screen rows. */
function hudScrim(c: C2, v: SceneView, w: number, onlyPainted: boolean) {
  const h = Math.min(v.horizon, 170 * v.dpr);
  if (h < 8) return;
  // stronger when the horizon itself is high on the screen (little sky between the HUD and the scenery)
  const a = v.horizon < 220 * v.dpr ? 0.42 : 0.3;
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, `rgba(0,0,16,${a})`); g.addColorStop(0.6, `rgba(0,0,16,${a * 0.55})`); g.addColorStop(1, 'rgba(0,0,16,0)');
  c.save();
  if (onlyPainted) c.globalCompositeOperation = 'source-atop';
  c.fillStyle = g; c.fillRect(0, 0, w, h);
  c.restore();
}

function buildSky(v: SceneView, pal: Pal): HTMLCanvasElement {
  const { W, horizon, dpr } = v;
  const cv = canvas(W, horizon + 2);
  const c = cv.getContext('2d')!;
  const g = c.createLinearGradient(0, 0, 0, horizon);
  g.addColorStop(0, pal.sky[0]); g.addColorStop(0.55, pal.sky[1]); g.addColorStop(1, pal.sky[2]);
  c.fillStyle = g; c.fillRect(0, 0, W, horizon + 2);
  if (pal.stars) {
    for (let k = 0; k < 90; k++) {
      const x = hash(k + 3) * W, y = hash(k * 3.1 + 9) * horizon * 0.75;
      c.fillStyle = `rgba(255,255,255,${0.25 + hash(k * 5.7) * 0.6})`;
      const s = (hash(k * 1.9) > 0.9 ? 2 : 1) * dpr;
      c.fillRect(x, y, s, s);
    }
  }
  const sx = W * (pal.sunX ?? 0.76), sy = horizon * pal.sunY, sr = Math.min(W, horizon * 3) * pal.sunR;
  const glow = c.createRadialGradient(sx, sy, sr * 0.5, sx, sy, sr * 5);
  glow.addColorStop(0, pal.sunGlow); glow.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = glow; c.fillRect(0, 0, W, horizon + 2);
  disc(c, sx, sy, sr, pal.sun);
  if (pal.moon) disc(c, sx + sr * 0.35, sy - sr * 0.2, sr * 0.85, pal.sky[1]);
  if (v.theme === 'scrap') {
    // sunset bands across the sun
    c.fillStyle = pal.sky[2];
    for (let k = 0; k < 4; k++) c.fillRect(sx - sr * 1.2, sy + sr * (0.1 + k * 0.22), sr * 2.4, sr * (0.05 + k * 0.025));
  }
  // a low bright band of haze along the horizon (light scattering toward the sun)
  const band = c.createLinearGradient(0, horizon - 40 * dpr, 0, horizon + 2);
  band.addColorStop(0, 'rgba(255,255,255,0)'); band.addColorStop(1, 'rgba(255,255,255,0.16)');
  c.fillStyle = band; c.fillRect(0, horizon - 40 * dpr, W, 42 * dpr);
  skyLight(c, v, pal, sx, sy, sr);
  hudScrim(c, v, W, false);
  return cv;
}
/** Each route's light, baked into the sky (1.16): shafts of light from a low or high sun, a lit city's glow dome over
 *  the horizon at night, and a warmer horizon on the sun's side. */
function skyLight(c: C2, v: SceneView, pal: Pal, sx: number, sy: number, sr: number) {
  const { W, horizon: hz } = v;
  const mood = moodOf(pal);
  c.save();
  if (mood === 'night') {
    // the city's light on the haze: a wide low dome in the horizon colour
    c.translate(W * 0.5, hz); c.scale(1, 0.42);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, W * 0.9);
    g.addColorStop(0, hexA(mix2(pal.sky[2], '#ffffff', 0.15), 0.42)); g.addColorStop(0.5, hexA(pal.sky[2], 0.16)); g.addColorStop(1, hexA(pal.sky[2], 0));
    c.fillStyle = g; c.fillRect(-W, -W, W * 2, W * 2);
  } else {
    // sun shafts: faint wedges fanning from the sun (longer and warmer when it is low)
    const low = mood === 'low';
    c.globalCompositeOperation = 'lighter';
    const n = low ? 9 : 6, len = Math.max(W, hz) * (low ? 1.1 : 0.8);
    for (let k = 0; k < n; k++) {
      const a0 = (low ? Math.PI * 0.55 : Math.PI * 0.35) + (k / n) * Math.PI * (low ? 0.9 : 1.3) + (hash(k * 3.3) - 0.5) * 0.12;
      const wdt = 0.025 + hash(k * 7.1) * 0.035;
      const g = c.createRadialGradient(sx, sy, sr, sx, sy, len);
      g.addColorStop(0, `rgba(255,236,190,${low ? 0.085 : 0.05})`); g.addColorStop(1, 'rgba(255,236,190,0)');
      c.fillStyle = g;
      c.beginPath(); c.moveTo(sx, sy);
      c.lineTo(sx + Math.cos(a0 - wdt) * len, sy + Math.sin(a0 - wdt) * len);
      c.lineTo(sx + Math.cos(a0 + wdt) * len, sy + Math.sin(a0 + wdt) * len);
      c.fill();
    }
    c.globalCompositeOperation = 'source-over';
    // the sun's side of the horizon runs warmer
    const g = c.createLinearGradient(0, 0, W, 0);
    const warm = low ? 0.16 : 0.08, sf = Math.max(0, Math.min(1, sx / W));
    g.addColorStop(0, `rgba(255,190,120,${sf < 0.5 ? warm : 0})`); g.addColorStop(sf, `rgba(255,190,120,${warm})`); g.addColorStop(1, `rgba(255,190,120,${sf >= 0.5 ? warm : 0})`);
    c.fillStyle = g; c.fillRect(0, hz * 0.55, W, hz * 0.45 + 2);
  }
  c.restore();
}
const disc = (c: C2, x: number, y: number, r: number, fill: string) => { c.fillStyle = fill; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); };

/** The route's light on everything a layer painted (baked once, free per frame): a low sun warms the tops of
 *  things, a daytime sun a little; at night the street lights the lower storeys from below. */
function grade(c: C2, pal: Pal, w: number, top: number, bottom: number) {
  const mood = moodOf(pal);
  const g = c.createLinearGradient(0, top, 0, bottom);
  if (mood === 'night') { g.addColorStop(0, 'rgba(255,170,90,0)'); g.addColorStop(0.6, 'rgba(255,170,90,0)'); g.addColorStop(1, 'rgba(255,170,90,0.12)'); }
  else { const a = mood === 'low' ? 0.16 : 0.05; g.addColorStop(0, `rgba(255,170,80,${a})`); g.addColorStop(1, 'rgba(255,170,80,0)'); }
  c.save(); c.globalCompositeOperation = 'source-atop'; c.fillStyle = g; c.fillRect(0, top, w, bottom - top); c.restore();
}

/** Run the track's recipe: paint each parallax layer once into a seamlessly repeating tile. */
function buildLayers(v: SceneView, pal: Pal, recipe: Recipe) {
  const { W, H, horizon: hz, roadTop: rt, roadBot: rb, dpr: u } = v;
  const layers: Layer[] = [];
  let fore: Layer | null = null;
  const live: Built['live'] = [];
  const rim = pal.rim ?? 'rgba(255,236,200,0.5)';
  const mk = (c: C2): Kit => ({ c, u, rim, shadow: 'rgba(0,0,0,0.22)' });
  const paintTile = (w: number, top: number, bottom: number, par: number, paint: Parameters<RecipeBuilder['layer']>[3], density = 1): Layer => {
    const cv = canvas(w, bottom - top);
    const c = cv.getContext('2d')!;
    c.translate(0, -top);
    const emit: Emit[] = [];
    // items wrap across the tile edge; a copy that cannot reach the tile (the widest prop spans ±220 px) is skipped
    const M = 230 * u;
    const place = (n0: number, fn: (x: number, r: number, k: number) => void, seed = 0) => {
      const n = n0 > 1 ? Math.max(1, Math.round(n0 * density)) : n0;
      for (let k = 0; k < n; k++) {
        const r = hash(k * 7.3 + seed * 13.7 + 1);
        const x = ((k + 0.5 + (r - 0.5) * 0.6) / n) * w;
        for (const o of [-w, 0, w]) if (x + o > -M && x + o < w + M) fn(x + o, r, k);
      }
    };
    paint({
      c, k: mk(c), w, place,
      at: (frac, fn) => { for (const o of [-w, 0, w]) if (frac * w + o > -M && frac * w + o < w + M) fn(frac * w + o); },
      emit: (e) => { if (e.x >= 0 && e.x < w) emit.push(e); },
      text: (t, x, y, bw, bh, col, maxPx, weight = 900) => signText(c, t, x, y, bw, bh, Math.min(3 * u, bh * 0.18), col, maxPx, weight, "'Saira Semi Condensed', system-ui, sans-serif"),
    });
    grade(c, pal, w, top, bottom);
    if (top < 170 * u) hudScrim(c, v, w, true);
    return { cv, par, top, w, emit };
  };
  const B: RecipeBuilder = {
    W, H, u, hz, rt, rb, span: rt - hz, trackId: String(v.trackId), look: v.theme as Look, pal,
    layer: (par, top, bottom, paint, widthMul = 1.6, density = 1) => { layers.push(paintTile(Math.ceil(W * widthMul), Math.max(0, Math.floor(top)), Math.ceil(bottom), par, paint, density)); },
    fore: (paint) => {
      const fh = H - rb + 8 * u;
      if (fh > 2) fore = paintTile(Math.ceil(W * 1.4), rb, rb + fh, 1.1, (P) => { P.c.fillStyle = pal.fore; P.c.fillRect(0, rb, P.w + 2, fh); paint(P); });
    },
    live: (draw) => { live.push({ after: layers.length - 1, draw }); },
  };
  recipe.build(B);
  return { layers, fore: fore as Layer | null, live };
}

function ensure(v: SceneView): Built {
  const key = [v.theme, v.trackId, v.W, v.H, Math.round(v.horizon), Math.round(v.roadTop), Math.round(v.roadBot), v.dpr].join('|');
  if (built?.key === key) return built;
  const recipe = recipeFor(String(v.trackId), v.theme as Look);
  const pal: Pal = { ...palOf(v.theme), ...(recipe.pal ?? {}) };
  const sky = buildSky(v, pal);
  const { layers, fore, live } = buildLayers(v, pal, recipe);
  built = { key, pal, sky, cloud: cloudSprite(pal, v.dpr), clouds: [], layers, fore, recipe, live };
  return built;
}

// ---------------------------------------------------------------- live motion (flat fills only)

function drift(x: number, span: number) { return ((x % span) + span) % span; }

/** Parallax position: the camera's world x at the base zoom (the race camera's own reference scale), so drama zooms
 *  and the pack-framing zoom never slide the scenery sideways. */
function sceneScroll(v: SceneView) {
  const ref = Math.min(v.W * 0.42, v.H * 0.27) / 4.3;
  return v.camX * ref;
}

/** One cloud, painted once per build at its largest scale (three overlapping translucent puffs), then blitted. */
const CLOUD_S = 1.4;
function cloudSprite(pal: Pal, u: number) {
  const s = CLOUD_S * u;
  const cv = canvas(94 * s, 30 * s);
  const c = cv.getContext('2d')!;
  c.translate(47 * s, 20 * s);
  c.fillStyle = pal.cloud;
  c.beginPath(); c.ellipse(0, 0, 46 * s, 9 * s, 0, 0, 7); c.fill();
  c.beginPath(); c.ellipse(16 * s, -8 * s, 24 * s, 11 * s, 0, 0, 7); c.fill();
  c.beginPath(); c.ellipse(-14 * s, -5 * s, 18 * s, 8 * s, 0, 0, 7); c.fill();
  return cv;
}

function clouds(v: SceneView, b: Built, scroll: number) {
  const { ctx, W, horizon: hz, dpr: u, t } = v;
  const n = b.recipe.clouds ?? 4;
  if (!n) return;
  const sp = b.cloud;
  for (let k = 0; k < n; k++) {
    const span = W * 1.6;
    const x = drift(k * span / n - scroll * 0.02 - t * 8 * u, span) - W * 0.3;
    const y = hz * (0.2 + 0.13 * (k % 3));
    // each cloud is pre-scaled once and blitted at whole pixels (a scaled blit every frame cost ~0.6 ms per cloud
    // on a 4× slowed phone)
    let cv = b.clouds[k];
    if (!cv) {
      const f = (0.8 + hash(k) * 0.6) / CLOUD_S;
      cv = b.clouds[k] = canvas(sp.width * f, sp.height * f);
      cv.getContext('2d')!.drawImage(sp, 0, 0, cv.width, cv.height);
    }
    ctx.drawImage(cv, Math.round(x - cv.width / 2), Math.round(y - cv.height * (20 / 30)));
  }
}

function liveCtx(v: SceneView, b: Built, scroll: number): LiveCtx {
  return { ctx: v.ctx, W: v.W, u: v.dpr, hz: v.horizon, rt: v.roadTop, rb: v.roadBot, span: v.roadTop - v.horizon, t: v.reduced ? 0 : v.t, scroll, light: !!v.light, still: v.reduced, pal: b.pal };
}

function emitters(L: LiveCtx, layer: Layer) {
  if (!layer.emit.length) return;
  const { W, u } = L;
  const off = ((L.scroll * layer.par) % layer.w + layer.w) % layer.w;
  for (const e of layer.emit) {
    if (L.still && PARTICLE_KINDS.has(e.k)) continue;
    for (const base of [-off, layer.w - off]) {
      const x = e.x + base;
      if (x < -(e.reach ?? 70) * u || x > W + (e.reach ?? 70) * u) continue;
      drawEmitter(L, e, x);
    }
  }
}

// ---------------------------------------------------------------- public draw calls

/** Sky, sun or moon, clouds, far landmarks, the ground band and the verge up to the road. */
export function drawBackdrop(v: SceneView) {
  const b = ensure(v);
  const { ctx } = v;
  const scroll = sceneScroll(v);
  ctx.drawImage(b.sky, 0, 0);
  // the ground band under every layer (the canvas is not cleared between frames)
  ctx.fillStyle = b.pal.ground;
  ctx.fillRect(0, v.horizon, v.W, v.roadTop - v.horizon + 1);
  if (!v.reduced) clouds(v, b, scroll);
  const L = liveCtx(v, b, scroll);
  for (const m of b.live) if (m.after < 0 && !v.reduced) m.draw(L);
  for (let i = 0; i < b.layers.length; i++) {
    blitLayer(ctx, b.layers[i], scroll);
    emitters(L, b.layers[i]);
    if (!v.reduced) for (const m of b.live) if (m.after === i) m.draw(L);
  }
}

/** Drawn on top of the road surface, under the cars (e.g. wet-street reflections). */
export function drawRoadDressing(v: SceneView) {
  const { ctx, W, roadTop, roadBot, theme, dpr: u, reduced } = v;
  const scroll = v.camX * v.ppm; // road marks move with the road itself
  if (apexRoadDressing(String(v.trackId), { ctx, W, roadTop, roadBot, dpr: u, reduced, t: v.t, scroll })) { /* 1.29 an Apex Frontier course: its own dressing */ }
  else if ((theme === 'night' || theme === 'neon') && !reduced) {
    // wet street: long smeared reflections of the neon signs, moving with the near layer
    for (let k = 0; k < 6; k++) {
      const x = drift(k * 233 * u - scroll * 0.32, W + 200 * u) - 100 * u;
      ctx.fillStyle = theme === 'neon' ? ['rgba(255,47,180,0.16)', 'rgba(47,243,255,0.14)', 'rgba(176,123,255,0.12)'][k % 3] : ['rgba(255,63,164,0.12)', 'rgba(56,225,255,0.1)', 'rgba(255,210,63,0.09)'][k % 3];
      ctx.fillRect(x, roadTop + 4 * u, 14 * u, roadBot - roadTop - 8 * u);
    }
  } else if (theme === 'desert' || theme === 'summit' || theme === 'coast') {
    // drifted sand or snow along the road edges
    ctx.fillStyle = theme === 'summit' ? 'rgba(240,246,252,0.55)' : theme === 'coast' ? 'rgba(240,220,170,0.35)' : 'rgba(230,160,100,0.4)';
    for (let k = 0; k < 8; k++) {
      const x = drift(k * 157 * u - scroll, W + 160 * u) - 80 * u;
      ctx.beginPath(); ctx.ellipse(x, roadTop + 2 * u, 40 * u, 4 * u, 0, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.ellipse(x + 60 * u, roadBot - 2 * u, 30 * u, 3 * u, 0, 0, 7); ctx.fill();
    }
  } else if (theme === 'scrap' || theme === 'foundry') {
    // oil stains and grit on the yard concrete
    ctx.fillStyle = theme === 'scrap' ? 'rgba(10,8,8,0.25)' : 'rgba(5,6,10,0.25)';
    for (let k = 0; k < 5; k++) {
      const x = drift(k * 211 * u - scroll, W + 200 * u) - 100 * u;
      ctx.beginPath(); ctx.ellipse(x, roadTop + (roadBot - roadTop) * (0.2 + hash(k) * 0.6), 18 * u, 5 * u, 0, 0, 7); ctx.fill();
    }
  }
  drawRoadside(v);
}

// ---------------------------------------------------------------- road light and trackside at road speed (1.16)
//
// Each route's light (time of day) reaches the road: a sky-tinted sheen on the far lanes and a darker near edge, a
// soft glare under a low sun, pole shadows cast away from the sun, and pools of lamplight at night. Poles, lamps and
// masts stand at the far kerb in world metres, so they pass at the road's own speed in front of the slower parallax
// layers: that difference is what reads as speed and scale. Every sprite is painted once per track and size; a frame
// draws a handful of small blits (2–4 poles, 3–5 kerb posts) plus two thin gradient bands.

type Mood = 'day' | 'low' | 'night';
type PoleKind = 'flood' | 'utility' | 'telegraph' | 'lamp' | 'neon' | 'lantern' | 'snow';

/** The trackside furniture and how it is lit, per route (falling back on the area look). */
const SIDE: Record<string, { pole: PoleKind; every: number; post: string; lit?: string; wires?: boolean }> = {
  scrapyard: { pole: 'flood', every: 20, post: 'hazard', lit: '#ffcf7a' },
  maple: { pole: 'utility', every: 18, post: '#f2efe6', wires: true },
  foundry: { pole: 'flood', every: 18, post: 'hazard', lit: '#ff9a4a' },
  harbor: { pole: 'lantern', every: 17, post: '#2c3a48' },
  cliffs: { pole: 'utility', every: 19, post: '#f2efe6', wires: true },
  coast: { pole: 'lantern', every: 18, post: '#f2efe6' },
  downtown: { pole: 'lamp', every: 18, post: '#cfd2da', lit: '#ffd59a' },
  bridge: { pole: 'lamp', every: 18, post: '#cfd2da', lit: '#ffb35a' },
  skyline: { pole: 'neon', every: 18, post: '#38e1ff', lit: '#38e1ff' },
  dunes: { pole: 'telegraph', every: 22, post: '#f4f1ea', wires: true },
  canyon: { pole: 'telegraph', every: 20, post: '#f4f1ea', wires: true },
  mesa: { pole: 'telegraph', every: 23, post: '#f4f1ea', wires: true },
  airstrip: { pole: 'flood', every: 24, post: 'hazard' },
  pass: { pole: 'snow', every: 14, post: '#ff6a2a' },
  summit: { pole: 'snow', every: 14, post: '#ff6a2a' },
  corniche: { pole: 'lantern', every: 16, post: '#efe6d2' },
  port: { pole: 'lantern', every: 16, post: '#efe6d2' },
  grand: { pole: 'lantern', every: 14, post: '#efe6d2', lit: '#ffd59a' },
  esplanade: { pole: 'lantern', every: 16, post: '#efe6d2' },
  causeway: { pole: 'lantern', every: 18, post: '#efe6d2', lit: '#ffcfa8' },
  overpass: { pole: 'neon', every: 18, post: '#ff2fb4', lit: '#ff5fd0' }, // 1.23 Neon Skyline
  docklands: { pole: 'flood', every: 20, post: 'hazard', lit: '#7ff0ff' },
  // 1.29 the Apex Frontier (sceneryApex.ts)
  ironwall: { pole: 'lamp', every: 22, post: '#e6e3dc' },
  caldera: { pole: 'flood', every: 20, post: 'hazard', lit: '#ff9a4a' },
  icerun: { pole: 'snow', every: 14, post: '#ff6a2a' },
  gantry: { pole: 'flood', every: 20, post: 'hazard', lit: '#ffd59a' },
  crawler: { pole: 'flood', every: 24, post: 'hazard', lit: '#cfe2ff' },
};
const SIDE_LOOK: Record<string, string> = { scrap: 'scrapyard', suburb: 'maple', foundry: 'foundry', coast: 'coast', night: 'downtown', desert: 'canyon', summit: 'summit', riviera: 'corniche', neon: 'skyline' };
export const sideOf = (trackId: string, look: string) => SIDE[trackId] ?? SIDE[SIDE_LOOK[look] ?? 'maple'] ?? SIDE.maple;

/** The route's light: night (moon or stars), a low sun (golden hour or sunset), or day. */
export function moodOf(pal: Pal): Mood { return pal.moon || pal.stars ? 'night' : pal.sunY >= 0.6 ? 'low' : 'day'; }

interface Side {
  pole: HTMLCanvasElement; foot: HTMLCanvasElement | null; ax: number; ay: number; top: number; every: number;
  /** The plain shaft between head and foot (sprite rows y0..y1, x relative to the foot), drawn as a fill. */
  shaft: { x: number; w: number; col: string; hi?: string; y0: number; y1: number; rails?: boolean } | null;
  post: HTMLCanvasElement; postEvery: number;
  pool: string | null; glare: string | null; sheen: string[]; sheenH: number;
  shadowDx: number; shadowA: number; wires: string | null; length: number;
}
const sides = new WeakMap<Built, Side>();

const hexA = (hex: string, a: number) => {
  const n = parseInt(hex.slice(1, 7), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

function buildSide(v: SceneView, b: Built): Side {
  const { dpr: u, roadTop: rt, roadBot: rb, horizon: hz } = v;
  const pal = b.pal;
  const mood = moodOf(pal);
  const cfg = sideOf(String(v.trackId), String(v.theme));
  const lit = cfg.lit && mood !== 'day' ? cfg.lit : null;
  // pole height: up past the horizon (scale against the far layers), clear of the HUD at the top
  const ph = Math.min(150 * u, Math.max(36 * u, rt - 150 * u), (rt - hz) * 1.7); // tops stay under the progress bar on short phones
  // sprite bounds per kind (a tight sprite keeps each blit small)
  const reach = { flood: [28, 28], utility: [16, 16], telegraph: [16, 16], lamp: [6, 46], neon: [6, 46], lantern: [20, 20], snow: [4, 16] }[cfg.pole];
  const pw = (reach[0] + reach[1]) * u, padTop = 26 * u;
  const pole = canvas(pw, ph + padTop + 2 * u);
  const c = pole.getContext('2d')!;
  const ax = reach[0] * u, base = ph + padTop; // the pole's foot inside the sprite
  const rect = (x: number, y: number, w: number, h: number, f: string) => { c.fillStyle = f; c.fillRect(x, y, w, h); };
  const top = base - ph;
  const glowAt = (x: number, y: number, r: number, col: string, a: number) => {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, hexA(col, a)); g.addColorStop(1, hexA(col, 0));
    c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
  };
  // the shaft between the head and the foot is drawn as one flat fill each frame; only the head and foot are blitted
  let shaft: Side['shaft'] = null;
  switch (cfg.pole) {
    case 'flood': {
      // a slim lattice mast with a bank of floodlights
      const mc = mood === 'night' ? '#2a2c34' : '#4a4d55';
      rect(ax - 2 * u, top + 8 * u, 4 * u, ph - 8 * u, mc);
      c.strokeStyle = mc; c.lineWidth = 0.8 * u; c.beginPath();
      for (let y = top + 14 * u; y < base - 6 * u; y += 9 * u) { c.moveTo(ax - 4 * u, y); c.lineTo(ax + 4 * u, y + 9 * u); c.moveTo(ax + 4 * u, y); c.lineTo(ax - 4 * u, y + 9 * u); }
      c.stroke();
      rect(ax - 4 * u, top + 8 * u, 1 * u, ph - 8 * u, mc); rect(ax + 3 * u, top + 8 * u, 1 * u, ph - 8 * u, mc);
      rect(ax - 13 * u, top, 26 * u, 10 * u, '#2b2f38');
      for (let k = 0; k < 3; k++) rect(ax - 11 * u + k * 8 * u, top + 2 * u, 6 * u, 5 * u, lit ?? '#c9ccd2');
      if (lit) glowAt(ax, top + 5 * u, 26 * u, lit, 0.45);
      shaft = { x: -1.5 * u, w: 3 * u, col: mc, y0: top + 32 * u, y1: base - 3 * u, rails: true };
      break;
    }
    case 'utility':
    case 'telegraph': {
      const wood = cfg.pole === 'utility' ? '#6b4a32' : '#7a5636';
      rect(ax - 2.2 * u, top, 4.4 * u, ph, wood);
      rect(ax - 2.2 * u, top, 1.2 * u, ph, mix2(wood, '#ffffff', 0.18));
      rect(ax - 14 * u, top + 6 * u, 28 * u, 3 * u, wood);
      if (cfg.pole === 'utility') rect(ax - 10 * u, top + 16 * u, 20 * u, 2.4 * u, wood);
      for (const dx of [-12, -5, 5, 12]) rect(ax + dx * u - 1 * u, top + 3 * u, 2 * u, 3.4 * u, '#d9e2ea');
      if (cfg.pole === 'utility') { rect(ax + 3 * u, top + 24 * u, 7 * u, 10 * u, '#8f969e'); rect(ax + 3 * u, top + 24 * u, 7 * u, 1.4 * u, '#b8bec5'); }
      shaft = { x: -2.2 * u, w: 4.4 * u, col: wood, hi: mix2(wood, '#ffffff', 0.18), y0: top + 36 * u, y1: base - 2 * u };
      break;
    }
    case 'lamp':
    case 'neon': {
      const pc = '#20222b';
      rect(ax - 1.8 * u, top + 4 * u, 3.6 * u, ph - 4 * u, pc);
      rect(ax - 3 * u, base - 10 * u, 6 * u, 10 * u, pc);
      c.strokeStyle = pc; c.lineWidth = 2.4 * u;
      c.beginPath(); c.moveTo(ax, top + 8 * u); c.quadraticCurveTo(ax, top, ax + 12 * u, top); c.lineTo(ax + 22 * u, top); c.stroke();
      const lc = lit ?? '#ffe6a8';
      if (cfg.pole === 'neon') rect(ax + 10 * u, top - 1 * u, 16 * u, 3 * u, lc);
      else { rect(ax + 12 * u, top + 1 * u, 12 * u, 3.2 * u, lc); }
      glowAt(ax + 18 * u, top + 3 * u, 24 * u, lc, 0.55);
      shaft = { x: -1.8 * u, w: 3.6 * u, col: pc, hi: cfg.pole === 'neon' ? '#ff2fb4' : undefined, y0: top + 28 * u, y1: base - 11 * u }; // neon: a magenta tube up the pole
      break;
    }
    case 'lantern': {
      // a cast-iron promenade lamp: a fluted post and a lantern head (lit at dusk)
      const pc = cfg.post === '#2c3a48' ? '#2c3a48' : '#2a2f2a';
      const lh = ph * 0.78, t2 = base - lh;
      rect(ax - 1.6 * u, t2 + 8 * u, 3.2 * u, lh - 8 * u, pc);
      rect(ax - 3.5 * u, base - 12 * u, 7 * u, 12 * u, pc); rect(ax - 4.5 * u, base - 3 * u, 9 * u, 3 * u, pc);
      rect(ax - 3 * u, t2 + lh * 0.45, 6 * u, 2 * u, pc);
      rect(ax - 4 * u, t2, 8 * u, 9 * u, pc);
      rect(ax - 2.6 * u, t2 + 1.4 * u, 5.2 * u, 6 * u, lit ?? '#f4ecd0');
      c.fillStyle = pc; c.beginPath(); c.moveTo(ax - 5 * u, t2); c.lineTo(ax + 5 * u, t2); c.lineTo(ax, t2 - 5 * u); c.fill();
      if (lit) glowAt(ax, t2 + 4 * u, 18 * u, lit, 0.5);
      shaft = { x: -1.6 * u, w: 3.2 * u, col: pc, y0: t2 + 23 * u, y1: base - 13 * u };
      break;
    }
    case 'snow': {
      // a red-and-white snow pole with a small pennant
      const sh = ph * 0.6, t2 = base - sh;
      for (let y = t2, k = 0; y < base; y += 7 * u, k++) rect(ax - 1.6 * u, y, 3.2 * u, Math.min(7 * u, base - y), k % 2 ? '#f4f6fa' : '#e0322a');
      c.fillStyle = '#ff6a2a'; c.beginPath(); c.moveTo(ax + 1.6 * u, t2); c.lineTo(ax + 13 * u, t2 + 4 * u); c.lineTo(ax + 1.6 * u, t2 + 8 * u); c.fill();
      break;
    }
  }
  // split the tall sprite: head (down to the shaft) and foot (from the shaft's end); a snow pole stays whole
  let head = pole, foot: HTMLCanvasElement | null = null;
  if (shaft) {
    const sh = shaft as NonNullable<Side['shaft']>;
    sh.y0 = Math.ceil(sh.y0); sh.y1 = Math.floor(sh.y1);
    head = canvas(pole.width, sh.y0);
    head.getContext('2d')!.drawImage(pole, 0, 0);
    foot = canvas(pole.width, pole.height - sh.y1);
    foot.getContext('2d')!.drawImage(pole, 0, -sh.y1);
  }
  // the kerb post: a short delineator (hazard stripes, a reflector that glows at night)
  const post = canvas(8 * u, 16 * u);
  const pc2 = post.getContext('2d')!;
  if (cfg.post === 'hazard') { for (let k = 0; k < 4; k++) { pc2.fillStyle = k % 2 ? '#1b1b1f' : '#f2b21c'; pc2.fillRect(2 * u, 4 * u + k * 3 * u, 4 * u, 3 * u); } }
  else { pc2.fillStyle = cfg.post; pc2.fillRect(2.5 * u, 3 * u, 3 * u, 13 * u); pc2.fillStyle = 'rgba(0,0,0,0.25)'; pc2.fillRect(4.5 * u, 3 * u, 1 * u, 13 * u); }
  pc2.fillStyle = mood === 'night' ? '#ffb347' : '#e0322a'; pc2.fillRect(2.5 * u, 4 * u, 3 * u, 2.2 * u);
  if (mood === 'night') { pc2.fillStyle = 'rgba(255,179,71,0.35)'; pc2.fillRect(0, 2 * u, 8 * u, 6 * u); }
  // the light on the road: far-lane sheen toward the sky's horizon colour, a darker near edge
  const roadH = Math.max(4, rb - rt);
  const sheenA = mood === 'night' ? 0.1 : mood === 'low' ? 0.16 : 0.12;
  const sheen = [1, 0.45].map((f) => hexA(pal.haze ?? pal.sky[2], +(sheenA * f).toFixed(3)));
  const sheenH = Math.ceil(roadH * 0.075);
  // a low sun glares off the far lanes under it; lamps leave pools of light
  const glare = mood === 'low' ? hexA(mix2(pal.sun, '#ffd08a', 0.4), 0.16) : null;
  const pool = lit && mood === 'night' ? hexA(lit, 0.09) : null; // pools only read at night
  // shadows fall away from the sun, longer when it is low
  const sunX = pal.sunX ?? 0.76;
  const shadowDx = mood === 'night' ? 0 : -(sunX - 0.5) * 2 * roadH * (mood === 'low' ? 0.7 : 0.3);
  const T = (TRACKS as Record<string, Track | undefined>)[String(v.trackId)];
  return {
    pole: head, foot, shaft, ax, ay: base, top: padTop, every: cfg.every, post, postEvery: 9, pool, glare, sheen, sheenH,
    shadowDx, shadowA: mood === 'low' ? 0.13 : 0.09, wires: cfg.wires ? (mood === 'night' ? 'rgba(20,20,30,0.7)' : 'rgba(30,26,24,0.55)') : null,
    length: T ? T.segments.reduce((a, s) => a + s.length, 0) : Infinity,
  };
}
const mix2 = (a: string, b: string, t: number) => {
  const p = (h: string) => { const n = parseInt(h.slice(1, 7), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const A = p(a), B2 = p(b);
  return `#${A.map((x, i) => Math.round(x + (B2[i] - x) * t).toString(16).padStart(2, '0')).join('')}`;
};

/** Road light, lamp pools, pole shadows, kerb posts and poles, in world metres at the road's own speed. */
function drawRoadside(v: SceneView) {
  const b = ensure(v);
  let s = sides.get(b);
  if (!s) { s = buildSide(v, b); sides.set(b, s); }
  const { ctx, W, roadTop: rt, roadBot: rb, camX, ppm, dpr: u } = v;
  const roadH = rb - rt;
  const rich = !v.light; // lighter effects (the setting, or the race's own quality drop on a slow phone): poles only
  // the far-lane sheen in two flat steps (solid fills raster far cheaper than a blended image on slow phones)
  if (rich) for (let k = 0; k < s.sheen.length; k++) { ctx.fillStyle = s.sheen[k]; ctx.fillRect(0, rt + k * s.sheenH, W, s.sheenH); }
  if (s.glare && rich) {
    // a low sun's glare streak on the far lane under it: two thin flat ellipses (cheap to fill, unlike a blended sprite)
    const gx = W * (b.pal.sunX ?? 0.76);
    ctx.fillStyle = s.glare;
    ctx.beginPath(); ctx.ellipse(gx, rt + roadH * 0.035, W * 0.34, roadH * 0.03, 0, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.ellipse(gx, rt + roadH * 0.03, W * 0.16, roadH * 0.016, 0, 0, 7); ctx.fill();
  }
  const metres = W / ppm;
  // the surface: resurfaced patches and joints in world metres, so the tarmac itself streams past at speed
  const SE = 5, laneH = roadH / 4;
  for (let m = Math.floor(camX / SE) * SE; m < camX + metres + SE; m += SE) {
    const r = hash(m * 0.37 + 11);
    if (r < 0.55) continue;
    const x0 = (m - camX) * ppm;
    if (r > 0.86) { ctx.fillStyle = 'rgba(0,0,0,0.13)'; ctx.fillRect(x0, rt, Math.max(1, 1.3 * u), roadH); continue; }
    if (!rich) continue;
    const lane = Math.floor(hash(m * 1.7 + 3) * 4), len = (1 + hash(m * 2.9) * 2.2) * ppm;
    ctx.fillStyle = r > 0.62 ? 'rgba(0,0,0,0.075)' : 'rgba(255,255,255,0.035)';
    ctx.fillRect(x0, rt + lane * laneH + laneH * (0.2 + hash(m * 4.1) * 0.3), len, laneH * 0.32);
  }
  // kerb posts (every postEvery m), skipping the start and finish lines
  const pe = s.postEvery;
  const pw = s.post.width, phh = s.post.height;
  for (let m = Math.floor(camX / pe) * pe; m < camX + metres + pe; m += pe) {
    if (Math.abs(m) < 6 || Math.abs(m - s.length) < 8) continue;
    ctx.drawImage(s.post, Math.round((m - camX) * ppm - pw / 2), Math.round(rt - phh + 1 * u));
  }
  // poles: shadow and light pool on the road, then the pole (they stand on the far kerb)
  const E = s.every;
  const pad = s.pole.width / ppm + 2; // (the head is as wide as the whole sprite)
  let prevTop: [number, number] | null = null;
  const wireY = s.top + 5 * u - s.ay; // the crossarm, relative to the foot
  const shade = new Path2D(), wires = new Path2D(), pools = new Path2D();
  for (let m = Math.floor((camX - pad) / E) * E; m < camX + metres + pad; m += E) {
    if (Math.abs(m) < 14 || Math.abs(m - s.length) < 16 || m < -40) { prevTop = null; continue; }
    const x = Math.round((m - camX) * ppm);
    if (s.pool && rich) { pools.ellipse(x + 16 * u, rt + roadH * 0.07, 46 * u, roadH * 0.1, 0, 0, 7); pools.closePath(); }
    if (s.shadowDx && rich) {
      // a short shadow across the far lanes (the pole stands on the far kerb)
      shade.moveTo(x - 2.5 * u, rt); shade.lineTo(x + 2.5 * u, rt); shade.lineTo(x + 4 * u + s.shadowDx, rt + roadH * 0.38); shade.lineTo(x - 4 * u + s.shadowDx, rt + roadH * 0.38); shade.closePath();
    }
    if (s.wires) {
      for (const dx of [-12, 12]) {
        const x2 = x + dx * u, y2 = rt + wireY;
        if (prevTop) { const x1 = prevTop[0] + dx * u; wires.moveTo(x1, prevTop[1]); wires.quadraticCurveTo((x1 + x2) / 2, y2 + 14 * u, x2, y2); }
      }
      prevTop = [x, rt + wireY];
    }
  }
  if (s.pool && rich) { ctx.fillStyle = s.pool; ctx.fill(pools); }
  if (s.shadowDx && rich) { ctx.fillStyle = `rgba(0,0,10,${s.shadowA})`; ctx.fill(shade); }
  if (s.wires) { ctx.strokeStyle = s.wires; ctx.lineWidth = Math.max(1, 0.9 * u); ctx.stroke(wires); }
  for (let m = Math.floor((camX - pad) / E) * E; m < camX + metres + pad; m += E) {
    if (Math.abs(m) < 14 || Math.abs(m - s.length) < 16 || m < -40) continue;
    const x = Math.round((m - camX) * ppm);
    const y = Math.round(rt - s.ay + 1 * u);
    ctx.drawImage(s.pole, x - s.ax, y);
    const sh = s.shaft;
    if (sh && s.foot) {
      ctx.fillStyle = sh.col; ctx.fillRect(x + sh.x, y + sh.y0, sh.w, sh.y1 - sh.y0);
      if (sh.rails) { ctx.fillRect(x - 4 * u, y + sh.y0, 1 * u, sh.y1 - sh.y0); ctx.fillRect(x + 3 * u, y + sh.y0, 1 * u, sh.y1 - sh.y0); }
      if (sh.hi) { ctx.fillStyle = sh.hi; ctx.fillRect(x + sh.x, y + sh.y0, 1.2 * u, sh.y1 - sh.y0); }
      ctx.drawImage(s.foot, x - s.ax, y + sh.y1);
    }
  }
}

/** The band below the road: verge, posts, lamps (kept calm: the race controls sit over it). */
export function drawForeground(v: SceneView) {
  const b = ensure(v);
  if (b.fore) blitLayer(v.ctx, b.fore, sceneScroll(v));
}
