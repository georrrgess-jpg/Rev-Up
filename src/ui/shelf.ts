// Parts Storage (1.9 "Parts Shelf", renamed and rebuilt in 1.16): storage off the merge board. Each stored part shows
// its family, tier and whether it fits the car you drive; Fit puts it straight on the car (the old part comes here),
// To board moves it back. Opened from the Garage's Parts Storage button (beside the board), from a picked-up part,
// from the board-full recovery, from the Shop's Garage tab and from the goal card.
// Surplus uses (trade toward a part, pay part of a Garage upgrade, recycle toward a scrap order) sit behind one tap;
// every use shows its exact payoff and cost before the button. The rules (and the protection of fitted and starred
// parts) live in core/shelf.ts. Refusals are said inside the sheet, and nothing moves when there is no room.
import './css/shelf.css';
import { sfx } from '../audio';
import * as B from '../core/board';
import type { SlotRef } from '../core/events';
import * as P from '../core/progression';
import * as SH from '../core/shelf';
import * as I from '../core/install';
import type { Part } from '../core/state';
import { BATCH_MERGE_RANK, FAMILIES, Family, SHELF_SORT_RANK, UPGRADES, UpgradeId, carById, scrapOrderCost } from '../data/tables';
import { partTileHtml } from '../render/parts';
import type { App } from './app';
import { fmt, h } from './dom';
import { icon } from './icons';
import { partLabel } from '../core/partLabel'; // 1.21 one name per part (signature parts named)
import { sigCollection, sigLine } from './signature';

export interface ShelfOpts {
  /** Open on a surplus use: 'trade', 'contribute' (with `upgrade`), 'recycle'. Opens the spare-parts section. */
  mode?: 'trade' | 'contribute' | 'recycle';
  upgrade?: UpgradeId;
  /** A part picked up on the board: offered first, with one tap to store it. */
  from?: SlotRef | null;
  /** Runs after each change (e.g. to refresh the Shop underneath) and when the sheet closes. */
  onChange?: () => void;
}

const nameOf = (p: Pick<Part, 'f' | 't'>) => partLabel(p);
const FIT_WORD: Record<SH.StorageFit, string> = { up: 'Upgrade', fits: 'Fits', down: 'Spare', over: 'Over cap', no: 'No slot' };

