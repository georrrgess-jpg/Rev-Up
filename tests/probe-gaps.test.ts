// Probe (PROBE=1): time between usable milestone rewards (unlock stages, car unlocks, boss rewards, rival-run and
// circuit prizes) on the clean bot's ladder playthrough; the longest gaps between two car unlocks are printed.
import { describe, it } from 'vitest';
import { runBot, PLAYERS } from './bot';
describe.skipIf(!process.env.PROBE)('milestone gaps', () => {
  it('prints gaps', { timeout: 600_000 }, () => {
    const marks: { t: number; what: string }[] = [];
    let hooked = false;
    let now = 0;
    runBot({ seed: 1, untilCar: 'tempest', maxS: 8000, ...PLAYERS[process.env.PLAYER ?? 'clean'], onStep: (g, t) => {
      now = t;
      if (hooked) return; hooked = true;
      g.subscribe((ev) => { for (const e of ev) {
        if (e.type === 'stage') marks.push({ t: now, what: `stage ${e.key} → ${e.reward}` });
        if (e.type === 'unlock') marks.push({ t: now, what: `UNLOCK ${e.car}` });
      } });
      const orig = g.commitRace.bind(g);
      g.commitRace = (id, o, n) => { const r = orig(id, o, n); if (r?.boss) marks.push({ t: now, what: `boss ${r.eventId}` }); if (r?.firstClear) marks.push({ t: now, what: `first win ${r.eventId}` }); if (r?.signatureFinish) marks.push({ t: now, what: `finish ${r.signatureFinish}` }); return r; };
    } });
    const lines: string[] = [];
    let prev = 0;
    const gaps: { gap: number; from: string; to: string }[] = [];
    let last = 'start';
    for (const m of marks) {
      if (!m.what.startsWith('first win')) { gaps.push({ gap: m.t - prev, from: last, to: m.what }); prev = m.t; last = m.what; }
      lines.push(`${(m.t / 60).toFixed(1).padStart(6)}m ${m.what}`);
    }
    console.log(lines.join('\n'));
    console.log(gaps.sort((a, b) => b.gap - a.gap).slice(0, 8).map((g) => `${(g.gap / 60).toFixed(1)} min: ${g.from}  →  ${g.to}`).join('\n'));
  });
});
