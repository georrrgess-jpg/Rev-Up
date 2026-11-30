// Parts Storage (1.9 "Parts Shelf", renamed and rebuilt in 1.16): storage off the merge board. Each stored part shows
// its family, tier and whether it fits the car you drive; Fit puts it straight on the car (the old part comes here),
// To board moves it back. Opened from the Garage's Parts Storage button (beside the board), from a picked-up part,
// from the board-full recovery, from the Shop's Garage tab and from the goal card.
// Surplus uses (trade toward a part, pay part of a Garage upgrade, recycle toward a scrap order) sit behind one tap;
// every use shows its exact payoff and cost before the button. The rules (and the protection of fitted and starred
// parts) live in core/shelf.ts. Refusals are said inside the sheet, and nothing moves when there is no room.
//
// 1.26 Parts Counter: Storage seen from a car (the Mechanic opens it on "Fits this car" for the car being serviced).
// Filter chips (All · Fits this car · Surplus · Higher tier), the stat change each part makes against what is fitted,
// why a part is locked and what opens it, a star to keep right in the row, an exact 1-for-1 Swap (core/shelf.ts
// exchangePart) and the scrap catalog with one pinned part (core/scrapUse.ts). The pinned part also shows on the
// result card (a result hook registered below).
import './css/shelf.css';
import './css/partsCounter.css';
import { sfx } from '../audio';
import * as B from '../core/board';
import type { SlotRef } from '../core/events';
import * as P from '../core/progression';
import * as SH from '../core/shelf';
import * as SU from '../core/scrapUse';
import * as I from '../core/install';
import type { GameState, Part } from '../core/state';
import { ACTIVE_FAMILIES, BATCH_MERGE_RANK, CarId, FAMILIES, Family, SHELF_SORT_RANK, UPGRADES, UpgradeId, carById, scrapOrderCost } from '../data/tables';
import { partTileHtml } from '../render/parts';
import type { App } from './app';
import { fmt, h } from './dom';
import { icon } from './icons';
import { partLabel } from '../core/partLabel'; // 1.21 one name per part (signature parts named)
import { sigCollection, sigLine } from './signature';
import { addResultHook } from './resultHooks';
import { carCap } from '../core/uprate';

export interface ShelfOpts {
  /** Open on a surplus use: 'trade', 'contribute' (with `upgrade`), 'recycle'. Opens the spare-parts section. */
  mode?: 'trade' | 'contribute' | 'recycle';
  upgrade?: UpgradeId;
  /** A part picked up on the board: offered first, with one tap to store it. */
  from?: SlotRef | null;
  /** Runs after each change (e.g. to refresh the Shop underneath) and when the sheet closes. */
  onChange?: () => void;
  /** 1.26 The car Storage is seen from (fit, compare, swap, catalog). Default: the car you drive. */
  car?: CarId;
  /** 1.26 The filter preselected (the Mechanic opens on 'fits'). */
  filter?: SH.StorageFilter;
  /** 1.26 Open scrolled to the scrap catalog (the Shop's Scrap tab). */
  catalog?: boolean;
}

const nameOf = (p: Pick<Part, 'f' | 't'>) => partLabel(p);
const FIT_WORD: Record<SH.StorageFit, string> = { up: 'Upgrade', fits: 'Fits', down: 'Spare', over: 'Over cap', no: 'No slot' };
const FILTER_WORD: Record<SH.StorageFilter, string> = { all: 'All', fits: 'Fits this car', surplus: 'Surplus', higher: 'Higher tier' };

/** The Parts Storage count for buttons: "2/4". */
export const storageCount = (s: Parameters<typeof SH.shelfView>[0]) => `${B.shelfParts(s).length}/${B.shelfCap(s)}`;

/** 1.26 The fitted and starred counts that bulk actions never touch. */
export function protectedCounts(s: GameState): { starred: number; fitted: number } {
  const fitted = Object.values(s.installed ?? {}).reduce((a, sl) => a + Object.values(sl ?? {}).filter(Boolean).length, 0);
  const live = new Set([...B.allParts(s), ...B.shelfParts(s)].map((p) => p.id));
  return { starred: (s.favorites ?? []).filter((id) => live.has(id)).length, fitted };
}

