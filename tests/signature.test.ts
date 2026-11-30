// 1.21 Signature parts: stats (mul, side, race hooks), merges that keep identity, crate drops with a pity counter and
// eligibility, save round-trips (board, rack, Parts Storage, fitted) and labels.
import { afterEach, describe, expect, it } from 'vitest';
import * as B from '../src/core/board';
import { Game } from '../src/core/game';
import { computeLoadout, contributionOn, fitScore } from '../src/core/loadout';
import { partLabel } from '../src/core/partLabel';
import { MemoryKV, encodeSave, saveKey } from '../src/core/save';
import { eligibleSigs, rollSigDrop, sigLuck, sigNumbers, sigRaceOf } from '../src/core/signature';
import { migrate, validateState, type GameState, type Part } from '../src/core/state';
import { SIGS, SIG_IDS, type SigId } from '../src/data/signature';
import { QUALITY_BONUS, SIG_DROP, TIER_STAT } from '../src/data/tables';
import { at, emptyGame, put } from './helpers';

const T0 = 1_700_000_000_000;
afterEach(() => { sigLuck.off = null; sigLuck.force = null; B.luck.force = null; });

const sigPut = (s: GameState, r: number, c: number, x: SigId, t: number, q: Part['q'] = 'std'): Part => {
  const p: Part = { id: s.nextPartId++, f: SIGS[x].f, t, q, x };
  s.board[r * s.cols + c] = p;
  return p;
};
const fitAll = (s: GameState, car: GameState['activeCar'], parts: Part[]) => {
  s.installed = { [car]: Object.fromEntries(parts.map((p) => [p.f, p])) };
};

describe('signature stats', () => {
  it('multiplies the part contribution by mul (with quality), also at a car cap', () => {
    const p: Part = { id: 1, f: 'engine', t: 6, q: 'polished', x: 'bastion8' };
    expect(contributionOn(p, 10)).toBeCloseTo(TIER_STAT[6] * QUALITY_BONUS * SIGS.bastion8.mul, 9);
    expect(contributionOn(p, 4)).toBeCloseTo(TIER_STAT[4] * QUALITY_BONUS * SIGS.bastion8.mul, 9);
    const plain: Part = { id: 2, f: 'engine', t: 6, q: 'polished' };
    expect(fitScore(p, 6)).toBeGreaterThan(fitScore(plain, 6));
  });

  it('applies side changes to the final stats and race hooks while fitted', () => {
    const s = emptyGame(); s.owned = ['junker', 'beater', 'hothatch', 'muscle', 'tourer']; s.activeCar = 'tourer';
    const plain = [{ id: 1, f: 'engine', t: 6, q: 'std' }, { id: 2, f: 'tires', t: 6, q: 'std' }, { id: 3, f: 'turbo', t: 6, q: 'std' }] as Part[];
    fitAll(s, 'tourer', plain);
    const a = computeLoadout(s, 'tourer').stats;
    fitAll(s, 'tourer', [{ ...plain[0], x: 'bastion8' }, plain[1], plain[2]]);
    const b = computeLoadout(s, 'tourer').stats;
    expect(b.top).toBeGreaterThan(a.top);
    expect(b.grip / a.grip).toBeCloseTo(1 + SIGS.bastion8.side!.grip!, 9);
    expect(b.sig).toBeUndefined(); // Bastion has no race hooks
    fitAll(s, 'tourer', [{ ...plain[0], x: 'kiln6' }, { ...plain[1], x: 'talon' }, { ...plain[2], x: 'hornet' }]);
    const c = computeLoadout(s, 'tourer').stats;
    expect(c.sig).toEqual({ launch: SIGS.kiln6.race!.launch! * SIGS.talon.race!.launch!, lowPull: SIGS.kiln6.race!.lowPull!, bog: SIGS.hornet.race!.bog! });
    // a stock-class race keeps the character (mul at the cap tier, side, race hooks)
    const st = computeLoadout(s, 'tourer', undefined, 4).stats;
    expect(st.sig).toEqual(c.sig);
    expect(sigRaceOf({})).toBeUndefined();
  });

  it('describes every trait in numbers', () => {
    expect(sigNumbers('bastion8')).toBe('+22% engine power · −0.5% grip');
    for (const x of SIG_IDS) expect(sigNumbers(x).length).toBeGreaterThan(5);
  });
});

