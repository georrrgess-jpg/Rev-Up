// Rev Up — 1.18 Mastery Tiers: the premium metal around the tier rewards. The tier medal (drawn by the Mastery sheet
// into small canvases, and by the rank-up ceremony), and the showroom's live mastery stage: the Legend aura with
// floating motes, a pulsing two-tone underglow, a slow pearl sweep over Legend paint, and the plinth's tier medal and
// "LEGEND" plate. All procedural Canvas 2D; the car itself stays a cached bitmap, only these light layers animate.
import { MASTERY } from '../data/mastery';
import { TIER_METAL, TIER_NAME, type Tier } from '../data/masteryTiers';
import type { CarId } from '../data/tables';
import { type CarStyle, carAnchors, carBodyPath } from './car';
import { isSig, mixc, shade, sigArt, tierGlyph, tierRank } from './masteryKit';

const TAU = Math.PI * 2;

/**
 * A premium medal for a tier, centred at (x, y), `size` px across. A knurled, embossed rim, a domed metal face in the
 * tier's metals (TIER_METAL), an engraved glyph (chevrons ×1–3, a star for Platinum, a crown for Legend), a ring of
 * beading, and a sheen that sweeps across as `t` (seconds) advances. Legend adds a gem and a soft aura.
 */
export function drawMasteryMedal(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, tier: Tier, t = 0) {
  const r = size / 2;
  if (r < 1) return;
  const [base, light, dark] = TIER_METAL[tier];
  const legend = tier === 'legend', plat = tier === 'platinum';
  ctx.save();
  if (legend) {
    // a soft violet-gold aura with slow rays behind the medal
    const au = ctx.createRadialGradient(x, y, r * 0.5, x, y, r * 1.6);
    au.addColorStop(0, 'rgba(255,211,110,0.45)'); au.addColorStop(0.5, 'rgba(139,92,255,0.25)'); au.addColorStop(1, 'rgba(139,92,255,0)');
    ctx.fillStyle = au; ctx.beginPath(); ctx.arc(x, y, r * 1.6, 0, TAU); ctx.fill();
    ctx.save(); ctx.translate(x, y); ctx.rotate(t * 0.25); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 8; i++) {
      ctx.rotate(TAU / 8);
      const g = ctx.createLinearGradient(0, 0, r * 1.55, 0);
      g.addColorStop(0, 'rgba(255,230,160,0.28)'); g.addColorStop(1, 'rgba(255,230,160,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(r * 1.55, -r * 0.09); ctx.lineTo(r * 1.55, r * 0.09); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }
  // drop shadow
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath(); ctx.ellipse(x + r * 0.05, y + r * 0.1, r * 1.0, r * 1.0, 0, 0, TAU); ctx.fill();
  // the knurled rim: alternating lit and shaded facets under a bevel gradient
  const bevel = ctx.createLinearGradient(x - r, y - r, x + r, y + r);
  bevel.addColorStop(0, light); bevel.addColorStop(0.45, base); bevel.addColorStop(1, dark);
  ctx.fillStyle = bevel; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  if (r > 10) {
    const n = Math.max(24, Math.min(60, Math.round(r * 1.2)));
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    for (let i = 0; i < n; i += 2) {
      const a0 = (i / n) * TAU, a1 = ((i + 1) / n) * TAU;
      ctx.beginPath(); ctx.moveTo(x + Math.cos(a0) * r * 0.86, y + Math.sin(a0) * r * 0.86); ctx.arc(x, y, r, a0, a1); ctx.lineTo(x + Math.cos(a1) * r * 0.86, y + Math.sin(a1) * r * 0.86); ctx.closePath(); ctx.fill();
    }
  }
  // the raised inner lip and the domed face
  ctx.strokeStyle = shade(dark, -0.2); ctx.lineWidth = Math.max(1, r * 0.06);
  ctx.beginPath(); ctx.arc(x, y, r * 0.84, 0, TAU); ctx.stroke();
  const face = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.05, x, y, r * 0.84);
  face.addColorStop(0, legend ? '#c9a8ff' : light); face.addColorStop(0.55, base); face.addColorStop(1, dark);
  ctx.fillStyle = face; ctx.beginPath(); ctx.arc(x, y, r * 0.8, 0, TAU); ctx.fill();
  if (legend) {
    // the Legend face: deep violet enamel under a gold ring
    const en = ctx.createRadialGradient(x - r * 0.2, y - r * 0.25, r * 0.05, x, y, r * 0.66);
    en.addColorStop(0, '#6a3fe0'); en.addColorStop(1, '#1d0b48');
    ctx.fillStyle = en; ctx.beginPath(); ctx.arc(x, y, r * 0.66, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#ffd36e'; ctx.lineWidth = Math.max(1, r * 0.05); ctx.beginPath(); ctx.arc(x, y, r * 0.68, 0, TAU); ctx.stroke();
  } else {
    ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = Math.max(0.8, r * 0.03); ctx.beginPath(); ctx.arc(x, y, r * 0.66, 0, TAU); ctx.stroke();
    ctx.strokeStyle = mixc(light, light, 0, 0.55); ctx.beginPath(); ctx.arc(x, y + r * 0.02, r * 0.64, Math.PI * 0.1, Math.PI * 0.9); ctx.stroke();
  }
  // beading round the face
  if (r > 14) {
    ctx.fillStyle = legend ? '#ffd36e' : mixc(light, light, 0, 0.85);
    for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU; ctx.beginPath(); ctx.arc(x + Math.cos(a) * r * 0.735, y + Math.sin(a) * r * 0.735, r * 0.025, 0, TAU); ctx.fill(); }
  }
  // the engraved glyph: a lit lower edge, a dark cut
  const gs = r * (legend ? 0.78 : 0.86);
  const gy = y + (legend ? r * 0.08 : 0);
  if (legend) { tierGlyph(ctx, x, gy, gs, tier, '#7a4f10', -1); tierGlyph(ctx, x, gy - r * 0.03, gs, tier, '#ffd36e', -1); }
  else { tierGlyph(ctx, x + r * 0.02, gy + r * 0.035, gs, tier, mixc(light, light, 0, 0.9), -1); tierGlyph(ctx, x, gy, gs, tier, shade(dark, -0.25), -1); }
  if (legend) {
    // a cut gem above the crown
    const gx = x, gyy = y - r * 0.38, s = r * 0.16;
    const gem = ctx.createLinearGradient(gx - s, gyy - s, gx + s, gyy + s);
    gem.addColorStop(0, '#ffffff'); gem.addColorStop(0.4, '#ff8ad8'); gem.addColorStop(1, '#6a2cff');
    ctx.fillStyle = gem; ctx.beginPath(); ctx.moveTo(gx, gyy - s); ctx.lineTo(gx + s * 0.8, gyy); ctx.lineTo(gx, gyy + s); ctx.lineTo(gx - s * 0.8, gyy); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.beginPath(); ctx.moveTo(gx, gyy - s); ctx.lineTo(gx + s * 0.3, gyy - s * 0.1); ctx.lineTo(gx - s * 0.3, gyy - s * 0.1); ctx.closePath(); ctx.fill();
  }
  // the sheen: a slanted band sweeping across the whole medal every few seconds
  const ph = ((t * 0.32) % 1.6) - 0.3;
  if (ph > -0.25 && ph < 1.25) {
    ctx.save(); ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.clip();
    const sx = x - r * 1.3 + ph * r * 2.6;
    const sh = ctx.createLinearGradient(sx - r * 0.35, y - r, sx + r * 0.35, y + r);
    sh.addColorStop(0, 'rgba(255,255,255,0)'); sh.addColorStop(0.5, 'rgba(255,255,255,0.55)'); sh.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = sh; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    ctx.restore();
  }
  // a top-left specular and, for Platinum and Legend, a four-point glint that twinkles
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.beginPath(); ctx.ellipse(x - r * 0.35, y - r * 0.5, r * 0.28, r * 0.1, -0.6, 0, TAU); ctx.fill();
  if ((plat || legend) && r > 8) {
    const k = 0.6 + 0.4 * Math.sin(t * 3.1);
    const gx = x + r * 0.55, gy2 = y - r * 0.55, s = r * 0.35 * k;
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.beginPath(); ctx.moveTo(gx, gy2 - s); ctx.lineTo(gx + s * 0.12, gy2 - s * 0.12); ctx.lineTo(gx + s, gy2); ctx.lineTo(gx + s * 0.12, gy2 + s * 0.12);
    ctx.lineTo(gx, gy2 + s); ctx.lineTo(gx - s * 0.12, gy2 + s * 0.12); ctx.lineTo(gx - s, gy2); ctx.lineTo(gx - s * 0.12, gy2 - s * 0.12); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

// ---------------------------------------------------------------- the showroom's mastery stage

/** Does this style carry anything the showroom animates (a signature glow, Legend paint or the Legend tier)? */
export function masteryStageLive(style?: CarStyle): boolean {
  return !!style && (isSig(style.kit?.underglow) || style.material === 'legend' || style.tier === 'legend');
}

/** Floating motes for the Legend aura: fixed seeds, positions from the clock (no state). */
function motes(ctx: CanvasRenderingContext2D, cx: number, baseY: number, w: number, h: number, t: number, cols: string[]) {
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 26; i++) {
    const s1 = (i * 0.618034) % 1, s2 = (i * 0.754877) % 1, s3 = (i * 0.569840) % 1;
    const life = 5 + s2 * 4, ph = ((t / life + s3) % 1);
    const x = cx + (s1 - 0.5) * w + Math.sin(t * 0.7 + i) * w * 0.02;
    const y = baseY - ph * h;
    const a = Math.sin(ph * Math.PI) * 0.8;
    const r = 1 + s2 * 2.2;
    ctx.fillStyle = mixc(cols[i % cols.length], cols[i % cols.length], 0, a);
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    ctx.fillStyle = mixc(cols[i % cols.length], cols[i % cols.length], 0, a * 0.2);
    ctx.beginPath(); ctx.arc(x, y, r * 3, 0, TAU); ctx.fill();
  }
  ctx.restore();
}

/**
 * Draw the live mastery layers round a car drawn with drawCar(ctx, id, x, gy, len, …). `phase` 'behind' goes before the
 * car (the Legend aura, light shafts and motes, the underglow pool), 'front' after it (the pearl sweep over Legend
 * paint, the plinth medal and the LEGEND plate). `t` is ms (performance.now), or < 0 for a still frame.
 */
export function drawMasteryStage(ctx: CanvasRenderingContext2D, phase: 'behind' | 'front', id: CarId, x: number, gy: number, len: number, style: CarStyle | undefined, t: number, H: number) {
  if (!style) return;
  const tier = style.tier;
  const legend = tier === 'legend';
  const sig = MASTERY[id]?.sig;
  const s = t < 0 ? 0 : t / 1000;
  const cx = x + len / 2;
  if (phase === 'behind') {
    if (legend) {
      // a volumetric column of violet-gold light behind the car, slow rays and rising motes
      const au = ctx.createRadialGradient(cx, gy - len * 0.2, len * 0.05, cx, gy - len * 0.15, len * 0.85);
      au.addColorStop(0, 'rgba(255,211,110,0.30)'); au.addColorStop(0.45, 'rgba(139,92,255,0.22)'); au.addColorStop(1, 'rgba(60,20,140,0)');
      ctx.fillStyle = au; ctx.fillRect(cx - len, gy - H, len * 2, H + len * 0.2);
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 5; i++) {
        const sw = Math.sin(s * 0.3 + i * 1.7) * len * 0.05;
        const bx = cx + (i - 2) * len * 0.2 + sw;
        const g = ctx.createLinearGradient(0, gy - H, 0, gy);
        g.addColorStop(0, 'rgba(255,230,170,0)'); g.addColorStop(0.6, `rgba(255,230,170,${0.06 + 0.04 * Math.sin(s + i)})`); g.addColorStop(1, 'rgba(180,140,255,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.moveTo(bx - len * 0.02, gy - H); ctx.lineTo(bx + len * 0.02, gy - H); ctx.lineTo(bx + len * 0.09, gy); ctx.lineTo(bx - len * 0.09, gy); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
      motes(ctx, cx, gy, len * 1.25, Math.min(H * 0.9, len * 0.8), s, ['#ffd36e', '#b38cff', sig?.glow ?? '#ffffff']);
    }
    if (isSig(style.kit?.underglow) && sig) {
      // a pulsing two-tone pool under the car: the glow breathes, the second tone swells against it
      const c2 = sigArt(id)?.glow2 ?? sig.glow;
      const k = t < 0 ? 0.5 : 0.5 + 0.5 * Math.sin(s * 2.1);
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (const [col, a, rx] of [[sig.glow, 0.32 + 0.22 * k, 0.62], [c2, 0.18 + 0.22 * (1 - k), 0.78]] as const) {
        const g = ctx.createRadialGradient(cx, gy, 0, cx, gy, len * rx);
        g.addColorStop(0, mixc(col, col, 0, a)); g.addColorStop(1, mixc(col, col, 0, 0));
        ctx.fillStyle = g; ctx.save(); ctx.translate(cx, gy); ctx.scale(1, 0.16); ctx.translate(-cx, -gy);
        ctx.beginPath(); ctx.arc(cx, gy, len * rx, 0, TAU); ctx.fill(); ctx.restore();
      }
      ctx.restore();
    }
    return;
  }
  // ---- front
  if (style.material === 'legend' && t >= 0) {
    // the pearl sweep: an iridescent band travels nose to tail across the paint every ~5 s
    const ph = ((s / 5) % 1) * 1.6 - 0.3;
    if (ph > -0.3 && ph < 1.3) {
      ctx.save();
      carBodyPath(ctx, id, x, gy, len); ctx.clip();
      const bx = x + len * (1.1 - ph * 1.2);
      const g = ctx.createLinearGradient(bx - len * 0.16, gy - len * 0.3, bx + len * 0.16, gy);
      g.addColorStop(0, 'rgba(139,92,255,0)'); g.addColorStop(0.35, 'rgba(160,120,255,0.35)'); g.addColorStop(0.5, 'rgba(255,245,220,0.55)');
      g.addColorStop(0.65, mixc(sig?.glow ?? '#5ef2ff', '#ffffff', 0.2, 0.35)); g.addColorStop(1, 'rgba(255,211,110,0)');
      ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = g; ctx.fillRect(bx - len * 0.3, gy - len * 0.5, len * 0.6, len * 0.5);
      ctx.restore();
    }
  }
  if (tier) {
    // the plinth's tier medal under the nose, and the LEGEND plate in front of the car
    const ms = Math.max(18, Math.min(44, len * 0.075));
    const a = carAnchors(id, x, gy, len);
    if (legend) {
      const pw = Math.max(88, len * 0.26), ph2 = Math.max(18, len * 0.05), py = gy + ph2 * 0.35;
      const plate = ctx.createLinearGradient(0, py, 0, py + ph2);
      plate.addColorStop(0, '#2a1458'); plate.addColorStop(1, '#120628');
      ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.beginPath(); ctx.roundRect(cx - pw / 2 + 2, py + 3, pw, ph2, ph2 * 0.25); ctx.fill();
      ctx.fillStyle = plate; ctx.beginPath(); ctx.roundRect(cx - pw / 2, py, pw, ph2, ph2 * 0.25); ctx.fill();
      const edge = ctx.createLinearGradient(cx - pw / 2, 0, cx + pw / 2, 0);
      edge.addColorStop(0, '#7a5410'); edge.addColorStop(0.5, '#ffe7a0'); edge.addColorStop(1, '#7a5410');
      ctx.strokeStyle = edge; ctx.lineWidth = Math.max(1.2, ph2 * 0.08); ctx.stroke();
      ctx.font = `800 ${Math.round(ph2 * 0.58)}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const tg = ctx.createLinearGradient(0, py, 0, py + ph2);
      tg.addColorStop(0, '#fff3c8'); tg.addColorStop(1, '#d9a92f');
      ctx.fillStyle = tg;
      const txt = 'L E G E N D';
      ctx.fillText(txt, cx + ms * 0.35, py + ph2 * 0.54);
      drawMasteryMedal(ctx, cx - pw / 2 + ph2 * 0.2, py + ph2 * 0.5, ph2 * 1.5, 'legend', s);
    } else {
      drawMasteryMedal(ctx, a.nose.x + ms * 0.2, gy + ms * 0.25, ms, tier, s);
    }
  }
}

/** A short label for a tier (the ceremony and the sheet). */
export const tierLabel = (t: Tier) => TIER_NAME[t];
export { tierRank };
