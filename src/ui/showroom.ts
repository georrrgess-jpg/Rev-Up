import { carCap, carWithCap, uprateEligible, uprateOffer, uprateOpen } from '../core/uprate'; // 1.22 Beyond Ten
import { openUprate } from './uprate'; // 1.22 Beyond Ten: the Uprate garage job
import { buyView, type BuyView } from '../core/buyCar';
import type { CarStyle, PaintMaterial, WheelSetId } from '../render/car';
import * as S from '../core/style';
import { carStyle } from '../core/style';
import { sfx } from '../audio';
import type { GameEvent } from '../core/events';
import { computeLoadout } from '../core/loadout';
import * as P from '../core/progression';
import { STYLE_ITEMS, StyleItem, BLUEPRINT_FINISHES, type CarClass, CarId, DISTRICTS, ENABLED_CARS, EVENTS, SIGNATURE_FINISHES, carById, finishStripe } from '../data/tables';
import * as RR from '../core/rivalRuns'; // 1.10 Redline Series: the earned car's card
import { FACTORY_LOOKS, LIVERIES, PLATFORM_CARS, drawCar, drawCarGlow, fitCanvas } from '../render/car';
import { drawMasteryStage, masteryStageLive } from '../render/masteryFx'; // 1.18 Mastery Tiers: the Legend aura, plinth medal
import { kitColour } from '../data/kit'; // 1.15 Sound & Style
import { openCustomize } from './customize';
import { FINISH_HOW } from '../core/looks'; // 1.26 Custom Garage: shared with Customize's Paint tab
import { medal, openMastery } from './mastery'; // 1.17 Car Mastery (1.28: the car page's Mastery tile)
import * as MA from '../core/mastery';
import { TIER_NAME } from '../data/masteryTiers';
import { metalFor } from '../render/parts';
import { openGoalSheet } from './goalCard';
import { canPickGoal, currentGoal, goalOptions, pickGoal } from './contracts';
import './css/showroom28.css'; // 1.28 Menu Redesign: Collection grid + Car detail
import { mph } from '../core/units';
import { openFitParts } from './fit';
import type { App, View } from './app';
import { h } from './dom';
import { icon } from './icons';
import { drivetrainFor } from '../data/drivetrain';
import { reducedMotion } from './app';
import { ArtCache, blit, onIdle, sizeCanvas, watchBox } from './artCache'; // 1.15 smoothness

/** How hard the car punishes a poor shift (the bog after a late or missed one), in one word. */
function gearboxChip(id: CarId): HTMLElement {
  const k = drivetrainFor(id).poorShift ?? 1;
  const word = k <= 0.9 ? 'forgiving' : k >= 1.3 ? 'punishing' : 'steady';
  return h('span', { class: `chip gearbox ${word}`, title: 'How much a late or missed shift costs in this car' }, `Gearbox: ${word}`);
}
import { fmt } from './dom';

const STAGES: Record<string, { wall: [string, string, string, string]; light: string; floor?: string }> = {
  junker: { wall: ['#10161e', '#243442', '#19212b', '#0c111a'], light: '#b2d3e046' },
  muscle: { wall: ['#140f0c', '#3a2a1d', '#211812', '#0e0a08'], light: '#ffcf8a3a', floor: 'rgba(255,190,120,0.10)' },
  tourer: { wall: ['#06181c', '#14454c', '#0c2a2f', '#051214'], light: '#ffd7a04a', floor: 'rgba(255,215,160,0.12)' },
  tuner: { wall: ['#0e0e10', '#2a2618', '#17150f', '#09090a'], light: '#ffc85a46', floor: 'rgba(255,200,90,0.12)' },
  super: { wall: ['#07051a', '#2a1555', '#140a2e', '#050312'], light: '#c08cff55', floor: 'rgba(200,140,255,0.20)' },
  beater: { wall: ['#140c0a', '#3d2620', '#21140f', '#0c0706'], light: '#ffc9a046', floor: 'rgba(255,170,130,0.10)' },
  hothatch: { wall: ['#0a0e1a', '#22304f', '#141b2e', '#070a12'], light: '#e6eeff4a', floor: 'rgba(255,70,80,0.12)' },
  rally: { wall: ['#07101f', '#1d3b6b', '#10203d', '#050a14'], light: '#e8f0ff50', floor: 'rgba(245,197,24,0.14)' },
  gt: { wall: ['#140707', '#4a1818', '#260c0c', '#0c0404'], light: '#ffe6dc4a', floor: 'rgba(255,60,46,0.16)' },
  proto: { wall: ['#020b0d', '#0f3d44', '#082226', '#020809'], light: '#b8fff250', floor: 'rgba(54,240,208,0.18)' },
  vireo: { wall: ['#0d0606', '#3c1612', '#1e0b09', '#080303'], light: '#ffe2d650', floor: 'rgba(226,60,46,0.18)' },
  mako: { wall: ['#040806', '#17271f', '#0c1510', '#030504'], light: '#e8ffc04a', floor: 'rgba(199,242,58,0.16)' },
  sovereign: { wall: ['#0a0805', '#2e2416', '#17120b', '#060503'], light: '#ffeccb58', floor: 'rgba(201,162,74,0.2)' },
  // 1.10 Redline: a pit-lane night with a red redline glow under the Kestrel 1600 R
  kestrelr: { wall: ['#0d0707', '#3a1214', '#1c090a', '#070303'], light: '#ffd6d650', floor: 'rgba(224,32,46,0.2)' },
  // 1.15 Sound & Style: the three Circuit supercars get their own rooms too
  ardent: { wall: ['#0e0703', '#3c1d0c', '#1f0f06', '#080402'], light: '#ffd9b850', floor: 'rgba(242,106,27,0.2)' },
  meridian: { wall: ['#040814', '#132a52', '#0a162c', '#03060d'], light: '#dbe8ff55', floor: 'rgba(47,111,224,0.2)' },
  tempest: { wall: ['#02070a', '#0d2c36', '#06161c', '#010406'], light: '#bff8ff55', floor: 'rgba(94,242,255,0.2)' },
  // 1.16 Night Shift (content): the two new cars' stages
  wisp: { wall: ['#050c08', '#1a4a35', '#0d281c', '#030805'], light: '#e8fff050', floor: 'rgba(159,224,192,0.18)' },
  monsoon: { wall: ['#04060e', '#16234a', '#0b1328', '#030409'], light: '#ffe2aa50', floor: 'rgba(242,177,52,0.18)' },
  // 1.17 Car Mastery (new cars): their Showroom stages
  scamp: { wall: ['#120706', '#43201a', '#22100c', '#0a0403'], light: '#fff0e650', floor: 'rgba(214,64,43,0.16)' },
  vandal: { wall: ['#0c0a06', '#30260f', '#181308', '#070503'], light: '#ffd69650', floor: 'rgba(232,178,58,0.16)' },
  stiletto: { wall: ['#06040f', '#24164d', '#120b28', '#040209'], light: '#ece6ff55', floor: 'rgba(122,60,240,0.2)' },
  // 1.23 Supercar Six: their Showroom stages
  spectre: { wall: ['#10030a', '#4a0f2a', '#240716', '#090205'], light: '#ffd6e650', floor: 'rgba(255,61,122,0.18)' },
  raijin: { wall: ['#0c0304', '#3e0d12', '#1f0709', '#070203'], light: '#fff0f055', floor: 'rgba(224,32,46,0.2)' },
  corsair: { wall: ['#050903', '#1f3a0c', '#0f1d06', '#030502'], light: '#ecffd650', floor: 'rgba(126,211,33,0.2)' },
  zephyr: { wall: ['#04090c', '#164a5a', '#0b252e', '#020507'], light: '#ecfcff60', floor: 'rgba(22,200,224,0.2)' },
  nocturne: { wall: ['#050404', '#241d12', '#120e09', '#030202'], light: '#fff0d250', floor: 'rgba(201,162,74,0.2)' },
  vortex: { wall: ['#0d0602', '#4a1f08', '#251004', '#070301'], light: '#ffece050', floor: 'rgba(255,106,19,0.2)' },
  // 1.29 Apex: their Showroom stages
  zenith: { wall: ['#04060e', '#16255a', '#0b1430', '#020409'], light: '#e6eeff58', floor: 'rgba(35,73,255,0.2)' },
  obsidian: { wall: ['#050304', '#2a0f0a', '#150806', '#030202'], light: '#ffe0d64a', floor: 'rgba(255,77,46,0.18)' },
  aurora: { wall: ['#03090a', '#0f3f3a', '#082220', '#020606'], light: '#e6fff860', floor: 'rgba(63,224,176,0.2)' },
  tachyon: { wall: ['#0b0902', '#463a08', '#231d04', '#060501'], light: '#fff6d858', floor: 'rgba(255,210,26,0.2)' },
  helion: { wall: ['#04060b', '#1b2a46', '#0e1626', '#020306'], light: '#fff2dc58', floor: 'rgba(233,228,214,0.16)' },
};
/** Factory look; the new cars use their art palette until the tables give them their own. */
const lookOf = (id: CarId) => { const c = carById(id); const f = FACTORY_LOOKS[id]; return c.paint === '#555' && f ? f : { paint: c.paint, trim: c.trim }; };

/** Rendered detailed cars, reused while a platform turns (one entry per canvas). */
const carBitmaps = new WeakMap<HTMLCanvasElement, { key: string; cv: HTMLCanvasElement }>();

/**
 * Draw a car in its stage. `turn` (0..1) is the platform turn for the supercars: 0 = angled away, 1 = hero side
 * view. The supercars stand on a round platform under a spotlight; the rest on a low plinth.
 */
