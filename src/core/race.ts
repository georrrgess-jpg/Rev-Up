import { type Overbuilt, overbuiltEffects } from './overbuilt'; // Parts Progression
import { RACE, RIVALS, STAT_SCALE, Segment, TIER_STAT, Track, TRACKS, carById, eventById, trackLength, CarId } from '../data/tables';
import { Drivetrain, GEARBOX_SETUPS, GearboxId, GearboxSetup, drivetrainFor } from '../data/drivetrain';
import { LAUNCH_CONTROL } from '../data/circuit';
import { makeRng } from './rng';
import type { LeanOutcome } from './state';
import { mph } from './units';

/** `over`: Parts Progression Overbuilt steps (core/overbuilt.ts) — the player's parts above the car's cap; rivals never. */
/** `sig`: 1.21 the fitted signature parts' race hooks (core/signature.ts), multiplied with Overbuilt's; rivals never. */
export interface RacerStats { top: number; accel: number; grip: number; over?: Overbuilt; sig?: import('./signature').SigRace }

/**
 * Who shifts, and how well.
 * - `manual`: the player's SHIFT input (live races). Without a tap the box shifts itself on the limiter (`missed`).
 * - `clean`: always in the green band. `ordinary`: a beat late, on the limiter (Quick Race, bots, the default).
 * - `early`: short-shifts below the band. `missed`: never taps; every shift is the automatic fallback.
 * - `replay` (1.26 Run It Back): repeats a recorded run's shifts (setup.replay), optionally with one of them clean.
 */
export type ShiftPolicy = 'manual' | 'clean' | 'ordinary' | 'early' | 'missed' | 'replay';
/** How one upshift landed. `assist`: the practice race shifted for you inside a boost zone (not counted). */
export type ShiftGrade = 'clean' | 'early' | 'late' | 'missed' | 'assist';

export interface RaceSetup {
  eventId: string;
  seed: number;
  player: { name: string; car: CarId; stats: RacerStats; paint: string; perfectMul?: number; gearbox?: GearboxId };
  nitroCharges: number;
  /** Practice runs widen each nitro window (1 = normal). */
  windowScale?: number;
  /** Player shifting (default `ordinary`: Quick Race and the simulation bot). The live race screen uses `manual`. */
  shift?: ShiftPolicy;
  /** Rival shifting (default `clean`, the reference acceleration). Tuning hook for stage 2. */
  rivalShift?: ShiftPolicy;
  /** The first (tutorial) race: shift cues never overlap a boost zone. Defaults to windowScale > 1. */
  practice?: boolean;
  /** Internal: counterfactual runs skip their own analysis. */
  analysis?: boolean;
  /** Launch control (cars with LAUNCH_CONTROL, the Tempest E4): 'perfect' starts with it engaged (bots, tests, the
   *  counterfactual replay); the live screen calls tapLaunch() on GO instead. */
  launch?: 'perfect' | 'none';
  /** Test & Compare (core/testDrive.ts): race this course instead of the event's track (a fixed slice of a real one). */
  track?: Track;
  /** Test & Compare: no rivals on the road (the event still names the scenery). */
  solo?: boolean;
  /** 1.26 Run It Back: the `replay` policy's recorded shifts, and the one (index) to take clean instead. */
  replay?: { shifts: ShiftRecord[]; fix?: number; fixAge?: number };
  /** 1.29 Apex Heat (core/heat.ts): `pace` multiplies every rival's stats (≥ 1); `craft` (0..1) sharpens the lead
   *  rivals' race craft (HEAT_CRAFT). Absent: the race is exactly as before. */
  heat?: { pace: number; craft: number };
}

export interface Racer {
  id: string;
  name: string;
  car: CarId;
  /** A rival's look (src/data/rivalCars.ts): the body drawn, named and voiced. Cosmetic; `car` drives the physics. */
  look?: string;
  paint: string;
  isPlayer: boolean;
  stats: RacerStats;
  x: number;
  v: number;
  finishTime: number | null;
  nitroLeft: number; // seconds
  nitroMul: number;
  splits: number[]; // time at end of each segment
  /** Speed (m/s) at the end of each segment (a bend's exit speed). */
  splitV?: number[];
  /** Gear index (0 = first). */
  gear: number;
  /** Seconds of torque cut left from the current shift. */
  cut: number;
  /** Seconds spent on the rev limiter waiting for a shift. */
  limiterT: number;
  policy: ShiftPolicy;
  /** Fastest speed before the line (m/s). */
  peak: number;
  /** Braking for a bend this step: actually slowing (not cruising at a bend's limit). Only this can drop a gear. */
  braking: boolean;
  /** Sim time of the last gear change, up or down (no automatic downshift soon after one). */
  gearT: number;
  /** Sim time this racer last braked; a braking zone ends after SHIFT.zoneGapS without braking. */
  brakeT: number;
  /** Gears dropped in this braking zone (at most SHIFT.downPerZone). */
  zoneDown: number;
  /** While braking: the speed (m/s) this racer is braking down to (the bend's limit). */
  brakeTo: number;
  /** Tyre slip this step, 0..1: launch wheelspin, or how close to the grip limit a bend is taken (sound and smoke). */
  slip: number;
  /** Launch control engaged for this start (Tempest E4: more traction and pull through the launch segment). */
  lc?: boolean;
  /** Skill-first: seconds left of the bog after a poor (early / late / missed) upshift, and how deep it started
   *  (share of engine pull lost; it lifts as the revs build SHIFT.bogRev, or within SHIFT.bogS). See SHIFT.bog. */
  bogT?: number;
  bogDepth?: number;
  /** Engine speed (fraction of the redline) the bog started at: it lifts as the revs build from there. */
  bogF0?: number;
  /** Rivals' race craft for this start (see CRAFT; deterministic per seed and rival). */
  craft?: RivalCraft;
  /** 1.14: the acceleration applied last step (m/s²); it changes at most SMOOTH.jerk per second. */
  acc?: number;
  /** 1.14: the current shift's torque dip (see dipAt): seconds since the shift, the cut's length, the bump depth. */
  dip?: { age: number; T: number; d: number; hard?: boolean };
  /** 1.14: the share of the engine's pull it had last step (0 on the limiter). */
  pullK?: number;
  /** 1.14: how much of the engine's pull the braking (or a bend's limit) is taking away, m/s² (it ramps). */
  hold?: number;
  /** 1.14: sim time of the last braking downshift, and the speed this braking zone began at. */
  downT?: number; zoneV0?: number;
  /** 1.14: this braking zone began too soon after the last downshift to change down (unless the gear would lug). */
  zoneHold?: boolean;
  /** Defending: seconds left of the push, and the segment it was used on (once per straight). */
  defendT?: number;
  defendSeg?: number;
  /** 1.29 Heat craft (lead rivals in a hot race): a firmer defending push, and nitro saved for a fight. */
  push?: number;
  hb?: { left: number; mul: number };
}

/** A rival's race craft for one start: how its launch lands, whether it brakes late, whether it defends. */
export interface RivalCraft { launch: number; late: boolean; defend: boolean }

/**
 * Rival race craft (1.10 Redline). Drawn once per race from the seed (a stream of its own, so rival stats and every
 * older result are unchanged), and balance-neutral on average (measured with the pace tuners):
 * - launch: a bogged start (wheelspin, slow off the line), a clean one, or a great one;
 * - late brakers dive deeper into a bend and carry a touch less through it (overcooked);
 * - defenders answer a player closing right behind on a straight with a short push, once per straight.
 */
export const CRAFT = {
  badLaunchP: 0.2, badLaunch: 0.92,
  greatLaunchP: 0.15, greatLaunch: 1.06,
  lateP: 0.35, lateBrake: 1.2, lateCap: 0.992,
  defendP: 0.45, defendPush: 0.05, defendS: 0.9, defendGap: 8,
};

/** One rival moment the HUD can call out (a new object each time). */
export interface RivalMoment { seq: number; t: number; kind: 'bad-launch' | 'great-launch' | 'defend' | 'boost'; id: string }

/**
 * 1.29 Apex Heat: the lead rivals' race craft in a hot race (RaceSetup.heat.craft, 0..1; drawn from a stream of its own,
 * only when craft > 0, so every other race is unchanged). The lead rival (by stats; the two leads from `twoFrom`):
 * - never bogs its launch, and gets a great one with chance greatP × craft;
 * - brakes on time (no late-braking overcook);
 * - always defends, with a push of CRAFT.defendPush + push × craft;
 * - saves one nitro (× mul0 + mul × craft) and fires it in a boost zone while it is fighting the player (within
 *   fightGap metres either way), or in the last boost zone if no fight came.
 */
export const HEAT_CRAFT = { twoFrom: 0.5, greatP: 0.5, push: 0.05, mul0: 0.7, mul: 0.4, fightGap: 18 };

/** One gear change of the player's, for the race screen's sound and HUD (a new object each time). */
export interface GearEvent { seq: number; t: number; dir: 'up' | 'down'; from: number; into: number; grade: ShiftGrade | 'auto-down'; auto: boolean }

/**
 * Everything the engine and tyre sound needs from the player's car this step (read once per frame by the race
 * screen; see RaceScreen.audioFrame for the per-frame snapshot with that frame's gear events).
 */
export interface SimAudioState {
  /** Engine speed: rpm for the tach and the pitch, and the same as a fraction of the redline (0..~1.02). */
  rpm: number; rpmFrac: number;
  /** Throttle 0..1 (0 while the clutch is in for a shift, while braking for a bend, after the line). */
  throttle: number;
  /** Gear index (0 = first) and the count of gears. */
  gear: number; gears: number;
  /** Sitting on the rev limiter waiting for a shift. */
  limiter: boolean;
  /** Tyre slip 0..1 (launch wheelspin or cornering load). */
  slip: number;
  /** Nitro firing, and whether it is a Perfect boost. */
  nitro: boolean; perfect: boolean;
  /** Off the line (inside the launch segment, before the first shift settles). */
  launch: boolean;
  braking: boolean;
  /** Speed (m/s and mph, the mph the HUD shows). */
  v: number; mph: number;
  finished: boolean;
}

/** An automatic downshift of the player's (the HUD flashes it: "↓3"). A new object each time. */
export interface DownshiftRecord { t: number; from: number; into: number }

