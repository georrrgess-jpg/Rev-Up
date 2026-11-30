// Race result card. Owned by the mobile UX workstream; the race screen passes extra rows (e.g. shift telemetry).
// 1.17: every result gives a reason to race again: the headline says what decided the finish from the race's own data
// (core/circuit explainFinish: "Lost by 0.12 s · Late shift into 4th"), the earnings sit in one compact row, the
// mastery lines follow (core/mastery masteryResultLines), then one next useful action, an obvious Rematch (same
// event, same mode: a Quick Race stays a Quick Race) and Back to events (the list as the player left it).
// Cash (spending money) and Rep (earned progress, never spent) are shown apart: what this race paid, where Rep
// now stands against the next threshold, and — separately — any craft or race win the next car still needs.
import * as P from '../core/progression';
import type { LastResult } from '../core/state';
import { DISTRICTS, EVENTS, FAMILIES, MEDAL_REWARDS, styleItem, RIVALS, SIGNATURE_FINISHES, carById, eventById, type RaceEvent } from '../data/tables';
import type { GameState } from '../core/state';
import { bestBuy } from '../core/tutorial';
import { openMechanic } from './mechanic';
import { openShop } from './shop';
import { weekendResult } from './weekend';
import type { App } from './app';
import { repMilestones } from './app';
import { fitStatus } from './benefit';
import { fmt, h, ordinal } from './dom';
import { openFitParts } from './fit';
import * as RR from '../core/rivalRuns';
import type { RaceView } from './raceMenu';
import { openRivalBrief } from './rivalRuns';
import { jobsResultBlock } from './jobs';
import { currentGoal, explainFinish, hintFor, type GoalAction } from './contracts';
import { explainFinish as finishReason, type FinishExplanation as FinishWhy } from '../core/circuit';
import { masteryResultLines } from '../core/mastery';
import type { RaceOutcome } from '../core/race';
import { runGoalAction } from './goalCard';
import { icon } from './icons';
import { renderResultHooks, type ResultHookCtx } from './resultHooks';
import { specResultCard } from './spec'; // [raceflow 1.26] Spec Challenge
import { observationLine } from './runBack';

const MEDAL_NAMES = ['', 'Bronze', 'Silver', 'Gold'];
const MEDAL_KEYS = ['', 'bronze', 'silver', 'gold'] as const;
/** The speed trap reports km/h until the stage-2 sim change; players only ever see mph. */

export interface ResultOpts {
  onClose: () => void;
  onRetry: (eventId: string) => void;
  /** Extra rows from the race screen (shift timing, speed), placed above the standings. */
  extras?: HTMLElement[];
  /** 1.17: the race's own outcome, for what decided the finish and the mastery lines. */
  outcome?: RaceOutcome;
  /** 1.26 Run It Back: the one observation under the headline, the timing slip (folded), and a same-conditions
   *  rematch (same seed: same rivals, same race craft) offered after a loss when the same race comes up again. */
  runBack?: { observation: string | null; slip: HTMLElement | null; onRematchSame?: () => void };
}

const GEAR = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];
/** What a rematch would fix, from the finish's cause (short: it sits under the Rematch button). */
function rematchHint(x: FinishWhy | null, place: number): string {
  const c = place > 1 || (x?.margin ?? 0) > 0 || !x?.foe ? x?.cause : null; // a win's cause is what went right
  if (c?.kind === 'shift') return c.gear !== undefined ? `Shift into ${GEAR[c.gear] ?? 'gear'} on the green` : 'Shift on the green';
  if (c?.kind === 'shifts') return 'Every shift on the green';
  if (c?.kind === 'boost') return 'Fire nitro inside the zone';
  if (c?.kind === 'launch') return 'Tap LAUNCH right on GO';
  if (place > 1 && x?.marginText) return `${x.marginText} to find`;
  return place === 1 ? 'Win it again, quicker' : 'Same race, same car';
}

