// The live race camera (1.14 Smooth Racing): framing (the pack, a pass, the launch and the line, room ahead of a
// boost zone, the nitro surge) is worked out as a *target* each frame, and the camera follows that target with
// critically damped springs, frame-rate independent. Nothing the car does in one frame — braking for a bend, a
// downshift, a shift's torque cut, the nearest rival changing — can snap the view: the player's car moves on screen
// only as fast as the spring allows, and never overshoots or rocks back and forth. Pure (no DOM): tested headless in
// tests/race-camera.test.ts.
//
// Before 1.14 the camera was recomputed from scratch every frame: its look-ahead read the car's instantaneous speed
// (braking pulled the view back, then it surged forward again on the exit), the pack framing switched between the
// whole field and the nearest rival in one frame, the easing was per frame (half as fast at 30 fps) and the canvas drew
// the sim's last fixed step (two steps in one frame, none in the next: the world juddered on a slow phone).

export interface CamRacer { id: string; x: number; v: number; isPlayer: boolean }

export interface CamInput {
  /** Canvas size (device pixels). */
  W: number; H: number;
  /** Real seconds since the last frame. */
  dt: number;
  racers: CamRacer[];
  /** The player's car length (m), its depth scale in its lane, and the room (m) its nitro flame wants behind it. */
  playerLen: number; playerDepth: number; room: number;
  /** Track length (m). */
  length: number;
  countdown: number; simT: number;
  /** The player has crossed the line; the result hold is still showing. */
  finished: boolean; holding: boolean;
  /** Drama close-ups allowed (not reduced motion, full effects). */
  drama: boolean; reduced: boolean;
  /** The rival in a pass close-up (null when none). */
  foe: CamRacer | null;
  /** Seconds until the next boost zone (Infinity when none): the camera shows more road ahead. */
  zoneEta: number;
  /** Nitro camera surge envelope 0..1 (render/nitroFx.ts, already eased). */
  surge: number;
  /** The car's gauge top speed (m/s): normalises the speed look-ahead. */
  vGauge: number;
}

export interface CamView { camX: number; ppm: number; dramaMul: number; /** The player's nose as a share of the width. */ u: number }

/** Critically damped spring toward `target` (Game Programming Gems 4, "SmoothDamp"): stable at any frame time, no
 *  overshoot for a step in the target, and `maxSpeed` caps how fast it may move (units per second). */
export function smoothDamp(cur: number, target: number, vel: { v: number }, smoothTime: number, dt: number, maxSpeed = Infinity): number {
  if (dt <= 0) return cur;
  const omega = 2 / Math.max(1e-4, smoothTime);
  const x = omega * dt;
  const exp = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const maxChange = maxSpeed * smoothTime;
  const change = Math.max(-maxChange, Math.min(maxChange, cur - target));
  const tgt = cur - change;
  const temp = (vel.v + omega * change) * dt;
  vel.v = (vel.v - omega * temp) * exp;
  let out = tgt + (change + temp) * exp;
  // never past the target (no overshoot)
  if ((target - cur > 0) === (out > target)) { out = target; vel.v = 0; }
  return out;
}

/** Camera tuning. */
export const CAM = {
  /** The player's on-screen position follows its framing target with this smooth time (s)... */
  posSmooth: 0.42,
  /** ...and never faster than this share of the width per second. */
  posMaxSpeed: 0.5,
  /** Zoom smooth time (s). The target only moves on a clear (10%) change: sprites are cached per size step. */
  zoomSmooth: 0.8,
  /** ...and changes by at most this share of the base zoom per second. */
  zoomMaxSpeed: 0.3,
  /** The speed look-ahead reads the car's speed through a low-pass of this time constant (s): a braking zone (about a
   *  second) barely moves it, so the view does not pull back into a bend and surge out of it. */
  paceTau: 2.4,
  /** Look-ahead before a boost zone eases in and out over this time constant (s). */
  lookTau: 0.8,
  /** The nitro surge's own smoothing (s). */
  surgeSmooth: 0.12,
  /** The finish-line hold eases in over this long (s). */
  lockS: 0.18,
  /** The pack framing (how spread the field is, and where its middle sits relative to the player) is read through a
   *  low-pass: rivals braking a little earlier or later than you for each bend no longer pump the zoom in and out or
   *  slide your car across the screen. A spreading field is followed faster (s) than a closing one, so a rival
   *  never drops off the edge for long. */
  packOutTau: 0.7, packInTau: 1.6, midTau: 1.1,
};

export class RaceCamera {
  private zoom = 0;
  private zoomTarget = 0;
  private zoomVel = { v: 0 };
  private u = NaN;
  private uVel = { v: 0 };
  private lookT = 0;
  private vPace = NaN;
  private finishLock = 0;
  private spanS = NaN;
  private relS = NaN;
  private ppm0 = 0;
  private surge = 0;
  private surgeVel = { v: 0 };

  /** Forget everything (a resize mid-countdown, a restart): the next frame frames the target exactly. */
  reset() { this.zoom = 0; this.zoomTarget = 0; this.zoomVel.v = 0; this.u = NaN; this.uVel.v = 0; this.lookT = 0; this.vPace = NaN; this.finishLock = 0; this.spanS = NaN; this.relS = NaN; this.ppm0 = 0; this.surge = 0; this.surgeVel.v = 0; }

