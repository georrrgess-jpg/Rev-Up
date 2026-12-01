// The Shop, grouped by purpose: Parts (order a part, tune-up) · Crates · Garage (upgrades) · Style (looks, fitted
// in the Mechanic Shop) · Scrap (kits, builds, scrap orders, polish, Keep / Recycle). Every item says what it is,
// its exact price and currency, what it does for you, and what still locks it. A "Best buy" card on top picks the
// purchase that helps the next car most; the Mechanic Shop card opens the service bay. Owned by the Mechanic Shop
// workstream.
import './css/mechanic.css';
import './css/shop28.css'; // 1.28 Menu Redesign: Compare & Order, Scrap Counter
import { sfx } from '../audio';
import { previewFitted } from '../audio-api'; // hear the Tune-up
import * as B from '../core/board';
import { computeLoadout } from '../core/loadout';
import { partPinView, scrapCatalog, scrapUse } from '../core/scrapUse'; // 1.17 the main use of scrap · 1.26 the scrap catalog
import * as P from '../core/progression';
import type { GameState, Part } from '../core/state';
import { mph } from '../core/units';
import {
  ACTIVE_FAMILIES, CRATE_SCRAP_COST, CRATE_TIER_ODDS, FAMILIES, Family, TARGETED_CRATE_SCRAP_COST,
  TUNE_STAGES, UPGRADES, UpgradeId, carById, tunePrice, CarId, OFFLINE_BUDGET_RACES, QUALITY_BONUS, SCRAP_VALUE, polishCost,
  scrapOrderCost, TARGETED_CRATE_CASH_COST,
} from '../data/tables';
import { MATERIAL, familyIcon, metalFor, partArtUrl, partTileHtml, qualityName } from '../render/parts';
import { compareOnCar, lockInfo } from '../core/shelf';
import { fitted } from '../core/install';
import { carCap } from '../core/uprate';
import * as F from '../core/fabrication';
import { FAB_OPEN_CARS, KITS } from '../data/fabrication';
import { icon } from './icons';
import * as S from '../core/style';
import { STYLE_ITEMS } from '../data/tables';
import { changeText, openMechanic, statChange, statText } from './mechanic';
import { purchaseInfo } from '../core/purchases';
import { restoreInfo } from '../core/projects';
import type { App } from './app';
import { bestBuy, ingredients } from '../core/tutorial';
import { partGain, statDelta } from './benefit';
import { openSpares } from './spares';
import { openShelf } from './shelf'; // 1.9 Parts Shelf
import { openBuilds } from './projects'; // Scrap & surplus
import { fabBench } from './fabrication'; // Scrap & surplus
import * as PJ from '../core/projects'; // Scrap & surplus
import { fmt, h } from './dom';
import { partLabel } from '../core/partLabel'; // 1.21 one name per part (signature parts named)

export type ShopTab = 'parts' | 'crates' | 'garage' | 'style' | 'scrap';

/** What each upgrade is for, so different upgrades read differently at a glance. */
/** When a hidden upgrade appears, in words. */
const SHOWS_WHEN = { always: '', quick: 'Opens after your first race win', cars3: 'Opens with your third car', cars4: 'Opens with your fourth car', cars7: 'Opens with your seventh car' } as const;

const UPGRADE_LOOK: Record<UpgradeId, { icon: string; kind: string }> = {
  grid: { icon: '▦', kind: 'Bench space' },
  printer: { icon: '⎙', kind: 'Free crates' },
  crateTier: { icon: '⬆', kind: 'Crate quality' },
  crew: { icon: '⚑', kind: 'Crew run pay' }, // [raceflow 1.17] the crew's background race is the Crew run
  nitroTank: { icon: '⚡', kind: 'Race nitro' },
  lockup: { icon: '⌂', kind: 'Away earnings' },
  storage: { icon: '▤', kind: 'Storage' },
  workshop: { icon: '⚒', kind: 'Targeted orders' },
};

/** The Shop's recommendation; the same rule decides whether the guide's "spend" beat has anything to show. */
export const shopPick = bestBuy;

function tuneGain(s: GameState): string {
  const car = s.activeCar;
  const before = computeLoadout(s, car).stats;
  const trial = structuredClone(s);
  (trial.tune ??= {})[car] = (s.tune?.[car] ?? 0) + 1;
  const after = computeLoadout(trial, car).stats;
  const d = mph(after.top) - mph(before.top);
  return `+2% speed, acceleration and grip${d > 0 ? ` (+${d} mph)` : ''}`;
}

export interface ShopOpts {
  /** Open on this tier's order (clamped to what is sold). */
  tier?: number;
  /** 'parts' (cash orders), 'scrap' (scrap orders, polish, Keep / Recycle), 'garage', 'style'; 'cash' = 'parts'. */
  tab?: ShopTab | 'cash';
  /** Called once when the sheet closes, however it closes (Pit Setup returns to the selected event). */
  onDone?: () => void;
}

