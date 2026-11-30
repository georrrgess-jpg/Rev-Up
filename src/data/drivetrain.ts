// Rev Up — per-car drivetrain: gearing, tach and the calibration that turns a car's stat line into believable speed.
// Owned by the race workstream (docs/CONTRACTS.md). Car stats (top / accel / grip) are D's tables; this file says
// how each car turns them into motion, how many gears it has, where the green shift band sits on its tach and
// how far its speedometer reads.
import type { CarId } from './tables';

export interface Drivetrain {
  /** Speed at the redline in each gear, as a fraction of the car's calibrated top speed. The last gear is tall
   *  enough that the car runs out of road (drag), not revs; the first is long enough to make a launch. */
  gears: number[];
  /** Tach: idle and redline rpm (display and sound only; the sim works in fractions of the redline). */
  idle: number;
  redline: number;
  /** Green shift band as fractions of the redline. Shifting inside it lands the next gear in the power. */
  band: [number, number];
  /** Seconds the green shift window stays open on every upshift (the window's low edge is set from how fast this
   *  car's needle climbs in that gear, so a quick first gear gets a wider arc and a slow top gear the plain band). */
  windowS?: number;
  /** Seconds on the limiter before the box shifts itself when the player misses (default SHIFT.autoDelay). A quick
   *  sequential box with short gears gives up sooner, so a car with many shifts never piles up misses. */
  autoS?: number;
  /** Engine pull below the power band as a share of peak (default 0.72): a turbo midrange keeps pulling when you
   *  short-shift, a peaky engine bogs. */
  lowPull?: number;
  /** Skill-first: how hard this box punishes a poor (early / late / missed) upshift, × the SHIFT cut and bog (default 1).
   *  Cars with few shifts a race (each one matters) or a tired, crunchy box punish more. */
  poorShift?: number;
  /** Seconds of torque cut for a clean shift (a sequential box is quicker than a tired H-pattern). */
  shiftS: number;
  /** Speedometer full scale (mph). Grows with the car. */
  gaugeMph: number;
  /** Calibration of a car's stat line into the sim's physical units (metres, m/s): the physical top speed is
   *  stats.top × topScale and the low-speed pull stats.accel × accelScale. Tuned so full builds reach the
   *  roster benchmarks (docs/CONTRACTS.md) while races keep their length (~12–25 s). */
  topScale: number;
  accelScale: number;
  /** How the pull fades toward top speed (aero drag against power): higher keeps pulling hard until close to the
   *  top. Default 2. */
  pullExp?: number;
}

/** Display / reference values for the roster at full build (docs/CONTRACTS.md). */
export const BENCHMARK_MPH: Partial<Record<CarId, number>> = {
  junker: 85, beater: 105, hothatch: 130, muscle: 150, tourer: 165, tuner: 140, super: 205, rally: 150, gt: 190, proto: 225, vireo: 230, mako: 240, sovereign: 255, ardent: 200, meridian: 250, tempest: 270,
  kestrelr: 210, // 1.10 Redline (Progression): the Kestrel 1600 R, the lowest top end of the late cars
  wisp: 130, monsoon: 215, // 1.16 Night Shift: the featherweight runs out of top end early; the turbo coupe keeps pulling
  scamp: 98, vandal: 141, stiletto: 255, // 1.17 Car Mastery: a low-geared rally hatch, a launch-first V8, a long-legged long tail
  // 1.23 Supercar Six: the 80s wedge and the hybrid coupe run out before the T10 cars; the W16 is the fastest car in the game
  spectre: 210, raijin: 200, corsair: 245, zephyr: 230, nocturne: 280, vortex: 195,
  // 1.29 Apex: the streamliner takes the top-speed crown from the Nocturne; the rest sit among the T10 flagships
  zenith: 300, obsidian: 260, aurora: 255, tachyon: 250, helion: 265,
};