describe('signature merges keep identity', () => {
  it('same signature → that signature one tier up; plain feeds a signature either way round', () => {
    B.luck.force = 'std';
    for (const [ax, bx] of [['kiln6', 'kiln6'], ['kiln6', undefined], [undefined, 'kiln6']] as const) {
      const s = emptyGame();
      const a = ax ? sigPut(s, 0, 0, ax, 4) : put(s, 0, 0, 'engine', 4);
      const b = bx ? sigPut(s, 0, 2, bx, 4) : put(s, 0, 2, 'engine', 4);
      expect(B.canFuse(a, b)).toBe(true);
      expect(B.mergePreview(s, at(s, 0, 0), at(s, 0, 2))).toMatchObject({ tier: 5, x: 'kiln6' });
      const ev = B.moveOrFuse(s, at(s, 0, 0), at(s, 0, 2), T0);
      expect(ev.find((e) => e.type === 'fuse')).toMatchObject({ x: 'kiln6', tier: 5 });
      expect(s.board[2]).toMatchObject({ f: 'engine', t: 5, x: 'kiln6' });
    }
  });

  it('a Mint roll still skips a tier and keeps the signature', () => {
    B.luck.force = 'mint';
    const s = emptyGame();
    sigPut(s, 0, 0, 'typhoon', 3); put(s, 0, 2, 'turbo', 3);
    B.moveOrFuse(s, at(s, 0, 0), at(s, 0, 2), T0);
    expect(s.board[2]).toMatchObject({ t: 5, q: 'mint', x: 'typhoon' });
  });

  it('two different signatures are refused with a clear reason, never silently', () => {
    const s = emptyGame();
    const a = sigPut(s, 0, 0, 'vesper13', 5); const b = sigPut(s, 0, 1, 'bastion8', 5);
    expect(B.canFuse(a, b)).toBe(false);
    expect(B.mergeBlocker(a, b)).toMatch(/different signature parts never merge/i);
    const ev = B.moveOrFuse(s, at(s, 0, 0), at(s, 0, 1), T0);
    expect(ev).toEqual([{ type: 'invalid', reason: B.mergeBlocker(a, b) }]);
    expect(s.board[0]).toBe(a); expect(s.board[1]).toBe(b);
    expect(B.hasAnyPair(s)).toBe(false);
    expect(B.mergePreview(s, at(s, 0, 0), at(s, 0, 1))).toBeNull();
  });

  it('cascades stop at a different signature and pick one up from a plain start', () => {
    B.luck.force = 'std';
    const s = emptyGame();
    // a plain T3 pair merges into (0,1); its neighbours: a kiln6 T4 below, a vesper13 T5 to the right
    put(s, 0, 0, 'engine', 3); put(s, 0, 1, 'engine', 3);
    sigPut(s, 1, 1, 'kiln6', 4); sigPut(s, 0, 2, 'vesper13', 5);
    const pv = B.mergePreview(s, at(s, 0, 0), at(s, 0, 1));
    expect(pv).toMatchObject({ tier: 5, chain: 2, x: 'kiln6' });
    B.moveOrFuse(s, at(s, 0, 0), at(s, 0, 1), T0);
    expect(s.board[1]).toMatchObject({ t: 5, x: 'kiln6' });
    expect(s.board[2]).toMatchObject({ t: 5, x: 'vesper13' }); // never consumed into a different signature
  });

  it('Merge All never consumes a signature into a different one, and feeds plain parts in', () => {
    B.luck.force = 'std';
    const s = emptyGame();
    sigPut(s, 0, 0, 'graphite', 3); sigPut(s, 2, 2, 'mistral', 4); sigPut(s, 4, 4, 'talon', 5);
    put(s, 3, 0, 'tires', 3);
    B.mergeAll(s);
    const tires = B.allParts(s).filter((p) => p.f === 'tires');
    expect(tires.map((p) => p.x).sort()).toEqual(['graphite', 'mistral', 'talon']);
    expect(tires.find((p) => p.x === 'graphite')!.t).toBe(4);
    expect(B.hasAnyPair(s)).toBe(false);
    // the same signature twice is a pair
    const s2 = emptyGame(); sigPut(s2, 0, 0, 'nova', 6); sigPut(s2, 3, 3, 'nova', 6);
    expect(B.hasAnyPair(s2)).toBe(true);
    B.mergeAll(s2);
    expect(B.allParts(s2)).toEqual([expect.objectContaining({ t: 7, x: 'nova' })]);
  });
});

