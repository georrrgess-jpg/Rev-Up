// Race HUD instrument cluster (race workstream; 1.10 Redline, redrawn in 1.19 Instrument Clusters). Every car has its
// own instrument (src/ui/clusterModel.ts DESIGNS): a round dial, a JDM bar tach or a motorsport display, in its own
// materials and colours, with the same readouts in the same places for its layout — the shift-light strip and its
// word on top, the tach with the shift window as a bracketed segment, a large digital mph readout, the gear and the
// nitro charges — plus the car's own extras (boost pods, a hybrid battery, a power/regen meter, NOS toggles, a
// chronograph). The static art (bezel, face, ticks, numerals, lens) is drawn once per size into cached canvases
// (src/ui/clusterArt.ts); each frame only blits them and draws what moves, and only when something visible changed.
// The numbers are always the sim's (mph from the one conversion, the judged engine speed while a shift is live); the
// needle follows the engine speed through a critically damped spring with the target's speed fed forward (no lag on a
// steady climb, one smooth glide across a gear change, the same path at any frame rate), and sits exactly on the judged
// engine speed whenever a shift is live, so it never disagrees with the cue.
import type { CarId } from '../data/tables';
import { drivetrainFor } from '../data/drivetrain';
import type { ShiftAttempt } from '../core/race';
import { fitCanvas } from '../render/car';
import { h } from './dom';
import { ClusterStyle, GAIN_S, ShiftCue, ShiftMarker, boostStep, buildColour, clusterStyle, ersStep, needleStep, shiftLamps, shiftMarker, speedGain } from './clusterModel';
import { CORSAIR_CELLS, FONT, hexPath, Geo, MAX_F, arcTrack, barCount, drawGlass, drawStatic, lampSpots, layoutGeo, ledCount, roundRect } from './clusterArt';

export { gaugeRange, clusterStyle, shiftMarker } from './clusterModel';
export type { ShiftCue } from './clusterModel';
/** The speed sweep's colour on dark faces (the RPM band carries the car's accent, so the two never read alike). */
const SPEED_COL = '#9fd8ff';

/** Seconds the speed sweep's light easing takes to settle (the number above it is never eased). */
export const SWEEP_S = 0.12;
/** The shift light's brief full-bright flash when the window opens (seconds). */
export const FLASH_S = 0.16;

const GREEN = '#5dff8a', LAUNCH = '#5ef2ff', LATE = '#ff5a4a', AMBER = '#ffc457', NITRO = '#8fd3ff', GOLD = '#ffd75e';

// ---------------------------------------------------------------- the cluster

export interface ClusterFrame {
  /** Engine speed as a fraction of the redline (the judged one). */
  f: number;
  gear: number;
  gears: number;
  /** The speedometer reading, already converted once (an integer). */
  mph: number;
  cue: ShiftCue;
  /** Race time (s), the frame's real dt (s). */
  t: number;
  dt: number;
  /** The shift attempt (its window and hold state). */
  attempt: Pick<ShiftAttempt, 'cue' | 'band' | 'id'>;
  topGear: boolean;
  launchArmed?: boolean;
  nitro: { charges: number; boosting: boolean; perfect: boolean; /** 1.19: share of the burn left (0..1) */ burn?: number };
  /** The countdown is running: the needle rests and the numbers show the start. */
  staging?: boolean;
  /** 1.19: the player is braking (boost dumps, the hybrid harvests, regen shows). */
  braking?: boolean;
  /** 1.19: staging progress 0..1 (the needle comes up to the launch hold). */
  rev?: number;
  /** 1.19: live gap to the leader (behind) or to second (leading), seconds; null in a solo run. */
  delta?: { s: number; ahead: boolean } | null;
}

export interface GaugeOpts {
  /** Lighter effects (settings.lightFx): no glows on the moving parts. */
  light?: boolean;
  /** Mastery: the car's highest rank metal, drawn as a fine ring on the bezel. */
  metal?: string | null;
}

export class Gauge {
  el: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private dpr = 1;
  private key = '';
  /** Displayed fraction of the redline (read by the dev shift trace). */
  needle = 0;
  private needleV = 0;
  private lastTarget = -1;
  /** The window drawn (read by the dev shift trace). */
  band: [number, number];
  private readonly redline: number;
  readonly range: number;
  readonly style: ClusterStyle;
  /** Eased speed sweep (mph) and the recent speed samples for the acceleration sweep. */
  private sweep = 0;
  private samples: [number, number][] = [];
  private flashT = 0;
  private lastCue: ShiftCue = 'off';
  /** Last marker shown (tests and the dev trace). */
  marker: ShiftMarker = { shape: 'none', band: [0, 0], label: '' };
  private digitW = 0;
  private fontKey = '';
  private geo: Geo | null = null;
  private layer: HTMLCanvasElement | null = null;
  private glass: HTMLCanvasElement | null = null;
  private fontsOk = false;
  private fontPoll = 0;
  /** Cosmetic extras: turbo boost (two banks), hybrid charge, power/regen. */
  private boost = 0;
  private boost2 = 0;
  private ers = 0.8;
  private power = 0;
  private lastGear = -1;
  private phase = 0;
  private sized = false;
  private readonly light: boolean;
  private readonly metal: string | null;

  constructor(car: CarId, private reduced: boolean, band?: [number, number], range?: number, opts: GaugeOpts = {}) {
    const d = drivetrainFor(car);
    this.redline = d.redline;
    this.band = band ?? d.band;
    this.range = range ?? d.gaugeMph;
    this.style = clusterStyle(car);
    this.light = !!opts.light;
    this.metal = opts.metal ?? null;
    this.el = h('canvas', { class: `gauge cluster tier-${this.style.tier} layout-${this.style.layout} design-${this.style.design}`, role: 'img', 'aria-label': 'Speed, gear and shift light' }) as HTMLCanvasElement;
    this.ctx = this.el.getContext('2d')!;
  }

  resize() {
    const w0 = this.el.width, h0 = this.el.height, d0 = this.dpr;
    this.dpr = fitCanvas(this.el, 3).dpr;
    this.sized = true;
    this.key = '';
    // the cached art is rebuilt only when the box really changed (the race resizes its track canvas mid-race)
    if (this.el.width !== w0 || this.el.height !== h0 || this.dpr !== d0) { this.fontKey = ''; this.geo = null; }
  }

