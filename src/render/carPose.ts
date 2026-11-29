import type { RaceSim, Racer } from '../core/race';

/**
 * 1.17 Car Mastery: the race car's body pose — the moments felt through the thumbs.
 *   Launch: the rear squats and the nose lifts under the first pull, the rear tyres take the load.
 *   Upshift: the torque cut pitches the nose down for a beat, then the body rebounds and settles into the next gear.
 *   Nitro: the nose lifts, the rear squats, the body stretches a little and leans back, then settles.
 * Everything is read from the sim (acceleration, gear, nitro left), never from input, so the HUD and the shift cue
 * stay exactly where they are; only the car's body moves, through damped springs integrated in fixed sub-steps
 * (the same pose at 30, 60 or 120 fps). Reduced motion: the race passes no pose at all.
 */
export interface CarPose {
  /** Body pitch, radians: + nose up / rear down. Pivot: mid-wheelbase at axle height. */
  pitch: number;
  /** Body lift, metres (+ up). */
  lift: number;
  /** Length stretch (0.02 = 2% longer, with a little less height). */
  stretch: number;
  /** 0..1 load on the rear tyres (they flatten slightly). */
  load: number;
}

interface Spring { x: number; v: number }
interface RigState { pitch: Spring; stretch: Spring; gear: number; nitro: boolean; moving: boolean }

const W_PITCH = 15; // rad/s: ~2.4 Hz body bounce
const Z_PITCH = 0.42; // under-damped: one visible rebound, then still
const W_STRETCH = 13;
const Z_STRETCH = 0.6;
const SUB = 1 / 240;
const MAX_PITCH = 0.07;
/** Below this pitch (rad, ~0.17°: under a pixel at race size) the body counts as level. */
const REST = 0.003;

/** Pitch the body wants for this acceleration (m/s²): squat under power, dive under braking. */
export const pitchFor = (acc: number) => Math.max(-0.026, Math.min(0.022, acc * 0.0019));
/** Extra squat held through the first metres of a launch (fades out by 10 m). */
export const launchSquat = (x: number) => 0.034 * Math.max(0, 1 - x / 12);

/** Impulses (rad/s or 1/s) at the moments themselves. */
export const POSE_KICK = { launch: 0.75, upshift: -0.95, downshift: -0.3, nitroPitch: 0.95, nitroStretch: 0.6 } as const;

function step(s: Spring, target: number, w: number, z: number, dt: number) {
  s.v += (-w * w * (s.x - target) - 2 * z * w * s.v) * dt;
  s.x += s.v * dt;
}

export class PoseRig {
  private st = new Map<string, RigState>();
  private acc = 0;

  /** Advance every racer's pose by dt seconds of real time (0 while paused). */
  update(dt: number, sim: RaceSim, nitroLevel: (r: Racer) => number) {
    for (const r of sim.racers) {
      let s = this.st.get(r.id);
      if (!s) { s = { pitch: { x: 0, v: 0 }, stretch: { x: 0, v: 0 }, gear: r.gear, nitro: false, moving: false }; this.st.set(r.id, s); }
      if (!s.moving && r.v > 0.05 && r.finishTime === null) { s.moving = true; s.pitch.v += POSE_KICK.launch; }
      if (r.gear > s.gear) s.pitch.v += POSE_KICK.upshift;
      else if (r.gear < s.gear) s.pitch.v += POSE_KICK.downshift;
      s.gear = r.gear;
      const boosting = r.nitroLeft > 0 && r.finishTime === null;
      if (boosting && !s.nitro) { s.pitch.v += POSE_KICK.nitroPitch; s.stretch.v += POSE_KICK.nitroStretch; }
      s.nitro = boosting;
    }
    this.acc += Math.min(dt, 0.1);
    while (this.acc >= SUB) {
      this.acc -= SUB;
      for (const r of sim.racers) {
        const s = this.st.get(r.id)!;
        const n = nitroLevel(r);
        // held squat only through the launch and a boost (and a dive under hard braking); cruising the body sits level,
        // so the race draws the plain sprite (a pitched bitmap costs more to draw) outside the moments themselves
        const acc = r.acc ?? 0;
        step(s.pitch, (acc < -3 ? pitchFor(acc) : 0) + (s.moving && r.finishTime === null ? launchSquat(r.x) : 0) + n * 0.02, W_PITCH, Z_PITCH, SUB);
        step(s.stretch, n * 0.018, W_STRETCH, Z_STRETCH, SUB);
      }
    }
  }

  /** This racer's pose now (null before the rig has seen it). */
  of(r: Racer): CarPose | undefined {
    const s = this.st.get(r.id);
    if (!s) return undefined;
    let pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, s.pitch.x));
    let stretch = Math.max(-0.02, Math.min(0.05, s.stretch.x));
    if (Math.abs(pitch) < REST) pitch = 0; // settled: the race draws the plain (fast) sprite
    if (Math.abs(stretch) < 0.002) stretch = 0;
    return { pitch, lift: -Math.abs(pitch) * 0.35, stretch, load: Math.max(0, Math.min(1, pitch / 0.045)) };
  }

  reset() { this.st.clear(); this.acc = 0; }
}
