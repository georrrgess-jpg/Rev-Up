// 1.21 Signature parts: the rules (stats, race hooks, drops, the collection). The parts themselves are data
// (src/data/signature.ts). A signature part is an ordinary Part with `x` set: it keeps a tier and a quality, merges up
// the ladder like any part and keeps its identity when it does (core/board.ts).
//
// Stats: its own contribution is TIER_STAT × quality × `mul` (core/loadout.contributionOn); its `side` percent changes
// apply to the car's final stats while it is fitted; its `race` hooks multiply with Overbuilt's in the race sim
// (core/race.ts). In a stock-class race (a part cap) a signature part runs at the race's tier limit like every part
// but keeps its character — `mul`, `side` and `race` — the same way a Polished part keeps its quality bonus there.
import { bestCap } from './uprate';
import { SIGS, SIG_IDS, SigDef, SigId, StatKey, isSigId } from '../data/signature';
import { Family, SIG_DROP } from '../data/tables';
import { nextRandom } from './rng';
import type { Crate, GameState, Part } from './state';

export const sigOf = (p: Pick<Part, 'x'> | null | undefined): SigDef | null => (p?.x ? SIGS[p.x] ?? null : null);
/** The multiplier on a part's own contribution (1 for a plain part). */
export const sigMul = (p: Pick<Part, 'x'>) => (p.x ? SIGS[p.x]?.mul ?? 1 : 1);

/** Race-sim hooks of the fitted signature parts, multiplied together (1 = no effect). */
export interface SigRace { launch: number; lowPull: number; bog: number }

/** The fitted signature parts' `side` changes as stat multipliers (1 = none). */
export function sigSideMul(equipped: Partial<Record<Family, Part>>): Record<StatKey, number> {
  const m = { top: 1, accel: 1, grip: 1 };
  for (const p of Object.values(equipped)) {
    const d = sigOf(p);
    if (!d?.side) continue;
    for (const k of ['top', 'accel', 'grip'] as StatKey[]) m[k] *= 1 + (d.side[k] ?? 0);
  }
  return m;
}

/** The fitted signature parts' race hooks, or undefined when none has any. */
export function sigRaceOf(equipped: Partial<Record<Family, Part>>): SigRace | undefined {
  let r: SigRace | undefined;
  for (const p of Object.values(equipped)) {
    const d = sigOf(p);
    if (!d?.race) continue;
    r ??= { launch: 1, lowPull: 1, bog: 1 };
    r.launch *= d.race.launch ?? 1;
    r.lowPull *= d.race.lowPull ?? 1;
    r.bog *= d.race.bog ?? 1;
  }
  return r;
}

const pctTxt = (v: number) => {
  const n = Math.round(Math.abs(v) * 1000) / 10;
  return `${v < 0 ? '−' : '+'}${n}%`;
};
const STAT_WORD: Record<StatKey, string> = { top: 'top speed', accel: 'acceleration', grip: 'grip' };
const MUL_WORD: Record<string, string> = { engine: 'engine power', tires: 'tire grip', turbo: 'boost' };

/** The trait in numbers, e.g. "+15% engine power · −2.5% grip". */
export function sigNumbers(x: SigId): string {
  const d = SIGS[x];
  const bits: string[] = [];
  if (Math.abs(d.mul - 1) > 1e-9) bits.push(`${pctTxt(d.mul - 1)} ${MUL_WORD[d.f] ?? 'power'}`);
  for (const k of ['top', 'accel', 'grip'] as StatKey[]) if (d.side?.[k]) bits.push(`${pctTxt(d.side[k]!)} ${STAT_WORD[k]}`);
  const r = d.race;
  if (r?.launch && r.launch !== 1) bits.push(`${pctTxt(r.launch - 1)} launch grip`);
  if (r?.lowPull && r.lowPull !== 1) bits.push(`${pctTxt(r.lowPull - 1)} low-rpm pull`);
  if (r?.bog !== undefined && r.bog !== 1) bits.push(r.bog === 0 ? 'no shift bog' : r.bog < 1 ? `${Math.round((1 - r.bog) * 100)}% less shift bog` : `${Math.round((r.bog - 1) * 100)}% more shift bog`);
  return bits.join(' · ');
}

