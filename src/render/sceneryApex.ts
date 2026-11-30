// 1.29 Apex: scenery for the Apex Frontier's four new locations (data/apex.ts), in the recipe style of sceneryTracks.ts —
// four parallax layers baked once into tiles, a calm foreground band, bounded emitters (the kinds drawEmitter already
// draws) and a few live movers drawn with flat fills or a cached sprite.
//
//   Ironwall Dam (ironwall): a concrete arch dam high in a granite gorge on a clear morning. Past the downstream
//     parapet: the spillway chute roaring into a plume of spray, penstocks down the cliff, the turbine hall and the
//     river far below, an arch bridge down the gorge; the reservoir under the road in front.
//   Emberfall Caldera (caldera): a crater rim at a red dusk under an ash sky. A smoking cone, a lava lake with drifting
//     crust and fountains, basalt columns, a geothermal plant, lava falls off a ledge, ash and embers in the air.
//   Frostline Ice Road (icerun): a frozen lake at midnight under a moving aurora. Pressure ridges, ice-fishing huts
//     with stove smoke, a domed research station, spruce on the shore, flagged ice-road stakes.
//   Starward launch complex (gantry, crawler): night at an original spaceport. The assembly building, a rocket on its
//     pad inside a lattice gantry venting vapour, sweeping searchlights, cryogenic spheres; on the crawlerway a second
//     rocket lifts off from the far pad.
//
// Visual only: nothing here touches the race. No real places or brands; every name is original.
import type { Pal } from './scene';
import { disc, ell, hash, line, peak, pine, poly, pylon, rect, type C2 } from './sceneryKit';
import type { LiveCtx, Paint, Recipe, RecipeBuilder } from './sceneryTracks';

const FAR = 0.03, MID = 0.1, NEAR = 0.22, VERGE = 0.42;
const MID_W = 2.0, NEAR_W = 2.0, VERGE_W = 1.8;

// ---------------------------------------------------------------- helpers (local copies: no runtime import of sceneryTracks)

const rgba = (hex: string, a: number) => {
  const n = parseInt(hex.slice(1, 7), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};
const drift = (x: number, span: number) => ((x % span) + span) % span;

function haze(P: Paint, top: number, bottom: number, col: string, aTop: number, aBot: number) {
  const { c, w } = P;
  c.save();
  c.globalCompositeOperation = 'source-atop';
  const g = c.createLinearGradient(0, top, 0, bottom);
  g.addColorStop(0, rgba(col, aTop)); g.addColorStop(1, rgba(col, aBot));
  c.fillStyle = g; c.fillRect(0, top, w, bottom - top);
  c.restore();
}

/** A periodic ridge silhouette (tiles seamlessly). */
function ridge(c: C2, w: number, base: number, amp: number, step: number, seed: number, fill: string, sharp = false) {
  c.fillStyle = fill; c.beginPath(); c.moveTo(0, base);
  const n = Math.max(2, Math.round(w / step));
  const h = (i: number) => {
    const a = (i / n) * Math.PI * 2;
    return 0.5 + 0.28 * Math.sin(a * 2 + seed) + 0.16 * Math.sin(a * 5 + seed * 3) + 0.08 * Math.sin(a * 11 + seed * 7);
  };
  for (let i = 0; i <= n; i++) {
    const x = (i / n) * w, y = base - amp * h(i);
    if (sharp || i === 0) c.lineTo(x, y);
    else { const px = ((i - 0.5) / n) * w; c.quadraticCurveTo(px, base - amp * h(i - 0.5) - amp * 0.05, x, y); }
  }
  c.lineTo(w, base); c.closePath(); c.fill();
}

/** A band of water with glints. */
function water(P: Paint, top: number, bottom: number, colA: string, colB: string, glint: string, n: number, seed: number) {
  const { c, w, k } = P;
  const g = c.createLinearGradient(0, top, 0, bottom);
  g.addColorStop(0, colA); g.addColorStop(1, colB);
  c.fillStyle = g; c.fillRect(0, top, w, bottom - top);
  c.fillStyle = glint;
  for (let i = 0; i < n; i++) {
    const y = top + hash(i * 3.3 + seed) * (bottom - top);
    const len = (6 + hash(i * 7 + seed) * 22) * k.u * (0.5 + (y - top) / Math.max(1, bottom - top));
    c.fillRect(hash(i + seed * 1.7) * w, y, len, 1.2 * k.u);
  }
}

/** Where a landmark at `frac` of a layer's tile sits on screen right now (for live movers tied to a landmark). */
function tileXs(L: LiveCtx, frac: number, par: number, widthMul: number): number[] {
  const w = Math.ceil(L.W * widthMul);
  const off = ((L.scroll * par) % w + w) % w;
  const x = frac * w - off;
  return [x, x + w];
}

/** A glowing radial blob (baked into tiles only). */
function glow(c: C2, x: number, y: number, r: number, col: string, a: number) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, rgba(col, a)); g.addColorStop(1, rgba(col, 0));
  c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
}

function birds(L: LiveCtx, n: number, y0: number, col: string) {
  const { ctx, W, u, t, scroll } = L;
  ctx.strokeStyle = col; ctx.lineWidth = 1.4 * u;
  ctx.beginPath();
  for (let k = 0; k < (L.light ? Math.min(n, 2) : n); k++) {
    const x = drift(W * 0.6 + k * 47 * u - t * (14 + k * 2) * u - scroll * 0.05, W * 1.4) - W * 0.2;
    const y = y0 + k * 6 * u + Math.sin(t * 1.1 + k) * 5 * u;
    const f = Math.sin(t * 6 + k * 2) * 3 * u;
    ctx.moveTo(x - 6 * u, y - f); ctx.lineTo(x, y); ctx.lineTo(x + 6 * u, y - f);
  }
  ctx.stroke();
}

// ================================================================ Ironwall Dam

/** The spillway: a concrete chute down the gorge wall, white water, the ski-jump lip and its spray (x = top of chute). */
function spillway(P: Paint, x: number, top: number, bottom: number) {
  const { c, k, emit } = P;
  const u = k.u, h = bottom - top, dx = h * 0.55;
  // the chute walls and floor
  poly(c, [x - 22 * u, top, x + 22 * u, top, x + dx + 26 * u, bottom - 10 * u, x + dx - 26 * u, bottom - 10 * u], '#a9adb0');
  poly(c, [x - 16 * u, top, x + 16 * u, top, x + dx + 20 * u, bottom - 12 * u, x + dx - 20 * u, bottom - 12 * u], '#eaf4f8');
  // streaks of white water
  c.strokeStyle = 'rgba(160,200,220,0.7)'; c.lineWidth = 1.2 * u; c.beginPath();
  for (let i = 0; i < 9; i++) { const f = (i + 0.5) / 9 - 0.5; c.moveTo(x + f * 30 * u, top + 2 * u); c.lineTo(x + dx + f * 38 * u, bottom - 14 * u); }
  c.stroke();
  // the radial gates across the top
  rect(c, x - 26 * u, top - 8 * u, 52 * u, 8 * u, '#8d9296');
  for (let i = 0; i < 4; i++) rect(c, x - 24 * u + i * 13 * u, top - 14 * u, 3 * u, 14 * u, '#6f7478');
  // the lip throws a plume
  const lx = x + dx, ly = bottom - 12 * u;
  ell(c, lx + 18 * u, ly - 6 * u, 34 * u, 14 * u, 'rgba(240,248,252,0.85)');
  ell(c, lx + 40 * u, ly - 14 * u, 26 * u, 12 * u, 'rgba(240,248,252,0.55)');
  ell(c, lx + 8 * u, ly + 4 * u, 40 * u, 9 * u, 'rgba(240,248,252,0.7)');
  emit({ x: lx + 14 * u, y: ly - 4 * u, k: 'steam', a: 1.6, col: 'rgba(245,250,255,0.42)', reach: 90 });
  emit({ x: lx + 44 * u, y: ly - 10 * u, k: 'steam', a: 1.2, col: 'rgba(245,250,255,0.35)', reach: 90 });
}

