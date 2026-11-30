// Engine voices per car: what each engine is, as data for the synthesizer in audio-engine.ts.
// Owned by the Audio workstream. Pitch comes from the car's real tach (src/data/drivetrain.ts: idle / redline rpm)
// and its cylinder count (firing frequency = rpm / 60 × cylinders / 2), so a big V8 burbles low and a V10 shrieks.
//
// 1.15 Sound & Style: every engine is built from its firing pattern. `fire` places each cylinder's exhaust pulse over
// one engine cycle (two crank turns) and `banks` splits a V or flat engine into two exhausts (left / right in stereo),
// so a cross-plane V8 lopes (each bank fires unevenly), a flat-plane V8 and a V10 scream (each bank fires evenly), a
// boxer thrums (unequal headers), a rotary braps (short, hard pulses) and the Tempest's motors sing (no pulses at all).
// `pulse` is how long each exhaust pulse rings (crank degrees: short = sharp and raspy), `rough` the pulse-to-pulse
// unevenness (a tired engine, a lumpy cam), `pipe` the exhaust body (a resonant pipe: its length in ms and how much it
// rings) and `induct` the intake roar that pulses with the revs. Expensive cars get more layers on top (audio-profile.ts).

export type FirePattern = 'even' | 'crossplane' | 'flatplane' | 'boxer' | 'rotary' | 'electric';

export interface EngineSpec {
  /** For people reading the file: what the engine is. */
  layout: string;
  cyl: number;
  /** Harmonic roll-off of the firing pulse (higher = darker). */
  tilt: number;
  /** Extra weight on odd harmonics (hollow, raspy). */
  odd: number;
  /** Sub-order burble (cross-plane V8 rumble, five-cylinder warble): level and ratio to the firing frequency. */
  sub: number;
  subRatio: number;
  /** Cam lope at idle: amplitude wobble depth, and its rate as a ratio of the firing frequency. */
  lope: number;
  lopeRatio: number;
  /** Chance of a dropped firing at idle (a tired engine). */
  misfire?: number;
  /** Exhaust low-pass cutoff at idle and at the redline (Hz), and its resonance. */
  cut: [number, number];
  q: number;
  /** Fixed body / exhaust resonances: [Hz, dB, Q]. */
  formants: [number, number, number][];
  /** How hard the waveshaper is driven (more harmonics, more bark). */
  drive: number;
  /** Intake / mechanical noise level and its band centre (Hz). */
  rasp: number;
  raspHz: number;
  /** Turbo whistle level and its pitch range while spooling; flutter = a chattering blow-off on the lift. */
  turbo?: number;
  turboHz?: [number, number];
  flutter?: boolean;
  /** Electric motor / supercharger whine: level and pitch ratio to the firing frequency. */
  whine?: number;
  whineRatio?: number;
  /** Overrun pops and bangs on the lift and on downshifts. */
  crackle?: number;
  /** A cam change-over: above this fraction of the redline the intake opens up (brighter, louder). */
  vtec?: number;
  /** Loudness trim so every car sits at a similar level. */
  gain: number;
  /** How the exhaust pulses fall over one engine cycle (default 'even'). */
  fire?: FirePattern;
  /** Two exhausts (a V or flat engine): each bank its own pulse train, spread in stereo. */
  banks?: 1 | 2;
  /** Exhaust pulse ring, crank degrees (short = sharp, raspy; long = round, soft). */
  pulse?: number;
  /** Pulse-to-pulse unevenness 0 (glassy) … 0.4 (a tired, lumpy engine). */
  rough?: number;
  /** Exhaust body: resonant pipe length (ms, ≥ 3) and how much it rings (0..0.6). */
  pipe?: [number, number];
  /** Intake roar pulsed with the firing (0..1). */
  induct?: number;
  /** Straight-cut gear whine built in (a race box from the factory); a race transmission part adds more. */
  gearWhine?: number;
}

