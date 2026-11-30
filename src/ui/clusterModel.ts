// The race cluster's model (race workstream, 1.10 Redline): per-car dressing, the speedometer range, the shift-window
// marker (shape and words, from the one shift attempt a SHIFT tap is judged on) and the acceleration sweep. Pure: no
// DOM, so the rules are unit-tested (tests/race-cluster.test.ts); src/ui/raceGauge.ts draws them.
import type { CarId } from '../data/tables';
import { RACE, carById } from '../data/tables';
import { drivetrainFor } from '../data/drivetrain';
import { mph as toMph } from '../core/units';
import type { RacerStats, ShiftAttempt } from '../core/race';

export type ShiftCue = 'off' | 'soon' | 'green' | 'late';
/** The acceleration sweep shows the speed gained over this many seconds. */
export const GAIN_S = 0.6;


export type ClusterTier = 'starter' | 'sport' | 'pro' | 'flagship';
/** 1.19 Instrument Clusters: the instrument's shape. `dial` a round 240° tach with the digital speed inside it (pods for
 *  sub-gauges at its lower shoulders), `bar` a JDM-style rising bar tach over a digital readout, `screen` a motorsport
 *  display (light strip on top, rpm bar, big gear). The shift cue is drawn the same way on all three. */
export type ClusterLayout = 'dial' | 'bar' | 'screen';
/** Bezel / housing material. */
export type ClusterMaterial = 'worn' | 'satin' | 'chrome' | 'black' | 'carbon' | 'gold' | 'titanium' | 'glass';
/** How the tach reads engine speed: a needle, lit LED segments, or a filled bar. */
export type TachKind = 'needle' | 'led' | 'bar';
/** A sub-gauge or extra the car's cluster carries. */
export type ClusterExtra = 'none' | 'speedo' | 'boost' | 'boost2' | 'hybrid' | 'power' | 'toggles' | 'chrono' | 'hicam';
/** The speed readout's digits: `drum` mechanical odometer cells, `lcd` slanted segment digits with ghost 8s, `plain`. */
export type DigitStyle = 'plain' | 'drum' | 'lcd' | 'thin';
export interface ClusterStyle {
  tier: ClusterTier;
  /** Per-car accent (bezel, speed sweep, gear box). */
  accent: string;
  /** Face name shown small under the mph ("RPM ×1000" on sport and up). */
  face: 'plain' | 'numerals' | 'led' | 'gold' | 'volt';
  /** 1.19: the car's own instrument (one id per design). */
  design: string;
  /** Short description of the instrument (dev sheet, README). */
  name: string;
  layout: ClusterLayout;
  bezel: ClusterMaterial;
  /** Dial face: centre and edge colours (a radial gradient), and whether it is a light face (dark ink). */
  dial: [string, string];
  light: boolean;
  /** Numerals and ticks; the backlight glow behind them. */
  ink: string;
  glow: string;
  needle: string;
  tach: TachKind;
  /** Shift-light lamps in the strip (they build toward the window). */
  lamps: number;
  /** Minor graduations between two majors (1000 rpm apart; 2000 on very high-revving motors). */
  minor: number;
  extra: ClusterExtra;
  digits: DigitStyle;
  /** Small lettering on the face. */
  badge: string;
  /** Lens damage (the Tapeback's cracked glass). */
  cracked?: boolean;
  /** Guilloché engraving on the face (the Sovereign). */
  guilloche?: boolean;
  /** Tach labelled for an electric motor (×1000 rpm reads "MOTOR"). */
  motor?: boolean;
}