  /** Geometry and the cached static layers for the canvas's current size (rebuilt on resize and once fonts load). */
  private ensureLayers(): Geo {
    if (!this.fontsOk && --this.fontPoll <= 0) {
      this.fontPoll = 30;
      try { this.fontsOk = !document.fonts || document.fonts.check(`800 12px 'Saira Semi Condensed'`); } catch { this.fontsOk = true; }
      if (this.fontsOk) { this.geo = null; this.fontKey = ''; }
    }
    if (this.geo && this.layer && this.layer.width === this.el.width && this.layer.height === this.el.height) return this.geo;
    const W = this.el.width, H = this.el.height;
    const g = layoutGeo(this.style, W, H, this.dpr);
    const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
    this.layer = mk();
    drawStatic(this.layer.getContext('2d')!, g, this.style, this.redline, { metal: this.metal, glow: !this.light, fonts: this.fontsOk });
    this.glass = mk();
    drawGlass(this.glass.getContext('2d')!, g, this.style);
    this.geo = g;
    this.key = '';
    return g;
  }

  /** Needle position for this frame. While a shift is live (green or late) it is exactly the engine speed the tap is
   *  judged on; otherwise a critically damped follower with the target's speed fed forward (see needleStep). */
  private moveNeedle(target: number, dt: number, live: boolean) {
    const d = Math.max(0, Math.min(dt, 0.1));
    if (this.reduced || this.lastTarget < 0 || live || d === 0) { this.needleV = this.lastTarget >= 0 && d > 0 ? (target - this.lastTarget) / d : 0; this.needle = target; }
    else [this.needle, this.needleV] = needleStep(this.needle, this.needleV, this.lastTarget, target, d);
    this.lastTarget = target;
  }

  draw(fr: ClusterFrame) {
    const a = fr.attempt;
    if (a.band[1] > a.band[0]) this.band = [a.band[0], a.band[1]];
    const dt = Math.max(0, Math.min(fr.dt, 0.1));
    // staging: the needle comes up to a launch hold (a little flutter unless motion is reduced)
    const hold = 0.14 + (fr.launchArmed ? 0.5 : 0.46) * Math.min(1, (fr.rev ?? 0) * 1.6);
    const target = fr.staging ? (this.reduced ? 0.14 : hold + Math.sin((this.phase += dt) * 16) * 0.012 * Math.min(1, fr.rev ?? 0)) : Math.max(0, Math.min(1.06, fr.f));
    this.moveNeedle(target, dt, fr.cue === 'green' || fr.cue === 'late');
    // the speed sweep eases lightly toward the true reading; the digits are the true reading
    const k = this.reduced ? 1 : 1 - Math.exp(-dt / SWEEP_S);
    this.sweep += (fr.mph - this.sweep) * k;
    if (Math.abs(fr.mph - this.sweep) < 0.2) this.sweep = fr.mph;
    if (!fr.staging) {
      this.samples.push([fr.t, fr.mph]);
      while (this.samples.length > 2 && this.samples[1][0] < fr.t - GAIN_S) this.samples.shift();
    }
    const gain = fr.staging ? 0 : speedGain(this.samples, fr.t, fr.mph);
    // cosmetic extras, stepped on the real frame time
    const st = this.style;
    if (st.extra === 'boost' || st.extra === 'boost2') {
      if (fr.gear !== this.lastGear && this.lastGear >= 0) { this.boost *= 0.35; this.boost2 *= 0.4; } // blow-off on the shift
      const thr = !fr.staging && !fr.braking;
      this.boost = boostStep(this.boost, this.needle, dt, thr, fr.nitro.boosting);
      this.boost2 = boostStep(this.boost2, this.needle * 0.97, dt * 0.85, thr, fr.nitro.boosting);
    }
    const accel = Math.min(1, gain / Math.max(4, this.range * 0.08));
    if (st.extra === 'hybrid') this.ers = ersStep(this.ers, fr.staging ? 0 : dt, !!fr.braking, accel, fr.nitro.boosting);
    if (st.extra === 'power') {
      const p = fr.staging ? (fr.launchArmed ? 0.15 : 0) : fr.braking ? -Math.min(1, 0.25 + fr.mph / Math.max(60, this.range)) : fr.nitro.boosting ? 1 : Math.max(0.08, accel);
      this.power += (p - this.power) * (this.reduced ? 1 : 1 - Math.exp(-dt / 0.12));
    }
    this.lastGear = fr.gear;
    // the brief shift light: a full-bright flash the moment the window opens
    if (fr.cue === 'green' && this.lastCue !== 'green' && this.lastCue !== 'late') this.flashT = this.reduced ? 0 : FLASH_S;
    this.lastCue = fr.cue;
    this.flashT = Math.max(0, this.flashT - dt);
    const m = shiftMarker({ cue: a.cue, band: this.band }, fr.cue, { launchArmed: fr.launchArmed, topGear: fr.topGear });
    this.marker = m;
    const blink = fr.cue === 'late' && !this.reduced ? Math.floor(fr.t * 8) % 2 : 0;
    if (!this.sized) return; // nothing to draw into before the first layout
    const g = this.ensureLayers();
    const burn = fr.nitro.boosting ? Math.round((fr.nitro.burn ?? 1) * 40) : -1;
    const dl = fr.delta ? `${fr.delta.ahead ? '+' : '-'}${fr.delta.s.toFixed(1)}` : '';
    const key = `${Math.round(this.needle * 500)}|${fr.gear}|${fr.mph}|${Math.round(this.sweep * 4)}|${Math.round(gain)}|${fr.cue}|${blink}|${m.shape}|${this.band.join()}|${this.el.width}|${fr.nitro.charges}|${fr.nitro.boosting}|${fr.nitro.perfect}|${burn}|${this.flashT > 0}|${fr.topGear}|${fr.launchArmed}|${fr.staging}|${dl}|${Math.round(this.boost * 60)}|${Math.round(this.boost2 * 60)}|${Math.round(this.ers * 80)}|${Math.round(this.power * 60)}|${g === this.geo ? this.layer?.width : 0}`;
    if (key === this.key) return;
    this.key = key;
    this.paint(g, fr, m, gain, blink);
  }

  // ---------------------------------------------------------------- painting (only what moves)