/** An open-spandrel arch bridge across the gorge, x = centre, y = deck. */
function archBridge(c: C2, x: number, y: number, span: number, rise: number, u: number, col: string) {
  c.strokeStyle = col; c.lineWidth = 2.4 * u;
  c.beginPath(); c.moveTo(x - span / 2, y + rise); c.quadraticCurveTo(x, y - rise * 0.9, x + span / 2, y + rise); c.stroke();
  rect(c, x - span / 2 - 10 * u, y - 2 * u, span + 20 * u, 3 * u, col);
  c.lineWidth = 1 * u; c.beginPath();
  for (let i = 1; i < 12; i++) {
    const f = i / 12, px = x - span / 2 + span * f;
    const ay = (1 - f) * (1 - f) * (y + rise) + 2 * (1 - f) * f * (y - rise * 0.9) + f * f * (y + rise);
    c.moveTo(px, y); c.lineTo(px, ay);
  }
  c.stroke();
}

const ironwall = (B: RecipeBuilder) => {
  const { u, hz, rt, span } = B;
  // far: the gorge opening down-valley onto blue ranges, snow on the highest
  B.layer(FAR, hz - 150 * u, hz + 2, (P) => {
    const { c, w, k } = P;
    P.place(4, (x, r) => peak(k, x, hz + 2, (170 + r * 80) * u, (90 + r * 50) * u, '#7d93b0', '#f2f6fa', 0.28), 41);
    ridge(c, w, hz + 2, 70 * u, 70 * u, 2.3, '#6f7f8f', true);
    haze(P, hz - 150 * u, hz + 2, '#dfe8ee', 0.2, 0.5);
  });
  const g = hz + span * 0.5;
  // mid: the gorge walls, the spillway, penstocks, pylons on the rim and the arch bridge down the gorge
  B.layer(MID, hz - 112 * u, hz + span * 0.62, (P) => {
    const { c, w, k, emit } = P;
    // granite walls: two layers of crag with vertical joints
    ridge(c, w, g, 120 * u, 46 * u, 5.1, '#8a7f74', true);
    ridge(c, w, g, 80 * u, 34 * u, 1.7, '#6e645b', true);
    c.strokeStyle = 'rgba(40,34,30,0.35)'; c.lineWidth = 1 * u; c.beginPath();
    for (let i = 0; i < 70; i++) { const x = hash(i * 3.7) * w, y = g - hash(i * 1.9) * 70 * u; c.moveTo(x, y); c.lineTo(x + (hash(i) - 0.5) * 4 * u, y + (10 + hash(i * 5) * 22) * u); }
    c.stroke();
    // pines clinging to ledges
    P.place(10, (x, r) => pine(k, x, g - r * 60 * u, (0.5 + r * 0.3) * u, '#2f4a32'), 17);
    // landmark: the spillway roaring down the wall
    P.at(0.18, (x) => spillway(P, x, hz - 38 * u, g + 6 * u));
    // landmark: three penstocks down the cliff to the turbine hall
    P.at(0.55, (x) => {
      for (let i = 0; i < 3; i++) {
        const px = x + i * 14 * u;
        poly(c, [px, hz - 30 * u, px + 8 * u, hz - 30 * u, px + 46 * u, g + 4 * u, px + 38 * u, g + 4 * u], '#5d6a74');
        line(c, px + 6 * u, hz - 30 * u, px + 44 * u, g + 4 * u, 1.2 * u, 'rgba(255,255,255,0.35)');
        for (let j = 1; j < 6; j++) { const f = j / 6; rect(c, px + 38 * u * f - 1 * u, hz - 30 * u + (g + 34 * u - hz) * f - 1 * u, 11 * u, 2 * u, '#47525b'); }
      }
      rect(c, x - 6 * u, hz - 40 * u, 54 * u, 12 * u, '#9aa1a6'); // the intake gallery
    });
    // the down-gorge arch bridge
    P.at(0.82, (x) => archBridge(c, x, hz - 22 * u, 150 * u, 40 * u, u, '#5c6570'));
    // pylons on the rim, carrying the lines out of the gorge
    P.place(3, (x) => pylon(k, x, hz - 50 * u, 56 * u, '#4f5a66'), 23);
    c.strokeStyle = 'rgba(50,60,70,0.5)'; c.lineWidth = 0.8 * u;
    c.beginPath(); for (let x = 0; x <= w; x += w / 6) c.lineTo(x, hz - 92 * u + Math.sin((x / w) * Math.PI * 12) * 3 * u); c.stroke();
    emit({ x: w * 0.55 + 20 * u, y: hz - 44 * u, k: 'blink', col: '#ff3b3b', a: 2 });
    haze(P, hz - 112 * u, g, '#dfe8ee', 0.18, 0.08);
  }, MID_W, MID_W / 2.4);
  // near: the gorge floor far below: the river and its rapids, the turbine hall, the switchyard
  B.layer(NEAR, hz - 34 * u, rt, (P) => {
    const { c, w, emit } = P;
    rect(c, 0, hz + span * 0.3, w, rt - hz, '#6a6058');
    water(P, hz + span * 0.52, hz + span * 0.78, '#2f6f86', '#1f5266', 'rgba(220,245,255,0.55)', 70, 4);
    // rapids: white curls across the river
    P.place(9, (x, r) => { ell(c, x, hz + span * (0.6 + r * 0.14), (12 + r * 16) * u, 2.2 * u, 'rgba(235,248,255,0.75)'); }, 31);
    // boulders on the banks
    P.place(14, (x, r) => { const s = (5 + r * 9) * u, y = hz + span * (r > 0.5 ? 0.5 : 0.8); ell(c, x, y, s, s * 0.6, '#5a524b'); ell(c, x - s * 0.2, y - s * 0.25, s * 0.6, s * 0.25, '#8a8077'); }, 33);
    // landmark: the turbine hall with tall windows and its name
    P.at(0.58, (x) => {
      const y = hz + span * 0.52, hw = 150 * u, hh = 34 * u;
      rect(c, x - hw / 2, y - hh, hw, hh, '#c9c4ba');
      rect(c, x - hw / 2, y - hh, hw, 4 * u, '#e9e5dc');
      for (let i = 0; i < 10; i++) rect(c, x - hw / 2 + 8 * u + i * 14 * u, y - hh + 9 * u, 7 * u, hh - 14 * u, '#3d5566');
      rect(c, x - 40 * u, y - hh - 14 * u, 80 * u, 12 * u, '#203040');
      P.text('IRONWALL HYDRO', x - 40 * u, y - hh - 14 * u, 80 * u, 12 * u, '#e9eef2', 9 * u);
      // tailrace foam
      ell(c, x, y + 4 * u, 60 * u, 5 * u, 'rgba(240,250,255,0.7)');
      emit({ x: x + 30 * u, y: y - 2 * u, k: 'steam', a: 0.8, col: 'rgba(240,248,255,0.3)' });
      // the switchyard: transformers and gantries
      for (let i = 0; i < 4; i++) { const sx = x + hw / 2 + 14 * u + i * 16 * u; rect(c, sx, y - 12 * u, 10 * u, 12 * u, '#6c757d'); rect(c, sx + 2 * u, y - 18 * u, 2 * u, 6 * u, '#3a3f44'); rect(c, sx + 6 * u, y - 18 * u, 2 * u, 6 * u, '#3a3f44'); }
      line(c, x + hw / 2 + 10 * u, y - 26 * u, x + hw / 2 + 80 * u, y - 26 * u, 1.4 * u, '#4b5258');
    });
    // spray mist hanging over the river
    for (let i = 0; i < 6; i++) ell(c, hash(i * 4.1) * w, hz + span * 0.5, (40 + hash(i) * 50) * u, 7 * u, 'rgba(240,248,252,0.18)');
  }, NEAR_W, NEAR_W / 2.6);
  // verge: the downstream parapet of the dam crest: concrete panels, a handrail and elevation marks
  B.layer(VERGE, rt - 30 * u, rt + 1, (P) => {
    const { c, w } = P;
    rect(c, 0, rt - 18 * u, w, 18 * u, '#c3c0b8');
    rect(c, 0, rt - 18 * u, w, 2.4 * u, '#e6e3dc');
    for (let x = 0, i = 0; x < w; x += 34 * u, i++) {
      rect(c, x, rt - 16 * u, 1.2 * u, 16 * u, 'rgba(60,55,50,0.35)');
      if (i % 6 === 2) { rect(c, x + 6 * u, rt - 13 * u, 22 * u, 8 * u, '#1f2a33'); P.text(`EL ${402 + (i % 5)}`, x + 6 * u, rt - 13 * u, 22 * u, 8 * u, '#ffd54f', 6 * u); }
    }
    rect(c, 0, rt - 26 * u, w, 2 * u, '#7c8790');
    for (let x = 0; x < w; x += 17 * u) rect(c, x, rt - 26 * u, 1.6 * u, 8 * u, '#7c8790');
  }, VERGE_W, VERGE_W / 2.2);
  // foreground: the upstream parapet and the reservoir under the road
  B.fore((P) => {
    const { c, w } = P;
    const { rb } = B;
    rect(c, 0, rb, w, 9 * u, '#bdb9b1'); rect(c, 0, rb, w, 2 * u, '#e6e3dc');
    water(P, rb + 9 * u, rb + 90 * u, '#2e6a86', '#173f55', 'rgba(220,245,255,0.45)', 40, 9);
    P.place(6, (x, _r, i) => { disc(c, x, rb + 22 * u, 3.4 * u, i % 2 ? '#ff6a1a' : '#f4f4f4'); }, 51); // the log-boom buoys
    line(c, 0, rb + 22 * u, w, rb + 22 * u, 1 * u, 'rgba(30,30,30,0.5)');
  });
  B.live((L) => birds(L, 4, L.hz - 70 * L.u, 'rgba(30,36,46,0.55)'));
};