/**
 * One shift attempt: the single state both the HUD cue and the SHIFT tap are judged from. It is refreshed once per
 * sim step (never by the renderer), so the screen and the judgment always see the same numbers, and its window stays
 * fixed for as long as the attempt lasts. A new attempt (new `id`) opens after every gear change, after braking, and
 * when nitro fires before the window opened (the needle will climb faster, so the window is re-measured).
 * - `hold`: braking for a bend (with no green showing), or just after an automatic downshift: no cue, and a tap is
 *   not a shift. A green that braking catches stays green, and clean to tap, for SHIFT.brakeGraceS.
 */
export interface ShiftAttempt {
  id: number;
  /** Gear the attempt shifts out of (0 = first). */
  gear: number;
  /** Green window as fractions of the redline (fixed for the attempt). */
  band: [number, number];
  /** Engine speed at the last sim step (what the tach shows and what a tap is judged on). */
  f: number;
  cue: 'off' | 'hold' | 'soon' | 'green' | 'late';
  /** While braking: sim time until which a green caught by the braking stays green (-1: none). */
  graceUntil: number;
  /** The window was measured for a possible boost (a charge was left when it opened). */
  boost: boolean;
  /** 1.17: sim time of the last step this attempt showed green (-1: not yet), for the tap's latency allowance
   *  (SHIFT.latencyS), and when its "soon" cue began (-1: not showing), for the cue's hysteresis. */
  greenT?: number;
  soonT?: number;
  /** 1.26: sim time this attempt first showed green (-1: not yet), for a replay of the run (ShiftRecord.age). */
  greenOn?: number;
}

export interface ShiftRecord { t: number; into: number; grade: ShiftGrade; rpm: number; cost: number;
  /** 1.17 Car Mastery telemetry (additive): road speed at the shift, m/s. */
  v?: number;
  /** 1.26 Run It Back: milliseconds outside the green window (negative: before it opened, positive: after it closed,
   *  0: inside it); absent when it cannot be measured. */
  ms?: number;
  /** 1.26: seconds on the limiter before the shift, seconds in the gear, and seconds since the attempt's green first
   *  showed (absent: it never did) — for an exact replay of the run. */
  lim?: number;
  inGear?: number;
  age?: number }

export interface Coach { kind: 'shift' | 'boost' | 'build'; text: string; lost: number }

export interface RaceOutcome {
  place: number; // 1..4
  standings: Racer[];
  playerTime: number | null;
  gapText: string;
  perfects: number;
  nitroUsed: number;
  /** Charges still unused at the finish. */
  nitroLeft: number;
  /** Player speed (m/s) crossing the line — the speed trap's score. */
  trapSpeed: number | null;
  cutoff: boolean;
  advice: { family: 'engine' | 'tires' | 'turbo'; segment: string; lost: number } | null;
  /** Timed shifting: upshifts the player made (assists excluded), clean ones, and the log. */
  // (optional so hand-built outcomes in older tests still type-check; the sim always fills them)
  shifts?: number;
  shiftsClean?: number;
  shiftLog?: ShiftRecord[];
  /** Player's top speed before the line (m/s). */
  topSpeed?: number;
  /** Seconds lost to shifting against the same run with clean shifts, and to boost timing against Perfect boosts. */
  shiftLoss?: number | null;
  boostLoss?: number | null;
  /** The single most useful reason for this result: a missed shift, a late boost, or the build. */
  coach?: Coach | null;
  /** The event raced (for explaining the finish against its course). */
  eventId?: string;
  /** Launch: the first shift was clean and the player led out of the launch segment; launch control engaged. */
  perfectLaunch?: boolean;
  launchControl?: boolean;
  /** The player's distance every GHOST_STEPS sim steps, in decimetres (a personal-best ghost is saved from this). */
  trace?: number[];
  /** 1.17 Car Mastery telemetry (additive, read only by src/core/mastery.ts): each nitro tap's speed (m/s) and grade. */
  boosts?: { t: number; v: number; perfect: boolean }[];
  /** 1.17 telemetry (additive, for finish reasons): each nitro tap, the boost zone's segment it was in (or just
   *  passed), Perfect or not, and late (tapped within 25 m after a zone closed). 1.26: `ms`, how far outside the zone
   *  (negative: before the next zone opened, within 40 m; positive: after one closed, within 25 m). */
  boostLog?: { t: number; seg?: number; perfect: boolean; late?: boolean; ms?: number }[];
  /** 1.26 Run It Back: seconds from GO to 60 mph (null: never reached). */
  t60?: number | null;
}

/** Sim steps between ghost samples (0.25 s at 60 Hz). */
export const GHOST_STEPS = 15;

export function segmentAt(track: Track, x: number): { seg: Segment; index: number; start: number } {
  let start = 0;
  for (let i = 0; i < track.segments.length; i++) {
    const seg = track.segments[i];
    if (x < start + seg.length || i === track.segments.length - 1) return { seg, index: i, start };
    start += seg.length;
  }
  throw new Error('unreachable');
}

export interface NitroWindow { start: number; end: number; segIndex: number }

export function nitroWindows(track: Track, scale = 1): NitroWindow[] {
  const out: NitroWindow[] = [];
  let start = 0;
  track.segments.forEach((s, i) => {
    if (s.window) out.push({ start: start + s.length * s.window[0], end: Math.min(start + s.length, start + s.length * (s.window[0] + (s.window[1] - s.window[0]) * scale)), segIndex: i });
    start += s.length;
  });
  return out;
}

const bendCap = (grip: number, radius: number) => Math.sqrt(grip * 9.81 * radius);

/** A car's top-speed stat with a cap-tier engine fitted (what its gearbox is built around). */
const fullTopCache = new Map<CarId, number>();
export function fullTop(car: CarId): number {
  let v = fullTopCache.get(car);
  if (v === undefined) {
    const c = carById(car);
    v = c.base.top + TIER_STAT[Math.min(c.cap, TIER_STAT.length - 1)] * STAT_SCALE.top;
    fullTopCache.set(car, v);
  }
  return v;
}

/** 1.14 Smooth Racing: `jerk`, how fast the car's acceleration may change near a speed limit (m/s³); `gain`, how firmly
 *  it brakes down onto a limit from above (1/s of the speed still to lose; below a limit the pull eases off on the jerk
 *  profile instead); `brakeEps` / `slowA`, the speed over the limit (m/s) and the deceleration (m/s²) that count as
 *  braking; `nitroOutS`, a boost's thrust lets off over its last this-many seconds. */
export const SMOOTH = { jerk: 180, gain: 30, brakeEps: 0.05, slowA: 0.3, nitroOutS: 0.25 };

/** 1.17 Car Mastery balance: a boost fired outside a boost zone (or a second one in the same zone) pushes this share
 *  of a normal boost; a Perfect boost (inside a fresh zone) pushes the car's perfectMul. Boost timing is a readable
 *  margin, not a rounding error (tests/probe-balance.test.ts). */
export const NITRO = { offZoneMul: 1 };

/** Shift tuning (race workstream). */
export const SHIFT = {
  /** Extra torque-cut seconds by grade, on top of the car's clean shift time. */
  cutExtra: { clean: 0, early: 0.16, late: 0.18, missed: 0.13, assist: 0 } as Record<ShiftGrade, number>,
  /** Skill-first: after a poor upshift the new gear pulls short of full power and recovers over bogS (the clutch is
   *  dumped off the limiter or into a lug, and the boost has dropped). Depth by grade, as a share of engine pull, × the
   *  car's drivetrain `poorShift`... */
  bog: { clean: 0, early: 0.25, late: 0.4, missed: 0.3, assist: 0 } as Record<ShiftGrade, number>,
  /** ...plus this much per share of the car's acceleration that comes from its Turbo part: a clean shift keeps the
   *  turbo spooled, a poor one lets the boost fall away, so the bigger the turbo, the more a poor shift costs. */
  bogTurbo: 0.25,
  /** The bog lifts (linearly) as the revs build this share of the redline in the new gear: a tall gear, where the needle
   *  climbs slowly, carries a poor shift's cost longer (few shifts, each one matters)... */
  bogRev: 0.12,
  /** ...or after this many seconds at most (a bog never outlasts a bend). */
  bogS: 1.2,
  /** 1.14 Smooth Racing: the bog fades in over this long after the cut, and the cut's pull is taken away and given back
   *  over this long (s) at each end, with the same area as the cut. */
  bogIn: 0.05,
  dipS: 0.12,
  /** Seconds on the limiter (no pull, needle red) before the box shifts itself: the forgiving fallback, slow on purpose. */
  autoDelay: 0.43,
  /** `ordinary` shifting: this long on the limiter, then a late shift. */
  ordinaryDelay: 0.09,
  /** Taps below this fraction of the redline are ignored (too early to mean a shift). */
  minTap: 0.45,
  /** No second shift within this many seconds. */
  debounce: 0.25,
  /** After a tap before green, taps are ignored this long, so mashing SHIFT is never quicker than waiting for green. */
  fumbleGuard: 0.12,
  /** After an automatic downshift the cue stays off this long (the "↓3" notice shows), then the new gear's attempt. */
  settleS: 0.25,
  /** Practice race: the green band opens this much lower. */
  practiceWiden: 0.08,
  /** Auto downshift (rev-matched, free): only while actually braking for a bend, once the revs fall below this... */
  downshiftBelow: 0.6,
  /** ...and only when the lower gear lands at least this far below its green window (so the window opens in full,
   *  and the next upshift is a real one, never an instant green). */
  downLand: 0.02,
  /** No automatic downshift within this long of any gear change (no flicker, never a quick double)... */
  downGapS: 0.5,
  /** ...and at most this many in one braking zone (each one flashed on the HUD). */
  downPerZone: 2,
  /** A braking zone ends after this long without braking. */
  zoneGapS: 0.3,
  /** 1.14 Smooth Racing: no braking downshift within this long of the last one (a run of bends is not a run of gear
   *  changes)... */
  downSpacingS: 2.5,
  /** ...nor for a braking zone that loses less than this share of its entry speed... */
  downMinDrop: 0.25,
  /** ...unless the bend's speed would leave the current gear lugging below this share of the redline. */
  lugBelow: 0.4,
  /** A green window that braking catches stays green (and a tap clean) this long. */
  brakeGraceS: 0.4,
  /** The judged window reaches this share of the way from the band top to the limiter. */
  topLift: 0.5,
  /** Seconds the green window stays open when the car sets none (drivetrain `windowS`). */
  windowS: 0.45,
  /** No setup makes the window shorter than this (seconds). */
  minWindowS: 0.45,
  /** The window never opens below this fraction of the redline. */
  floorLo: 0.55,
  /** 1.17: a phone's touch latency plus a frame: a tap that arrives within this long of the last green it showed
   *  (same attempt) is judged on that green — clean — even if the window closed or braking began in between. */
  latencyS: 0.09,
  /** 1.17: once "soon" shows it stays until the revs fall this far below where it began (or SHIFT.soonMinS has
   *  passed), so lifting for a bend never blinks the cue on and off. */
  soonHyst: 0.05,
  soonMinS: 0.15,
};