/** The Parts Storage count for buttons: "2/4". */
export const storageCount = (s: Parameters<typeof SH.shelfView>[0]) => `${B.shelfParts(s).length}/${B.shelfCap(s)}`;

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
  return app.sheet((close) => {
    const body = h('div', { class: 'shelf-sheet storage-sheet' });
    const say = (text: string, bad = false) => { note = { text, bad }; if (bad) sfx.invalid(); };
    const build = () => {
      const s = game.state;
      const view = SH.shelfView(s);
      const spares = P.spareParts(s);
      const unusedBench = spares.filter((u) => u.verdict === 'recycle' && !u.starred).map((u) => u.part);
      const over = SH.overCapParts(s);
      const live = new Set([...view.items.map((i) => i.part.id), ...unusedBench.map((p) => p.id)]);
      for (const id of [...picked]) if (!live.has(id)) picked.delete(id);
      const after = () => { build(); opts.onChange?.(); };
      const ids = [...picked];
      const car = carById(s.activeCar);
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
        const f = SH.storageFit(s, p);
        return h('span', { class: `fit-tag ${f.kind}`, title: f.text }, FIT_WORD[f.kind]);
      };
      // family and tier in the title ("T7 Engine", in the family's colour), then quality and the fit word
      const meta = (p: Part) => h('div', { class: 'meta' },
        h('span', { class: 'fam-chip', style: `--fc:${FAMILIES[p.f].color}`, 'aria-label': `${FAMILIES[p.f].name}, tier ${p.t}` }, FAMILIES[p.f].name, h('b', {}, ` T${p.t}`)),
        p.q !== 'std' ? h('span', { class: 'q-chip' }, p.q === 'mint' ? 'Mint' : 'Polished') : null,
        fitTag(p));

      const storedRow = (it: SH.ShelfItem) => {
        const p = it.part;
        const fit = SH.storageFit(s, p);
        return h('div', { class: `spare-row shelf-row fit-${fit.kind}${it.starred ? ' starred' : ''}`, 'data-part': String(p.id), style: `--fc:${FAMILIES[p.f].color}` },
          h('span', { class: 'spare-tile', html: partTileHtml(p.f, p.t, p.q, '', '', p.x), 'aria-hidden': 'true' }),
          h('div', { class: 'grow' },
            h('div', { class: 't' }, nameOf(p), it.starred ? h('span', { class: 'where', 'aria-label': 'Starred: kept out of trades and recycling' }, ' ★') : null, fitTag(p)),
            h('div', { class: 'd' }, fit.text), sigLine(p)),
          h('div', { class: 'spare-btns' },
            pickBox(p),
            fit.kind !== 'no' ? h('button', {
              class: `btn sm${fit.kind === 'up' ? ' primary' : ''}`, 'aria-label': `Fit the ${nameOf(p)} to your ${car.model}: ${fit.text}`,
              onclick: () => {
                const was = I.fitted(game.state, game.state.activeCar)[p.f];
                const ev = game.fitFromShelf(p.id, game.state.activeCar);
                if (ev.some((e) => e.type === 'install')) { sfx.place(); say(`${nameOf(p)} fitted to your ${car.model}${was ? `. Your ${nameOf(was)} is in Storage now` : ''}.`); }
                after();
              },
            }, 'Fit') : null,
            h('button', {
              class: `btn sm${room ? '' : ' off'}`, 'aria-label': room ? `Move the ${nameOf(p)} back to the board` : `No room on the board for the ${nameOf(p)}`,
              onclick: () => {
                if (!B.firstFree(game.state)) { say(`${SH.NO_ROOM}.`, true); build(); return; }
                const ev = game.unstorePart(p.id);
                if (ev.some((e) => e.type === 'place')) { sfx.place(); say(`${nameOf(p)} is back on the board.`); }
                after();
              },
            }, 'To board')));
      };

      const benchRow = (p: Part, why: string) => h('div', { class: 'spare-row bench-row', 'data-part': String(p.id) },
        h('span', { class: 'spare-tile', html: partTileHtml(p.f, p.t, p.q, '', '', p.x), 'aria-hidden': 'true' }),
        h('div', { class: 'grow' }, h('div', { class: 't' }, nameOf(p)), meta(p), h('div', { class: 'd' }, why), sigLine(p)),
        h('div', { class: 'spare-btns' },
          unusedBench.some((q) => q.id === p.id) ? pickBox(p) : null,
          h('button', { class: `btn sm primary${view.free ? '' : ' off'}`, 'aria-label': `Store the ${nameOf(p)} in Parts Storage`, onclick: () => store(p) }, 'Store')));

      // ---- the picked-up part (from the Garage), while it is still on the board
      const held = fromId !== null ? B.allParts(s).find((p) => p.id === fromId) ?? null : null;
      const heldCard = held ? h('div', { class: 'held' },
        h('span', { class: 'spare-tile', html: partTileHtml(held.f, held.t, held.q, '', '', held.x), 'aria-hidden': 'true' }),
        h('div', { class: 'grow' }, h('div', { class: 't' }, `Picked up: ${nameOf(held)}`), meta(held), h('div', { class: 'd' }, SH.storageFit(s, held).text), sigLine(held, true)),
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
            : `Tap + on parts above, or let Storage pick the fewest that cover ${pv.cost}.`),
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

      const surplus = h('details', { class: 'st-more surplus' },
        h('summary', {}, h('span', { class: 'stack' }, `Use spare parts${ids.length ? ` · ${ids.length} selected` : ''}`, h('small', {}, 'Trade toward a part, pay part of an upgrade, or recycle'))),
        benchTools,
        h('div', { class: 'segs three', role: 'tablist', 'aria-label': 'Spare-part uses' }, modeBtn('trade', 'Trade'), modeBtn('contribute', 'Upgrade'), modeBtn('recycle', 'Recycle')),
        ...(mode === 'trade' ? useTrade() : mode === 'contribute' ? useContribute() : useRecycle()),
        h('p', { class: 'd' }, 'Fitted and starred parts are never used. Your crafted goal parts stay credited.'));
      (surplus as HTMLDetailsElement).open = surplusOpen;
      surplus.addEventListener('toggle', () => { const o = (surplus as HTMLDetailsElement).open; if (o !== surplusOpen) { surplusOpen = o; build(); } });

      const otherUnused = unusedBench.filter((p) => !over.includes(p) && p.id !== held?.id);
      const overList = over.filter((p) => p.id !== held?.id);
      body.replaceChildren(...([
        h('button', { class: 'btn sm close', onclick: close }, 'Close'),
        h('h2', { class: 'st-title' }, icon('store'), 'Parts Storage', h('span', { class: `st-count${view.free ? '' : ' full'}`, 'aria-label': `${view.used} of ${view.cap} used` }, `${view.used}/${view.cap}`)),
        h('p', { class: 'd st-lede' }, `Stored parts are safe: they don't merge until you move them back. ${view.free ? `${view.free} slot${view.free === 1 ? '' : 's'} free.` : 'Full: add room in the Shop\'s Garage tab.'}`),
        h('p', { class: `st-note${note?.bad ? ' bad' : ''}`, role: 'status', hidden: note ? null : '' }, note?.text ?? ''),
        heldCard,
        h('h3', {}, `Stored · ${view.used}`),
        view.items.length ? null : h('p', { class: 'd st-empty' }, 'Nothing stored yet. Pick up a part on the board and tap Store, or store one below.'),
        ...view.items.map(storedRow),
        !room && view.items.length ? h('p', { class: 'd st-warn' }, 'The board and spare rack are full: To board needs one free cell. Merge a pair or recycle a part first.') : null,
        overList.length ? h('h3', {}, `Over the ${car.model}'s cap · ${overList.length}`) : null,
        overList.length && (s.upgrades.storage ?? 0) >= SHELF_SORT_RANK ? h('button', { class: 'btn wide', onclick: () => { const ev = game.storeOverCap(); if (!ev.some((e) => e.type === 'invalid')) { sfx.place(); say('Over-cap parts stored.'); } after(); } }, `Store all ${overList.length} over-cap`) : null,
        ...overList.slice(0, 8).map((p) => benchRow(p, SH.earliestCarText(s, p))),
        otherUnused.length ? h('h3', {}, 'Unused on the board') : null,
        ...otherUnused.slice(0, 8).map((p) => benchRow(p, `No fit or craft now · recycles for ${B.scrapValue(p)} scrap`)),
        sigCollection(s), // 1.21 the fifteen signature parts: found ones with art and trait, the rest as silhouettes
        surplus,
        h('details', { class: 'st-more how' }, h('summary', {}, 'How Parts Storage works'),
          h('p', { class: 'd' }, 'Store a part from the board: pick it up and tap Store, or use Store here. Stored parts never merge or count as ingredients.'),
          h('p', { class: 'd' }, `Fit puts a stored part straight on your ${car.model}; the part it replaces comes into Storage, so nothing is lost. Parts over a car's cap still fit but run at the cap.`),
          h('p', { class: 'd' }, 'To board needs a free cell on the board or spare rack. If there is none, the part stays here.')),
      ] as (HTMLElement | null)[]).filter((x): x is HTMLElement => !!x));
    };
    build();
    return body;
  }, () => opts.onChange?.());
}