export function resultCard(app: App, r: LastResult, o: ResultOpts): HTMLElement {
  const sp = specResultCard(app, r, o); // [raceflow 1.26] a Spec Challenge run has its own card (src/ui/spec.ts)
  if (sp) return sp;
  const rr = app.game.rivalRunResult;
  if (rr && rr.raceId === r.raceId) return rivalRunCard(app, r, rr, o);
  const game = app.game;
  const s = game.state;
  const ev = eventById(r.eventId);
  const pills: HTMLElement[] = [
    h('span', { class: 'chip cash', 'aria-label': `${r.cash} cash` }, icon('cash'), `+$${r.cash}`),
    h('span', { class: 'chip rep', 'aria-label': `${r.rep} Rep` }, icon('rep'), `+${r.rep} Rep`),
  ];
  if (r.crates) pills.push(h('span', { class: 'chip' }, icon('crate'), `${r.crates} crate${r.crates > 1 ? 's' : ''}`));
  if (r.perfects) pills.push(h('span', { class: 'chip nitro' }, r.precision && r.perfects > 2 ? `Perfect ×${r.perfects} (2 paid, +$${r.precision})` : `Perfect ×${r.perfects}${r.precision ? ` (+$${r.precision})` : ''}`));
  if (r.firstClear) pills.push(h('span', { class: 'chip', style: 'color:var(--gold)' }, 'First win bonus'));
  const g = P.goalStatus(s);
  const finish = r.signatureFinish ? SIGNATURE_FINISHES[r.signatureFinish] : undefined;
  if (r.personalBest) pills.push(h('span', { class: 'chip best' }, 'Personal best'));
  if (r.freshRep) pills.push(h('span', { class: 'chip rep' }, `New track bonus +${r.freshRep} Rep`));
  const nextLabel = s.pendingReveal ? 'Car unlocked' : 'Next step';
  const nextText = s.pendingReveal ? `The ${carById(s.pendingReveal).model} is ready to reveal.` : r.advice;
  const tierCls = r.boss || r.heat?.champion ? ' big' : s.pendingReveal ? ' big car' : r.newMedals?.length || r.trophy || r.newStars?.length || r.signatureFinish ? ' reward' : '';

  // Rep: before → now against the nearest threshold, and what that threshold opens.
  const before = Math.max(0, s.rep - r.rep);
  const ms = repMilestones(s)[0];
  const prevMs = ms ? Math.max(0, ...repMilestones({ ...s, rep: -1 }).filter((m) => m.rep <= before).map((m) => m.rep)) : 0;
  const repBlock = h('div', { class: 'rep-progress' },
    h('div', { class: 'rp-line' }, h('b', {}, 'Rep '), h('span', { class: 'num' }, `${fmt(before)} → ${fmt(s.rep)}`),
      ms ? h('span', { class: 'rp-next' }, ` · ${fmt(ms.rep - s.rep)} more for ${ms.what.replace(/^The /, 'the ')}`) : h('span', { class: 'rp-next' }, ' · every Rep threshold reached')),
    ms ? h('div', { class: 'bar' }, h('i', { style: `width:${Math.round(Math.min(1, (s.rep - prevMs) / Math.max(1, ms.rep - prevMs)) * 100)}%` })) : null);
  // The other requirements are not Rep: list them on their own so a player never waits on Rep alone.
  const other = g && !s.pendingReveal ? [
    !g.keystoneDone ? `Craft a T${g.tier} ${FAMILIES[g.family].name} (merge it yourself)` : '',
    g.event && !g.eventDone ? `Win ${eventById(g.event).name}` : '',
  ].filter(Boolean) : [];
  const fs = fitStatus(s);
  const canFit = fs.empty.length > 0 || fs.better.length > 0;

  // ---- one compact reward block: every reward as a chip, the explanations behind one tap
  const chips: HTMLElement[] = [...pills];
  const notes: (HTMLElement | null)[] = [];
  if (r.boss && ev.boss) {
    chips.unshift(h('span', { class: 'chip boss' }, `${RIVALS[ev.boss.rival].name} beaten`));
    notes.push(h('p', { class: 'boss' }, h('b', {}, `${RIVALS[ev.boss.rival].name} is beaten.`), ({ ray: ' The Suburbs are open.', vale: ' The coast road is yours.', nova: ' Downtown is yours.', sable: ' The canyon is yours.', iver: ' The summit is yours — the whole ladder is beaten.' } as Record<string, string>)[ev.boss.rival] ?? '', ` Signature blueprint: ${ev.boss.reward.blueprint} paint (apply it in the Showroom) and the “${ev.boss.reward.badge}” badge.`));
  }
  if (r.newMedals?.length) {
    chips.push(h('span', { class: 'chip medal' }, h('span', { class: `medal-ico m${r.newMedals[r.newMedals.length - 1]}`, 'aria-hidden': 'true' }), `${r.newMedals.map((m) => MEDAL_NAMES[m]).join(' + ')}`));
    notes.push(h('p', {}, `${r.newMedals.map((m) => MEDAL_NAMES[m]).join(' + ')} medal: ${r.newMedals.map((m) => `+$${MEDAL_REWARDS[MEDAL_KEYS[m] as 'gold'].cash}`).join(' · ')}, paid once.`));
  }
  if (r.newStars?.length) {
    chips.push(h('span', { class: 'chip star' }, `★ ${r.newStars.length} goal${r.newStars.length > 1 ? 's' : ''}`));
    notes.push(h('p', {}, `New goals: ${r.newStars.join(', ')} · ${P.starsIn(s, ev.district)} ${DISTRICTS[ev.district].name} star${P.starsIn(s, ev.district) === 1 ? '' : 's'}.`));
  }
  if (r.trophy) { chips.push(h('span', { class: 'chip trophy' }, icon('trophy'), r.trophy)); notes.push(h('p', {}, 'Class trophy added to the Showroom.')); }
  if (r.earnedStyle?.length) {
    chips.push(h('span', { class: 'chip style' }, icon('paint'), r.earnedStyle.map((id) => styleItem(id)?.name ?? id).join(', ')));
    notes.push(h('p', {}, 'Earned style: apply it in the Showroom Paint shop.'));
  }
  if (finish) { chips.push(h('span', { class: 'chip style' }, h('span', { class: 'swatch', style: `--paint:${finish.paint}` }), finish.name)); notes.push(h('p', {}, `${finish.name}: signature finish unlocked in the Showroom.`)); }
  if (ev.id === 'foundry-final' && r.firstClear) chips.push(h('span', { class: 'chip trophy' }, 'Campaign finale won'));
  if (r.nextMedal) notes.push(h('p', {}, (r.trapMph ?? r.trapKmh) ? `${r.nextMedal.name} at ${r.nextMedal.target} mph — ${Math.max(0, Math.round(r.nextMedal.gap))} mph to find.` : `${r.nextMedal.name} at ${r.nextMedal.target.toFixed(2)} s${r.time ? ` — ${Math.max(0, r.nextMedal.gap).toFixed(2)} s to find` : ''}.`));
  if (r.breakdown && r.breakdown.length > 1) notes.push(h('div', { class: 'breakdown', 'aria-label': 'Cash breakdown' },
    ...r.breakdown.map((b) => h('div', { class: `bd ${b.kind}` }, h('span', {}, b.label), h('span', { class: 'num' }, `+$${b.cash}`)))));
  if (r.firstClear) notes.push(h('p', { class: 'quick-open' }, 'Crew run is open for this event: your crew can race it while you merge.'));
  if (other.length) notes.push(h('div', { class: 'still-needed' }, h('small', {}, `Also needed for the ${g!.car.model}`), ...other.map((t) => h('div', {}, t))));
  if (s.stats.races <= 2) notes.push(h('p', {}, 'Cash is spending money for the Shop. Rep is never spent: it builds up and opens new races and cars.'));
  const realNotes = notes.filter((x): x is HTMLElement => !!x);
  // 1.17: what was earned, compactly (the chips) above the buttons; Rep progress and the details under them
  const rewards = h('div', { class: 'rewards res-earned' }, h('div', { class: 'pays' }, ...chips));
  const rewardsMore = h('div', { class: 'rewards res-progress' },
    repBlock,
    realNotes.length ? h('details', { class: 'reward-more' }, h('summary', {}, 'Reward details'), ...realNotes) : null);

  // ---- why it went that way, and the one next step. 1.16: the reward put to use first (a better part to fit, a
  // race that just opened, a purchase this race paid for, the next Weekend round), each one tap away; closing that
  // screen lands back on this race in the Race menu (App.raceCtx).
  const why = explainFinish(r);
  // 1.17 what decided it, from the race's own data (the shared contracts hook stays as the fallback)
  let fin: FinishWhy | null = null;
  if (o.outcome && o.outcome.standings.some((x) => x.isPlayer)) { try { fin = finishReason(o.outcome, s); } catch (err) { console.warn('explainFinish failed', err); } }
  const quick = app.isQuickRace(r.raceId);
  const base = ev.heatOf ?? ev.id;
  let mastery: { text: string; done?: boolean }[] = [];
  if (o.outcome) { try { mastery = masteryResultLines(s, o.outcome); } catch (err) { console.warn('masteryResultLines failed', err); } }
  let next: { label: string; sub?: string; run: () => void } | null = null;
  const close = () => o.onClose();
  const backTo = () => app.returnToRace(base, { events: !quick });
  const uses = rewardUses(app, r, backTo);
  let wk: ReturnType<typeof weekendResult> = null;
  try { wk = weekendResult(app, r.eventId); } catch (err) { console.warn('weekendResult failed', err); }
  const useIt = (u: RewardUse) => ({ label: u.label, sub: u.sub, run: () => { close(); u.run(); } });
  const fresh = uses.filter((u) => u.fresh);
  if (s.pendingReveal) next = { label: 'Reveal car', sub: carById(s.pendingReveal).model, run: close };
  else if (wk?.action) { const a = wk.action; next = { label: a.label, run: () => { close(); a.run(); } }; }
  else if (fresh.length) next = useIt(fresh[0]);
  else if (why?.suggestion.action) { const a = why.suggestion.action; next = { label: a.label, run: () => { close(); runGoalAction(app, a); } }; }
  else if (fin?.suggestion.action && (fin.suggestion.action.kind === 'fit' || fin.suggestion.action.kind === 'upgrade') && fin.suggestion.action.family) {
    // the build lost it: the part that closes the gap, one tap away
    const fam = fin.suggestion.action.family;
    next = { label: `Fit ${FAMILIES[fam].name}`, sub: fin.cause?.label, run: () => { close(); openFitParts(app, s.activeCar, fam, { onClose: backTo }); } };
  }
  else if (canFit) next = { label: 'Fit parts', sub: fs.empty.length ? `${fs.empty.length} empty slot${fs.empty.length > 1 ? 's' : ''}` : `better ${fs.better.map((f) => FAMILIES[f].name).join(' and ')} waiting`, run: () => { close(); openFitParts(app, s.activeCar, undefined, { onClose: backTo }); } };
  else if (uses.length) next = useIt(uses[0]);
  else {
    const goal = currentGoal(s);
    const a: GoalAction | undefined = goal?.action;
    if (goal && a && !(a.kind === 'race' && a.eventId === r.eventId)) next = { label: a.label, sub: goal.missing, run: () => { close(); runGoalAction(app, a); } };
  }
  // a second use of the reward, when there is one the primary button does not already cover
  const second = s.pendingReveal ? null : uses.find((u) => u.label !== next?.label) ?? null;
  const lead = uses.find((u) => u.label === next?.label) ?? uses[0];
  // a Weekend line shows even when a car reveal is waiting (the weekend that earned it should say it was won)
  const useBlock = wk || (!s.pendingReveal && uses.length) ? h('div', { class: 'use-now', 'aria-label': 'Use your reward' },
    wk ? h('p', { class: 'wk-line' }, h('b', {}, 'Race Weekend · '), wk.text) : null,
    lead && !s.pendingReveal ? h('p', { class: 'use-line' }, lead.line) : null,
    // (the first-run card hides the main next step: there the reward's own button shows here instead)
    lead && !s.pendingReveal && next?.label === lead.label ? h('button', { class: 'btn sm use-alt use-lead', onclick: () => { close(); lead.run(); } }, h('span', { class: 'stack' }, lead.label, lead.sub ? h('small', {}, lead.sub) : null)) : null,
    second ? h('button', { class: 'btn sm use-alt', onclick: () => { close(); second.run(); } }, h('span', { class: 'stack' }, second.label, second.sub ? h('small', {}, second.sub) : null)) : null) : null;
  // the race screen's own coach line already says what to try: no second copy of it
  // (1.10: the race's own "why" row — splits, exit speeds and one suggestion — counts too: notices never stack)
  const coached = !why && !s.pendingReveal && !!o.extras?.some((x) => x.classList.contains('race-coach') || x.classList.contains('cx-why') || !!x.querySelector?.('.race-coach, .cx-why'));
  const advice = why ? why.suggestion.text : s.pendingReveal ? nextText : r.advice || hintFor(s, 'results')?.text || nextText;

  // 1.17 one primary: after a loss (or a close finish) with no fresh reward to use, the Rematch; else the next step
  const rematchFirst = !s.pendingReveal && !wk?.action && !fresh.length && (r.place > 1 || !!fin?.close || !next);
  const hint = rematchHint(fin, r.place);
  const headline = fin?.headline ?? why?.headline ?? r.gapText;
  // 1.26 Run It Back: after a loss (or a close finish), Rematch races the same seed again (same rivals, same start)
  // when the event races the same course again (not a heat, a Weekend round or a solo run); otherwise as before
  const sameOk = !!o.runBack?.onRematchSame && (r.place > 1 || !!fin?.close) && r.eventId === base
    && !ev.weekend && !ev.roundOf && !ev.knockout && !ev.timeAttack && !ev.speedTrap && r.standings.length > 1;
  const rematch = sameOk ? () => o.runBack!.onRematchSame!() : () => o.onRetry(r.eventId);
  const hasWhyRow = !!o.extras?.some((x) => x.classList.contains('cx-why'));
  // 1.26 blocks from other features (chapter progress, a medal, the car in its look): 'top' under the headline,
  // 'body' in the main card above the "Race details" fold
  const hookCtx: ResultHookCtx = { app, result: r, outcome: o.outcome, close };
  const card = h('div', { class: `card${tierCls}${quick ? ' quick' : ''}`, role: 'dialog', 'aria-label': `${quick ? 'Quick Race' : ev.name} result` },
    h('div', { class: `res-kicker${quick ? ' quick' : ''}` }, quick ? 'Quick Race' : eventById(base).name),
    h('div', { class: `place${r.place === 1 ? ' p1' : ''}` }, ev.speedTrap ? (r.medal ? `${MEDAL_NAMES[r.medal]} run` : 'Run complete') : ev.timeAttack ? (r.medal ? `${MEDAL_NAMES[r.medal]} time` : 'Run complete') : r.place === 1 ? 'You won!' : `${ordinal(r.place)} place`),
    h('div', { class: 'gap' }, h('span', { class: 'gap-main res-why' }, headline),
      h('span', { class: 'gap-sub' }, `${quick || base !== ev.id ? `${ev.name} · ` : ''}${r.time ? `${r.time.toFixed(2)} s` : ''}${fin ? '' : why?.headline ? ` · ${r.gapText}` : ''}`)),
    o.runBack?.observation ? observationLine(o.runBack.observation) : null,
    ...renderResultHooks('top', hookCtx),
    (r.trapMph ?? r.trapKmh) ? h('div', { class: 'trap' }, h('span', { class: 'num' }, `${r.trapMph ?? Math.round((r.trapKmh ?? 0) / 1.609344)}`), h('small', {}, 'mph through the gate')) : null,
    r.heat ? h('div', { class: `heat-result${r.heat.champion ? ' champ' : r.heat.advanced ? ' through' : ' out'}` },
      r.heat.champion ? `Main Event champion!` : r.heat.advanced ? `Through! Next: ${r.heat.next}` : `Knocked out in ${r.heat.name}. Change cars, build, and start again from heat 1.`) : null,
    rewards,
    // 1.17 Car Mastery progress this race made (empty until the mastery rules report some)
    mastery.length ? h('ul', { class: 'res-mastery', 'aria-label': 'Mastery' }, ...mastery.slice(0, 3).map((m) => h('li', { class: m.done ? 'done' : '' }, h('span', { class: 'mi', 'aria-hidden': 'true' }, m.done ? '✓' : '◆'), m.text))) : null,
    // the one next step and the ways out, right under the payoff (in reach without scrolling)
    next ? h('button', { class: `btn ${rematchFirst ? 'secondary' : 'primary'} wide next-act`, onclick: next.run }, h('span', { class: 'stack' }, next.label, next.sub ? h('small', {}, next.sub) : null)) : null,
    h('div', { class: 'btns res-btns' },
      !s.pendingReveal ? h('button', { class: `btn res-rematch${rematchFirst ? ' primary' : ''}${sameOk ? ' same' : ''}`, 'aria-label': `Rematch: race ${quick ? 'this Quick Race' : ev.name} again${sameOk ? ' with the same rivals and the same start' : ''}. ${hint}`, onclick: rematch },
        icon('flag'), h('span', { class: 'stack' }, 'Rematch', sameOk ? h('small', { class: 'rb-same' }, 'Same rivals, same start') : null, h('small', {}, hint))) : null,
      s.pendingReveal ? null : h('button', { class: 'btn res-back', 'aria-label': quick ? 'Back to the Race menu' : 'Back to events, where you left the list', onclick: () => { close(); app.returnToRace(base, { events: !quick }); } },
        icon('race'), quick ? 'Race menu' : 'Back to events'),
      s.pendingReveal ? null : h('button', { class: 'btn link res-garage', 'aria-label': 'Back to Garage', onclick: () => { close(); app.go('garage'); } }, icon('garage'), 'Garage')),
    // 1.26 the timing slip, one tap away
    o.runBack?.slip ?? null,
    // what the reward can do (a second use), then Rep progress and the reward details
    useBlock,
    rewardsMore,
    ...renderResultHooks('body', hookCtx),
    // the advice, when no button above already carries it
    coached || next || fin ? null : h('div', { class: 'next' }, h('small', {}, nextLabel), advice),
    // why it went that way, telemetry, jobs and the standings: one tap away
    raceMore(
      // (the race screen's own "why" row carries the reasons, the tip and its Fit / Test buttons: only its headline,
      // already on top of the card, is dropped)
      fin?.reasons.length && !hasWhyRow ? h('ul', { class: 'why-list' }, ...fin.reasons.slice(0, 3).map((t) => h('li', {}, t)), h('li', { class: 'why-tip' }, fin.suggestion.text))
        : !fin && why?.reasons.length ? h('ul', { class: 'why-list' }, ...why.reasons.slice(0, 3).map((t) => h('li', {}, t))) : null,
      coached || !next ? null : h('div', { class: 'next' }, h('small', {}, nextLabel), advice),
      o.extras?.length ? h('div', { class: 'extras' }, ...o.extras.map((x) => { if (fin && x.classList.contains('cx-why')) x.querySelector('.cx-head')?.remove(); return x; })) : null,
      jobsResultBlock(app, r.raceId),
      h('div', { class: 'standing' }, ...r.standings.map((st, i) => h('div', { class: st.isPlayer ? 'me' : '' }, `${i + 1}. ${st.name}${st.time ? ` — ${st.time.toFixed(2)} s` : ''}`)))),
  );
  return card;
}