/** Share of a racer's acceleration stat that its Turbo part supplies (0 for a stock car; rivals: against the car's
 *  base line). A poor shift loses part of it for a moment (SHIFT.bogTurbo). */
export function turboShare(r: { car: CarId; stats: RacerStats }): number {
  const base = carById(r.car).base.accel;
  return Math.max(0, Math.min(0.8, 1 - base / Math.max(1e-6, r.stats.accel)));
}

/** 1.14: how much of the pull a shift's torque cut takes `age` seconds after the shift — a cut of `T` seconds as a
 *  smooth dip of the same area: in over SHIFT.dipS, all of it, out over SHIFT.dipS (a cut shorter than that is a raised
 *  bump of depth `d` = T / dipS, 2 × dipS wide; `hard`: off the limiter, where the pull is already gone). */
export function dipAt(age: number, T: number, d: number, hard = false): number {
  const r = SHIFT.dipS;
  if (age <= 0) return hard ? 1 : 0;
  // a hard start (off the limiter): all of the pull at once, easing back over dipS from T − dipS/2 (same area)
  if (hard) { const e = Math.max(0, T - r / 2); return age < e ? 1 : age < e + r ? (1 + Math.cos((Math.PI * (age - e)) / r)) / 2 : 0; }
  if (T < r) return age >= 2 * r ? 0 : (d * (1 - Math.cos((Math.PI * age) / r))) / 2;
  if (age < r) return (1 - Math.cos((Math.PI * age) / r)) / 2;
  if (age < T) return 1;
  if (age < T + r) return (1 + Math.cos((Math.PI * (age - T)) / r)) / 2;
  return 0;
}

/** Engine pull at a fraction of the redline: lugs low, full in the power band, nothing on the limiter. */
export function torqueAt(f: number, bandTop = 0.95, low = 0.72): number {
  if (f >= 1) return 0;
  if (f > bandTop) return 1 - (0.4 * (f - bandTop)) / (1 - bandTop); // past peak power: the pull fades toward the limiter
  if (f >= 0.55) return 1;
  if (f >= 0.25) return low + ((1 - low) * (f - 0.25)) / 0.3;
  return low;
}

export class RaceSim {
  readonly track: Track;
  readonly length: number;
  readonly racers: Racer[];
  readonly windows: NitroWindow[];
  readonly practice: boolean;
  t = 0;
  steps = 0;
  charges: number;
  nitroUsed = 0;
  perfects = 0;
  usedWindows = new Set<number>();
  done = false;
  cutoff = false;
  /** Player's upshifts in order. */
  shiftLog: ShiftRecord[] = [];
  /** Step indices of the player's nitro taps (replayed by the counterfactual runs). */
  nitroTaps: number[] = [];
  /** 1.17 Car Mastery telemetry: speed and grade of each nitro tap (no effect on the race). */
  boostLog: { t: number; v: number; perfect: boolean; seg?: number; late?: boolean; ms?: number }[] = [];
  /** 1.26: race time the player reached 60 mph (null until then). */
  t60: number | null = null;
  /** 1.26: the needle's last reading and its speed (fractions of the redline per second), for an early shift's ms. */
  private lastF = 0;
  private lastFT = -1;
  private fRate = 0;
  private pendingCost = 0;
  private lastShiftT = -1;
  /** The last tap made before the green window (a fumble: no gear change). */
  private fumbleT = -1;
  /** Sim time of the player's last braking downshift. */
  private lastDownT = -1;
  private attemptSeq = 0;
  /** The current shift attempt (see ShiftAttempt). */
  attempt: ShiftAttempt = { id: 0, gear: 0, band: [0, 0], f: 0, cue: 'off', graceUntil: -1, boost: false };
  /** The player's most recent automatic downshift (for the HUD notice); a new object each time. */
  lastDown: DownshiftRecord | null = null;
  /** Automatic downshifts of the player's this race (gear changes the player did not tap for). */
  autoDowns = 0;
  private nitroStart: number;

  constructor(readonly setup: RaceSetup) {
    const ev = eventById(setup.eventId);
    this.track = setup.track ?? TRACKS[ev.track];
    this.length = trackLength(this.track);
    this.windows = nitroWindows(this.track, setup.windowScale ?? 1);
    this.charges = setup.nitroCharges;
    this.nitroStart = setup.nitroCharges;
    this.practice = setup.practice ?? (setup.windowScale ?? 1) > 1;
    this.perfectMul = setup.player.perfectMul ?? RACE.perfectMul;
    this.gearbox = GEARBOX_SETUPS[setup.player.gearbox ?? 'standard'] ?? GEARBOX_SETUPS.standard;
    const rng = makeRng(setup.seed);
    const mk = (id: string, name: string, car: CarId, paint: string, stats: RacerStats, isPlayer: boolean, policy: ShiftPolicy): Racer => ({
      id, name, car, paint, isPlayer, stats, x: 0, v: 0, finishTime: null, nitroLeft: 0, nitroMul: 1, splits: [], gear: 0, cut: 0, limiterT: 0, policy, peak: 0, braking: false,
      gearT: -9, brakeT: -9, zoneDown: 0, brakeTo: 0, slip: 0, splitV: [],
    });
    this.racers = [mk('player', setup.player.name, setup.player.car, setup.player.paint, { ...setup.player.stats }, true, setup.shift ?? 'ordinary')];
    if (setup.launch === 'perfect' && LAUNCH_CONTROL.cars.includes(setup.player.car)) this.racers[0].lc = true;
    for (const rid of setup.solo ? [] : ev.rivals) {
      const r = RIVALS[rid];
      const vary = () => 1 + (rng() * 2 - 1) * RACE.rivalVariance;
      const k = setup.heat?.pace ?? 1; // 1.29 Apex Heat: the field answers the build you bring (core/heat.ts)
      this.racers.push(mk(r.id, r.name, r.car, r.paint, { top: r.stats.top * vary() * k, accel: r.stats.accel * vary() * k, grip: r.stats.grip * vary() * k }, false, setup.rivalShift ?? 'ordinary'));
      if (r.look) this.racers[this.racers.length - 1].look = r.look;
      // rivals in a launch-control car are pros: they always hit it
      if (LAUNCH_CONTROL.cars.includes(r.car)) this.racers[this.racers.length - 1].lc = true;
    }
    // race craft from a stream of its own (the stat variance above keeps its draws)
    const craftRng = makeRng((setup.seed ^ 0x5bd1e995) >>> 0);
    // (launches and late braking vary in a full field only: a one-on-one final or a two-car heat stays a straight fight)
    const pack = this.racers.length >= 4;
    for (const r of this.racers) {
      if (r.isPlayer) continue;
      const u = craftRng(), v = craftRng(), w = craftRng();
      // the practice (first) race stays approachable: nobody gets a flying start or fights back
      const great = !this.practice && u > 1 - CRAFT.greatLaunchP;
      r.craft = { launch: r.lc || !pack ? 1 : u < CRAFT.badLaunchP ? CRAFT.badLaunch : great ? CRAFT.greatLaunch : 1, late: pack && v < CRAFT.lateP, defend: !this.practice && w < CRAFT.defendP };
    }
    this.heatCraft(setup.heat?.craft ?? 0);
    // A no-nitro twin of the player: it never boosts, so each boost's real gain can be measured. It shifts clean.
    this.ghost = mk('ghost', 'ghost', setup.player.car, '#000000', { ...setup.player.stats }, false, 'clean');
    this.refreshAttempt();
  }

  /** 1.29 Apex Heat: sharpen the lead rivals' craft (HEAT_CRAFT). No draws at all when `c` is 0. */
  private heatCraft(c: number) {
    if (!(c > 0) || this.practice || this.setup.solo) return;
    const hr = makeRng((this.setup.seed ^ 0x2c1b3c6d) >>> 0);
    const power = (r: Racer) => r.stats.top * r.stats.accel * r.stats.grip;
    const leads = this.racers.filter((r) => !r.isPlayer).sort((a, b) => power(b) - power(a)).slice(0, c >= HEAT_CRAFT.twoFrom ? 2 : 1);
    for (const r of leads) {
      const u = hr();
      const cr = r.craft ?? { launch: 1, late: false, defend: false };
      r.craft = { launch: r.lc ? 1 : u < HEAT_CRAFT.greatP * c ? CRAFT.greatLaunch : Math.max(1, cr.launch), late: false, defend: true };
      r.push = CRAFT.defendPush + HEAT_CRAFT.push * c;
      if (this.windows.length) r.hb = { left: 1, mul: HEAT_CRAFT.mul0 + HEAT_CRAFT.mul * c };
    }
  }

  ghost!: Racer;
  perfectMul: number;
  /** The player's gearbox setup (skill-first experiment; `standard` unless the setup names one). */
  gearbox: GearboxSetup;
  trapSpeed: number | null = null;
  /** Seconds gained by the most recent boost, measured against the no-nitro ghost (set when it ends). */
  lastBoostGain: { seconds: number; perfect: boolean } | null = null;
  /** The player's most recent shift (for the HUD); a new object each time. */
  lastShift: ShiftRecord | null = null;
  private boostStart: { gap: number; perfect: boolean } | null = null;

