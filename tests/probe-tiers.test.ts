// Probe (PROBE=1): how far the best part tier a player holds runs ahead of the best equip cap they own, over a fresh
// save to the Strata GTR, per player type. Prints a timeline and the first time each tier is held vs. usable.
import { describe, expect, it } from 'vitest';
import { installedParts } from '../src/core/install';
import { computeLoadout } from '../src/core/loadout';
import { CarId, carById } from '../src/data/tables';
import { PLAYERS, fmtMin, runBot } from './bot';

const probe = process.env.PROBE ? it : it.skip;

export function tierGapRun(kind: 'clean' | 'mixed' | 'weak', untilCar: CarId = 'gt', seed = 1) {
  const firstHeld: Record<number, number> = {};
  const firstUsable: Record<number, number> = {};
  const gapS = [0, 0, 0, 0]; // seconds with best tier ≥ cap+1, +2, +3, +4
  let inUseS = 0; // seconds ahead of the cap with an Overbuilt part fitted to the car being driven
  let obSteps = 0; // Overbuilt steps fitted, time-weighted
  const timeline: string[] = [];
  let lastT = 0, nextSample = 0;
  let maxGap = 0;
  let hooked = false;
  /** T1-equivalent part mass entering the garage by source, per stage (best car owned) */
  const inflow: Record<string, Record<string, number>> = {};
  let stage = 'junker';
  const L = runBot({
    ...PLAYERS[kind], seed, untilCar, maxS: 3 * 3600,
    onStep: (g, t) => {
      const s = g.state;
      stage = s.owned.map((c) => carById(c)).sort((a, b) => b.cap - a.cap)[0].model;
      if (!hooked) {
        hooked = true;
        g.subscribe((ev) => { for (const e of ev) if (e.type === 'place') { const st = (inflow[stage] ??= {}); st[e.source] = (st[e.source] ?? 0) + 2 ** (e.tier - 1); } });
      }
      const parts = [...s.board, ...s.tray, ...(s.shelf ?? []), ...installedParts(s)].filter(Boolean);
      const best = Math.max(0, ...parts.map((p) => p!.t));
      const cap = Math.max(...s.owned.map((c) => carById(c).cap));
      for (let k = 1; k <= best; k++) firstHeld[k] ??= Math.round(t);
      for (let k = 1; k <= cap; k++) firstUsable[k] ??= Math.round(t);
      const dt = t - lastT; lastT = t;
      for (let k = 0; k < 4; k++) if (best - cap >= k + 1) gapS[k] += dt;
      const ob = computeLoadout(s, s.activeCar).stats.over;
      if (best > cap && ob) { inUseS += dt; obSteps += (ob.engine + ob.tires + ob.turbo) * dt; }
      maxGap = Math.max(maxGap, best - cap);
      if (t >= nextSample) {
        nextSample += 300;
        const top = s.owned.map((c) => carById(c)).sort((a, b) => b.cap - a.cap)[0];
        timeline.push(`${fmtMin(t).padStart(6)} best part T${best} · best cap T${cap} (${top.model}) · cars ${s.owned.length}`);
      }
    },
  });
  return { L, firstHeld, firstUsable, gapS, timeline, maxGap, inflow, inUseS, obSteps };
}

describe('probe: part tiers vs car caps', () => {
  probe('prints best part tier held vs best cap owned over time', () => {
    for (const kind of ['clean', 'mixed', 'weak'] as const) {
      const r = tierGapRun(kind);
      const lines = [`\n== ${kind}: Strata at ${fmtMin(r.L.milestones.gt)}; ahead of cap by ≥1 tier ${fmtMin(r.gapS[0])}, ≥2 ${fmtMin(r.gapS[1])}, ≥3 ${fmtMin(r.gapS[2])}, max gap ${r.maxGap}; an Overbuilt part fitted ${fmtMin(r.inUseS)} of that (avg ${(r.obSteps / Math.max(1, r.inUseS)).toFixed(1)} steps)`];
      lines.push('tier  first held  first usable  lead');
      for (let k = 3; k <= 9; k++) {
        const h = r.firstHeld[k], u = r.firstUsable[k];
        lines.push(`T${k}    ${fmtMin(h).padStart(7)}   ${fmtMin(u).padStart(9)}   ${h && u ? fmtMin(Math.max(0, u - h)) : h ? 'not yet usable' : '—'}`);
      }
      lines.push(...r.timeline);
      lines.push('inflow (T1-equivalent mass) by stage and source:');
      for (const [st, m] of Object.entries(r.inflow)) { const tot = Object.values(m).reduce((a, b) => a + b, 0); lines.push(`  ${st.padEnd(16)} total ${String(tot).padStart(5)} · ${Object.entries(m).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${Math.round((100 * v) / tot)}%`).join(' · ')}`); }
      console.log(lines.join('\n'));
      expect(r.L.races).toBeGreaterThan(0);
    }
  }, 600_000);
});
