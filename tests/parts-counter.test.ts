// 1.26 Parts Counter: Storage seen from a car (filters, numbers vs fitted, lock reasons), the exact 1-for-1 swap (no
// free tier-ups, no new scrap), stars honoured by every bulk use, the scrap catalog and the pinned part, on the
// midgame `?dev=parts26` save (T8 parts, an Altamar GT that runs T6).
import { describe, expect, it } from 'vitest';
import * as B from '../src/core/board';
import { Game } from '../src/core/game';
import * as SH from '../src/core/shelf';
import * as SU from '../src/core/scrapUse';
import * as I from '../src/core/install';
import { fitted } from '../src/core/install';
import { MemoryKV, decodeSave, encodeSave, saveKey } from '../src/core/save';
import { migrate, type GameState, type Part } from '../src/core/state';
import { SCRAP_VALUE, scrapOrderCost } from '../src/data/tables';
import { applyPreset } from '../src/dev';
import { SIG_IDS } from '../src/data/signature';
import { emptyGame } from './helpers';

const T0 = 1_700_000_000_000;

function boot(s: GameState = emptyGame(), scope = '/pc/') {
  const kv = new MemoryKV();
  s.stats.milestones.firstMerge = T0;
  kv.setItem(saveKey(scope), encodeSave(s));
  const game = new Game(kv, scope, T0);
  return { game, kv, reload: () => new Game(kv, scope, T0 + 60_000) };
}
/** The parts26 midgame save. */
function midgame() {
  const b = boot();
  applyPreset(b.game, 'parts26');
  return b;
}
const stored = (s: GameState, f: string, t: number) => B.shelfParts(s).find((p) => p.f === f && p.t === t)!;
function everyPart(s: GameState): Map<number, Part> {
  const out = new Map<number, Part>();
  for (const p of [...s.board, ...s.tray, ...(s.shelf ?? [])]) if (p) out.set(p.id, p);
  for (const slots of Object.values(s.installed ?? {})) for (const p of Object.values(slots ?? {})) if (p) out.set(p.id, p);
  return out;
}

describe('Parts Counter: Storage seen from a car', () => {
  it('the parts26 save holds T8 parts the Altamar GT (cap T6) cannot run in full', () => {
    const { game } = midgame();
    const s = game.state;
    expect(s.activeCar).toBe('tourer');
    expect(stored(s, 'engine', 8)).toBeTruthy();
    expect(SH.storageFit(s, stored(s, 'engine', 8)).kind).not.toBe('fits');
    expect(SH.lockInfo(s, stored(s, 'engine', 8))?.why).toMatch(/fits up to T6: this runs as T6/);
  });

  it('filters: fits this car, surplus and higher tier, with counts from the same rule as the list', () => {
    const { game } = midgame();
    const s = game.state;
    const c = SH.filterCounts(s, 'tourer');
    expect(c.all).toBe(8);
    expect(c.higher).toBe(3); // T8 Engine, T8 Tires, T7 Turbo
    expect(c.fits).toBe(5);
    expect(c.fits + c.higher).toBe(c.all);
    // surplus: nothing you own gains from it (the T6 Engine upgrades the Altamar GT, the T8s are Overbuilt on it)
    const sur = B.shelfParts(s).filter((p) => SH.inFilter(s, p, 'surplus', 'tourer'));
    expect(sur.some((p) => p.f === 'engine' && p.t === 6)).toBe(false);
    expect(sur.some((p) => p.t === 8)).toBe(false);
    expect(sur.length).toBe(c.surplus);
    for (const p of sur) expect(I.upgradesFor(s, p)).toEqual([]);
    // the T2 Engine upgrades no car you own (every engine slot runs T2 or better): surplus, until it is starred
    const e2 = stored(s, 'engine', 2);
    expect(SH.inFilter(s, e2, 'surplus', 'tourer')).toBe(true);
    game.toggleFavorite(e2.id);
    expect(SH.inFilter(game.state, stored(game.state, 'engine', 2), 'surplus', 'tourer')).toBe(false);
    // seen from the Ironhorse 455 (cap T5) the T6 Engine is higher tier
    expect(SH.inFilter(game.state, stored(game.state, 'engine', 6), 'higher', 'muscle')).toBe(true);
  });

  it('compares a stored part with what is fitted, in numbers, and says Overbuilt / capped honestly', () => {
    const { game } = midgame();
    const s = game.state;
    const six = SH.compareOnCar(s, stored(s, 'engine', 6), 'tourer');
    expect(six.verdict).toBe(1);
    expect(six.text).toMatch(/^\+\d+ mph vs the fitted T5 Engine$/);
    expect(six.capped).toBe(false);
    const eight = SH.compareOnCar(s, stored(s, 'engine', 8), 'tourer');
    expect(eight.capped).toBe(true);
    expect(eight.steps).toBe(2);
    expect(eight.text).toMatch(/runs as T6/);
    const two = SH.compareOnCar(s, stored(s, 'engine', 2), 'tourer');
    expect(two.verdict).toBe(-1);
    expect(two.text).toMatch(/^−\d+ mph/);
    // why it is locked and what opens it: null when it runs in full
    expect(SH.lockInfo(s, stored(s, 'engine', 6), 'tourer')).toBeNull();
    const lock = SH.lockInfo(s, stored(s, 'turbo', 7), 'tourer')!;
    expect(lock.opens.length).toBeGreaterThan(8);
  });
});