/** Each car's instrument, in its own colours (paint, trim and accent). Unlisted cars get the sport dial. */
type Design = Omit<ClusterStyle, 'tier' | 'accent' | 'face'>;
const D = (d: Partial<Design> & Pick<Design, 'design' | 'name'>): Design => ({
  layout: 'dial', bezel: 'satin', dial: ['#1a1e25', '#07090c'], light: false, ink: '#e9eef5', glow: '#9fd8ff', needle: '#ff5a3c',
  tach: 'needle', lamps: 5, minor: 1, extra: 'none', digits: 'plain', badge: '', ...d,
});
export const DESIGNS: Partial<Record<CarId, Design>> = {
  junker: D({ design: 'tapeback', name: 'Worn analogue dial, cracked lens, odometer-drum speed', bezel: 'worn', dial: ['#2a241a', '#0e0b07'], ink: '#e8d9a8', glow: '#ffb347', needle: '#ff8a2a', lamps: 3, digits: 'drum', badge: 'TAPEBACK', cracked: true }),
  beater: D({ design: 'corsa', name: 'Plain sedan dial with a red needle', bezel: 'satin', dial: ['#1d1f24', '#090a0c'], ink: '#f2efe8', glow: '#ffd9c2', needle: '#e8432f', lamps: 5, badge: 'ROJO' }),
  hothatch: D({ design: 'vexa', name: 'JDM red digital bar tach', layout: 'bar', bezel: 'black', dial: ['#14080a', '#050203'], ink: '#ffd6d6', glow: '#ff3b3b', needle: '#ffffff', tach: 'bar', lamps: 0, digits: 'lcd', badge: 'GTi' }),
  tuner: D({ design: 'kestrel', name: 'JDM yellow bar tach with a HI-CAM lamp', layout: 'bar', bezel: 'black', dial: ['#121008', '#040302'], ink: '#fff2b8', glow: '#ffd23f', needle: '#ffffff', tach: 'bar', lamps: 0, extra: 'hicam', digits: 'lcd', badge: '1600' }),
  kestrelr: D({ design: 'kestrel-r', name: 'Carbon JDM red bar tach with a HI-CAM lamp', layout: 'bar', bezel: 'carbon', dial: ['#150709', '#050203'], ink: '#ffe0e2', glow: '#ff2a3a', needle: '#ffffff', tach: 'bar', lamps: 0, extra: 'hicam', digits: 'lcd', badge: '1600 R' }),
  muscle: D({ design: 'ironhorse', name: 'Big chrome-ringed analogue with a sweeping needle', bezel: 'chrome', dial: ['#15171b', '#030405'], ink: '#ffffff', glow: '#ffe2c4', needle: '#ff8f3a', lamps: 5, minor: 4, badge: '455' }),
  vandal: D({ design: 'vandal', name: 'Black-chrome analogue with gold stripes and needle', bezel: 'black', dial: ['#18171a', '#040405'], ink: '#f6e7c2', glow: '#ffbf3a', needle: '#e8b23a', lamps: 5, minor: 4, badge: 'SS' }),
  tourer: D({ design: 'altamar', name: 'Classic GT twin-dial: tach with a nested speedometer', bezel: 'chrome', dial: ['#123131', '#051112'], ink: '#efe0bd', glow: '#5fd7c8', needle: '#f4f1e6', lamps: 5, minor: 4, extra: 'speedo', badge: 'ALTAMAR' }),
  gt: D({ design: 'strata', name: 'Endurance twin-dial on carbon', bezel: 'carbon', dial: ['#1b1d21', '#060708'], ink: '#ffffff', glow: '#ff6b6b', needle: '#ff2d3a', lamps: 7, minor: 4, extra: 'speedo', badge: 'GTR' }),
  rally: D({ design: 'corvo', name: 'Stage-rally display with a big shift light', layout: 'screen', bezel: 'black', dial: ['#14161a', '#08090b'], ink: '#ffe58a', glow: '#f5c518', needle: '#ffffff', tach: 'bar', lamps: 8, digits: 'lcd', badge: 'STAGE' }),
  scamp: D({ design: 'scamp', name: 'Rally-hatch display with a roof-bar shift light', layout: 'screen', bezel: 'black', dial: ['#17110f', '#080505'], ink: '#ffd9cf', glow: '#ff6a4d', needle: '#ffffff', tach: 'bar', lamps: 6, digits: 'lcd', badge: 'R' }),
  wisp: D({ design: 'wisp', name: 'Featherweight bubble dial in mint', bezel: 'satin', dial: ['#102018', '#040906'], ink: '#d9fff0', glow: '#9fe0c0', needle: '#9fe0c0', lamps: 5, minor: 2, badge: 'S' }),
  monsoon: D({ design: 'monsoon', name: 'Turbo coupe dial with a boost pod', bezel: 'satin', dial: ['#18223a', '#060a14'], ink: '#ffe6b0', glow: '#f2b134', needle: '#f2b134', lamps: 5, minor: 2, extra: 'boost', badge: 'GT-T' }),
  super: D({ design: 'lumen', name: 'Sweeping LED arc', bezel: 'black', dial: ['#1a1430', '#06040e'], ink: '#e6dcff', glow: '#b98cff', needle: '#ffffff', tach: 'led', lamps: 7, badge: 'RS' }),
  proto: D({ design: 'halcyon', name: 'Hybrid motorsport display with an ERS battery bar', layout: 'screen', bezel: 'carbon', dial: ['#0b1a22', '#03080b'], ink: '#d4fff7', glow: '#36f0d0', needle: '#ffffff', tach: 'bar', lamps: 10, extra: 'hybrid', digits: 'lcd', badge: 'HYBRID' }),
  vireo: D({ design: 'vireo', name: 'F1-style LED strip and a central digital gear', layout: 'screen', bezel: 'carbon', dial: ['#120d0c', '#050303'], ink: '#fff1ec', glow: '#e23c2e', needle: '#ffffff', tach: 'bar', lamps: 15, digits: 'lcd', badge: 'V10' }),
  mako: D({ design: 'mako', name: 'Twin-turbo dial with two boost pods', bezel: 'carbon', dial: ['#18241f', '#050806'], ink: '#eaffb8', glow: '#c7f23a', needle: '#c7f23a', tach: 'led', lamps: 7, minor: 2, extra: 'boost2', badge: 'TWIN TURBO' }),
  meridian: D({ design: 'meridian', name: 'Highway glass cockpit', layout: 'screen', bezel: 'glass', dial: ['#0d1d3c', '#040a18'], ink: '#e8f2ff', glow: '#7cc8ff', needle: '#ffffff', tach: 'bar', lamps: 7, digits: 'thin', badge: 'LT' }),
  sovereign: D({ design: 'sovereign', name: 'Gold guilloché chronograph with a jewelled needle', bezel: 'gold', dial: ['#21190c', '#090603'], ink: '#ffe9b0', glow: '#f3cf7a', needle: '#f3cf7a', tach: 'needle', lamps: 5, minor: 4, extra: 'chrono', badge: 'SOVEREIGN', guilloche: true }),
  tempest: D({ design: 'tempest', name: 'Volt display: motor ring and a power/regen meter', bezel: 'glass', dial: ['#071820', '#020608'], ink: '#d8fbff', glow: '#5ef2ff', needle: '#ffffff', tach: 'led', lamps: 5, minor: 1, extra: 'power', digits: 'thin', badge: 'E4', motor: true }),
  stiletto: D({ design: 'stiletto', name: 'Precision instrument with a razor needle', bezel: 'titanium', dial: ['#f4f5f8', '#c9ccd6'], light: true, ink: '#15121f', glow: '#a77bff', needle: '#7a3cf0', lamps: 5, minor: 4, digits: 'thin', badge: 'LT' }),
  // 1.23 Supercar Six: six bespoke instruments
  spectre: D({ design: 'spectre', name: '1980s digital dash: a tri-colour LCD bar graph and a TURBO lamp', layout: 'bar', bezel: 'black', dial: ['#07130f', '#020605'], ink: '#a8ffbf', glow: '#3dff7a', needle: '#ffffff', tach: 'bar', lamps: 0, extra: 'boost', digits: 'lcd', badge: '88' }),
  raijin: D({ design: 'raijin', name: 'Glowing JDM tach: a white-lit dial in a red halo, with a hybrid charge bar', bezel: 'black', dial: ['#1b1e24', '#050608'], ink: '#ffffff', glow: '#ff2a3a', needle: '#ff2a3a', tach: 'needle', lamps: 5, minor: 2, extra: 'hybrid', badge: 'RZ' }),
  corsair: D({ design: 'corsair', name: 'Aircraft-style hex display: a honeycomb screen and hexagonal lamps', layout: 'screen', bezel: 'titanium', dial: ['#0c140a', '#030603'], ink: '#dcffb8', glow: '#9dff3a', needle: '#ffffff', tach: 'led', lamps: 9, digits: 'lcd', badge: 'SV12' }),
  zephyr: D({ design: 'zephyr', name: 'Minimal EV power meter on an ice-white face', bezel: 'glass', dial: ['#f6fbff', '#d2e5ef'], light: true, ink: '#0d2a36', glow: '#16c8e0', needle: '#0fb4cc', tach: 'needle', lamps: 3, minor: 1, extra: 'power', digits: 'thin', badge: 'E-ONE', motor: true }),
  nocturne: D({ design: 'nocturne', name: 'Black-and-gold chronograph with applied gold indices', bezel: 'black', dial: ['#15151b', '#040406'], ink: '#ead08a', glow: '#c9a24a', needle: '#ead08a', tach: 'needle', lamps: 5, minor: 4, extra: 'chrono', digits: 'thin', badge: 'NOCTURNE' }),
  vortex: D({ design: 'vortex', name: 'Race steering-wheel display: a lamp bar, rotary knobs and paddles', layout: 'screen', bezel: 'black', dial: ['#0e0f11', '#040405'], ink: '#ffe4d2', glow: '#ff6a13', needle: '#ffffff', tach: 'bar', lamps: 12, digits: 'lcd', badge: 'RS' }),
  // 1.29 Apex: five bespoke instruments
  zenith: D({ design: 'zenith', name: 'Land-speed record display: a long horizontal speed tape over a cobalt bar tach', layout: 'bar', bezel: 'titanium', dial: ['#0a1022', '#02040a'], ink: '#dfe8ff', glow: '#2349ff', needle: '#ffffff', tach: 'bar', lamps: 0, extra: 'speedo', digits: 'thin', badge: 'LS-1' }),
  obsidian: D({ design: 'obsidian', name: 'Fighter HUD: green-on-black glass with an afterburner lamp strip', layout: 'screen', bezel: 'black', dial: ['#06100a', '#020503'], ink: '#9cffb4', glow: '#ff4d2e', needle: '#9cffb4', tach: 'led', lamps: 8, extra: 'boost', digits: 'lcd', badge: 'F-7' }),
  aurora: D({ design: 'aurora', name: 'Pearl fuel-cell dial with a hydrogen power ring', bezel: 'glass', dial: ['#f2f6f4', '#cfe0da'], light: true, ink: '#12302a', glow: '#3fe0b0', needle: '#a070ff', tach: 'needle', lamps: 4, minor: 1, extra: 'power', digits: 'thin', badge: 'H2', motor: true }),
  tachyon: D({ design: 'tachyon', name: 'Active-aero race display: an LED arc with a hybrid deploy bar', layout: 'screen', bezel: 'carbon', dial: ['#12100a', '#050403'], ink: '#fff4c0', glow: '#ffd21a', needle: '#ffffff', tach: 'bar', lamps: 11, extra: 'hybrid', digits: 'lcd', badge: 'AX-1' }),
  helion: D({ design: 'helion', name: 'Art-deco ivory dial with chrome rings and a sweeping needle', bezel: 'chrome', dial: ['#efe8d6', '#d4c8a8'], light: true, ink: '#1a2238', glow: '#e9c98a', needle: '#24385a', tach: 'needle', lamps: 5, minor: 4, extra: 'speedo', digits: 'thin', badge: 'SIXTEEN' }),
  ardent: D({ design: 'ardent', name: 'Open-top classic with NOS toggle switches', bezel: 'chrome', dial: ['#f3ead4', '#d8ccae'], light: true, ink: '#1d1a14', glow: '#f26a1b', needle: '#f26a1b', lamps: 5, minor: 2, extra: 'toggles', badge: 'SPYDER' }),
};