  private paint(g: Geo, fr: ClusterFrame, m: ShiftMarker, gain: number, blink: number) {
    const ctx = this.ctx;
    const st = this.style;
    ctx.clearRect(0, 0, g.W, g.H);
    if (this.layer) ctx.drawImage(this.layer, 0, 0);
    ctx.lineCap = 'butt';
    if (g.layout === 'dial') this.paintDial(g, fr, m, gain);
    else this.paintDisplay(g, fr, m);
    // the readouts
    this.paintDigits(g, fr.mph);
    this.paintGear(g, fr, m);
    this.paintNitro(g, fr);
    if (g.extraBar) this.paintExtraBar(g);
    if (st.extra === 'hicam') this.paintHicam(g);
    if (st.design === 'spectre') this.paintTagLamp(g, 'TURBO', this.boost >= 0.62, '#ffb02e', '#2a1400'); // 1.23: lit in the boost
    if (fr.delta && g.delta) {
      ctx.font = `800 ${g.delta.size}px ${FONT}`; ctx.textAlign = g.delta.align; ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = fr.delta.ahead ? '#7dffa8' : '#ff9b8e';
      ctx.fillText(`${fr.delta.ahead ? '+' : '−'}${fr.delta.s.toFixed(1)}s`, g.delta.x, g.delta.y);
    }
    // the lens over the instrument, then the shift light on top of everything (nothing may cross it)
    if (this.glass) ctx.drawImage(this.glass, 0, 0);
    this.paintStrip(g, fr, m, blink);
    ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic'; ctx.lineCap = 'butt';
  }

  /** Colours of the shift window on this face (darker strokes on the light faces). */
  private markCol(shape: ShiftMarker['shape'], launch: boolean): string {
    const lightFace = this.style.light && this.style.layout === 'dial';
    if (shape === 'bracket') return launch ? (lightFace ? '#0b97b0' : LAUNCH) : lightFace ? '#0fa84a' : GREEN;
    if (shape === 'late') return lightFace ? '#e0321f' : '#ff6a5a';
    if (shape === 'outline') return lightFace ? '#d98a00' : AMBER;
    return lightFace ? 'rgba(80,90,105,0.7)' : 'rgba(150,170,160,0.55)';
  }

  /** The shift window on the tach: a tinted band while it is coming, a solid bracketed band while live. */
  private paintWindow(g: Geo, m: ShiftMarker, launch: boolean) {
    if (m.shape === 'none') return;
    const ctx = this.ctx, s = g.s, t = g.track;
    const [lo, hi] = m.band;
    const col = this.markCol(m.shape, launch);
    ctx.strokeStyle = col;
    if (m.shape === 'bracket' || m.shape === 'late') { ctx.globalAlpha = t.kind === 'line' ? 0.55 : 1; t.stroke(ctx, lo, hi, 0, t.tw + 2 * s); ctx.globalAlpha = 1; }
    else if (m.shape === 'held') { ctx.setLineDash([3 * s, 3 * s]); t.stroke(ctx, lo, hi, 0, t.tw); ctx.setLineDash([]); }
    else { ctx.globalAlpha = 0.34; t.stroke(ctx, lo, hi, 0, t.tw); ctx.globalAlpha = 1; }
    const edge = t.tw / 2 + 2.4 * s;
    if (m.shape !== 'held') { ctx.globalAlpha = 0.9; t.stroke(ctx, lo, hi, edge, 1.8 * s); ctx.globalAlpha = 1; }
    // brackets: a stroke across the track at each end, the foot pointing into the window
    const ext = m.shape === 'bracket' || m.shape === 'late' ? 6 : 4;
    ctx.lineWidth = (m.shape === 'held' ? 1.5 : 2.4) * s; ctx.lineCap = 'round';
    for (const [f, dir] of [[lo, 1], [hi, -1]] as [number, number][]) {
      const [x0, y0] = t.pt(f, -t.tw / 2 - ext * 0.5 * s);
      const [x1, y1] = t.pt(f, t.tw / 2 + ext * s);
      const [x2, y2] = t.foot(f, t.tw / 2 + ext * s, dir);
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    }
    ctx.lineCap = 'butt';
  }

  private paintDial(g: Geo, fr: ClusterFrame, m: ShiftMarker, gain: number) {
    const ctx = this.ctx, st = this.style, s = g.s, R = g.R;
    const t = g.track as ReturnType<typeof arcTrack>;
    // the live window lights the face's rim: green to shift, red when late (a cue you see without looking at it)
    if (m.shape === 'bracket' || m.shape === 'late') {
      ctx.strokeStyle = this.markCol(m.shape, !!fr.launchArmed); ctx.globalAlpha = 0.85; ctx.lineWidth = Math.max(2 * s, R * 0.045);
      ctx.beginPath(); ctx.arc(g.cx, g.cy, R - ctx.lineWidth / 2, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1;
    }
    // speed sweep (outer ring): the eased reading, the speed gained in the last GAIN_S brighter on its leading edge
    if (g.speedRing) {
      const sf = (v: number) => Math.min(1, Math.max(0, v / this.range)) * MAX_F;
      ctx.lineWidth = R * 0.035;
      ctx.strokeStyle = st.light ? '#2a7fd0' : SPEED_COL;
      if (this.sweep > 0.5) { ctx.beginPath(); ctx.arc(g.cx, g.cy, g.speedRing, t.ang(0), t.ang(sf(this.sweep))); ctx.stroke(); }
      if (gain >= 1) { ctx.strokeStyle = st.light ? '#0b3f7a' : '#ffffff'; ctx.beginPath(); ctx.arc(g.cx, g.cy, g.speedRing, t.ang(sf(Math.max(0, this.sweep - gain))), t.ang(sf(this.sweep))); ctx.stroke(); }
    }
    // LED tach: lit up to the needle (a soft glow under the lit run unless effects are lighter)
    if (st.tach === 'led') {
      const n = ledCount(st);
      const lit = Math.min(n, Math.ceil((this.needle / MAX_F) * n - 0.15));
      if (!this.light && lit > 0) { ctx.strokeStyle = st.glow; ctx.globalAlpha = 0.22; t.stroke(ctx, 0, Math.min(MAX_F, (lit / n) * MAX_F), 0, t.tw * 1.9); ctx.globalAlpha = 1; }
      for (let i = 0; i < lit; i++) {
        const f0 = (i / n) * MAX_F, f1 = ((i + 0.7) / n) * MAX_F;
        ctx.strokeStyle = f0 >= 1 ? '#ff5a4a' : ledColour(st, i / n);
        t.seg(ctx, f0, f1);
      }
    }
    this.paintWindow(g, m, !!fr.launchArmed);
    // pods
    for (const p of g.pods) this.paintPod(g, p, fr);
    // needle (analogue designs) or a bright cursor (LED designs)
    if (st.tach === 'needle') this.paintNeedle(g);
    else {
      const [x0, y0] = t.pt(this.needle, -t.tw / 2 - 2 * s), [x1, y1] = t.pt(this.needle, t.tw / 2 + 2 * s);
      ctx.strokeStyle = this.needle >= 1 ? '#ff6a5a' : '#ffffff'; ctx.lineWidth = 2.2 * s; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); ctx.lineCap = 'butt';
    }
    if (st.extra === 'toggles') this.paintToggles(g, fr);
  }