  /** Independent copy (for finishing the race off-screen while the visible one keeps running). */
  clone(): RaceSim {
    const c = Object.create(RaceSim.prototype) as RaceSim;
    Object.assign(c, this);
    const cp = (r: Racer): Racer => ({ ...r, stats: { ...r.stats }, splits: [...r.splits], splitV: [...(r.splitV ?? [])], dip: r.dip ? { ...r.dip } : undefined });
    (c as unknown as { racers: Racer[] }).racers = this.racers.map(cp);
    (c as unknown as { ghost: Racer }).ghost = cp(this.ghost);
    c.usedWindows = new Set(this.usedWindows);
    c.shiftLog = this.shiftLog.map((s) => ({ ...s }));
    c.nitroTaps = [...this.nitroTaps];
    c.boostLog = this.boostLog.map((b) => ({ ...b })); // 1.17 telemetry
    c.attempt = { ...this.attempt, band: [...this.attempt.band] as [number, number] };
    c.lastDown = this.lastDown ? { ...this.lastDown } : null;
    c.gearEvents = this.gearEvents.map((e) => ({ ...e }));
    c.rivalMoments = this.rivalMoments.map((e) => ({ ...e }));
    c.trace = [...this.trace];
    return c;
  }

  get player() { return this.racers[0]; }

  /** The player's drivetrain. */
  get drivetrain(): Drivetrain { return drivetrainFor(this.player.car); }

  /** Calibrated physical top speed of a racer (m/s, before highway and nitro). */
  vTop(r: Racer) { return r.stats.top * drivetrainFor(r.car).topScale; }

  /** Speed (m/s) the gearing is cut for: the car's full-build top speed (or this racer's, if higher), so an engine
   *  upgrade adds pull without stretching the gears. */
  gearTop(r: Racer) { return drivetrainFor(r.car).topScale * Math.max(r.stats.top, fullTop(r.car)); }

  /** Engine speed as a fraction of the redline (clutch slip holds it up off the line). */
  rpmFrac(r: Racer): number {
    const d = drivetrainFor(r.car);
    const f = r.v / (this.gearTop(r) * d.gears[r.gear]);
    return Math.max(r.gear === 0 ? 0.62 : 0.2, f);
  }

  /** Engine rpm for the tach and the sound. */
  rpm(r: Racer = this.player): number {
    const d = drivetrainFor(r.car);
    return Math.round(Math.max(d.idle, Math.min(1.02, this.rpmFrac(r)) * d.redline));
  }

  /** The green band, widened in the practice race. */
  band(r: Racer = this.player): [number, number] {
    const b = drivetrainFor(r.car).band;
    return this.practice && r.isPlayer ? [b[0] - SHIFT.practiceWiden, b[1]] : b;
  }

  /** Acceleration (m/s²) the engine could give at speed v with full pull (an upper bound: the window is measured
   *  against the fastest the needle can climb here, so it is never shorter than promised). */
  private maxAccel(r: Racer, v: number): number {
    const d = drivetrainFor(r.car);
    const st = r.stats;
    let top = this.vTop(r) * RACE.highwayTopMul;
    let accel = st.accel * d.accelScale;
    // boosting, or a charge left that could fire (as a Perfect boost) at any moment of this window: the window is
    // measured once for the fastest the needle could climb, so it never has to move when nitro fires
    const mul = Math.max(r.nitroLeft > 0 ? r.nitroMul : 0, r.isPlayer && this.charges > 0 ? this.perfectMul : 0);
    if (mul > 0) { accel += RACE.nitroAccel * mul; top *= 1 + RACE.nitroTopMul * mul; }
    const normal = accel * Math.max(0, 1 - (v / top) ** (d.pullExp ?? 2));
    if (segmentAt(this.track, r.x).seg.type !== 'launch') return normal;
    const raw = accel * RACE.launchTurboMul * (r.lc ? 1 + LAUNCH_CONTROL.pull : 1);
    const traction = st.grip * RACE.tractionG * d.accelScale * (r.lc ? LAUNCH_CONTROL.traction : 1);
    return Math.max(normal, (raw > traction ? traction + (raw - traction) * RACE.wheelspinKeep : raw) * Math.max(0, 1 - (v / top) ** 4));
  }

  /** The player's green window for an upshift out of the current gear: from the band's low edge (or lower, when the
   *  needle climbs fast in this gear) to just short of the limiter, so it stays open at least the car's windowS. */
  shiftWindow(r: Racer = this.player, gear = r.gear): [number, number] {
    const d = drivetrainFor(r.car);
    const b = this.band(r);
    const hi = b[1] + (1 - b[1]) * SHIFT.topLift;
    const base = d.windowS ?? SHIFT.windowS;
    const T = r.isPlayer ? Math.max(Math.min(base, SHIFT.minWindowS), base * this.gearbox.window) : base;
    const vr = this.gearTop(r) * d.gears[gear];
    const rate = (fr: number) => this.maxAccel(r, fr * vr) / vr; // needle speed, fractions of the redline per second
    let lo = hi;
    for (let k = 0; k < 4; k++) lo = hi - T * Math.max(rate(lo), rate(hi));
    return [Math.max(SHIFT.floorLo, Math.min(b[0], lo)), hi];
  }

  topGear(r: Racer = this.player) { return r.gear >= drivetrainFor(r.car).gears.length - 1; }

  /** The player's distance every GHOST_STEPS steps until the line (decimetres), for the personal-best ghost. */
  trace: number[] = [];
  /** The player's launch-control attempt: null until tried. */
  launchTry: 'perfect' | 'early' | 'late' | null = null;
  /** This car has a launch-control mechanic (the Tempest E4). */
  get hasLaunchControl() { return LAUNCH_CONTROL.cars.includes(this.player.car); }
  /** The live LAUNCH tap. `offset`: seconds before GO (positive, from the countdown) or after it (negative). One try
   *  per start; within LAUNCH_CONTROL.windowS of GO engages launch control for the launch segment. */
  tapLaunch(offset: number): 'perfect' | 'early' | 'late' | 'na' | 'done' {
    if (!this.hasLaunchControl) return 'na';
    if (this.launchTry || this.player.lc) return 'done';
    const ok = Math.abs(offset) <= LAUNCH_CONTROL.windowS;
    this.launchTry = ok ? 'perfect' : offset > 0 ? 'early' : 'late';
    if (ok) this.player.lc = true;
    return this.launchTry;
  }

  /** Upcoming or current nitro window relative to the player. */
  windowState(): { active: NitroWindow | null; next: NitroWindow | null } {
    const x = this.player.x;
    let active: NitroWindow | null = null;
    let next: NitroWindow | null = null;
    for (const w of this.windows) {
      if (x >= w.start && x <= w.end) active = w;
      else if (x < w.start && !next) next = w;
    }
    return { active, next };
  }

  /** Practice race: a fresh boost zone is here or under ~1.4 s away, so shift cues stay out of its way. */
  boostZoneNear(): boolean {
    if (!this.practice || this.charges <= 0) return false;
    const p = this.player;
    const { active, next } = this.windowState();
    if (active && !this.usedWindows.has(active.segIndex)) return true;
    return !!next && !this.usedWindows.has(next.segIndex) && p.v > 1 && (next.start - p.x) / p.v < 1.4;
  }

  /** Shift light state for the HUD: off, approaching the band, in the green, or past it (from the shift attempt). */
  shiftCue(): 'off' | 'soon' | 'green' | 'late' {
    const c = this.attempt.cue;
    return c === 'hold' ? 'off' : c;
  }

  /** Recompute the shift attempt from the player's state after a step. The window is only (re)read when a new attempt
   *  opens; within one attempt only the engine speed and the cue move. */
  private refreshAttempt() {
    const p = this.player;
    const a = this.attempt;
    const f = this.rpmFrac(p);
    const settling = this.lastDownT >= 0 && this.t - this.lastDownT < SHIFT.settleS;
    const live = !this.topGear(p) && p.finishTime === null;
    // braking that catches a green leaves it green (and clean to tap) for a short grace — the full grace even if the
    // braking ends first — and for as long after as the revs stay inside the window; then it holds
    if (p.braking && a.cue === 'green' && a.graceUntil < 0 && p.gear === a.gear) a.graceUntil = this.t + SHIFT.brakeGraceS;
    if (!p.braking && a.graceUntil >= 0 && this.t > a.graceUntil) a.graceUntil = -1;
    const grace = live && a.graceUntil >= 0 && p.gear === a.gear && p.cut <= 0 && f >= SHIFT.minTap
      && (this.t <= a.graceUntil || (f >= a.band[0] && f <= a.band[1]));
    const hold = live && !grace && (p.braking || settling);
    // A gear change opens a new attempt. Inside a braking zone (a hold) it keeps the arc where it was: the target
    // never jumps while the box is changing down. The next upshift's window is measured once, when the hold ends,
    // and stays put from its first frame to the shift (nitro firing does not move it: see maxAccel).
    if (p.gear !== a.gear || a.id === 0) this.openAttempt(hold && a.id !== 0 ? a.band : undefined);
    else if (a.cue === 'hold' && !hold) this.openAttempt();
    // 1.26: the needle's speed over the last step (for how early an early shift was)
    if (this.t > this.lastFT + 1e-9) { this.fRate = this.lastFT >= 0 ? (f - this.lastF) / (this.t - this.lastFT) : 0; this.lastF = f; this.lastFT = this.t; }
    a.f = f;
    const [lo, hi] = a.band;
    if (grace) a.cue = 'green';
    else if (hold) a.cue = 'hold';
    else if (this.topGear(p) || p.cut > 0 || p.finishTime !== null || p.v < 2 || this.boostZoneNear()) a.cue = 'off';
    else {
      const raw = f > hi ? 'late' : f >= lo ? 'green' : f >= lo - 0.12 ? 'soon' : 'off';
      // 1.17: "soon" holds a little hysteresis (no on-off blink while the revs hover at its edge or dip for a bend)
      const keepSoon = raw === 'off' && a.cue === 'soon' && (a.soonT ?? -1) >= 0 && (f >= lo - 0.12 - SHIFT.soonHyst || this.t - a.soonT! < SHIFT.soonMinS);
      a.cue = keepSoon ? 'soon' : raw;
    }
    if (a.cue === 'green') { a.greenT = this.t; if ((a.greenOn ?? -1) < 0) a.greenOn = this.t; }
    if (a.cue !== 'soon') a.soonT = -1;
    else if ((a.soonT ?? -1) < 0) a.soonT = this.t;
  }

