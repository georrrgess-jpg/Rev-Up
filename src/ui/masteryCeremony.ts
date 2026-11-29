// 1.18 Mastery rank-up ceremony — contract (REWARDFX implements; MASTERY calls it after a race's results close).
// A full-screen moment: darkness, a spotlight snaps on, the car on a plinth wearing its new reward, the tier medal drops
// and lands with a metallic hit and a shockwave, light rays and sparks in the tier's metals, then the rewards slide in
// as collectible cards with "Wear it" and "Continue". Continue works from the first frame (visible by ~0.7 s);
// reduced motion shows the finished still. The canvas part (renderCeremonyFrame) is pure, so the art sheet can show
// any frame (art.html?sheet=ceremony).
import type { App } from './app';
import type { CarId } from '../data/tables';
import { carById, finishStripe } from '../data/tables';
import { TIER_METAL, TIER_NAME, type Tier } from '../data/masteryTiers';
import { MASTERY } from '../data/mastery';
import { FACTORY_LOOKS, type CarStyle, drawHeroCar } from '../render/car';
import { drawMasteryMedal, drawMasteryStage } from '../render/masteryFx';
import { drawSigRim, mixc, sigRimArt, tierKit, tierRank } from '../render/masteryKit';
import { carStyle } from '../core/style';
import { masteryFanfare } from '../audio-api';
import { h } from './dom';
import './css/mastery-ceremony.css';

export interface CeremonyReward { label: string; kind: 'plate' | 'glow' | 'rims' | 'livery' | 'legend' | 'cash' | 'crates' | 'scrap' | 'part' | 'other' }

/** What a frame needs: the car and its look at the new tier. */
export interface CeremonyScene { car: CarId | string; tier: Tier; paint: string; trim: string; style?: CarStyle; reduced?: boolean }
/** Where the medal and the car sit (px); the overlay measures its layout, the art sheet uses the default. */
export interface CeremonyLayout { medalX: number; medalY: number; medalS: number; carX: number; carY: number; carLen: number }

const SPOT_ON = 260, DROP = 620, LAND = 950, END = 4000;
const TAU = Math.PI * 2;
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const hash = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

/** The default layout for a portrait phone frame (the overlay passes its measured one). */
export function ceremonyLayout(w: number, hh: number): CeremonyLayout {
  const medalS = Math.min(w * 0.36, hh * 0.19, 168);
  const carLen = Math.min(w * 0.84, hh * 0.62, 620);
  return { medalX: w / 2, medalY: hh * 0.03 + medalS * 0.62, medalS, carX: (w - carLen) / 2 - carLen * 0.02, carY: hh * 0.5, carLen };
}