  /** The analogue needle: tapered, with a counterweight tail, a glow and a hub cap (a jewel on the Sovereign, a razor on
   *  the Stiletto). It pivots on the dial's centre; the readouts it can pass over are drawn above it. */
  private paintNeedle(g: Geo) {
    const ctx = this.ctx, st = this.style, s = g.s, R = g.R;
    const a = (g.track as ReturnType<typeof arcTrack>).ang(this.needle);
    const c = Math.cos(a), sn = Math.sin(a), px = -sn, py = c;
    const tip = g.needleTip, tail = R * (st.design === 'stiletto' ? 0.3 : 0.2);
    const over = this.needle >= 1;
    const col = over && st.design !== 'stiletto' ? '#ff3b2f' : st.needle;
    const wBase = st.design === 'stiletto' ? R * 0.016 : st.design === 'muscle' || st.design === 'ironhorse' ? R * 0.055 : R * 0.045;
    const wTip = st.design === 'stiletto' ? R * 0.008 : R * 0.012;
    const x = g.cx, y = g.cy;
    if (!this.light) {
      ctx.strokeStyle = st.glow; ctx.globalAlpha = 0.28; ctx.lineWidth = wBase * 2.6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x + c * R * 0.25, y + sn * R * 0.25); ctx.lineTo(x + c * tip, y + sn * tip); ctx.stroke(); ctx.globalAlpha = 1;
    }
    // shadow cast on the face
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    const shape = st.design === 'nocturne' ? 'sovereign' : st.design; // 1.23: the Nocturne's gold dauphine hand
    needlePath(ctx, x + 1.2 * s, y + 2 * s, c, sn, px, py, tip, tail, wBase, wTip, shape); ctx.fill();
    ctx.fillStyle = col;
    needlePath(ctx, x, y, c, sn, px, py, tip, tail, wBase, wTip, shape); ctx.fill();
    if (st.design === 'sovereign' || st.design === 'nocturne') {
      // dauphine facet: the lit half of the blade
      ctx.fillStyle = 'rgba(255,248,220,0.55)';
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + c * tip, y + sn * tip); ctx.lineTo(x + c * tip * 0.55 + px * wBase * 1.1, y + sn * tip * 0.55 + py * wBase * 1.1); ctx.closePath(); ctx.fill();
    }
    if (st.design === 'stiletto') { ctx.strokeStyle = '#ffffff'; ctx.lineWidth = Math.max(0.6, s * 0.7); ctx.beginPath(); ctx.moveTo(x + c * tip * 0.72, y + sn * tip * 0.72); ctx.lineTo(x + c * tip, y + sn * tip); ctx.stroke(); }
    // hub cap
    const hr = R * (st.design === 'stiletto' ? 0.05 : 0.075);
    const hg = ctx.createRadialGradient(x - hr * 0.3, y - hr * 0.4, hr * 0.1, x, y, hr);
    if (st.design === 'sovereign' || st.design === 'nocturne') { hg.addColorStop(0, '#fff3c8'); hg.addColorStop(0.6, '#c9a24a'); hg.addColorStop(1, '#5e3f0e'); }
    else if (st.design === 'tapeback') { hg.addColorStop(0, '#5a5248'); hg.addColorStop(1, '#16130f'); }
    else { hg.addColorStop(0, '#ffffff'); hg.addColorStop(0.55, '#9aa1ab'); hg.addColorStop(1, '#2b3037'); }
    ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(x, y, hr, 0, Math.PI * 2); ctx.fill();
    if (st.design === 'sovereign') {
      // the jewel: a ruby set in the hub, a second one on the counterweight
      for (const [jx, jy, jr] of [[x, y, hr * 0.5], [x - c * tail * 0.78, y - sn * tail * 0.78, hr * 0.38]] as [number, number, number][]) {
        const jg = ctx.createRadialGradient(jx - jr * 0.35, jy - jr * 0.35, jr * 0.05, jx, jy, jr);
        jg.addColorStop(0, '#ffd6dc'); jg.addColorStop(0.35, '#e0213f'); jg.addColorStop(1, '#5a0414');
        ctx.fillStyle = jg; ctx.beginPath(); ctx.arc(jx, jy, jr, 0, Math.PI * 2); ctx.fill();
      }
    } else if (st.design === 'nocturne') {
      // a black onyx cap in the gold hub
      ctx.fillStyle = '#0a0a0e'; ctx.beginPath(); ctx.arc(x, y, hr * 0.46, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,240,200,0.5)'; ctx.lineWidth = Math.max(0.5, 0.6 * s); ctx.beginPath(); ctx.arc(x, y, hr * 0.46, Math.PI * 1.1, Math.PI * 1.6); ctx.stroke();
    } else { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, hr * 0.32, 0, Math.PI * 2); ctx.fill(); }
  }

  private paintPod(g: Geo, p: Geo['pods'][number], fr: ClusterFrame) {
    const ctx = this.ctx, st = this.style, s = g.s;
    let a: number, col = st.needle;
    if (st.extra === 'speedo') a = Math.PI * (5 / 6) + Math.PI * (4 / 3) * Math.min(1, this.sweep / this.range);
    else if (st.extra === 'chrono') {
      // the chronograph hand counts a boost's burn round the dial; it rests at twelve
      const run = fr.nitro.boosting ? 1 - (fr.nitro.burn ?? 1) : 0;
      a = -Math.PI / 2 + run * Math.PI * 2; col = fr.nitro.perfect ? GOLD : '#fff3d6';
      if (fr.nitro.boosting) { ctx.fillStyle = fr.nitro.perfect ? 'rgba(255,215,94,0.35)' : 'rgba(143,211,255,0.3)'; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.arc(p.x, p.y, p.r * 0.8, -Math.PI / 2, a); ctx.closePath(); ctx.fill(); }
    } else {
      const v = p.side < 0 || st.extra === 'boost' ? this.boost : this.boost2;
      a = Math.PI * (5 / 6) + Math.PI * (4 / 3) * v;
      if (v > 0.82) col = '#ff6a5a';
    }
    ctx.strokeStyle = col; ctx.lineWidth = Math.max(1.2 * s, p.r * 0.09); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(p.x - Math.cos(a) * p.r * 0.18, p.y - Math.sin(a) * p.r * 0.18); ctx.lineTo(p.x + Math.cos(a) * p.r * 0.82, p.y + Math.sin(a) * p.r * 0.82); ctx.stroke();
    ctx.lineCap = 'butt';
    ctx.fillStyle = st.bezel === 'gold' || st.design === 'nocturne' ? '#c9a24a' : '#c9ced6'; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 0.14, 0, Math.PI * 2); ctx.fill();
  }

  private paintToggles(g: Geo, fr: ClusterFrame) {
    // the Ardent's NOS toggles: one per charge, flipped up while armed, down once used; the burning one glows
    const ctx = this.ctx, s = g.s;
    const p = g.pips;
    const w = p.r * 1.9, gap = p.r * 0.7;
    const charges = Math.min(3, Math.max(0, fr.nitro.charges));
    for (let i = 0; i < 3; i++) {
      const x = p.x + p.dir * i * (w + gap) * 0.9 - (p.dir < 0 ? w : 0) + w / 2;
      const y = p.y - p.r * 1.5;
      const up = i < charges;
      ctx.fillStyle = '#1d1a14'; roundRect(ctx, x - w / 2, y - p.r * 1.2, w, p.r * 2.6, p.r * 0.5); ctx.fill();
      const burning = fr.nitro.boosting && i === charges;
      ctx.strokeStyle = burning ? (fr.nitro.perfect ? GOLD : '#ff8a2a') : up ? '#f4f6f8' : '#8a8f98';
      ctx.lineWidth = Math.max(1.3 * s, p.r * 0.55); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x, y + p.r * 0.1); ctx.lineTo(x, y + (up ? -p.r * 0.95 : p.r * 1.05)); ctx.stroke();
      ctx.lineCap = 'butt';
    }
  }

  private paintDisplay(g: Geo, fr: ClusterFrame, m: ShiftMarker) {
    const ctx = this.ctx, st = this.style, s = g.s, t = g.track;
    // the live window lights the screen's edge
    if (m.shape === 'bracket' || m.shape === 'late') {
      const hb = g.housing;
      ctx.strokeStyle = this.markCol(m.shape, !!fr.launchArmed);
      // (the Vortex's wide wheel hub keeps its buttons: only the screen's own edge lights)
      const e = st.design === 'vortex' ? g.bezelW - 1.6 * s : g.bezelW * 0.5;
      ctx.lineWidth = st.design === 'vortex' ? 3.2 * s : Math.max(2 * s, g.bezelW * 0.7);
      roundRect(ctx, hb.x + e, hb.y + e, hb.w - 2 * e, hb.h - 2 * e, Math.max(2 * s, Math.min(hb.h * 0.16, 14 * s) - g.bezelW * 0.3)); ctx.stroke();
    }
    this.paintWindow(g, m, !!fr.launchArmed);
    if (g.layout === 'bar') {
      const n = barCount(g);
      const lit = Math.min(n, Math.ceil((this.needle / MAX_F) * n - 0.1));
      if (!this.light && lit > 0) { ctx.fillStyle = st.glow; ctx.globalAlpha = 0.18; const [x0, y0] = t.pt(0, t.tw / 2 + 2 * s), [x1] = t.pt((lit / n) * MAX_F, 0); ctx.fillRect(x0, y0, x1 - x0, t.tw + 4 * s); ctx.globalAlpha = 1; }
      for (let i = 0; i < lit; i++) {
        const f0 = (i / n) * MAX_F, f1 = ((i + 0.72) / n) * MAX_F;
        ctx.fillStyle = f0 >= 1 ? '#ff4a3a' : st.design === 'spectre' ? spectreSeg(f0, i === lit - 1) : i === lit - 1 ? '#ffffff' : st.glow;
        t.seg(ctx, f0, f1);
      }
    } else {
      // the rpm bar fills to the engine speed, red past the redline (1.23: the Corsair lights it a cell at a time)
      const f = Math.min(MAX_F, this.needle);
      if (st.design === 'corsair') {
        const n = CORSAIR_CELLS;
        for (let i = 0; i < n && ((i + 0.5) / n) * MAX_F <= f; i++) { const f0 = (i / n) * MAX_F; ctx.fillStyle = f0 >= 1 ? '#ff4a3a' : st.glow; t.seg(ctx, f0, f0 + (0.78 / n) * MAX_F); }
      } else {
        ctx.strokeStyle = st.glow; t.stroke(ctx, 0, Math.min(1, f), 0, t.tw * 0.7);
        if (f > 1) { ctx.strokeStyle = '#ff4a3a'; t.stroke(ctx, 1, f, 0, t.tw * 0.7); }
      }
      const [x, y] = t.pt(f, 0);
      ctx.fillStyle = '#ffffff'; ctx.fillRect(x - 1.2 * s, y - t.tw * 0.8, 2.4 * s, t.tw * 1.6);
      // the F1 screen also reads the revs in figures
      if ((st.design === 'vireo' || st.design === 'vortex') && !g.narrow) {
        ctx.font = `700 ${Math.max(6 * s, g.tag.size)}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
        ctx.fillStyle = st.ink; ctx.globalAlpha = 0.8;
        ctx.fillText(`${Math.round((this.needle * this.redline) / 100) * 100}`, g.tag.x, g.tag.y + g.tag.size * 0.4);
        ctx.globalAlpha = 1;
      }
    }
  }

  /** The shift-light strip and its word: lamps build amber→orange while the window comes, go solid green with SHIFT
   *  (cyan LAUNCH) while a tap is clean, red with LATE after it (blinking on the limiter), grey BRAKING while held. */
  private paintStrip(g: Geo, fr: ClusterFrame, m: ShiftMarker, blink: number) {
    const ctx = this.ctx, st = this.style, s = g.s, b = g.strip;
    const n = g.layout === 'bar' ? 0 : st.lamps;
    const spots = n ? (g.layout === 'screen' ? lampSpots(g, n) : dialLamps(g, n)) : [];
    const lamps = shiftLamps(fr.cue, fr.f, this.band, spots.length, fr.launchArmed);
    if (m.label && !(m.shape === 'late' && blink)) {
      const flash = this.flashT > 0;
      const bg = m.shape === 'bracket' ? (fr.launchArmed ? LAUNCH : flash ? '#d9ffe6' : GREEN) : m.shape === 'late' ? LATE : 'rgba(120,135,150,0.85)';
      // screen strips light every lamp in the cue's colour behind the word
      if (g.layout === 'screen') for (const [x, y, r] of spots) { ctx.fillStyle = bg; lampPath(ctx, x, y, r, st.design); ctx.fill(); }
      const ph = g.layout === 'screen' ? b.h * 1.02 : b.h;
      const pw = g.layout === 'dial' ? b.w : Math.min(b.w, Math.max(b.w * 0.6, ph * 5));
      const px = b.x + (b.w - pw) / 2, py = b.y + (b.h - ph) / 2;
      ctx.fillStyle = 'rgba(0,0,0,0.55)'; roundRect(ctx, px - 1.5 * s, py - 1.5 * s, pw + 3 * s, ph + 3 * s, (ph + 3 * s) / 2); ctx.fill();
      ctx.fillStyle = bg; roundRect(ctx, px, py, pw, ph, ph / 2); ctx.fill();
      ctx.fillStyle = m.shape === 'held' ? '#f2f6fa' : m.shape === 'late' ? '#2a0502' : '#04210f';
      ctx.font = `800 ${Math.round(Math.min(ph * 0.8, pw / (m.label.length * 0.62)))}px ${FONT}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(m.label, px + pw / 2, py + ph * 0.54);
      return;
    }
    // the lamps
    for (let i = 0; i < spots.length; i++) {
      const [x, y, r] = spots[i];
      const on = i < lamps.lit && (lamps.tone !== 'late' || !blink);
      if (g.layout !== 'screen') { ctx.fillStyle = st.light && g.layout === 'dial' ? 'rgba(0,0,0,0.18)' : 'rgba(255,255,255,0.13)'; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
      if (!on) continue;
      const col = lamps.tone === 'build' ? buildColour(i, spots.length) : lamps.tone === 'green' ? GREEN : lamps.tone === 'launch' ? LAUNCH : LATE;
      if (!this.light) { ctx.fillStyle = col; ctx.globalAlpha = 0.3; lampPath(ctx, x, y, r * 1.7, st.design); ctx.fill(); ctx.globalAlpha = 1; }
      ctx.fillStyle = col; lampPath(ctx, x, y, r, st.design); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.beginPath(); ctx.arc(x - r * 0.3, y - r * 0.3, r * 0.32, 0, Math.PI * 2); ctx.fill();
    }
    // the countdown: the launch hold (or launch control armed) where the word will be
    if (fr.staging) {
      ctx.font = `800 ${Math.max(6 * s, b.h * 0.62)}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = fr.launchArmed ? LAUNCH : AMBER;
      ctx.fillText(fr.launchArmed ? 'LC ARMED' : 'RPM HOLD', b.x + b.w / 2, b.y + b.h / 2);
    }
  }

  private paintDigits(g: Geo, mphNow: number) {
    const ctx = this.ctx, st = this.style, d = g.digits;
    const size = Math.round(d.size);
    const weight = st.digits === 'thin' ? 600 : 800;
    const fk = `${size}|${weight}|${this.fontsOk}`;
    if (fk !== this.fontKey) { this.fontKey = fk; ctx.font = `${weight} ${size}px ${FONT}`; this.digitW = Math.max(...'0123456789'.split('').map((x) => ctx.measureText(x).width)) * (st.digits === 'drum' ? 1.12 : 1); }
    ctx.font = `${weight} ${size}px ${FONT}`;
    ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'center';
    const txt = String(Math.max(0, Math.min(999, mphNow))).padStart(3, ' ');
    const dw = this.digitW;
    const x0 = d.x - (3 * dw) / 2;
    const ink = st.light && g.layout === 'dial' ? st.ink : st.design === 'sovereign' ? '#fff3d6' : st.digits === 'lcd' ? st.ink : '#ffffff';
    if (st.digits === 'drum') {
      // odometer drums: a little cylinder per digit, the unused ones showing a dim zero
      for (let i = 0; i < 3; i++) {
        const cx = x0 + (i + 0.5) * dw, top = d.y - size * 0.8, hh = size * 0.92;
        const gr = ctx.createLinearGradient(0, top, 0, top + hh);
        gr.addColorStop(0, '#050403'); gr.addColorStop(0.5, '#2b261d'); gr.addColorStop(1, '#050403');
        ctx.fillStyle = gr; ctx.fillRect(cx - dw * 0.44, top, dw * 0.88, hh);
        const ch = txt[i] === ' ' ? '0' : txt[i];
        ctx.fillStyle = txt[i] === ' ' ? 'rgba(232,217,168,0.3)' : st.ink;
        ctx.fillText(ch, cx, d.y);
      }
      this.paintUnit(g); // 1.26: every design keeps its MPH label (the drum face used to skip it)
      return;
    }
    ctx.save();
    if (st.digits === 'lcd') { ctx.translate(d.x, d.y); ctx.transform(1, 0, -0.12, 1, 0, 0); ctx.translate(-d.x, -d.y); }
    if (st.digits === 'lcd') { ctx.fillStyle = 'rgba(255,255,255,0.07)'; for (let i = 0; i < 3; i++) ctx.fillText('8', x0 + (i + 0.5) * dw, d.y); }
    if (!this.light && !(st.light && g.layout === 'dial')) {
      ctx.strokeStyle = st.glow; ctx.globalAlpha = 0.3; ctx.lineWidth = Math.max(1, size * 0.07); ctx.lineJoin = 'round';
      for (let i = 0; i < 3; i++) if (txt[i] !== ' ') ctx.strokeText(txt[i], x0 + (i + 0.5) * dw, d.y);
      ctx.globalAlpha = 1;
    }
    ctx.fillStyle = ink;
    for (let i = 0; i < 3; i++) if (txt[i] !== ' ') ctx.fillText(txt[i], x0 + (i + 0.5) * dw, d.y);
    ctx.restore();
    this.paintUnit(g);
  }

  /** The speed readout's unit: always MPH, on every cluster design. */
  private paintUnit(g: Geo) {
    const ctx = this.ctx, st = this.style, u = g.unit;
    ctx.font = `700 ${u.size}px ${FONT}`; ctx.textAlign = u.align;
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = st.light && g.layout === 'dial' ? 'rgba(20,18,30,0.78)' : st.digits === 'drum' ? 'rgba(232,217,168,0.8)' : 'rgba(255,255,255,0.72)';
    ctx.fillText('MPH', u.x, u.y);
  }

  private paintGear(g: Geo, fr: ClusterFrame, m: ShiftMarker) {
    const ctx = this.ctx, st = this.style, s = g.s, b = g.gear;
    const live = m.shape === 'bracket';
    const r = Math.min(b.w * 0.2, 6 * s);
    ctx.fillStyle = st.light && g.layout === 'dial' ? 'rgba(20,18,30,0.85)' : 'rgba(0,0,0,0.6)';
    roundRect(ctx, b.x, b.y, b.w, b.h, r); ctx.fill();
    ctx.strokeStyle = live ? (fr.launchArmed ? LAUNCH : GREEN) : m.shape === 'late' ? LATE : st.accent;
    ctx.lineWidth = (live || m.shape === 'late' ? 2.4 : 1.3) * s;
    roundRect(ctx, b.x, b.y, b.w, b.h, r); ctx.stroke();
    ctx.fillStyle = live ? (fr.launchArmed ? LAUNCH : GREEN) : '#ffffff';
    ctx.font = `800 ${Math.round(b.h * 0.8)}px ${FONT}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(fr.staging ? 'N' : String(fr.gear + 1), b.x + b.w / 2, b.y + b.h * 0.55);
    // the next gear (or TOP), where there is room for it
    const small = Math.max(5 * s, b.h * 0.24);
    if (b.h >= 20 * s && !fr.staging) {
      ctx.font = `800 ${small}px ${FONT}`;
      ctx.fillStyle = live ? GREEN : 'rgba(255,255,255,0.6)';
      const label = fr.topGear ? 'TOP' : `›${fr.gear + 2}`;
      if (g.layout === 'screen' && !g.narrow) ctx.fillText(label, b.x + b.w / 2, b.y + b.h + small * 0.75);
      else { ctx.textAlign = 'right'; ctx.fillText(label, b.x + b.w - small * 0.2, b.y + small * 0.62); }
    } else if (!fr.staging && g.layout === 'dial' && !g.pods.some((p) => p.side === (g.pips.dir > 0 ? -1 : 1) && Math.abs(p.x - g.cx) < g.R * 0.75)) {
      ctx.font = `700 ${Math.max(5 * s, g.R * 0.12)}px ${FONT}`;
      ctx.fillStyle = st.light ? 'rgba(20,18,30,0.65)' : 'rgba(255,255,255,0.55)';
      ctx.textAlign = g.pips.dir > 0 ? 'right' : 'left';
      ctx.fillText(fr.topGear ? 'TOP' : `/${fr.gears}`, g.pips.dir > 0 ? b.x - 3 * s : b.x + b.w + 3 * s, b.y + b.h * 0.55);
    }
  }

  private paintNitro(g: Geo, fr: ClusterFrame) {
    const ctx = this.ctx, st = this.style, s = g.s, p = g.pips;
    if (st.extra !== 'toggles') {
      const shown = Math.min(3, Math.max(fr.nitro.charges, 0));
      for (let i = 0; i < 3; i++) {
        const x = p.row ? p.x + i * p.r * 2.6 : p.x, y = p.row ? p.y : p.y - i * p.r * 2.6;
        ctx.beginPath(); ctx.arc(x, y, p.r, 0, Math.PI * 2);
        if (i < shown) { ctx.fillStyle = NITRO; ctx.fill(); }
        else { ctx.strokeStyle = st.light && g.layout === 'dial' ? 'rgba(0,0,0,0.35)' : 'rgba(255,255,255,0.3)'; ctx.lineWidth = 1 * s; ctx.stroke(); }
      }
    }
    // the burn bar: what is left of the boost, gold for a Perfect one
    if (fr.nitro.boosting) {
      const b = g.burn, k = Math.max(0, Math.min(1, fr.nitro.burn ?? 1));
      ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.fillStyle = fr.nitro.perfect ? GOLD : NITRO; ctx.fillRect(b.x, b.y, b.w * k, b.h);
      if (g.R > 40 * s || g.layout !== 'dial') {
        ctx.font = `800 ${Math.max(5 * s, Math.min(g.R * 0.13, b.h * 3.2))}px ${FONT}`; ctx.textBaseline = 'alphabetic';
        ctx.textAlign = 'center'; ctx.fillStyle = fr.nitro.perfect ? GOLD : NITRO;
        if (g.layout === 'dial') { ctx.textAlign = p.dir > 0 ? 'left' : 'right'; ctx.fillText(fr.nitro.perfect ? 'BOOST★' : 'BOOST', p.x + p.dir * p.r * 1.8, g.gear.y + g.gear.h * 0.66); }
        else if (g.layout === 'bar') ctx.fillText(fr.nitro.perfect ? 'BOOST★' : 'BOOST', b.x + b.w / 2, b.y - b.h * 0.6);
      }
    }
  }

  private paintExtraBar(g: Geo) {
    const ctx = this.ctx, st = this.style, s = g.s, b = g.extraBar!;
    ctx.fillStyle = 'rgba(255,255,255,0.1)'; roundRect(ctx, b.x, b.y, b.w, b.h, b.h / 2); ctx.fill();
    if (st.extra === 'power') {
      // centre-zero: power to the right in the car's cyan, regen to the left in violet
      const c = b.x + b.w / 2, v = Math.max(-1, Math.min(1, this.power));
      ctx.fillStyle = v >= 0 ? st.glow : '#9b8cff';
      if (v >= 0) ctx.fillRect(c, b.y, (b.w / 2) * v, b.h); else ctx.fillRect(c + (b.w / 2) * v, b.y, (b.w / 2) * -v, b.h);
      ctx.fillStyle = '#ffffff'; ctx.fillRect(c - 0.6 * s, b.y - 1.5 * s, 1.2 * s, b.h + 3 * s);
      if (g.R > 44 * s) {
        ctx.font = `700 ${Math.max(5 * s, g.R * 0.075)}px ${FONT}`; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = 'rgba(216,251,255,0.6)';
        ctx.textAlign = 'left'; ctx.fillText('REGEN', b.x, b.y - 2 * s);
        ctx.textAlign = 'right'; ctx.fillText('POWER', b.x + b.w, b.y - 2 * s);
      }
    } else if (st.extra === 'hybrid') {
      // the ERS battery: charge in teal, a word for what it is doing
      const lab = Math.max(5 * s, b.h * 0.95);
      ctx.font = `800 ${lab}px ${FONT}`; ctx.textBaseline = 'middle';
      ctx.textAlign = 'left'; ctx.fillStyle = st.ink; ctx.fillText('ERS', b.x + 2 * s, b.y + b.h / 2);
      const x0 = b.x + lab * 2.1, w = b.w - lab * 2.1;
      const segs = 10;
      for (let i = 0; i < segs; i++) {
        const on = (i + 0.5) / segs <= this.ers;
        ctx.fillStyle = on ? (this.ers < 0.2 ? '#ffaa3a' : st.glow) : 'rgba(255,255,255,0.1)';
        ctx.fillRect(x0 + (w / segs) * i + 0.6 * s, b.y + 1 * s, w / segs - 1.2 * s, b.h - 2 * s);
      }
    }
  }

  /** A small lettered lamp in the tag spot (the Spectre's TURBO lamp). */
  private paintTagLamp(g: Geo, label: string, on: boolean, lit: string, ink: string) {
    const ctx = this.ctx, s = g.s;
    // bottom-left of the display, level with the unit (clear of the SHIFT pill and the digits)
    const t = { x: g.housing.x + g.bezelW + 3 * s, y: g.unit.y, size: g.unit.size * 0.9 };
    ctx.font = `800 ${t.size}px ${FONT}`; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    const w = ctx.measureText(label).width;
    if (on && !this.light) { ctx.fillStyle = lit; ctx.globalAlpha = 0.3; roundRect(ctx, t.x - 4 * s, t.y - t.size * 1.15, w + 8 * s, t.size * 1.6, 3 * s); ctx.fill(); ctx.globalAlpha = 1; }
    ctx.fillStyle = on ? lit : 'rgba(255,255,255,0.12)';
    roundRect(ctx, t.x - 2 * s, t.y - t.size * 0.95, w + 4 * s, t.size * 1.2, 2 * s); ctx.fill();
    ctx.fillStyle = on ? ink : 'rgba(255,255,255,0.35)';
    ctx.fillText(label, t.x, t.y - t.size * 0.08);
  }

  private paintHicam(g: Geo) {
    // the Kestrel's cam-switch lamp: lit above ~7,000 rpm-equivalent (72% of the redline)
    const ctx = this.ctx, s = g.s, t = g.tag;
    const on = this.needle >= 0.72;
    ctx.font = `800 ${t.size}px ${FONT}`; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    const w = ctx.measureText('HI-CAM').width;
    ctx.fillStyle = on ? '#ffe58a' : 'rgba(255,255,255,0.12)';
    roundRect(ctx, t.x - 2 * s, t.y - t.size * 0.95, w + 4 * s, t.size * 1.2, 2 * s); ctx.fill();
    ctx.fillStyle = on ? '#2a2000' : 'rgba(255,255,255,0.35)';
    ctx.fillText('HI-CAM', t.x, t.y - t.size * 0.08);
  }
}

/** 1.23: a shift lamp's shape: round, or a hexagon on the Corsair's aircraft display. */
function lampPath(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, design: string) {
  ctx.beginPath();
  if (design === 'corsair') { hexPath(ctx, x, y, r * 1.08); return; }
  ctx.arc(x, y, r, 0, Math.PI * 2);
}

/** The Spectre's LCD bar graph: green, then amber, then red toward the redline (the leading segment brighter). */
function spectreSeg(f: number, lead: boolean): string {
  if (f < 0.62) return lead ? '#c8ffd6' : '#3dff7a';
  if (f < 0.86) return lead ? '#fff0b0' : '#ffd23f';
  return lead ? '#ffd0c8' : '#ff5a3a';
}

/** Lamp spots inside a dial's strip box. */
function dialLamps(g: Geo, n: number): [number, number, number][] {
  const b = g.strip;
  const pitch = b.w / n;
  const r = Math.min(b.h * 0.42, pitch * 0.38);
  const out: [number, number, number][] = [];
  for (let i = 0; i < n; i++) out.push([b.x + pitch * (i + 0.5), b.y + b.h / 2, r]);
  return out;
}

/** The LED colour along the arc for each LED design. */
function ledColour(st: ClusterStyle, k: number): string {
  if (st.design === 'lumen') return k < 0.35 ? '#7b4dff' : k < 0.7 ? '#b98cff' : '#efe4ff';
  if (st.design === 'tempest') return k < 0.5 ? '#2fb8ff' : k < 0.8 ? '#5ef2ff' : '#d8fbff';
  return st.glow;
}

function needlePath(ctx: CanvasRenderingContext2D, x: number, y: number, c: number, sn: number, px: number, py: number, tip: number, tail: number, wBase: number, wTip: number, design: string) {
  ctx.beginPath();
  if (design === 'sovereign') {
    // dauphine: a long diamond, widest a third of the way out, and a round counterweight
    const mid = tip * 0.3;
    ctx.moveTo(x + c * tip, y + sn * tip);
    ctx.lineTo(x + c * mid + px * wBase * 1.25, y + sn * mid + py * wBase * 1.25);
    ctx.lineTo(x - c * tail * 0.55, y - sn * tail * 0.55);
    ctx.lineTo(x + c * mid - px * wBase * 1.25, y + sn * mid - py * wBase * 1.25);
    ctx.closePath();
    ctx.moveTo(x - c * tail * 0.78 + wBase * 1.5, y - sn * tail * 0.78);
    ctx.arc(x - c * tail * 0.78, y - sn * tail * 0.78, wBase * 1.5, 0, Math.PI * 2);
    return;
  }
  ctx.moveTo(x + c * tip + px * wTip / 2, y + sn * tip + py * wTip / 2);
  ctx.lineTo(x + px * wBase / 2, y + py * wBase / 2);
  ctx.lineTo(x - c * tail + px * wBase * 0.9, y - sn * tail + py * wBase * 0.9);
  ctx.lineTo(x - c * tail - px * wBase * 0.9, y - sn * tail - py * wBase * 0.9);
  ctx.lineTo(x - px * wBase / 2, y - py * wBase / 2);
  ctx.lineTo(x + c * tip - px * wTip / 2, y + sn * tip - py * wTip / 2);
  ctx.closePath();
}
