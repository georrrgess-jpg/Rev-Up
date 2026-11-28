// Parts Progression: the fourth-car save with merges run ahead (dev preset `t8ironhorse`): the Ironhorse 455 (cap T5)
// on its T5 build, a T8 Engine on the bench, a T8 Tires and a T7 Turbo on the Parts Shelf. Fitting the T8s changes the
// real build (Overbuilt), measured on the same event, seed and nitro / shift policy; the save keeps every part where
// it is; shelf fitting never creates or loses a part, cash or scrap; and no exchange route makes value from T1–T10.
import { describe, expect, it } from 'vitest';
import * as B from '../src/core/board';
import { Game } from '../src/core/game';
import { allParts } from '../src/core/board';
import { installedParts, locatePart, recommendedFit } from '../src/core/install';
import { computeLoadout } from '../src/core/loadout';
import { partOnCar } from '../src/core/overbuilt';
import { RaceSim, ShiftPolicy } from '../src/core/race';
import { MemoryKV, loadGame } from '../src/core/save';
import * as SH from '../src/core/shelf';
import type { GameState, Part } from '../src/core/state';
import { mph } from '../src/core/units';
import { ACTIVE_FAMILIES, Family, SCRAP_VALUE, carById, scrapOrderCost } from '../src/data/tables';
import { applyPreset } from '../src/dev';
import { emptyGame } from './helpers';

const NOW = 1_700_000_000_000;
const EVENT = 'cliff-esses'; // round 2 of the Coastal Crown: the Ironhorse's race toward the Altamar GT

function preset() {
  const kv = new MemoryKV();
  const g = new Game(kv, '/test/', NOW, undefined);
  applyPreset(g, 't8ironhorse');
  return { kv, g };
}

/** One live race of the event on the active car's build (fixed seed; Perfect nitro; the given shifting). */
function raceNow(g: Game, shift: ShiftPolicy) {
  const s = structuredClone(g.state);
  const lo = computeLoadout(s, s.activeCar);
  const sim = new RaceSim({ eventId: EVENT, seed: 4242, player: { name: 'p', car: s.activeCar, stats: lo.stats, paint: '#fff' }, nitroCharges: 2, shift, rivalShift: 'clean', analysis: false });
  while (!sim.done) {
    if (sim.charges > 0 && sim.player.nitroLeft <= 0 && sim.player.finishTime === null) {
      const { active } = sim.windowState();
      if (active && !sim.usedWindows.has(active.segIndex)) sim.tapNitro();
    }
    sim.step();
  }
  const o = sim.outcome();
  return { time: o.playerTime!, place: o.place, stats: lo.stats };
}

const fmtStats = (st: ReturnType<typeof computeLoadout>['stats']) =>
  `${mph(st.top)} mph, accel ${st.accel.toFixed(2)}, grip ${st.grip.toFixed(3)}${st.over ? `, Overbuilt E+${st.over.engine} G+${st.over.tires} T+${st.over.turbo}` : ''}`;

const partIds = (s: GameState) => [...allParts(s), ...SH.shelfParts(s), ...installedParts(s)].map((p) => p.id).sort((a, b) => a - b);