function studio(canvas: HTMLCanvasElement, id: CarId, paint: string | undefined, lit = 0, covered = false, locked = false, style?: CarStyle, turn = 1, t = -1, size?: { w: number; h: number }) {
  // (an offscreen canvas for the art cache passes its CSS size; a canvas on screen reads its own)
  const { w, h: height } = size ? sizeCanvas(canvas, size, 1.5) : fitCanvas(canvas, 1.5);
  if (w < 2 || height < 2) return;
  const ctx = canvas.getContext('2d')!;
  const car = lookOf(id);
  const platform = !locked && !covered && PLATFORM_CARS.includes(id);
  // stages: a plain garage bay for the early cars; prize cars get their own light (owned ones only)
  const st = locked || covered ? STAGES.junker : STAGES[id] ?? STAGES.junker;
  const wall = ctx.createLinearGradient(0, 0, 0, height);
  wall.addColorStop(0, st.wall[0]);
  wall.addColorStop(.63, st.wall[1]);
  wall.addColorStop(.64, st.wall[2]);
  wall.addColorStop(1, st.wall[3]);
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, w, height);
  const light = ctx.createRadialGradient(w * .56, height * .38, 0, w * .56, height * .38, w * .58);
  light.addColorStop(0, lit ? '#d8b58972' : st.light);
  light.addColorStop(1, '#212e4000');
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, w, height);
  ctx.strokeStyle = '#d2e3eb24';
  ctx.lineWidth = 1;
  for (const x of [.12, .34, .66, .88]) {
    ctx.beginPath();
    ctx.moveTo(w * x, 0);
    ctx.lineTo(w * x, height * .64);
    ctx.lineTo(w * (.5 + (x - .5) * 1.9), height);
    ctx.stroke();
  }
  if (st.floor) { const fl = ctx.createRadialGradient(w * .5, height * .78, 0, w * .5, height * .78, w * .5); fl.addColorStop(0, st.floor); fl.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = fl; ctx.fillRect(0, height * .6, w, height * .4); }
  const length = Math.min(w * (platform ? .74 : .8), height * (platform ? 1.5 : 1.7), 740); // room for bumpers, wings and the far side
  const gy = height * (height > w * .8 ? .73 : platform ? .78 : .82);
  const x0 = (w - length * 1.12) / 2 + length * 0.02;
  const opts = {
    paint: paint ?? car.paint, trim: car.trim, livery: finishStripe(id, paint), headlights: lit,
    cover: covered ? 1 : 0, silhouette: locked, style, light: platform ? 0.55 + 0.3 * lit : lit * 0.3,
  };
  const mstyle = !locked && !covered ? style : undefined; // 1.18 the mastery stage (aura, glow pool, medal, LEGEND plate)
  if (!platform) {
    if (mstyle) drawMasteryStage(ctx, 'behind', id, x0, gy, length, mstyle, t, gy);
    if (!locked) {
      // a low display plinth under the car with a soft rim light in the stage colour
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath(); ctx.ellipse(w / 2, gy - length * 0.03, length * 0.62, length * 0.085, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = st.floor ?? 'rgba(210,230,240,0.14)'; ctx.lineWidth = Math.max(1, length * 0.006);
      ctx.beginPath(); ctx.ellipse(w / 2, gy - length * 0.03, length * 0.62, length * 0.085, 0, 0.1, Math.PI - 0.1); ctx.stroke();
    }
    if (t >= 0 && !locked && !covered) {
      // animated (a mastery stage): the car is rendered once per size and look, the light layers move over it
      const key = `${Math.round(length)}|${w}|${height}|${id}|${JSON.stringify(opts)}`;
      let bm = carBitmaps.get(canvas);
      if (!bm || bm.key !== key) {
        const cv = document.createElement('canvas');
        cv.width = w; cv.height = height;
        drawCar(cv.getContext('2d')!, id, x0, gy, length, opts);
        bm = { key, cv };
        carBitmaps.set(canvas, bm);
      }
      ctx.drawImage(bm.cv, 0, 0);
    } else drawCar(ctx, id, x0, gy, length, opts);
    if (mstyle) drawMasteryStage(ctx, 'front', id, x0, gy, length, mstyle, t, gy);
    if (!locked && !covered && (style?.concours ?? 0) >= 3) rosette(ctx, w, height);
    return;
  }
  // ---- the supercar platform: a spotlight cone, a polished turning disc with rim lights, a reflection
  const px = w / 2, py = gy - length * 0.02;
  const rx = Math.min(w * 0.49, length * 0.64), ry = rx * 0.16, th = Math.max(3, ry * 0.38);
  const spot = (st.floor ?? 'rgba(255,240,220,0.2)').replace(/[\d.]+\)$/, '');
  // 1.15: the supercar's light signature in the room: two light blades behind the car and an LED ring round the disc
  // that breathe slowly (t < 0: a still frame)
  const led = kitColour('leds', style?.kit?.leds) ?? car.trim;
  const breathe = t < 0 ? 0.8 : 0.62 + 0.38 * (0.5 + 0.5 * Math.sin(t / 650));
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (const fx of [0.08, 0.92]) {
    const blade = ctx.createLinearGradient(0, height * 0.05, 0, py);
    blade.addColorStop(0, `${led}00`); blade.addColorStop(0.55, `${led}${Math.round(0x50 * breathe).toString(16).padStart(2, '0')}`); blade.addColorStop(1, `${led}00`);
    ctx.fillStyle = blade; ctx.fillRect(w * fx - 2, height * 0.05, 4, py - height * 0.05);
  }
  ctx.restore();
  const cone = ctx.createLinearGradient(0, 0, 0, py);
  cone.addColorStop(0, `${spot}0.42)`); cone.addColorStop(1, `${spot}0.06)`);
  ctx.fillStyle = cone;
  ctx.beginPath(); ctx.moveTo(px - rx * 0.1, 0); ctx.lineTo(px + rx * 0.1, 0); ctx.lineTo(px + rx * 1.05, py); ctx.lineTo(px - rx * 1.05, py); ctx.closePath(); ctx.fill();
  const pool = ctx.createRadialGradient(px, py + th, rx * 0.3, px, py + th, rx * 1.5);
  pool.addColorStop(0, `${spot}0.3)`); pool.addColorStop(1, `${spot}0)`);
  ctx.fillStyle = pool; ctx.beginPath(); ctx.ellipse(px, py + th, rx * 1.5, ry * 2, 0, 0, Math.PI * 2); ctx.fill();
  const side = ctx.createLinearGradient(px - rx, 0, px + rx, 0);
  side.addColorStop(0, '#121418'); side.addColorStop(0.5, '#3d4249'); side.addColorStop(1, '#0e1013');
  ctx.fillStyle = side;
  ctx.beginPath(); ctx.ellipse(px, py + th, rx, ry, 0, 0, Math.PI); ctx.lineTo(px - rx, py); ctx.ellipse(px, py, rx, ry, 0, Math.PI, 0, true); ctx.closePath(); ctx.fill();
  const top = ctx.createRadialGradient(px, py - ry * 0.3, rx * 0.1, px, py, rx);
  top.addColorStop(0, '#4b4f57'); top.addColorStop(0.7, '#25282e'); top.addColorStop(1, '#17191d');
  ctx.fillStyle = top; ctx.beginPath(); ctx.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
  // rim lights chase round the front edge as the platform turns
  const ang = (turn - 1) * Math.PI * 0.9;
  ctx.fillStyle = `${spot}1)`;
  for (let i = 0; i < 18; i++) {
    const a = ang + (i / 18) * Math.PI * 2, sn = Math.sin(a);
    if (sn < 0) continue;
    ctx.globalAlpha = 0.25 + 0.75 * sn;
    ctx.fillRect(px + Math.cos(a) * rx - 2, py + sn * ry + th * 0.45 - 1.5, 4, 3);
  }
  ctx.globalAlpha = 1;
  ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = led; ctx.lineWidth = Math.max(1.5, th * 0.22);
  ctx.globalAlpha = 0.2 + 0.55 * breathe;
  ctx.beginPath(); ctx.ellipse(px, py + th * 0.5, rx * 1.01, ry * 1.02, 0, 0.05, Math.PI - 0.05); ctx.stroke();
  ctx.restore();
  // the car itself is rendered once per size and look, then scaled through the turn
  const bw = Math.round(length);
  const key = `${bw}|${id}|${JSON.stringify(opts)}`;
  let bm = carBitmaps.get(canvas);
  if (!bm || bm.key !== key) {
    const cv = document.createElement('canvas');
    cv.width = Math.round(bw * 1.3); cv.height = Math.round(bw * 0.5);
    drawCar(cv.getContext('2d')!, id, bw * 0.06, bw * 0.42, bw, { ...opts, shadow: false, detail: true });
    bm = { key, cv };
    carBitmaps.set(canvas, bm);
  }
  const sx = 0.72 + 0.28 * turn;
  const dx = x0 - bw * 0.06, dy = gy - bw * 0.42;
  const blit = (alpha: number) => {
    ctx.save(); ctx.globalAlpha = alpha;
    ctx.translate(px, 0); ctx.scale(sx, 1); ctx.translate(-px, 0);
    ctx.drawImage(bm!.cv, dx, dy);
    ctx.restore();
  };
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.beginPath(); ctx.ellipse(px, gy - length * 0.02, length * 0.55 * sx, ry * 0.5, 0, 0, Math.PI * 2); ctx.fill();
  if (mstyle && turn >= 1) drawMasteryStage(ctx, 'behind', id, x0, gy, length, mstyle, t, gy);
  ctx.save();
  ctx.beginPath(); ctx.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2); ctx.clip();
  ctx.translate(0, gy * 2); ctx.scale(1, -1);
  blit(0.14);
  ctx.restore();
  blit(1);
  if (turn >= 1) drawCarGlow(ctx, id, x0, gy, length, opts.paint, car.trim, style, breathe); // 1.15 the LED blades breathe
  if (mstyle && turn >= 1) drawMasteryStage(ctx, 'front', id, x0, gy, length, mstyle, t, gy);
  if (turn < 1) {
    // a highlight runs along the paint as the car comes round
    const hx = px + length * sx * (0.6 - 1.2 * turn);
    const g = ctx.createLinearGradient(hx - length * 0.12, 0, hx + length * 0.12, 0);
    g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,250,235,0.35)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.save(); ctx.beginPath(); ctx.rect(x0 - length * 0.1, gy - length * 0.4, length * 1.3, length * 0.42); ctx.clip();
    ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.5; ctx.fillStyle = g;
    ctx.fillRect(hx - length * 0.12, gy - length * 0.36, length * 0.24, length * 0.36); ctx.restore();
  }
  if ((style?.concours ?? 0) >= 3) rosette(ctx, w, height);
}

/** The Concours rosette: a gold award rosette with two ribbons in the stage's bottom-left corner. */
function rosette(ctx: CanvasRenderingContext2D, w: number, height: number) {
  const r = Math.max(9, Math.min(w, height) * 0.06);
  const cx = r * 1.6, cy = height - r * 2.3;
  ctx.save();
  ctx.fillStyle = '#1f4fa8';
  for (const s of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(cx + s * r * 0.2, cy); ctx.lineTo(cx + s * r * 0.85, cy + r * 1.9); ctx.lineTo(cx + s * r * 0.5, cy + r * 1.65); ctx.lineTo(cx + s * r * 0.3, cy + r * 1.95); ctx.lineTo(cx - s * r * 0.15, cy + r * 0.2); ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = '#e2b44a';
  ctx.beginPath();
  for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2, rr = i % 2 ? r : r * 0.82; ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); }
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#fff3cf'; ctx.beginPath(); ctx.arc(cx, cy, r * 0.58, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#8a6416'; ctx.font = `900 ${Math.round(r * 0.62)}px 'Saira Semi Condensed', system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('1st', cx, cy + r * 0.04);
  ctx.restore();
}