// ================================================================ Emberfall Caldera

/** A cluster of hexagonal basalt columns, x = centre. */
function basalt(c: C2, x: number, yb: number, s: number, seed: number) {
  for (let i = 0; i < 7; i++) {
    const h = (18 + hash(seed + i * 3.1) * 34) * s, cw = 6 * s, cx = x + (i - 3.5) * cw;
    rect(c, cx, yb - h, cw - 0.6 * s, h, i % 2 ? '#2b2626' : '#332d2c');
    poly(c, [cx, yb - h, cx + cw - 0.6 * s, yb - h, cx + cw * 0.7, yb - h - 2 * s, cx + cw * 0.2, yb - h - 2 * s], '#5a4d48');
    rect(c, cx + cw - 1.8 * s, yb - h, 1.2 * s, h, 'rgba(255,120,50,0.22)');
  }
}

const caldera = (B: RecipeBuilder) => {
  const { u, hz, rt, span } = B;
  // far: the caldera's far rim and the central cone, its crater glowing, a plume of ash
  B.layer(FAR, hz - 150 * u, hz + 2, (P) => {
    const { c, w, emit } = P;
    ridge(c, w, hz + 2, 60 * u, 50 * u, 3.3, '#3a1d22', true);
    P.at(0.5, (x) => {
      const top = hz - 118 * u;
      poly(c, [x - 170 * u, hz + 2, x - 26 * u, top, x + 26 * u, top, x + 170 * u, hz + 2], '#2a1518');
      poly(c, [x + 26 * u, top, x + 170 * u, hz + 2, x + 60 * u, hz + 2], '#3d1d1f');
      glow(c, x, top, 60 * u, '#ff5a1f', 0.6);
      ell(c, x, top + 1 * u, 22 * u, 3 * u, '#ffb347');
      // lava runnels down the flank
      c.strokeStyle = 'rgba(255,110,40,0.85)'; c.lineWidth = 1.6 * u; c.beginPath();
      for (const d of [-14, 4, 18]) { c.moveTo(x + d * u, top + 2 * u); c.quadraticCurveTo(x + d * 2.4 * u, top + 40 * u, x + d * 4 * u + 10 * u, hz - 6 * u); }
      c.stroke();
      emit({ x: x - 6 * u, y: top - 4 * u, k: 'smoke', a: 2, col: 'rgba(70,52,56,0.32)', reach: 120 });
      emit({ x: x + 6 * u, y: top - 2 * u, k: 'smoke', a: 1.6, col: 'rgba(110,70,64,0.28)', reach: 110 });
    });
    haze(P, hz - 150 * u, hz + 2, '#ff6a3a', 0.08, 0.34);
  });
  const g = hz + span * 0.42;
  // mid: the lava lake with crust plates and fountains, basalt columns, a geothermal plant
  B.layer(MID, hz - 96 * u, hz + span * 0.6, (P) => {
    const { c, w, emit } = P;
    ridge(c, w, g - 8 * u, 50 * u, 40 * u, 6.2, '#231416', true);
    // the lava lake
    const lg = c.createLinearGradient(0, g - 10 * u, 0, g + 14 * u);
    lg.addColorStop(0, '#ffcf5a'); lg.addColorStop(0.5, '#ff6a1f'); lg.addColorStop(1, '#b3261e');
    c.fillStyle = lg; c.fillRect(0, g - 10 * u, w, 26 * u);
    // crust plates with bright seams
    P.place(26, (x, r) => { const pw = (10 + r * 22) * u; poly(c, [x, g - 8 * u + r * 10 * u, x + pw, g - 9 * u + r * 10 * u, x + pw * 0.9, g - 3 * u + r * 12 * u, x + pw * 0.05, g - 2 * u + r * 12 * u], '#3a1a14'); }, 61);
    P.place(5, (x) => { emit({ x, y: g - 4 * u, k: 'sparks' }); glow(c, x, g - 6 * u, 18 * u, '#ffb347', 0.5); }, 63);
    rect(c, 0, g + 16 * u, w, hz + span * 0.6 - g, '#1f1718');
    // basalt column cliffs on the shore
    P.place(4, (x, _r, i) => basalt(c, x, g + 18 * u, 1.3 * u, i * 17), 65);
    // landmark: the geothermal plant: a cooling tower, pipe runs and a lit control block
    P.at(0.3, (x) => {
      const y = g + 18 * u;
      c.fillStyle = '#5d5654'; c.beginPath(); c.moveTo(x - 26 * u, y); c.quadraticCurveTo(x - 12 * u, y - 34 * u, x - 18 * u, y - 60 * u); c.lineTo(x + 18 * u, y - 60 * u); c.quadraticCurveTo(x + 12 * u, y - 34 * u, x + 26 * u, y); c.fill();
      rect(c, x + 14 * u, y - 60 * u, 3 * u, 60 * u, 'rgba(255,140,70,0.25)');
      emit({ x, y: y - 62 * u, k: 'steam', a: 2.2, col: 'rgba(230,220,220,0.4)', reach: 120 });
      rect(c, x + 34 * u, y - 22 * u, 40 * u, 22 * u, '#3f3a39');
      for (let i = 0; i < 4; i++) rect(c, x + 37 * u + i * 9 * u, y - 17 * u, 5 * u, 4 * u, '#ffcf7a');
      for (let i = 0; i < 3; i++) rect(c, x - 90 * u, y - 8 * u - i * 5 * u, 64 * u, 2 * u, '#8a7f78');
      emit({ x: x + 54 * u, y: y - 24 * u, k: 'blink', col: '#ff3b3b', a: 3 });
    });
    // landmark: a lava fall pouring off a ledge into the lake
    P.at(0.74, (x) => {
      poly(c, [x - 40 * u, g - 46 * u, x + 30 * u, g - 50 * u, x + 36 * u, g - 8 * u, x - 46 * u, g - 8 * u], '#2a1c1c');
      emit({ x: x - 2 * u, y: g - 44 * u, k: 'pour', a: 36, reach: 40 });
      glow(c, x - 2 * u, g - 8 * u, 30 * u, '#ff7a2f', 0.45);
    });
    haze(P, hz - 96 * u, hz + span * 0.6, '#ff6a3a', 0.06, 0.12);
  }, MID_W, MID_W / 2.4);
  // near: the black lava field, glowing fissures, obsidian boulders, warning signs
  B.layer(NEAR, hz - 36 * u, rt, (P) => {
    const { c, w, emit } = P;
    rect(c, 0, hz + span * 0.62, w, rt - hz, '#241c1c');
    // ropy crust texture
    c.fillStyle = 'rgba(90,70,66,0.35)'; for (let i = 0; i < 70; i++) c.fillRect(hash(i * 1.7) * w, hz + span * (0.64 + hash(i * 2.9) * 0.34), (8 + hash(i) * 22) * u, 1.4 * u);
    // glowing fissures
    c.strokeStyle = '#ff7a2f'; c.lineWidth = 1.4 * u; c.beginPath();
    for (let i = 0; i < 14; i++) {
      let x = hash(i * 5.3) * w, y = hz + span * (0.68 + hash(i * 3.1) * 0.26);
      c.moveTo(x, y);
      for (let j = 0; j < 4; j++) { x += (10 + hash(i * 7 + j) * 18) * u; y += (hash(i * 11 + j) - 0.5) * 8 * u; c.lineTo(x, y); }
    }
    c.stroke();
    // obsidian boulders with glassy glints
    P.place(9, (x, r) => {
      const s = (8 + r * 14) * u, y = rt - 6 * u - r * 18 * u;
      poly(c, [x - s, y, x - s * 0.6, y - s * 0.9, x + s * 0.2, y - s * 1.1, x + s, y - s * 0.4, x + s * 0.9, y], '#121012');
      poly(c, [x - s * 0.4, y - s * 0.8, x + s * 0.1, y - s * 1.0, x - s * 0.1, y - s * 0.5], 'rgba(160,140,200,0.45)');
    }, 71);
    // fumaroles
    P.place(4, (x, r) => { ell(c, x, rt - 10 * u - r * 20 * u, 8 * u, 2.5 * u, '#c9a640'); emit({ x, y: rt - 12 * u - r * 20 * u, k: 'steam', a: 1, col: 'rgba(240,230,200,0.3)' }); }, 73);
    // hazard sign
    P.at(0.42, (x) => {
      rect(c, x - 1 * u, rt - 44 * u, 2.4 * u, 38 * u, '#3a3436');
      poly(c, [x, rt - 62 * u, x + 14 * u, rt - 40 * u, x - 14 * u, rt - 40 * u], '#ffc61a');
      poly(c, [x, rt - 58 * u, x + 10 * u, rt - 42 * u, x - 10 * u, rt - 42 * u], '#1b1b1f');
      P.text('!', x - 6 * u, rt - 56 * u, 12 * u, 13 * u, '#ffc61a', 11 * u);
    });
    // a lava channel crossing under the road in a culvert
    P.at(0.85, (x) => {
      const lg = c.createLinearGradient(0, rt - 30 * u, 0, rt);
      lg.addColorStop(0, '#ffcf5a'); lg.addColorStop(1, '#d83a1a');
      c.fillStyle = lg; c.beginPath(); c.moveTo(x - 30 * u, hz + span * 0.62); c.lineTo(x - 6 * u, hz + span * 0.62); c.lineTo(x + 30 * u, rt); c.lineTo(x - 20 * u, rt); c.closePath(); c.fill();
      emit({ x: x + 4 * u, y: rt - 18 * u, k: 'sparks' });
      emit({ x: x - 10 * u, y: rt - 30 * u, k: 'heat', a: 50 });
    });
  }, NEAR_W, NEAR_W / 2.6);
  // verge: a barrier of piled basalt blocks with chevrons, embers in the cracks
  B.layer(VERGE, rt - 26 * u, rt + 1, (P) => {
    const { c, w } = P;
    for (let x = 0, i = 0; x < w; x += 22 * u, i++) {
      const h = (10 + hash(i * 3.3) * 6) * u;
      rect(c, x, rt - h, 21 * u, h, i % 2 ? '#2e2828' : '#352e2d');
      rect(c, x, rt - h, 21 * u, 1.4 * u, '#5e4f49');
      if (i % 3 === 0) rect(c, x + 9 * u, rt - h + 3 * u, 3 * u, h - 4 * u, 'rgba(255,110,40,0.55)');
    }
    for (let x = 0, i = 0; x < w; x += 120 * u, i++) {
      rect(c, x + 40 * u, rt - 24 * u, 26 * u, 10 * u, '#ffc61a');
      for (let j = 0; j < 3; j++) poly(c, [x + 43 * u + j * 8 * u, rt - 23 * u, x + 47 * u + j * 8 * u, rt - 19 * u, x + 43 * u + j * 8 * u, rt - 15 * u, x + 45 * u + j * 8 * u, rt - 15 * u, x + 49 * u + j * 8 * u, rt - 19 * u, x + 45 * u + j * 8 * u, rt - 23 * u], '#1b1b1f');
    }
  }, VERGE_W, VERGE_W / 2.2);
  B.fore((P) => {
    const { c, w } = P;
    const { rb } = B;
    c.fillStyle = 'rgba(255,110,40,0.5)';
    for (let i = 0; i < 18; i++) c.fillRect(hash(i * 2.2) * w, rb + (8 + hash(i * 4.4) * 40) * u, (10 + hash(i) * 26) * u, 1.4 * u);
    P.place(6, (x, r) => ell(c, x, rb + (14 + r * 30) * u, (10 + r * 12) * u, (3 + r * 3) * u, '#0f0c0d'), 81);
  });
  B.live((L) => {
    // ash drifting down, embers rising
    const { ctx, W, u: uu, t, scroll } = L;
    const n = L.light ? 10 : 24;
    ctx.fillStyle = 'rgba(150,135,130,0.75)';
    for (let i = 0; i < n; i++) {
      const x = drift(hash(i) * W * 1.2 - scroll * 0.3 + Math.sin(t * 0.9 + i) * 10 * uu - t * 10 * uu, W * 1.2) - W * 0.1;
      const y = drift(hash(i * 3.7) * L.rt + t * (14 + hash(i * 5) * 12) * uu, L.rt);
      const s = (1 + hash(i * 9) * 1.6) * uu;
      ctx.fillRect(x, y, s, s);
    }
    ctx.fillStyle = '#ffb347';
    for (let i = 0; i < n * 0.4; i++) {
      const x = drift(hash(i * 1.3 + 7) * W * 1.2 - scroll * 0.25 + Math.sin(t * 2 + i) * 6 * uu, W * 1.2) - W * 0.1;
      const y = L.rt - drift(hash(i * 2.9) * L.span * 2 + t * (22 + hash(i * 6) * 18) * uu, L.span * 2 + 40 * uu);
      ctx.fillRect(x, y, 1.8 * uu, 1.8 * uu);
    }
  });
};