// ---------------- Drops and the collection ----------------

/** Save field (optional): the signatures found (first drop order), the pity counter, and the drop roll's own seeded
 *  stream (kept apart from the board's rng so the rest of the game rolls exactly as before). */
export interface SigState { found: SigId[]; pity: number; rng: number }

/** Test/dev hook: `off` true stops every drop (null = off only under the zero-luck baseline, board.luck.force 'std');
 *  `force` makes the next eligible crate part that signature. */
export const sigLuck: { off: boolean | null; force: SigId | null } = { off: null, force: null };

export const foundSigs = (s: GameState): SigId[] => (s.sig?.found ?? []).filter(isSigId);
export const hasFound = (s: GameState, x: SigId) => foundSigs(s).includes(x);

/** The highest effective cap among the cars you own. */
export const highestCap = (s: GameState) => bestCap(s); // 1.22 Beyond Ten: effective caps (Uprates count)

/** Signatures that can drop for a family now (entry ≤ your best car's cap). */
export const eligibleSigs = (s: GameState, f: Family): SigDef[] => {
  const cap = highestCap(s);
  return SIG_IDS.map((id) => SIGS[id]).filter((d) => d.f === f && d.entry <= cap);
};

/** A crate whose part is randomly rolled (a printer, race, boss or shop crate whose tier is not fixed). */
export const rollsSig = (c: Crate) => c.kind !== 'catchup' && c.tier === undefined;

function sigStateOf(s: GameState): SigState {
  if (!s.sig) s.sig = { found: [], pity: 0, rng: ((s.raceSeed ^ 0x51a7c0de) >>> 0) || 1 };
  return s.sig;
}

/** Record a signature as found (the collection); returns true when it is new. */
export function markFound(s: GameState, x: SigId): boolean {
  const st = sigStateOf(s);
  if (st.found.includes(x)) return false;
  st.found.push(x);
  return true;
}

export interface SigDrop { x: SigId; t: number; first: boolean; fresh: boolean }

/**
 * Roll a crate part for a signature (core/board.openCrates). Eligible crate parts tick the pity counter; a hit resets
 * it. Returns null for no signature. `first`: the first signature ever; `fresh`: one the collection did not have.
 */
export function rollSigDrop(s: GameState, c: Crate, f: Family, t: number, baseline: boolean): SigDrop | null {
  if (!rollsSig(c)) return null;
  if (sigLuck.off ?? baseline) return null;
  const pool = eligibleSigs(s, f);
  if (!pool.length) return null;
  const st = sigStateOf(s);
  const forced = sigLuck.force && pool.some((d) => d.id === sigLuck.force) ? sigLuck.force : null;
  const r = nextRandom(st);
  st.pity++;
  if (!forced && r >= SIG_DROP.chance && st.pity < (st.found.length ? SIG_DROP.pity : SIG_DROP.firstPity)) return null;
  const fresh = pool.filter((d) => !st.found.includes(d.id));
  const from = fresh.length ? fresh : pool;
  const x = forced ?? from[Math.min(from.length - 1, Math.floor(nextRandom(st) * from.length))].id;
  st.pity = 0;
  const first = st.found.length === 0;
  const isNew = markFound(s, x);
  return { x, t: Math.max(SIG_DROP.minTier, t), first, fresh: isNew };
}

/** Clean the optional save field on load: known ids once each, a finite pity, a uint32 stream. */
export function cleanSig(raw: unknown): SigState | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const g = raw as Partial<SigState>;
  const found = Array.isArray(g.found) ? [...new Set(g.found.filter(isSigId))] : [];
  const pity = Number.isFinite(g.pity) ? Math.max(0, Math.min(SIG_DROP.pity, Math.floor(g.pity!))) : 0;
  const rng = Number.isFinite(g.rng) ? (g.rng! >>> 0) || 1 : 1;
  return { found, pity, rng };
}

/** Strip an unknown or mismatched signature id from a part in place (a damaged save keeps the part, plain). */
export function cleanPartSig(p: unknown) {
  if (!p || typeof p !== 'object' || !('x' in p)) return;
  const q = p as Part;
  if (!isSigId(q.x) || SIGS[q.x].f !== q.f) delete (q as { x?: unknown }).x;
}