export const ENGINES: Record<string, EngineSpec> = {
  // Tapeback 1.1: a tired three-cylinder that coughs, rattles and drops a firing at idle — loose, uneven, likeable
  junker: { layout: 'I3 1.1, tired', cyl: 3, tilt: 0.75, odd: 0.35, sub: 0.25, subRatio: 1 / 3, lope: 0.3, lopeRatio: 1 / 3, misfire: 0.5,
    cut: [560, 1500], q: 1.4, formants: [[190, 5, 1.8], [950, -4, 1]], drive: 2.4, rasp: 0.28, raspHz: 900, crackle: 0.25, gain: 1,
    fire: 'even', pulse: 15, rough: 0.34, pipe: [7.5, 0.3], induct: 0.12 },
  // Corsa Rojo: an honest, even four with a soft drone
  beater: { layout: 'I4 sedan', cyl: 4, tilt: 0.85, odd: 0.1, sub: 0.08, subRatio: 0.5, lope: 0.08, lopeRatio: 0.25,
    cut: [650, 2200], q: 0.8, formants: [[300, 4, 1.5]], drive: 1.5, rasp: 0.15, raspHz: 1400, gain: 1.07,
    fire: 'even', pulse: 13, rough: 0.12, pipe: [6.2, 0.24], induct: 0.15 },
  // Vexa GTi: a short-geared turbo four, raspy, with a fluttering blow-off and pops on the lift
  hothatch: { layout: 'I4 turbo', cyl: 4, tilt: 0.6, odd: 0.45, sub: 0.06, subRatio: 0.5, lope: 0.05, lopeRatio: 0.25,
    cut: [850, 3300], q: 1.3, formants: [[520, 5, 2], [2200, 3, 2]], drive: 2.8, rasp: 0.32, raspHz: 2400, turbo: 0.6, turboHz: [2400, 4400], flutter: true, crackle: 0.5, gain: 1.11,
    fire: 'even', pulse: 9, rough: 0.08, pipe: [4.2, 0.34], induct: 0.3 },
  // Ironhorse 455: a big cross-plane V8 — each bank fires unevenly, so it lopes and burbles you feel in your chest
  muscle: { layout: 'V8 cross-plane, big block', cyl: 8, tilt: 1.0, odd: 0.2, sub: 0.35, subRatio: 0.5, lope: 0.45, lopeRatio: 0.125,
    cut: [430, 2100], q: 1.8, formants: [[150, 5, 1.2], [450, 4, 1.5], [1500, 3, 1.2]], drive: 2.2, rasp: 0.12, raspHz: 700, crackle: 0.35, gain: 1.48,
    fire: 'crossplane', banks: 2, pulse: 12, rough: 0.12, pipe: [7.2, 0.4], induct: 0.15 },
  // Altamar GT: a silky straight-six grand tourer — even, round, a smooth rising wail
  tourer: { layout: 'I6 grand tourer', cyl: 6, tilt: 0.8, odd: 0, sub: 0.04, subRatio: 0.5, lope: 0.03, lopeRatio: 0.25,
    cut: [720, 2800], q: 0.7, formants: [[260, 3, 1], [1400, 3, 1.5]], drive: 1.3, rasp: 0.1, raspHz: 1800, gain: 1.51,
    fire: 'even', pulse: 9, rough: 0.04, pipe: [5.2, 0.32], induct: 0.2 },
  // Kestrel 1600: a screaming high-revving four with a cam change-over near the top
  tuner: { layout: 'I4 high-rev', cyl: 4, tilt: 0.55, odd: 0.5, sub: 0.04, subRatio: 0.5, lope: 0.05, lopeRatio: 0.25,
    cut: [920, 3300], q: 1.8, formants: [[800, 5, 2.5], [3000, 2, 3]], drive: 2.5, rasp: 0.4, raspHz: 2600, vtec: 0.68, gain: 1.6,
    fire: 'even', pulse: 6.5, rough: 0.06, pipe: [3.6, 0.38], induct: 0.45 },
  // Lumen RS: a flat-plane hybrid V8 (each bank an even four: a shriek, not a burble) over an electric whine
  super: { layout: 'V8 flat-plane hybrid', cyl: 8, tilt: 0.6, odd: 0.35, sub: 0.05, subRatio: 0.5, lope: 0.02, lopeRatio: 0.25,
    cut: [1050, 4000], q: 1, formants: [[600, 4, 1.5], [2600, 2, 2]], drive: 2.3, rasp: 0.22, raspHz: 3400, whine: 0.5, whineRatio: 7.3, gain: 2.5,
    fire: 'flatplane', banks: 2, pulse: 6.5, rough: 0.04, pipe: [3.4, 0.36], induct: 0.35 },
  // Corvo Rally: a gruff turbo five-cylinder warble with anti-lag bangs
  rally: { layout: 'I5 turbo, anti-lag', cyl: 5, tilt: 0.7, odd: 0.2, sub: 0.35, subRatio: 0.4, lope: 0.22, lopeRatio: 0.2,
    cut: [700, 2600], q: 1.8, formants: [[350, 6, 1.5], [1500, 3, 2]], drive: 3.0, rasp: 0.28, raspHz: 2000, turbo: 0.55, turboHz: [1800, 4200], crackle: 0.85, gain: 1.18,
    fire: 'even', pulse: 8.5, rough: 0.1, pipe: [5, 0.4], induct: 0.3 },
  // Strata GTR: a hard-edged race V8 (cross-plane, open pipes), loud and flat, crackling on every shift
  gt: { layout: 'V8 race, cross-plane', cyl: 8, tilt: 0.7, odd: 0.3, sub: 0.25, subRatio: 0.5, lope: 0.12, lopeRatio: 0.125,
    cut: [680, 3100], q: 1.8, formants: [[220, 5, 1.4], [1100, 4, 2]], drive: 3.2, rasp: 0.28, raspHz: 1600, crackle: 0.6, gain: 1.91,
    fire: 'crossplane', banks: 2, pulse: 7.5, rough: 0.08, pipe: [4.4, 0.44], induct: 0.3 },
  // Halcyon X: a screaming hybrid V6 over a turbine-like motor whine
  proto: { layout: 'V6 turbo hybrid', cyl: 6, tilt: 0.55, odd: 0.45, sub: 0.04, subRatio: 0.5, lope: 0, lopeRatio: 0.25,
    cut: [1150, 4400], q: 1.1, formants: [[900, 4, 2], [3200, 2, 2]], drive: 2.1, rasp: 0.18, raspHz: 3800, turbo: 0.3, turboHz: [3000, 4600], whine: 0.6, whineRatio: 11, gain: 2.53,
    fire: 'even', banks: 2, pulse: 5.5, rough: 0.03, pipe: [3.2, 0.32], induct: 0.3 },
  // Vireo 9R: a light, high-revving V10 (each bank an even five) — a layered, metallic shriek
  vireo: { layout: 'V10 high-rev', cyl: 10, tilt: 0.5, odd: 0.55, sub: 0.12, subRatio: 0.2, lope: 0.04, lopeRatio: 0.1,
    cut: [1150, 4600], q: 1.3, formants: [[700, 5, 2], [2900, 3, 2.5]], drive: 2.7, rasp: 0.28, raspHz: 3400, crackle: 0.3, gain: 2.19,
    fire: 'even', banks: 2, pulse: 5, rough: 0.04, pipe: [3.1, 0.4], induct: 0.4 },
  // Mako TT: a twin-turbo cross-plane V8, muffled by the turbos, with a loud whistle and a whooshing blow-off
  mako: { layout: 'V8 twin-turbo, cross-plane', cyl: 8, tilt: 0.95, odd: 0.2, sub: 0.3, subRatio: 0.5, lope: 0.18, lopeRatio: 0.125,
    cut: [500, 2600], q: 1.5, formants: [[160, 5, 1.2], [650, 4, 1.5], [1800, 3, 1.5]], drive: 2.5, rasp: 0.14, raspHz: 1000, turbo: 0.95, turboHz: [1900, 4400], crackle: 0.4, gain: 1.68,
    fire: 'crossplane', banks: 2, pulse: 10, rough: 0.08, pipe: [6.2, 0.38], induct: 0.2 },
  // Sovereign: the flagship V12 hybrid (each bank an even six), smooth and refined, with a low motor hum under it
  sovereign: { layout: 'V12 hybrid flagship', cyl: 12, tilt: 0.65, odd: 0.1, sub: 0.03, subRatio: 0.5, lope: 0, lopeRatio: 0.25,
    cut: [900, 3800], q: 0.9, formants: [[400, 4, 1], [1900, 3, 1.5]], drive: 1.7, rasp: 0.14, raspHz: 2400, whine: 0.35, whineRatio: 5.1, gain: 2.41,
    fire: 'even', banks: 2, pulse: 6.5, rough: 0.02, pipe: [4.0, 0.34], induct: 0.3 },
  // Ardent Spyder: a screaming, naturally aspirated high-revving four right behind your head — raw intake howl,
  // a hard cam change-over near the top and a few crackles on the lift
  ardent: { layout: 'I4 high-rev, open intake', cyl: 4, tilt: 0.48, odd: 0.55, sub: 0.03, subRatio: 0.5, lope: 0.04, lopeRatio: 0.25,
    cut: [1000, 3900], q: 1.6, formants: [[1150, 5, 2.2], [2300, 3, 2]], drive: 2.8, rasp: 0.45, raspHz: 2800, vtec: 0.72, crackle: 0.25, gain: 2.1,
    fire: 'even', pulse: 5.5, rough: 0.05, pipe: [4.1, 0.46], induct: 0.7 },
  // Meridian LT: a smooth long-legged V12 cruiser — even, silky, barely any burble, opening out up top
  meridian: { layout: 'V12 long-tail cruiser', cyl: 12, tilt: 0.75, odd: 0.05, sub: 0.05, subRatio: 0.5, lope: 0, lopeRatio: 0.25,
    cut: [820, 3600], q: 0.8, formants: [[330, 4, 1], [1600, 3, 1.4]], drive: 1.5, rasp: 0.12, raspHz: 2000, gain: 2.63,
    fire: 'even', banks: 2, pulse: 8.5, rough: 0.025, pipe: [5.8, 0.34], induct: 0.2 },
  // Tempest E4: four electric motors — a clean, nearly pure motor tone (no idle burble, no lope, no crackle), a
  // rising motor whine over it and a high inverter whistle that comes in with load; the four motors shimmer in stereo
  tempest: { layout: 'Four electric motors', cyl: 4, tilt: 1.4, odd: 0, sub: 0, subRatio: 0.5, lope: 0, lopeRatio: 0.25,
    cut: [1300, 4600], q: 0.7, formants: [[1200, 3, 1.2]], drive: 0.6, rasp: 0.05, raspHz: 4800, turbo: 0.35, turboHz: [3800, 4800], whine: 0.95, whineRatio: 6.2, gain: 1.91,
    fire: 'electric', banks: 2, pulse: 4, rough: 0, pipe: [3, 0.12], induct: 0 },

  // Wisp S (1.16): a tiny, high-revving featherweight four — buzzy-sweet and raspy, all intake, very short pulses,
  // a little cam step near the top and a light pop on the lift
  wisp: { layout: 'I4 1.3 featherweight, high-rev', cyl: 4, tilt: 0.5, odd: 0.42, sub: 0.03, subRatio: 0.5, lope: 0.04, lopeRatio: 0.25,
    cut: [1050, 4200], q: 1.5, formants: [[1300, 5, 2.4], [3100, 3, 2.6]], drive: 2.3, rasp: 0.5, raspHz: 3200, vtec: 0.78, crackle: 0.18, gain: 1.75,
    fire: 'even', pulse: 5, rough: 0.05, pipe: [3.3, 0.36], induct: 0.75 },
  // Monsoon GT-T (1.16): a big single-turbo straight six — deep, smooth exhaust, a loud climbing whistle and a
  // fluttering blow-off on every lift
  monsoon: { layout: 'I6 3.0 big single turbo', cyl: 6, tilt: 0.9, odd: 0.12, sub: 0.12, subRatio: 0.5, lope: 0.05, lopeRatio: 1 / 6,
    cut: [560, 2700], q: 1.3, formants: [[170, 5, 1.2], [520, 4, 1.4], [1700, 2, 1.6]], drive: 2.2, rasp: 0.14, raspHz: 1500, turbo: 1.0, turboHz: [2000, 4600], flutter: true, crackle: 0.35, gain: 1.75,
    fire: 'even', pulse: 10, rough: 0.05, pipe: [6.4, 0.4], induct: 0.2 },
  // ---- 1.17 Car Mastery (new cars)
  // Scamp R: a buzzy little rally four — raspy, short sharp pulses, a small turbo chirp and anti-lag pops and bangs on
  // every lift and shift; the short gears keep it near the top, so it sounds busy and quick to rev
  scamp: { layout: 'I4 1.6 rally turbo, anti-lag', cyl: 4, tilt: 0.55, odd: 0.5, sub: 0.06, subRatio: 0.5, lope: 0.06, lopeRatio: 0.25,
    cut: [950, 3800], q: 1.6, formants: [[700, 5, 2.2], [2400, 4, 2.4]], drive: 3.0, rasp: 0.48, raspHz: 2700, turbo: 0.45, turboHz: [2600, 4600], crackle: 0.95, gain: 1.2,
    fire: 'even', pulse: 6, rough: 0.07, pipe: [3.6, 0.42], induct: 0.4 },
  // Vandal SS: a big, lumpy cross-plane V8 on a long-duration cam — a deeper, rougher burble than the Ironhorse, a long
  // ringing pipe and a hard bark when it is loaded off the line
  vandal: { layout: 'V8 cross-plane, lumpy cam', cyl: 8, tilt: 1.05, odd: 0.22, sub: 0.42, subRatio: 0.5, lope: 0.55, lopeRatio: 0.125,
    cut: [400, 1900], q: 1.9, formants: [[130, 6, 1.2], [400, 4, 1.4], [1300, 3, 1.2]], drive: 2.6, rasp: 0.12, raspHz: 650, crackle: 0.45, gain: 1.5,
    fire: 'crossplane', banks: 2, pulse: 14, rough: 0.18, pipe: [7.8, 0.44], induct: 0.2 },
  // Stiletto LT: a high-revving flat-plane V12 (each bank an even six) — a smooth, clean howl that keeps opening out to
  // the top: glassy pulses, very little burble or crackle, no whine over it
  stiletto: { layout: 'V12 flat-plane, high-rev', cyl: 12, tilt: 0.45, odd: 0.3, sub: 0.02, subRatio: 0.5, lope: 0, lopeRatio: 0.25,
    cut: [1250, 5000], q: 1.0, formants: [[850, 4, 1.6], [3300, 3, 2]], drive: 1.9, rasp: 0.16, raspHz: 3600, crackle: 0.12, gain: 2.3,
    fire: 'even', banks: 2, pulse: 4.5, rough: 0.015, pipe: [2.9, 0.38], induct: 0.45 },
  // ---- 1.23 Supercar Six
  // Spectre 88: a flat-plane twin-turbo V8 (each bank an even four: a hard, flat bark, no burble), muffled a little by
  // the turbos: a big rising whistle, a chattering flutter on every lift and pops off the throttle — a 1980s poster car
  spectre: { layout: 'V8 flat-plane twin-turbo', cyl: 8, tilt: 0.72, odd: 0.38, sub: 0.05, subRatio: 0.5, lope: 0.03, lopeRatio: 0.25,
    cut: [760, 3300], q: 1.4, formants: [[260, 5, 1.4], [980, 4, 1.6], [2600, 2, 2]], drive: 2.6, rasp: 0.24, raspHz: 2200, turbo: 1.05, turboHz: [2100, 4600], flutter: true, crackle: 0.55, gain: 1.95,
    fire: 'flatplane', banks: 2, pulse: 7.5, rough: 0.05, pipe: [4.4, 0.42], induct: 0.3 },
  // Raijin RZ: a hybrid twin-turbo V6 — a hard, even six with a turbo hiss over it and an electric whine from the front
  // motors that climbs with the revs (the hybrid fill), little crackle
  raijin: { layout: 'V6 twin-turbo hybrid, AWD', cyl: 6, tilt: 0.58, odd: 0.42, sub: 0.04, subRatio: 0.5, lope: 0.02, lopeRatio: 0.25,
    cut: [1050, 4300], q: 1.2, formants: [[720, 4, 1.8], [2500, 3, 2.2]], drive: 2.3, rasp: 0.22, raspHz: 3000, turbo: 0.6, turboHz: [2800, 4700], whine: 0.62, whineRatio: 9.2, crackle: 0.22, gain: 2.2,
    fire: 'even', banks: 2, pulse: 5.5, rough: 0.03, pipe: [3.4, 0.36], induct: 0.35 },
  // Corsair SV12: a naturally aspirated V12 to 9,600 rpm — the shriek: very short, glassy pulses, hollow odd orders, a
  // wide-open intake right behind your head and a crackle of drama on every lift; no turbo, no whine
  corsair: { layout: 'V12 naturally aspirated, high-rev', cyl: 12, tilt: 0.4, odd: 0.45, sub: 0.02, subRatio: 0.5, lope: 0, lopeRatio: 0.25,
    cut: [1300, 5200], q: 1.4, formants: [[950, 5, 2], [3400, 4, 2.4]], drive: 2.6, rasp: 0.3, raspHz: 3900, crackle: 0.5, gain: 2.2,
    fire: 'even', banks: 2, pulse: 3.8, rough: 0.015, pipe: [2.7, 0.46], induct: 0.65 },
  // Zephyr E-One: two motors and a two-speed box — a pure, high motor tone with a bright inverter whine and a whistle
  // that rises with load; no pulses, no crackle, and its one shift is a soft step, not a crack
  zephyr: { layout: 'Twin electric motors, two-speed', cyl: 6, tilt: 1.6, odd: 0, sub: 0, subRatio: 0.5, lope: 0, lopeRatio: 0.25,
    cut: [1500, 5000], q: 0.6, formants: [[1800, 3, 1.4]], drive: 0.5, rasp: 0.04, raspHz: 5000, turbo: 0.25, turboHz: [4200, 4800], whine: 1.05, whineRatio: 8.4, gain: 1.85,
    fire: 'electric', banks: 2, pulse: 4, rough: 0, pipe: [3, 0.1], induct: 0 },
  // Nocturne GT: a quad-turbo W16 — a deep, dense, even hum (sixteen pulses a cycle blur into one note), darkened by
  // four turbos that whoosh and sigh on every lift; very little crackle, all mass and pressure
  nocturne: { layout: 'W16 quad-turbo', cyl: 16, tilt: 1.0, odd: 0.12, sub: 0.14, subRatio: 0.25, lope: 0, lopeRatio: 0.25,
    cut: [520, 2700], q: 1.1, formants: [[170, 5, 1.2], [620, 4, 1.4], [1900, 2, 1.6]], drive: 2.0, rasp: 0.12, raspHz: 1400, turbo: 1.15, turboHz: [1500, 3900], crackle: 0.12, gain: 2.1,
    fire: 'even', banks: 2, pulse: 9, rough: 0.02, pipe: [5.6, 0.42], induct: 0.25 },
  // Vortex RS: a race V10 through open pipes — the track scream: razor pulses, hard odd orders, loud intake, straight-
  // cut gear whine from the dog box and bangs on every downshift
  vortex: { layout: 'V10 race, open pipes', cyl: 10, tilt: 0.42, odd: 0.6, sub: 0.1, subRatio: 0.2, lope: 0.03, lopeRatio: 0.1,
    cut: [1250, 5200], q: 1.6, formants: [[820, 5, 2.2], [3100, 4, 2.6]], drive: 3.2, rasp: 0.38, raspHz: 3700, crackle: 0.75, gain: 2.0,
    fire: 'even', banks: 2, pulse: 4.2, rough: 0.03, pipe: [2.8, 0.48], induct: 0.55, gearWhine: 0.6 },
  // ---- 1.29 Apex
  // Zenith LS-1: a twin-turbo flat-twelve streamliner: a smooth, dense, even howl with a long rising turbo whistle and a
  // huge, hollow intake behind the canopy; almost no crackle — it is built to hold one note for a very long time
  zenith: { layout: 'Flat-12 twin-turbo streamliner', cyl: 12, tilt: 0.7, odd: 0.08, sub: 0.03, subRatio: 0.5, lope: 0, lopeRatio: 0.25,
    cut: [900, 4200], q: 1.0, formants: [[480, 4, 1.4], [1900, 3, 1.8]], drive: 1.9, rasp: 0.1, raspHz: 2400, turbo: 0.9, turboHz: [2400, 5200], crackle: 0.08, gain: 2.1,
    fire: 'boxer', banks: 2, pulse: 5, rough: 0.01, pipe: [3.8, 0.4], induct: 0.6 },
  // Obsidian F-7: a twin-turbo flat-plane V8 run through a jet-style nozzle: a hard bark under a turbine-like whine and
  // whoosh, a big flutter on every lift and a deep afterburner thump
  obsidian: { layout: 'V8 twin-turbo, jet nozzle', cyl: 8, tilt: 0.8, odd: 0.34, sub: 0.08, subRatio: 0.5, lope: 0.02, lopeRatio: 0.25,
    cut: [700, 3600], q: 1.3, formants: [[240, 5, 1.3], [1100, 4, 1.6], [3200, 2, 2]], drive: 2.4, rasp: 0.2, raspHz: 2000, turbo: 1.1, turboHz: [3000, 6000], flutter: true, whine: 0.35, whineRatio: 11, crackle: 0.4, gain: 2.0,
    fire: 'flatplane', banks: 2, pulse: 6.5, rough: 0.04, pipe: [3.9, 0.44], induct: 0.35 },
  // Aurora H2: fuel-cell motors: a soft, pure motor tone, a breathy compressor hiss feeding the stack, no pulses at all
  aurora: { layout: 'Hydrogen fuel cell, twin motors', cyl: 6, tilt: 1.5, odd: 0, sub: 0, subRatio: 0.5, lope: 0, lopeRatio: 0.25,
    cut: [1300, 4400], q: 0.6, formants: [[1500, 3, 1.3]], drive: 0.45, rasp: 0.03, raspHz: 4400, turbo: 0.45, turboHz: [3400, 4400], whine: 0.85, whineRatio: 7.2, gain: 1.8,
    fire: 'electric', banks: 2, pulse: 4, rough: 0, pipe: [3, 0.1], induct: 0 },
  // Tachyon AX-1: a high-revving hybrid flat-plane V8 to 10,000 rpm with a motor whine over it and straight-cut gears
  tachyon: { layout: 'V8 flat-plane hybrid, high-rev', cyl: 8, tilt: 0.48, odd: 0.42, sub: 0.03, subRatio: 0.5, lope: 0.01, lopeRatio: 0.25,
    cut: [1150, 4800], q: 1.4, formants: [[780, 5, 2], [2900, 4, 2.4]], drive: 2.6, rasp: 0.3, raspHz: 3400, whine: 0.5, whineRatio: 9.8, crackle: 0.45, gain: 2.1,
    fire: 'flatplane', banks: 2, pulse: 4.6, rough: 0.02, pipe: [3.0, 0.46], induct: 0.5, gearWhine: 0.35 },
  // Helion Sixteen: a naturally aspirated V16 — a deep, velvet, organ-like hum (sixteen pulses a cycle), a long pipe and
  // a soft burble on the overrun through four side pipes
  helion: { layout: 'V16 naturally aspirated', cyl: 16, tilt: 1.05, odd: 0.1, sub: 0.18, subRatio: 0.25, lope: 0.04, lopeRatio: 0.125,
    cut: [460, 2500], q: 1.2, formants: [[150, 6, 1.2], [520, 4, 1.4], [1600, 2, 1.6]], drive: 2.2, rasp: 0.1, raspHz: 1200, crackle: 0.3, gain: 2.0,
    fire: 'even', banks: 2, pulse: 10, rough: 0.03, pipe: [6.4, 0.46], induct: 0.3 },

  // ---- voices for the opponent-only cars (src/data/rivalCars.ts RIVAL_LOOKS → voice); pitch follows the rival's class
  // Pellet K-Van / Mote 660: a tiny buzzing kei triple
  kei: { layout: 'I3 660 kei', cyl: 3, tilt: 0.6, odd: 0.4, sub: 0.12, subRatio: 1 / 3, lope: 0.1, lopeRatio: 1 / 3,
    cut: [880, 3100], q: 1.3, formants: [[420, 4, 2], [1800, 3, 2]], drive: 2.1, rasp: 0.32, raspHz: 2200, gain: 0.97,
    fire: 'even', pulse: 9, rough: 0.12, pipe: [3.5, 0.26], induct: 0.25 },
  // Haulmark 2500 / Dunerunner T8: a lazy, loose truck V8 with a deep exhaust drone
  v8truck: { layout: 'V8 truck, long stroke', cyl: 8, tilt: 1.1, odd: 0.15, sub: 0.4, subRatio: 0.5, lope: 0.35, lopeRatio: 0.125,
    cut: [380, 1700], q: 2.0, formants: [[120, 6, 1.2], [380, 4, 1.4]], drive: 2.0, rasp: 0.1, raspHz: 600, crackle: 0.2, gain: 1.12,
    fire: 'crossplane', banks: 2, pulse: 15, rough: 0.2, pipe: [8, 0.38], induct: 0.1 },
  // Dray Courier: a rattly work-van four with a hollow drone
  van: { layout: 'I4 work van', cyl: 4, tilt: 0.95, odd: 0.3, sub: 0.15, subRatio: 0.5, lope: 0.07, lopeRatio: 0.25,
    cut: [560, 1900], q: 1.1, formants: [[240, 5, 1.6], [800, 3, 1.5]], drive: 1.9, rasp: 0.26, raspHz: 1100, gain: 0.79,
    fire: 'even', pulse: 13, rough: 0.2, pipe: [6.5, 0.3], induct: 0.12 },
  // Cordell Six: a turbo straight six, smooth until the boost comes in
  turbo6: { layout: 'I6 turbo, sleeper', cyl: 6, tilt: 0.75, odd: 0.1, sub: 0.06, subRatio: 0.5, lope: 0.04, lopeRatio: 0.25,
    cut: [700, 3000], q: 1.0, formants: [[280, 4, 1.2], [1500, 3, 1.6]], drive: 1.8, rasp: 0.14, raspHz: 1900, turbo: 0.7, turboHz: [2200, 4400], flutter: true, gain: 1.12,
    fire: 'even', pulse: 9, rough: 0.05, pipe: [5.4, 0.32], induct: 0.2 },
  // Tessera DR: a buzzing twin-rotor, all rasp and pops (short, hard pulses: the brap)
  rotary: { layout: 'Twin rotor', cyl: 4, tilt: 0.5, odd: 0.6, sub: 0.04, subRatio: 0.5, lope: 0.08, lopeRatio: 0.5,
    cut: [980, 4000], q: 1.7, formants: [[700, 5, 2.2], [2600, 3, 2.5]], drive: 3.0, rasp: 0.45, raspHz: 2800, crackle: 0.8, gain: 1.37,
    fire: 'rotary', pulse: 3.5, rough: 0.05, pipe: [3.4, 0.42], induct: 0.35 },
  // Sandpiper Buggy: an air-cooled flat four, a clattering offbeat thrum (unequal headers)
  boxer: { layout: 'Flat-4 air-cooled', cyl: 4, tilt: 0.8, odd: 0.25, sub: 0.3, subRatio: 0.5, lope: 0.25, lopeRatio: 0.25,
    cut: [600, 2400], q: 1.4, formants: [[320, 5, 1.6], [1200, 3, 2]], drive: 2.3, rasp: 0.3, raspHz: 1500, crackle: 0.3, gain: 0.89,
    fire: 'boxer', banks: 2, pulse: 11, rough: 0.14, pipe: [5.5, 0.34], induct: 0.2 },
  // Corsair Targa: a mid-mounted flat six — an even, metallic howl that hardens toward the top
  flat6: { layout: 'Flat-6 howl', cyl: 6, tilt: 0.6, odd: 0.4, sub: 0.05, subRatio: 0.5, lope: 0.03, lopeRatio: 0.25,
    cut: [1000, 4600], q: 1.4, formants: [[560, 4, 1.8], [2400, 3, 2.2]], drive: 2.4, rasp: 0.3, raspHz: 2800, crackle: 0.3, gain: 1.45,
    fire: 'even', banks: 2, pulse: 6, rough: 0.04, pipe: [3.6, 0.4], induct: 0.45 },
};

// 1.10 Redline (Progression, marked): the Kestrel 1600 R is the Kestrel's four, louder and rawer (straight-cut, more rasp)
ENGINES.kestrelr = { ...ENGINES.tuner, layout: 'I4 high-rev, race build', drive: 2.9, rasp: 0.5, raspHz: 2500, crackle: 0.45, gain: 1.8, pulse: 4.5, pipe: [3.0, 0.4], induct: 0.5, gearWhine: 0.55, formants: [[700, 5, 2.5], [1700, 4, 2]] };
// legacy placeholder id (never enabled): voiced like the flagship so old data never falls back to the sedan
ENGINES.hyper = { ...ENGINES.sovereign, layout: 'V12 (legacy placeholder)' };
export const engineFor = (car: string): EngineSpec => ENGINES[car] ?? ENGINES.beater;