  private openAttempt(keepBand?: [number, number]) {
    const a = this.attempt;
    this.attemptSeq++;
    a.id = this.attemptSeq;
    a.gear = this.player.gear;
    a.band = keepBand ? [keepBand[0], keepBand[1]] : this.shiftWindow(this.player);
    a.graceUntil = -1;
    a.greenT = -1;
    a.greenOn = -1;
    a.soonT = -1;
    a.boost = this.charges > 0 || this.player.nitroLeft > 0;
  }

  tapNitro(): 'perfect' | 'boost' | 'empty' | 'busy' {
    const p = this.player;
    if (this.done || p.finishTime !== null) return 'busy';
    if (this.charges <= 0) return 'empty';
    if (p.nitroLeft > 0) return 'busy';
    this.charges--;
    this.nitroUsed++;
    this.nitroTaps.push(this.steps);
    const { active } = this.windowState();
    const perfect = !!active && !this.usedWindows.has(active.segIndex);
    if (active) this.usedWindows.add(active.segIndex);
    p.nitroLeft = RACE.nitroDurationS;
    p.nitroMul = perfect ? this.perfectMul : NITRO.offZoneMul;
    if (perfect) this.perfects++;
    this.boostStart = { gap: p.x - this.ghost.x, perfect };
    const lateW = active ? undefined : this.windows.find((w) => p.x > w.end && p.x < w.end + 25); // 1.17 telemetry
    const earlyW = active || lateW ? undefined : this.windows.find((w) => p.x < w.start && p.x > w.start - 40); // 1.26
    const off = p.v > 1 ? (lateW ? (p.x - lateW.end) / p.v : earlyW ? -(earlyW.start - p.x) / p.v : null) : null;
    this.boostLog.push({ t: this.t, v: p.v, perfect, ...(active ? { seg: active.segIndex } : lateW ? { seg: lateW.segIndex, late: true } : {}), ...(active ? { ms: 0 } : off !== null ? { ms: Math.round(off * 1000) } : {}) }); // 1.17 telemetry (+ 1.26 ms)
    this.lastBoostGain = null;
    return perfect ? 'perfect' : 'boost';
  }

  /** The player's SHIFT input, judged on the current shift attempt: exactly the window and engine speed the HUD shows.
   *  Ignored when it cannot mean a shift (top gear, mid-shift, revs far too low, braking for a bend, or a second tap
   *  on an attempt that already shifted). */
  tapShift(): ShiftGrade | 'top' | 'busy' | 'wait' | 'hold' {
    const p = this.player;
    const a = this.attempt;
    if (this.done || p.finishTime !== null || p.cut > 0 || p.v < 1 || this.t - this.lastShiftT < SHIFT.debounce || this.t - this.fumbleT < SHIFT.fumbleGuard) return 'busy';
    if (this.topGear(p)) return 'top';
    // 1.17: a tap that left the player's thumb on a green it saw (within SHIFT.latencyS) is judged on that green
    const recent = (a.greenT ?? -1) >= 0 && this.t - a.greenT! <= SHIFT.latencyS + 1e-9 && p.gear === a.gear && a.f >= SHIFT.minTap;
    if (a.cue === 'hold' && !recent) return 'hold';
    const f = a.f;
    const [lo, hi] = a.band;
    // Nothing shifts before the green window opens: a tap while the light is off or still filling ("soon") is a
    // fumble, not a gear change. It also arms a short guard (fumbleGuard), so mashing SHIFT can't catch the opening green
    // any sooner than a player who waits for it.
    // (the launch holds the revs inside the band before the first window opens: only the cue decides, not the rpm)
    if (!recent && (f < SHIFT.minTap || (a.cue !== 'green' && a.cue !== 'late'))) {
      this.fumbleT = this.t;
      return 'wait';
    }
    // the green the player sees is clean to tap (including a green caught by braking, inside its grace)
    const grade: ShiftGrade = a.cue === 'green' || recent || (f >= lo && f <= hi) ? 'clean' : f < lo ? 'early' : 'late';
    this.upshift(p, grade);
    // the new gear's attempt opens now, not at the next step: a frame drawn before the sim steps again never shows the
    // new gear with the old window (or a stale green)
    this.refreshAttempt();
    return grade;
  }

  private upshift(r: Racer, grade: ShiftGrade) {
    const d = drivetrainFor(r.car);
    const f = this.rpmFrac(r);
    const lim = r.limiterT, inGear = this.t - r.gearT; // 1.26 (read before the shift resets them)
    const age = r.isPlayer && this.attempt.gear === r.gear && (this.attempt.greenOn ?? -1) >= 0 ? this.t - this.attempt.greenOn! : undefined;
    const ms = r.isPlayer ? this.shiftMs(r, grade, f) : undefined;
    r.gear = Math.min(d.gears.length - 1, r.gear + 1);
    const gb = r.isPlayer ? this.gearbox : GEARBOX_SETUPS.standard;
    const harsh = (d.poorShift ?? 1) * gb.poor;
    const cleanS = d.shiftS * gb.shift;
    r.cut = cleanS + SHIFT.cutExtra[grade] * harsh;
    // 1.14: the cut's pull is taken as a smooth dip of the same area: eased in and out over SHIFT.dipS (a short cut is a
    // shallower bump SHIFT.dipS wide)
    // (off the limiter the pull is already gone: the dip starts in full and only eases back, still with the cut's area)
    r.dip = { age: 0, T: r.cut, d: Math.min(1, r.cut / SHIFT.dipS), hard: (r.pullK ?? 1) < 0.5 };
    r.limiterT = 0;
    const bog = SHIFT.bog[grade] * harsh;
    r.bogT = bog > 0 ? SHIFT.bogS : 0;
    r.bogF0 = this.rpmFrac(r);
    // Parts Progression: an Overbuilt Turbo spools back faster, so a poor shift bogs less (core/overbuilt.ts)
    r.bogDepth = bog > 0 ? Math.min(0.85, bog + SHIFT.bogTurbo * turboShare(r)) * overbuiltEffects(r.stats.over).bog * (r.stats.sig?.bog ?? 1) : 0; // × 1.21 a signature Turbo's spool
    r.gearT = this.t;
    if (!r.isPlayer) return;
    // the double-tap guard follows the player's own taps only: after an automatic shift the next green is live at once
    if (grade !== 'missed' && grade !== 'assist') this.lastShiftT = this.t;
    const rec: ShiftRecord = { t: this.t, into: r.gear, grade, rpm: f, cost: this.pendingCost + r.cut - cleanS, v: r.v, lim, inGear, ...(age !== undefined ? { age } : {}), ...(ms !== undefined ? { ms } : {}) }; // v: 1.17 telemetry; ms, lim, inGear: 1.26
    this.pendingCost = 0;
    this.shiftLog.push(rec);
    this.lastShift = rec;
    this.gearEvent('up', r.gear - 1, r.gear, grade, grade === 'missed' || grade === 'assist');
  }

  /** 1.26 Run It Back: how far outside the green window a player's shift landed, in ms (see ShiftRecord.ms). Early:
   *  the time the needle still needed to reach the window, at its current speed. Late or missed: the time since the
   *  window last showed green (or, when it never did, the time on the limiter). */
  private shiftMs(r: Racer, grade: ShiftGrade, f: number): number | undefined {
    const a = this.attempt;
    if (grade === 'clean' || grade === 'assist') return 0;
    if (grade === 'early') return this.fRate > 1e-3 && a.band[0] > f ? -Math.round(((a.band[0] - f) / this.fRate) * 1000) : undefined;
    if (a.gear === r.gear && (a.greenT ?? -1) >= 0) return Math.max(1, Math.round((this.t - a.greenT!) * 1000));
    return r.limiterT > 0 ? Math.max(1, Math.round(r.limiterT * 1000)) : undefined;
  }

  /** The gear a braking zone ends in: walk down from the current gear while the bend's speed would leave the higher
   *  gear lugging and still lands below the lower gear's window (at most SHIFT.downPerZone gears). */
  private downshiftTarget(r: Racer): number {
    const d = drivetrainFor(r.car);
    const vr = (g: number) => this.gearTop(r) * d.gears[g];
    let g = r.gear;
    while (g > 0 && r.gear - g < SHIFT.downPerZone && r.brakeTo / vr(g) < SHIFT.downshiftBelow && r.brakeTo / vr(g - 1) <= this.shiftWindow(r, g - 1)[0] - SHIFT.downLand) g--;
    return g;
  }

  /** 1.14: whether this braking zone should change down at all. A small slow-down, or a zone soon after the last
   *  downshift, only does when the bend would leave the gear lugging. */
  private downshiftWanted(r: Racer): boolean {
    const lugging = r.brakeTo / (this.gearTop(r) * drivetrainFor(r.car).gears[r.gear]) < SHIFT.lugBelow;
    if (lugging) return true;
    return !r.zoneHold && r.brakeTo <= (r.zoneV0 ?? Infinity) * (1 - SHIFT.downMinDrop);
  }

  /** Rival moments, newest last (the race screen calls out the ones near the player). */
  rivalMoments: RivalMoment[] = [];
  private momentSeq = 0;
  private rivalMoment(kind: RivalMoment['kind'], id: string) {
    this.rivalMoments.push({ seq: ++this.momentSeq, t: this.t, kind, id });
    if (this.rivalMoments.length > 12) this.rivalMoments.splice(0, this.rivalMoments.length - 12);
  }

  /** Player gear changes, newest last (the race screen drains them each frame for sound). */
  gearEvents: GearEvent[] = [];
  private gearSeq = 0;
  private gearEvent(dir: GearEvent['dir'], from: number, into: number, grade: GearEvent['grade'], auto: boolean) {
    this.gearEvents.push({ seq: ++this.gearSeq, t: this.t, dir, from, into, grade, auto });
    if (this.gearEvents.length > 16) this.gearEvents.splice(0, this.gearEvents.length - 16);
  }