const ACCENT: Partial<Record<CarId, string>> = {
  junker: '#ffb347', beater: '#ffb347', hothatch: '#ff6b6b',
  muscle: '#ff8f3a', tourer: '#5fd7c8', tuner: '#ffd23f', rally: '#7fe08a',
  super: '#b98cff', gt: '#4fb8ff', proto: '#ff4fd8', vireo: '#9dff5c', mako: '#ff7a45', ardent: '#ffcf5c', meridian: '#7cc8ff',
  sovereign: '#f3cf7a', tempest: '#5ef2ff',
  wisp: '#9fe0c0', monsoon: '#f2b134', // 1.16
  scamp: '#ff6a4d', vandal: '#ffbf3a', stiletto: '#a77bff', // 1.17 (new cars)
  spectre: '#3dff7a', raijin: '#ff2a3a', corsair: '#9dff3a', zephyr: '#16c8e0', nocturne: '#e8c877', vortex: '#ff6a13', // 1.23
  zenith: '#4a6bff', obsidian: '#ff4d2e', aurora: '#3fe0b0', tachyon: '#ffd21a', helion: '#e9c98a', // 1.29 Apex
};
const TIER: Partial<Record<CarId, ClusterTier>> = {
  junker: 'starter', beater: 'starter', hothatch: 'starter',
  muscle: 'sport', tourer: 'sport', tuner: 'sport', rally: 'sport',
  super: 'pro', gt: 'pro', proto: 'pro', vireo: 'pro', mako: 'pro', ardent: 'pro', meridian: 'pro',
  sovereign: 'flagship', tempest: 'flagship',
  wisp: 'sport', monsoon: 'pro', // 1.16
  scamp: 'starter', vandal: 'sport', stiletto: 'pro', // 1.17 (new cars)
  spectre: 'pro', raijin: 'pro', corsair: 'flagship', zephyr: 'flagship', nocturne: 'flagship', vortex: 'flagship', // 1.23 Supercar Six
  zenith: 'flagship', obsidian: 'flagship', aurora: 'flagship', tachyon: 'flagship', helion: 'flagship', // 1.29 Apex
};

