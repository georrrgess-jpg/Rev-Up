// scratch probe (deleted before finishing): automatic downshifts per race
import { it } from 'vitest';
import { LADDER_BUILDS, TARGETS, buildStats } from './ladder';
import { RaceSim } from '../src/core/race';
import { carById, eventById } from '../src/data/tables';

it.skipIf(!process.env.PROBE)('downshift probe', () => {
  let upDown = 0; let total = 0, zonesTotal = 0, races = 0, smallDrop = 0, quickUp = 0, rapid = 0;
  const rows: string[] = [];
  for (const [id, bi] of [...Object.keys(TARGETS).map((k) => [k, TARGETS[k].ref] as [string, number]), ['stock-cup', 0] as [string, number]]) {
    const b = LADDER_BUILDS[id][bi];
    const e = eventById(id.split(':')[0] === id ? id : id);
    for (const shift of ['clean', 'ordinary'] as const) {
      const sim = new RaceSim({ eventId: id, seed: 303, player: { name: 'p', car: b.car, stats: buildStats(b, e.partCap ?? (e.heatOf ? eventById(e.heatOf).partCap : undefined)), paint: '#fff', perfectMul: carById(b.car).perfectMul }, nitroCharges: 2, shift, analysis: false });
      let g = 0, zone = false, v0 = 0, zones = 0, lastDown = -9, downT: number[] = [], lastUp = -9; const ud: string[] = [];
      const drops: string[] = [];
      while (!sim.done && sim.player.finishTime === null) {
        const p = sim.player;
        const before = p.v;
        sim.step();
        if (p.braking && !zone) { zone = true; v0 = before; zones++; }
        if (!p.braking && zone && sim.t - p.brakeT > 0.3) { zone = false; }
        if (p.gear < g) {
          const drop = 1 - p.brakeTo / v0;
          drops.push(`${(drop * 100).toFixed(0)}%`);
          if (drop < 0.2) smallDrop++;
          if (sim.t - lastDown < 3) rapid++;
          lastDown = sim.t; downT.push(sim.t); total++; ud.push(`${(sim.t - lastUp).toFixed(2)}s ${g + 1}>${p.gear + 1}`); if (sim.t - lastUp < 1) upDown++;
        }
        if (p.gear > g && downT.length && sim.t - downT[downT.length - 1] < 1.0) quickUp++;
        if (p.gear > g) lastUp = sim.t;
        g = p.gear;
      }
      zonesTotal += zones; races++;
      if (shift === 'clean') rows.push(`${id.padEnd(18)} ${b.car.padEnd(9)} zones ${zones} downs ${downT.length} drops ${drops.join(' ')} after-up ${ud.join(' ')} at ${downT.map((t) => t.toFixed(1)).join(' ')}`);
    }
  }
  rows.push(`TOTAL races ${races} zones ${zonesTotal} downs ${total} (small drop <20%: ${smallDrop}, within 3 s of the last: ${rapid}, upshift within 1 s after: ${quickUp}, downshift within 1 s of an upshift: ${upDown})`);
  console.log(rows.join('\n'));
}, 600_000);