  /** The player's engine, tyres and nitro this step (for the engine sound; see SimAudioState). */
  audioState(): SimAudioState {
    const p = this.player;
    const d = drivetrainFor(p.car);
    const done = p.finishTime !== null;
    const f = Math.min(1.02, this.rpmFrac(p));
    return {
      rpm: this.rpm(p), rpmFrac: f, throttle: done || p.cut > 0 || p.braking ? 0 : p.limiterT > 0 ? 0.6 : 1,
      gear: p.gear, gears: d.gears.length, limiter: p.limiterT > 0, slip: p.slip,
      nitro: p.nitroLeft > 0, perfect: p.nitroLeft > 0 && p.nitroMul > 1, launch: !done && segmentAt(this.track, p.x).seg.type === 'launch',
      braking: p.braking, v: p.v, mph: mph(p.v), finished: done,
    };
  }

  /** Automatic shifting for bots, tests, Quick Race, and the fallback when a live player misses the shift. */
  private autoShift(r: Racer) {
    if (r.cut > 0 || this.topGear(r)) return;
    const d = drivetrainFor(r.car);
    const f = this.rpmFrac(r);
    // braking hard for a bend dragged the revs down: the box changes down for free, rev-matched. Only while actually
    // braking (never accelerating, cruising a bend or boosting), never within downGapS of another gear change, and
    // once per braking zone: straight into the gear the bend needs (up to downPerZone gears at once), so the needle
    // makes one clean jump instead of a saw-tooth. It waits until that gear lands below its green window, so the
    // next upshift always gets its whole window (the HUD flashes the change).
    if (r.gear > 0 && r.braking && r.zoneDown === 0 && r.nitroLeft <= 0 && f < SHIFT.downshiftBelow && this.t - r.gearT >= SHIFT.downGapS && this.downshiftWanted(r)) {
      const into = this.downshiftTarget(r);
      if (into < r.gear && r.v / (this.gearTop(r) * d.gears[into]) <= this.shiftWindow(r, into)[0] - SHIFT.downLand) {
        const from = r.gear;
        r.gear = into;
        r.gearT = this.t;
        r.downT = this.t;
        r.zoneDown = from - into;
        if (r.isPlayer) { this.lastDownT = this.t; this.autoDowns++; this.lastDown = { t: this.t, from, into }; this.gearEvent('down', from, into, 'auto-down', true); }
        return;
      }
    }
    const [lo, hi] = this.band(r);
    // (never while braking: an upshift there would only be blipped straight back down)
    if (r.isPlayer && this.practice && r.policy === 'manual' && !r.braking && this.boostZoneNear() && f >= (lo + hi) / 2) return this.upshift(r, 'assist');
    switch (r.policy) {
      case 'clean': if (f >= lo + (hi - lo) * 0.8) this.upshift(r, 'clean'); break;
      case 'early': if (f >= lo - 0.1) this.upshift(r, 'early'); break;
      case 'ordinary': if (r.limiterT >= SHIFT.ordinaryDelay) this.upshift(r, 'late'); break;
      case 'replay': {
        // 1.26: the recorded run's own shifts, each at the same moment relative to what the driver saw: the same
        // time after the green first showed (or on the limiter, or — before any green — at the same revs and time in
        // gear); the one being fixed is taken clean, like the `clean` policy
        const rp = this.setup.replay;
        const k = this.shiftLog.length;
        const rec = rp?.shifts[k];
        // (a shift recorded out of another gear waits: the driver did not shift in this one, so only the box's own
        // limiter fallback can, as in a live race)
        if (!rec || rec.into !== r.gear + 1) { if (r.limiterT >= (d.autoS ?? SHIFT.autoDelay)) this.upshift(r, 'missed'); }
        else if (k === rp!.fix) {
          // the fixed shift: on the green, as quickly after it shows as this driver's own clean shifts (else, with no
          // green showing, where the `clean` policy would)
          const a = this.attempt;
          if (a.gear === r.gear && (a.greenOn ?? -1) >= 0) { if (this.t - a.greenOn! >= (rp!.fixAge ?? 0) - 1e-9 && a.cue === 'green') this.upshift(r, 'clean'); }
          else if (f >= lo + (hi - lo) * 0.8) this.upshift(r, 'clean');
        }
        else if ((rec.lim ?? 0) > 0) { if (r.limiterT >= rec.lim! - 1e-9) this.upshift(r, rec.grade); }
        else if (rec.age !== undefined) {
          const a = this.attempt;
          if (a.gear === r.gear && (a.greenOn ?? -1) >= 0 && this.t - a.greenOn! >= rec.age - 1e-9) this.upshift(r, rec.grade);
        } else if (f >= rec.rpm - 1e-9 && this.t - r.gearT >= (rec.inGear ?? 0) - 1e-9) this.upshift(r, rec.grade);
        break;
      }
      default: if (r.limiterT >= (d.autoS ?? SHIFT.autoDelay)) this.upshift(r, 'missed');
    }
  }