/** How a car's cluster is dressed: its tier, accent and (1.19) its own instrument design. */
export function clusterStyle(car: CarId): ClusterStyle {
  const tier = TIER[car] ?? 'sport';
  const face: ClusterStyle['face'] = car === 'sovereign' ? 'gold' : car === 'tempest' ? 'volt' : tier === 'starter' ? 'plain' : tier === 'sport' ? 'numerals' : 'led';
  const d = DESIGNS[car] ?? D({ design: 'sport', name: 'Sport dial' });
  return { tier, accent: ACCENT[car] ?? '#8fd3ff', face, ...d };
}

// ---------------------------------------------------------------- 1.19 motion and readouts (pure, unit-tested)

/** Needle stiffness (rad/s): a critically damped follower settles a jump in ~0.1 s without overshoot. */
export const NEEDLE_W = 46;
/**
 * One frame of the needle: a critically damped spring toward `target` with the target's own speed fed forward, so a
 * steadily climbing needle sits on the engine speed (no lag), and a jump (a gear change, the launch) is bridged in one
 * smooth, overshoot-free glide. Exact for any dt (the closed-form solution), so 30, 60 and 120 fps give the same path.
 */
export function needleStep(x: number, v: number, from: number, to: number, dt: number, w = NEEDLE_W): [number, number] {
  if (dt <= 0) return [x, v];
  // a jump in the target (a gear change) is not a speed to follow: glide to the new value from rest
  const jump = Math.abs(to - from) > 0.12;
  const tv = jump ? 0 : (to - from) / dt;
  const e = x - (jump ? to : from), ev = v - tv;
  const k = Math.exp(-w * dt);
  const ne = (e + (ev + w * e) * dt) * k;
  const nev = (ev - w * (ev + w * e) * dt) * k;
  return [to + ne, tv + nev];
}

