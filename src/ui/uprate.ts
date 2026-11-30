// 1.22 Beyond Ten — the Uprate garage job in the Showroom: a row on the car's stage (current cap → next cap, the cost)
// and a sheet with the cap ladder, what the next step opens, the exact price and one confirm button. A bought step
// plays a short "cap stamp" moment in the sheet (a ring burst and the new tier badge; still under reduced motion).
import type { App } from './app';
import { h, fmt } from './dom';
import { sfx } from '../audio';
import { BASE_MAX_TIER, BEYOND_CRATE_LIFT, CarId, EVENTS, carById } from '../data/tables';
import { UPRATE_MAX_CAP, UPRATE_OPENS, uprateStepTo } from '../data/uprate';
import { bestCap, carCap, uprateEligible, uprateOffer, uprateOpen, uprateSteps, uprateToTop } from '../core/uprate';
import { OVERBUILT } from '../data/tables';
import { openFitParts } from './fit';
import { reducedMotion } from './app';
import './css/uprate.css';

const money = (n: number) => (n >= 1e6 ? `$${(n / 1e6).toFixed(n % 1e6 ? 2 : 0)}M` : n >= 1e4 ? `$${Math.round(n / 1000)}k` : `$${fmt(n)}`);

/** What reaching `cap` on this car opens, in short lines (the sheet's "Opens" list). */
export function uprateOpens(s: App['game']['state'], car: CarId, cap: number): string[] {
  const out: string[] = [`T${cap} parts run at full strength on the ${carById(car).model}`];
  if (cap < UPRATE_MAX_CAP) out.push(`Overbuilt from T${cap + 1} (up to T${Math.min(UPRATE_MAX_CAP, cap + OVERBUILT.maxSteps)})`);
  const evs = EVENTS.filter((e) => e.requires.cap === cap);
  if (bestCap(s) < cap) for (const e of evs) out.push(e.speedTrap ? `Opens the ${e.name}` : `Opens ${e.name} (Beyond ${['', 'I', 'II', 'III', 'IV', 'V'][cap - BASE_MAX_TIER] ?? ''})`);
  const lift = BEYOND_CRATE_LIFT[cap] ?? 0;
  if (bestCap(s) < cap && lift) out.push(`Printer and race crates: ${lift === 1 ? 'one tier' : `${lift} tiers`} higher`);
  return out;
}

/** The row on the Showroom stage, or null when this car can't be Uprated (or Uprates are not open yet). */
export function uprateRow(app: App, car: CarId): HTMLElement | null {
  const s = app.game.state;
  if (!s.owned.includes(car) || !uprateEligible(car)) return null;
  if (!uprateOpen(s)) return null;
  const o = uprateOffer(s, car);
  const cap = carCap(s, car);
  if (!o.step) {
    return h('div', { class: 'uprate-row maxed', 'data-uprate': car },
      h('span', { class: 'up-badge', 'aria-hidden': 'true' }, `T${cap}`),
      h('span', { class: 'grow' }, h('b', {}, 'Fully Uprated'), h('small', {}, `T${UPRATE_MAX_CAP} is the top cap`)));
  }
  return h('button', {
    class: `uprate-row${o.ok ? ' ready' : ''}`, 'data-uprate': car,
    'aria-label': `Uprate the ${carById(car).model}: T${cap} to T${o.step.cap}, $${fmt(o.step.cash)} and ${fmt(o.step.scrap)} scrap${o.ok ? '' : `. ${o.why}`}`,
    onclick: () => openUprate(app, car),
  },
  h('span', { class: 'up-badge', 'aria-hidden': 'true' }, `T${cap}`),
  h('span', { class: 'up-arrow', 'aria-hidden': 'true' }, '→'),
  h('span', { class: 'up-badge next', 'aria-hidden': 'true' }, `T${o.step.cap}`),
  h('span', { class: 'grow' }, h('b', {}, 'Uprate'), h('small', {}, o.ok ? `${money(o.step.cash)} · ${fmt(o.step.scrap)} scrap` : o.why)));
}

