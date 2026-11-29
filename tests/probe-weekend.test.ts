// Tuner (PROBE=1): Race Weekend round pace. For each round: the suitable car's times by setup and input, the unsuitable
// car's, and the rival pace that puts the fastest rival between the inputs that must win and those that must lose.
import { describe, it } from 'vitest';
import { RIVALS } from '../src/data/tables';
import { RIVAL_SPECIALITY, SETUP_ORDER, SPECIALITY_BIAS, WEEKENDS, WEEKEND_PACE, WEEKEND_RIVALS } from '../src/data/weekend';
import type { ShiftPolicy } from '../src/core/race';
import type { Nitro } from './ladder';
import { ROUND_REF, roundRivalTime, roundTime, suits } from './weekendSim';

const WIN: Record<'early' | 'late', [ShiftPolicy, Nitro][]> = { early: [['ordinary', 'perfect'], ['clean', 'late']], late: [['clean', 'perfect'], ['ordinary', 'perfect'], ['clean', 'late']] };
const LOSE: Record<'early' | 'late', [ShiftPolicy, Nitro][]> = { early: [['missed', 'none']], late: [['missed', 'late'], ['missed', 'none']] };

describe.skipIf(!process.env.PROBE)('weekend tuner', () => {
  it('prints round times and a suggested pace', { timeout: 300_000 }, () => {
    const out: string[] = [];
    for (const w of WEEKENDS) for (const r of w.rounds) {
      const ref = ROUND_REF[r.id];
      const setPace = (k: number) => {
        for (const id of w.field) RIVALS[`${id}@${r.id}`].stats = (({ top, accel, grip }) => {
          const m = k * (RIVAL_SPECIALITY[id] === r.demand ? SPECIALITY_BIAS : 1);
          return { top: top * m, accel: accel * m, grip: grip * m };
        })(WEEKEND_RIVALS[id].stats);
      };
      const t = (sh: ShiftPolicy, n: Nitro, setup = suits(r.id), b = ref.good) => roundTime(r.id, b, setup, sh, n);
      const win = Math.max(...WIN[ref.cat].map(([a, b]) => t(a, b)));
      const lose = Math.min(...LOSE[ref.cat].map(([a, b]) => t(a, b)));
      const target = (win + lose) / 2;
      let lo = 0.5, hi = 2;
      for (let k = 0; k < 30; k++) { const mid = (lo + hi) / 2; setPace(mid); if (roundRivalTime(r.id) > target) lo = mid; else hi = mid; }
      const k = (lo + hi) / 2;
      setPace(WEEKEND_PACE[r.id] ?? 1);
      const setups = SETUP_ORDER.map((sid) => `${sid} ${t('clean', 'perfect', sid).toFixed(2)}/${t('ordinary', 'perfect', sid).toFixed(2)}`).join('  ');
      const bad = ref.bad ? ` bad(${ref.bad.car}) ${t('clean', 'perfect', suits(r.id), ref.bad).toFixed(2)}` : '';
      out.push(`${r.id.padEnd(13)} win≤${win.toFixed(2)} lose≥${lose.toFixed(2)} → pace ${k.toFixed(3)} (now ${roundRivalTime(r.id).toFixed(2)} at ${WEEKEND_PACE[r.id]}) | ${setups}${bad}`);
    }
    console.log(out.join('\n'));
  });
});

describe.skipIf(!process.env.PROBE)('new car events tuner', () => {
  it('prints the pace for the two new-car events', { timeout: 300_000 }, async () => {
    const { playerTime, decidingRivalTime } = await import('./ladder');
    const { RIVAL_PACE, eventById } = await import('../src/data/tables');
    const B = (car: import('../src/data/tables').CarId, t: number) => ({ car, tiers: [t, t, t] as [number, number, number], label: car });
    const cases: [string, ReturnType<typeof B>, ReturnType<typeof B>[]][] = [
      ['featherweight-esses', B('wisp', 7), [B('super', 7), B('tuner', 6)]],
      ['bridge-boost', B('monsoon', 8), [B('rally', 8), B('gt', 8), B('ardent', 8)]],
    ];
    for (const [ev, good, bad] of cases) {
      const e = eventById(ev);
      const base = e.rivals.map((id) => ({ id, st: { ...RIVALS[id].stats } }));
      const setK = (k: number) => { for (const b of base) RIVALS[b.id].stats = { top: b.st.top * k, accel: b.st.accel * k, grip: b.st.grip * k }; };
      const win = Math.max(...([['clean', 'perfect'], ['ordinary', 'perfect'], ['clean', 'late']] as const).map((i) => playerTime(ev, good, [i[0], i[1]])));
      const lose = Math.min(...([['missed', 'late'], ['missed', 'none']] as const).map((i) => playerTime(ev, good, [i[0], i[1]])));
      const target = (win + lose) / 2;
      let lo = 0.5, hi = 2;
      for (let k = 0; k < 30; k++) { const mid = (lo + hi) / 2; setK(mid); if (decidingRivalTime(ev, 3) > target) lo = mid; else hi = mid; }
      setK(1);
      console.log(`${ev}: win≤${win.toFixed(2)} lose≥${lose.toFixed(2)} pace ×${((lo + hi) / 2).toFixed(3)} of now (${RIVAL_PACE[ev]}) · bad ${bad.map((b) => `${b.car} ${playerTime(ev, b, ['clean', 'perfect']).toFixed(2)}`).join(' ')}`);
    }
  });
});
