// 1.26 Run It Back (result card): the one observation under the headline and the compact timing slip one tap away
// (launch, each shift with its ms and grade, nitro, splits vs the winner and vs your best), with Test & Compare and the
// personal-best ghost linked from it. The numbers come from core/runReport.ts; this file only draws them.
import './css/runback.css';
import type { TimingSlip } from '../core/runReport';
import { h } from './dom';

const sgn = (x: number) => `${x > 0 ? '+' : x < 0 ? '−' : '±'}${Math.abs(x).toFixed(2)}`;
const GRADE_MARK: Record<string, string> = { clean: '✓', early: 'early', late: 'late', missed: 'missed', assist: '' };

export interface SlipLinks {
  /** Open Test & Compare for this car (one part change against the current build). */
  onTest?: () => void;
  /** A line about the personal-best ghost (offered on time trials). */
  ghost?: string | null;
}

/** The observation line under the result's headline. */
export function observationLine(text: string): HTMLElement {
  return h('p', { class: 'res-obs', 'data-testid': 'run-observation' }, text);
}

/** The timing slip, folded: one tap opens it. Every row wraps inside 320 px. */
export function slipBlock(slip: TimingSlip, links: SlipLinks = {}): HTMLElement {
  const ref = slip.ref ? slip.ref.split(' ')[0] : null;
  const rows: (HTMLElement | null)[] = [];
  // launch
  const l = slip.launch;
  rows.push(h('div', { class: 'rb-sec' }, h('b', {}, 'Launch'),
    h('div', { class: 'rb-line' },
      l.t60 !== null ? h('span', {}, '0–60 mph ', h('b', { class: 'num' }, `${l.t60.toFixed(2)} s`)) : null,
      l.split !== null ? h('span', {}, 'Off the line ', h('b', { class: 'num' }, `${l.split.toFixed(2)} s`), l.vsRef !== null && ref ? h('small', { class: `num ${l.vsRef <= 0 ? 'up' : 'down'}` }, ` ${sgn(l.vsRef)} vs ${ref}`) : null) : null,
      l.launchControl === null ? null : h('span', { class: l.launchControl ? 'up' : 'down' }, l.launchControl ? 'Launch control on' : 'Launch control off'))));
  // shifts
  if (slip.shifts.length) rows.push(h('div', { class: 'rb-sec' }, h('b', {}, 'Shifts'),
    h('ol', { class: 'rb-shifts' }, ...slip.shifts.map((s) => h('li', { class: `rb-sh ${s.grade}` },
      h('span', { class: 'num' }, s.label), h('span', { class: 'rb-ms num' }, s.grade === 'clean' ? 'on the green' : s.text), h('i', { class: `rb-g ${s.grade}` }, GRADE_MARK[s.grade] ?? s.grade))))));
  // nitro
  if (slip.nitro.length || slip.nitroLeft) rows.push(h('div', { class: 'rb-sec' }, h('b', {}, 'Nitro'),
    h('div', { class: 'rb-line' }, ...slip.nitro.map((n) => h('span', { class: n.perfect ? 'up' : 'down' }, `${n.n}. ${n.text}`)),
      slip.nitroLeft ? h('span', { class: 'down' }, `${slip.nitroLeft} unused`) : null)));
  // splits
  if (slip.splits.length) {
    const hasBest = slip.splits.some((x) => x.vsBest !== null);
    rows.push(h('div', { class: 'rb-sec' }, h('b', {}, 'Splits'),
      h('table', { class: 'rb-splits' },
        h('thead', {}, h('tr', {}, h('th', {}, ''), h('th', {}, 'You'), ref ? h('th', {}, `vs ${ref}`) : null, hasBest ? h('th', {}, 'vs best') : null)),
        h('tbody', {}, ...slip.splits.map((x) => h('tr', {},
          h('th', { scope: 'row' }, x.label),
          h('td', { class: 'num' }, x.t.toFixed(2)),
          ref ? h('td', { class: `num ${x.vsRef === null ? '' : x.vsRef <= 0 ? 'up' : 'down'}` }, x.vsRef === null ? '—' : sgn(x.vsRef)) : null,
          hasBest ? h('td', { class: `num ${x.vsBest === null ? '' : x.vsBest <= 0 ? 'up' : 'down'}` }, x.vsBest === null ? '—' : sgn(x.vsBest)) : null)))),
      hasBest && slip.best ? h('small', { class: 'rb-note' }, `Best here in this car: ${slip.best.t.toFixed(2)} s`) : null));
  }
  if (links.ghost) rows.push(h('p', { class: 'rb-note' }, links.ghost));
  if (links.onTest) rows.push(h('div', { class: 'rb-links' }, h('button', { class: 'btn sm', onclick: links.onTest }, 'Test & Compare a part'),
    h('small', {}, 'One part change against your build, same course, same seed.')));
  return h('details', { class: 'rb-slip', 'data-testid': 'timing-slip' }, h('summary', {}, 'Timing slip', h('small', {}, ' · launch, shifts, nitro, splits')), ...rows.filter((x): x is HTMLElement => !!x));
}