const ordinalWord = (n: number) => ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'][n] ?? `${n}th`;

// ---------------------------------------------------------------- 1.28 Menu Redesign: Collection grid + Car detail
type Filter = 'all' | 'owned' | 'locked';
type Sort = 'up' | 'down';
/** UI-only preference (not in the save): the collection's filter and tier order survive a reload. */
const PREFS_KEY = 'revup.showroom.view';
function loadPrefs(): { filter: Filter; sort: Sort } {
  try {
    const p = JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') as { filter?: string; sort?: string };
    return { filter: p.filter === 'owned' || p.filter === 'locked' ? p.filter : 'all', sort: p.sort === 'down' ? 'down' : 'up' };
  } catch { return { filter: 'all', sort: 'up' }; }
}
function savePrefs(p: { filter: Filter; sort: Sort }) {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)); } catch { /* private mode: kept for this visit only */ }
}
const FILTER_LABEL: Record<Filter, string> = { all: 'All', owned: 'Owned', locked: 'Locked' };

/** Everything the collection and the car page say about one car: ownership, tier, status and what opens it. */
interface CarView {
  id: CarId; car: CarClass; owned: boolean; pending: boolean; active: boolean; isNext: boolean;
  series: RR.SeriesView | null; buy: BuyView | null;
  /** How the art shows it: under a cover (the next car, a car waiting for its reveal) or as a dark silhouette. */
  covered: boolean; silhouette: boolean;
  tier: number; status: string; need: string | null; progress: number | null;
}

const tierChip = (t: number, cls = '') => h('span', { class: `ux-tier${cls ? ` ${cls}` : ''}`, style: `--tier-c:${metalFor(t)}` }, `T${t}`);

export class ShowroomView implements View {
  el: HTMLElement;
  private visible = false;
  private milestones: HTMLElement;
  private closeDialog: (() => void) | null = null;
  private redrawInspect: (() => void) | null = null;

  // ---- the collection (landing view)
  private prefs = loadPrefs();
  private gridPane: HTMLElement;
  private gridScroll: HTMLElement;
  private grid: HTMLElement;
  private lead: HTMLElement;
  private empty: HTMLElement;
  private count: HTMLElement;
  private seg: HTMLElement;
  private sortBtn: HTMLButtonElement;
  /** The collection's scroll position, kept while a car is open and across tab switches. */
  private gridY = 0;
  private cards = new Map<CarId, { el: HTMLElement; canvas: HTMLCanvasElement; view: CarView }>();
  /** Car art per car, look and pixel size: drawn once, then copied (cards and the lead rows). */
  private cardArt = new ArtCache(10_000_000);
  private cardBox = { w: 0, h: 0 };

  // ---- the car page
  private mode: 'grid' | 'detail' = 'grid';
  private detailPane: HTMLElement;
  private detailScroll: HTMLElement;
  private detailTop: HTMLElement;
  private detailBody: HTMLElement;
  /** The stage: a compact spotlight with the car's side profile (live for supercars and mastery stages). */
  private hero: HTMLElement;
  private heroCanvas: HTMLCanvasElement;
  private heroInfo: HTMLElement;
  private heroId: CarId | null = null;
  /** A car asked for while the Showroom was hidden (showCar): opened when the tab shows. */
  private askedCar: CarId | null = null;
  // 1.15 smoothness: the stage's second canvas (the next car slides in on it, then the two swap roles), the stage's
  // watched size and the stills already drawn (car, look, size: flipping between cars copies one image)
  private heroBack: HTMLCanvasElement;
  private heroBox: { w: number; h: number };
  private heroArt = new ArtCache(9_000_000);
  private heroAnims: Animation[] = [];
  private dirty = true;
  private renderedAt = 0;
  private swipeFrom = 0;
  private stepHero: ((d: number) => void) | null = null;

  /** 1.16: the car's secondary lines in one expandable drawer (its open state survives car flips). */
  private detailsOpen = false;
  private heroDetails(...kids: HTMLElement[]): HTMLElement {
    const d = h('details', { class: 'sr-more' }, h('summary', {}, h('span', {}, 'Best race · next finish'), h('small', {}, 'Compare · Fit parts')), ...kids) as HTMLDetailsElement;
    d.open = this.detailsOpen;
    d.addEventListener('toggle', () => { this.detailsOpen = d.open; });
    return d;
  }

  constructor(private app: App) {
    // ---- collection: a stable header (title, filter, tier order) over the scrolling gallery
    this.count = h('small', { class: 'num' });
    this.seg = h('div', { class: 'ux-seg sr-seg', role: 'group', 'aria-label': 'Show cars' },
      ...(['all', 'owned', 'locked'] as Filter[]).map((f) => h('button', { 'data-f': f, 'aria-pressed': String(this.prefs.filter === f), onclick: () => this.setFilter(f) }, FILTER_LABEL[f])));
    this.sortBtn = h('button', { class: 'sr-sort', onclick: () => this.setSort(this.prefs.sort === 'up' ? 'down' : 'up') });
    this.lead = h('div', { class: 'ux-rows sr-lead' });
    this.grid = h('div', { class: 'sr-cards' });
    this.empty = h('p', { class: 'sr-empty', hidden: true });
    this.milestones = h('div', { class: 'milestones' });
    this.gridScroll = h('div', { class: 'scroll sr-scroll' }, this.lead, this.grid, this.empty,
      h('details', { class: 'ms-drawer sr-goals' }, h('summary', {}, 'Collection goals · finishes, medals, trophies'), this.milestones));
    this.gridPane = h('div', { class: 'sr-pane sr-collection' },
      h('header', { class: 'sr-head' },
        h('div', { class: 'ux-title' }, h('h1', {}, 'Showroom'), h('small', {}, 'Car Collection · ', this.count)),
        h('div', { class: 'sr-tools' }, this.seg, this.sortBtn)),
      this.gridScroll);
    this.gridScroll.addEventListener('scroll', () => { if (this.visible && this.mode === 'grid') this.gridY = this.gridScroll.scrollTop; }, { passive: true });
    watchBox(this.grid, (w) => {
      const cw = Math.floor((w - 10) / 2);
      if (cw < 20 || cw === this.cardBox.w) return;
      this.cardBox = { w: cw, h: Math.round(cw * 0.56) };
      this.paintCards();
    });
    // ---- car page: All Cars on top, the stage, the stats, the actions, Part Tier and Mastery
    this.heroCanvas = h('canvas', { 'aria-hidden': 'true' });
    this.heroBack = h('canvas', { 'aria-hidden': 'true', class: 'stage-back', style: 'opacity:0' });
    this.hero = h('div', { class: 'sr-stage' }, this.heroCanvas, this.heroBack);
    this.heroInfo = h('div', { class: 'sr-id' });
    this.detailTop = h('div', { class: 'sr-dtop' });
    this.detailBody = h('div', { class: 'sr-dbody' });
    this.detailScroll = h('div', { class: 'scroll sr-scroll' }, this.heroInfo, this.hero, this.detailBody);
    this.detailPane = h('div', { class: 'sr-pane sr-detail', hidden: true }, this.detailTop, this.detailScroll);
    this.heroBox = watchBox(this.heroCanvas, () => this.drawHero()); // (both stage canvases share one size)
    this.bindSwipe();
    this.el = h('section', { class: 'view showroom-view sr28', 'aria-label': 'Showroom' }, this.gridPane, this.detailPane);
    window.addEventListener('resize', () => {
      if (!this.visible) return;
      this.drawHero();
      this.redrawInspect?.();
    });
    this.syncTools();
  }

  // ---------------------------------------------------------------- car state
  private carView(id: CarId, next = P.goalStatus(this.app.game.state)): CarView {
    const s = this.app.game.state;
    const car = carById(id);
    const owned = s.owned.includes(id);
    const pending = s.pendingReveal === id;
    const active = s.activeCar === id;
    const isNext = !owned && next?.car.id === id;
    // 1.10: an earned variant (the Kestrel 1600 R) shows its challenge chain instead of the Rep ladder, lit even
    // before you earn it, so you can see what you are racing for
    const series = car.earnedBy === 'redline' && !owned ? RR.redlineView(s) : null;
    // buy the next car for cash once you own the Lumen RS (core/buyCar.ts); the price shows as $??? until then
    const buy = owned || series ? null : buyView(s, id);
    let need: string | null = null, progress: number | null = null;
    if (!owned) {
      if (series) {
        const st = series.next;
        need = series.lockedWhy ?? (st ? `Redline step ${st.series!.step} of ${series.of} · ${st.name}` : 'Finish the Redline Series');
        progress = series.done / Math.max(1, series.of);
      } else if (car.unlock && P.chaseable(s, car)) {
        const g = isNext && next ? next : P.goalStatus(s, car);
        if (g) { need = g.line.replace(/ to unlock the .*$/, '').replace(/^The .* is ready$/, 'Ready to unlock'); progress = g.progress; }
      } else {
        const before = P.carAfter(car);
        need = before ? `Own the ${carById(before).model} first` : 'Not open yet';
      }
    }
    const status = pending ? 'Ready to reveal' : active ? 'Current car' : owned ? 'Owned' : series ? `Redline · ${series.done}/${series.of}` : isNext ? 'Next unlock' : 'Locked';
    return { id, car, owned, pending, active, isNext, series, buy, covered: pending || isNext, silhouette: !owned && !isNext && !series,
      tier: owned ? carCap(s, id) : car.cap, status, need, progress };
  }

  /** The collection's cars in the chosen filter and tier order (ties keep the ladder order). */
  private listIds(filter = this.prefs.filter): CarId[] {
    const s = this.app.game.state;
    const order = new Map(ENABLED_CARS.map((c, i) => [c.id, i] as const));
    const tier = (id: CarId) => (s.owned.includes(id) ? carCap(s, id) : carById(id).cap);
    const dir = this.prefs.sort === 'up' ? 1 : -1;
    return ENABLED_CARS.map((c) => c.id)
      .filter((id) => filter === 'all' || (filter === 'owned') === s.owned.includes(id))
      .sort((a, b) => (tier(a) - tier(b)) * dir || order.get(a)! - order.get(b)!);
  }

  // ---------------------------------------------------------------- collection header
  private setFilter(f: Filter) {
    if (f === this.prefs.filter) return;
    this.prefs.filter = f;
    savePrefs(this.prefs);
    this.syncTools();
    this.layoutCards();
    this.gridScroll.scrollTop = 0;
    this.gridY = 0;
  }
  private setSort(d: Sort) {
    this.prefs.sort = d;
    savePrefs(this.prefs);
    this.syncTools();
    this.layoutCards();
  }
  private syncTools() {
    for (const b of this.seg.querySelectorAll<HTMLButtonElement>('button')) b.setAttribute('aria-pressed', String(b.dataset.f === this.prefs.filter));
    const up = this.prefs.sort === 'up';
    this.sortBtn.replaceChildren(h('span', {}, 'Tier'), h('b', { 'aria-hidden': 'true' }, up ? '↑' : '↓'));
    this.sortBtn.setAttribute('aria-label', `Order by part tier: ${up ? 'lowest' : 'highest'} first. Tap to flip`);
  }