describe('signature drops', () => {
  const eligible = (seed = 3) => {
    const s = emptyGame(seed); s.owned = ['junker', 'beater']; s.stats.milestones.firstMerge = 1;
    return s;
  };

  it('needs a car whose cap reaches the entry tier; prefers unfound ones', () => {
    const s = eligible();
    expect(eligibleSigs(s, 'engine').map((d) => d.id)).toEqual(['kiln6']);
    s.owned = ['junker'];
    expect(eligibleSigs(s, 'engine')).toEqual([]);
    expect(rollSigDrop(s, { kind: 'std', source: 'printer' }, 'engine', 2, false)).toBeNull();
    expect(s.sig).toBeUndefined(); // no counting until something can drop
    s.owned = ['junker', 'beater', 'hothatch', 'muscle', 'tourer', 'rally'];
    s.sig = { found: ['kiln6', 'vesper13', 'bastion8', 'halo6'], pity: SIG_DROP.pity - 1, rng: 9 };
    expect(rollSigDrop(s, { kind: 'std', source: 'printer' }, 'engine', 1, false)).toMatchObject({ x: 'aurora12', t: SIG_DROP.minTier, fresh: true, first: false });
  });

  it('only rolled crate parts can drop one (not orders, catch-ups or fixed rewards)', () => {
    const s = eligible(); s.sig = { found: [], pity: SIG_DROP.pity - 1, rng: 1 };
    expect(rollSigDrop(s, { kind: 'targeted', family: 'engine', tier: 3, source: 'shop' }, 'engine', 3, false)).toBeNull();
    expect(rollSigDrop(s, { kind: 'catchup', family: 'engine', tier: 3, source: 'catchup' }, 'engine', 3, false)).toBeNull();
    expect(rollSigDrop(s, { kind: 'targeted', family: 'tires', source: 'race' }, 'tires', 3, false)).toMatchObject({ x: 'graphite', first: true });
  });

  it('the pity counter guarantees one within SIG_DROP.pity eligible crate parts, at about the base rate', () => {
    let hits = 0, rolls = 0, worst = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const s = eligible(seed);
      let since = 0;
      for (let k = 0; k < 400; k++) {
        rolls++; since++;
        const d = rollSigDrop(s, { kind: 'std', source: 'printer' }, 'turbo', 2, false);
        if (d) { hits++; worst = Math.max(worst, since); since = 0; }
      }
    }
    expect(worst).toBeLessThanOrEqual(SIG_DROP.pity);
    const rate = hits / rolls;
    // the base chance plus the pity floor
    expect(rate).toBeGreaterThan(SIG_DROP.chance);
    expect(rate).toBeLessThan(SIG_DROP.chance * 2.2);
  });

  it('a crate drop places the part with x, records the find and emits the reveal event; off under baseline luck', () => {
    const s = eligible(); s.sig = { found: [], pity: SIG_DROP.pity - 1, rng: 1 };
    s.crates = [{ kind: 'std', source: 'printer' }];
    const ev = B.openCrates(s);
    const drop = ev.find((e) => e.type === 'sigDrop');
    expect(drop).toMatchObject({ first: true, fresh: true });
    const placed = ev.find((e) => e.type === 'place')!;
    expect(placed).toMatchObject({ x: (drop as { x: SigId }).x });
    expect(B.allParts(s).find((p) => p.x)!.t).toBeGreaterThanOrEqual(SIG_DROP.minTier);
    expect(s.sig!.found).toEqual([(drop as { x: SigId }).x]);
    expect(s.sig!.pity).toBe(0);
    // baseline luck (every roll Standard): no drops at all, and the board rng is untouched by the signature roll
    const a = eligible(5), b = eligible(5);
    a.sig = { found: [], pity: SIG_DROP.pity - 1, rng: 1 };
    B.luck.force = 'std';
    a.crates = [{ kind: 'std', source: 'printer' }]; b.crates = [{ kind: 'std', source: 'printer' }];
    B.openCrates(a); B.openCrates(b);
    expect(B.allParts(a).some((p) => p.x)).toBe(false);
    expect(a.rng).toBe(b.rng);
  });
});

