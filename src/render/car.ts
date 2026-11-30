import type { CarId } from '../data/tables';
import { RIVAL_ART as RIVAL_ONLY } from './rivalArt';
import { VARIANT_ART } from './variantArt'; // 1.10 Redline (Progression): earned variants drawn through the rival-body hooks
import { type KitAnchors, type KitCtx, computeAnchors, kitDecals, kitGlass, kitGlow, kitSide, kitTakesWing, kitTop, kitUnder } from './carKit'; // 1.15 Sound & Style
import { type Kit, FLAME_COLOURS, KIT_SLOT_IDS, isSuperLook, kitColour } from '../data/kit';
import type { Tier } from '../data/masteryTiers';
import { MASTERY } from '../data/mastery';
import { SIX_ART as SIX_BASE_ART, SIX_RACE_RIMS as SIX_BASE_RACE, SIX_RIMS as SIX_BASE_RIMS, SIX_RIM_TONE as SIX_BASE_TONE, type SixArt, type SixKit, type SixRim as SixBaseRim } from './supercarSix'; // 1.23 Supercar Six
import { APEX_ART, APEX_RACE_RIMS, APEX_RIMS, APEX_RIM_TONE, type ApexRim } from './apexCars'; // 1.29 Apex
// 1.29 Apex: the five Apex cars draw through the Supercar Six hooks, so both sets share one table
type SixRim = SixBaseRim | ApexRim;
const SIX_ART: Record<string, SixArt> = { ...SIX_BASE_ART, ...APEX_ART };
const SIX_RIMS = { ...SIX_BASE_RIMS, ...APEX_RIMS } as Record<SixRim, (typeof SIX_BASE_RIMS)[SixBaseRim]>;
const SIX_RIM_TONE = { ...SIX_BASE_TONE, ...APEX_RIM_TONE } as Record<SixRim, [string, string]>;
const SIX_RACE_RIMS = { ...SIX_BASE_RACE, ...APEX_RACE_RIMS };
import { type SigArt, blitSigRim, drawSigFlame, drawSigRim, drawSigRimRace, isSig, sigArt, sigRimArt } from './masteryKit'; // 1.18 Mastery Tiers
const RIVAL_ART = { ...RIVAL_ONLY, ...VARIANT_ART }; // 1.10 Redline: lookups below see both; RIVAL_ART_IDS stays rivals only

// Rev Up vehicle renderer.
//
// Each car is an original side profile built in metres from its wheelbase, ride height, overhangs, roofline
// and wheel arches. The profile is extruded along one fixed oblique depth vector, which gives every car real
// top planes (hood, roof, deck), a front fascia and a windshield plane under a single shared key light
// (above, slightly forward). Construction details — seams, glass, lamps, bumpers, wheels — are drawn per car.
// The same geometry is used in the Garage, Showroom, reveal and race; races use cached body layers with
// live wheels, lights and nitro.

import type { CarPose } from './carPose';
export type P = { x: number; y: number };
/** Profile vertex: x, y (metres, y up), corner radius, tag for the edge that starts here ('g' = glass). */
export type V = [number, number, number?, string?];

interface WheelStyle { kind: 'steel' | 'cover' | 'sport' | 'dish' | 'center' | 'aero' | 'gravel' | 'race' | 'forged' | 'split' | 'blade' | 'mag' | 'fan' | 'disc' | 'mesh' | 'multi' | 'mono' | 'deep'
  /** 1.16 Night Shift: the Wisp's cream dimple discs and the Monsoon's deep lip dish */ | 'dimple' | 'lipdish'
  /** 1.17 Car Mastery: the Scamp's white pepperpots, the Vandal's gold five-slots, the Stiletto's twin-needle spokes */ | 'pot' | 'slot' | 'needle'
  /** 1.18 Mastery Tiers: the car's exclusive forged rim (design and finish in `sig`) */ | 'sig'
  /** 1.23 Supercar Six: each new car's own rim (src/render/supercarSix.ts) */ | SixRim; rim: number; tire: string; side?: string; caliper?: string; rimCol?: string;
  /** 1.15: a rim finish colour from the Customize screen (overrides the set's own metal); chrome adds a mirror sheen. */
  fin?: string; chrome?: boolean;
  /** 1.18: the signature forged rim's art (kind 'sig'). */
  sig?: SigArt }

/** What can be seen through the side glass: seat colour, an optional roll cage, the dash. */
interface Cabin { seat: string; cage?: boolean; single?: boolean }

export interface CarDef {
  L: number; // length, metres
  width: number;
  rx: number; fx: number; r: number; // wheel centres and radius
  tireW: number; rearTireW: number; // tread width as a fraction of the car width
  sill: number; archGap: number; flare: number;
  profile: V[]; // rear-bottom → up the tail → roof → nose → front-bottom (bottom edge + arches are generated)
  glass: V[][]; // side windows
  belt: number; // beltline height
  wheel: WheelStyle;
  cabin?: Cabin;
  /** Race number worn as part of the car's own identity (GT racer). */
  number?: string;
}

const DEFS: Record<string, CarDef> = {
  // Tapeback 1.1 — short, upright scrapyard hatch on small steel wheels.
  junker: {
    L: 3.65, width: 1.6, rx: 0.66, fx: 3.0, r: 0.285, tireW: 0.105, rearTireW: 0.105, sill: 0.31, archGap: 0.065, flare: 0,
    profile: [[0.09, 0.3, 0.02], [0.03, 0.4, 0.04], [0.05, 0.82, 0.06], [0.13, 1.29, 0.1], [0.42, 1.41, 0.12], [1.95, 1.42, 0.1, 'g'],
      [2.5, 1.0, 0.03], [3.36, 0.88, 0.12], [3.61, 0.74, 0.05], [3.65, 0.41, 0.04], [3.56, 0.31, 0.02]],
    glass: [
      [[0.24, 1.03, 0.03], [0.33, 1.3, 0.05], [1.18, 1.34, 0.03], [1.18, 1.03, 0.02]],
      [[1.3, 1.03, 0.02], [1.3, 1.34, 0.03], [1.9, 1.34, 0.05], [2.4, 1.03, 0.02]],
    ],
    belt: 1.0, wheel: { kind: 'steel', rim: 0.58, tire: '#2a2724', side: '#3a3530' }, cabin: { seat: '#6a5a48' },
  },
  // Corsa Rojo — four-door compact sedan with a proper three-box stance.
  beater: {
    L: 4.15, width: 1.66, rx: 0.82, fx: 3.33, r: 0.295, tireW: 0.11, rearTireW: 0.11, sill: 0.27, archGap: 0.04, flare: 0,
    profile: [[0.07, 0.27, 0.02], [0, 0.37, 0.03], [0, 0.83, 0.04], [0.07, 0.91, 0.05], [0.94, 0.95, 0.07], [1.13, 0.98, 0.04],
      [1.6, 1.37, 0.12], [2.56, 1.39, 0.1, 'g'], [3.08, 0.98, 0.03], [3.99, 0.9, 0.05], [4.13, 0.84, 0.03], [4.15, 0.42, 0.03], [4.06, 0.27, 0.02]],
    glass: [
      [[1.27, 1.01, 0.02], [1.6, 1.32, 0.06], [2.08, 1.34, 0.03], [2.08, 1.01, 0.02]],
      [[2.18, 1.01, 0.02], [2.18, 1.34, 0.03], [2.52, 1.34, 0.05], [2.98, 1.01, 0.02]],
    ],
    belt: 0.99, wheel: { kind: 'cover', rim: 0.66, tire: '#1f1f21', side: '#2c2c2f' }, cabin: { seat: '#7a4a36' },
  },
  // Vexa GTi — lowered hot hatch, flared arches, tight glasshouse, big sport wheels.
  hothatch: {
    L: 3.95, width: 1.74, rx: 0.64, fx: 3.2, r: 0.315, tireW: 0.125, rearTireW: 0.125, sill: 0.21, archGap: 0.022, flare: 0.045,
    profile: [[0.09, 0.2, 0.02], [0, 0.3, 0.03], [0, 0.66, 0.05], [0.1, 0.96, 0.06], [0.36, 1.25, 0.08], [0.62, 1.31, 0.1], [1.82, 1.33, 0.12, 'g'],
      [2.58, 0.92, 0.03], [3.58, 0.79, 0.14], [3.93, 0.62, 0.07], [3.95, 0.3, 0.04], [3.86, 0.19, 0.02]],
    glass: [
      [[0.42, 0.97, 0.03], [0.62, 1.22, 0.05], [1.1, 1.26, 0.03], [1.18, 0.97, 0.02]],
      [[1.29, 0.97, 0.02], [1.29, 1.27, 0.03], [1.85, 1.27, 0.05], [2.45, 0.96, 0.02]],
    ],
    belt: 0.95, wheel: { kind: 'sport', rim: 0.74, tire: '#171718', side: '#232325', caliper: '#d8312a' }, cabin: { seat: '#b0262c' },
  },
  // Ironhorse 455 — long-hood muscle coupe, low cabin, fastback, broad rear haunches.
  muscle: {
    L: 4.85, width: 1.88, rx: 0.95, fx: 3.8, r: 0.345, tireW: 0.13, rearTireW: 0.16, sill: 0.25, archGap: 0.035, flare: 0.05,
    profile: [[0.08, 0.27, 0.02], [0, 0.4, 0.03], [0, 0.76, 0.03], [0.05, 0.87, 0.03], [0.82, 0.9, 0.1], [1.16, 0.93, 0.06],
      [1.95, 1.26, 0.18], [2.62, 1.27, 0.12, 'g'], [3.08, 0.95, 0.03], [4.58, 0.93, 0.05], [4.86, 0.91, 0.02], [4.87, 0.38, 0.03], [4.78, 0.26, 0.02]],
    glass: [
      [[1.34, 0.97, 0.02], [1.9, 1.2, 0.06], [2.0, 1.21, 0.02], [2.0, 0.97, 0.02]],
      [[2.09, 0.97, 0.02], [2.09, 1.22, 0.03], [2.58, 1.23, 0.06], [2.98, 0.97, 0.02]],
    ],
    belt: 0.95, wheel: { kind: 'dish', rim: 0.66, tire: '#151515', side: '#202020', caliper: '#3a3f44' }, cabin: { seat: '#3a2a1e' },
  },
  // Altamar GT — long-tailed coastal grand tourer: covered lamps, oval mouth, chrome beltline, centre-lock wheels.
  tourer: {
    L: 4.75, width: 1.9, rx: 0.98, fx: 3.82, r: 0.34, tireW: 0.13, rearTireW: 0.15, sill: 0.24, archGap: 0.03, flare: 0.03,
    profile: [[0.1, 0.27, 0.02], [0, 0.37, 0.03], [0.01, 0.68, 0.07], [0.28, 0.86, 0.2], [1.05, 1.0, 0.3], [1.95, 1.21, 0.28], [2.52, 1.23, 0.12, 'g'],
      [3.04, 0.92, 0.03], [4.42, 0.8, 0.2], [4.74, 0.62, 0.14], [4.75, 0.36, 0.04], [4.66, 0.25, 0.02]],
    glass: [
      [[1.27, 0.98, 0.02], [1.82, 1.15, 0.08], [1.9, 1.16, 0.02], [1.9, 0.98, 0.02]],
      [[1.98, 0.98, 0.02], [1.98, 1.18, 0.03], [2.48, 1.19, 0.06], [2.94, 0.97, 0.02]],
    ],
    belt: 0.96, wheel: { kind: 'center', rim: 0.74, tire: '#141414', side: '#1f1f1f', caliper: '#c9a14a' }, cabin: { seat: '#e8d5ae' },
  },
  // Kestrel 1600 — boxy, stripped lightweight coupe: short overhangs, box flares, a ducktail, square lamps.
  tuner: {
    L: 3.98, width: 1.66, rx: 0.72, fx: 3.08, r: 0.3, tireW: 0.125, rearTireW: 0.13, sill: 0.22, archGap: 0.022, flare: 0.055,
    profile: [[0.08, 0.22, 0.02], [0, 0.32, 0.03], [0, 0.72, 0.03], [0.03, 0.86, 0.02], [0.4, 0.88, 0.05], [1.0, 1.22, 0.08], [1.95, 1.25, 0.07, 'g'],
      [2.55, 0.89, 0.03], [3.7, 0.76, 0.05], [3.96, 0.62, 0.04], [3.98, 0.3, 0.03], [3.9, 0.21, 0.02]],
    glass: [
      [[1.06, 0.91, 0.02], [1.13, 1.17, 0.03], [1.5, 1.2, 0.02], [1.5, 0.91, 0.02]],
      [[1.6, 0.91, 0.02], [1.6, 1.2, 0.02], [1.93, 1.2, 0.04], [2.43, 0.91, 0.02]],
    ],
    belt: 0.9, wheel: { kind: 'sport', rim: 0.72, tire: '#151516', side: '#222224', caliper: '#f2b33d' }, cabin: { seat: '#1f2124', cage: true },
  },
  // Lumen RS — cab-forward hybrid hypercar: low nose, long tail, light-bar face, aero wheels.
  super: {
    L: 4.6, width: 1.98, rx: 0.98, fx: 3.66, r: 0.35, tireW: 0.14, rearTireW: 0.17, sill: 0.16, archGap: 0.022, flare: 0.04,
    profile: [[0.1, 0.18, 0.02], [0, 0.3, 0.03], [0, 0.7, 0.04], [0.14, 0.86, 0.06], [1.35, 0.98, 0.3], [2.05, 1.13, 0.22], [2.6, 1.1, 0.12, 'g'],
      [3.3, 0.76, 0.08], [4.35, 0.55, 0.14], [4.6, 0.42, 0.06], [4.6, 0.28, 0.03], [4.5, 0.17, 0.02]],
    glass: [
      [[1.55, 0.93, 0.02], [1.78, 1.04, 0.05], [1.96, 1.06, 0.02], [1.96, 0.93, 0.02]],
      [[2.04, 0.88, 0.02], [2.12, 1.07, 0.04], [2.55, 1.06, 0.06], [3.16, 0.8, 0.02]],
    ],
    belt: 0.88, wheel: { kind: 'aero', rim: 0.76, tire: '#121214', side: '#1c1c20', caliper: '#b9a6ff' },
    cabin: { seat: '#3b2b6e' },
  },
  // Corvo Rally — compact AWD rally coupe on raised suspension: roof scoop, light pod, mud flaps, gravel wheels.
  rally: {
    L: 4.15, width: 1.76, rx: 0.74, fx: 3.3, r: 0.33, tireW: 0.13, rearTireW: 0.13, sill: 0.33, archGap: 0.08, flare: 0.06,
    profile: [[0.08, 0.33, 0.02], [0, 0.43, 0.03], [0, 0.82, 0.04], [0.1, 1.02, 0.06], [0.46, 1.36, 0.1], [0.78, 1.44, 0.1], [1.95, 1.45, 0.1, 'g'],
      [2.62, 1.03, 0.03], [3.68, 0.92, 0.12], [4.1, 0.78, 0.07], [4.15, 0.45, 0.04], [4.05, 0.33, 0.02]],
    glass: [
      [[0.52, 1.07, 0.03], [0.8, 1.37, 0.05], [1.22, 1.39, 0.03], [1.26, 1.07, 0.02]],
      [[1.37, 1.07, 0.02], [1.37, 1.39, 0.03], [1.92, 1.39, 0.05], [2.5, 1.06, 0.02]],
    ],
    belt: 1.05, wheel: { kind: 'gravel', rim: 0.66, tire: '#1b1b1c', side: '#2a2a2c', caliper: '#e0a91f', rimCol: '#f1f2ee' },
    cabin: { seat: '#1d4f9e', cage: true },
  },
  // Strata GTR — wide front-engined endurance racer: splitter, swan-neck wing, louvred hood, race numbers.
  gt: {
    L: 4.78, width: 2.02, rx: 0.96, fx: 3.86, r: 0.35, tireW: 0.15, rearTireW: 0.17, sill: 0.15, archGap: 0.02, flare: 0.07,
    profile: [[0.06, 0.16, 0.02], [0, 0.28, 0.03], [0, 0.8, 0.04], [0.12, 0.92, 0.04], [0.95, 1.0, 0.3], [1.7, 1.2, 0.26], [2.36, 1.21, 0.12, 'g'],
      [3.02, 0.88, 0.05], [4.4, 0.74, 0.22], [4.74, 0.56, 0.1], [4.78, 0.3, 0.04], [4.68, 0.15, 0.02]],
    glass: [
      [[1.14, 0.96, 0.02], [1.62, 1.12, 0.06], [1.88, 1.14, 0.02], [1.88, 0.96, 0.02]],
      [[1.97, 0.96, 0.02], [1.97, 1.15, 0.03], [2.32, 1.16, 0.05], [2.9, 0.93, 0.02]],
    ],
    belt: 0.94, wheel: { kind: 'race', rim: 0.76, tire: '#121213', side: '#1d1d1f', caliper: '#e33b2e', rimCol: '#2a2d31' },
    cabin: { seat: '#c2202a', cage: true, single: true }, number: '27',
  },
  // Halcyon X — closed-cockpit endgame prototype: bubble canopy, shark fin, light blade, full-width wing.
  proto: {
    L: 4.9, width: 2.0, rx: 0.98, fx: 3.98, r: 0.34, tireW: 0.15, rearTireW: 0.17, sill: 0.11, archGap: 0.018, flare: 0.08,
    profile: [[0.05, 0.12, 0.02], [0, 0.24, 0.03], [0, 0.88, 0.03], [0.08, 0.94, 0.03], [1.35, 0.98, 0.25], [2.15, 1.12, 0.26], [2.9, 1.13, 0.16, 'g'],
      [3.44, 0.86, 0.1], [4.2, 0.82, 0.22], [4.62, 0.52, 0.16], [4.9, 0.3, 0.05], [4.9, 0.17, 0.02], [4.8, 0.1, 0.01]],
    glass: [
      [[2.25, 0.91, 0.03], [2.32, 1.06, 0.06], [2.86, 1.08, 0.06], [3.3, 0.88, 0.03]],
    ],
    belt: 0.88, wheel: { kind: 'aero', rim: 0.78, tire: '#111113', side: '#1b1b1f', caliper: '#36f0d0' },
    cabin: { seat: '#1e2a30', single: true },
  },
  // Vireo 9R — short, nimble mid-engine V10 coupe: cab-forward teardrop canopy, deep side scoop, glass engine
  // cover, high twin exits through the deck, a ducktail. The shortest wheelbase of the supercars.
  vireo: {
    L: 4.35, width: 1.96, rx: 0.9, fx: 3.46, r: 0.34, tireW: 0.14, rearTireW: 0.165, sill: 0.15, archGap: 0.02, flare: 0.05,
    profile: [[0.07, 0.17, 0.02], [0, 0.3, 0.03], [0, 0.74, 0.03], [0.05, 0.88, 0.02], [0.3, 0.86, 0.04], [0.62, 0.9, 0.1], [1.5, 1.06, 0.22],
      [2.0, 1.15, 0.2], [2.42, 1.13, 0.12, 'g'], [3.16, 0.8, 0.06], [4.0, 0.64, 0.18], [4.32, 0.48, 0.08], [4.35, 0.3, 0.03], [4.26, 0.15, 0.02]],
    glass: [
      [[1.64, 0.86, 0.03], [1.96, 1.05, 0.07], [2.37, 1.07, 0.04], [3.0, 0.81, 0.03]],
    ],
    belt: 0.84, wheel: { kind: 'forged', rim: 0.78, tire: '#121214', side: '#1d1d20', caliper: '#f4f1ea', rimCol: '#1a1b1f' },
    cabin: { seat: '#e23c2e' },
  },
  // Mako TT — wide front-engined twin-turbo brute: long hood with a power bulge and heat extractors, cabin set
  // far back, fastback into a kicked-up tail, shark gills behind the front wheels, quad exits.
  mako: {
    L: 4.62, width: 2.06, rx: 0.92, fx: 3.6, r: 0.355, tireW: 0.15, rearTireW: 0.18, sill: 0.17, archGap: 0.022, flare: 0.085,
    profile: [[0.07, 0.19, 0.02], [0, 0.33, 0.03], [0, 0.8, 0.03], [0.04, 0.93, 0.02], [0.42, 0.92, 0.06], [1.15, 1.17, 0.24], [1.75, 1.24, 0.16],
      [2.12, 1.22, 0.1, 'g'], [2.76, 0.9, 0.05], [4.12, 0.79, 0.16], [4.56, 0.62, 0.1], [4.62, 0.36, 0.04], [4.52, 0.18, 0.02]],
    glass: [
      [[1.2, 0.94, 0.02], [1.52, 1.13, 0.07], [1.86, 1.16, 0.03], [1.86, 0.94, 0.02]],
      [[1.95, 0.94, 0.02], [1.95, 1.16, 0.03], [2.1, 1.17, 0.05], [2.62, 0.93, 0.02]],
    ],
    belt: 0.92, wheel: { kind: 'split', rim: 0.76, tire: '#111112', side: '#1c1c1e', caliper: '#c7f23a', rimCol: '#3a3d42' },
    cabin: { seat: '#151719' },
  },
  // Sovereign — the flagship: a long, very low mid-engined V12 hybrid with a canopy cabin, flying buttresses over
  // a louvred engine deck, a long tail, and a blade of light across the nose and the tail.
  sovereign: {
    L: 5.0, width: 2.04, rx: 1.02, fx: 4.0, r: 0.36, tireW: 0.14, rearTireW: 0.17, sill: 0.13, archGap: 0.018, flare: 0.04,
    profile: [[0.06, 0.15, 0.02], [0, 0.29, 0.03], [0, 0.68, 0.06], [0.1, 0.8, 0.05], [1.2, 0.9, 0.3], [2.2, 1.08, 0.32], [2.78, 1.09, 0.16, 'g'],
      [3.52, 0.78, 0.08], [4.55, 0.62, 0.22], [4.97, 0.42, 0.08], [5.0, 0.28, 0.03], [4.9, 0.13, 0.02]],
    glass: [
      [[1.78, 0.86, 0.03], [2.04, 0.98, 0.05], [2.2, 0.99, 0.02], [2.2, 0.86, 0.02]],
      [[2.3, 0.85, 0.03], [2.42, 1.02, 0.06], [2.76, 1.04, 0.04], [3.36, 0.8, 0.03]],
    ],
    belt: 0.82, wheel: { kind: 'blade', rim: 0.8, tire: '#111113', side: '#1c1c1f', caliper: '#c9a24a', rimCol: '#dcdfe2' },
    cabin: { seat: '#6b3a24' },
  },
  // Ardent Spyder — featherweight open-top track car: no roof, a low wraparound screen, a driver in a helmet between
  // two roll hoops, an exposed carbon tub, short overhangs, a pointed nose with dive planes, bronze magnesium wheels.
  ardent: {
    L: 4.05, width: 1.9, rx: 0.82, fx: 3.3, r: 0.33, tireW: 0.15, rearTireW: 0.175, sill: 0.17, archGap: 0.02, flare: 0.06,
    profile: [[0.07, 0.19, 0.02], [0, 0.32, 0.03], [0, 0.66, 0.03], [0.05, 0.8, 0.02], [0.55, 0.84, 0.06], [1.3, 0.92, 0.1], [1.52, 0.9, 0.03],
      [1.6, 0.79, 0.02], [2.36, 0.79, 0.02], [2.42, 1.0, 0.02, 'g'], [2.74, 0.83, 0.04], [3.55, 0.7, 0.14], [3.96, 0.5, 0.08], [4.05, 0.3, 0.03], [3.95, 0.17, 0.02]],
    glass: [],
    belt: 0.76, wheel: { kind: 'mag', rim: 0.78, tire: '#121214', side: '#1e1e21', caliper: '#f26a1b', rimCol: '#a8763a' },
    cabin: { seat: '#1d2026', single: true },
  },
  // Meridian LT — long-tail highway supercar: a low, long nose, a cab-forward glass canopy, the longest wheelbase
  // and tail in the game with twin fins, a full-width light bar front and rear, turbofan wheels.
  meridian: {
    L: 5.25, width: 2.02, rx: 1.16, fx: 4.24, r: 0.36, tireW: 0.14, rearTireW: 0.165, sill: 0.14, archGap: 0.018, flare: 0.03,
    profile: [[0.05, 0.15, 0.02], [0, 0.28, 0.03], [0.01, 0.6, 0.05], [0.3, 0.72, 0.22], [1.55, 0.88, 0.35], [2.35, 1.08, 0.3], [3.0, 1.1, 0.18, 'g'],
      [3.66, 0.77, 0.08], [4.85, 0.56, 0.25], [5.22, 0.41, 0.08], [5.25, 0.27, 0.03], [5.15, 0.13, 0.02]],
    glass: [
      [[2.0, 0.86, 0.04], [2.5, 1.05, 0.12], [2.98, 1.07, 0.06], [3.56, 0.79, 0.03]],
    ],
    belt: 0.8, wheel: { kind: 'fan', rim: 0.8, tire: '#111113', side: '#1c1d20', caliper: '#e8edf3', rimCol: '#c9d1da' },
    cabin: { seat: '#d9dde2' },
  },
  // Tempest E4 — four-motor electric flagship: a smooth high fastback with a cut-off tail, no grille, a light blade
  // that wraps the nose, a floating blade over the rear arch, flush everything, cyan-lit aero disc wheels.
  tempest: {
    L: 4.95, width: 2.04, rx: 1.0, fx: 4.0, r: 0.365, tireW: 0.15, rearTireW: 0.165, sill: 0.15, archGap: 0.018, flare: 0.05,
    profile: [[0.06, 0.15, 0.02], [0, 0.3, 0.03], [0, 0.68, 0.04], [0.08, 0.84, 0.04], [0.85, 0.95, 0.3], [2.0, 1.16, 0.45], [2.75, 1.16, 0.22, 'g'],
      [3.55, 0.8, 0.12], [4.6, 0.58, 0.25], [4.93, 0.42, 0.1], [4.95, 0.26, 0.03], [4.85, 0.13, 0.02]],
    glass: [
      [[1.8, 0.9, 0.04], [2.2, 1.09, 0.12], [2.72, 1.1, 0.06], [3.4, 0.83, 0.03]],
    ],
    belt: 0.86, wheel: { kind: 'disc', rim: 0.8, tire: '#0f0f11', side: '#1a1b1e', caliper: '#5ef2ff', rimCol: '#1b2026' },
    cabin: { seat: '#2a3138' },
  },
  // 1.16 Night Shift — Wisp S: a tiny featherweight. A low wedge nose with faired round lamps, a bubble canopy set
  // mid-car, a short ducktail, thin-skinned open arches over cream dimple discs, green accents.
  wisp: {
    L: 3.55, width: 1.62, rx: 0.62, fx: 2.9, r: 0.29, tireW: 0.13, rearTireW: 0.14, sill: 0.2, archGap: 0.07, flare: 0.02,
    profile: [[0.06, 0.2, 0.02], [0, 0.3, 0.03], [0, 0.6, 0.03], [0.05, 0.73, 0.02], [0.45, 0.76, 0.06], [0.98, 0.8, 0.06], [1.2, 0.96, 0.2],
      [1.62, 1.12, 0.3], [1.95, 1.12, 0.2, 'g'], [2.42, 0.84, 0.05], [2.95, 0.79, 0.12], [3.38, 0.67, 0.1], [3.55, 0.58, 0.04], [3.55, 0.36, 0.04], [3.47, 0.2, 0.02]],
    glass: [
      [[1.18, 0.83, 0.04], [1.42, 1.0, 0.12], [1.92, 1.05, 0.08], [2.33, 0.83, 0.03]],
    ],
    belt: 0.81, wheel: { kind: 'dimple', rim: 0.72, tire: '#151516', side: '#242426', caliper: '#1f8a5b', rimCol: '#ece6d4' },
    cabin: { seat: '#1f8a5b' },
  },
  // Monsoon GT-T — a wide, long-hooded turbo coupe: the cabin set far back, a fastback, bolt-on box flares, a big
  // intercooler grin, slim lamps with amber running lights, one fat exhaust, deep lip dishes.
  monsoon: {
    L: 4.7, width: 2.0, rx: 0.94, fx: 3.74, r: 0.35, tireW: 0.15, rearTireW: 0.17, sill: 0.19, archGap: 0.025, flare: 0,
    profile: [[0.07, 0.2, 0.02], [0, 0.32, 0.03], [0, 0.78, 0.03], [0.05, 0.9, 0.03], [0.6, 0.93, 0.08], [1.05, 1.0, 0.12], [1.6, 1.27, 0.16],
      [2.3, 1.29, 0.12, 'g'], [2.85, 0.98, 0.04], [4.35, 0.88, 0.1], [4.66, 0.78, 0.06], [4.7, 0.36, 0.04], [4.6, 0.2, 0.02]],
    glass: [
      [[1.2, 0.98, 0.02], [1.62, 1.21, 0.08], [2.1, 1.23, 0.03], [2.1, 0.98, 0.02]],
      [[2.2, 0.98, 0.02], [2.2, 1.23, 0.03], [2.3, 1.23, 0.05], [2.74, 0.98, 0.02]],
    ],
    belt: 0.96, wheel: { kind: 'lipdish', rim: 0.76, tire: '#121213', side: '#1f1f21', caliper: '#f2b134', rimCol: '#3b4048' },
    cabin: { seat: '#2b2420' },
  },
  // 1.17 Car Mastery — Scamp R: a tiny, stubby rally hatch on raised springs. Upright tail, a tall glasshouse, a short
  // bonnet, open arches over white pepperpots, mud flaps, a light bar on the roof and two spotlights on the bonnet.
  scamp: {
    L: 3.42, width: 1.62, rx: 0.6, fx: 2.84, r: 0.3, tireW: 0.125, rearTireW: 0.125, sill: 0.36, archGap: 0.085, flare: 0.04,
    profile: [[0.07, 0.36, 0.02], [0, 0.46, 0.03], [0, 0.84, 0.05], [0.05, 1.1, 0.06], [0.28, 1.42, 0.08], [0.5, 1.47, 0.1], [1.72, 1.48, 0.12, 'g'],
      [2.32, 1.06, 0.03], [3.12, 0.97, 0.14], [3.4, 0.82, 0.06], [3.42, 0.48, 0.04], [3.34, 0.36, 0.02]],
    glass: [
      [[0.34, 1.13, 0.03], [0.54, 1.4, 0.05], [1.0, 1.42, 0.03], [1.06, 1.13, 0.02]],
      [[1.16, 1.13, 0.02], [1.16, 1.42, 0.03], [1.7, 1.42, 0.05], [2.2, 1.12, 0.02]],
    ],
    belt: 1.1, wheel: { kind: 'pot', rim: 0.66, tire: '#1b1b1c', side: '#2a2a2c', caliper: '#d6402b', rimCol: '#f1f1ec' },
    cabin: { seat: '#d6402b', cage: true },
  },
  // Vandal SS — a muscular street coupe: a raked stance (low nose, high tail), broad rear haunches over fat rear tyres, a
  // short ducktail deck, a notchback roof, a long hood with a shaker scoop through it, black with gold.
  vandal: {
    L: 4.68, width: 1.96, rx: 0.92, fx: 3.66, r: 0.35, tireW: 0.13, rearTireW: 0.21, sill: 0.22, archGap: 0.03, flare: 0.075,
    profile: [[0.08, 0.24, 0.02], [0, 0.36, 0.03], [0, 0.88, 0.03], [0.05, 1.0, 0.02], [0.7, 1.0, 0.08], [1.12, 1.03, 0.08], [1.75, 1.29, 0.16],
      [2.38, 1.3, 0.12, 'g'], [2.96, 0.96, 0.04], [4.3, 0.8, 0.1], [4.64, 0.68, 0.06], [4.68, 0.36, 0.04], [4.58, 0.22, 0.02]],
    glass: [
      [[1.26, 1.04, 0.02], [1.72, 1.23, 0.08], [2.07, 1.25, 0.03], [2.07, 1.04, 0.02]],
      [[2.16, 1.04, 0.02], [2.16, 1.25, 0.03], [2.34, 1.25, 0.05], [2.84, 1.0, 0.02]],
    ],
    belt: 1.0, wheel: { kind: 'slot', rim: 0.68, tire: '#141414', side: '#202020', caliper: '#e8b23a', rimCol: '#e8b23a' },
    cabin: { seat: '#2a2420' },
  },
  // Stiletto LT — a low long-tail supercar: a needle nose, a narrow canopy set far forward, a very long tail with a
  // centre fin, needle-spoke wheels, white with violet.
  stiletto: {
    L: 5.34, width: 2.0, rx: 1.4, fx: 4.36, r: 0.35, tireW: 0.14, rearTireW: 0.17, sill: 0.13, archGap: 0.018, flare: 0.03,
    profile: [[0.04, 0.2, 0.02], [0, 0.32, 0.02], [0, 0.6, 0.04], [0.14, 0.72, 0.08], [1.0, 0.8, 0.3], [2.3, 0.97, 0.3], [3.02, 1.05, 0.18, 'g'],
      [3.66, 0.76, 0.08], [4.85, 0.52, 0.28], [5.3, 0.34, 0.08], [5.34, 0.25, 0.03], [5.24, 0.13, 0.02]],
    glass: [
      [[2.42, 0.86, 0.04], [2.74, 0.99, 0.1], [3.0, 1.0, 0.06], [3.54, 0.79, 0.03]],
    ],
    belt: 0.8, wheel: { kind: 'needle', rim: 0.8, tire: '#111113', side: '#1c1c1f', caliper: '#7a3cf0', rimCol: '#d9dce2' },
    cabin: { seat: '#7a3cf0', single: true },
  },
};

/** Engine bay for the service bay (hood / engine cover): span along the car, layout, cam-cover colour. */
export interface EngineDef { x0: number; x1: number; mid?: boolean; kind: 'i3' | 'i4' | 'i6' | 'v6' | 'v8' | 'v10' | 'v12' | 'e4'; col: string; turbo?: number; hybrid?: boolean; lid?: 'paint' | 'glass' | 'louvre' }
const ENGINES: Record<string, EngineDef> = {
  junker: { x0: 2.56, x1: 3.42, kind: 'i3', col: '#59605a' },
  beater: { x0: 3.12, x1: 3.95, kind: 'i4', col: '#3b4f72' },
  hothatch: { x0: 2.62, x1: 3.62, kind: 'i4', col: '#c8241d', turbo: 1 },
  muscle: { x0: 3.12, x1: 4.55, kind: 'v8', col: '#d0501f' },
  tourer: { x0: 3.08, x1: 4.38, kind: 'v12', col: '#9b1f1c' },
  tuner: { x0: 2.6, x1: 3.68, kind: 'i4', col: '#c62f22' },
  super: { x0: 0.6, x1: 1.72, mid: true, kind: 'v6', col: '#6a4fd0', hybrid: true, lid: 'louvre' },
  rally: { x0: 2.66, x1: 3.66, kind: 'i4', col: '#e0a91f', turbo: 1 },
  gt: { x0: 3.06, x1: 4.36, kind: 'v8', col: '#d6202a' },
  proto: { x0: 0.6, x1: 2.05, mid: true, kind: 'v8', col: '#36f0d0', hybrid: true, lid: 'louvre' },
  vireo: { x0: 0.6, x1: 1.5, mid: true, kind: 'v10', col: '#e23c2e', lid: 'glass' },
  mako: { x0: 2.8, x1: 4.1, kind: 'v8', col: '#c7f23a', turbo: 2 },
  sovereign: { x0: 0.72, x1: 2.0, mid: true, kind: 'v12', col: '#c9a24a', hybrid: true, lid: 'louvre' },
  ardent: { x0: 0.5, x1: 1.35, mid: true, kind: 'i4', col: '#f26a1b', lid: 'louvre' },
  meridian: { x0: 0.75, x1: 2.05, mid: true, kind: 'v12', col: '#2f6fe0', lid: 'glass' },
  tempest: { x0: 0.6, x1: 1.75, mid: true, kind: 'e4', col: '#5ef2ff', hybrid: true },
  wisp: { x0: 0.3, x1: 0.98, mid: true, kind: 'i4', col: '#1f8a5b', lid: 'louvre' },
  monsoon: { x0: 2.95, x1: 4.35, kind: 'i6', col: '#f2b134', turbo: 1 },
  scamp: { x0: 2.4, x1: 3.2, kind: 'i4', col: '#d6402b', turbo: 1 },
  vandal: { x0: 3.0, x1: 4.3, kind: 'v8', col: '#e8b23a' },
  stiletto: { x0: 0.95, x1: 2.25, mid: true, kind: 'v8', col: '#7a3cf0', hybrid: true, lid: 'glass' },
};
// opponent-only bodies (src/render/rivalArt.ts) join the same table, so geometry, sprites and lamps work as for any car
for (const [id, a] of Object.entries(RIVAL_ART)) DEFS[id] = a.def;
/** Opponent-only bodies: drawn like any car (drawCar with this id), never owned by the player. */
export const RIVAL_ART_IDS: readonly string[] = Object.keys(RIVAL_ONLY);
// 1.23 Supercar Six: the six new bodies (src/render/supercarSix.ts) join the tables as first-class player cars
for (const [id, a] of Object.entries(SIX_ART)) { DEFS[id] = a.def; ENGINES[id] = a.engine; }
ENGINES.kestrelr = { x0: 2.68, x1: 3.74, kind: 'i4', col: '#e0202e', turbo: 0 }; // 1.10 Redline: the Kestrel R's bay
const engineFor = (id: string): EngineDef => ENGINES[id] ?? ENGINES.muscle;
const defFor = (id: string): CarDef => DEFS[id] ?? DEFS.muscle;

/** Factory paint and trim the art was designed around (D copies these into CARS for the new cars). */
export const FACTORY_LOOKS: Record<string, { paint: string; trim: string }> = {
  rally: { paint: '#1f62c9', trim: '#f5c518' },
  gt: { paint: '#d5dade', trim: '#d6202a' },
  proto: { paint: '#1d4e6b', trim: '#36f0d0' },
  vireo: { paint: '#e23c2e', trim: '#f4f1ea' },
  mako: { paint: '#1c2a24', trim: '#c7f23a' },
  sovereign: { paint: '#f1ece2', trim: '#c9a24a' },
  ardent: { paint: '#f26a1b', trim: '#20242b' },
  meridian: { paint: '#2f6fe0', trim: '#e8edf3' },
  tempest: { paint: '#101418', trim: '#5ef2ff' },
  wisp: { paint: '#e8e4d8', trim: '#1f8a5b' },
  monsoon: { paint: '#2a3b5c', trim: '#f2b134' },
  scamp: { paint: '#f2f0e6', trim: '#d6402b' }, vandal: { paint: '#1d1d22', trim: '#e8b23a' }, stiletto: { paint: '#e7e9ee', trim: '#7a3cf0' }, // 1.17
  ...Object.fromEntries(Object.entries(SIX_ART).map(([id, a]) => [id, a.look])), // 1.23
};
/** Ids that have their own drawing (the rest fall back to the muscle body). */
export const ART_CARS = ['junker', 'beater', 'hothatch', 'muscle', 'tourer', 'tuner', 'super', 'rally', 'gt', 'proto', 'vireo', 'mako', 'sovereign', 'ardent', 'meridian', 'tempest', 'kestrelr' /* 1.10 Redline */, 'wisp', 'monsoon' /* 1.16 Night Shift */, 'scamp', 'vandal', 'stiletto' /* 1.17 Car Mastery */,
  'spectre', 'raijin', 'corsair', 'zephyr', 'nocturne', 'vortex' /* 1.23 Supercar Six */, 'zenith', 'obsidian', 'aurora', 'tachyon', 'helion' /* 1.29 Apex */] as const;
/** The supercars shown on a turning platform under a spotlight in the Showroom. */
export const PLATFORM_CARS: readonly string[] = ['vireo', 'mako', 'sovereign', 'ardent', 'meridian', 'tempest', 'spectre', 'raijin', 'corsair', 'zephyr', 'nocturne', 'vortex', 'zenith', 'obsidian', 'aurora', 'tachyon', 'helion'];
/** Mid-engined cars (engine / motors behind the cabin): the service bay opens the rear cover on these. */
export const MID_ENGINE_CARS: readonly string[] = Object.keys(ENGINES).filter((id) => ENGINES[id].mid);

/** Real length of each class, so the race can show the Muscle longer than the Tapeback. */
export const carLengthM = (id: CarId | string) => defFor(id).L;

/** Tail lamp centre on the near side (metres from the tail, height) and its length along the body. */
const TAILS: Record<string, { x: number; y: number; len: number }> = {
  junker: { x: 0.06, y: 0.7, len: 0.1 }, beater: { x: 0.07, y: 0.7, len: 0.14 }, hothatch: { x: 0.04, y: 0.73, len: 0.08 },
  muscle: { x: 0.06, y: 0.67, len: 0.12 }, tourer: { x: 0.07, y: 0.615, len: 0.14 }, tuner: { x: 0.05, y: 0.68, len: 0.1 },
  super: { x: 0.04, y: 0.675, len: 0.08 }, rally: { x: 0.05, y: 0.78, len: 0.1 }, gt: { x: 0.03, y: 0.745, len: 0.06 },
  proto: { x: 0.3, y: 0.787, len: 0.6 }, vireo: { x: 0.09, y: 0.68, len: 0.1 }, mako: { x: 0.1, y: 0.776, len: 0.2 },
  sovereign: { x: 0.27, y: 0.72, len: 0.55 },
  ardent: { x: 0.06, y: 0.62, len: 0.1 }, meridian: { x: 0.36, y: 0.655, len: 0.7 }, tempest: { x: 0.16, y: 0.74, len: 0.3 },
  wisp: { x: 0.07, y: 0.62, len: 0.07 }, monsoon: { x: 0.05, y: 0.72, len: 0.12 },
  scamp: { x: 0.04, y: 0.86, len: 0.1 }, vandal: { x: 0.04, y: 0.8, len: 0.16 }, stiletto: { x: 0.05, y: 0.58, len: 0.1 },
  ...Object.fromEntries(Object.entries(SIX_ART).map(([id, a]) => [id, a.tail])), // 1.23
};
const tailOf = (id: string) => TAILS[id] ?? RIVAL_ART[id]?.tail ?? TAILS.muscle;
/** Canvas position of the near-side tail lamp for a car drawn with drawCar(ctx, id, x, y, w, …), plus its length in px. */
export function tailLampPoint(id: CarId | string, x: number, y: number, w: number): { x: number; y: number; len: number } {
  const t = tailOf(id), k = w / defFor(id).L;
  return { x: x + t.x * k, y: y - t.y * k, len: t.len * k };
}

/** Height of the headlamp centres on the front plane. */
const lampY = (id: string) => ({ hothatch: 0.54, junker: 0.59, beater: 0.65, muscle: 0.7, tourer: 0.63, tuner: 0.62, super: 0.5, rally: 0.66, gt: 0.6, proto: 0.5, vireo: 0.44, mako: 0.53, sovereign: 0.42, ardent: 0.55, meridian: 0.53, tempest: 0.5, wisp: 0.49, monsoon: 0.64, scamp: 0.72, vandal: 0.58, stiletto: 0.42 } as Record<string, number>)[id] ?? SIX_ART[id]?.lampY ?? RIVAL_ART[id]?.lampY ?? 0.65;

// ---------------------------------------------------------------- colour helpers

function rgb(hex: string): [number, number, number] {
  const m = /^#?([a-f\d]{6})$/i.exec(hex);
  if (!m) return [105, 113, 123];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const css = ([r, g, b]: number[], a = 1) => `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${a})`;
function mix(a: string, b: string, t: number, alpha = 1) {
  const A = rgb(a), B = rgb(b);
  return css(A.map((v, i) => v + (B[i] - v) * t), alpha);
}
const lit = (c: string, t: number) => (t >= 0 ? mix(c, '#ffffff', t) : mix(c, '#000000', -t));
function hexOf(c: string): string { return /^#[a-f\d]{6}$/i.test(c) ? c : '#69717b'; }

// ---------------------------------------------------------------- geometry

function rounded(vs: V[]): { pts: P[]; tags: string[] } {
  const pts: P[] = [];
  const tags: string[] = [];
  const n = vs.length;
  for (let i = 0; i < n; i++) {
    const [x, y, rad = 0, tag = ''] = vs[i];
    const prev = vs[(i - 1 + n) % n];
    const next = vs[(i + 1) % n];
    if (!rad) { pts.push({ x, y }); tags.push(tag); continue; }
    const d1x = prev[0] - x, d1y = prev[1] - y, l1 = Math.hypot(d1x, d1y);
    const d2x = next[0] - x, d2y = next[1] - y, l2 = Math.hypot(d2x, d2y);
    const r1 = Math.min(rad, l1 / 2), r2 = Math.min(rad, l2 / 2);
    const t1 = { x: x + (d1x / l1) * r1, y: y + (d1y / l1) * r1 };
    const t2 = { x: x + (d2x / l2) * r2, y: y + (d2y / l2) * r2 };
    const prevTag = (prev[3] ?? '') as string;
    for (let k = 0; k <= 5; k++) {
      const t = k / 5;
      const a = (1 - t) * (1 - t), b = 2 * (1 - t) * t, c = t * t;
      pts.push({ x: a * t1.x + b * x + c * t2.x, y: a * t1.y + b * y + c * t2.y });
      tags.push(k < 3 ? prevTag : tag);
    }
  }
  return { pts, tags };
}

interface Geo {
  out: P[]; tags: string[]; // full outline incl. arches, clockwise (y up)
  glass: P[][];
  top: { a: P; b: P }[]; // visible top-facing, non-glass edges (for stripes)
  front: P[]; // front-facing edge points, top → bottom
  D: P;
}
const geoCache = new Map<string, Geo>();

function geometry(id: string): Geo {
  const hit = geoCache.get(id);
  if (hit) return hit;
  const d = defFor(id);
  const prof = rounded(d.profile);
  // drop the closing edge front-bottom → rear-bottom: the bottom edge is generated with arches
  const out = prof.pts.slice();
  const tags = prof.tags.slice();
  const arch = (wx: number, ar: number) => {
    const cy = d.r + 0.01;
    const a0 = Math.asin(Math.max(-1, Math.min(1, (d.sill - cy) / ar)));
    const pts: P[] = [];
    for (let k = 0; k <= 16; k++) {
      const a = a0 + ((Math.PI - 2 * a0) * k) / 16;
      pts.push({ x: wx + ar * Math.cos(a), y: cy + ar * Math.sin(a) });
    }
    return pts;
  };
  const arF = d.r + d.archGap, arR = d.r + d.archGap + d.flare * 0.5;
  tags[tags.length - 1] = 'b';
  for (const [wx, ar] of [[d.fx, arF], [d.rx, arR]] as const) {
    const a = arch(wx, ar);
    out.push({ x: a[0].x, y: d.sill }); tags.push('b');
    for (let k = 0; k < a.length; k++) { out.push(a[k]); tags.push(k < a.length - 1 ? 'w' : 'b'); }
    out.push({ x: a[a.length - 1].x, y: d.sill }); tags.push('b');
  }
  const D = { x: d.width * 0.2, y: d.width * 0.085 };
  const top: Geo['top'] = [];
  const front: P[] = [];
  for (let i = 0; i < out.length; i++) {
    const a = out[i], b = out[(i + 1) % out.length];
    const n = normal(a, b);
    if (tags[i] !== 'g' && tags[i] !== 'w' && n.y > 0.55 && n.x * D.x + n.y * D.y > 0) top.push({ a, b });
    if (n.x > 0.7 && tags[i] !== 'w' && a.x > d.L * 0.6 && Math.hypot(b.x - a.x, b.y - a.y) > 1e-4) { front.push(a); front.push(b); } // (degenerate arch-end edges can face forward)
  }
  front.sort((p, q) => q.y - p.y);
  const g: Geo = { out, tags, glass: d.glass.map((w) => rounded(w).pts), top, front, D };
  geoCache.set(id, g);
  return g;
}

function normal(a: P, b: P): P {
  const ex = b.x - a.x, ey = b.y - a.y, l = Math.hypot(ex, ey) || 1;
  return { x: -ey / l, y: ex / l }; // outward for a clockwise (y-up) outline
}

function path(ctx: CanvasRenderingContext2D, pts: P[], dx = 0, dy = 0) {
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p.x + dx, p.y + dy) : ctx.moveTo(p.x + dx, p.y + dy)));
  ctx.closePath();
}
function fillPts(ctx: CanvasRenderingContext2D, pts: P[], fill: string | CanvasGradient) {
  path(ctx, pts);
  ctx.fillStyle = fill;
  ctx.fill();
}
const pt = (x: number, y: number): P => ({ x, y });

/** x of the near-side front face at height y. */
function frontX(g: Geo, y: number): number {
  let best = g.front[0] ?? { x: 0, y: 0 };
  for (const p of g.front) if (Math.abs(p.y - y) < Math.abs(best.y - y)) best = p;
  return best.x;
}
/** Point on the front fascia: u across the car (0 near side → 1 far side), at height y. */
function fp(g: Geo, u: number, y: number): P {
  return { x: frontX(g, y) + g.D.x * u, y: y + g.D.y * u };
}
function quadFP(g: Geo, u0: number, u1: number, y0: number, y1: number): P[] {
  return [fp(g, u0, y1), fp(g, u1, y1), fp(g, u1, y0), fp(g, u0, y0)];
}
function ellipseFP(g: Geo, uc: number, yc: number, ru: number, ry: number, n = 18): P[] {
  const pts: P[] = [];
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2;
    pts.push(fp(g, uc + Math.cos(a) * ru, yc + Math.sin(a) * ry));
  }
  return pts;
}

/** Extrude a closed outline along D, shading each visible face by its normal. */
function extrude(ctx: CanvasRenderingContext2D, pts: P[], tags: string[] | null, D: P, colour: (n: P, tag: string, a: P) => string | CanvasGradient | null) {
  ctx.lineJoin = 'round';
  let area = 0;
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; area += a.x * b.y - b.x * a.y; }
  const flip = area > 0 ? -1 : 1; // counter-clockwise outlines get their normals flipped
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const n0 = normal(a, b);
    const n = { x: n0.x * flip, y: n0.y * flip };
    if (n.x * D.x + n.y * D.y <= 0) continue;
    const c = colour(n, tags ? tags[i] : '', a);
    if (!c) continue;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(b.x + D.x, b.y + D.y); ctx.lineTo(a.x + D.x, a.y + D.y);
    ctx.closePath();
    ctx.fillStyle = c;
    ctx.fill();
    ctx.strokeStyle = c;
    ctx.lineWidth = 0.012;
    ctx.stroke();
  }
}

// ---------------------------------------------------------------- options

export interface CarDrawOpts {
  paint: string;
  trim?: string;
  wheelAngle?: number;
  headlights?: number; // 0..1 intensity
  cover?: number; // 0 = uncovered, 1 = fully covered
  silhouette?: boolean; // flat locked silhouette
  shadow?: boolean;
  nitro?: number; // 0..1 flame (the race passes its boost envelope: see src/render/nitroFx.ts)
  /** A Perfect boost: the flame turns gold-white and runs longer (nitro sequence, Redline). */
  nitroPerfect?: boolean;
  brake?: boolean;
  livery?: string | null; // signature-finish stripe colour
  detail?: boolean;
  /** 0..1 rotational motion blur for fast wheels (stops spokes aliasing). */
  blur?: number;
  /** Race mode: cache the body as bitmaps and draw only wheels, lights and nitro live. */
  cache?: boolean;
  /** Cosmetic choices from the Paint shop: wheel set, paint material, restoration. */
  style?: CarStyle;
  /** Mechanic Shop (master update): 0..1 hood/engine cover opening. */
  hood?: number;
  /** Mechanic Shop: highlight one service area on the car. */
  focus?: 'engine' | 'wheels' | 'body' | null;
  /** 0..1 extra key light for showroom / bay lighting (paint should respond). */
  light?: number;
  /** 1.15: 0..1 brightness of the supercar LED blades (the idle breathing glow; default 0.8). */
  pulse?: number;
  /** 1.17: race body pose (launch squat, shift settle, nitro surge; src/render/carPose.ts). The body pitches over
   *  wheels that stay on the road. */
  pose?: CarPose;
}

export type WheelSetId = 'steel' | 'turbine' | 'fivespoke' | 'dish' | 'wire' | 'aero' | 'gravel' | 'race'
  // 1.15 Sound & Style
  | 'multi' | 'mesh' | 'split' | 'forged' | 'mono' | 'deep' | 'mag' | 'blade' | 'fan' | 'disc';
export type PaintMaterial = 'metallic' | 'pearl' | 'candy' | 'matte' | 'chrome' | 'flip'
  /** 1.18 Mastery Tiers: the Legend material, a pearl colour-shift in the car's signature tones (earned, never sold) */ | 'legend';
/**
 * restore: Tapeback restoration stage — 1 rust and tape fixed, 2 straight panels and one colour, 3 brightwork.
 * livery: a graphic from LIVERIES drawn over the paint (stripes, numbers, flames …); fits every car.
 */
export interface CarStyle {
  wheel?: WheelSetId; material?: PaintMaterial; restore?: number; livery?: string;
  /** Concours restoration stage 0..3: 1 deeper gloss, 2 detailed engine bay + brighter brightwork, 3 show finish. */
  concours?: number;
  /** 1.15: body kit parts from the Customize screen (src/data/kit.ts), drawn by src/render/carKit.ts. */
  kit?: Kit;
  /** 1.18 Mastery Tiers: the car's highest mastery tier reached (the badge's metal, the showroom's Legend aura). */
  tier?: Tier;
  /** 1.26 Custom Garage: the accent colour, drawn in place of the car's trim colour (stripes, wheel centres, details). */
  accent?: string;
}

/** Liveries: graphics drawn over any car's paint, coloured to contrast with it. Catalogue/prices live in STYLE_ITEMS. */
export const LIVERIES: readonly { id: string; name: string; blurb: string }[] = [
  { id: 'stripes', name: 'Twin stripes', blurb: 'Two bold stripes nose to tail over the hood, roof and deck.' },
  { id: 'sweep', name: 'Side sweep', blurb: 'One tapered stripe that kicks up over the rear wheel.' },
  { id: 'number', name: 'Race number', blurb: 'A white door roundel with your number and a sun strip.' },
  { id: 'rally', name: 'Rally slash', blurb: 'Diagonal slashes, a door number panel and a sun strip.' },
  { id: 'flames', name: 'Flames', blurb: 'Hot-rod flames licking back from the front wheel.' },
  { id: 'checker', name: 'Checker fade', blurb: 'A chequered flag that fades along the flank.' },
  { id: 'twotone', name: 'Two-tone', blurb: 'A contrasting lower body under a fine pinstripe.' },
  { id: 'neon', name: 'Neon line', blurb: 'Glowing lines along the shoulder and sill.' },
];
export const liveryName = (id?: string) => LIVERIES.find((l) => l.id === id)?.name ?? 'None';

/** Wheel sets any car can wear: shape and colours only; the tyre and size stay the car's own. */
const WHEEL_SETS: Record<WheelSetId, Partial<WheelStyle>> = {
  steel: { kind: 'steel', rim: 0.6 },
  turbine: { kind: 'cover', rim: 0.68 },
  fivespoke: { kind: 'sport', rim: 0.74, caliper: '#d8312a' },
  dish: { kind: 'dish', rim: 0.68, caliper: '#3a3f44' },
  wire: { kind: 'center', rim: 0.74, caliper: '#c9a14a' },
  aero: { kind: 'aero', rim: 0.76, caliper: '#b9a6ff' },
  gravel: { kind: 'gravel', rim: 0.66, caliper: '#e0a91f', rimCol: '#f1f2ee' },
  race: { kind: 'race', rim: 0.76, caliper: '#e33b2e', rimCol: '#2a2d31' },
  multi: { kind: 'multi', rim: 0.76, caliper: '#3a3f44' },
  mesh: { kind: 'mesh', rim: 0.74, caliper: '#3a3f44' },
  split: { kind: 'split', rim: 0.76, caliper: '#c7f23a', rimCol: '#3a3d42' },
  forged: { kind: 'forged', rim: 0.78, caliper: '#e23c2e', rimCol: '#1a1b1f' },
  mono: { kind: 'mono', rim: 0.76, caliper: '#d8312a' },
  deep: { kind: 'deep', rim: 0.74, caliper: '#3a3f44' },
  mag: { kind: 'mag', rim: 0.74, caliper: '#f26a1b', rimCol: '#a8763a' },
  blade: { kind: 'blade', rim: 0.78, caliper: '#c9a24a' },
  fan: { kind: 'fan', rim: 0.76, caliper: '#2f6fe0', rimCol: '#c9d1da' },
  disc: { kind: 'disc', rim: 0.78, caliper: '#5ef2ff', rimCol: '#1b2026' },
};
/** 1.15 rim finishes: the colour each finish paints the rim metal. */
const RIM_FINISH: Record<string, string> = { black: '#1d1e22', gunmetal: '#4f565e', white: '#f4f4ef', bronze: '#a8733f', gold: '#d4a843', red: '#c8231f', neon: '#a6f23a', chrome: '#c3ccd4' };
const styledDefs = new Map<string, CarDef>();
function styledDef(id: string, st?: CarStyle): CarDef {
  const d = defFor(id);
  const set = st?.wheel && WHEEL_SETS[st.wheel] ? st.wheel : '';
  const sigRim = isSig(st?.kit?.rimfin) ? sigRimArt(id) : undefined; // 1.18 gold: the exclusive forged rim
  const fin = sigRim ? '' : st?.kit?.rimfin && RIM_FINISH[st.kit.rimfin] ? st.kit.rimfin : '';
  const cal = kitColour('caliper', st?.kit?.caliper) ?? '';
  if (!set && !fin && !cal && !sigRim) return d;
  const key = `${id}|${set}|${fin}|${cal}|${sigRim ? 'sig' : ''}`;
  let v = styledDefs.get(key);
  if (!v) {
    const wheel: WheelStyle = { ...d.wheel, ...(set ? WHEEL_SETS[set as WheelSetId] : {}) };
    if (fin) wheel.fin = RIM_FINISH[fin];
    if (fin === 'chrome') wheel.chrome = true;
    if (cal) wheel.caliper = cal;
    if (sigRim) { wheel.kind = 'sig'; wheel.sig = sigRim; wheel.rim = Math.max(wheel.rim, 0.76); wheel.caliper = cal || MASTERY[id as CarId]?.sig.caliper || wheel.caliper; }
    v = { ...d, wheel };
    styledDefs.set(key, v);
  }
  return v;
}
/** 1.15: the wheel design this car wears with this style (Customize: closed covers hide the callipers). */
export const wheelKindOf = (id: CarId | string, st?: CarStyle) => styledDef(id, st).wheel.kind;
/** The kit as a short stable string (cache keys). */
const kitKey = (kit?: Kit) => (kit ? KIT_SLOT_IDS.map((s) => kit[s] ?? '').join(',') : '');
const styleKey = (st?: CarStyle) => (st ? `${st.wheel ?? ''}.${st.material ?? ''}.${st.restore ?? 0}.${st.livery ?? ''}.${st.concours ?? 0}.${kitKey(st.kit)}.${st.kit?.badge ? st.tier ?? '' : ''}` : '');

// ---------------------------------------------------------------- wheels

function tireAt(ctx: CanvasRenderingContext2D, d: CarDef, cx: number, cy: number, D: P, wFrac: number, far: boolean) {
  const r = d.r;
  const ox = D.x * wFrac, oy = D.y * wFrac;
  const len = Math.hypot(ox, oy) || 1;
  const px = (-oy / len) * r, py = (ox / len) * r;
  // tread band between the inner and outer sidewall
  ctx.fillStyle = far ? '#0b0b0c' : '#121213';
  ctx.beginPath(); ctx.arc(cx + ox, cy + oy, r, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(cx + px, cy + py); ctx.lineTo(cx + ox + px, cy + oy + py); ctx.lineTo(cx + ox - px, cy + oy - py); ctx.lineTo(cx - px, cy - py);
  ctx.closePath(); ctx.fill();
}

function wheel(ctx: CanvasRenderingContext2D, _id: string, d: CarDef, wx: number, rear: boolean, angle: number, detail: boolean, D: P, blur = 0, polish = 0) {
  const r = d.r;
  const cy = r;
  tireAt(ctx, d, wx, cy, D, rear ? d.rearTireW : d.tireW, false);
  // sidewall
  const sw = ctx.createRadialGradient(wx - r * 0.25, cy + r * 0.3, r * 0.2, wx, cy, r);
  sw.addColorStop(0, d.wheel.side ?? '#2a2a2a');
  sw.addColorStop(1, d.wheel.tire);
  ctx.fillStyle = sw;
  ctx.beginPath(); ctx.arc(wx, cy, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = polish >= 3 ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.07)';
  ctx.lineWidth = r * 0.03;
  ctx.beginPath(); ctx.arc(wx, cy, r * 0.93, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke();
  const R = r * d.wheel.rim;
  if (detail) {
    // 1.16 tyre depth: the sidewall bulges into the key light above and rolls into shadow below, with a dark bead
    // where it meets the rim (close-ups only: the race path stays as cheap as before)
    ctx.lineWidth = (r - R) * 0.55;
    ctx.strokeStyle = 'rgba(255,255,255,0.07)';
    ctx.beginPath(); ctx.arc(wx, cy, (r + R) / 2 + (r - R) * 0.05, Math.PI * 0.22, Math.PI * 0.78); ctx.stroke();
    ctx.strokeStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.arc(wx, cy, (r + R) / 2, Math.PI * 1.2, Math.PI * 1.8); ctx.stroke();
    ctx.strokeStyle = 'rgba(0,0,0,0.75)'; ctx.lineWidth = r * 0.035;
    ctx.beginPath(); ctx.arc(wx, cy, R * 1.035, 0, Math.PI * 2); ctx.stroke();
  }
  if (d.wheel.kind === 'gravel') {
    // chunky gravel tread blocks around the shoulder
    ctx.fillStyle = '#2c2c2e';
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2 - angle;
      ctx.beginPath(); ctx.arc(wx + Math.cos(a) * r * 0.97, cy + Math.sin(a) * r * 0.97, r * 0.07, 0, Math.PI * 2); ctx.fill();
    }
  }
  if (d.wheel.kind === 'dish' && detail) {
    // raised white letters ring on the restored muscle tyre
    ctx.strokeStyle = 'rgba(236,230,214,0.55)';
    ctx.lineWidth = r * 0.035;
    ctx.setLineDash([r * 0.08, r * 0.05]);
    ctx.beginPath(); ctx.arc(wx, cy, (R + r) / 2, Math.PI * 0.2, Math.PI * 0.8); ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.save();
  ctx.translate(wx, cy);
  const k = d.wheel.kind;
  const fin = d.wheel.fin; // 1.15 rim finish (Customize)
  const six = SIX_RIMS[k as SixRim] as (typeof SIX_RIMS)[SixRim] | undefined;
  const dark = k === 'race' || k === 'aero' || k === 'forged' || k === 'split' || k === 'disc' || k === 'lipdish';
  const braked = k !== 'steel' && k !== 'cover';
  if (!detail && blur >= 0.6 && k === 'sig' && d.wheel.sig) {
    // 1.18: the signature forged rim at race speed: its own disc, a strobe of its spokes and the gold centre lock
    drawSigRimRace(ctx, R, d.wheel.sig, angle, blur);
    raceLip(ctx, R);
    if (d.wheel.caliper) {
      ctx.fillStyle = d.wheel.caliper;
      ctx.beginPath(); ctx.arc(0, 0, R * 0.8, Math.PI * 0.55, Math.PI * 0.95); ctx.arc(0, 0, R * 0.56, Math.PI * 0.95, Math.PI * 0.55, true); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    return;
  }
  if (!detail && blur >= 0.6) {
    // fully blurred at race speed: spokes cannot be seen, so draw only the smeared disc (cheaper than the rim)
    ctx.fillStyle = '#07080a';
    ctx.beginPath(); ctx.arc(0, 0, R * 1.02, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = fin ? lit(fin, -0.3) : six ? SIX_RIM_TONE[k as SixRim][0] : k === 'pot' ? 'rgb(206,206,200)' : k === 'slot' ? 'rgb(176,134,44)' : k === 'needle' ? 'rgb(120,126,136)' : k === 'dimple' ? 'rgb(196,190,172)' : k === 'steel' ? 'rgb(70,74,77)' : k === 'gravel' ? 'rgb(190,192,188)' : k === 'mag' ? 'rgb(122,92,58)' : k === 'fan' ? 'rgb(172,180,190)' : dark ? 'rgb(52,54,60)' : k === 'blade' ? 'rgb(150,154,158)' : 'rgb(96,101,106)';
    ctx.beginPath(); ctx.arc(0, 0, R * 0.92, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = fin ? lit(fin, 0.1) : six ? SIX_RIM_TONE[k as SixRim][1] : k === 'pot' ? 'rgb(30,32,36)' : k === 'slot' ? 'rgb(20,21,24)' : k === 'needle' ? 'rgb(122,60,240)' : k === 'dimple' ? 'rgb(232,228,214)' : k === 'lipdish' ? 'rgb(60,64,70)' : k === 'steel' ? 'rgb(120,124,126)' : k === 'gravel' ? 'rgb(232,233,228)' : k === 'race' || k === 'aero' ? (d.wheel.caliper ?? '#888') : k === 'mag' ? 'rgb(176,136,84)' : k === 'disc' ? 'rgb(36,42,50)' : 'rgb(170,176,182)';
    ctx.beginPath(); ctx.arc(0, 0, R * 0.55, 0, Math.PI * 2); ctx.fill();
    if (k === 'disc') { ctx.strokeStyle = d.wheel.caliper ?? '#5ef2ff'; ctx.lineWidth = R * 0.05; ctx.beginPath(); ctx.arc(0, 0, R * 0.86, 0, Math.PI * 2); ctx.stroke(); }
    ctx.strokeStyle = 'rgba(255,255,255,0.3)'; ctx.lineWidth = R * 0.04;
    for (const q of [0.45, 0.72]) { ctx.beginPath(); ctx.arc(0, 0, R * q, angle % 6, (angle % 6) + 2.2); ctx.stroke(); }
    raceRim(ctx, d, R, angle, blur); // 1.17: the wheel's own pattern and a lit lip, readable at race size
    if (braked && d.wheel.caliper) {
      // the caliper does not spin, so it stays sharp through the blur and carries the car's colour into the race
      ctx.fillStyle = d.wheel.caliper;
      ctx.beginPath(); ctx.arc(0, 0, R * 0.8, Math.PI * 0.55, Math.PI * 0.95); ctx.arc(0, 0, R * 0.56, Math.PI * 0.95, Math.PI * 0.55, true); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    return;
  }
  // wheel barrel: a dark inner well offset toward the car so the rim reads deep
  ctx.fillStyle = '#07080a';
  ctx.beginPath(); ctx.arc(0, 0, R * 1.02, 0, Math.PI * 2); ctx.fill();
  const well = ctx.createRadialGradient(D.x * 0.08, D.y * 0.08, R * 0.2, 0, 0, R);
  well.addColorStop(0, '#2a2e33'); well.addColorStop(1, '#0b0c0e');
  ctx.fillStyle = well;
  ctx.beginPath(); ctx.arc(D.x * 0.05, D.y * 0.05, R * 0.94, 0, Math.PI * 2); ctx.fill();
  if (braked) {
    // brake disc (with a machined ring) and caliper sit behind the spokes and do not rotate
    const big = k === 'race' || k === 'aero' || k === 'forged' || k === 'split' || k === 'blade' || k === 'mag' || k === 'fan' || k === 'disc' || k === 'mesh' || k === 'mono' || k === 'deep' || k === 'multi' || k === 'sig' || k === 'lipdish' || k === 'dimple' || k === 'pot' || k === 'slot' || k === 'needle' || !!six;
    const disc = ctx.createRadialGradient(-R * 0.2, R * 0.2, R * 0.1, 0, 0, R * 0.8);
    if (big) { disc.addColorStop(0, '#5d6268'); disc.addColorStop(0.6, '#3d4146'); disc.addColorStop(1, '#2a2d31'); } // carbon-ceramic
    else { disc.addColorStop(0, '#9aa1a8'); disc.addColorStop(1, '#4d5258'); }
    ctx.fillStyle = disc;
    ctx.beginPath(); ctx.arc(0, 0, R * 0.82, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(30,33,36,0.6)'; ctx.lineWidth = R * 0.04;
    ctx.beginPath(); ctx.arc(0, 0, R * 0.62, 0, Math.PI * 2); ctx.stroke();
    if (detail) {
      // cross-drilled rotor face (the holes turn with the wheel), then the fixed caliper with its bridge and highlight
      ctx.save(); ctx.rotate(-angle);
      ctx.fillStyle = 'rgba(12,13,15,0.7)';
      for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2, rr = R * (i % 2 ? 0.7 : 0.76); ctx.beginPath(); ctx.arc(Math.cos(a) * rr, Math.sin(a) * rr, R * 0.022, 0, Math.PI * 2); ctx.fill(); }
      ctx.restore();
      const cal = d.wheel.caliper ?? '#3a3f44';
      ctx.fillStyle = lit(hexOf(cal), -0.35);
      ctx.beginPath(); ctx.arc(0, 0, R * 0.84, Math.PI * 0.5, Math.PI * 1.0); ctx.arc(0, 0, R * 0.48, Math.PI * 1.0, Math.PI * 0.5, true); ctx.closePath(); ctx.fill();
      ctx.fillStyle = cal;
      ctx.beginPath(); ctx.arc(0, 0, R * 0.8, Math.PI * 0.52, Math.PI * 0.98); ctx.arc(0, 0, R * 0.52, Math.PI * 0.98, Math.PI * 0.52, true); ctx.closePath(); ctx.fill();
      ctx.fillStyle = `rgba(255,255,255,${polish >= 3 ? 0.6 : 0.3})`;
      ctx.beginPath(); ctx.arc(0, 0, R * 0.77, Math.PI * 0.6, Math.PI * 0.8); ctx.arc(0, 0, R * 0.72, Math.PI * 0.8, Math.PI * 0.6, true); ctx.closePath(); ctx.fill();
    } else if (d.wheel.caliper) {
      ctx.fillStyle = d.wheel.caliper;
      ctx.beginPath(); ctx.arc(0, 0, R * 0.8, Math.PI * 0.55, Math.PI * 0.95); ctx.arc(0, 0, R * 0.56, Math.PI * 0.95, Math.PI * 0.55, true); ctx.closePath(); ctx.fill();
    }
  } else if (k === 'steel' && detail) {
    // drum brake behind the steel wheel's holes
    ctx.fillStyle = '#3b3328';
    ctx.beginPath(); ctx.arc(0, 0, R * 0.7, 0, Math.PI * 2); ctx.fill();
  }
  ctx.rotate(-angle);
  if (k === 'sig' && d.wheel.sig) {
    // 1.18 gold: the exclusive forged rim (race size: a cached face turned with the wheel, one blit a frame)
    const T = ctx.getTransform();
    if (detail || !blitSigRim(ctx, R, d.wheel.sig, Math.hypot(T.a, T.b))) drawSigRim(ctx, R, d.wheel.sig, detail);
  }
  else if (six) six(ctx, R, d.wheel, lit, detail); // 1.23 Supercar Six
  else if (k === 'steel') {
    const g = ctx.createRadialGradient(-R * 0.3, R * 0.3, R * 0.1, 0, 0, R);
    g.addColorStop(0, fin ? lit(fin, 0.15) : '#6d7275'); g.addColorStop(1, fin ? lit(fin, -0.35) : '#33383b');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#25292b'; ctx.lineWidth = R * 0.08;
    ctx.beginPath(); ctx.arc(0, 0, R * 0.82, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#161819';
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      ctx.beginPath(); ctx.ellipse(Math.cos(a) * R * 0.55, Math.sin(a) * R * 0.55, R * 0.13, R * 0.09, a, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#8a8f91';
    ctx.beginPath(); ctx.arc(0, 0, R * 0.26, 0, Math.PI * 2); ctx.fill();
    if (detail) { ctx.fillStyle = 'rgba(120,58,26,0.55)'; ctx.beginPath(); ctx.arc(R * 0.2, -R * 0.55, R * 0.14, 0, Math.PI * 2); ctx.fill(); }
  } else if (k === 'cover') {
    const g = ctx.createRadialGradient(-R * 0.35, R * 0.35, R * 0.05, 0, 0, R);
    g.addColorStop(0, fin ? lit(fin, 0.6) : '#f2f4f5'); g.addColorStop(0.6, fin ?? '#b9bec2'); g.addColorStop(1, fin ? lit(fin, -0.35) : '#7c8287');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#4a5055';
    for (let i = 0; i < 10; i++) {
      ctx.save(); ctx.rotate((i * Math.PI) / 5);
      ctx.fillRect(R * 0.42, -R * 0.045, R * 0.42, R * 0.09);
      ctx.restore();
    }
    ctx.strokeStyle = '#9da3a8'; ctx.lineWidth = R * 0.06;
    ctx.beginPath(); ctx.arc(0, 0, R * 0.34, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#b5262b';
    ctx.beginPath(); ctx.arc(0, 0, R * 0.13, 0, Math.PI * 2); ctx.fill();
  } else if (k === 'sport') {
    ctx.strokeStyle = '#2a2e33'; ctx.lineWidth = R * 0.07;
    ctx.beginPath(); ctx.arc(0, 0, R * 0.96, 0, Math.PI * 2); ctx.stroke();
    for (let i = 0; i < 5; i++) {
      ctx.save(); ctx.rotate((i * Math.PI * 2) / 5);
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(R * 0.18, s * R * 0.05); ctx.lineTo(R * 0.94, s * R * 0.16); ctx.lineTo(R * 0.94, s * R * 0.04); ctx.lineTo(R * 0.18, s * R * 0.01);
        ctx.closePath();
        ctx.fillStyle = s < 0 ? (fin ? lit(fin, 0.2) : '#c9d0d6') : (fin ? lit(fin, -0.15) : '#8e98a1');
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.fillStyle = '#30353a';
    ctx.beginPath(); ctx.arc(0, 0, R * 0.22, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#d8312a';
    ctx.beginPath(); ctx.arc(0, 0, R * 0.07, 0, Math.PI * 2); ctx.fill();
  } else if (k === 'gravel') {
    // gravel rally wheel: white eight-spoke with a fat lip and big hub
    const col = fin ?? d.wheel.rimCol ?? '#f1f2ee';
    ctx.strokeStyle = col; ctx.lineWidth = R * 0.16;
    ctx.beginPath(); ctx.arc(0, 0, R * 0.9, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = col;
    for (let i = 0; i < 8; i++) {
      ctx.save(); ctx.rotate((i * Math.PI) / 4);
      ctx.beginPath(); ctx.moveTo(R * 0.2, -R * 0.09); ctx.lineTo(R * 0.86, -R * 0.07); ctx.lineTo(R * 0.86, R * 0.07); ctx.lineTo(R * 0.2, R * 0.09); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath(); ctx.arc(0, 0, R * 0.82, Math.PI * 0.1, Math.PI * 0.9); ctx.arc(0, 0, R * 0.7, Math.PI * 0.9, Math.PI * 0.1, true); ctx.fill();
    ctx.fillStyle = '#d7d9d4'; ctx.beginPath(); ctx.arc(0, 0, R * 0.28, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3a3c3f'; ctx.beginPath(); ctx.arc(0, 0, R * 0.12, 0, Math.PI * 2); ctx.fill();
  } else if (k === 'race') {
    // centre-lock race wheel: dark ten-spoke with a machined lip and a coloured single nut
    ctx.strokeStyle = '#9aa1a8'; ctx.lineWidth = R * 0.06;
    ctx.beginPath(); ctx.arc(0, 0, R * 0.95, 0, Math.PI * 2); ctx.stroke();
    const rc = fin ?? d.wheel.rimCol ?? '#2a2d31';
    ctx.strokeStyle = rc; ctx.lineWidth = R * 0.09;
    ctx.beginPath(); ctx.arc(0, 0, R * 0.86, 0, Math.PI * 2); ctx.stroke();
    ctx.lineCap = 'round';
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 5;
      ctx.strokeStyle = i % 2 ? (fin ? lit(fin, -0.25) : '#3b3f45') : rc; ctx.lineWidth = R * 0.1;
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * R * 0.22, Math.sin(a) * R * 0.22); ctx.lineTo(Math.cos(a + 0.12) * R * 0.84, Math.sin(a + 0.12) * R * 0.84); ctx.stroke();
    }
    ctx.fillStyle = d.wheel.caliper ?? '#e33b2e';
    ctx.beginPath();
    for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3; ctx.lineTo(Math.cos(a) * R * 0.2, Math.sin(a) * R * 0.2); }
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e9ecef'; ctx.beginPath(); ctx.arc(0, 0, R * 0.07, 0, Math.PI * 2); ctx.fill();
  } else if (k === 'aero') {
    // aero wheel: a dark smoked disc with seven curved turbine blades and a thin lit ring
    ctx.fillStyle = '#16151c';
    ctx.beginPath(); ctx.arc(0, 0, R * 0.95, 0, Math.PI * 2); ctx.fill();
    for (let i = 0; i < 7; i++) {
      ctx.save(); ctx.rotate((i * Math.PI * 2) / 7);
      ctx.beginPath();
      ctx.moveTo(R * 0.22, -R * 0.06); ctx.quadraticCurveTo(R * 0.6, -R * 0.3, R * 0.9, -R * 0.1);
      ctx.lineTo(R * 0.9, R * 0.04); ctx.quadraticCurveTo(R * 0.6, -R * 0.14, R * 0.22, R * 0.06); ctx.closePath();
      ctx.fillStyle = i % 2 ? (fin ? lit(fin, -0.3) : '#3a3846') : (fin ?? '#55526a'); ctx.fill();
      ctx.restore();
    }
    ctx.strokeStyle = d.wheel.caliper ?? '#b9a6ff'; ctx.lineWidth = R * 0.035;
    ctx.beginPath(); ctx.arc(0, 0, R * 0.9, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#0b0b10'; ctx.beginPath(); ctx.arc(0, 0, R * 0.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = d.wheel.caliper ?? '#b9a6ff'; ctx.beginPath(); ctx.arc(0, 0, R * 0.06, 0, Math.PI * 2); ctx.fill();
  } else if (k === 'center') {
    // centre-lock wire wheel: polished lip, cross-laced spokes, two-ear knock-off
    const lip = ctx.createLinearGradient(-R, R, R, -R);
    lip.addColorStop(0, '#fbfbfb'); lip.addColorStop(0.5, '#a9afb5'); lip.addColorStop(1, '#eef0f2');
    ctx.strokeStyle = lip; ctx.lineWidth = R * 0.14;
    ctx.beginPath(); ctx.arc(0, 0, R * 0.92, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = fin ?? 'rgba(214,220,226,0.85)'; ctx.lineWidth = R * 0.025;
    ctx.beginPath();
    for (let i = 0; i < 28; i++) {
      const a = (i * Math.PI * 2) / 28;
      const b = a + (i % 2 ? 0.55 : -0.55);
      ctx.moveTo(Math.cos(a) * R * 0.2, Math.sin(a) * R * 0.2);
      ctx.lineTo(Math.cos(b) * R * 0.86, Math.sin(b) * R * 0.86);
    }
    ctx.stroke();
    ctx.fillStyle = '#d9c07a';
    ctx.beginPath(); ctx.arc(0, 0, R * 0.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#b8954a';
    ctx.beginPath(); ctx.ellipse(0, 0, R * 0.42, R * 0.07, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#efe2b8';
    ctx.beginPath(); ctx.arc(0, 0, R * 0.08, 0, Math.PI * 2); ctx.fill();
  } else if (k === 'forged') {
    // forged Y-spoke: five forked spokes in gloss black with a machined face edge and a bright lip
    const col = fin ?? d.wheel.rimCol ?? '#1a1b1f';
    ctx.strokeStyle = '#b9bfc5'; ctx.lineWidth = R * 0.05;
    ctx.beginPath(); ctx.arc(0, 0, R * 0.97, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = col; ctx.lineWidth = R * 0.08;
    ctx.beginPath(); ctx.arc(0, 0, R * 0.89, 0, Math.PI * 2); ctx.stroke();
    for (let i = 0; i < 5; i++) {
      ctx.save(); ctx.rotate((i * Math.PI * 2) / 5);
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(R * 0.16, -R * 0.07); ctx.lineTo(R * 0.5, -R * 0.06); ctx.lineTo(R * 0.88, -R * 0.2); ctx.lineTo(R * 0.88, -R * 0.1);
      ctx.lineTo(R * 0.58, 0); ctx.lineTo(R * 0.88, R * 0.1); ctx.lineTo(R * 0.88, R * 0.2); ctx.lineTo(R * 0.5, R * 0.06); ctx.lineTo(R * 0.16, R * 0.07);
      ctx.closePath(); ctx.fill();
      // machined chamfer catching the light on one edge of each fork
      ctx.strokeStyle = 'rgba(214,220,226,0.75)'; ctx.lineWidth = R * 0.02;
      ctx.beginPath(); ctx.moveTo(R * 0.18, -R * 0.07); ctx.lineTo(R * 0.5, -R * 0.06); ctx.lineTo(R * 0.87, -R * 0.2); ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = '#26282d'; ctx.beginPath(); ctx.arc(0, 0, R * 0.22, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e23c2e'; ctx.beginPath(); ctx.arc(0, 0, R * 0.08, 0, Math.PI * 2); ctx.fill();
  } else if (k === 'split') {
    // split seven-spoke in satin graphite, a coloured pinstripe on the lip
    const col = fin ?? d.wheel.rimCol ?? '#3a3d42';
    ctx.strokeStyle = '#1b1d20'; ctx.lineWidth = R * 0.1;
    ctx.beginPath(); ctx.arc(0, 0, R * 0.92, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = d.wheel.caliper ?? '#c7f23a'; ctx.lineWidth = R * 0.025;
    ctx.beginPath(); ctx.arc(0, 0, R * 0.95, 0, Math.PI * 2); ctx.stroke();
    for (let i = 0; i < 7; i++) {
      ctx.save(); ctx.rotate((i * Math.PI * 2) / 7);
      for (const s of [-1, 1]) {
        ctx.fillStyle = s < 0 ? lit(col, 0.25) : col;
        ctx.beginPath(); ctx.moveTo(R * 0.2, s * R * 0.015); ctx.lineTo(R * 0.88, s * R * 0.05); ctx.lineTo(R * 0.88, s * R * 0.13); ctx.lineTo(R * 0.2, s * R * 0.07); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    }
    ctx.fillStyle = '#202226'; ctx.beginPath(); ctx.arc(0, 0, R * 0.24, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = d.wheel.caliper ?? '#c7f23a'; ctx.beginPath(); ctx.arc(0, 0, R * 0.07, 0, Math.PI * 2); ctx.fill();
  } else if (k === 'blade') {
    // polished blade wheel: twelve thin twisted spokes, a wide bright lip, a gold centre
    const lip = ctx.createLinearGradient(-R, R, R, -R);
    lip.addColorStop(0, '#ffffff'); lip.addColorStop(0.5, '#9ea5ab'); lip.addColorStop(1, '#eceff1');
    ctx.strokeStyle = lip; ctx.lineWidth = R * 0.11;
    ctx.beginPath(); ctx.arc(0, 0, R * 0.93, 0, Math.PI * 2); ctx.stroke();
    for (let i = 0; i < 12; i++) {
      ctx.save(); ctx.rotate((i * Math.PI * 2) / 12);
      ctx.fillStyle = i % 2 ? (fin ? lit(fin, -0.15) : '#c3c8cd') : (fin ?? d.wheel.rimCol ?? '#dcdfe2');
      ctx.beginPath(); ctx.moveTo(R * 0.2, -R * 0.03); ctx.quadraticCurveTo(R * 0.55, -R * 0.02, R * 0.88, R * 0.1); ctx.lineTo(R * 0.88, R * 0.16); ctx.quadraticCurveTo(R * 0.55, R * 0.05, R * 0.2, R * 0.03); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = '#c9a24a'; ctx.beginPath(); ctx.arc(0, 0, R * 0.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f3e3b0'; ctx.beginPath(); ctx.arc(-R * 0.04, R * 0.04, R * 0.08, 0, Math.PI * 2); ctx.fill();
  } else if (k === 'mag') {
    // magnesium centre-lock: six slim twin spokes in satin bronze, a machined lip, an orange single nut
    const col = fin ?? d.wheel.rimCol ?? '#a8763a';
    const lip = ctx.createLinearGradient(-R, R, R, -R);
    lip.addColorStop(0, '#e9dcc4'); lip.addColorStop(0.5, '#6d5434'); lip.addColorStop(1, '#d9c39c');
    ctx.strokeStyle = lip; ctx.lineWidth = R * 0.08;
    ctx.beginPath(); ctx.arc(0, 0, R * 0.95, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = lit(col, -0.35); ctx.lineWidth = R * 0.05;
    ctx.beginPath(); ctx.arc(0, 0, R * 0.87, 0, Math.PI * 2); ctx.stroke();
    for (let i = 0; i < 6; i++) {
      ctx.save(); ctx.rotate((i * Math.PI) / 3);
      for (const s of [-1, 1]) {
        ctx.fillStyle = s < 0 ? lit(col, 0.28) : lit(col, -0.12);
        ctx.beginPath(); ctx.moveTo(R * 0.2, s * R * 0.035); ctx.lineTo(R * 0.86, s * R * 0.1); ctx.lineTo(R * 0.86, s * R * 0.17); ctx.lineTo(R * 0.2, s * R * 0.09); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    }
    ctx.fillStyle = lit(col, -0.2); ctx.beginPath(); ctx.arc(0, 0, R * 0.24, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = d.wheel.caliper ?? '#f26a1b';
    ctx.beginPath();
    for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3 + 0.5; ctx.lineTo(Math.cos(a) * R * 0.17, Math.sin(a) * R * 0.17); }
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f2efe8'; ctx.beginPath(); ctx.arc(0, 0, R * 0.06, 0, Math.PI * 2); ctx.fill();
  } else if (k === 'fan') {
    // turbofan aero wheel: a bright satin disc cut by curved fan slots, a dark lip and a polished hub
    const col = fin ?? d.wheel.rimCol ?? '#c9d1da';
    ctx.fillStyle = '#16181c'; ctx.beginPath(); ctx.arc(0, 0, R * 0.97, 0, Math.PI * 2); ctx.fill();
    const face = ctx.createRadialGradient(-R * 0.3, R * 0.3, R * 0.05, 0, 0, R * 0.9);
    face.addColorStop(0, '#ffffff'); face.addColorStop(0.55, col); face.addColorStop(1, lit(col, -0.4));
    ctx.fillStyle = face; ctx.beginPath(); ctx.arc(0, 0, R * 0.9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#0c0e12';
    for (let i = 0; i < 12; i++) {
      ctx.save(); ctx.rotate((i * Math.PI * 2) / 12);
      ctx.beginPath(); ctx.moveTo(R * 0.36, -R * 0.02); ctx.quadraticCurveTo(R * 0.62, -R * 0.2, R * 0.84, -R * 0.12);
      ctx.lineTo(R * 0.84, -R * 0.05); ctx.quadraticCurveTo(R * 0.62, -R * 0.1, R * 0.38, R * 0.03); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = R * 0.025;
    ctx.beginPath(); ctx.arc(0, 0, R * 0.33, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#e9edf1'; ctx.beginPath(); ctx.arc(0, 0, R * 0.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#2f6fe0'; ctx.beginPath(); ctx.arc(0, 0, R * 0.07, 0, Math.PI * 2); ctx.fill();
  } else if (k === 'disc') {
    // electric aero disc: a smoked, near-flush face with five faint spokes and a lit ring split in three arcs
    const col = fin ?? d.wheel.rimCol ?? '#1b2026';
    const glowC = d.wheel.caliper ?? '#5ef2ff';
    const face = ctx.createRadialGradient(-R * 0.3, R * 0.35, R * 0.05, 0, 0, R * 0.95);
    face.addColorStop(0, lit(col, 0.35)); face.addColorStop(0.6, col); face.addColorStop(1, '#07090b');
    ctx.fillStyle = face; ctx.beginPath(); ctx.arc(0, 0, R * 0.95, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = R * 0.05;
    for (let i = 0; i < 5; i++) { const a = (i * Math.PI * 2) / 5; ctx.beginPath(); ctx.moveTo(Math.cos(a) * R * 0.25, Math.sin(a) * R * 0.25); ctx.quadraticCurveTo(Math.cos(a + 0.3) * R * 0.55, Math.sin(a + 0.3) * R * 0.55, Math.cos(a + 0.5) * R * 0.78, Math.sin(a + 0.5) * R * 0.78); ctx.stroke(); }
    ctx.strokeStyle = mix(glowC, '#000000', 0.2, 0.35); ctx.lineWidth = R * 0.11;
    for (let i = 0; i < 3; i++) { const a = (i * Math.PI * 2) / 3; ctx.beginPath(); ctx.arc(0, 0, R * 0.84, a, a + 1.6); ctx.stroke(); }
    ctx.strokeStyle = glowC; ctx.lineWidth = R * 0.035;
    for (let i = 0; i < 3; i++) { const a = (i * Math.PI * 2) / 3; ctx.beginPath(); ctx.arc(0, 0, R * 0.84, a, a + 1.6); ctx.stroke(); }
    ctx.fillStyle = '#0b0e11'; ctx.beginPath(); ctx.arc(0, 0, R * 0.2, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = glowC; ctx.lineWidth = R * 0.025; ctx.beginPath(); ctx.arc(0, 0, R * 0.13, 0, Math.PI * 2); ctx.stroke();
  } else if (k === 'mesh') {
    // 1.15 cross mesh: a polished lip round ten V-spokes laced into a fine cross mesh
    const col = fin ?? d.wheel.rimCol ?? '#cfd4d9';
    const lip = ctx.createLinearGradient(-R, R, R, -R);
    lip.addColorStop(0, '#ffffff'); lip.addColorStop(0.5, '#8e959b'); lip.addColorStop(1, '#eef0f2');
    ctx.strokeStyle = lip; ctx.lineWidth = R * 0.13;
    ctx.beginPath(); ctx.arc(0, 0, R * 0.92, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = col; ctx.lineWidth = R * 0.05; ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI * 2) / 10;
      for (const s of [-1, 1]) { ctx.moveTo(Math.cos(a) * R * 0.24, Math.sin(a) * R * 0.24); ctx.lineTo(Math.cos(a + s * 0.32) * R * 0.85, Math.sin(a + s * 0.32) * R * 0.85); }
    }
    ctx.stroke();
    ctx.strokeStyle = lit(col, -0.2); ctx.lineWidth = R * 0.04;
    ctx.beginPath(); ctx.arc(0, 0, R * 0.56, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = lit(col, 0.2); ctx.beginPath(); ctx.arc(0, 0, R * 0.25, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#2a2d31'; ctx.beginPath(); ctx.arc(0, 0, R * 0.1, 0, Math.PI * 2); ctx.fill();
  } else if (k === 'multi') {
    // 1.15 multi-spoke: twenty fine spokes in two tones out to a thin lip
    const col = fin ?? d.wheel.rimCol ?? '#c4cbd1';
    ctx.strokeStyle = lit(col, -0.25); ctx.lineWidth = R * 0.07;
    ctx.beginPath(); ctx.arc(0, 0, R * 0.95, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = R * 0.045; ctx.lineCap = 'round';
    for (let i = 0; i < 20; i++) {
      const a = (i * Math.PI * 2) / 20;
      ctx.strokeStyle = i % 2 ? lit(col, -0.18) : col;
      ctx.beginPath(); ctx.moveTo(Math.cos(a) * R * 0.22, Math.sin(a) * R * 0.22); ctx.lineTo(Math.cos(a) * R * 0.9, Math.sin(a) * R * 0.9); ctx.stroke();
    }
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(0, 0, R * 0.24, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#26292d'; ctx.beginPath(); ctx.arc(0, 0, R * 0.1, 0, Math.PI * 2); ctx.fill();
  } else if (k === 'mono') {
    // 1.15 monoblock: one solid machined face with six windows and a stepped centre
    const col = fin ?? d.wheel.rimCol ?? '#b9c0c6';
    const face = ctx.createRadialGradient(-R * 0.3, R * 0.3, R * 0.05, 0, 0, R);
    face.addColorStop(0, lit(col, 0.45)); face.addColorStop(0.6, col); face.addColorStop(1, lit(col, -0.4));
    ctx.fillStyle = face; ctx.beginPath(); ctx.arc(0, 0, R * 0.96, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#08090b';
    for (let i = 0; i < 6; i++) {
      ctx.save(); ctx.rotate((i * Math.PI) / 3);
      ctx.beginPath(); ctx.moveTo(R * 0.36, -R * 0.1); ctx.lineTo(R * 0.8, -R * 0.24); ctx.quadraticCurveTo(R * 0.86, 0, R * 0.8, R * 0.24); ctx.lineTo(R * 0.36, R * 0.1); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    ctx.strokeStyle = lit(col, 0.35); ctx.lineWidth = R * 0.03;
    ctx.beginPath(); ctx.arc(0, 0, R * 0.3, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = lit(col, -0.2); ctx.beginPath(); ctx.arc(0, 0, R * 0.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = d.wheel.caliper ?? '#d8312a'; ctx.beginPath(); ctx.arc(0, 0, R * 0.07, 0, Math.PI * 2); ctx.fill();
  } else if (k === 'dimple') {
    // 1.16 the Wisp's lightweight disc: a cream dish with four big round lightening holes and a slim polished lip
    const col = fin ?? d.wheel.rimCol ?? '#ece6d4';
    const fg = ctx.createRadialGradient(-R * 0.3, R * 0.35, R * 0.05, 0, 0, R);
    fg.addColorStop(0, lit(col, 0.35)); fg.addColorStop(0.7, col); fg.addColorStop(1, lit(col, -0.3));
    ctx.fillStyle = fg; ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = R * 0.04; ctx.beginPath(); ctx.arc(0, 0, R * 0.88, 0, Math.PI * 2); ctx.stroke();
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4, hx = Math.cos(a) * R * 0.52, hy = Math.sin(a) * R * 0.52;
      ctx.fillStyle = '#0c0d0f'; ctx.beginPath(); ctx.arc(hx, hy, R * 0.21, 0, Math.PI * 2); ctx.fill();
      // the pressed rim of each hole catches the light on its lower edge
      ctx.strokeStyle = lit(col, 0.45); ctx.lineWidth = R * 0.035; ctx.beginPath(); ctx.arc(hx, hy, R * 0.23, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
    }
    ctx.fillStyle = d.wheel.caliper && !fin ? d.wheel.caliper : lit(col, -0.45); ctx.beginPath(); ctx.arc(0, 0, R * 0.17, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e9ecef'; ctx.beginPath(); ctx.arc(0, 0, R * 0.08, 0, Math.PI * 2); ctx.fill();
  } else if (k === 'lipdish') {
    // 1.16 the Monsoon's deep lip dish: a wide polished lip, a gunmetal face sunk deep with five pockets, an amber centre
    const col = fin ?? d.wheel.rimCol ?? '#3b4048';
    const lip = ctx.createLinearGradient(-R, R, R, -R);
    lip.addColorStop(0, '#ffffff'); lip.addColorStop(0.42, '#9aa1a8'); lip.addColorStop(0.55, '#eef0f2'); lip.addColorStop(1, '#6e767d');
    ctx.fillStyle = lip; ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#08090b'; ctx.beginPath(); ctx.arc(0, 0, R * 0.79, 0, Math.PI * 2); ctx.fill();
    const face = ctx.createRadialGradient(-R * 0.2, R * 0.25, R * 0.05, 0, 0, R * 0.74);
    face.addColorStop(0, lit(col, 0.35)); face.addColorStop(1, lit(col, -0.25));
    ctx.fillStyle = face; ctx.beginPath(); ctx.arc(D.x * 0.1, D.y * 0.1, R * 0.73, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#0b0c0e';
    for (let i = 0; i < 5; i++) {
      ctx.save(); ctx.rotate((i * Math.PI * 2) / 5);
      ctx.beginPath(); ctx.moveTo(R * 0.3, -R * 0.13); ctx.lineTo(R * 0.64, -R * 0.2); ctx.quadraticCurveTo(R * 0.7, 0, R * 0.64, R * 0.2); ctx.lineTo(R * 0.3, R * 0.13); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = d.wheel.caliper && !fin ? d.wheel.caliper : '#d8dde2'; ctx.beginPath(); ctx.arc(0, 0, R * 0.15, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#1a1c20'; ctx.beginPath(); ctx.arc(0, 0, R * 0.07, 0, Math.PI * 2); ctx.fill();
  } else if (k === 'pot') {
    // 1.17 the Scamp's rally pepperpot: a flat white disc with eight round holes on a ring, a dark centre cap
    const col = fin ?? d.wheel.rimCol ?? '#f1f1ec';
    const fg = ctx.createRadialGradient(-R * 0.3, R * 0.35, R * 0.05, 0, 0, R);
    fg.addColorStop(0, lit(col, 0.3)); fg.addColorStop(0.75, col); fg.addColorStop(1, lit(col, -0.35));
    ctx.fillStyle = fg; ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.28)'; ctx.lineWidth = R * 0.035; ctx.beginPath(); ctx.arc(0, 0, R * 0.86, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#0c0d0f';
    for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; ctx.beginPath(); ctx.arc(Math.cos(a) * R * 0.6, Math.sin(a) * R * 0.6, R * 0.13, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = '#1a1c20'; ctx.beginPath(); ctx.arc(0, 0, R * 0.26, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = d.wheel.caliper && !fin ? d.wheel.caliper : lit(col, -0.4); ctx.beginPath(); ctx.arc(0, 0, R * 0.1, 0, Math.PI * 2); ctx.fill();
  } else if (k === 'slot') {
    // 1.17 the Vandal's five-slot: a polished lip, a gold face cut by five fat rounded slots, a black centre
    const col = fin ?? d.wheel.rimCol ?? '#e8b23a';
    const lip = ctx.createLinearGradient(-R, R, R, -R);
    lip.addColorStop(0, '#ffffff'); lip.addColorStop(0.45, '#9ea4a9'); lip.addColorStop(0.55, '#eceff1'); lip.addColorStop(1, '#6f777e');
    ctx.fillStyle = lip; ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.fill();
    const face = ctx.createRadialGradient(-R * 0.25, R * 0.3, R * 0.05, 0, 0, R * 0.86);
    face.addColorStop(0, lit(col, 0.35)); face.addColorStop(1, lit(col, -0.3));
    ctx.fillStyle = face; ctx.beginPath(); ctx.arc(0, 0, R * 0.86, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#0a0b0d';
    for (let i = 0; i < 5; i++) {
      ctx.save(); ctx.rotate((i * Math.PI * 2) / 5 + 0.63);
      ctx.beginPath(); ctx.ellipse(R * 0.55, 0, R * 0.2, R * 0.12, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = '#111215'; ctx.beginPath(); ctx.arc(0, 0, R * 0.22, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(0, 0, R * 0.08, 0, Math.PI * 2); ctx.fill();
  } else if (k === 'needle') {
    // 1.17 the Stiletto's needle spokes: seven pairs of thin silver spokes over a dark barrel, a violet centre lock
    const col = fin ?? d.wheel.rimCol ?? '#d9dce2';
    ctx.strokeStyle = lit(col, 0.2); ctx.lineWidth = R * 0.07; ctx.beginPath(); ctx.arc(0, 0, R * 0.95, 0, Math.PI * 2); ctx.stroke();
    ctx.lineCap = 'round';
    for (let i = 0; i < 7; i++) {
      const a = (i * Math.PI * 2) / 7;
      for (const o of [-0.1, 0.1]) {
        ctx.strokeStyle = o < 0 ? lit(col, 0.25) : lit(col, -0.2); ctx.lineWidth = R * 0.055;
        ctx.beginPath(); ctx.moveTo(Math.cos(a) * R * 0.2, Math.sin(a) * R * 0.2); ctx.lineTo(Math.cos(a + o * 1.6) * R * 0.92, Math.sin(a + o * 1.6) * R * 0.92); ctx.stroke();
      }
    }
    ctx.fillStyle = lit(col, -0.1); ctx.beginPath(); ctx.arc(0, 0, R * 0.22, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = d.wheel.caliper && !fin ? d.wheel.caliper : '#30343a'; ctx.beginPath(); ctx.arc(0, 0, R * 0.12, 0, Math.PI * 2); ctx.fill();
  } else if (k === 'deep') {
    // 1.15 stepped deep-dish: a huge polished lip with a step, eight short spokes deep in the barrel
    const col = fin ?? d.wheel.rimCol ?? '#2a2d32';
    const lip = ctx.createLinearGradient(-R, R, R, -R);
    lip.addColorStop(0, '#ffffff'); lip.addColorStop(0.45, '#8f969c'); lip.addColorStop(0.55, '#e4e7ea'); lip.addColorStop(1, '#727a80');
    ctx.fillStyle = lip; ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = R * 0.03; ctx.beginPath(); ctx.arc(0, 0, R * 0.84, 0, Math.PI * 2); ctx.stroke();
    const dish = ctx.createRadialGradient(R * 0.15, -R * 0.15, R * 0.05, 0, 0, R * 0.66);
    dish.addColorStop(0, '#2a2e33'); dish.addColorStop(1, '#0d0e10');
    ctx.fillStyle = dish; ctx.beginPath(); ctx.arc(0, 0, R * 0.66, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = col;
    for (let i = 0; i < 8; i++) {
      ctx.save(); ctx.rotate((i * Math.PI) / 4);
      ctx.beginPath(); ctx.moveTo(R * 0.16, -R * 0.06); ctx.lineTo(R * 0.64, -R * 0.1); ctx.lineTo(R * 0.64, R * 0.1); ctx.lineTo(R * 0.16, R * 0.06); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = '#e8eaec'; ctx.beginPath(); ctx.arc(0, 0, R * 0.18, 0, Math.PI * 2); ctx.fill();
    if (detail) { ctx.fillStyle = '#9aa1a8'; for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; ctx.beginPath(); ctx.arc(Math.cos(a) * R * 0.76, Math.sin(a) * R * 0.76, R * 0.022, 0, Math.PI * 2); ctx.fill(); } }
  } else {
    // deep dish: polished lip, recessed dark dish, five slots, chrome centre
    const lip = ctx.createLinearGradient(-R, R, R, -R);
    lip.addColorStop(0, '#f5f6f7'); lip.addColorStop(0.45, '#9ea4a9'); lip.addColorStop(0.55, '#dfe3e6'); lip.addColorStop(1, '#7d848a');
    ctx.fillStyle = lip;
    ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.fill();
    const dish = ctx.createRadialGradient(R * 0.15, -R * 0.15, R * 0.1, 0, 0, R * 0.84);
    dish.addColorStop(0, '#3d4247'); dish.addColorStop(1, '#141618');
    ctx.fillStyle = dish;
    ctx.beginPath(); ctx.arc(0, 0, R * 0.84, 0, Math.PI * 2); ctx.fill();
    for (let i = 0; i < 5; i++) {
      ctx.save(); ctx.rotate((i * Math.PI * 2) / 5);
      ctx.fillStyle = fin ?? '#c3a46a';
      ctx.beginPath();
      ctx.moveTo(R * 0.2, -R * 0.08); ctx.lineTo(R * 0.8, -R * 0.13); ctx.lineTo(R * 0.8, R * 0.13); ctx.lineTo(R * 0.2, R * 0.08);
      ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = '#e8eaec';
    ctx.beginPath(); ctx.arc(0, 0, R * 0.22, 0, Math.PI * 2); ctx.fill();
  }
  if (detail && (k === 'sport' || k === 'dish' || k === 'forged' || k === 'split' || k === 'gravel')) {
    // lug nuts round the hub
    ctx.fillStyle = k === 'dish' ? '#f2f4f5' : '#9aa1a8';
    for (let i = 0; i < 5; i++) { const a = (i * Math.PI * 2) / 5 + 0.63; ctx.beginPath(); ctx.arc(Math.cos(a) * R * 0.15, Math.sin(a) * R * 0.15, R * 0.03, 0, Math.PI * 2); ctx.fill(); }
  }
  if (detail && blur < 0.6) {
    // 1.16 rim depth: the lip throws a crescent of shadow into the top of the face, and the lower lip catches light
    ctx.lineWidth = R * 0.12;
    ctx.strokeStyle = 'rgba(0,0,0,0.26)';
    ctx.beginPath(); ctx.arc(0, 0, R * 0.9, Math.PI * 0.12 + angle, Math.PI * 0.88 + angle); ctx.stroke();
    ctx.lineWidth = R * 0.03;
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.beginPath(); ctx.arc(0, 0, R * 0.95, Math.PI * 1.15 + angle, Math.PI * 1.85 + angle); ctx.stroke();
  }
  if (d.wheel.chrome && blur < 0.6) {
    // 1.15 chrome finish: a mirror sheen — a bright sky band and a dark ground reflection across the face
    const sh = ctx.createLinearGradient(-R, -R, R, R);
    sh.addColorStop(0.2, 'rgba(255,255,255,0)'); sh.addColorStop(0.38, 'rgba(255,255,255,0.75)'); sh.addColorStop(0.5, 'rgba(255,255,255,0.1)');
    sh.addColorStop(0.62, 'rgba(10,14,20,0.35)'); sh.addColorStop(0.8, 'rgba(255,255,255,0)');
    ctx.fillStyle = sh; ctx.beginPath(); ctx.arc(0, 0, R * 0.98, 0, Math.PI * 2); ctx.fill();
  }
  if (polish >= 3 && blur < 0.6) {
    // concours: polished lip, dressed tyre wall and a bright sheen across the face
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = R * 0.035;
    ctx.beginPath(); ctx.arc(0, 0, R * 0.985, Math.PI * 0.05, Math.PI * 0.95); ctx.stroke();
    const sh = ctx.createLinearGradient(-R, R, R, -R);
    sh.addColorStop(0.35, 'rgba(255,255,255,0)'); sh.addColorStop(0.5, 'rgba(255,255,255,0.28)'); sh.addColorStop(0.65, 'rgba(255,255,255,0)');
    ctx.fillStyle = sh; ctx.beginPath(); ctx.arc(0, 0, R * 0.96, 0, Math.PI * 2); ctx.fill();
  }
  if (detail && blur < 0.6 && k !== 'steel') {
    // a specular arc along the upper lip so every rim reads as polished metal under the key light
    ctx.strokeStyle = 'rgba(255,255,255,0.42)'; ctx.lineWidth = R * 0.03;
    ctx.beginPath(); ctx.arc(0, 0, R * 0.97, Math.PI * 0.55 + angle, Math.PI * 0.85 + angle); ctx.stroke();
  }
  if (blur > 0) {
    // spinning fast: spokes smear into a disc with soft concentric streaks
    ctx.globalAlpha = 0.75 * blur;
    // flat rings instead of a per-frame gradient: this runs for every wheel on every race frame
    ctx.fillStyle = 'rgb(78,82,86)';
    ctx.beginPath(); ctx.arc(0, 0, R * 0.92, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgb(150,156,162)';
    ctx.beginPath(); ctx.arc(0, 0, R * 0.55, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = R * 0.04;
    for (const k of [0.45, 0.7]) { ctx.beginPath(); ctx.arc(0, 0, R * k, angle % 6, (angle % 6) + 2.2); ctx.stroke(); }
    ctx.globalAlpha = 1;
    if (k === 'disc') { ctx.strokeStyle = d.wheel.caliper ?? '#5ef2ff'; ctx.lineWidth = R * 0.04; ctx.beginPath(); ctx.arc(0, 0, R * 0.84, 0, Math.PI * 2); ctx.stroke(); }
  }
  if (!detail) { ctx.rotate(angle); raceLip(ctx, R); } // 1.17: a lit lip at race size (fixed to the light, not the spin)
  ctx.restore();
}

/** 1.17 Car Mastery: how each wheel reads at race size: bold spokes (count, width) or holes, and the face's tone. */
const RACE_RIMS: Record<string, { n: number; w: number; holes?: boolean; twin?: boolean }> = {
  steel: { n: 6, w: 0.2, holes: true }, cover: { n: 10, w: 0.1 }, sport: { n: 5, w: 0.2 }, dish: { n: 5, w: 0.1, holes: true },
  center: { n: 6, w: 0.16 }, aero: { n: 3, w: 0.3 }, gravel: { n: 6, w: 0.22 }, race: { n: 6, w: 0.14 }, forged: { n: 5, w: 0.12, twin: true },
  split: { n: 5, w: 0.12, twin: true }, blade: { n: 7, w: 0.14 }, mag: { n: 4, w: 0.26 }, fan: { n: 12, w: 0.08 }, disc: { n: 0, w: 0 },
  mesh: { n: 10, w: 0.08 }, multi: { n: 10, w: 0.09 }, mono: { n: 5, w: 0.2 }, deep: { n: 5, w: 0.18 }, dimple: { n: 4, w: 0.18, holes: true },
  lipdish: { n: 6, w: 0.1, holes: true }, pot: { n: 8, w: 0.16, holes: true }, slot: { n: 5, w: 0.2 }, needle: { n: 7, w: 0.08, twin: true },
  ...SIX_RACE_RIMS, // 1.23
};

/** The blurred race wheel's pattern: a few bold spokes (or holes) turning slowly, so each design still reads at speed. */
function raceRim(ctx: CanvasRenderingContext2D, d: CarDef, R: number, angle: number, blur: number) {
  const s = RACE_RIMS[d.wheel.kind];
  if (s && s.n) {
    const fin = d.wheel.fin, base = fin ?? d.wheel.rimCol ?? '#b8bec4';
    const L = lum(hexOf(base));
    const col = L > 0.35 ? 'rgba(8,10,13,' : 'rgba(225,230,236,';
    ctx.save(); ctx.rotate(-angle * 0.06); // a slow strobe of the real spin
    ctx.globalAlpha = Math.max(0.35, 0.8 - (blur - 0.6) * 0.8);
    if (s.holes) {
      ctx.fillStyle = col + '0.7)';
      for (let i = 0; i < s.n; i++) { const a = (i / s.n) * Math.PI * 2; ctx.beginPath(); ctx.arc(Math.cos(a) * R * 0.62, Math.sin(a) * R * 0.62, R * s.w * 0.8, 0, Math.PI * 2); ctx.fill(); }
    } else {
      ctx.strokeStyle = col + '0.55)'; ctx.lineWidth = R * s.w; ctx.lineCap = 'butt';
      ctx.beginPath();
      for (let i = 0; i < s.n; i++) {
        const a = (i / s.n) * Math.PI * 2;
        for (const o of s.twin ? [-0.09, 0.09] : [0]) { ctx.moveTo(Math.cos(a + o) * R * 0.3, Math.sin(a + o) * R * 0.3); ctx.lineTo(Math.cos(a + o * 1.4) * R * 0.86, Math.sin(a + o * 1.4) * R * 0.86); }
      }
      ctx.stroke();
    }
    ctx.restore();
  }
  raceLip(ctx, R);
}

/** A bright upper lip and a dark lower lip on the rim (y is up here): the wheel reads as a round, lit object. */
function raceLip(ctx: CanvasRenderingContext2D, R: number) {
  const T = ctx.getTransform();
  const px = 1 / (Math.hypot(T.a, T.b) || 1);
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(255,255,255,0.78)'; ctx.lineWidth = Math.max(R * 0.07, 1.1 * px);
  ctx.beginPath(); ctx.arc(0, 0, R * 0.97, Math.PI * 0.18, Math.PI * 0.82); ctx.stroke();
  ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = Math.max(R * 0.06, 1 * px);
  ctx.beginPath(); ctx.arc(0, 0, R * 0.97, Math.PI * 1.2, Math.PI * 1.8); ctx.stroke();
}

/** A carbon diffuser wedge under the tail, with its strakes. */
function diffuser(ctx: CanvasRenderingContext2D, len: number) {
  const pts = [pt(-0.03, 0.1), pt(len, 0.13), pt(len, 0.17), pt(-0.01, 0.25)];
  carbon(ctx, pts);
  ctx.strokeStyle = 'rgba(160,170,180,0.4)'; ctx.lineWidth = 0.012;
  for (let k = 1; k < 4; k++) { const x = (len * k) / 4; ctx.beginPath(); ctx.moveTo(x, 0.1 + 0.03 * (x / len) + 0.005); ctx.lineTo(x * 0.7, 0.23 - 0.08 * (x / len)); ctx.stroke(); }
}

/** Close-up detail switch for the weave and lens glows: off while race sprites are built (they are too small to show it). */
let FINE = true;
/** Exposed carbon weave inside a polygon: a dark base, a fine twill in two directions and a soft sheen. */
function carbon(ctx: CanvasRenderingContext2D, pts: P[], sheen = 0.12) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  fillPts(ctx, pts, '#15171b');
  if (!FINE) { fillPts(ctx, pts, `rgba(210,225,240,${sheen * 0.5})`); return; }
  ctx.save();
  path(ctx, pts); ctx.clip();
  const h = y1 - y0, step = 0.034;
  ctx.lineWidth = 0.011;
  ctx.strokeStyle = 'rgba(255,255,255,0.075)';
  ctx.beginPath();
  for (let x = x0 - h; x < x1; x += step) { ctx.moveTo(x, y0); ctx.lineTo(x + h, y1); }
  ctx.stroke();
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  for (let x = x0; x < x1 + h; x += step * 2) { ctx.moveTo(x, y0); ctx.lineTo(x - h, y1); }
  ctx.stroke();
  const g = ctx.createLinearGradient(0, y1, 0, y0);
  g.addColorStop(0, `rgba(210,225,240,${sheen})`); g.addColorStop(0.5, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(0,0,0,0.25)');
  ctx.fillStyle = g; ctx.fillRect(x0, y0, x1 - x0, h);
  ctx.restore();
}

// ---------------------------------------------------------------- body layers

interface Ctx { ctx: CanvasRenderingContext2D; id: string; d: CarDef; g: Geo; paint: string; trim: string; stripe: string | null; detail: boolean; mat?: PaintMaterial; restore: number; liv?: string; /** 0..1 extra key light */ lt?: number; /** 0..1 hood / engine cover opening */ hood?: number; /** Concours restoration stage 0..3 */ cc?: number;
  /** 1.15 body kit, and the LED breathing level 0..1 */ kit?: Kit; pulse?: number;
  /** 1.18 the car's highest mastery tier */ tier?: Tier }

// ---------------------------------------------------------------- 1.15 body kit hooks (src/render/carKit.ts)

const anchorCache = new Map<string, KitAnchors>();
function anchorsFor(id: string): KitAnchors {
  let a = anchorCache.get(id);
  if (!a) { const g = geometry(id); a = computeAnchors(id, defFor(id), g, (x) => topAt(g, x)); anchorCache.set(id, a); }
  return a;
}
function kitCtx(c: Ctx): KitCtx {
  const { ctx, g } = c;
  return {
    ctx, id: c.id, d: c.d, g, paint: c.paint, trim: c.trim, kit: c.kit ?? {}, fine: FINE, open: (c.hood ?? 0) > 0,
    pulse: c.pulse ?? 0.8, ink: liveryCol(c), num: NUMBERS[c.id] ?? '9', tier: c.tier,
    lit, mix, extrude: (pts, colour) => extrude(ctx, pts, null, g.D, (n) => colour(n)), fill: (pts, f) => fillPts(ctx, pts, f),
    carbon: (pts) => carbon(ctx, pts), ty: (x) => topAt(g, x), fp: (u, y) => fp(g, u, y),
  };
}
/** Anchor points of every body-kit slot on this car (metres; see src/render/carKit.ts). */
export function kitAnchors(id: CarId | string): KitAnchors { return anchorsFor(id); }

/** Ground shadow, far wheels, extruded planes, wheel wells, near panel and its details (everything behind the near wheels). */
function backLayer(c: Ctx, shadow: boolean) {
  const { ctx, d, g, paint } = c;
  const D = g.D;
  if (shadow && c.id === 'super') {
    const ug = ctx.createRadialGradient(d.L / 2, 0.02, 0.1, d.L / 2, 0.02, d.L * 0.62);
    ug.addColorStop(0, 'rgba(170,120,255,0.55)'); ug.addColorStop(1, 'rgba(170,120,255,0)');
    ctx.fillStyle = ug; ctx.beginPath(); ctx.ellipse(d.L / 2 + g.D.x / 2, g.D.y / 2, d.L * 0.62, 0.35, 0, 0, Math.PI * 2); ctx.fill();
  }
  if (shadow) {
    // soft footprint plus darker contact patches under every tyre
    ctx.save();
    // 1.16: a soft elliptical footprint (was a hard-edged slab) with a dark core under the floor
    ctx.filter = 'none';
    for (const [rx, sy, a0] of [[d.L * 0.66, 0.2, 0.34], [d.L * 0.5, 0.11, 0.5]] as const) {
      ctx.save();
      ctx.translate(d.L / 2 + D.x / 2, D.y / 2); ctx.scale(1, sy);
      const sg = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
      sg.addColorStop(0, `rgba(0,0,0,${a0})`); sg.addColorStop(0.65, `rgba(0,0,0,${a0 * 0.55})`); sg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(0, 0, rx, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    for (const wx of [d.rx, d.fx]) for (const [ox, oy] of [[0, 0], [D.x * 0.85, D.y * 0.85]]) {
      const sh = ctx.createRadialGradient(wx + ox, oy, 0, wx + ox, oy, d.r * 1.1);
      sh.addColorStop(0, 'rgba(0,0,0,0.75)'); sh.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = sh;
      ctx.beginPath(); ctx.ellipse(wx + ox, oy, d.r * 1.1, d.r * 0.22, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
  if (c.kit?.underglow) kitUnder(kitCtx(c)); // 1.15 underglow on the ground
  // far-side wheels peek out below the body
  for (const [wx, rear] of [[d.rx, true], [d.fx, false]] as const) {
    const f = 1 - (rear ? d.rearTireW : d.tireW);
    ctx.fillStyle = '#0d0d0e';
    ctx.beginPath(); ctx.arc(wx + D.x * f, d.r + D.y * f, d.r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#1d1f22';
    ctx.beginPath(); ctx.arc(wx + D.x * f, d.r + D.y * f, d.r * d.wheel.rim * 0.9, 0, Math.PI * 2); ctx.fill();
  }
  // extruded planes: roof/hood/deck on top, fascia at the front, glass for the windshield
  const roofFade = c.id === 'beater';
  extrude(ctx, g.out, g.tags, D, (n, tag, a) => {
    if (tag === 'w') return '#0a0b0c';
    if (tag === 'b') return null;
    if (tag === 'g') return null; // drawn below with pillars
    const up = Math.max(0, n.y), fwd = Math.max(0, n.x);
    let col = lit(paint, 0.03 + up * (0.17 + (c.lt ?? 0) * 0.14) - fwd * (0.26 - (c.lt ?? 0) * 0.08));
    if (roofFade && up > 0.9 && a.y > 1.25) col = mix(col, '#d9b9a2', 0.42); // sun-faded roof
    return col;
  });
  topFinish(c); // 1.16
  windshield(c);
  // hood shut lines run along the top plane, following the body
  const cowlIdx = g.tags.lastIndexOf('g') + 1;
  const hood = g.top.filter((e) => e.a.x >= g.out[cowlIdx % g.out.length].x - 0.01);
  ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 0.012;
  for (const f of [0.1, 0.9]) {
    ctx.beginPath();
    hood.forEach(({ a, b }, i) => { if (!i) ctx.moveTo(a.x + D.x * f, a.y + D.y * f); ctx.lineTo(b.x + D.x * f, b.y + D.y * f); });
    ctx.stroke();
  }
  // crisp highlight where the side meets the top planes
  ctx.strokeStyle = lit(paint, 0.55); ctx.lineWidth = 0.014; ctx.globalAlpha = 0.7;
  for (const { a, b } of g.top) { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
  ctx.globalAlpha = 1;
  // wheel wells
  ctx.fillStyle = '#07080a';
  for (const [wx, gap] of [[d.fx, d.archGap], [d.rx, d.archGap + d.flare * 0.5]] as const) {
    ctx.beginPath(); ctx.arc(wx, d.r + 0.01, d.r + gap, 0, Math.PI); ctx.lineTo(wx - d.r - gap, d.sill - 0.02); ctx.lineTo(wx + d.r + gap, d.sill - 0.02); ctx.fill();
  }
  nearPanel(c);
  if (c.kit?.tint) kitGlass(kitCtx(c)); // 1.15 window tint
}

function windshield(c: Ctx) {
  const { ctx, g } = c;
  const D = g.D;
  for (let i = 0; i < g.out.length; i++) {
    if (g.tags[i] !== 'g') continue;
    const a = g.out[i], b = g.out[(i + 1) % g.out.length];
    const n = normal(a, b);
    if (n.x * D.x + n.y * D.y <= 0) continue;
    const gr = ctx.createLinearGradient(a.x, a.y, a.x + D.x, a.y + D.y);
    gr.addColorStop(0, '#26394a'); gr.addColorStop(0.5, '#5d7a8e'); gr.addColorStop(1, '#22313f');
    ctx.fillStyle = gr;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(b.x + D.x, b.y + D.y); ctx.lineTo(a.x + D.x, a.y + D.y); ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#26394a'; ctx.lineWidth = 0.01; ctx.stroke();
  }
  // A-pillars, header and cowl frame the windshield plane
  const idx = g.tags.indexOf('g');
  const lastG = g.tags.lastIndexOf('g');
  if (idx < 0) return;
  const top = g.out[idx], cowl = g.out[(lastG + 1) % g.out.length];
  ctx.lineCap = 'round';
  ctx.strokeStyle = lit(c.paint, 0.1);
  ctx.lineWidth = 0.075;
  ctx.beginPath(); ctx.moveTo(top.x + D.x, top.y + D.y); ctx.lineTo(cowl.x + D.x, cowl.y + D.y); ctx.stroke();
  ctx.strokeStyle = '#0f151b'; ctx.lineWidth = 0.03;
  ctx.beginPath(); ctx.moveTo(cowl.x, cowl.y); ctx.lineTo(cowl.x + D.x, cowl.y + D.y); ctx.stroke();
  // restrained sky reflection across the glass
  ctx.strokeStyle = `rgba(220,236,248,${0.22 + (c.lt ?? 0) * 0.18})`; ctx.lineWidth = 0.05;
  ctx.beginPath();
  ctx.moveTo(top.x + D.x * 0.25, top.y + D.y * 0.25 - 0.02);
  ctx.lineTo(cowl.x + D.x * 0.55, cowl.y + D.y * 0.55 + 0.03);
  ctx.stroke();
}

function nearPanel(c: Ctx) {
  const { ctx, id, d, g, paint, trim } = c;
  const lt = c.lt ?? 0;
  // base paint: sky-lit shoulder, mid tone, darker rocker, with a soft horizon reflection under the beltline;
  // an extra key light (showroom spot, service bay lamp) lifts the shoulder and opens up the shadows
  const grad = ctx.createLinearGradient(0, 1.45, 0, 0.15);
  grad.addColorStop(0, lit(paint, 0.22 + lt * 0.16));
  grad.addColorStop(0.32, lit(paint, 0.12 + lt * 0.12));
  grad.addColorStop(0.45, lit(paint, 0.02 + lt * 0.06));
  grad.addColorStop(0.62, lit(paint, -0.08 + lt * 0.03));
  grad.addColorStop(0.68, lit(paint, 0.06 + lt * 0.05));
  grad.addColorStop(1, lit(paint, -0.42 + lt * 0.1));
  path(ctx, g.out);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.save();
  path(ctx, g.out);
  ctx.clip();
  // clearcoat: a cool sky band above a crisp horizon line, darker ground bounce below it
  const sky = ctx.createLinearGradient(0, d.belt, 0, d.belt - 0.3);
  sky.addColorStop(0, 'rgba(215,232,255,0.16)'); sky.addColorStop(1, 'rgba(215,232,255,0)');
  ctx.fillStyle = sky; ctx.fillRect(0, d.belt - 0.3, d.L, 0.3);
  const hz = (d.belt + d.sill) / 2 + 0.04;
  ctx.fillStyle = 'rgba(0,0,0,0.16)'; ctx.fillRect(0, hz - 0.05, d.L, 0.05);
  ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(0, hz - 0.065, d.L, 0.012);
  if (c.mat) paintMaterial(c);
  else {
    // a touch of extra saturation so solid paint holds its colour next to the premium finishes
    ctx.save(); ctx.globalCompositeOperation = 'overlay'; ctx.globalAlpha = 0.16; ctx.fillStyle = paint; ctx.fillRect(0, 0, d.L, 1.6); ctx.restore();
  }
  // ground bounce: a soft warm lift along the rocker from the lit floor
  const gb = ctx.createLinearGradient(0, d.sill, 0, d.sill + 0.18);
  gb.addColorStop(0, `rgba(255,236,210,${0.1 + lt * 0.08})`); gb.addColorStop(1, 'rgba(255,236,210,0)');
  ctx.fillStyle = gb; ctx.fillRect(0, d.sill, d.L, 0.18);
  sideLivery(c);
  if (isSuperLook(c.id)) kitSide(kitCtx(c)); // 1.15 the supercar clearcoat
  bodyFinish(c); // 1.16 body-shape lighting
  // a long specular streak from the stage light; with an extra key light it widens into a soft highlight band
  const spec = c.mat === 'matte' ? 0.03 : c.mat ? 0.22 : 0.14;
  ctx.fillStyle = `rgba(255,255,255,${spec + lt * (c.mat === 'matte' ? 0.04 : 0.16)})`;
  ctx.beginPath(); ctx.moveTo(d.L * 0.18, d.belt - 0.09); ctx.lineTo(d.L * 0.86, d.belt - 0.13); ctx.lineTo(d.L * 0.84, d.belt - 0.165); ctx.lineTo(d.L * 0.16, d.belt - 0.12); ctx.closePath(); ctx.fill();
  const cc = c.cc ?? 0;
  if (cc >= 1 && c.mat !== 'matte') {
    // concours detail and polish: a deeper, richer colour and a crisp wet clearcoat line under the shoulder
    ctx.save(); ctx.globalCompositeOperation = 'overlay'; ctx.globalAlpha = 0.35; ctx.fillStyle = paint; ctx.fillRect(0, 0, d.L, 1.6); ctx.restore();
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath(); ctx.moveTo(d.L * 0.1, d.belt - 0.075); ctx.lineTo(d.L * 0.92, d.belt - 0.115); ctx.lineTo(d.L * 0.92, d.belt - 0.124); ctx.lineTo(d.L * 0.1, d.belt - 0.084); ctx.closePath(); ctx.fill();
    const lower = ctx.createLinearGradient(0, d.sill + 0.25, 0, d.sill);
    lower.addColorStop(0, 'rgba(255,255,255,0)'); lower.addColorStop(1, 'rgba(255,255,255,0.12)');
    ctx.fillStyle = lower; ctx.fillRect(0, d.sill, d.L, 0.25);
  }
  if (cc >= 3) {
    // concours finish: a show-shine sweep across the whole flank
    const sw = ctx.createLinearGradient(d.L * 0.3, 1.4, d.L * 0.62, 0);
    sw.addColorStop(0, 'rgba(255,255,255,0)'); sw.addColorStop(0.38, 'rgba(255,253,245,0.06)'); sw.addColorStop(0.5, 'rgba(255,253,245,0.5)');
    sw.addColorStop(0.55, 'rgba(255,253,245,0.14)'); sw.addColorStop(0.62, 'rgba(255,253,245,0.34)'); sw.addColorStop(0.74, 'rgba(255,255,255,0)');
    ctx.fillStyle = sw; ctx.fillRect(0, 0, d.L, 1.6);
  }
  if (lt > 0 && c.mat !== 'matte') {
    const band = ctx.createLinearGradient(0, d.belt + 0.02, 0, d.belt - 0.34);
    band.addColorStop(0, 'rgba(255,255,255,0)'); band.addColorStop(0.45, `rgba(255,252,244,${0.2 * lt})`); band.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = band; ctx.fillRect(0, d.belt - 0.34, d.L, 0.36);
  }
  if (id === 'tourer') {
    // two-tone: cream lower body under a chrome divide
    ctx.fillStyle = trim; ctx.fillRect(0, 0, d.L, 0.5);
    const cg = ctx.createLinearGradient(0, 0.5, 0, 0.2);
    cg.addColorStop(0, 'rgba(255,255,255,0.15)'); cg.addColorStop(1, 'rgba(0,0,0,0.28)');
    ctx.fillStyle = cg; ctx.fillRect(0, 0, d.L, 0.5);
  }
  if (id === 'junker' && c.restore < 2) {
    // mismatched front fender in primer, and a couple of dents catching the light
    ctx.fillStyle = '#7d817b';
    ctx.beginPath(); ctx.moveTo(2.46, 0.98); ctx.lineTo(3.4, 0.9); ctx.lineTo(3.7, 0.6); ctx.lineTo(3.7, 0.3); ctx.lineTo(2.46, 0.3); ctx.closePath(); ctx.fill();
    const pg = ctx.createLinearGradient(0, 0.98, 0, 0.3);
    pg.addColorStop(0, 'rgba(255,255,255,0.12)'); pg.addColorStop(1, 'rgba(0,0,0,0.3)');
    ctx.fillStyle = pg; ctx.fill();
    for (const [x, y, rx] of [[0.72, 0.62, 0.16], [1.95, 0.56, 0.12]]) {
      const dg = ctx.createRadialGradient(x - 0.03, y + 0.03, 0.01, x, y, rx);
      dg.addColorStop(0, 'rgba(0,0,0,0.28)'); dg.addColorStop(0.7, 'rgba(0,0,0,0.05)'); dg.addColorStop(1, 'rgba(255,255,255,0.08)');
      ctx.fillStyle = dg; ctx.beginPath(); ctx.ellipse(x, y, rx, rx * 0.6, 0.2, 0, Math.PI * 2); ctx.fill();
    }
  }
  if (id === 'junker') junkerWear(c); // 1.16
  if (id === 'rally' && !c.mat) {
    // 1.16: stage dust kicked up the lower flanks behind each wheel
    for (const wx of [d.rx, d.fx]) {
      const dg = ctx.createRadialGradient(wx - d.r * 1.1, d.sill, 0.02, wx - d.r * 1.1, d.sill, 0.6);
      dg.addColorStop(0, 'rgba(176,138,92,0.55)'); dg.addColorStop(1, 'rgba(176,138,92,0)');
      ctx.fillStyle = dg; ctx.fillRect(wx - d.r * 1.1 - 0.6, d.sill - 0.1, 1.2, 0.6);
    }
  }
  if (id === 'beater') {
    // 1.16: a black rubbing strip with a bright insert down the doors (a family sedan's armour)
    const y = (d.belt + d.sill) / 2 - 0.03;
    ctx.fillStyle = '#16181a'; ctx.fillRect(d.rx + d.r + 0.08, y - 0.03, d.fx - d.rx - 2 * d.r - 0.16, 0.06);
    ctx.fillStyle = 'rgba(220,226,230,0.8)'; ctx.fillRect(d.rx + d.r + 0.08, y + 0.004, d.fx - d.rx - 2 * d.r - 0.16, 0.01);
  }
  RIVAL_ART[id]?.body?.(rivalKit(c));
  if (SIX_ART[id]?.body) { ctx.save(); SIX_ART[id].body!(sixKit(c)); ctx.restore(); } // 1.23
  // shoulder crease highlight following the body
  ctx.strokeStyle = lit(paint, 0.45);
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 0.018;
  ctx.beginPath(); ctx.moveTo(0.02, d.belt - 0.06); ctx.lineTo(d.L - 0.12, d.belt - 0.1); ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  ctx.fillRect(0, d.belt - 0.08, d.L, -0.05);
  // arch shading follows each wheel opening; above it, the fender swells into a lit crown
  for (const [wx, gap] of [[d.fx, d.archGap], [d.rx, d.archGap + d.flare * 0.5]] as const) {
    const ar = d.r + gap;
    const crown = ctx.createRadialGradient(wx - 0.05, d.r + ar + 0.06, 0.02, wx, d.r + ar, ar * 1.35);
    crown.addColorStop(0, `rgba(255,255,255,${0.13 + lt * 0.08})`); crown.addColorStop(0.55, 'rgba(255,255,255,0.03)'); crown.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = crown;
    ctx.beginPath(); ctx.ellipse(wx, d.r + ar + 0.02, ar * 1.35, Math.max(0.05, Math.min(0.24, d.belt - d.r - ar)), 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.28)'; ctx.lineWidth = 0.045;
    ctx.beginPath(); ctx.arc(wx, d.r + 0.01, ar + 0.03, 0.05, Math.PI - 0.05); ctx.stroke();
    ctx.strokeStyle = `rgba(255,255,255,${0.12 + lt * 0.1})`; ctx.lineWidth = 0.012;
    ctx.beginPath(); ctx.arc(wx, d.r + 0.01, ar + 0.065, 0.35, Math.PI - 0.35); ctx.stroke();
  }
  if (id === 'muscle') {
    // broad rear haunch: a lit swell above the rear wheel and a shadowed waist ahead of it
    const h = ctx.createRadialGradient(d.rx - 0.1, d.belt - 0.15, 0.05, d.rx, d.belt - 0.2, 0.9);
    h.addColorStop(0, 'rgba(255,255,255,0.28)'); h.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = h;
    ctx.beginPath(); ctx.ellipse(d.rx + 0.05, d.belt - 0.22, 0.8, 0.22, -0.05, 0, Math.PI * 2); ctx.fill();
    // the haunch rolls under into a shadowed lower flank
    const lf = ctx.createLinearGradient(0, 0.62, 0, 0.3);
    lf.addColorStop(0, 'rgba(0,0,0,0)'); lf.addColorStop(1, 'rgba(0,0,0,0.25)');
    ctx.fillStyle = lf; ctx.beginPath(); ctx.moveTo(0, 0.3); ctx.lineTo(2.5, 0.3); ctx.quadraticCurveTo(1.8, 0.5, 1.2, 0.62); ctx.lineTo(0, 0.62); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  ctx.lineWidth = 0.012;
  ctx.strokeStyle = 'rgba(6,8,10,0.85)';
  path(ctx, g.out);
  ctx.stroke();
  // construction details are part of each car's identity, so they are drawn at every size (cached in races);
  // only the tiny ones (handles, badges) check `detail`
  panelDetails(c);
  if (c.kit?.decal) { ctx.save(); path(ctx, g.out); ctx.clip(); kitDecals(kitCtx(c), anchorsFor(id)); ctx.restore(); } // 1.15 decals
  sideGlass(c);
  if (c.stripe) signatureStripe(c);
  void trim;
}

/** Premium paint: metallic flake, a pearl colour shift, or deep candy over a bright base. Cosmetic only. */
function paintMaterial(c: Ctx) {
  const { ctx, d, paint } = c;
  if (c.mat === 'metallic') {
    // metallic: the paint brightens and cools along a broad lit band, with fine flake that only shows in the light
    const sh = ctx.createLinearGradient(0, d.belt + 0.05, 0, d.sill);
    sh.addColorStop(0, 'rgba(255,255,255,0.28)'); sh.addColorStop(0.35, 'rgba(255,255,255,0.06)'); sh.addColorStop(0.7, 'rgba(0,0,0,0.12)'); sh.addColorStop(1, 'rgba(0,0,0,0.3)');
    ctx.fillStyle = sh; ctx.fillRect(0, 0, d.L, 1.6);
    for (let k = 0; k < 420; k++) {
      const fx = ((k * 0.6180339) % 1) * d.L, fy = d.belt - 0.4 + ((k * 0.7548776) % 1) * 0.45;
      ctx.fillStyle = `rgba(255,255,255,${0.18 + ((k * 0.37) % 1) * 0.3})`;
      ctx.fillRect(fx, fy, 0.008, 0.008);
    }
  } else if (c.mat === 'pearl') {
    // pearl: the colour flips toward rose at the tail and cyan at the nose, with a milky highlight band
    const pg = ctx.createLinearGradient(0, 0, d.L, 0);
    pg.addColorStop(0, 'rgba(255,140,210,0.34)'); pg.addColorStop(0.35, 'rgba(255,230,250,0.12)');
    pg.addColorStop(0.65, 'rgba(210,255,250,0.12)'); pg.addColorStop(1, 'rgba(90,225,255,0.36)');
    ctx.fillStyle = pg; ctx.fillRect(0, 0, d.L, 1.6);
    const milk = ctx.createLinearGradient(0, d.belt + 0.05, 0, d.belt - 0.35);
    milk.addColorStop(0, 'rgba(255,255,255,0.28)'); milk.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = milk; ctx.fillRect(0, d.belt - 0.35, d.L, 0.4);
  } else if (c.mat === 'matte') {
    // matte / satin wrap: reflections flattened out, a soft powdery sheen on the shoulder only
    ctx.fillStyle = mix(paint, '#808080', 0.12, 0.72); ctx.fillRect(0, 0, d.L, 1.6);
    const sh = ctx.createLinearGradient(0, d.belt, 0, d.sill);
    sh.addColorStop(0, 'rgba(255,255,255,0.1)'); sh.addColorStop(1, 'rgba(0,0,0,0.22)');
    ctx.fillStyle = sh; ctx.fillRect(0, 0, d.L, 1.6);
  } else if (c.mat === 'chrome') {
    // mirror chrome: a tinted sky above a hard horizon, dark ground below, bright edge between
    const hz = (d.belt + d.sill) / 2 + 0.02;
    const sky = ctx.createLinearGradient(0, d.belt + 0.4, 0, hz);
    sky.addColorStop(0, mix(paint, '#ffffff', 0.85)); sky.addColorStop(0.6, mix(paint, '#cfe3f2', 0.55)); sky.addColorStop(1, mix(paint, '#ffffff', 0.7));
    ctx.fillStyle = sky; ctx.fillRect(0, hz, d.L, 1.6);
    const gd = ctx.createLinearGradient(0, hz, 0, 0);
    gd.addColorStop(0, mix(paint, '#1a1d22', 0.7)); gd.addColorStop(0.5, mix(paint, '#3c4148', 0.5)); gd.addColorStop(1, mix(paint, '#0a0b0d', 0.6));
    ctx.fillStyle = gd; ctx.fillRect(0, 0, d.L, hz);
    ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fillRect(0, hz - 0.006, d.L, 0.012);
  } else if (c.mat === 'flip') {
    // colour-flip: the paint shifts green → violet → gold along the body
    const fg = ctx.createLinearGradient(0, 0, d.L, 0.6);
    fg.addColorStop(0, 'rgba(255,190,60,0.5)'); fg.addColorStop(0.45, 'rgba(150,60,255,0.45)'); fg.addColorStop(1, 'rgba(40,220,180,0.5)');
    ctx.save(); ctx.globalCompositeOperation = 'overlay'; ctx.fillStyle = fg; ctx.fillRect(0, 0, d.L, 1.6); ctx.restore();
    ctx.fillStyle = fg; ctx.globalAlpha = 0.35; ctx.fillRect(0, 0, d.L, 1.6); ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(255,255,255,0.4)'; ctx.fillRect(d.L * 0.15, d.belt - 0.08, d.L * 0.7, 0.014);
  } else if (c.mat === 'legend') {
    legendMaterial(c);
  } else if (c.mat === 'candy') {
    // candy: the colour is pushed deeper and more saturated (overlay), glows where the light lands, and has a wet highlight
    ctx.save();
    ctx.globalCompositeOperation = 'overlay';
    ctx.fillStyle = paint; ctx.globalAlpha = 0.9; ctx.fillRect(0, 0, d.L, 1.6);
    ctx.restore();
    const core = ctx.createRadialGradient(d.L * 0.55, d.belt - 0.1, 0.05, d.L * 0.55, d.belt - 0.1, d.L * 0.45);
    core.addColorStop(0, lit(paint, 0.55)); core.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.55; ctx.fillStyle = core; ctx.fillRect(0, 0, d.L, 1.6); ctx.globalAlpha = 1;
    const cg = ctx.createLinearGradient(0, d.belt - 0.2, 0, d.sill);
    cg.addColorStop(0, 'rgba(0,0,0,0)'); cg.addColorStop(1, 'rgba(0,0,0,0.35)');
    ctx.fillStyle = cg; ctx.fillRect(0, 0, d.L, 1.6);
    ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.fillRect(d.L * 0.18, d.belt - 0.07, d.L * 0.64, 0.016);
  }
}

/** 1.18 Legend material: a deep pearl that shifts from violet at the tail through the paint to the car's own glow and
 *  gold at the nose, a milky clearcoat band, fine prismatic flake and a crisp wet highlight. Baked into the sprites. */
function legendMaterial(c: Ctx) {
  const { ctx, d, paint } = c;
  const glow = hexOf(MASTERY[c.id as CarId]?.sig.glow ?? '#ffd36e');
  ctx.save();
  ctx.globalCompositeOperation = 'overlay';
  ctx.fillStyle = paint; ctx.globalAlpha = 0.7; ctx.fillRect(0, 0, d.L, 1.6);
  ctx.restore();
  const sh = ctx.createLinearGradient(0, 0.2, d.L, 1.2);
  sh.addColorStop(0, 'rgba(139,92,255,0.42)'); sh.addColorStop(0.35, mix(paint, paint, 0, 0)); sh.addColorStop(0.62, mix(glow, glow, 0, 0.3));
  sh.addColorStop(0.85, 'rgba(255,211,110,0.36)'); sh.addColorStop(1, 'rgba(255,240,200,0.2)');
  ctx.save(); ctx.globalCompositeOperation = 'soft-light'; ctx.fillStyle = sh; ctx.fillRect(0, 0, d.L, 1.6); ctx.restore();
  ctx.fillStyle = sh; ctx.globalAlpha = 0.45; ctx.fillRect(0, 0, d.L, 1.6); ctx.globalAlpha = 1;
  const milk = ctx.createLinearGradient(0, d.belt + 0.05, 0, d.belt - 0.38);
  milk.addColorStop(0, 'rgba(255,250,240,0.34)'); milk.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = milk; ctx.fillRect(0, d.belt - 0.38, d.L, 0.43);
  const low = ctx.createLinearGradient(0, d.sill + 0.25, 0, d.sill);
  low.addColorStop(0, 'rgba(40,10,90,0)'); low.addColorStop(1, 'rgba(40,10,90,0.4)');
  ctx.fillStyle = low; ctx.fillRect(0, d.sill, d.L, 0.25);
  if (FINE) {
    const flake = ['rgba(255,240,200,0.6)', 'rgba(190,160,255,0.55)', 'rgba(160,255,240,0.5)'];
    for (let k = 0; k < 300; k++) {
      const fx = ((k * 0.6180339) % 1) * d.L, fy = d.sill + ((k * 0.7548776) % 1) * (d.belt - d.sill + 0.1);
      ctx.fillStyle = flake[k % 3]; ctx.fillRect(fx, fy, 0.009, 0.009);
    }
  }
  ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.fillRect(d.L * 0.12, d.belt - 0.075, d.L * 0.76, 0.014);
}

// ---------------------------------------------------------------- 1.16 Night Shift: finish pass
// Body-shape lighting for every car, all drawn into the cached body layers (no per-frame cost in races): studio
// softbox reflections on the flanks, a highlight that follows the hood and deck edges, a cool rim light on the nose
// and tail, a darker lower body, a sky reflection along the roof, hood and deck planes, and worn paint on the starter.

/** How sharply each car's clearcoat reflects (0 = chalky, 1 = show finish): the starter is worn, the top cars glassy. */
const GLOSS: Record<string, number> = {
  junker: 0.05, beater: 0.4, hothatch: 0.62, muscle: 0.7, tourer: 0.85, tuner: 0.55, super: 0.9, rally: 0.5, gt: 0.78, proto: 0.95,
  vireo: 1, mako: 0.9, sovereign: 1, ardent: 0.85, meridian: 1, tempest: 1, kestrelr: 0.72, wisp: 0.8, monsoon: 0.9, scamp: 0.55, vandal: 0.82, stiletto: 1,
  ...Object.fromEntries(Object.entries(SIX_ART).map(([id, a]) => [id, a.gloss])), // 1.23
};
function glossOf(c: Ctx): number {
  if (c.mat === 'matte') return 0.12;
  let gl = GLOSS[c.id] ?? 0.6;
  if (c.id === 'junker') gl = [0.05, 0.25, 0.55, 0.75][Math.max(0, Math.min(3, c.restore))];
  if (c.mat) gl = Math.max(gl, 0.75);
  return Math.min(1, gl + (c.cc ?? 0) * 0.08);
}

/** Flank lighting inside the near-panel clip (over the paint and livery, under the seams and glass). */
function bodyFinish(c: Ctx) {
  const { ctx, d, g } = c;
  const gl = glossOf(c), sup = isSuperLook(c.id);
  // darker lower body: the flank turns under toward the ground
  if (!sup) {
    const lo = ctx.createLinearGradient(0, d.sill + 0.34, 0, d.sill - 0.02);
    lo.addColorStop(0, 'rgba(0,0,0,0)'); lo.addColorStop(1, `rgba(0,0,0,${0.3 + gl * 0.06})`);
    ctx.fillStyle = lo; ctx.fillRect(0, d.sill - 0.02, d.L, 0.36);
  }
  // studio softboxes: two slanted bright panels across the flank, strong above the horizon, faint below it
  const hz = (d.belt + d.sill) / 2 + 0.04;
  const a = 0.05 + gl * 0.2;
  for (const [xc, w, k] of [[d.L * 0.66, 0.36, 1], [d.L * 0.35, 0.13, 0.75]] as const) {
    const t = 0.12;
    const band = ctx.createLinearGradient(xc - w / 2 - t, 0, xc + w / 2 + t, 0);
    band.addColorStop(0, 'rgba(255,255,255,0)'); band.addColorStop(0.3, `rgba(255,255,255,${a * k})`);
    band.addColorStop(0.7, `rgba(255,255,255,${a * k})`); band.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = band;
    const at = (y: number) => xc + (y - hz) * 0.45; // slant: leans toward the nose at the top
    ctx.beginPath(); ctx.moveTo(at(d.belt + 0.1) - w / 2, d.belt + 0.1); ctx.lineTo(at(d.belt + 0.1) + w / 2, d.belt + 0.1);
    ctx.lineTo(at(hz) + w / 2, hz); ctx.lineTo(at(hz) - w / 2, hz); ctx.closePath(); ctx.fill();
    ctx.globalAlpha = 0.35;
    ctx.beginPath(); ctx.moveTo(at(hz) - w / 2, hz - 0.07); ctx.lineTo(at(hz) + w / 2, hz - 0.07);
    ctx.lineTo(at(d.sill) + w / 2, d.sill); ctx.lineTo(at(d.sill) - w / 2, d.sill); ctx.closePath(); ctx.fill();
    ctx.globalAlpha = 1;
  }
  // the dark studio between the softboxes and the ground mirrored under the horizon: these darks give pale paint its shape
  {
    const xc = d.L * 0.5, w = 0.22, at = (y: number) => xc + (y - hz) * 0.45;
    const dk = ctx.createLinearGradient(xc - w, 0, xc + w, 0);
    dk.addColorStop(0, 'rgba(8,14,22,0)'); dk.addColorStop(0.5, `rgba(8,14,22,${0.04 + gl * 0.09})`); dk.addColorStop(1, 'rgba(8,14,22,0)');
    ctx.fillStyle = dk;
    ctx.beginPath(); ctx.moveTo(at(d.belt + 0.1) - w, d.belt + 0.1); ctx.lineTo(at(d.belt + 0.1) + w, d.belt + 0.1);
    ctx.lineTo(at(d.sill) + w, d.sill); ctx.lineTo(at(d.sill) - w, d.sill); ctx.closePath(); ctx.fill();
    const gr = ctx.createLinearGradient(0, hz - 0.06, 0, hz - 0.26);
    gr.addColorStop(0, `rgba(10,16,24,${0.08 + gl * 0.14})`); gr.addColorStop(1, 'rgba(10,16,24,0)');
    ctx.fillStyle = gr; ctx.fillRect(0, hz - 0.26, d.L, 0.2);
  }
  // a highlight that follows the shape of the hood, deck and shoulder edges just inside the silhouette,
  // and a cool rim light down the nose and tail faces
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  // (one path per kind, so overlapping segment caps do not double up into dots)
  const n = g.out.length;
  for (const pass of [0, 1]) {
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const tag = g.tags[i];
      if (tag === 'w' || tag === 'b' || tag === 'g') continue;
      const p = g.out[i], q = g.out[(i + 1) % n];
      if (Math.hypot(q.x - p.x, q.y - p.y) < 1e-4) continue;
      const nn = normal(p, q);
      const top = nn.y > 0.45 && p.y > d.belt - 0.25;
      if (pass === 0 && top) { ctx.moveTo(p.x - nn.x * 0.06, p.y - nn.y * 0.06); ctx.lineTo(q.x - nn.x * 0.06, q.y - nn.y * 0.06); }
      else if (pass === 1 && !top && Math.abs(nn.x) > 0.6 && Math.max(p.y, q.y) > d.sill + 0.05) { ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); }
    }
    ctx.strokeStyle = pass === 0 ? `rgba(255,255,255,${0.06 + gl * 0.16})` : `rgba(200,226,255,${0.12 + gl * 0.3})`;
    ctx.lineWidth = pass === 0 ? 0.05 : 0.032;
    ctx.stroke();
  }
}

/** Sky reflections on the top planes (roof, hood, deck): a lit band near the near edge, shade toward the far side. */
function topFinish(c: Ctx) {
  const { ctx, g } = c;
  const D = g.D, gl = glossOf(c);
  const band = (f0: number, f1: number, col: string) => {
    ctx.fillStyle = col;
    for (const { a, b } of g.top) {
      ctx.beginPath();
      ctx.moveTo(a.x + D.x * f0, a.y + D.y * f0); ctx.lineTo(b.x + D.x * f0, b.y + D.y * f0);
      ctx.lineTo(b.x + D.x * f1, b.y + D.y * f1); ctx.lineTo(a.x + D.x * f1, a.y + D.y * f1);
      ctx.closePath(); ctx.fill();
    }
  };
  if (c.id === 'junker' && c.restore < 2) band(0, 1, 'rgba(232,226,208,0.3)'); // sun-baked, chalky top
  band(0.1, 0.28, `rgba(235,244,255,${0.05 + gl * 0.13})`);
  band(0.3, 0.34, `rgba(255,255,255,${gl * 0.12})`);
  band(0.78, 1, 'rgba(0,0,0,0.1)');
}

/** 1.16 Running-light signatures on the fascia: each car's own shape, bright enough to read at race size. */
function lampSignature(c: Ctx, on: boolean, lens: (warm: boolean) => string) {
  const { ctx, id, g, trim } = c;
  const ly = lampY(id), white = on ? '#ffffff' : '#eaf6ff';
  ctx.lineCap = 'round';
  for (const u of [0.14, 0.86]) {
    const p = (du: number, dy: number) => fp(g, u + du, ly + dy);
    if (id === 'vireo') {
      // a Y of light at each lamp
      ctx.strokeStyle = white; ctx.lineWidth = 0.014;
      const a = p(-0.06, 0.05), b = p(0.06, 0.05), m = p(0, 0.01), e = p(0, -0.04);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(m.x, m.y); ctx.lineTo(b.x, b.y); ctx.moveTo(m.x, m.y); ctx.lineTo(e.x, e.y); ctx.stroke();
    } else if (id === 'mako') {
      // twin slashes in the car's lime
      for (const o of [-0.04, 0.03]) fillPts(ctx, [p(o, 0.05), p(o + 0.025, 0.05), p(o + 0.005, -0.04), p(o - 0.02, -0.04)], c.stripe ?? trim);
    } else if (id === 'gt') {
      // a four-dot LED stack
      for (let k = 0; k < 4; k++) fillPts(ctx, ellipseFP(g, u + (u < 0.5 ? -0.05 : 0.05), ly + 0.06 - k * 0.035, 0.012, 0.012, 8), white);
    } else if (id === 'ardent') {
      ctx.strokeStyle = white; ctx.lineWidth = 0.01; path(ctx, ellipseFP(g, u, ly, 0.07, 0.05, 14)); ctx.stroke();
    } else if (id === 'tuner') {
      fillPts(ctx, quadFP(g, u - 0.1, u + 0.1, ly - 0.1, ly - 0.075), on ? '#ffd27a' : '#e59a2c');
    } else if (id === 'tourer') {
      ctx.strokeStyle = '#e9eef2'; ctx.lineWidth = 0.012; path(ctx, ellipseFP(g, u, ly, 0.09, 0.07, 14)); ctx.stroke();
    } else if (id === 'muscle' || id === 'beater' || id === 'junker') {
      // old sealed-beam glass: a bright reflector ring inside the lens
      ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 0.008; path(ctx, ellipseFP(g, u, ly, 0.04, 0.03, 12)); ctx.stroke();
    }
  }
  void lens;
}

/** The Tapeback's wear: oxidised paint, rust bubbling through, a creased rear quarter, scratches and road grime. */
function junkerWear(c: Ctx) {
  const { ctx, d } = c;
  if (c.restore >= 2) return;
  // oxidised, chalky upper flank
  const ox = ctx.createLinearGradient(0, d.belt + 0.45, 0, d.belt - 0.35);
  ox.addColorStop(0, 'rgba(236,230,214,0.3)'); ox.addColorStop(1, 'rgba(236,230,214,0)');
  ctx.fillStyle = ox; ctx.fillRect(0, d.belt - 0.35, d.L, 0.8);
  // road grime thrown up behind each wheel
  for (const wx of [d.rx, d.fx]) {
    const gr = ctx.createRadialGradient(wx - d.r * 1.25, d.sill + 0.05, 0.02, wx - d.r * 1.25, d.sill + 0.05, 0.42);
    gr.addColorStop(0, 'rgba(70,52,34,0.42)'); gr.addColorStop(1, 'rgba(70,52,34,0)');
    ctx.fillStyle = gr; ctx.fillRect(wx - d.r * 1.25 - 0.45, d.sill - 0.1, 0.9, 0.55);
  }
  // a creased rear quarter: a dark fold under a lit ridge
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 0.03;
  ctx.beginPath(); ctx.moveTo(0.18, 0.72); ctx.quadraticCurveTo(0.42, 0.66, 0.66, 0.73); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.lineWidth = 0.014;
  ctx.beginPath(); ctx.moveTo(0.2, 0.75); ctx.quadraticCurveTo(0.42, 0.695, 0.64, 0.755); ctx.stroke();
  // key scratches along the rear door
  ctx.strokeStyle = 'rgba(245,240,228,0.45)'; ctx.lineWidth = 0.007;
  ctx.beginPath(); ctx.moveTo(0.55, 0.86); ctx.lineTo(1.1, 0.83); ctx.moveTo(0.62, 0.81); ctx.lineTo(0.98, 0.8); ctx.stroke();
  if (c.restore >= 1) return;
  // rust bubbling through along the sill, the tail corner and the wheel lips
  const spots: [number, number, number][] = [[0.16, 0.42, 0.07], [0.3, 0.36, 0.05], [1.05, 0.37, 0.06], [1.32, 0.35, 0.04], [2.3, 0.36, 0.05],
    [d.rx + d.r + 0.12, 0.5, 0.04], [d.fx - d.r - 0.14, 0.52, 0.05], [3.52, 0.66, 0.05], [0.07, 0.86, 0.04]];
  for (const [x, y, rr] of spots) {
    const rg = ctx.createRadialGradient(x, y, 0, x, y, rr * 1.6);
    rg.addColorStop(0, 'rgba(110,52,22,0.85)'); rg.addColorStop(0.45, 'rgba(150,76,30,0.6)'); rg.addColorStop(1, 'rgba(150,76,30,0)');
    ctx.fillStyle = rg; ctx.beginPath(); ctx.ellipse(x, y, rr * 1.6, rr * 1.2, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(60,26,10,0.8)';
    for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.arc(x + (hash01(x * 31 + k) - 0.5) * rr * 1.6, y + (hash01(y * 17 + k) - 0.5) * rr, rr * 0.22, 0, Math.PI * 2); ctx.fill(); }
  }
}

const lum = (hex: string) => { const [r, g, b] = rgb(hex); return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; };
/** A livery colour that reads against this paint: the signature stripe, else the trim, else white or ink. */
function liveryCol(c: Ctx): string {
  if (c.stripe) return c.stripe;
  if (Math.abs(lum(c.trim) - lum(c.paint)) > 0.3) return c.trim;
  return lum(c.paint) > 0.5 ? '#15171b' : '#f4f2ec';
}
/** Each car's race number when a livery calls for one. */
const NUMBERS: Record<string, string> = { junker: '11', beater: '4', hothatch: '16', muscle: '45', tourer: '7', tuner: '86', super: '1', rally: '5', gt: '27', proto: '01', vireo: '9', mako: '88', sovereign: '00', ardent: '3', meridian: '12', tempest: 'E4', wisp: '7', monsoon: '23', scamp: '14', vandal: '69', stiletto: '01',
  ...Object.fromEntries(Object.entries(SIX_ART).map(([id, a]) => [id, a.number])) }; // 1.23

function roundel(c: Ctx, x: number, y: number, r: number, num: string, square = false) {
  const { ctx } = c;
  ctx.fillStyle = '#f6f5f0';
  ctx.beginPath();
  if (square) ctx.roundRect(x - r * 1.1, y - r, r * 2.2, r * 2, r * 0.25); else ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 0.012; ctx.stroke();
  ctx.save(); ctx.translate(x, y); ctx.scale(r / 10, -r / 10);
  ctx.fillStyle = '#101216';
  ctx.font = `italic 900 ${num.length > 1 ? 12 : 14}px sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(num, 0, 0.6);
  ctx.restore();
}

/** Liveries on the near side panel (drawn inside the body clip, over the paint). */
function sideLivery(c: Ctx) {
  const { ctx, d, id } = c;
  const lv = c.liv;
  const col = liveryCol(c);
  const lo = d.sill + 0.04, hi = d.belt - 0.04;
  const doorX = (d.rx + d.fx) / 2 + 0.1, midY = (lo + hi) / 2;
  const rr = Math.min(0.2, (hi - lo) * 0.36);
  if (!lv && d.number) roundel(c, doorX, midY + 0.02, rr, d.number);
  if (!lv) return;
  if (lv === 'sweep') {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(d.L, lo + 0.18); ctx.lineTo(d.rx + d.r + 0.25, lo + 0.14); ctx.quadraticCurveTo(d.rx, lo + 0.14, d.rx - d.r * 0.4, hi - 0.02);
    ctx.lineTo(d.rx - d.r * 0.55, hi - 0.06); ctx.quadraticCurveTo(d.rx - 0.05, lo + 0.06, d.rx + d.r + 0.25, lo + 0.06); ctx.lineTo(d.L, lo + 0.1);
    ctx.closePath(); ctx.fill();
  } else if (lv === 'number') {
    ctx.fillStyle = col; ctx.fillRect(0, midY - 0.015 - rr * 1.15, d.L, 0.03);
    roundel(c, doorX, midY, rr, NUMBERS[id] ?? '9');
    ctx.fillStyle = col; ctx.fillRect(d.fx - d.r - 0.05 - 0.35, lo + 0.02, 0.35, 0.05);
  } else if (lv === 'rally') {
    ctx.fillStyle = col;
    for (let k = 0; k < 3; k++) {
      const x0 = d.rx + d.r + 0.15 + k * 0.17;
      ctx.beginPath(); ctx.moveTo(x0, lo); ctx.lineTo(x0 + 0.09, lo); ctx.lineTo(x0 + 0.42, hi + 0.1); ctx.lineTo(x0 + 0.33, hi + 0.1); ctx.closePath(); ctx.fill();
    }
    roundel(c, doorX + 0.45, midY, rr * 0.95, NUMBERS[id] ?? '9', true);
  } else if (lv === 'flames') {
    const x0 = d.fx + d.r * 0.2, span = (d.fx - d.rx) * 0.75;
    const tips = [[0.55, 0.78], [0.9, 0.6], [0.7, 0.42], [1.0, 0.28], [0.6, 0.14]];
    for (const [ci, colr] of [[0, '#c8201a'], [1, '#f07a1a'], [2, '#ffd23a']] as const) {
      const shrink = ci * 0.12;
      ctx.fillStyle = colr;
      ctx.beginPath(); ctx.moveTo(x0, hi + 0.02);
      for (const [len, fy] of tips) {
        const y = lo + (hi - lo) * fy;
        ctx.quadraticCurveTo(x0 - span * (len - shrink) * 0.55, y + 0.08, x0 - span * (len - shrink), y + 0.02);
        ctx.quadraticCurveTo(x0 - span * (len - shrink) * 0.5, y - 0.02, x0 - span * 0.12, y - 0.04);
      }
      ctx.lineTo(x0, lo); ctx.closePath(); ctx.fill();
    }
  } else if (lv === 'checker') {
    const sq = 0.085;
    for (let i = 0; i * sq < d.L * 0.55; i++) for (let j = 0; j < 4; j++) {
      if ((i + j) % 2) continue;
      const fade = 1 - (i * sq) / (d.L * 0.55);
      ctx.fillStyle = col; ctx.globalAlpha = Math.max(0, fade) * (hash01(i * 7 + j) > fade * 0.8 + 0.1 ? 0.35 : 0.95);
      ctx.fillRect(d.L - (i + 1) * sq, lo + j * sq, sq, sq);
    }
    ctx.globalAlpha = 1;
  } else if (lv === 'twotone') {
    const hz = (d.belt + d.sill) / 2 + 0.04;
    ctx.fillStyle = lum(c.paint) > 0.45 ? lit(c.paint, -0.62) : col === '#f4f2ec' ? lit(c.paint, 0.55) : col;
    ctx.fillRect(0, 0, d.L, hz - 0.07);
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(0, 0, d.L, 0.12 + d.sill * 0.3);
    ctx.fillStyle = col === '#15171b' ? '#c9a14a' : '#f1d58a'; ctx.fillRect(0, hz - 0.055, d.L, 0.014);
  } else if (lv === 'neon') {
    const glowC = lum(c.paint) > 0.5 ? '#ff2f8c' : '#2ff3ff';
    for (const [y, w2] of [[hi - 0.02, 0.012], [lo + 0.04, 0.012]] as const) {
      ctx.fillStyle = glowC; ctx.globalAlpha = 0.25; ctx.fillRect(0, y - 0.03, d.L, 0.06 + w2);
      ctx.globalAlpha = 1; ctx.fillRect(0, y, d.L, w2 * 1.5);
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, y + w2 * 0.4, d.L, w2 * 0.6);
    }
  }
}
const hash01 = (n: number) => { const x = Math.sin(n * 91.7) * 4375.85; return x - Math.floor(x); };

function seam(ctx: CanvasRenderingContext2D, pts: [number, number][], w = 0.012) {
  ctx.strokeStyle = 'rgba(5,7,9,0.7)'; ctx.lineWidth = w; ctx.lineCap = 'round';
  ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.13)'; ctx.lineWidth = w * 0.6;
  ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x + 0.012, y) : ctx.moveTo(x + 0.012, y))); ctx.stroke();
}
function handle(ctx: CanvasRenderingContext2D, x: number, y: number, chrome = false) {
  ctx.fillStyle = chrome ? '#d9dee2' : '#15191d';
  ctx.beginPath(); ctx.roundRect(x, y - 0.025, 0.17, 0.045, 0.02); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(x + 0.02, y + 0.008, 0.13, 0.008);
}
function mirror(ctx: CanvasRenderingContext2D, x: number, y: number, col: string) {
  ctx.fillStyle = '#0f1317';
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 0.08, y + 0.02); ctx.lineTo(x + 0.06, y + 0.1); ctx.closePath(); ctx.fill();
  ctx.fillStyle = col;
  ctx.beginPath(); ctx.roundRect(x - 0.06, y + 0.05, 0.2, 0.12, 0.04); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 0.01; ctx.stroke();
}

function panelDetails(c: Ctx) {
  const { ctx, id, d, paint, trim, detail } = c;
  const lo = d.sill + 0.05;
  const ra = RIVAL_ART[id];
  if (ra) { ra.side?.(rivalKit(c)); return; }
  if (SIX_ART[id]) { ctx.save(); SIX_ART[id].side(sixKit(c)); ctx.restore(); return; } // 1.23
  if (id === 'junker' && c.restore >= 2) {
    // restored body: straight panels in one colour, true door seams; brightwork adds a chrome waist strip
    seam(ctx, [[1.24, 0.98], [1.24, 0.5], [1.3, lo]], 0.014);
    seam(ctx, [[2.42, 0.99], [2.44, 0.5], [2.3, lo]], 0.014);
    if (c.restore >= 3) { ctx.fillStyle = 'rgba(232,236,240,0.85)'; ctx.fillRect(0.1, 0.62, 3.45, 0.022); }
    if (detail) handle(ctx, 1.4, 0.86, c.restore >= 3);
    mirror(ctx, 2.34, 1.0, c.restore >= 3 ? '#d9dee2' : paint);
  } else if (id === 'junker') {
    // replacement door in a different colour, with seams that don't quite line up
    ctx.fillStyle = '#6f8584';
    ctx.beginPath();
    ctx.moveTo(1.24, 0.98); ctx.lineTo(2.42, 0.99); ctx.lineTo(2.44, 0.5); ctx.quadraticCurveTo(2.42, lo, 2.3, lo); ctx.lineTo(1.3, lo); ctx.lineTo(1.24, 0.5);
    ctx.closePath(); ctx.fill();
    const dg = ctx.createLinearGradient(0, 1, 0, 0.35);
    dg.addColorStop(0, 'rgba(255,255,255,0.18)'); dg.addColorStop(0.6, 'rgba(0,0,0,0)'); dg.addColorStop(1, 'rgba(0,0,0,0.3)');
    ctx.fillStyle = dg; ctx.fill();
    seam(ctx, [[1.24, 0.98], [1.24, 0.5], [1.3, lo]], 0.016);
    seam(ctx, [[2.42, 0.99], [2.44, 0.5], [2.3, lo]], 0.016);
    if (detail) handle(ctx, 1.4, 0.86);
    // rust along the sill seam and around both arches
    ctx.save();
    ctx.lineCap = 'round';
    const rust = (pts: [number, number][], w: number) => {
      ctx.strokeStyle = 'rgba(120,52,22,0.9)'; ctx.lineWidth = w;
      ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
      ctx.strokeStyle = 'rgba(196,104,44,0.75)'; ctx.lineWidth = w * 0.45;
      ctx.stroke();
    };
    for (const wx of c.restore >= 1 ? [] : [d.rx, d.fx]) {
      const R = d.r + d.archGap + 0.02;
      const pts: [number, number][] = [];
      for (let k = 0; k <= 12; k++) {
        const a = 0.15 + (k / 12) * (Math.PI - 0.3);
        const wob = Math.sin(k * 2.3 + wx) * 0.012;
        pts.push([wx + Math.cos(a) * (R + wob), d.r + Math.sin(a) * (R + wob)]);
      }
      rust(pts, 0.05);
    }
    if (c.restore < 1) {
      rust([[0.25, lo - 0.01], [0.42, lo + 0.01], [0.6, lo - 0.005]], 0.04);
      rust([[1.45, lo], [1.7, lo + 0.015], [2.0, lo]], 0.03);
      rust([[2.95, 0.95], [3.1, 0.93]], 0.03);
    }
    ctx.restore();
    // duct tape over a crack on the rear quarter — big enough to read on a phone
    if (c.restore < 1) { tape(ctx, 0.5, 0.72, 0.36, -0.3); tape(ctx, 0.52, 0.66, 0.3, 0.35); }
    if (detail) { ctx.fillStyle = '#20262a'; ctx.beginPath(); ctx.arc(0.42, 0.88, 0.05, 0, Math.PI * 2); ctx.fill(); } // fuel cap
    mirror(ctx, 2.34, 1.0, '#2b2f31');
  } else if (id === 'beater') {
    // clear front and rear door breaks
    seam(ctx, [[1.17, 0.99], [1.22, 0.6], [1.3, lo]]);
    seam(ctx, [[2.13, 1.36], [2.13, lo]]);
    seam(ctx, [[3.02, 1.0], [3.05, 0.6], [2.97, lo]]);
    if (detail) { handle(ctx, 1.32, 0.86, true); handle(ctx, 2.25, 0.86, true); }
    // rubber side moulding with a thin chrome cap
    ctx.fillStyle = '#17191b';
    ctx.beginPath(); ctx.roundRect(0.05, 0.53, d.L - 0.1, 0.07, 0.03); ctx.fill();
    ctx.fillStyle = 'rgba(230,232,235,0.55)'; ctx.fillRect(0.08, 0.585, d.L - 0.16, 0.01);
    // amber corner lamp wrapping round the front, rectangular tail lamp wrapping round the back
    ctx.fillStyle = '#e59a2c'; ctx.beginPath(); ctx.roundRect(3.97, 0.62, 0.17, 0.11, 0.02); ctx.fill();
    ctx.fillStyle = '#b1261e'; ctx.beginPath(); ctx.roundRect(0.0, 0.62, 0.14, 0.17, 0.02); ctx.fill();
    ctx.fillStyle = '#e8a03a'; ctx.fillRect(0.0, 0.62, 0.14, 0.04);
    mirror(ctx, 2.95, 0.99, paint);
  } else if (id === 'hothatch') {
    seam(ctx, [[1.22, 0.96], [1.24, 0.5], [1.32, d.sill + 0.03]]);
    seam(ctx, [[2.5, 0.95], [2.55, 0.5], [2.45, d.sill + 0.03]]);
    if (detail) handle(ctx, 1.36, 0.85);
    // side skirt and a vent behind the front wheel
    ctx.fillStyle = '#15181b';
    ctx.beginPath(); ctx.moveTo(1.02, 0.2); ctx.lineTo(2.83, 0.2); ctx.lineTo(2.8, 0.29); ctx.lineTo(1.05, 0.29); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(2.62, 0.62); ctx.lineTo(2.78, 0.66); ctx.lineTo(2.76, 0.58); ctx.lineTo(2.62, 0.56); ctx.closePath(); ctx.fill();
    // signature split stripe: low along the doors, kicking up over the rear arch
    ctx.fillStyle = c.stripe ?? trim;
    ctx.beginPath();
    ctx.moveTo(3.0, 0.4); ctx.lineTo(1.25, 0.4); ctx.lineTo(0.98, 0.72); ctx.lineTo(0.3, 0.78); ctx.lineTo(0.3, 0.72); ctx.lineTo(0.92, 0.66); ctx.lineTo(1.18, 0.35); ctx.lineTo(3.05, 0.35);
    ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(1.15, 0.44); ctx.lineTo(1.0, 0.62); ctx.lineTo(0.96, 0.58); ctx.lineTo(1.1, 0.44); ctx.fill();
    ctx.fillStyle = '#1b1e22'; ctx.beginPath(); ctx.roundRect(0.0, 0.66, 0.1, 0.14, 0.02); ctx.fill();
    ctx.fillStyle = '#c8241d'; ctx.beginPath(); ctx.roundRect(0.0, 0.68, 0.08, 0.1, 0.02); ctx.fill();
    mirror(ctx, 2.38, 0.95, paint);
  } else if (id === 'tuner') {
    seam(ctx, [[1.55, 0.9], [1.57, 0.5], [1.62, lo]]);
    seam(ctx, [[2.5, 0.88], [2.52, 0.5], [2.46, lo]]);
    if (detail) handle(ctx, 1.68, 0.8);
    // a contrast lower band with the model number, a fuel filler and a red tow hook at the back
    ctx.fillStyle = trim; ctx.fillRect(0.05, lo - 0.02, d.L - 0.12, 0.14);
    ctx.fillStyle = c.stripe ?? '#e8641c'; ctx.fillRect(0.05, lo + 0.12, d.L - 0.12, 0.03);
    if (detail) { ctx.save(); ctx.translate(2.02, lo + 0.03); ctx.scale(0.011, -0.011); ctx.fillStyle = '#f1efe9'; ctx.font = '900 11px sans-serif'; ctx.fillText('1600', 0, 0); ctx.restore(); }
    ctx.fillStyle = '#1b1d21'; ctx.beginPath(); ctx.arc(0.55, 0.78, 0.045, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#d23a2a'; ctx.fillRect(-0.06, 0.26, 0.08, 0.05);
    ctx.fillStyle = '#a5201b'; ctx.beginPath(); ctx.roundRect(0.0, 0.6, 0.1, 0.16, 0.02); ctx.fill();
    mirror(ctx, 2.42, 0.92, paint);
  } else if (id === 'super') {
    seam(ctx, [[2.0, 0.92], [2.02, 0.4], [2.1, lo]]);
    seam(ctx, [[3.2, 0.82], [3.26, 0.45], [3.18, lo]]);
    // the side intake: a deep scoop behind the door that feeds the rear engine
    ctx.fillStyle = '#07070b';
    ctx.beginPath(); ctx.moveTo(1.95, 0.78); ctx.quadraticCurveTo(1.45, 0.74, 1.3, 0.42); ctx.lineTo(1.75, 0.4); ctx.quadraticCurveTo(1.85, 0.62, 1.98, 0.66); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = lit(paint, 0.4); ctx.lineWidth = 0.015; ctx.stroke();
    // carbon sill and a lit violet accent line along it
    ctx.fillStyle = '#121218'; ctx.fillRect(d.rx + d.r + 0.05, lo - 0.03, d.fx - d.rx - 2 * d.r - 0.1, 0.08);
    ctx.fillStyle = c.stripe ?? '#b9a6ff'; ctx.fillRect(d.rx + d.r + 0.05, lo + 0.05, d.fx - d.rx - 2 * d.r - 0.1, 0.014);
    // rear light bar wraps the tail
    ctx.fillStyle = '#ff3b5c'; ctx.fillRect(0.0, 0.66, 0.08, 0.03);
    mirror(ctx, 3.05, 0.86, paint);
  } else if (id === 'tourer') {
    seam(ctx, [[1.95, 0.97], [1.97, 0.55], [2.02, lo]]);
    seam(ctx, [[2.96, 0.95], [3.0, 0.55], [2.94, lo]]);
    if (detail) handle(ctx, 2.08, 0.86, true);
    // chrome beltline and divide, fender vents behind the front wheel, slim lamps at each end
    ctx.fillStyle = '#e6eaee'; ctx.fillRect(0.3, 0.495, d.L - 0.55, 0.022);
    ctx.fillStyle = 'rgba(240,244,248,0.9)';
    ctx.beginPath(); ctx.moveTo(0.35, d.belt - 0.01); ctx.lineTo(d.L - 0.45, d.belt - 0.05); ctx.lineTo(d.L - 0.45, d.belt - 0.065); ctx.lineTo(0.35, d.belt - 0.025); ctx.closePath(); ctx.fill();
    for (let k = 0; k < 3; k++) {
      ctx.fillStyle = '#0b0d10'; ctx.beginPath(); ctx.roundRect(3.22 + k * 0.07, 0.6, 0.045, 0.2, 0.02); ctx.fill();
      ctx.fillStyle = '#e6eaee'; ctx.fillRect(3.22 + k * 0.07, 0.6, 0.012, 0.2);
    }
    ctx.fillStyle = '#e59a2c'; ctx.beginPath(); ctx.roundRect(4.45, 0.56, 0.16, 0.045, 0.02); ctx.fill();
    ctx.fillStyle = '#b3241d'; ctx.beginPath(); ctx.roundRect(0.0, 0.58, 0.14, 0.07, 0.03); ctx.fill();
    mirror(ctx, 2.88, 0.96, paint);
  } else if (id === 'rally') {
    seam(ctx, [[1.32, 1.04], [1.34, 0.55], [1.42, lo]]);
    seam(ctx, [[2.58, 1.03], [2.62, 0.55], [2.52, lo]]);
    if (detail) handle(ctx, 1.48, 0.92);
    // gravel guard along the sill, a tow strap at the back and a fender vent behind the front wheel
    ctx.fillStyle = '#16181b';
    ctx.beginPath(); ctx.moveTo(d.rx + d.r + 0.1, d.sill - 0.01); ctx.lineTo(d.fx - d.r - 0.12, d.sill - 0.01); ctx.lineTo(d.fx - d.r - 0.15, d.sill + 0.1); ctx.lineTo(d.rx + d.r + 0.12, d.sill + 0.1); ctx.closePath(); ctx.fill();
    for (let k = 0; k < 3; k++) { ctx.fillStyle = '#0d0f11'; ctx.beginPath(); ctx.roundRect(2.7 + k * 0.07, 0.64, 0.04, 0.16, 0.02); ctx.fill(); }
    ctx.fillStyle = '#e8c21d'; ctx.fillRect(-0.04, 0.42, 0.06, 0.1);
    ctx.fillStyle = '#b8241c'; ctx.beginPath(); ctx.roundRect(0.0, 0.7, 0.1, 0.16, 0.02); ctx.fill();
    ctx.fillStyle = '#e7932b'; ctx.fillRect(0.0, 0.7, 0.1, 0.035);
    mirror(ctx, 2.48, 1.04, paint);
  } else if (id === 'gt') {
    seam(ctx, [[1.92, 0.95], [1.95, 0.5], [2.02, lo]]);
    seam(ctx, [[2.95, 0.92], [2.99, 0.5], [2.92, lo]]);
    // carbon side skirt, a side-exit exhaust ahead of the rear wheel, a deep vent behind the front wheel
    ctx.fillStyle = '#111316'; ctx.fillRect(d.rx + d.r + 0.08, d.sill - 0.02, d.fx - d.rx - 2 * d.r - 0.16, 0.1);
    ctx.fillStyle = '#2b2e33'; ctx.beginPath(); ctx.roundRect(d.rx + d.r + 0.12, d.sill + 0.02, 0.18, 0.07, 0.03); ctx.fill();
    ctx.fillStyle = '#05060a'; ctx.beginPath(); ctx.ellipse(d.rx + d.r + 0.2, d.sill + 0.055, 0.06, 0.025, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#07080b';
    ctx.beginPath(); ctx.moveTo(3.3, 0.78); ctx.lineTo(3.62, 0.76); ctx.lineTo(3.5, 0.5); ctx.lineTo(3.24, 0.52); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = lit(paint, 0.35); ctx.lineWidth = 0.012; ctx.stroke();
    // tail lamp strip, tow hooks, a door roundel with the race number
    ctx.fillStyle = '#d3141f'; ctx.fillRect(0.0, 0.7, 0.06, 0.09);
    ctx.fillStyle = '#f0c419'; ctx.fillRect(-0.05, 0.25, 0.07, 0.04); ctx.fillRect(4.74, 0.25, 0.07, 0.04);
    mirror(ctx, 2.86, 0.94, paint);
  } else if (id === 'proto') {
    // carbon floor and a deep sidepod scoop that feeds the radiators; the light blade runs along the flank
    ctx.fillStyle = '#0a0b0e'; ctx.fillRect(d.rx + d.r + 0.04, d.sill - 0.02, d.fx - d.rx - 2 * d.r - 0.08, 0.12);
    ctx.fillStyle = '#05060a';
    ctx.beginPath(); ctx.moveTo(3.4, 0.7); ctx.quadraticCurveTo(2.6, 0.7, 2.1, 0.34); ctx.lineTo(3.2, 0.3); ctx.quadraticCurveTo(3.32, 0.5, 3.48, 0.56); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = lit(paint, 0.4); ctx.lineWidth = 0.014; ctx.stroke();
    ctx.fillStyle = c.stripe ?? trim; ctx.fillRect(3.48, 0.6, 1.1, 0.016);
    ctx.fillRect(0.0, 0.78, 0.6, 0.014);
    // canopy door seam and a number panel on the engine cover
    seam(ctx, [[3.36, 0.86], [3.2, 0.5], [3.1, lo]]);
    ctx.fillStyle = 'rgba(255,255,255,0.88)'; ctx.beginPath(); ctx.roundRect(0.85, 0.55, 0.42, 0.28, 0.05); ctx.fill();
    ctx.save(); ctx.translate(0.9, 0.6); ctx.scale(0.022, -0.022); ctx.fillStyle = '#0b0d12'; ctx.font = 'italic 900 11px sans-serif'; ctx.fillText('01', 0, 0); ctx.restore();
  } else if (id === 'vireo') {
    seam(ctx, [[1.66, 0.84], [1.7, 0.5], [1.78, lo]]);
    seam(ctx, [[3.04, 0.8], [3.06, 0.45], [3.0, lo]]);
    if (detail) { ctx.fillStyle = '#121316'; ctx.beginPath(); ctx.roundRect(1.98, 0.7, 0.16, 0.03, 0.015); ctx.fill(); }
    // the deep side scoop behind the door feeding the V10, split by a blade in the trim colour
    const sc = ctx.createLinearGradient(1.7, 0, 1.25, 0);
    sc.addColorStop(0, '#020203'); sc.addColorStop(1, '#16171b');
    ctx.fillStyle = sc;
    ctx.beginPath(); ctx.moveTo(1.64, 0.8); ctx.lineTo(1.24, 0.74); ctx.lineTo(1.3, 0.42); ctx.lineTo(1.72, 0.34); ctx.quadraticCurveTo(1.56, 0.58, 1.64, 0.8); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = lit(paint, 0.45); ctx.lineWidth = 0.016; ctx.stroke();
    ctx.fillStyle = trim;
    ctx.beginPath(); ctx.moveTo(1.7, 0.42); ctx.quadraticCurveTo(1.5, 0.5, 1.27, 0.66); ctx.lineTo(1.28, 0.6); ctx.quadraticCurveTo(1.5, 0.45, 1.69, 0.37); ctx.closePath(); ctx.fill();
    // carbon sill with a trim-colour line, and a C-shaped tail lamp wrapping the rear corner
    ctx.fillStyle = '#111215'; ctx.fillRect(d.rx + d.r + 0.05, lo - 0.04, d.fx - d.rx - 2 * d.r - 0.1, 0.08);
    ctx.fillStyle = c.stripe ?? trim; ctx.fillRect(d.rx + d.r + 0.05, lo + 0.04, d.fx - d.rx - 2 * d.r - 0.1, 0.014);
    ctx.fillStyle = '#16090a'; ctx.beginPath(); ctx.roundRect(0.0, 0.58, 0.16, 0.2, 0.04); ctx.fill();
    ctx.strokeStyle = '#ff2b22'; ctx.lineWidth = 0.03;
    ctx.beginPath(); ctx.arc(0.1, 0.68, 0.065, Math.PI * 0.55, Math.PI * 1.45); ctx.stroke();
    if (detail) { ctx.save(); ctx.translate(3.58, 0.56); ctx.scale(0.009, -0.009); ctx.fillStyle = trim; ctx.font = 'italic 900 11px sans-serif'; ctx.fillText('9R', 0, 0); ctx.restore(); }
    // mirror on a slim stalk
    ctx.strokeStyle = '#111215'; ctx.lineWidth = 0.02; ctx.beginPath(); ctx.moveTo(2.94, 0.82); ctx.lineTo(2.86, 0.9); ctx.stroke();
    ctx.fillStyle = paint; ctx.beginPath(); ctx.roundRect(2.72, 0.88, 0.18, 0.09, 0.04); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 0.01; ctx.stroke();
  } else if (id === 'mako') {
    seam(ctx, [[1.88, 0.94], [1.9, 0.5], [1.98, lo]]);
    seam(ctx, [[2.7, 0.92], [2.74, 0.5], [2.66, lo]]);
    if (detail) handle(ctx, 2.02, 0.82);
    // wide rear haunch: a lit swell above the rear wheel and a shadowed waist ahead of it
    ctx.save(); path(ctx, c.g.out); ctx.clip();
    const hh = ctx.createRadialGradient(d.rx, d.belt - 0.12, 0.05, d.rx, d.belt - 0.2, 0.85);
    hh.addColorStop(0, 'rgba(255,255,255,0.22)'); hh.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = hh; ctx.beginPath(); ctx.ellipse(d.rx + 0.05, d.belt - 0.2, 0.8, 0.22, -0.05, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    // shark gills behind the front wheel, edged in the trim colour
    for (const gx of [2.84, 2.97, 3.1]) {
      ctx.fillStyle = '#050706';
      ctx.beginPath(); ctx.moveTo(gx, 0.46); ctx.lineTo(gx + 0.045, 0.46); ctx.lineTo(gx + 0.12, 0.8); ctx.lineTo(gx + 0.075, 0.8); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = c.stripe ?? trim; ctx.lineWidth = 0.012;
      ctx.beginPath(); ctx.moveTo(gx + 0.045, 0.46); ctx.lineTo(gx + 0.12, 0.8); ctx.stroke();
    }
    // carbon skirt with an accent line, a thin wrapped tail lamp, the near pair of the quad exits
    ctx.fillStyle = '#101211'; ctx.fillRect(d.rx + d.r + 0.08, d.sill - 0.03, d.fx - d.rx - 2 * d.r - 0.16, 0.1);
    ctx.fillStyle = c.stripe ?? trim; ctx.fillRect(d.rx + d.r + 0.08, d.sill + 0.06, d.fx - d.rx - 2 * d.r - 0.16, 0.012);
    ctx.fillStyle = '#2a0707'; ctx.fillRect(0.0, 0.74, 0.2, 0.07);
    ctx.fillStyle = '#ff2a1e'; ctx.fillRect(0.0, 0.765, 0.2, 0.022);
    for (const u of [0.2, 0.08]) {
      const ex = -0.07 + c.g.D.x * u, ey = 0.27 + c.g.D.y * u;
      ctx.fillStyle = '#2e3135'; ctx.beginPath(); ctx.roundRect(ex, ey - 0.055, 0.16, 0.11, 0.04); ctx.fill();
      ctx.fillStyle = '#c9ced3'; ctx.beginPath(); ctx.ellipse(ex, ey, 0.032, 0.058, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#060607'; ctx.beginPath(); ctx.ellipse(ex, ey, 0.021, 0.042, 0, 0, Math.PI * 2); ctx.fill();
    }
    mirror(ctx, 2.6, 0.93, paint);
  } else if (id === 'sovereign') {
    seam(ctx, [[2.22, 0.86], [2.24, 0.45], [2.3, lo]]);
    seam(ctx, [[3.4, 0.8], [3.44, 0.45], [3.36, lo]]);
    if (detail) { ctx.fillStyle = 'rgba(30,26,20,0.8)'; ctx.beginPath(); ctx.roundRect(2.42, 0.7, 0.18, 0.026, 0.013); ctx.fill(); }
    // the long scallop that runs from the front wheel back into the side intake
    ctx.save(); path(ctx, c.g.out); ctx.clip();
    const sg = ctx.createLinearGradient(3.6, 0, 1.5, 0);
    sg.addColorStop(0, 'rgba(0,0,0,0)'); sg.addColorStop(1, 'rgba(0,0,0,0.26)');
    ctx.fillStyle = sg;
    ctx.beginPath(); ctx.moveTo(3.6, 0.56); ctx.quadraticCurveTo(2.6, 0.66, 1.5, 0.66); ctx.lineTo(1.5, 0.3); ctx.quadraticCurveTo(2.6, 0.34, 3.6, 0.42); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = `rgba(255,255,255,${0.3 + (c.lt ?? 0) * 0.2})`; ctx.lineWidth = 0.014;
    ctx.beginPath(); ctx.moveTo(3.6, 0.57); ctx.quadraticCurveTo(2.6, 0.675, 1.5, 0.675); ctx.stroke();
    ctx.restore();
    ctx.fillStyle = '#050505';
    ctx.beginPath(); ctx.moveTo(2.06, 0.64); ctx.quadraticCurveTo(1.62, 0.67, 1.47, 0.52); ctx.lineTo(1.5, 0.35); ctx.lineTo(2.0, 0.37); ctx.quadraticCurveTo(1.86, 0.5, 2.06, 0.64); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = trim; ctx.lineWidth = 0.012;
    for (const yy of [0.44, 0.52]) { ctx.beginPath(); ctx.moveTo(1.5, yy); ctx.lineTo(1.9, yy + 0.01); ctx.stroke(); }
    // the channel under the flying buttress, lit along its upper edge
    ctx.fillStyle = '#07080a';
    ctx.beginPath(); ctx.moveTo(0.7, 0.8); ctx.quadraticCurveTo(1.3, 0.86, 1.78, 0.94); ctx.lineTo(1.74, 0.87); ctx.quadraticCurveTo(1.3, 0.81, 0.9, 0.78); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = lit(paint, 0.3); ctx.lineWidth = 0.012;
    ctx.beginPath(); ctx.moveTo(0.7, 0.805); ctx.quadraticCurveTo(1.3, 0.865, 1.78, 0.945); ctx.stroke();
    // a fine gold line along the sill, and the rear light blade wrapping the tail
    ctx.fillStyle = c.stripe ?? trim; ctx.fillRect(d.rx + d.r + 0.1, lo + 0.02, d.fx - d.rx - 2 * d.r - 0.2, 0.012);
    ctx.fillStyle = 'rgba(255,40,40,0.25)'; ctx.fillRect(0.0, 0.69, 0.55, 0.06);
    ctx.fillStyle = '#ff3a30'; ctx.beginPath(); ctx.moveTo(0.0, 0.705); ctx.lineTo(0.55, 0.718); ctx.lineTo(0.55, 0.726); ctx.lineTo(0.0, 0.735); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffd6cc'; ctx.fillRect(0.0, 0.716, 0.3, 0.008);
    if (detail) {
      // a small enamelled crest on the front fender
      ctx.fillStyle = trim;
      ctx.beginPath(); ctx.moveTo(3.68, 0.66); ctx.lineTo(3.78, 0.66); ctx.lineTo(3.78, 0.6); ctx.quadraticCurveTo(3.73, 0.55, 3.73, 0.55); ctx.quadraticCurveTo(3.68, 0.58, 3.68, 0.6); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#1d2a4a'; ctx.beginPath(); ctx.arc(3.73, 0.615, 0.022, 0, Math.PI * 2); ctx.fill();
    }
    mirror(ctx, 3.28, 0.8, paint);
  } else if (id === 'ardent') {
    const accent = c.stripe ?? '#f2efe8';
    // the exposed carbon tub: the whole lower flank between the wheels, sweeping up into the nose
    carbon(ctx, [pt(d.rx + d.r + 0.05, d.sill), pt(d.fx - d.r - 0.06, d.sill), pt(d.fx - d.r + 0.02, 0.34), pt(2.62, 0.47), pt(1.5, 0.5), pt(d.rx + d.r + 0.04, 0.44)], 0.1 + (c.lt ?? 0) * 0.1);
    ctx.fillStyle = accent; ctx.fillRect(d.rx + d.r + 0.12, d.sill + 0.03, 1.35, 0.016);
    // the radiator intake ahead of the rear wheel, with a mesh and a lit lip
    const sc = ctx.createLinearGradient(1.78, 0, 1.22, 0);
    sc.addColorStop(0, '#020203'); sc.addColorStop(1, '#17191d');
    ctx.fillStyle = sc;
    ctx.beginPath(); ctx.moveTo(1.8, 0.72); ctx.quadraticCurveTo(1.45, 0.72, 1.22, 0.62); ctx.lineTo(1.24, 0.36); ctx.quadraticCurveTo(1.52, 0.44, 1.66, 0.38); ctx.quadraticCurveTo(1.6, 0.56, 1.8, 0.72); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = lit(paint, 0.45); ctx.lineWidth = 0.016; ctx.stroke();
    ctx.strokeStyle = 'rgba(120,126,134,0.45)'; ctx.lineWidth = 0.008;
    for (let k = 0; k < 5; k++) { ctx.beginPath(); ctx.moveTo(1.27, 0.42 + k * 0.05); ctx.lineTo(1.55 + k * 0.03, 0.46 + k * 0.05); ctx.stroke(); }
    // engine cover seam, aluminium filler, tow strap, a round tail lamp with a chrome ring
    seam(ctx, [[1.52, 0.88], [1.5, 0.74]]);
    seam(ctx, [[0.5, 0.82], [0.52, 0.6], [0.6, 0.5]]);
    if (detail) { ctx.fillStyle = '#c9ced3'; ctx.beginPath(); ctx.arc(1.12, 0.74, 0.04, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#5a6067'; ctx.beginPath(); ctx.arc(1.12, 0.74, 0.022, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = '#d8dde2'; ctx.beginPath(); ctx.arc(0.07, 0.62, 0.062, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3a0806'; ctx.beginPath(); ctx.arc(0.07, 0.62, 0.05, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ff2f22'; ctx.beginPath(); ctx.arc(0.07, 0.62, 0.034, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffd7cf'; ctx.beginPath(); ctx.arc(0.06, 0.63, 0.011, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e8edf0'; ctx.fillRect(-0.05, 0.3, 0.07, 0.035);
    ctx.fillStyle = accent; ctx.fillRect(3.96, 0.27, 0.12, 0.035);
    // a small mirror on a carbon stalk off the cockpit edge
    ctx.strokeStyle = '#16181c'; ctx.lineWidth = 0.022; ctx.beginPath(); ctx.moveTo(2.5, 0.79); ctx.lineTo(2.6, 0.9); ctx.stroke();
    ctx.fillStyle = paint; ctx.beginPath(); ctx.roundRect(2.52, 0.88, 0.17, 0.085, 0.035); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 0.01; ctx.stroke();
  } else if (id === 'meridian') {
    seam(ctx, [[3.52, 0.78], [3.56, 0.45], [3.48, lo]]);
    seam(ctx, [[2.06, 0.85], [2.08, 0.45], [2.16, lo]]);
    if (detail) { ctx.fillStyle = 'rgba(14,20,30,0.85)'; ctx.beginPath(); ctx.roundRect(2.26, 0.7, 0.2, 0.026, 0.013); ctx.fill(); }
    // the long intake ahead of the rear wheel
    ctx.fillStyle = '#04060a';
    ctx.beginPath(); ctx.moveTo(1.98, 0.66); ctx.quadraticCurveTo(1.7, 0.66, 1.58, 0.56); ctx.lineTo(1.56, 0.32); ctx.quadraticCurveTo(1.78, 0.36, 1.94, 0.32); ctx.quadraticCurveTo(1.86, 0.48, 1.98, 0.66); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = lit(paint, 0.4); ctx.lineWidth = 0.014; ctx.stroke();
    // a satin blade in the trim colour sweeps from behind the front wheel back into the intake
    ctx.fillStyle = mix(trim, '#8a96a4', 0.25);
    ctx.beginPath(); ctx.moveTo(3.72, 0.52); ctx.quadraticCurveTo(2.8, 0.47, 1.98, 0.6); ctx.lineTo(1.98, 0.56); ctx.quadraticCurveTo(2.8, 0.42, 3.74, 0.46); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.fillRect(2.4, 0.505, 1.2, 0.006);
    // carbon sill with an accent line
    carbon(ctx, [pt(d.rx + d.r + 0.06, d.sill - 0.01), pt(d.fx - d.r - 0.06, d.sill - 0.01), pt(d.fx - d.r - 0.08, d.sill + 0.09), pt(d.rx + d.r + 0.08, d.sill + 0.09)]);
    ctx.fillStyle = c.stripe ?? trim; ctx.fillRect(d.rx + d.r + 0.08, d.sill + 0.09, d.fx - d.rx - 2 * d.r - 0.16, 0.012);
    // the rear light bar runs the length of the tail's flank
    ctx.fillStyle = '#12070a'; ctx.beginPath(); ctx.moveTo(0.0, 0.63); ctx.lineTo(0.74, 0.66); ctx.lineTo(0.74, 0.69); ctx.lineTo(0.0, 0.69); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ff2b3a'; ctx.beginPath(); ctx.moveTo(0.0, 0.648); ctx.lineTo(0.72, 0.668); ctx.lineTo(0.72, 0.68); ctx.lineTo(0.0, 0.672); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffd9de'; ctx.fillRect(0.0, 0.657, 0.42, 0.007);
    if (detail) { ctx.save(); ctx.translate(0.95, 0.5); ctx.scale(0.01, -0.01); ctx.fillStyle = trim; ctx.font = 'italic 900 11px sans-serif'; ctx.fillText('LT', 0, 0); ctx.restore(); }
    // mirror on a slim stalk
    ctx.strokeStyle = '#10141a'; ctx.lineWidth = 0.02; ctx.beginPath(); ctx.moveTo(3.5, 0.8); ctx.lineTo(3.42, 0.88); ctx.stroke();
    ctx.fillStyle = paint; ctx.beginPath(); ctx.roundRect(3.28, 0.86, 0.19, 0.085, 0.04); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 0.01; ctx.stroke();
  } else if (id === 'tempest') {
    const glowC = c.stripe ?? trim;
    seam(ctx, [[3.42, 0.82], [3.46, 0.45], [3.4, lo]]);
    seam(ctx, [[1.86, 0.9], [1.88, 0.45], [1.95, lo]]);
    // the floating blade: an open channel under a body-colour blade from the roof down over the rear arch
    ctx.fillStyle = '#030405';
    ctx.beginPath(); ctx.moveTo(1.8, 0.93); ctx.quadraticCurveTo(1.2, 0.86, 0.72, 0.72); ctx.lineTo(0.78, 0.64); ctx.quadraticCurveTo(1.25, 0.76, 1.8, 0.84); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = lit(paint, 0.55); ctx.lineWidth = 0.012;
    ctx.beginPath(); ctx.moveTo(1.8, 0.935); ctx.quadraticCurveTo(1.2, 0.865, 0.72, 0.725); ctx.stroke();
    ctx.strokeStyle = glowC; ctx.lineWidth = 0.008;
    ctx.beginPath(); ctx.moveTo(1.78, 0.845); ctx.quadraticCurveTo(1.25, 0.77, 0.8, 0.65); ctx.stroke();
    // carbon aero blade along the sill and a lit electric line above it
    carbon(ctx, [pt(d.rx + d.r + 0.05, d.sill - 0.01), pt(d.fx - d.r - 0.05, d.sill - 0.01), pt(d.fx - d.r - 0.1, d.sill + 0.1), pt(d.rx + d.r + 0.1, d.sill + 0.08)]);
    ctx.fillStyle = mix(glowC, '#000000', 0, 0.22); ctx.fillRect(d.rx + d.r + 0.1, d.sill + 0.085, d.fx - d.rx - 2 * d.r - 0.2, 0.05);
    ctx.fillStyle = glowC; ctx.fillRect(d.rx + d.r + 0.1, d.sill + 0.1, d.fx - d.rx - 2 * d.r - 0.2, 0.014);
    // a hairline along the shoulder that ends in the light blade at the nose
    ctx.fillStyle = mix(glowC, '#ffffff', 0.3, 0.55);
    ctx.beginPath(); ctx.moveTo(4.85, 0.5); ctx.quadraticCurveTo(4.2, 0.66, 3.5, 0.74); ctx.lineTo(3.5, 0.735); ctx.quadraticCurveTo(4.2, 0.65, 4.85, 0.49); ctx.closePath(); ctx.fill();
    // tail: a slim red lamp under a cyan running line, wrapping the corner
    ctx.fillStyle = '#0a0607'; ctx.fillRect(0.0, 0.71, 0.34, 0.06);
    ctx.fillStyle = '#ff2433'; ctx.fillRect(0.0, 0.725, 0.32, 0.018);
    ctx.fillStyle = glowC; ctx.fillRect(0.0, 0.752, 0.3, 0.008);
    if (detail) {
      // charge port flap with a lit ring, and the model badge on the front fender
      ctx.fillStyle = lit(paint, 0.12); ctx.beginPath(); ctx.roundRect(0.42, 0.66, 0.15, 0.12, 0.03); ctx.fill();
      ctx.strokeStyle = glowC; ctx.lineWidth = 0.008; ctx.beginPath(); ctx.arc(0.495, 0.72, 0.035, 0, Math.PI * 2); ctx.stroke();
      ctx.save(); ctx.translate(3.62, 0.56); ctx.scale(0.009, -0.009); ctx.fillStyle = glowC; ctx.font = 'italic 900 11px sans-serif'; ctx.fillText('E4', 0, 0); ctx.restore();
    }
    // a camera pod instead of a mirror
    ctx.fillStyle = '#0b0d10'; ctx.beginPath(); ctx.moveTo(3.38, 0.83); ctx.lineTo(3.24, 0.9); ctx.lineTo(3.12, 0.9); ctx.lineTo(3.2, 0.85); ctx.closePath(); ctx.fill();
    ctx.fillStyle = glowC; ctx.fillRect(3.13, 0.893, 0.04, 0.006);
  } else if (id === 'wisp') {
    // 1.16 Wisp S: a short door under the canopy, a scoop feeding the engine, twin green lines, a faired lamp, open arches
    const acc = c.stripe ?? trim;
    seam(ctx, [[1.24, 0.8], [1.27, lo]]);
    seam(ctx, [[2.36, 0.81], [2.33, lo]]);
    if (detail) handle(ctx, 1.4, 0.72);
    ctx.fillStyle = acc;
    ctx.beginPath(); ctx.moveTo(0.06, 0.665); ctx.lineTo(3.38, 0.6); ctx.lineTo(3.38, 0.578); ctx.lineTo(0.06, 0.643); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(0.06, 0.625); ctx.lineTo(3.4, 0.562); ctx.lineTo(3.4, 0.552); ctx.lineTo(0.06, 0.615); ctx.closePath(); ctx.fill();
    // engine scoop ahead of the rear wheel: dark mouth, a lit lip
    fillPts(ctx, [pt(1.0, 0.36), pt(1.2, 0.38), pt(1.17, 0.6), pt(1.06, 0.58)], '#0a0b0d');
    ctx.strokeStyle = lit(paint, 0.4); ctx.lineWidth = 0.016;
    ctx.beginPath(); ctx.moveTo(1.2, 0.38); ctx.lineTo(1.17, 0.6); ctx.stroke();
    // a green sill and a cream-on-green number disc
    ctx.fillStyle = lit(acc, -0.15); ctx.fillRect(d.rx + d.r + 0.16, d.sill + 0.01, d.fx - d.rx - 2 * d.r - 0.32, 0.055);
    // the round lamp under its clear teardrop cover on the nose
    const cov = ctx.createLinearGradient(3.15, 0.68, 3.45, 0.52);
    cov.addColorStop(0, 'rgba(220,240,250,0.75)'); cov.addColorStop(1, 'rgba(60,80,95,0.8)');
    ctx.fillStyle = cov; ctx.beginPath(); ctx.ellipse(3.36, 0.58, 0.15, 0.055, -0.25, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(10,12,14,0.7)'; ctx.lineWidth = 0.01; ctx.stroke();
    ctx.fillStyle = '#f4f8fa'; ctx.beginPath(); ctx.arc(3.42, 0.565, 0.032, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = acc; ctx.lineWidth = 0.008; ctx.beginPath(); ctx.arc(3.42, 0.565, 0.046, 0, Math.PI * 2); ctx.stroke();
    // little round tail lamp and a reversing lamp below it
    ctx.fillStyle = '#b0161c'; ctx.beginPath(); ctx.ellipse(0.07, 0.62, 0.04, 0.045, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,190,180,0.8)'; ctx.beginPath(); ctx.ellipse(0.08, 0.635, 0.015, 0.012, 0, 0, Math.PI * 2); ctx.fill();
    // thin rolled lips on the open arches
    for (const [wx, gap] of [[d.fx, d.archGap], [d.rx, d.archGap + d.flare * 0.5]] as const) {
      ctx.strokeStyle = lit(paint, 0.35); ctx.lineWidth = 0.02;
      ctx.beginPath(); ctx.arc(wx, d.r + 0.01, d.r + gap + 0.012, 0.15, Math.PI - 0.15); ctx.stroke();
    }
    mirror(ctx, 2.26, 0.84, paint);
    if (detail) {
      // a chrome fuel cap on the deck flank and the model script on the nose
      ctx.fillStyle = '#cfd5da'; ctx.beginPath(); ctx.arc(0.62, 0.71, 0.04, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#7d858c'; ctx.beginPath(); ctx.arc(0.62, 0.71, 0.022, 0, Math.PI * 2); ctx.fill();
      ctx.save(); ctx.translate(1.95, 0.36); ctx.scale(0.009, -0.009); ctx.fillStyle = acc; ctx.font = 'italic 900 11px sans-serif'; ctx.fillText('WISP', 0, 0); ctx.restore();
    }
  } else if (id === 'monsoon') {
    // 1.16 Monsoon GT-T: bolt-on box flares, a vented front fender, an amber pinstripe, one fat exhaust
    const acc = c.stripe ?? trim;
    for (const wx of [d.rx, d.fx]) {
      const ar = d.r + d.archGap, cy = d.r + 0.01, top = cy + ar + 0.075, e = ar + 0.11;
      const outer = [pt(wx - e, d.sill - 0.01), pt(wx - e + 0.025, cy + ar * 0.55), pt(wx - ar * 0.6, top), pt(wx + ar * 0.6, top), pt(wx + e - 0.025, cy + ar * 0.55), pt(wx + e, d.sill - 0.01)];
      const a0 = Math.asin(Math.max(-1, Math.min(1, (d.sill - 0.01 - cy) / ar)));
      const inner: P[] = [];
      for (let k = 0; k <= 16; k++) { const a = a0 + ((Math.PI - 2 * a0) * k) / 16; inner.push(pt(wx + ar * Math.cos(a), cy + ar * Math.sin(a))); }
      const fl = ctx.createLinearGradient(0, top, 0, d.sill);
      fl.addColorStop(0, lit(paint, 0.2)); fl.addColorStop(0.35, lit(paint, 0.02)); fl.addColorStop(1, lit(paint, -0.35));
      path(ctx, [...outer, ...inner]); ctx.fillStyle = fl; ctx.fill();
      ctx.strokeStyle = 'rgba(4,6,10,0.7)'; ctx.lineWidth = 0.012; ctx.stroke();
      ctx.strokeStyle = lit(paint, 0.55); ctx.lineWidth = 0.012;
      ctx.beginPath(); ctx.moveTo(outer[2].x, outer[2].y - 0.008); ctx.lineTo(outer[3].x, outer[3].y - 0.008); ctx.stroke();
      if (detail) { ctx.fillStyle = '#c3c9ce'; for (const q of [outer[1], outer[2], outer[3], outer[4]]) { ctx.beginPath(); ctx.arc(q.x + (q.x < wx ? 0.03 : -0.03), q.y - 0.03, 0.013, 0, Math.PI * 2); ctx.fill(); } }
    }
    seam(ctx, [[1.2, 0.97], [1.22, 0.5], [1.26, lo]]);
    seam(ctx, [[2.84, 0.96], [2.86, 0.55], [2.82, lo]]);
    if (detail) handle(ctx, 2.55, 0.88);
    // amber pinstripe along the shoulder
    ctx.fillStyle = acc;
    ctx.beginPath(); ctx.moveTo(0.08, 0.86); ctx.lineTo(4.5, 0.8); ctx.lineTo(4.5, 0.786); ctx.lineTo(0.08, 0.846); ctx.closePath(); ctx.fill();
    // fender vent behind the front wheel
    fillPts(ctx, [pt(2.95, 0.5), pt(3.2, 0.5), pt(3.22, 0.72), pt(2.98, 0.7)], '#08090b');
    ctx.fillStyle = lit(paint, 0.15); for (let k = 0; k < 3; k++) ctx.fillRect(2.96, 0.545 + k * 0.055, 0.25, 0.018);
    // black skirt with an amber lip
    fillPts(ctx, [pt(d.rx + 0.5, d.sill - 0.02), pt(d.fx - 0.5, d.sill - 0.02), pt(d.fx - 0.52, d.sill + 0.06), pt(d.rx + 0.52, d.sill + 0.06)], '#111317');
    ctx.fillStyle = acc; ctx.fillRect(d.rx + 0.52, d.sill + 0.055, d.fx - d.rx - 1.04, 0.012);
    // wraparound tail lamp, amber side marker, mirror
    fillPts(ctx, [pt(0, 0.66), pt(0.15, 0.665), pt(0.15, 0.79), pt(0.01, 0.79)], '#0b0607');
    ctx.fillStyle = '#d51a22'; ctx.fillRect(0.0, 0.69, 0.13, 0.04); ctx.fillStyle = acc; ctx.fillRect(0.0, 0.745, 0.12, 0.022);
    ctx.fillStyle = '#e59a2c'; ctx.beginPath(); ctx.roundRect(4.42, 0.6, 0.15, 0.045, 0.02); ctx.fill();
    mirror(ctx, 2.72, 0.99, paint);
    // the fat single exit under the tail
    if (!c.kit?.exhaust) {
    const ex = ctx.createLinearGradient(0, 0.3, 0, 0.14);
    ex.addColorStop(0, '#f2f4f6'); ex.addColorStop(0.5, '#7d858c'); ex.addColorStop(1, '#c9ced3');
    ctx.fillStyle = ex; ctx.beginPath(); ctx.roundRect(-0.07, 0.16, 0.3, 0.14, 0.05); ctx.fill();
    ctx.fillStyle = '#060708'; ctx.beginPath(); ctx.ellipse(-0.055, 0.23, 0.028, 0.055, 0, 0, Math.PI * 2); ctx.fill();
    }
    if (detail) { ctx.save(); ctx.translate(d.rx + 0.62, d.sill + 0.1); ctx.scale(0.0085, -0.0085); ctx.fillStyle = acc; ctx.font = 'italic 900 11px sans-serif'; ctx.fillText('GT-T', 0, 0); ctx.restore(); }
  } else if (id === 'scamp') {
    // 1.17 Scamp R: a white/red rally livery (a red flash that kicks up over the rear wheel and a door number), a black
    // gravel guard along the high sill, a tow strap, a square tail lamp and a fat black side-exit mirror
    const red = c.stripe ?? trim;
    seam(ctx, [[1.12, 1.1], [1.13, 0.6], [1.18, lo]]);
    seam(ctx, [[2.26, 1.08], [2.3, 0.6], [2.2, lo]]);
    if (detail) handle(ctx, 1.26, 0.98);
    fillPts(ctx, [pt(0.06, 0.78), pt(0.86, 0.8), pt(1.1, 0.98), pt(3.34, 0.9), pt(3.34, 0.8), pt(1.16, 0.86), pt(0.92, 0.7), pt(0.06, 0.68)], red);
    fillPts(ctx, [pt(1.16, 0.86), pt(3.34, 0.8), pt(3.34, 0.77), pt(1.18, 0.83)], '#16181c');
    if (!c.liv) roundel(c, 1.7, 0.62, 0.15, NUMBERS.scamp);
    fillPts(ctx, [pt(d.rx + d.r + 0.12, d.sill - 0.01), pt(d.fx - d.r - 0.14, d.sill - 0.01), pt(d.fx - d.r - 0.16, d.sill + 0.11), pt(d.rx + d.r + 0.14, d.sill + 0.11)], '#15171a');
    ctx.fillStyle = '#e8c21d'; ctx.fillRect(-0.04, 0.46, 0.06, 0.1);
    ctx.fillStyle = '#b8241c'; ctx.beginPath(); ctx.roundRect(0.0, 0.8, 0.1, 0.16, 0.02); ctx.fill();
    ctx.fillStyle = '#e7932b'; ctx.fillRect(0.0, 0.8, 0.1, 0.035);
    mirror(ctx, 2.24, 1.1, '#16181c');
  } else if (id === 'vandal') {
    // 1.17 Vandal SS: broad rear haunches (a lit crescent over the fat rear tyre), a gold hockey-stick stripe, a notch
    // of a side vent, twin side pipes ahead of the rear wheel, a gold script
    const gold = c.stripe ?? trim;
    const hx = d.rx, ar = d.r + d.archGap + d.flare * 0.5;
    const hg = ctx.createLinearGradient(0, d.sill + ar * 1.6, 0, d.sill);
    hg.addColorStop(0, lit(paint, 0.3)); hg.addColorStop(0.5, lit(paint, 0.08)); hg.addColorStop(1, lit(paint, -0.2));
    const haunch: P[] = [];
    for (let k = 0; k <= 14; k++) { const a = Math.PI * (0.06 + 0.88 * (k / 14)); haunch.push(pt(hx + Math.cos(a) * (ar + 0.2), d.r + Math.sin(a) * (ar + 0.15))); }
    for (let k = 14; k >= 0; k--) { const a = Math.PI * (0.06 + 0.88 * (k / 14)); haunch.push(pt(hx + Math.cos(a) * (ar + 0.02), d.r + Math.sin(a) * (ar + 0.02))); }
    fillPts(ctx, haunch, hg);
    seam(ctx, [[1.22, 1.02], [1.24, 0.55], [1.32, lo]]);
    seam(ctx, [[2.88, 0.97], [2.92, 0.55], [2.84, lo]]);
    if (detail) handle(ctx, 2.6, 0.88, true);
    // the hockey stick: along the shoulder, then down in front of the haunch
    fillPts(ctx, [pt(4.5, 0.8), pt(1.62, 0.86), pt(1.42, 0.62), pt(1.36, 0.62), pt(1.56, 0.9), pt(4.5, 0.84)], gold);
    fillPts(ctx, [pt(3.0, 0.56), pt(3.24, 0.56), pt(3.2, 0.72), pt(3.04, 0.7)], '#060709');
    for (const y of [0.24, 0.31]) { ctx.fillStyle = '#c9ced3'; ctx.beginPath(); ctx.roundRect(d.rx + d.r + 0.18, y, 0.36, 0.05, 0.025); ctx.fill(); ctx.fillStyle = '#08090b'; ctx.beginPath(); ctx.ellipse(d.rx + d.r + 0.2, y + 0.025, 0.012, 0.02, 0, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = '#a5201b'; ctx.beginPath(); ctx.roundRect(0.0, 0.74, 0.08, 0.12, 0.02); ctx.fill();
    ctx.fillStyle = '#e5932a'; ctx.beginPath(); ctx.roundRect(4.42, 0.56, 0.15, 0.045, 0.02); ctx.fill();
    if (detail) { ctx.save(); ctx.translate(3.3, 0.6); ctx.scale(0.009, -0.009); ctx.fillStyle = gold; ctx.font = 'italic 900 11px sans-serif'; ctx.fillText('SS', 0, 0); ctx.restore(); }
    mirror(ctx, 2.84, 1.0, paint);
  } else if (id === 'stiletto') {
    // 1.17 Stiletto LT: a needle-thin violet line from the nose to the tail, a long scalloped intake ahead of the rear
    // wheel, a carbon blade sill, the tail's light strip, a slim mirror
    const vio = c.stripe ?? trim;
    seam(ctx, [[3.48, 0.79], [3.52, 0.45], [3.44, lo]]);
    seam(ctx, [[2.38, 0.86], [2.4, 0.45], [2.46, lo]]);
    fillPts(ctx, [pt(5.2, 0.42), pt(2.6, 0.62), pt(0.06, 0.6), pt(0.06, 0.575), pt(2.6, 0.596), pt(5.2, 0.4)], vio);
    ctx.fillStyle = '#04060a';
    ctx.beginPath(); ctx.moveTo(2.32, 0.7); ctx.quadraticCurveTo(2.0, 0.7, 1.86, 0.56); ctx.lineTo(1.84, 0.3); ctx.quadraticCurveTo(2.06, 0.36, 2.26, 0.3); ctx.quadraticCurveTo(2.18, 0.5, 2.32, 0.7); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = lit(paint, 0.4); ctx.lineWidth = 0.014; ctx.stroke();
    carbon(ctx, [pt(d.rx + d.r + 0.06, d.sill - 0.01), pt(d.fx - d.r - 0.06, d.sill - 0.01), pt(d.fx - d.r - 0.08, d.sill + 0.08), pt(d.rx + d.r + 0.08, d.sill + 0.08)]);
    ctx.fillStyle = '#12070a'; ctx.fillRect(0.0, 0.55, 0.5, 0.05);
    ctx.fillStyle = '#ff2b3a'; ctx.fillRect(0.0, 0.565, 0.48, 0.016);
    if (detail) { ctx.save(); ctx.translate(0.7, 0.42); ctx.scale(0.01, -0.01); ctx.fillStyle = vio; ctx.font = 'italic 900 11px sans-serif'; ctx.fillText('LT', 0, 0); ctx.restore(); }
    ctx.strokeStyle = '#10141a'; ctx.lineWidth = 0.02; ctx.beginPath(); ctx.moveTo(3.56, 0.79); ctx.lineTo(3.48, 0.87); ctx.stroke();
    ctx.fillStyle = paint; ctx.beginPath(); ctx.roundRect(3.34, 0.85, 0.18, 0.08, 0.04); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 0.01; ctx.stroke();
  } else {
    seam(ctx, [[2.04, 0.96], [2.06, 0.5], [2.15, lo]]);
    seam(ctx, [[3.02, 0.94], [3.06, 0.55], [2.98, lo]]);
    if (detail) handle(ctx, 2.18, 0.84, true);
    // chrome rocker trim and a crisp side stripe along the shoulder
    ctx.fillStyle = '#cfd5da'; ctx.fillRect(0.98 + d.r, d.sill + 0.04, d.fx - d.rx - 2 * d.r - 0.2, 0.025);
    ctx.fillStyle = c.stripe ?? trim;
    ctx.beginPath(); ctx.moveTo(4.6, 0.8); ctx.lineTo(1.4, 0.82); ctx.quadraticCurveTo(1.05, 0.83, 0.92, 0.78); ctx.lineTo(0.92, 0.75); ctx.quadraticCurveTo(1.05, 0.79, 1.4, 0.78); ctx.lineTo(4.6, 0.76); ctx.closePath(); ctx.fill();
    // side marker lamps and a slim wraparound tail lamp
    ctx.fillStyle = '#e5932a'; ctx.beginPath(); ctx.roundRect(4.5, 0.55, 0.16, 0.05, 0.02); ctx.fill();
    ctx.fillStyle = '#a5201b'; ctx.beginPath(); ctx.roundRect(0.0, 0.6, 0.12, 0.14, 0.02); ctx.fill();
    // engine badge on the front fender
    if (detail) { ctx.save(); ctx.translate(3.02, 0.6); ctx.scale(0.01, -0.01); ctx.fillStyle = '#e3c27a'; ctx.font = 'italic 900 11px sans-serif'; ctx.fillText('455', 0, 0); ctx.restore(); }
    mirror(ctx, 2.94, 0.95, '#cfd5da');
  }
}

function tape(ctx: CanvasRenderingContext2D, x: number, y: number, len: number, ang: number) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(ang);
  ctx.fillStyle = '#c4c7c3';
  ctx.beginPath(); ctx.moveTo(-len / 2, -0.045); ctx.lineTo(len / 2, -0.04); ctx.lineTo(len / 2 + 0.02, 0.0); ctx.lineTo(len / 2, 0.045); ctx.lineTo(-len / 2, 0.045); ctx.lineTo(-len / 2 - 0.015, 0.0); ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 0.008; ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 0.006;
  ctx.beginPath(); ctx.moveTo(-len / 2, 0.02); ctx.lineTo(len / 2, 0.022); ctx.stroke();
  ctx.restore();
}

function sideGlass(c: Ctx) {
  const { ctx, id, g, d } = c;
  const cab = d.cabin ?? { seat: '#2a2c30' };
  const chrome = id === 'muscle' || id === 'beater' || id === 'tourer' || !!RIVAL_ART[id]?.chromeGlass;
  g.glass.forEach((w, wi) => {
    let ymin = Infinity, ymax = -Infinity, xmin = Infinity, xmax = -Infinity;
    for (const p of w) { ymin = Math.min(ymin, p.y); ymax = Math.max(ymax, p.y); xmin = Math.min(xmin, p.x); xmax = Math.max(xmax, p.x); }
    const front = wi === g.glass.length - 1;
    // window surround: chrome on the classics, black rubber elsewhere
    path(ctx, w);
    ctx.strokeStyle = chrome ? ((c.cc ?? 0) >= 2 ? '#f4f7f9' : '#cfd5da') : '#0d1013';
    ctx.lineWidth = 0.05; ctx.lineJoin = 'round'; ctx.stroke();
    if ((c.cc ?? 0) >= 2) { ctx.strokeStyle = chrome ? 'rgba(255,255,255,0.9)' : 'rgba(225,232,238,0.55)'; ctx.lineWidth = 0.012; ctx.stroke(); }
    ctx.fillStyle = '#0b0f14'; ctx.fill();
    ctx.save();
    path(ctx, w); ctx.clip();
    // the cabin seen through the glass: far door trim, seats with headrests, a steering wheel, a cage
    ctx.fillStyle = lit(cab.seat, -0.72); ctx.fillRect(xmin, ymin, xmax - xmin, (ymax - ymin) * 0.45);
    const seatAt = (sx: number, col: string) => {
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.moveTo(sx, ymin - 0.02); ctx.lineTo(sx + 0.1, ymin + 0.24); ctx.lineTo(sx + 0.2, ymin + 0.24); ctx.lineTo(sx + 0.13, ymin - 0.02); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.roundRect(sx + 0.09, ymin + 0.25, 0.13, 0.12, 0.04); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(sx + 0.12, ymin + 0.27, 0.03, 0.08);
    };
    if (front) {
      seatAt(xmin + (xmax - xmin) * (cab.single ? 0.12 : 0.08), cab.seat);
      // steering wheel and dash top under the windshield
      ctx.strokeStyle = 'rgba(14,16,19,0.95)'; ctx.lineWidth = 0.03;
      ctx.beginPath(); ctx.ellipse(xmin + (xmax - xmin) * 0.6, ymin + 0.17, 0.035, 0.13, 0.3, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#121519';
      ctx.beginPath(); ctx.moveTo(xmin + (xmax - xmin) * 0.62, ymin); ctx.lineTo(xmax, ymin); ctx.lineTo(xmax, ymin + 0.12); ctx.lineTo(xmin + (xmax - xmin) * 0.7, ymin + 0.1); ctx.closePath(); ctx.fill();
    } else if (!cab.single) seatAt(xmin + (xmax - xmin) * 0.25, lit(cab.seat, -0.15));
    if (cab.cage) {
      ctx.strokeStyle = id === 'gt' ? '#d8d2c4' : '#c8ccd0'; ctx.lineWidth = 0.028; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(xmin, ymax - 0.04); ctx.lineTo(xmax, ymin + 0.05);
      ctx.moveTo(front ? xmin + 0.02 : xmax - 0.04, ymax); ctx.lineTo(front ? xmin + 0.02 : xmax - 0.04, ymin); ctx.stroke();
    }
    // tinted glass over the cabin: sky at the top, darker toward the sill
    const gr = ctx.createLinearGradient(0, ymax, 0, ymin);
    gr.addColorStop(0, 'rgba(126,164,190,0.55)'); gr.addColorStop(0.4, 'rgba(46,70,92,0.32)'); gr.addColorStop(1, 'rgba(10,16,22,0.35)');
    ctx.fillStyle = gr; ctx.fillRect(xmin, ymin, xmax - xmin, ymax - ymin);
    // 1.16: the horizon mirrored in the glass — darker ground below a fine bright line
    const hy = ymin + (ymax - ymin) * 0.36;
    ctx.fillStyle = 'rgba(4,8,12,0.22)'; ctx.fillRect(xmin, ymin, xmax - xmin, hy - ymin);
    ctx.fillStyle = 'rgba(200,222,240,0.28)'; ctx.fillRect(xmin, hy, xmax - xmin, 0.008);
    // two crisp reflection bands from the stage light
    ctx.fillStyle = `rgba(232,242,250,${0.2 + (c.lt ?? 0) * 0.14})`;
    ctx.beginPath(); ctx.moveTo(xmin + 0.1, ymax); ctx.lineTo(xmin + 0.3, ymax); ctx.lineTo(xmin + 0.14, ymin); ctx.lineTo(xmin - 0.06, ymin); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(232,242,250,0.1)';
    ctx.beginPath(); ctx.moveTo(xmin + 0.36, ymax); ctx.lineTo(xmin + 0.42, ymax); ctx.lineTo(xmin + 0.26, ymin); ctx.lineTo(xmin + 0.2, ymin); ctx.closePath(); ctx.fill();
    ctx.restore();
  });
}

function signatureStripe(c: Ctx) {
  // earned signature finishes add a contrasting accent line under the beltline (hot hatch uses its own stripe)
  const { ctx, d, id } = c;
  if (RIVAL_ART[id] || SIX_ART[id]) return;
  if (id === 'hothatch' || id === 'muscle' || id === 'tourer' || id === 'tuner' || id === 'super' || id === 'vireo' || id === 'mako' || id === 'sovereign' || id === 'ardent' || id === 'meridian' || id === 'tempest' || id === 'wisp' || id === 'monsoon') return;
  ctx.fillStyle = c.stripe!;
  ctx.beginPath(); ctx.moveTo(0.06, d.belt - 0.13); ctx.lineTo(d.L - 0.15, d.belt - 0.18); ctx.lineTo(d.L - 0.15, d.belt - 0.22); ctx.lineTo(0.06, d.belt - 0.17); ctx.closePath(); ctx.fill();
}

/** Height of the visible top plane (hood, roof, deck) at x. */
function topAt(g: Geo, x: number): number {
  let best = 0;
  for (const { a, b } of g.top) {
    const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x);
    if (x >= x0 && x <= x1 && x1 > x0) { const t = (x - a.x) / (b.x - a.x); best = Math.max(best, a.y + (b.y - a.y) * t); }
  }
  return best;
}

/** A dark band across the top of the windshield with a white strip of lettering. */
function sunStrip(c: Ctx) {
  const { ctx, g } = c;
  const D = g.D;
  const idx = g.tags.indexOf('g'), last = g.tags.lastIndexOf('g');
  if (idx < 0) return;
  const top = g.out[idx], cowl = g.out[(last + 1) % g.out.length];
  const q = (t: number) => pt(top.x + (cowl.x - top.x) * t, top.y + (cowl.y - top.y) * t);
  const p0 = q(0.02), p1 = q(0.2);
  fillPts(ctx, [p0, pt(p0.x + D.x, p0.y + D.y), pt(p1.x + D.x, p1.y + D.y), p1], '#14161a');
  const m0 = q(0.08), m1 = q(0.14);
  fillPts(ctx, [pt(m0.x + D.x * 0.2, m0.y + D.y * 0.2), pt(m0.x + D.x * 0.8, m0.y + D.y * 0.8), pt(m1.x + D.x * 0.8, m1.y + D.y * 0.8), pt(m1.x + D.x * 0.2, m1.y + D.y * 0.2)], 'rgba(245,245,240,0.85)');
}

/** The drawing kit handed to the opponent-only bodies (src/render/rivalArt.ts): car metres, y up, on the car's ctx. */
export interface RivalKit {
  ctx: CanvasRenderingContext2D; d: CarDef; D: P; paint: string; trim: string;
  /** Close-up (handles, badges, lettering) vs race sprite; `fine` is off while race sprites are built. */
  detail: boolean; fine: boolean; glow: number;
  lit(c: string, t: number): string; mix(a: string, b: string, t: number, alpha?: number): string;
  pt(x: number, y: number): P;
  /** A point x along the car, u across it (0 near side → 1 far side), at height y. */
  P3(x: number, u: number, y: number): P;
  fill(pts: P[], f: string | CanvasGradient): void;
  path(pts: P[]): void;
  rect(x: number, y: number, w: number, h: number, f: string, r?: number): void;
  /** A plain ellipse at (x, y) in car metres. */
  ellipse0(x: number, y: number, rx: number, ry: number): P[];
  seam(pts: [number, number][], w?: number): void;
  handle(x: number, y: number, chrome?: boolean): void;
  mirror(x: number, y: number, col: string): void;
  label(text: string, x: number, y: number, size: number, col: string, weight?: string): void;
  extrude(pts: P[], colour: (n: P) => string | CanvasGradient | null): void;
  carbon(pts: P[]): void;
  /** Front fascia: a point, a quad and an ellipse on the front plane (u across, y height). */
  fp(u: number, y: number): P; quad(u0: number, u1: number, y0: number, y1: number): P[]; ellipse(uc: number, yc: number, ru: number, ry: number, n?: number): P[];
  /** Height of the top planes at x; a patch on them; a line across them. */
  ty(x: number): number; topPatch(x0: number, x1: number, u0: number, u1: number, lift?: number, n?: number): P[]; across(x: number, u0: number, u1: number, lift?: number): void;
  stripes(bands: [number, number][], col: string): void;
  bumper(end: 'front' | 'rear', y0: number, y1: number, wrap: number, face: string | CanvasGradient, top: string, frontFace: string, sag?: number): void;
  lens(warm: boolean): string;
  /** 1.15: a Customize spoiler replaces this car's own wing (variants skip drawing theirs). */
  noWing?: boolean;
}

function rivalKit(c: Ctx, glow = 0): RivalKit {
  const { ctx, d, g } = c;
  const D = g.D;
  const ty = (x: number) => topAt(g, x);
  const P3 = (x: number, u: number, y: number) => pt(x + D.x * u, y + D.y * u);
  const lampOn = glow > 0;
  return {
    ctx, d, D, paint: c.paint, trim: c.trim, detail: c.detail, fine: FINE, glow,
    lit, mix, pt, P3,
    fill: (pts, f) => fillPts(ctx, pts, f),
    path: (pts) => path(ctx, pts),
    rect: (x, y, w, h, f, r = 0) => { ctx.fillStyle = f; ctx.beginPath(); if (r) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h); ctx.fill(); },
    ellipse0: (x, y, rx, ry) => { const pts: P[] = []; for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2; pts.push(pt(x + Math.cos(a) * rx, y + Math.sin(a) * ry)); } return pts; },
    seam: (pts, w) => seam(ctx, pts, w),
    handle: (x, y, chrome) => handle(ctx, x, y, chrome),
    mirror: (x, y, col) => mirror(ctx, x, y, col),
    label: (text, x, y, size, col, weight = '900') => {
      ctx.save(); ctx.translate(x, y); ctx.scale(size / 10, -size / 10);
      ctx.fillStyle = col; ctx.font = `${weight} 13px sans-serif`; ctx.textBaseline = 'alphabetic'; ctx.fillText(text, 0, 0);
      ctx.restore();
    },
    extrude: (pts, colour) => extrude(ctx, pts, null, D, (n) => colour(n)),
    carbon: (pts) => carbon(ctx, pts),
    fp: (u, y) => fp(g, u, y), quad: (u0, u1, y0, y1) => quadFP(g, u0, u1, y0, y1), ellipse: (uc, yc, ru, ry, n) => ellipseFP(g, uc, yc, ru, ry, n),
    ty,
    topPatch: (x0, x1, u0, u1, lift = 0, n = 8) => {
      const near: P[] = [], far: P[] = [];
      let last = 0;
      for (let k = 0; k <= n; k++) {
        // a step in the outline (a cockpit edge, a pillar facing away) has no top plane: hold the last height there
        const x = x0 + ((x1 - x0) * k) / n, t = ty(x) || last || ty(x1), y = t + lift;
        last = t; near.push(P3(x, u0, y)); far.push(P3(x, u1, y));
      }
      return [...near, ...far.reverse()];
    },
    across: (x, u0, u1, lift = 0) => { const y = ty(x) + lift; const a = P3(x, u0, y), b = P3(x, u1, y); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); },
    stripes: (bands, col) => {
      ctx.fillStyle = col;
      for (const { a, b } of g.top) for (const [f0, f1] of bands) {
        ctx.beginPath();
        ctx.moveTo(a.x + D.x * f0, a.y + D.y * f0); ctx.lineTo(b.x + D.x * f0, b.y + D.y * f0);
        ctx.lineTo(b.x + D.x * f1, b.y + D.y * f1); ctx.lineTo(a.x + D.x * f1, a.y + D.y * f1);
        ctx.closePath(); ctx.fill();
      }
    },
    bumper: (end, y0, y1, wrap, face, top, frontFace, sag = 0) => {
      const e = end === 'front' ? d.L : 0;
      const out = end === 'front' ? 0.07 : -0.06;
      const lip = end === 'front'
        ? [pt(e - 0.02, y0), pt(e + out, y0 + 0.01), pt(e + out, y1 - 0.01), pt(e - 0.02, y1)]
        : [pt(e + 0.02, y0 + sag), pt(e + out, y0 + 0.01 + sag), pt(e + out, y1 - 0.01), pt(e + 0.02, y1)];
      extrude(ctx, lip, null, D, (n) => (n.y > 0.5 ? top : n.x > 0.5 ? frontFace : null));
      const side = end === 'front'
        ? [pt(e - wrap, y0 + 0.02), pt(e + out, y0 + 0.01), pt(e + out, y1 - 0.01), pt(e - wrap, y1 - 0.01)]
        : [pt(e + out, y0 + 0.01 + sag), pt(e + wrap, y0 + 0.02 + sag * 0.3), pt(e + wrap, y1 - 0.01), pt(e + out, y1 - 0.01)];
      fillPts(ctx, side, face);
      ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 0.01; path(ctx, side); ctx.stroke();
    },
    lens: (warm) => (lampOn ? (warm ? '#fff3c9' : '#f2fbff') : warm ? '#e8dcb8' : '#d9e6ea'),
    noWing: kitTakesWing(c.kit),
  };
}

/** 1.23: the drawing kit for the Supercar Six (src/render/supercarSix.ts): the rival kit plus accent, hood, light, outline. */
function sixKit(c: Ctx, glow = 0): SixKit {
  return { ...rivalKit(c, glow), id: c.id, acc: c.stripe ?? c.trim, open: (c.hood ?? 0) > 0, lt: c.lt ?? 0, out: c.g.out, dressed: !!(c.liv || c.kit?.decal) };
}

/** Details on the extruded planes and in front of the near wheels: stripes, scoop, spoiler, bumpers, fascia, flares. */
/**
 * 1.17 Car Mastery: the race-size pass, painted into the cached race sprite and every small (non-detail) draw. At
 * 60–140 px a car is read by its outline, its lit top edges, a dark lower body and two lamps, so those get pixel-sized
 * strokes (widths in device pixels, not metres): a dark silhouette line, a bright shoulder highlight, a cool sky rim on
 * dark paints (they used to sink into a night road), a shaded lower flank, and headlamp / tail lamp pips at least two
 * pixels across. Cost is paid once per sprite.
 */
/** The car's on-canvas length in device pixels under the current transform. */
function drawnLengthPx(ctx: CanvasRenderingContext2D, d: CarDef): number { const T = ctx.getTransform(); return Math.hypot(T.a, T.b) * d.L; }

function raceFinish(c: Ctx) {
  const { ctx, d, g, paint, id } = c;
  const D = g.D;
  const T = ctx.getTransform();
  const px = 1 / (Math.hypot(T.a, T.b) || 1); // one device pixel, in metres
  const L = lum(paint);
  const dark = Math.max(0, Math.min(1, (0.42 - L) / 0.3)); // 1 for near-black paints, 0 from mid tones up
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  // the lower flank rolls into shadow below the beltline (clipped to the side, so arches and wheels stay clear)
  ctx.save();
  path(ctx, g.out); ctx.clip();
  const lo = ctx.createLinearGradient(0, d.sill - 0.02, 0, d.belt * 0.8);
  lo.addColorStop(0, `rgba(0,0,0,${0.38 - dark * 0.12})`); lo.addColorStop(0.55, `rgba(0,0,0,${0.12 - dark * 0.05})`); lo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = lo; ctx.fillRect(-0.3, 0, d.L + 0.6, d.belt * 0.8);
  ctx.restore();
  // upper silhouette on the far side (top planes and the nose), then the near side's whole outline
  const far: [P, P][] = [];
  for (let i = 0; i < g.out.length; i++) {
    const a = g.out[i], b = g.out[(i + 1) % g.out.length], tag = g.tags[i];
    if (tag === 'w' || tag === 'b' || Math.hypot(b.x - a.x, b.y - a.y) < 1e-4) continue;
    const n = normal(a, b);
    if (n.y > 0.25 || (n.x > 0.55 && a.y > d.sill)) far.push([a, b]);
  }
  const strokeFar = (w: number, col: string, dx = 0, dy = 0) => {
    ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath();
    for (const [a, b] of far) { ctx.moveTo(a.x + D.x + dx, a.y + D.y + dy); ctx.lineTo(b.x + D.x + dx, b.y + D.y + dy); }
    ctx.stroke();
  };
  strokeFar(Math.max(0.02, 2 * px), `rgba(6,8,12,${0.5 + 0.2 * (1 - dark)})`, 0, 0.6 * px);
  path(ctx, g.out); ctx.strokeStyle = `rgba(6,8,12,${0.55 + 0.15 * (1 - dark)})`; ctx.lineWidth = Math.max(0.016, 1.4 * px); ctx.stroke();
  // a cool sky rim along the top of dark paints, so they separate from a dark road and a night sky
  if (dark > 0) strokeFar(Math.max(0.014, 1.3 * px), `rgba(186,212,244,${0.3 + 0.5 * dark})`, 0, -0.5 * px);
  // the shoulder highlight where the side meets the top planes, wide enough to survive the downscale
  ctx.strokeStyle = lit(paint, 0.62 + dark * 0.15); ctx.lineWidth = Math.max(0.018, 1.3 * px); ctx.globalAlpha = 0.85;
  ctx.beginPath();
  for (const { a, b } of g.top) { ctx.moveTo(a.x, a.y - 0.6 * px); ctx.lineTo(b.x, b.y - 0.6 * px); }
  ctx.stroke();
  ctx.globalAlpha = 1;
  // lamps that read: a bright headlamp pip on the near corner and a red tail pip, two pixels at the least
  const hp = fp(g, 0.1, lampY(id) + 0.01);
  const hr = Math.max(0.04, 1.3 * px);
  ctx.fillStyle = 'rgba(255,251,234,0.95)'; ctx.beginPath(); ctx.ellipse(hp.x, hp.y, hr * 1.25, hr, 0, 0, Math.PI * 2); ctx.fill();
  const t = tailOf(id);
  const tr = Math.max(0.026, 1.1 * px);
  ctx.fillStyle = '#ff3b2a'; ctx.beginPath(); ctx.ellipse(t.x, t.y, Math.max(t.len * 0.5, tr * 1.6), tr, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,190,170,0.9)'; ctx.beginPath(); ctx.ellipse(t.x, t.y + tr * 0.25, Math.max(t.len * 0.22, tr * 0.6), tr * 0.4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function frontLayer(c: Ctx, glow: number, brake: boolean) {
  const { ctx, id, d, g, paint, trim } = c;
  const D = g.D;
  // flared arch lips over the tyres
  if (d.flare > 0) {
    ctx.lineCap = 'round';
    for (const [wx, gap] of [[d.fx, d.archGap], [d.rx, d.archGap + d.flare * 0.5]] as const) {
      ctx.strokeStyle = id === 'hothatch' ? '#1b1e22' : lit(paint, 0.05);
      ctx.lineWidth = d.flare * 1.6;
      ctx.beginPath(); ctx.arc(wx, d.r + 0.01, d.r + gap + d.flare * 0.3, 0.12, Math.PI - 0.12); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 0.01;
      ctx.beginPath(); ctx.arc(wx, d.r + 0.01, d.r + gap + d.flare, 0.5, Math.PI - 0.5); ctx.stroke();
    }
  }
  // top-plane stripes (hood, roof, deck)
  const stripes = (bands: [number, number][], col: string) => {
    ctx.fillStyle = col;
    for (const { a, b } of g.top) for (const [f0, f1] of bands) {
      ctx.beginPath();
      ctx.moveTo(a.x + D.x * f0, a.y + D.y * f0); ctx.lineTo(b.x + D.x * f0, b.y + D.y * f0);
      ctx.lineTo(b.x + D.x * f1, b.y + D.y * f1); ctx.lineTo(a.x + D.x * f1, a.y + D.y * f1);
      ctx.closePath(); ctx.fill();
    }
  };
  if (id === 'muscle') stripes([[0.34, 0.44], [0.56, 0.66]], c.stripe ?? trim);
  const open = (c.hood ?? 0) > 0;
  if (id === 'muscle' && !open) {
    // sculpted hood scoop on the hood plane, with its dark intake facing forward
    const y0 = 0.915;
    const base = (x: number, u: number) => pt(x + D.x * u, y0 - (x - 3.1) * 0.033 + D.y * u);
    const hgt = 0.11;
    const up = (p: P, k = 1) => pt(p.x, p.y + hgt * k);
    const a = base(3.25, 0.33), m1 = base(3.55, 0.33), b = base(4.05, 0.33), e = base(4.05, 0.67), m2 = base(3.55, 0.67), f = base(3.25, 0.67);
    // near flank of the scoop, then its lit top, then the dark forward intake
    fillPts(ctx, [a, up(m1), up(b), b], lit(paint, -0.12));
    fillPts(ctx, [up(m1), up(b), up(e), up(m2), f, a], lit(paint, 0.22));
    fillPts(ctx, [b, up(b), up(e), e], '#05070a');
    ctx.fillStyle = 'rgba(200,205,210,0.6)';
    for (const k of [0.3, 0.6]) { const p0 = up(b, k), p1 = up(e, k); ctx.fillRect(Math.min(p0.x, p1.x), p0.y, Math.abs(p1.x - p0.x) + 0.01, 0.01); }
    ctx.strokeStyle = lit(paint, 0.55); ctx.lineWidth = 0.014;
    ctx.beginPath(); ctx.moveTo(up(m1).x, up(m1).y); ctx.lineTo(up(b).x, up(b).y); ctx.stroke();
  }
  const wingOff = kitTakesWing(c.kit); // 1.15: a Customize spoiler replaces the factory one
  if (id === 'hothatch' && !wingOff) {
    // roof spoiler, extruded across the full width
    const sp: P[] = [pt(0.12, 1.2), pt(0.66, 1.315), pt(0.7, 1.35), pt(0.18, 1.29)];
    extrude(ctx, sp, null, D, (n) => (n.y > 0.4 ? '#2b3036' : '#1a1d21'));
    fillPts(ctx, sp, '#14171a');
  }
  if (id === 'tuner' && !wingOff) {
    // ducktail: a short upturned lip on the trunk, extruded across the width; a roll cage through the glass
    const dt: P[] = [pt(0.02, 0.86), pt(0.32, 0.88), pt(0.3, 0.95), pt(0.04, 0.93)];
    extrude(ctx, dt, null, D, (n) => (n.y > 0.4 ? lit(paint, 0.12) : lit(paint, -0.2)));
    fillPts(ctx, dt, lit(paint, -0.05));
  }
  if (id === 'super' && !wingOff) {
    // active rear wing on two slim pylons, raised above the tail
    for (const u of [0.25, 0.75]) fillPts(ctx, [pt(0.35 + D.x * u, 0.86 + D.y * u), pt(0.42 + D.x * u, 0.86 + D.y * u), pt(0.4 + D.x * u, 1.06 + D.y * u), pt(0.33 + D.x * u, 1.06 + D.y * u)], '#121218');
    const wing: P[] = [pt(0.05, 1.04), pt(0.62, 1.08), pt(0.62, 1.12), pt(0.08, 1.11)];
    extrude(ctx, wing, null, D, (n) => (n.y > 0.4 ? '#2a2836' : '#121218'));
    fillPts(ctx, wing, '#1a1924');
    ctx.fillStyle = c.stripe ?? '#b9a6ff'; ctx.fillRect(0.08, 1.105, 0.52, 0.01);
  }
  if (id === 'beater') {
    // faded roof: sun-chalked lacquer along the near roof edge
    const lo = d.profile[6], hi = d.profile[7];
    ctx.strokeStyle = 'rgba(240,226,210,0.35)'; ctx.lineWidth = 0.05;
    ctx.beginPath(); ctx.moveTo(lo[0] + 0.12, lo[1] - 0.02); ctx.lineTo(hi[0] - 0.05, hi[1] - 0.03); ctx.stroke();
  }

  // liveries on the top planes
  const lv = c.liv;
  if (lv === 'stripes') stripes([[0.33, 0.44], [0.56, 0.67]], liveryCol(c));
  if (lv === 'rally' || lv === 'number') sunStrip(c);
  const ty = (x: number) => topAt(g, x);
  if (id === 'rally') {
    // roof scoop feeding the cabin, extruded on the roof plane with its intake facing forward
    const y0 = ty(1.3), hgt = 0.08;
    const b0 = (x: number, u: number, k = 0) => pt(x + D.x * u, y0 + hgt * k + D.y * u);
    fillPts(ctx, [b0(1.05, 0.36), b0(1.25, 0.36, 1), b0(1.6, 0.36, 1), b0(1.6, 0.36)], lit(paint, -0.1));
    fillPts(ctx, [b0(1.05, 0.36), b0(1.25, 0.36, 1), b0(1.6, 0.36, 1), b0(1.6, 0.64, 1), b0(1.25, 0.64, 1), b0(1.05, 0.64)], lit(paint, 0.2));
    fillPts(ctx, [b0(1.6, 0.36), b0(1.6, 0.36, 1), b0(1.6, 0.64, 1), b0(1.6, 0.64)], '#06080a');
    // mud flaps behind every wheel
    for (const wx of [d.rx, d.fx]) {
      const x1 = wx - d.r * 0.72;
      ctx.fillStyle = '#d8d9d4'; ctx.beginPath(); ctx.moveTo(x1, d.sill + 0.02); ctx.lineTo(x1 - 0.14, d.sill + 0.02); ctx.lineTo(x1 - 0.15, 0.07); ctx.lineTo(x1 - 0.01, 0.06); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#c4231d'; ctx.fillRect(x1 - 0.135, 0.11, 0.12, 0.05);
      ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(x1 - 0.15, 0.06, 0.14, 0.02);
    }
    // the light pod: four spot lamps on a bar across the nose
    fillPts(ctx, [fp(g, 0.04, 0.95), fp(g, 0.96, 0.95), fp(g, 0.96, 0.82), fp(g, 0.04, 0.82)].map((p) => pt(p.x - 0.12, p.y)), '#111316');
    for (const u of [0.14, 0.38, 0.62, 0.86]) {
      const pc = fp(g, u, 0.885);
      ctx.fillStyle = '#d5d9dc'; ctx.beginPath(); ctx.ellipse(pc.x - 0.11, pc.y, 0.05, 0.062, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = glow > 0 ? '#fffbe6' : '#f0e7c2'; ctx.beginPath(); ctx.ellipse(pc.x - 0.11, pc.y, 0.038, 0.05, 0, 0, Math.PI * 2); ctx.fill();
    }
  }
  if (id === 'gt') {
    // louvres on the hood plane over the front wheel
    ctx.strokeStyle = 'rgba(5,6,8,0.85)'; ctx.lineWidth = 0.022;
    for (let k = 0; k < (open ? 0 : 5); k++) {
      const x = 3.55 + k * 0.1, y = ty(x);
      ctx.beginPath(); ctx.moveTo(x + D.x * 0.18, y + D.y * 0.18); ctx.lineTo(x + D.x * 0.42, y + D.y * 0.42); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x + D.x * 0.58, y + D.y * 0.58); ctx.lineTo(x + D.x * 0.82, y + D.y * 0.82); ctx.stroke();
    }
    // front splitter, extruded full width
    const sp: P[] = [pt(4.5, 0.12), pt(4.94, 0.1), pt(4.94, 0.135), pt(4.5, 0.17)];
    extrude(ctx, sp, null, D, (n) => (n.y > 0.4 ? '#33363b' : '#121316'));
    fillPts(ctx, sp, '#16181b');
    // swan-neck wing: the element hangs from two curved pylons that rise off the deck
    ctx.lineCap = 'round';
    if (!wingOff) for (const u of [0.72, 0.28]) {
      ctx.strokeStyle = u > 0.5 ? '#0d0e11' : '#1d1f23'; ctx.lineWidth = 0.035;
      ctx.beginPath(); ctx.moveTo(0.5 + D.x * u, 0.95 + D.y * u); ctx.quadraticCurveTo(0.62 + D.x * u, 1.38 + D.y * u, 0.36 + D.x * u, 1.36 + D.y * u); ctx.stroke();
    }
    if (!wingOff) {
      const wing: P[] = [pt(-0.1, 1.24), pt(0.62, 1.29), pt(0.6, 1.34), pt(-0.08, 1.32)];
      extrude(ctx, wing, null, D, (n) => (n.y > 0.4 ? '#2d3035' : '#0f1013'));
      fillPts(ctx, wing, '#17191c');
      // near endplate
      fillPts(ctx, [pt(-0.14, 1.16), pt(0.66, 1.22), pt(0.62, 1.4), pt(-0.12, 1.4)], '#1a1c20');
      ctx.fillStyle = c.stripe ?? trim; ctx.fillRect(-0.12, 1.36, 0.76, 0.03);
    }
  }
  if (id === 'proto') {
    // shark fin along the centreline from the roof to the tail (it lifts with the engine cover)
    if (!open) {
      const u = 0.5;
      const fin: P[] = [pt(2.2, 1.12), pt(0.55, 1.33), pt(0.2, 1.33), pt(0.2, 0.96), pt(1.4, 0.99)].map((p) => pt(p.x + D.x * u, p.y + D.y * u));
      fillPts(ctx, fin, lit(paint, -0.08));
      ctx.strokeStyle = lit(paint, 0.45); ctx.lineWidth = 0.012;
      ctx.beginPath(); ctx.moveTo(fin[0].x, fin[0].y); ctx.lineTo(fin[1].x, fin[1].y); ctx.stroke();
    }
    // full-width wing with tall endplates
    if (!wingOff) {
      const wing: P[] = [pt(-0.1, 1.2), pt(0.56, 1.24), pt(0.54, 1.29), pt(-0.08, 1.27)];
      extrude(ctx, wing, null, D, (n) => (n.y > 0.4 ? '#2a2e34' : '#0c0d10'));
      fillPts(ctx, wing, '#14161a');
      ctx.fillStyle = lit(paint, -0.2);
      ctx.beginPath(); ctx.moveTo(-0.14, 0.92); ctx.lineTo(0.5, 0.96); ctx.quadraticCurveTo(0.66, 1.1, 0.62, 1.34); ctx.lineTo(-0.14, 1.34); ctx.closePath(); ctx.fill();
      ctx.fillStyle = c.stripe ?? trim; ctx.fillRect(-0.12, 1.3, 0.72, 0.022);
    }
    // diffuser fins under the tail
    ctx.fillStyle = '#0b0c0f';
    for (let k = 0; k < 4; k++) ctx.fillRect(-0.04 + k * 0.06, 0.04, 0.02, 0.14);
  }
  /** A patch on the top planes between x0..x1 and u0..u1 (across the car), lifted by `lift`. */
  const topPatch = (x0: number, x1: number, u0: number, u1: number, lift = 0, n = 8): P[] => {
    const near: P[] = [], far: P[] = [];
    for (let k = 0; k <= n; k++) {
      const x = x0 + ((x1 - x0) * k) / n, y = ty(x) + lift;
      near.push(pt(x + D.x * u0, y + D.y * u0)); far.push(pt(x + D.x * u1, y + D.y * u1));
    }
    return [...near, ...far.reverse()];
  };
  /** A line across the car on the top plane at x, from u0 to u1. */
  const across = (x: number, u0: number, u1: number, lift = 0) => {
    const y = ty(x) + lift;
    ctx.beginPath(); ctx.moveTo(x + D.x * u0, y + D.y * u0); ctx.lineTo(x + D.x * u1, y + D.y * u1); ctx.stroke();
  };
  if (id === 'vireo') {
    if (!open) {
      // glass engine cover: the red V10 cam covers show through tinted, louvred glass
      fillPts(ctx, topPatch(0.66, 1.42, 0.12, 0.88), '#0c0e12');
      for (const u of [0.3, 0.7]) fillPts(ctx, topPatch(0.76, 1.32, u - 0.09, u + 0.09, -0.01, 6), lit(engineFor(id).col, -0.25));
      fillPts(ctx, topPatch(0.76, 1.32, 0.44, 0.56, -0.01, 6), '#2a2c31');
      ctx.strokeStyle = 'rgba(210,225,235,0.28)'; ctx.lineWidth = 0.014;
      for (let k = 0; k < 7; k++) across(0.72 + k * 0.1, 0.12, 0.88, 0.005);
      const gl = ctx.createLinearGradient(0.66, 0, 1.42, 0);
      gl.addColorStop(0, 'rgba(150,190,220,0.05)'); gl.addColorStop(0.6, `rgba(190,220,240,${0.2 + (c.lt ?? 0) * 0.15})`); gl.addColorStop(1, 'rgba(150,190,220,0.05)');
      fillPts(ctx, topPatch(0.66, 1.42, 0.12, 0.88), gl);
      // frunk vents
      for (const [u0, u1] of [[0.18, 0.4], [0.6, 0.82]] as const) fillPts(ctx, topPatch(3.55, 3.85, u0, u1, 0, 3), '#08090b');
    }
    // high twin exits through the rear deck, just ahead of the ducktail
    for (const u of [0.58, 0.42]) {
      const ex = 0.38 + D.x * u, ey = ty(0.38) + D.y * u + 0.03;
      ctx.fillStyle = '#2b2d31'; ctx.beginPath(); ctx.roundRect(ex - 0.02, ey - 0.04, 0.14, 0.08, 0.03); ctx.fill();
      ctx.fillStyle = '#c7ccd1'; ctx.beginPath(); ctx.ellipse(ex - 0.02, ey, 0.024, 0.045, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#4b3a6a'; ctx.beginPath(); ctx.ellipse(ex - 0.02, ey, 0.017, 0.035, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#050506'; ctx.beginPath(); ctx.ellipse(ex - 0.02, ey, 0.011, 0.025, 0, 0, Math.PI * 2); ctx.fill();
    }
    // ducktail, extruded full width, edged in the trim colour
    if (!wingOff) {
      const dt: P[] = [pt(0.01, 0.86), pt(0.34, 0.87), pt(0.31, 0.93), pt(0.02, 0.97)];
      extrude(ctx, dt, null, D, (n) => (n.y > 0.4 ? lit(paint, 0.15) : lit(paint, -0.25)));
      fillPts(ctx, dt, lit(paint, -0.05));
      ctx.strokeStyle = c.stripe ?? trim; ctx.lineWidth = 0.014; ctx.beginPath(); ctx.moveTo(0.02, 0.965); ctx.lineTo(0.31, 0.93); ctx.stroke();
    }
  }
  if (id === 'mako') {
    if (!open) {
      // the power bulge down the middle of the long hood, flanked by two heat extractors over the turbos
      const lift = 0.05;
      const sideA = topPatch(2.95, 4.0, 0.33, 0.33, 0, 8), topB = topPatch(2.95, 4.0, 0.33, 0.67, lift, 8);
      fillPts(ctx, [...sideA.slice(0, 9), ...topB.slice(0, 9).reverse()], lit(paint, -0.12));
      fillPts(ctx, topB, lit(paint, 0.2 + (c.lt ?? 0) * 0.1));
      ctx.strokeStyle = lit(paint, 0.5); ctx.lineWidth = 0.012;
      ctx.beginPath(); topB.slice(0, 9).forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.stroke();
      for (const [u0, u1] of [[0.1, 0.27], [0.73, 0.9]] as const) {
        fillPts(ctx, topPatch(3.25, 3.75, u0, u1, 0, 4), '#060707');
        ctx.strokeStyle = lit(paint, 0.1); ctx.lineWidth = 0.016;
        for (let k = 0; k < 5; k++) across(3.29 + k * 0.1, u0, u1, 0.004);
      }
    }
    // carbon roof panel
    fillPts(ctx, topPatch(1.3, 2.05, 0.25, 0.75, 0.002, 6), '#141615');
    // kicked-up tail spoiler, extruded across the width
    if (!wingOff) {
      const sp: P[] = [pt(0.0, 0.92), pt(0.4, 0.92), pt(0.36, 0.97), pt(0.02, 1.01)];
      extrude(ctx, sp, null, D, (n) => (n.y > 0.4 ? lit(paint, 0.18) : lit(paint, -0.25)));
      fillPts(ctx, sp, lit(paint, -0.04));
      ctx.strokeStyle = c.stripe ?? trim; ctx.lineWidth = 0.014; ctx.beginPath(); ctx.moveTo(0.02, 1.005); ctx.lineTo(0.36, 0.97); ctx.stroke();
    }
  }
  if (id === 'sovereign') {
    if (!open) {
      // louvred engine deck between the flying buttresses, gold strakes across it
      fillPts(ctx, topPatch(0.45, 1.75, 0.16, 0.84), '#0d0e10');
      ctx.strokeStyle = mix(trim, '#000000', 0.25); ctx.lineWidth = 0.016;
      for (let k = 0; k < 11; k++) across(0.52 + k * 0.11, 0.18, 0.82, 0.004);
      // two slim vents in the front hood
      for (const [u0, u1] of [[0.2, 0.36], [0.64, 0.8]] as const) {
        fillPts(ctx, topPatch(3.95, 4.3, u0, u1, 0, 3), '#0a0a0b');
        ctx.strokeStyle = trim; ctx.lineWidth = 0.01; across(3.95, u0, u1, 0.003);
      }
    }
    // the glass roof
    const gr = ctx.createLinearGradient(2.2, 0, 2.75, 0);
    gr.addColorStop(0, '#1b2a36'); gr.addColorStop(0.5, `rgba(120,150,175,${0.9})`); gr.addColorStop(1, '#16222c');
    fillPts(ctx, topPatch(2.15, 2.72, 0.18, 0.82, 0.002, 6), gr);
    // a slim lip spoiler on the long tail
    if (!wingOff) {
      const lp: P[] = [pt(0.03, 0.8), pt(0.34, 0.82), pt(0.33, 0.855), pt(0.04, 0.85)];
      extrude(ctx, lp, null, D, (n) => (n.y > 0.4 ? lit(paint, 0.12) : lit(paint, -0.2)));
      fillPts(ctx, lp, lit(paint, -0.06));
    }
  }
  if (id === 'ardent') ardentCockpit(c, topPatch, across, open);
  if (id === 'meridian') {
    if (!open) {
      // glass engine cover over the V12, louvred, with the blue cam covers showing through
      fillPts(ctx, topPatch(0.8, 2.0, 0.12, 0.88), '#0a0d12');
      for (const u of [0.3, 0.7]) fillPts(ctx, topPatch(0.95, 1.85, u - 0.09, u + 0.09, -0.01, 6), lit(engineFor(id).col, -0.3));
      fillPts(ctx, topPatch(0.95, 1.85, 0.44, 0.56, -0.01, 6), '#2a2d33');
      ctx.strokeStyle = 'rgba(210,225,240,0.25)'; ctx.lineWidth = 0.012;
      for (let k = 0; k < 10; k++) across(0.86 + k * 0.12, 0.12, 0.88, 0.004);
    }
    // the glass canopy: the roof is glass from the windshield back to the engine cover
    const gr = ctx.createLinearGradient(2.0, 0, 3.0, 0);
    gr.addColorStop(0, '#16212c'); gr.addColorStop(0.55, `rgba(130,165,195,${0.92})`); gr.addColorStop(1, '#1a2733');
    fillPts(ctx, topPatch(2.0, 3.0, 0.1, 0.9, 0.002, 8), gr);
    ctx.strokeStyle = mix(trim, '#ffffff', 0.4, 0.8); ctx.lineWidth = 0.012;
    path(ctx, topPatch(2.0, 3.0, 0.1, 0.9, 0.002, 8)); ctx.stroke();
    // twin fins along the long tail (far one first)
    for (const u of [0.86, 0.14]) {
      const P = (x: number, lift: number) => pt(x + D.x * u, ty(x) + lift + D.y * u);
      const fin = [P(1.05, 0), P(0.4, 0.13), P(0.08, 0.15), P(0.06, 0)];
      fillPts(ctx, fin, lit(paint, u > 0.5 ? -0.25 : -0.02));
      ctx.strokeStyle = lit(paint, 0.5); ctx.lineWidth = 0.012;
      ctx.beginPath(); ctx.moveTo(fin[0].x, fin[0].y); ctx.lineTo(fin[1].x, fin[1].y); ctx.lineTo(fin[2].x, fin[2].y); ctx.stroke();
    }
    // a long lip across the tail and a diffuser under it
    const lp: P[] = [pt(0.02, 0.6), pt(0.32, 0.705), pt(0.3, 0.74), pt(0.03, 0.66)];
    if (!wingOff) extrude(ctx, lp, null, D, (n) => (n.y > 0.4 ? lit(paint, 0.14) : lit(paint, -0.22)));
    diffuser(ctx, 0.55);
  }
  if (id === 'tempest') {
    // a panoramic glass roof that runs on past the cabin
    const gr = ctx.createLinearGradient(1.8, 0, 2.85, 0);
    gr.addColorStop(0, '#0c1116'); gr.addColorStop(0.6, 'rgba(96,130,150,0.9)'); gr.addColorStop(1, '#0d1318');
    fillPts(ctx, topPatch(1.45, 2.78, 0.14, 0.86, 0.002, 8), gr);
    // a flush rear lip edged in light, and a deep diffuser
    const lp: P[] = [pt(0.0, 0.83), pt(0.36, 0.86), pt(0.34, 0.9), pt(0.01, 0.89)];
    if (!wingOff) {
      extrude(ctx, lp, null, D, (n) => (n.y > 0.4 ? lit(paint, 0.2) : lit(paint, -0.15)));
      fillPts(ctx, lp, lit(paint, 0.04));
      ctx.strokeStyle = c.stripe ?? trim; ctx.lineWidth = 0.012; ctx.beginPath(); ctx.moveTo(0.01, 0.888); ctx.lineTo(0.34, 0.898); ctx.stroke();
    }
    diffuser(ctx, 0.6);
  }
  const ra = RIVAL_ART[id];
  if (ra?.top) ra.top(rivalKit(c, glow));
  if (SIX_ART[id]) { ctx.save(); SIX_ART[id].top(sixKit(c, glow)); ctx.restore(); } // 1.23
  // ---- bumpers: a short extruded lip beyond each end, plus the wrap on the near side
  if (id === 'wisp') {
    // 1.16: green twin stripes nose to tail, the bubble canopy glazed over the top, louvres over the engine
    stripes([[0.4, 0.46], [0.54, 0.6]], c.stripe ?? trim);
    const cp = topPatch(1.36, 1.94, 0.05, 0.95, 0.003, 10);
    const gg = ctx.createLinearGradient(1.2, 1.1 + D.y, 1.95, 0.95);
    gg.addColorStop(0, '#22313f'); gg.addColorStop(0.45, '#6c8aa0'); gg.addColorStop(1, '#1d2a36');
    fillPts(ctx, cp, gg);
    ctx.strokeStyle = 'rgba(230,242,250,0.55)'; ctx.lineWidth = 0.02; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(1.45 + D.x * 0.2, topAt(g, 1.45) + D.y * 0.2); ctx.lineTo(1.85 + D.x * 0.55, topAt(g, 1.85) + D.y * 0.55); ctx.stroke();
    if (!open) { ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 0.012; for (let k = 0; k < 6; k++) across(0.42 + k * 0.08, 0.22, 0.78, 0.002); }
  }
  if (id === 'monsoon') {
    // 1.16: offset amber racing stripes, a power bulge with the intercooler vent, heat louvres either side
    stripes([[0.3, 0.36], [0.4, 0.43]], c.stripe ?? trim);
    if (!open) {
      const bul = topPatch(3.0, 4.3, 0.5, 0.78, 0.03, 10);
      fillPts(ctx, bul, lit(paint, 0.14));
      ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.lineWidth = 0.01; path(ctx, bul); ctx.stroke();
      fillPts(ctx, topPatch(3.85, 4.18, 0.54, 0.74, 0.032, 6), '#090a0c');
      ctx.strokeStyle = 'rgba(160,168,176,0.6)'; ctx.lineWidth = 0.008;
      for (let k = 0; k < 4; k++) across(3.9 + k * 0.07, 0.55, 0.73, 0.034);
      ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.lineWidth = 0.014;
      for (let k = 0; k < 5; k++) { across(3.05 + k * 0.07, 0.1, 0.24, 0.002); across(3.05 + k * 0.07, 0.84, 0.94, 0.002); }
    }
  }
  if (id === 'scamp') {
    // 1.17 Scamp R: a red roof stripe, a roof light bar of four lamps, two spotlights on the bonnet, mud flaps
    stripes([[0.42, 0.58]], c.stripe ?? trim);
    const rb = (x: number, u: number, k = 0) => pt(x + D.x * u, ty(x) + 0.03 + 0.1 * k + D.y * u);
    fillPts(ctx, [rb(1.5, 0.08), rb(1.5, 0.08, 1), rb(1.66, 0.08, 1), rb(1.66, 0.08)], '#16181c');
    fillPts(ctx, [rb(1.5, 0.08, 1), rb(1.5, 0.92, 1), rb(1.66, 0.92, 1), rb(1.66, 0.08, 1)], '#2b2f35');
    fillPts(ctx, [rb(1.66, 0.08), rb(1.66, 0.08, 1), rb(1.66, 0.92, 1), rb(1.66, 0.92)], '#101215');
    for (const u of [0.2, 0.4, 0.6, 0.8]) {
      const q = rb(1.67, u, 0.5);
      ctx.fillStyle = '#d5d9dc'; ctx.beginPath(); ctx.ellipse(q.x, q.y, 0.026, 0.045, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = glow > 0 ? '#fffbe6' : '#f0e7c2'; ctx.beginPath(); ctx.ellipse(q.x, q.y, 0.018, 0.034, 0, 0, Math.PI * 2); ctx.fill();
    }
    for (const u of [0.22, 0.78]) {
      const b0 = pt(3.02 + D.x * u, ty(3.02) + D.y * u);
      ctx.strokeStyle = '#111316'; ctx.lineWidth = 0.025; ctx.beginPath(); ctx.moveTo(b0.x, b0.y); ctx.lineTo(b0.x + 0.03, b0.y + 0.07); ctx.stroke();
      ctx.fillStyle = '#16181c'; ctx.beginPath(); ctx.ellipse(b0.x + 0.06, b0.y + 0.12, 0.05, 0.075, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = glow > 0 ? '#fffbe6' : '#efe6c0'; ctx.beginPath(); ctx.ellipse(b0.x + 0.085, b0.y + 0.12, 0.028, 0.06, 0, 0, Math.PI * 2); ctx.fill();
    }
    for (const wx of [d.rx, d.fx]) {
      const x1 = wx - d.r * 0.78;
      ctx.fillStyle = '#16181c'; ctx.beginPath(); ctx.moveTo(x1, d.sill + 0.02); ctx.lineTo(x1 - 0.15, d.sill + 0.02); ctx.lineTo(x1 - 0.16, 0.06); ctx.lineTo(x1 - 0.01, 0.05); ctx.closePath(); ctx.fill();
      ctx.fillStyle = c.stripe ?? trim; ctx.fillRect(x1 - 0.145, 0.1, 0.13, 0.05);
    }
  }
  if (id === 'vandal') {
    // 1.17 Vandal SS: twin gold hood stripes, the shaker scoop standing through the hood, a ducktail lip
    stripes([[0.32, 0.42], [0.58, 0.68]], c.stripe ?? trim);
    if (!open) {
      const hgt = 0.17;
      const b0 = (x: number, u: number, k = 0) => pt(x + D.x * u, ty(x) + hgt * k + D.y * u - 0.005);
      fillPts(ctx, [b0(3.45, 0.32), b0(3.52, 0.32, 1), b0(4.0, 0.32, 1), b0(4.0, 0.32)], '#121316');
      fillPts(ctx, [b0(3.52, 0.32, 1), b0(3.52, 0.68, 1), b0(4.0, 0.68, 1), b0(4.0, 0.32, 1)], '#2a2c31');
      fillPts(ctx, [b0(4.0, 0.32), b0(4.0, 0.32, 1), b0(4.0, 0.68, 1), b0(4.0, 0.68)], '#050608');
      ctx.strokeStyle = c.stripe ?? trim; ctx.lineWidth = 0.02;
      ctx.beginPath(); const a = b0(4.0, 0.32, 1), e = b0(4.0, 0.68, 1), f0 = b0(3.52, 0.32, 1); ctx.moveTo(f0.x, f0.y); ctx.lineTo(a.x, a.y); ctx.lineTo(e.x, e.y); ctx.stroke();
      ctx.fillStyle = 'rgba(200,205,210,0.55)'; for (const k of [0.35, 0.65]) { const p0 = b0(4.0, 0.34, k), p1 = b0(4.0, 0.66, k); ctx.fillRect(Math.min(p0.x, p1.x), p0.y, Math.abs(p1.x - p0.x) + 0.01, 0.012); }
    }
    if (!wingOff) {
      const dt: P[] = [pt(0.02, 0.99), pt(0.3, 1.0), pt(0.28, 1.07), pt(0.03, 1.06)];
      extrude(ctx, dt, null, D, (n) => (n.y > 0.4 ? lit(paint, 0.18) : lit(paint, -0.2)));
      fillPts(ctx, dt, lit(paint, -0.05));
    }
  }
  if (id === 'stiletto') {
    // 1.17 Stiletto LT: a violet roof spine, a louvred glass engine cover and the tall centre fin along the long tail
    stripes([[0.47, 0.53]], c.stripe ?? trim);
    if (!open) {
      fillPts(ctx, topPatch(1.0, 2.2, 0.2, 0.8), '#0c0e14');
      ctx.strokeStyle = 'rgba(210,220,240,0.3)'; ctx.lineWidth = 0.014;
      for (let k = 0; k < 8; k++) across(1.06 + k * 0.14, 0.2, 0.8, 0.004);
    }
    if (!wingOff) {
      const u = 0.5, F = (x: number, y: number) => pt(x + D.x * u, y + D.y * u);
      const fin: P[] = [F(0.16, 0.72), F(1.55, 0.86), F(0.62, 1.08), F(0.2, 1.14)];
      fillPts(ctx, fin, lit(paint, -0.08));
      ctx.strokeStyle = lit(paint, 0.5); ctx.lineWidth = 0.016; ctx.beginPath(); ctx.moveTo(fin[3].x, fin[3].y); ctx.lineTo(fin[2].x, fin[2].y); ctx.lineTo(fin[1].x, fin[1].y); ctx.stroke();
      ctx.fillStyle = c.stripe ?? trim; ctx.beginPath(); ctx.moveTo(fin[3].x, fin[3].y); ctx.lineTo(fin[2].x, fin[2].y); ctx.lineTo(fin[2].x + 0.04, fin[2].y - 0.06); ctx.lineTo(fin[3].x + 0.02, fin[3].y - 0.08); ctx.closePath(); ctx.fill();
    }
  }
  const bumper = (end: 'front' | 'rear', y0: number, y1: number, wrap: number, face: string | CanvasGradient, top: string, frontFace: string, sag = 0) => {
    const e = end === 'front' ? d.L : 0;
    const out = end === 'front' ? 0.07 : -0.06;
    const lip = end === 'front'
      ? [pt(e - 0.02, y0), pt(e + out, y0 + 0.01), pt(e + out, y1 - 0.01), pt(e - 0.02, y1)]
      : [pt(e + 0.02, y0 + sag), pt(e + out, y0 + 0.01 + sag), pt(e + out, y1 - 0.01), pt(e + 0.02, y1)];
    extrude(ctx, lip, null, D, (n) => (n.y > 0.5 ? top : n.x > 0.5 ? frontFace : null));
    const side = end === 'front'
      ? [pt(e - wrap, y0 + 0.02), pt(e + out, y0 + 0.01), pt(e + out, y1 - 0.01), pt(e - wrap, y1 - 0.01)]
      : [pt(e + out, y0 + 0.01 + sag), pt(e + wrap, y0 + 0.02 + sag * 0.3), pt(e + wrap, y1 - 0.01), pt(e + out, y1 - 0.01)];
    fillPts(ctx, side, face);
    ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 0.01; path(ctx, side); ctx.stroke();
  };
  if (id === 'junker' && c.restore >= 3) {
    const gr = ctx.createLinearGradient(0, 0.49, 0, 0.34);
    gr.addColorStop(0, '#f4f6f8'); gr.addColorStop(0.5, '#8f969c'); gr.addColorStop(1, '#dde1e4');
    bumper('rear', 0.34, 0.48, 0.45, gr, '#f1f3f5', '#a3aab0');
    bumper('front', 0.34, 0.48, 0.42, gr, '#f1f3f5', '#b9c0c6');
  } else if (id === 'junker') {
    // uneven, mismatched black bumpers — the rear one sags on one side, the front is taped on
    bumper('rear', 0.33, 0.49, 0.45, '#27292b', '#3c3f42', '#1d1f21', -0.04);
    bumper('front', 0.34, 0.5, 0.42, '#2e2c29', '#4a4743', '#24221f');
    if (c.restore < 1) { tape(ctx, 3.5, 0.43, 0.26, 0.45); tape(ctx, 3.53, 0.42, 0.22, -0.35); }
  } else if (id === 'beater') {
    bumper('rear', 0.36, 0.47, 0.5, '#2a2c2e', '#45484b', '#202224');
    bumper('front', 0.36, 0.47, 0.55, '#2a2c2e', '#45484b', '#202224');
    ctx.fillStyle = 'rgba(220,225,228,0.75)'; ctx.fillRect(-0.06, 0.43, 0.56, 0.012); ctx.fillRect(3.6, 0.43, 0.62, 0.012);
  } else if (id === 'muscle') {
    const gr = ctx.createLinearGradient(0, 0.5, 0, 0.38);
    gr.addColorStop(0, '#f7f8f9'); gr.addColorStop(0.45, '#8d949a'); gr.addColorStop(0.55, '#c3c9ce'); gr.addColorStop(1, '#e5e8ea');
    bumper('rear', 0.4, 0.5, 0.6, gr, '#f1f3f5', '#a3aab0');
    bumper('front', 0.37, 0.49, 0.55, gr, '#f1f3f5', '#b9c0c6');
  } else if (id === 'tourer') {
    const gr = ctx.createLinearGradient(0, 0.44, 0, 0.36);
    gr.addColorStop(0, '#fafbfc'); gr.addColorStop(0.5, '#9299a0'); gr.addColorStop(1, '#e3e6e9');
    bumper('rear', 0.37, 0.43, 0.28, gr, '#f1f3f5', '#a3aab0');
    bumper('front', 0.36, 0.42, 0.4, gr, '#f1f3f5', '#b9c0c6');
  }

  // fascia: grille, lamps and badge on the front plane
  const fy0 = id === 'hothatch' ? 0.3 : 0.42, fy1 = id === 'hothatch' ? 0.62 : id === 'junker' ? 0.74 : 0.84;
  const lampOn = glow > 0;
  const lens = (warm: boolean) => (lampOn ? (warm ? '#fff3c9' : '#f2fbff') : warm ? '#e8dcb8' : '#d9e6ea');
  if (id === 'junker') {
    fillPts(ctx, quadFP(g, 0.3, 0.7, 0.5, 0.64), '#1a1c1e');
    for (let k = 0; k < 3; k++) fillPts(ctx, quadFP(g, 0.32, 0.68, 0.53 + k * 0.035, 0.545 + k * 0.035), '#3d4144');
    // mismatched headlights: one clear, one yellowed and cracked
    fillPts(ctx, quadFP(g, 0.08, 0.27, 0.52, 0.66), lens(true));
    if (c.restore >= 3) fillPts(ctx, quadFP(g, 0.73, 0.92, 0.52, 0.66), lens(true));
    else {
      fillPts(ctx, quadFP(g, 0.73, 0.92, 0.52, 0.66), lampOn ? '#ffd27a' : '#c9a54a');
      ctx.strokeStyle = 'rgba(40,30,10,0.7)'; ctx.lineWidth = 0.008;
      const a = fp(g, 0.76, 0.64), b = fp(g, 0.85, 0.55), e = fp(g, 0.9, 0.6);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(e.x, e.y); ctx.stroke();
    }
  } else if (id === 'beater') {
    fillPts(ctx, quadFP(g, 0.27, 0.73, 0.55, 0.73), '#16181a');
    for (let k = 0; k < 4; k++) fillPts(ctx, quadFP(g, 0.29, 0.71, 0.575 + k * 0.04, 0.59 + k * 0.04), '#9aa0a5');
    // distinct rectangular headlamps with amber corner indicators
    fillPts(ctx, quadFP(g, 0.04, 0.24, 0.58, 0.72), lens(true));
    fillPts(ctx, quadFP(g, 0.76, 0.96, 0.58, 0.72), lens(true));
    fillPts(ctx, quadFP(g, 0.0, 0.05, 0.6, 0.71), '#e59a2c');
    fillPts(ctx, quadFP(g, 0.95, 1.0, 0.6, 0.71), '#e59a2c');
    fillPts(ctx, quadFP(g, 0.46, 0.54, 0.6, 0.67), '#b5262b');
  } else if (id === 'hothatch') {
    // purposeful lower intake, slim upper grille with the red signature line, LED eyebrows
    fillPts(ctx, quadFP(g, 0.12, 0.88, 0.32, 0.47), '#101214');
    for (let k = 0; k < 3; k++) fillPts(ctx, quadFP(g, 0.14, 0.86, 0.35 + k * 0.04, 0.36 + k * 0.04), '#2a2e33');
    fillPts(ctx, quadFP(g, 0.25, 0.75, 0.5, 0.58), '#14171a');
    fillPts(ctx, quadFP(g, 0.05, 0.95, 0.545, 0.56), trim);
    fillPts(ctx, quadFP(g, 0.03, 0.25, 0.5, 0.58), lens(false));
    fillPts(ctx, quadFP(g, 0.75, 0.97, 0.5, 0.58), lens(false));
    fillPts(ctx, quadFP(g, 0.03, 0.25, 0.585, 0.6), lampOn ? '#e8fbff' : '#a9e8ff');
    fillPts(ctx, quadFP(g, 0.75, 0.97, 0.585, 0.6), lampOn ? '#e8fbff' : '#a9e8ff');
  } else if (id === 'tuner') {
    // black mesh grille panel with square lamps and a lower splitter
    fillPts(ctx, quadFP(g, 0.02, 0.98, 0.52, 0.72), '#121315');
    for (let k = 0; k < 4; k++) fillPts(ctx, quadFP(g, 0.3, 0.7, 0.56 + k * 0.035, 0.57 + k * 0.035), '#2e3236');
    fillPts(ctx, quadFP(g, 0.04, 0.26, 0.55, 0.69), lens(true));
    fillPts(ctx, quadFP(g, 0.74, 0.96, 0.55, 0.69), lens(true));
    fillPts(ctx, quadFP(g, 0.0, 1.0, 0.24, 0.3), '#0c0d0f');
    fillPts(ctx, quadFP(g, 0.42, 0.58, 0.36, 0.44), '#d23a2a');
  } else if (id === 'super') {
    // the light bar: one thin white-violet line across the nose, a dark mouth below it
    fillPts(ctx, quadFP(g, 0.08, 0.92, 0.26, 0.42), '#08080c');
    for (let k = 0; k < 3; k++) fillPts(ctx, quadFP(g, 0.12, 0.88, 0.29 + k * 0.035, 0.3 + k * 0.035), '#1d1c26');
    fillPts(ctx, quadFP(g, 0.02, 0.98, 0.49, 0.515), lampOn ? '#ffffff' : '#e8e2ff');
    fillPts(ctx, quadFP(g, 0.02, 0.98, 0.475, 0.49), lampOn ? 'rgba(200,170,255,0.9)' : 'rgba(185,166,255,0.6)');
    fillPts(ctx, quadFP(g, 0.04, 0.2, 0.52, 0.58), '#14141c');
    fillPts(ctx, quadFP(g, 0.8, 0.96, 0.52, 0.58), '#14141c');
  } else if (id === 'tourer') {
    // oval mouth with a chrome surround and egg-crate grille; covered headlamps under glass domes
    fillPts(ctx, ellipseFP(g, 0.5, 0.5, 0.3, 0.085, 24), '#d9dee3');
    fillPts(ctx, ellipseFP(g, 0.5, 0.5, 0.27, 0.068, 24), '#0a0c0e');
    for (let k = -2; k <= 2; k++) fillPts(ctx, quadFP(g, 0.5 + k * 0.09 - 0.006, 0.5 + k * 0.09 + 0.006, 0.44, 0.56), '#3a4046');
    fillPts(ctx, quadFP(g, 0.25, 0.75, 0.497, 0.505), '#3a4046');
    for (const uc of [0.14, 0.86]) {
      fillPts(ctx, ellipseFP(g, uc, 0.64, 0.12, 0.07, 22), '#1a2026');
      fillPts(ctx, ellipseFP(g, uc, 0.64, 0.055, 0.05), lens(true));
      fillPts(ctx, ellipseFP(g, uc, 0.645, 0.11, 0.06, 22), lampOn ? 'rgba(255,244,214,0.45)' : 'rgba(190,220,240,0.32)');
    }
    fillPts(ctx, ellipseFP(g, 0.5, 0.66, 0.04, 0.04), '#c9a14a');
  } else if (id === 'rally') {
    // aluminium skid plate, a dark grille, round lamps and a tow hook
    fillPts(ctx, quadFP(g, 0.08, 0.92, 0.34, 0.44), '#a9b0b6');
    for (let k = 0; k < 3; k++) fillPts(ctx, quadFP(g, 0.12 + k * 0.28, 0.2 + k * 0.28, 0.36, 0.42), '#6c737a');
    fillPts(ctx, quadFP(g, 0.26, 0.74, 0.56, 0.72), '#121417');
    for (let k = 0; k < 3; k++) fillPts(ctx, quadFP(g, 0.28, 0.72, 0.585 + k * 0.04, 0.595 + k * 0.04), '#34393e');
    for (const uc of [0.12, 0.88]) {
      fillPts(ctx, ellipseFP(g, uc, 0.66, 0.085, 0.07), '#1a1d20');
      fillPts(ctx, ellipseFP(g, uc, 0.66, 0.06, 0.05), lens(true));
    }
    fillPts(ctx, quadFP(g, 0.46, 0.54, 0.47, 0.52), '#e8c21d');
  } else if (id === 'gt') {
    // big lower mouth with mesh, slim angled LED lamps, a canard at each corner
    fillPts(ctx, quadFP(g, 0.08, 0.92, 0.2, 0.44), '#08090b');
    for (let k = 0; k < 4; k++) fillPts(ctx, quadFP(g, 0.1, 0.9, 0.23 + k * 0.05, 0.24 + k * 0.05), '#24272b');
    for (const [u0, u1] of [[0.02, 0.27], [0.73, 0.98]] as const) {
      fillPts(ctx, quadFP(g, u0, u1, 0.55, 0.63), '#101215');
      fillPts(ctx, quadFP(g, u0 + 0.02, u1 - 0.02, 0.575, 0.6), lampOn ? '#ffffff' : '#dff3ff');
    }
    fillPts(ctx, quadFP(g, -0.02, 0.1, 0.36, 0.38), '#16181b');
    fillPts(ctx, quadFP(g, 0.4, 0.6, 0.49, 0.53), c.stripe ?? trim);
  } else if (id === 'proto') {
    // the light blade across the nose, intakes either side, a dark splitter lip
    fillPts(ctx, quadFP(g, 0.06, 0.38, 0.22, 0.42), '#050608');
    fillPts(ctx, quadFP(g, 0.62, 0.94, 0.22, 0.42), '#050608');
    fillPts(ctx, quadFP(g, 0.0, 1.0, 0.1, 0.15), '#0b0c0f');
    fillPts(ctx, quadFP(g, 0.0, 1.0, 0.475, 0.5), lampOn ? '#ffffff' : '#e9fffb');
    fillPts(ctx, quadFP(g, 0.0, 1.0, 0.455, 0.475), lampOn ? 'rgba(80,255,225,0.95)' : 'rgba(54,240,208,0.7)');
  } else if (id === 'vireo') {
    // two deep lower intakes with mesh, a trim-coloured splitter, and slim slanted lamps with a vertical fang DRL
    for (const [u0, u1] of [[0.04, 0.34], [0.66, 0.96]] as const) {
      fillPts(ctx, [fp(g, u0, 0.35), fp(g, u1, 0.32), fp(g, u1, 0.19), fp(g, u0, 0.19)], '#050506');
      for (let k = 0; k < 3; k++) fillPts(ctx, quadFP(g, u0 + 0.02, u1 - 0.02, 0.22 + k * 0.035, 0.228 + k * 0.035), '#24262a');
    }
    fillPts(ctx, quadFP(g, 0.0, 1.0, 0.13, 0.17), c.stripe ?? trim);
    for (const [u0, u1, s] of [[0.02, 0.26, 1], [0.74, 0.98, -1]] as const) {
      const a = s > 0 ? 0.4 : 0.43, b = s > 0 ? 0.43 : 0.4;
      fillPts(ctx, [fp(g, u0, a), fp(g, u1, b), fp(g, u1, b + 0.06), fp(g, u0, a + 0.06)], '#0d0f12');
      fillPts(ctx, [fp(g, u0 + 0.02, a + 0.015), fp(g, u1 - 0.02, b + 0.015), fp(g, u1 - 0.02, b + 0.045), fp(g, u0 + 0.02, a + 0.045)], lens(false));
      const uf = s > 0 ? u1 - 0.05 : u0 + 0.05;
      fillPts(ctx, quadFP(g, uf - 0.01, uf + 0.01, 0.36, (a + b) / 2 + 0.05), lampOn ? '#ffffff' : '#f0f6ff');
    }
  } else if (id === 'mako') {
    // a huge mesh mouth split in three, slim angry lamps under trim-coloured brows, a carbon splitter
    fillPts(ctx, quadFP(g, 0.05, 0.95, 0.2, 0.45), '#040505');
    ctx.strokeStyle = '#1d2120'; ctx.lineWidth = 0.012;
    for (let k = 0; k < 9; k++) {
      const a = fp(g, 0.07 + k * 0.1, 0.22), b = fp(g, 0.12 + k * 0.1, 0.43);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    for (const u of [0.36, 0.64]) fillPts(ctx, quadFP(g, u - 0.015, u + 0.015, 0.2, 0.45), lit(paint, -0.1));
    fillPts(ctx, quadFP(g, -0.02, 1.02, 0.13, 0.18), '#0e100f');
    fillPts(ctx, quadFP(g, 0.0, 1.0, 0.175, 0.185), c.stripe ?? trim);
    for (const [u0, u1, s] of [[0.02, 0.27, 1], [0.73, 0.98, -1]] as const) {
      const a = s > 0 ? 0.5 : 0.53, b = s > 0 ? 0.53 : 0.5;
      fillPts(ctx, [fp(g, u0, a), fp(g, u1, b), fp(g, u1, b + 0.055), fp(g, u0, a + 0.055)], '#0b0d0c');
      fillPts(ctx, [fp(g, u0 + 0.03, a + 0.012), fp(g, u1 - 0.03, b + 0.012), fp(g, u1 - 0.03, b + 0.04), fp(g, u0 + 0.03, a + 0.04)], lens(false));
      fillPts(ctx, [fp(g, u0, a + 0.06), fp(g, u1, b + 0.06), fp(g, u1, b + 0.075), fp(g, u0, a + 0.075)], c.stripe ?? trim);
    }
  } else if (id === 'sovereign') {
    // the front light blade across the whole nose, lamp pods tucked under its ends, a wide grille of fine slats
    fillPts(ctx, quadFP(g, 0.1, 0.9, 0.18, 0.36), '#060607');
    for (let k = 0; k < 5; k++) fillPts(ctx, quadFP(g, 0.12, 0.88, 0.205 + k * 0.032, 0.211 + k * 0.032), mix(trim, '#000000', 0.35));
    fillPts(ctx, quadFP(g, -0.01, 1.01, 0.11, 0.15), '#0c0c0d');
    for (const [u0, u1] of [[0.02, 0.2], [0.8, 0.98]] as const) {
      fillPts(ctx, quadFP(g, u0, u1, 0.37, 0.425), '#0d0e10');
      fillPts(ctx, quadFP(g, u0 + 0.02, u0 + 0.08, 0.38, 0.415), lens(false));
      fillPts(ctx, quadFP(g, u1 - 0.08, u1 - 0.02, 0.38, 0.415), lens(false));
    }
    fillPts(ctx, quadFP(g, 0.0, 1.0, 0.43, 0.47), lampOn ? 'rgba(255,244,220,0.6)' : 'rgba(241,226,190,0.35)');
    fillPts(ctx, quadFP(g, 0.0, 1.0, 0.443, 0.457), lampOn ? '#ffffff' : '#fbf3df');
    fillPts(ctx, ellipseFP(g, 0.5, 0.52, 0.035, 0.03), trim);
  } else if (id === 'ardent') {
    // carbon splitter, a central mesh intake, twin round projectors per side under a hooked daytime-running light
    carbon(ctx, quadFP(g, -0.02, 1.02, 0.12, 0.18));
    fillPts(ctx, quadFP(g, 0.0, 1.0, 0.175, 0.188), c.stripe ?? '#f2efe8');
    fillPts(ctx, quadFP(g, 0.3, 0.7, 0.24, 0.44), '#050506');
    for (let k = 0; k < 4; k++) fillPts(ctx, quadFP(g, 0.32, 0.68, 0.27 + k * 0.04, 0.278 + k * 0.04), '#24272b');
    for (const [a, b] of [[0.04, 0.27], [0.73, 0.96]] as const) {
      fillPts(ctx, quadFP(g, a, b, 0.5, 0.61), '#0c0d10');
      for (const uc of [a + 0.06, b - 0.06]) {
        fillPts(ctx, ellipseFP(g, uc, 0.555, 0.04, 0.036, 14), '#3a3f46');
        fillPts(ctx, ellipseFP(g, uc, 0.555, 0.024, 0.022, 12), lens(false));
      }
      const hook = a < 0.5 ? [fp(g, a, 0.49), fp(g, b, 0.49), fp(g, b, 0.475), fp(g, a + 0.02, 0.475), fp(g, a + 0.02, 0.42), fp(g, a, 0.42)] : [fp(g, a, 0.49), fp(g, b, 0.49), fp(g, b, 0.42), fp(g, b - 0.02, 0.42), fp(g, b - 0.02, 0.475), fp(g, a, 0.475)];
      fillPts(ctx, hook, lampOn ? '#ffffff' : '#eef6ff');
    }
  } else if (id === 'meridian') {
    // the full-width light bar, a wide slatted intake under it, side ducts, a splitter with an accent line
    fillPts(ctx, quadFP(g, 0.0, 1.0, 0.505, 0.575), '#0b0e13');
    fillPts(ctx, quadFP(g, 0.0, 1.0, 0.518, 0.562), lampOn ? 'rgba(190,220,255,0.95)' : 'rgba(170,200,240,0.55)');
    fillPts(ctx, quadFP(g, 0.0, 1.0, 0.532, 0.548), lampOn ? '#ffffff' : '#f2f7ff');
    fillPts(ctx, quadFP(g, 0.12, 0.88, 0.2, 0.42), '#050608');
    for (let k = 0; k < 5; k++) fillPts(ctx, quadFP(g, 0.14, 0.86, 0.23 + k * 0.036, 0.236 + k * 0.036), '#262b33');
    for (const [a, b] of [[0.0, 0.1], [0.9, 1.0]] as const) fillPts(ctx, quadFP(g, a, b, 0.22, 0.4), '#040507');
    fillPts(ctx, quadFP(g, -0.02, 1.02, 0.12, 0.16), '#101318');
    fillPts(ctx, quadFP(g, 0.0, 1.0, 0.158, 0.168), c.stripe ?? trim);
    fillPts(ctx, ellipseFP(g, 0.5, 0.46, 0.03, 0.025), trim);
  } else if (id === 'tempest') {
    // no grille: a gloss-black face panel, the light blade across the nose turning down at both ends, a slim
    // cooling slot and a carbon splitter
    const glowC = c.stripe ?? trim;
    fillPts(ctx, quadFP(g, 0.03, 0.97, 0.23, 0.48), '#06080a');
    if (c.detail) { ctx.fillStyle = 'rgba(94,242,255,0.18)'; for (let i = 0; i < 9; i++) for (let j = 0; j < 3; j++) { const p = fp(g, 0.12 + i * 0.095, 0.29 + j * 0.06); ctx.fillRect(p.x, p.y, 0.012, 0.012); } }
    fillPts(ctx, quadFP(g, -0.01, 1.01, 0.48, 0.53), mix(glowC, '#000000', 0.3, lampOn ? 0.6 : 0.35));
    fillPts(ctx, quadFP(g, 0.0, 1.0, 0.497, 0.513), lampOn ? '#ffffff' : glowC);
    fillPts(ctx, quadFP(g, 0.0, 0.025, 0.35, 0.513), lampOn ? '#ffffff' : glowC);
    fillPts(ctx, quadFP(g, 0.975, 1.0, 0.35, 0.513), lampOn ? '#ffffff' : glowC);
    for (const u of [0.1, 0.16, 0.22, 0.78, 0.84, 0.9]) fillPts(ctx, ellipseFP(g, u, 0.44, 0.018, 0.018, 10), lens(false));
    fillPts(ctx, quadFP(g, 0.25, 0.75, 0.17, 0.21), '#020304');
    carbon(ctx, quadFP(g, -0.01, 1.01, 0.13, 0.165));
    fillPts(ctx, quadFP(g, 0.0, 1.0, 0.16, 0.168), glowC);
    carbon(ctx, [pt(4.5, 0.135), pt(4.93, 0.13), pt(4.92, 0.165), pt(4.5, 0.17)]);
    void D;
  } else if (id === 'wisp') {
    // 1.16: a small oval mouth with a green lip, round lamps behind clear covers ringed by green-white running lights
    const acc = c.stripe ?? trim;
    fillPts(ctx, ellipseFP(g, 0.5, 0.4, 0.2, 0.035), '#0a0b0d');
    ctx.strokeStyle = acc; ctx.lineWidth = 0.012; path(ctx, ellipseFP(g, 0.5, 0.4, 0.22, 0.045)); ctx.stroke();
    for (const u of [0.14, 0.86]) {
      fillPts(ctx, ellipseFP(g, u, 0.5, 0.12, 0.06), 'rgba(190,215,228,0.6)');
      fillPts(ctx, ellipseFP(g, u, 0.5, 0.08, 0.045), '#262c33');
      fillPts(ctx, ellipseFP(g, u, 0.5, 0.05, 0.032), lens(false));
      ctx.strokeStyle = lampOn ? '#ffffff' : '#c9f5dc'; ctx.lineWidth = 0.008; path(ctx, ellipseFP(g, u, 0.5, 0.1, 0.055)); ctx.stroke();
    }
  } else if (id === 'monsoon') {
    // 1.16: the intercooler grin curling up at both ends, a silver core behind it, amber fogs, slim lamps with amber L-lights
    const acc = c.stripe ?? trim;
    const grin = (y0: number, y1: number, inset: number): P[] => {
      const top: P[] = [], bot: P[] = [];
      for (let k = 0; k <= 12; k++) { const t = k / 12, u = 0.05 + inset + (0.9 - 2 * inset) * t, curl = 0.08 * (2 * t - 1) ** 2; top.push(fp(g, u, y1 + curl)); bot.push(fp(g, u, y0 + curl * 0.5)); }
      return [...top, ...bot.reverse()];
    };
    fillPts(ctx, grin(0.22, 0.5, 0), '#060709');
    fillPts(ctx, grin(0.27, 0.45, 0.1), '#8f98a1');
    for (let k = 0; k < 6; k++) fillPts(ctx, quadFP(g, 0.17, 0.83, 0.285 + k * 0.028, 0.295 + k * 0.028), '#4b535b');
    for (const u of [0.11, 0.89]) fillPts(ctx, ellipseFP(g, u, 0.36, 0.035, 0.035, 10), lampOn ? '#ffe1a0' : acc);
    for (const [u0, u1, uL] of [[0.03, 0.3, 0.03], [0.7, 0.97, 0.95]] as const) {
      fillPts(ctx, quadFP(g, u0, u1, 0.6, 0.71), '#0b0e12');
      fillPts(ctx, quadFP(g, u0 + 0.03, u1 - 0.03, 0.62, 0.69), lens(false));
      fillPts(ctx, quadFP(g, u0, u1, 0.71, 0.728), lampOn ? '#ffe6b0' : acc);
      fillPts(ctx, quadFP(g, uL, uL + 0.02, 0.6, 0.728), lampOn ? '#ffe6b0' : acc);
    }
    fillPts(ctx, ellipseFP(g, 0.5, 0.58, 0.045, 0.03, 10), acc);
    carbon(ctx, quadFP(g, -0.01, 1.01, 0.18, 0.215));
  } else if (id === 'scamp') {
    // 1.17: a square black grille with two round lamps, two rally spots in the grille, a red tow hook, a bash plate
    const red = c.stripe ?? trim;
    fillPts(ctx, quadFP(g, 0.02, 0.98, 0.55, 0.86), '#0d0f12');
    for (const uc of [0.14, 0.86]) { fillPts(ctx, ellipseFP(g, uc, 0.71, 0.09, 0.11), '#c9ced2'); fillPts(ctx, ellipseFP(g, uc, 0.71, 0.07, 0.09), lens(true)); }
    for (const uc of [0.36, 0.64]) { fillPts(ctx, ellipseFP(g, uc, 0.68, 0.06, 0.075), '#22262b'); fillPts(ctx, ellipseFP(g, uc, 0.68, 0.045, 0.058), lampOn ? '#fffbe6' : '#efe6c0'); }
    fillPts(ctx, quadFP(g, 0.2, 0.8, 0.22, 0.3), '#2a2e33');
    fillPts(ctx, quadFP(g, 0.44, 0.52, 0.3, 0.4), red);
  } else if (id === 'vandal') {
    // 1.17: a low, wide black grille with four slim lamps, a gold bar badge, a deep chin
    const gold = c.stripe ?? trim;
    fillPts(ctx, quadFP(g, 0.0, 1.0, 0.36, 0.64), '#060709');
    for (let k = 0; k < 4; k++) fillPts(ctx, quadFP(g, 0.3, 0.7, 0.41 + k * 0.05, 0.425 + k * 0.05), '#24272c');
    for (const uc of [0.08, 0.2, 0.8, 0.92]) fillPts(ctx, quadFP(g, uc - 0.05, uc + 0.05, 0.5, 0.6), lens(true));
    fillPts(ctx, quadFP(g, 0.45, 0.55, 0.52, 0.56), gold);
    carbon(ctx, quadFP(g, -0.01, 1.01, 0.22, 0.27));
  } else if (id === 'stiletto') {
    // 1.17: the needle nose: two thin violet-white light slashes, a narrow intake low in the nose
    const vio = c.stripe ?? trim;
    fillPts(ctx, quadFP(g, 0.3, 0.7, 0.22, 0.3), '#05060a');
    for (const [u0, u1] of [[0.04, 0.3], [0.7, 0.96]] as const) {
      fillPts(ctx, quadFP(g, u0, u1, 0.39, 0.45), '#0b0d12');
      fillPts(ctx, quadFP(g, u0 + 0.02, u1 - 0.02, 0.41, 0.43), lampOn ? '#ffffff' : '#e8ecff');
      fillPts(ctx, quadFP(g, u0, u1, 0.45, 0.462), vio);
    }
    carbon(ctx, quadFP(g, -0.01, 1.01, 0.14, 0.17));
  } else if (SIX_ART[id]) {
    ctx.save(); SIX_ART[id].face(sixKit(c, glow)); ctx.restore(); // 1.23
  } else if (ra) {
    ra.face(rivalKit(c, glow));
  } else {
    // full-width dark grille with quad round headlights inset in chrome bezels and amber parking lamps
    fillPts(ctx, quadFP(g, 0.0, 1.0, 0.5, 0.86), '#d3d8dc');
    fillPts(ctx, quadFP(g, 0.02, 0.98, 0.52, 0.84), '#0c0f12');
    for (let k = 0; k < 7; k++) fillPts(ctx, quadFP(g, 0.3, 0.7, 0.55 + k * 0.04, 0.562 + k * 0.04), k % 2 ? '#2f353b' : '#454c53');
    for (const uc of [0.1, 0.22, 0.78, 0.9]) {
      fillPts(ctx, ellipseFP(g, uc, 0.7, 0.068, 0.09), '#d4d9dd');
      fillPts(ctx, ellipseFP(g, uc, 0.7, 0.05, 0.07), lens(true));
    }
    fillPts(ctx, quadFP(g, 0.34, 0.4, 0.6, 0.64), '#e59a2c');
    fillPts(ctx, quadFP(g, 0.6, 0.66, 0.6, 0.64), '#e59a2c');
    fillPts(ctx, ellipseFP(g, 0.5, 0.72, 0.05, 0.05), '#d9b46a');
  }
  lampSignature(c, lampOn, lens);
  kitTop(kitCtx(c), anchorsFor(id)); // 1.15 body kit: hood, arches, skirts, splitter, exhaust, spoiler, LED blades
  // lens glints: a soft inner glow, a reflector ring and a specular dot on every lamp so they read as layered glass
  for (const u of [0.12, 0.88]) {
    const p = fp(g, u, lampY(id) + 0.03);
    if (!FINE) { ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.beginPath(); ctx.ellipse(p.x - 0.01, p.y, 0.014, 0.012, 0, 0, Math.PI * 2); ctx.fill(); continue; }
    const lg = ctx.createRadialGradient(p.x, p.y - 0.02, 0, p.x, p.y - 0.02, 0.07);
    lg.addColorStop(0, `rgba(235,248,255,${0.22 + (c.lt ?? 0) * 0.2})`); lg.addColorStop(1, 'rgba(235,248,255,0)');
    ctx.fillStyle = lg; ctx.beginPath(); ctx.arc(p.x, p.y - 0.02, 0.07, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 0.006;
    ctx.beginPath(); ctx.ellipse(p.x, p.y - 0.02, 0.028, 0.022, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath(); ctx.ellipse(p.x - 0.01, p.y, 0.012, 0.01, 0, 0, Math.PI * 2); ctx.fill();
  }
  {
    // tail lamp: a faint red halo in the lens and a glossy highlight, so it reads as a lamp even when unlit
    const t = tailOf(id);
    const rr = Math.max(0.07, t.len * 0.45);
    const tg = ctx.createRadialGradient(t.x, t.y, 0, t.x, t.y, rr);
    tg.addColorStop(0, 'rgba(255,70,50,0.35)'); tg.addColorStop(1, 'rgba(255,40,30,0)');
    ctx.fillStyle = tg; ctx.beginPath(); ctx.ellipse(t.x, t.y, rr, 0.06, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,235,230,0.8)'; ctx.beginPath(); ctx.ellipse(t.x + 0.01, t.y + 0.012, 0.012, 0.006, 0, 0, Math.PI * 2); ctx.fill();
    // 1.16: a lit inner core along the lens, so tail lamps glow a little even with the brakes off
    ctx.fillStyle = 'rgba(255,96,72,0.85)'; ctx.fillRect(t.x - t.len * 0.4, t.y - 0.006, t.len * 0.8, 0.012);
  }
  void fy0; void fy1;
  // 1.17: the race-size pass (outline, lit edges, lower shade, lamps that read) on race sprites and on any car drawn
  // under ~420 device px long (Garage tile, cards, reward previews), where the close-up detail alone turns to mush
  if (!c.detail || drawnLengthPx(ctx, d) < 420) raceFinish(c);

  // headlight bloom
  if (lampOn) {
    const ly = lampY(id);
    for (const u of [0.15, 0.85]) {
      const p = fp(g, u, ly);
      const bl = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 0.28);
      bl.addColorStop(0, `rgba(255,248,220,${0.75 * glow})`); bl.addColorStop(1, 'rgba(255,240,200,0)');
      ctx.fillStyle = bl;
      ctx.beginPath(); ctx.arc(p.x, p.y, 0.28, 0, Math.PI * 2); ctx.fill();
    }
  }
  if (brake) {
    const t = tailOf(id);
    const rx2 = Math.max(0.22, t.len * 0.6);
    const bl = ctx.createRadialGradient(t.x, t.y, 0, t.x, t.y, rx2);
    bl.addColorStop(0, 'rgba(255,60,40,0.8)'); bl.addColorStop(1, 'rgba(255,40,20,0)');
    ctx.fillStyle = bl; ctx.beginPath(); ctx.ellipse(t.x, t.y, rx2, 0.22, 0, 0, Math.PI * 2); ctx.fill();
  }
}

/**
 * The Ardent's open cockpit: a dark tub, a passenger seat, the driver in a helmet, two roll hoops with
 * fairings that run back down the deck, louvres over the engine, dive planes, the centre exit and a rain light.
 */
function ardentCockpit(c: Ctx, topPatch: (x0: number, x1: number, u0: number, u1: number, lift?: number, n?: number) => P[], across: (x: number, u0: number, u1: number, lift?: number) => void, open: boolean) {
  const { ctx, g, paint, trim } = c;
  const D = g.D;
  const accent = c.stripe ?? '#f2efe8';
  const floor = 0.79;
  const P = (x: number, u: number, y: number) => pt(x + D.x * u, y + D.y * u);
  // the tub, with a carbon floor and a padded edge roll
  const tub = (x0: number, x1: number, u0: number, u1: number) => [P(x0, u0, floor), P(x1, u0, floor), P(x1, u1, floor), P(x0, u1, floor)];
  carbon(ctx, tub(1.6, 2.37, 0.07, 0.93), 0.05);
  fillPts(ctx, tub(1.64, 2.33, 0.12, 0.88), 'rgba(5,6,8,0.78)');
  ctx.strokeStyle = '#2a2d33'; ctx.lineWidth = 0.03; path(ctx, tub(1.6, 2.37, 0.07, 0.93)); ctx.stroke();
  void topPatch;
  const seat = (u: number, col: string) => {
    fillPts(ctx, [P(1.62, u - 0.13, floor), P(1.6, u - 0.13, floor + 0.25), P(1.7, u - 0.11, floor + 0.3), P(1.74, u + 0.11, floor + 0.3), P(1.66, u + 0.13, floor + 0.25), P(1.7, u + 0.13, floor)], col);
    ctx.strokeStyle = accent; ctx.lineWidth = 0.018;
    for (const s of [-0.05, 0.05]) { const a = P(1.68, u + s, floor + 0.28), b = P(1.84, u + s * 0.4, floor + 0.04); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
  };
  const hoop = (u: number, far: boolean) => {
    // the fairing behind the hoop tapers back down onto the deck
    const fair = [P(1.56, u - 0.1, 0.9), P(1.55, u - 0.08, 1.12), P(1.42, u, 1.16), P(1.0, u, 0.94), P(0.9, u, 0.9)];
    fillPts(ctx, fair, lit(paint, far ? -0.2 : 0.08 + (c.lt ?? 0) * 0.1));
    ctx.strokeStyle = lit(paint, far ? 0.15 : 0.5); ctx.lineWidth = 0.012;
    ctx.beginPath(); ctx.moveTo(fair[1].x, fair[1].y); ctx.lineTo(fair[2].x, fair[2].y); ctx.lineTo(fair[3].x, fair[3].y); ctx.stroke();
    const a = P(1.56, u - 0.12, 0.88), b = P(1.55, u - 0.1, 1.2), m = P(1.55, u, 1.3), e = P(1.55, u + 0.1, 1.2), f = P(1.56, u + 0.12, 0.88);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const [w, col] of [[0.06, '#0c0d10'], [0.042, far ? '#2b2e34' : '#3d4249'], [0.012, far ? 'rgba(255,255,255,0.15)' : 'rgba(255,255,255,0.55)']] as const) {
      ctx.strokeStyle = col; ctx.lineWidth = w;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.quadraticCurveTo(m.x, m.y, e.x, e.y); ctx.lineTo(f.x, f.y); ctx.stroke();
    }
  };
  hoop(0.7, true);
  seat(0.7, '#2b2f36');
  hoop(0.3, false);
  seat(0.3, '#1b1e23');
  // the driver: shoulders in a dark race suit, arms out to the wheel, a helmet with a stripe and a dark visor
  const hu = 0.3;
  fillPts(ctx, [P(1.66, hu - 0.12, floor), P(1.68, hu - 0.13, floor + 0.17), P(1.8, hu - 0.1, floor + 0.21), P(1.82, hu + 0.1, floor + 0.21), P(1.72, hu + 0.13, floor + 0.17), P(1.74, hu + 0.12, floor)], '#22262d');
  ctx.strokeStyle = '#1a1d22'; ctx.lineWidth = 0.05; ctx.lineCap = 'round';
  const sh = P(1.82, hu - 0.06, floor + 0.17), wh = P(2.18, hu, floor + 0.13);
  ctx.beginPath(); ctx.moveTo(sh.x, sh.y); ctx.lineTo(wh.x - 0.04, wh.y); ctx.stroke();
  ctx.strokeStyle = '#0d0e10'; ctx.lineWidth = 0.025;
  ctx.beginPath(); ctx.ellipse(wh.x, wh.y, 0.025, 0.09, 0.35, 0, Math.PI * 2); ctx.stroke();
  const hc = P(1.82, hu, floor + 0.32);
  const hg = ctx.createRadialGradient(hc.x - 0.03, hc.y + 0.04, 0.01, hc.x, hc.y, 0.13);
  hg.addColorStop(0, '#ffffff'); hg.addColorStop(0.55, '#e7e9ec'); hg.addColorStop(1, '#9aa0a7');
  ctx.fillStyle = hg; ctx.beginPath(); ctx.ellipse(hc.x, hc.y, 0.12, 0.115, 0, 0, Math.PI * 2); ctx.fill();
  ctx.save(); ctx.beginPath(); ctx.ellipse(hc.x, hc.y, 0.12, 0.115, 0, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = paint; ctx.fillRect(hc.x - 0.13, hc.y + 0.02, 0.26, 0.035);
  ctx.fillStyle = trim; ctx.fillRect(hc.x - 0.13, hc.y - 0.12, 0.26, 0.04);
  ctx.restore();
  const vg = ctx.createLinearGradient(0, hc.y + 0.04, 0, hc.y - 0.04);
  vg.addColorStop(0, '#4a5a6c'); vg.addColorStop(0.5, '#0c1218'); vg.addColorStop(1, '#25303c');
  ctx.fillStyle = vg; ctx.beginPath(); ctx.ellipse(hc.x + 0.07, hc.y - 0.005, 0.055, 0.04, -0.15, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.beginPath(); ctx.ellipse(hc.x + 0.06, hc.y + 0.018, 0.02, 0.006, -0.15, 0, Math.PI * 2); ctx.fill();
  if (!open) {
    // louvres across the engine cover between the fairings
    ctx.strokeStyle = 'rgba(6,7,9,0.8)'; ctx.lineWidth = 0.02;
    for (let k = 0; k < 6; k++) across(0.6 + k * 0.1, 0.38, 0.62, 0.003);
  }
  // dive planes off the nose corners, the high centre exit, a rain light and diffuser strakes under the tail
  carbon(ctx, [pt(3.8, 0.34), pt(4.04, 0.39), pt(4.05, 0.36), pt(3.82, 0.31)]);
  const ex = P(-0.04, 0.5, 0.5);
  ctx.fillStyle = '#3a3a3e'; ctx.beginPath(); ctx.roundRect(ex.x - 0.02, ex.y - 0.06, 0.16, 0.12, 0.05); ctx.fill();
  const tg = ctx.createRadialGradient(ex.x, ex.y, 0.005, ex.x, ex.y, 0.06);
  tg.addColorStop(0, '#0a0a0b'); tg.addColorStop(0.55, '#2a1d3c'); tg.addColorStop(0.8, '#b98a4a'); tg.addColorStop(1, '#d9dce0');
  ctx.fillStyle = tg; ctx.beginPath(); ctx.ellipse(ex.x, ex.y, 0.04, 0.058, 0, 0, Math.PI * 2); ctx.fill();
  const rl = P(-0.03, 0.5, 0.22);
  ctx.fillStyle = '#ff2a20'; ctx.fillRect(rl.x - 0.01, rl.y - 0.025, 0.03, 0.05);
  diffuser(ctx, 0.5);
}

function beam(c: Ctx, k: number) {
  const { ctx, g, id } = c;
  const p = fp(g, 0.5, lampY(id));
  const gr = ctx.createLinearGradient(p.x, 0, p.x + 4.5, 0);
  gr.addColorStop(0, `rgba(255,240,200,${0.4 * k})`); gr.addColorStop(1, 'rgba(255,240,200,0)');
  ctx.fillStyle = gr;
  ctx.beginPath(); ctx.moveTo(p.x, p.y + 0.12); ctx.lineTo(p.x + 4.5, p.y + 0.5); ctx.lineTo(p.x + 4.5, -0.1); ctx.lineTo(p.x, p.y - 0.15); ctx.closePath(); ctx.fill();
}

/** Nitro trail per car: exit height(s), length scale and colours (light trails on the hybrids, flames elsewhere).
 *  Owned by the nitro sequence (Redline): `flame` draws it, `nitroExits` gives the exits for the bloom and glow. */
const TRAILS: Record<string, { ys: number[]; len: number; cols: [string, string, string, string]; x0?: number }> = {
  // Ironhorse: twin side-by-side pipes, a long lazy blue flame
  muscle: { ys: [0.25, 0.31], len: 1.15, cols: ['rgba(240,248,255,0.96)', 'rgba(120,190,255,0.9)', 'rgba(255,130,50,0.45)', 'rgba(255,100,40,0)'] },
  // Strata GTR: a centre race exit, short and hot
  gt: { ys: [0.36], len: 0.9, cols: ['rgba(255,250,235,0.98)', 'rgba(255,170,80,0.9)', 'rgba(255,90,40,0.45)', 'rgba(200,50,20,0)'] },
  // Corvo: a rally side exit that spits orange
  rally: { ys: [0.27], len: 0.85, cols: ['rgba(255,250,230,0.96)', 'rgba(255,180,90,0.9)', 'rgba(255,110,40,0.45)', 'rgba(200,60,20,0)'] },
  super: { ys: [0.3], len: 2.2, cols: ['rgba(255,255,255,0.95)', 'rgba(190,140,255,0.9)', 'rgba(255,80,190,0.45)', 'rgba(120,60,255,0)'] },
  proto: { ys: [0.3], len: 2.2, cols: ['rgba(255,255,255,0.95)', 'rgba(90,255,230,0.9)', 'rgba(60,140,255,0.45)', 'rgba(40,90,255,0)'] },
  // Vireo: short, hot blue-white flames out of the high deck exits
  vireo: { ys: [0.98], len: 0.8, x0: 0.32, cols: ['rgba(240,250,255,0.98)', 'rgba(110,170,255,0.9)', 'rgba(255,120,60,0.5)', 'rgba(255,80,30,0)'] },
  // Mako: twin anti-lag fireballs from the quad exits
  mako: { ys: [0.27, 0.3], len: 1.0, cols: ['rgba(255,250,220,0.98)', 'rgba(255,190,60,0.92)', 'rgba(255,90,30,0.5)', 'rgba(200,40,10,0)'] },
  // Sovereign: a long champagne light trail from the hybrid system
  sovereign: { ys: [0.34], len: 2.4, cols: ['rgba(255,255,255,0.95)', 'rgba(255,226,160,0.9)', 'rgba(255,170,90,0.4)', 'rgba(255,200,120,0)'] },
  // Ardent: a short, spitting orange-violet flame from the single high centre exit
  ardent: { ys: [0.52], len: 0.7, x0: -0.06, cols: ['rgba(255,255,236,0.98)', 'rgba(255,170,60,0.92)', 'rgba(170,80,255,0.45)', 'rgba(120,60,255,0)'] },
  // Meridian: twin long blue-white jets from under the long tail
  meridian: { ys: [0.3, 0.36], len: 1.9, cols: ['rgba(245,250,255,0.98)', 'rgba(120,175,255,0.9)', 'rgba(60,110,255,0.4)', 'rgba(40,80,255,0)'] },
  // Tempest: a long electric-cyan light trail (no flame: it has no exhaust)
  tempest: { ys: [0.48], len: 2.8, cols: ['rgba(255,255,255,0.98)', 'rgba(94,242,255,0.92)', 'rgba(120,90,255,0.45)', 'rgba(80,60,255,0)'] },
  ...Object.fromEntries(Object.entries(SIX_ART).map(([id, a]) => [id, a.trail])), // 1.23
};
/** A Perfect boost: every trail shifts to the same gold-white, so it reads at a glance whatever the car. */
const PERFECT_COLS: [string, string, string, string] = ['rgba(255,255,255,1)', 'rgba(255,244,170,0.98)', 'rgba(255,214,94,0.65)', 'rgba(255,190,70,0)'];
const trailOf = (id: string) => TRAILS[id] ?? RIVAL_ART[id]?.trail;
/** 1.18: a Customize flame colour (core, body, tail) as the trail's four stops. */
function flameCols([a, b, t]: [string, string, string]): [string, string, string, string] {
  return [mix(a, a, 0, 0.97), mix(b, b, 0, 0.92), mix(t, t, 0, 0.45), mix(t, t, 0, 0)];
}

/** Canvas points of a car's nitro exits (where the flame or light trail leaves the body), for a car drawn with
 *  drawCar(ctx, id, x, y, w, …). The bloom, road glow and Ready pilot light sit here. */
export function nitroExits(id: CarId | string, x: number, y: number, w: number): { x: number; y: number }[] {
  const tr = trailOf(id), k = w / defFor(id).L, x0 = (tr?.x0 ?? 0) + 0.02;
  return (tr?.ys ?? [0.3]).map((yy) => ({ x: x + x0 * k, y: y - yy * k }));
}

/** Length (car metres) of the nitro flame / light trail at envelope `k` (see flame). */
export function nitroFlameLen(id: CarId | string, k: number, perfect = false): number {
  return (0.6 + 1.2 * Math.max(0, Math.min(1, k))) * (trailOf(id)?.len ?? 1) * (perfect ? 1.4 : 1);
}

/** The nitro flame / light trail. `k` 0..1 is the boost envelope (it grows on ignition and shrinks as the boost
 *  settles); `perfect` lengthens it 40%, thickens it and turns it gold-white. */
function flame(c: Ctx, k: number, phase: number, perfect = false) {
  const { ctx } = c;
  const tr = trailOf(c.id);
  const lvl = Math.max(0, Math.min(1, k));
  const len = nitroFlameLen(c.id, lvl, perfect) + 0.08 * Math.sin(phase * 5) * (tr?.len ?? 1);
  const x0 = (tr?.x0 ?? 0) + 0.02;
  const fl = c.kit?.flame;
  if (isSig(fl) && sigArt(c.id)) { drawSigFlame(ctx, c.id, tr?.ys ?? [0.3], x0, len, lvl, phase, perfect); return; } // 1.18 platinum
  const gr = ctx.createLinearGradient(x0, 0, x0 - len, 0);
  const fc = fl ? FLAME_COLOURS[fl] : undefined; // 1.18 a flame colour from Customize
  const cols = perfect ? PERFECT_COLS : fc ? flameCols(fc) : tr?.cols;
  if (cols) { gr.addColorStop(0, cols[0]); gr.addColorStop(0.2, cols[1]); gr.addColorStop(0.6, cols[2]); gr.addColorStop(1, cols[3]); }
  else { gr.addColorStop(0, 'rgba(255,255,240,0.95)'); gr.addColorStop(0.25, 'rgba(120,205,255,0.9)'); gr.addColorStop(1, 'rgba(255,120,40,0)'); }
  ctx.fillStyle = gr;
  const thick = (0.7 + 0.5 * lvl) * (perfect ? 1.4 : 1);
  ctx.globalAlpha = Math.min(1, 0.35 + lvl);
  (tr?.ys ?? [0.3]).forEach((y, i) => {
    const l = len * (i ? 0.8 + 0.2 * Math.sin(phase * 7) : 1);
    ctx.beginPath(); ctx.moveTo(x0, y + 0.07 * thick); ctx.quadraticCurveTo(x0 - l * 0.5, y + 0.12 * thick, x0 - l, y); ctx.quadraticCurveTo(x0 - l * 0.5, y - 0.1 * thick, x0, y - 0.06 * thick); ctx.closePath(); ctx.fill();
  });
  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------- service bay: engine bay, hood, focus

/** Points along the top planes over the engine, at u across the car (0 near side → 1 far side), dropped by dy. */
function bayEdge(g: Geo, e: EngineDef, u: number, dy = 0, n = 10): P[] {
  const pts: P[] = [];
  for (let k = 0; k <= n; k++) { const x = e.x0 + ((e.x1 - e.x0) * k) / n; pts.push(pt(x + g.D.x * u, topAt(g, x) + g.D.y * u + dy)); }
  return pts;
}
const bayPoly = (g: Geo, e: EngineDef, u0 = 0.05, u1 = 0.95) => [...bayEdge(g, e, u0), ...bayEdge(g, e, u1).reverse()];
const hoodAngle = (e: EngineDef, amount: number) => Math.max(0, Math.min(1, amount)) * (e.mid ? 1.0 : 1.15);

/** The lid (hood / engine cover) rotated open about its hinge: near-edge points at u, in car metres. */
function lidEdge(g: Geo, e: EngineDef, amount: number, u: number): P[] {
  const pts = bayEdge(g, e, 0, 0, 8);
  if (e.mid) pts.reverse(); // mid-engine covers hinge at the cabin end and lift the tail end
  const H = pts[0];
  const a = hoodAngle(e, amount) * (e.mid ? -1 : 1);
  const cs = Math.cos(a), sn = Math.sin(a);
  return pts.map((p) => { const dx = p.x - H.x, dy = p.y - H.y; return pt(H.x + dx * cs - dy * sn + g.D.x * u, H.y + dx * sn + dy * cs + g.D.y * u); });
}

function engineBay(c: Ctx, amount: number) {
  const { ctx, g, id, paint, detail } = c;
  const e = engineFor(id);
  const D = g.D;
  const ty = (x: number) => topAt(g, x);
  const P3 = (x: number, u: number, dy: number) => pt(x + D.x * u, ty(x) + D.y * u + dy);
  const strip = (xa: number, xb: number, u0: number, u1: number, dy: number, fill: string | CanvasGradient, n = 5) => {
    const a: P[] = [], b: P[] = [];
    for (let k = 0; k <= n; k++) { const x = xa + ((xb - xa) * k) / n; a.push(P3(x, u0, dy)); b.push(P3(x, u1, dy)); }
    fillPts(ctx, [...a, ...b.reverse()], fill);
    return a;
  };
  const bay = bayPoly(g, e);
  // the bay: a dark cavity, the far inner fender wall in body colour
  const fl = ctx.createLinearGradient(0, ty(e.x0) + D.y, 0, ty(e.x0) - 0.1);
  fl.addColorStop(0, '#22252b'); fl.addColorStop(1, '#08090b');
  fillPts(ctx, bay, fl);
  ctx.save();
  path(ctx, bay); ctx.clip();
  const far = bayEdge(g, e, 0.95);
  fillPts(ctx, [...far, ...far.map((p) => pt(p.x, p.y - 0.11)).reverse()], lit(paint, -0.38));
  ctx.restore();
  // the engine itself stands proud of the fender line, so it reads in a side view
  const span = e.x1 - e.x0;
  const ea = e.mid ? e.x0 + 0.08 : e.x0 + 0.1, eb = e.mid ? e.x1 - 0.08 : e.x0 + span * 0.72;
  strip(ea - 0.05, eb + 0.05, 0.16, 0.84, -0.02, '#050607');
  const vee = e.kind[0] === 'v';
  const cyl = { i3: 3, i4: 4, i6: 6, v6: 3, v8: 4, v10: 5, v12: 6, e4: 2 }[e.kind];
  const banks = vee ? [0.3, 0.7] : [0.5];
  const bw = vee ? 0.1 : 0.12;
  if (vee) {
    // intake plenum between the banks, with velocity stacks on the big engines
    strip(ea + 0.04, eb - 0.04, 0.41, 0.59, 0.07, '#2c3035');
    strip(ea + 0.04, eb - 0.04, 0.41, 0.41, 0.0, '#2c3035');
    if (e.kind === 'v10' || e.kind === 'v12') {
      for (let k = 0; k < cyl; k++) {
        const x = ea + 0.08 + ((eb - ea - 0.16) * (k + 0.5)) / cyl;
        for (const u of [0.45, 0.55]) { const p = P3(x, u, 0.09); ctx.fillStyle = '#c4c9ce'; ctx.beginPath(); ctx.ellipse(p.x, p.y, 0.028, 0.016, 0, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#121316'; ctx.beginPath(); ctx.ellipse(p.x, p.y, 0.017, 0.009, 0, 0, Math.PI * 2); ctx.fill(); }
      }
    }
  } else strip(ea + 0.05, eb - 0.05, 0.24, 0.34, 0.03, '#3a3e44');
  if (e.kind === 'e4') {
    // four-motor electric: twin rear motor drums with lit end rings, the inverter between them, coolant lines
    for (const u of [0.72, 0.28]) {
      const a = strip(ea, eb, u - 0.13, u - 0.13, -0.02, '#7d858e');
      const top = strip(ea, eb, u - 0.13, u + 0.13, 0.06, '#aeb6bf');
      fillPts(ctx, [...a, ...top.slice().reverse()], '#5b636c');
      strip(ea, eb, u - 0.13, u - 0.04, 0.062, 'rgba(255,255,255,0.35)');
      for (const x of [ea, eb]) { const p = P3(x, u, 0.02); ctx.strokeStyle = e.col; ctx.lineWidth = 0.018; ctx.beginPath(); ctx.ellipse(p.x, p.y, 0.05, 0.075, 0, 0, Math.PI * 2); ctx.stroke(); }
    }
    strip(ea + 0.15, eb - 0.15, 0.42, 0.58, 0.09, '#1f252c');
    strip(ea + 0.15, eb - 0.15, 0.42, 0.44, 0.092, e.col);
    ctx.strokeStyle = e.col; ctx.lineWidth = 0.014; ctx.lineCap = 'round';
    for (const u of [0.38, 0.62]) { const a = P3(ea + 0.05, u, 0.0), b = P3((ea + eb) / 2, u, 0.12), q = P3(eb - 0.05, u, 0.0); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo(b.x, b.y, q.x, q.y); ctx.stroke(); }
  }
  for (const u of e.kind === 'e4' ? [] : banks) {
    // cam covers in the engine's colour, lit along the top edge, coil packs across them
    const lo = strip(ea, eb, u - bw, u - bw, -0.02, e.col);
    const edge = strip(ea, eb, u - bw, u + bw, 0.05, e.col);
    fillPts(ctx, [...lo, ...edge.slice().reverse()], lit(e.col, -0.35));
    strip(ea, eb, u - bw, u - bw * 0.4, 0.05, lit(e.col, 0.3));
    ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 0.012;
    ctx.beginPath(); edge.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.stroke();
    if (detail) for (let k = 0; k < cyl; k++) {
      const x = ea + ((eb - ea) * (k + 0.5)) / cyl, p = P3(x, u, 0.055);
      ctx.fillStyle = '#16181b'; ctx.beginPath(); ctx.ellipse(p.x, p.y, 0.03, 0.022, 0, 0, Math.PI * 2); ctx.fill();
    }
  }
  if ((c.cc ?? 0) >= 2) {
    // concours engine bay: polished cam covers and braided stainless lines
    for (const u of banks) strip(ea + 0.03, eb - 0.03, u - bw * 0.5, u + bw * 0.1, 0.052, 'rgba(255,255,255,0.45)');
    ctx.strokeStyle = '#c9cfd4'; ctx.lineWidth = 0.016; ctx.setLineDash([0.02, 0.012]); ctx.lineCap = 'butt';
    for (const u of [0.18, 0.84]) { const a = P3(ea, u, 0.02), b = P3((ea + eb) / 2, u + 0.04, -0.02), q = P3(eb, u - 0.02, 0.02); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo(b.x, b.y, q.x, q.y); ctx.stroke(); }
    ctx.setLineDash([]);
    for (const u of [0.18, 0.84]) for (const x of [ea, eb]) { const p = P3(x, u + (x === eb ? -0.02 : 0), 0.02); ctx.fillStyle = '#2b7de0'; ctx.beginPath(); ctx.ellipse(p.x, p.y, 0.02, 0.014, 0, 0, Math.PI * 2); ctx.fill(); }
  }
  if (e.turbo) {
    // turbochargers: heat-tinted housings at the hot end of the engine
    const tx = e.mid ? ea - 0.02 : eb + 0.12;
    for (const u of e.turbo > 1 ? [0.82, 0.18] : [0.2]) {
      const p = P3(tx, u, 0.03);
      const tg = ctx.createRadialGradient(p.x - 0.015, p.y + 0.015, 0.005, p.x, p.y, 0.08);
      tg.addColorStop(0, '#f2b066'); tg.addColorStop(0.45, '#a8683c'); tg.addColorStop(1, '#3d3a37');
      ctx.fillStyle = tg; ctx.beginPath(); ctx.ellipse(p.x, p.y, 0.08, 0.06, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#121212'; ctx.beginPath(); ctx.ellipse(p.x, p.y, 0.028, 0.021, 0, 0, Math.PI * 2); ctx.fill();
    }
  }
  if (e.hybrid) {
    // orange high-voltage cables and an inverter box for the hybrid system
    strip(e.mid ? e.x1 - 0.2 : e.x0 + 0.02, e.mid ? e.x1 - 0.05 : e.x0 + 0.16, 0.2, 0.8, -0.02, '#3b4452', 2);
    ctx.strokeStyle = '#ff7a1a'; ctx.lineWidth = 0.02; ctx.lineCap = 'round';
    for (const u of [0.12, 0.88]) { const a = P3(ea, u, -0.03), b = P3((ea + eb) / 2, u + 0.02, -0.05), q = P3(eb, u, -0.03); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo(b.x, b.y, q.x, q.y); ctx.stroke(); }
  }
  if (!e.mid) {
    // radiator across the front of the bay, strut-tower caps either side
    strip(e.x1 - 0.13, e.x1 - 0.03, 0.08, 0.92, -0.03, '#15181b', 2);
    ctx.strokeStyle = 'rgba(120,128,136,0.35)'; ctx.lineWidth = 0.006;
    for (let k = 1; k < 8; k++) { const a = P3(e.x1 - 0.13, 0.08 + k * 0.105, -0.03), b = P3(e.x1 - 0.03, 0.08 + k * 0.105, -0.03); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
  }
  const sx = e.mid ? e.x0 + 0.12 : e.x1 - 0.3;
  for (const u of [0.1, 0.9]) { const p = P3(sx, u, -0.01); ctx.fillStyle = '#8e959c'; ctx.beginPath(); ctx.ellipse(p.x, p.y, 0.05, 0.035, 0, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#4b5056'; ctx.beginPath(); ctx.ellipse(p.x, p.y, 0.02, 0.014, 0, 0, Math.PI * 2); ctx.fill(); }
  if (detail) {
    // fluid caps: oil (yellow) and coolant (blue)
    for (const [u, col, dx] of [[0.5, '#f1c232', 0.1], [0.86, '#3b8fe0', -0.2]] as const) {
      const p = P3(Math.min(e.x1 - 0.05, Math.max(e.x0 + 0.05, (ea + eb) / 2 + dx)), u, -0.005);
      ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(p.x, p.y, 0.025, 0.018, 0, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 0.014; path(ctx, bay); ctx.stroke();

  // the lid, rotated about its hinge: its top (paint, glass or louvres) or its padded underside faces us
  const a = hoodAngle(e, amount) * (e.mid ? -1 : 1);
  const nrm = { x: -Math.sin(a), y: Math.cos(a) };
  const topSide = nrm.x * D.x + nrm.y * D.y > 0;
  const near = lidEdge(g, e, amount, 0.02), farE = lidEdge(g, e, amount, 0.98);
  const lid = [...near, ...farE.slice().reverse()];
  // gas strut from the bay to the lid
  const sp = P3((e.x0 + e.x1) / 2, 0.1, -0.03), lp = lidEdge(g, e, amount, 0.1)[4];
  ctx.strokeStyle = '#a3aab0'; ctx.lineWidth = 0.016; ctx.beginPath(); ctx.moveTo(sp.x, sp.y); ctx.lineTo(lp.x, lp.y); ctx.stroke();
  if (topSide) {
    fillPts(ctx, lid, e.lid === 'glass' ? 'rgba(18,24,30,0.92)' : lit(paint, 0.1 + (c.lt ?? 0) * 0.1));
    if (e.lid) {
      ctx.strokeStyle = e.lid === 'glass' ? 'rgba(200,220,235,0.3)' : 'rgba(0,0,0,0.65)'; ctx.lineWidth = 0.016;
      for (let k = 2; k < near.length - 1; k++) {
        const p0 = lidEdge(g, e, amount, 0.15)[k], p1 = lidEdge(g, e, amount, 0.85)[k];
        ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
      }
    }
  } else {
    fillPts(ctx, lid, '#1a1c20');
    const pad = [...lidEdge(g, e, amount, 0.14).slice(1, -1), ...lidEdge(g, e, amount, 0.86).slice(1, -1).reverse()];
    fillPts(ctx, pad, '#2c2f34');
    ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 0.012;
    for (let k = 2; k < near.length - 1; k += 2) {
      const p0 = lidEdge(g, e, amount, 0.14)[k], p1 = lidEdge(g, e, amount, 0.86)[k];
      ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
    }
  }
  // lid edge thickness in body colour
  ctx.strokeStyle = lit(paint, -0.3); ctx.lineWidth = 0.03; ctx.lineJoin = 'round';
  ctx.beginPath(); near.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.stroke();
}

const FOCUS = '255,196,87';
function glowPath(ctx: CanvasRenderingContext2D, trace: () => void, fill = false) {
  if (fill) { trace(); ctx.fillStyle = `rgba(${FOCUS},0.16)`; ctx.fill(); }
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  for (const [w2, a] of [[0.09, 0.12], [0.05, 0.25], [0.018, 0.95]] as const) {
    trace(); ctx.strokeStyle = `rgba(${FOCUS},${a})`; ctx.lineWidth = w2; ctx.stroke();
  }
}

function focusOverlay(c: Ctx, which: 'engine' | 'wheels' | 'body') {
  const { ctx, g, d, id } = c;
  if (which === 'engine') {
    const e = engineFor(id);
    const bay = bayPoly(g, e, 0, 1);
    glowPath(ctx, () => path(ctx, bay), true);
  } else if (which === 'wheels') {
    for (const wx of [d.rx, d.fx]) glowPath(ctx, () => { ctx.beginPath(); ctx.arc(wx, d.r, d.r * 1.1, 0, Math.PI * 2); }, true);
  } else glowPath(ctx, () => path(ctx, g.out));
}

/** A tappable area on the canvas, in the same pixels as drawCar's x, y, w (top-left origin). */
export interface ServiceZone { x: number; y: number; w: number; h: number }
export interface ServiceZones {
  /** hood / engine cover (includes the raised lid when `hood` > 0) */
  engine: ServiceZone;
  /** the near-side wheels: [rear, front] */
  wheels: [ServiceZone, ServiceZone];
  /** the whole car body (overlaps the others: test engine and wheels first) */
  body: ServiceZone;
}

function boxOf(pts: P[], x: number, y: number, k: number, pad = 0): ServiceZone {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  return { x: x + (x0 - pad) * k, y: y - (y1 + pad) * k, w: (x1 - x0 + 2 * pad) * k, h: (y1 - y0 + 2 * pad) * k };
}

/**
 * Hit boxes of the engine (hood / engine cover), the two near wheels and the body for a car drawn with
 * drawCar(ctx, id, x, y, w, …). Same pixel space as the draw call. Pass the same `hood` amount you draw with so
 * the engine box covers the raised lid.
 */
export function serviceZones(id: CarId | string, x: number, y: number, w: number, hood = 0): ServiceZones {
  const d = defFor(id), g = geometry(id), e = engineFor(id);
  const k = w / d.L;
  const eng = bayPoly(g, e, 0, 1);
  if (hood > 0) eng.push(...lidEdge(g, e, hood, 0), ...lidEdge(g, e, hood, 1));
  const wheelBox = (wx: number) => boxOf([pt(wx - d.r, 0), pt(wx + d.r, 2 * d.r)], x, y, k, 0.04);
  const body = boxOf([...g.out, ...g.out.map((p) => pt(p.x + g.D.x, p.y + g.D.y))], x, y, k);
  return { engine: boxOf(eng, x, y, k, 0.06), wheels: [wheelBox(d.rx), wheelBox(d.fx)], body };
}

/** Which service area is under a point (engine and wheels win over the body), or null. */
export function serviceZoneAt(z: ServiceZones, px: number, py: number): 'engine' | 'wheels' | 'body' | null {
  const inside = (b: ServiceZone) => px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h;
  if (inside(z.engine)) return 'engine';
  if (z.wheels.some(inside)) return 'wheels';
  return inside(z.body) ? 'body' : null;
}

// ---------------------------------------------------------------- cover & silhouette

/** Shapes that stand above the body outline (the Ardent's driver and roll hoops): the dust cover drapes over them. */
const HULL_EXTRA: Record<string, V[]> = {
  ardent: [[0.9, 0.86], [1.5, 1.32, 0.1], [1.98, 1.3, 0.12], [2.2, 0.8]],
};
function hull(c: { ctx: CanvasRenderingContext2D; g: Geo; id?: string }, fill: string, extra = false) {
  const { ctx, g } = c;
  extrude(ctx, g.out, g.tags, g.D, (_n, tag) => (tag === 'b' ? null : fill));
  path(ctx, g.out);
  ctx.fillStyle = fill; ctx.fill();
  path(ctx, g.out, g.D.x, g.D.y); ctx.fill();
  const ex = extra && c.id ? HULL_EXTRA[c.id] : undefined;
  if (ex) {
    const pts = rounded(ex).pts.map((p) => pt(p.x + g.D.x * 0.5, p.y + g.D.y * 0.5));
    extrude(ctx, pts.map((p) => pt(p.x - g.D.x * 0.45, p.y - g.D.y * 0.45)), null, pt(g.D.x * 0.9, g.D.y * 0.9), () => fill);
    fillPts(ctx, pts, fill);
  }
}

function drawCover(ctx: CanvasRenderingContext2D, id: string, amount: number) {
  const g = geometry(id);
  const d = defFor(id);
  const off = (1 - amount) * d.L * 1.3;
  ctx.save();
  ctx.translate(-off, 0.03);
  ctx.globalAlpha = Math.min(1, amount * 1.4);
  const gr = ctx.createLinearGradient(0, 1.5, d.L, 0);
  gr.addColorStop(0, '#7b6a56'); gr.addColorStop(0.5, '#55483a'); gr.addColorStop(1, '#2f271f');
  hull({ ctx, g, id }, '#4d4134', true);
  ctx.save();
  path(ctx, g.out); ctx.clip();
  ctx.fillStyle = gr; ctx.fillRect(-0.2, 0, d.L + 0.6, 1.6);
  ctx.strokeStyle = 'rgba(0,0,0,0.28)'; ctx.lineWidth = 0.05;
  for (let k = 1; k < 7; k++) {
    const fx = (k / 7) * d.L;
    ctx.beginPath(); ctx.moveTo(fx, 1.45); ctx.quadraticCurveTo(fx + 0.15, 0.8, fx - 0.05, 0); ctx.stroke();
  }
  ctx.restore();
  // hem drapes to the ground over the wheels
  ctx.fillStyle = '#3d3329';
  ctx.beginPath(); ctx.moveTo(-0.05, 0.02); ctx.lineTo(d.L + 0.05, 0.02); ctx.lineTo(d.L, d.sill + 0.1); ctx.lineTo(0, d.sill + 0.1); ctx.closePath(); ctx.fill();
  ctx.restore();
}

// ---------------------------------------------------------------- public API

const spriteCache = new Map<string, { back: HTMLCanvasElement; front: HTMLCanvasElement; pad: number; k: number }>();

function setupCtx(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, id: string) {
  const k = w / defFor(id).L;
  ctx.translate(x, y);
  ctx.scale(k, -k);
  return k;
}

/** Paint a consistent car at garage, showroom, reveal, and live race scales. (x, y) is the rear of the car at ground level; w is the car length in px. */
export function drawCar(ctx: CanvasRenderingContext2D, id: CarId | string, x: number, y: number, w: number, o: CarDrawOpts) {
  if (w < 2) return;
  const d = styledDef(id, o.style);
  const g = geometry(id);
  const paint = hexOf(o.paint);
  const trim = hexOf(o.style?.accent ?? o.trim ?? lit(paint, -0.4)); // 1.26 the look's accent colour
  const detail = o.detail ?? w >= 140;
  if (o.cache && !o.silhouette && !o.cover) return drawCached(ctx, id, x, y, w, o, paint, trim);
  ctx.save();
  if (o.pose) applyPose(ctx, x, y, w, d, o.pose);
  setupCtx(ctx, x, y, w, id);
  const hood = Math.max(0, Math.min(1, o.hood ?? 0));
  const c: Ctx = { ctx, id, d, g, paint, trim, stripe: o.livery ?? null, detail, mat: o.style?.material, restore: o.style?.restore ?? 0, liv: o.style?.livery, lt: Math.max(0, Math.min(1, o.light ?? 0)), hood, cc: o.style?.concours ?? 0, kit: o.style?.kit, pulse: o.pulse, tier: o.style?.tier };
  if (o.silhouette) {
    if (o.shadow !== false) { ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(d.L / 2, 0.02, d.L * 0.55, 0.12, 0, 0, Math.PI * 2); ctx.fill(); }
    hull(c, '#0f141b');
    for (const wx of [d.rx, d.fx]) { ctx.fillStyle = '#0f141b'; ctx.beginPath(); ctx.arc(wx, d.r, d.r, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
    return;
  }
  if (o.headlights) beam(c, o.headlights);
  if (o.nitro) flame(c, o.nitro, o.wheelAngle ?? 0, o.nitroPerfect);
  backLayer(c, o.shadow !== false);
  for (const [wx, rear] of [[d.rx, true], [d.fx, false]] as const) wheel(ctx, id, d, wx, rear, o.wheelAngle ?? 0, detail, g.D, 0, o.style?.concours ?? 0);
  frontLayer(c, o.headlights ?? 0, !!o.brake);
  if (hood > 0) engineBay(c, hood);
  if (o.focus) focusOverlay(c, o.focus);
  if (o.cover && o.cover > 0) drawCover(ctx, id, o.cover);
  ctx.restore();
}

function drawCached(ctx: CanvasRenderingContext2D, id: string, x: number, y: number, w: number, o: CarDrawOpts, paint: string, trim: string) {
  const d = styledDef(id, o.style);
  const g = geometry(id);
  // Sprites are rendered at coarse size steps (~12%, rounded up) and drawn scaled down to the exact size,
  // so a zooming race camera reuses a handful of bitmaps instead of rebuilding every car each frame or two.
  const W = Math.max(8, Math.round(2 ** (Math.ceil(Math.log2(Math.max(8, w)) * 6) / 6)));
  const f = w / W;
  const key = [id, paint, trim, o.livery ?? '', W, styleKey(o.style)].join('|');
  let s = spriteCache.get(key);
  if (s) { spriteCache.delete(key); spriteCache.set(key, s); } // most recently used goes last
  else {
    // evict the least recently used sprites only (a full clear made a zooming launch rebuild every car at once)
    while (spriteCache.size >= 96) spriteCache.delete(spriteCache.keys().next().value!);
    const k = W / d.L;
    const pad = Math.ceil(k * 0.6);
    const mk = () => {
      const cv = document.createElement('canvas');
      cv.width = Math.ceil(W + k * g.D.x + pad * 2);
      cv.height = Math.ceil(k * (1.5 + g.D.y) + pad * 2);
      return cv;
    };
    const back = mk(), front = mk();
    const oy = back.height - pad;
    const draw = (cv: HTMLCanvasElement, fn: (c: Ctx) => void) => {
      const cx = cv.getContext('2d')!;
      cx.save(); setupCtx(cx, pad, oy, W, id);
      fn({ ctx: cx, id, d, g, paint, trim, stripe: o.livery ?? null, detail: false, mat: o.style?.material, restore: o.style?.restore ?? 0, liv: o.style?.livery, cc: o.style?.concours ?? 0, kit: o.style?.kit, tier: o.style?.tier });
      cx.restore();
    };
    FINE = false;
    try {
      draw(back, (c) => backLayer(c, o.shadow !== false));
      draw(front, (c) => frontLayer(c, 0, false));
    } finally { FINE = true; }
    s = { back, front, pad, k };
    spriteCache.set(key, s);
  }
  const oy = s.back.height - s.pad;
  const pose = o.pose && (o.pose.pitch || o.pose.stretch || o.pose.lift) ? o.pose : null;
  // the body (both sprite layers, lamps and flame) takes the pose; the wheels stay on the road under it
  const posed = () => { ctx.save(); if (pose) applyPose(ctx, x, y, w, d, pose); };
  const blit = (cv: HTMLCanvasElement) => { posed(); ctx.drawImage(cv, x - s!.pad * f, y - oy * f, cv.width * f, cv.height * f); ctx.restore(); };
  if (o.headlights || o.nitro) {
    posed(); setupCtx(ctx, x, y, w, id);
    const c: Ctx = { ctx, id, d, g, paint, trim, stripe: null, detail: false, restore: 0, kit: o.style?.kit };
    if (o.headlights) beam(c, o.headlights);
    if (o.nitro) flame(c, o.nitro, o.wheelAngle ?? 0, o.nitroPerfect);
    ctx.restore();
  }
  blit(s.back);
  ctx.save(); setupCtx(ctx, x, y, w, id);
  for (const [wx, rear] of [[d.rx, true], [d.fx, false]] as const) {
    // the loaded rear tyre flattens a touch onto the road (launch, nitro)
    const squash = pose && rear ? 1 - pose.load * 0.07 : 1;
    if (squash !== 1) { ctx.save(); ctx.translate(wx, 0); ctx.scale(1 + (1 - squash) * 0.4, squash); ctx.translate(-wx, 0); }
    wheel(ctx, id, d, wx, rear, o.wheelAngle ?? 0, false, g.D, o.blur ?? 0, o.style?.concours ?? 0);
    if (squash !== 1) ctx.restore();
  }
  ctx.restore();
  blit(s.front);
  if (o.headlights || o.brake) {
    posed(); setupCtx(ctx, x, y, w, id);
    const c: Ctx = { ctx, id, d, g, paint, trim, stripe: null, detail: false, restore: 0 };
    frontLayerLightsOnly(c, o.headlights ?? 0, !!o.brake);
    ctx.restore();
  }
}

/** 1.17: pitch the body about mid-wheelbase at axle height, stretch it from the rear axle, lift it (screen space). */
function applyPose(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, d: CarDef, p: CarPose) {
  const k = w / d.L;
  const px = x + ((d.rx + d.fx) / 2) * k, py = y - d.r * k;
  ctx.translate(px, py - p.lift * k);
  ctx.rotate(-p.pitch);
  ctx.translate(-px, -py);
  if (p.stretch) {
    const ax = x + d.rx * k;
    ctx.translate(ax, y); ctx.scale(1 + p.stretch, 1 - p.stretch * 0.45); ctx.translate(-ax, -y);
  }
}

function frontLayerLightsOnly(c: Ctx, glow: number, brake: boolean) {
  const { ctx, g, id } = c;
  if (glow > 0) {
    const ly = lampY(id);
    for (const u of [0.15, 0.85]) {
      const p = fp(g, u, ly);
      ctx.fillStyle = `rgba(255,248,220,${0.6 * glow})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, 0.09, 0, Math.PI * 2); ctx.fill();
    }
  }
  if (brake) {
    const t = tailOf(id);
    ctx.fillStyle = 'rgba(255,60,40,0.35)'; ctx.beginPath(); ctx.ellipse(t.x, t.y, Math.max(0.14, t.len * 0.62), 0.12, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,90,70,0.95)'; ctx.beginPath(); ctx.ellipse(t.x, t.y, Math.max(0.06, t.len * 0.5), 0.045, 0, 0, Math.PI * 2); ctx.fill();
  }
}

export function drawCarCover(ctx: CanvasRenderingContext2D, id: CarId | string, x: number, y: number, w: number, amount: number) {
  if (amount <= 0) return;
  ctx.save(); setupCtx(ctx, x, y, w, id);
  drawCover(ctx, id, amount);
  ctx.restore();
}

export function drawHeadlightBeam(ctx: CanvasRenderingContext2D, id: CarId | string, x: number, y: number, w: number, k: number) {
  if (k <= 0) return;
  ctx.save(); setupCtx(ctx, x, y, w, id);
  beam({ ctx, id, d: defFor(id), g: geometry(id), paint: '#888888', trim: '#888888', stripe: null, detail: false, restore: 0 }, k);
  ctx.restore();
}

/** 1.15: the supercar LED blades' breathing halo, drawn live over a cached car (garage, showroom, Customize).
 *  `amount` 0..1. Same placement as drawCar(ctx, id, x, y, w, …). Does nothing for cars without the supercar look. */
export function drawCarGlow(ctx: CanvasRenderingContext2D, id: CarId | string, x: number, y: number, w: number, paint: string, trim: string, style: CarStyle | undefined, amount: number) {
  if (w < 2 || amount <= 0) return;
  ctx.save(); setupCtx(ctx, x, y, w, id);
  const c: Ctx = { ctx, id, d: styledDef(id, style), g: geometry(id), paint: hexOf(paint), trim: hexOf(trim), stripe: null, detail: false, restore: 0, kit: style?.kit };
  kitGlow(kitCtx(c), anchorsFor(id), amount);
  ctx.restore();
}

/** Trace the near-side body outline (for clipping showroom light sweeps to the paint). */
export function carBodyPath(ctx: CanvasRenderingContext2D, id: CarId | string, x: number, y: number, w: number) {
  const g = geometry(id);
  const k = w / defFor(id).L;
  ctx.beginPath();
  g.out.forEach((p, i) => (i ? ctx.lineTo(x + p.x * k, y - p.y * k) : ctx.moveTo(x + p.x * k, y - p.y * k)));
  ctx.closePath();
}

/** Key points of a car drawn with drawCar(ctx, id, x, y, w, …), in the same pixels: wheel centres and radius, the
 * near headlamp and tail lamp, the nose tip and the roof height. For effects drawn around a car (reveal, title). */
export function carAnchors(id: CarId | string, x: number, y: number, w: number) {
  const d = defFor(id), g = geometry(id), k = w / d.L;
  const P = (p: P) => ({ x: x + p.x * k, y: y - p.y * k });
  let top = 0;
  for (const p of g.out) top = Math.max(top, p.y);
  return {
    rear: { ...P(pt(d.rx, d.r)), r: d.r * k }, front: { ...P(pt(d.fx, d.r)), r: d.r * k },
    lamp: P(fp(g, 0.12, lampY(id))), lampFar: P(fp(g, 0.88, lampY(id))), tail: P(pt(tailOf(id).x, tailOf(id).y)),
    nose: P(pt(d.L, lampY(id))), roofY: y - top * k, sillY: y - d.sill * k, k, depth: { x: g.D.x * k, y: -g.D.y * k },
  };
}

const heroCache = new Map<string, { cv: HTMLCanvasElement; ox: number; oy: number; s: number }>();
/**
 * The cinematic hero car (title screen, big reveals): the detailed car with an extra key light, a soft light sweep
 * travelling nose → tail across the paint (`sweep` 0..1, outside 0..1 = no sweep) and an optional rim light along
 * the roofline and shoulders (`rimLight`: a CSS colour, or a number 0..1 for a cool white). The car itself is
 * cached as a bitmap per id, size, paint and style, so animating `sweep` every frame costs a blit plus one gradient.
 * (x, y) is the rear of the car at ground level, w its length in px — the same as drawCar.
 */
export function drawHeroCar(ctx: CanvasRenderingContext2D, id: CarId | string, x: number, y: number, w: number,
  o: CarDrawOpts & { sweep?: number; rimLight?: string | number }) {
  if (w < 2) return;
  const d = defFor(id), g = geometry(id);
  const m = ctx.getTransform();
  const s = Math.max(1, Math.hypot(m.a, m.b)); // render the cache at the device scale so it stays sharp
  const W = Math.round(w * s);
  const key = [id, o.paint, o.trim ?? '', o.livery ?? '', W, styleKey(o.style), o.light ?? 0.8, o.headlights ?? 0, o.nitro ?? 0].join('|');
  let c = heroCache.get(key);
  if (!c) {
    if (heroCache.size > 4) heroCache.clear();
    const k = W / d.L;
    const cv = document.createElement('canvas');
    const ox = Math.ceil(k * 0.9), oy = Math.ceil(k * (1.7 + g.D.y)) + Math.ceil(k * 0.3);
    cv.width = Math.ceil(W + k * (g.D.x + 1.8)); cv.height = oy + Math.ceil(k * 0.25);
    drawCar(cv.getContext('2d')!, id, ox, oy, W, { detail: true, light: 0.8, ...o, cache: false });
    c = { cv, ox, oy, s };
    heroCache.set(key, c);
  }
  ctx.drawImage(c.cv, x - c.ox / s, y - c.oy / s, c.cv.width / s, c.cv.height / s);
  const sweep = o.sweep ?? -1;
  if (o.rimLight === undefined && !(sweep >= 0 && sweep <= 1)) return;
  ctx.save();
  setupCtx(ctx, x, y, w, id);
  if (sweep >= 0 && sweep <= 1) {
    // the sweep: a slanted band of light clipped to the near side and the top planes
    ctx.save();
    ctx.beginPath();
    g.out.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath();
    g.out.forEach((p, i) => (i ? ctx.lineTo(p.x + g.D.x, p.y + g.D.y) : ctx.moveTo(p.x + g.D.x, p.y + g.D.y))); ctx.closePath();
    ctx.clip('nonzero');
    const cx = d.L + 0.6 - (d.L + 1.4) * sweep;
    const band = ctx.createLinearGradient(cx - 0.6, -0.15, cx + 0.6, 0.45);
    band.addColorStop(0, 'rgba(255,255,255,0)'); band.addColorStop(0.42, 'rgba(255,252,240,0.12)'); band.addColorStop(0.5, 'rgba(255,252,240,0.55)');
    band.addColorStop(0.56, 'rgba(255,252,240,0.16)'); band.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = band; ctx.fillRect(cx - 2, -0.2, 4, 2.2);
    ctx.restore();
  }
  if (o.rimLight !== undefined) {
    const col = typeof o.rimLight === 'string' ? o.rimLight : `rgba(220,238,255,${Math.max(0, Math.min(1, o.rimLight))})`;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const [lw, a] of [[0.06, 0.18], [0.025, 0.45], [0.01, 1]] as const) {
      ctx.strokeStyle = col; ctx.globalAlpha = a; ctx.lineWidth = lw;
      ctx.beginPath();
      for (const { a: p, b } of g.top) { ctx.moveTo(p.x + g.D.x, p.y + g.D.y); ctx.lineTo(b.x + g.D.x, b.y + g.D.y); }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

/** Drop the cached hero bitmaps (the title screen renders a few very large ones once and releases them). */
export function releaseHeroCache() { heroCache.clear(); }

/** Simple helper to size a canvas to its CSS box with a capped pixel ratio. */
export function fitCanvas(c: HTMLCanvasElement, maxDpr = 2): { w: number; h: number; dpr: number } {
  const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
  const r = c.getBoundingClientRect();
  const w = Math.max(1, Math.round(r.width * dpr));
  const h = Math.max(1, Math.round(r.height * dpr));
  if (c.width !== w || c.height !== h) {
    c.width = w;
    c.height = h;
  }
  return { w, h, dpr };
}

/** @internal geometry probe for the art tests */
export const _geometryForTest = (id: string) => geometry(id);