  /** Order and filter the built cards (no redraw: each card keeps its canvas). */
  private layoutCards() {
    const ids = this.listIds();
    const show = new Set(ids);
    for (const [id, c] of this.cards) c.el.hidden = !show.has(id);
    this.grid.replaceChildren(...ids.map((id) => this.cards.get(id)?.el).filter((x): x is HTMLElement => !!x));
    const s = this.app.game.state;
    this.empty.hidden = ids.length > 0;
    this.empty.textContent = this.prefs.filter === 'locked' ? 'Every car is yours. Nothing left to unlock.' : 'No cars here yet.';
    this.count.textContent = `${s.owned.filter((c) => ENABLED_CARS.some((e) => e.id === c)).length} of ${ENABLED_CARS.length} collected`;
    this.paintCards();
  }

  // ---------------------------------------------------------------- views
  /** Open a car's page (from a card, the lead rows, or another screen via showCar). */
  private openDetail(id: CarId) {
    if (this.mode === 'grid') this.gridY = this.gridScroll.scrollTop;
    this.heroId = id;
    const was = this.mode;
    this.mode = 'detail';
    this.gridPane.hidden = true;
    this.detailPane.hidden = false;
    this.detailScroll.scrollTop = 0;
    this.renderDetail();
    if (was === 'grid' && this.visible && !reducedMotion(this.app.game.state.settings.reducedMotion) && typeof this.detailPane.animate === 'function')
      this.detailPane.animate([{ opacity: 0, transform: 'translate3d(18px,0,0)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.2,.8,.2,1)' });
    this.detailTop.querySelector<HTMLElement>('.sr-back')?.focus({ preventScroll: true });
  }
  /** Back to the collection at the same filter, order and scroll position, with the car's card focused. */
  private closeDetail(focus = true) {
    if (this.mode === 'grid') return;
    this.mode = 'grid';
    cancelAnimationFrame(this.heroRaf); this.heroRaf = 0;
    for (const a of this.heroAnims) a.cancel();
    this.detailPane.hidden = true;
    this.gridPane.hidden = false;
    this.gridScroll.scrollTop = this.gridY;
    if (this.dirty) this.render();
    if (focus && this.heroId) this.cards.get(this.heroId)?.el.focus({ preventScroll: true });
    if (this.visible && !reducedMotion(this.app.game.state.settings.reducedMotion) && typeof this.gridPane.animate === 'function')
      this.gridPane.animate([{ opacity: 0, transform: 'translate3d(-14px,0,0)' }, { opacity: 1, transform: 'none' }], { duration: 200, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }

  /** Why to race this car now: its own class meet or event, else the recommended race when it is the active car. */
  private reasonToRace(id: CarId): { text: string; eventId: string | null } {
    const s = this.app.game.state;
    const own = EVENTS.find((e) => !e.heatOf && (e.carOnly === id || e.requires.car === id) && P.eventUnlocked(s, e).ok && !s.events[e.id]?.wins);
    if (own) return { text: `${own.name} is made for it${own.payout ? ` · win pays $${fmt(own.payout.cash[0])}` : ''}`, eventId: own.id };
    if (s.activeCar === id) { const r = P.recommendedEvent(s); return { text: `${r.name} · ${P.eventReason(s, r)}`, eventId: r.id }; }
    const m = P.masteryFor(s, id);
    return { text: m.races ? `${m.wins} win${m.wins === 1 ? '' : 's'} in ${m.races} race${m.races === 1 ? '' : 's'} — take it out again` : 'Not raced yet — its first live podium earns its signature finish', eventId: null };
  }

  /** The next thing to collect for this car: its signature finish, Concours stages, or the collection's next item. */
  private nextCollectible(id: CarId): string {
    const s = this.app.game.state;
    const sig = SIGNATURE_FINISHES[id];
    if (sig && !s.livePodiums.includes(id)) return `${sig.name} finish · top 3 in a live race`;
    const cc = s.concours?.[id] ?? 0;
    if (s.owned.length >= 4 && cc < 3) return `Concours stage ${cc + 1} of 3 · restoration in the Workshop`;
    return P.collection(s).next;
  }

  /** Select the car (when it is not the current one) and open the Race hub at its best race. */
  private selectAndRace(id: CarId) {
    const s = this.app.game.state;
    const car = carWithCap(s, id);
    const why = this.reasonToRace(id);
    if (s.activeCar !== id) { this.app.game.setActiveCar(id); this.app.toast(`Racing the ${car.model} · parts up to T${car.cap} equip`); }
    const race = this.app.views.race as unknown as { jumpToEvent?(id: string): void };
    this.app.go('race');
    if (why.eventId) requestAnimationFrame(() => race.jumpToEvent?.(why.eventId!));
  }

  /** Offer to buy a car for cash (the same confirm the collection has always used). */
  private offerBuy(v: CarView) {
    if (!v.buy?.can) { if (v.buy) this.app.toast(`${v.car.model}: ${v.buy.text}`); return; }
    this.app.toast(`Buy the ${v.car.model} for $${v.buy.price!.toLocaleString('en-US')}? It skips its unlock steps.`, { label: 'Buy', run: () => this.app.game.buyCar(v.id) });
  }

  /** The Part Tier tile: the current cap → the next via Uprate, and what the next step needs. */
  private partTile(v: CarView): HTMLElement {
    const s = this.app.game.state;
    const head = h('small', { class: 'sr-tile-h' }, 'Part Tier');
    if (!v.owned) {
      return h('div', { class: 'sr-tile part off' }, head, h('div', { class: 'sr-tile-b' }, tierChip(v.tier, 'lg')),
        h('span', { class: 'sr-tile-n' }, `Factory cap · parts up to T${v.tier}`));
    }
    const o = uprateOffer(s, v.id);
    const eligible = uprateEligible(v.id);
    const body = !eligible || !o.step
      ? h('div', { class: 'sr-tile-b' }, tierChip(v.tier, 'lg'))
      : h('div', { class: 'sr-tile-b' }, tierChip(v.tier, 'lg'), h('span', { class: 'sr-arrow', 'aria-hidden': 'true' }, '→'), tierChip(o.step.cap, 'lg next'));
    const note = !eligible ? `Factory cap · parts up to T${v.tier}`
      : !o.step ? 'Fully Uprated'
      : !uprateOpen(s) ? o.why
      : o.ok ? `Uprate ready · $${fmt(o.step.cash)} · ${fmt(o.step.scrap)} scrap` : o.why;
    return h('button', {
      class: `sr-tile part${o.ok ? ' ready' : ''}`, 'data-uprate': v.id,
      'aria-label': `Part tier T${v.tier}${eligible && o.step ? `, next T${o.step.cap} by Uprate` : ''}. ${note}. Details`,
      onclick: () => (eligible ? openUprate(this.app, v.id) : openFitParts(this.app, v.id)),
    }, head, body, h('span', { class: `sr-tile-n${o.ok ? ' hl' : ''}` }, note));
  }

  /** The Mastery tile: the car's rank, progress in the current tier and the step being chased. */
  private masteryTile(v: CarView): HTMLElement {
    const s = this.app.game.state;
    const head = h('small', { class: 'sr-tile-h' }, 'Mastery');
    const path = MA.pathFor(v.id);
    if (!v.owned || !path) {
      return h('div', { class: 'sr-tile mastery off' }, head, h('div', { class: 'sr-tile-b' }, medal('bronze', 'sealed', 'sm'), h('b', {}, '—')),
        h('span', { class: 'sr-tile-n' }, !path ? 'No mastery path for this car' : 'Starts when the car is yours'));
    }
    const top = MA.carTier(s, v.id);
    const cur = MA.currentTier(s, v.id);
    const p = cur ? MA.tierProgress(s, v.id, cur) : null;
    const nx = MA.nextStep(s, v.id);
    const label = cur ? MA.tierLabel(s, v.id, cur) : `${path.sig.name} Legend`;
    const note = nx ? `${nx.step.title} · ${MA.progressText(nx)}` : 'Every rank reached';
    return h('button', {
      class: 'sr-tile mastery',
      'aria-label': `Mastery: ${top ? `${TIER_NAME[top]} rank` : 'unranked'}${cur ? `, ${label}` : ''}. ${note}. Details`,
      onclick: () => openMastery(this.app, v.id, { onClose: () => { if (this.visible && this.mode === 'detail') this.renderDetail(); } }),
    }, head,
    h('div', { class: 'sr-tile-b' }, medal(top ?? cur ?? 'bronze', top ? 'done' : 'sealed', 'sm'),
      h('span', { class: 'sr-ms' }, h('b', { class: 'num' }, label),
        p ? h('span', { class: 'sr-bar', 'aria-hidden': 'true' }, h('i', { style: `width:${Math.round((p.done / Math.max(1, p.total)) * 100)}%` })) : null)),
    h('span', { class: 'sr-tile-n' }, note));
  }

  /** The cars the car page steps through: the collection's current list (or every car if this one is filtered out). */
  private stepList(id: CarId): CarId[] {
    const list = this.listIds();
    return list.includes(id) ? list : this.listIds('all');
  }

  private renderDetail(slide = 0) {
    const s = this.app.game.state;
    const id = this.heroId ?? s.activeCar;
    this.heroId = id;
    const v = this.carView(id);
    const car = carWithCap(s, id); // 1.22: the effective cap (Uprates count)
    const list = this.stepList(id);
    const idx = list.indexOf(id);
    const step = (d: number) => { this.heroId = list[(idx + d + list.length) % list.length]; this.renderDetail(d); };
    this.stepHero = list.length > 1 ? step : null;
    // ---- top bar: All Cars, and the next/previous car in the collection's order
    this.detailTop.replaceChildren(...([
      h('button', { class: 'sr-back', 'aria-label': 'All Cars: back to the collection', onclick: () => this.closeDetail() }, icon('prev'), h('span', {}, 'All Cars')),
      list.length > 1 ? h('div', { class: 'sr-pager' },
        h('button', { class: 'sr-step', 'aria-label': 'Previous car', onclick: () => step(-1) }, icon('prev')),
        h('small', { class: 'num' }, `${idx + 1}/${list.length}`),
        h('button', { class: 'sr-step', 'aria-label': 'Next car', onclick: () => step(1) }, icon('next'))) : null,
    ] as (HTMLElement | null)[]).filter((x): x is HTMLElement => !!x));
    // ---- who it is: the name, and whether it is yours
    const short = v.need ? v.need.split(' · ')[0] : '';
    const badge = v.pending ? h('span', { class: 'sr-badge gold' }, icon('inspect'), 'Ready to reveal')
      : v.active ? h('span', { class: 'sr-badge cur' }, icon('check'), 'Current car')
      : v.owned ? h('span', { class: 'sr-badge own' }, icon('check'), 'Owned')
      : h('span', { class: 'sr-badge lock' }, icon('lock'), v.series ? `Locked · Redline Series ${v.series.done}/${v.series.of}` : `Locked · ${short || 'not open yet'}`);
    this.heroInfo.replaceChildren(
      h('h1', { class: 'sr-name' }, car.model),
      h('div', { class: 'sr-sub' }, badge, h('small', {}, `${car.name} · ${DISTRICTS[car.district].name}`)));
    // ---- the stats strip (fitted parts when owned; stock otherwise)
    const st = v.owned ? computeLoadout(s, id).stats : car.base;
    const stats = h('div', { class: 'ux-stats sr-stats', 'aria-label': v.owned ? 'Stats with fitted parts' : 'Stock stats, before parts' },
      h('div', {}, h('b', {}, `${mph(st.top)}`), h('small', {}, 'MPH')),
      h('div', {}, h('b', {}, st.accel.toFixed(1)), h('small', {}, 'Accel')),
      h('div', {}, h('b', {}, st.grip.toFixed(2)), h('small', {}, 'Grip')),
      h('div', {}, h('b', {}, `T${v.tier}`), h('small', {}, 'Parts')));
    const kids: (HTMLElement | null)[] = [stats];
    if (v.owned) {
      const why = this.reasonToRace(id);
      const evName = why.eventId ? EVENTS.find((e) => e.id === why.eventId)?.name ?? null : null;
      // the primary opens the Race hub (it never starts a race on its own), so it says so
      const primary = v.pending
        ? h('button', { class: 'btn primary sr-go', onclick: () => this.app.openReveal(id) }, icon('inspect'), h('span', { class: 'stack' }, 'Reveal', h('small', {}, 'Your new car is waiting')))
        : h('button', { class: 'btn primary sr-go', 'aria-label': `${v.active ? 'Open Race' : 'Select this car and open Race'}: ${why.text}`, onclick: () => this.selectAndRace(id) },
          icon('flag'), h('span', { class: 'stack' }, v.active ? 'Open Race' : 'Select & Open Race', h('small', {}, evName ? `Best race: ${evName}` : 'Race menu')));
      kids.push(h('div', { class: 'sr-acts' }, primary,
        h('div', { class: 'sr-pair' },
          h('button', { class: 'btn sr-sec', 'aria-label': `Inspect the ${car.model}`, onclick: () => this.inspect(id) }, icon('inspect'), 'Inspect'),
          h('button', { class: 'btn sr-sec', 'aria-label': `Customize the ${car.model}: rims, wings, kits, paint`, onclick: () => openCustomize(this.app, id, { paintShop: () => this.inspect(id, true), onClose: () => { if (this.visible && this.mode === 'detail') this.renderDetail(); } }) }, icon('paint'), 'Customize'))));
      kids.push(h('div', { class: 'sr-tiles' }, this.partTile(v), this.masteryTile(v)));
      // 1.16: the best race, the next finish, Compare and Fit parts behind one tap
      kids.push(this.heroDetails(h('div', { class: 'sr-lines' },
        h('p', {}, h('small', {}, 'Best race'), why.text),
        h('p', {}, h('small', {}, 'To earn'), this.nextCollectible(id))),
      h('div', { class: 'sr-more-acts' },
        h('button', { class: 'btn sm secondary', onclick: () => this.compare(id) }, icon('compare'), 'Compare'),
        h('button', { class: 'btn sm secondary', onclick: () => openFitParts(this.app, id) }, icon('fit'), 'Fit parts'))));
    } else {
      // a locked car: what opens it, how far along you are, and the cash route where there is one
      const buyCan = !!v.buy?.can;
      const primary = buyCan
        ? h('button', { class: 'btn primary sr-go', onclick: () => this.offerBuy(v) }, icon('cash'), h('span', { class: 'stack' }, `Buy · $${fmt(v.buy!.price!)}`, h('small', {}, 'Skips its unlock steps')))
        : v.series ? h('button', { class: 'btn primary sr-go', onclick: () => this.app.go('race') }, icon('flag'), h('span', { class: 'stack' }, 'Open Race', h('small', {}, 'Race the Redline Series')))
        : v.isNext ? h('button', { class: 'btn primary sr-go', onclick: () => this.viewGoal(v) }, icon('flag'), h('span', { class: 'stack' }, 'View Goal', h('small', {}, 'Every step to unlock it')))
        : this.canChase(id) ? h('button', { class: 'btn primary sr-go', onclick: () => this.chase(v) }, icon('flag'), h('span', { class: 'stack' }, 'Make It My Goal', h('small', {}, 'The Garage works toward it next')))
        : null;
      kids.push(h('p', { class: 'sr-stock' }, 'Stock stats, before any parts'));
      kids.push(h('div', { class: 'sr-unlock' },
        h('small', {}, v.series ? 'Earned in the Redline Series' : 'To unlock'),
        h('b', {}, v.need ?? 'Not open yet'),
        v.progress != null ? h('span', { class: 'sr-bar', 'aria-hidden': 'true' }, h('i', { style: `width:${Math.round(v.progress * 100)}%` })) : null,
        v.buy && !buyCan ? h('span', { class: `sr-buy${v.buy.open ? '' : ' hidden-price'}` }, icon('cash'), v.buy.text) : null));
      if (primary) kids.push(h('div', { class: 'sr-acts' }, primary));
      if (car.blurb) kids.push(h('p', { class: 'sr-blurb' }, car.blurb));
      kids.push(h('div', { class: 'sr-tiles' }, this.partTile(v), this.masteryTile(v)));
    }
    this.detailBody.replaceChildren(...kids.filter((x): x is HTMLElement => !!x));
    this.hero.style.setProperty('--hero-tint', (STAGES[id]?.light ?? '#b2d3e046').slice(0, 7));
    this.hero.classList.toggle('locked', !v.owned);
    // 1.15: a flip slides the next car in; the cars either side are drawn ahead in idle time, so the next flip is a copy
    if (slide && this.visible && this.heroBox.w && !reducedMotion(s.settings.reducedMotion)) this.slideHero(slide, this.swipeFrom);
    else if (this.heroBox.w) this.drawHero(); // a cached still: copied now, so the first frame shows this car
    else requestAnimationFrame(() => this.drawHero());
    if (this.visible && list.length > 1) onIdle(() => this.warmHero(list[(idx + 1) % list.length], list[(idx - 1 + list.length) % list.length]), { timeout: 1500 });
  }

  /** A car you could work toward now (a branch or side car) that is not the current goal: pick it in Next Goal. */
  private canChase(id: CarId) {
    const s = this.app.game.state;
    return canPickGoal(this.app.game) && goalOptions(s).some((g) => g.key === id);
  }
  private chase(v: CarView) {
    pickGoal(this.app.game, v.id);
    this.app.toast(`Next goal: the ${v.car.model}`);
    this.dirty = true;
    this.render();
  }

  private viewGoal(v: CarView) {
    const g = currentGoal(this.app.game.state);
    if (g) openGoalSheet(this.app);
    else this.app.toast(v.need ? `${v.car.model}: ${v.need}` : `Collect the previous cars to reach the ${v.car.model}`, { label: 'Garage', run: () => this.app.go('garage') });
  }

  /** How a car's stage is drawn: its look when owned, under a cover, or as a silhouette. */
  private stageLook(id: CarId) {
    const s = this.app.game.state;
    const owned = s.owned.includes(id);
    const next = P.nextCar(s);
    const covered = s.pendingReveal === id || (!owned && next?.id === id);
    const silhouette = !owned && !covered && carById(id).earnedBy !== 'redline';
    return { covered, silhouette, style: owned ? carStyle(s, id) : undefined, paint: owned ? s.paints[id] : undefined };
  }

  /** A car's stage as a still at the stage's size, from the cache (drawn once per car, look and size). */
  private heroImage(id: CarId, onlyCached = false): HTMLCanvasElement | null {
    const box = this.heroBox;
    if (box.w < 2 || box.h < 2) return null;
    const lk = this.stageLook(id);
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const key = [id, lk.paint ?? '', lk.covered, lk.silhouette, JSON.stringify(lk.style ?? null), box.w, box.h, dpr].join('|');
    if (onlyCached && !this.heroArt.has(key)) return null;
    return this.heroArt.get(key, Math.round(box.w * dpr), Math.round(box.h * dpr), (ctx) => studio(ctx.canvas, id, lk.paint, 0, lk.covered, lk.silhouette, lk.style, 1, -1, box));
  }
  private warmHero(...ids: (CarId | undefined)[]) {
    if (!this.visible || this.mode !== 'detail') return;
    for (const id of ids) if (id && id !== this.heroId) this.heroImage(id);
  }

  /**
   * The car on stage slides out and the next one slides in (transform and opacity on the compositor, ~300 ms): the
   * incoming still is copied onto the back canvas and the canvases swap roles. `from` (px) starts it where a swipe let go.
   */
  private slideHero(dir: number, from = 0) {
    const art = this.heroImage(this.heroId!);
    if (!art) { this.drawHero(); return; }
    for (const a of this.heroAnims) a.cancel();
    cancelAnimationFrame(this.heroRaf); this.heroRaf = 0;
    const out = this.heroCanvas, inn = this.heroBack;
    blit(inn, art);
    this.heroCanvas = inn;
    this.heroBack = out;
    inn.style.opacity = '1';
    out.style.opacity = '0';
    out.style.transform = '';
    inn.classList.remove('stage-back');
    out.classList.add('stage-back');
    this.hero.insertBefore(inn, this.hero.firstChild);
    inn.after(out);
    const w = this.heroBox.w;
    const ease = 'cubic-bezier(.2, .8, .2, 1)';
    const o = Math.max(-w, Math.min(w, from));
    this.heroAnims = [
      out.animate([{ transform: `translate3d(${o}px, 0, 0)`, opacity: 1 }, { transform: `translate3d(${-dir * w * 0.45}px, 0, 0)`, opacity: 0 }], { duration: 260, easing: ease }),
      inn.animate([{ transform: `translate3d(${dir * w * 0.3 + o * 0.5}px, 0, 0)`, opacity: 0 }, { transform: 'translate3d(0, 0, 0)', opacity: 1 }], { duration: 300, easing: ease }),
    ];
    this.heroAnims.push(this.heroInfo.animate([{ transform: `translate3d(${dir * 18}px, 0, 0)`, opacity: 0 }, { transform: 'translate3d(0, 0, 0)', opacity: 1 }], { duration: 280, easing: ease }));
    // an animated stage (a supercar's breathing lights) picks up from the still once the slide is done
    this.heroAnims[1].onfinish = () => { if (this.heroCanvas === inn) this.drawHero(); };
  }

  /** Swipe the stage sideways to flip cars: the car follows the finger; a short, slow swipe springs back. */
  private bindSwipe() {
    let sw: { id: number; x0: number; y0: number; t0: number; dx: number; on: boolean } | null = null;
    const el = this.hero;
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || (e.target as Element).closest('button, a, input, summary') || !this.stepHero) return;
      sw = { id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: performance.now(), dx: 0, on: false };
    });
    el.addEventListener('pointermove', (e) => {
      if (!sw || sw.id !== e.pointerId) return;
      const dx = e.clientX - sw.x0, dy = e.clientY - sw.y0;
      if (!sw.on) {
        if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { sw = null; return; } // a vertical scroll
        if (Math.abs(dx) < 10) return;
        sw.on = true;
        el.setPointerCapture(e.pointerId);
        for (const a of this.heroAnims) a.finish();
      }
      sw.dx = dx;
      this.heroCanvas.style.transform = `translate3d(${dx * 0.85}px, 0, 0)`;
    });
    const end = (e: PointerEvent, cancel = false) => {
      if (!sw || sw.id !== e.pointerId) return;
      const { dx, t0, on } = sw;
      sw = null;
      if (!on) return;
      const cv = this.heroCanvas;
      cv.style.transform = '';
      const fast = Math.abs(dx) / Math.max(1, performance.now() - t0) > 0.45;
      if (!cancel && this.stepHero && (Math.abs(dx) > this.heroBox.w * 0.18 || (fast && Math.abs(dx) > 24))) {
        this.swipeFrom = dx * 0.85;
        this.stepHero(dx < 0 ? 1 : -1);
        this.swipeFrom = 0;
      } else if (Math.abs(dx) > 1) cv.animate([{ transform: `translate3d(${dx * 0.85}px, 0, 0)` }, { transform: 'translate3d(0, 0, 0)' }], { duration: 320, easing: 'cubic-bezier(.2, 1.3, .35, 1)' });
    };
    el.addEventListener('pointerup', (e) => end(e));
    el.addEventListener('pointercancel', (e) => end(e, true));
  }