describe('signature saves', () => {
  it('round-trips signature parts on the board, rack, Parts Storage and a car, plus the collection', () => {
    const s = emptyGame(); s.owned = ['junker', 'beater']; s.stats.milestones.firstMerge = T0;
    sigPut(s, 0, 0, 'kiln6', 3);
    s.tray[0] = { id: s.nextPartId++, f: 'tires', t: 3, q: 'polished', x: 'graphite' };
    s.shelf = [{ id: s.nextPartId++, f: 'turbo', t: 4, q: 'mint', x: 'hornet' }, { id: s.nextPartId++, f: 'turbo', t: 2, q: 'std' }];
    s.installed = { beater: { engine: { id: s.nextPartId++, f: 'engine', t: 3, q: 'std', x: 'kiln6' } } };
    s.sig = { found: ['kiln6', 'graphite', 'hornet'], pity: 7, rng: 123 };
    const kv = new MemoryKV();
    kv.setItem(saveKey('/sg/'), encodeSave(s));
    const g = new Game(kv, '/sg/', T0);
    g.saveNow(T0 + 10);
    const r = new Game(kv, '/sg/', T0 + 60_000).state;
    expect(r.board[0]).toMatchObject({ x: 'kiln6' });
    expect(r.tray[0]).toMatchObject({ x: 'graphite', q: 'polished' });
    expect(r.shelf![0]).toMatchObject({ x: 'hornet', q: 'mint' });
    expect(r.shelf![1]!.x).toBeUndefined();
    expect('x' in r.shelf![1]!).toBe(false);
    expect(r.installed.beater!.engine).toMatchObject({ x: 'kiln6' });
    expect(r.sig).toEqual({ found: ['kiln6', 'graphite', 'hornet'], pity: 7, rng: 123 });
  });

  it('strips an invalid signature id (keeps the part) and loads old saves unchanged', () => {
    const s = emptyGame();
    const raw = JSON.parse(JSON.stringify(s)) as GameState;
    raw.board[0] = { id: raw.nextPartId++, f: 'engine', t: 3, q: 'std', x: 'nope' as SigId };
    raw.board[1] = { id: raw.nextPartId++, f: 'tires', t: 3, q: 'std', x: 'kiln6' }; // kiln6 is an Engine
    raw.shelf = [{ id: raw.nextPartId++, f: 'turbo', t: 2, q: 'std', x: 'zzz' as SigId }];
    (raw as unknown as { sig: unknown }).sig = { found: ['kiln6', 'bad', 'kiln6'], pity: 'x' };
    const m = migrate(raw)!;
    expect(m).not.toBeNull();
    expect(validateState(m)).toEqual([]);
    expect(m.board[0]).toEqual({ id: raw.board[0]!.id, f: 'engine', t: 3, q: 'std' });
    expect(m.board[1]!.x).toBeUndefined();
    expect(m.shelf![0]!.x).toBeUndefined();
    expect(m.sig).toEqual({ found: ['kiln6'], pity: 0, rng: 1 });
    // an old save has no signature field and gets none
    const old = migrate(JSON.parse(JSON.stringify(emptyGame())))!;
    expect(old.sig).toBeUndefined();
    expect(old.board.every((p) => !p || !('x' in p))).toBe(true);
  });
});

describe('signature labels', () => {
  it('names a signature part everywhere', () => {
    expect(partLabel({ f: 'engine', t: 6, q: 'std', x: 'bastion8' })).toBe('T6 Bastion Big-Block V8');
    expect(partLabel({ f: 'engine', t: 6, q: 'mint', x: 'bastion8' }, 'dot')).toBe('T6 Bastion Big-Block V8 · Mint');
    expect(partLabel({ f: 'tires', t: 4, q: 'polished' }, 'paren')).toBe('T4 Tires (Polished)');
    expect(partLabel({ f: 'turbo', t: 2, q: 'std' }, 'comma')).toBe('T2 Turbo');
    const s = emptyGame();
    const p = sigPut(s, 0, 0, 'silica', 6);
    s.favorites = [p.id];
    expect(B.scrapPart(s, at(s, 0, 0))).toEqual([{ type: 'invalid', reason: 'Your T6 Silica Track Slick is starred to keep — unstar it to recycle it' }]);
  });
});