/** Draw one frame of the ceremony at `ms` since it opened (reduced: the finished still). */
export function renderCeremonyFrame(ctx: CanvasRenderingContext2D, w: number, hh: number, sc: CeremonyScene, ms: number, lay = ceremonyLayout(w, hh)) {
  const t = sc.reduced ? END + 600 : ms;
  const [base, light] = TIER_METAL[sc.tier];
  const legend = sc.tier === 'legend';
  const style: CarStyle = sc.style ?? { kit: tierKit(sc.car, sc.tier), tier: sc.tier, ...(legend ? { material: 'legend' } : {}) };
  ctx.save();
  ctx.fillStyle = '#030305'; ctx.fillRect(0, 0, w, hh);
  // the landing shake (a few px, decaying over 0.35 s)
  const since = t - LAND;
  if (!sc.reduced && since > 0 && since < 350) { const k = (1 - since / 350) ** 2 * Math.min(10, w * 0.02); ctx.translate((hash(t) - 0.5) * k, (hash(t + 1) - 0.5) * k); }
  // the spotlight snaps on (a short flicker), then holds
  const spot = t < SPOT_ON ? 0 : t < SPOT_ON + 90 ? (Math.floor((t - SPOT_ON) / 30) % 2 ? 0.35 : 1) : 1;
  if (t < SPOT_ON) {
    // darkness: a few slow motes in the black
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    for (let i = 0; i < 12; i++) ctx.fillRect(hash(i) * w, ((hash(i + 9) * hh) - t * 0.02) % hh, 1.5, 1.5);
  }
  const { carX: cx0, carY: gy, carLen: len } = lay;
  const cx = cx0 + len / 2;
  const after = clamp(since / 600);
  const { medalX: mx, medalY: my, medalS: ms0 } = lay;
  if (t >= LAND) {
    // rays in the tier's metals, slowly turning
    ctx.save(); ctx.translate(mx, my); ctx.rotate(t / 6000); ctx.globalCompositeOperation = 'lighter';
    const n = legend ? 16 : 12, R = Math.max(w, hh) * 0.62;
    for (let i = 0; i < n; i++) {
      ctx.rotate(TAU / n);
      const g = ctx.createLinearGradient(0, 0, R, 0);
      g.addColorStop(0, mixc(i % 2 ? light : base, '#ffffff', 0.2, 0.32 * after)); g.addColorStop(1, mixc(base, base, 0, 0));
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(R, -R * 0.07); ctx.lineTo(R, R * 0.07); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }
  if (spot > 0) {
    // the ambient: the tier's colour warms the room behind the medal once it has landed
    const amb = ctx.createRadialGradient(lay.medalX, lay.medalY, 0, lay.medalX, lay.medalY, Math.max(w, hh) * 0.75);
    amb.addColorStop(0, mixc(base, base, 0, 0.1 + 0.28 * after)); amb.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = amb; ctx.fillRect(0, 0, w, hh);
    // the cone from above onto the plinth
    const cone = ctx.createLinearGradient(0, 0, 0, gy);
    cone.addColorStop(0, `rgba(255,248,232,${0.34 * spot})`); cone.addColorStop(1, `rgba(255,248,232,${0.06 * spot})`);
    ctx.fillStyle = cone;
    ctx.beginPath(); ctx.moveTo(cx - len * 0.08, 0); ctx.lineTo(cx + len * 0.08, 0); ctx.lineTo(cx + len * 0.7, gy + len * 0.04); ctx.lineTo(cx - len * 0.7, gy + len * 0.04); ctx.closePath(); ctx.fill();
    const pool = ctx.createRadialGradient(cx, gy, 0, cx, gy, len * 0.75);
    pool.addColorStop(0, `rgba(255,244,220,${0.38 * spot})`); pool.addColorStop(1, 'rgba(255,244,220,0)');
    ctx.save(); ctx.translate(cx, gy); ctx.scale(1, 0.18); ctx.fillStyle = pool; ctx.beginPath(); ctx.arc(0, 0, len * 0.75, 0, TAU); ctx.fill(); ctx.restore();
    // the plinth: a dark disc with a metal edge in the tier's colour
    const prx = len * 0.6, pry = len * 0.07, th = Math.max(4, len * 0.025);
    const side = ctx.createLinearGradient(cx - prx, 0, cx + prx, 0);
    side.addColorStop(0, '#0c0d10'); side.addColorStop(0.5, '#2e3239'); side.addColorStop(1, '#0a0b0d');
    ctx.fillStyle = side;
    ctx.beginPath(); ctx.ellipse(cx, gy + th, prx, pry, 0, 0, Math.PI); ctx.lineTo(cx - prx, gy); ctx.ellipse(cx, gy, prx, pry, 0, Math.PI, 0, true); ctx.closePath(); ctx.fill();
    const top = ctx.createRadialGradient(cx, gy - pry * 0.3, prx * 0.1, cx, gy, prx);
    top.addColorStop(0, '#3e434b'); top.addColorStop(1, '#16181c');
    ctx.fillStyle = top; ctx.beginPath(); ctx.ellipse(cx, gy, prx, pry, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = mixc(light, light, 0, 0.4 + 0.5 * after); ctx.lineWidth = Math.max(1.5, th * 0.35);
    ctx.beginPath(); ctx.ellipse(cx, gy + th * 0.5, prx * 1.005, pry * 1.02, 0, 0.08, Math.PI - 0.08); ctx.stroke();
    // the car: the Legend aura and the glow pool behind it, the car with a light sweep, its mastery layers in front
    ctx.globalAlpha = spot;
    drawMasteryStage(ctx, 'behind', sc.car as CarId, cx0, gy, len, style, t, gy);
    const sweep = clamp((t - SPOT_ON - 150) / 1100);
    drawHeroCar(ctx, sc.car, cx0, gy, len, { paint: sc.paint, trim: sc.trim, style, livery: finishStripe(sc.car as CarId, sc.paint), light: 0.85, wheelAngle: 0.35, nitro: tierRank(sc.tier) === 3 ? 0.85 : 0, sweep: sweep > 0 && sweep < 1 ? sweep : -1, rimLight: mixc(light, light, 0, 0.9) });
    drawMasteryStage(ctx, 'front', sc.car as CarId, cx0, gy, len, { ...style, tier: undefined }, t, gy);
    ctx.globalAlpha = 1;
  }
  // ---- the medal
  if (t >= DROP) {
    const p = clamp((t - DROP) / (LAND - DROP));
    let y = my, sx = 1, sy = 1;
    if (t < LAND) y = -ms0 + (my + ms0) * (p * p);
    else if (since < 220) { const k = Math.sin((since / 220) * Math.PI) * (1 - since / 220); sx = 1 + 0.14 * k; sy = 1 - 0.14 * k; y = my + ms0 * 0.03 * k; }
    else y = my + Math.sin((t - LAND) / 700) * ms0 * 0.015;
    if (t >= LAND) {
      // the shockwave: two rings and a flash
      for (const [d, lw] of [[0, 1], [110, 0.55]] as const) {
        const q = clamp((since - d) / 650);
        if (q <= 0 || q >= 1) continue;
        ctx.strokeStyle = mixc(light, '#ffffff', 0.3, (1 - q) * 0.85); ctx.lineWidth = Math.max(1.5, ms0 * 0.08 * (1 - q) * lw);
        ctx.beginPath(); ctx.arc(mx, my, ms0 * 0.5 + q * Math.max(w, hh) * 0.75, 0, TAU); ctx.stroke();
      }
      if (since < 160) { ctx.fillStyle = `rgba(255,250,235,${0.4 * (1 - since / 160)})`; ctx.fillRect(0, 0, w, hh); }
      // sparks: a burst from the landing, falling under gravity
      if (since < 1700) {
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        const s = since / 1000;
        for (let i = 0; i < 64; i++) {
          const a = hash(i) * TAU, v = (0.35 + hash(i + 50) * 0.75) * Math.max(w, hh) * 0.55;
          const x = mx + Math.cos(a) * v * s, yy = my + Math.sin(a) * v * s + 0.5 * hh * 0.9 * s * s;
          const life = 0.9 + hash(i + 99) * 0.8, al = clamp(1 - s / life);
          if (al <= 0) continue;
          ctx.fillStyle = mixc(i % 3 ? light : base, '#ffffff', i % 4 === 0 ? 0.7 : 0.1, al);
          const sz = 1.2 + hash(i + 7) * 2.4;
          ctx.fillRect(x - sz / 2, yy - sz / 2, sz * (1 + v / 900), sz);
        }
        ctx.restore();
      }
    }
    ctx.save(); ctx.translate(mx, y); ctx.scale(sx, sy);
    drawMasteryMedal(ctx, 0, 0, ms0, sc.tier, t / 1000);
    ctx.restore();
  }
  // ambient motes in the tier colours keep rising while it is open
  if (t > LAND) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 18; i++) {
      const life = 4 + hash(i + 3) * 3, ph = ((t / 1000) / life + hash(i)) % 1;
      const x = hash(i + 20) * w, y = hh * (1 - ph);
      ctx.fillStyle = mixc(i % 2 ? light : base, base, 0, Math.sin(ph * Math.PI) * 0.5 * after);
      ctx.beginPath(); ctx.arc(x, y, 1 + hash(i + 40) * 1.8, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }
  ctx.restore();
}

/** A small art chip for a reward card: the car's own piece where there is one. */
function rewardIcon(kind: CeremonyReward['kind'], car: string, tier: Tier): HTMLElement {
  const glyph: Partial<Record<CeremonyReward['kind'], string>> = { cash: '$', crates: '▣', scrap: '⚙', part: '✦', other: '★' };
  if (glyph[kind]) return h('span', { class: 'mc-ico txt', 'aria-hidden': 'true' }, glyph[kind]!);
  const cv = h('canvas', { class: 'mc-ico', width: 88, height: 88, 'aria-hidden': 'true' });
  const c = cv.getContext('2d');
  if (!c) return cv;
  const sig = MASTERY[car as CarId]?.sig;
  if (kind === 'plate' || kind === 'legend') drawMasteryMedal(c, 44, 44, 70, kind === 'legend' ? 'legend' : tier, 0.8);
  else if (kind === 'rims') {
    const art = sigRimArt(car);
    c.translate(44, 44); c.scale(1, -1);
    c.fillStyle = '#121213'; c.beginPath(); c.arc(0, 0, 40, 0, TAU); c.fill();
    c.fillStyle = '#07080a'; c.beginPath(); c.arc(0, 0, 32, 0, TAU); c.fill();
    if (art) drawSigRim(c, 31, art, true);
  } else if (kind === 'glow') {
    const g = c.createRadialGradient(44, 56, 2, 44, 56, 40);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.25, sig?.glow ?? '#5ef2ff'); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.fillRect(0, 0, 88, 88);
    c.fillStyle = sig?.caliper ?? '#ff3434'; c.beginPath(); c.roundRect(30, 18, 28, 22, 6); c.fill();
  } else if (kind === 'livery') {
    const g = c.createLinearGradient(6, 70, 82, 18);
    g.addColorStop(0, sig?.glow ?? '#ffd36e'); g.addColorStop(1, sig?.caliper ?? '#ffffff');
    c.fillStyle = g; c.beginPath(); c.moveTo(6, 64); c.lineTo(82, 22); c.lineTo(82, 40); c.lineTo(6, 78); c.closePath(); c.fill();
    c.fillStyle = sig?.glow ?? '#ffd36e'; c.beginPath(); c.moveTo(14, 46); c.quadraticCurveTo(36, 40, 44, 52); c.quadraticCurveTo(36, 46, 14, 50); c.fill();
  }
  return cv;
}

/** The look the car is shown in: its saved style with every reward up to this tier fitted. */
function sceneFor(app: App, car: CarId, tier: Tier): CeremonyScene {
  const s = app.game.state;
  const base = carStyle(s, car);
  const style: CarStyle = { ...base, kit: { ...(base.kit ?? {}), ...tierKit(car, tier) }, tier };
  const legend = tier === 'legend';
  if (legend) style.material = 'legend';
  const f = FACTORY_LOOKS[car];
  const paint = legend ? MASTERY[car]?.sig.paint ?? s.paints[car] ?? f?.paint ?? carById(car).paint : s.paints[car] ?? f?.paint ?? carById(car).paint;
  return { car, tier, paint, trim: f?.trim ?? carById(car).trim, style, reduced: !!s.settings.reducedMotion };
}

/** A full-screen rank-up moment: the car under a spotlight wearing its new reward, the tier medal landing, the rewards
 *  listed, a "Wear it" / "Continue" choice. Resolves when the player closes it. Never blocks input for more than ~1 s
 *  before Continue works; reduced motion shows a still version. */
export function playMasteryCeremony(app: App, opts: { car: CarId; tier: Tier; title: string; rewards: CeremonyReward[]; onWear?: () => void }): Promise<void> {
  return new Promise((resolve) => {
    const sc = sceneFor(app, opts.car, opts.tier);
    const reduced = !!sc.reduced;
    const sig = MASTERY[opts.car]?.sig;
    const canvas = h('canvas', { class: 'mc-canvas', 'aria-hidden': 'true' });
    const medalSlot = h('div', { class: 'mc-medal-slot' });
    const carSlot = h('div', { class: 'mc-car-slot' });
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', measure);
      el.removeEventListener('keydown', onKey);
      el.classList.add('out');
      window.setTimeout(() => { el.remove(); resolve(); }, reduced ? 0 : 220);
    };
    const cont = h('button', { class: 'btn primary mc-continue', onclick: close }, 'Continue');
    const wear = opts.onWear ? h('button', { class: 'btn mc-wear', onclick: () => { opts.onWear?.(); close(); } }, 'Wear it') : null;
    const cards = h('ul', { class: 'mc-cards', 'aria-label': 'Rewards' }, ...opts.rewards.map((r, i) =>
      h('li', { class: `mc-card k-${r.kind}`, style: `--i:${i}` }, rewardIcon(r.kind, opts.car, opts.tier), h('span', { class: 'mc-lbl' }, r.label))));
    const model = carById(opts.car).model;
    const title = h('div', { class: 'mc-title' },
      h('small', {}, `${model} · Mastery`),
      h('h2', {}, `${TIER_NAME[opts.tier]}`),
      h('p', {}, opts.title || (sig ? sig.name : '')));
    const el = h('div', { class: `mceremony t-${opts.tier}${reduced ? ' still' : ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': `${model} reached ${TIER_NAME[opts.tier]} mastery`, tabindex: '-1' },
      canvas,
      h('div', { class: 'mc-ui' }, medalSlot, title, carSlot, cards, h('div', { class: 'mc-actions' }, wear, cont)));
    const [base, light, dark] = TIER_METAL[opts.tier];
    el.style.setProperty('--m-base', base); el.style.setProperty('--m-light', light); el.style.setProperty('--m-dark', dark);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); close(); } };
    el.addEventListener('keydown', onKey);
    app.root.append(el);
    let lay: CeremonyLayout | undefined;
    let W = 0, H = 0, dpr = 1;
    function measure() {
      const r = el.getBoundingClientRect();
      dpr = Math.min(2, window.devicePixelRatio || 1);
      W = r.width; H = r.height;
      canvas.width = Math.max(1, Math.round(W * dpr)); canvas.height = Math.max(1, Math.round(H * dpr));
      const m = medalSlot.getBoundingClientRect(), c = carSlot.getBoundingClientRect();
      const medalS = Math.min(m.height * 0.94, W * 0.4, 168);
      const carLen = Math.min(W * 0.84, (c.height / 0.42) * 0.86, 620);
      lay = { medalX: W / 2, medalY: m.top - r.top + m.height / 2, medalS, carX: (W - carLen) / 2 - carLen * 0.02, carY: Math.min(c.bottom - r.top - carLen * 0.06, c.top - r.top + c.height * 0.5 + carLen * 0.16), carLen };
    }
    measure();
    window.addEventListener('resize', measure);
    cont.focus({ preventScroll: true });
    const t0 = performance.now();
    let raf = 0, last = -1;
    const ctx = canvas.getContext('2d');
    const frame = (now: number) => {
      if (closed || !ctx || !lay) return;
      const ms = now - t0;
      // full rate through the landing, then ~30 fps for the slow ambient (rays, sheen, motes)
      if (ms < 2200 || now - last > 32) {
        last = now;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        renderCeremonyFrame(ctx, W, H, sc, ms, lay);
      }
      if (!reduced) raf = requestAnimationFrame(frame);
    };
    if (reduced) frame(t0 + END);
    else raf = requestAnimationFrame(frame);
    masteryFanfare(opts.tier, reduced ? 0.05 : LAND / 1000);
  });
}
