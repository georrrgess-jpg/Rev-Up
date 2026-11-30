// Fab bench UI (Scrap & surplus): make one-race kits from scrap, and arm them for the next live race. Used by the
// Shop's Scrap tab (make + arm) and Pit Setup (arm + make). Rules: core/fabrication.ts.
import './css/workshop.css';
import './css/shop28.css'; // 1.28 Craft vs Equip
import { sfx } from '../audio';
import * as F from '../core/fabrication';
import { FAB_OPEN_CARS, KITS, KITS_PER_RACE, KIT_SHELF_MAX, KitDef } from '../data/fabrication';
import type { App } from './app';
import { fmt, h } from './dom';

const helpWord: Record<KitDef['helps'], string> = { launch: 'Launch', straights: 'Straights', corners: 'Corners', boost: 'Boost zones' };

/**
 * The kit shelf: one compact card per kit with count, price, Make and Arm. `highlight` marks kits that help this
 * track's biggest demands (Pit Setup). `rebuild` runs after each action.
 */
export function fabBench(app: App, rebuild: () => void, o: { highlight?: KitDef['helps'][]; title?: boolean } = {}): HTMLElement {
  const s = app.game.state;
  if (!F.fabOpen(s)) {
    return h('div', { class: 'fab locked' }, h('p', { class: 'd' }, `Race-day kits: craft them from scrap, one race each. Opens with your ${FAB_OPEN_CARS}th car (the Ironhorse 455).`));
  }
  const price = F.kitPrice(s);
  const armedList = F.armedKits(s);
  const armed = new Set(armedList.map((k) => k.id));
  // 1.28: Craft (spends scrap, shows the cost) and Equip (uses one you own, shows how many) read as two different
  // actions; the kit on the next race is marked on its card and named in the header line.
  const card = (k: KitDef) => {
    const n = F.kitCount(s, k.id);
    const on = armed.has(k.id);
    const full = n >= KIT_SHELF_MAX;
    const short = s.scrap < price;
    const hot = o.highlight?.includes(k.helps);
    return h('div', { class: `kit${on ? ' armed' : ''}${hot ? ' hot' : ''}`, 'data-kit': k.id },
      h('div', { class: 'kit-top' },
        h('span', { class: 'kit-ico', 'aria-hidden': 'true' }, k.icon),
        h('div', { class: 'grow' }, h('div', { class: 't' }, k.name, on ? h('span', { class: 'kit-on' }, 'Next race') : null), h('div', { class: 'd' }, `${k.effect} · ${helpWord[k.helps]}`)),
        h('span', { class: 'kit-n num', 'aria-label': `${n} owned` }, `×${n}`)),
      h('div', { class: 'kit-btns' },
        h('button', {
          class: `btn sm kit-equip${on ? ' on' : n ? ' primary' : ' off'}`, 'aria-pressed': String(on),
          'aria-label': on ? `Unequip the ${k.name}` : `Equip the ${k.name} for the next race (${n} owned)`,
          onclick: () => {
            if (!on && !n) { app.toast(`Craft a ${k.name} first: ${fmt(price)} scrap`); return; }
            app.game.armKit(k.id, !on);
            if (!on) app.toast(`${k.name} equipped for the next race`);
            rebuild();
          },
        }, h('span', { class: 'stack' }, on ? '✓ Equipped' : 'Equip', h('small', {}, on ? 'tap to remove' : `${n} owned`))),
        h('button', {
          class: `btn sm kit-craft${short || full ? ' off' : ''}`, 'aria-label': `Craft a ${k.name} for ${price} scrap`,
          onclick: () => { const ev = app.game.fabricate(k.id); if (ev.some((e) => e.type === 'fabricate')) { sfx.place(); app.toast(`${k.name} crafted · −${fmt(price)} scrap · ${n + 1} owned`); } else { const bad = ev.find((e) => e.type === 'invalid'); if (bad && bad.type === 'invalid') app.toast(bad.reason); } rebuild(); },
        }, h('span', { class: 'stack' }, 'Craft', h('small', {}, full ? `limit ${KIT_SHELF_MAX}` : short ? `${fmt(price - s.scrap)} more scrap` : `${fmt(price)} scrap`)))));
  };
  const cur = armedList[0];
  return h('div', { class: 'fab' },
    o.title === false ? null : h('h3', {}, 'Race-day kits'),
    h('p', { class: `fab-next${cur ? ' on' : ''}` }, cur ? `Next race: ${cur.name} (${cur.effect})` : 'No kit equipped for the next race'),
    h('p', { class: 'd fab-note' }, `Craft: ${fmt(price)} scrap each (you have ${fmt(s.scrap)}). Equip ${KITS_PER_RACE === 1 ? 'one' : `up to ${KITS_PER_RACE}`} per race; it is used when the race finishes (a race you leave costs nothing).`),
    h('div', { class: 'kits' }, ...KITS.map(card)));
}

/** One line for the Race menu / Pit Setup header: what is armed. */
export function armedLine(app: App): string {
  const k = F.armedKits(app.game.state);
  return k.length ? `Kit equipped: ${k.map((x) => `${x.name} (${x.effect})`).join(' · ')}` : '';
}