/**
 * The shift-light strip: how many of `n` lamps are lit and in what state. It builds (amber, then orange) only while the
 * cue says the window is coming, is all green only while the cue is green, and all red on LATE (blinking on the limiter
 * unless motion is reduced) — the strip never runs ahead of the cue a tap is judged on.
 */
export function shiftLamps(cue: ShiftCue, f: number, band: [number, number], n: number, launchArmed = false): { lit: number; tone: 'off' | 'build' | 'green' | 'late' | 'launch' } {
  if (n <= 0) return { lit: 0, tone: 'off' };
  if (cue === 'green') return { lit: n, tone: launchArmed ? 'launch' : 'green' };
  if (cue === 'late') return { lit: n, tone: 'late' };
  if (cue !== 'soon') return { lit: 0, tone: 'off' };
  // soon: the lamps fill across the last 0.14 of the redline below the window (never all of them: green is green)
  const k = (f - (band[0] - 0.14)) / 0.14;
  return { lit: Math.max(1, Math.min(n - 1, Math.round(k * (n - 1)))), tone: 'build' };
}

/** The lamp colour at index i of n while the strip builds: amber into orange (never green, never red). */
export function buildColour(i: number, n: number): string {
  const k = n <= 1 ? 0 : i / (n - 1);
  return k < 0.5 ? '#ffd257' : k < 0.8 ? '#ffaa3a' : '#ff8a2a';
}

/** Live race delta for the cluster: seconds to the leader (when behind) or ahead of second (when leading), from the
 *  distances and the player's speed; null in a solo run or before the start. Rounded to 0.1 s so it changes calmly. */