  private drawHero() {
    const id = this.heroId;
    if (!id || !this.visible || this.mode !== 'detail') return;
    const s = this.app.game.state;
    const lk = this.stageLook(id);
    // a still stage is copied from the cache (1.15 smoothness); an animated one draws live below
    // (not cached yet: drawn straight onto the stage as before, and kept as a still in idle time)
    const live = !!lk.style && masteryStageLive(lk.style); // 1.18: a Legend aura or signature glow moves too
    const animated = !lk.covered && !lk.silhouette && s.owned.includes(id) && (PLATFORM_CARS.includes(id) || live) && !reducedMotion(s.settings.reducedMotion);
    cancelAnimationFrame(this.heroRaf); this.heroRaf = 0;
    const still = !animated ? this.heroImage(id, true) : null;
    if (still) { blit(this.heroCanvas, still); return; }
    if (!animated) { const img = this.heroImage(id); if (img) { blit(this.heroCanvas, img); return; } }
    studio(this.heroCanvas, id, lk.paint, 0, lk.covered, lk.silhouette, lk.style, 1, animated ? performance.now() : -1);
    // 1.15: a supercar on stage breathes its light signature (~24 fps while its page is open); 1.18 a mastery stage too
    if (animated) {
      let last = 0;
      const loop = (now: number) => {
        if (!this.visible || this.mode !== 'detail' || this.heroId !== id || !this.heroCanvas.isConnected) { this.heroRaf = 0; return; }
        if (now - last > 40) { last = now; const st = this.app.game.state; studio(this.heroCanvas, id, st.paints[id], 0, false, false, carStyle(st, id), 1, now); }
        this.heroRaf = requestAnimationFrame(loop);
      };
      this.heroRaf = requestAnimationFrame(loop);
    }
  }
  private heroRaf = 0;