/** Open Parts Storage. Returns a function that closes it. */
export function openShelf(app: App, opts: ShelfOpts = {}): () => void {
  const game = app.game;
  let mode: NonNullable<ShelfOpts['mode']> = opts.mode ?? 'trade';
  let upgrade: UpgradeId | null = opts.upgrade ?? null;
  let surplusOpen = !!opts.mode;
  let target = 0; // index into tradeTargets
  const picked = new Set<number>();
  // the picked-up part is remembered by id: it is offered while it is still on the board
  const fromId = opts.from ? B.getPart(game.state, opts.from)?.id ?? null : null;
  let note: { text: string; bad: boolean } | null = null;
  // 1.26 Parts Counter
  let filter: SH.StorageFilter = opts.filter ?? 'all';
  let swapId: number | null = null; // the part whose 1-for-1 swap panel is open
  let swapFam: Family | null = null;
  let swapFit = true;
  let firstBuild = true;
  return app.sheet((close) => {
    const body = h('div', { class: 'shelf-sheet storage-sheet' });
    const say = (text: string, bad = false) => { note = { text, bad }; if (bad) sfx.invalid(); };
    const build = () => {
      const s = game.state;
      const carId: CarId = opts.car && s.owned.includes(opts.car) ? opts.car : s.activeCar;
      const view = SH.shelfView(s);
      const spares = P.spareParts(s);
      const unusedBench = spares.filter((u) => u.verdict === 'recycle' && !u.starred).map((u) => u.part);
      const over = SH.overCapParts(s);
      const live = new Set([...view.items.map((i) => i.part.id), ...unusedBench.map((p) => p.id)]);
      for (const id of [...picked]) if (!live.has(id)) picked.delete(id);
      const after = () => { build(); opts.onChange?.(); };
      const ids = [...picked];
      const car = carById(carId);
      const room = !!B.firstFree(s);

      const pickBox = (p: Part) => surplusOpen ? h('button', {
        class: `btn sm pick${picked.has(p.id) ? ' on' : ''}`, 'aria-pressed': String(picked.has(p.id)), 'aria-label': `${picked.has(p.id) ? 'Unselect' : 'Select'} the ${nameOf(p)} for a spare-parts use`,
        onclick: () => { if (picked.has(p.id)) picked.delete(p.id); else picked.add(p.id); build(); },
      }, picked.has(p.id) ? '✓' : '+') : null;

      /** Store one board part (refused here, with the reason, when Storage is full: the part stays put). */
      const store = (p: Part) => {
        if (SH.shelfFree(game.state) <= 0) { say(`Parts Storage is full (${view.cap}). The ${nameOf(p)} stays on the board: fit or move a stored part out first, or add room in the Shop's Garage tab.`, true); build(); return; }
        const ev = game.storeParts([p.id]);
        if (!ev.some((e) => e.type === 'invalid')) { sfx.place(); say(`${nameOf(p)} stored. It is safe here and won't merge until you move it back.`); }
        after();
      };

      const fitTag = (p: Part) => {
        const f = SH.storageFit(s, p, carId);
        return h('span', { class: `fit-tag ${f.kind}`, title: f.text }, FIT_WORD[f.kind]);
      };
      // family and tier in the title ("T7 Engine", in the family's colour), then quality and the fit word
      const meta = (p: Part) => h('div', { class: 'meta' },
        h('span', { class: 'fam-chip', style: `--fc:${FAMILIES[p.f].color}`, 'aria-label': `${FAMILIES[p.f].name}, tier ${p.t}` }, FAMILIES[p.f].name, h('b', {}, ` T${p.t}`)),
        p.q !== 'std' ? h('span', { class: 'q-chip' }, p.q === 'mint' ? 'Mint' : 'Polished') : null,
        fitTag(p));

      // ---- 1.26 star to keep, right in the row
      const starBtn = (p: Part) => {
        const on = B.isFavorite(s, p.id);
        return h('button', {
          class: `btn sm star${on ? ' on' : ''}`, 'aria-pressed': String(on),
          'aria-label': on ? `Unstar the ${nameOf(p)}` : `Star the ${nameOf(p)} to keep it out of trades and recycling`,
          onclick: () => { const ev = game.toggleFavorite(p.id); const e = ev.find((x) => x.type === 'favorite'); if (e && e.type === 'favorite') say(e.on ? `${nameOf(p)} starred: trades, swaps and recycling skip it.` : `${nameOf(p)} unstarred.`); after(); },
        }, on ? '★' : '☆');
      };
      // ---- 1.26 what the part does on this car, in numbers, and why it is locked
      const detail = (p: Part) => {
        const cmp = SH.compareOnCar(s, p, carId);
        const lock = SH.lockInfo(s, p, carId);
        return [
          h('div', { class: `d pc-cmp ${cmp.verdict > 0 ? 'up' : cmp.verdict < 0 ? 'down' : 'same'}` }, `${car.model}: ${cmp.text}`),
          lock ? h('div', { class: 'd pc-lock' }, h('b', {}, 'Locked '), lock.why) : null,
          lock ? h('div', { class: 'd pc-opens' }, h('b', {}, 'Opens '), lock.opens) : null,
        ];
      };

      // ---- 1.26 the 1-for-1 swap: pick what comes out; the exact in and out before the button
      const swapPanel = (p: Part) => {
        const tier = SH.exchangeTier(s, carId, p.t);
        const options = ACTIVE_FAMILIES.map((f) => SH.exchangePreview(s, p.id, carId, f, true));
        if (!swapFam || !ACTIVE_FAMILIES.includes(swapFam)) swapFam = (options.find((o) => o.better) ?? options[0])?.family ?? 'engine';
        const pv = SH.exchangePreview(s, p.id, carId, swapFam, swapFit);
        const out = { f: swapFam, t: tier };
        return h('div', { class: 'pc-swap', role: 'group', 'aria-label': `Swap the ${nameOf(p)} for one part` },
          h('div', { class: 'pc-swap-h' }, 'Swap 1 for 1'),
          tier ? h('div', { class: 'pc-fams', role: 'radiogroup', 'aria-label': 'Part you get' }, ...options.map((o) => h('button', {
            class: `btn sm${o.family === swapFam ? ' on' : ''}`, role: 'radio', 'aria-checked': String(o.family === swapFam),
            onclick: () => { swapFam = o.family; swapFit = true; build(); },
          }, h('span', { class: 'stack' }, `T${tier} ${FAMILIES[o.family].name}`, h('small', { class: o.better ? 'up' : '' }, o.better ? 'upgrade' : 'no gain'))))) : null,
          pv.line ? h('p', { class: 'pc-line', 'aria-live': 'polite' }, pv.line) : null,
          pv.ok ? h('p', { class: 'd' }, `+${fmt(pv.change)} scrap back: it recycles for ${fmt(pv.value)}, a ${nameOf(out)} costs ${fmt(pv.cost)} — the same as recycling and ordering.`) : null,
          pv.ok ? h('p', { class: `d pc-cmp ${pv.better ? 'up' : 'same'}` }, `${car.model}: ${pv.gain}`) : null,
          pv.ok ? h('p', { class: 'd' }, pv.fit
            ? `Fitted at once.${pv.replaced ? ` Your ${nameOf(pv.replaced)} takes the ${nameOf(p)}'s place.` : ''}`
            : `The ${nameOf(out)} takes the ${nameOf(p)}'s place${pv.better ? '' : ` (it is no better than what your ${car.model} runs)`}.`) : null,
          pv.ok && pv.better ? h('button', {
            class: `btn sm pc-toggle${swapFit ? ' on' : ''}`, 'aria-pressed': String(swapFit),
            onclick: () => { swapFit = !swapFit; build(); },
          }, swapFit ? '✓ Fit it now' : 'Fit it now') : null,
          pv.ok ? null : h('p', { class: 'd pc-why' }, pv.why),
          h('div', { class: 'pc-swap-btns' },
            h('button', { class: 'btn sm', onclick: () => { swapId = null; build(); } }, 'Cancel'),
            h('button', {
              class: `btn primary${pv.ok ? '' : ' off'}`, 'aria-label': pv.ok ? `Confirm: ${pv.line}, plus ${pv.change} scrap` : pv.why,
              onclick: () => {
                if (!pv.ok) { say(pv.why, true); build(); return; }
                const ev = game.exchangePart(p.id, carId, pv.family, pv.fit);
                if (ev.some((e) => e.type === 'invalid')) { say((ev[0] as { reason: string }).reason, true); build(); return; }
                sfx.cash();
                say(`Swapped: ${pv.line}${pv.change ? `, +${fmt(pv.change)} scrap` : ''}.${pv.fit ? ` Fitted${pv.replaced ? `; your ${nameOf(pv.replaced)} is in its place` : ''}.` : ''}`);
                swapId = null; after();
              },
            }, pv.ok ? `Swap · +${fmt(pv.change)} scrap` : 'Swap')));
      };
      const swapBtn = (p: Part) => h('button', {
        class: `btn sm${swapId === p.id ? ' on' : ''}`, 'aria-expanded': String(swapId === p.id), 'aria-label': `Swap the ${nameOf(p)} for one part your ${car.model} can use`,
        onclick: () => { swapId = swapId === p.id ? null : p.id; swapFam = null; swapFit = true; build(); },
      }, 'Swap');

      const storedRow = (it: SH.ShelfItem) => {
        const p = it.part;
        const fit = SH.storageFit(s, p, carId);
        return h('div', { class: `spare-row shelf-row pc-row fit-${fit.kind}${it.starred ? ' starred' : ''}`, 'data-part': String(p.id), style: `--fc:${FAMILIES[p.f].color}` },
          h('span', { class: 'spare-tile', html: partTileHtml(p.f, p.t, p.q, '', '', p.x), 'aria-hidden': 'true' }),
          h('div', { class: 'grow' },
            h('div', { class: 't' }, nameOf(p), it.starred ? h('span', { class: 'where', 'aria-label': 'Starred: kept out of trades and recycling' }, ' ★') : null, fitTag(p)),
            ...detail(p), sigLine(p)),
          h('div', { class: 'spare-btns pc-acts' },
            pickBox(p),
            starBtn(p),
            fit.kind !== 'no' ? h('button', {
              class: `btn sm${fit.kind === 'up' ? ' primary' : ''}`, 'aria-label': `Fit the ${nameOf(p)} to your ${car.model}: ${fit.text}`,
              onclick: () => {
                const was = I.fitted(game.state, carId)[p.f];
                const ev = game.fitFromShelf(p.id, carId);
                if (ev.some((e) => e.type === 'install')) { sfx.place(); say(`${nameOf(p)} fitted to your ${car.model}${was ? `. Your ${nameOf(was)} is in Storage now` : ''}.`); }
                after();
              },
            }, 'Fit') : null,
            swapBtn(p),
            h('button', {
              class: `btn sm${room ? '' : ' off'}`, 'aria-label': room ? `Move the ${nameOf(p)} back to the board` : `No room on the board for the ${nameOf(p)}`,
              onclick: () => {
                if (!B.firstFree(game.state)) { say(`${SH.NO_ROOM}.`, true); build(); return; }
                const ev = game.unstorePart(p.id);
                if (ev.some((e) => e.type === 'place')) { sfx.place(); say(`${nameOf(p)} is back on the board.`); }
                after();
              },
            }, 'To board')),
          swapId === p.id ? swapPanel(p) : null);
      };

      const benchRow = (p: Part, why: string, swap = false) => h('div', { class: 'spare-row bench-row pc-row', 'data-part': String(p.id) },
        h('span', { class: 'spare-tile', html: partTileHtml(p.f, p.t, p.q, '', '', p.x), 'aria-hidden': 'true' }),
        h('div', { class: 'grow' }, h('div', { class: 't' }, nameOf(p)), meta(p), h('div', { class: 'd' }, why), sigLine(p)),
        h('div', { class: 'spare-btns pc-acts' },
          unusedBench.some((q) => q.id === p.id) ? pickBox(p) : null,
          swap ? starBtn(p) : null,
          swap ? swapBtn(p) : null,
          h('button', { class: `btn sm primary${view.free ? '' : ' off'}`, 'aria-label': `Store the ${nameOf(p)} in Parts Storage`, onclick: () => store(p) }, 'Store')),
        swap && swapId === p.id ? swapPanel(p) : null);

      // ---- the picked-up part (from the Garage), while it is still on the board
      const held = fromId !== null ? B.allParts(s).find((p) => p.id === fromId) ?? null : null;
      const heldCard = held ? h('div', { class: 'held' },
        h('span', { class: 'spare-tile', html: partTileHtml(held.f, held.t, held.q, '', '', held.x), 'aria-hidden': 'true' }),
        h('div', { class: 'grow' }, h('div', { class: 't' }, `Picked up: ${nameOf(held)}`), meta(held), h('div', { class: 'd' }, SH.storageFit(s, held, carId).text), sigLine(held, true)),
        h('button', { class: `btn primary${view.free ? '' : ' off'}`, 'aria-label': `Store the ${nameOf(held)} in Parts Storage`, onclick: () => store(held) }, icon('store'), 'Store it')) : null;

      // ---- surplus uses
      const targets = SH.tradeTargets(s);
      if (target >= targets.length) target = 0;
      const tt = targets[target];
      const modeBtn = (m: typeof mode, label: string) => h('button', { class: `seg${mode === m ? ' on' : ''}`, role: 'tab', 'aria-selected': String(mode === m), onclick: () => { mode = m; build(); } }, label);
      const useTrade = () => {
        if (!tt) return [h('p', { class: 'd' }, 'Nothing to trade toward right now: your goal part is crafted and your car is fully built.')];
        const pv = SH.tradePreview(s, ids, tt.family, tt.tier);
        return [
          h('div', { class: 'fams' }, ...targets.map((x, i) => h('button', { class: `btn sm${i === target ? ' on' : ''}`, 'aria-pressed': String(i === target), onclick: () => { target = i; build(); } },
            h('span', { class: 'stack' }, `T${x.tier} ${FAMILIES[x.family].name}`, h('small', {}, `${x.cost} value`))))),
          h('p', { class: 'd' }, tt.why),
          h('p', { class: 'd preview' }, ids.length
            ? `${pv.used.length} part${pv.used.length === 1 ? '' : 's'} count ${pv.value} of ${pv.cost} (recycle value × ${SH.tradeRate(s)}). ${pv.ok ? `You get a T${tt.tier} ${FAMILIES[tt.family].name}${pv.lost ? `; ${pv.lost} of the value is not refunded` : ''}.` : pv.why}`
            : `Tap + on parts above, or let Storage pick the fewest that cover ${pv.cost}. For one part, Swap is exact and refunds the rest as scrap.`),
          h('div', { class: 'bulk' },
            h('button', { class: 'btn sm', onclick: () => { const auto = SH.autoTradePick(s, tt.family, tt.tier, unusedBench.map((p) => p.id)); picked.clear(); auto?.forEach((x) => picked.add(x)); if (!auto) say('Not enough spare parts for that part yet.', true); build(); } }, 'Pick for me'),
            h('button', {
              class: `btn primary${pv.ok ? '' : ' off'}`, 'aria-label': `Trade ${pv.used.length} parts for a T${tt.tier} ${FAMILIES[tt.family].name}`,
              onclick: () => { if (!pv.ok) { say(pv.why, true); build(); return; } const ev = game.tradeParts(ids, tt.family, tt.tier); if (!ev.some((e) => e.type === 'invalid')) { sfx.cash(); say(`Traded ${pv.used.length} parts for a T${tt.tier} ${FAMILIES[tt.family].name}.`); picked.clear(); } after(); },
            }, `Trade for T${tt.tier} ${FAMILIES[tt.family].name}`)),
        ];
      };
      const useContribute = () => {
        const opts2 = UPGRADES.filter((u) => u.path && P.upgradeCost(s, u.id) !== null && !P.upgradeLock(s, u.id));
        if (!upgrade || !opts2.some((u) => u.id === upgrade)) upgrade = opts2[0]?.id ?? null;
        if (!upgrade) return [h('p', { class: 'd' }, 'No Garage upgrade is on sale right now.')];
        const u = UPGRADES.find((x) => x.id === upgrade)!;
        const pv = SH.contributePreview(s, ids, upgrade);
        return [
          h('div', { class: 'fams' }, ...opts2.map((x) => h('button', { class: `btn sm${x.id === upgrade ? ' on' : ''}`, 'aria-pressed': String(x.id === upgrade), onclick: () => { upgrade = x.id; build(); } },
            h('span', { class: 'stack' }, x.name, h('small', {}, `$${fmt(P.upgradeCost(s, x.id) ?? 0)}`))))),
          h('p', { class: 'd' }, `Next rank: ${u.levels[s.upgrades[u.id] ?? 0].label}. Parts count $6 per scrap of recycle value, up to half the price.`),
          h('p', { class: 'd preview' }, ids.length ? (pv.ok ? `${pv.used.length} part${pv.used.length === 1 ? '' : 's'} → price $${fmt(pv.priceBefore)} → $${fmt(pv.priceAfter)}${pv.capped ? ' (half-price limit)' : ''}. The parts are gone; the credit stays until you buy this rank.` : pv.why) : 'Tap + on parts above.'),
          h('button', {
            class: `btn primary wide${pv.ok ? '' : ' off'}`,
            onclick: () => { if (!pv.ok) { say(pv.why, true); build(); return; } const ev = game.contributeParts(ids, upgrade!); if (!ev.some((e) => e.type === 'invalid')) { sfx.cash(); say(`${u.name} now $${fmt(pv.priceAfter)}.`); picked.clear(); } after(); },
          }, ids.length && pv.ok ? `Contribute · price $${fmt(pv.priceAfter)}` : 'Contribute'),
        ];
      };
      const useRecycle = () => {
        const fam: Family = tt?.family ?? 'engine';
        const tier = tt?.tier ?? Math.min(B.orderMaxTier(s), 3);
        const pv = SH.recycleTowardPreview(s, ids, fam, tier);
        return [
          h('p', { class: 'd' }, `Toward a T${tier} ${FAMILIES[fam].name} scrap order (${scrapOrderCost(tier)} scrap). Pick another target on the Trade tab.`),
          h('p', { class: 'd preview' }, ids.length ? `+${pv.scrap} scrap → ${fmt(pv.total)} of ${pv.cost}. ${pv.orders ? `The T${tier} ${FAMILIES[fam].name} is ordered in the same tap (−${pv.cost} scrap).` : `${pv.cost - pv.total} more scrap to order it.`}` : 'Tap + on parts above.'),
          h('button', {
            class: `btn primary wide${pv.ok ? '' : ' off'}`,
            onclick: () => { if (!pv.ok) { say(pv.why, true); build(); return; } const ev = game.recycleToward(ids, fam, tier); if (!ev.some((e) => e.type === 'invalid')) { sfx.scrap(); say(pv.orders ? `Recycled · T${tier} ${FAMILIES[fam].name} ordered.` : `Recycled · +${pv.scrap} scrap.`); picked.clear(); } after(); },
          }, pv.orders && ids.length ? `Recycle and order · −${pv.cost - pv.scrap > 0 ? pv.cost - pv.scrap : 0} scrap net` : `Recycle${ids.length ? ` · +${pv.scrap} scrap` : ''}`),
        ];
      };

      const benchTools = (s.upgrades.grid ?? 0) >= BATCH_MERGE_RANK && P.mergeAllUnlocked(s)
        ? h('div', { class: 'bench-tools' }, h('h3', {}, 'Batch merge'),
          h('div', { class: 'fams' }, ...(['engine', 'tires', 'turbo'] as Family[]).map((f) => h('button', {
            class: 'btn sm', onclick: () => { const ev = game.mergeAll(undefined, f); const n = ev.filter((e) => e.type === 'fuse').length; say(n ? `Merged ${n} ${FAMILIES[f].name} pair${n > 1 ? 's' : ''}.` : `No ${FAMILIES[f].name} pairs.`, !n); after(); },
          }, `Merge ${FAMILIES[f].plural}`)))) : null;

      const prot = protectedCounts(s);
      const protLine = h('p', { class: 'd pc-prot' }, `Protected: ${prot.starred} starred · ${prot.fitted} fitted. Trades, swaps and bulk recycling never use them. Your crafted goal parts stay credited.`);
      const surplus = h('details', { class: 'st-more surplus' },
        h('summary', {}, h('span', { class: 'stack' }, `Use spare parts${ids.length ? ` · ${ids.length} selected` : ''}`, h('small', {}, 'Trade toward a part, pay part of an upgrade, or recycle'))),
        benchTools,
        h('div', { class: 'segs three', role: 'tablist', 'aria-label': 'Spare-part uses' }, modeBtn('trade', 'Trade'), modeBtn('contribute', 'Upgrade'), modeBtn('recycle', 'Recycle')),
        ...(mode === 'trade' ? useTrade() : mode === 'contribute' ? useContribute() : useRecycle()),
        protLine.cloneNode(true) as HTMLElement);
      (surplus as HTMLDetailsElement).open = surplusOpen;
      surplus.addEventListener('toggle', () => { const o = (surplus as HTMLDetailsElement).open; if (o !== surplusOpen) { surplusOpen = o; build(); } });

      // ---- 1.26 filter chips (counts from the same rule as the list)
      const counts = SH.filterCounts(s, carId);
      const chips = h('div', { class: 'pc-chips', role: 'tablist', 'aria-label': `Filter stored parts for your ${car.model}` }, ...SH.STORAGE_FILTERS.map((f) => h('button', {
        class: `pc-chip${filter === f ? ' on' : ''}`, role: 'tab', 'aria-selected': String(filter === f), 'data-filter': f,
        onclick: () => { filter = f; swapId = null; build(); },
      }, FILTER_WORD[f], h('b', { class: 'num' }, String(counts[f])))));
      const capT = carCap(s, carId);
      const FILTER_ABOUT: Record<SH.StorageFilter, string> = {
        all: `Every stored part, seen from your ${car.model}.`,
        fits: `Runs at full strength on your ${car.model} (T${capT} and below).`,
        surplus: 'Nothing you own gains from these, and no craft needs them: safe to swap or recycle. Starred parts never show here.',
        higher: `Above your ${car.model}'s T${capT} cap: keep them for a later car, or swap one for a part it can use.`,
      };
      const shown = view.items.filter((it) => SH.inFilter(s, it.part, filter, carId));

      // ---- 1.26 the pinned part and the scrap catalog
      const pinView = SU.partPinView(s);
      const buyBtn = (c: CarId, f: Family, pay: 'scrap' | 'cash', price: number, have: number, label: string) => h('button', {
        class: `btn sm${have >= price ? ' primary' : ' off'}`, 'aria-label': `Buy and fit for ${pay === 'cash' ? `$${fmt(price)}` : `${fmt(price)} scrap`}`,
        onclick: () => {
          const ev = game.buyCatalogPart(c, f, pay);
          if (ev.some((e) => e.type === 'invalid')) { say((ev[0] as { reason: string }).reason, true); build(); return; }
          sfx.cash(); say(`${nameOf({ f, t: SU.catalogTier(game.state, c) })} fitted to your ${carById(c).model} · −${pay === 'cash' ? `$${fmt(price)}` : `${fmt(price)} scrap`}.`); after();
        },
      }, label);
      const pinCard = pinView ? h('div', { class: `pc-pin${pinView.done ? ' done' : pinView.ready ? ' ready' : ''}` },
        h('div', { class: 'grow' },
          h('div', { class: 't' }, h('span', { class: 'pc-pin-k' }, pinView.done ? 'Pinned · done' : 'Pinned'), pinView.title),
          h('div', { class: 'd' }, pinView.progress)),
        h('div', { class: 'pc-acts' },
          !pinView.done && pinView.ready ? buyBtn(pinView.car, pinView.family, pinView.ready, pinView.ready === 'cash' ? pinView.cash : pinView.scrap, pinView.ready === 'cash' ? s.cash : s.scrap, `Fit · ${pinView.ready === 'cash' ? `$${fmt(pinView.cash)}` : `${fmt(pinView.scrap)} scrap`}`) : null,
          h('button', { class: 'btn sm', onclick: () => { game.setPartPin(null); say('Unpinned.'); after(); } }, 'Unpin'))) : null;
      const catalog = SU.scrapCatalog(s, carId);
      const catalogEl = h('section', { class: 'pc-catalog', 'aria-label': 'Scrap catalog' },
        h('h3', {}, `Scrap catalog · ${car.model}`),
        h('p', { class: 'd' }, `One part per slot at T${SU.catalogTier(s, carId)}${SU.catalogTier(s, carId) < capT ? ` (the most the counter sells; T${capT} is merged on the bench)` : ''}, at the Shop's own prices, fitted at once. The part it replaces goes to Storage. Pin one to save toward it: races show how close you are.`),
        ...catalog.map((c) => h('div', { class: `spare-row pc-row pc-cat${c.better ? '' : ' owned'}${c.pinned ? ' pinned' : ''}` },
          h('span', { class: 'spare-tile', html: partTileHtml(c.family, c.tier, 'std', '', ''), 'aria-hidden': 'true' }),
          h('div', { class: 'grow' },
            h('div', { class: 't' }, nameOf({ f: c.family, t: c.tier }), c.pinned ? h('span', { class: 'fit-tag pin' }, 'Pinned') : null),
            h('div', { class: `d pc-cmp ${c.better ? 'up' : 'same'}` }, c.better ? c.gain : `Your ${car.model} already runs this or better`),
            c.better ? h('div', { class: 'd' }, `${fmt(c.scrap)} scrap · or $${fmt(c.cash)}`) : null),
          c.better ? h('div', { class: 'spare-btns pc-acts' },
            h('button', {
              class: `btn sm${c.pinned ? ' on' : ''}`, 'aria-pressed': String(c.pinned), 'aria-label': c.pinned ? `Unpin the ${nameOf({ f: c.family, t: c.tier })}` : `Pin the ${nameOf({ f: c.family, t: c.tier })} as the part to save for`,
              onclick: () => { const ev = game.setPartPin({ car: carId, family: c.family }); if (ev.some((e) => e.type === 'invalid')) say((ev[0] as { reason: string }).reason, true); else say(c.pinned ? 'Unpinned.' : `Pinned: ${nameOf({ f: c.family, t: c.tier })} for the ${car.model}. Your results show how close you are.`); after(); },
            }, c.pinned ? 'Pinned' : 'Pin'),
            buyBtn(carId, c.family, 'scrap', c.scrap, s.scrap, `${fmt(c.scrap)} scrap`),
            buyBtn(carId, c.family, 'cash', c.cash, s.cash, `$${fmt(c.cash)}`)) : null)));

      const otherUnused = unusedBench.filter((p) => !over.includes(p) && p.id !== held?.id);
      const overList = over.filter((p) => p.id !== held?.id);
      body.replaceChildren(...([
        h('button', { class: 'btn sm close', onclick: close }, 'Close'),
        h('h2', { class: 'st-title' }, icon('store'), 'Parts Storage', h('span', { class: `st-count${view.free ? '' : ' full'}`, 'aria-label': `${view.used} of ${view.cap} used` }, `${view.used}/${view.cap}`)),
        h('p', { class: 'd st-lede' }, `Stored parts are safe: they don't merge until you move them back. ${view.free ? `${view.free} slot${view.free === 1 ? '' : 's'} free.` : 'Full: add room in the Shop\'s Garage tab.'}`),
        h('p', { class: `st-note${note?.bad ? ' bad' : ''}`, role: 'status', hidden: note ? null : '' }, note?.text ?? ''),
        h('p', { class: 'pc-for' }, 'Seen from your ', h('b', {}, car.model), ` · fits up to T${capT} · ${fmt(s.scrap)} scrap`),
        pinCard,
        heldCard,
        chips,
        h('p', { class: 'd pc-about' }, FILTER_ABOUT[filter]),
        h('h3', {}, `${filter === 'all' ? 'Stored' : FILTER_WORD[filter]} · ${shown.length}`),
        shown.length ? null : h('p', { class: 'd st-empty' }, view.items.length
          ? (filter === 'fits' ? `Nothing stored fits your ${car.model} at full strength. The scrap catalog below sells one part per slot.` : filter === 'surplus' ? 'No surplus: every stored part is starred or still useful to a car you own.' : `Nothing stored is above your ${car.model}'s cap.`)
          : 'Nothing stored yet. Pick up a part on the board and tap Store, or store one below.'),
        ...shown.map(storedRow),
        protLine,
        !room && view.items.length ? h('p', { class: 'd st-warn' }, 'The board and spare rack are full: To board needs one free cell. Merge a pair or recycle a part first.') : null,
        overList.length ? h('h3', {}, `Over the ${carById(s.activeCar).model}'s cap · ${overList.length}`) : null,
        overList.length && (s.upgrades.storage ?? 0) >= SHELF_SORT_RANK ? h('button', { class: 'btn wide', onclick: () => { const ev = game.storeOverCap(); if (!ev.some((e) => e.type === 'invalid')) { sfx.place(); say('Over-cap parts stored.'); } after(); } }, `Store all ${overList.length} over-cap`) : null,
        ...overList.slice(0, 8).map((p) => benchRow(p, SH.earliestCarText(s, p), true)),
        otherUnused.length ? h('h3', {}, 'Unused on the board') : null,
        ...otherUnused.slice(0, 8).map((p) => benchRow(p, `No fit or craft now · recycles for ${B.scrapValue(p)} scrap`)),
        catalog.length ? catalogEl : null,
        sigCollection(s), // 1.21 the fifteen signature parts: found ones with art and trait, the rest as silhouettes
        surplus,
        h('details', { class: 'st-more how' }, h('summary', {}, 'How Parts Storage works'),
          h('p', { class: 'd' }, 'Store a part from the board: pick it up and tap Store, or use Store here. Stored parts never merge or count as ingredients.'),
          h('p', { class: 'd' }, `Fit puts a stored part straight on your ${car.model}; the part it replaces comes into Storage, so nothing is lost. Parts over a car's cap still fit but run at the cap.`),
          h('p', { class: 'd' }, 'Swap trades one part for one part your car can use, at most one tier lower: the part counts its recycle value, the new part costs its scrap-order price, and the rest comes back as scrap. Star a part (☆) to keep it out of swaps, trades and recycling.'),
          h('p', { class: 'd' }, 'To board needs a free cell on the board or spare rack. If there is none, the part stays here.')),
      ] as (HTMLElement | null)[]).filter((x): x is HTMLElement => !!x));
      if (firstBuild) {
        firstBuild = false;
        if (opts.catalog) requestAnimationFrame(() => body.querySelector('.pc-catalog')?.scrollIntoView({ block: 'start' }));
      }
    };
    build();
    return body;
  }, () => opts.onChange?.());
}