/** The Uprate sheet: the ladder, the next step's cost and what it opens, and the confirm. */
export function openUprate(app: App, car: CarId) {
  let celebrate = false;
  app.sheet((close) => {
    const root = h('div', { class: 'explainer uprate-sheet' });
    const build = () => {
      const s = app.game.state;
      const cls = carById(car);
      const cap = carCap(s, car);
      const o = uprateOffer(s, car);
      const ladder = h('ol', { class: 'up-ladder', 'aria-label': `Cap ladder: T${cls.cap} to T${UPRATE_MAX_CAP}` },
        ...Array.from({ length: UPRATE_MAX_CAP - cls.cap + 1 }, (_, k) => cls.cap + k).map((t) => {
          const st = t <= cap ? (t === cap ? 'now' : 'done') : t === cap + 1 ? 'next' : 'later';
          const step = uprateStepTo(t);
          return h('li', { class: `up-rung ${st}${t > BASE_MAX_TIER ? ' bx' : ''}`, 'aria-label': `T${t}${st === 'now' ? ', current cap' : st === 'done' ? ', done' : step ? `, ${money(step.cash)}` : ''}` },
            h('b', {}, `T${t}`), h('small', {}, t === cls.cap ? 'factory' : st === 'done' || st === 'now' ? '✓' : step ? money(step.cash) : ''));
        }));
      const top = uprateToTop(s, car);
      const stamp = celebrate ? h('div', { class: `up-stamp${reducedMotion(s.settings.reducedMotion) ? ' still' : ''}`, role: 'status' },
        h('div', { class: 'up-ring', 'aria-hidden': 'true' }), h('div', { class: 'up-ring r2', 'aria-hidden': 'true' }),
        h('div', { class: 'up-big' }, `T${cap}`),
        h('div', { class: 'up-says' }, h('b', {}, `${cls.model} · Uprated`), h('small', {}, `Parts up to T${cap} now run at full strength`))) : null;
      root.replaceChildren(...([
        h('button', { class: 'btn sm close', onclick: close }, 'Close'),
        h('h2', {}, `Uprate the ${cls.model}`),
        h('p', { class: 'd' }, `A garage job that raises the car's part cap one step, past the factory T${BASE_MAX_TIER} up to T${UPRATE_MAX_CAP}. Cash and scrap are spent; Rep is only checked.`),
        ladder,
        stamp,
        o.step ? h('div', { class: 'up-next' },
          h('div', { class: 'up-jump', 'aria-label': `T${cap} to T${o.step.cap}` },
            h('span', { class: 'up-badge' }, `T${cap}`), h('span', { class: 'up-arrow' }, '→'), h('span', { class: 'up-badge next' }, `T${o.step.cap}`),
            h('span', { class: 'up-name' }, o.step.name)),
          h('h3', {}, 'Opens'),
          h('ul', { class: 'facts up-opens' }, ...uprateOpens(s, car, o.step.cap).map((t) => h('li', { class: 'up' }, t))),
          h('h3', {}, 'Cost'),
          h('ul', { class: 'facts up-cost' },
            h('li', { class: o.shortCash ? 'short' : 'have' }, `$${fmt(o.step.cash)} cash`, h('small', {}, o.shortCash ? ` · $${fmt(o.shortCash)} more` : ` · you have $${fmt(s.cash)}`)),
            h('li', { class: o.shortScrap ? 'short' : 'have' }, `${fmt(o.step.scrap)} scrap`, h('small', {}, o.shortScrap ? ` · ${fmt(o.shortScrap)} more` : ` · you have ${fmt(s.scrap)}`)),
            h('li', { class: o.shortRep ? 'short' : 'have' }, `${fmt(o.step.rep)} Rep needed`, h('small', {}, o.shortRep ? ` · ${fmt(o.shortRep)} more` : ' · met'))),
          o.shortScrap ? h('p', { class: 'd' }, 'Short on scrap? Recycle spare parts from the bench or Parts Storage: a T10 is worth 1,024 scrap.') : null,
          top.steps > 1 ? h('p', { class: 'd' }, `To T${UPRATE_MAX_CAP}: ${top.steps} steps, ${money(top.cash)} and ${fmt(top.scrap)} scrap in all.`) : null,
          h('button', {
            class: `btn wide${o.ok ? ' primary' : ' off'}`, 'data-up-confirm': car, 'aria-disabled': String(!o.ok),
            onclick: () => {
              if (!o.ok) { app.toast(o.why); return; }
              const ev = app.game.uprate(car);
              if (ev.some((e) => e.type === 'uprate')) {
                celebrate = true;
                try { sfx.fanfare(); } catch { /* audio is optional */ }
                build();
                root.querySelector<HTMLElement>('.up-stamp')?.scrollIntoView({ block: 'nearest' });
              }
            },
          }, o.ok ? `Uprate to T${o.step.cap} · $${fmt(o.step.cash)} + ${fmt(o.step.scrap)} scrap` : h('span', { class: 'stack' }, `Uprate to T${o.step.cap}`, h('small', {}, o.why))))
          : h('p', { class: 'up-done' }, `Fully Uprated: the ${cls.model} runs every part up to T${UPRATE_MAX_CAP} at full strength.`),
        h('div', { class: 'row up-acts' },
          h('button', { class: 'btn', onclick: () => { close(); openFitParts(app, car); } }, 'Fit parts'),
          celebrate ? h('button', { class: 'btn primary', onclick: () => { close(); app.go('race'); } }, 'Race it') : null),
        uprateSteps(s, car) === 0 && cls.cap < BASE_MAX_TIER ? h('p', { class: 'd' }, `The ${cls.model} first catches up to T${BASE_MAX_TIER}, then goes on with the flagships. Uprates open with the ${carById(UPRATE_OPENS).model}.`) : null,
      ] as (HTMLElement | null)[]).filter((x): x is HTMLElement => !!x));
    };
    build();
    return root;
  });
}