describe('Parts Counter: the exact 1-for-1 swap', () => {
  it('T8 Engine → T5 Turbo for the Altamar GT: exact in and out, fitted, scrap change, nothing lost', () => {
    const { game } = midgame();
    const s0 = game.state;
    const eng = stored(s0, 'engine', 8);
    const oldTurbo = fitted(s0, 'tourer').turbo!;
    const pv = SH.exchangePreview(s0, eng.id, 'tourer', 'turbo');
    // T5: the highest the order counter sells here (T6 is the next car's keystone tier, always merged)
    expect(B.orderMaxTier(s0)).toBe(5);
    expect(pv).toMatchObject({ ok: true, tier: 5, value: 256, cost: 64, change: 192, fit: true, better: true });
    expect(pv.line).toBe('T8 Engine → T5 Turbo for the Altamar GT');
    expect(pv.gain).toMatch(/Accel \+/);
    const scrap0 = s0.scrap;
    const n0 = everyPart(s0).size;
    const shelf0 = B.shelfParts(s0).length;
    const ev = game.exchangePart(eng.id, 'tourer', 'turbo');
    expect(ev.some((e) => e.type === 'invalid')).toBe(false);
    const s = game.state;
    expect(fitted(s, 'tourer').turbo).toMatchObject({ f: 'turbo', t: 5, q: 'std' });
    expect(B.shelfParts(s).some((p) => p.id === eng.id)).toBe(false);
    expect(B.shelfParts(s).some((p) => p.id === oldTurbo.id)).toBe(true); // the old turbo takes the engine's place
    expect(B.shelfParts(s)).toHaveLength(shelf0);
    expect(s.scrap).toBe(scrap0 + 192);
    expect(everyPart(s).size).toBe(n0); // one in, one out
  });

  it('gives exactly what recycling the part and placing a scrap order would (no new scrap source)', () => {
    const { game } = midgame();
    const s = structuredClone(game.state);
    const eng = stored(s, 'engine', 8);
    const viaSwap = structuredClone(s);
    SH.exchangePart(viaSwap, eng.id, 'tourer', 'turbo', false);
    // the long way: recycle (shelf part pressed for its value) then a T5 scrap order
    const longWay = structuredClone(s);
    longWay.shelf = B.shelfParts(longWay).filter((p) => p.id !== eng.id);
    longWay.scrap += SCRAP_VALUE[8];
    longWay.scrap -= scrapOrderCost(5);
    expect(viaSwap.scrap).toBe(longWay.scrap);
  });

  it('never tiers up, never pays in a loop, and keeps the output to what the car runs and the counter sells', () => {
    const { game } = midgame();
    const s = game.state;
    for (let t = 1; t <= 15; t++) {
      const out = SH.exchangeTier(s, 'tourer', t);
      expect(out).toBeLessThan(Math.max(t, 1));
      expect(out).toBeLessThanOrEqual(6); // the Altamar GT's cap
      expect(out).toBeLessThanOrEqual(B.orderMaxTier(s));
      if (out) {
        const change = SCRAP_VALUE[t] - scrapOrderCost(out);
        expect(change).toBeGreaterThanOrEqual(0);
        // the part out recycles for at most half of what went in: swapping back and forth only loses value
        expect(SCRAP_VALUE[out] + change).toBeLessThanOrEqual(SCRAP_VALUE[t]);
      }
    }
    const t2 = stored(s, 'engine', 2);
    expect(SH.exchangePreview(s, t2.id, 'muscle', 'turbo').tier).toBe(1);
  });

  it('refuses starred, signature and T1 parts with the reason, and changes nothing', () => {
    const { game } = midgame();
    const eng = stored(game.state, 'engine', 8);
    game.toggleFavorite(eng.id);
    const before = encodeSave(game.state);
    const ev = game.exchangePart(eng.id, 'tourer', 'turbo');
    expect(ev[0]).toMatchObject({ type: 'invalid' });
    expect((ev[0] as { reason: string }).reason).toMatch(/starred/);
    expect(encodeSave(game.state)).toBe(before);
    const s = game.state;
    const sig: Part = { id: s.nextPartId++, f: 'engine', t: 7, q: 'std', x: SIG_IDS[0] };
    s.shelf!.push(sig);
    expect(SH.exchangePreview(s, sig.id, 'tourer', 'turbo').why).toMatch(/one of a kind/);
    const one: Part = { id: s.nextPartId++, f: 'tires', t: 1, q: 'std' };
    s.shelf!.push(one);
    expect(SH.exchangePreview(s, one.id, 'tourer', 'turbo').ok).toBe(false);
  });

  it('a swap that would not beat the fitted part lands in the old part\'s place, not on the car', () => {
    const { game } = midgame();
    const s = game.state;
    const t3 = stored(s, 'turbo', 3);
    const pv = SH.exchangePreview(s, t3.id, 'tourer', 'tires'); // T3 → T2 Tires: worse than the fitted T4
    expect(pv.ok).toBe(true);
    expect(pv.fit).toBe(false);
    const tiresBefore = fitted(s, 'tourer').tires!.id;
    game.exchangePart(t3.id, 'tourer', 'tires');
    expect(fitted(game.state, 'tourer').tires!.id).toBe(tiresBefore);
    expect(B.shelfParts(game.state).some((p) => p.f === 'tires' && p.t === 2 && p.id > t3.id)).toBe(true);
  });

  it('swaps a bench part in its own cell', () => {
    const { game } = midgame();
    const s = game.state;
    const i = s.board.findIndex((p) => p?.f === 'engine' && p.t === 8);
    expect(i).toBeGreaterThanOrEqual(0);
    const id = s.board[i]!.id;
    game.exchangePart(id, 'tourer', 'engine', false);
    expect(game.state.board[i]).toMatchObject({ f: 'engine', t: 5 });
  });
});