  /** Side-by-side stats: this car against every other car you own (and the next car, stock). */
  private compare(id: CarId) {
    const s = this.app.game.state;
    const rows = s.owned.filter((c) => ENABLED_CARS.some((e) => e.id === c)).map((c) => ({ id: c, st: computeLoadout(s, c).stats, cap: carCap(s, c), stock: false }));
    const nx = P.nextCar(s);
    if (nx) rows.push({ id: nx.id, st: nx.base, cap: nx.cap, stock: true });
    const me = rows.find((r) => r.id === id)!.st;
    const d = (v: number, base: number, k = 1, dp = 0) => {
      const x = Math.round((v - base) * k * 10 ** dp) / 10 ** dp;
      return x === 0 ? null : h('small', { class: x > 0 ? 'up' : 'down' }, `${x > 0 ? '+' : '−'}${Math.abs(x).toFixed(dp)}`);
    };
    this.app.sheet((close) => h('div', { class: 'compare' },
      h('button', { class: 'btn sm close', onclick: close }, 'Close'),
      h('h2', {}, `Compare · ${carById(id).model}`),
      h('table', { class: 'cmp-table' },
        h('tr', {}, h('th', {}, 'Car'), h('th', {}, 'Top'), h('th', {}, 'Accel'), h('th', {}, 'Grip'), h('th', {}, 'Parts')),
        ...rows.map((r) => h('tr', { class: r.id === id ? 'me' : r.stock ? 'stock' : '' },
          h('th', {}, carById(r.id).model, r.stock ? h('small', {}, ' next · stock') : null),
          h('td', { class: 'num' }, `${mph(r.st.top)}`, r.id === id ? null : d(mph(r.st.top), mph(me.top))),
          h('td', { class: 'num' }, r.st.accel.toFixed(1), r.id === id ? null : d(r.st.accel, me.accel, 1, 1)),
          h('td', { class: 'num' }, r.st.grip.toFixed(2), r.id === id ? null : d(r.st.grip, me.grip, 1, 2)),
          h('td', {}, `T${r.cap}`)))),
      h('p', { class: 'd' }, 'Top speed in mph with each car’s fitted parts; the next car is shown stock, before any parts.'),
    ));
  }

  /**
   * The tab lands on the collection (its filter, order and scroll as you left them); a car asked for by another
   * screen (showCar) opens on its page instead. Re-tapping the Showroom tab from a car's page goes back to the grid.
   */
  show() {
    this.visible = true;
    const asked = this.askedCar;
    this.askedCar = null;
    if (asked) { if (!this.cards.size || this.dirty) this.render(); this.openDetail(asked); return; }
    if (this.mode === 'detail') this.closeDetail(false);
    // 1.15: rebuilt only when play changed something since (not on every autosave); unchanged cards keep their art
    if (!this.cards.size) this.render();
    else if (this.dirty || performance.now() - this.renderedAt > 30_000) {
      // the lead rows update now; the gallery rebuilds once the screen has slid in, in idle time
      this.renderLead();
      setTimeout(() => onIdle(() => { if (this.visible && (this.dirty || performance.now() - this.renderedAt > 30_000)) this.render(); }, { timeout: 400 }), 260);
    }
    this.gridScroll.scrollTop = this.gridY;
    this.drainCards();
  }
  /** Open a car's page (other screens: "see this car"). */
  showCar(id: CarId) { if (this.visible) this.openDetail(id); else this.askedCar = id; }
  hide() {
    if (this.visible && this.mode === 'grid') this.gridY = this.gridScroll.scrollTop;
    this.visible = false;
    cancelAnimationFrame(this.heroRaf); this.heroRaf = 0;
    this.closeDialog?.();
  }
  prerender() { if (!this.visible && (this.dirty || !this.cards.size)) this.render(); }
  /** 1.16.2 Any change to the game (a reveal finished, a car bought, a part fitted) marks the collection stale; while
   *  the Showroom is on screen it rebuilds right after (an unlock at once). */
  onEvents(ev: GameEvent[]) {
    this.dirty = true;
    if (!this.visible) return;
    if (ev.some((e) => e.type === 'unlock')) { this.render(); return; }
    if (this.renderQueued) return;
    this.renderQueued = true;
    requestAnimationFrame(() => { this.renderQueued = false; if (this.visible && this.dirty) this.render(); });
  }
  private renderQueued = false;

  /** The two rows over the gallery: your current car (one tap to its page) and the next unlock with its goal. */
  private renderLead() {
    const s = this.app.game.state;
    const rows: HTMLElement[] = [];
    const mine = this.carView(s.activeCar);
    const o = uprateOffer(s, s.activeCar);
    const mineArt = h('canvas', { class: 'ux-art', 'aria-hidden': 'true' });
    rows.push(h('button', { class: 'ux-row lav sr-mine', 'aria-label': `Your car: ${mine.car.model}. Open its page`, onclick: () => this.openDetail(s.activeCar) },
      mineArt,
      h('span', { class: 'ux-txt' }, h('small', { class: 'sr-k' }, 'Racing now'), h('b', {}, mine.car.model),
        o.ok && uprateOpen(s) ? h('span', { class: 'ux-hl' }, `Uprate ready · T${o.step!.cap}`) : h('span', {}, `T${mine.tier} parts · ${mph(computeLoadout(s, s.activeCar).stats.top)} mph`)),
      h('span', { class: 'ux-chev', 'aria-hidden': 'true' })));
    this.paintArt(mineArt, mine, { w: 96, h: 48 });
    const next = P.goalStatus(s);
    if (next) {
      const nv = this.carView(next.car.id, next);
      const art = h('canvas', { class: 'ux-art', 'aria-hidden': 'true' });
      rows.push(h('div', { class: 'ux-row sr-next' },
        h('button', { class: 'sr-next-main', 'aria-label': `Next unlock: ${nv.car.model}. ${nv.need ?? ''}. Open its page`, onclick: () => this.openDetail(nv.id) },
          art,
          h('span', { class: 'ux-txt' }, h('small', { class: 'sr-k' }, 'Next unlock'), h('b', {}, nv.car.model),
            h('span', {}, nv.need ?? ''),
            h('span', { class: 'sr-bar', 'aria-hidden': 'true' }, h('i', { style: `width:${Math.round(next.progress * 100)}%` })))),
        h('button', { class: 'sr-goal', onclick: () => this.viewGoal(nv) }, 'View Goal', h('span', { class: 'ux-chev', 'aria-hidden': 'true' }))));
      this.paintArt(art, nv, { w: 96, h: 48 });
    }
    this.lead.replaceChildren(...rows);
  }

