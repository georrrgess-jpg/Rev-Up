// Parts Progression: what a part above a car's cap does on that car.
//
// Its primary stat runs at the car's cap tier (core/loadout.contributionOn), so the next car keeps its payoff. On top
// of that it is **Overbuilt**: per tier above the cap (at most OVERBUILT.maxSteps) it adds a modest bonus on a
// different axis from its primary stat (data: OVERBUILT in data/tables.ts; applied in core/race.ts):
//   Engine  pulls harder low in each gear (below the power band)
//   Tires   more launch traction (off the line only)
//   Turbo   a poor shift bogs less (it spools back faster); a clean shift gains nothing from it
// None of it touches a clean shift's pull at the top of the band, so clean shifting still decides races. Off in
// stock-class races (a race's part cap: it limits parts; Tune-ups still count). A rival never has it.
import { CarId, ENABLED_CARS, Family, OVERBUILT, carById } from '../data/tables';
import type { GameState, Part } from './state';
import { partLabel } from './partLabel'; // 1.21 one name per part (signature parts named)

/** Overbuilt steps per family on one car (0 = in-tier or empty slot). */
export interface Overbuilt { engine: number; tires: number; turbo: number }

export const NO_OVERBUILT: Overbuilt = { engine: 0, tires: 0, turbo: 0 };

/** Tiers above the cap that count (0..OVERBUILT.maxSteps). */
export const overSteps = (p: Pick<Part, 't'> | undefined | null, cap: number) => (p ? Math.max(0, Math.min(OVERBUILT.maxSteps, p.t - cap)) : 0);

/** The Overbuilt steps of a set of fitted parts on a car of `cap`. */
export function overbuiltOf(equipped: Partial<Record<Family, Part>>, cap: number): Overbuilt {
  return { engine: overSteps(equipped.engine, cap), tires: overSteps(equipped.tires, cap), turbo: overSteps(equipped.turbo, cap) };
}

export const anyOverbuilt = (o: Overbuilt | undefined) => !!o && (o.engine > 0 || o.tires > 0 || o.turbo > 0);

/** The race multipliers an Overbuilt set gives (1 / 0 = no effect). */
export function overbuiltEffects(o: Overbuilt | undefined) {
  const e = o ?? NO_OVERBUILT;
  return {
    /** × engine pull below the power band */
    lowPull: 1 + OVERBUILT.engineLow * e.engine,
    /** × a poor shift's bog depth */
    bog: Math.max(0, 1 - OVERBUILT.turboBog * e.turbo),
    /** × launch traction */
    launch: 1 + OVERBUILT.tiresLaunch * e.tires,
  };
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

/** The bonus in words for one family at `steps`, e.g. "pulls 8% harder low in each gear". */
export function overbuiltText(f: Family, steps: number): string {
  if (steps <= 0) return '';
  if (f === 'engine') return `pulls ${pct(OVERBUILT.engineLow * steps)} harder low in each gear`;
  if (f === 'tires') return `${pct(OVERBUILT.tiresLaunch * steps)} more launch grip`;
  if (f === 'turbo') return `${pct(OVERBUILT.turboBog * steps)} less bog after a poor shift`;
  return '';
}

/** The earliest car on the ladder that runs this tier at full strength. */
export const fullCarFor = (t: number) => ENABLED_CARS.find((c) => c.cap >= t) ?? ENABLED_CARS[ENABLED_CARS.length - 1];

/** The owned car with the lowest cap that runs this tier at full strength, if any. */
export const ownedFullCar = (s: GameState, t: number) =>
  s.owned.map(carById).filter((c) => c.cap >= t).sort((a, b) => a.cap - b.cap)[0] ?? null;

export interface PartOnCar {
  /** the tier its primary stat runs at on this car */
  runsAs: number;
  full: boolean;
  steps: number;
  /** the Overbuilt bonus in words ('' when none) */
  bonus: string;
  /** the car that runs it in full: one you own first, else the first on the ladder */
  fullOn: { id: CarId; model: string; owned: boolean } | null;
  /** one line: "T8 Engine · on the Ironhorse 455: runs as T5 + Overbuilt +3 (…) · full T8 on the Corvo Rally" */
  line: string;
  /** short: "runs as T5 + Overbuilt +3 · full on the Corvo Rally" (hint lines) */
  short: string;
  /** one line: why it's limited, "Ironhorse 455 fits up to T5 — the Altamar GT fits T6, the Corvo Rally T8" */
  why: string;
}

/** What a part does on a car, in the player's words (Fit view, picked-up part bar, shelf, spares). */
export function partOnCar(s: GameState, part: Pick<Part, 'f' | 't'> & Partial<Pick<Part, 'x'>>, car: CarId = s.activeCar, partCap?: number): PartOnCar {
  const cls = carById(car);
  const cap = Math.min(cls.cap, partCap ?? Infinity);
  const name = partLabel(part);
  const short = cls.model;
  if (part.t <= cap) return { runsAs: part.t, full: true, steps: 0, bonus: '', fullOn: { id: car, model: cls.model, owned: s.owned.includes(car) }, line: `${name} · full strength on the ${short}`, short: 'full strength here', why: '' };
  // stock-class races run every part at the race's limit, with no bonus
  const steps = partCap ? 0 : overSteps(part, cap);
  const bonus = overbuiltText(part.f, steps);
  const mine = ownedFullCar(s, part.t);
  const first = fullCarFor(part.t);
  const fullOn = mine ? { id: mine.id, model: mine.model, owned: true } : { id: first.id, model: first.model, owned: false };
  const line = `${name} · on the ${short}: runs as T${cap}${steps ? ` + Overbuilt +${steps} (${bonus})` : ''} · full T${part.t} on ${fullOn.owned ? 'your' : 'the'} ${fullOn.model}`;
  const brief = `runs as T${cap}${steps ? ` + Overbuilt +${steps}` : ''} · full on ${fullOn.owned ? 'your' : 'the'} ${fullOn.model}`;
  return { runsAs: cap, full: false, steps, bonus, fullOn, line, short: brief, why: capLadder(car, part.t) };
}

/** "Ironhorse 455 fits up to T5 — the Altamar GT fits T6, the Corvo Rally T8": the next caps up to the part's tier. */
export function capLadder(car: CarId, t: number): string {
  const cls = carById(car);
  const i = ENABLED_CARS.findIndex((c) => c.id === car);
  const steps: string[] = [];
  let best = cls.cap;
  for (const c of ENABLED_CARS.slice(i + 1)) {
    if (c.earnedBy || c.cap <= best) continue;
    best = c.cap;
    steps.push(`the ${c.model} T${c.cap}`);
    if (c.cap >= t) break;
  }
  if (!steps.length) return `${cls.model} fits up to T${cls.cap}`;
  steps[0] = steps[0].replace(/ T(\d+)$/, ' fits T$1');
  return `${cls.model} fits up to T${cls.cap} — ${steps.join(', ')}`;
}