export const DRIVETRAINS: Record<CarId, Drivetrain> = {
  // Tapeback 1.1: a tired four-speed. Slow shifts, narrow band, it bogs if you short-shift.
  junker: { windowS: 0.5, poorShift: 1.3, gears: [0.36, 0.58, 0.82, 1.3], idle: 850, redline: 6200, band: [0.8, 0.95], shiftS: 0.06, gaugeMph: 100, topScale: 0.925, accelScale: 1.225 },
  // Corsa Rojo: five-speed sedan box, honest and forgiving.
  beater: { windowS: 0.5, gears: [0.3, 0.48, 0.66, 0.86, 1.3], idle: 800, redline: 6500, band: [0.78, 0.95], shiftS: 0.055, gaugeMph: 120, topScale: 1.075, accelScale: 0.95 },
  // Vexa GTi: short-geared five-speed that wants to live near the limiter.
  hothatch: { windowS: 0.5, gears: [0.29, 0.46, 0.63, 0.82, 1.3], idle: 900, redline: 7400, band: [0.82, 0.96], shiftS: 0.045, gaugeMph: 150, topScale: 1.225, accelScale: 0.875 },
  // Ironhorse 455: big V8, long gears, low redline. Fewer shifts, each one matters.
  muscle: { poorShift: 1.4, gears: [0.33, 0.54, 0.77, 1.3], idle: 700, redline: 5800, band: [0.76, 0.94], shiftS: 0.06, gaugeMph: 170, topScale: 1.225, accelScale: 0.9 },
  // Altamar GT: long-legged five-speed grand tourer, tall top gear.
  tourer: { gears: [0.3, 0.47, 0.65, 0.86, 1.3], idle: 750, redline: 6800, band: [0.78, 0.95], shiftS: 0.045, gaugeMph: 190, topScale: 1.1, accelScale: 0.95, pullExp: 2.5 },
  // Kestrel 1600: a screaming four that lives high on the tach; a narrow band, quick shifts.
  tuner: { poorShift: 1.2, gears: [0.44, 0.66, 0.86, 1.3], idle: 1100, redline: 9000, band: [0.86, 0.97], shiftS: 0.035, gaugeMph: 160, topScale: 0.925, accelScale: 1.175 },
  // Lumen RS: six-speed dual clutch; quick shifts, wide band.
  super: { poorShift: 0.85, gears: [0.28, 0.43, 0.58, 0.74, 0.92, 1.3], idle: 1000, redline: 9200, band: [0.8, 0.96], shiftS: 0.025, gaugeMph: 240, topScale: 1.625, accelScale: 0.8 },
  // Corvo Rally: five-speed AWD gearing; quick to its (modest) top speed.
  rally: { gears: [0.36, 0.56, 0.76, 0.96, 1.3], idle: 950, redline: 7800, band: [0.8, 0.95], shiftS: 0.035, gaugeMph: 170, topScale: 1.08, accelScale: 0.95, pullExp: 3 },
  // Strata GTR: five-speed sequential endurance box.
  gt: { poorShift: 1.15, gears: [0.32, 0.5, 0.67, 0.84, 1.3], idle: 1000, redline: 8600, band: [0.82, 0.96], shiftS: 0.025, gaugeMph: 220, topScale: 1.2, accelScale: 0.8, pullExp: 2.5 },
  // Halcyon X: six-speed paddle box with the narrowest band in the game — the hardest car to master.
  proto: { gears: [0.3, 0.48, 0.64, 0.79, 0.93, 1.3], idle: 1200, redline: 11000, band: [0.88, 0.97], shiftS: 0.02, gaugeMph: 260, topScale: 1.29, accelScale: 0.8, pullExp: 2.6 },
  // 1.8 supercars (placeholders; the progression and racing agents tune these).
  // Vireo 9R: a light, screaming V10 with short, close gears: the needle flies, the band sits high on the tach, shifts
  // come thick and fast and the box is quick to cover a miss (short limiter grace) — rewards a sharp thumb.
  vireo: { gears: [0.25, 0.37, 0.49, 0.61, 0.74, 0.88, 1.3], idle: 1400, redline: 11400, band: [0.86, 0.975], shiftS: 0.016, autoS: 0.3, lowPull: 0.82, gaugeMph: 260, topScale: 1.22, accelScale: 0.82, pullExp: 2.5 },
  // Mako TT: twin-turbo V8 with a fat midrange: the widest band of the supercars and pull well below it, so a short
  // shift barely hurts and it shoves hard out of every corner; a lower redline and wider-spaced gears.
  mako: { gears: [0.31, 0.49, 0.65, 0.8, 0.94, 1.3], idle: 900, redline: 7800, band: [0.68, 0.95], shiftS: 0.025, lowPull: 0.9, gaugeMph: 270, topScale: 1.3, accelScale: 1.12, pullExp: 2.3 },
  // Sovereign: the long-legged flagship V12 hybrid: six tall gears that each pull for a long time (fewer shifts, each
  // one worth more), the highest top speed in the game and the biggest speedometer.
  sovereign: { gears: [0.33, 0.5, 0.66, 0.81, 0.95, 1.3], idle: 900, redline: 8800, band: [0.8, 0.96], shiftS: 0.018, gaugeMph: 290, topScale: 1.34, accelScale: 0.95, pullExp: 2.7 },
  // 1.9 Circuit supercars (gearing: the Racing workstream; Progression may tune only topScale / accelScale).
  // Ardent Spyder: a featherweight track car with a screaming naturally aspirated four. Six short, close gears and a
  // 10,200 rpm redline: the needle flies and a shift comes every second or so. Peaky (it bogs if you short-shift:
  // lowPull 0.66), the quickest box on a miss after the Vireo, and light enough to keep pulling hard to its top.
  ardent: { gears: [0.3, 0.43, 0.56, 0.69, 0.83, 1.26], idle: 1300, redline: 10200, band: [0.86, 0.975], windowS: 0.45, shiftS: 0.016, autoS: 0.32, lowPull: 0.66, gaugeMph: 220, topScale: 1.08, accelScale: 1.05, pullExp: 2.3 },
  // Meridian LT: a long-tail highway car with a big-torque V8. Five tall gears (first runs to over 90 mph), a low
  // redline and a wide band; strong pull below it (lowPull 0.86), so few shifts that each carry a lot of speed, and a
  // long top end (pullExp 3.4: the pull barely fades until the very top) that keeps pulling on a kilometre of
  // causeway, where it beats the Mako and the Sovereign; it still loses the Grand Riviera and the Port Sprint to them.
  meridian: { gears: [0.37, 0.58, 0.78, 0.98, 1.35], idle: 800, redline: 7400, band: [0.76, 0.95], windowS: 0.5, shiftS: 0.022, lowPull: 0.86, gaugeMph: 290, topScale: 1.52, accelScale: 0.85, pullExp: 4 },
  // Tempest E4: four electric motors and a three-speed box (two shifts a race): full torque from zero rpm (lowPull 1),
  // a 15,500 rpm motor redline, the quickest shifts in the game and a wide green. Its signature is launch control
  // (data/circuit.ts LAUNCH_CONTROL): tap LAUNCH on GO for more traction and pull through the launch segment.
  tempest: { poorShift: 2, gears: [0.45, 0.78, 1.32], idle: 600, redline: 15500, band: [0.8, 0.97], windowS: 0.55, shiftS: 0.012, lowPull: 1, gaugeMph: 300, topScale: 1.4, accelScale: 0.9, pullExp: 2.6 },
  // ---- 1.10 Redline (Progression workstream, clearly marked; the Racing workstream may retune the gearing): the
  // Kestrel 1600 R. The Kestrel's screaming four, rebuilt: six short, close gears and a 10,500 rpm redline, peaky
  // (bogs if you short-shift), a quick sequential box. Top speed is deliberately the lowest of the late cars.
  kestrelr: { gears: [0.33, 0.47, 0.6, 0.73, 0.87, 1.28], idle: 1200, redline: 10500, band: [0.86, 0.975], windowS: 0.45, shiftS: 0.016, autoS: 0.32, lowPull: 0.7, gaugeMph: 220, topScale: 1.1, accelScale: 0.95, pullExp: 2.3 },
  // ---- end 1.10 Redline
  // ---- 1.17 Car Mastery (new cars). Scamp R: a little rally four on six short, close gears and a quick dog box: a
  // shift about every second, cheap when clean (shiftS 0.016), a short limiter grace (autoS 0.3), and it bogs if you
  // short-shift (lowPull 0.7); a low top end (~100 mph). Vandal SS: a big lumpy V8 on four long gears with the widest,
  // lowest band of its tier and pull everywhere below it (lowPull 0.95); accelScale 1.8 lifts its pull and its launch
  // traction alike (the hardest launch of its tier), while pullExp 1.2 fades it early (a tired top end, ~140 mph).
  // Stiletto LT: a flat-plane V12 on five tall, close-ratio gears (first runs past 100 mph): a narrow, high band, an
  // unforgiving box on a poor shift (poorShift 2, like the Tempest's) and a long, slow-fading top end (pullExp 3.6):
  // precise shifts at speed win long courses.
  scamp: { poorShift: 1.15, gears: [0.34, 0.48, 0.61, 0.73, 0.86, 1.3], idle: 1100, redline: 8600, band: [0.8, 0.96], windowS: 0.45, shiftS: 0.016, autoS: 0.3, lowPull: 0.7, gaugeMph: 120, topScale: 0.82, accelScale: 1.15, pullExp: 2.2 },
  vandal: { gears: [0.34, 0.56, 0.8, 1.3], idle: 750, redline: 6400, band: [0.62, 0.93], shiftS: 0.04, lowPull: 0.95, gaugeMph: 160, topScale: 0.97, accelScale: 1.8, pullExp: 1.2 },
  stiletto: { poorShift: 2, gears: [0.36, 0.45, 0.54, 0.66, 1.3], idle: 1200, redline: 9600, band: [0.87, 0.975], windowS: 0.42, shiftS: 0.016, lowPull: 0.72, gaugeMph: 280, topScale: 1.6, accelScale: 0.9, pullExp: 3.6 },
  // ---- 1.23 Supercar Six (CARSYS; stat lines and calibration tuned together with the race sim at factory builds and
  // Uprated to T15: tests/supercar-six.test.ts). Spectre 88: a twin-turbo V8 on a gated five-speed with real turbo lag
  // (lowPull 0.4: almost nothing below the band, so a short shift falls off the boost and bogs, poorShift 1.9) and a
  // long surge once it spools (pullExp 3.9); slower 1980s shifts. Raijin RZ: a hybrid twin-turbo V6 on a six-speed dual
  // clutch with all-wheel drive: the motors fill the lag (lowPull 1, a wide band), a high accelScale lifts its pull and
  // its launch traction alike (the hardest launch of its tier), and pullExp 1.6 fades it early (a modest top end).
  // Corsair SV12: a naturally aspirated V12 to 9,600 rpm on seven close gears: a high, narrow band, peaky (lowPull
  // 0.69), quick shifts and a short limiter grace — it wants the limiter. Zephyr E-One: two motor speeds (one shift a
  // race, so a poor one costs double: poorShift 2.2), full torque from zero (lowPull 1), an 18,000 rpm motor and a pull
  // that fades near the top (pullExp 1.5). Nocturne GT: a quad-turbo W16 on seven gears with a towering top gear,
  // a low 7,100 rpm redline, strong pull everywhere and the longest top end (pullExp 5.6): the top-speed king. Vortex
  // RS: a race V10 on six short, close gears and a dog box (shiftS 0.012, autoS 0.28): the needle flies; peaky, grip
  // decides its races, the lowest top end of the T10 cars.
  spectre: { poorShift: 1.9, gears: [0.32, 0.5, 0.67, 0.84, 1.3], idle: 950, redline: 7800, band: [0.78, 0.95], windowS: 0.48, shiftS: 0.034, lowPull: 0.4, gaugeMph: 280, topScale: 1.25, accelScale: 1.25, pullExp: 3.9 },
  raijin: { gears: [0.3, 0.45, 0.6, 0.74, 0.88, 1.3], idle: 1000, redline: 8800, band: [0.7, 0.96], windowS: 0.5, shiftS: 0.014, lowPull: 1, gaugeMph: 260, topScale: 1.25, accelScale: 1.38, pullExp: 1.6 },
  corsair: { poorShift: 1.2, gears: [0.26, 0.37, 0.48, 0.6, 0.72, 0.86, 1.3], idle: 1100, redline: 9600, band: [0.87, 0.98], windowS: 0.42, shiftS: 0.015, autoS: 0.3, lowPull: 0.689, gaugeMph: 300, topScale: 1.28, accelScale: 0.938, pullExp: 2.9 },
  zephyr: { poorShift: 2.2, gears: [0.62, 1.32], idle: 500, redline: 18000, band: [0.78, 0.97], windowS: 0.6, shiftS: 0.01, lowPull: 1, gaugeMph: 280, topScale: 1.17, accelScale: 0.943, pullExp: 1.5 },
  nocturne: { gears: [0.28, 0.39, 0.5, 0.6, 0.7, 0.84, 1.34], idle: 800, redline: 7100, band: [0.74, 0.95], windowS: 0.5, shiftS: 0.02, lowPull: 0.992, gaugeMph: 340, topScale: 1.3, accelScale: 0.9, pullExp: 5.6 },
  vortex: { gears: [0.27, 0.39, 0.51, 0.63, 0.76, 1.22], idle: 1500, redline: 10500, band: [0.86, 0.975], windowS: 0.44, shiftS: 0.012, autoS: 0.28, lowPull: 0.572, gaugeMph: 260, topScale: 1.03, accelScale: 0.95, pullExp: 2.8 },
  // ---- 1.29 Apex (CARS; tuned with the race sim at T10 and Uprated to T15: tests/apex-cars.test.ts). Zenith LS-1: a
  // streamliner on six gears (a towering sixth) with the least drag in the game (pullExp 6: it keeps pulling almost to its top) and
  // the highest top speed, but a modest pull (accelScale) and launch, so it needs a long road to get there. Obsidian
  // F-7: a twin-turbo V8 with lag (lowPull 0.6) on six close gears; its edge is the afterburner (CARS perfectMul: the
  // strongest Perfect boost in the game). Aurora H2: fuel-cell motors on a four-speed: full torque (lowPull 1), the
  // widest band of the T10 cars, a soft penalty for a poor shift and a long top end for fast sweepers. Tachyon AX-1: a hybrid V8 on seven quick dog-box
  // gears, a high, narrow band and a long, slow-fading pull (the flaps lie flat on the straights). Helion Sixteen: a
  // naturally aspirated V16 on five long gears: a low redline and strong pull below the band (lowPull 0.9): the hardest
  // roll-on (60–150 mph) of the combustion T10 cars, fading early at the top (pullExp 2.2).
  zenith: { gears: [0.27, 0.37, 0.46, 0.545, 0.7, 1.36], idle: 900, redline: 8200, band: [0.74, 0.97], windowS: 0.62, shiftS: 0.018, lowPull: 0.8, gaugeMph: 360, topScale: 1.33, accelScale: 0.88, pullExp: 6.2 },
  obsidian: { poorShift: 1.3, gears: [0.29, 0.44, 0.59, 0.73, 0.87, 1.3], idle: 1000, redline: 9000, band: [0.82, 0.97], windowS: 0.46, shiftS: 0.014, lowPull: 0.76, gaugeMph: 320, topScale: 1.32, accelScale: 0.89, pullExp: 2.4 },
  aurora: { poorShift: 0.8, gears: [0.4, 0.62, 0.86, 1.32], idle: 500, redline: 16000, band: [0.7, 0.97], windowS: 0.6, shiftS: 0.01, lowPull: 1, gaugeMph: 310, topScale: 1.27, accelScale: 0.86, pullExp: 3.7 },
  tachyon: { poorShift: 1.2, gears: [0.27, 0.38, 0.49, 0.6, 0.72, 0.86, 1.3], idle: 1100, redline: 10000, band: [0.84, 0.975], windowS: 0.44, shiftS: 0.012, autoS: 0.3, lowPull: 0.52, gaugeMph: 320, topScale: 1.23, accelScale: 0.84, pullExp: 3.8 },
  helion: { poorShift: 1.3, gears: [0.36, 0.56, 0.76, 0.98, 1.34], idle: 700, redline: 7000, band: [0.7, 0.95], windowS: 0.52, shiftS: 0.022, lowPull: 0.9, gaugeMph: 330, topScale: 1.39, accelScale: 1.02, pullExp: 2.2 },
  // ---- 1.16 Night Shift (content): the Wisp S, a featherweight with a screaming little four: six short, close gears,
  // a 9,800 rpm redline and a high, narrow band; light enough that grip, not power, decides its corners (~130 mph flat
  // out). The Monsoon GT-T, a wide turbo six: a low redline, the widest band of its tier and strong pull below it
  // (lowPull 0.85), and a long, slow-fading top end (pullExp 3.1) that keeps pulling down a long straight.
  wisp: { gears: [0.34, 0.5, 0.64, 0.78, 0.92, 1.28], idle: 1300, redline: 9800, band: [0.84, 0.97], shiftS: 0.02, gaugeMph: 160, topScale: 1.0, accelScale: 1.0, pullExp: 2.2 },
  monsoon: { gears: [0.3, 0.47, 0.63, 0.78, 0.93, 1.3], idle: 900, redline: 7600, band: [0.66, 0.94], shiftS: 0.025, lowPull: 0.85, gaugeMph: 240, topScale: 1.34, accelScale: 1.05, pullExp: 3.1 },
  // Legacy placeholder id kept for old data.
  hyper: { gears: [0.25, 0.38, 0.5, 0.62, 0.75, 0.9, 1.3], idle: 1000, redline: 9200, band: [0.8, 0.96], shiftS: 0.025, gaugeMph: 260, topScale: 1.625, accelScale: 0.8 },
};

/**
 * Skill-first: gearbox setups (an experiment the race sim supports; see tests/skill-first.test.ts). A setup scales the
 * player's green window (seconds), the clean shift's torque cut and the penalty of a poor shift. `standard` is the game
 * as it ships; nothing in the save picks another one yet (no part or tune carries it).
 */
export interface GearboxSetup { label: string; window: number; shift: number; poor: number }
export const GEARBOX_SETUPS = {
  /** A wider green and a softer penalty for a poor shift; slower clean shifts. */
  forgiving: { label: 'Forgiving', window: 1.35, shift: 1.6, poor: 0.75 },
  standard: { label: 'Standard', window: 1, shift: 1, poor: 1 },
  /** A narrower green (never under SHIFT.minWindowS) and a harder penalty; quicker clean shifts. */
  performance: { label: 'Performance', window: 0.8, shift: 0.5, poor: 1.25 },
} satisfies Record<string, GearboxSetup>;
export type GearboxId = keyof typeof GEARBOX_SETUPS;

export const drivetrainFor = (car: CarId): Drivetrain => DRIVETRAINS[car] ?? DRIVETRAINS.beater;