  /** Copy a car's art onto a canvas from the cache; draw it first (in idle time when `queue`) if it is new. */
  private artKey(v: CarView, box: { w: number; h: number }) {
    const s = this.app.game.state;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    return [v.id, v.owned ? s.paints[v.id] ?? '' : '', v.covered, v.silhouette, v.owned ? JSON.stringify(carStyle(s, v.id) ?? null) : '', box.w, box.h, dpr].join('|');
  }
  private paintArt(canvas: HTMLCanvasElement, v: CarView, box: { w: number; h: number }, queue = false) {
    if (box.w < 2) return;
    const key = this.artKey(v, box);
    // 1.28 a canvas already showing exactly this art (a rebuild after an unrelated change) is left as it is
    if (this.shownArt.get(canvas) === key) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const draw = () => {
      this.shownArt.set(canvas, key);
      const s = this.app.game.state;
      blit(canvas, this.cardArt.get(key, Math.round(box.w * dpr), Math.round(box.h * dpr), (ctx) =>
        studio(ctx.canvas, v.id, v.owned ? s.paints[v.id] : undefined, 0, v.covered, v.silhouette, v.owned ? carStyle(s, v.id) : undefined, 1, -1, box)));
    };
    if (!queue || this.cardArt.has(key)) draw();
    else this.cardQueue.push(draw);
  }
  /** Fill every card's canvas: cached art at once, new art one card at a time in idle time (visible ones first). */
  private paintCards() {
    if (this.cardBox.w < 20) return;
    this.cardQueue = [];
    const ids = this.listIds();
    const rest = [...this.cards.keys()].filter((id) => !ids.includes(id));
    for (const id of [...ids, ...rest]) { const c = this.cards.get(id)!; if (c) this.paintArt(c.canvas, c.view, this.cardBox, true); }
    this.drainCards();
  }