// ================================================================ Frostline Ice Road

/** The aurora: a few curtains painted once into a sprite, drifted and breathed live. */
function auroraMover() {
  let cache: { key: string; cv: HTMLCanvasElement } | null = null;
  return (L: LiveCtx) => {
    const { ctx, W, u, hz, t } = L;
    const key = `${W}|${hz}|${u}`;
    if (!cache || cache.key !== key) {
      const cw = Math.ceil(W * 1.5), ch = Math.ceil(Math.max(40, hz * 0.85));
      const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
      const c = cv.getContext('2d')!;
      const bands: [string, number, number][] = [['#3dffb0', 0.55, 0], ['#7cffd6', 0.35, 2.1], ['#b56bff', 0.3, 4.2]];
      for (const [col, a, seed] of bands) {
        for (let x = 0; x < cw; x += 2 * u) {
          const f = x / cw;
          const base = ch * (0.55 + 0.18 * Math.sin(f * Math.PI * 4 + seed) + 0.08 * Math.sin(f * Math.PI * 11 + seed * 2));
          const hgt = ch * (0.28 + 0.2 * (0.5 + 0.5 * Math.sin(f * Math.PI * 6 + seed * 1.7)));
          const g = c.createLinearGradient(0, base - hgt, 0, base);
          g.addColorStop(0, rgba(col, 0)); g.addColorStop(0.7, rgba(col, a * 0.5)); g.addColorStop(1, rgba(col, a * (0.6 + 0.4 * hash(x * 0.37 + seed))));
          c.fillStyle = g; c.fillRect(x, base - hgt, 2 * u, hgt);
        }
      }
      cache = { key, cv };
    }
    const cv = cache.cv;
    const x0 = -Math.round(drift(L.scroll * 0.01 + t * 6 * u, cv.width - W));
    ctx.globalAlpha = L.still ? 0.8 : 0.65 + 0.25 * Math.sin(t * 0.5);
    ctx.drawImage(cv, x0, Math.round(hz * 0.08 + Math.sin(t * 0.3) * 4 * u));
    ctx.globalAlpha = 1;
  };
}