/** "Race details": the why, telemetry, jobs and standings behind one tap, so the card leads with the payoff. */
function raceMore(...kids: (HTMLElement | null)[]): HTMLElement {
  const k = kids.filter((x): x is HTMLElement => !!x);
  return h('details', { class: 'race-more' }, h('summary', {}, icon('compare'), 'Race details · standings'), ...k);
}

/** Rival Run result: objective met or not (with the numbers that decided it), the prize the first time, best
 *  results, the one suggestion the race data supports, and a one-tap retry with the same car. */
function rivalRunCard(app: App, r: LastResult, rr: RR.RivalRunResult, o: ResultOpts): HTMLElement {
  const run = RR.rivalRunById(rr.runId)!;
  const rec = RR.runRecord(app.game.state, run.id);
  const j = rr.judgement;
  const who = RR.rivalName(run).split(' ')[0];
  const facts: string[] = [];
  if (j.gap !== null) facts.push(j.gap >= 0 ? `Beat ${who} by ${RR.secs(j.gap)} s` : `${RR.secs(j.gap)} s behind ${who}`);
  if (run.objective.kind === 'launch' && j.launchGap !== null) facts.push(j.launchGap > 0 ? `Led the launch by ${RR.secs(j.launchGap)} s` : j.launchGap > -run.objective.within ? `Level out of the launch (${RR.secs(j.launchGap)} s)` : `${RR.secs(j.launchGap)} s behind out of the launch`);
  if (run.objective.kind === 'shift') facts.push(`${j.clean} clean shift${j.clean === 1 ? '' : 's'} (${run.objective.clean} needed)${j.missed ? ` · ${j.missed} missed` : ''}`);
  const race = app.views.race as RaceView;
  const retry = () => { o.onClose(); race.startRivalRun(run.id, rr.car); };
  const practice = !!rr.practice; // 1.26 a chapter Practice run: nothing counted
  const hookCtx: ResultHookCtx = { app, result: r, outcome: o.outcome, close: () => o.onClose() };
  return h('div', { class: `card rr-result${j.met && !practice ? ' reward' : ''}${practice ? ' practice' : ''}`, role: 'dialog', 'aria-label': practice ? 'Practice run result' : 'Rival Run result' },
    practice ? h('div', { class: 'res-kicker' }, 'Practice run · nothing counted') : null,
    h('div', { class: `place${j.met ? ' p1' : ''}` }, practice ? (j.met ? 'You’d have won it' : 'Practice run') : j.met ? 'Objective met!' : 'Not this time'),
    h('div', { class: 'gap' }, h('span', { class: 'gap-main' }, `${run.name} · ${RR.rivalName(run)}`), h('span', { class: 'gap-sub' }, `${run.goal}${r.time ? ` · ${r.time.toFixed(2)} s` : ''}`)),
    ...renderResultHooks('top', hookCtx),
    h('div', { class: 'rr-facts-line' }, ...facts.map((t) => h('span', { class: 'chip' }, t)), rr.newBest && !rr.firstTry ? h('span', { class: 'chip best' }, 'Personal best') : null),
    o.runBack?.observation ? observationLine(o.runBack.observation) : null,
    // buttons right under the verdict so a retry is one tap without scrolling, even on a small phone
    practice ? h('div', { class: 'btns' },
      h('button', { class: 'btn primary', onclick: () => { o.onClose(); race.startRivalRun(run.id, rr.car); } }, icon('flag'), 'Race for real'),
      h('button', { class: 'btn', onclick: () => { o.onClose(); race.startRivalRun(run.id, rr.car, { practice: true }); } }, 'Practice again'),
      h('button', { class: 'btn', onclick: () => o.onClose() }, 'Done'))
    : h('div', { class: 'btns' },
      h('button', { class: 'btn primary', onclick: retry }, 'Retry'),
      h('button', { class: 'btn', onclick: () => { o.onClose(); openRivalBrief(app, run.id, (id, car) => race.startRivalRun(id, car), rr.car); } }, 'Car & parts'),
      h('button', { class: 'btn', onclick: () => o.onClose() }, 'Done')),
    o.runBack?.slip ?? null,
    rr.prized ? h('div', { class: 'finish-earned' }, h('span', { 'aria-hidden': 'true' }, run.prize.kind === 'part' || run.prize.kind === 'pick' ? '🔧' : '🎨'), h('div', {}, h('strong', {}, RR.prizeText(run.prize)), h('div', {}, RR.prizeDetail(run.prize))))
      : rec.claimed ? h('p', { class: 'explain' }, `Prize already won (${RR.prizeText(run.prize)}). Replay for a better time.`)
      : h('p', { class: 'explain' }, `Prize waiting: ${RR.prizeText(run.prize)} — paid once, the first time you meet the objective.`),
    h('p', { class: 'explain rr-best' }, `Best ${rec.best !== null ? `${rec.best.toFixed(2)} s` : '—'}${rec.bestGap !== null ? ` · best margin ${rec.bestGap >= 0 ? '+' : '−'}${Math.abs(rec.bestGap).toFixed(2)} s` : ''} · ${rec.tries} ${rec.tries === 1 ? 'try' : 'tries'}`),
    jobsResultBlock(app, r.raceId),
    ...renderResultHooks('body', hookCtx),
    // (a practice run's wider boost zones would make the suggestion contradict the run's own observation)
    rr.suggestion && !practice ? h('p', { class: 'race-coach rr-suggest' }, h('b', {}, 'Try · '), rr.suggestion) : null,
    o.extras?.length ? h('div', { class: 'extras' }, ...o.extras) : null,
    h('div', { class: 'standing' }, ...r.standings.map((st, i) => h('div', { class: st.isPlayer ? 'me' : '' }, `${i + 1}. ${st.name}${st.time ? ` — ${st.time.toFixed(2)} s` : ''}`))),
  );
}