  render() {
    const state = this.app.game.state;
    this.dirty = false;
    this.renderedAt = performance.now();
    this.renderMilestones();
    this.renderLead();
    const next = P.goalStatus(state);
    const old = new Map([...this.cards].map(([id, c]) => [id, c.canvas]));
    this.cards.clear();
    for (const car of ENABLED_CARS) {
      const v = this.carView(car.id, next);
      // 1.28 keep the card's canvas across rebuilds: when its art is unchanged it is not copied again
      const canvas = old.get(car.id) ?? h('canvas', { 'aria-hidden': 'true' });
      const card = h('button', {
        class: `sr-card${v.owned ? ' owned' : ' locked'}${v.active ? ' active' : ''}${v.pending ? ' pending' : ''}${v.isNext ? ' next' : ''}`,
        'aria-label': `${car.model}, T${v.tier} parts, ${v.status}${v.need && !v.owned ? `: ${v.need}` : ''}`,
        'data-car': car.id,
        onclick: () => {
          // read the live state, never the state this card was drawn with (a reveal may have played since)
          if (this.app.game.state.pendingReveal === car.id) { this.app.openReveal(car.id); return; }
          this.openDetail(car.id);
        },
      },
      h('span', { class: 'sr-art' }, canvas),
      h('span', { class: 'sr-info' },
        h('span', { class: 'sr-nm' }, h('b', {}, car.model), tierChip(v.tier), h('span', { class: 'ux-chev', 'aria-hidden': 'true' })),
        h('span', { class: 'sr-st' }, v.owned ? null : icon('lock'), v.status),
        !v.owned && v.need ? h('small', { class: 'sr-need' }, v.isNext || v.series ? v.need : v.need.split(' · ')[0]) : null));
      this.cards.set(car.id, { el: card, canvas, view: v });
    }
    this.layoutCards();
    if (this.mode === 'detail' && this.heroId) this.renderDetail();
  }
  private cardQueue: (() => void)[] = [];
  /** 1.28 the art key each card canvas currently shows */
  private shownArt = new WeakMap<HTMLCanvasElement, string>();
  private draining = false;
  private drainCards() {
    if (this.draining || !this.visible || !this.cardQueue.length) return;
    this.draining = true;
    const idle = (fn: () => void) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(fn, { timeout: 400 }) : setTimeout(fn, 16));
    const next1 = () => {
      if (!this.visible) { this.draining = false; return; }
      const d = this.cardQueue.shift();
      d?.();
      if (this.cardQueue.length) idle(next1); else this.draining = false;
    };
    setTimeout(() => idle(next1), 120);
  }

  /** Collection goals: cars, finishes, medals and trophies, with the next one named. */
  private renderMilestones() {
    const s = this.app.game.state;
    const sigTotal = ENABLED_CARS.filter((c) => SIGNATURE_FINISHES[c.id]).length;
    const sigHave = ENABLED_CARS.filter((c) => SIGNATURE_FINISHES[c.id] && s.livePodiums.includes(c.id)).length;
    const bpHave = BLUEPRINT_FINISHES.filter((b) => s.blueprints.includes(b.name)).length;
    const ta = EVENTS.filter((e) => e.timeAttack || e.speedTrap);
    const medals = ta.reduce((n, e) => n + (s.medals?.[e.id] ?? 0), 0);
    const trophies = EVENTS.filter((e) => e.trophy);
    const trophyHave = trophies.filter((e) => s.badges.includes(e.trophy!)).length;
    const row = (label: string, have: number, total: number) =>
      h('div', { class: `ms${have >= total ? ' done' : ''}` }, h('span', { class: 'ms-l' }, label), h('span', { class: 'ms-v num' }, `${have}/${total}`),
        h('span', { class: 'bar', 'aria-hidden': 'true' }, h('i', { style: `width:${Math.round((have / Math.max(1, total)) * 100)}%` })));
    const all = s.owned.length + sigHave + bpHave + medals + trophyHave;
    const total = ENABLED_CARS.length + sigTotal + BLUEPRINT_FINISHES.length + ta.length * 3 + trophies.length;
    const next = P.collection(s).next;
    this.milestones.replaceChildren(
      h('div', { class: 'ms-head' }, h('strong', {}, 'Collection'), h('span', { class: 'num' }, `${Math.round((all / total) * 100)}%`)),
      h('div', { class: 'ms-grid' },
        row('Cars', s.owned.length, ENABLED_CARS.length),
        row('Finishes', sigHave + bpHave, sigTotal + BLUEPRINT_FINISHES.length),
        row('Medals', medals, ta.length * 3),
        row('Class trophies', trophyHave, trophies.length),
        row('Event goals', EVENTS.filter((e) => e.goals).reduce((n, e) => n + [1, 2, 4].filter((b) => (s.stars?.[e.id] ?? 0) & b).length, 0), EVENTS.filter((e) => e.goals).length * 3)),
      h('p', { class: 'ms-next' }, `Next: ${next}`),
      ...(s.badges.length ? [h('div', { class: 'badges' }, ...s.badges.map((badge) => h('span', { class: 'badge-pill' }, badge)))] : []),
    );
  }

  private inspect(id: CarId, customize = false) {
    this.closeDialog?.();
    const state = this.app.game.state;
    const car = carWithCap(state, id); // 1.22: the effective cap (Uprates count)
    const loadout = computeLoadout(state, id).stats;
    const sig = SIGNATURE_FINISHES[id];
    const canvas = h('canvas', { 'aria-hidden': 'true' });
    const finishButtons = h('div', { class: 'finish-options' });
    const finishName = h('div', { class: 'finish-title' });
    let lit = false;
    // supercars: the platform turns the car round to its side view when the dialog opens (not with reduced motion)
    let turn = PLATFORM_CARS.includes(id) && !state.settings.reducedMotion ? 0 : 1;
    let turnRaf = 0;
    const spin = (t0: number) => (now: number) => {
      const k = Math.min(1, (now - t0) / 1600);
      turn = k * k * (3 - 2 * k);
      draw();
      turnRaf = k < 1 && dialog.isConnected ? requestAnimationFrame(spin(t0)) : 0;
    };
    // Paint shop preview: tapping an item you don't own shows it on the car before you buy.
    let preview: { item: StyleItem } | null = null;
    /** 1.10: a finish you have not earned yet, shown on the car (tap a 🔒 finish). */
    let finishPreview: string | null = null;
    const soonItems = new Map<string, StyleItem>();
    const draw = () => {
      const st = this.app.game.state;
      const style = { ...carStyle(st, id) };
      let paint = finishPreview ?? st.paints[id];
      if (preview) {
        const it = preview.item;
        if ((it.kind as string) === 'livery') style.livery = it.value || undefined;
        if (it.kind === 'paint') paint = it.value;
        if (it.kind === 'wheel') style.wheel = it.value as WheelSetId;
        if (it.kind === 'material') style.material = it.value as PaintMaterial;
        if (it.kind === 'restore') style.restore = Number(it.value);
      }
      studio(canvas, id, paint, lit ? 1 : 0, false, false, style, turn);
    };
    const lights = h('button', { class: 'btn sm', 'aria-pressed': 'false', onclick: () => {
      lit = !lit;
      lights.setAttribute('aria-pressed', String(lit));
      draw();
    } }, 'Lights');
    const options = [
      { name: 'Factory', paint: lookOf(id).paint, value: null },
      ...BLUEPRINT_FINISHES.filter((b) => state.blueprints.includes(b.name)).map((b) => ({ ...b, value: b.paint })),
      ...(sig && state.livePodiums.includes(id) ? [{ ...sig, value: sig.paint }] : []),
      ...STYLE_ITEMS.filter((i) => i.kind === 'paint' && (state.owns ?? []).includes(i.id)).map((i) => ({ name: i.name, paint: i.value, value: i.value })),
    ];
    const applyFinish = (value: string | null) => {
      finishPreview = null;
      this.app.game.setPaint(id, value);
      updateFinish();
      draw();
    };
    for (const item of options) {
      finishButtons.append(h('button', {
        class: 'btn finish-choice', 'data-finish': item.value ?? '', onclick: () => applyFinish(item.value),
      }, h('span', { class: 'swatch', style: `--paint:${item.paint}`, 'aria-hidden': 'true' }), item.name));
    }
    // 1.10: every finish still to earn, with how to earn it; tapping one shows it on this car (tap again to stop)
    const lockedFinishes = [
      ...(sig && !state.livePodiums.includes(id) ? [{ name: sig.name, paint: sig.paint, how: 'Top 3 in a live race with this car' }] : []),
      ...BLUEPRINT_FINISHES.filter((b) => !state.blueprints.includes(b.name)).map((b) => ({ name: b.name, paint: b.paint, how: FINISH_HOW[b.name] ?? 'Beat a rival for it' })),
    ];
    for (const item of lockedFinishes) {
      const btn = h('button', {
        class: 'btn finish-choice locked', 'aria-label': `${item.name}, locked: ${item.how}. Preview on the car`, 'aria-pressed': 'false',
        onclick: () => {
          finishPreview = finishPreview === item.paint ? null : item.paint;
          for (const b of finishButtons.querySelectorAll('button.locked')) b.setAttribute('aria-pressed', 'false');
          btn.setAttribute('aria-pressed', String(finishPreview === item.paint));
          finishName.textContent = finishPreview ? `Preview · ${item.name} — ${item.how}` : finishName.textContent;
          if (!finishPreview) updateFinish();
          draw();
        },
      }, h('span', { class: 'swatch', style: `--paint:${item.paint}`, 'aria-hidden': 'true' }), icon('lock', 'lk'), item.name);
      finishButtons.append(btn);
    }
    const updateFinish = () => {
      const paint = this.app.game.state.paints[id] ?? '';
      const name = options.find((option) => (option.value ?? '') === paint)?.name ?? 'Custom';
      finishName.textContent = `Finish · ${name}`;
      for (const button of finishButtons.querySelectorAll('button')) {
        button.setAttribute('aria-pressed', String(button.dataset.finish === paint));
      }
    };
    // ---- Paint shop: colours and wheels fit any car once bought; premium paint is per car ----
    const shop = h('section', { class: 'paintshop', 'aria-label': 'Paint shop' });
    const buyBar = h('div', { class: 'buybar', hidden: '' });
    const renderShop = () => {
      const st = this.app.game.state;
      const items = S.shopItems(st, id);
      const cur = st.style[id] ?? {};
      const groups: [StyleItem['kind'], string, string][] = [
        ['paint', 'Colours', 'Bought once, fits every car.'],
        ['wheel', 'Wheels', 'Bought once, fits every car.'],
        ['material', 'Premium paint', `For the ${car.model} only. Looks only — no performance.`],
        ['restore', 'Restoration', 'Staged jobs on the Tapeback. Permanent.'],
      ];
      const chip = (it: StyleItem) => {
        const own = S.owned(st, it, id);
        const on = (it.kind === 'paint' && st.paints[id] === it.value) || (it.kind === 'wheel' && cur.wheel === it.value)
          || (it.kind === 'material' && cur.material === it.value) || (it.kind === 'restore' && (cur.restore ?? 0) >= Number(it.value))
          || ((it.kind as string) === 'livery' && curLivery === it.value);
        const sw = it.kind === 'paint' ? h('span', { class: 'swatch', style: `--paint:${it.value}`, 'aria-hidden': 'true' }) : null;
        return h('button', {
          class: `btn shop-item${on ? ' on' : ''}${own ? ' own' : ''}${preview?.item === it ? ' previewing' : ''}`,
          'aria-pressed': String(on),
          'aria-label': `${it.name}${own ? (on ? ', applied' : ', owned') : `, $${it.price}`}`,
          onclick: () => {
            if (it.kind === 'restore' && own) return;
            if (own) { preview = null; this.app.game.applyStyle(it.id, id); updateFinish(); renderShop(); draw(); return; }
            preview = { item: it }; renderShop(); draw();
          },
        }, sw, h('span', { class: 'stack' }, it.name, h('small', {}, own ? (on ? (it.kind === 'restore' ? 'Done' : 'On') : 'Owned') : `$${fmt(it.price)}`)));
      };
      const factory = (kind: 'wheel' | 'material') => h('button', {
        class: `btn shop-item${!cur[kind] ? ' on' : ''}`, 'aria-pressed': String(!cur[kind]),
        onclick: () => { preview = null; this.app.game.applyStyle(null, id, kind); renderShop(); draw(); },
      }, h('span', { class: 'stack' }, kind === 'wheel' ? 'Factory' : 'Gloss', h('small', {}, 'On car')));
      // Liveries: catalogue items come from STYLE_ITEMS (kind 'livery'); any livery not yet in the catalogue can
      // still be previewed on the car, marked as coming soon.
      const curLivery = carStyle(st, id).livery;
      const liveryItems = items.filter((i) => (i.kind as string) === 'livery');
      const soon = (lv: (typeof LIVERIES)[number]) => {
        let it = soonItems.get(lv.id);
        if (!it) { it = { id: `livery:${lv.id}`, kind: 'livery' as StyleItem['kind'], name: lv.name, price: 0, value: lv.id, opens: 0, blurb: lv.blurb }; soonItems.set(lv.id, it); }
        const item = it;
        return h('button', {
          class: `btn shop-item soon${preview?.item === item ? ' previewing' : ''}`, 'aria-label': `${lv.name}, preview`,
          onclick: () => { preview = { item }; renderShop(); draw(); },
        }, h('span', { class: 'stack' }, lv.name, h('small', {}, 'Preview')));
      };
      const liveryBlock = h('div', { class: 'shop-group' }, h('h3', {}, 'Liveries'), h('p', { class: 'd' }, 'Stripes, numbers and graphics in a colour that suits the paint. Looks only.'),
        h('div', { class: 'shop-items' },
          h('button', {
            class: `btn shop-item${!curLivery ? ' on' : ''}`, 'aria-pressed': String(!curLivery),
            onclick: () => { preview = null; this.app.game.applyStyle(null, id, 'livery' as 'wheel'); renderShop(); draw(); },
          }, h('span', { class: 'stack' }, 'Clean', h('small', {}, 'No graphics'))),
          ...LIVERIES.map((lv) => {
            const it = liveryItems.find((i) => i.value === lv.id);
            if (it) return chip(it);
            return STYLE_ITEMS.some((i) => (i.kind as string) === 'livery' && i.value === lv.id) ? null : soon(lv);
          })));
      const blocks = groups.map(([kind, title, note]) => {
        const list = items.filter((i) => i.kind === kind);
        if (!list.length) return null;
        return h('div', { class: 'shop-group' }, h('h3', {}, title), h('p', { class: 'd' }, note),
          h('div', { class: 'shop-items' }, kind === 'wheel' || kind === 'material' ? factory(kind) : null, ...list.map(chip)));
      });
      const locked = STYLE_ITEMS.filter((i) => st.owned.length < i.opens && (i.kind !== 'restore' || id === 'junker'));
      const nextOpen = locked.length ? Math.min(...locked.map((i) => i.opens)) : 0;
      shop.replaceChildren(h('h2', { class: 'shop-title' }, 'Paint shop'), ...blocks.filter((b): b is HTMLDivElement => !!b), liveryBlock,
        ...(nextOpen ? [h('p', { class: 'd' }, `${locked.filter((i) => i.opens === nextOpen).length} more items open with your ${ordinalWord(nextOpen)} car.`)] : []), buyBar);
      if (preview) {
        const it = preview.item;
        const short = it.price - st.cash;
        buyBar.hidden = false;
        if ([...soonItems.values()].includes(it)) {
          buyBar.replaceChildren(
            h('div', { class: 'grow' }, h('b', {}, it.name), h('div', { class: 'd' }, `${it.blurb} Coming to the Paint shop soon.`)),
            h('button', { class: 'btn sm', onclick: () => { preview = null; renderShop(); draw(); } }, 'Done'));
          return;
        }
        buyBar.replaceChildren(
          h('div', { class: 'grow' }, h('b', {}, it.name), h('div', { class: 'd' }, it.blurb)),
          h('button', { class: 'btn sm', onclick: () => { preview = null; renderShop(); draw(); } }, 'Cancel'),
          h('button', {
            class: `btn sm${short > 0 ? ' off' : ' primary'}`,
            onclick: () => {
              if (short > 0) { this.app.toast(`Need $${fmt(short)} more for ${it.name}`); return; }
              this.app.game.buyStyle(it.id, id);
              sfx.cash();
              this.app.toast(`${it.name} on your ${car.model}`);
              preview = null; updateFinish(); renderShop(); draw();
            },
          }, short > 0 ? h('span', { class: 'stack' }, `Buy $${fmt(it.price)}`, h('small', {}, `$${fmt(short)} more`)) : `Buy $${fmt(it.price)}`));
      } else buyBar.hidden = true;
    };
    renderShop();
    const closeBtn = h('button', { class: 'btn sm topx', 'aria-label': 'Close', onclick: () => close() }, icon('close'), 'Close');
    const active = state.activeCar === id;
    const dialog = h('div', {
      class: 'inspect', role: 'dialog', 'aria-modal': 'true', 'aria-label': car.model,
      onkeydown: (event) => { if ((event as KeyboardEvent).key === 'Escape') close(); },
    }, closeBtn,
    h('div', { class: 'inspect-stage' }, canvas, lights),
    h('div', { class: 'info scroll' },
      h('h2', {}, car.model),
      h('div', { class: 'm' }, `${car.name} class · ${DISTRICTS[car.district].name} · Parts up to T${car.cap}`),
      h('p', {}, car.blurb),
      car.handling ? h('p', { class: 'handling' }, car.handling) : null,
      h('div', { class: 'statrow' },
        h('span', { class: 'chip' }, `${mph(loadout.top)} mph`),
        h('span', { class: 'chip' }, `Accel ${loadout.accel.toFixed(1)}`),
        h('span', { class: 'chip' }, `Grip ${loadout.grip.toFixed(2)}`),
        gearboxChip(id)),
      finishName, finishButtons,
      sig && !state.livePodiums.includes(id) ? h('p', { class: 'finish-goal' }, `Earn ${sig.name}: finish top 3 in a live race with this car.`) : null,
      shop,
      h('div', { class: 'inspect-actions' },
        h('button', { class: 'btn', onclick: () => {
          close();
          this.app.replayReveal(id);
        } }, 'Replay reveal'),
        h('button', { class: 'btn', onclick: () => {
          close();
          openFitParts(this.app, id);
        } }, 'Fit parts'),
        uprateEligible(id) && uprateOpen(state) ? h('button', { class: 'btn', 'data-uprate-open': id, onclick: () => { close(); openUprate(this.app, id); } }, 'Uprate') : null,
        h('button', { class: 'btn primary inspect-race', onclick: () => {
          close();
          this.selectAndRace(id);
        } }, active ? 'Open Race' : 'Select & Open Race')),
    ));
    void active;
    const close = () => {
      cancelAnimationFrame(turnRaf);
      dialog.remove();
      this.closeDialog = null;
      this.redrawInspect = null;
      if (this.visible) {
        this.render();
        if (this.mode === 'grid') this.cards.get(id)?.el.focus({ preventScroll: true });
      }
    };

    this.closeDialog = close;
    this.redrawInspect = draw;
    this.app.root.append(dialog);
    updateFinish();
    draw();
    if (turn < 1) turnRaf = requestAnimationFrame((t0) => { turnRaf = requestAnimationFrame(spin(t0)); });
    closeBtn.focus({ preventScroll: true });
    // Customize: open straight at the paint shop (finishes first)
    if (customize) requestAnimationFrame(() => { const info = dialog.querySelector<HTMLElement>('.info'); const at = finishName; if (info && at) info.scrollTop = Math.max(0, at.offsetTop - info.offsetTop - 8); });
  }
}