  update(i: CamInput): CamView {
    const { W, H, dt } = i;
    const player = i.racers.find((r) => r.isPlayer)!;
    const ppm0 = Math.min(W * 0.42, H * 0.27) / 4.3; // closer camera: the cars read at phone size (art review)
    // a canvas resize (the resolution steps down on a slow phone) rescales the zoom with it: no zoom move
    if (this.ppm0 && ppm0 !== this.ppm0) { const k = ppm0 / this.ppm0; this.zoom *= k; this.zoomTarget *= k; this.zoomVel.v *= k; }
    this.ppm0 = ppm0;
    const rivals = i.racers.filter((r) => !r.isPlayer);
    const nearest = rivals.reduce((b, r) => (Math.abs(r.x - player.x) < Math.abs(b.x - player.x) ? r : b), rivals[0] ?? player);
    const xs = i.racers.map((r) => r.x);
    const packSpan = Math.max(...xs) - Math.min(...xs);
    const ease = (tau: number) => 1 - Math.exp(-Math.max(0, dt) / tau);
    const spanRaw = packSpan * ppm0 * 0.45 < W * 0.8 ? packSpan : Math.abs(nearest.x - player.x);
    this.spanS = Number.isNaN(this.spanS) ? spanRaw : this.spanS + (spanRaw - this.spanS) * ease(spanRaw > this.spanS ? CAM.packOutTau : CAM.packInTau);
    const span = this.spanS;
    // drama: the camera closes in on the launch, on a pass involving the player, and on the run to the line
    const launchDrama = i.drama && (i.countdown > 0 || i.simT < 0.9);
    const passDrama = i.drama && !launchDrama && !!i.foe && Math.abs(i.foe.x - player.x) < 14;
    const finishDrama = i.drama && !launchDrama && (i.finished ? i.holding : i.length - player.x < 45);
    const dramaMul = launchDrama ? 1.22 : passDrama || finishDrama ? 1.12 : 1;
    const target = Math.max(ppm0 * 0.5, Math.min(ppm0, (W * 0.78) / (span + 9))) * dramaMul;
    if (!this.zoomTarget || Math.abs(target / this.zoomTarget - 1) > 0.1) this.zoomTarget = target;
    if (!this.zoom) { this.zoom = this.zoomTarget; this.zoomVel.v = 0; }
    else this.zoom = smoothDamp(this.zoom, this.zoomTarget, this.zoomVel, CAM.zoomSmooth, dt, CAM.zoomMaxSpeed * ppm0);
    const ppm = this.zoom;
    // framing target, as the player's nose position (share of the width)
    const focus = launchDrama ? [player.x] : passDrama && i.foe ? [player.x, i.foe.x] : packSpan * ppm < W * 0.8 ? xs : [player.x, nearest.x];
    const relRaw = (Math.max(...focus) + Math.min(...focus)) / 2 - player.x;
    this.relS = Number.isNaN(this.relS) || launchDrama ? relRaw : this.relS + (relRaw - this.relS) * ease(CAM.midTau);
    const mid = player.x + this.relS;
    this.lookT += ((i.zoneEta < 3 && player.v > 1 ? 0.08 : 0) - this.lookT) * ease(CAM.lookTau);
    this.vPace = Number.isNaN(this.vPace) ? player.v : this.vPace + (player.v - this.vPace) * ease(CAM.paceTau);
    // camera pull at speed: the faster the car, the more road it shows ahead (a felt sense of speed, no re-zoom)
    const pace = Math.min(1, Math.max(0, this.vPace) / Math.max(1, i.vGauge * 0.8));
    const lookAhead = this.lookT + (i.reduced ? 0 : 0.08 * pace * pace);
    let uT = ((player.x - mid) * ppm) / W + (0.48 - lookAhead);
    uT = Math.max(uT, 0.18);
    uT = Math.min(uT, 0.62 - lookAhead);
    // keep the whole car on screen (player.x is its nose), and room for a nitro flame behind it; this wins over the
    // look-ahead. The flame's room is framed through the spring (it eases in as the boost lights); only the car itself
    // is a hard limit
    const uMin = (i.playerLen * i.playerDepth * ppm) / W + 0.02;
    uT = Math.max(uT, ((i.playerLen + i.room) * i.playerDepth * ppm) / W + 0.04);
    if (Number.isNaN(this.u)) { this.u = uT; this.uVel.v = 0; }
    else this.u = smoothDamp(this.u, uT, this.uVel, CAM.posSmooth, dt, CAM.posMaxSpeed);
    // the nitro surge: the camera lags so the car surges forward on screen (the envelope's first-order ease is smoothed
    // once more here, so the surge starts without a jolt)
    this.surge = smoothDamp(this.surge, i.surge, this.surgeVel, CAM.surgeSmooth, dt);
    const u = Math.max(uMin, this.u + 0.05 * this.surge);
    let camX = player.x - (u * W) / ppm;
    // finish-line camera: once the line is on screen the camera eases to a stop with the gantry at 62% of the width
    // and the car blasts through it
    const lockX = i.length - (W * 0.62) / ppm;
    if (player.x > i.length - (W * 0.55) / ppm || i.finished) this.finishLock = Math.min(1, this.finishLock + dt / CAM.lockS);
    if (this.finishLock > 0) camX += (Math.min(camX, lockX) - camX) * this.finishLock;
    return { camX, ppm, dramaMul, u: ((player.x - camX) * ppm) / W };
  }
}