/** Open the Shop / Workshop. The third argument is a tab (as before) or options. Returns a function that closes it. */
export function openShop(app: App, focusFamily?: Family, opts: ShopTab | ShopOpts = 'parts'): () => void {
  const o: ShopOpts = typeof opts === 'string' ? { tab: opts } : opts ?? {};
  const game = app.game;
  let fam: Family | null = focusFamily ?? null;
  let tier = o.tier ?? 0;
  let sTier = o.tier ?? 0; // the scrap order's tier
  let tab: ShopTab = o.tab === 'cash' || !o.tab ? 'parts' : o.tab;
  let polished = false; // 1.9 Quality orders
  let moreUpgrades = false; // 1.9 Garage tab: advanced options behind one tap
  let scrapOpen: 'recycle' | 'order' | 'kits' | null = null; // 1.28 Scrap Counter: the open row
  const recyclePick = new Map<number, boolean>(); // 1.28 recycle batch changes (this visit only): id → recycle it?
  return app.sheet((close) => {
    const body = h('div', { class: 'workshop s28' });
    const build = () => {
      const s = game.state;
      const g = P.goalStatus(s);
      const car = carById(s.activeCar);
      const maxT = B.orderMaxTier(s);
      const goalFam = g && !g.keystoneDone ? g.family : null;
      // open on the best buy's part when it is an order (else the goal family), so the panel agrees with the card
      const first = shopPick(s).pick;
      const firstOrder = first && first.kind === 'order' ? first : null;
      fam ??= goalFam ?? firstOrder?.fam ?? 'engine';
      if (!tier && firstOrder && firstOrder.fam === fam) tier = firstOrder.tier;
      // default tier: the one that feeds the goal craft (two of these make the next), else the highest sold
      if (!tier || tier > maxT) tier = goalFam === fam && g ? Math.max(1, Math.min(maxT, g.tier - 1)) : maxT;
      const need = (cost: number) => (s.cash >= cost ? null : h('small', { class: 'short' }, `$${fmt(cost - s.cash)} more`));
      const buyBtn = (cost: number, label: string, onBuy: () => void, aria: string) => h('button', {
        class: `btn sm buy${s.cash < cost ? ' off' : ' primary'}`, 'aria-label': aria,
        onclick: () => { if (s.cash >= cost) { onBuy(); sfx.cash(); } else app.toast(`Need $${fmt(cost - s.cash)} more`); build(); },
      }, h('span', { class: 'stack' }, label, need(cost)));

      // ---- Best buy: one recommendation tied to the next car (the guide points here on the first visit)
      const { pick, affordable } = shopPick(s);
      const runPick = () => {
        if (!pick) return;
        if (pick.kind === 'order') { fam = pick.fam; tier = pick.tier; tab = 'parts'; doOrder(pick.fam, pick.tier); }
        else if (pick.kind === 'tune') game.buyTune(s.activeCar);
        else game.buyUpgrade(pick.id);
      };
      // 1.28: compact, so the tab content leads (the coach still points at [data-coach=shop-pick])
      const best = pick ? h('section', { class: `best-buy ux-banner sh-best${affordable ? '' : ' saving'}`, 'data-coach': 'shop-pick',
        'data-coach-text': affordable ? `Best buy: ${pick.title} for $${fmt(pick.price)}. ${pick.why}` : `Save up: ${pick.title} costs $${fmt(pick.price)}.` },
        h('div', { class: 'ux-txt' }, h('small', {}, affordable ? 'Best buy now' : 'Save up for'), h('b', {}, pick.title), h('span', { class: 'sh-why' }, pick.why)),
        buyBtn(pick.price, `$${fmt(pick.price)}`, runPick, `Buy ${pick.title} for $${pick.price}`)) : null;

      const doOrder = (f: Family, t: number, pol = false) => {
        const ev = game.orderPart(f, t, undefined, pol);
        if (ev.some((e) => e.type === 'place')) app.toast(`T${t} ${FAMILIES[f].name} is on your bench`);
        else if (!ev.some((e) => e.type === 'invalid')) app.toast(`T${t} ${FAMILIES[f].name} is first in the crate queue — make room on the bench`);
      };

      const tabBtn = (id: ShopTab, label: string) => h('button', {
        class: `seg${tab === id ? ' on' : ''}`, role: 'tab', 'aria-selected': String(tab === id),
        // 1.32 scroll in the next frame (its layout happens anyway), not right after the rebuild (a second, forced layout)
        onclick: () => { tab = id; build(); requestAnimationFrame(() => { if (body.isConnected) body.scrollIntoView?.({ block: 'nearest' }); }); },
      }, label);

      // ---- Parts (1.28 Compare & Order): 1 the part family as big art cards, 2 one tier selector, 3 the fitted part
      // beside the selected one with the real stat change, a one-line verdict, and one order button with the exact
      // price after options (Polished changes the art, the numbers and the button together).
      const parts = () => {
        const pol = polished && B.polishedOrdersOpen(s);
        const q: Part['q'] = pol ? 'polished' : 'std';
        const price = B.orderPrice(s, tier, pol);
        const F0 = FAMILIES[fam!];
        const sel: Part = { id: -1, f: fam!, t: tier, q };
        const cmp = compareOnCar(s, sel, s.activeCar);
        const now = cmp.fitted;
        const st = F0.stat as 'top' | 'accel' | 'grip';
        const cap = carCap(s, s.activeCar);
        const dStat = statChange(st, cmp.before[st], cmp.after[st]);
        const selName = `T${tier}${pol ? ' Polished' : ''} ${F0.name}`;
        // the one-line verdict: an upgrade on the car you drive, a buy for merging, or a part the car's cap holds back
        const held = [...B.allParts(s), ...B.shelfParts(s)].filter((p) => p.f === fam && p.t === tier).length;
        const pairNote = held ? ` You hold ${held} T${tier} ${held === 1 ? F0.name : F0.plural}${held % 2 ? ', so this one makes a pair' : ''}.` : '';
        const lock = lockInfo(s, sel, s.activeCar);
        const v: { kind: 'up' | 'merge' | 'cap'; tag: string; text: string } =
          cmp.verdict > 0
            ? { kind: 'up', tag: cmp.capped ? 'Upgrade · over the cap' : 'Upgrade', text: cmp.capped ? `${cmp.text}. Your ${car.model} fits up to T${cap}: the rest is Overbuilt.` : `${cmp.text} on your ${car.model}.` }
            : now && now.t >= tier
              ? { kind: 'merge', tag: 'For merging', text: `Your fitted ${partLabel(now)} is better — buy this to merge: two T${tier} ${F0.plural} make a T${tier + 1}.${pairNote}` }
              : { kind: 'cap', tag: 'Needs a higher car', text: `${lock ? `${lock.why}. ${lock.opens}.` : `Your ${car.model} fits up to T${cap}.`} Two of these still merge into a T${tier + 1}.` };
        const goalLine = goalFam === fam && g ? (() => {
          const { have, need: n } = ingredients(s, fam!, g.tier);
          const add = tier < g.tier ? 2 ** (tier - 1) : 0;
          if (have >= n) return `For the ${g.car.model}: you already hold enough ${F0.plural} to craft the T${g.tier} — merge them up, no purchase needed.`;
          return add ? `For the ${g.car.model}: T${g.tier} ${F0.name} ingredients ${have}/${n} → ${Math.min(n, have + add)}/${n}. Merging them counts as the craft.` : null;
        })() : null;
        const art = (f: Family, t: number, qq: Part['q'], x?: Part['x']) => h('img', { class: 'sp-art', src: partArtUrl(f, t, qq, x), alt: '', draggable: 'false' });
        const famCard = (f: Family) => {
          const on = f === fam;
          const fit = fitted(s, s.activeCar)[f];
          return h('button', {
            class: `sp-fam${on ? ' on' : ''}`, 'aria-pressed': String(on), 'aria-label': `${FAMILIES[f].name}: ${FAMILIES[f].statLabel}`,
            onclick: () => { fam = f; tier = 0; build(); },
          }, art(f, on ? tier : (fit?.t ?? maxT), 'std'),
          h('b', {}, FAMILIES[f].name), h('small', {}, f === goalFam ? `Goal · ${FAMILIES[f].statLabel}` : FAMILIES[f].statLabel));
        };
        const tierBtn = (t: number) => h('button', {
          class: `sp-tier${t === tier ? ' on' : ''}`, 'aria-pressed': String(t === tier), style: `--tier-c:${metalFor(t)}`,
          'aria-label': `T${t} ${MATERIAL[t]}, $${B.orderPrice(s, t, pol)}`,
          onclick: () => { tier = t; build(); },
        }, h('b', {}, `T${t}`), h('small', {}, `$${fmt(B.orderPrice(s, t, pol))}`));
        const statVal = (stats: { top: number; accel: number; grip: number }) => h('span', { class: 'sp-stat' }, h('b', {}, statText(st, stats[st])), h('small', {}, F0.statLabel));
        const stage = s.tune?.[s.activeCar] ?? 0;
        const tPrice = purchaseInfo(s, `tune:${s.activeCar}`)?.price ?? tunePrice(s.activeCar, stage);
        const full = !B.firstFree(s);
        return [
          h('div', { class: 'ux-hd' }, h('span', { class: 'ux-step' }, h('span', {}, '1')), h('h3', {}, 'Choose a part')),
          h('div', { class: 'sp-fams' }, ...ACTIVE_FAMILIES.map(famCard)),
          h('div', { class: 'ux-hd' }, h('span', { class: 'ux-step' }, h('span', {}, '2')), h('h3', {}, 'Choose a tier'),
            h('span', { class: 'ux-tier', style: `--tier-c:${metalFor(tier)}` }, `T${tier} · ${MATERIAL[tier]}`)),
          h('div', { class: 'sp-tiers', role: 'group', 'aria-label': 'Tier' }, ...Array.from({ length: maxT }, (_, k) => tierBtn(k + 1)),
            h('div', { class: 'sp-tier lock', 'aria-label': `T${maxT + 1} and up: merge them on the bench` }, h('b', {}, `T${maxT + 1}+`), h('small', {}, 'merge only'))),
          B.polishedOrdersOpen(s) ? h('div', { class: 'ux-seg sp-q', role: 'group', 'aria-label': 'Quality' },
            h('button', { 'aria-pressed': String(!pol), onclick: () => { polished = false; build(); } }, `Standard · $${fmt(B.orderPrice(s, tier))}`),
            h('button', { 'aria-pressed': String(pol), onclick: () => { polished = true; build(); } }, `Polished +15% · $${fmt(B.orderPrice(s, tier, true))}`)) : null,
          h('div', { class: 'ux-hd' }, h('span', { class: 'ux-step' }, h('span', {}, '3')), h('h3', {}, `Compare on your ${car.model}`)),
          h('div', { class: 'sp-cmp' },
            h('div', { class: 'sp-card fitted' },
              h('div', { class: 'sp-lbl' }, 'Fitted', now ? h('span', { class: 'ux-tier', style: `--tier-c:${metalFor(now.t)}` }, `T${now.t}`) : null),
              now ? art(now.f, now.t, now.q, now.x) : h('span', { class: 'sp-art empty', html: familyIcon(fam!), 'aria-hidden': 'true' }),
              h('div', { class: 'sp-name' }, now ? `${partLabel(now)}${now.q !== 'std' ? ` · ${qualityName(now.q)}` : ''}` : 'Empty slot'),
              statVal(cmp.before)),
            h('span', { class: 'sp-vs', 'aria-hidden': 'true' }),
            h('div', { class: `sp-card selected ${v.kind}` },
              h('div', { class: 'sp-lbl' }, 'Selected', h('span', { class: 'ux-tier', style: `--tier-c:${metalFor(tier)}` }, `T${tier}`)),
              art(fam!, tier, q),
              h('div', { class: 'sp-name' }, `${selName}`),
              h('span', { class: 'sp-stat' }, h('b', {}, statText(st, cmp.after[st])),
                h('small', { class: dStat > 0 ? 'up' : dStat < 0 ? 'down' : '' }, dStat ? `${changeText(st, dStat)} if fitted` : 'no change')))),
          h('div', { class: `sp-verdict ${v.kind}` }, h('b', {}, v.tag), h('span', {}, v.text)),
          goalLine ? h('p', { class: 'sp-goal' }, goalLine) : null,
          h('button', {
            class: `btn wide sp-order${s.cash < price ? ' off' : ' primary'}`, 'aria-label': `Order a ${selName} for $${price}`,
            onclick: () => { if (s.cash >= price) { doOrder(fam!, tier, pol); sfx.cash(); } else app.toast(`Need $${fmt(price - s.cash)} more`); build(); },
          }, h('span', { class: 'stack' }, `Order ${selName} · $${fmt(price)}`, s.cash < price ? h('small', { class: 'short' }, `$${fmt(price - s.cash)} more`) : null)),
          h('p', { class: 'sp-note' }, full ? 'Bench and rack are full: it waits first in the crate queue until you make room.' : `Delivered to your bench. Sold up to T${maxT}; T${maxT + 1} and up are merged.`),
          h('div', { class: 'ux-rows sp-more' },
            h('div', { class: 'ux-row amber' }, h('span', { class: 'ux-ico' }, icon('fit')),
              h('div', { class: 'ux-txt' }, h('b', {}, stage < TUNE_STAGES ? `Tune-up ${stage + 1}/${TUNE_STAGES}` : 'Fully tuned'),
                h('span', {}, stage < TUNE_STAGES ? tuneGain(s).replace('speed, acceleration and grip', 'speed, accel and grip') : `+${stage * 2}% speed, acceleration and grip`)),
              stage < TUNE_STAGES ? buyBtn(tPrice, `$${fmt(tPrice)}`, () => { game.buyTune(s.activeCar); previewFitted(game.state, s.activeCar); app.toast(`${car.model} tuned to stage ${stage + 1}`); }, `Tune-up stage ${stage + 1} for $${tPrice}`) : h('span', { class: 'd done' }, '✓')),
            h('button', { class: 'ux-row cyan', onclick: () => { tab = 'scrap'; build(); } }, h('span', { class: 'ux-ico' }, icon('scrap')),
              h('div', { class: 'ux-txt' }, h('b', {}, `Scrap · ${fmt(s.scrap)}`), h('span', {}, `Best use: ${scrapUse(s).text}`)), h('span', { class: 'ux-chev', 'aria-hidden': 'true' }))),
        ];
      };

      // ---- Scrap workshop: order a chosen part, polish a part, sort spares, crates (all paid in scrap)
      const scrapTab = () => {
        if (!sTier || sTier > maxT) sTier = tier && tier <= maxT ? tier : maxT;
        const cost = scrapOrderCost(sTier);
        const back = SCRAP_VALUE[sTier];
        const gain = partGain(s, s.activeCar, { f: fam!, t: sTier, q: 'std' });
        const full = !B.firstFree(s);
        const scrapBtn = (price: number, label: string, onBuy: () => void, aria: string) => h('button', {
          class: `btn sm buy${s.scrap < price ? ' off' : ' primary'}`, 'aria-label': aria,
          onclick: () => { if (game.state.scrap >= price) { onBuy(); sfx.cash(); } else app.toast(`Need ${fmt(price - game.state.scrap)} more scrap`); build(); },
        }, h('span', { class: 'stack' }, label, s.scrap < price ? h('small', { class: 'short' }, `${fmt(price - s.scrap)} more`) : null));
        const famBtn = (f: Family) => h('button', {
          'aria-pressed': String(f === fam), onclick: () => { fam = f; build(); },
        }, FAMILIES[f].name);
        const tierBtn = (t: number) => h('button', {
          class: `sp-tier${t === sTier ? ' on' : ''}`, 'aria-pressed': String(t === sTier), style: `--tier-c:${metalFor(t)}`,
          'aria-label': `T${t} ${MATERIAL[t]}, ${scrapOrderCost(t)} scrap`,
          onclick: () => { sTier = t; build(); },
        }, h('b', {}, `T${t}`), h('small', {}, fmt(scrapOrderCost(t))));
        const goalLine = goalFam === fam && g ? (() => {
          const { have, need: n } = ingredients(s, fam!, g.tier);
          const add = sTier < g.tier ? 2 ** (sTier - 1) : 0;
          return add && have < n ? `For the ${g.car.model}: ingredients ${have}/${n} → ${Math.min(n, have + add)}/${n}. You still merge the T${g.tier} yourself — that is the craft.` : null;
        })() : null;
        const doScrapOrder = () => {
          const ev = game.scrapOrder(fam!, sTier);
          if (ev.some((e) => e.type === 'place')) app.toast(`T${sTier} ${FAMILIES[fam!].name} is on your bench · −${cost} scrap`);
          else if (!ev.some((e) => e.type === 'invalid')) app.toast(`T${sTier} ${FAMILIES[fam!].name} is first in the crate queue — make room on the bench`);
        };
        // Polish: fitted parts first (active car, then the others), then useful spares
        const spares = P.spareParts(s);
        type Cand = { part: Part; car: CarId | null; label: string };
        const cands: Cand[] = [];
        const cars = [s.activeCar, ...s.owned.filter((c) => c !== s.activeCar).reverse()];
        for (const c of cars) for (const f of ACTIVE_FAMILIES) {
          const p = s.installed?.[c]?.[f];
          if (p && p.q === 'std') cands.push({ part: p, car: c, label: `Fitted to your ${carById(c).model}` });
        }
        for (const u of spares) if (u.part.q === 'std' && u.uses.some((x) => x.kind === 'fit' || x.kind === 'spare')) cands.push({ part: u.part, car: null, label: u.uses[0].text });
        const polishRow = (c: Cand) => {
          const pc = polishCost(c.part.t);
          const car = c.car ?? s.activeCar;
          const trial = structuredClone(s);
          const before = computeLoadout(s, car).stats;
          if (c.car) trial.installed[c.car]![c.part.f]!.q = 'polished';
          else ((trial.installed[car] ??= {})[c.part.f] = { ...c.part, q: 'polished' });
          const after = computeLoadout(trial, car).stats;
          const d = statDelta(c.part.f, before, after);
          return h('div', { class: 'row polish-row' }, h('span', { class: 'up-ico', html: familyIcon(c.part.f), 'aria-hidden': 'true' }),
            h('div', { class: 'grow' }, h('div', { class: 't' }, `${partLabel(c.part)} → Polished`),
              h('div', { class: 'd' }, `${c.label}${c.car && d && !d.startsWith('no') ? ` · ${d}` : ''}`)),
            scrapBtn(pc, `${fmt(pc)} scrap`, () => { const ev = game.polishPart(c.part.id); if (ev.some((e) => e.type === 'polish')) app.toast(`${partLabel(c.part)} polished · −${pc} scrap`); }, `Polish the ${partLabel(c.part)} for ${pc} scrap`));
        };
        const unusedAll = spares.filter((u) => u.verdict === 'recycle' && !u.starred);
        // 1.28 Scrap Counter: unused spares start selected, spares with a use start kept (tap either to change);
        // the preview is the exact return, by the same rule that presses them. Starred parts are never offered.
        const pickable = [...unusedAll, ...spares.filter((u) => u.verdict === 'keep' && !u.starred)];
        const isPicked = (u: P.PartUses) => recyclePick.get(u.part.id) ?? u.verdict === 'recycle';
        const picked = pickable.filter(isPicked);
        const prev = B.recyclePreview(s, picked.map((u) => u.part.id));
        const prevAll = B.recyclePreview(s, unusedAll.map((u) => u.part.id));
        // 1.17: the one clear use for scrap now (core/scrapUse.ts), first and one tap
        const use = scrapUse(s);
        const useBtn = use.kind === 'order' ? scrapBtn(use.cost, 'Order', () => { const ev = game.scrapOrder(use.family, use.tier); if (ev.some((e) => e.type === 'place')) app.toast(`T${use.tier} ${FAMILIES[use.family].name} is on your bench · −${use.cost} scrap`); else if (!ev.some((e) => e.type === 'invalid')) app.toast(`T${use.tier} ${FAMILIES[use.family].name} is first in the crate queue — make room on the bench`); }, `${use.text} for ${use.cost} scrap`)
          : use.kind === 'polish' ? scrapBtn(use.cost, 'Polish', () => { const ev = game.polishPart(use.partId); if (ev.some((e) => e.type === 'polish')) app.toast(`T${use.tier} ${FAMILIES[use.family].name} polished · −${use.cost} scrap`); }, `${use.text} for ${use.cost} scrap`) : null;
        // 1.26 Parts Counter: the scrap catalog (fixed prices, fitted at once, one part pinned) lives in Parts Storage
        const catAll = scrapCatalog(s, s.activeCar);
        const cat = catAll.filter((c) => c.better);
        const pin = partPinView(s);
        const armed = F.armedKits(s)[0];
        const fabOk = F.fabOpen(s);
        const kitsOwned = KITS.reduce((a, k) => a + F.kitCount(s, k.id), 0);
        const img = (p: Pick<Part, 'f' | 't' | 'q' | 'x'>) => h('img', { src: partArtUrl(p.f, p.t, p.q, p.x), alt: '', draggable: 'false' });
        const row = (id: NonNullable<typeof scrapOpen>, artEl: HTMLElement, title: string, status: string, hl: string | null) => h('button', {
          class: `ux-row cyan sc-row${scrapOpen === id ? ' open' : ''}`, 'aria-expanded': String(scrapOpen === id), 'data-row': id,
          onclick: () => { scrapOpen = scrapOpen === id ? null : id; build(); },
        }, artEl, h('div', { class: 'ux-txt' }, h('b', {}, title), h('span', {}, status), hl ? h('span', { class: 'ux-hl' }, hl) : null), h('span', { class: 'ux-chev', 'aria-hidden': 'true' }));
        const stack = (els: HTMLElement[], fallback: HTMLElement) => h('span', { class: 'ux-art sc-art', 'aria-hidden': 'true' }, ...(els.length ? els : [fallback]));
        // ---- Recycle Parts: the parts it will press (tap one to leave it out), the exact return, then one button
        const recyclePanel = () => {
          if (!pickable.length) return h('div', { class: 'sc-panel' }, h('p', { class: 'd' }, spares.length ? 'Every spare is starred to keep.' : 'No spare parts on the bench or rack.'),
            spares.length ? h('button', { class: 'btn wide', onclick: () => openSpares(app, build) }, `Pick parts one by one · ${spares.length}`) : null);
          const SHOW = 15;
          const tile = (u: P.PartUses) => {
            const on = isPicked(u);
            const use = u.verdict === 'keep' ? u.uses[0] : null;
            return h('button', {
              class: `sc-pick${on ? ' on' : ''}${use ? ' has-use' : ''}`, 'aria-pressed': String(on),
              'aria-label': `${partLabel(u.part)}${use ? ` (${use.text})` : ''}: ${on ? 'recycle' : 'keep'}, +${u.scrap} scrap`,
              onclick: () => { recyclePick.set(u.part.id, !on); build(); },
            }, h('span', { class: 'sc-tile', html: partTileHtml(u.part.f, u.part.t, u.part.q, 'mini', '', u.part.x), 'aria-hidden': 'true' }),
            h('small', {}, use && !on ? 'has use' : `+${fmt(u.scrap)}`));
          };
          return h('div', { class: 'sc-panel' },
            h('p', { class: 'sc-lead' }, `${picked.length} selected · ${unusedAll.length} unused${pickable.length > unusedAll.length ? `, ${pickable.length - unusedAll.length} with a use (kept unless you tap them)` : ''}`),
            h('div', { class: 'sc-picks' }, ...pickable.slice(0, SHOW).map(tile),
              pickable.length > SHOW ? h('span', { class: 'sc-more' }, `+${pickable.length - SHOW} more`) : null),
            h('div', { class: 'sc-out' }, h('span', {}, `${prev.count} part${prev.count === 1 ? '' : 's'}`), h('b', {}, `+${fmt(prev.scrap)} scrap`),
              h('small', {}, `${s.scrap.toLocaleString('en-US')} → ${(s.scrap + prev.scrap).toLocaleString('en-US')}`)),
            h('button', {
              class: `btn wide sc-go${prev.count ? ' primary' : ' off'}`, 'aria-label': `Recycle ${prev.count} parts for ${prev.scrap} scrap`,
              onclick: () => {
                if (!prev.count) { app.toast('Select a part to recycle'); return; }
                const ev = game.recycleParts(picked.map((u) => u.part.id));
                const got = ev.reduce((a, e) => a + (e.type === 'scrap' ? e.value : 0), 0);
                if (got) { sfx.scrap(); app.toast(`Recycled ${ev.filter((e) => e.type === 'scrap').length} parts · +${fmt(got)} scrap`); }
                recyclePick.clear();
                build();
              },
            }, `Recycle ${prev.count} · +${fmt(prev.scrap)} scrap`),
            h('p', { class: 'sp-note' }, 'Fitted and starred parts are never pressed.'),
            h('button', { class: 'btn wide', onclick: () => openSpares(app, build) }, `Pick parts one by one · ${spares.length} spare${spares.length === 1 ? '' : 's'}`));
        };
        // ---- Order Parts: the scrap catalog for the car you drive, then any part for scrap, then polish
        const orderPanel = () => h('div', { class: 'sc-panel' },
          h('div', { class: 'ux-banner sc-cat' }, h('div', { class: 'ux-txt' }, h('small', {}, `Catalog · ${car.model}`),
            h('b', {}, pin && !pin.done ? `Pinned: ${pin.title} · ${pin.progress}` : cat.length ? `${cat.map((c) => `T${c.tier} ${FAMILIES[c.family].name}`).join(' · ')} · ${fmt(cat[0].scrap)} scrap each, fitted at once` : catAll.length ? 'Catalog complete: your car runs every catalog part' : 'No catalog parts for this car yet')),
            h('button', { class: 'btn sm', onclick: () => openShelf(app, { catalog: true, onChange: build }) }, 'Open')),
          h('h4', { class: 'sc-h' }, 'Any part for scrap'),
          h('div', { class: 'ux-seg', role: 'group', 'aria-label': 'Part family' }, ...ACTIVE_FAMILIES.map(famBtn)),
          h('div', { class: 'sp-tiers' }, ...Array.from({ length: maxT }, (_, k) => tierBtn(k + 1))),
          h('div', { class: 'sc-order' },
            h('img', { class: 'sp-art', src: partArtUrl(fam!, sTier, 'std'), alt: '' }),
            h('div', { class: 'grow' }, h('b', {}, `T${sTier} ${FAMILIES[fam!].name}`),
              h('span', { class: gain.better ? 'up' : '' }, gain.text),
              goalLine ? h('span', { class: 'goal' }, goalLine) : null,
              h('small', {}, `Recycles for ${back} scrap later.${full ? ' Bench full: it waits in the crate queue.' : ''}`))),
          scrapBtn(cost, `Order T${sTier} ${FAMILIES[fam!].name} · ${fmt(cost)} scrap`, doScrapOrder, `Order a T${sTier} ${FAMILIES[fam!].name} for ${cost} scrap`),
          h('h4', { class: 'sc-h' }, `Polish · +${Math.round((QUALITY_BONUS - 1) * 100)}% of a part's stat`),
          ...(cands.length ? cands.slice(0, 6).map(polishRow) : [h('p', { class: 'd' }, 'Every fitted part is already Polished or Mint.')]));
        const r = restoreInfo(s, s.activeCar);
        const kit = (k: typeof KITS[number] | undefined) => h('span', { class: 'sc-kit' }, k?.icon ?? '⚡');
        return [
          h('div', { class: 'sc-bal' },
            h('div', { class: 'sc-amt' }, icon('scrap'), h('b', {}, s.scrap.toLocaleString('en-US')), h('span', {}, 'scrap')),
            use.kind !== 'none' ? h('div', { class: 'sc-use' }, h('div', { class: 'grow' }, h('small', {}, 'Best use'), h('span', {}, use.text)), useBtn) : null),
          h('div', { class: 'ux-rows sc-rows' },
            row('recycle', stack(unusedAll.slice(0, 3).map((u) => img(u.part)), h('span', { class: 'sc-ico' }, icon('recycle'))), 'Recycle Parts',
              spares.length ? `${spares.length} spare${spares.length === 1 ? '' : 's'} · ${unusedAll.length} unused` : 'No spares',
              unusedAll.length ? `+${fmt(prevAll.scrap)} scrap` : null),
            scrapOpen === 'recycle' ? recyclePanel() : null,
            row('order', stack(catAll.slice(0, 3).map((c) => img({ f: c.family, t: c.tier, q: 'std' })), h('span', { class: 'sc-ico' }, icon('shop'))), 'Order Parts',
              pin && !pin.done ? `Pinned: ${pin.title}` : !catAll.length ? 'Order any part for scrap' : cat.length ? `${cat.length} catalog upgrade${cat.length === 1 ? '' : 's'} for your ${car.model}` : 'Catalog complete',
              cat.length ? `${fmt(cat[0].scrap)} scrap each` : null),
            scrapOpen === 'order' ? orderPanel() : null,
            row('kits', stack(armed ? [kit(armed)] : [], kit(undefined)), 'Race Kits',
              !fabOk ? `Opens with your ${FAB_OPEN_CARS}th car` : armed ? `Next race: ${armed.name}` : kitsOwned ? 'None equipped for the next race' : 'Craft one for your next race',
              fabOk ? armed ? armed.effect : `${fmt(F.kitPrice(s))} scrap each` : null),
            scrapOpen === 'kits' ? h('div', { class: 'sc-panel' }, fabBench(app, build, { title: false })) : null),
          h('div', { class: 'sc-more2' },
            h('button', { class: 'btn sc-tile2', onclick: () => openBuilds(app, s.activeCar, build) }, icon('store'),
              h('span', { class: 'stack' }, 'Build Sheet', h('small', {}, PJ.buildsOpen(s) ? `${PJ.buildLevel(s, s.activeCar)}/${PJ.BUILD_LEVEL_MAX} · donate spares` : 'Opens with the Ironhorse 455'))),
            h('button', {
              class: `btn sc-tile2${r.locked ? ' off' : ''}`, 'aria-label': `Concours restoration for your ${car.model}: ${r.locked ?? `${r.stage} of ${r.of}`}`,
              onclick: () => { if (r.locked) { app.toast(r.locked); return; } close(); openMechanic(app, { area: 'body', returnTo: () => openShop(app, undefined, 'scrap') }); },
            }, icon('paint'), h('span', { class: 'stack' }, 'Restoration', h('small', {}, r.locked ? '🔒 locked' : r.maxed ? `${r.stage}/${r.of} · complete` : `${r.stage}/${r.of} · ${fmt(r.cost)} scrap`)))),
          h('p', { class: 'sp-note' }, 'Scrap comes from recycling spare parts. It never turns into cash.'),
        ];
      };

      // ---- Crates: random parts for scrap (or a family crate for cash), odds shown up front
      const crates = () => {
        const odds = CRATE_TIER_ODDS[Math.min(s.upgrades.crateTier, CRATE_TIER_ODDS.length - 1)].map((w, i) => (w > 0 ? `${Math.round(w * 100)}% T${i + 1}` : '')).filter(Boolean).join(', ');
        const full = !B.firstFree(s);
        const crateBtn = (cost: number, cur: 'scrap' | 'cash', run: () => void, aria: string) => {
          const have = cur === 'cash' ? s.cash : s.scrap;
          const label = cur === 'cash' ? `$${fmt(cost)}` : `${fmt(cost)} scrap`;
          return h('button', {
            class: `btn sm buy${have < cost ? ' off' : ' primary'}`, 'aria-label': aria,
            onclick: () => { if (have < cost) app.toast(cur === 'cash' ? `Need $${fmt(cost - have)} more` : `Need ${fmt(cost - have)} more scrap`); else { run(); sfx.cash(); } build(); },
          }, h('span', { class: 'stack' }, label, have < cost ? h('small', { class: 'short' }, cur === 'cash' ? `$${fmt(cost - have)} more` : `${fmt(cost - have)} more`) : null));
        };
        return [
          h('p', { class: 'd' }, `A crate is a surprise part: cheaper than a chosen order, but the tier is luck. Crates now hold ${odds}.${full ? ' Your bench is full: crates wait in the queue until you make room.' : ''}`),
          h('div', { class: 'fams' }, ...ACTIVE_FAMILIES.map((f) => h('button', {
            class: `btn fam-pick${f === fam ? ' on' : ''}`, 'aria-pressed': String(f === fam), onclick: () => { fam = f; build(); },
          }, h('span', { html: familyIcon(f), 'aria-hidden': 'true' }), FAMILIES[f].name, h('small', {}, f === goalFam ? 'Goal' : FAMILIES[f].statLabel)))),
          h('div', { class: 'row' }, h('span', { class: 'up-ico', 'aria-hidden': 'true' }, '?'),
            h('div', { class: 'grow' }, h('div', { class: 't' }, 'Mystery crate'), h('div', { class: 'd' }, 'One random part, any family · paid in scrap')),
            crateBtn(purchaseInfo(s, 'crate:std')?.price ?? CRATE_SCRAP_COST, 'scrap', () => game.buyCrate('std'), `Mystery crate for ${purchaseInfo(s, 'crate:std')?.price ?? CRATE_SCRAP_COST} scrap`)),
          h('div', { class: 'row' }, h('span', { class: 'up-ico', html: familyIcon(fam!), 'aria-hidden': 'true' }),
            h('div', { class: 'grow' }, h('div', { class: 't' }, `${FAMILIES[fam!].name} crate`), h('div', { class: 'd' }, `A random-tier ${FAMILIES[fam!].name.toLowerCase()} part · paid in scrap`)),
            crateBtn(purchaseInfo(s, `crate:targeted:${fam}`)?.price ?? TARGETED_CRATE_SCRAP_COST, 'scrap', () => game.buyCrate('targeted', fam!), `${FAMILIES[fam!].name} crate for ${TARGETED_CRATE_SCRAP_COST} scrap`)),
          h('div', { class: 'row' }, h('span', { class: 'up-ico', html: familyIcon(fam!), 'aria-hidden': 'true' }),
            h('div', { class: 'grow' }, h('div', { class: 't' }, `${FAMILIES[fam!].name} crate · cash`), h('div', { class: 'd' }, `The same random-tier ${FAMILIES[fam!].name.toLowerCase()} part, paid in cash`)),
            crateBtn(purchaseInfo(s, `crate:cash:${fam}`)?.price ?? TARGETED_CRATE_CASH_COST, 'cash', () => game.buyCrate('cash', fam!), `${FAMILIES[fam!].name} crate for $${TARGETED_CRATE_CASH_COST}`)),
        ];
      };

      // ---- Garage upgrades (1.9 paths): Bench, Parts Shelf and Workshop counter first, each rank with its current
      // benefit, next benefit, exact price and what still locks it, side by side; the other upgrades and every rank's
      // ladder sit behind one tap ("More upgrades").
      const garage = () => {
        const full = P.offlinePayout(s, P.offlineMaxS(s));
        const yard = P.stagePurse(s);
        const hrs = P.offlineMaxS(s) / 3600;
        const card = (u: typeof UPGRADES[number]) => {
          const lvl = s.upgrades[u.id] ?? 0;
          const next = u.levels[lvl];
          const fx = P.upgradeEffect(s, u.id);
          const look = UPGRADE_LOOK[u.id];
          const lock = next ? P.upgradeLock(s, u.id) : null;
          const price = P.upgradeCost(s, u.id);
          const credit = P.upgradeCreditOf(s, u.id);
          return h('div', { class: `row up-row up-${u.id}${lock ? ' locked' : ''}` },
            h('span', { class: 'up-ico', 'aria-hidden': 'true' }, look.icon),
            h('div', { class: 'grow' },
              h('div', { class: 't' }, u.name, u.levels.length > 1 ? h('span', { class: 'lvl' }, ` ${lvl}/${u.levels.length}`) : null),
              h('div', { class: 'kind' }, `${look.kind} · ${u.about}`),
              h('div', { class: 'd' }, h('b', {}, 'Now: '), fx.now || 'Standard'),
              next ? h('div', { class: 'd' }, h('b', {}, `Next (rank ${lvl + 1}): `), next.label) : h('div', { class: 'd done' }, 'Fully upgraded'),
              next ? h('div', { class: 'd' }, h('b', {}, 'Price: '), `$${fmt(price ?? next.cost)}`, credit ? ` ($${fmt(next.cost)} less $${fmt(credit)} of contributed parts)` : '',
                lock ? h('span', { class: 'lock-tag' }, ` · 🔒 ${lock}`) : null) : null,
              moreUpgrades && u.levels.length > 1 ? h('ol', { class: 'up-ladder' }, ...u.levels.map((l, i) => h('li', { class: i < lvl ? 'done' : '' },
                `${i < lvl ? '✓ ' : ''}$${fmt(l.cost)} · ${l.label}${l.opens && !s.owned.includes(l.opens) ? ` (opens with the ${carById(l.opens).model})` : ''}`))) : null,
              next && !lock && u.path ? h('button', { class: 'btn sm', onclick: () => openShelf(app, { mode: 'contribute', upgrade: u.id, onChange: build }) }, 'Pay with spare parts') : null),
            next && !lock && price !== null ? buyBtn(price, `$${fmt(price)}`, () => { game.buyUpgrade(u.id); app.toast(`${u.name} rank ${lvl + 1}: ${next.label}`); }, `${u.name}: ${next.label}, $${price}`)
              : next ? h('span', { class: 'lock-tag' }, '🔒') : h('span', { class: 'd done' }, '✓'));
        };
        const paths = UPGRADES.filter((u) => u.path);
        const shown = UPGRADES.filter((u) => !u.path && P.upgradeShown(s, u));
        const hidden = UPGRADES.filter((u) => !u.path && !P.upgradeShown(s, u));
        const first = shown.filter((u) => u.id === 'printer' || u.id === 'crateTier');
        return [
          h('p', { class: 'd' }, 'Permanent upgrades for your garage. Each rank does one thing, shown exactly; later ranks open as your garage grows.'),
          ...paths.map(card),
          ...(moreUpgrades ? shown : first).map(card),
          h('button', { class: 'btn wide', 'aria-expanded': String(moreUpgrades), onclick: () => { moreUpgrades = !moreUpgrades; build(); } },
            moreUpgrades ? 'Fewer upgrades' : `More upgrades · every rank${shown.length > first.length ? ` · ${shown.length - first.length} more` : ''}`),
          ...(moreUpgrades ? hidden.map((u) => h('div', { class: `row up-row locked up-${u.id}` },
            h('span', { class: 'up-ico', 'aria-hidden': 'true' }, UPGRADE_LOOK[u.id].icon),
            h('div', { class: 'grow' }, h('div', { class: 't' }, u.name), h('div', { class: 'kind' }, `${UPGRADE_LOOK[u.id].kind} · ${u.about}`),
              h('div', { class: 'd' }, `First rank $${fmt(u.levels[0].cost)}: ${u.levels[0].label}`)),
            h('span', { class: 'lock-tag' }, `🔒 ${SHOWS_WHEN[u.shows ?? 'always']}`))) : []),
          h('button', { class: 'btn wide', onclick: () => openShelf(app, { onChange: build }) }, h('span', { class: 'stack' }, `Parts Storage · ${B.shelfParts(s).length}/${B.shelfCap(s)}`, h('small', {}, 'Store over-cap parts, trade surplus toward a part, or pay part of an upgrade'))),
          h('h3', {}, 'While you are away'),
          h('p', { class: 'd away-note' }, `While the game is closed your crew does side jobs: up to $${fmt(full.cash)} for ${hrs} h away (${OFFLINE_BUDGET_RACES[Math.min(s.upgrades.lockup ?? 0, OFFLINE_BUDGET_RACES.length - 1)]}× the $${fmt(yard.cash)} win purse of ${yard.event.name}, your best open race), building evenly — $${fmt(P.offlinePayout(s, 3600).cash)} for an hour. Time past ${hrs} h isn't counted, and owning more cars doesn't add to it. Races pay more.`),
        ];
      };

      const style = () => {
        const kinds: [string, string, string, 'body' | 'wheels'][] = [
          ['paint', 'Colours', 'Bought once, fits every car', 'body'], ['livery', 'Liveries', 'Bought once, fits every car', 'body'],
          ['material', 'Premium paint', `Per car · for the ${car.model}`, 'body'], ['wheel', 'Wheel sets', 'Bought once, fits every car', 'wheels'],
        ];
        const items = S.shopItems(s, s.activeCar);
        return [
          h('p', { class: 'd' }, 'Colours, premium paint, liveries and wheel sets change how your cars look — never how fast they are. Preview them on your car in the Mechanic Shop before you buy; they show in the Showroom and on track.'),
          ...kinds.map(([kind, title, scope, area]) => {
            const list = items.filter((i) => i.kind === kind);
            const owned = list.filter((i) => S.owned(s, i, s.activeCar)).length;
            const next = STYLE_ITEMS.filter((i) => i.kind === kind && s.owned.length < i.opens).sort((a, b) => a.opens - b.opens)[0];
            const prices = list.filter((i) => !S.owned(s, i, s.activeCar)).map((i) => i.price);
            return h('div', { class: 'row style-row' }, h('span', { class: 'up-ico', 'aria-hidden': 'true' }, area === 'wheels' ? '◎' : '◆'),
              h('div', { class: 'grow' }, h('div', { class: 't' }, title, h('span', { class: 'lvl' }, ` ${owned}/${list.length} owned`)),
                h('div', { class: 'd' }, `${scope}${prices.length ? ` · $${fmt(Math.min(...prices))}${prices.length > 1 ? `–$${fmt(Math.max(...prices))}` : ''} cash` : ' · all owned'}${next ? ` · more with your ${['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'][next.opens] ?? `${next.opens}th`} car` : ''}`)),
              h('button', { class: 'btn sm', onclick: () => { close(); openMechanic(app, { area, returnTo: () => openShop(app, undefined, 'style') }); } }, 'Preview'));
          }),
          h('button', { class: 'btn wide primary', onclick: () => { close(); openMechanic(app, { area: 'body', returnTo: () => openShop(app, undefined, 'style') }); } }, 'Open Body and Paint'),
        ];
      };

      const goalNote = g ? h('span', { class: 'goal-note' }, h('b', {}, `Next car · ${g.car.model}: `),
        [!g.keystoneDone ? `craft T${g.tier} ${FAMILIES[g.family].name}` : '', g.event && !g.eventDone ? 'a race win' : '', s.rep < g.repNeed ? `${fmt(g.repNeed - s.rep)} more Rep` : ''].filter(Boolean).join(' · ') || 'ready') : null;

      body.replaceChildren(
        h('div', { class: 'sh-head' },
          h('button', { class: 'btn sm close', onclick: close }, 'Close'), // first in the DOM: the sheet focuses it; shown last
          h('div', { class: 'ux-title' }, h('h1', {}, 'Shop'), h('small', {}, car.model)),
          h('button', { class: 'btn sm mech-entry', 'aria-label': `Mechanic Shop: fit parts, wheels and paint on your ${car.model}`, onclick: () => { close(); openMechanic(app, { returnTo: () => openShop(app, undefined, tab) }); } },
            icon('fit'), 'Mechanic')),
        h('p', { class: 'wallet' }, h('span', { class: 'chip cash' }, `$${fmt(s.cash)}`), h('span', { class: 'chip scrap' }, `${fmt(s.scrap)} scrap`), ...(goalNote ? [goalNote] : [])),
        ...(best ? [best] : []),
        h('div', { class: 'segs five', role: 'tablist', 'aria-label': 'Shop sections' }, tabBtn('parts', 'Parts'), tabBtn('crates', 'Crates'), tabBtn('garage', 'Garage'), tabBtn('style', 'Style'), tabBtn('scrap', 'Scrap')),
        ...(tab === 'parts' ? parts() : tab === 'crates' ? crates() : tab === 'scrap' ? scrapTab() : tab === 'garage' ? garage() : style()).filter((x): x is NonNullable<typeof x> => !!x),
      );
    };
    build();
    return body;
  }, () => o.onDone?.());
}