describe('Parts Counter: stars and bulk actions', () => {
  it('stored parts can be starred, and starring one keeps the others', () => {
    const { game } = midgame();
    const a = stored(game.state, 'engine', 8);
    const b = stored(game.state, 'tires', 8);
    expect(game.toggleFavorite(a.id)[0]).toMatchObject({ type: 'favorite', on: true });
    game.toggleFavorite(b.id);
    expect(game.state.favorites).toEqual(expect.arrayContaining([a.id, b.id]));
  });

  it('starred and fitted parts are never used by bulk recycling, trades or Pick for me', () => {
    const { game } = midgame();
    const s = game.state;
    const benchT8 = s.board.find((p) => p?.f === 'engine' && p.t === 8)!;
    game.toggleFavorite(benchT8.id);
    const fittedIds = Object.values(game.state.installed!.tourer!).map((p) => p!.id);
    const ev = game.recycleParts([benchT8.id, ...fittedIds]);
    expect(ev[0]).toMatchObject({ type: 'invalid' });
    expect(game.state.board.some((p) => p?.id === benchT8.id)).toBe(true);
    const t8 = stored(game.state, 'tires', 8);
    game.toggleFavorite(t8.id);
    expect(SH.tradePreview(game.state, [t8.id], 'turbo', 5).used).toEqual([]);
    expect(SH.autoTradePick(game.state, 'turbo', 6) ?? []).not.toContain(t8.id);
    const prev = B.recyclePreview(game.state, [benchT8.id, ...fittedIds]);
    expect(prev.count).toBe(0);
    expect(prev.starred).toBe(1);
    expect(prev.fitted).toBe(3);
  });
});

