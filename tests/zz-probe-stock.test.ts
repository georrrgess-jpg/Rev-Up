// scratch probe (deleted before finishing)
import { it } from 'vitest';
import { probeEvent, LADDER_BUILDS, decidingRivalTime } from './ladder';

it.skipIf(!process.env.PROBE)('stock probe', () => {
  const [alt, kes] = LADDER_BUILDS['stock-cup'];
  const rows: string[] = [`deciding rival ${decidingRivalTime('stock-cup', 6).toFixed(2)}`];
  for (const b of [alt, kes]) for (const tune of [0, 3]) for (const sh of ['missed', 'ordinary', 'clean'] as const) for (const ni of ['none', 'late', 'perfect'] as const) {
    const r = probeEvent('stock-cup', { ...b, tune }, sh, ni, 6);
    rows.push(`${b.label} tune${tune} ${sh}/${ni}: ${r.time.toFixed(2)} gap ${r.gap.toFixed(2)} wins ${r.wins}`);
  }
  console.log(rows.join('\n'));
}, 600_000);