describe('Parts Progression: the fourth car with a T8 part', () => {
  it('says what the T8 Engine does on the Ironhorse before fitting, and recommends it', () => {
    const { g } = preset();
    const s = g.state;
    const eng = allParts(s).find((p) => p.f === 'engine' && p.t === 8)!;
    const v = partOnCar(s, eng, 'muscle');
    console.log(`${v.line}\n${v.why}\n${SH.capGoal(s)?.text}`);
    expect(v.line).toBe('T8 Engine · on the Ironhorse 455: runs as T5 + Overbuilt +3 (pulls 6% harder low in each gear) · full T8 on the Corvo Rally');
    expect(v.why).toBe('Ironhorse 455 fits up to T5 — the Altamar GT fits T6, the Lumen RS T7, the Corvo Rally T8');
    expect(SH.capGoal(s)?.car.id).toBe('tourer');
    // the one-tap recommended fit takes the T8 from the bench (the shelf parts wait until you fit them)
    expect(recommendedFit(s, 'muscle').engine?.part.id).toBe(eng.id);
  });

  it('fitting the T8s changes the real build: same event, seed and policy, before → after; the save keeps it', () => {
    const { kv, g } = preset();
    const lines = [`${carById('muscle').model} on ${EVENT} (seed 4242, Perfect nitro, clean rivals)`];
    const before = { clean: raceNow(g, 'clean'), ordinary: raceNow(g, 'ordinary') };
    const s0 = g.state;
    const eng = allParts(s0).find((p) => p.f === 'engine' && p.t === 8)!;
    const tires = SH.shelfParts(s0).find((p) => p.f === 'tires' && p.t === 8)!;
    const turbo = SH.shelfParts(s0).find((p) => p.f === 'turbo' && p.t === 7)!;
    const oldEngine = s0.installed.muscle!.engine!, oldTires = s0.installed.muscle!.tires!;
    const ids0 = partIds(s0);
    const cash0 = s0.cash, scrap0 = s0.scrap;
    g.fitRecommended('muscle', NOW + 1000); // the T8 Engine from the bench (the T6 Turbo pair waits to be merged)
    g.fitFromShelf(tires.id, 'muscle', NOW + 2000); // the T8 Tires from the shelf; the T5 Tires go onto the shelf
    const after = { clean: raceNow(g, 'clean'), ordinary: raceNow(g, 'ordinary') };
    for (const k of ['clean', 'ordinary'] as const) lines.push(`  ${k.padEnd(8)} T5/T5/T5 ${before[k].time.toFixed(2)} s P${before[k].place} → T8/T8/T5 ${after[k].time.toFixed(2)} s P${after[k].place} (${(after[k].time - before[k].time).toFixed(2)} s)`);
    lines.push(`  stats before: ${fmtStats(before.clean.stats)}`, `  stats after:  ${fmtStats(after.clean.stats)}`);
    console.log(lines.join('\n'));
    expect(after.clean.stats.top).toBeCloseTo(before.clean.stats.top, 9); // the primary stats stay at the T5 cap
    expect(after.clean.stats.grip).toBeCloseTo(before.clean.stats.grip, 9);
    expect(after.clean.stats.over).toEqual({ engine: 3, tires: 3, turbo: 0 });
    expect(after.clean.time).toBeLessThan(before.clean.time - 0.1);
    expect(after.ordinary.time).toBeLessThan(before.ordinary.time - 0.1);
    expect(after.clean.time).toBeLessThan(after.ordinary.time); // clean shifting still decides
    // nothing created, lost, charged or paid
    expect(partIds(g.state)).toEqual(ids0);
    expect([g.state.cash, g.state.scrap]).toEqual([cash0, scrap0]);
    // reload: every part where it was put
    const back = loadGame(kv, '/test/', NOW + 4000).state;
    expect(locatePart(back, eng.id)).toEqual({ car: 'muscle', family: 'engine' });
    expect(locatePart(back, tires.id)).toEqual({ car: 'muscle', family: 'tires' });
    expect(SH.shelfParts(back).map((p) => p.id).sort()).toEqual([oldTires.id, turbo.id].sort());
    expect('at' in (locatePart(back, oldEngine.id) ?? {})).toBe(true); // the T5 Engine is back on the bench
    expect(partIds(back)).toEqual(ids0);
    expect(back.crafted).toEqual(g.state.crafted);
    expect(computeLoadout(back, 'muscle').stats.over).toEqual({ engine: 3, tires: 3, turbo: 0 });
  });

  it('a valuable merge leads to a useful action: the T6 Turbo pair merges into a T7 that is Overbuilt on the Ironhorse', () => {
    const { g } = preset();
    const s = g.state;
    expect(recommendedFit(s, 'muscle').turbo).toBeUndefined(); // a pair above the cap: merge it first
    const pair = s.board.map((p, i) => (p?.f === 'turbo' && p.t === 6 ? i : -1)).filter((i) => i >= 0);
    const before = { clean: raceNow(g, 'clean'), ordinary: raceNow(g, 'ordinary') };
    g.move({ zone: 'board', i: pair[0] }, { zone: 'board', i: pair[1] }, NOW + 1000);
    const t7 = allParts(g.state).find((p) => p.f === 'turbo' && p.t === 7)!;
    expect(t7).toBeTruthy();
    expect(partOnCar(g.state, t7, 'muscle').line).toMatch(/runs as T5 \+ Overbuilt \+2 \(20% less bog after a poor shift\)/);
    expect(recommendedFit(g.state, 'muscle').turbo?.part.id).toBe(t7.id);
    const at = locatePart(g.state, t7.id)!;
    g.installPart('muscle', (at as { at: { zone: 'board' | 'tray'; i: number } }).at, NOW + 2000); // just the Turbo
    const after = { clean: raceNow(g, 'clean'), ordinary: raceNow(g, 'ordinary') };
    console.log(`T7 Turbo fitted (T5/T5/T7): clean ${before.clean.time.toFixed(2)} → ${after.clean.time.toFixed(2)} s (a clean shift gains nothing from it), late shifts ${before.ordinary.time.toFixed(2)} → ${after.ordinary.time.toFixed(2)} s`);
    expect(computeLoadout(g.state, 'muscle').stats.over).toEqual({ engine: 0, tires: 0, turbo: 2 });
    expect(after.clean.time).toBeCloseTo(before.clean.time, 2);
    expect(after.ordinary.time).toBeLessThan(before.ordinary.time - 0.01);
  });

  it('the same T8 Engine runs in full on the Corvo Rally, and the Ironhorse gets its Overbuilt bonus only', () => {
    const { g } = preset();
    const eng = allParts(g.state).find((p) => p.f === 'engine' && p.t === 8)!;
    g.transact((d) => { d.owned.push('tourer', 'tuner', 'super', 'rally'); return []; }, NOW);
    expect(partOnCar(g.state, eng, 'muscle').line).toMatch(/full T8 on your Corvo Rally$/);
    expect(partOnCar(g.state, eng, 'rally').full).toBe(true);
    // a Corvo that would be faster with it gets it first: the Ironhorse's recommended fit leaves it for the Corvo
    expect(recommendedFit(g.state, 'muscle').engine).toBeUndefined();
    expect(recommendedFit(g.state, 'rally').engine?.part.id).toBe(eng.id);
  });
});