const icerun = (B: RecipeBuilder) => {
  const { u, hz, rt, span } = B;
  B.live(auroraMover()); // behind every layer: only the sky is under it
  B.layer(FAR, hz - 120 * u, hz + 2, (P) => {
    const { c, w, k } = P;
    P.place(5, (x, r) => peak(k, x, hz + 2, (160 + r * 80) * u, (60 + r * 40) * u, '#1a2a40', '#a9c8d8', 0.4), 91);
    ridge(c, w, hz + 2, 30 * u, 60 * u, 4.4, '#14202f');
    haze(P, hz - 120 * u, hz + 2, '#1d5a6a', 0.1, 0.35);
  });
  const g = hz + span * 0.3;
  B.layer(MID, hz - 70 * u, hz + span * 0.62, (P) => {
    const { c, w, k, emit } = P;
    // the far shore: snowy spruce under a dark sky
    P.place(30, (x, r) => pine(k, x, g, (0.5 + r * 0.4) * u, '#0f2a26', '#cfe6f0'), 93);
    // the frozen lake, pale with aurora light, and blue cracks
    const lg = c.createLinearGradient(0, g, 0, hz + span * 0.62);
    lg.addColorStop(0, '#5f8fa3'); lg.addColorStop(1, '#a8cfdc');
    c.fillStyle = lg; c.fillRect(0, g, w, hz + span * 0.62 - g);
    c.fillStyle = 'rgba(80,255,190,0.12)'; c.fillRect(0, g, w, 6 * u);
    c.strokeStyle = 'rgba(30,70,100,0.55)'; c.lineWidth = 0.9 * u; c.beginPath();
    for (let i = 0; i < 20; i++) { let x = hash(i * 2.7) * w, y = g + hash(i * 6.1) * span * 0.3; c.moveTo(x, y); for (let j = 0; j < 5; j++) { x += (8 + hash(i + j * 3) * 14) * u; y += (hash(i * 5 + j) - 0.5) * 5 * u; c.lineTo(x, y); } }
    c.stroke();
    // pressure ridges: jagged slabs pushed up
    P.place(5, (x, r) => {
      const y = g + span * (0.08 + r * 0.16);
      for (let j = 0; j < 7; j++) { const sx = x + (j - 3) * 9 * u, sh = (4 + hash(j + x) * 10) * u; poly(c, [sx - 5 * u, y, sx - 1 * u, y - sh, sx + 5 * u, y - sh * 0.6, sx + 6 * u, y], j % 2 ? '#e8f6fb' : '#b9e0ec'); }
    }, 95);
    // ice-fishing huts with lit windows and stove smoke
    P.place(4, (x, r, i) => {
      const y = g + span * (0.12 + r * 0.14), col = ['#c62828', '#1565c0', '#f9a825', '#2e7d32'][i % 4];
      rect(c, x - 8 * u, y - 10 * u, 16 * u, 10 * u, col);
      poly(c, [x - 10 * u, y - 10 * u, x + 10 * u, y - 10 * u, x, y - 16 * u], '#eef6fa');
      rect(c, x - 3 * u, y - 7 * u, 4 * u, 3 * u, '#ffd98a');
      rect(c, x + 4 * u, y - 18 * u, 1.6 * u, 6 * u, '#333');
      emit({ x: x + 5 * u, y: y - 19 * u, k: 'smoke', a: 0.6, col: 'rgba(200,215,230,0.35)' });
    }, 97);
    // landmark: the research station: a geodesic dome, a lit lab block, a mast with a beacon
    P.at(0.62, (x) => {
      const y = g + 2 * u;
      c.fillStyle = '#dfe9ef'; c.beginPath(); c.arc(x, y, 26 * u, Math.PI, 0); c.fill();
      c.strokeStyle = 'rgba(90,120,140,0.6)'; c.lineWidth = 0.8 * u; c.beginPath();
      for (let i = 1; i < 6; i++) { const a = Math.PI + (i / 6) * Math.PI; c.moveTo(x, y); c.lineTo(x + Math.cos(a) * 26 * u, y + Math.sin(a) * 26 * u); }
      c.arc(x, y, 16 * u, Math.PI, 0); c.stroke();
      rect(c, x + 26 * u, y - 14 * u, 46 * u, 14 * u, '#c94f2c');
      for (let i = 0; i < 5; i++) rect(c, x + 29 * u + i * 8 * u, y - 10 * u, 5 * u, 4 * u, '#ffe1a0');
      rect(c, x - 44 * u, y - 70 * u, 1.6 * u, 70 * u, '#2b3440');
      line(c, x - 43 * u, y - 70 * u, x - 64 * u, y, 0.6 * u, 'rgba(40,50,60,0.6)');
      line(c, x - 43 * u, y - 70 * u, x - 22 * u, y, 0.6 * u, 'rgba(40,50,60,0.6)');
      emit({ x: x - 43 * u, y: y - 72 * u, k: 'beacon', col: '#ff3b3b', a: 2.5 });
      P.text('FROSTLINE STATION', x + 24 * u, y - 26 * u, 52 * u, 9 * u, '#e9f6fb', 7 * u);
    });
    haze(P, hz - 70 * u, hz + span * 0.62, '#1d5a6a', 0.12, 0.04);
  }, MID_W, MID_W / 2.4);
  B.layer(NEAR, hz - 30 * u, rt, (P) => {
    const { c, w } = P;
    const lg = c.createLinearGradient(0, hz + span * 0.45, 0, rt);
    lg.addColorStop(0, '#9fc8d6'); lg.addColorStop(1, '#d4ecf4');
    c.fillStyle = lg; c.fillRect(0, hz + span * 0.45, w, rt - hz);
    // polished black ice patches reflecting the aurora
    P.place(8, (x, r) => { ell(c, x, hz + span * (0.6 + r * 0.3), (30 + r * 40) * u, (3 + r * 3) * u, 'rgba(20,50,70,0.35)'); ell(c, x + 6 * u, hz + span * (0.6 + r * 0.3) - 1 * u, (18 + r * 20) * u, 1.2 * u, 'rgba(110,255,200,0.35)'); }, 101);
    // snowdrifts
    P.place(7, (x, r) => ell(c, x, rt - 6 * u - r * 10 * u, (20 + r * 26) * u, (5 + r * 4) * u, '#f2f9fc'), 103);
    // landmark: a parked snowcat with its lamp on
    P.at(0.35, (x) => {
      const y = rt - 10 * u;
      rect(c, x - 26 * u, y - 8 * u, 52 * u, 8 * u, '#2a2a2e');
      for (let i = 0; i < 6; i++) disc(c, x - 22 * u + i * 9 * u, y - 4 * u, 3 * u, '#555');
      rect(c, x - 22 * u, y - 24 * u, 40 * u, 16 * u, '#e65100');
      rect(c, x - 2 * u, y - 22 * u, 16 * u, 8 * u, '#2b4a5c');
      rect(c, x + 18 * u, y - 16 * u, 10 * u, 8 * u, '#e65100');
      glow(c, x + 30 * u, y - 13 * u, 22 * u, '#fff3c4', 0.5);
    });
  }, NEAR_W, NEAR_W / 2.6);
  B.layer(VERGE, rt - 32 * u, rt + 1, (P) => {
    const { c, w } = P;
    // the ploughed snowbank and the ice-road stakes with orange flags
    c.fillStyle = '#eef7fb'; c.beginPath(); c.moveTo(0, rt);
    for (let i = 0, n = Math.ceil(w / (18 * u)); i <= n; i++) { const x = (i / n) * w; c.lineTo(x, rt - (7 + 4 * Math.sin((x / w) * Math.PI * 2 * Math.round(w * 0.012))) * u); }
    c.lineTo(w, rt); c.closePath(); c.fill();
    rect(c, 0, rt - 3 * u, w, 3 * u, 'rgba(120,170,200,0.3)');
    P.place(7, (x) => { rect(c, x, rt - 30 * u, 1.8 * u, 28 * u, '#5a4632'); poly(c, [x + 1.8 * u, rt - 30 * u, x + 12 * u, rt - 27 * u, x + 1.8 * u, rt - 24 * u], '#ff6a1a'); }, 105);
  }, VERGE_W, VERGE_W / 2.2);
  B.fore((P) => {
    const { c, w } = P;
    const { rb } = B;
    c.fillStyle = '#e3f1f7'; c.beginPath(); c.moveTo(0, rb + 4 * u);
    for (let x = 0; x <= w; x += 30 * u) c.quadraticCurveTo(x + 15 * u, rb + (hash(x) * 8 + 2) * u, x + 30 * u, rb + 4 * u);
    c.lineTo(w, rb + 30 * u); c.lineTo(0, rb + 30 * u); c.fill();
    c.fillStyle = 'rgba(110,255,200,0.12)'; c.fillRect(0, rb + 30 * u, w, 4 * u);
  });
  B.live((L) => {
    // a light fall of snow
    const { ctx, W, u: uu, t, scroll } = L;
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    const n = L.light ? 8 : 20;
    for (let i = 0; i < n; i++) {
      const x = drift(hash(i) * W * 1.2 - scroll * 0.3 + Math.sin(t * 1.1 + i) * 8 * uu - t * 10 * uu, W * 1.2) - W * 0.1;
      const y = drift(hash(i * 3.7) * L.rt + t * (18 + hash(i * 5) * 16) * uu, L.rt);
      ctx.fillRect(x, y, 1.6 * uu, 1.6 * uu);
    }
  });
};