// ---- 1.26 Parts Counter: the pinned part on the result card ("the next race has a purpose")
addResultHook({
  slot: 'body',
  render: ({ app, result }) => {
    const v = SU.partPinView(app.game.state);
    if (!v || v.done) return null;
    const box = h('div', { class: 'pc-result' });
    const paint = () => {
      const s = app.game.state;
      const now = SU.partPinView(s);
      box.className = `pc-result${now?.ready ? ' ready' : ''}`;
      if (!now || now.done) { box.replaceChildren(h('div', { class: 't' }, h('span', { class: 'pc-pin-k' }, 'Pinned · done'), `${v.title} is fitted.`)); return; }
      box.replaceChildren(...[
        h('div', { class: 'grow' },
          h('div', { class: 't' }, h('span', { class: 'pc-pin-k' }, 'Pinned'), now.title),
          h('div', { class: 'd' }, `${result.cash > 0 ? `+$${fmt(result.cash)} this race · ` : ''}${now.progress}`)),
        now.ready ? h('button', {
          class: 'btn sm primary', 'aria-label': `Fit the ${now.title} for ${now.ready === 'cash' ? `$${now.cash}` : `${now.scrap} scrap`}`,
          onclick: () => {
            const ev = app.game.buyCatalogPart(now.car, now.family, now.ready!);
            if (ev.some((e) => e.type === 'invalid')) { app.toast((ev[0] as { reason: string }).reason); return; }
            sfx.cash(); paint();
          },
        }, `Fit · ${now.ready === 'cash' ? `$${fmt(now.cash)}` : `${fmt(now.scrap)} scrap`}`) : null,
      ].filter((x): x is NonNullable<typeof x> => !!x));
    };
    paint();
    return box;
  },
});