  private stepRacer(r: Racer, dt: number) {
    if (r.finishTime !== null) {
      r.x += r.v * dt; // coast past the line for rendering
      r.v = Math.max(0, r.v - 6 * dt);
      return;
    }
    this.autoShift(r);
    const { seg, index, start } = segmentAt(this.track, r.x);
    const st = r.stats;
    const d = drivetrainFor(r.car);
    let top = this.vTop(r) * (seg.type === 'highway' || seg.type === 'hwbend' ? RACE.highwayTopMul : 1);
    const engine = st.accel * d.accelScale;
    let accel = engine;
    if (r.nitroLeft > 0) {
      // 1.14: the thrust lets off over the boost's last SMOOTH.nitroOutS (no backwards jolt as it ends)
      const fade = Math.min(1, r.nitroLeft / SMOOTH.nitroOutS);
      accel += RACE.nitroAccel * r.nitroMul * fade;
      top *= 1 + RACE.nitroTopMul * r.nitroMul * fade;
      r.nitroLeft = Math.max(0, r.nitroLeft - dt);
    }
    // a defender's push: once per straight, when the player closes right behind it
    if (r.craft?.defend && !seg.radius && r.finishTime === null && (r.defendT ?? 0) <= 0 && r.defendSeg !== index && this.t > 2) {
      const p = this.player;
      const gap = r.x - p.x;
      if (gap > 0 && gap < CRAFT.defendGap && p.v > r.v && p.finishTime === null) { r.defendT = CRAFT.defendS; r.defendSeg = index; this.rivalMoment('defend', r.id); }
    }
    if ((r.defendT ?? 0) > 0) { accel *= 1 + (r.push ?? CRAFT.defendPush); r.defendT = Math.max(0, r.defendT! - dt); }
    // 1.29 Heat craft: a lead rival's saved nitro, fired in a boost zone while it fights the player (or in the last zone)
    if (r.hb && r.hb.left > 0 && r.nitroLeft <= 0 && this.t > 1) {
      const wi = this.windows.findIndex((w) => r.x >= w.start && r.x <= w.end);
      const p = this.player;
      if (wi >= 0 && (wi === this.windows.length - 1 || (p.finishTime === null && Math.abs(p.x - r.x) < HEAT_CRAFT.fightGap))) {
        r.hb = { left: r.hb.left - 1, mul: r.hb.mul };
        r.nitroLeft = RACE.nitroDurationS;
        r.nitroMul = r.hb.mul;
        this.rivalMoment('boost', r.id);
      }
    }
    let a: number;
    if (seg.type === 'launch') {
      // launch control (Tempest E4): the motors meter torque to the grip, so more of it reaches the road
      const raw = accel * RACE.launchTurboMul * (r.lc ? 1 + LAUNCH_CONTROL.pull : 1) * (r.craft?.launch ?? 1);
      const traction = st.grip * RACE.tractionG * d.accelScale * (r.lc ? LAUNCH_CONTROL.traction : 1) * (st.over ? overbuiltEffects(st.over).launch : 1) * (st.sig?.launch ?? 1); // + Overbuilt Tires, + a signature part's launch (1.21) (Parts Progression); the calibration scales the whole launch, so grip still matters off the line
      a = raw > traction ? traction + (raw - traction) * RACE.wheelspinKeep : raw;
      // wheelspin: how far the launch's pull exceeds the tyres' grip (fades as the car gets rolling)
      r.slip = raw > traction ? Math.min(1, ((raw - traction) / raw) * 1.6) * Math.max(0, 1 - r.v / 25) : 0;
      // a bogged launch spins its tyres for everyone to see
      if ((r.craft?.launch ?? 1) < 1) { r.slip = Math.max(r.slip, 0.7 * Math.max(0, 1 - r.v / 20)); if (this.steps === 0) this.rivalMoment('bad-launch', r.id); }
      else if ((r.craft?.launch ?? 1) > 1 && this.steps === 0) this.rivalMoment('great-launch', r.id);
    } else { a = accel; r.slip = 0; }
    a *= Math.max(0, 1 - (r.v / top) ** (seg.type === 'launch' ? 4 : d.pullExp ?? 2)); // launch is traction- and turbo-bound
    // the gearbox: no engine pull while the clutch is in, lugging below the power band, nothing on the limiter
    // (nitro thrust keeps pushing through a shift, so a boost is never wasted by one)
    const share = engine / accel;
    const f = this.rpmFrac(r);
    const base = torqueAt(f, d.band[1], d.lowPull) * (st.over?.engine && f < d.band[0] ? overbuiltEffects(st.over).lowPull : 1) * (st.sig && f < d.band[0] ? st.sig.lowPull : 1); // + an Overbuilt Engine pulls harder low in each gear (Parts Progression)
    let pull = base;
    const inCut = r.cut > 0;
    if (inCut) r.cut = Math.max(0, r.cut - dt);
    // skill-first: a poor shift's bog, recovering as the revs build in the new gear (from the end of the cut; 1.14: it
    // fades in over SHIFT.bogIn instead of landing in one step)
    else if ((r.bogT ?? 0) > 0) {
      const lift = Math.max(1 - r.bogT! / SHIFT.bogS, (f - (r.bogF0 ?? f)) / SHIFT.bogRev);
      if (lift >= 1) r.bogT = 0;
      else {
        const onset = Math.min(1, (SHIFT.bogS - r.bogT! + dt) / SHIFT.bogIn);
        pull *= 1 - (r.bogDepth ?? 0) * (1 - Math.max(0, lift)) * onset;
        r.bogT = Math.max(0, r.bogT! - dt);
      }
    }
    if (f >= 0.999 && !this.topGear(r)) r.limiterT += dt;
    else r.limiterT = 0;
    if (r.isPlayer && pull < 1 && a > 0 && !inCut) {
      // seconds of lost pull, charged to the shift that caused it (limiter time goes to the shift that ends it)
      const lost = (1 - pull) * share * dt;
      if (r.limiterT > 0) this.pendingCost += lost;
      else if (this.shiftLog.length) this.shiftLog[this.shiftLog.length - 1].cost += lost;
    }
    // 1.14: the shift's torque cut, as a smooth dip that takes exactly as much pull as the old all-or-nothing cut (its
    // cost per grade is unchanged; taken off the full pull, on top of any bog) but never drops or returns it in one step
    if (r.dip) {
      const k = dipAt(r.dip.age + dt / 2, r.dip.T, r.dip.d, r.dip.hard);
      pull = Math.max(0, pull - base * k);
      r.dip.age += dt;
      if (r.dip.age >= Math.max(r.dip.T, SHIFT.dipS) + SHIFT.dipS) r.dip = undefined;
    } else if (inCut) pull = 0; // (a cut with no dip: a state from before 1.14)
    // (the revs the engine itself builds inside the cut's dip don't count toward lifting the bog: it lifts as it did
    // when the cut took all the pull)
    if (inCut && (r.bogT ?? 0) > 0 && r.bogF0 !== undefined) r.bogF0 += (a * share * pull * dt) / (this.gearTop(r) * d.gears[r.gear]);
    r.pullK = base > 0 ? pull / base : 0;
    if (f >= 1) r.pullK = 0;
    a *= share * pull + (1 - share);
    // a late braker brakes harder and later, and carries a touch less through the bend
    const late = !!r.craft?.late;
    const brake = st.grip * 9.81 * 0.9 * (late ? CRAFT.lateBrake : 1);
    const capMul = late ? CRAFT.lateCap : 1;
    // 1.14 Smooth Racing: braking builds in and lets off at a bounded rate (SMOOTH.jerk) instead of jumping from full
    // throttle to full brake in one step, and the bend exits feed the pull back in the same way. Braking starts a little
    // earlier to cover the brake building up, and the car eases onto each limit (a bend's speed, the braking curve)
    // instead of hitting it, so it never has to snap. (The engine side — the shift's torque cut and the bog — is shaped
    // above, with its cost unchanged.)
    const acc = r.acc ?? 0;
    const bendV = seg.radius ? bendCap(st.grip, seg.radius) * capMul : Infinity;
    let cap = bendV;
    // look ahead to the next bend
    const nextSeg = this.track.segments[index + 1];
    if (nextSeg?.radius) {
      const dd = start + seg.length - r.x;
      const vc = bendCap(st.grip, nextSeg.radius) * capMul;
      const lead = r.v * ((Math.max(0, acc) + brake) / SMOOTH.jerk / 2 + 1 / SMOOTH.gain);
      cap = Math.min(cap, Math.sqrt(vc * vc + 2 * brake * Math.max(0, dd - lead)));
    }
    const over = r.v > cap + SMOOTH.brakeEps;
    // wanted: the engine's pull, eased off near a limit (proportional), at most full braking. While a limit holds the car
    // back (and until the pull has fully returned) the whole acceleration moves at most SMOOTH.jerk per second; on the
    // open road the engine's own changes pass straight through.
    // (below a limit the pull eases off just early enough to reach it with no acceleration left at the jerk limit)
    const room = cap - r.v;
    const want = Math.max(-brake, Math.min(a, room >= 0 ? Math.max(0, Math.sqrt(2 * SMOOTH.jerk * room) - SMOOTH.jerk * dt) : room * SMOOTH.gain));
    const step = SMOOTH.jerk * dt;
    const applied = want >= a && (r.hold ?? 0) <= 0 ? a : Math.max(acc - step, Math.min(acc + step, want));
    r.hold = Math.max(0, a - applied);
    // (no speed is ever gained above a bend's grip limit; the lead above keeps the car from arriving with speed to lose)
    const vNew = Math.max(0, Math.min(r.v + applied * dt, Math.max(bendV, r.v)));
    r.acc = (vNew - r.v) / dt;
    r.v = vNew;
    // braking for a bend: above the braking curve, or still slowing as the brake lets off (cruising at a bend's limit is
    // not braking)
    r.braking = over || r.acc < -SMOOTH.slowA;
    if (r.braking) {
      // a new braking zone: its entry speed, and whether it comes too soon after the last downshift
      if (this.t - r.brakeT > SHIFT.zoneGapS) { r.zoneV0 = r.v; r.zoneHold = this.t - (r.downT ?? -9) < SHIFT.downSpacingS; }
      r.brakeT = this.t; r.brakeTo = Math.min(bendV, nextSeg?.radius ? bendCap(st.grip, nextSeg.radius) * capMul : Infinity);
    }
    // cornering load: a bend taken near its grip limit squeals (0 on straights)
    if (seg.radius) r.slip = Math.max(r.slip, Math.max(0, Math.min(1, (r.v / bendCap(st.grip, seg.radius) - 0.8) / 0.2)));
    else if (r.zoneDown && this.t - r.brakeT > SHIFT.zoneGapS) r.zoneDown = 0;
    const prevX = r.x;
    r.x += r.v * dt;
    // splits
    let edge = 0;
    for (let i = 0; i < this.track.segments.length; i++) {
      edge += this.track.segments[i].length;
      if (prevX < edge && r.x >= edge && r.splits.length === i) {
        const frac = r.v > 0 ? (edge - prevX) / (r.x - prevX) : 1;
        r.splits.push(this.t + dt * frac);
        (r.splitV ??= []).push(r.v);
      }
    }
    if (r.isPlayer && this.t60 === null && r.v >= 26.8224) this.t60 = this.t + dt; // 1.26: 0-60 mph
    if (r.x >= this.length) {
      const frac = (this.length - prevX) / Math.max(1e-9, r.x - prevX);
      r.finishTime = this.t + dt * frac;
    } else r.peak = Math.max(r.peak, r.v);
  }

  step(dt = RACE.dt) {
    if (this.done) return;
    const boosting = this.player.nitroLeft > 0;
    for (const r of this.racers) this.stepRacer(r, dt);
    if (this.ghost.finishTime === null) this.stepRacer(this.ghost, dt);
    if (this.trapSpeed === null && this.player.x >= this.length - 4) this.trapSpeed = this.player.v;
    if (boosting && this.player.nitroLeft <= 0 && this.boostStart) {
      const p = this.player;
      const metres = p.x - this.ghost.x - this.boostStart.gap;
      this.lastBoostGain = { seconds: p.v > 1 ? metres / p.v : 0, perfect: this.boostStart.perfect };
      this.boostStart = null;
    }
    this.t += dt;
    this.steps++;
    if (this.steps % GHOST_STEPS === 0 && this.player.finishTime === null) this.trace.push(Math.round(this.player.x * 10));
    this.refreshAttempt();
    if (this.racers.every((r) => r.finishTime !== null)) this.done = true;
    else if (this.t >= RACE.safetyCutoffS) {
      this.done = true;
      this.cutoff = true;
    }
  }

  /** Fast-forward to completion (player already finished, or quick race). */
  finish(): RaceOutcome {
    while (!this.done) this.step();
    return this.outcome();
  }

  standings(): Racer[] {
    return [...this.racers].sort((a, b) => {
      if (a.finishTime !== null && b.finishTime !== null) return a.finishTime - b.finishTime;
      if (a.finishTime !== null) return -1;
      if (b.finishTime !== null) return 1;
      return b.x - a.x;
    });
  }

  outcome(): RaceOutcome {
    const st = this.standings();
    const p = this.player;
    const place = st.indexOf(p) + 1;
    let gapText = '';
    if (st.length === 1) {
      gapText = p.finishTime !== null ? `${p.finishTime.toFixed(2)} s` : '';
    } else if (place === 1) {
      const second = st[1];
      if (p.finishTime !== null && second.finishTime !== null) gapText = `${(second.finishTime - p.finishTime).toFixed(gapDigits(second.finishTime - p.finishTime))} s ahead of ${second.name}`;
      else gapText = `${Math.round(p.x - second.x)} m ahead of ${second.name}`;
    } else {
      const first = st[0];
      if (p.finishTime !== null && first.finishTime !== null) gapText = `${(p.finishTime - first.finishTime).toFixed(gapDigits(p.finishTime - first.finishTime))} s behind first`;
      else gapText = `${Math.round(first.x - p.x)} m behind first`;
    }
    const counted = this.shiftLog.filter((s) => s.grade !== 'assist');
    const advice = place === 1 ? null : this.advice(st[place - 2]);
    const out: RaceOutcome = {
      place, standings: st, playerTime: p.finishTime, gapText, perfects: this.perfects, nitroUsed: this.nitroUsed, nitroLeft: this.charges, trapSpeed: this.trapSpeed,
      cutoff: this.cutoff, advice,
      shifts: counted.length, shiftsClean: counted.filter((s) => s.grade === 'clean').length, shiftLog: this.shiftLog.map((s) => ({ ...s })),
      topSpeed: p.peak, shiftLoss: null, boostLoss: null, coach: null,
      eventId: this.setup.eventId, perfectLaunch: this.perfectLaunch(), launchControl: !!p.lc, trace: [...this.trace],
      boosts: this.boostLog.map((b) => ({ t: b.t, v: b.v, perfect: b.perfect })), // 1.17 Car Mastery telemetry
      boostLog: this.boostLog.map((b) => ({ t: b.t, perfect: b.perfect, ...(b.seg !== undefined ? { seg: b.seg } : {}), ...(b.late ? { late: true } : {}), ...(b.ms !== undefined ? { ms: b.ms } : {}) })), // 1.17 telemetry (finish reasons; + 1.26 ms)
      t60: this.t60,
    };
    if (this.setup.analysis !== false && p.finishTime !== null) this.analyse(out, place > 1 ? st[place - 2] : null);
    return out;
  }