// ================================================================ Starward launch complex

/** A two-stage rocket with side boosters, x = centre, yb = its base. */
function rocket(c: C2, x: number, yb: number, s: number) {
  const bw = 9 * s, bh = 78 * s;
  // side boosters
  for (const d of [-1, 1]) {
    rect(c, x + d * (bw / 2 + 2.5 * s) - 2.5 * s, yb - bh * 0.5, 5 * s, bh * 0.5, '#e9ecef');
    poly(c, [x + d * (bw / 2 + 2.5 * s) - 2.5 * s, yb - bh * 0.5, x + d * (bw / 2 + 2.5 * s) + 2.5 * s, yb - bh * 0.5, x + d * (bw / 2 + 2.5 * s), yb - bh * 0.56], '#e9ecef');
  }
  rect(c, x - bw / 2, yb - bh, bw, bh, '#f4f5f6');
  rect(c, x + bw / 2 - 2.4 * s, yb - bh, 2.4 * s, bh, '#c9ced3');
  rect(c, x - bw / 2, yb - bh * 0.62, bw, 3 * s, '#1b1b1f');
  rect(c, x - bw / 2, yb - bh * 0.25, bw, 2 * s, '#1b1b1f');
  rect(c, x - bw / 2, yb - bh * 0.9, bw, 6 * s, '#1f4fbf');
  poly(c, [x - bw / 2, yb - bh, x + bw / 2, yb - bh, x, yb - bh - 14 * s], '#f4f5f6');
  poly(c, [x, yb - bh - 14 * s, x + bw / 2, yb - bh, x + bw / 2 - 2.4 * s, yb - bh], '#c9ced3');
  poly(c, [x - bw / 2, yb, x - bw / 2 - 4 * s, yb, x - bw / 2, yb - 8 * s], '#1b1b1f');
  poly(c, [x + bw / 2, yb, x + bw / 2 + 4 * s, yb, x + bw / 2, yb - 8 * s], '#1b1b1f');
}

/** The pad's lattice gantry with service arms and a lightning mast, x = left rail. */
function gantryTower(c: C2, x: number, yb: number, h: number, s: number, col: string) {
  const w = 14 * s;
  c.strokeStyle = col; c.lineWidth = 1.6 * s;
  c.beginPath(); c.moveTo(x, yb); c.lineTo(x, yb - h); c.moveTo(x + w, yb); c.lineTo(x + w, yb - h); c.stroke();
  c.lineWidth = 0.8 * s; c.beginPath();
  for (let y = yb; y > yb - h; y -= w) { c.moveTo(x, y); c.lineTo(x + w, y - w); c.moveTo(x + w, y); c.lineTo(x, y - w); c.moveTo(x, y); c.lineTo(x + w, y); }
  c.stroke();
  for (const f of [0.35, 0.6, 0.85]) rect(c, x + w, yb - h * f, 14 * s, 2.2 * s, col);
  rect(c, x + w * 0.5 - 0.6 * s, yb - h - 26 * s, 1.2 * s, 26 * s, col);
  rect(c, x - 3 * s, yb - h - 2 * s, w + 6 * s, 3 * s, col);
}

function starwardFar(B: RecipeBuilder) {
  const { u, hz } = B;
  B.layer(FAR, hz - 130 * u, hz + 2, (P) => {
    const { c, w, emit } = P;
    // a flat coastal horizon: a sliver of sea and the lights of the far shore
    rect(c, 0, hz - 6 * u, w, 8 * u, '#0c1a33');
    c.fillStyle = 'rgba(255,214,150,0.7)'; for (let i = 0; i < 40; i++) c.fillRect(hash(i * 3.1) * w, hz - 7 * u, 1.4 * u, 1.4 * u);
    // the assembly building: a vast box with panel lines, a tall door slot and the complex's emblem
    P.at(0.28, (x) => {
      const bw = 120 * u, bh = 112 * u, y = hz + 2;
      rect(c, x - bw / 2, y - bh, bw, bh, '#2b3346');
      rect(c, x + bw / 2 - 18 * u, y - bh, 18 * u, bh, '#232a3b');
      c.strokeStyle = 'rgba(160,180,220,0.14)'; c.lineWidth = 0.8 * u; c.beginPath();
      for (let i = 1; i < 12; i++) { c.moveTo(x - bw / 2 + i * 10 * u, y - bh); c.lineTo(x - bw / 2 + i * 10 * u, y); }
      c.stroke();
      rect(c, x - 10 * u, y - bh + 26 * u, 20 * u, bh - 26 * u, '#1a2030');
      rect(c, x - 10 * u, y - bh + 26 * u, 20 * u, 2 * u, '#ffd98a');
      // the emblem: a blue field with a white star and an orange orbit
      rect(c, x - bw / 2 + 10 * u, y - bh + 12 * u, 36 * u, 22 * u, '#1f4fbf');
      c.strokeStyle = '#ff8a2a'; c.lineWidth = 1.4 * u; c.beginPath(); c.ellipse(x - bw / 2 + 28 * u, y - bh + 23 * u, 14 * u, 5 * u, -0.3, 0, 7); c.stroke();
      disc(c, x - bw / 2 + 28 * u, y - bh + 23 * u, 3 * u, '#ffffff');
      P.text('STARWARD', x + 14 * u, y - bh + 12 * u, 40 * u, 14 * u, '#dfe6f2', 11 * u);
      emit({ x: x - bw / 2 + 4 * u, y: y - bh - 2 * u, k: 'blink', col: '#ff3b3b', a: 2 });
      emit({ x: x + bw / 2 - 4 * u, y: y - bh - 2 * u, k: 'blink', col: '#ff3b3b', a: 2.4 });
    });
    // radar dishes and lightning towers along the coast
    P.place(4, (x, r) => {
      rect(c, x - 1 * u, hz - 24 * u, 2 * u, 26 * u, '#1d2436');
      c.fillStyle = '#3a4560'; c.beginPath(); c.ellipse(x, hz - 28 * u, 11 * u, 5 * u, -0.5 + r, 0, Math.PI); c.fill();
    }, 111);
    P.place(3, (x) => { rect(c, x, hz - 70 * u, 1.6 * u, 72 * u, '#1d2436'); emit({ x: x + 0.8 * u, y: hz - 71 * u, k: 'beacon', col: '#ff3b3b', a: 1.6 }); }, 113);
    haze(P, hz - 130 * u, hz + 2, '#2a3d6e', 0.12, 0.3);
  });
}