describe('Parts Progression: no free value from shelf fitting or exchanges (T1–T10)', () => {
  it('shelf → fit → off → store keeps every part, cash, scrap and crafted credit, for every family and tier', () => {
    for (const f of ACTIVE_FAMILIES) for (let t = 1; t <= 10; t++) {
      const s = emptyGame();
      s.owned = ['junker', 'beater', 'hothatch', 'muscle']; s.activeCar = 'muscle';
      s.upgrades.storage = 1;
      s.installed = { muscle: { [f]: { id: s.nextPartId++, f, t: 5, q: 'std' } as Part } };
      s.shelf = [{ id: s.nextPartId++, f, t, q: 'std' }];
      s.cash = 1000; s.scrap = 100; s.crafted = ['tires:3'];
      const ids = partIds(s);
      const ev = SH.fitFromShelf(s, s.shelf[0]!.id, 'muscle');
      expect(ev[0].type, `${f} T${t}`).toBe('install');
      expect(s.installed.muscle![f]!.t).toBe(t);
      expect(SH.shelfParts(s).map((p) => p.t)).toEqual([5]);
      expect(partIds(s)).toEqual(ids);
      // and back: the T5 from the shelf swaps in again
      const a = SH.fitFromShelf(s, SH.shelfParts(s)[0].id, 'muscle');
      expect(a[0].type).toBe('install');
      expect(s.installed.muscle![f]!.t).toBe(5);
      expect(partIds(s)).toEqual(ids);
      expect([s.cash, s.scrap, s.crafted]).toEqual([1000, 100, ['tires:3']]);
      // refused cases change nothing
      const snap = JSON.stringify(s);
      expect(SH.fitFromShelf(s, 99999, 'muscle')[0].type).toBe('invalid');
      expect(SH.fitFromShelf(s, SH.shelfParts(s)[0].id, 'tourer')[0].type).toBe('invalid'); // not owned
      expect(JSON.stringify(s)).toBe(snap);
    }
  });

  it('every exchange of an over-cap part returns at most what went in (recycle, trade, recycle-toward), T1–T10', () => {
    for (let t = 1; t <= 10; t++) {
      // recycle → order the same part back: always a loss
      expect(SCRAP_VALUE[t], `T${t}`).toBeLessThan(scrapOrderCost(t));
      for (let want = 1; want <= 7; want++) {
        // trade a T`t` for a T`want` (trade rate 1.25 at the best counter rank): the new part recycles for less than the old
        const s = emptyGame();
        s.owned = ['junker', 'beater', 'hothatch', 'muscle']; s.activeCar = 'muscle';
        s.upgrades.workshop = 4; s.upgrades.storage = 1;
        s.shelf = [{ id: s.nextPartId++, f: 'engine', t, q: 'std' }];
        const before = SCRAP_VALUE[t] + s.scrap;
        const pv = SH.tradePreview(s, [s.shelf[0]!.id], 'turbo', want);
        if (pv.ok) {
          SH.tradeParts(s, [s.shelf[0]!.id], 'turbo', want);
          const got = [...allParts(s), ...SH.shelfParts(s)].reduce((a, p) => a + SCRAP_VALUE[p.t], 0) + s.scrap;
          expect(got, `trade T${t} → T${want}`).toBeLessThan(before);
        }
        // recycle toward an order: the scrap left plus the part's recycle value never exceeds the scrap that went in
        const r = emptyGame();
        r.owned = ['junker', 'beater', 'hothatch', 'muscle']; r.activeCar = 'muscle'; r.upgrades.storage = 1;
        r.shelf = [{ id: r.nextPartId++, f: 'engine', t, q: 'std' }];
        const rb = SCRAP_VALUE[t] + r.scrap;
        if (SH.recycleTowardPreview(r, [r.shelf[0]!.id], 'tires', want).ok) {
          SH.recycleToward(r, [r.shelf[0]!.id], 'tires', want);
          const ra = [...allParts(r), ...SH.shelfParts(r)].reduce((a, p) => a + SCRAP_VALUE[p.t], 0) + r.scrap;
          expect(ra, `recycle T${t} toward T${want}`).toBeLessThanOrEqual(rb);
        }
      }
    }
  });

  it('Overbuilt never makes a part worth more scrap or cash: prices and recycle values are by tier only', () => {
    const s = emptyGame();
    for (const f of ACTIVE_FAMILIES as Family[]) for (let t = 1; t <= 10; t++) {
      expect(B.scrapValue({ id: 1, f, t, q: 'std' })).toBe(SCRAP_VALUE[t]);
    }
    expect(s.cash).toBeGreaterThanOrEqual(0);
  });
});