  /** A perfect launch: the shift out of first was clean and the player led the field out of the launch segment
   *  (alone on the road, the clean shift is enough; a launch-control car must also have engaged it). */
  perfectLaunch(): boolean {
    const p = this.player;
    const first = this.shiftLog.find((s) => s.grade !== 'assist');
    if (!first || first.into !== 1 || first.grade !== 'clean') return false;
    if (this.hasLaunchControl && !p.lc) return false;
    const mine = p.splits[0];
    if (mine === undefined) return false;
    return this.racers.every((r) => r.isPlayer || r.splits[0] === undefined || r.splits[0] >= mine - 1e-9);
  }

  /** Re-run the same race (same seed, rivals and build) with clean shifts, then also with Perfect boosts. */
  private counterfactual(nitro: 'replay' | 'perfect'): number | null {
    const sim = new RaceSim({ ...this.setup, shift: 'clean', analysis: false, launch: this.player.lc ? 'perfect' : 'none' });
    let k = 0;
    while (!sim.done && sim.player.finishTime === null) {
      if (nitro === 'replay') { while (k < this.nitroTaps.length && this.nitroTaps[k] <= sim.steps) { sim.tapNitro(); k++; } }
      else if (sim.charges > 0 && sim.player.nitroLeft <= 0) {
        const { active } = sim.windowState();
        if (active && !sim.usedWindows.has(active.segIndex)) sim.tapNitro();
      }
      sim.step();
    }
    return sim.player.finishTime;
  }

  /**
   * 1.26 Run It Back: a controlled comparison. Replays this run's own inputs (each shift at the same point, each nitro
   * tap on the same step, same seed, rivals and build) twice: as driven, and with shift `fix` (its index in the shift
   * log) taken clean. Both are replays, so the difference is that one change. `exact`: the as-driven replay finished
   * within 5 ms of the real run (only then may a caller trust the replay's standings).
   */
  whatIfShift(fix: number): WhatIf | null {
    if (this.player.finishTime === null || fix < 0 || fix >= this.shiftLog.length) return null;
    // the fix: as quickly after the green as this run's own clean shifts (their median), else a frame after it shows
    const ages = this.shiftLog.filter((s) => s.grade === 'clean' && s.age !== undefined).map((s) => s.age!).sort((a, b) => a - b);
    const fixAge = ages.length ? ages[Math.floor(ages.length / 2)] : RACE.dt;
    const base = this.replayRun();
    const fixed = this.replayRun(fix, fixAge);
    if (!base || !fixed) return null;
    return { fix, base: base.t, fixed: fixed.t, gain: base.t - fixed.t, exact: Math.abs(base.t - this.player.finishTime) < 0.005, place: fixed.place, field: fixed.field };
  }

  private replayRun(fix?: number, fixAge?: number): { t: number; place: number; field: { id: string; t: number | null }[] } | null {
    const shifts = this.shiftLog.map((s) => ({ ...s }));
    const sim = new RaceSim({ ...this.setup, shift: 'replay', replay: { shifts, fix, fixAge }, analysis: false, launch: this.player.lc ? 'perfect' : 'none' });
    let k = 0;
    while (!sim.done) {
      while (k < this.nitroTaps.length && this.nitroTaps[k] <= sim.steps) { sim.tapNitro(); k++; }
      sim.step();
    }
    const t = sim.player.finishTime;
    if (t === null) return null;
    const st = sim.standings();
    return { t, place: st.indexOf(sim.player) + 1, field: st.map((r) => ({ id: r.id, t: r.finishTime })) };
  }

  private analyse(out: RaceOutcome, ahead: Racer | null) {
    const pt = out.playerTime!;
    const tClean = this.counterfactual('replay');
    const tBest = this.nitroStart > 0 ? this.counterfactual('perfect') : tClean;
    out.shiftLoss = tClean === null ? null : Math.max(0, pt - tClean);
    out.boostLoss = tClean === null || tBest === null ? null : Math.max(0, tClean - tBest);
    // spread the measured shift loss over the shifts in proportion to their extra cost, to name the worst one
    const log = out.shiftLog ?? [];
    const extra = log.filter((s) => s.grade !== 'assist').map((s) => Math.max(0, s.cost));
    const sum = extra.reduce((a, b) => a + b, 0);
    let worst: ShiftRecord | null = null;
    log.forEach((s) => { if (s.grade !== 'assist' && (!worst || s.cost > worst.cost)) worst = s; });
    if (sum > 0 && out.shiftLoss !== null) for (const s of log) s.cost = s.grade === 'assist' ? 0 : (Math.max(0, s.cost) / sum) * out.shiftLoss;
    out.coach = coachFor(out, ahead && ahead.finishTime !== null ? pt - ahead.finishTime : null, worst);
  }

  /** Where did the player lose the most time to the racer directly ahead? */
  private advice(ahead: Racer): RaceOutcome['advice'] {
    const p = this.player;
    let best: RaceOutcome['advice'] = null;
    let prevP = 0;
    let prevA = 0;
    this.track.segments.forEach((seg, i) => {
      const tp = p.splits[i];
      const ta = ahead.splits[i];
      if (tp === undefined || ta === undefined) return;
      const lost = (tp - prevP) - (ta - prevA);
      prevP = tp;
      prevA = ta;
      const family = seg.type === 'launch' ? 'turbo' : seg.radius ? 'tires' : 'engine';
      const label = seg.type === 'launch' ? 'launch' : seg.radius ? 'bend' : seg.type === 'highway' ? 'highway' : 'straight';
      if (!best || lost > best.lost) best = { family, segment: label, lost };
    });
    return best;
  }
}

const GEAR_NAME = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];
const PART_NAME = { engine: 'Engine', tires: 'Tires', turbo: 'Turbo' } as const;

/** 1.26 Run It Back: one controlled comparison (RaceSim.whatIfShift). Times in seconds; `gain` > 0: the clean shift
 *  was quicker. `place` and `field`: the fixed replay's finishing order (player id 'player'). */
export interface WhatIf { fix: number; base: number; fixed: number; gain: number; exact: boolean; place: number; field: { id: string; t: number | null }[] }

/** One actionable reason: the biggest of shifting, boost timing, or the build (when skill would not have closed it). */
export function coachFor(o: RaceOutcome, behind: number | null, worst: ShiftRecord | null): Coach | null {
  const shift = o.shiftLoss ?? 0;
  const boost = o.boostLoss ?? 0;
  const shiftText = () => {
    const w = worst as ShiftRecord | null;
    const gear = w ? GEAR_NAME[w.into] ?? `gear ${w.into + 1}` : '';
    const how = !w ? '' : w.grade === 'missed' ? `you missed the shift into ${gear} and the box shifted on the limiter` : w.grade === 'early' ? `the shift into ${gear} came early and bogged` : w.grade === 'late' ? `the shift into ${gear} came late, on the limiter` : '';
    return `Shifting cost ${shift.toFixed(1)} s${how ? ` — ${how}` : ''}. Tap SHIFT when the light turns green.`;
  };
  const boostText = () => o.perfects === 0 && o.nitroUsed === 0 ? `Unused nitro cost ${boost.toFixed(1)} s. Fire it inside a boost zone for a Perfect boost.`
    : `Boost timing cost ${boost.toFixed(1)} s. Fire nitro inside the boost zone, once per zone, for a Perfect boost.`;
  const buildText = () => o.advice ? `Lost most time on the ${o.advice.segment}: a better ${PART_NAME[o.advice.family]} part helps there.` : 'A stronger build closes this gap.';
  if (o.place === 1) {
    // a win: point at the bigger skill gain if there is a real one
    if (shift >= 0.2 && shift >= boost) return { kind: 'shift', text: shiftText(), lost: shift };
    if (boost >= 0.2) return { kind: 'boost', text: boostText(), lost: boost };
    return null;
  }
  const skill = shift + boost;
  // when clean shifts and Perfect boosts together would not have caught the car ahead, the build is the reason
  if (behind !== null && skill < behind * 0.6 && o.advice) return { kind: 'build', text: buildText(), lost: o.advice.lost };
  if (shift >= 0.12 && shift >= boost) return { kind: 'shift', text: shiftText(), lost: shift };
  if (boost >= 0.12) return { kind: 'boost', text: boostText(), lost: boost };
  return o.advice ? { kind: 'build', text: buildText(), lost: o.advice.lost } : null;
}

/** The speedometer reading for a racer: simulated velocity converted once to mph (the HUD shows exactly this). */
export const speedMph = (r: Racer) => mph(r.v);

/** Quick Race / tests: run with an optional nitro policy and shift policy. */
export type NitroPolicy = 'none' | 'perfect' | 'early' | 'late';
export function runRace(setup: RaceSetup, policy: NitroPolicy = 'none', shift?: ShiftPolicy): RaceOutcome {
  const sim = new RaceSim(shift ? { ...setup, shift } : setup);
  while (!sim.done) {
    if (policy !== 'none' && sim.charges > 0 && sim.player.nitroLeft <= 0 && sim.player.finishTime === null) {
      const { active } = sim.windowState();
      if (policy === 'perfect' && active && !sim.usedWindows.has(active.segIndex)) sim.tapNitro();
      if (policy === 'early' && !active && sim.t > 0.3) sim.tapNitro();
      if (policy === 'late' && !active && sim.windows.some((w) => sim.player.x > w.end && sim.player.x < w.end + 25)) sim.tapNitro();
    }
    sim.step();
  }
  return sim.outcome();
}

export function leanOutcome(o: RaceOutcome): LeanOutcome {
  return {
    place: o.place, playerTime: o.playerTime, gapText: o.gapText, perfects: o.perfects, nitroUsed: o.nitroUsed, nitroLeft: o.nitroLeft, trapSpeed: o.trapSpeed ?? undefined,
    shifts: o.shifts, shiftsClean: o.shiftsClean, topSpeed: o.topSpeed, coach: o.coach ?? null,
    standings: o.standings.map((r) => ({ name: r.name, time: r.finishTime, isPlayer: r.isPlayer })), advice: o.advice,
  };
}

/** Decimals for a finishing gap: a photo finish never reads "0.00 s". */
const gapDigits = (g: number) => (g < 0.01 ? 3 : g < 0.1 ? 2 : 1);