function starwardNear(B: RecipeBuilder, seed: number) {
  const { u, hz, rt, span } = B;
  B.layer(NEAR, hz - 46 * u, rt, (P) => {
    const { c, w, emit } = P;
    rect(c, 0, hz + span * 0.35, w, rt - hz, '#141a28');
    c.fillStyle = 'rgba(255,210,90,0.35)'; for (let i = 0; i < 12; i++) c.fillRect(hash(i * 2.3 + seed) * w, hz + span * (0.5 + hash(i) * 0.4), (30 + hash(i * 3) * 50) * u, 1.2 * u); // painted guide lines
    // cryogenic spheres on legs, frosted, under sodium lights
    P.place(3, (x, r) => {
      const R = (16 + r * 6) * u, y = rt - 12 * u - R;
      for (const d of [-0.7, -0.25, 0.25, 0.7]) rect(c, x + d * R - 1 * u, y, 2 * u, R + 10 * u, '#3a4256');
      disc(c, x, y, R, '#e7ecf2');
      disc(c, x + R * 0.3, y - R * 0.3, R * 0.55, '#f7f9fb');
      rect(c, x - R, y - 1 * u, R * 2, 2 * u, '#9aa6b6');
      ell(c, x, y + R + 6 * u, R * 1.2, 4 * u, 'rgba(255,190,90,0.18)');
      emit({ x: x - R * 0.6, y: y + R * 0.4, k: 'steam', a: 0.6, col: 'rgba(230,240,255,0.3)' });
    }, seed + 1);
    // pipe racks
    P.place(3, (x) => { for (let i = 0; i < 3; i++) rect(c, x - 50 * u, rt - 30 * u + i * 4 * u, 100 * u, 2.2 * u, ['#8b96a8', '#c9a227', '#5a6a80'][i]); rect(c, x - 50 * u, rt - 34 * u, 2 * u, 26 * u, '#3a4256'); rect(c, x + 48 * u, rt - 34 * u, 2 * u, 26 * u, '#3a4256'); }, seed + 2);
    // sodium floodlights
    P.place(4, (x) => { rect(c, x, rt - 64 * u, 1.8 * u, 56 * u, '#2a3142'); rect(c, x - 6 * u, rt - 66 * u, 14 * u, 4 * u, '#ffcf7a'); glow(c, x + 1 * u, rt - 62 * u, 30 * u, '#ffb347', 0.35); }, seed + 3);
  }, NEAR_W, NEAR_W / 2.6);
  B.layer(VERGE, rt - 30 * u, rt + 1, (P) => {
    const { c, w } = P;
    // the perimeter: concrete barriers and a chain-link fence with warning signs
    for (let x = 0; x < w; x += 24 * u) { poly(c, [x, rt, x + 23 * u, rt, x + 20 * u, rt - 10 * u, x + 3 * u, rt - 10 * u], '#9aa1ab'); rect(c, x + 3 * u, rt - 10 * u, 17 * u, 1.2 * u, '#c9ced6'); }
    c.strokeStyle = 'rgba(160,170,190,0.45)'; c.lineWidth = 0.6 * u; c.beginPath();
    for (let x = 0; x < w; x += 4 * u) { c.moveTo(x, rt - 10 * u); c.lineTo(x + 6 * u, rt - 28 * u); c.moveTo(x + 6 * u, rt - 10 * u); c.lineTo(x, rt - 28 * u); }
    c.stroke();
    for (let x = 0; x < w; x += 30 * u) rect(c, x, rt - 30 * u, 1.6 * u, 20 * u, '#5a6474');
    for (let x = 0, i = 0; x < w; x += 140 * u, i++) {
      rect(c, x + 60 * u, rt - 27 * u, 34 * u, 12 * u, i % 2 ? '#ffc61a' : '#d6202a');
      P.text(i % 2 ? 'HAZARD AREA' : 'NO ENTRY', x + 60 * u, rt - 27 * u, 34 * u, 12 * u, i % 2 ? '#1b1b1f' : '#ffffff', 7 * u);
    }
  }, VERGE_W, VERGE_W / 2.2);
  B.fore((P) => {
    const { c, w } = P;
    const { rb } = B;
    rect(c, 0, rb + 4 * u, w, 3 * u, '#c9a227');
    for (let x = 0; x < w; x += 40 * u) rect(c, x, rb + 14 * u, 20 * u, 2 * u, 'rgba(255,210,90,0.5)');
  });
}

/** The pad: flame trench, gantry, the rocket venting, searchlights; x = rocket centre. */
function launchPad(P: Paint, x: number, yb: number, s: number, rocketOn: boolean) {
  const { c, emit } = P;
  poly(c, [x - 60 * s, yb, x + 60 * s, yb, x + 44 * s, yb - 10 * s, x - 44 * s, yb - 10 * s], '#3a4256');
  rect(c, x - 18 * s, yb - 10 * s, 36 * s, 4 * s, '#1a1f2c');
  gantryTower(c, x - 30 * s, yb - 10 * s, 104 * s, s, '#b33a2a');
  if (rocketOn) {
    rocket(c, x, yb - 12 * s, s);
    emit({ x: x - 8 * s, y: yb - 66 * s, k: 'steam', a: 1.4, col: 'rgba(235,242,255,0.42)', reach: 100 });
    emit({ x: x + 4 * s, y: yb - 20 * s, k: 'steam', a: 1.2, col: 'rgba(235,242,255,0.35)', reach: 100 });
  }
  emit({ x: x - 23 * s, y: yb - 140 * s, k: 'beacon', col: '#ff3b3b', a: 2.2 });
  emit({ x: x - 70 * s, y: yb - 2 * s, k: 'search', a: 200, col: 'rgba(200,225,255,0.1)', reach: 220 });
  emit({ x: x + 70 * s, y: yb - 2 * s, k: 'search', a: 200, col: 'rgba(200,225,255,0.09)', reach: 220 });
  glow(c, x, yb - 60 * s, 90 * s, '#9cc4ff', 0.18);
  // the water tower for the deluge
  rect(c, x + 74 * s, yb - 54 * s, 2 * s, 44 * s, '#3a4256'); rect(c, x + 88 * s, yb - 54 * s, 2 * s, 44 * s, '#3a4256');
  ell(c, x + 82 * s, yb - 60 * s, 14 * s, 9 * s, '#c9d2de');
}

const gantry = (B: RecipeBuilder) => {
  const { u, hz, span } = B;
  starwardFar(B);
  const g = hz + span * 0.42;
  B.layer(MID, hz - 150 * u, hz + span * 0.6, (P) => {
    const { c, w } = P;
    rect(c, 0, g, w, hz + span * 0.6 - g, '#121828');
    P.at(0.45, (x) => launchPad(P, x, g, 1.05 * u, true));
    // the countdown board
    P.at(0.86, (x) => {
      rect(c, x - 2 * u, g - 36 * u, 3 * u, 36 * u, '#2a3142');
      rect(c, x - 34 * u, g - 58 * u, 68 * u, 22 * u, '#06080f');
      rect(c, x - 34 * u, g - 58 * u, 68 * u, 2 * u, '#3a4256');
      P.text('T- 00:42:17', x - 32 * u, g - 56 * u, 64 * u, 18 * u, '#ff9a2a', 14 * u);
    });
    // blast walls
    P.place(3, (x) => poly(c, [x - 26 * u, g + 4 * u, x + 26 * u, g + 4 * u, x + 20 * u, g - 12 * u, x - 20 * u, g - 12 * u], '#2a3142'), 121);
    haze(P, hz - 150 * u, hz + span * 0.6, '#2a3d6e', 0.05, 0.12);
  }, MID_W, MID_W / 2.4);
  starwardNear(B, 130);
};

/** A rocket lifting off the far pad on a cycle (drawn live): plume, smoke column and a rising flame. */
function liftoffMover(frac: number, par: number, widthMul: number) {
  return (L: LiveCtx) => {
    const { ctx, u, hz, span, t } = L;
    const cyc = drift(t + 4, 30) / 30; // first liftoff ~4 s into a race, then every 30 s
    const g = hz + span * 0.42;
    const s = 0.8 * u;
    for (const x of tileXs(L, frac, par, widthMul)) {
      if (x < -120 * u || x > L.W + 120 * u) continue;
      const rise = L.still ? 0 : Math.max(0, cyc - 0.05) ** 1.8 * (g + 40 * u);
      const yb = g - 10 * s - rise;
      if (!L.still && cyc > 0.04) {
        // the smoke column it leaves, widening as it climbs
        ctx.fillStyle = 'rgba(210,214,224,0.35)';
        ctx.beginPath(); ctx.moveTo(x - 6 * s, yb); ctx.lineTo(x + 6 * s, yb); ctx.lineTo(x + 30 * s, g); ctx.lineTo(x - 30 * s, g); ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(230,232,240,0.5)';
        ctx.beginPath(); ctx.ellipse(x, g - 6 * s, 60 * s, 12 * s, 0, 0, 7); ctx.fill();
        // the flame
        const f = 0.8 + 0.2 * Math.sin(t * 23);
        ctx.fillStyle = 'rgba(255,170,60,0.9)';
        ctx.beginPath(); ctx.moveTo(x - 6 * s, yb); ctx.quadraticCurveTo(x, yb + 46 * s * f, x + 6 * s, yb); ctx.fill();
        ctx.fillStyle = 'rgba(255,245,210,0.95)';
        ctx.beginPath(); ctx.moveTo(x - 3 * s, yb); ctx.quadraticCurveTo(x, yb + 22 * s * f, x + 3 * s, yb); ctx.fill();
      }
      if (yb > -90 * s) {
        // the rocket itself
        ctx.fillStyle = '#f4f5f6'; ctx.fillRect(x - 4 * s, yb - 60 * s, 8 * s, 60 * s);
        ctx.fillStyle = '#1b1b1f'; ctx.fillRect(x - 4 * s, yb - 38 * s, 8 * s, 2 * s);
        ctx.fillStyle = '#1f4fbf'; ctx.fillRect(x - 4 * s, yb - 54 * s, 8 * s, 4 * s);
        ctx.fillStyle = '#f4f5f6'; ctx.beginPath(); ctx.moveTo(x - 4 * s, yb - 60 * s); ctx.lineTo(x + 4 * s, yb - 60 * s); ctx.lineTo(x, yb - 72 * s); ctx.fill();
      }
    }
  };
}