describe('Parts Counter: the scrap catalog and the pinned part', () => {
  it('lists one part per slot at the car\'s tier for the Shop\'s own prices, upgrades first', () => {
    const { game } = midgame();
    const cat = SU.scrapCatalog(game.state, 'tourer');
    expect(cat).toHaveLength(3);
    for (const c of cat) {
      expect(c.tier).toBe(5);
      expect(c.scrap).toBe(scrapOrderCost(5));
      expect(c.cash).toBe(B.orderPrice(game.state, 5));
    }
    // the T4 Turbo and T4 Tires gain; the fitted T5 Engine does not (listed last, not for sale)
    expect(cat.filter((c) => c.better).map((c) => c.family).sort()).toEqual(['tires', 'turbo']);
    expect(cat[2]).toMatchObject({ family: 'engine', better: false });
  });

  it('refuses to buy without the scrap (nothing changes), then buys and fits with the old part stored', () => {
    const { game } = midgame();
    const before = encodeSave(game.state);
    expect(game.buyCatalogPart('tourer', 'turbo', 'scrap')[0]).toMatchObject({ type: 'invalid' });
    expect(encodeSave(game.state)).toBe(before);
    game.transact((d) => { d.scrap = 200; });
    const old = fitted(game.state, 'tourer').turbo!;
    game.buyCatalogPart('tourer', 'turbo', 'scrap');
    expect(game.state.scrap).toBe(200 - 64);
    expect(fitted(game.state, 'tourer').turbo).toMatchObject({ t: 5 });
    expect(B.shelfParts(game.state).some((p) => p.id === old.id)).toBe(true);
    // now the car runs it: no second sale
    expect(game.buyCatalogPart('tourer', 'turbo', 'scrap')[0]).toMatchObject({ type: 'invalid' });
  });

  it('refuses (nothing charged) when the replaced part has nowhere to go', () => {
    const { game } = midgame();
    game.transact((d) => {
      d.scrap = 500;
      while (B.shelfFree(d) > 0) d.shelf!.push({ id: d.nextPartId++, f: 'tires', t: 1, q: 'std' });
      d.board = d.board.map(() => ({ id: d.nextPartId++, f: 'tires', t: 1, q: 'std' }));
      d.tray = d.tray.map(() => ({ id: d.nextPartId++, f: 'tires', t: 1, q: 'std' }));
    });
    const ev = game.buyCatalogPart('tourer', 'tires', 'scrap');
    expect((ev[0] as { reason: string }).reason).toMatch(/Nothing was charged/);
    expect(game.state.scrap).toBe(500);
  });

  it('pins one part, shows how far scrap and cash are, clears when bought, and survives a reload', () => {
    const mg = midgame();
    let game = mg.game;
    const reload = mg.reload;
    game.setPartPin({ car: 'tourer', family: 'turbo' });
    let v = SU.partPinView(game.state)!;
    expect(v.title).toBe('T5 Turbo for the Altamar GT');
    expect(v.ready).toBeNull();
    expect(v.progress).toBe(`40 of 64 scrap · or $900 of $${B.orderPrice(game.state, 5).toLocaleString('en-US')}`);
    const r = reload();
    expect(r.state.partPin).toEqual({ car: 'tourer', family: 'turbo', tier: 5 });
    game = r; // carry on with the reloaded game (the save belongs to it now)
    game.transact((d) => { d.scrap = 70; });
    v = SU.partPinView(game.state)!;
    expect(v.ready).toBe('scrap');
    game.buyCatalogPart('tourer', 'turbo', 'scrap');
    expect(game.state.partPin).toBeNull();
    // pinning the pinned part again unpins it; a part the car already runs can't be pinned
    game.setPartPin({ car: 'tourer', family: 'tires' });
    expect(game.state.partPin).toEqual({ car: 'tourer', family: 'tires', tier: 5 });
    game.setPartPin({ car: 'tourer', family: 'tires' });
    expect(game.state.partPin).toBeNull();
    expect(game.setPartPin({ car: 'tourer', family: 'turbo' })[0]).toMatchObject({ type: 'invalid' });
    expect(game.setPartPin({ car: 'tourer', family: 'engine' })[0]).toMatchObject({ type: 'invalid' });
  });

  it('save: an old save without the pin loads unchanged; a malformed pin or one on a car not owned is dropped', () => {
    const s = emptyGame();
    const raw = JSON.parse(JSON.stringify(s));
    delete raw.partPin;
    const m = migrate(raw)!;
    expect(m).toBeTruthy();
    expect('partPin' in m).toBe(false);
    const ok = migrate({ ...raw, partPin: { car: 'junker', family: 'engine', tier: 2 } })!;
    expect(ok.partPin).toEqual({ car: 'junker', family: 'engine', tier: 2 });
    expect(migrate({ ...raw, partPin: { car: 'tempest', family: 'engine', tier: 2 } })!.partPin).toBeUndefined();
    expect(migrate({ ...raw, partPin: { car: 'junker', family: 'nitro', tier: 2 } })!.partPin).toBeUndefined();
    expect(migrate({ ...raw, partPin: 'x' })!.partPin).toBeUndefined();
    const round = decodeSave(encodeSave(ok))!;
    expect(round.partPin).toEqual({ car: 'junker', family: 'engine', tier: 2 });
  });
});
