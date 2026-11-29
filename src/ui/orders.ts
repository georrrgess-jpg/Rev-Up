// 1.16 Workshop Orders: the tab in the Job Board sheet (src/ui/jobs.ts). Each order shows exactly which parts it will
// use (and where they are), the starred parts it leaves alone, and its rewards; one tap fills it. Rules: core/orders.ts.
import './css/orders.css';
import * as OR from '../core/orders';
import { FAMILIES } from '../data/tables';
import type { App } from './app';
import { h } from './dom';

const q = (p: { q: string }) => (p.q === 'mint' ? ' (Mint)' : p.q === 'polished' ? ' (Polished)' : '');
const WHERE: Record<OR.PartWhere, string> = { shelf: 'Parts Storage', rack: 'spare rack', bench: 'bench' };

/** The Orders tab: every open order, or why they are closed. `rebuild` redraws the sheet after a fill. */
export function ordersBody(app: App, rebuild: () => void): HTMLElement[] {
  const s = app.game.state;
  if (!OR.ordersOpen(s)) return [h('p', { class: 'wo-intro' }, `Workshop Orders: ${OR.ordersLock(s)}.`)];
  const list = OR.orderViews(s);
  return [
    h('p', { class: 'wo-intro' }, 'Turn spare parts into a part your car can use, or a Workshop paint. Fitted and starred parts are never used. You see every part an order takes before you fill it.'),
    ...list.map((o) => {
      const f = FAMILIES[o.family];
      const used = o.picks.length
        ? h('ul', { class: 'wo-uses', 'aria-label': 'Parts this order uses' }, ...o.picks.map((x) => h('li', {}, `T${x.part.t} ${f.name}${q(x.part)}`, h('small', {}, ` · ${WHERE[x.where]}`))))
        : h('p', { class: 'wo-need' }, `You have ${o.have} of ${o.need} spare T${o.tier} ${f.plural}. Spares on the bench, the rack and in Parts Storage all count.`);
      return h('div', { class: `wo-order${o.ready ? ' ready' : ''}`, 'data-order': o.id, style: `--fam:${f.color}` },
        h('div', { class: 'wo-head' }, h('b', {}, o.title), h('span', { class: 'wo-have num' }, `${Math.min(o.have, o.need)}/${o.need}`)),
        h('small', { class: 'wo-label' }, o.ready ? 'Uses exactly these:' : 'Needs:'),
        used,
        o.starred ? h('p', { class: 'wo-starred' }, `${o.starred} starred T${o.tier} ${o.starred > 1 ? f.plural : f.name} kept safe`) : null,
        h('small', { class: 'wo-label' }, 'Pick your reward:'),
        h('div', { class: 'wo-rewards' }, ...o.rewards.map((r) => h('button', {
          class: `btn sm wo-reward${o.ready ? ' primary-lite' : ' off'}`, disabled: !o.ready, 'data-reward': r.id,
          'aria-label': `${r.name}: ${r.why}. Uses ${o.need} spare T${o.tier} ${f.plural}`,
          onclick: () => {
            const ev = app.game.fillOrder(o.id, o.picks.map((x) => x.part.id), r.id);
            const bad = ev.find((e) => e.type === 'invalid');
            if (bad && bad.type === 'invalid') app.toast(bad.reason);
            else app.toast(`Order filled: ${o.need} T${o.tier} ${f.plural} → ${r.name}`);
            rebuild();
          },
        }, r.paint ? h('i', { class: 'wo-swatch', style: `background:${r.paint}`, 'aria-hidden': 'true' }) : null, h('span', { class: 'stack' }, h('b', {}, r.name), h('small', {}, r.why))))));
    }),
    h('p', { class: 'wo-foot' }, `${s.orders?.done ?? 0} order${(s.orders?.done ?? 0) === 1 ? '' : 's'} filled`),
  ];
}

/** Ready-to-fill count for the Job Board pill and tab. */
export const readyOrders = (app: App) => OR.readyOrders(app.game.state);