const crawler = (B: RecipeBuilder) => {
  const { u, hz, span } = B;
  starwardFar(B);
  const g = hz + span * 0.42;
  B.layer(MID, hz - 150 * u, hz + span * 0.6, (P) => {
    const { c, w, k } = P;
    rect(c, 0, g, w, hz + span * 0.6 - g, '#121828');
    // the crawlerway itself: twin gravel lanes running off toward the pads
    rect(c, 0, g + 6 * u, w, 5 * u, '#3a3f4c'); rect(c, 0, g + 14 * u, w, 5 * u, '#3a3f4c');
    // the far pad (its rocket lifts off live) and the near one with the crawler transporter under a rocket
    P.at(0.22, (x) => launchPad(P, x, g, 0.8 * u, false));
    P.at(0.66, (x) => {
      const y = g + 6 * u, s = 0.9 * u;
      // the transporter: a flat deck on four tracked trucks, a mobile launcher and its tower
      rect(c, x - 60 * s, y - 14 * s, 120 * s, 10 * s, '#5a6474');
      for (const d of [-48, -20, 20, 48]) { rect(c, x + d * s - 12 * s, y - 6 * s, 24 * s, 8 * s, '#2a3142'); for (let i = 0; i < 4; i++) disc(c, x + d * s - 9 * s + i * 6 * s, y - 2 * s, 2 * s, '#5a6474'); }
      rect(c, x - 50 * s, y - 24 * s, 100 * s, 10 * s, '#3a4256');
      gantryTower(c, x - 36 * s, y - 24 * s, 96 * s, s, '#7d8696');
      rocket(c, x + 2 * s, y - 26 * s, s);
      glow(c, x, y - 70 * s, 80 * s, '#cfe0ff', 0.14);
      P.emit({ x: x - 60 * s, y: y - 14 * s, k: 'blink', col: '#ffb020', a: 3 });
      P.emit({ x: x + 60 * s, y: y - 14 * s, k: 'blink', col: '#ffb020', a: 3.4 });
    });
    P.at(0.9, (x) => { for (let i = 0; i < 3; i++) pylon(k, x + i * 46 * u, g + 2 * u, 40 * u, '#2a3142'); });
    haze(P, hz - 150 * u, hz + span * 0.6, '#2a3d6e', 0.05, 0.12);
  }, MID_W, MID_W / 2.4);
  B.live(liftoffMover(0.22, MID, MID_W));
  starwardNear(B, 140);
};

// ---------------------------------------------------------------- registry and road dressing

const R = (build: (B: RecipeBuilder) => void, pal?: Partial<Pal>, clouds?: number): Recipe => ({ build, pal, clouds });

/** The Apex Frontier's recipes, spread into sceneryTracks.ts RECIPES. */
export const APEX_RECIPES: Record<string, Recipe> = {
  ironwall: R(ironwall, { sky: ['#2a5c9e', '#86b8de', '#e9eef0'], sunX: 0.3, sunY: 0.3, sunR: 0.05, cloud: 'rgba(255,255,255,0.85)', ground: '#6a6058', haze: '#dfe8ee', rim: 'rgba(255,250,235,0.55)' }, 3),
  caldera: R(caldera, { sky: ['#1a0d18', '#5a1a26', '#ff6a2a'], sun: '#ffd0a0', sunGlow: 'rgba(255,80,40,0.55)', sunX: 0.8, sunY: 0.86, sunR: 0.06, moon: false, stars: true, cloud: 'rgba(70,46,50,0.55)', ground: '#241c1c', haze: '#ff7a3a', rim: 'rgba(255,140,60,0.5)' }, 4),
  icerun: R(icerun, { sky: ['#020814', '#08203a', '#17505e'], sun: '#eef4ff', sunGlow: 'rgba(150,255,210,0.25)', sunX: 0.18, sunY: 0.22, sunR: 0.03, moon: true, stars: true, cloud: 'rgba(60,90,120,0.2)', ground: '#9fc8d6', haze: '#1d5a6a', rim: 'rgba(150,255,210,0.35)' }, 0),
  gantry: R(gantry, { sky: ['#01030c', '#0b1838', '#2a3d6e'], sun: '#eef0ff', sunX: 0.85, sunY: 0.2, sunR: 0.025, moon: true, stars: true, cloud: 'rgba(60,80,130,0.25)', ground: '#121828', haze: '#2a3d6e', rim: 'rgba(190,220,255,0.35)' }, 2),
  crawler: R(crawler, { sky: ['#02030e', '#121a40', '#4a3a70'], sun: '#eef0ff', sunX: 0.12, sunY: 0.24, sunR: 0.025, moon: true, stars: true, cloud: 'rgba(80,70,130,0.25)', ground: '#121828', haze: '#3a3f70', rim: 'rgba(200,210,255,0.35)' }, 2),
};

export interface ApexRoadView { ctx: C2; W: number; roadTop: number; roadBot: number; dpr: number; reduced: boolean; t: number; scroll: number }

/** Road dressing for an Apex course (true when drawn): replaces the area-look dressing in scene.drawRoadDressing. */
export function apexRoadDressing(trackId: string, v: ApexRoadView): boolean {
  const { ctx, W, roadTop: rt, roadBot: rb, dpr: u, scroll } = v;
  const h = rb - rt;
  switch (trackId) {
    case 'ironwall': {
      // the crest's expansion joints between the dam blocks
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      for (let k = 0; k < 6; k++) { const x = drift(k * 190 * u - scroll, W + 190 * u) - 95 * u; ctx.fillRect(x, rt, 2 * u, h); }
      return true;
    }
    case 'caldera': {
      // ash along the edges, and lava glow in cracks near the far kerb
      ctx.fillStyle = 'rgba(40,32,32,0.5)';
      for (let k = 0; k < 7; k++) { const x = drift(k * 167 * u - scroll, W + 160 * u) - 80 * u; ctx.beginPath(); ctx.ellipse(x, rt + 2 * u, 42 * u, 4 * u, 0, 0, 7); ctx.fill(); }
      ctx.fillStyle = v.reduced ? 'rgba(255,110,40,0.4)' : `rgba(255,110,40,${(0.35 + 0.15 * Math.sin(v.t * 2.3)).toFixed(3)})`;
      for (let k = 0; k < 5; k++) { const x = drift(k * 241 * u - scroll, W + 200 * u) - 100 * u; ctx.fillRect(x, rt + 3 * u, 22 * u, 1.4 * u); ctx.fillRect(x + 20 * u, rt + 4 * u, 1.4 * u, 6 * u); }
      return true;
    }
    case 'icerun': {
      // polished ice streaks with the aurora in them
      for (let k = 0; k < 6; k++) {
        const x = drift(k * 211 * u - scroll, W + 200 * u) - 100 * u;
        ctx.fillStyle = k % 2 ? 'rgba(200,240,255,0.16)' : 'rgba(110,255,200,0.12)';
        ctx.fillRect(x, rt + h * (0.15 + (k % 3) * 0.25), 70 * u, 2 * u);
      }
      ctx.fillStyle = 'rgba(240,248,252,0.5)';
      for (let k = 0; k < 8; k++) { const x = drift(k * 157 * u - scroll, W + 160 * u) - 80 * u; ctx.beginPath(); ctx.ellipse(x, rb - 2 * u, 30 * u, 3 * u, 0, 0, 7); ctx.fill(); }
      return true;
    }
    case 'gantry': case 'crawler': {
      // deluge water on the concrete, catching the floodlights
      for (let k = 0; k < 5; k++) {
        const x = drift(k * 263 * u - scroll * 0.6, W + 220 * u) - 110 * u;
        ctx.fillStyle = k % 2 ? 'rgba(255,200,110,0.12)' : 'rgba(170,210,255,0.12)';
        ctx.fillRect(x, rt + 4 * u, 12 * u, h - 8 * u);
      }
      return true;
    }
  }
  return false;
}