export function raceDelta(playerX: number, playerV: number, others: number[]): { s: number; ahead: boolean } | null {
  if (!others.length || playerV < 3) return null;
  const best = Math.max(...others);
  const ahead = playerX >= best;
  const gapM = ahead ? playerX - best : best - playerX;
  return { s: Math.round((gapM / Math.max(5, playerV)) * 10) / 10, ahead };
}

/** Turbo boost (0..1, cosmetic): builds with engine speed on throttle, dumps on a lift or a gear change. */
export function boostStep(b: number, f: number, dt: number, onThrottle: boolean, nitro: boolean): number {
  const target = onThrottle ? Math.min(1, Math.max(0, (f - 0.28) / 0.55)) * (nitro ? 1 : 0.88) + (nitro ? 0.12 : 0) : 0;
  const rate = target > b ? 3.2 : 9;
  return b + (target - b) * (1 - Math.exp(-rate * Math.max(0, dt)));
}

/** Hybrid battery (0..1, cosmetic): deploys on acceleration and nitro, harvests under braking. */
export function ersStep(soc: number, dt: number, braking: boolean, accel: number, nitro: boolean): number {
  const d = braking ? 0.22 : -(0.05 * Math.max(0, Math.min(1, accel)) + (nitro ? 0.12 : 0));
  return Math.max(0.05, Math.min(1, soc + d * Math.max(0, dt)));
}

/** Speedometer full scale (mph) for this race: the car's top speed on a highway with a Perfect boost's extra reach
 *  (measured runs peak at most ~1.17× the highway top), rounded up to the next 20 and never below 60. Fixed for the
 *  race, so the sweep never rescales when nitro fires; sized from this build, so an early car's dial is not mostly
 *  empty and a big build never pins it. */
export function gaugeRange(car: CarId, stats: RacerStats, perfectMul = carById(car).perfectMul ?? RACE.perfectMul): number {
  const d = drivetrainFor(car);
  const vmax = stats.top * d.topScale * RACE.highwayTopMul * (1 + RACE.nitroTopMul * perfectMul);
  return Math.max(60, Math.ceil(toMph(vmax) / 20) * 20);
}

/** What the shift window looks like this frame — shape and words as well as colour, from the one shift attempt the
 *  SHIFT tap is judged on:
 *  - `none`: no window (top gear, mid-shift, the launch, a boost zone in the practice race).
 *  - `outline`: the window is coming (amber, hollow brackets) — a tap now is early.
 *  - `bracket`: green, filled and bracketed, labelled SHIFT — a tap now is clean.
 *  - `late`: past the window, red, labelled LATE — a tap now is late (the box shifts itself soon).
 *  - `held`: braking (or settling after a downshift): the window stays where it was, dimmed and dashed, BRAKING. */
export type MarkerShape = 'none' | 'outline' | 'bracket' | 'late' | 'held';
export interface ShiftMarker { shape: MarkerShape; band: [number, number]; label: '' | 'SHIFT' | 'LATE' | 'BRAKING' | 'LAUNCH' }

export function shiftMarker(a: Pick<ShiftAttempt, 'cue' | 'band'>, cue: ShiftCue, opts: { launchArmed?: boolean; topGear?: boolean } = {}): ShiftMarker {
  const band: [number, number] = [a.band[0], a.band[1]];
  if (opts.launchArmed) return { shape: cue === 'green' ? 'bracket' : cue === 'soon' ? 'outline' : 'none', band, label: cue === 'green' ? 'LAUNCH' : '' };
  if (a.cue === 'hold' && !opts.topGear) return { shape: 'held', band, label: 'BRAKING' };
  if (cue === 'green') return { shape: 'bracket', band, label: 'SHIFT' };
  if (cue === 'late') return { shape: 'late', band, label: 'LATE' };
  if (cue === 'soon') return { shape: 'outline', band, label: '' };
  return { shape: 'none', band, label: '' };
}

/** Speed gained over the last GAIN_S seconds (mph, ≥ 0): the acceleration sweep. Samples are [time s, mph]. */
export function speedGain(samples: [number, number][], now: number, mphNow: number): number {
  let ref = mphNow;
  for (const [t, v] of samples) if (t >= now - GAIN_S) { ref = v; break; }
  return Math.max(0, mphNow - ref);
}