/** One way to use what a race paid: the button, its detail, and a plain line for the card. */
interface RewardUse { label: string; sub?: string; line: string; run: () => void; fresh: boolean }

/**
 * What the player can do now with what the race paid, most useful first: fit a better part, enter a race that
 * just opened, or buy the Shop's best buy with the cash in hand. Each opens the screen that does it, and `back`
 * runs when that screen closes. `fresh` marks a use this race made possible (it leads the result card).
 */
export function rewardUses(app: App, r: LastResult, back: () => void): RewardUse[] {
  const s = app.game.state;
  const out: RewardUse[] = [];
  const ev = eventById(r.eventId);
  const name = eventById(ev.heatOf ?? ev.id).name;
  // a better or missing part on the bench for the car you race
  const fs = fitStatus(s);
  const fam = fs.better[0] ?? fs.empty[0];
  if (fam) out.push({
    label: `Fit ${FAMILIES[fam].name}`, sub: fs.better.includes(fam) ? 'a better part is on your bench' : 'fill the empty slot',
    line: `${fs.better.includes(fam) ? 'A better' : /^[AEIOU]/.test(FAMILIES[fam].name) ? 'An' : 'A'} ${FAMILIES[fam].name} is ready to fit on your ${carById(s.activeCar).model}.`,
    run: () => openMechanic(app, { car: s.activeCar, family: fam, returnTo: { label: name, run: back } }),
    fresh: r.crates > 0 || !!r.firstClear,
  });
  // a race this result opened (a Rep threshold crossed, or the next round after a first win)
  const opened = newlyOpened(s, r);
  if (opened) out.push({
    label: `New race: ${opened.name}`, sub: 'open it in the Race menu', line: `${opened.name} is open now.`,
    run: () => app.returnToRace(opened.id), fresh: true,
  });
  // cash: the Shop's best buy, when the cash in hand covers it
  const { pick, affordable } = bestBuy(s);
  if (pick && affordable) {
    const before = s.cash - r.cash;
    out.push({
      label: `Buy ${pick.title}`, sub: `$${fmt(pick.price)} · you have $${fmt(s.cash)}`,
      line: before < pick.price ? `This race paid for it: ${pick.title} costs $${fmt(pick.price)}.` : `$${fmt(s.cash)} in hand: enough for ${pick.title} ($${fmt(pick.price)}).`,
      run: () => openShop(app, pick.kind === 'order' ? pick.fam : undefined, { tab: pick.kind === 'upgrade' ? 'garage' : 'parts', tier: pick.kind === 'order' ? pick.tier : undefined, onDone: back }),
      fresh: before < pick.price,
    });
  }
  return out;
}

/** A race this result just opened: one whose Rep bar was crossed, or the next round after a first win. */
function newlyOpened(s: GameState, r: LastResult): RaceEvent | null {
  const before = s.rep - r.rep;
  return EVENTS.find((e) => !e.heatOf && !s.events[e.id]?.starts && P.eventUnlocked(s, e).ok && (
    (e.requires.rep !== undefined && e.requires.rep > before && e.requires.rep <= s.rep)
    || (!!r.firstClear && e.requires.afterWin === r.eventId))) ?? null;
}
